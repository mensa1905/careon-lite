import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 라이브(careon·careon-lite) 2-1·3-1 개편 확인 + 사용자에게 보낼 캡처 */
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const SHOT = '/workspace/work/areumdaun-care/shots-1209'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

const run = async (base, tag, saveCare, saveNurse) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
  const errs = []
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 160)))
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2200)
  const picker = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await picker.count()) {
    await picker.first().click().catch(() => {})
    await page.waitForTimeout(500)
    await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
    await page.waitForTimeout(1600)
  }
  const nav = async (no) => {
    const item = 'aside:visible nav button[title^="' + no + ' "]'
    if (!(await page.locator(item).count())) {
      const g = page.locator('aside:visible nav button[title^="' + no.split('-')[0] + '."]').first()
      if (await g.count()) await g.click({ force: true }).catch(() => {})
      await page.waitForTimeout(500)
    }
    await page.locator(item).first().click({ force: true }).catch(() => {})
    await page.waitForTimeout(1500)
  }

  await nav('2-1')
  const care = await page.evaluate(() => {
    const tbl = document.querySelector('.care-matrix')
    if (!tbl) return { error: 'no table' }
    const wrap = tbl.closest('.freeze-tbl')
    const btns = [...tbl.querySelectorAll('tbody button')].map((b) => (b.textContent || '').trim())
    const days = [...tbl.querySelectorAll('thead .c-day-h')].map((t) => Math.round(t.getBoundingClientRect().width))
    const labels = [...tbl.querySelectorAll('tbody .c-svc')].map((t) => (t.textContent || '').trim().slice(0, 12))
    return {
      hasMi: btns.filter((s) => s === '미기록' || s === '없음').length,
      cols: tbl.querySelectorAll('thead .c-day-h').length,
      dayW: days,
      overflowX: wrap ? wrap.scrollWidth - wrap.clientWidth : -1,
      labels: labels.filter((s) => /식사|섭취|특이사항/.test(s)),
      toilet: (() => {
        const tr = [...tbl.querySelectorAll('tbody tr')].find((r) => (r.textContent || '').includes('화장실이용하기'))
        return tr ? [...tr.querySelectorAll('td')].slice(1, 3).map((td) => (td.textContent || '').trim()) : null
      })(),
    }
  })
  console.log(`[${tag}] 2-1`, JSON.stringify(care))
  const wrapBox = await page.locator('.freeze-tbl').first().boundingBox()
  if (wrapBox) {
    await page.screenshot({ path: saveCare, clip: { x: wrapBox.x, y: wrapBox.y, width: Math.min(wrapBox.width, 1440 - wrapBox.x), height: Math.min(wrapBox.height, 900) } })
  }

  await nav('3-1')
  const nurse = await page.evaluate(() => {
    const tbl = document.querySelector('.nurse-matrix')
    if (!tbl) return { error: 'no table' }
    const wrap = tbl.closest('.freeze-tbl')
    const btns = [...tbl.querySelectorAll('tbody button')].map((b) => (b.textContent || '').trim())
    const heads = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === '주간 특이사항 및 조치사항')
    return {
      hasMi: btns.filter((s) => s === '미기록').length,
      overflowX: wrap ? wrap.scrollWidth - wrap.clientWidth : -1,
      cardHeads: heads.length,
      hasStaffSignCard: [...document.querySelectorAll('p')].some((p) => (p.textContent || '').trim() === '담당자 서명'),
      hasSummary: [...document.querySelectorAll('*')].some((e) => e.children.length === 0 && (e.textContent || '').trim() === '수급자 상태 요약'),
    }
  })
  console.log(`[${tag}] 3-1`, JSON.stringify(nurse))
  const nWrap = await page.locator('.freeze-tbl').first().boundingBox()
  if (nWrap) {
    await page.screenshot({ path: saveNurse, clip: { x: nWrap.x, y: nWrap.y, width: Math.min(nWrap.width, 1440 - nWrap.x), height: Math.min(nWrap.height, 900) } })
  }
  /* 3-1 하단 박스도 함께 */
  await page.locator('textarea').first().scrollIntoViewIfNeeded().catch(() => {})
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${SHOT}/${tag}-live-nurse-special.png` })
  if (errs.length) console.log(`[${tag}] ERRORS`, JSON.stringify(errs))
  await page.close()
}

await run('https://mensa1905.github.io/careon/', 'careon', '/workspace/downloads/careon-1209-care-daily.png', '/workspace/downloads/careon-1209-nurse-daily.png')
await run('https://mensa1905.github.io/careon-lite/', 'lite', `${SHOT}/lite-1209-care.png`, `${SHOT}/lite-1209-nurse.png`)
await browser.close()
