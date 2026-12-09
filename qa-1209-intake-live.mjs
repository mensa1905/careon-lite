/* 2026-12-09 라이브 확인 — 본진·간략판 2-1 섭취량 네 칸(전량·1/2이상·1/2미만·기타)
 *  · 기타 선택 / 한 번 더 눌러 해제 / 다른 값 선택
 *  · 표·문서 가로 넘침 없음
 *  · 캡처: downloads/careon-1209-intake-etc.png (본진), downloads/careon-1209-intake-etc-lite.png (간략판)
 */
import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
]
  .filter(Boolean)
  .join(':')

const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const OUT = '/workspace/downloads'

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

async function run(base, shotName) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
  await page.goto(base + '?v=' + Date.now(), { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2400)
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
      await page.waitForTimeout(400)
    }
    await page.locator(item).first().click({ force: true }).catch(() => {})
    await page.waitForTimeout(1800)
  }
  await nav('2-1')

  const read = () =>
    page.evaluate(() => {
      const tr = [...document.querySelectorAll('tr')].find((r) =>
        (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'),
      )
      if (!tr) return null
      const g = tr.querySelector('[role="radiogroup"]')
      const tbl = document.querySelector('.care-matrix')
      return {
        opts: [...(g?.querySelectorAll('button') ?? [])].map((b) => (b.textContent || '').trim()),
        picked: [...(g?.querySelectorAll('[aria-checked="true"]') ?? [])].map((b) => (b.textContent || '').trim()),
        cols: g?.getAttribute('data-cols'),
        rowH: Math.round(tr.getBoundingClientRect().height),
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        tableFits: tbl ? tbl.scrollWidth <= tbl.clientWidth + 1 : null,
      }
    })

  console.log(base, 'INIT', JSON.stringify(await read()))

  const click = async (label) => {
    await page.evaluate((l) => {
      const tr = [...document.querySelectorAll('tr')].find((r) =>
        (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'),
      )
      const g = tr?.querySelector('[role="radiogroup"]')
      const b = [...(g?.querySelectorAll('button') ?? [])].find((x) => (x.textContent || '').trim() === l)
      b?.click()
    }, label)
    await page.waitForTimeout(450)
  }

  const editBtn = page.locator('button', { hasText: /^수정$|^작성$/ }).first()
  if (await editBtn.count()) {
    await editBtn.click({ force: true }).catch(() => {})
    await page.waitForTimeout(700)
  }

  await click('기타')
  console.log(base, 'AFTER 기타', JSON.stringify((await read()).picked))
  await click('기타')
  console.log(base, 'AFTER 기타 두번째(해제)', JSON.stringify((await read()).picked))
  await click('기타')
  console.log(base, 'AFTER 기타 다시', JSON.stringify((await read()).picked))

  /* 특이사항에 사유 한 줄 — 기타와 함께 보이도록 */
  await page.locator('textarea[placeholder="특이사항"]').first().fill('금식(검사 전) — 물만 제공').catch(() => {})
  await page.waitForTimeout(400)

  /* 캡처 — 식사 종류·섭취량·체위변경 줄이 함께 보이게 */
  const box = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('tr')]
    const tr = rows.find((r) => (r.querySelector('.c-svc')?.textContent || '').trim().startsWith('섭취량'))
    tr.scrollIntoView({ block: 'center' })
    const b = tr.getBoundingClientRect()
    return { x: b.x, y: b.y, w: b.width, h: b.height }
  })
  await page.waitForTimeout(400)
  await page.screenshot({
    path: `${OUT}/${shotName}`,
    clip: { x: Math.max(0, box.x - 10), y: Math.max(0, box.y - 110), width: Math.min(1440, box.w + 20), height: 330 },
  })
  console.log(base, 'FINAL', JSON.stringify(await read()))
  await page.close()
}

await run('https://mensa1905.github.io/careon/', 'careon-1209-intake-etc.png')
await run('https://mensa1905.github.io/careon-lite/', 'careon-1209-intake-etc-lite.png')
await browser.close()
