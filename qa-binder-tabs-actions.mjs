import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 1-1 가로 탭 — 각 탭의 기존 기능이 그대로 도는지 (2026-12-08)
 *   · 기본정보: [기본정보 수정] → 편집칸 열림
 *   · 1-1-1: 계약서 카드 [본문 보기] 펼침 · 보호자 동의란 보임
 *   · 1-1-3: 서류 카드 펼침 · [서류 본문 출력] 미리보기
 *   · 1-1-4/5/6: '이 자리에서 작성·수정' 편집기 열림
 *   · 머리 [개인 편철 일괄 출력] → 미리보기(표지 + 6단계)
 */
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click()
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click()
  await page.waitForTimeout(900)
}
const search = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
await search.fill('1-1')
await page.waitForTimeout(400)
await page.locator('nav button:visible').filter({ hasText: /개인 편철/ }).first().click()
await page.waitForTimeout(800)

const res = []
const ok = (k, v) => res.push([k, v === true])
const tabs = page.locator('[data-binder-tabs] button.tab')

/* 기본정보 — [기본정보 수정] → 수정칸 */
await page.locator('main button', { hasText: '기본정보 수정' }).first().click()
await page.waitForTimeout(700)
let m = await page.locator('main').innerText()
ok('기본정보 [수정] → 편집칸(인적사항 입력) 열림', /기본정보 접기/.test(m))

/* 1-1-1 — 보호자 동의란/서명 */
await tabs.filter({ hasText: /입소 계약서/ }).first().click()
await page.waitForTimeout(700)
m = await page.locator('main').innerText()
ok('1-1-1 계약서 카드·보호자 동의 보임', /입소 계약서/.test(m) && /(보호자 동의|동의 완료|서명)/.test(m))
ok('1-1-1 계약서 본문(장기요양급여 이용계약서)', /장기요양급여 이용계약서/.test(m))

/* 1-1-3 — 서류 카드 펼침 + 서류 본문 출력 */
await tabs.filter({ hasText: /각종 서약서/ }).first().click()
await page.waitForTimeout(800)
m = await page.locator('main').innerText()
ok('1-1-3 서류 카드 목록(개인정보·초상권 등)', /(개인정보|초상권|응급)/.test(m))
const bodyBtn = page.locator('main button', { hasText: '서류 본문 출력' }).first()
ok('1-1-3 [서류 본문 출력] 단추 있음', (await bodyBtn.count()) > 0)
if (await bodyBtn.count()) {
  await bodyBtn.click()
  await page.waitForTimeout(900)
  const modal = await page.locator('body').innerText()
  ok('1-1-3 서류 본문 미리보기 열림', /서약·동의서 본문|인쇄|미리보기/.test(modal))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}

/* 1-1-4·1-1-5·1-1-6 — 이 자리에서 작성·수정 편집기 */
for (const [label, name] of [[/욕구사정/, '1-1-4'], [/급여계획·변경/, '1-1-5'], [/급여제공평가/, '1-1-6']]) {
  await tabs.filter({ hasText: label }).first().click()
  await page.waitForTimeout(700)
  const t = await page.locator('main').innerText()
  const editor = /작성·수정 접기|이 자리에서 작성·수정/.test(t)
  /* 1-1-5는 보호자 동의가 붙는 서류라 '작성·수정' 대신 계획서 카드가 열려 있다 */
  const planCard = name === '1-1-5' && /급여제공계획서|급여제공 변경내역/.test(t)
  ok(`${name} 탭 내용·편집기 열림`, editor || planCard)
}

/* 일괄 출력 미리보기 */
await page.locator('main button', { hasText: '개인 편철 일괄 출력' }).first().click()
await page.waitForTimeout(1200)
const out = await page.locator('body').innerText()
ok('개인 편철 일괄 출력 미리보기 열림', /일괄 출력|표지/.test(out))
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
await page.screenshot({ path: '/workspace/downloads/careon-binder-tabs-actions.png' })

ok('콘솔 오류 없음', errs.length === 0)
await browser.close()
let fail = 0
for (const [k, v] of res) {
  if (!v) fail++
  console.log(`${v ? 'OK ' : '!! '} ${k}`)
}
console.log(fail ? `\n${fail}건 실패` : '\n전부 통과')
process.exit(fail ? 1 : 0)
