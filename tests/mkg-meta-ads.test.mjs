import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { PIXEL_ID, hasMetaConsent, setMetaConsent, metaGiftPageView, metaGiftPurchase } from "../src/scripts/mkg-meta-ads.mjs";
function mock(hostname="www.miamiknifeguy.com"){
  const values=new Map(), loads=[];
  return { location:{hostname,hash:""}, navigator:{}, crypto:webcrypto, loads,
    localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},
    document:{createElement:()=>({}),head:{appendChild:s=>loads.push(s.src)}} };
}
const calls=w=>w.fbq?.queue.map(x=>Array.from(x))||[];
test("off by default; no external script until opt-in; opt-out revokes",()=>{
  const w=mock();
  assert.equal(hasMetaConsent(w),false); assert.equal(metaGiftPageView(w),false); assert.equal(w.loads.length,0);
  assert.equal(setMetaConsent(true,w),true); assert.equal(metaGiftPageView(w),true);
  assert.equal(metaGiftPageView(w),false); assert.equal(w.loads.length,1);
  assert(calls(w).some(x=>x[0]==="trackSingle"&&x[1]===PIXEL_ID&&x[2]==="PageView"));
  setMetaConsent(false,w); assert.equal(hasMetaConsent(w),false);
  assert(calls(w).some(x=>x[0]==="consent"&&x[1]==="revoke"));
});
test("preview environments, GPC and private fragment URLs never initialize",()=>{
  const preview=mock("preview.vercel.app");setMetaConsent(true,preview);assert.equal(metaGiftPageView(preview),false);
  const gpc=mock();gpc.navigator.globalPrivacyControl=true;assert.equal(setMetaConsent(true,gpc),false);
  const w=mock();setMetaConsent(true,w);w.location.hash="#order=private&key=secret";assert.equal(metaGiftPageView(w),false);
  assert.equal(w.loads.length,0);
});
test("Purchase requires consent, paid status, exact amount and a clean URL; deduplicates",async()=>{
  const w=mock(), id="12345678-1234-4234-9234-123456789abc", paid={status:"paid",quantity:2,paidCents:20000,email:"secret@example.com"};
  assert.equal(await metaGiftPurchase(id,paid,w),false);
  setMetaConsent(true,w);
  assert.equal(await metaGiftPurchase(id,{...paid,status:"reserved"},w),false);
  assert.equal(await metaGiftPurchase(id,{...paid,paidCents:30000},w),false);
  w.location.hash="#private";assert.equal(await metaGiftPurchase(id,paid,w),false);w.location.hash="";
  assert.equal(await metaGiftPurchase(id,paid,w),true);assert.equal(await metaGiftPurchase(id,paid,w),false);
  const purchase=calls(w).filter(x=>x[2]==="Purchase");
  assert.equal(purchase.length,1);assert.equal(purchase[0][3].value,200);assert.equal(purchase[0][3].num_items,2);
  assert(!JSON.stringify(purchase).includes("secret@example.com"));assert(!JSON.stringify(purchase).includes(id));
});
