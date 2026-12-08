import type { EvalStatus, Verdict } from '../lib/evalStatus'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 평가 서류 상태 배지 — 10-11·10-10·상단 배지가 같은 계산값을 쓴다.
 *  완료(초록) · 진행(파랑) · 주의(노랑) · 부족(빨강) · 현장확인(슬레이트)
 * ──────────────────────────────────────────────────────────── */

export const STATUS_LABEL: Record<Verdict, string> = {
  충족: '완료',
  '진행 중': '진행',
  주의: '주의',
  부족: '부족',
  '현장 확인': '현장확인',
}

export const STATUS_STYLE: Record<Verdict, string> = {
  충족: 'border-brand-200 bg-brand-50 text-brand-700',
  '진행 중': 'border-accent-200 bg-accent-50 text-accent-700',
  주의: 'border-warn-200 bg-warn-50 text-warn-800',
  부족: 'border-danger-200 bg-danger-50 text-danger-600',
  '현장 확인': 'border-slate-300 bg-slate-100 text-slate-600',
}

/** 같은 색의 작은 점 — 40지표 칩에 쓴다 */
export const STATUS_DOT: Record<Verdict, string> = {
  충족: 'bg-brand-500',
  '진행 중': 'bg-accent-500',
  주의: 'bg-warn-500',
  부족: 'bg-danger-500',
  '현장 확인': 'bg-slate-400',
}

export const STATUS_HEX: Record<Verdict, string> = {
  충족: '#03c75a',
  '진행 중': '#3b74f7',
  주의: '#ffab24',
  부족: '#e5484d',
  '현장 확인': '#7c8b9a',
}

export function EvalBadge({
  status,
  size = 'md',
  label,
  className,
}: {
  status: EvalStatus
  size?: 'sm' | 'md'
  label?: boolean
  className?: string
}) {
  const text = STATUS_LABEL[status.verdict]
  const count = status.count && (status.verdict === '부족' || status.verdict === '주의') ? ` ${status.count}` : ''
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-bold',
        size === 'sm' ? 'px-1.5 py-[1px] text-[11px]' : 'px-2 py-[2px] text-[12px]',
        STATUS_STYLE[status.verdict],
        className,
      )}
      title={`${text}${count} — ${status.note}`}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[status.verdict])} />
      {label === false ? count.trim() || text : `${text}${count}`}
    </span>
  )
}
