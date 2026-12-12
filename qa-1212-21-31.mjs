/* 2026-12-12 — 2-1~2-5 상단 버튼 한 줄 · 3-1 탭 정리 · 비위관 3항목 · 도뇨관 원본표 · 2-1 모순 링크 검증
 * 사용: BASE=http://127.0.0.1:8199/careon/ VW=1440 node qa-1212-21-31.mjs
 */
import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8199/careon/'
const CHROME = process.env.CHROME ?? '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const VW = Number(process.env.VW ?? 1440)
const SHOT = process.env.SHOT ?? '/workspace/downloads/1212-21-31'
let pass = 0
let fail = 0
const ok = (n, c, x = '') => {
  ;(c ? pass++ : fail++)
  console.log(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`)
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: 1000 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(1000)
}

const openDrawer = async () => {
  if (VW >= 1024) return
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(300)
}
const closeDrawer = async () => {
  if (VW >= 1024) return
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(300)
}
const openScreen = async (no, textRe) => {
  await openDrawer()
  const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  if (await sbox.count()) {
    await sbox.fill(no)
    await page.waitForTimeout(500)
  }
  const hit = page.locator('nav:visible button').filter({ hasText: textRe }).first()
  await hit.click({ timeout: 3000, force: true }).catch(() => {})
  await closeDrawer()
  await page.waitForTimeout(1000)
}
const overflow = () => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth))
const bodyText = () => page.evaluate(() => document.body.innerText || '')

/* 상단 버튼 줄 상태 — 한 줄인가(버튼 top이 모두 같은가)·줄 안에서 넘치지 않는가 */
const barState = () =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-care-topbar]')
    if (!bar) return null
    const btns = [...bar.querySelectorAll('button')]
    const tops = btns.map((b) => Math.round(b.getBoundingClientRect().top))
    const on = btns.find((b) => b.getAttribute('data-on') === '1')
    return {
      n: btns.length,
      oneLine: new Set(tops).size === 1,
      innerOverflow: Math.max(0, bar.scrollWidth - bar.clientWidth),
      labels: btns.map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()),
      active: on ? (on.textContent || '').replace(/\s+/g, ' ').trim() : '',
      barWidth: Math.round(bar.getBoundingClientRect().width),
    }
  })

/* ── 2-1 : 안내문구 제거 + 한 줄 ── */
await openScreen('2-1', /요양급여제공 기록/)
const t21 = await bodyText()
ok('2-1 화면 열림', t21.includes('요양급여'))
ok('상단 「예전 2-1-1·2-1-3 메뉴는 이 화면의 탭으로 합쳤습니다」 문구 없음', !t21.includes('합쳤습니다'))
const b1 = await barState()
ok('2-1 상단 버튼 줄 있음(7개)', !!b1 && b1.n === 7, b1 ? `${b1.n}개` : '없음')
ok('2-1 상단 버튼이 한 줄', !!b1 && b1.oneLine, b1 ? `top 묶음 ${b1.oneLine}` : '')
ok('2-1 상단 줄 안쪽 가로 넘침 0', !!b1 && (VW < 1024 || b1.innerOverflow === 0), b1 ? `${b1.innerOverflow}px` : '')
ok('2-1 활성 표시(2-1)', !!b1 && b1.active.includes('2-1') && !b1.active.includes('2-1-1'), b1 ? b1.active : '')
ok(`페이지 가로 넘침 0 (2-1, ${VW}px)`, (await overflow()) === 0)
await page.screenshot({ path: `${SHOT}-21-${VW}.png`, fullPage: false }).catch(() => {})

/* 2-1-1 · 2-1-3 탭 전환 */
await page.locator('[data-care-topbar] button', { hasText: '식사 도움' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(800)
const bMeal = await barState()
ok('2-1-1 식사 도움 탭으로 전환되고 활성 표시', !!bMeal && bMeal.active.includes('식사 도움'), bMeal ? bMeal.active : '')
await page.locator('[data-care-topbar] button', { hasText: '특이사항' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(800)
const bSpec = await barState()
ok('2-1-3 특이사항 탭으로 전환되고 활성 표시', !!bSpec && bSpec.active.includes('특이사항'), bSpec ? bSpec.active : '')
await page.locator('[data-care-topbar] button', { hasText: '요양급여제공 기록' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(700)

/* ── 2-2 ~ 2-5 : 같은 줄이 늘 위에, 한 줄, 활성 표시 ── */
const pages = [
  ['2-2', /식이형태/, '식이형태'],
  ['2-3', /구강관리/, '구강관리'],
  ['2-4', /배설관찰기록/, '배설관찰'],
  ['2-5', /목욕기록/, '목욕기록'],
]
for (const [no, re, label] of pages) {
  await openScreen(no, re)
  await page.waitForTimeout(500)
  const b = await barState()
  ok(`${no} 화면에 상단 버튼 줄 계속 표시`, !!b && b.n === 7, b ? `${b.n}개` : '없음')
  ok(`${no} 상단 버튼 한 줄`, !!b && b.oneLine)
  ok(`${no} 상단 줄 안쪽 가로 넘침 0`, !!b && (VW < 1024 || b.innerOverflow === 0), b ? `${b.innerOverflow}px` : '')
  ok(`${no} 활성 표시 = ${label}`, !!b && b.active.includes(label), b ? b.active : '')
  ok(`${no} 페이지 가로 넘침 0`, (await overflow()) === 0)
  await page.screenshot({ path: `${SHOT}-${no.replace('-', '')}-${VW}.png`, fullPage: false }).catch(() => {})
}

/* ── 3-1 : 탭 정리 · 비위관 3항목 · 도뇨관 원본표 ── */
await openScreen('3-1', /간호급여제공기록/)
const t31 = await bodyText()
ok('3-1 화면 열림', t31.includes('간호급여제공기록'))
const tabs31 = await page.evaluate(() =>
  [...document.querySelectorAll('[data-nurse-tabs] button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()),
)
ok('3-1 상단 탭에 「활력」 없음', !tabs31.some((t) => t.includes('활력')), tabs31.join(' / '))
ok('3-1 상단 탭에 「체중·구강·응급」 없음', !tabs31.some((t) => t.includes('체중') || t.includes('구강') || t.includes('응급')), tabs31.join(' / '))
ok('3-1 탭 = 간호일지 · 비위관 · 도뇨관', tabs31.length === 3, tabs31.join(' / '))

/* 비위관 */
await page.locator('[data-nurse-tabs] button', { hasText: '비위관관리' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(600)
await page.locator('main button', { hasText: '기록 추가' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(700)
const modal = await page.evaluate(() => {
  const m = document.querySelector('[data-app-dialog]')
  const dateVals = m ? [...m.querySelectorAll('input[type="date"]')].map((i) => i.value) : []
  /* 날짜칸은 연·월·일 세 칸 + 숨은 date 입력으로 그려진다 — 날짜 위젯 몫은 빼고 센다 */
  const others = m
    ? [...m.querySelectorAll('input, textarea')].filter((i) => i.tagName === 'TEXTAREA' || (i.type !== 'date' && !['연도', '월', '일'].includes(i.getAttribute('aria-label') || ''))).length
    : -1
  const labels = m ? [...m.querySelectorAll('div')].map((x) => x.firstChild && x.firstChild.nodeType === 3 ? (x.firstChild.textContent || '').trim() : '').filter(Boolean).slice(0, 12) : []
  return { labels, dateVals, inputs: m ? [...m.querySelectorAll('input, textarea')].length : -1, others, text: m ? (m.innerText || '').replace(/\s+/g, ' ').slice(0, 200) : '' }
})
ok('3-1 비위관 [기록 추가] — 날짜칸 2개(최초 삽입일·교환일)', !!modal && modal.dateVals.length === 2, modal ? JSON.stringify(modal.dateVals) : '')
ok('3-1 비위관 — 최초 삽입일에 기존 값/오늘 기본값', !!modal && /^\d{4}-\d{2}-\d{2}$/.test(modal.dateVals[0] ?? ''), modal ? modal.dateVals[0] : '')
ok('3-1 비위관 — 날짜칸 2개 + 비고 한 칸뿐(다른 입력칸 없음)', !!modal && modal.dateVals.length === 2 && modal.others === 1, modal ? `날짜 ${modal.dateVals.length}개 · 글자칸 ${modal.others}개 · ${modal.text}` : '')
ok('3-1 비위관 — 최초 삽입일·교환일·비고 세 항목', !!modal && modal.text.includes('최초 삽입일') && modal.text.includes('교환일') && modal.text.includes('비고') && !modal.text.includes('잔여량') && !modal.text.includes('영양액'), modal ? modal.text : '')
await page.screenshot({ path: `${SHOT}-31-ltube-${VW}.png`, fullPage: false }).catch(() => {})
await page.locator('[data-app-dialog] button', { hasText: '취소' }).first().click({ force: true }).catch(async () => {
  await page.keyboard.press('Escape').catch(() => {})
})
await page.waitForTimeout(500)

/* 도뇨관 */
await page.locator('[data-nurse-tabs] button', { hasText: '도뇨관관리' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(700)
const foley = await page.evaluate(() => {
  const t = document.querySelector('main table')
  if (!t) return null
  const heads = [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim())
  return { heads, weeks: t.querySelectorAll('tbody tr').length, text: (document.querySelector('main')?.innerText || '').slice(0, 200) }
})
ok('3-1 도뇨관 = 간호기록지 「유치도뇨관 관리 기록」 표', !!foley && foley.heads.some((h) => h.includes('점검일')) && foley.heads.some((h) => h.includes('URINE BAG')), foley ? foley.heads.join(' | ') : '표 없음')
ok('3-1 도뇨관 — 5주차 행', !!foley && foley.weeks >= 5, foley ? `${foley.weeks}행` : '')
ok('3-1 도뇨관 — 점검자 서명칸 있음', !!foley && foley.heads.some((h) => h.includes('점검자')))
ok(`페이지 가로 넘침 0 (3-1, ${VW}px)`, (await overflow()) === 0)
await page.screenshot({ path: `${SHOT}-31-foley-${VW}.png`, fullPage: false }).catch(() => {})

/* ── 2-1 모순 → 바로잡기 링크가 실제 화면으로 ── */
await openScreen('2-1', /요양급여제공 기록/)
/* 어르신 바꾸기 — 1440 미만은 헤더 [수급자 패널]을 열어 고르고 바깥을 눌러 닫는다 */
if (VW < 1440) {
  const panelBtn = page.locator('button[title="수급자 패널"]').first()
  if (await panelBtn.count()) {
    await panelBtn.click({ force: true }).catch(() => {})
    await page.waitForTimeout(500)
  }
}
const kimBtn = page.locator('button:visible').filter({ hasText: /김영수/ }).first()
if (await kimBtn.count()) await kimBtn.click({ force: true }).catch(() => {})
else await page.locator('button').filter({ hasText: /김영수/ }).first().click({ force: true }).catch(() => {})
if (VW < 1440) {
  await page.waitForTimeout(300)
  await page.mouse.click(12, 520).catch(() => {})
}
await page.waitForTimeout(900)
const banner = await page.evaluate(() => {
  const el = document.querySelector('[data-cross="banner"]')
  return el ? { count: el.getAttribute('data-cross-count'), txt: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 400) } : null
})
ok('2-1 김영수 모순 배너', !!banner && banner.count !== '0', banner ? banner.txt.slice(0, 120) : '없음')
ok('모순 버튼 문구가 「3-2에서 보기」가 아님', !!banner && !banner.txt.includes('3-2에서 보기'), banner ? banner.txt : '')
if (banner && banner.count !== '0' && VW >= 1024) {
  const altBtn = page.locator('[data-cross="banner"] button').filter({ hasText: /^12-8 욕창예방 관리에서 보기$/ }).first()
  const target = (await altBtn.count()) ? altBtn : page.locator('[data-cross="banner"] button', { hasText: '바로잡기' }).first()
  const jumpedTo = (await altBtn.count()) ? 'alt(12-8)' : 'primary'
  console.log(`   · 누른 단추: ${jumpedTo}`)
  await target.click({ force: true }).catch(() => {})
  await page.waitForTimeout(1200)
  const after = await page.evaluate(() => ({
    txt: (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
    len: (document.querySelector('main')?.innerText || '').length,
  }))
  ok('바로잡기 클릭 → 빈 페이지 아님', after.len > 80, `${after.len}자 · ${after.txt.slice(0, 80)}`)
  ok('바로잡기 클릭 → 욕창예방 관리(12-8) 화면', after.txt.includes('욕창예방 관리'), after.txt.slice(0, 80))
  await page.screenshot({ path: `${SHOT}-cross-${VW}.png`, fullPage: false }).catch(() => {})
}

ok('콘솔 오류 0', errors.length === 0, errors.slice(0, 3).join(' | '))
console.log(`\n${pass}/${pass + fail} 통과${fail ? ` · 실패 ${fail}건` : ''}`)
await browser.close()
process.exit(fail ? 1 : 0)
