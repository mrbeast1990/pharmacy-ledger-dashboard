-- REVIEW ONLY: Phase 1 with audited editing and soft deletion. NOT applied to Lovable Cloud.
-- Intended for a fresh backend, through Lovable-managed migration after explicit approval.
begin;
create table public.app_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id)
);
alter table public.app_owner enable row level security;
create function public.is_owner() returns boolean language sql stable security definer
set search_path = '' as $$ select exists(select 1 from public.app_owner where user_id = auth.uid()) $$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

create table public.companies (
  id text primary key check (id in ('delta','yafa')),
  has_commission boolean not null,
  check (has_commission = (id = 'yafa'))
);
insert into public.companies values ('delta',false),('yafa',true);
create table public.attachments (
  id uuid primary key,
  company_id text not null references public.companies,
  object_path text not null unique,
  name text not null check (length(name) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default clock_timestamp(),
  unique(id,company_id)
);
create table public.company_settings (
  company_id text primary key references public.companies,
  name text not null check (length(trim(name)) between 1 and 200),
  address text not null default '', phone text not null default '',
  invoice_notes text not null default '', logo_id uuid,
  version integer not null default 1,
  foreign key(logo_id,company_id) references public.attachments(id,company_id)
);
insert into public.company_settings(company_id,name) values ('delta','دلتا الشمال'),('yafa','يافا');
create table public.pharmacies (
  id uuid primary key,
  company_id text not null references public.companies,
  name text not null check (length(trim(name)) between 1 and 200),
  created_at timestamptz not null default clock_timestamp(),
  unique(id,company_id)
);
create table public.invoices (
  id uuid primary key,
  company_id text not null references public.companies,
  pharmacy_id uuid not null,
  reference text not null check (length(trim(reference)) between 1 and 100),
  amount numeric(15,3) not null check (amount > 0),
  document_date date not null,
  created_at timestamptz not null default clock_timestamp(),
  attachment_id uuid,
  notes text not null default '',
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id),
  updated_at timestamptz not null default clock_timestamp(),
  version integer not null default 1,
  check ((not is_deleted and deleted_at is null and deleted_by is null)
    or (is_deleted and deleted_at is not null and deleted_by is not null)),
  foreign key(pharmacy_id,company_id) references public.pharmacies(id,company_id),
  foreign key(attachment_id,company_id) references public.attachments(id,company_id),
  unique(company_id,reference)
);

create sequence public.delta_invoice_reference_seq as bigint start with 1;
create sequence public.yafa_invoice_reference_seq as bigint start with 1;
do $migration$
declare delta_max bigint; yafa_max bigint;
begin
  select coalesce(max(substring(reference from 2)::bigint),0) into delta_max
  from public.invoices where company_id='delta' and reference ~ '^D[0-9]+$';
  select coalesce(max(substring(reference from 2)::bigint),0) into yafa_max
  from public.invoices where company_id='yafa' and reference ~ '^Y[0-9]+$';
  perform setval('public.delta_invoice_reference_seq',greatest(delta_max,1),delta_max > 0);
  perform setval('public.yafa_invoice_reference_seq',greatest(yafa_max,1),yafa_max > 0);
end $migration$;
create function public.assign_invoice_reference() returns trigger language plpgsql security definer
set search_path = '' as $function$
begin
  if new.reference is null or btrim(new.reference) = '' then
    case new.company_id
      when 'delta' then new.reference := 'D' || lpad(nextval('public.delta_invoice_reference_seq')::text,4,'0');
      when 'yafa' then new.reference := 'Y' || lpad(nextval('public.yafa_invoice_reference_seq')::text,4,'0');
      else raise exception 'Unknown invoice company';
    end case;
  end if;
  return new;
end $function$;
revoke all on function public.assign_invoice_reference() from public;
create trigger invoice_reference_auto before insert on public.invoices
for each row execute function public.assign_invoice_reference();

