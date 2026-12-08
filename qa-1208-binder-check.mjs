import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-08 — 1-1 개인 편철 가로 탭 7개(기본정보·1-1-1~1-1-6) 넘침·글자 크기 확인
 * 사용: VW=1440 ./qa-run.sh qa-1208-binder-check.mjs 8178
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8178/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const VW = Number(process.env.VW ?? 1440)
const VH = Number(process.env.VH ?? 1000)
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: VH } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 120)))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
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
if (!(await page.locator('nav button[title^="1-1 "]').count())) {
  await page.locator('nav button[title^="1."]').first().click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(400)
}
await page.locator('nav button[title^="1-1 "]').first().click({ timeout: 2500, force: true }).catch(() => {})
await page.waitForTimeout(900)

const measure = () =>
  page.evaluate(() => {
    const vw = window.innerWidth
    const main = document.querySelector('main')
    const outside = []
    for (const el of document.querySelectorAll('main *')) {
      if (el.closest('[aria-hidden="true"]')) continue
      if (el.closest('.overflow-x-auto, .scroll-x, .freeze-tbl')) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.right > vw + 1) outside.push({ tag: el.tagName, cls: String(el.className).slice(0, 50), txt: (el.textContent || '').trim().slice(0, 20), right: Math.round(r.right) })
    }
    const small = []
    for (const el of document.querySelectorAll('main *')) {
      const t = (el.textContent || '').trim()
      if (!t || !el.offsetParent) continue
      if ([...el.children].some((c) => (c.textContent || '').trim())) continue
      const fs = parseFloat(getComputedStyle(el).fontSize)
      if (fs < 10.5) small.push(`${fs}:${t.slice(0, 10)}`)
    }
    return { doc: document.documentElement.scrollWidth - vw, main: main ? main.scrollWidth - main.clientWidth : -1, nOutside: outside.length, outside: outside.slice(0, 4), nSmall: small.length, small: small.slice(0, 6) }
  })

const tabs = page.locator('[data-binder-tabs] button.tab')
const labels = await tabs.allInnerTexts()
console.log('탭:', labels.map((s) => s.replace(/\s+/g, ' ').trim()).join(' | '))
for (let i = 0; i < (await tabs.count()); i++) {
  const t = tabs.nth(i)
  const name = (await t.innerText()).replace(/\s+/g, ' ').trim()
  await t.click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(700)
  const m = await measure()
  console.log(`${(i + 1).toString().padStart(2)} ${name.slice(0, 18).padEnd(20)} doc=${m.doc} main=${m.main} out=${m.nOutside} ${m.nSmall < 10.5 ? '' : ''}small<10.5=${m.nSmall}`)
  if (m.nOutside) for (const o of m.outside) console.log('      ', o.tag, o.right, o.cls, '|', o.txt)
}
console.log('콘솔 오류:', errs.length ? errs.slice(0, 4) : 0)
await browser.close()
