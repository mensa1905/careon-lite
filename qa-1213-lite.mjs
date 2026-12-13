import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = ['/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu','/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } })
const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0,200))); page.on('console', m => { if (m.type()==='error') errors.push(m.text().slice(0,200)) })
await page.goto('https://mensa1905.github.io/careon-lite/?cb=' + Date.now(), { waitUntil: 'networkidle' }); await page.waitForTimeout(1200)
const l = page.getByText('직원 목록에서 선택 (시제품용)')
if (await l.count()) { await l.first().click().catch(()=>{}); await page.waitForTimeout(400); await page.locator('button', { hasText: /김병조/ }).first().click().catch(()=>{}); await page.waitForTimeout(1600) }
const t = await page.locator('body').innerText()
console.log('HOME', t.includes('일일 현황') ? 'PASS' : 'FAIL', '· ERRORS', errors.length)
console.log('EvalPersist 로컬 저장본', await page.evaluate(() => !!localStorage.getItem('careon-state-v1')))
await browser.close()
