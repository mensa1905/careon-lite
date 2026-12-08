import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
/* 2026-12-08 — 네모칸·동그라미 선택 칸의 실제 계산된 테두리·글자색 확인 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8184/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 120)))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(300)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(900)
}
const nav = async (no) => {
  if (!(await page.locator('nav button[title^="' + no + ' "]').count())) {
    const g = page.locator('nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ timeout: 1500, force: true }).catch(() => {})
    await page.waitForTimeout(300)
  }
  await page.locator('nav button[title^="' + no + ' "]').first().click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(900)
}
for (const no of ['2-1', '3-1', '2-2', '2-4', '2-5']) {
  await nav(no)
  const r = await page.evaluate(() => {
    const out = []
    const seen = new Set()
    for (const b of document.querySelectorAll('main [data-pickgrp] button, main button[data-pickgrp]')) {
      const t = (b.innerText || '').trim().replace(/\s+/g, ' ')
      if (!t || seen.has(t + b.getAttribute('aria-checked'))) continue
      seen.add(t + b.getAttribute('aria-checked'))
      const cs = getComputedStyle(b)
      out.push(`${b.getAttribute('aria-checked') === 'false' ? '미선택' : '선택'} «${t.slice(0, 8)}» ${cs.borderTopWidth} ${cs.borderTopColor} 글자 ${cs.color} 바탕 ${cs.backgroundColor}`)
      if (out.length >= 14) break
    }
    return { h1: document.querySelector('main h1')?.innerText?.trim() ?? '', out, doc: document.documentElement.scrollWidth - window.innerWidth }
  })
  console.log(`\n== ${no} ${r.h1} (넘침 ${r.doc})`)
  r.out.forEach((x) => console.log('  ' + x))
}
console.log('\n콘솔 오류:', errs.length, errs.slice(0, 3))
await browser.close()
