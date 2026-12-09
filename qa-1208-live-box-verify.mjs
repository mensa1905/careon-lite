import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-08 — 라이브(본진·간략판) 「네모칸·동그라미 진하게」 검증 + 스크린샷
 * 사용: BASE=https://mensa1905.github.io/careon/ PREFIX=careon ./qa-1208-live-box-verify.mjs
 *   VW=1440 이면 데스크톱, VW=390 이면 모바일.
 */
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const PREFIX = process.env.PREFIX ?? 'careon'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const NOS = (process.env.NOS ?? '2-1,3-1').split(',')
const VW = Number(process.env.VW ?? 1440)
const VH = Number(process.env.VH ?? 1100)
const TAG = process.env.TAG ?? ''
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: VW, height: VH } })
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push('pageerror ' + String(e).slice(0, 120)))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 120)))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(1200)
}
const openMenu = async () => {
  if (VW >= 1024) return
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ timeout: 2500, force: true }).catch(() => {})
  await page.waitForTimeout(400)
}
const nav = async (no) => {
  await openMenu()
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(450)
  }
  await page.locator(item).first().click({ timeout: 3000, force: true }).catch(() => {})
  await page.waitForTimeout(1000)
}

for (const no of NOS) {
  await nav(no)
  const m = await page.evaluate(() => {
    const mark = (el) => {
      const cs = getComputedStyle(el)
      return `${cs.borderTopWidth} ${cs.borderTopColor} 글자 ${cs.color}`
    }
    const picks = [...document.querySelectorAll('main [data-pickgrp] button, main button[data-pickgrp]')]
    const off = picks.find((b) => b.getAttribute('aria-checked') === 'false')
    const on = picks.find((b) => b.getAttribute('aria-checked') === 'true')
    return {
      h1: document.querySelector('main h1')?.innerText?.trim() ?? '',
      count: picks.length,
      off: off ? `${(off.innerText || '').trim().slice(0, 6)} → ${mark(off)}` : '없음',
      on: on ? `${(on.innerText || '').trim().slice(0, 6)} → ${mark(on)}` : '없음',
      doc: document.documentElement.scrollWidth - window.innerWidth,
      main: (() => {
        const el = document.querySelector('main')
        return el ? el.scrollWidth - el.clientWidth : -1
      })(),
    }
  })
  console.log(`[${PREFIX} ${TAG}${VW}] ${no} ${m.h1} · 칸 ${m.count}개 · 미선택 ${m.off} · 선택 ${m.on} · 넘침 문서 ${m.doc} 본문 ${m.main}`)
  /* 표가 보이는 위치로 내려 화면을 담는다 */
  const tbl = page.locator('main table').first()
  if (await tbl.count()) {
    await tbl.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    await page.mouse.move(VW / 2, VH / 2)
    await page.mouse.wheel(0, -260)
    await page.waitForTimeout(300)
  }
  const file = `${SHOT}/${PREFIX}-1208-box-${TAG}${no}.png`
  const box = await tbl.boundingBox().catch(() => null)
  if (box) {
    const x = Math.max(0, Math.floor(box.x))
    const y = Math.max(0, Math.floor(box.y))
    const w = Math.min(Math.floor(box.width), VW - x)
    const h = Math.min(Math.floor(box.height), Number(process.env.CLIPH ?? 780))
    await page
      .screenshot({ path: file, clip: { x, y, width: w, height: h } })
      .catch(() => page.screenshot({ path: file }))
  } else {
    await page.screenshot({ path: file })
  }
  console.log('  shot', file)
}
if (VW >= 1024) {
  /* 두 화면 모두 담은 전체 화면 한 장 — 보고용 */
  await nav('2-1')
  await page.screenshot({ path: `${SHOT}/${PREFIX}-1208-box-full-2-1.png` })
  console.log('  shot', `${SHOT}/${PREFIX}-1208-box-full-2-1.png`)
}
console.log('콘솔 오류:', errs.length ? errs.slice(0, 4) : 0)
await browser.close()
