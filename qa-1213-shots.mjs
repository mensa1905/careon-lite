import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
process.env.LD_LIBRARY_PATH = ['/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu','/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const BASE = 'https://mensa1905.github.io/careon/'
const OUT = '/workspace/downloads/evalqa'
const b = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
const p = await ctx.newPage()
await p.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await p.waitForTimeout(1200)
await p.getByText('직원 목록에서 선택 (시제품용)').first().click().catch(() => {})
await p.waitForTimeout(400)
await p.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
await p.waitForTimeout(1600)
const b64 = (f) => fs.readFileSync(f).toString('base64')
await p.evaluate(({ plan, result }) => {
  const key = 'areumdaun-care-v33'
  const st = JSON.parse(localStorage.getItem(key) ?? '{}')
  st.evalAttach = st.evalAttach ?? {}
  st.evalAttach['1'] = [
    { name: '2026년 직원 교육 계획(공문).pdf', date: '2026-03-01', size: 101600, type: 'application/pdf', slot: 'plan', ref: `data:application/pdf;base64,${plan}` },
    { name: '2026년 직원 교육 결과 보고(공문).pdf', date: '2026-03-13', size: 101351, type: 'application/pdf', slot: 'result', ref: `data:application/pdf;base64,${result}` },
  ]
  localStorage.setItem(key, JSON.stringify(st))
}, { plan: b64('/workspace/tmp/aud/plan2.pdf'), result: b64('/workspace/tmp/aud/result2.pdf') })
await p.reload({ waitUntil: 'networkidle' })
await p.waitForTimeout(1600)
if (!(await p.locator('[data-auditor-start]').count())) {
  await p.getByText('평가 서류', { exact: true }).first().click({ force: true })
  await p.waitForTimeout(1500)
}
await p.screenshot({ path: `${OUT}/auditor-00-admin.png` })
await p.locator('[data-auditor-start] button').click()
await p.waitForTimeout(700)
await p.screenshot({ path: `${OUT}/auditor-01-start.png` })
await p.locator('[data-auditor-begin] button').click()
await p.waitForTimeout(2600)
await p.screenshot({ path: `${OUT}/auditor-02-bundle.png` })
await p.evaluate(() => window.scrollTo(0, 1150))
await p.waitForTimeout(400)
await p.screenshot({ path: `${OUT}/auditor-03-doc.png` })

/* 지표별 제출 서류 → 한 권 */
await p.getByRole('button', { name: '지표별 제출 서류' }).click()
await p.waitForTimeout(700)
await p.screenshot({ path: `${OUT}/auditor-06-items.png` })
await p.getByRole('button', { name: /한 권으로 보기/ }).first().click()
await p.waitForTimeout(1200)
const dlg = p.locator('[data-app-dialog]').last()
for (let i = 0; i < 20; i++) { await p.waitForTimeout(700); if ((await dlg.locator('img[data-pdf-page]').count()) >= 3) break }
await p.waitForTimeout(800)
await p.screenshot({ path: `${OUT}/auditor-07-item-pdf.png` })
/* 마지막 장이 창 안에 오도록 스크롤 */
await dlg.getByRole('button', { name: /맨 뒷장 서명/ }).click()
await p.waitForTimeout(2200)
await p.screenshot({ path: `${OUT}/auditor-07b-item-last.png` })
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), dlg.getByRole('button', { name: /PDF 내려받기/ }).click()])
fs.copyFileSync(await dl.path(), `${OUT}/auditor-item1.pdf`)
await dlg.getByRole('button', { name: '닫기' }).click()
await p.waitForTimeout(400)

/* 표본 편철 PDF */
await p.getByRole('button', { name: '표본 편철' }).click()
await p.waitForTimeout(500)
await p.getByRole('button', { name: /편철 PDF 한 권/ }).click()
await p.waitForTimeout(1200)
const dlg2 = p.locator('[data-app-dialog]').last()
for (let i = 0; i < 40; i++) { await p.waitForTimeout(800); if ((await dlg2.locator('img[data-pdf-page]').count()) >= 40) break }
await p.waitForTimeout(1000)
await p.screenshot({ path: `${OUT}/auditor-04-pdf.png` })
await dlg2.getByRole('button', { name: /맨 뒷장 서명/ }).click()
await p.waitForTimeout(2200)
await p.screenshot({ path: `${OUT}/auditor-05-pdf-last.png` })
const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), dlg2.getByRole('button', { name: /PDF 내려받기/ }).click()])
fs.copyFileSync(await dl2.path(), `${OUT}/auditor-sample3.pdf`)
await dlg2.getByRole('button', { name: '닫기' }).click()
console.log('done')
await b.close()
