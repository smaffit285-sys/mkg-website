import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { initRequestForms } from '../src/scripts/request-form.js';
import { initQuickIntakes } from '../src/scripts/quick-intake.js';

function quickPage(route = 'book/home/', search = '') {
  const html = readFileSync(`.vercel/output/static/${route}index.html`, 'utf8');
  const dom = new JSDOM(html, { url: `https://www.miamiknifeguy.com/${route}${search}` });
  const { document: doc } = dom.window;
  initQuickIntakes(doc);
  const form = doc.querySelector('[data-quick-form]');
  return { dom, win: dom.window, doc, form, shell: doc.querySelector('[data-mkg-quick-intake]') };
}
function classicPage(route) {
  const html = readFileSync(`.vercel/output/static/${route}index.html`, 'utf8');
  const dom = new JSDOM(html, { url: `https://www.miamiknifeguy.com/${route}` });
  initRequestForms(dom.window.document);
  return { dom, doc: dom.window.document, form: dom.window.document.querySelector('[data-mkg-request-form]') };
}
function choose(win, form, name, chosen) {
  const control = form.querySelector(`[name="${name}"][value="${chosen}"]`);
  assert(control, `missing ${name}=${chosen}`);
  control.checked = true;
  control.dispatchEvent(new win.Event('change', { bubbles: true }));
}
function next(shell, step) {
  shell.querySelector(`[data-step="${step}"] [data-next]`).click();
}
function setPhotos(win, form, files) {
  const input = form.elements.namedItem('photos');
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new win.Event('change', { bubbles: true }));
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('home cook is preselected and can request service with only a name, phone and handoff', async () => {
  const { win, form, shell } = quickPage();
  assert.equal(shell.querySelectorAll('[data-step]').length, 2);
  assert.equal(form.elements.namedItem('customerRole').value, 'home');

  next(shell, 1);
  assert.equal(shell.querySelector('[data-step="2"]').hidden, false);
  form.elements.namedItem('name').value = 'Test Customer';
  form.elements.namedItem('phone').value = '3055550100';
  // No transport selected: workshop handoff is the default.
  let saved;
  win.fetch = async (url, options) => { saved = JSON.parse(options.body); return { ok: true, json: async () => ({ ok: true }) }; };
  const fallback = shell.querySelector('[data-sms-fallback]');
  let opened = '';
  fallback.click = () => { opened = fallback.href; };
  form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.match(opened, /^sms:\+13059095773/);
  assert.equal(saved.contact.name, 'Test Customer');
  assert.equal(saved.contact.phone, '3055550100');
  assert.equal(saved.details.customerRole, 'home');
  assert.equal(saved.details.handoffPreference, 'shop_dropoff');
  assert.equal(saved.details.knifeVolume, undefined);
});

test('culinary pro branches to personal or restaurant; restaurant fields appear only when applicable', () => {
  const { win, form, shell } = quickPage();

  choose(win, form, 'customerRole', 'pro_personal');
  assert.equal(form.elements.namedItem('roleGate').value, 'pro');

  assert.equal(shell.querySelector('[data-restaurant-details]').hidden, true);

  choose(win, form, 'customerRole', 'restaurant');

  assert.equal(shell.querySelector('[data-restaurant-details]').hidden, false);
  form.elements.namedItem('knifeVolumeRange').value = '11-19';
  form.elements.namedItem('knifeVolumeRange').dispatchEvent(new win.Event('change', { bubbles: true }));
  choose(win, form, 'otherEquipment', 'yes');
  assert.equal(shell.querySelector('[data-equipment-details]').hidden, false);
  next(shell, 1);
  assert.equal(shell.querySelector('[data-step="2"]').hidden, false);
  shell.querySelector('[data-back]').click();
  assert.equal(shell.querySelector('[data-step="1"]').hidden, false);
  assert.equal(form.elements.namedItem('customerRole').value, 'restaurant');
  next(shell, 1);
  assert.equal(shell.querySelector('[data-business-field]').hidden, false);
  assert.equal(form.elements.namedItem('business').required, true);
  const pickup = form.elements.namedItem('pickupRequested'); pickup.checked = true; pickup.dispatchEvent(new win.Event('change',{bubbles:true}));
  assert.equal(shell.querySelector('[data-pickup-fields]').hidden, false);
  assert.equal(form.elements.namedItem('address').required, true);
  assert.equal(form.elements.namedItem('knifeVolume').value, '15');
});

test('restaurant entry preselects an editable role', () => {
  const { form, shell } = quickPage('book/restaurant/', '?intent=sharp-after-dark&ref=SEAN-123');
  assert.equal(shell.querySelector('[data-step="1"]').hidden, false);
  assert.equal(form.querySelector('[name="customerRole"][value="restaurant"]').checked, true);
  assert.equal(form.elements.namedItem('source').value, 'public_book_restaurant_sharp_after_dark');
  assert.equal(form.elements.namedItem('referralCode').value, 'SEAN-123');
  choose(form.ownerDocument.defaultView, form, 'customerRole', 'pro_personal');
  assert.equal(shell.querySelector('[data-restaurant-details]').hidden, true);
  assert.equal(form.elements.namedItem('serviceType').value, 'home_knives');

});

