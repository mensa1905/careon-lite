import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { Btn, Icon, Modal } from './ui'
import { rolesTextOf } from '../lib/permissions'

/* ────────────────────────────────────────────────────────────
 * 공용 태블릿 — 생활실에 두고 여러 직원이 같이 쓰는 기관 태블릿.
 *  · 내 이름 → 숫자 PIN(4~6자리) 으로 내 이름의 기록을 남긴다.
 *  · 5분 동안 아무것도 만지지 않으면 저절로 잠긴다(다음 사람이 내 이름으로 기록하는 것을 막는다).
 *  · 기록이 남는 사람은 PIN으로 확인된 직원이다. 시연용 기본 PIN은 1234.
 * ──────────────────────────────────────────────────────────── */

const IDLE_MS = 5 * 60 * 1000

const pad2 = (n: number) => String(n).padStart(2, '0')

/** PIN 규칙 — 숫자 4~6자리. 0000·1111 같은 같은 숫자 반복은 쓰지 않는다. */
function pinProblem(pin: string): string {
  if (!/^\d{4,6}$/.test(pin)) return '숫자 4~6자리로 만들어 주세요.'
  if (/^(\d)\1+$/.test(pin)) return '0000·1111처럼 같은 숫자만 쓰는 PIN은 쓸 수 없습니다.'
  if (pin === '123456') return '너무 쉬운 번호입니다. 다른 번호를 써 주세요.'
  return ''
}

