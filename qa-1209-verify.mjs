import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 상단 우측 직원명·직책 칸 검증 (로컬 docs 대상)
 *  · 여러 뷰포트에서 (1) 글자가 잘리는지(칸 폭 vs 글자 폭) (2) 헤더가 넘치는지
 *  · LONG=1 이면 저장본의 직원 이름을 길게 바꿔 최악의 경우도 본다.
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8161/careon/'
const PREFIX = process.env.PREFIX ?? 'careon'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const WIDTHS = (process.env.WIDTHS ?? '1440,1280,1024,768,390').split(',').map(Number)
const LONG = process.env.LONG === '1'
const DPR = Number(process.env.DPR ?? 1)

const LONGNAMES = { 직1: '김병조', 직2: '이상훈', 직3: '김미숙(주간)', 직4: '이영자', 직5: '박선미', 직6: '최은정수석', 직7: '한정희' }

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const rows = []
for (const w of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: DPR })
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  /* 로그인 화면이면 시제품 직원 선택 */
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(400)
    await page.locator('button', { hasText: /이상훈/ }).first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(900)
  }
  if (LONG) {
    const ok = await page.evaluate((names) => {
      const k = 'areumdaun-care-v33'
      const raw = localStorage.getItem(k)
      if (!raw) return 'no-key'
      const st = JSON.parse(raw)
      for (const s of st.staff ?? []) if (names[s.id]) s.name = names[s.id]
      localStorage.setItem(k, JSON.stringify(st))
      return 'ok'
    }, LONGNAMES)
    if (ok !== 'ok') console.error('LONG 주입 실패', ok)
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
  }
  /* 이상훈(대표)으로 전환 */
  const sel = page.locator('header select[aria-label="접속 직원·직책 전환"]')
  if (await sel.count()) await sel.selectOption({ label: /이상훈/ }).catch(() => {})
  await page.waitForTimeout(600)

  const m = await page.evaluate(() => {
    const hdr = document.querySelector('header')
    const sel = hdr?.querySelector('select[aria-label="접속 직원·직책 전환"]')
    const lab = hdr?.querySelector('label:has(select)')
    const logout = hdr?.querySelector('button[aria-label="로그아웃"]')
    const box = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), Math.round(b.width)] }
    let need = 0, clipped = null
    if (sel) {
      const cs = getComputedStyle(sel)
      const sp = document.createElement('span')
      sp.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font};letter-spacing:${cs.letterSpacing}`
      document.body.appendChild(sp)
      const t = sel.options[sel.selectedIndex].text
      sp.textContent = t
      need = Math.round(sp.getBoundingClientRect().width * 10) / 10
      sp.remove()
      clipped = { text: t, textPx: need, selectW: Math.round(sel.getBoundingClientRect().width), font: cs.fontSize }
    }
    return {
      docScrollW: document.documentElement.scrollWidth,
      innerW: innerWidth,
      header: hdr ? box(hdr) : null,
      label: lab ? box(lab) : null,
      logout: logout ? box(logout) : null,
      select: clipped,
      headerOverflow: hdr ? hdr.scrollWidth - hdr.clientWidth : 0,
      rightMost: Math.max(...[...hdr.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect().right)),
    }
  })
  rows.push({ w, ...m })
  await page.screenshot({ path: `${SHOT}/qa1209-${PREFIX}${LONG ? '-long' : ''}-${w}.png`, clip: { x: 0, y: 0, width: w, height: 52 } })
  await page.close()
}
for (const r of rows) console.log(JSON.stringify(r))
await browser.close()
