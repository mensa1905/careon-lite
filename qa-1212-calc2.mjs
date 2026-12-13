import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const OUT = process.env.OUT ?? '/workspace/downloads/calcqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1300 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
const ok = (cond, name, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)
const mainText = () => page.locator('main').innerText()

await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1000)
}
const go = async (no) => {
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  await sbox.fill(no)
  await page.waitForTimeout(350)
  await page.locator(`nav button[title^="${no} "]`).first().click({ force: true })
  await page.waitForTimeout(700)
}

/* ───── A. 7-2 — 연도·기관유형 프리셋 ───── */
await go('7-2')
let t = await mainText()
ok(t.includes('2027년 노인요양공동생활가정'), '7-2 배지 — 2027년 공동생활가정')
ok(t.includes('고시 개정 전'), '7-2 — 고시 개정 전 표시')
await page.locator('main').getByRole('button', { name: /^수정$/ }).first().click()
await page.waitForTimeout(400)
t = await mainText()
ok(/2027년[\s\S]{0,80}공동생활가정/.test(t) && /2026년[\s\S]{0,80}공동생활가정/.test(t), '7-2 연도별 프리셋 버튼(2026·2027)')
await page.screenshot({ path: `${OUT}/72-presets.png`, fullPage: true })

/* 1인실 상급침실 6,000으로, 3등급 67,000으로 */
const inp = (label) => page.getByLabel(label, { exact: true }).first()
await inp('3등급 1일 수가').fill('67000')
await inp('1인실 1일 차액').fill('6000')
await page.locator('main').getByRole('button', { name: /^저장$/ }).first().click()
await page.waitForTimeout(700)
t = await mainText()
ok(t.includes('67,000'), '7-2 저장 — 3등급 67,000')

/* ───── B. 7-1 상급침실료 — 같은 칸 공유 ───── */
await go('7-1')
t = await mainText()
ok(t.includes('상급침실료 (1인실·2인실)'), '7-1 상급침실료 카드')
ok(t.includes('6,000'), '7-1에 7-2에서 고친 1인실 6,000 표시')
ok(t.includes('일반실(다인실)'), '7-1 일반실(다인실) 표기')
await page.screenshot({ path: `${OUT}/71-park.png`, fullPage: true })
/* 카드 안 [수정] → 2인실 4,500 → 저장 */
const card = page.locator('main').locator('div.card').filter({ hasText: '상급침실료 (1인실·2인실)' }).first()
await card.getByRole('button', { name: /^수정$/ }).first().click()
await page.waitForTimeout(300)
await card.getByLabel('2인실 1일 비용').fill('4500')
await card.getByRole('button', { name: /^저장$/ }).first().click()
await page.waitForTimeout(600)
t = await mainText()
ok(t.includes('4,500'), '7-1에서 2인실 4,500 저장')

/* ───── C. 7-2에 그 값이 그대로 ───── */
await go('7-2')
t = await mainText()
ok(t.includes('4,500'), '7-2에 7-1에서 고친 2인실 4,500 반영')

/* ───── D. 6-1 — 7-2 변경이 즉시 ───── */
await go('6-1')
t = await mainText()
ok(t.includes('67,000'), '6-1 일당 수가 — 7-2에서 고친 3등급 67,000')
await page.getByRole('button', { name: /직접 계산/ }).first().click()
await page.waitForTimeout(200)
await page.locator('main button').filter({ hasText: /^1인실/ }).first().click()
await page.waitForTimeout(400)
t = await mainText()
ok(t.includes('180,000'), '6-1 ⑤ 1인실 6,000×30 = 180,000')
await page.screenshot({ path: `${OUT}/61-sync.png`, fullPage: true })

/* ───── E. 6번 상세 — 기타 실비 편집 ───── */
await go('6-2')
await page.waitForTimeout(600)
const detailBtn = page.locator('main button[title*="산출 근거"]').first()
ok(await detailBtn.count() > 0, '6번 산출 근거 버튼')
await detailBtn.click()
await page.waitForTimeout(600)
t = await page.locator('main').innerText()
const modal = page.locator('[role="dialog"], .fixed.inset-0').last()
const mt = await modal.innerText()
ok(mt.includes('⑦ 기타 실비'), '6번 상세 — 기타 실비 구역')
await page.getByRole('button', { name: /항목 추가/ }).last().click()
await page.waitForTimeout(300)
await page.getByLabel('기타 실비 항목명').last().fill('약값')
await page.getByLabel('기타 실비 금액').last().fill('5000')
await page.waitForTimeout(600)
const mt2 = await modal.innerText()
ok(/⑦ 기타 실비[\s\S]{0,120}5,000/.test(mt2), '6번 — 기타 실비 5,000 합산', mt2.match(/⑦ 기타 실비[\s\S]{0,80}/)?.[0]?.replace(/\n/g, ' / '))
await page.screenshot({ path: `${OUT}/6-items.png`, fullPage: true })
const who = mt2.split('\n')[0]
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

/* ───── F. 6-1 어르신 모드 — 6번에서 적은 기타 실비가 보인다 ───── */
await go('6-1')
await page.getByRole('button', { name: /어르신 정보에서 불러오기/ }).first().click()
await page.waitForTimeout(200)
const name = (await page.locator('main button').filter({ hasText: /\(.*등급 · .*%\)/ }).first().innerText()).replace(/\s+/g, ' ').split(' ')[0]
await page.locator('main button').filter({ hasText: /\(.*등급 · .*%\)/ }).first().click()
await page.waitForTimeout(700)
t = await mainText()
ok(t.includes('약값') && t.includes('5,000'), '6-1 어르신 모드 — 6번 기타 실비(약값 5,000) 연동', `${name} / ${who}`)
await page.screenshot({ path: `${OUT}/61-resident-items.png`, fullPage: true })

console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)))
await browser.close()
