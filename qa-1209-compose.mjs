import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
import { readFileSync } from 'node:fs'

/* 2026-12-09 — 라이브 스크린샷(상단 머리줄)을 한 장으로 묶어 보고용 파일로 저장 */
const CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
const b64 = (p) => 'data:image/png;base64,' + readFileSync(p).toString('base64')
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const sets = [
  {
    out: '/workspace/downloads/careon-1209-header-wide.png',
    title: '케어온(careon) — 상단 우측 직원명·직책 (2026-12-09 수정 배포 후)',
    url: 'https://mensa1905.github.io/careon/',
    prefix: 'live-careon',
  },
  {
    out: '/workspace/downloads/careon-lite-1209-header-wide.png',
    title: '케어온 간략판(careon-lite) — 상단 우측 직원명·직책 (2026-12-09 수정 배포 후)',
    url: 'https://mensa1905.github.io/careon-lite/',
    prefix: 'live-careon-lite',
  },
]
for (const s of sets) {
  const shots = [
    ['1920px 창 · 이상훈 · 대표(원장)', `/workspace/downloads/${s.prefix}-1920-이상훈.png`],
    ['1920px 창 · 김미숙 · 요양보호사', `/workspace/downloads/${s.prefix}-1920-김미숙.png`],
    ['1440px 창 · 이상훈 · 대표(원장)', `/workspace/downloads/${s.prefix}-1440-이상훈.png`],
    ['1440px 창 · 김미숙 · 요양보호사', `/workspace/downloads/${s.prefix}-1440-김미숙.png`],
  ]
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;padding:18px 24px 22px;background:#eef1f5;font-family:'Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#16202b;width:1480px}
  h1{font-size:19px;margin:0 0 3px}
  .sub{font-size:12.5px;color:#55636f;margin-bottom:13px}
  figure{margin:0 0 12px;background:#fff;border:1px solid #d3dae1;border-radius:10px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.05)}
  figcaption{font-size:12.5px;font-weight:700;color:#1e3a5f;padding:7px 12px;border-bottom:1px solid #e3e8ee;background:#f7f9fb}
  img{display:block;width:1432px;height:auto}
  </style></head><body>
  <h1>${s.title}</h1>
  <div class="sub">${s.url} — 오른쪽 끝 로그아웃(✕)까지 잘리지 않고 보입니다. 이름 + 직책이 선택 칸 안에 온전히 들어갑니다.</div>
  ${shots.map(([cap, f]) => `<figure><figcaption>${cap}</figcaption><img src="${b64(f)}"></figure>`).join('')}
  </body></html>`
  const page = await browser.newPage({ viewport: { width: 1520, height: 900 }, deviceScaleFactor: 1 })
  await page.setContent(html, { waitUntil: 'load' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: s.out, fullPage: true })
  await page.close()
  console.log('saved', s.out)
}
await browser.close()
