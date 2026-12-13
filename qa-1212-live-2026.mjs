import { chromium } from '/workspace/tools/qa/node_modules/playwright-core/index.mjs'
process.env.LD_LIBRARY_PATH = [
  '/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu',
  '/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu',
  process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
await page.goto('https://areumdaun-2026.vercel.app/?cb=' + Date.now(), { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
const info = await page.evaluate(() => ({
  title: document.title,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
  inputs: [...document.querySelectorAll('input')].map((i) => i.getAttribute('aria-label') || i.type),
  js: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')),
}))
console.log(JSON.stringify(info))
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 4)))
await page.screenshot({ path: '/workspace/downloads/calcqa/live-2026-login.png' })
await browser.close()
