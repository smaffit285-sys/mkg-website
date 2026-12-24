import { CRM_MAX_PHOTO_BYTES } from "./crm-photo-upload.js";
import { captureRequestForm } from './crm-capture.js';
import { canSharePhotos, messageLink } from './request-form.js';

const MKG_PHONE = '(305) 909-5773';
const MAX_PHOTOS = 4;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

function value(form, name) {
  const field = form.elements.namedItem(name);
  return field && 'value' in field ? String(field.value || '').trim() : '';
}
function selected(form, name) {
  if (name === 'customerRole' && form.querySelector('[name="roleGate"][value="home"]')?.checked) return 'home';
  return form.querySelector(`[name="${name}"]:checked`)?.value || '';
}
function photos(form) {
  return [...(form.elements.namedItem('photos')?.files || [])];
}
function labelForRole(role) {
  return role === 'restaurant' ? 'Restaurant or commercial kitchen' : role === 'pro_personal' ? 'Culinary pro · personal knives' : 'Home cook';
}
function buildQuickMessage(form, mode, includePhotos) {
  const role = selected(form, 'customerRole');
  const lines = [
    'Miami Knife Guy — service request',
    `Name: ${value(form, 'name')}`,
    `Phone: ${value(form, 'phone')}`,
    `For: ${labelForRole(role)}`,
  ];
  if (value(form, 'business')) lines.push(`Business: ${value(form, 'business')}`);
  if (mode === 'mail_in') lines.push('Handoff: Mail-in request — awaiting approval');
  else lines.push(`Handoff: ${{pickup_return:'Pickup and delivery',pickup_only:'Pickup only; customer collects',delivery_only:'Customer drops off; MKG delivers',shop_dropoff:'Workshop drop-off and collection'}[value(form,'handoffPreference')] || 'Workshop appointment'}`);
  if (role === 'restaurant' && value(form, 'commercialCadence')) lines.push(`Service interval: ${form.elements.namedItem('commercialCadence').selectedOptions[0]?.textContent?.trim()}`);
  if (role === 'restaurant' && value(form, 'commercialCadence') === 'every_two_months' && value(form, 'commercialMonthCycle')) lines.push(`Cycle: ${value(form, 'commercialMonthCycle')} months`);
  if (role !== 'restaurant' && form.elements.namedItem('whetstoneFinishRequested')?.checked) lines.push('Whetstone Finish requested (from $30 total per knife)');
  if (role !== 'restaurant' && form.elements.namedItem('whiteGloveRequested')?.checked) lines.push('Detail Care requested (+$10 per knife)');
  if (value(form, 'careInstructions')) lines.push(`Care instructions: ${value(form, 'careInstructions')}`);
  if (role === 'restaurant' && value(form, 'knifeVolumeRange')) lines.push(`Approximate knives: ${form.elements.namedItem('knifeVolumeRange').selectedOptions[0]?.textContent?.trim() || value(form, 'knifeVolumeRange')}`);
  if (role === 'restaurant' && selected(form, 'otherEquipment') === 'yes') lines.push(`Other kitchen equipment: ${value(form, 'equipmentDetails') || 'Yes — discuss with Sean'}`);
  if (value(form, 'handoffPreference') !== 'shop_dropoff' && value(form, 'address')) lines.push(`Service address: ${value(form, 'address')}`);
  if (value(form, 'availability')) lines.push(`Availability: ${value(form, 'availability')}`);
  if (form.elements.namedItem('rushRequested')?.checked) lines.push(`Rush requested: ${value(form, 'neededBy') || 'Date to discuss'}`);
  if (value(form, 'offerIntent')) lines.push(`Service interest: ${value(form, 'offerIntent').replaceAll('-', ' ')}`);
  if (value(form, 'requestType')) lines.push(`Specialty: ${value(form, 'requestType').replaceAll('_', ' ')}`);
  if (value(form, 'notes')) lines.push(`Notes: ${value(form, 'notes')}`);
  if (includePhotos) lines.push(`Photos: ${photos(form).length} included`);
  return lines.join('\n');
}

