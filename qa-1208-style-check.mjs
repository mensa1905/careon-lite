import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-08 — 표 음영·격자선·글씨 크기 실측 (계산된 스타일)
 * 사용: NOS=2-1,3-1 ./qa-run.sh qa-1208-style-check.mjs 8171
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8171/careon/'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const NOS = (process.env.NOS ?? '2-1,3-1,3-2,2-4,2-5').split(',')

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 2300 } })
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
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
    await page.waitForTimeout(350)
  }
  await page.locator('nav button[title^="' + no + ' "]').first().click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(800)
}

for (const no of NOS) {
  await nav(no)
  const r = await page.evaluate(() => {
    const rgb = (c) => c
    const first = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const cs = getComputedStyle(el)
      return {
        txt: (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 14),
        bg: rgb(cs.backgroundColor),
        border: cs.borderTopColor + ' / ' + cs.borderLeftColor,
        fs: cs.fontSize,
        fw: cs.fontWeight,
        color: cs.color,
      }
    }
    const small = []
    for (const el of document.querySelectorAll('main *')) {
      const t = (el.textContent || '').trim()
      if (!t || !el.offsetParent) continue
      if ([...el.children].some((c) => (c.textContent || '').trim())) continue
      const fs = parseFloat(getComputedStyle(el).fontSize)
      if (fs < 11) small.push(`${fs}px:${t.slice(0, 12)}`)
    }
    return {
      h1: document.querySelector('main h1')?.innerText?.trim().slice(0, 20) ?? '',
      theadTh: first('main table thead th'),
      tbodyTh: first('main table tbody th'),
      firstTd: first('main table tbody tr td'),
      dataTd: first('main table tbody tr:nth-child(3) td:nth-child(3)'),
      nSmall: small.length,
      small: small.slice(0, 5),
    }
  })
  console.log(`\n■ ${no} ${r.h1}`)
  for (const k of ['theadTh', 'tbodyTh', 'firstTd', 'dataTd']) {
    const v = r[k]
    console.log(`  ${k}: ${v ? `bg=${v.bg} line=${v.border} fs=${v.fs} w=${v.fw} color=${v.color} | ${v.txt}` : '-'}`)
  }
  console.log(`  11px 미만 글자 ${r.nSmall}개 ${r.small.join(' / ')}`)
}
await browser.close()
