import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { sameOrigin, normalizeMobile } from '../src/lib/customerPortal.ts'
const source=readFileSync(new URL('../src/scripts/customer-portal.js',import.meta.url),'utf8')
const tick=()=>new Promise(r=>setImmediate(r))
test('only same-origin requests allowed; valid mobile normalization',()=>{
  const url='https://www.miamiknifeguy.com/api/customer-portal'
  assert.equal(sameOrigin(new Request(url,{method:'POST',headers:{origin:'https://www.miamiknifeguy.com','sec-fetch-site':'same-origin'}})),true)
  assert.equal(sameOrigin(new Request(url,{method:'POST',headers:{origin:'https://bad.example'}})),false)
  assert.equal(sameOrigin(new Request(url,{method:'POST'})),false)
  assert.equal(normalizeMobile('(305) 555-0142'),'+13055550142')
  assert.equal(normalizeMobile('invalid'),'')
})
test('mobile account UX: first visit, verification, registration, request, inventory, repeat, logout',async()=>{
  const dom=new JSDOM('<div id="mkg-portal" data-enabled="true" data-referral="DEMO1234" data-offer=""></div>',{url:'https://www.miamiknifeguy.com/account/',runScripts:'outside-only'})
  const win=dom.window, doc=win.document, requests=[]
  win.scrollTo=()=>{}
  let signedIn=false,registered=false,knives=[],service=[]
  win.fetch=async(_url,options)=>{
    const data=JSON.parse(options.body);requests.push(data)
    const ok=payload=>({ok:true,status:200,json:async()=>payload})
    if(data.action==='dashboard')return signedIn?ok({registered,firstName:registered?'Alex':'',lastName:'Cook',historyPending:false,requests:service,services:[],knives,rewards:[],rewardBalance:0,referralCode:'DEMO1234',membership:'standard'}):{ok:false,status:401,json:async()=>({error:'Please sign in.'})}
    if(data.action==='begin')return ok({sent:true})
    if(data.action==='verify'){signedIn=true;return ok({signedIn:true})}
    if(data.action==='register'){registered=true;return ok({saved:true})}
    if(data.action==='request'){service.push({service:data.service,date:'2026-12-25',status:'Requested',knifeCount:data.knifeCount});return ok({saved:true})}
    if(data.action==='knife'){knives.push({id:'a'.repeat(40),name:data.name,maker:data.maker,notes:data.notes,careNote:'Care note'});return ok({saved:true})}
    if(data.action==='logout'){signedIn=false;return ok({signedOut:true})}
    throw Error('unexpected action '+data.action)
  }
  const click=async act=>{const e=doc.querySelector('[data-act="'+act+'"]');assert(e,'missing '+act);e.click();await tick()}
  const submit=async(data)=>{const form=doc.querySelector('[data-form]');assert(form);for(const [key,value]of Object.entries(data))form.elements.namedItem(key).value=value;form.dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));await tick();await tick()}
  win.eval(source);await tick()
  assert.match(doc.body.textContent,/What does sharp/)
  await click('identify');await submit({phone:'3055550142'})
  assert.equal(requests.find(x=>x.action==='begin').referral,'DEMO1234')
  await submit({code:'246810'});assert.match(doc.body.textContent,/Nice to meet you/)
  await submit({firstName:'Alex',lastName:'Cook'});assert.match(doc.body.textContent,/Welcome, Alex/)
  await click('book');await submit({service:'Sharpening',knifeCount:'10',notes:'Sample'})
  assert.match(doc.body.textContent,/Requested/)
  await click('tab-knives');await click('add-knife');await submit({name:'Chef knife',maker:'Demo'})
  assert.match(doc.body.textContent,/Chef knife/);assert.match(doc.body.textContent,/Care note/)
  await click('tab-rewards');assert.match(doc.body.textContent,/DEMO1234/)
  // A second page load/scan queries the authenticated server, not client storage.
  win.dispatchEvent(new win.PageTransitionEvent('pageshow',{persisted:true}));await tick();assert.match(doc.body.textContent,/Welcome back, Alex/)
  await click('tab-account');await click('logout');assert.match(doc.body.textContent,/What does sharp/)
  dom.window.close()
})
test('gateway never accepts browser-supplied session or verification challenge',()=>{
  const api=readFileSync(new URL('../src/pages/api/customer-portal.ts',import.meta.url),'utf8')
  assert.match(api,/cookies.get\(SESSION_COOKIE\)/);assert.match(api,/cookies.get\(CHALLENGE_COOKIE\)/)
  assert(!api.includes('body.session'));assert(!api.includes('body.challenge'))
  assert.match(api,/sameOrigin\(request\)/);assert.match(api,/signedIn:true/);assert(!api.includes('json(result.data,result.status) // server token'))
})
