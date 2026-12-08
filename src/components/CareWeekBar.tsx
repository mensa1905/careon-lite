import type { ReactNode } from 'react'
import { addDays, DOW, dowIdx, startOfWeek, todayISO } from '../lib/date'
import { Btn, Icon } from './ui'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 2-2 ~ 2-5 원본 기록지 공통 주간 이동 줄
 *  · 이전 주 / 다음 주 / 이번 주 + 지금 보고 있는 주의 날짜 범위
 *  · 수급자·기관 배지와 화면별 요약(제공 일수 등)은 children으로 붙인다.
 * ──────────────────────────────────────────────────────────── */
export function WeekBar({
  days,
  weekStart,
  onChange,
  children,
  right,
}: {
  days: string[]
  weekStart: string
  onChange: (next: string) => void
  children?: ReactNode
  right?: ReactNode
}) {
  const isThisWeek = weekStart === startOfWeek(todayISO())
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-ink-100 px-3 py-2.5 sm:px-4">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(addDays(weekStart, -7))}
          aria-label="이전 주"
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
        >
          <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
        </button>
        <span className="num px-1 text-[13px] font-bold text-ink-900">
          {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
        </span>
        <button
          type="button"
          onClick={() => onChange(addDays(weekStart, 7))}
          aria-label="다음 주"
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
        >
          <Icon.chevron className="h-3.5 w-3.5" />
        </button>
        <Btn size="sm" className={cn('ml-1', isThisWeek && 'border-brand-300 text-brand-700')} onClick={() => onChange(startOfWeek(todayISO()))}>
          이번 주
        </Btn>
      </div>
      {children}
      {right ? <div className="ml-auto flex flex-wrap items-center gap-1.5">{right}</div> : null}
    </div>
  )
}

/** 요일 머리줄 — 표에서 쓰는 날짜 칸 (요일 + 월.일 + 오늘 표시) */
export function DayHead({ date, today }: { date: string; today: string }) {
  const isToday = date === today
  const weekend = dowIdx(date) === 0 || dowIdx(date) === 6
  return (
    <div className={cn('text-center leading-tight', isToday && 'text-brand-700')}>
      <div className={cn('text-[12.5px] font-bold', !isToday && weekend ? 'text-ink-700' : !isToday ? 'text-ink-700' : '')}>
        {DOW[dowIdx(date)]}
      </div>
      <div className={cn('num text-[11px]', isToday ? 'text-brand-600' : 'text-ink-600')}>
        {date.slice(5).replace('-', '.')}
        {isToday ? <span className="ml-[2px] text-[8px] font-bold">오늘</span> : null}
      </div>
    </div>
  )
}
