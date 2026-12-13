import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:4180/careon/'
const OUT = '/workspace/downloads/evalqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const ok = (c, n, e = '') => console.log(`${c ? 'PASS' : 'FAIL'} ${n}${e ? ' — ' + e : ''}`)

/* ── 390px 휴대폰 ── */
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, acceptDownloads: true })
const mp = await m.newPage()
const errs = []
mp.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
mp.on('console', (c) => { if (c.type() === 'error') errs.push(c.text().slice(0, 200)) })
await mp.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await mp.waitForTimeout(1200)
await mp.getByText('직원 목록에서 선택 (시제품용)').first().click().catch(() => {})
await mp.waitForTimeout(400)
await mp.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
await mp.waitForTimeout(1600)
/* 휴대폰은 세션을 직접 넣어 연다(시작 창 흐름은 PC에서 검증) */
await mp.evaluate(() => {
  const st = JSON.parse(localStorage.getItem('areumdaun-care-v33') ?? '{}')
  const ids = (st.residents ?? []).filter((r) => r.status !== '퇴소').slice(0, 3).map((r) => r.id)
  localStorage.setItem('careon-auditor-v1', JSON.stringify({
    id: 'qa-mobile', orgId: st.activeOrg ?? '', orgName: '아름다운요양원', startedBy: '김병조',
    startedAt: '2026-12-13 10:00', until: '2026-12-14 18:00', sample: ids, basis: '현원 3명 — 표본 3명', locked: true,
  }))
})
await mp.goto(BASE + '#auditor/qa-mobile', { waitUntil: 'networkidle' })
await mp.waitForTimeout(2200)
const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
ok(over <= 0, '휴대폰(390) 가로 넘침 0', `${over}px`)
await mp.screenshot({ path: `${OUT}/auditor-11-mobile.png` })
const papers = await mp.locator('[data-auditor-bundle] .print-page').count()
ok(papers > 5, '휴대폰에서도 편철 종이 쭉 이어짐', `${papers}장`)
await mp.getByRole('button', { name: /편철 PDF/ }).click()
const md = mp.locator('[data-app-dialog]').last()
let cnt = 0
for (let i = 0; i < 20; i++) {
  await mp.waitForTimeout(1000)
  cnt = await md.locator('img[data-pdf-page]').count()
  const sub = await md.locator('h3 ~ p, p').first().innerText().catch(() => '')
  if (i % 3 === 0) console.log('  ·', i + 1, 's pages', cnt, '|', sub.replace(/\n/g, ' ').slice(0, 40))
  if (cnt > 5) break
}
ok(cnt > 3, '휴대폰 PDF 창 — 쪽 표시', `${cnt}쪽`)
await mp.screenshot({ path: `${OUT}/auditor-12-mobile-pdf.png` })
await md.getByRole('button', { name: '닫기' }).click()
await mp.waitForTimeout(400)

/* ── 인쇄 ── */
console.log('\n## 인쇄 미리보기(PC)')
const c = await browser.newContext({ viewport: { width: 1400, height: 1000 } })
const p = await c.newPage()
await p.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await p.waitForTimeout(1200)
await p.getByText('직원 목록에서 선택 (시제품용)').first().click().catch(() => {})
await p.waitForTimeout(400)
await p.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
await p.waitForTimeout(1600)
await p.evaluate(() => {
  const st = JSON.parse(localStorage.getItem('areumdaun-care-v33') ?? '{}')
  const ids = (st.residents ?? []).filter((r) => r.status !== '퇴소').slice(0, 3).map((r) => r.id)
  localStorage.setItem('careon-auditor-v1', JSON.stringify({
    id: 'qa-print', orgId: st.activeOrg ?? '', orgName: '아름다운요양원', startedBy: '김병조',
    startedAt: '2026-12-13 10:00', until: '2026-12-14 18:00', sample: ids, basis: '현원 3명 — 표본 3명', locked: true,
  }))
})
await p.goto(BASE + '#auditor/qa-print', { waitUntil: 'networkidle' })
await p.waitForTimeout(2200)
await p.evaluate(() => { window.print = () => { window.__printed = (window.__printed ?? 0) + 1 } })
await p.getByRole('button', { name: '인쇄', exact: true }).click()
await p.waitForTimeout(800)
const printed = await p.evaluate(() => window.__printed ?? 0)
ok(printed > 0, '인쇄 단추 → 인쇄 창 호출', `window.print ${printed}회`)
const pagesInPrint = await p.locator('.print-layer .print-page').count()
ok(pagesInPrint > 5, '인쇄물 쪽 구성(표지·편철·기록지)', `${pagesInPrint}장`)
await p.emulateMedia({ media: 'print' })
await p.waitForTimeout(500)
await p.screenshot({ path: `${OUT}/auditor-13-print.png`, fullPage: false })
await p.emulateMedia({ media: 'screen' })

console.log('\n## 오류')
ok(errs.length === 0, '콘솔 오류 0건', errs.slice(0, 2).join(' | '))
await browser.close()