test('mail-in requires a photo, omits local handoff, and saves original photos before optional text', async () => {
  const { win, form, shell } = quickPage('book/mail-in/');
  next(shell, 1);
  assert.match(shell.querySelector('[data-status]').textContent, /who the service is for/);
  choose(win, form, 'customerRole', 'home');

  next(shell, 1);
  assert.match(shell.querySelector('[data-status]').textContent, /at least one photo/);
  const files = [new win.File(['front'], 'front.jpg', { type: 'image/jpeg' })];
  setPhotos(win, form, files);
  next(shell, 1);
  assert.equal(shell.querySelector('[data-step="2"]').hidden, false);
  assert.equal(form.querySelector('[name="handoffPreference"]').value, 'mail_in');
  form.elements.namedItem('name').value = 'Mail Customer';
  form.elements.namedItem('phone').value = '3055550100';
  win.navigator.canShare = () => true;
  let shared = false, photoPayload, eventPayload;
  win.navigator.share = async () => { shared = true; };
  win.fetch = async (url, options) => {
    const payload=JSON.parse(options.body);
    if(url==='/api/crm-photo'){photoPayload=payload;return {ok:true,json:async()=>({saved:true,complete:true})};}
    eventPayload=payload;
    return {ok:true,json:async()=>({saved:true,savedPhotos:1})};
  };
  form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  for(let i=0;i<20&&!eventPayload;i++) await new Promise(resolve=>setTimeout(resolve,10));
  await settle();
  assert.equal(shared,false);
  assert.equal(photoPayload.data,Buffer.from('front').toString('base64'));
  assert.deepEqual(eventPayload.photoSlots,[0]);
  assert.equal(eventPayload.eventId,photoPayload.eventId);
  assert.match(shell.querySelector('[data-status]').textContent, /original photo\(s\) saved/);
  assert.equal(shell.querySelector('[data-sms-fallback]').hidden,false);
});

test('failed original photo upload offers explicit retry and SMS backup', async () => {
  const { win, form, shell } = quickPage('send-photos/');
  choose(win, form, 'customerRole', 'home');

  setPhotos(win, form, [new win.File(['front'], 'front.jpg', { type: 'image/jpeg' })]);
  next(shell, 1);
  form.elements.namedItem('name').value = 'Photo Customer';
  form.elements.namedItem('phone').value = '3055550100';
  win.fetch = async () => ({ok:false,json:async()=>({error:'upload failed'})});
  form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  for(let i=0;i<20&&shell.querySelector('[data-send]').disabled;i++) await new Promise(resolve=>setTimeout(resolve,10));
  assert.match(shell.querySelector('[data-status]').textContent, /photos could not be saved/);
  assert.equal(shell.querySelector('[data-send]').disabled,false);
  assert.match(shell.querySelector('[data-sms-fallback]').href, /^sms:\+13059095773/);
});

test('service chooser preserves referral context on every service path',()=>{
  const html=readFileSync('.vercel/output/static/book/index.html','utf8');
  const dom=new JSDOM(html,{url:'https://www.miamiknifeguy.com/book/?ref=REF-123',runScripts:'outside-only'});
  dom.window.matchMedia=()=>({addEventListener(){}});
  dom.window.eval(readFileSync('src/scripts/interactions.js','utf8'));
  const choices=[...dom.window.document.querySelectorAll('nav.booking-choices .booking-choice')];
  assert.equal(choices.length,10);
  const whiteGlove = choices.find(choice => new URL(choice.href).hash === '#signature-care');
  assert.ok(whiteGlove, 'White Glove care is offered as a service path');
  assert.equal(new URL(whiteGlove.href).pathname, '/one-time-sharpening/');
  for(const choice of choices) assert.equal(new URL(choice.href).searchParams.get('ref'),'REF-123');
  dom.window.close();
});

test('navigation menu announces its state and Escape returns focus',()=>{
  const html=readFileSync('.vercel/output/static/book/index.html','utf8');
  const dom=new JSDOM(html,{url:'https://www.miamiknifeguy.com/book/',runScripts:'outside-only'});
  dom.window.matchMedia=()=>({addEventListener(){}});
  dom.window.eval(readFileSync('src/scripts/interactions.js','utf8'));
  const doc=dom.window.document, button=doc.getElementById('mkg-hamburger');
  button.click();
  assert.equal(button.getAttribute('aria-expanded'),'true');
  assert.equal(button.getAttribute('aria-label'),'Close navigation menu');
  doc.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(button.getAttribute('aria-expanded'),'false');
  assert.equal(doc.activeElement,button);
  dom.window.close();
});

test('visible standalone pages expose their content and links to assistive technology',()=>{
  for (const route of ['reviews','proof','about']) {
    const dom=new JSDOM(readFileSync(`.vercel/output/static/${route}/index.html`,'utf8'));
    const panel=dom.window.document.querySelector('.panel');
    assert.notEqual(panel.getAttribute('aria-hidden'),'true',route);
    for(const link of panel.querySelectorAll('a[href]')) assert.equal(link.closest('[aria-hidden="true"]'),null,route);
    dom.window.close();
  }
});

