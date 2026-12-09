import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupServiceWorker } from "@/lib/pwa";

const register = vi.fn().mockResolvedValue({});
const unregister = vi.fn().mockResolvedValue(true);
const otherUnregister = vi.fn();
const getRegistrations = vi.fn().mockResolvedValue([
  { active: { scriptURL: "https://ledger.example/sw.js" }, unregister },
  { active: { scriptURL: "https://ledger.example/firebase-messaging-sw.js" }, unregister: otherUnregister },
]);
beforeEach(() => {
  vi.stubEnv("PROD", true);
  vi.stubGlobal("window", { self: 1, top: 1, location: { hostname: "delta-yafa-pharmacy-ledger.lovable.app", search: "" } });
  vi.stubGlobal("navigator", { serviceWorker: { register, getRegistrations } });
  vi.clearAllMocks();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("production-only PWA worker", () => {
  it("registers on the published origin", async () => {
    await setupServiceWorker();
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    expect(unregister).not.toHaveBeenCalled();
  });
  it("does not register in development and cleans only this app's worker", async () => {
    vi.stubEnv("PROD", false);
    await setupServiceWorker();
    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledOnce();
    expect(otherUnregister).not.toHaveBeenCalled();
  });
  it.each([
    "id-preview--project.lovable.app", "id-preview-6--project.lovable.app",
    "id-preview-a1b2--project.lovable.app", "preview-3--ledger.gpt-eng.com",
    "project--project-dev.lovable.app", "workspace.lovableproject.com",
    "workspace.lovableproject-dev.com", "beta.lovable.dev",
    "live--ef34abd0-4e91-4913-9505-9dd603406a20.workspace.lovable.app",
  ])("refuses built preview %s", async (hostname) => {
    window.location.hostname = hostname;
    await setupServiceWorker();
    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledOnce();
  });
  it("refuses an iframe", async () => {
    vi.stubGlobal("window", { self: 1, top: 2, location: { hostname: "ledger.example", search: "" } });
    await setupServiceWorker();
    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledOnce();
  });
  it("honours sw=off", async () => {
    window.location.search = "?sw=off";
    await setupServiceWorker();
    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledOnce();
  });
  it("allows a public custom domain with preview-like name", async () => {
    window.location.hostname = "preview-v2--ledger.example.com";
    await setupServiceWorker();
    expect(register).toHaveBeenCalledOnce();
  });
});
