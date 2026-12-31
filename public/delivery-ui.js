import {syria,normalizeSearch} from './market.js';

export function deliveryUI({t,html,money}) {
  const name=z=>html(t(z.en,z.ar));
  const provinceName=key=>t(key,syria.find(([id])=>id===key)?.[1]);
  const match=(a,b)=>normalizeSearch(a).replace(/\s+/g,' ')===normalizeSearch(b).replace(/\s+/g,' ');
  const inZone=(z,city)=>!z.areas.length||z.areas.some(labels=>labels.some(v=>match(v,city)));
  const find=(zones,gov,city)=>zones.find(z=>z.governorate===gov&&inZone(z,city));
  function summary(zones){
    if(!zones.length)return '';
    const floor=Math.min(...zones.map(z=>z.price));
    return `<details class="zone-summary"><summary>${t('Delivery per shop','التوصيل لكل متجر')}<b>${zones.length>1?t('From ','ابتداءً من '):''}${money(floor*100)}</b></summary>
      ${zones.map(z=>`<div><span>${name(z)}</span><b>${money(z.price*100)}</b></div>`).join('')}</details>`;
  }
  function cityField(zones,gov,city=''){
    const matches=zones.filter(z=>z.governorate===gov&&z.areas.length);
    const options=matches.map(z=>`<optgroup label="${name(z)}">${z.areas.map(labels=>{
      const [ar,en]=labels;
      return `<option value="${html(t(en,ar))}" ${labels.some(v=>match(v,city))?'selected':''}>${html(t(en,ar))}</option>`;
    }).join('')}</optgroup>`).join('');
    return t('City or town','المدينة أو البلدة')+(options?
      `<select name="city" required><option value="">${t('Choose your town','اختر البلدة')}</option>${options}</select>`:
      `<input name="city" minlength="2" maxlength="100" value="${html(city)}" required>`);
  }
  function townEditor(zones,preset){
    const towns=zones.slice(1,3).flatMap((zone,i)=>zone.areas.map(labels=>({labels,group:i+1})));
    const options=[t('Near','قريب'),t('Far','بعيد')];
    const rows=towns.map(({labels:[ar,en],group},i)=>`<label class="town-option"><span>${html(t(en,ar))}</span>
      <select data-town-index="${i}">${options.map((label,j)=>`<option value="${j+1}" ${group===j+1?'selected':''}>${label}</option>`).join('')}</select></label>`).join('');
    return `<div class="tariff-info"><div><b>${t('Joud · From Damascus','جود · من دمشق')}</b>
      <small>${t('List received 27 Dec 2026. Verify validity and currency unit before activation.','قائمة ٢٧ كانون الأول ٢٠٢٦. تحقّق من سريان الأسعار ووحدة الليرة قبل التفعيل.')}</small>
      <small>${preset.map((z,i)=>name(zones[i])+' '+money(z.price*100)).join(' · ')}</small></div>
      <button type="button" class="btn" data-restore>${t('Use Joud list','استخدام قائمة جود')}</button></div>
      <details class="town-editor"><summary>${t('Edit near and far towns','تعديل تقسيم القريب والبعيد')}</summary>
      <input type="search" aria-label="${t('Search towns','بحث عن بلدة')}" placeholder="${t('Search towns','بحث عن بلدة')}" data-town-search>
      <div class="town-list">${rows}</div><p hidden data-no-town>${t('No matching town','ما في بلدة بهذا الاسم')}</p></details>
      <div class="town-pending" hidden><span role="status"></span><button class="link" type="button" data-undo>${t('Discard changes','تراجع عن التغييرات')}</button></div>`;
  }
  function bindEditor(form,config,dirty){
    const {zones,preset}=config;
    const towns=zones.slice(1,3).flatMap(zone=>zone.areas);
    const controls=Array.from(form.querySelectorAll('[data-town-index]'));
    const originalDamascus=zones[0].areas;
    const pending=form.querySelector('.town-pending');
    const rows=form.querySelectorAll('.zone-row');

    function refresh(){
      for(let i=0;i<3;i++){
        const areas=zones[i].areas;
        rows[i].querySelector('.zone-name>div').innerHTML=i&&!areas.length?t('Choose at least one town','اختر بلدة واحدة على الأقل'):description(areas);
      }
      pending.hidden=false;
      pending.querySelector('span').textContent=t('Unsaved changes','تغييرات غير محفوظة')+' · '+t('Near','قريب')+' '+zones[1].areas.length+' · '+t('Far','بعيد')+' '+zones[2].areas.length;
      dirty();
    }
    form.querySelector('[data-town-search]').oninput=event=>{
      const term=normalizeSearch(event.target.value);
      let found=false;
      controls.forEach((control,i)=>{
        const match=towns[i].some(v=>normalizeSearch(v).includes(term));
        control.closest('label').hidden=!match;
        if(match)found=true;
      });
      form.querySelector('[data-no-town]').hidden=found;
    };
    for(const control of controls)control.onchange=()=>{
      for(const i of [1,2])zones[i].areas=towns.filter((_,j)=>Number(controls[j].value)===i);
      refresh();
    };
    form.querySelector('[data-restore]').onclick=()=>{
      preset.forEach((p,i)=>{
        zones[i].areas=structuredClone(p.areas);
        form.elements['fee-'+i].value=p.price;
      });
      controls.forEach((c,i)=>c.value=preset[1].areas.some(a=>a[0]===towns[i][0])?'1':'2');
      refresh();
    };
    form.querySelector('[data-undo]').onclick=()=>{
      form.reset();
      controls.forEach(c=>c.closest('label').hidden=false);
      form.querySelector('[data-no-town]').hidden=true;
      zones[0].areas=originalDamascus;
      controls[0].onchange();
      rows.forEach(row=>row.querySelector('input[type=number]').required=row.querySelector('input[type=checkbox]').checked);
      pending.hidden=true;
      dirty(false);
    };
  }
  const description=areas=>areas.length?`<details><summary>${areas.length} ${t('towns and districts','بلدة وحي')}</summary><p>${areas.map(([ar,en])=>html(t(en,ar))).join(t(', ','، '))}</p></details>`:t('All addresses','كل العناوين');
  function admin({zones,revision,preset}){
    const rows=zones.map((z,i)=>{
      const title=name(z);
      return `<div class="zone-row">
        <div class="zone-name"><strong>${title}</strong><div>${description(z.areas)}</div></div>
        <label class="zone-price"><input type="number" name="fee-${i}" min="0" max="9999999" step="1" inputmode="numeric" aria-label="${t('Fee for ','أجرة ')+title}" value="${z.price??''}" ${z.enabled?'required':''}><span>${t('SYP','ل.س.')}</span></label>
        <label class="zone-state"><input type="checkbox" name="open-${i}" role="switch" aria-label="${t('Enable ','تفعيل ')+title}" ${z.enabled?'checked':''}><span>${t('Active','نشطة')}</span><span>${t('Off','متوقفة')}</span></label>
      </div>`;
    }).join('');
    return `<section class="panel zone-panel"><div class="zone-head"><div><h2>${t('Delivery zones','مناطق التوصيل')}</h2>
      <p>${t('One fee per shop. Only active zones appear at checkout.','أجرة واحدة لكل متجر. تظهر للمشتري المناطق النشطة فقط.')}</p></div>
      <button type="button" class="btn" data-new-zone>＋ ${t('Add zone','إضافة منطقة')}</button></div>
      <form data-form="zones" data-revision="${revision}">
      ${rows}${townEditor(zones,preset)}<div class="zone-foot"><span>${t('Enter 0 for free delivery.','للتوصيل المجاني أدخل صفرًا.')}</span>
      <button type="submit" class="btn primary" disabled>${t('Save changes','حفظ التغييرات')}</button></div>
      </form></section>
      <dialog id="zone-dialog" aria-labelledby="zone-title"><form data-form="add-zone">
      <div class="zone-head"><h2 id="zone-title">${t('Add zone','إضافة منطقة')}</h2><button class="icon-btn" type="button" data-close-zone aria-label="${t('Close','إغلاق')}">×</button></div>
      <label class="field">${t('Governorate','المحافظة')}<select required name="province"><option value="">${t('Choose a governorate','اختر المحافظة')}</option>${syria.filter(([key])=>!zones.some(z=>z.governorate===key&&!z.areas.length)).map(([key])=>`<option value="${key}">${provinceName(key)}</option>`).join('')}</select></label>
      <label class="field">${t('Coverage','التغطية')}<select name="scope"><option value="all">${t('Whole governorate','كامل المحافظة')}</option><option value="town">${t('One town or district','بلدة أو حي')}</option></select></label>
      <div class="fields" hidden data-town><label>${t('Arabic name','الاسم بالعربية')}<input name="ar" dir="rtl" minlength="2" maxlength="80"></label><label>${t('English name','الاسم بالإنجليزية')}<input name="en" dir="ltr" minlength="2" maxlength="80"></label></div>
      <p>${t('Starts off. Set a fee and activate it when you are ready.','تُضاف المنطقة متوقفة. حدّد الأجرة وفعّلها عندما تصبح جاهزة.')}</p>
      <p role="alert" data-zone-error></p><button class="btn primary" type="submit">${t('Add inactive zone','إضافة دون تفعيل')}</button></form></dialog>`;
  }
  return {bindEditor,admin,summary,cityField,find,name};
}
