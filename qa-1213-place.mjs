import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import fs from 'node:fs'
process.env.LD_LIBRARY_PATH = ['/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu','/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const BASE = 'https://mensa1905.github.io/careon/'
const OUT = '/workspace/downloads/evalqa'
const b = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const p = await b.newPage({ viewport: { width: 1400, height: 1000 } })
await p.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await p.waitForTimeout(1200)
await p.getByText('직원 목록에서 선택 (시제품용)').first().click().catch(() => {})
await p.waitForTimeout(400)
await p.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
await p.waitForTimeout(1600)
await p.locator('[data-auditor-start] button').click({ force: true }).catch(async () => {
  await p.getByText('평가 서류', { exact: true }).first().click({ force: true })
  await p.waitForTimeout(1200)
  await p.locator('[data-auditor-start] button').click()
})
await p.waitForTimeout(500)
await p.locator('[data-auditor-begin] button').click()
await p.waitForTimeout(2500)
await p.getByRole('button', { name: /편철 PDF 한 권/ }).click()
await p.waitForTimeout(900)
const dlg = p.locator('[data-app-dialog]').last()
async function settle() {
  for (let i = 0; i < 40; i++) {
    await p.waitForTimeout(700)
    const busy = await dlg.getByRole('button', { name: /PDF 내려받기/ }).isDisabled().catch(() => true)
    const n = await dlg.locator('img[data-pdf-page]').count()
    if (!busy && n >= 39) return n
  }
  return -1
}
await p.waitForTimeout(14000); console.log('settled pages', await dlg.locator('img[data-pdf-page]').count())

async function grab(tag) {
  const last = dlg.locator('img[data-pdf-page]').last()
  const src = await last.getAttribute('src')
  const f = `${OUT}/tmp-place-${tag}.jpg`
  fs.writeFileSync(f, Buffer.from(src.split(',')[1], 'base64'))
  return f
}
const right = await grab('right')
await dlg.getByRole('button', { name: '왼쪽 아래' }).click()
await p.waitForTimeout(14000); console.log('after left', await dlg.locator('img[data-pdf-page]').count())
const left = await grab('left')
await dlg.getByRole('button', { name: '가운데 아래' }).click()
await p.waitForTimeout(14000); console.log('after center', await dlg.locator('img[data-pdf-page]').count())
const center = await grab('center')
await p.waitForTimeout(300)
await p.screenshot({ path: `${OUT}/auditor-09-place-center.png` })
/* 실제 PDF 파일로 확인 — 마지막 장에 서명 그림이 얹혔는지 */
const [dl] = await Promise.all([
  p.waitForEvent('download', { timeout: 12000 }),
  dlg.getByRole('button', { name: /PDF 내려받기/ }).click(),
])
fs.copyFileSync(await dl.path(), '/workspace/tmp/aud/place.pdf')
console.log('saved place.pdf')
console.log(JSON.stringify({ right, left, center }))
await b.close()