create table public.payments (
  id uuid primary key,
  company_id text not null references public.companies,
  pharmacy_id uuid not null,
  reference text not null default '' check (length(reference) <= 100),
  amount numeric(15,3) not null check (amount > 0),
  document_date date not null,
  created_at timestamptz not null default clock_timestamp(),
  attachment_id uuid,
  notes text not null default '',
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id),
  updated_at timestamptz not null default clock_timestamp(),
  version integer not null default 1,
  check ((not is_deleted and deleted_at is null and deleted_by is null)
    or (is_deleted and deleted_at is not null and deleted_by is not null)),
  foreign key(pharmacy_id,company_id) references public.pharmacies(id,company_id),
  foreign key(attachment_id,company_id) references public.attachments(id,company_id)
);
create index invoices_ledger on public.invoices(company_id,pharmacy_id,document_date,created_at,id);
create index payments_ledger on public.payments(company_id,pharmacy_id,document_date,created_at,id);
create index payments_period on public.payments(company_id,document_date);
create table public.audit_log (
  id bigint generated always as identity primary key,
  company_id text not null,
  table_name text not null,
  record_id text not null,
  action text not null,
  actor_id uuid not null,
  occurred_at timestamptz not null default clock_timestamp(),
  before_data jsonb, after_data jsonb
);
create index audit_record on public.audit_log(company_id,table_name,record_id,id);
create function public.audit_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare b jsonb; a jsonb; event text := tg_op;
begin
  if tg_op <> 'INSERT' then b := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then a := to_jsonb(new); end if;
  if tg_op='UPDATE' and coalesce((a->>'is_deleted')::boolean,false) and not coalesce((b->>'is_deleted')::boolean,false) then event := 'SOFT_DELETE'; end if;
  insert into public.audit_log(company_id,table_name,record_id,action,actor_id,before_data,after_data)
  values(coalesce(a,b)->>'company_id',tg_table_name,coalesce(coalesce(a,b)->>'id',coalesce(a,b)->>'company_id'),event,auth.uid(),b,a);
  return new;
end $$;
revoke all on function public.audit_change() from public;
create function public.guard_settings() returns trigger language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  if new.logo_id is not null and not exists (
    select 1 from public.attachments where id=new.logo_id and company_id=new.company_id and mime_type like 'image/%'
  ) then raise exception 'Logo must be an image'; end if;
  return new;
end $$;
create trigger settings_version before update on public.company_settings for each row execute function public.guard_settings();

