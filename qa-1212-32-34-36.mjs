/* 2026-12-12 — 3-2 투약기록 개편(1~7) + 3-4 확인자 서명 + 3-6 확인자 서명 제거 검증
 *  · 3-2: <처방내역>/<투약기록> 제목, <자동 차감 중지> 위치, 달마다 새 처방내역,
 *         달 경계 이월, 잔여 0 이후 빈칸, 0으로 끝난 처방 숨김
 *  · 3-4: 일자별 확인자 서명(전부 data-rec-sign), 서명 1회 날인, 인쇄에 서명
 *  · 3-6: 확인자 서명 없음(화면·인쇄), 작성자 서명만
 * 사용: BASE=http://127.0.0.1:8199/careon/ VW=1440 node qa-1212-32-34-36.mjs
 */
import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8199/careon/'
const CHROME = process.env.CHROME ?? '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const VW = Number(process.env.VW ?? 1440)
const VH = Number(process.env.VH ?? 1000)
const SHOT = process.env.SHOT ?? '/workspace/downloads/1212-careon'

let pass = 0
let fail = 0
const ok = (n, c, x = '') => {
  ;(c ? pass++ : fail++)
  console.log(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`)
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: VW, height: VH } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))

const login = async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const list = page.getByText('직원 목록에서 선택 (시제품용)')
  if (await list.count()) {
    await list.first().click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(300)
    await page.locator('button', { hasText: /김병조/ }).first().click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(1000)
  }
}

const openDrawer = async () => {
  if (VW >= 1024) return
  const m = page.locator('button[title="메뉴 열기"]:visible').first()
  if (await m.count()) await m.click({ timeout: 2000, force: true }).catch(() => {})
  await page.waitForTimeout(300)
}
const closeDrawer = async () => {
  if (VW >= 1024) return
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(300)
}
const openScreen = async (no, textRe) => {
  await openDrawer()
  const direct = page.locator(`aside:visible nav button[title^="${no} "]`).first()
  if (await direct.count()) {
    await direct.click({ timeout: 3000, force: true }).catch(() => {})
  } else {
    const sbox = page.locator('input[placeholder*="메뉴 검색"]:visible').first()
    if (await sbox.count()) {
      await sbox.fill(no)
      await page.waitForTimeout(500)
    }
    const hit = page.locator('nav:visible button').filter({ hasText: textRe }).first()
    await hit.click({ timeout: 3000, force: true }).catch(() => {})
  }
  await closeDrawer()
  await page.waitForTimeout(1000)
}
const overflow = async () =>
  page.evaluate(() => {
    const d = document.documentElement
    return Math.max(0, d.scrollWidth - d.clientWidth)
  })
const bodyText = () => page.evaluate(() => document.body.innerText || '')

/* 표 읽기 — PC 표(.freeze-tbl)의 머리글·행 값 */
const readTable = () =>
  page.evaluate(() => {
    const t = document.querySelector('.freeze-tbl table')
    if (!t) return null
    const heads = [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim())
    const rows = [...t.querySelectorAll('tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td,th')].map((c) => {
        const i = c.querySelector('input')
        return i ? i.value : (c.textContent || '').replace(/\s+/g, ' ').trim()
      }),
    )
    return { heads, rows }
  })

await login()
await page.screenshot({ path: `${SHOT}-home-${VW}.png` }).catch(() => {})

/* ═══════════════ 3-2 투약기록 ═══════════════ */
await openScreen('3-2', /투약기록/)
ok('3-2 화면 열림', (await bodyText()).includes('투약기록'))

const st = await page.evaluate(() => {
  const all = [...document.querySelectorAll('main *')]
  const exact = (t) => all.filter((e) => (e.textContent || '').trim() === t)
  const presc = exact('<처방내역>')[0]
  const medrec = exact('<투약기록>')[0]
  const stop = exact('자동 차감 중지')[0]
  const table = document.querySelector('.freeze-tbl table')
  const before = (a, b) => (a && b ? !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) : false)
  return {
    presc: !!presc,
    medrec: !!medrec,
    stop: !!stop,
    /* 표의 칸 이름(TH)은 그대로 두고, 옛 제목(span)만 없어졌는지 본다 */
    oldTitle: exact('처방과').filter((e) => e.tagName !== 'TH').length,
    oldTitleTh: exact('처방과').filter((e) => e.tagName === 'TH').length,
    prescBeforeMed: before(presc, medrec),
    medBeforeStop: before(medrec, stop),
    stopBeforeTable: before(stop, table),
  }
})
ok('① <처방내역> 제목 있음', st.presc)
ok('① 옛 「처방과」 제목은 없음(표의 칸 이름만 남음)', st.oldTitle === 0, `제목 요소 ${st.oldTitle}개 · 표 칸 ${st.oldTitleTh}개`)
ok('② <투약기록> 제목 있음', st.medrec)
ok('② <처방내역> 아래에 <투약기록>이 온다', st.prescBeforeMed)
ok('③ <자동 차감 중지>가 <투약기록> 제목 밑에 온다', st.medBeforeStop)
ok('③ <자동 차감 중지>가 일별 표 위에 온다', st.stopBeforeTable)

const t1 = await readTable()
ok('3-2 표를 읽었다', !!t1 && t1.rows.length > 0, t1 ? `${t1.rows.length}행` : '표 없음')
if (t1) {
  const hi = (label) => t1.heads.findIndex((h) => h.startsWith(label + '일'))
  const rowOf = (dept, timing) => t1.rows.find((r) => r[0] === dept && r[1] === timing)
  const am2 = rowOf('감염내과', '전')
  if (am2) {
    const d15 = am2[hi('15')]
    const d16 = am2[hi('16')]
    const d17 = am2[hi('17')]
    ok('⑦ 12/15 잔여 0은 0으로 표시', d15 === '0', `값 '${d15}'`)
    ok('⑦ 12/16(0이 된 다음 날)은 빈칸', d16 === '', `값 '${d16}'`)
    ok('⑦ 12/17도 빈칸(0을 계속 찍지 않음)', d17 === '', `값 '${d17}'`)
    ok('⑤ 12/11~14는 4·3·2·1로 이어짐', [am2[hi('11')], am2[hi('12')], am2[hi('13')], am2[hi('14')]].join(',') === '4,3,2,1', am2.slice(hi('11'), hi('14') + 1).join(','))
  } else {
    ok('3-2 감염내과(6개) 줄을 찾았다', false, JSON.stringify(t1.rows.slice(0, 8)))
  }
  const neck = rowOf('신경과', '전')
  ok('⑤ 12월 신경과 처방이 표에 있다', !!neck)
}

/* 12/31 값을 보려면 21~31일 구간으로 */
await page.locator('button', { hasText: '21~31일' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(600)
const t31 = await readTable()
const decLast = t31 ? t31.heads.findIndex((h) => h.startsWith('31일')) : -1
const decNeck = t31 ? t31.rows.find((r) => r[0] === '신경과' && r[1] === '전') : null
globalThis.__dec31 = decNeck && decLast >= 0 ? decNeck[decLast] : null
await page.screenshot({ path: `${SHOT}-32-dec-${VW}.png`, fullPage: true }).catch(() => {})
ok(`가로 넘침 0 (${VW}px, 3-2)`, (await overflow()) === 0, `넘침 ${await overflow()}px`)

/* 달 이동 — 다음 달(2027-01) */
await page.locator('button[aria-label="다음 달"]').first().click({ force: true }).catch(() => {})
await page.waitForTimeout(900)
await page.locator('button', { hasText: '1~10일' }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(600)
const janText = await bodyText()
ok('④ 1월 <처방내역>은 빈칸 안내', janText.includes('이번 달 처방내역이 없습니다'))
ok('④·⑤ 지난달에서 이어지는 처방 안내', janText.includes('지난달에서 이어지는 처방'))
const t2 = await readTable()
if (t2) {
  const hasAm2 = t2.rows.some((r) => r[0] === '감염내과' && r[1] === '전')
  const hasNeck = t2.rows.some((r) => r[0] === '신경과' && r[1] === '전')
  ok('⑥ 12월에 0으로 끝난 감염내과(6개) 줄은 1월 표에 없음', !hasAm2)
  ok('⑤ 잔여가 남은 신경과 처방은 1월에도 이어짐', hasNeck)
  const hi = (label) => t2.heads.findIndex((h) => h.startsWith(label + '일'))
  const neck = t2.rows.find((r) => r[0] === '신경과' && r[1] === '전')
  const dec31 = globalThis.__dec31
  ok(
    '⑤ 1/1 잔여 = 12/31 잔여 − 1 (달을 넘어 이어짐)',
    !!neck && dec31 !== null && Number(neck[hi('1')]) === Number(dec31) - 1,
    `12/31 ${dec31} → 1/1 ${neck ? neck[hi('1')] : '없음'}`,
  )
}
await page.screenshot({ path: `${SHOT}-32-jan-${VW}.png`, fullPage: true }).catch(() => {})

/* ④ 1월에 새 처방을 적으면 <투약기록>에 새 줄이 생긴다 */
const before31 = t2 ? t2.rows.filter((r) => r[1] === '전' && r[0] === '내과').length : 0
await page.getByRole('button', { name: '수정', exact: true }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(700)
const addBtn = page.locator('button', { hasText: '+ 처방과 추가' }).first()
ok('④ 수정 모드에서 [+ 처방과 추가] 보임', (await addBtn.count()) > 0)
await addBtn.click({ force: true }).catch(() => {})
await page.waitForTimeout(500)
const deptInput = page.locator('input[aria-label="아침 식사 처방과"]').last()
await deptInput.fill('내과').catch(() => {})
await page.waitForTimeout(300)
const cntInput = page.locator('input[aria-label$="시작 개수"]').last()
await cntInput.fill('30').catch(() => {})
await page.waitForTimeout(500)
await page.locator('main button', { hasText: /^저장$/ }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(900)
const t3 = await readTable()
if (t3) {
  const nowRows = t3.rows.filter((r) => r[0] === '내과' && r[1] === '전').length
  const hi = (label) => t3.heads.findIndex((h) => h.startsWith(label + '일'))
  const newRow = t3.rows.filter((r) => r[0] === '내과' && r[1] === '전').at(-1)
  ok('④ 새 처방을 적으면 1월 <투약기록>에 새 줄', nowRows > 0 && newRow && newRow[hi('1')] === '29', `${before31} → ${nowRows} · 1/1 값 ${newRow ? newRow[hi('1')] : '없음'}`)
}
ok('④ 새 처방이 1월 <처방내역>에 보인다', (await bodyText()).includes('내과'))
await page.screenshot({ path: `${SHOT}-32-jan-new-${VW}.png`, fullPage: true }).catch(() => {})

/* ═══════════════ 3-4 욕창고위험군 관찰기록 ═══════════════ */
await openScreen('3-4', /욕창발생고위험군/)
const pw = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('[data-rec-sign]')]
  const checkerHeader = [...document.querySelectorAll('th')].some((th) => (th.textContent || '').trim() === '확인자')
  const checkInput = [...document.querySelectorAll('table input')].filter((i) => (i.getAttribute('aria-label') || '').includes('확인자')).length
  return { signs: cells.length, checkerHeader, checkInput }
})
ok('3-4 화면 열림', (await bodyText()).includes('욕창발생고위험군 관찰기록'))
ok('3-4 확인자 칸이 서명 칸으로 바뀜(31일)', pw.signs === 31, `서명 칸 ${pw.signs}개`)
ok('3-4 확인자 글자 입력칸 없음', pw.checkInput === 0, `입력칸 ${pw.checkInput}개`)
ok('3-4 표 머리글 「확인자」 유지', pw.checkerHeader)

/* 서명 1회 — 1일 확인자 (대표·시설장은 서명할 사람을 고르는 창을 거친다) */
const first = page.locator('[data-rec-sign]').first()
const signBtn = first.locator('[data-sign-now]').first()
if (await signBtn.count()) {
  await signBtn.click({ force: true }).catch(() => {})
  await page.waitForTimeout(700)
  const mine = page.getByRole('button', { name: /내 등록 서명으로 서명/ }).first()
  if (await mine.count()) {
    await mine.click({ force: true }).catch(() => {})
    await page.waitForTimeout(700)
  }
}
const signed = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('[data-rec-sign]')]
  return {
    firstImgs: cells[0] ? cells[0].querySelectorAll('img').length : 0,
    signedCells: cells.filter((c) => c.querySelectorAll('img').length > 0).length,
    cancel: cells[0] ? !!cells[0].querySelector('[aria-label*="취소"], button') : false,
  }
})
ok('3-4 1일 확인자 칸에 서명이 찍힘', signed.firstImgs > 0, `img ${signed.firstImgs}개`)
ok('3-4 다른 날 확인자 칸은 빈칸 그대로', signed.signedCells === 1, `서명된 칸 ${signed.signedCells}개`)
ok('3-4 서명 취소 단추 있음', signed.cancel)
await page.screenshot({ path: `${SHOT}-34-${VW}.png`, fullPage: true }).catch(() => {})
ok(`가로 넘침 0 (${VW}px, 3-4)`, (await overflow()) === 0)

/* 3-4 인쇄 — 확인자 칸에 서명이 찍힌다 */
await page.locator('main button', { hasText: /관찰 기록지/ }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(1200)
const print34 = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('img[alt*="서명"]')].length
  const txt = document.body.innerText || ''
  return { imgs, hasChecker: txt.includes('확인자'), sample: txt.slice(0, 0) }
})
ok('3-4 인쇄 서식에 확인자 서명 이미지', print34.imgs > 0, `서명 이미지 ${print34.imgs}개`)
ok('3-4 인쇄 서식에 「확인자」 칸', print34.hasChecker)

/* ═══════════════ 3-6 욕창발생 관리 및 처치 기록 ═══════════════ */
await openScreen('3-6', /욕창발생 관리/)
await page.waitForTimeout(600)
const wc = await page.evaluate(() => {
  const main = document.querySelector('main')
  const txt = main ? main.innerText : ''
  const signs = [...document.querySelectorAll('main [data-rec-sign]')].map((c) => c.getAttribute('data-rec-sign') || '')
  return {
    // 화면 어디에도 확인자/확인 서명 문구가 없어야 한다(안내문·표 머리글 포함)
    hasCheckWord: /확인자/.test(txt),
    signs: signs.length,
    headSigns: signs.filter((k) => k.endsWith('|head')).length,
    staffSigns: signs.filter((k) => k.endsWith('|staff')).length,
  }
})
ok('3-6 화면 열림', (await bodyText()).includes('욕창발생 관리 및 처치 기록'))
ok('3-6 화면에 「확인자」 문구 없음', !wc.hasCheckWord)
ok('3-6 확인자 서명 칸 없음', wc.headSigns === 0, `head 서명 ${wc.headSigns}개`)
ok('3-6 작성자 서명 칸 있음', wc.staffSigns > 0, `staff 서명 ${wc.staffSigns}개`)
await page.screenshot({ path: `${SHOT}-36-${VW}.png`, fullPage: true }).catch(() => {})
ok(`가로 넘침 0 (${VW}px, 3-6)`, (await overflow()) === 0)

/* 3-6 작성자 서명 1회 → 인쇄에서 작성자 서명 이미지 확인 */
const wSign = page.locator('main [data-rec-sign]:visible').first().locator('[data-sign-now]').first()
if (await wSign.count()) {
  await wSign.click({ force: true }).catch(() => {})
  await page.waitForTimeout(700)
  const mine = page.getByRole('button', { name: /내 등록 서명으로 서명/ }).first()
  if (await mine.count()) {
    await mine.click({ force: true }).catch(() => {})
    await page.waitForTimeout(700)
  }
}

/* 3-6 인쇄 — 확인자 서명란·'작성/확인' 머리글이 남지 않는다 */
await page.locator('main button', { hasText: /기록지 출력/ }).first().click({ force: true }).catch(() => {})
await page.waitForTimeout(1200)
const print36 = await page.evaluate(() => {
  const t = document.body.innerText || ''
  return {
    hasCheck: t.includes('확인자') || t.includes('작성/확인'),
    /* 인쇄물 안에 남은 head 서명 이미지(alt="확인자 서명") */
    headImg: [...document.querySelectorAll('img[alt="확인자 서명"]')].length,
    authorImg: [...document.querySelectorAll('img[alt="작성자 서명"]')].length,
  }
})
ok('3-6 인쇄물에 확인자 서명란 없음', !print36.hasCheck && print36.headImg === 0)
ok('3-6 인쇄물에 작성자 서명 있음', print36.authorImg > 0, `작성자 서명 ${print36.authorImg}개`)

ok('콘솔 오류 0', errors.length === 0, errors.slice(0, 3).join(' | '))
console.log(`\n${pass}/${pass + fail} 통과${fail ? ` · 실패 ${fail}건` : ''}`)
await browser.close()
process.exit(fail ? 1 : 0)
