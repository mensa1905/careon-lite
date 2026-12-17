import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Btn, Icon } from './ui'
import { cn } from '../lib/cn'
import { addDays, daysInMonth, DOW_ALL, isoOf, pad, startOfWeek, todayISO } from '../lib/date'

/* ────────────────────────────────────────────────────────────
 * 기간 이동 줄 — 2번(요양급여)·3번(간호급여) 기록 화면 공통 (2026-12-10 사용자 지시)
 *
 *  · 화면마다 주차/날짜/월 이동 줄이 제각각(어떤 화면은 표 안, 어떤 화면은 오른쪽,
 *    어떤 화면은 카드 머리)에 있어 옮겨 다닐 때마다 자리를 찾아야 했다.
 *  · 그래서 2-1~2-8 · 3-1~3-8 모든 화면에서 **PageHead 바로 아래, 왼쪽** 같은 자리에
 *    같은 모양으로 둔다: [주간] ‹ 12.08 ~ 12.14 › [이번 주] + 화면별 배지.
 *  · 카드 안의 옛 이동 줄은 없애고, 표·카드에는 내용만 남긴다.
 * ──────────────────────────────────────────────────────────── */

export function PeriodBar({
  label,
  children,
  right,
  className,
}: {
  /** 무엇을 움직이는 줄인지 — '주간' · '월간' · '일자' */
  label: string
  children: ReactNode
  /** 오른쪽 끝에 붙일 것(합계·현원 등) */
  right?: ReactNode
  className?: string
}) {
  return (
    <div
      data-period-bar="1"
      className={cn(
        'mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-ink-200 bg-white px-3 py-2 shadow-[0_1px_0_rgba(16,17,20,0.03)]',
        className,
      )}
    >
      <span className="mp-soft shrink-0 rounded-md border border-[color:var(--m-200)] px-1.5 py-[1px] text-[11.5px] font-extrabold leading-4">{label}</span>
      {children}
      {right ? <div className="ml-auto flex flex-wrap items-center gap-1.5">{right}</div> : null}
    </div>
  )
}

/** ‹ 기간 › + [이번 주/오늘/이번 달] — 모든 화면이 같은 크기·간격을 쓴다 */
export function PeriodNav({
  text,
  onPrev,
  onNext,
  onCurrent,
  currentLabel,
  isCurrent,
  prevLabel,
  nextLabel,
  currentTitle,
  jump,
}: {
  text: string
  onPrev: () => void
  onNext: () => void
  onCurrent: () => void
  /** '이번 주' · '오늘' · '이번 달' */
  currentLabel: string
  /** 지금이 그 주/날/달인가 — 버튼을 초록 테두리로 표시 */
  isCurrent?: boolean
  prevLabel: string
  nextLabel: string
  currentTitle?: string
  /** 달력 바로가기 — 넘기지 않으면 예전과 똑같이 화살표만 (2026-12-14) */
  jump?: PeriodJumpSpec
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={onPrev}
        aria-label={prevLabel}
        className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
      >
        <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
      </button>
      <span className="num min-w-[128px] px-1 text-center text-[13px] font-bold text-ink-900">{text}</span>
      <button
        type="button"
        onClick={onNext}
        aria-label={nextLabel}
        className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
      >
        <Icon.chevron className="h-3.5 w-3.5" />
      </button>
      <Btn
        size="sm"
        title={currentTitle}
        className={cn('ml-1', isCurrent && 'border-brand-300 bg-brand-50 text-brand-700')}
        onClick={onCurrent}
      >
        {currentLabel}
      </Btn>
      {jump ? <PeriodJump {...jump} /> : null}
    </div>
  )
}

