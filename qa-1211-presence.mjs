import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-11 — 1-1 개인 편철 「서류 있다/없다」 개편 확인
 *  · 기본정보 탭의 「서류 보유 현황」 카드에서 [있다]/[없다] 누르면 저장되는지
 *  · 1-1-1 입소 계약서 · 1-1-2 인정서/표준이용계획서 · 1-1-3 서약서 목록에 단추가 뜨는지
 *  · 1440/390 가로 넘침 0, 콘솔 오류 0
 * 사용: VW=1440 ./qa-run.sh qa-1211-presence.mjs 8181
 */
const BASE = process.env.BASE ?? `http://127.0.0.1:${process.env.QA_PORT ?? 8181}/careon/`
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const VW = Number(process.env.VW ?? 1440)
const VH = Number(process.env.VH ?? 1000)
const SHOT = process.env.SHOT ?? '/workspace/downloads/1211-presence'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: VH } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 160)))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)

/* 로그인 — 시제품은 직원 목록에서 고른다 */
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(900)
}

const openMenu = async () => {
  if (VW >= 1024) return
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(320)
}
await openMenu()
const openBinder = async () => {
  const direct = page.locator('nav button[title^="1-1 "]').first()
  if (await direct.count()) {
    await direct.click({ timeout: 2500, force: true }).catch(() => {})
  } else {
    /* 모바일 서랍 — 위 검색칸에 1-1을 넣어 바로 연다 */
    const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
    if (await sbox.count()) {
      await sbox.fill('1-1')
      await page.waitForTimeout(500)
    }
    const hit = page.locator('button', { hasText: '수급자 개인 편철(정보관리)' }).first()
    if (await hit.count()) await hit.click({ timeout: 2500, force: true }).catch(() => {})
    else await page.locator('nav button', { hasText: '수급자관리' }).first().click({ timeout: 2000, force: true }).catch(() => {})
  }
  await page.waitForTimeout(900)
  /* 모바일은 메뉴 서랍이 열린 채로 남는다 — 바깥을 눌러 닫는다 */
  if (VW < 1024) {
    await page.keyboard.press('Escape').catch(() => {})
    const scrim = page.locator('div.fixed.inset-0').first()
    if (await scrim.count()) await scrim.click({ timeout: 1500, force: true, position: { x: 380, y: 500 } }).catch(() => {})
    await page.waitForTimeout(500)
  }
}
await openBinder()

const out = { VW, tabs: 0, summary: {}, steps: {}, overflow: [], errs }
out.tabs = await page.locator('[data-binder-tabs] [role="tab"]').count()

const overflowCheck = async (label) => {
  const bad = await page.evaluate(() => {
    const vw = window.innerWidth
    const list = []
    document.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.right > vw + 1 && getComputedStyle(el).position !== 'fixed') {
        /* 가로 스크롤을 스스로 가진 상자(overflow-x-auto) 안의 내용은 넘침으로 세지 않는다 */
        let p = el.parentElement
        let scroller = false
        while (p) {
          const ox = getComputedStyle(p).overflowX
          if (ox === 'auto' || ox === 'scroll') {
            scroller = true
            break
          }
          p = p.parentElement
        }
        if (!scroller) list.push(`${el.tagName}.${String(el.className).slice(0, 40)} right=${Math.round(r.right)}`)
      }
    })
    return list.slice(0, 6)
  })
  out.overflow.push({ label, bad })
}
await overflowCheck('기본정보')
await page.screenshot({ path: `${SHOT}-basic-${VW}.png`, fullPage: false })

/* 기본정보 탭 — 서류 보유 현황 카드 */
/* 요약 카드까지 스크롤해 화면에 담는다 */
await page.evaluate(() => {
  const el = [...document.querySelectorAll('span,div')].find((e) => (e.textContent ?? '').trim().startsWith('서류 보유 현황'))
  if (el) el.scrollIntoView({ block: 'start' })
})
await page.waitForTimeout(500)
await page.screenshot({ path: `${SHOT}-summary-${VW}.png`, fullPage: false })
out.summary.presenceButtons = await page.locator('[data-presence]').count()
out.summary.names = await page.locator('[data-presence="있다"]').count()

