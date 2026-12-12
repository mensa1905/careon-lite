import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
const BASE='https://mensa1905.github.io/careon/'
const CHROME='/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const b=await chromium.launch({executablePath:CHROME,args:['--no-sandbox']})
const p=await b.newPage({viewport:{width:1440,height:1000}})
await p.goto(BASE,{waitUntil:'networkidle'}); await p.waitForTimeout(1400)
const l=p.getByText('직원 목록에서 선택 (시제품용)'); if(await l.count()){await l.first().click(); await p.waitForTimeout(300); await p.locator('button',{hasText:/김병조/}).first().click(); await p.waitForTimeout(1200)}
const item='aside:visible nav button[title^="6-2 "]'
if(!(await p.locator(item).count())){const g=p.locator('aside:visible nav button[title^="6."]').first(); if(await g.count()) await g.click({force:true}); await p.waitForTimeout(400)}
await p.locator(item).first().click({force:true}); await p.waitForTimeout(1200)
await p.locator('main button',{hasText:/^내역$/}).first().click(); await p.waitForTimeout(700)
await p.locator('button',{hasText:'명세서 출력'}).first().click().catch(()=>{})
await p.waitForTimeout(1600)
const t=await p.evaluate(()=>document.body.textContent||'')
console.log('상급침실 포함:', /상급침실[^ ]*\s*[0-9]+호/.test(t), (t.match(/상급침실\s*[^,]{0,40}호[^,]{0,20}/)||[''])[0])
console.log('비급여계:', t.includes('비급여 계⑧'), '식사재료비④:', t.includes('식사재료비④'))
const i=t.indexOf('비급여 계⑧')
console.log('명세서 주변:', i>=0 ? t.slice(Math.max(0,i-260), i+300).replace(/\s+/g,' ') : '(없음)')
await b.close()
