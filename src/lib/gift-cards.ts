import { getVercelOidcToken } from "@vercel/oidc";
export async function giftEngine(payload: Record<string, unknown>) {
  const intake = process.env.MKG_CRM_INGEST_URL || import.meta.env.MKG_CRM_INGEST_URL;
  if (!intake) return { status: 503, data: { error: "Gift card checkout is not configured." } };
  const url = new URL(intake);
  url.pathname = "/api/gift-cards"; url.search = ""; url.hash = "";
  const token = await getVercelOidcToken();
  const response = await fetch(url, { method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + token}, body: JSON.stringify(payload), signal: AbortSignal.timeout(25000) });
  return { status: response.status, data: await response.json() };
}