do $$ declare t text; begin
  foreach t in array array['companies','company_settings','pharmacies','invoices','payments','attachments','audit_log'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('create policy owner_read on public.%I for select to authenticated using (public.is_owner())',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    if t in ('pharmacies','invoices','payments','attachments') then
      execute format('create policy owner_insert on public.%I for insert to authenticated with check (public.is_owner())',t);
      execute format('create trigger audit_write after insert or update or delete on public.%I for each row execute function public.audit_change()',t);
    end if;
    if t in ('invoices','payments','company_settings') then
      execute format('create policy owner_update on public.%I for update to authenticated using (public.is_owner()) with check (public.is_owner())',t);
    end if;
  end loop;
end $$;
-- Column grants preserve company identity and server timestamps; DELETE is never granted.
grant insert(id,company_id,name) on public.pharmacies to authenticated;
grant insert(id,company_id,pharmacy_id,reference,amount,document_date,attachment_id,notes) on public.invoices, public.payments to authenticated;
grant insert(id,company_id,object_path,name,mime_type,size_bytes) on public.attachments to authenticated;
grant update(reference,amount,document_date,pharmacy_id,notes,attachment_id,is_deleted)
on public.invoices, public.payments to authenticated;
-- Owner may archive a record with UPDATE ... SET is_deleted=true.
-- Base tables retain archived rows for owner inspection; all business views exclude them.
create function public.guard_financial_update() returns trigger language plpgsql set search_path='' as $$
begin
  if old.is_deleted then raise exception 'Deleted records cannot be edited or restored'; end if;
  if new.id is distinct from old.id or new.company_id is distinct from old.company_id
     or new.created_at is distinct from old.created_at then raise exception 'Record identity and entry timestamp are immutable'; end if;
  new.updated_at := clock_timestamp();
  new.version := old.version + 1;
  if new.is_deleted then
    new.deleted_at := clock_timestamp();
    new.deleted_by := auth.uid();
  else
    new.deleted_at := null;
    new.deleted_by := null;
  end if;
  return new;
end $$;
revoke all on function public.guard_financial_update() from public;
create trigger financial_update before update on public.invoices for each row execute function public.guard_financial_update();
create trigger financial_update before update on public.payments for each row execute function public.guard_financial_update();
grant update(name,address,phone,invoice_notes,logo_id) on public.company_settings to authenticated;
create trigger audit_settings after update on public.company_settings for each row execute function public.audit_change();

create function public.guard_attachment() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.object_path <> auth.uid()::text || '/' || new.company_id || '/' || new.id::text then
    raise exception 'Invalid attachment path';
  end if;
  return new;
end $$;
create trigger attachment_path before insert on public.attachments for each row execute function public.guard_attachment();

-- Security invoker views preserve RLS; no cross joins between invoices and payments.
create view public.ledger_entries with (security_invoker=true) as
select i.id,i.company_id,i.pharmacy_id,'invoice'::text kind,i.reference,i.amount,i.document_date,i.created_at,i.attachment_id,i.notes,i.updated_at,i.version
from public.invoices i where not i.is_deleted
union all
select p.id,p.company_id,p.pharmacy_id,'payment'::text,p.reference,p.amount,p.document_date,p.created_at,p.attachment_id,p.notes,p.updated_at,p.version
from public.payments p where not p.is_deleted;
create view public.pharmacy_balances with (security_invoker=true) as
select p.id,p.company_id,p.name,
  coalesce(sum(e.amount) filter(where e.kind='invoice'),0) total_invoiced,
  coalesce(sum(e.amount) filter(where e.kind='payment'),0) total_paid,
  coalesce(sum(case when e.kind='invoice' then e.amount else -e.amount end),0) remaining
from public.pharmacies p left join public.ledger_entries e on e.pharmacy_id=p.id and e.company_id=p.company_id
group by p.id,p.company_id,p.name;
create view public.running_ledger with (security_invoker=true) as
select e.*,a.name attachment_name,
  sum(case when kind='invoice' then amount else -amount end) over(
    partition by e.company_id,pharmacy_id order by document_date,e.created_at,e.id,kind rows unbounded preceding
  ) running_balance
from public.ledger_entries e left join public.attachments a on a.id=e.attachment_id and a.company_id=e.company_id;
grant select on public.ledger_entries,public.running_ledger,public.pharmacy_balances to authenticated;

-- Single SQL snapshot prevents inconsistent balances and avoids PostgREST row limits.
create function public.company_snapshot(p_company text) returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object(
  'pharmacies',coalesce((select jsonb_agg(p order by p.name,p.id) from public.pharmacy_balances p where company_id=p_company),'[]'::jsonb),
  'ledger',coalesce((select jsonb_agg(e order by e.document_date,e.created_at,e.id,e.kind) from public.running_ledger e where company_id=p_company),'[]'::jsonb),
  'summary',(select jsonb_build_object('totalInvoiced',coalesce(sum(total_invoiced),0),'totalCollected',coalesce(sum(total_paid),0),'outstanding',coalesce(sum(remaining),0)) from public.pharmacy_balances where company_id=p_company)
) where public.is_owner() and p_company in ('delta','yafa') $$;
create function public.calculate_commission(p_company text,p_from date,p_to date) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare collected numeric;
begin
  if not public.is_owner() then raise exception 'Unauthorized'; end if;
  if p_company <> 'yafa' or p_company is null then raise exception 'Commission is only available for Yafa'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'Select a valid period'; end if;
  select coalesce(sum(amount),0) into collected from public.ledger_entries where company_id=p_company and kind='payment' and document_date between p_from and p_to;
  return jsonb_build_object('collected',collected,'commission',round(collected * 0.05,3));
end $$;
revoke all on function public.company_snapshot(text),public.calculate_commission(text,date,date) from public;
grant execute on function public.company_snapshot(text),public.calculate_commission(text,date,date) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ledger-private','ledger-private',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);
create policy ledger_read on storage.objects for select to authenticated using (
  bucket_id='ledger-private' and public.is_owner() and (storage.foldername(name))[1]=auth.uid()::text
  and (storage.foldername(name))[2] in ('delta','yafa')
);
create policy ledger_upload on storage.objects for insert to authenticated with check (
  bucket_id='ledger-private' and public.is_owner() and (storage.foldername(name))[1]=auth.uid()::text
  and (storage.foldername(name))[2] in ('delta','yafa')
);
-- No object UPDATE or DELETE: replacements use new UUID paths, keeping history intact.
commit;