test('coded referral routes preserve attribution through header and footer booking links',()=>{
  const html=readFileSync('.vercel/output/static/r/index.html','utf8');
  const dom=new JSDOM(html,{url:'https://www.miamiknifeguy.com/r/FRIEND-123/',runScripts:'outside-only'});
  dom.window.matchMedia=()=>({addEventListener(){}});
  dom.window.eval(readFileSync('src/scripts/interactions.js','utf8'));
  for(const link of dom.window.document.querySelectorAll('a[href^="/book/"]')) assert.equal(new URL(link.href).searchParams.get('ref'),'FRIEND-123');
  dom.window.close();
});

test('offer links preserve intent while keeping the short form', () => {
  const club = quickPage('book/home/', '?intent=club');
  assert.equal(club.form.elements.namedItem('offerIntent').value, 'club');
  assert.equal(club.form.elements.namedItem('serviceType').value, 'knife_club');
  const oneTime = quickPage('book/home/', '?intent=one-time');
  assert.equal(oneTime.form.elements.namedItem('source').value, 'public_book_home_one_time');
  const steak = quickPage('book/restaurant/', '?intent=steak-knives');
  assert.equal(steak.form.elements.namedItem('requestType').value, 'steak_knives');
});

test('general contact questions use a CRM-backed request form',()=>{
  const {form}=classicPage('contact/');
  assert.equal(form.id,'contact-request');
  assert.equal(form.elements.source.value,'public_contact');
  assert.equal(form.elements.question.required,true);
});

test('transportation options are independent and White Glove is preselected only on request',()=>{
  const {win,form,shell}=quickPage('book/home/','?intent=white-glove');
  assert.equal(form.elements.namedItem('whiteGloveRequested').checked,true);
  const pickup=form.elements.namedItem('pickupRequested'),delivery=form.elements.namedItem('deliveryRequested');
  const toggle=(control,checked)=>{control.checked=checked;control.dispatchEvent(new win.Event('change',{bubbles:true}));};
  assert.equal(form.elements.namedItem('handoffPreference').value,'shop_dropoff');
  toggle(delivery,true);assert.equal(form.elements.namedItem('handoffPreference').value,'delivery_only');
  toggle(pickup,true);assert.equal(form.elements.namedItem('handoffPreference').value,'pickup_return');
  toggle(delivery,false);assert.equal(form.elements.namedItem('handoffPreference').value,'pickup_only');
  toggle(pickup,false);assert.equal(form.elements.namedItem('handoffPreference').value,'shop_dropoff');
  assert.equal(shell.querySelector('[data-pickup-fields]').hidden,true);
});

test('finish and care requests reach the CRM and prepared text independently of corrective work', async () => {
  const {win,form,shell}=quickPage('book/home/','?intent=whetstone-finish');
  assert.equal(form.elements.namedItem('whetstoneFinishRequested').checked,true);
  assert.equal(form.elements.namedItem('whiteGloveRequested').checked,false);
  choose(win,form,'customerRole','home');

  choose(win,form,'whiteGloveRequested','yes');
  form.elements.namedItem('notes').value='Whetstone finish on the santoku. Check its chipped tip.';
  next(shell,1);
  form.elements.namedItem('name').value='Test Customer';
  form.elements.namedItem('phone').value='3055550100';
  let saved;
  win.fetch=async (_url,options)=>{
    saved=JSON.parse(options.body);
    return {ok:true,json:async()=>({ok:true})};
  };
  const fallback=shell.querySelector('[data-sms-fallback]');
  fallback.click=()=>{};
  form.dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));
  await settle();
  assert.equal(saved.details.whetstoneFinishRequested,'yes');
  assert.equal(saved.details.whiteGloveRequested,'yes');
  assert.match(saved.details.notes,/chipped tip/);
  const message=decodeURIComponent(fallback.href);
  assert.match(message,/Whetstone Finish requested \(from \$30 total per knife\)/);
  assert.match(message,/Detail Care requested \(\+\$10 per knife\)/);
  assert.match(message,/chipped tip/);
});

test('gift and home pages retire the holiday offer and keep service links', () => {
  const read = path => new JSDOM(readFileSync('.vercel/output/static/' + path + 'index.html', 'utf8')).window.document;
  const home = read('');
  const gift = read('gift-cards/');
  assert.doesNotMatch(gift.body.textContent, /Christmas|December 25|\$150/);
  assert.ok(gift.querySelector('a[href="sms:+13059095773"]'));
  assert.ok(gift.querySelector('a[href="/book/"]'));
  assert.ok(home.querySelector('a[href="/gift-cards/"]'));
  assert.equal(home.querySelector('.ticker-outer, .holiday-banner'), null);
  assert.deepEqual([...home.querySelectorAll('.mkg-glide-cta a')].map(a => a.getAttribute('href')), ['/book/', '/send-photos/']);
});
