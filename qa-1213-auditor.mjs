import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const BASE = process.env.BASE ?? 'http://127.0.0.1:4180/careon/'
const OUT = process.env.OUT ?? '/workspace/downloads/evalqa'
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1200 }, acceptDownloads: true })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
const ok = (cond, name, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)
const step = (s) => console.log(`\n## ${s}`)

await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const list = page.getByText('직원 목록에서 선택 (시제품용)')
if (await list.count()) {
  await list.first().click().catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('button', { hasText: /김병조/ }).first().click().catch(() => {})
  await page.waitForTimeout(1800)
}
step('로그인')
ok(await page.locator('aside').count() > 0, '관리자 화면(사이드바) 열림')

/* 지표 서류 QA용 — 1번 지표에 계획·결과 공문 PDF를 넣어 둔다(실사용에서는 [수정]에서 올린 파일) */
const fsq = await import('node:fs')
const b64 = (p) => fsq.readFileSync(p).toString('base64')
await page.evaluate(
  ({ plan, result }) => {
    const key = 'areumdaun-care-v33'
    const st = JSON.parse(localStorage.getItem(key) ?? '{}')
    st.evalAttach = st.evalAttach ?? {}
    st.evalAttach['1'] = [
      { name: '2026년 직원 교육 계획(공문).pdf', date: '2026-03-01', size: 2019, type: 'application/pdf', slot: 'plan', ref: `data:application/pdf;base64,${plan}` },
      { name: '2026년 직원 교육 결과 보고(공문).pdf', date: '2026-03-13', size: 2239, type: 'application/pdf', slot: 'result', ref: `data:application/pdf;base64,${result}` },
    ]
    localStorage.setItem(key, JSON.stringify(st))
  },
  { plan: b64('/workspace/tmp/aud/plan2.pdf'), result: b64('/workspace/tmp/aud/result2.pdf') },
)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1800)

/* 평가 서류로 이동 */
await page.locator('aside').getByText('평가 서류', { exact: true }).first().click({ force: true }).catch(async () => {
  await page.getByText('평가 서류', { exact: true }).first().click({ force: true })
})
await page.waitForTimeout(1600)
ok((await page.locator('main').innerText()).includes('예상 점수'), '평가 서류 화면(관리자) — 예상 점수 보임')

/* 평가자 전용 모드 시작 */
step('평가자 전용 모드 진입')
await page.screenshot({ path: `${OUT}/auditor-00-admin.png` })
const startBtn = page.locator('[data-auditor-start]').first()
ok(await startBtn.count() > 0, '평가 서류 상단 [평가자 전용 모드] 단추')
await startBtn.click()
await page.waitForTimeout(700)
const dlg = page.locator('[data-app-dialog]').first()
ok(await dlg.count() > 0, '시작 창 열림')
const dtxt = await dlg.innerText()
ok(dtxt.includes('킥'), '시작 창 안내 — 킥·배지·점수 숨김 설명', dtxt.split('\n').slice(0, 3).join(' / '))
ok(dtxt.includes('표본'), '시작 창 — 표본 선택')
await page.screenshot({ path: `${OUT}/auditor-01-start.png` })
await page.locator('[data-auditor-begin]').click()
await page.waitForTimeout(2500)

step('평가자 화면 — 관리 흔적 0건')
const body = await page.locator('body').innerText()
ok(page.url().includes('#auditor/'), '주소 고정 #auditor/', page.url().split('#')[1])
ok(!body.includes('예상 점수'), '예상 점수 없음')
ok(!body.includes('준비율'), '준비율 없음')
ok(!body.includes('감점 방지'), '감점 방지(킥) 없음')
ok(!body.includes('부족'), '부족 배지 없음')
ok(!body.includes('주의'), '주의 배지 없음')
ok(!body.includes('일괄 보강'), '일괄 보강 없음')
ok(!/\[수정\]|\[작성\]/.test(body), '[수정]/[작성] 단추 없음')
ok(!body.includes('케어온'), '프로그램 브랜드 노출 없음')
ok(await page.locator('aside').count() === 0, '사이드바(업무 메뉴) 없음')
const chips = await page.locator('[data-auditor-bundle] > div').count()
ok(chips > 3, '표본 편철 — 표지·수급자 편철·기록지 이어짐', `최상위 종이 ${chips}장`)
const papers = await page.locator('[data-auditor-bundle] .print-page').count()
ok(papers >= 8, 'A4 종이 쪽수', String(papers))
const sigImgs = await page.locator('[data-auditor-bundle] .print-page img').count()
ok(sigImgs > 0, '전자서명 이미지 표시', String(sigImgs))
await page.screenshot({ path: `${OUT}/auditor-02-bundle.png` })
await page.evaluate(() => window.scrollTo(0, 1200))
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/auditor-03-doc.png` })

step('잠금 — 주소·뒤로가기로 못 나감')
await page.evaluate(() => { window.location.hash = '#home' })
await page.waitForTimeout(700)
ok(page.url().includes('#auditor/'), '주소를 바꿔도 평가자 화면 고정', page.url().split('#')[1])
ok(await page.locator('aside').count() === 0, '관리자 메뉴가 드러나지 않음')

step('편철 PDF 한 권')
await page.getByRole('button', { name: /편철 PDF 한 권/ }).click()
await page.waitForTimeout(900)
const pdfDlg = page.locator('[data-app-dialog]').last()
ok(await pdfDlg.count() > 0, 'PDF 창 열림')
await page.waitForTimeout(6000)
const pdfPages = await pdfDlg.locator('img[data-pdf-page]').count()
ok(pdfPages > 3, '병합된 PDF 쪽 표시', String(pdfPages))
const firstSrc = await pdfDlg.locator('img[data-pdf-page]').first().getAttribute('src')
ok(!!firstSrc && firstSrc.startsWith('data:image/jpeg'), 'PDF 쪽 렌더(이미지)')
await page.screenshot({ path: `${OUT}/auditor-04-pdf.png` })
/* 마지막 장 — 서명 오버레이가 들어간 쪽 */
await pdfDlg.locator('img[data-pdf-page]').last().scrollIntoViewIfNeeded()
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/auditor-05-pdf-last.png` })
let dl = null
try {
  const [d] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    pdfDlg.getByRole('button', { name: /PDF 내려받기/ }).click(),
  ])
  dl = d
} catch (e) { console.log('download err', String(e).slice(0, 120)) }
ok(!!dl, 'PDF 내려받기 동작', dl ? `${dl.suggestedFilename()} (${await dl.path()})` : '')
const pdfPath = dl ? await dl.path() : ''
if (pdfPath) {
  const fs = await import('node:fs')
  const size = fs.statSync(pdfPath).size
  ok(size > 20000, '내려받은 PDF 크기', `${Math.round(size / 1024)}KB`)
  /* 실제 PDF인지 — 머리글 %PDF */
  const head = fs.readFileSync(pdfPath).subarray(0, 5).toString()
  ok(head === '%PDF-', 'PDF 파일 형식', head)
  fs.copyFileSync(pdfPath, `${OUT}/auditor-sample3.pdf`)
}
await pdfDlg.getByRole('button', { name: '닫기' }).click()
await page.waitForTimeout(600)

