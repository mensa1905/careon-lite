import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

const login = async (page) => {
  await page.waitForTimeout(2500)
  const picker = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await picker.count()) {
    await picker.first().click().catch(() => {})
    await page.waitForTimeout(600)
    await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
    await page.waitForTimeout(2000)
  }
  const ok = page.locator('button', { hasText: /^\s*확인\s*$/ })
  if (await ok.count()) {
    await ok.first().click().catch(() => {})
    await page.waitForTimeout(700)
  }
}
const open21 = async (page, mobile) => {
  if (mobile) {
    const burger = page.locator('button[title="메뉴 열기"]:visible, button[aria-label="메뉴 열기"]:visible').first()
    if (await burger.count()) await burger.click().catch(() => {})
    await page.waitForTimeout(700)
  }
  await page.locator('aside:visible nav button[title^="2."], nav:visible button[title^="2."]').first().click({ force: true }).catch(() => {})
  await page.waitForTimeout(900)
  const sub = page.locator('nav button[title^="2-1"]:visible').first()
  if (await sub.count()) await sub.click({ force: true }).catch(() => {})
  await page.waitForTimeout(1800)
}

const cells = (page, label) =>
  page.evaluate((lb) => {
    const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith(lb))
    if (!tr) return null
    return [...tr.querySelectorAll('td.c-day')].map((td) => {
      const i = td.querySelector('input')
      if (!i) return { v: '' }
      const cs = getComputedStyle(i)
      return { v: i.value, color: cs.color, def: i.dataset.default === '1' }
    })
  }, label)

const run = async ({ url, tag, png }) => {
  console.log('==', tag, url)
  /* 1) 기본값·±·0 확인 */
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    window.print = () => {}
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await login(page)
  await open21(page)
  console.log('건강', JSON.stringify(await cells(page, '건강관리')))
  console.log('간호', JSON.stringify(await cells(page, '간호관리')))
  const step = async (label, idx, dir, n = 1) => {
    const b = page.locator(`button[aria-label="${label} ${dir === '+' ? '늘리기' : '줄이기'}"]`).nth(idx)
    for (let i = 0; i < n; i++) {
      await b.scrollIntoViewIfNeeded()
      await b.click()
      await page.waitForTimeout(300)
    }
  }
  await step('건강관리', 3, '-')
  console.log('목 −1', JSON.stringify((await cells(page, '건강관리'))[3]))
  await step('건강관리', 3, '+', 2)
  console.log('목 +2', JSON.stringify((await cells(page, '건강관리'))[3]))
  await step('건강관리', 3, '-', 11)
  console.log('목 −11', JSON.stringify((await cells(page, '건강관리'))[3]))
  await step('건강관리', 3, '-', 2)
  console.log('목 −2 더(0 유지)', JSON.stringify((await cells(page, '건강관리'))[3]))
  await step('간호관리', 3, '+')
  console.log('간호 목 +1', JSON.stringify((await cells(page, '간호관리'))[3]))
  await ctx.close()

  /* 2) 사진용 — 손대지 않은 상태 그대로 */
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 2 })
  const p2 = await c2.newPage()
  await p2.goto(url, { waitUntil: 'domcontentloaded' })
  await login(p2)
  await open21(p2)
  const ov = await p2.evaluate(() => ({ docW: document.documentElement.scrollWidth, winW: window.innerWidth }))
  console.log('넘침(1440)', JSON.stringify(ov))
  const shotBox = await p2.evaluate(() => {
    const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('건강관리'))
    const ntr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('간호관리'))
    if (!tr || !ntr) return null
    const a = tr.getBoundingClientRect()
    const b = ntr.getBoundingClientRect()
    const card = tr.closest('div[class*="rounded"]')?.getBoundingClientRect()
    return {
      x: Math.max(0, Math.round(a.x) - 6),
      y: Math.max(0, Math.round(a.y) - 46),
      width: Math.min(window.innerWidth, Math.round(a.width)) + 12,
      height: Math.round(b.bottom - a.top) + 60,
      cardTop: card ? Math.round(card.y) : null,
    }
  })
  await p2.evaluate(() => {
    const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('건강관리'))
    tr?.scrollIntoView({ block: 'center' })
  })
  await p2.waitForTimeout(700)
  const h22 = await p2.evaluate(() => {
    const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('건강관리'))
    const ntr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('간호관리'))
    const a = tr.getBoundingClientRect()
    const b = ntr.getBoundingClientRect()
    return { x: Math.max(0, Math.round(a.x) - 6), y: Math.max(0, Math.round(a.y) - 44), width: Math.round(a.width) + 12, height: Math.round(b.bottom - a.top) + 52 }
  })
  await p2.screenshot({ path: png, clip: { x: h22.x, y: h22.y, width: Math.min(h22.width, 1440 - h22.x), height: h22.height } })
  console.log('shot', png, JSON.stringify(h22), 'shotBox', JSON.stringify(shotBox))
  await c2.close()

  /* 3) 모바일 390 */
  const c3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const p3 = await c3.newPage()
  await p3.goto(url, { waitUntil: 'domcontentloaded' })
  await login(p3)
  await open21(p3, true)
  console.log('모바일 건강', JSON.stringify((await cells(p3, '건강관리'))?.slice(0, 7)))
  const mov = await p3.evaluate(() => ({
    docW: document.documentElement.scrollWidth,
    winW: window.innerWidth,
    tableW: document.querySelector('table.care-matrix')?.scrollWidth,
    wrapW: document.querySelector('.freeze-tbl')?.clientWidth,
  }))
  console.log('넘침(390)', JSON.stringify(mov))
  const mh = await p3.evaluate(() => {
    const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('건강관리'))
    const ntr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('간호관리'))
    if (!tr) return null
    tr.scrollIntoView({ block: 'center' })
    return null
  })
  void mh
  await p3.waitForTimeout(800)
  const mh2 = await p3.evaluate(() => {
    const tr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('건강관리'))
    const ntr = [...document.querySelectorAll('tr')].find((r) => (r.querySelector('td.c-svc')?.textContent || '').trim().startsWith('간호관리'))
    const a = tr.getBoundingClientRect()
    const b = ntr.getBoundingClientRect()
    return { x: 0, y: Math.max(0, Math.round(a.y) - 60), width: 390, height: Math.round(b.bottom - a.top) + 70 }
  })
  await p3.screenshot({ path: png.replace('.png', '-390.png'), clip: mh2 })
  console.log('shot390', png.replace('.png', '-390.png'))
  await c3.close()
}

await run({ url: 'https://mensa1905.github.io/careon/', tag: '본진', png: '/workspace/downloads/careon-1209-health-nurse-10min.png' })
await run({ url: 'https://mensa1905.github.io/careon-lite/', tag: '간략판', png: '/workspace/downloads/careon-lite-1209-health-nurse-10min.png' })
await browser.close()
console.log('done')
