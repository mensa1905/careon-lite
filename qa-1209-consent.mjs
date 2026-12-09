import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 1-1-3 응급이송 동의서 기도삽관/심폐소생술 선택·저장·인쇄 반영 + 제재기록 표 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8899/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = process.env.SHOT ?? '/workspace/work/areumdaun-care/shots-1209'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 200)))
page.on('console', (m) => m.type() === 'error' && errs.push('CONSOLE ' + m.text().slice(0, 200)))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
const picker = page.getByText('직원 목록에서 선택 (시제품용)')
if (await picker.count()) {
  await picker.first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(500)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(1500)
}
await page.locator('aside:visible nav button[title^="1."]').first().click().catch(() => {})
await page.waitForTimeout(400)
await page.locator('aside:visible nav button[title^="1-1 "]').first().click()
await page.waitForTimeout(1200)

/* 1-1-3 탭 */
{
  const tabs = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.innerText.replace(/\n/g, ' ').trim()).filter((t) => /1-1-/.test(t)))
  console.log('탭 후보:', JSON.stringify(tabs.slice(0, 12)))
  await page.locator('button', { hasText: '각종 서약서' }).first().click()
}
await page.waitForTimeout(1200)

/* 응급이송·응급처치 동의서 카드 펴기 */
const card = page.getByRole('button', { name: /응급이송·응급처치 동의서/ }).first()
console.log('카드:', await card.count())
await card.scrollIntoViewIfNeeded()
await card.click()
await page.waitForTimeout(900)

const box = await page.locator('[role="radiogroup"]', { hasText: '기도삽관' }).first().boundingBox().catch(() => null)
console.log('기도삽관 묶음 box:', JSON.stringify(box))
const gA = page.locator('[role="radiogroup"][aria-label*="기도삽관"]').first()
const gB = page.locator('[role="radiogroup"][aria-label*="심폐소생술"]').first()
console.log('묶음 수:', await gA.count(), await gB.count())
if (!(await gA.count())) {
  const labels = await page.evaluate(() => [...document.querySelectorAll('[role="radiogroup"]')].map((g) => g.getAttribute('aria-label')))
  console.log('radiogroup labels:', JSON.stringify(labels))
}
await gA.getByRole('radio', { name: /실시/ }).first().click()
await page.waitForTimeout(500)
await gB.getByRole('radio', { name: /미실시/ }).first().click()
await page.waitForTimeout(700)
await page.screenshot({ path: SHOT + '/15-emergency-picked.png' })
const state = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
  const r = (s.residents || []).find((x) => x.name === '박종수') || (s.residents || [])[0]
  const d = (r?.docs || []).find((x) => x.key === 'emergencyCare')
  return { name: r?.name, doc: d }
})
console.log('저장된 선택:', JSON.stringify(state))
const btnTexts = await page.evaluate(() =>
  [...document.querySelectorAll('[role="radiogroup"]')].map((g) => ({
    label: g.getAttribute('aria-label'),
    on: [...g.querySelectorAll('[data-pickv]')].filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.innerText.replace(/\n/g, ' ')),
  })),
)
console.log('버튼 상태:', JSON.stringify(btnTexts))

/* 인쇄 미리보기 */
await page.getByRole('button', { name: /서류 본문 출력/ }).first().click()
await page.waitForTimeout(2500)
{
  const all = await page.evaluate(() => [...document.querySelectorAll('button')].map((b, i) => ({ i, t: JSON.stringify(b.innerText.slice(0, 40)) })).filter((x) => /단/.test(x.t)))
  console.log('미리보기 단추들:', JSON.stringify(all.slice(0, 20)))
  const clicked = await page.evaluate(() => {
    const bs = [...document.querySelectorAll('button')].filter((x) => (x.innerText || '').includes('응급이송'))
    const t = bs.map((b) => (b.innerText || '').replace(/\n/g, ' ').slice(0, 26))
    const target = bs[bs.length - 1]
    if (target) target.click()
    return { n: bs.length, t }
  })
  console.log('미리보기 서류 단추:', JSON.stringify(clicked))
}
await page.waitForTimeout(1500)
const previewText = await page.locator('body').innerText()
console.log('☑ 포함 줄:', JSON.stringify(previewText.split('\n').filter((l) => /☑|기도삽관/.test(l)).slice(0, 8)))
const pv = await page.evaluate(() =>
  [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /기도삽관|심폐소생술/.test(e.textContent || '')).map((e) => e.textContent.trim()).slice(0, 6),
)
console.log('페이지 안 문구:', JSON.stringify(pv))
const paper = await page.evaluate(() => {
  const p = document.querySelector('.doc-preview-paper')
  if (!p) return 'none'
  const t = p.innerText
  const i = t.indexOf('기도삽관')
  return { len: t.length, around: t.slice(Math.max(0, i - 120), i + 160).replace(/\n/g, ' ⏎ ') }
})
console.log('인쇄 종이:', JSON.stringify(paper))
await page.screenshot({ path: SHOT + '/16-print-preview.png' })
const h = await page.evaluate(() => {
  const els = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === '기도삽관')
  if (!els.length) return 'none'
  els[els.length - 1].scrollIntoView({ block: 'center' })
  return 'ok'
})
console.log('스크롤:', h)
await page.waitForTimeout(700)
await page.screenshot({ path: SHOT + '/17-print-emergency.png' })
console.log('ERRS:', errs.slice(0, 6))
await browser.close()
