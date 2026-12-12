import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
const BASE='http://127.0.0.1:8199/careon/'
const b=await chromium.launch({executablePath:'/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',args:['--no-sandbox']})
const p=await b.newPage({viewport:{width:1440,height:1000}})
await p.goto(BASE,{waitUntil:'networkidle'}); await p.waitForTimeout(800)
const l=p.getByText('직원 목록에서 선택 (시제품용)'); if(await l.count()){await l.first().click(); await p.waitForTimeout(300); await p.locator('button',{hasText:/김병조/}).first().click(); await p.waitForTimeout(1000)}
const s=p.locator('input[placeholder*="메뉴 검색"]:visible').first(); await s.fill('3-1'); await p.waitForTimeout(400)
await p.locator('nav:visible button').filter({hasText:/간호급여제공기록/}).first().click({force:true}); await p.waitForTimeout(1000)
await p.locator('[data-nurse-tabs] button', {hasText:'비위관관리'}).first().click({force:true}); await p.waitForTimeout(500)
await p.locator('main button',{hasText:'기록 추가'}).first().click({force:true}); await p.waitForTimeout(700)
const d=await p.evaluate(()=>{
  const m=document.querySelector('[data-app-dialog]')
  return {n:m?m.querySelectorAll('input,textarea').length:-1,
    list: m? [...m.querySelectorAll('input,textarea')].map(i=>({tag:i.tagName,type:i.type,cls:(i.className||'').slice(0,30), aria:i.getAttribute('aria-label')||''})) : [],
    dialogs: document.querySelectorAll('[data-app-dialog]').length}
})
console.log(JSON.stringify(d,null,1))
await b.close()
