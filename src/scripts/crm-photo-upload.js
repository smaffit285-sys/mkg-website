// Save original image bytes, not the reduced assessment image, using the
// CRM's bounded private upload protocol.
export const CRM_PHOTO_CHUNK_BYTES = 384 * 1024;
export const CRM_MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const allowed = new Set(['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif']);
const readDataUrl = (blob, win) => new Promise((resolve,reject)=>{
  const reader = new win.FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(new Error('Could not read the photo.'));
  reader.readAsDataURL(blob);
});
export async function uploadCrmPhotos(files, eventId, sessionId, win) {
  if (!files.length) return [];
  if(files.length>4 || files.some(f=>!allowed.has(f.type)|| f.size<1||f.size>CRM_MAX_PHOTO_BYTES)) throw new Error('Choose up to four JPEG, PNG, WebP, GIF or HEIC photos, up to 5 MB each.');
  // Each original file starts with chunk 0. Upload independent files in parallel,
  // but keep chunks for a file ordered so the manifest is consistent.
  return Promise.all(files.map(async (file,slot)=>{
    let complete=false;
    for(let index=0,offset=0;offset<file.size;index++,offset+=CRM_PHOTO_CHUNK_BYTES){
      const url=await readDataUrl(file.slice(offset,offset+CRM_PHOTO_CHUNK_BYTES),win);
      const data=url.slice(url.indexOf(',')+1);
      const payload={eventId,sessionId,slot,index,totalBytes:file.size,name:String(file.name||"knife-photo").slice(0,180),mediaType:file.type,data};
      let result;
      for(let attempt=0;attempt<2;attempt++){
        try{
          const res=await win.fetch('/api/crm-photo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
          if (!res.ok) throw new Error('Could not save the original photo.');
          result=await res.json();
          if(!result.saved) throw new Error('Photo upload was not confirmed.');
          break;
        }catch(error){if(attempt===1)throw error}
      }
      complete=Boolean(result?.complete);
    }
    if(!complete)throw new Error('Photo upload is incomplete. Please retry.');
    return slot;
  }));
}

// Send a bounded, visual-assessment copy; the original was never modified.
export async function assessmentImage(file, win, maxBytes=650_000) {
  const original=await readDataUrl(file, win);
  if(file.size<=maxBytes && ['image/jpeg','image/png','image/webp'].includes(file.type)) return {dataUrl:original,mediaType:file.type,name:file.name};
  const picture=await new Promise((resolve,reject)=>{
    const img=new win.Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(new Error('This image cannot be displayed. Please choose a JPEG, PNG or WebP photo.'));
    img.src=original;
  });
  // Preserve detail for the model, not for storage (storage keeps every byte).
  let scale=Math.min(1,2000/Math.max(picture.naturalWidth,picture.naturalHeight)),quality=.90;
  for(let tries=0;tries<10;tries++){
    const canvas=win.document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(picture.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(picture.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Photo processing is unavailable on this device.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(picture,0,0,canvas.width,canvas.height);
    const dataUrl=canvas.toDataURL('image/jpeg',quality);
    if(dataUrl.length<=Math.ceil(maxBytes/3)*4+30) return {dataUrl,mediaType:'image/jpeg',name:file.name};
    if(quality>.76)quality-=.07;else scale*=.79;
  }
  throw new Error('Photo is too large for the assessment. Please choose a smaller image.');
}
