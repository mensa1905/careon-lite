import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 1-1 수급자 개인 편철 — 가로 탭 7개 검증 (2026-12-08)
 *   · 좌측 메뉴: 1-1 하나만 (1-1-1~1-1-6 사라짐)
 *   · 화면: 가로 탭 7개(기본정보 + 1-1-1~1-1-6) 배열·전환
 *   · 탭을 눌러도 화면(1-1)에서 벗어나지 않는다(주소·열린 탭 그대로)
 *   · 데스크톱 1440 · 모바일 390 가로 넘침 0 · 콘솔 오류 0
 * 사용: BASE=http://127.0.0.1:8097/careon/ node qa-binder-tabs.mjs
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8097/careon/'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const PREFIX = process.env.PREFIX ?? 'careon'
const CHROME = process.env.CHROME ?? '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

async function login(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click()
    await page.waitForTimeout(300)
    await page.locator('button', { hasText: /김병조|이상훈/ }).first().click()
    await page.waitForTimeout(900)
  }
}

async function openBinder(page) {
  const search = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
  await search.fill('1-1')
  await page.waitForTimeout(400)
  await page.locator('nav button:visible').filter({ hasText: /개인 편철/ }).first().click()
  await page.waitForTimeout(800)
}

async function overflow(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth
    const doc = document.documentElement
    const main = document.querySelector('main')
    const wide = []
    document.querySelectorAll('main *').forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.right > vw + 1 || r.left < -1)) {
        if (!el.closest('.overflow-x-auto')) wide.push({ tag: el.tagName, cls: String(el.className).slice(0, 50), right: Math.round(r.right) })
      }
    })
    return { vw, docOverflow: doc.scrollWidth - vw, mainOverflow: main ? main.scrollWidth - main.clientWidth : -1, wide: wide.slice(0, 5) }
  })
}

const out = []
const say = (k, v) => {
  out.push({ k, v })
  console.log(`${v === true || v === 0 ? 'OK ' : '!! '} ${k}: ${JSON.stringify(v)}`)
}

const browserErrors = []
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
page.on('console', (m) => {
  if (m.type() === 'error') browserErrors.push(m.text().slice(0, 200))
})
page.on('pageerror', (e) => browserErrors.push('pageerror: ' + String(e).slice(0, 200)))

await login(page)
await openBinder(page)

/* 1) 좌측 메뉴에 1-1-1~1-1-6이 없고 1-1 하나만 */
const navText = await page.locator('nav').innerText()
say('메뉴에 1-1-1~1-1-6 없음', !/1-1-\d/.test(navText))
say('메뉴에 1-1 개인 편철 있음', /1-1\s*수급자 개인 편철/.test(navText.replace(/\n/g, ' ')))

/* 2) 가로 탭 7개 */
const tabs = page.locator('[data-binder-tabs] button.tab')
const labels = await tabs.allInnerTexts()
say('탭 개수', await tabs.count())
say('탭 이름', labels.map((s) => s.replace(/\s+/g, ' ').trim()))

/* 3) 탭별 전환 — 누르면 그 단계 내용이 나오고 화면(1-1)은 그대로 */
const before = await page.evaluate(() => ({ url: location.href, tabs: document.querySelectorAll('nav').length }))
const markers = [
  ['1-1-1', '입소 계약서', /입소 계약서/],
  ['1-1-2', '표준이용계획·인정서', /인정서 · 표준 이용계획/],
  ['1-1-3', '각종 서약서·동의서', /수령·서명/],
  ['1-1-4', '욕구사정', /욕구사정|사정/],
  ['1-1-5', '급여계획·변경', /급여제공 변경내역/],
  ['1-1-6', '급여제공평가', /결과평가|평가/],
]
for (const [no, label, re] of markers) {
  const tab = tabs.filter({ hasText: new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first()
  await tab.click()
  await page.waitForTimeout(350)
  const main = await page.locator('main').innerText()
  const active = await page.locator('[data-binder-tabs] button.tab-active').innerText()
  const ok = re.test(main) && active.includes(label)
  say(`${no} ${label} 탭 전환`, ok)
  if (!ok) console.log('   main 일부:', main.slice(0, 180).replace(/\n/g, ' | '))
}

/* 4) 기본정보 탭 복귀 */
await tabs.filter({ hasText: /기본정보/ }).first().click()
await page.waitForTimeout(400)
const basicMain = await page.locator('main').innerText()
say('기본정보 탭 내용(기본정보 + 편철 목차 + 완비율)', /수급자 기본정보/.test(basicMain) && /편철 목차/.test(basicMain) && /편철 완비율/.test(basicMain))
const after = await page.evaluate(() => location.href)
say('탭 전환 중 주소 변화 없음', before.url === after)
const topTabs = await page.locator('div.flex.h-\[34px\]').first().innerText().catch(() => '')
const topBinder = await page.locator('button[title="1-1 수급자 개인 편철(정보관리)"]').count()
say('상단 열린 탭에 1-1 하나', topBinder <= 1 && !/1-1-1/.test(topTabs))

await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(300)
await page.screenshot({ path: `${SHOT}/${PREFIX}-binder-tabs-desktop.png`, fullPage: false })
await tabs.filter({ hasText: /입소 계약서/ }).first().click()
await page.waitForTimeout(400)
await page.screenshot({ path: `${SHOT}/${PREFIX}-binder-tabs-step.png`, fullPage: false })

const ovD = await overflow(page)
say('데스크톱 넘침', { doc: ovD.docOverflow, main: ovD.mainOverflow, wide: ovD.wide.length })
const barD = await page.evaluate(() => {
  const el = document.querySelector('[data-binder-tabs]')
  if (!el) return null
  return { scroll: el.scrollWidth, client: el.clientWidth, fits: el.scrollWidth <= el.clientWidth + 1 }
})
say('데스크톱 탭 7개 한 줄에 다 보임', barD)

/* 5) 모바일 390 — 탭 줄은 옆으로 밀리고, 화면은 넘치지 않는다 */
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(500)
const bar = await page.evaluate(() => {
  const el = document.querySelector('[data-binder-tabs]')
  if (!el) return null
  return { scroll: el.scrollWidth, client: el.clientWidth, tabs: el.querySelectorAll('button.tab').length }
})
say('모바일 탭 줄 가로 스크롤', bar)
const ovM = await overflow(page)
say('모바일 넘침', { doc: ovM.docOverflow, main: ovM.mainOverflow, wide: ovM.wide.length })
await page.screenshot({ path: `${SHOT}/${PREFIX}-binder-tabs-mobile.png`, fullPage: false })

say('콘솔 오류', browserErrors.length === 0 ? 0 : browserErrors.slice(0, 5))

await browser.close()
console.log('\n' + JSON.stringify(out, null, 1).slice(0, 3000))
