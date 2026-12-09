import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

/* 2026-12-09 — 1-1 기본정보 본인부담률 표시·수정 → 6번 본인부담금 연동 검증
 * 사용: BASE=http://127.0.0.1:8899/preview/ PREFIX=careon-note ./qa-1209-copay.mjs
 *       BASE=https://mensa1905.github.io/careon/ PREFIX=careon ./qa-1209-copay.mjs
 */
const BASE = process.env.BASE ?? 'https://mensa1905.github.io/careon/'
const PREFIX = process.env.PREFIX ?? 'careon'
const SHOT = process.env.SHOT ?? '/workspace/downloads'
const VW = Number(process.env.VW ?? 1440)
const VH = Number(process.env.VH ?? 1000)
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const RATE = process.env.RATE ?? '12' /* 바꿔 볼 본인부담률 */

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 2 })
const errs = []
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
  await page.waitForTimeout(1100)
}
const summaryText = () =>
  page.evaluate(() => {
    const card = [...document.querySelectorAll('main div')].find((d) =>
      (d.className || '').toString().includes('grid gap-x-4 gap-y-1.5'),
    )
    return card ? card.innerText.replace(/\n+/g, ' | ') : '(요약 카드 못 찾음)'
  })
const stateOf = (rid) =>
  page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem('areumdaun-care-v33') || '{}')
    } catch {
      return {}
    }
  })

const out = { base: BASE, steps: [] }

/* ① 1-1 개인 편철 — 기본정보 요약에 본인부담률이 보이는가 */
await nav('1-1')
const sum1 = await summaryText()
out.steps.push({ step: 'summary-before', text: sum1 })
const who = (sum1.match(/성명\s*([^\s·|]+)/) || [])[1] ?? ''
out.residentName = who
await page.screenshot({ path: `${SHOT}/${PREFIX}-1209-copay-binder.png`, fullPage: false })
const card = page.locator('main div.card').filter({ hasText: '1-1 정보관리 통합' }).first()
const shotCard = async (name) => {
  const box = await card.boundingBox().catch(() => null)
  if (!box) return
  await page
    .screenshot({
      path: `${SHOT}/${name}`,
      clip: { x: box.x, y: Math.max(0, box.y - 6), width: box.width, height: Math.min(box.height + 40, VH - box.y - 10) },
    })
    .catch(() => {})
}

/* ② 기본정보 수정 → 본인부담률 바꿔 저장 → 요약·localStorage 확인 */
await page.locator('button', { hasText: '기본정보 수정' }).first().click({ timeout: 4000 }).catch(() => {})
await page.waitForTimeout(900)
await page.locator('button', { hasText: /^\s*수정\s*$/ }).first().click({ timeout: 4000 }).catch(() => {})
await page.waitForTimeout(700)
const rateLabel = RATE === '12' ? '감경 12%' : RATE === '8' ? '감경 8%' : RATE === '0' ? '기초 0%' : '일반 20%'
await page.locator('button', { hasText: rateLabel }).first().click({ timeout: 4000 }).catch(() => {})
await page.waitForTimeout(400)
await page.screenshot({ path: `${SHOT}/${PREFIX}-1209-copay-edit.png`, fullPage: false })
await page.locator('button', { hasText: /^\s*저장\s*$/ }).first().click({ timeout: 4000 }).catch(() => {})
await page.waitForTimeout(1200)

const sum2 = await summaryText()
await page.screenshot({ path: `${SHOT}/${PREFIX}-1209-copay-after.png`, fullPage: false })
await shotCard(`${PREFIX}-1209-copay-basic.png`)
out.steps.push({ step: 'summary-after', text: sum2 })
const st = await stateOf()
const r = (st.residents ?? []).find((x) => x.name === who)
out.saved = r ? { rid: r.id, grade: r.grade, residentCopay: r.copayRate, contractCopay: st.contracts?.[r.id]?.copayRate } : null
out.rid = r?.id ?? ''

/* ③ 6-2 본인부담금 청구관리 — 이 어르신 청구액에 반영되는가 */
await nav('6-2')
await page.waitForTimeout(900)
const bill = await page.evaluate((name) => {
  const trs = [...document.querySelectorAll('main table tbody tr')]
  const row = trs.find((tr) => tr.innerText.includes(name))
  return { found: !!row, text: row ? row.innerText.replace(/\n+/g, ' | ') : '' }
}, who)
out.billing = bill
await page.screenshot({ path: `${SHOT}/${PREFIX}-1209-copay-billing.png`, fullPage: false })

/* ④ 1-1-2 탭 — 인정번호·인정기간 옆에 본인부담률이 같이 보이는가 */
await nav('1-1')
await page.waitForTimeout(600)
await page.locator('button', { hasText: '표준장기요양이용계획서' }).first().click({ timeout: 4000 }).catch(() => {})
await page.waitForTimeout(900)
const certText = await page.evaluate(() => {
  const el = [...document.querySelectorAll('main div')].find((d) => d.innerText && d.innerText.includes('인정번호') && d.innerText.includes('본인부담률'))
  return el ? el.innerText.replace(/\n+/g, ' | ').slice(0, 400) : '(본인부담률 포함 블록 못 찾음)'
})
out.certTab = certText
await page.screenshot({ path: `${SHOT}/${PREFIX}-1209-copay-cert.png`, fullPage: false })

/* ⑤ 신규 입소자 등록 창에 본인부담률 입력칸이 있는가 */
await page.locator('button', { hasText: '표준장기요양이용계획서' }).first().click({ timeout: 3000 }).catch(() => {})
await page.waitForTimeout(500)
await page.locator('button', { hasText: '신규 입소자 등록' }).first().click({ timeout: 4000 }).catch(() => {})
await page.waitForTimeout(800)
const modalText = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('div')].find((d) => d.innerText && d.innerText.includes('신규 입소자 등록') && d.innerText.includes('본인부담률'))
  return dlg ? dlg.innerText.replace(/\n+/g, ' | ').slice(0, 300) : '(모달에서 본인부담률 못 찾음)'
})
out.modal = modalText
await page.screenshot({ path: `${SHOT}/${PREFIX}-1209-copay-new.png`, fullPage: false })
out.errs = errs.slice(0, 8)
console.log(JSON.stringify(out, null, 2))
await browser.close()