/* ────────────────────────────────────────────────────────────
 * 달력 바로가기 — 지난 기록(올해 1월·작년)을 1~2번 클릭으로 찾는다 (2026-12-14 사용자 지시)
 *
 *  · 사용자 원문: "1월 기록을 보고 싶으면 주 단위 또는 월 단위 좌우 이동바로 움직여야 하는 상황임.
 *    1월은 물론 작년 기록도 바로 찾아볼 수 있도록 달력 셀렉트 기능을 만들어야 할 것임"
 *  · mode='month' → 연도를 고르고 1~12월에서 바로 (2-6 · 3-2 · 3-3 · 3-4 · 3-5 · 3-6)
 *  · mode='week'  → 달력에서 아무 날이나 누르면 그 날이 속한 주로 (2-1~2-5 · 3-1)
 *  · mode='day'   → 달력에서 아무 날이나 누르면 그 날로 (2-7 · 2-8)
 *  · 기존 ‹ › 화살표와 [이번 주]·[오늘]·[이번 달]은 그대로 살리고 옆에 하나만 붙인다.
 *  · 좁은 화면(390px)에서도 화면 밖으로 나가지 않게 위치를 계산해 body에 직접 그린다.
 * ──────────────────────────────────────────────────────────── */

export type PeriodJumpMode = 'month' | 'week' | 'day'

export interface PeriodJumpSpec {
  mode: PeriodJumpMode
  /** 지금 보고 있는 기간 — month 는 'YYYY-MM', day·week 는 'YYYY-MM-DD' */
  value: string
  /** 고른 값 — month 는 'YYYY-MM', day·week 는 'YYYY-MM-DD' */
  onPick: (v: string) => void
}

const PANEL_W = 300