export function initQuickIntakes(doc) {
  const win = doc.defaultView;
  if (!win) return;
  const params = new URLSearchParams(win.location.search);
  for (const shell of doc.querySelectorAll('[data-mkg-quick-intake]')) {
    if (shell.dataset.ready === 'true') continue;
    shell.dataset.ready = 'true';
    const form = shell.querySelector('[data-quick-form]');
    const mode = shell.dataset.mode;
    const steps = [...shell.querySelectorAll('[data-step]')];
    const status = shell.querySelector('[data-status]');
    const sendButton = shell.querySelector('[data-send]');
    const fallbackLink = shell.querySelector('[data-sms-fallback]');
    const progress = [...shell.querySelectorAll('[data-progress]')];
    const roleControls = [...form.querySelectorAll('[name="customerRole"]')];
    const roleGateControls = [...form.querySelectorAll('[name="roleGate"]')];
    const proChoices = shell.querySelector('[data-pro-choices]');
    const businessField = shell.querySelector('[data-business-field]');
    const restaurantDetails = shell.querySelector('[data-restaurant-details]');
    const equipmentDetails = shell.querySelector('[data-equipment-details]');
    const pickupFields = shell.querySelector('[data-pickup-fields]');
    const neededBy = shell.querySelector('[data-needed-by]');
    const photoCount = shell.querySelector('[data-photo-count]');
    const photoInput = form.elements.namedItem('photos');
    let step = 1;

    const intent = (params.get('intent') || '').slice(0,80);
    form.elements.namedItem('offerIntent').value = intent;
    form.elements.namedItem('referralCode').value = (params.get('ref') || '').slice(0,100);
    form.elements.namedItem('requestType').value = (params.get('service') || (intent === 'steak-knives' ? 'steak_knives' : intent === 'thinning' ? 'thinning' : '')).slice(0,80);
    if (mode === 'restaurant' && intent === 'sharp-after-dark') form.elements.namedItem('source').value = 'public_book_restaurant_sharp_after_dark';
    if (mode === 'restaurant' && intent === 'steak-knives') form.elements.namedItem('source').value = 'public_book_restaurant_steak_knives';
    if (mode === 'home' && intent === 'one-time') form.elements.namedItem('source').value = 'public_book_home_one_time';
    if (mode === 'home' && intent === 'club') {
      form.elements.namedItem('source').value = 'public_book_home_club';
      form.elements.namedItem('serviceType').value = 'knife_club';
    }
    if (intent === 'white-glove' || intent === 'white-glove-custom') shell.querySelector('[data-white-glove]').open = true;
    if (intent === 'detail-care' || intent === 'white-glove') form.elements.namedItem('whiteGloveRequested').checked = true;
    if (intent === 'whetstone-finish') form.elements.namedItem('whetstoneFinishRequested').checked = true;
    if (intent === 'door-to-door' && mode !== 'mail_in') { form.elements.namedItem('pickupRequested').checked = true; form.elements.namedItem('deliveryRequested').checked = true; }
    if (mode === 'restaurant') {
      form.querySelector('[name="roleGate"][value="pro"]').checked = true;
      form.querySelector('[name="customerRole"][value="restaurant"]').checked = true;
      step = 2;
      form.elements.namedItem('pickupRequested').checked = true;
      form.elements.namedItem('deliveryRequested').checked = true;
    }

    function setStatus(message) { status.textContent = message; }
    function updateRole() {
      const gate = selected(form, 'roleGate');
      proChoices.hidden = gate !== 'pro';
      form.querySelector('[data-role-value]').value = gate === 'home' ? 'home' : '';
      const restaurant = selected(form, 'customerRole') === 'restaurant';
      businessField.hidden = !restaurant;
      businessField.querySelector('input').required = restaurant;
      businessField.querySelector('input').disabled = !restaurant;
      restaurantDetails.hidden = !restaurant;
      for (const control of restaurantDetails.querySelectorAll('select,input')) control.disabled = !restaurant;
      if (!restaurant) equipmentDetails.hidden = true;
      const careOptions = shell.querySelector('[data-care-options]');
      careOptions.hidden = restaurant;
      careOptions.disabled = restaurant;
      for (const control of careOptions.querySelectorAll('input')) control.disabled = restaurant;
      const pickupRate = shell.querySelector('[data-pickup-rate]');
      if (pickupRate) pickupRate.textContent = restaurant ? 'Scheduled commercial collection and delivery; $80 minimum service visit. Sean confirms the service plan.' : '$1 per driving mile, $15 minimum per visit. Choose either or both. Otherwise, visit the workshop by appointment.';
      const localTravel = shell.querySelector('[data-local-travel]'); if (localTravel) localTravel.hidden = restaurant;
      const cycle = shell.querySelector('[data-month-cycle]');
      const showCycle = restaurant && value(form,'commercialCadence') === 'every_two_months';
      cycle.hidden = !showCycle; cycle.querySelector('select').disabled = !showCycle;
      if (mode === 'home' || mode === 'restaurant') {
        form.elements.namedItem('serviceType').value = restaurant ? 'restaurant' : mode === 'home' && intent === 'club' ? 'knife_club' : 'home_knives';
        form.elements.namedItem('source').value = restaurant
          ? mode === 'restaurant' && intent === 'sharp-after-dark' ? 'public_book_restaurant_sharp_after_dark' : mode === 'restaurant' && intent === 'steak-knives' ? 'public_book_restaurant_steak_knives' : 'public_book_restaurant'
          : mode === 'home' && intent === 'club' ? 'public_book_home_club' : mode === 'home' && intent === 'one-time' ? 'public_book_home_one_time' : 'public_book_home';
      }
    }
    function updateVolume() {
      const estimates = { '1-10': '5', '11-19': '15', '20-50': '35', '51-plus': '75', unsure: '' };
      form.elements.namedItem('knifeVolume').value = estimates[value(form, 'knifeVolumeRange')] || '';
    }
    function updateEquipment() {
      const visible = selected(form, 'otherEquipment') === 'yes' && selected(form, 'customerRole') === 'restaurant';
      equipmentDetails.hidden = !visible;
      equipmentDetails.querySelector('input').disabled = !visible;
    }
    function updateHandoff() {
      if (!pickupFields) return;
      const collect = form.elements.namedItem('pickupRequested').checked;
      const deliver = form.elements.namedItem('deliveryRequested').checked;
      form.elements.namedItem('handoffPreference').value = collect && deliver ? 'pickup_return' : collect ? 'pickup_only' : deliver ? 'delivery_only' : 'shop_dropoff';
      const pickup = collect || deliver;
      const estimate = shell.querySelector('[data-travel-preview]'); if (estimate) estimate.textContent = '';
      pickupFields.hidden = !pickup;
      for (const input of pickupFields.querySelectorAll('input')) { input.disabled = !pickup; input.required = pickup; }
    }
    function updateRush() {
      const rush = form.elements.namedItem('rushRequested').checked;
      neededBy.hidden = !rush;
      const date = neededBy.querySelector('input');
      date.disabled = !rush;
      date.required = rush;
    }
    function updatePhotos() {
      const files = photos(form);
      photoCount.textContent = files.length ? `${files.length} photo${files.length === 1 ? '' : 's'} selected` : mode === 'mail_in' ? 'Add at least one photo; up to four total.' : 'Choose up to four photos, or continue without one.';
      const shareable = canSharePhotos(win.navigator, files, 'Miami Knife Guy request');
      sendButton.textContent = files.length ? 'Send request & photos' : 'Text Sean';
    }
    function showStep(next, focus = false) {
      step = next;
      for (const panel of steps) panel.hidden = Number(panel.dataset.step) !== next;
      for (const item of progress) {
        const n = Number(item.dataset.progress);
        item.classList.toggle('is-active', n === next);
        item.classList.toggle('is-complete', n < next);
      }
      if (focus) steps[next - 1].querySelector('h3')?.focus();
      setStatus('');
    }
    function invalid(message, control) {
      setStatus(message);
      control?.focus();
      return false;
    }
    function validate(n) {
      if (n === 1) {
        if (!selected(form, 'roleGate')) return invalid('Choose home cook or culinary pro.', roleGateControls[0]);
        if (selected(form, 'roleGate') === 'pro' && !selected(form, 'customerRole')) return invalid('Choose personal knives or restaurant service.', roleControls[0]);
      }
      if (n === 2) {
        if (selected(form, 'customerRole') === 'restaurant') {
          if (!value(form, 'knifeVolumeRange')) return invalid('Choose an approximate knife count, or Not sure yet.', form.elements.namedItem('knifeVolumeRange'));
          if (!selected(form, 'otherEquipment')) return invalid('Select Yes or No for other kitchen equipment.', form.querySelector('[name="otherEquipment"]'));
        }
        const files = photos(form);
        if (mode === 'mail_in' && !files.length) return invalid('Add at least one photo so Sean can review a mail-in request.', photoInput);
        if (files.length > MAX_PHOTOS) return invalid('Please choose no more than four photos.', photoInput);
        if (files.some(file => !file.type.startsWith('image/') || file.size > CRM_MAX_PHOTO_BYTES) || files.reduce((sum,file) => sum + file.size,0) > MAX_TOTAL_BYTES) return invalid('Choose up to four image files, each under 5 MB, totaling under 20 MB.', photoInput);
      }
      if (n === 3) {
        if (!value(form, 'name')) return invalid('Enter your name so Sean knows who to contact.', form.elements.namedItem('name'));
        if (value(form, 'phone').replace(/\D/g,'').length < 10) return invalid('Enter a mobile number with at least 10 digits.', form.elements.namedItem('phone'));
        if (selected(form, 'customerRole') === 'restaurant' && !value(form, 'business')) return invalid('Enter the restaurant or business name.', form.elements.namedItem('business'));
        if (mode !== 'mail_in') {
          if (value(form,'handoffPreference') !== 'shop_dropoff') {
            if (!value(form, 'address')) return invalid('Enter the service address.', form.elements.namedItem('address'));
            if (!value(form, 'availability')) return invalid('Tell Sean when a service visit generally works.', form.elements.namedItem('availability'));
          }
        }
        if (form.elements.namedItem('rushRequested').checked && !value(form, 'neededBy')) return invalid('Choose your needed-by date for a rush request.', form.elements.namedItem('neededBy'));
      }
      return true;
    }

    roleGateControls.forEach(control => control.addEventListener('change', () => {
      if (control.checked) roleControls.forEach(role => { role.checked = false; });
      updateRole(); updateEquipment();
    }));
    roleControls.forEach(control => control.addEventListener('change', () => { updateRole(); updateEquipment(); }));
    form.querySelectorAll('[name="otherEquipment"]').forEach(control => control.addEventListener('change', updateEquipment));
    form.elements.namedItem('knifeVolumeRange').addEventListener('change', updateVolume);
    form.elements.namedItem('commercialCadence').addEventListener('change', updateRole);
    form.querySelectorAll('[name="pickupRequested"],[name="deliveryRequested"]').forEach(control => control.addEventListener('change', updateHandoff));
    form.elements.namedItem('address')?.addEventListener('input',()=>{const result=shell.querySelector('[data-travel-preview]');if(result)result.textContent='';});
    shell.querySelector('[data-estimate-travel]')?.addEventListener('click',async()=>{
      const result=shell.querySelector('[data-travel-preview]');
      const address=value(form,'address');
      const visits=Number(form.elements.namedItem('pickupRequested').checked)+Number(form.elements.namedItem('deliveryRequested').checked);
      if(!address || !visits){result.textContent='Enter your service address and choose transportation.';return;}
      result.textContent='Estimating transportation…';
      try{const response=await win.fetch('/api/travel-quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address,visits})});const data=await response.json();if(!response.ok)throw Error(data.error||data.message);
        if(address!==value(form,'address') || visits!==Number(form.elements.namedItem('pickupRequested').checked)+Number(form.elements.namedItem('deliveryRequested').checked))return;
        result.textContent=data.display+' for '+visits+' visit'+(visits===1?'':'s')+' · estimate, confirmed by Sean.';
      }catch{result.textContent='Sean will confirm the transportation charge before service.';}
    });
    form.elements.namedItem('rushRequested').addEventListener('change', updateRush);
    photoInput.addEventListener('change', updatePhotos);
    let savingPhotos = false;
    form.addEventListener('input', () => { if(savingPhotos)return; delete form.dataset.crmEventId; sendButton.disabled=false; fallbackLink.hidden=true; updatePhotos(); });
    shell.querySelectorAll('[data-next]').forEach(button => button.addEventListener('click', () => { if (validate(step)) showStep(step + 1, true); }));
    shell.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => showStep(step - 1, true)));

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (sendButton.disabled || savingPhotos) return;
      for (const n of [1, 2, 3]) {
        if (!validate(n)) {
          if (step !== n) { showStep(n, true); validate(n); }
          return;
        }
      }
      const files = photos(form);
      const shareable = canSharePhotos(win.navigator, files, 'Miami Knife Guy request');
      const message = buildQuickMessage(form, mode, shareable);
      if (files.length) {
        sendButton.disabled = true;
        savingPhotos = true;
        setStatus('Saving your request and original photos privately. Please keep this page open.');
        try {
          const result = await captureRequestForm(form, win);
          if (!result.ok || result.savedPhotos !== files.length) throw new Error('Photo storage not confirmed');
          setStatus(`Request and ${files.length} original photo(s) saved for Sean. He will contact you to confirm the work, price and timing.`);
          sendButton.textContent = 'Request & photos sent';
          // Offer a deliberate backup text, not an automatic app switch.
          fallbackLink.href=messageLink(message); fallbackLink.hidden=false;
          fallbackLink.textContent='Text Sean directly (optional)';
        } catch {
          setStatus('Your photos could not be saved automatically. Please retry or text Sean directly and attach them.');
          sendButton.disabled=false;
          fallbackLink.href=messageLink(message); fallbackLink.hidden=false;
          fallbackLink.textContent='Text Sean directly & attach photos';
        } finally { savingPhotos = false; }
        return;
      }
      let saveStatus = 'Saving your request.';
      let sendStatus = shareable ? `Choose Messages, select Sean at ${MKG_PHONE}, and send the photos.` : 'Opening a text draft.';
      const report = () => setStatus(`${sendStatus} ${saveStatus}`.trim());
      sendButton.disabled = true;
      report();
      const crmPromise = captureRequestForm(form, win).then(result => {
        if (result.ok) {
          win.dispatchEvent(new win.CustomEvent('mkg:analytics', { detail: {
            name: 'service_request_saved',
            properties: { placement: 'form', service_type: mode === 'mail_in' ? 'mail_in' : mode === 'photo' ? 'photo' : selected(form, 'customerRole') === 'restaurant' ? 'restaurant' : value(form, 'serviceType') === 'knife_club' ? 'knife_club' : 'one_time_home' },
          }}));
          saveStatus = 'Details saved for Sean.';
        } else saveStatus = 'Automatic saving is unavailable.';
        report();
      }).catch(() => {
        saveStatus = 'Automatic saving is unavailable.';
        report();
      });
      if (shareable) {
        let sharing;
        try { sharing = win.navigator.share({ title: 'Miami Knife Guy request', text: message, files }); }
        catch { sharing = Promise.reject(new Error('Sharing unavailable')); }
        Promise.resolve(sharing).then(() => {
          sendStatus = `Check that your messaging app sent the photos and request to ${MKG_PHONE}. Sean confirms service in his reply.`;
          report();
        }).catch(error => {
          sendStatus = error?.name === 'AbortError' ? 'Sharing canceled. Tap Text Sean with Photos to try again.' : 'Photo sharing did not open. You can text Sean and attach the photos in Messages.';
          report();
        }).finally(() => { sendButton.disabled = false; });
      } else {
        fallbackLink.href = messageLink(message);
        fallbackLink.click();
        sendStatus = files.length ? `Text draft opened. Attach your photos in Messages and send to ${MKG_PHONE}.` : `Text draft opened. Tap Send to reach ${MKG_PHONE}.`;
        report();
        sendButton.disabled = false;
      }
      void crmPromise;
    });

    updateRole(); updateVolume(); updateEquipment(); updateHandoff(); updateRush(); updatePhotos(); showStep(step);
  }
}
