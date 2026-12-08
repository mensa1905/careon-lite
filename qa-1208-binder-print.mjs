import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import { writeFileSync } from 'node:fs'
import { getDocument } from '/workspace/work/areumdaun-care/node_modules/pdfjs-dist/legacy/build/pdf.mjs'

/* 1-1 개인 편철 각 탭의 인쇄물(A4) 쪽 수·미리보기 확인 — 욕구사정·급여계획 등
 * 사용: ./qa-run.sh qa-1208-binder-print.mjs 8186
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8186/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(900)
}
if (!(await page.locator('nav button[title^="1-1 "]').count())) {
  await page.locator('nav button[title^="1."]').first().click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(400)
}
await page.locator('nav button[title^="1-1 "]').first().click({ timeout: 2500, force: true }).catch(() => {})
await page.waitForTimeout(900)
await page.evaluate(() => (window.print = () => {}))

const tabs = page.locator('[data-binder-tabs] button.tab')
const n = await tabs.count()
const rows = []
for (let i = 0; i < n; i++) {
  const name = (await tabs.nth(i).innerText()).replace(/\s+/g, ' ').trim()
  await tabs.nth(i).click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(700)
  const labels = await page.evaluate(() =>
    [...new Set([...document.querySelectorAll('main button')].map((b) => (b.innerText || '').trim().replace(/\s+/g, ' ')).filter((t) => /인쇄|출력|PDF|미리보기/.test(t) && t.length < 22))],
  )
  let got = null
  for (const lab of labels.slice(0, 4)) {
    const btn = page.locator('main button').filter({ hasText: new RegExp('^\\s*' + lab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$') }).first()
    if (!(await btn.count())) continue
    await btn.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(900)
    let has = await page.evaluate(() => document.querySelectorAll('.print-layer .print-page').length)
    if (!has) {
      const dlg = page.locator('[data-app-dialog], .fixed.inset-0').last()
      const pr = dlg.locator('button').filter({ hasText: /인쇄|PDF/ }).first()
      if (await pr.count()) {
        await pr.click({ timeout: 2000, force: true }).catch(() => {})
        await page.waitForTimeout(900)
      }
      has = await page.evaluate(() => document.querySelectorAll('.print-layer .print-page').length)
    }
    if (has) {
      const buf = await page.pdf({ printBackground: true, preferCSSPageSize: true })
      const doc = await getDocument({ data: new Uint8Array(buf) }).promise
      const file = `/workspace/work/areumdaun-care/tmp/pdf-after/1-1-${String(i + 1)}.pdf`
      writeFileSync(file, buf)
      got = { lab, pages: doc.numPages, blocks: has, file }
      break
    }
    await page.keyboard.press('Escape').catch(() => {})
    await page.waitForTimeout(400)
  }
  rows.push({ tab: name.slice(0, 22), ...(got || {}) })
  console.log(name.slice(0, 26).padEnd(28), got ? `${got.lab} · ${got.pages}쪽 · ${got.file}` : '인쇄 단추 없음/미검출')
}
await browser.close()
