import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:4180/careon/'
const OUT = '/workspace/downloads/evalqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`) })
page.on('response', (r) => { if (r.status() >= 400) errs.push(`HTTP ${r.status()} ${r.url()}`) })
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await page.getByText('직원 목록에서 선택 (시제품용)').first().click().catch(() => {})
await page.waitForTimeout(400)
await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
await page.waitForTimeout(1500)
const b64 = (p) => fs.readFileSync(p).toString('base64')
await page.evaluate(({ plan, result }) => {
  const key = 'areumdaun-care-v33'
  const st = JSON.parse(localStorage.getItem(key) ?? '{}')
  st.evalAttach = st.evalAttach ?? {}
  st.evalAttach['1'] = [
    { name: '계획 공문.pdf', date: '2026-03-01', size: 2019, type: 'application/pdf', slot: 'plan', ref: `data:application/pdf;base64,${plan}` },
    { name: '결과 공문.pdf', date: '2026-03-13', size: 2239, type: 'application/pdf', slot: 'result', ref: `data:application/pdf;base64,${result}` },
  ]
  localStorage.setItem(key, JSON.stringify(st))
}, { plan: b64('/workspace/tmp/aud/plan.pdf'), result: b64('/workspace/tmp/aud/result.pdf') })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const list2 = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list2.count()) {
  await list2.first().click().catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
}
const aside = page.locator('aside')
if (await aside.count()) {
  await aside.getByText('평가 서류', { exact: true }).first().click({ force: true }).catch(async () => {
    await page.getByText('평가 서류', { exact: true }).first().click({ force: true })
  })
} else {
  await page.getByText('평가 서류', { exact: true }).first().click({ force: true })
}
await page.waitForTimeout(1200)
await page.screenshot({ path: `${OUT}/tmp-before-start.png` })
await page.locator('[data-auditor-start] button').click()
await page.waitForTimeout(500)
await page.locator('[data-auditor-begin] button').click()
await page.waitForTimeout(2500)
await page.getByRole('button', { name: '지표별 제출 서류' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: /한 권으로 보기/ }).first().click()
await page.waitForTimeout(7000)
const dlg = page.locator('[data-app-dialog]').last()
const imgs = dlg.locator('img[data-pdf-page]')
console.log('pages', await imgs.count())
for (let i = 0; i < await imgs.count(); i++) {
  const el = imgs.nth(i)
  await el.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await el.screenshot({ path: `${OUT}/tmp-page-${i + 1}.png` })
}
await page.screenshot({ path: `${OUT}/tmp-item-view.png` })
/* 합쳐진 PDF를 내려받아 실제 내용을 확인한다 */
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 10000 }),
  dlg.getByRole('button', { name: /PDF 내려받기/ }).click(),
])
const pth = await dl.path()
fs.copyFileSync(pth, '/workspace/tmp/aud/merged-app.pdf')
console.log('saved merged-app.pdf')
console.log('errors', errs.slice(0, 12))
const src = await imgs.first().getAttribute('src')
fs.writeFileSync('/workspace/tmp/aud/page1.jpg', Buffer.from(src.split(',')[1], 'base64'))
const meta = await imgs.first().evaluate((el) => ({ w: el.naturalWidth, h: el.naturalHeight, complete: el.complete, len: el.src.length }))
console.log('img1', meta)
await browser.close()
