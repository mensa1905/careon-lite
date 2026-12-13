import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:4180/careon/'
const OUT = process.env.OUT ?? '/workspace/downloads/evalqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
const ok = (cond, name, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)

await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1600)
}

/* 10-11 평가 서류 — 상단 탭/사이드바의 「평가 서류」로 들어간다 */
const evTab = page.getByText('평가 서류', { exact: true }).first()
await evTab.click({ force: true })
await page.waitForTimeout(1600)
let t = await page.locator('main').innerText()
ok(t.includes('예상 점수'), '상단 「예상 점수」 타일')
ok(/\/100점/.test(t), '예상 점수 /100점 표기', (t.match(/예상 점수[\s\S]{0,80}/) ?? [''])[0].replace(/\n/g, ' '))
await page.screenshot({ path: `${OUT}/eval-summary.png` })

/* 26번 목욕 펼치기 */
const row26 = page.locator('[data-panel-item]')
await page.locator('button[aria-expanded]', { hasText: '목욕 서비스' }).first().click()
await page.waitForTimeout(1200)
const panel = page.locator('[data-panel-item="26"]')
ok((await panel.count()) > 0, '지표 26 패널 열림')
t = await panel.innerText()
ok(t.includes('만점 컷라인'), '만점 컷라인 카드')
ok(/만점 컷라인\s*4점/.test(t.replace(/\n/g, ' ')), '26번 4점 표시', (t.match(/만점 컷라인[\s\S]{0,40}/) ?? [''])[0].replace(/\n/g, ' '))
ok(t.includes('월 4회') && t.includes('3점'), '① 월 4회 3점 복원')
ok(t.includes('적용 공고월 다음 달~평가일'), '적용기간 표시')
ok(t.includes('인포그래픽'), '인포그래픽 카드')
/* 이 지표가 몇 점인지 */
ok(/지금\s*\d+(\.\d)?\s*\/\s*4점/.test(t.replace(/\n/g, ' ')), '지금 점수 /4점', (t.match(/지금[\s\S]{0,20}/) ?? [''])[0].replace(/\n/g, ' '))
/* 인포그래픽 실제 로드 */
const img = panel.locator('[data-infographic="26"] img').first()
const loaded = await img.evaluate((el) => el.complete && el.naturalWidth > 0)
ok(loaded, '인포그래픽 이미지 로드', String(await img.getAttribute('src')))
await panel.scrollIntoViewIfNeeded()
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/eval-26.png`, fullPage: false })

/* 확대 */
await panel.getByRole('button', { name: /확대/ }).first().click()
await page.waitForTimeout(900)
const dlg = page.locator('[data-app-dialog]').first()
ok((await dlg.count()) > 0, '확대 창 열림')
const dlgImg = dlg.locator('img').first()
ok(await dlgImg.evaluate((el) => el.complete && el.naturalWidth > 0), '확대 이미지 로드')
await page.screenshot({ path: `${OUT}/eval-26-zoom.png` })
await dlg.getByRole('button', { name: '닫기' }).first().click()
await page.waitForTimeout(500)

/* 지표 21 (킥 2개) · 7 (복원 ①) 확인 */
await page.locator('button[aria-expanded]', { hasText: '직원인권보호' }).first().click()
await page.waitForTimeout(900)
const p7 = page.locator('[data-panel-item="7"]')
const t7 = await p7.innerText()
ok(t7.includes('폭언·폭행·성희롱 예방 포스터'), '7번 ① 포스터 복원')
await page.screenshot({ path: `${OUT}/eval-7.png` })

console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)))
await browser.close()