export function PeriodJump({ mode, value, onPick }: PeriodJumpSpec) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 8, top: 8 })

  const today = todayISO()
  const [vy, setVy] = useState(() => Number((value || today).slice(0, 4)))
  const [vm, setVm] = useState(() => Number((value || today).slice(5, 7)) || 1)

  const panelH = mode === 'month' ? 250 : 356

  /* 화면 안에 들어오도록 자리 계산 — 오른쪽·아래가 모자라면 안쪽으로 밀고 위로 뒤집는다 */
  const place = useCallback(
    (h: number) => {
      const b = btnRef.current
      if (!b) return
      const r = b.getBoundingClientRect()
      const w = Math.min(PANEL_W, window.innerWidth - 16)
      const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - w - 8))
      let top = r.bottom + 6
      if (top + h > window.innerHeight - 8) {
        const above = r.top - h - 6
        top = above >= 8 ? above : Math.max(8, window.innerHeight - h - 8)
      }
      setPos({ left, top })
    },
    [],
  )

  const toggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    const v = value || today
    setVy(Number(v.slice(0, 4)))
    setVm(Number(v.slice(5, 7)) || 1)
    place(panelH)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t) || btnRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onMove = () => place(panelH)
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, panelH, place])

  /* 연도 — 10년 보관 원칙에 맞춰 10년 전부터 내년까지, 지금 보는 해는 언제나 포함 */
  const thisYear = Number(today.slice(0, 4))
  const years = useMemo(() => {
    const lo = Math.min(thisYear - 10, vy)
    const hi = Math.max(thisYear + 1, vy)
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  }, [thisYear, vy])

  const shift = (n: number) => {
    const d = new Date(vy, vm - 1 + n, 1)
    setVy(d.getFullYear())
    setVm(d.getMonth() + 1)
  }

  const pick = (v: string) => {
    onPick(v)
    setOpen(false)
  }

  /* 날짜 칸 — 그 달 1일의 요일만큼 비우고 7칸씩 */
  const cells = useMemo(() => {
    const total = daysInMonth(vy, vm)
    const firstDow = new Date(vy, vm - 1, 1).getDay() // 0=일
    const out: (number | null)[] = Array.from({ length: firstDow }, () => null)
    for (let d = 1; d <= total; d++) out.push(d)
    while (out.length % 7 !== 0) out.push(null)
    return out
  }, [vy, vm])

  const selMonth = (value || '').slice(0, 7)
  const weekStart = mode === 'week' && value ? startOfWeek(value) : ''
  const weekEnd = weekStart ? addDays(weekStart, 6) : ''
  const jumpCurrent = mode === 'month' ? today.slice(0, 7) : today

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        title="달력에서 연·월·일을 골라 바로 이동"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-period-jump-btn={mode}
        className={cn(
          'ml-1 inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[12px] font-bold transition',
          open ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:bg-ink-50',
        )}
      >
        <Icon.calendar className="h-3.5 w-3.5" />
        달력
        <Icon.chevronDown className="h-3 w-3 opacity-60" />
      </button>

      {open
        ? createPortal(
            <div
              ref={panelRef}
              role="dialog"
              aria-label="기간 바로 고르기"
              data-period-jump="1"
              style={{ left: pos.left, top: pos.top, width: Math.min(PANEL_W, window.innerWidth - 16) }}
              className="animate-pop fixed z-[70] rounded-xl border border-ink-200 bg-white p-2 shadow-lift"
            >
              {/* 연 · 월 머리 */}
              <div className="mb-1.5 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shift(-1)}
                  aria-label="이전 달 보기"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
                >
                  <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
                </button>
                <select
                  value={vy}
                  onChange={(e) => setVy(Number(e.target.value))}
                  aria-label="연도"
                  className="num h-7 cursor-pointer rounded-lg border border-ink-200 bg-white px-1 text-[12.5px] font-bold text-ink-800"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}년
                    </option>
                  ))}
                </select>
                {mode === 'month' ? null : (
                  <select
                    value={vm}
                    onChange={(e) => setVm(Number(e.target.value))}
                    aria-label="월"
                    className="num h-7 cursor-pointer rounded-lg border border-ink-200 bg-white px-1 text-[12.5px] font-bold text-ink-800"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        {m}월
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => shift(1)}
                  aria-label="다음 달 보기"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
                >
                  <Icon.chevron className="h-3.5 w-3.5" />
                </button>
              </div>

              {mode === 'month' ? (
                /* 1~12월 — 연도만 바꾸고 달을 누르면 끝 (두 번 클릭) */
                <div className="grid grid-cols-4 gap-1">
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                    const key = `${vy}-${pad(m)}`
                    const selected = key === selMonth
                    const isThis = key === today.slice(0, 7)
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => pick(key)}
                        data-jump-month={key}
                        className={cn(
                          'num h-9 rounded-lg border text-[12.5px] font-bold transition',
                          selected
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : isThis
                              ? 'border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-100'
                              : 'border-ink-200 bg-white text-ink-800 hover:bg-ink-50',
                        )}
                      >
                        {m}월
                      </button>
                    )
                  })}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-7 gap-0.5 pb-0.5">
                    {DOW_ALL.map((d, i) => (
                      <span
                        key={d}
                        className={cn(
                          'text-center text-[11px] font-bold',
                          i === 0 ? 'text-danger-600' : i === 6 ? 'text-accent-700' : 'text-ink-600',
                        )}
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-0.5">
                    {cells.map((d, i) => {
                      if (d === null) return <span key={`e${i}`} />
                      const iso = isoOf(vy, vm, d)
                      const dow = new Date(vy, vm - 1, d).getDay()
                      const selected = mode === 'day' ? iso === value : false
                      const inWeek = mode === 'week' && !!weekStart && iso >= weekStart && iso <= weekEnd
                      const isToday = iso === today
                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => pick(iso)}
                          data-jump-day={iso}
                          aria-label={`${iso} ${mode === 'week' ? '그 주' : ''}로 이동`}
                          className={cn(
                            'num grid h-8 place-items-center rounded-lg text-[12.5px] font-semibold transition',
                            dow === 0 ? 'text-danger-600' : dow === 6 ? 'text-accent-700' : 'text-ink-800',
                            inWeek ? 'bg-brand-50' : 'hover:bg-brand-50',
                            selected ? 'bg-brand-600 text-white hover:bg-brand-600' : '',
                            isToday && !selected ? 'ring-1 ring-brand-400' : '',
                            inWeek && !selected && isToday ? 'ring-1 ring-brand-400' : '',
                          )}
                        >
                          {d}
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1 border-t border-ink-100 pt-1.5">
                    <span className="text-[11px] leading-tight text-ink-600">
                      {mode === 'week' ? '날짜를 누르면 그 주로 바로 갑니다' : '날짜를 누르면 그 날로 바로 갑니다'}
                    </span>
                    <button
                      type="button"
                      onClick={() => pick(jumpCurrent)}
                      className="ml-auto shrink-0 rounded-lg border border-ink-200 bg-white px-2 py-[3px] text-[11.5px] font-bold text-ink-700 transition hover:bg-ink-50"
                    >
                      {mode === 'week' ? '이번 주' : '오늘'}
                    </button>
                  </div>
                </>
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
