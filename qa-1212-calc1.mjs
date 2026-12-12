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
const mainText = () => page.locator('main').innerText()

/* ───── A. 6-1 기본 — 7-2 수가(2027) 연동 ───── */
await go('6-1')
let t = await mainText()
ok(t.includes('본인부담금 간편계산기'), '6-1 화면')
ok(t.includes('2027년 노인요양공동생활가정'), '7-2 수가 기준 표시(2027 공동생활가정)')
ok(t.includes('66,080'), '3~5등급 1일 수가 66,080')
ok(t.includes('13,500'), '④ 식사재료비 1일 13,500 (7-2 조·중·석)')
ok(t.includes('1,500'), '⑦ 간식 1일 1,500')
ok(t.includes('어르신 정보에서 불러오기') && t.includes('직접 계산'), '두 모드 버튼')
await page.screenshot({ path: `${OUT}/61-default.png`, fullPage: true })

/* ───── B. 직접 계산 — 1인실 상급침실료 ───── */
await page.getByRole('button', { name: /직접 계산/ }).first().click()
await page.waitForTimeout(300)
const roomBtn = page.locator('main button').filter({ hasText: /^1인실/ }).first()
await roomBtn.click()
await page.waitForTimeout(400)
t = await mainText()
ok(t.includes('1인실 · 1일 5,000원 × 30일') || t.includes('1일 5,000원'), '1인실 선택 → 1일 5,000 적용', t.match(/1인실[^\n]*/)?.[0] ?? '')
ok(t.includes('150,000'), '⑤ 상급침실료 150,000 (5,000×30)')

/* ───── C. 기타 실비 2건 입력 → ⑧·⑩ 합산 ───── */
const before = await page.evaluate(() => {
  const m = document.querySelector('main').innerText
  const hit = m.match(/⑩ 본인부담총액 \(①\+⑧\)\n?([\d,]+)원/)
  return hit ? Number(hit[1].replace(/,/g, '')) : null
})
await page.getByRole('button', { name: /항목 추가/ }).first().click()
await page.waitForTimeout(250)
await page.getByLabel('기타 실비 항목명').first().fill('약값')
await page.getByLabel('기타 실비 금액').first().fill('12000')
await page.getByRole('button', { name: /항목 추가/ }).first().click()
await page.waitForTimeout(250)
await page.getByLabel('기타 실비 항목명').nth(1).fill('병원비')
await page.getByLabel('기타 실비 금액').nth(1).fill('8000')
await page.waitForTimeout(500)
t = await mainText()
const after = await page.evaluate(() => {
  const m = document.querySelector('main').innerText
  const hit = m.match(/⑩ 본인부담총액 \(①\+⑧\)\n?([\d,]+)원/)
  return hit ? Number(hit[1].replace(/,/g, '')) : null
})
ok(t.includes('약값') && t.includes('병원비'), '기타 실비 항목 2건 표시')
ok(before !== null && after !== null && after - before === 20000, '⑩ 총액이 기타 실비 20,000만큼 증가', `${before} → ${after}`)
ok(t.includes('20,000'), '기타 실비 합계 20,000 표시')
await page.screenshot({ path: `${OUT}/61-items.png`, fullPage: true })

/* ───── D. 어르신 모드 — 1-1 등급·본인부담률·호실 자동 ───── */
await page.getByRole('button', { name: /어르신 정보에서 불러오기/ }).first().click()
await page.waitForTimeout(300)
const pick = page.locator('main button').filter({ hasText: /\(.*등급 · .*%\)/ }).first()
const residentLabel = (await pick.innerText().catch(() => '')).replace(/\s+/g, ' ')
await pick.click()
await page.waitForTimeout(600)
t = await mainText()
ok(t.includes('불러온 값'), '어르신 모드 — 불러온 값 표시')
ok(/불러온 값[\s\S]{0,200}(등급|감경|일반)/.test(t), '등급·본인부담률·호실 표시', residentLabel)
await page.screenshot({ path: `${OUT}/61-resident.png`, fullPage: true })

/* 저장 결과 — 수가표·기타 실비 */
const store = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('areumdaun-care'))
  const s = JSON.parse(localStorage.getItem(k) ?? '{}')
  return { key: k, year: s.feeTable?.year, kind: s.feeTable?.kind, g3: s.feeTable?.grades?.['3등급'], g1: s.feeTable?.grades?.['1등급'], room1: s.feeTable?.roomTypes?.find((r) => r.name === '1인실')?.daily, extraCosts: s.extraCosts }
})
console.log('STORE', JSON.stringify(store))
ok(store.year === 2027 && store.kind === 'home', '저장된 수가표 연도·기관유형 2027/home')
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)))
await browser.close()
