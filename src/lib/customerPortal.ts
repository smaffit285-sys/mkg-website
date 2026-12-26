import { getVercelOidcToken } from "@vercel/oidc";

export const SESSION_COOKIE = "__Host-mkg_customer";
export const CHALLENGE_COOKIE = "__Host-mkg_verify";
export const portalCookieOptions = { path: "/", secure: true, httpOnly: true, sameSite: "lax" as const };
export const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
export const normalizeMobile = (value: unknown) => {
  const digits = typeof value === "string" ? value.replace(/\D/g, "") : "";
  if (/^[2-9]\d{9}$/.test(digits)) return "+1" + digits;
  if (/^1[2-9]\d{9}$/.test(digits)) return "+" + digits;
  return "";
};
export function portalConfigured() {
  return process.env.MKG_PORTAL_ENABLED === "true" && Boolean(process.env.MKG_CRM_INGEST_URL);
}
export async function portalEngine(payload: Record<string, unknown>) {
  if (!portalConfigured()) return { status: 503, data: { error: "Private access is not available yet." } };
  const url = new URL(process.env.MKG_CRM_INGEST_URL!);
  if (url.protocol !== "https:") throw new Error("Portal configuration requires HTTPS");
  url.pathname = "/api/customer-portal"; url.search = ""; url.hash = "";
  const response = await fetch(url, { method: "POST", redirect: "error",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + await getVercelOidcToken() },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(25000) });
  return { status: response.status, data: await response.json() };
}
export function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin &&
    request.headers.get("sec-fetch-site") !== "cross-site";
}