const readState = () =>
  page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith('areumdaun-care-v')) continue
      try {
        const s = JSON.parse(localStorage.getItem(k))
        if (!s || !s.residents) continue
        return {
          key: k,
          residents: s.residents.map((r) => ({ id: r.id, name: r.name, flags: r.docFlags ?? null, docs: (r.docs ?? []).map((d) => [d.key, d.state]) })),
        }
      } catch {
        /* 다음 키 */
      }
    }
    return null
  })

const before = await readState()
out.before = before

/* 카드의 [있다] 하나를 눌러 저장되는지 — 입소 계약서 줄 */
const contractRow = page.locator('div', { hasText: '입소 계약서' }).filter({ has: page.locator('[data-presence="있다"]') }).first()
const yesBtn = contractRow.locator('[data-presence="있다"]').first()
let clicked = false
if (await yesBtn.count()) {
  await yesBtn.click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(600)
  clicked = true
}
out.clicked = clicked
out.afterClick = await readState()

/* 탭 이동 — 1-1-1 / 1-1-2 / 1-1-3 */
const tabClick = async (name) => {
  const t = page.locator('[data-binder-tabs] [role="tab"]', { hasText: name }).first()
  await t.scrollIntoViewIfNeeded().catch(() => {})
  await t.click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(650)
}
for (const [label, key] of [
  ['입소 계약서', 'contract'],
  ['표준이용계획', 'cert'],
  ['각종 서약서', 'pledges'],
]) {
  await tabClick(label)
  const pres = await page.locator('[data-presence]').count()
  const rows = await page.locator('[data-presence-list] > div').count()
  const strip = await page.locator('[data-auto-strip]').count()
  out.steps[key] = { presenceButtons: pres, rows, autoStrip: strip }
  await overflowCheck(label)
  await page.screenshot({ path: `${SHOT}-${key}-${VW}.png`, fullPage: false })
}

/* 서류 본문 펼치기 확인 */
await tabClick('각종 서약서')
const bodyBtn = page.locator('[data-presence-list] button', { hasText: '본문 보기' }).first()
if (await bodyBtn.count()) {
  await bodyBtn.click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(700)
  out.bodyOpened = await page.locator('[data-presence-list]').getByText('보호자 동의').count()
  await page.screenshot({ path: `${SHOT}-pledge-body-${VW}.png`, fullPage: false })
}

/* 1-1-3 목록에서 서류 한 건 [있다] → docs 상태가 '제공'으로 저장되는지 */
await tabClick('각종 서약서')
const rowsBefore = await readState()
const anyYes = page.locator('[data-presence-list] [data-presence="있다"]').first()
if (await anyYes.count()) {
  await anyYes.click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(600)
}
out.docsAfterClick = await readState()
out.rowsBefore = rowsBefore

/* 기본정보 수정 → BasicPage 안의 제공문서/입소시 제공문서 카드도 있다/없다인지 */
await tabClick('기본정보')
const editBtn = page.locator('button', { hasText: '기본정보 수정' }).first()
if (await editBtn.count()) {
  await editBtn.click({ timeout: 2500 }).catch(() => {})
  await page.waitForTimeout(800)
}
out.basicInline = {
  chips: await page.getByText('제공문서 — 있다 / 없다').count(),
  link: await page.locator('button', { hasText: '1-1-3에서 고르기' }).count(),
}
await page.screenshot({ path: `${SHOT}-basic-inline-${VW}.png`, fullPage: false })
const docTab = page.locator('button', { hasText: '입소시 제공문서' }).first()
if (await docTab.count()) {
  await docTab.click({ timeout: 2500 }).catch(() => {})
  await page.waitForTimeout(700)
  out.docsPanel = { presenceButtons: await page.locator('[data-presence]').count() }
  await page.screenshot({ path: `${SHOT}-docs-panel-${VW}.png`, fullPage: false })
}

out.errs = errs.slice(0, 8)
console.log(JSON.stringify(out, null, 1))
await browser.close()
