import type { ReactNode } from 'react'
import { Btn, Icon } from './ui'
import { cn } from '../lib/cn'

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
      <span className="shrink-0 rounded-md bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-extrabold leading-4 text-ink-700">{label}</span>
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
}) {
  return (
    <div className="flex items-center gap-1">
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
    </div>
  )
}