/* ───────── 헤더의 [공용 태블릿] 단추 + PIN 설정 창 ───────── */
export function TabletButton() {
  const { state, update, setFlash } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const [open, setOpen] = useState(false)
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [err, setErr] = useState('')
  const on = !!state.tablet?.on

  const savePin = () => {
    if (!me) return
    const p = pinProblem(pin1)
    if (p) return setErr(p)
    if (pin1 !== pin2) return setErr('두 번 넣은 PIN이 다릅니다. 다시 확인해 주세요.')
    update((d) => {
      const s = d.staff.find((x) => x.id === me.id)
      if (s) s.pin = pin1
    })
    setPin1('')
    setPin2('')
    setErr('')
    setFlash(`PIN을 저장했습니다. 공용 태블릿에서 ${me.name}을(를) 누르고 이 번호를 넣으세요.`)
  }

  const startTablet = () => {
    update((d) => {
      d.tablet = { on: true }
    })
    setOpen(false)
    setFlash('공용 태블릿 모드를 켰습니다. 기록할 직원 이름을 누르고 PIN을 넣으세요.')
  }
  const stopTablet = () => {
    update((d) => {
      d.tablet = { on: false }
    })
    setOpen(false)
    setFlash('공용 태블릿 모드를 끝냈습니다.')
  }

  return (
    <>
      <button
        data-tablet-open
        onClick={() => setOpen(true)}
        title="공용 태블릿 — 이름·PIN으로 직원을 바꿔 기록합니다"
        className={cn(
          /* 공용 태블릿은 생활실 태블릿 기능 — 휴대폰 폭에서는 숨겨 상단바가 화면 밖으로 밀리지 않게 한다 */
          'hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-semibold transition sm:flex',
          on ? 'border-brand-400 bg-brand-400/20 text-white' : 'border-white/15 bg-transparent text-hq-100 hover:bg-white/10 hover:text-white',
        )}
      >
        <Icon.grid className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">공용 태블릿</span>
        {on ? <span className="h-1.5 w-1.5 rounded-full bg-brand-400" /> : null}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="공용 태블릿"
        sub="생활실에 두고 여러 직원이 같이 쓰는 태블릿입니다. PIN으로 확인된 직원 이름으로 기록이 남습니다."
        footer={<Btn onClick={() => setOpen(false)}>닫기</Btn>}
      >
        <div className="space-y-3">
          <div
            className={cn(
              'flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5',
              on ? 'border-brand-200 bg-brand-50/60' : 'border-ink-200 bg-ink-50',
            )}
          >
            <span className={cn('grid h-8 w-8 place-items-center rounded-lg text-white', on ? 'bg-brand-500' : 'bg-ink-400')}>
              <Icon.grid className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[13px] text-ink-900">{on ? '공용 태블릿 모드가 켜져 있습니다' : '공용 태블릿 모드'}</b>
              <span className="block text-[12.5px] text-ink-700">
                {on
                  ? '이름·PIN으로 직원을 바꿔 기록합니다. 다 쓰면 꼭 [잠그기]를 눌러 주세요. 5분 동안 조작이 없으면 저절로 잠깁니다.'
                  : '켜면 잠금 화면이 열리고, 이름 → PIN으로 그 직원의 기록을 남길 수 있습니다.'}
              </span>
            </span>
            {on ? (
              <span className="flex gap-1.5">
                <Btn size="sm" onClick={() => {
                  update((d) => {
                    if (d.tablet) d.tablet.staffId = undefined
                  })
                  setOpen(false)
                }}>
                  잠그기
                </Btn>
                <Btn size="sm" variant="primary" onClick={stopTablet}>
                  모드 끝내기
                </Btn>
              </span>
            ) : (
              <Btn size="sm" variant="primary" onClick={startTablet}>
                공용 태블릿 모드 켜기
              </Btn>
            )}
          </div>

          <div className="rounded-xl border border-ink-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[13.5px] font-bold text-ink-800">내 공용 태블릿 PIN 만들기 · 바꾸기</b>
              <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-800">
                {me ? `${me.name} · ${me.pin ? 'PIN 있음' : 'PIN 없음'}` : '로그인 직원 없음'}
              </span>
            </div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-700">
              숫자 4~6자리. 다른 사람에게 알려 주지 마세요. 시연용 기본 PIN은 <b className="text-ink-700">1234</b>이고, 조리원1은
              「PIN 없음」 상태입니다(여기서 만들면 바로 쓸 수 있습니다).
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[12.5px] font-semibold text-ink-800">새 PIN</span>
                <input
                  value={pin1}
                  onChange={(e) => {
                    setPin1(e.target.value.replace(/\D/g, '').slice(0, 6))
                    setErr('')
                  }}
                  inputMode="numeric"
                  placeholder="4~6자리"
                  className="w-full rounded-lg border border-ink-200 px-2.5 py-1.5 text-[13px] tracking-[0.3em] outline-none focus:border-brand-400"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12.5px] font-semibold text-ink-800">한 번 더</span>
                <input
                  value={pin2}
                  onChange={(e) => {
                    setPin2(e.target.value.replace(/\D/g, '').slice(0, 6))
                    setErr('')
                  }}
                  inputMode="numeric"
                  placeholder="4~6자리"
                  className="w-full rounded-lg border border-ink-200 px-2.5 py-1.5 text-[13px] tracking-[0.3em] outline-none focus:border-brand-400"
                />
              </label>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className={cn('text-[12.5px]', err ? 'font-semibold text-danger-600' : 'text-ink-600')}>
                {err || 'PIN을 잊어버렸다면 여기서 새로 만들면 됩니다.'}
              </span>
              <Btn size="sm" variant="primary" onClick={savePin} disabled={!me}>
                PIN 저장
              </Btn>
            </div>
          </div>
        </div>
      </Modal>
    </>
  )
}

