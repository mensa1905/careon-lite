import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import { writeFileSync } from 'node:fs'

/* 2026-12-08 — 글씨 크기·진하기·표 음영 개편 전수 감사 (넘침·칸 침범·폰트 크기 분포)
 * 사용: OUT=tmp/typo-after.json ./qa-run.sh qa-1208-font-audit.mjs 8141
 *   VP=1440 이면 데스크톱만, VP=390 이면 모바일만.
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:8141/careon/'
const OUT = process.env.OUT ?? '/workspace/work/areumdaun-care/tmp/typo-audit.json'
const CHROME = process.env.CHROME ?? '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const ONLY = process.env.ONLY ?? ''
const ONLY_VP = process.env.VP ?? ''

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

async function login(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(300)
    await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(800)
  }
  const ack = page.getByRole('button', { name: /^확인$/ })
  if (await ack.count()) {
    await ack.first().click({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(300)
  }
}

async function measure(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth
    const doc = document.documentElement
    const main = document.querySelector('main')
    const inScroller = (el) => !!el.closest('.overflow-x-auto, .scroll-x, .freeze-tbl, .care-matrix, .nurse-matrix, [data-hscroll]')
    const desc = (el) => ({
      tag: el.tagName.toLowerCase(),
      cls: String(el.className ?? '').slice(0, 60),
      txt: (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28),
    })
    const outside = []
    for (const el of document.querySelectorAll('main *')) {
      if (el.closest('[aria-hidden="true"]')) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.right > vw + 1) && !inScroller(el)) outside.push({ ...desc(el), right: Math.round(r.right) })
    }
    const spill = []
    const cell = []
    for (const el of document.querySelectorAll('main *')) {
      if (el.closest('[aria-hidden="true"]')) continue
      if (!el.firstChild || el.firstChild.nodeType !== 3) continue
      const txt = (el.textContent ?? '').trim()
      if (!txt || el.clientWidth <= 0) continue
      if (el.scrollWidth <= el.clientWidth + 2) continue
      const item = { ...desc(el), sw: el.scrollWidth, cw: el.clientWidth }
      if (el.tagName === 'TD' || el.tagName === 'TH') cell.push(item)
      else if (getComputedStyle(el).overflowX === 'visible') spill.push(item)
    }
    return {
      vw,
      docOverflow: doc.scrollWidth - vw,
      mainOverflow: main ? main.scrollWidth - main.clientWidth : -1,
      outside: outside.slice(0, 8),
      spill: spill.slice(0, 8),
      cell: cell.slice(0, 8),
      nOutside: outside.length,
      nSpill: spill.length,
      nCell: cell.length,
    }
  })
}

async function census(page) {
  return page.evaluate(() => {
    const leaf = (el) => {
      const t = (el.textContent ?? '').trim()
      if (!t) return false
      return ![...el.children].some((c) => (c.textContent ?? '').trim())
    }
    const sizes = {}
    const colors = {}
    const bgs = {}
    for (const el of document.querySelectorAll('main *')) {
      if (!el.offsetParent || !leaf(el)) continue
      const cs = getComputedStyle(el)
      sizes[cs.fontSize] = (sizes[cs.fontSize] ?? 0) + 1
      colors[cs.color] = (colors[cs.color] ?? 0) + 1
      if (el.tagName === 'TH') bgs[cs.backgroundColor] = (bgs[cs.backgroundColor] ?? 0) + 1
    }
    return { sizes, colors, thBg: bgs }
  })
}

const results = []
const errors = []

async function auditViewport(width, height, tag) {
  const ctx = await browser.newContext({ viewport: { width, height } })
  const page = await ctx.newPage()
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${tag}] ${m.text().slice(0, 140)}`)
  })
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror ${String(e).slice(0, 140)}`))
  await login(page)

  const openMenu = async () => {
    if (width >= 1024) return
    const m = page.locator('button[title="메뉴 열기"]:visible').first()
    if (await m.count()) {
      await m.click({ timeout: 2000, force: true }).catch(() => {})
      await page.waitForTimeout(320)
    }
  }
  const aside = () => page.locator('aside:visible').first()

  const expandAll = async () => {
    const groups = await aside().evaluate((a) =>
      [...a.querySelectorAll('nav button')].map((b) => b.getAttribute('title') ?? '').filter((t) => /^\d+\./.test(t)),
    )
    for (const gt of groups) {
      await aside().locator('nav button[title="' + gt + '"]').first().click({ timeout: 1500, force: true }).catch(() => {})
      await page.waitForTimeout(150)
    }
    /* 보류·보관 서식 펼치기 */
    await aside()
      .locator('button')
      .filter({ hasText: /쓰지 않는 서식/ })
      .first()
      .click({ timeout: 1500, force: true })
      .catch(() => {})
    await page.waitForTimeout(250)
  }

  await openMenu()
  await expandAll()
  const titles = await aside().evaluate((a) =>
    [...a.querySelectorAll('nav button')]
      .map((b) => b.getAttribute('title') ?? '')
      .map((t) => ({ t, m: t.match(/^(\d+(?:-\d+)*)\s/) }))
      .filter((x) => x.m)
      .map((x) => ({ no: x.m[1], full: x.t })),
  )
  const seen = []
  for (const { no, full } of titles) {
    if (ONLY && !new RegExp('^(' + ONLY + ')$').test(no)) continue
    if (seen.includes(no)) continue
    seen.push(no)
    if (width < 1024) {
      await openMenu()
      const has = await aside().locator('nav button[title="' + full + '"]').count()
      if (!has) await expandAll()
    }
    let btn = aside().locator('nav button[title="' + full + '"]').first()
    if (!(await btn.count())) {
      await expandAll()
      btn = aside().locator('nav button[title="' + full + '"]').first()
    }
    if (!(await btn.count())) {
      results.push({ tag, no, title: full.split(' — ')[0], missing: true })
      console.log(`${tag} ${no} MISSING`)
      continue
    }
    await btn.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(600)
    const m = await measure(page)
    const c = width >= 1024 ? await census(page) : null
    const h1 = await page.locator('main h1').first().innerText().catch(() => '')
    results.push({ tag, no, title: full.split(' — ')[0], h1: h1.replace(/\s+/g, ' ').slice(0, 24), ...m, census: c })
    console.log(`${tag} ${no} ${(h1||'').replace(/\s+/g,' ').slice(0,20)} doc=${m.docOverflow} out=${m.nOutside} spill=${m.nSpill} cell=${m.nCell}`)
  }
  await ctx.close()
}

if (ONLY_VP !== '390') await auditViewport(1440, 900, '1440')
if (ONLY_VP !== '1440') await auditViewport(390, 844, '390')
await browser.close()

const bad = results.filter((r) => !r.missing && (r.docOverflow > 0 || r.nOutside > 0 || r.nSpill > 0 || r.nCell > 0))
writeFileSync(OUT, JSON.stringify({ results, errors, bad: bad.map((b) => b.no) }, null, 1))
console.log(`screens: ${results.length}  문제 화면: ${bad.length}`)
for (const r of bad) {
  console.log(`!! ${r.tag} ${r.no} ${r.title} doc=${r.docOverflow} main=${r.mainOverflow} out=${r.nOutside} spill=${r.nSpill} cell=${r.nCell}`)
  for (const s of [...r.outside, ...r.spill, ...r.cell].slice(0, 4)) console.log('     ', s.tag, s.sw ? `${s.sw}/${s.cw}` : s.right, s.cls, '|', s.txt)
}
const missing = results.filter((r) => r.missing)
if (missing.length) console.log('메뉴 못 찾음:', missing.map((m) => `${m.tag}:${m.no}`).join(', '))
console.log('콘솔 오류:', errors.length ? errors.slice(0, 5) : 0)
