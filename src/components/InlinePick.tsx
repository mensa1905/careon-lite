import { useId } from 'react'
import { cn } from '../lib/cn'

export type InlineOpt = {
  value: string
  label: string
  /** off: 미제공처럼 붉게 구분 · clear: 미기록/없음(비우기) */
  tone?: 'off' | 'clear'
  /** 버튼 글자를 줄였을 때 전체 이름을 마우스에 보여 준다 */
  hint?: string
}

/* ────────────────────────────────────────────────────────────
 * 주간 표 칸 안에 바로 넣는 콤팩트 선택 버튼
 * 위쪽에 따로 두던 '하루 기록 찍기' 판을 없애고, 일지를 보는 그 칸에서
 * 한 번 눌러 값을 찍는다. 칸 폭(≈148px)에서도 세 개가 한 줄에 들어가도록
 * 글자를 10.5px, 높이를 28px로 잡았다(손가락으로 누르기 좋은 최소 높이).
 * ──────────────────────────────────────────────────────────── */
export function InlinePick({
  options,
  value,
  onPick,
  ariaLabel,
  className,
  tap,
}: {
  options: InlineOpt[]
  value: string
  onPick: (v: string) => void
  ariaLabel?: string
  className?: string
  /** 누르기 전에 골라 두는 동작(조회 모드 → 수정 모드 전환 등) */
  tap?: () => void
}) {
  const gid = useId()
  return (
    <div role="radiogroup" aria-label={ariaLabel} data-pickgrp={gid} className={cn('flex flex-wrap items-stretch justify-center gap-[3px]', className)}>
      {options.map((o) => {
        const on = o.value === value
        const bad = o.tone === 'off'
        const clear = o.tone === 'clear'
        return (
          <button
            key={o.value || '_none'}
            type="button"
            role="radio"
            aria-checked={on}
            data-pickv={o.value}
            title={o.hint}
            aria-label={ariaLabel ? `${ariaLabel} ${o.label}` : o.label}
            onClick={() => {
              tap?.()
              /* 고른 것을 한 번 더 누르면 비운다 — 잘못 찍었을 때 한 번에 되돌린다 */
              onPick(on && !clear ? '' : o.value)
            }}
            className={cn(
              'inline-flex min-h-[30px] min-w-[30px] select-none items-center justify-center rounded-[7px] border px-[5px] text-[11.5px] font-bold leading-none transition active:scale-[.96] sm:min-h-[27px]',
              on
                ? bad
                  ? 'border-danger-500 bg-danger-50 text-danger-700 shadow-[inset_0_0_0_1px_rgba(225,29,49,.3)]'
                  : clear
                    ? 'border-ink-300 bg-white text-ink-800'
                    : 'border-brand-500 bg-brand-50 text-brand-800 shadow-[inset_0_0_0_1px_rgba(3,199,90,.35)]'
                : cn(
                    'border-ink-200 bg-white text-ink-700 hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-700',
                    clear && 'border-dashed text-ink-600',
                    bad && 'hover:border-danger-300 hover:bg-danger-50/60 hover:text-danger-600',
                  ),
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** 숫자 칸의 − / + 스테퍼 버튼(표 칸 안용) */
export function StepBtn({ dir, onClick, label }: { dir: '-' | '+'; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid h-[30px] w-[24px] shrink-0 place-items-center rounded-[6px] border border-ink-200 bg-white text-[13px] font-bold leading-none text-ink-800 transition active:scale-[.94] hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700 sm:h-[28px] sm:w-[22px]"
    >
      {dir}
    </button>
  )
}
