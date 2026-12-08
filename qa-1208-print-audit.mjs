import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { getDocument } from '/workspace/work/areumdaun-care/node_modules/pdfjs-dist/legacy/build/pdf.mjs'

/* 2026-12-08 — 인쇄 서식(A4) 쪽 수 감사: 화면의 인쇄 단추를 눌러 PDF를 만들고 쪽 수를 센다.
 * 사용: OUT=tmp/print-after.json PDFDIR=tmp/pdf-after ./qa-run.sh qa-1208-print-audit.mjs 8151
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8151/careon/'
const OUT = process.env.OUT ?? '/workspace/work/areumdaun-care/tmp/print-audit.json'
const PDFDIR = process.env.PDFDIR ?? '/workspace/work/areumdaun-care/tmp/pdf-audit'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
mkdirSync(PDFDIR, { recursive: true })

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } })
const page = await ctx.newPage()
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(900)
}
/* 인쇄 창은 열지 않는다 */
await page.addInitScript(() => {
  window.print = () => {}
})
await page.evaluate(() => {
  window.print = () => {}
})

const open = async (no) => {
  const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
  if (await g.count()) await g.click({ timeout: 1500, force: true }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('aside:visible nav button[title^="' + no + ' "]').first().click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(800)
}

const count = async (p) => {
  const buf = await p.pdf({ printBackground: true, preferCSSPageSize: true })
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise
  return doc.numPages
}

const rows = []
for (const no of ['2-1', '3-1', '3-2', '2-5', '2-6', '2-7', '2-4', '2-2', '2-3', '2-8']) {
  await open(no)
  const labels = await page.evaluate(() =>
    [...new Set(
      [...document.querySelectorAll('main button')]
        .map((b) => (b.innerText || '').trim().replace(/\s+/g, ' '))
        .filter((t) => /기록지|출력|인쇄|PDF|보고서/.test(t) && t.length < 22),
    )],
  )
  let got = false
  for (const lab of labels.slice(0, 3)) {
    console.log('  try', no, lab)
    const btn = page.locator('main button').filter({ hasText: new RegExp('^\\s*' + lab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$') }).first()
    if (!(await btn.count())) continue
    await btn.click({ timeout: 2000, force: true }).catch(() => {})
    await page.waitForTimeout(1400)
    /* 미리보기 창이 뜨면 그 안의 [인쇄 · PDF 저장]을 누른다 */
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
    if (!has) continue
    const n = await count(page)
    const file = `${PDFDIR}/${no}-${lab.replace(/[^\w가-힣]+/g, '_')}.pdf`
    writeFileSync(file, await page.pdf({ printBackground: true, preferCSSPageSize: true }))
    rows.push({ no, button: lab, pages: n, blocks: has, file })
    console.log(no, lab, 'pages', n, 'blocks', has)
    got = true
    break
  }
  if (!got) {
    rows.push({ no, button: null, pages: 0, labels })
    console.log(no, 'no-print-button', labels.join('|'))
  }
}
await browser.close()
writeFileSync(OUT, JSON.stringify(rows, null, 1))
