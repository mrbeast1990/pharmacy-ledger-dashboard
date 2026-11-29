// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
const owner = "00000000-0000-4000-8000-000000000001";
const stranger = "00000000-0000-4000-8000-000000000002";
const delta = "10000000-0000-4000-8000-000000000001";
const yafa = "10000000-0000-4000-8000-000000000002";
const invoice = "20000000-0000-4000-8000-000000000001";
const attachment = "30000000-0000-4000-8000-000000000001";
const pg = new PGlite();
async function rows(sql: string) {
  return (await pg.query<Record<string, unknown>>(sql)).rows;
}
async function asUser(user: string, role = "authenticated") {
  await pg.exec(
    `reset role; set role ${role}; select set_config('request.jwt.claim.sub','${user}',false);`,
  );
}
beforeAll(async () => {
  // Minimal Supabase schemas; the real application SQL below runs unchanged.
  await pg.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,storage,public to anon,authenticated;
    grant execute on function auth.uid() to anon,authenticated;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to authenticated;
    create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
    insert into auth.users values ('${owner}'),('${stranger}');
  `);
  await pg.exec(readFileSync(new URL("../../backend/phase1.sql", import.meta.url), "utf8"));
  await pg.exec(`insert into public.app_owner values(true,'${owner}');`);
  await asUser(owner);
  await pg.exec(`
    insert into pharmacies(id,company_id,name) values ('${delta}','delta','Same name'),('${yafa}','yafa','Same name');
    insert into invoices(id,company_id,pharmacy_id,reference,amount,document_date) values
    ('${invoice}','delta','${delta}','D-1',100.125,'2026-11-01'),
    ('20000000-0000-4000-8000-000000000002','yafa','${yafa}','Y-1',9000,'2026-11-01');
    insert into payments(id,company_id,pharmacy_id,amount,document_date) values
    ('40000000-0000-4000-8000-000000000001','delta','${delta}',40.025,'2026-11-02'),
    ('40000000-0000-4000-8000-000000000002','yafa','${yafa}',1000,'2026-11-01'),
    ('40000000-0000-4000-8000-000000000003','yafa','${yafa}',2000,'2026-11-30'),
    ('40000000-0000-4000-8000-000000000004','yafa','${yafa}',4000,'2026-12-01');
  `);
}, 60_000);
afterAll(async () => {
  await pg.close();
});
describe.sequential("actual Phase 1 SQL", () => {
  it("keeps identical names isolated and subtracts payments at account level", async () => {
    const result = await rows(`select * from pharmacy_balances order by company_id`);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      name: "Same name",
      total_invoiced: "100.125",
      total_paid: "40.025",
      remaining: "60.100",
    });
    expect(result[1]?.["remaining"]).toBe("2000.000");
    const entries = await rows(
      `select running_balance from running_ledger where company_id='delta' order by document_date`,
    );
    expect(entries.map((e) => e["running_balance"])).toEqual(["100.125", "60.100"]);
    const [snapshot] = await rows(`select company_snapshot('delta') value`);
    expect((snapshot?.["value"] as { pharmacies: unknown[] }).pharmacies).toHaveLength(1);
    expect((snapshot?.["value"] as { ledger: unknown[] }).ledger).toHaveLength(2);
    expect((snapshot?.["value"] as { summary: unknown }).summary).toEqual({
      totalInvoiced: 100.125,
      totalCollected: 40.025,
      outstanding: 60.1,
    });
    expect(JSON.stringify(snapshot)).not.toContain("commission");
  });
  it("rejects cross-company pharmacy IDs, duplicate invoice numbers, and nonpositive values", async () => {
    const insert = (company: string, reference: string, amount: string) =>
      `insert into invoices(id,company_id,pharmacy_id,reference,amount,document_date) values(gen_random_uuid(),'${company}','${delta}','${reference}',${amount},'2026-11-01')`;
    await expect(pg.exec(insert("yafa", "bad", "1"))).rejects.toThrow(/foreign key/);
    await expect(pg.exec(insert("delta", "D-1", "1"))).rejects.toThrow(/unique/);
    await expect(pg.exec(insert("delta", "zero", "0"))).rejects.toThrow(/check constraint/);
    await expect(pg.exec(insert("delta", "negative", "-1"))).rejects.toThrow(/check constraint/);
  });
  it("calculates Yafa commission only through the period RPC, inclusive by document date", async () => {
    const [result] = await rows(
      `select calculate_commission('yafa','2026-11-01','2026-11-30') value`,
    );
    expect(result?.["value"]).toEqual({ collected: 3000, commission: 150 });
    await expect(
      pg.exec(`select calculate_commission('delta','2026-11-01','2026-11-30')`),
    ).rejects.toThrow(/only/);
    await expect(
      pg.exec(`select calculate_commission('yafa','2026-12-01','2026-11-01')`),
    ).rejects.toThrow(/valid period/);
    const [empty] = await rows(
      `select calculate_commission('yafa','2025-01-01','2025-01-31') value`,
    );
    expect(empty?.["value"]).toEqual({ collected: 0, commission: 0 });
  });
  it("uses database entry timestamps and forbids hard deletes, timestamp forgery, and audit tampering", async () => {
    expect(
      (await rows(`select created_at from invoices where id='${invoice}'`))[0]?.["created_at"],
    ).toBeTruthy();
    await expect(pg.exec(`delete from invoices where id='${invoice}'`)).rejects.toThrow(
      /permission/,
    );
    await expect(pg.exec(`update audit_log set action='fake'`)).rejects.toThrow(/permission/);
    await expect(
      pg.exec(
        `insert into payments(id,company_id,pharmacy_id,amount,document_date,created_at) values(gen_random_uuid(),'delta','${delta}',1,'2026-11-01','2000-01-01')`,
      ),
    ).rejects.toThrow(/permission/);
  });
  it("audits settings and reference replacements and prevents cross-company attachments", async () => {
    await pg.exec(
      `insert into attachments(id,company_id,object_path,name,mime_type,size_bytes) values('${attachment}','delta','${owner}/delta/${attachment}','invoice.pdf','application/pdf',100)`,
    );
    await pg.exec(`update invoices set attachment_id='${attachment}' where id='${invoice}'`);
    const [audit] = await rows(
      `select * from audit_log where table_name='invoices' and record_id='${invoice}' and action='UPDATE'`,
    );
    expect(audit?.["actor_id"]).toBe(owner);
    expect((audit?.["before_data"] as Record<string, unknown>)["attachment_id"]).toBeNull();
    expect((audit?.["after_data"] as Record<string, unknown>)["attachment_id"]).toBe(attachment);
    expect((audit?.["after_data"] as Record<string, unknown>)["amount"]).toBe(100.125);
    await expect(
      pg.exec(`update invoices set attachment_id='${attachment}' where company_id='yafa'`),
    ).rejects.toThrow(/foreign key/);
    await pg.exec(
      `update company_settings set address='Owner supplied address' where company_id='delta' and version=1`,
    );
    expect(
      (await rows(`select version from company_settings where company_id='delta'`))[0]?.["version"],
    ).toBe(2);
    expect(
      await rows(
        `update company_settings set address='stale' where company_id='delta' and version=1 returning *`,
      ),
    ).toHaveLength(0);
    expect(
      (
        await rows(
          `select before_data,after_data from audit_log where table_name='company_settings'`,
        )
      )[0]?.["after_data"] as Record<string, unknown>,
    ).toMatchObject({ address: "Owner supplied address" });
    await expect(
      pg.exec(`update company_settings set logo_id='${attachment}' where company_id='delta'`),
    ).rejects.toThrow(/image/);
  });
  it("limits storage objects to owner paths and keeps original objects immutable", async () => {
    await pg.exec(
      `insert into storage.objects(bucket_id,name) values('ledger-private','${owner}/delta/${attachment}')`,
    );
    await expect(
      pg.exec(
        `insert into storage.objects(bucket_id,name) values('ledger-private','${stranger}/delta/bad')`,
      ),
    ).rejects.toThrow(/row-level security/);
    expect(await rows(`update storage.objects set name='overwritten' returning *`)).toHaveLength(0);
    expect(await rows(`delete from storage.objects returning *`)).toHaveLength(0);
    expect(await rows(`select * from storage.objects`)).toHaveLength(1);
  });
  it("denies a second authenticated user all accounts, files, writes, commission and snapshots", async () => {
    await asUser(stranger);
    for (const table of [
      "companies",
      "company_settings",
      "pharmacies",
      "invoices",
      "payments",
      "attachments",
      "audit_log",
      "pharmacy_balances",
      "running_ledger",
      "storage.objects",
    ])
      expect(await rows(`select * from ${table}`)).toHaveLength(0);
    await expect(
      pg.exec(
        `insert into pharmacies(id,company_id,name) values(gen_random_uuid(),'delta','Intruder')`,
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      pg.exec(
        `insert into storage.objects(bucket_id,name) values('ledger-private','${stranger}/delta/intruder')`,
      ),
    ).rejects.toThrow(/row-level security/);
    expect((await rows(`select company_snapshot('delta') value`))[0]?.["value"]).toBeNull();
    await expect(
      pg.exec(`select calculate_commission('yafa','2026-11-01','2026-11-30')`),
    ).rejects.toThrow(/Unauthorized/);
    await asUser(owner);
  });
  it("denies unauthenticated access", async () => {
    await asUser("", "anon");
    await expect(pg.exec(`select * from pharmacies`)).rejects.toThrow(/permission/);
    await expect(pg.exec(`select company_snapshot('delta')`)).rejects.toThrow(/permission/);
    await asUser(owner);
  });

  it("edits current invoice fields and account within the company with a complete audit", async () => {
    const nextPharmacy = "10000000-0000-4000-8000-000000000003";
    await pg.exec(
      `insert into pharmacies(id,company_id,name) values('${nextPharmacy}','delta','Correct account')`,
    );
    const [old] = await rows(`select to_jsonb(i) value from invoices i where id='${invoice}'`);
    await pg.exec(
      `update invoices set amount=80.125,document_date='2026-12-03',pharmacy_id='${nextPharmacy}',notes='Corrected invoice',attachment_id=null,reference='D-1-FIXED' where id='${invoice}'`,
    );
    const [current] = await rows(`select * from invoices where id='${invoice}'`);
    expect(current).toMatchObject({
      amount: "80.125",
      pharmacy_id: nextPharmacy,
      notes: "Corrected invoice",
      attachment_id: null,
      reference: "D-1-FIXED",
    });
    expect(new Date(current?.["created_at"] as string).toISOString()).toBe(
      new Date((old?.["value"] as Record<string, unknown>)["created_at"] as string).toISOString(),
    );
    const [audit] = await rows(
      `select * from audit_log where table_name='invoices' and record_id='${invoice}' order by id desc limit 1`,
    );
    expect(audit).toMatchObject({ action: "UPDATE", actor_id: owner, before_data: old?.["value"] });
    expect(audit?.["after_data"]).toMatchObject({
      amount: 80.125,
      notes: "Corrected invoice",
      pharmacy_id: nextPharmacy,
      attachment_id: null,
    });
    expect(audit?.["occurred_at"]).toBeTruthy();
    expect(
      (await rows(`select remaining from pharmacy_balances where id='${delta}'`))[0]?.["remaining"],
    ).toBe("-40.025");
    expect(
      (await rows(`select remaining from pharmacy_balances where id='${nextPharmacy}'`))[0]?.[
        "remaining"
      ],
    ).toBe("80.125");
  });
  it("moves edited payments into the corrected commission period using current amount and account", async () => {
    const id = "40000000-0000-4000-8000-000000000002";
    const nextPharmacy = "10000000-0000-4000-8000-000000000004";
    const receipt = "30000000-0000-4000-8000-000000000002";
    await pg.exec(`insert into pharmacies(id,company_id,name) values('${nextPharmacy}','yafa','Correct account');
      insert into attachments(id,company_id,object_path,name,mime_type,size_bytes) values('${receipt}','yafa','${owner}/yafa/${receipt}','receipt.pdf','application/pdf',100);
      update payments set amount=1500,document_date='2026-12-03',pharmacy_id='${nextPharmacy}',notes='Corrected payment',attachment_id='${receipt}' where id='${id}'`);
    expect(
      (await rows(`select calculate_commission('yafa','2026-11-01','2026-11-30') value`))[0]?.[
        "value"
      ],
    ).toEqual({ collected: 2000, commission: 100 });
    expect(
      (await rows(`select calculate_commission('yafa','2026-12-01','2026-12-31') value`))[0]?.[
        "value"
      ],
    ).toEqual({ collected: 5500, commission: 275 });
    expect(
      (await rows(`select remaining from pharmacy_balances where id='${nextPharmacy}'`))[0]?.[
        "remaining"
      ],
    ).toBe("-1500.000");
    const [audit] = await rows(
      `select * from audit_log where table_name='payments' and record_id='${id}' order by id desc limit 1`,
    );
    expect(audit).toMatchObject({
      action: "UPDATE",
      actor_id: owner,
      before_data: { amount: 1000, document_date: "2026-11-01", pharmacy_id: yafa },
      after_data: {
        amount: 1500,
        document_date: "2026-12-03",
        pharmacy_id: nextPharmacy,
        notes: "Corrected payment",
        attachment_id: receipt,
      },
    });
  });
  it("rejects cross-company edits, invalid amounts, duplicate references and unauthorized changes", async () => {
    const [before] = await rows(`select count(*) count from audit_log`);
    await expect(
      pg.exec(`update invoices set pharmacy_id='${yafa}' where id='${invoice}'`),
    ).rejects.toThrow(/foreign key/);
    await expect(
      pg.exec(`update payments set attachment_id='${attachment}' where company_id='yafa'`),
    ).rejects.toThrow(/foreign key/);
    await expect(
      pg.exec(`update invoices set company_id='yafa' where id='${invoice}'`),
    ).rejects.toThrow(/permission/);
    await expect(pg.exec(`update invoices set amount=0 where id='${invoice}'`)).rejects.toThrow(
      /check constraint/,
    );
    await expect(pg.exec(`update payments set amount=-1`)).rejects.toThrow(/check constraint/);
    await expect(pg.exec(`update invoices set created_at=now()`)).rejects.toThrow(/permission/);
    await asUser(stranger);
    expect(await rows(`update invoices set amount=1 returning id`)).toHaveLength(0);
    expect(await rows(`update payments set is_deleted=true returning id`)).toHaveLength(0);
    await asUser("", "anon");
    await expect(pg.exec(`update invoices set amount=1`)).rejects.toThrow(/permission/);
    await asUser(owner);
    expect((await rows(`select count(*) count from audit_log`))[0]).toEqual(before);
    await pg.exec(
      `insert into invoices(id,company_id,pharmacy_id,reference,amount,document_date) values(gen_random_uuid(),'delta','${delta}','D-2',1,'2026-11-01')`,
    );
    await expect(
      pg.exec(`update invoices set reference='D-2' where id='${invoice}'`),
    ).rejects.toThrow(/unique/);
  });
  it("soft deletes invoices and payments, retains rows and audit, and excludes them from every calculation", async () => {
    const payment = "40000000-0000-4000-8000-000000000002";
    for (const [table, id] of [
      ["invoices", invoice],
      ["payments", payment],
    ]) {
      const [before] = await rows(`select to_jsonb(t) value from ${table} t where id='${id}'`);
      await pg.exec(`update ${table} set is_deleted=true where id='${id}'`);
      const [kept] = await rows(`select * from ${table} where id='${id}'`);
      expect(kept).toMatchObject({ is_deleted: true, deleted_by: owner });
      expect(kept?.["deleted_at"]).toBeTruthy();
      expect(await rows(`select * from ledger_entries where id='${id}'`)).toHaveLength(0);
      expect(await rows(`select * from running_ledger where id='${id}'`)).toHaveLength(0);
      const [audit] = await rows(
        `select * from audit_log where table_name='${table}' and record_id='${id}' order by id desc limit 1`,
      );
      expect(audit).toMatchObject({
        action: "SOFT_DELETE",
        actor_id: owner,
        before_data: before?.["value"],
        after_data: { is_deleted: true, deleted_by: owner },
      });
      expect(audit?.["occurred_at"]).toBeTruthy();
      await expect(pg.exec(`delete from ${table} where id='${id}'`)).rejects.toThrow(/permission/);
      await expect(
        pg.exec(`update ${table} set is_deleted=false where id='${id}'`),
      ).rejects.toThrow(/cannot be edited/);
    }
    expect((await rows(`select company_snapshot('delta') value`))[0]?.["value"]).toMatchObject({
      summary: { totalInvoiced: 1, totalCollected: 40.025, outstanding: -39.025 },
    });
    expect(
      (await rows(`select calculate_commission('yafa','2026-12-01','2026-12-31') value`))[0]?.[
        "value"
      ],
    ).toEqual({ collected: 4000, commission: 200 });
    expect(
      (
        await rows(
          `select total_paid from pharmacy_balances where id='10000000-0000-4000-8000-000000000004'`,
        )
      )[0]?.["total_paid"],
    ).toBe("0");
    // Archived invoice numbers remain reserved, preserving company-wide uniqueness.
    await expect(
      pg.exec(
        `insert into invoices(id,company_id,pharmacy_id,reference,amount,document_date) values(gen_random_uuid(),'delta','${delta}','D-1-FIXED',1,'2026-12-01')`,
      ),
    ).rejects.toThrow(/unique/);
  });
  it("assigns independent D and Y sequences without rewriting existing invoice numbers", async () => {
    const insert = (company: string, pharmacy: string) =>
      `insert into invoices(id,company_id,pharmacy_id,reference,amount,document_date) values(gen_random_uuid(),'${company}','${pharmacy}','',1,'2026-12-05') returning reference`;
    expect((await rows(insert("delta", delta)))[0]?.["reference"]).toBe("D0001");
    expect((await rows(insert("yafa", yafa)))[0]?.["reference"]).toBe("Y0001");
    expect((await rows(insert("delta", delta)))[0]?.["reference"]).toBe("D0002");
    expect(
      (await rows(`select reference from invoices where id='${invoice}'`))[0]?.["reference"],
    ).toBe("D-1-FIXED");
  });
  it("rejects a duplicate of an automatically generated company invoice number", async () => {
    await expect(
      pg.exec(
        `insert into invoices(id,company_id,pharmacy_id,reference,amount,document_date) values(gen_random_uuid(),'delta','${delta}','D0002',1,'2026-12-05')`,
      ),
    ).rejects.toThrow(/unique/);
  });
});
