// Optional advertising measurement for MKG gift-card pages only.
// Form data, payment credentials and bearer receipt/QR tokens are never passed to Meta.
export const PIXEL_ID = "1876134160255966";
const CONSENT_KEY = "mkgMetaGiftAdsConsent";
const PROD = new Set(["www.miamiknifeguy.com", "miamiknifeguy.com"]);
const active = new WeakSet();
const pageViews = new WeakSet();
const processed = new Set();

export function hasMetaConsent(win = window) {
  try {
    return PROD.has(win.location.hostname) && !win.navigator.globalPrivacyControl &&
      win.localStorage.getItem(CONSENT_KEY) === "yes";
  } catch { return false; }
}
export function setMetaConsent(allowed, win = window) {
  try {
    win.localStorage.setItem(CONSENT_KEY, allowed && !win.navigator.globalPrivacyControl ? "yes" : "no");
    if (!allowed && active.has(win)) win.fbq?.("consent", "revoke");
  } catch { /* storage blocked: default to off */ }
  return hasMetaConsent(win);
}
function ready(win) {
  if (!hasMetaConsent(win) || win.location.hash) return false;
  if (active.has(win)) { win.fbq("consent", "grant"); return true; }
  // Do not take over another integration that might already be installed.
  if (win.fbq) return false;
  const fbq = function () {
    fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
  };
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  win.fbq = win._fbq = fbq;
  // Disable automatic event configuration and never pass advanced matching fields.
  fbq("consent", "grant");
  fbq("set", "autoConfig", false, PIXEL_ID);
  fbq("init", PIXEL_ID);
  const script = win.document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  script.referrerPolicy = "no-referrer";
  win.document.head.appendChild(script);
  active.add(win);
  return true;
}
export function metaGiftPageView(win = window) {
  try {
    if (!ready(win) || pageViews.has(win)) return false;
    win.fbq("trackSingle", PIXEL_ID, "PageView");
    pageViews.add(win);
    return true;
  } catch { return false; }
}
export async function metaGiftPurchase(orderId, status, win = window) {
  try {
    if (!hasMetaConsent(win) || win.location.hash || status?.status !== "paid" ||
      !/^[0-9a-f-]{36}$/i.test(orderId || "") || !Number.isInteger(status.quantity) ||
      status.quantity < 1 || status.quantity > 5 || status.paidCents !== status.quantity * 10000) return false;
    const hash = Array.from(new Uint8Array(await win.crypto.subtle.digest("SHA-256",
      new TextEncoder().encode("mkg-meta-gift-v1:" + orderId)))).map(n => n.toString(16).padStart(2, "0")).join("");
    const eventId = "mkg-gift-" + hash;
    const dedupKey = "mkgMetaPurchase:" + hash;
    if (processed.has(eventId) || win.localStorage.getItem(dedupKey) === "1" || !ready(win)) return false;
    processed.add(eventId);
    win.fbq("trackSingle", PIXEL_ID, "Purchase", {
      value: status.paidCents / 100, currency: "USD", num_items: status.quantity,
      content_type: "product", content_ids: ["mkg-sharpening-gift-card"]
    }, { eventID: eventId });
    try { win.localStorage.setItem(dedupKey, "1"); } catch { /* in-page dedup still applies */ }
    return true;
  } catch { return false; }
}
