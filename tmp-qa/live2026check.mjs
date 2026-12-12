import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
const b=await chromium.launch({executablePath:'/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',args:['--no-sandbox']})
const p=await b.newPage({viewport:{width:1440,height:1000}})
const errs=[]
p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
p.on('console',m=>m.type()==='error'&&errs.push(m.text().slice(0,150)))
await p.goto('https://areumdaun-2026.vercel.app/',{waitUntil:'networkidle'})
await p.waitForTimeout(1500)
const t=(await p.evaluate(()=>document.body.innerText||'')).replace(/\s+/g,' ').slice(0,200)
const of=await p.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth))
console.log('본문:',t)
console.log('오류:',errs.length, errs[0]??'', '| 넘침:',of)
await b.close()
