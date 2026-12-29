import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_LISTING_PHOTOS } from '../public/market.js';
import { attachListingPhotoFeedback, normalizeListingPhoto } from '../public/listing-photos.js';

function editor(readUpload=async file=>file.source) {
  const handlers={};
  const root={addEventListener:(name,handler)=>{handlers[name]=handler;}};
  const countLabel=n=>n+' / '+MIN_LISTING_PHOTOS+' minimum';
  const counter={textContent:countLabel(0)};
  const form={querySelectorAll:()=>slots,querySelector:()=>counter};
  const slots=Array.from({length:5},()=>{
    const img={hidden:true,src:'',removeAttribute:()=>{img.src='';}};
    const status={textContent:'',dataset:{}};
    const file={files:[],matches:selector=>selector.includes('input[type=file]')};
    const url={value:'',matches:selector=>selector.includes('input[type=url]')};
    const removed={checked:false,matches:selector=>selector.includes('input[type=checkbox]')};
    const els={'input[type=file]':file,'input[type=url]':url,'input[type=checkbox]':removed,
      'input[type=hidden]':null,'[data-preview]':img,'[data-photo-error]':status};
    const slot={querySelector:selector=>els[selector],closest:()=>form,img,status,file,url,removed};
    for(const field of [file,url,removed]) field.closest=()=>slot;
    return slot;
  });
  attachListingPhotoFeedback(root,{readUpload,formatCount:countLabel,
    invalidPhoto:'invalid',duplicatePhoto:'duplicate'});
  return {slots,counter,fire:(name,target)=>handlers[name]({target})};
}

test('listing photo URL input immediately updates previews and unique photo count before blur',async()=>{
  const {slots,counter,fire}=editor();
  for(let i=0;i<3;i++) {
    slots[i].url.value='https://example.test/mock-'+i+'.webp';
    await fire('input',slots[i].url);
    assert.equal(slots[i].img.hidden,false);
    assert.equal(slots[i].img.src,slots[i].url.value);
    assert.equal(counter.textContent,(i+1)+' / 2 minimum');
  }
  slots[2].url.value=' HTTPS://EXAMPLE.TEST/mock-1.webp ';
  await fire('input',slots[2].url);
  assert.equal(counter.textContent,'2 / 2 minimum');
  assert.equal(slots[2].status.textContent,'duplicate');
  slots[2].url.value='http://example.test/insecure.webp';
  await fire('input',slots[2].url);
  assert.equal(slots[2].img.hidden,true);
  assert.equal(slots[2].status.textContent,'invalid');
  slots[2].url.value='https://example.test/replacement.webp';
  await fire('input',slots[2].url);
  assert.equal(counter.textContent,'3 / 2 minimum');
  assert.equal(slots[2].status.textContent,'');
  slots[2].url.value='';
  await fire('input',slots[2].url);
  assert.equal(counter.textContent,'2 / 2 minimum');
});

test('listing photo upload and removal share live counter and stale upload cannot reappear',async()=>{
  let finish;
  const {slots,counter,fire}=editor(()=>new Promise(resolve=>{finish=resolve;}));
  const slot=slots[0];
  slot.url.value='https://example.test/mock.webp';
  await fire('input',slot.url);
  assert.equal(counter.textContent,'1 / 2 minimum');
  slot.file.files=[{source:'data:image/png;base64,aGVsbG8='}];
  const pending=fire('change',slot.file);
  assert.equal(counter.textContent,'0 / 2 minimum');
  slot.removed.checked=true;
  await fire('change',slot.removed);
  finish('data:image/png;base64,aGVsbG8=');
  await pending;
  assert.equal(slot.img.hidden,true);
  assert.equal(counter.textContent,'0 / 2 minimum');
  const simple=editor();
  const next=simple.slots[0];
  next.file.files=[{source:'data:image/webp;base64,aGVsbG8='}];
  await simple.fire('change',next.file);
  assert.equal(simple.counter.textContent,'1 / 2 minimum');
  assert.equal(next.img.src,'data:image/webp;base64,aGVsbG8=');
  next.removed.checked=true;
  await simple.fire('change',next.removed);
  assert.equal(simple.counter.textContent,'0 / 2 minimum');
  next.removed.checked=false;
  await simple.fire('change',next.removed);
  assert.equal(simple.counter.textContent,'1 / 2 minimum');
});

test('listing editor syntactic normalization matches server URL restrictions',()=>{
  assert.equal(normalizeListingPhoto(' https://EXAMPLE.test/a.webp '),'https://example.test/a.webp');
  assert.equal(normalizeListingPhoto('https://user@example.test/a.webp'),'');
  assert.equal(normalizeListingPhoto('javascript:alert(1)'),'');
  assert.equal(normalizeListingPhoto('https://'),'');
  assert.equal(normalizeListingPhoto('data:image/svg+xml;base64,aGVsbG8='),'');
  assert.equal(normalizeListingPhoto('data:image/webp;base64,aGVsbG8='),'data:image/webp;base64,aGVsbG8=');
  assert.equal(normalizeListingPhoto('https://example.test/'+ 'a'.repeat(901)),'');
});
