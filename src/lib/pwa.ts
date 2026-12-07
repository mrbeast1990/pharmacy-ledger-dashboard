// The only service-worker registrar. Production published app only; never in dev, iframes or Lovable previews.
const SW_URL = "/sw.js";

function isRefusedContext(): boolean {
  if (!import.meta.env.PROD) return true;
  if (window.self !== window.top) return true;
  const host = window.location.hostname.toLowerCase();
  const label = host.split(".")[0] ?? "";
  const previewDomain = /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
  if (previewDomain && /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label)) return true;
  if (previewDomain && /^project--[a-z0-9-]+-dev$/.test(label)) return true;
  if (host === "lovableproject.com" || host.endsWith(".lovableproject.com")) return true;
  if (host === "lovableproject-dev.com" || host.endsWith(".lovableproject-dev.com")) return true;
  if (host === "beta.lovable.dev" || host.endsWith(".beta.lovable.dev")) return true;
  if (new URLSearchParams(window.location.search).get("sw") === "off") return true;
  return false;
}

async function unregisterAppWorkers() {
  const regs = await navigator.serviceWorker.getRegistrations();
  const isApp = (w: ServiceWorker | null) => !!w && new URL(w.scriptURL).pathname === SW_URL;
  await Promise.allSettled(regs.filter((r) => isApp(r.active) || isApp(r.installing) || isApp(r.waiting)).map((r) => r.unregister()));
}

export async function setupServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    if (isRefusedContext()) { await unregisterAppWorkers(); return; }
    const registration = await navigator.serviceWorker.register(SW_URL, { scope: "/" });
    try {
      const cache = await caches.open(`workbox-runtime-${registration.scope}`);
      const path = window.location.pathname;
      if (!path.startsWith("/auth") && !(await cache.match(path))) await cache.add(path);
    } catch { /* ignore */ }
  } catch { /* ignore */ }
}