step('지표별 제출 서류 탭')
await page.getByRole('button', { name: '지표별 제출 서류' }).click()
await page.waitForTimeout(800)
const itemTxt = await page.locator('main, body').first().innerText()
ok(itemTxt.includes('지표별 제출 서류'), '지표별 제출 서류 화면')
await page.screenshot({ path: `${OUT}/auditor-06-items.png` })
const openOne = page.getByRole('button', { name: /한 권으로 보기/ }).first()
if (await openOne.count()) {
  await openOne.click()
  await page.waitForTimeout(6000)
  const pd = page.locator('[data-app-dialog]').last()
  const n = await pd.locator('img[data-pdf-page]').count()
  ok(n >= 3, '지표 서류 병합 PDF — 계획(1)+결과(2)+서명', `${n}쪽`)
  ok((await pd.innerText()).includes('2026년 직원 교육 계획'), '계획·결과 공문이 한 권에 이어짐')
  await page.screenshot({ path: `${OUT}/auditor-07-item-pdf.png` })
  await pd.locator('img[data-pdf-page]').last().scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/auditor-07b-item-last.png` })
  /* 새 PDF 올리기 — 사용자가 가져온 PDF도 같은 책에 붙는다 */
  await pd.locator('input[type=file]').setInputFiles('/workspace/tmp/aud/plan2.pdf')
  await page.waitForTimeout(6000)
  const n2 = await pd.locator('img[data-pdf-page]').count()
  ok(n2 > n, '새 PDF 올리기 — 쪽이 늘어남', `${n} → ${n2}쪽`)
  await page.screenshot({ path: `${OUT}/auditor-07c-item-upload.png` })
  await pd.getByRole('button', { name: '닫기' }).click()
  await page.waitForTimeout(500)
} else {
  console.log('SKIP 지표 서류 없음(첨부 0건)')
}

step('표본 다시 고르기')
await page.getByRole('button', { name: '표본 다시 고르기' }).click()
await page.waitForTimeout(700)
const pick = page.locator('[data-app-dialog]').last()
ok((await pick.innerText()).includes('표본 수급자 고르기'), '표본 고르기 창')
await pick.getByRole('button', { name: '자동 3명' }).click()
await page.waitForTimeout(300)
await pick.getByRole('button', { name: '이 표본으로 보기' }).click()
await page.waitForTimeout(1500)
ok(page.url().includes('#auditor/'), '표본 바꾼 뒤에도 평가자 화면')

step('열람 종료 — 비밀번호')
await page.getByRole('button', { name: /열람 종료/ }).click()
await page.waitForTimeout(600)
const exitDlg = page.locator('[data-app-dialog]').last()
await exitDlg.locator('input[type=password]').fill('9999')
await exitDlg.getByRole('button', { name: '종료' }).click()
await page.waitForTimeout(600)
ok((await exitDlg.innerText()).includes('맞지 않습니다'), '틀린 비밀번호 거부')
await page.screenshot({ path: `${OUT}/auditor-08-exit.png` })
await exitDlg.locator('input[type=password]').fill('0000')
await exitDlg.getByRole('button', { name: '종료' }).click()
await page.waitForTimeout(1500)
ok(!page.url().includes('#auditor'), '비밀번호로 종료 — 주소 복귀', page.url().split('#')[1] ?? '(hash 없음)')
ok(await page.locator('aside').count() > 0, '관리자 화면 복귀')

console.log('\n## 오류')
ok(errors.length === 0, '콘솔 오류 0건', errors.slice(0, 3).join(' | '))
await browser.close()
