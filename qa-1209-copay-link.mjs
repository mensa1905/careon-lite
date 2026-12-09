import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 6번 본인부담금 [본인부담률 수정] 단추 → 1-1 개인 편철 기본정보로 이동하는지,
 *               휴대폰 폭(390)에서 1-1 기본정보 요약이 넘치지 않는지 확인 */
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const errs = []
const out = { base: BASE }

const open = async (vw, vh) => {
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2 })
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 120)))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(400)
    await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(1200)
  }
  return page
}
const nav = async (page, vw, no) => {
  if (vw < 1024) {
    const m = page.locator('button[title="메뉴 열기"]:visible').first()
    if (await m.count()) await m.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(400)
  }
  const item = 'aside:visible nav button[title^="' + no + ' "]'
  if (!(await page.locator(item).count())) {
    const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
    if (await g.count()) await g.click({ timeout: 2500, force: true }).catch(() => {})
    await page.waitForTimeout(450)
  }
  await page.locator(item).first().click({ timeout: 3000, force: true }).catch(() => {})
  await page.waitForTimeout(1000)
}

/* ① 6-2 청구관리 → 내역 → [본인부담률 수정] */
{
  const page = await open(1440, 1000)
  await nav(page, 1440, '6-2')
  await page.locator('main button', { hasText: /^내역$/ }).first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(700)
  const modalHasBtn = await page.locator('button', { hasText: '본인부담률 수정' }).count()
  out.detailModalHasEditButton = modalHasBtn > 0
  await page.screenshot({ path: `${SHOT}/careon-1209-copay-detail.png`, fullPage: false })
  await page.locator('button', { hasText: '본인부담률 수정' }).first().click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(1200)
  out.afterEditButton = await page.evaluate(() => {
    const h = document.querySelector('main h1')?.innerText?.trim() ?? ''
    const basicTab = [...document.querySelectorAll('main button.tab, main [data-binder-tabs] button')].find((b) => (b.innerText || '').includes('기본정보') && b.className.includes('tab-active'))
    const rate = [...document.querySelectorAll('main div')].find((d) => (d.className || '').toString().includes('grid gap-x-4 gap-y-1.5'))
    return { h1: h, activeTab: basicTab ? basicTab.innerText.trim() : '(없음)', summaryHasRate: rate ? rate.innerText.includes('본인부담률') : false }
  })
  await page.screenshot({ path: `${SHOT}/careon-1209-copay-from-billing.png`, fullPage: false })
  await page.close()
}

/* ② 휴대폰 폭 390 — 요약 카드가 옆으로 넘치지 않는가 */
{
  const page = await open(390, 844)
  await nav(page, 390, '1-1')
  const m = await page.evaluate(() => {
    const el = [...document.querySelectorAll('main div')].find((d) => (d.className || '').toString().includes('grid gap-x-4 gap-y-1.5'))
    const card = el?.closest('.card')
    return {
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      cardOverflow: card ? card.scrollWidth - card.clientWidth : -1,
      text: el ? el.innerText.replace(/\n+/g, ' | ') : '(없음)',
    }
  })
  out.mobile = m
  await page.screenshot({ path: `${SHOT}/careon-1209-copay-mobile.png`, fullPage: false })
  await page.close()
}

out.errs = errs.slice(0, 6)
console.log(JSON.stringify(out, null, 2))
await browser.close()
