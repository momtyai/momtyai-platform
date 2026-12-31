import { eventCategories as eventTypeNames } from './market.js';
const title=(item,t)=>t(item.title_en,item.title_ar);
const typeLabel=(item,t)=>t(...eventTypeNames[item.event_type]);
const states={pending:['Under review','قيد المراجعة'],approved:['Approved','معتمد'],rejected:['Rejected','مرفوض'],hidden:['Hidden','مخفي']};
function directoryNotice(t) {
  return t('Service directory only. Inquiries, bookings and payments are not available yet.','دليل خدمات فقط. الاستفسار والحجز والدفع غير متاحين حالياً.');
}
function images(item,html,t){
  return '<div class="event-service-photos">'+item.photos.map((p,i)=>'<img loading="lazy" referrerpolicy="no-referrer" width="120" height="120" src="'+html(p)+'" alt="'+html(t('Service photo','صورة الخدمة')+' '+(i+1))+'">').join('')+'</div>';
}
function card(item,{html,t}){
  return '<article class="panel event-service-card">'+images(item,html,t)+'<h3 dir="auto">'+html(title(item,t))+'</h3><p>'+html(typeLabel(item,t))+' · '+html(item.city)+' · '+html(item.seller||'')+'</p><p dir="auto">'+html(t(item.description_en,item.description_ar))+'</p><p class="notice">'+directoryNotice(t)+'</p></article>';
}
export async function loadEventServices(element,tools){
  if(!element||element.dataset.loaded)return;
  const {html,t,api}=tools;
  element.dataset.loaded='1';
  let page=1;
  async function renderPage(){
    try{
      const params=new URLSearchParams({page:String(page)});
      if(element.dataset.eventType)params.set('type',element.dataset.eventType);
      const result=await api('event-services?'+params);
      if(!element.isConnected)return;
      element.innerHTML=result.items.length?result.items.map(item=>card(item,tools)).join(''):'<p class="notice">'+t('No approved services in this category yet. Inquiries, bookings and payments are not open.','لا توجد خدمات معتمدة في هذه الفئة بعد. الاستفسار والحجز والدفع غير متاحين حالياً.')+'</p>';
      if(page>1||result.has_next){
        const nav=document.createElement('div'); nav.className='actions';
        for(const [delta,label,show] of [[-1,t('Previous','السابق'),page>1],[1,t('Next','التالي'),result.has_next]]){
          if(show){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=label;b.addEventListener('click',()=>{page+=delta;void renderPage();});nav.append(b);}
        }
        element.append(nav);
      }
    }catch{element.innerHTML='<p class="notice">'+t('Could not load services. Refresh to try again.','تعذّر تحميل الخدمات. حدّث الصفحة للمحاولة مجدداً.')+'</p>';}
  }
  await renderPage();
}
export function sellerEventServices(items,{html,t,panel}){
  function form(item={}){
    const field=(key,en,ar,max,area=false)=>'<label class="field">'+t(en,ar)+(area?'<textarea required maxlength="'+max+'" name="'+key+'">'+html(item[key]||'')+'</textarea>':'<input required maxlength="'+max+'" name="'+key+'" value="'+html(item[key]||'')+'">')+'</label>';
    return '<form data-form="event-service" data-id="'+html(item.id||'')+'" data-revision="'+html(item.revision||'')+'"><label class="field">'+t('Event type','نوع المناسبة')+'<select name="event_type">'+Object.entries(eventTypeNames).map(([key,labels])=>'<option value="'+key+'" '+(item.event_type===key?'selected':'')+'>'+html(t(...labels))+'</option>').join('')+'</select></label>'+
      field('city','Coverage city','مدينة التغطية',100)+field('title_ar','Arabic title','العنوان بالعربية',100)+field('title_en','English title','العنوان بالإنجليزية',100)+field('description_ar','Arabic description','الوصف بالعربية',1600,true)+field('description_en','English description','الوصف بالإنجليزية',1600,true)+
      '<p>'+t('Upload at least 2 different clear photos; 3 recommended. Existing photos stay unless replaced.','أضف صورتين واضحتين مختلفتين على الأقل؛ نوصي بثلاث. تبقى الصور الحالية ما لم تستبدلها.')+'</p>'+
      Array.from({length:5},(_,i)=>'<label class="field">'+t('Photo','الصورة')+' '+(i+1)+'<input name="upload-'+i+'" type="file" accept="image/jpeg,image/png,image/webp"><input type="hidden" name="existing-'+i+'" value="'+html(item.photos?.[i]||'')+'">'+(item.photos?.[i]?'<span>'+t('Existing photo','الصورة الحالية')+'</span>':'')+'</label>').join('')+
      '<p class="notice">'+directoryNotice(t)+'</p><button class="btn primary">'+t('Submit for review','إرسال للمراجعة')+'</button></form>';
  }
  return '<div class="service-editor" id="event-service-editor">'+panel(t('List an event service','أضف خدمة مناسبات'),form())+'</div>'+
    items.map(item=>panel(html(title(item,t)),images(item,html,t)+'<p>'+t(...states[item.state])+' · '+html(item.city)+'</p>'+(item.review_note?'<p class="notice">'+html(item.review_note)+'</p>':'')+
      '<details><summary>'+t('Edit and resubmit','تعديل وإعادة الإرسال')+'</summary>'+form(item)+'</details>'+(item.state!=='hidden'?'<form data-form="event-withdraw" data-id="'+html(item.id)+'" data-revision="'+item.revision+'"><button class="btn">'+t('Hide listing','إخفاء الخدمة')+'</button></form>':''))).join('');
}
export function adminEventServices(items,{html,t,panel,orderDate}){
  return items.length?items.map(item=>panel(html(title(item,t)),images(item,html,t)+'<p>'+html(item.seller)+' · '+html(typeLabel(item,t))+' · '+html(item.city)+' · '+html(t(...states[item.state]))+'</p><p dir="ltr">'+html(item.title_en)+' · '+html(item.description_en)+'</p><p dir="rtl">'+html(item.title_ar)+' · '+html(item.description_ar)+'</p>'+
    (item.review_note?'<p class="notice">'+html(item.review_note)+'</p>':'')+
    (item.moderated_at&&item.moderation_actor?'<p class="muted">'+t('Last reviewed','آخر مراجعة')+' · '+html(orderDate(item.moderated_at))+' · <bdi>'+html(item.moderation_actor)+'</bdi></p>':'')+
    (['pending','approved'].includes(item.state)?'<form data-form="event-review" data-id="'+html(item.id)+'" data-revision="'+item.revision+'"><label class="field">'+t('Review decision','قرار المراجعة')+'<select name="decision">'+(item.state==='pending'?'<option value="approve">'+t('Approve exact revision','اعتماد النسخة الحالية')+'</option><option value="reject">'+t('Reject','رفض')+'</option>':'')+'<option value="hide">'+t('Hide','إخفاء')+'</option></select></label><label class="field">'+t('Reason (required for reject/hide)','السبب (إلزامي للرفض أو الإخفاء)')+'<textarea name="note" maxlength="800"></textarea></label><p>'+t('Review the actual photos, content and public description before approving.','راجع الصور والمحتوى والوصف العام قبل الاعتماد.')+'</p>'+(item.state==='pending'?'<label class="field"><input type="checkbox" name="confirmed" value="yes">'+t('I checked both languages and every photo.','راجعت اللغتين وكل الصور.')+'</label>':'')+'<button class="btn primary">'+t('Record decision','سجّل القرار')+'</button></form>':''))).join(''):
    panel(t('Service review','مراجعة الخدمات'),t('No service listings submitted.','لا توجد خدمات مقدّمة للمراجعة.'));
}
