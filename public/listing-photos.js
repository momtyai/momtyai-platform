// Keep listing-editor feedback aligned with the server's syntactic photo rules.
export function normalizeListingPhoto(value) {
  const source=String(value ?? '').trim();
  if (!source || source.length<10 || source.length>220000) return '';
  const uploaded=/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(source);
  if (!uploaded && source.length>900) return '';
  try {
    const url=new URL(source);
    return uploaded || (url.protocol==='https:' && !url.username && !url.password) ? url.href : '';
  } catch { return ''; }
}

const revisions=new WeakMap();
export async function refreshListingPhoto(slot,{readUpload,formatCount,invalidPhoto,duplicatePhoto}) {
  const revision=(revisions.get(slot)||0)+1;
  revisions.set(slot,revision);
  const input=slot.querySelector('input[type=file]');
  const file=input.files[0];
  const preview=slot.querySelector('[data-preview]');
  const error=slot.querySelector('[data-photo-error]');
  const removed=Boolean(slot.querySelector('input[type=checkbox]')?.checked);
  let value=slot.querySelector('input[type=url]').value.trim() || slot.querySelector('input[type=hidden]')?.value || '';
  let invalid=false;
  if(file && !removed) {
    // Never show a previously selected image while a replacement is decoding.
    preview.hidden=true;
    preview.removeAttribute('src');
    updatePhotoCounter(slot.closest('form'),formatCount,duplicatePhoto);
    try { value=await readUpload(file); }
    catch { value=''; invalid=true; }
  }
  if(revisions.get(slot)!==revision) return;
  const source=removed?'':normalizeListingPhoto(value);
  error.textContent=!removed && (invalid || (value && !source)) ? invalidPhoto : '';
  error.dataset.photoInvalid=error.textContent?'true':'false';
  preview.hidden=!source;
  if(source) preview.src=source;
  else preview.removeAttribute('src');
  updatePhotoCounter(slot.closest('form'),formatCount,duplicatePhoto);
}

function updatePhotoCounter(form,formatCount,duplicatePhoto) {
  const seen=new Set();
  for(const slot of form.querySelectorAll('[data-photo-slot]')) {
    const img=slot.querySelector('[data-preview]');
    const status=slot.querySelector('[data-photo-error]');
    if(status.dataset.photoInvalid!=='true') status.textContent='';
    if(img.hidden) continue;
    const source=normalizeListingPhoto(img.src);
    if(!source) continue;
    if(seen.has(source) && status.dataset.photoInvalid!=='true') status.textContent=duplicatePhoto;
    seen.add(source);
  }
  form.querySelector('[data-photo-status]').textContent=formatCount(seen.size);
}

// URL entry and paste emit input before blur/change; uploads and removal use change.
export function attachListingPhotoFeedback(root,options) {
  const update=event=>{
    const slot=event.target.closest('[data-photo-slot]');
    if(slot) return refreshListingPhoto(slot,options);
  };
  root.addEventListener('input',event=>{
    if(event.target.matches('input[type=url]')) return update(event);
  });
  root.addEventListener('change',event=>{
    if(event.target.matches('input[type=url], input[type=file], input[type=checkbox]')) return update(event);
  });
}
