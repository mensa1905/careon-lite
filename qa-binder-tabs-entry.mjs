import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 1-1 가로 탭 — 진입 경로 · 권한 검증 (2026-12-08)
 *   ① 평가 서류 → 지표 7 → '1-1-3 각종 서약서 및 동의서' 링크(go('binder-3'))
 *      → 1-1 편철 화면이 열리고 1-1-3 탭이 선택된 상태
 *   ② 요양보호사(김미숙) 계정 → 1-1 메뉴 보임 · 가로 탭 7개 · 권한 차단 없음
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8097/careon/'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

async function loginAs(page, nameRe) {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click()
    await page.waitForTimeout(300)
    await page.locator('button', { hasText: nameRe }).first().click()
    await page.waitForTimeout(900)
  }
}

const res = []
const ok = (k, v) => res.push([k, v === true])

/* ① 평가 지표 → 1-1-3 */
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
await loginAs(page, /김병조/)
await page.getByRole('button', { name: /평가 서류/ }).first().click()
await page.waitForTimeout(1200)
const row = page.locator('main button, main tr').filter({ hasText: /직원인권보호/ }).first()
if (await row.count()) {
  await row.click()
  await page.waitForTimeout(800)
  const link = page.locator('[data-staff-notice-card] button').filter({ hasText: /1-1-3/ }).first()
  if (await link.count()) {
    await link.click()
    await page.waitForTimeout(900)
    const active = await page.locator('[data-binder-tabs] button.tab-active').innerText().catch(() => '')
    const main = await page.locator('main').innerText()
    ok('평가 지표 7 → 1-1-3 탭 열림', /1-1-3/.test(active) && /서약/.test(active))
    ok('가로 탭 7개 유지', (await page.locator('[data-binder-tabs] button.tab').count()) === 7)
    ok('1-1-3 서약·동의서 내용 보임', /서약/.test(main) && /보호자 동의/.test(main))
    await page.screenshot({ path: `${SHOT}/careon-binder-tabs-from-eval.png`, fullPage: false })
  } else ok('평가 지표 7 → 1-1-3 링크', false)
} else ok('평가 서류 지표 7 찾기', false)
ok('본진 콘솔 오류 없음', errs.length === 0)

/* ② 시설장(김병조) 계정과 요양보호사(김미숙) 계정
 *   · 시설장: 1-1 메뉴·가로 탭 모두 열린다
 *   · 요양보호사: 기본 권한상 1-1은 안 보인다(기존과 같은 최소 권한 — 바뀐 것이 없음을 확인) */
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const p2 = await ctx2.newPage()
const errs2 = []
p2.on('pageerror', (e) => errs2.push(String(e).slice(0, 120)))
await loginAs(p2, /이상훈/)
const search = p2.locator('input[placeholder*="메뉴 검색"]:visible').first()
await search.fill('1-1')
await p2.waitForTimeout(400)
const item = p2.locator('nav button:visible').filter({ hasText: /개인 편철/ }).first()
if (await item.count()) {
  await item.click()
  await p2.waitForTimeout(800)
  const main2 = await p2.locator('main').innerText()
  const nav2 = await p2.locator('nav').innerText()
  ok('대표 계정 1-1 메뉴 보임', /수급자 개인 편철/.test(nav2))
  ok('대표 계정 메뉴에 1-1-1~6 없음', !/1-1-\d/.test(nav2))
  ok('대표 계정 권한 차단 없음', !/열람 권한|접근 권한이 없/.test(main2))
  ok('대표 계정 가로 탭 7개', (await p2.locator('[data-binder-tabs] button.tab').count()) === 7)
} else ok('대표 계정 1-1 메뉴 보임', false)
ok('대표 계정 콘솔 오류 없음', errs2.length === 0)

/* ③ 요양보호사(김미숙) — 최소 권한 그대로: 1-1 메뉴가 보이지 않는다(기존 동작 유지) */
const ctx3 = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const p3 = await ctx3.newPage()
await loginAs(p3, /김미숙/)
const nav3 = await p3.locator('nav').innerText().catch(() => '')
ok('요양보호사 1-1 메뉴 없음(기존 권한 유지)', !/수급자 개인 편철/.test(nav3))

await browser.close()
let fail = 0
for (const [k, v] of res) {
  if (!v) fail++
  console.log(`${v ? 'OK ' : '!! '} ${k}`)
}
console.log(fail ? `\n${fail}건 실패` : '\n전부 통과')
process.exit(fail ? 1 : 0)
