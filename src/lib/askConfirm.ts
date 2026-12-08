/* ────────────────────────────────────────────────────────────
 * [한 번 더 묻기] — 삭제·취소처럼 되돌리기 어려운 동작 앞에 놓는 확인창
 *
 * 왜 confirm() 을 그대로 쓰지 않는가:
 *   브라우저 대화상자(alert·confirm·prompt)는 웹에서는 뜨지만, 피클 미니앱 화면처럼
 *   앱 안에 페이지를 담아 여는 환경에서는 뜨지 않고 confirm() 이 늘 false 를 돌려준다.
 *   그러면 '삭제할까요?' 에서 언제나 return 되어 삭제·취소가 아무 반응 없이 막힌다.
 *   (앱이 페이지 첫 머리에 window.__CAREON_MINIAPP__ = true 를 심어 준다)
 *
 * 그래서 confirm() 자리를 askConfirm(msg) 으로 바꿔 두고,
 *   · 일반 웹(GitHub Pages·PC 브라우저) : 지금까지와 똑같이 브라우저 기본 confirm()
 *   · 미니앱                         : 화면 안에 직접 그리는 확인창(취소/확인)
 * 을 쓴다. 어느 쪽이든 돌려주는 값은 '확인=true / 취소=false' 로 같다.
 * ──────────────────────────────────────────────────────────── */

type MiniWindow = Window & { __CAREON_MINIAPP__?: boolean }

/** 지금 화면이 미니앱(피클) 안에서 열렸는가 */
export function isMiniAppShell(): boolean {
  if (typeof window === 'undefined') return false
  return (window as MiniWindow).__CAREON_MINIAPP__ === true
}

type Waiter = { msg: string; resolve: (v: boolean) => void }

const queue: Waiter[] = []
let showing = false

const INK = '#212428'
const INK_600 = '#5f6770'
const LINE = '#dce1e6'
const BRAND = '#03c75a'

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  css: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.setAttribute('style', css)
  if (text != null) node.textContent = text
  return node
}

/** 화면 안 확인창 — body에 붙여 React 렌더와 무관하게 그린다 */
function showInPage(msg: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    queue.push({ msg, resolve })
    pump()
  })
}

function pump() {
  if (showing) return
  const job = queue.shift()
  if (!job) return
  showing = true

  const back = el(
    'div',
    'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' +
      'padding:20px;background:rgba(16,17,20,.40);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)',
  )
  back.setAttribute('role', 'dialog')
  back.setAttribute('aria-modal', 'true')
  back.setAttribute('data-careon-confirm', '')

  const card = el(
    'div',
    'width:100%;max-width:340px;background:#fff;border-radius:16px;padding:22px 18px 14px;' +
      `box-shadow:0 20px 48px rgba(16,17,20,.28);font-family:inherit;letter-spacing:-0.012em;color:${INK}`,
  )

  /* messages may carry \n — spread them into separate lines */
  const body = el('div', 'font-size:14.5px;line-height:1.65;font-weight:600;white-space:pre-line;word-break:keep-all')
  body.textContent = job.msg

  const row = el('div', 'display:flex;gap:8px;justify-content:flex-end;margin-top:18px')

  const cancelBtn = el(
    'button',
    `flex:1 1 0;min-height:44px;border-radius:11px;border:1px solid ${LINE};background:#fff;color:${INK_600};` +
      'font:inherit;font-size:14px;font-weight:700;cursor:pointer',
    '취소',
  )
  cancelBtn.setAttribute('type', 'button')

  const okBtn = el(
    'button',
    `flex:1 1 0;min-height:44px;border-radius:11px;border:1px solid ${BRAND};background:${BRAND};color:#fff;` +
      'font:inherit;font-size:14px;font-weight:700;cursor:pointer',
    '확인',
  )
  okBtn.setAttribute('type', 'button')

  row.append(cancelBtn, okBtn)
  card.append(body, row)
  back.append(card)
  document.body.appendChild(back)

  let done = false
  const finish = (v: boolean) => {
    if (done) return
    done = true
    document.removeEventListener('keydown', onKey, true)
    back.remove()
    showing = false
    job.resolve(v)
    pump()
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      finish(false)
    }
  }
  cancelBtn.addEventListener('click', () => finish(false))
  okBtn.addEventListener('click', () => finish(true))
  back.addEventListener('click', (e) => {
    if (e.target === back) finish(false)
  })
  document.addEventListener('keydown', onKey, true)
  /* 실수로 확인을 누르지 않도록 초점은 '취소'에 둔다 */
  try {
    cancelBtn.focus()
  } catch {
    /* ignore */
  }
}

/**
 * 삭제·취소 앞의 확인 — confirm() 과 같은 뜻(확인 true / 취소 false)을 Promise 로 돌려준다.
 * 호출하는 쪽은 `if (!(await askConfirm('…'))) return` 처럼 쓴다.
 */
export function askConfirm(msg: string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (!isMiniAppShell()) return Promise.resolve(window.confirm(msg))
  return showInPage(msg)
}
