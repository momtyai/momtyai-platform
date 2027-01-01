// Run only against the disposable guest fixture: node scripts/guest-cart-smoke.mjs --multi-shop
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function checkShops({browser,origin,pg}){
  const second=randomUUID();
  await pg.query("INSERT INTO momty_test.sellers(id,email,name,state,shop_slug) VALUES ($1,'second@momty.test','متجر ثان','approved',$2)",[second,second.replaceAll('-','')]);
  await pg.query("INSERT INTO momty_test.seller_agreements(id,seller_id,title,body,issued_by,signed_name,signed_email,signed_at) SELECT $1,$2,title,body,issued_by,signed_name,'second@momty.test',signed_at FROM momty_test.seller_agreements LIMIT 1",[randomUUID(),second]);
  await pg.query("UPDATE momty_test.products SET seller_id=$1 WHERE right(id,2)='03'",[second]);
  for(const width of [390,1440]){
    const context=await browser.newContext({viewport:{width,height:900}});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    let count=0;
    for(const suffix of ['09','03','01']){
      await page.goto(origin+'/product/6ef6ccfb-273a-4375-bad7-9cf7e86dbf'+suffix+'?lang=ar');
      await page.locator('[data-form="bag-add"] button').click();
      await page.waitForFunction(n=>document.querySelector('#header [data-bag-count]')?.textContent===String(n),++count);
    }
    await page.goto(origin+'/bag?lang=ar');
    const shops=page.locator('.bag-shop');
    await shops.nth(1).waitFor();
    assert.equal(await shops.count(),2);
    assert.equal(await shops.first().locator('.order-line').count(),2);
    assert.equal(await shops.last().locator('.order-line').count(),1);
    assert.equal(await shops.last().locator('h2').textContent(),'متجر ثان');
    const verify=async(selector,subtotal,delivery)=>{
      await page.waitForFunction(([selector,subtotal,delivery])=>{
        const el=document.querySelector(selector);
        const fmt=n=>new Intl.NumberFormat('ar',{style:'currency',currency:'SYP'}).format(n);
        return el?.querySelector('[data-total]').textContent===fmt(subtotal+delivery)
          && el.querySelector('[data-delivery]').textContent===fmt(delivery)
          && el.querySelector('[data-tax]').textContent===''
          && el.querySelector('[data-subtotal]').textContent===fmt(subtotal);
      },[selector,subtotal,delivery]);
    };
    for(const [label,fee] of [['مالكي',5000],['جرمانا',7000]]){
      await page.locator('[data-bag-area]').selectOption({label});
      await verify('[data-bag-costs]',141000,fee*2);
      await verify('[data-shop-costs="0,2"]',109000,fee);
      await verify('[data-shop-costs="1"]',32000,fee);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      console.log(width,label,await page.locator('[data-bag-costs] [data-total]').innerText());
    }
    await shops.last().locator('[data-remove]').click();
    await verify('[data-bag-costs]',109000,7000);
    await context.close();
    console.log(width,'PASS: guest, 2+1 lines, two delivery fees, region switch, second shop removed');
  }
}