/* ───────── 잠금 화면 — 이름 → PIN ───────── */
export function TabletLock() {
  const { state, update, setFlash, today } = useStore()
  const [picked, setPicked] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const staff = state.staff.filter((s) => !s.locked)
  const sel = staff.find((s) => s.id === picked)

  const setPickStateReset = () => {
    setPicked(null)
    setPin('')
    setErr('')
  }

  const press = (n: string) => {
    setErr('')
    setPin((p) => (p.length >= 6 ? p : p + n))
  }
  const submit = () => {
    if (!sel) return
    if (!sel.pin) {
      setErr(`${sel.name}은(는) PIN이 없습니다. 내 휴대폰에서 공용 태블릿 PIN을 먼저 만들어 주세요.`)
      return
    }
    if (pin !== sel.pin) {
      setErr('PIN이 맞지 않습니다. 다시 눌러 주세요.')
      setPin('')
      return
    }
    update((d) => {
      d.tablet = { on: true, staffId: sel.id, unlockedAt: new Date().toISOString() }
      d.session = { userId: sel.id, at: new Date().toISOString(), phone: sel.phone }
    })
    setPickStateReset()
    setFlash(`${sel.name}(으)로 열었습니다. 5분 동안 조작이 없으면 저절로 잠깁니다.`)
  }

  return (
    <div data-tablet-lock className="fixed inset-0 z-[70] flex flex-col bg-ink-50">
      <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-ink-200 bg-white px-4">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-500 text-white">
          <Icon.grid className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <b className="block text-[13.5px] font-bold text-ink-900">{state.orgInfo?.name ?? '아름다운요양원'} 공용 태블릿</b>
          <span className="block text-[12px] text-ink-600">기록할 사람의 이름을 누르고 PIN을 넣으세요 · {today}</span>
        </div>
        <button
          onClick={() => {
            update((d) => {
              d.tablet = { on: false }
            })
          }}
          className="ml-auto rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-ink-700 hover:bg-ink-50"
        >
          태블릿 모드 끝내기
        </button>
      </div>

      <div className="mx-auto grid w-full max-w-[980px] flex-1 gap-4 overflow-y-auto p-4 md:grid-cols-[1fr_320px]">
        <div>
          <h2 className="text-[19px] font-extrabold tracking-tight text-ink-900">기록할 사람의 이름을 누르세요</h2>
          <p className="mt-1 text-[13px] text-ink-700">PIN이 없는 직원은 흐리게 「PIN 없음」으로 보입니다. PIN은 내 휴대폰에서 만듭니다.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {staff.map((s) => (
              <button
                key={s.id}
                data-staff-pin={s.id}
                onClick={() => {
                  setPicked(s.id)
                  setPin('')
                  setErr('')
                }}
                className={cn(
                  'rounded-xl border bg-white p-3 text-left transition hover:border-brand-300 hover:bg-brand-50/40',
                  picked === s.id ? 'border-brand-400 ring-2 ring-brand-100' : 'border-ink-200',
                  !s.pin && 'opacity-55',
                )}
              >
                <span className="block text-[14px] font-bold text-ink-900">{s.name}</span>
                <span className="mt-0.5 block truncate text-[12px] text-ink-700">{rolesTextOf(s)}</span>
                <span className={cn('mt-1.5 inline-block rounded px-1.5 py-[1px] text-[11px] font-bold', s.pin ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-700')}>
                  {s.pin ? 'PIN 있음' : 'PIN 없음'}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-ink-200 bg-white p-3">
          <div className="flex items-center justify-between">
            <b className="text-[13px] font-bold text-ink-800">{sel ? `${sel.name} · PIN` : '이름을 먼저 눌러 주세요'}</b>
            {sel ? (
              <button onClick={setPickStateReset} className="text-[12px] font-semibold text-ink-600 hover:text-ink-700">
                다른 사람 고르기
              </button>
            ) : null}
          </div>
          <div className="mt-2 flex justify-center gap-2">
            {[0, 1, 2, 3, 4, 5].slice(0, Math.max(4, pin.length)).map((i) => (
              <span key={i} className={cn('h-2.5 w-2.5 rounded-full', i < pin.length ? 'bg-brand-500' : 'bg-ink-200')} />
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
              <button
                key={n}
                data-pin-key={n}
                disabled={!sel}
                onClick={() => press(n)}
                className="num h-11 rounded-xl border border-ink-200 bg-white text-[17px] font-bold text-ink-800 transition hover:bg-ink-50 disabled:opacity-40"
              >
                {n}
              </button>
            ))}
            <button
              data-pin-key="clear"
              disabled={!sel}
              onClick={() => {
                setPin('')
                setErr('')
              }}
              className="h-11 rounded-xl border border-ink-200 bg-white text-[13px] font-bold text-ink-700 hover:bg-ink-50 disabled:opacity-40"
            >
              지우기
            </button>
            <button
              data-pin-key="0"
              disabled={!sel}
              onClick={() => press('0')}
              className="num h-11 rounded-xl border border-ink-200 bg-white text-[17px] font-bold text-ink-800 transition hover:bg-ink-50 disabled:opacity-40"
            >
              0
            </button>
            <button
              data-pin-key="back"
              disabled={!sel}
              onClick={() => setPin((p) => p.slice(0, -1))}
              className="h-11 rounded-xl border border-ink-200 bg-white text-[15px] font-bold text-ink-700 hover:bg-ink-50 disabled:opacity-40"
            >
              ⌫
            </button>
          </div>
          <Btn variant="primary" className="mt-2 w-full justify-center" onClick={submit} disabled={!sel || pin.length < 4}>
            <Icon.check className="h-4 w-4" /> PIN 확인 · 열기
          </Btn>
          <p className={cn('mt-1.5 min-h-[32px] text-[12.5px] leading-snug', err ? 'font-semibold text-danger-600' : 'text-ink-600')}>
            {err || (sel ? (sel.pin ? 'PIN을 넣고 [PIN 확인]을 누르세요.' : '이 직원은 아직 PIN이 없습니다.') : '이름을 누르면 숫자판이 열립니다.')}
          </p>
          <p className="mt-1 rounded-lg bg-ink-50 px-2 py-1.5 text-[11.5px] leading-relaxed text-ink-600">
            시연 안내 — 기본 PIN은 <b className="text-ink-800">1234</b>입니다. 조리원1은 PIN이 없어 열리지 않습니다.
          </p>
        </div>
      </div>
    </div>
  )
}

/* ───────── 열린 상태의 위 띠 — 남은 시간·사람 바꾸기·잠그기 ───────── */
export function TabletBand() {
  const { state, update } = useStore()
  const t = state.tablet
  const me = state.staff.find((s) => s.id === t?.staffId)
  const [left, setLeft] = useState(IDLE_MS)
  const last = useRef(Date.now())

  useEffect(() => {
    last.current = Date.now()
    setLeft(IDLE_MS)
  }, [t?.staffId, t?.unlockedAt])

  useEffect(() => {
    if (!t?.on || !t?.staffId) return
    const touch = () => {
      last.current = Date.now()
    }
    const evs: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'wheel']
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const timer = window.setInterval(() => {
      const rest = IDLE_MS - (Date.now() - last.current)
      setLeft(Math.max(0, rest))
      if (rest <= 0) {
        update((d) => {
          if (d.tablet) d.tablet.staffId = undefined
        })
      }
    }, 1000)
    return () => {
      evs.forEach((e) => window.removeEventListener(e, touch))
      window.clearInterval(timer)
    }
  }, [t?.on, t?.staffId, update])

  if (!t?.on || !t?.staffId) return null
  const mm = Math.floor(left / 60000)
  const ss = Math.floor((left % 60000) / 1000)

  return (
    <div data-tablet-band className="z-40 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-brand-200 bg-brand-50 px-3 py-1.5 text-[12.5px] text-brand-900 sm:px-4">
      <span className="flex items-center gap-1.5 font-bold">
        <Icon.grid className="h-3.5 w-3.5" /> 공용 태블릿
      </span>
      <span className="min-w-0 truncate">
        지금 입력: <b>{me?.name ?? '—'}</b> <span className="text-brand-700">{me ? rolesTextOf(me) : ''}</span> · 기록은 이 이름으로 저장됩니다
      </span>
      <span className="num ml-auto rounded-md bg-white px-1.5 py-[1px] font-bold text-brand-700">
        남은 시간 {pad2(mm)}:{pad2(ss)}
      </span>
      <button
        onClick={() => {
          update((d) => {
            if (d.tablet) d.tablet.staffId = undefined
          })
        }}
        className="rounded-md border border-brand-300 bg-white px-2 py-[3px] font-bold text-brand-700 hover:bg-brand-100"
      >
        사람 바꾸기
      </button>
      <button
        onClick={() => {
          update((d) => {
            if (d.tablet) d.tablet.staffId = undefined
          })
        }}
        className="rounded-md border border-brand-300 bg-brand-600 px-2 py-[3px] font-bold text-white hover:bg-brand-700"
      >
        잠그기
      </button>
    </div>
  )
}
