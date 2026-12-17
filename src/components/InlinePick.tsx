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
 *
 * 2026-12-08 시인성 강화 — 50대 후반~70대 직원·어르신이 한눈에 보도록
 *  · 미선택: 흐린 연회색(ink-200) 1px → 진한 슬레이트(#64748b) 1.5px, 글씨도 진하게
 *  · 선택  : 테두리·바탕·글씨 대비를 한 단계 더 올린다(제공=초록, 미제공=빨강, 미기록=회색)
 *
 * 2026-12-09 복수 선택(`multiple`) — 식사 종류처럼 한 끼에 둘 이상(일반식+보충식)을 함께 고른다.
 *  버튼 하나를 누르면 그 값만 켜고 끄고, 생김새·2열 배치는 단일 선택과 똑같이 둔다.
 * ──────────────────────────────────────────────────────────── */
export function InlinePick({
  options,
  value,
  onPick,
  ariaLabel,
  className,
  tap,
  cols = 1,
  dense = false,
  multiple = false,
  grid = false,
}: {
  options: InlineOpt[]
  value: string
  onPick: (v: string) => void
  ariaLabel?: string
  className?: string
  /** 누르기 전에 골라 두는 동작(조회 모드 → 수정 모드 전환 등) */
  tap?: () => void
  /** 2면 버튼을 양쪽 두 열로 반듯하게 놓는다(식사 종류·섭취량) — 칸 폭을 꽉 채운다 */
  cols?: 1 | 2
  /** 글자를 한 단계 줄이고 좌우 여백을 좁혀 좁은 칸에서도 두 열이 들어오게 */
  dense?: boolean
  /** 2026-12-09 식사 종류처럼 여러 개를 함께 고를 수 있는 칸.
   *  저장 값은 예전 단일 선택과 똑같이 문자열 하나 — 여러 개면 `일반식, 보충식`처럼 쉼표로 잇는다. */
  multiple?: boolean
  /** 2026-12-17 2-5 목욕 전·후 상태 — 두 열 균등 그리드로 일렬 정렬.
   *  버튼 폭·높이가 칸마다 똑같고, 홀수 개면 마지막 하나가 두 칸을 다 쓴다(index.css .bath-grid). */
  grid?: boolean
}) {
  const gid = useId()
  /* multiple — 「1 일반식」처럼 한 값만 있던 예전 저장본도 그대로 읽힌다 */
  const picked = multiple ? value.split(',').map((s) => s.trim()).filter(Boolean) : []
  return (
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={ariaLabel}
      aria-multiselectable={multiple || undefined}
      data-pickgrp={gid}
      data-multi={multiple || undefined}
      data-cols={cols}
      className={cn(
        'items-stretch gap-[3px]',
        grid
          ? 'bath-grid'
          : cols === 2
            ? 'grid grid-cols-2 justify-items-stretch'
            : 'flex flex-wrap justify-center',
        className,
      )}
    >
      {options.map((o, oi) => {
        const on = multiple ? picked.includes(o.value) : o.value === value
        const bad = o.tone === 'off'
        const clear = o.tone === 'clear'
        return (
          <button
            key={o.value || '_none'}
            type="button"
            role={multiple ? undefined : 'radio'}
            aria-checked={multiple ? undefined : on}
            aria-pressed={multiple ? on : undefined}
            data-pickv={o.value}
            data-span={grid && options.length % 2 === 1 && oi === options.length - 1 ? '2' : undefined}
            title={o.hint}
            aria-label={ariaLabel ? `${ariaLabel} ${o.label}` : o.label}
            onClick={() => {
              tap?.()
              if (multiple) {
                /* 여러 개 — 누른 것만 켜고 끈다. 값은 options 순서대로 정렬해 잇는다 */
                const next = on ? picked.filter((v) => v !== o.value) : [...picked, o.value]
                const ordered = options
                  .map((x) => x.value)
                  .filter((v) => next.includes(v))
                  .concat(next.filter((v) => !options.some((x) => x.value === v)))
                onPick(ordered.join(', '))
              } else {
                /* 고른 것을 한 번 더 누르면 비운다 — 잘못 찍었을 때 한 번에 되돌린다 */
                onPick(on && !clear ? '' : o.value)
              }
            }}
            className={cn(
              'inline-flex min-h-[30px] min-w-[30px] select-none items-center justify-center rounded-[7px] border-2 px-[5px] text-[11.5px] font-bold leading-none transition active:scale-[.96] sm:min-h-[27px]',
              cols === 2 && 'w-full min-w-0 px-[2px]',
              dense && 'px-[2px] text-[11px]',
              on
                ? bad
                  ? 'border-danger-600 bg-danger-100 text-danger-800 shadow-[inset_0_0_0_1px_rgba(225,29,49,.45)]'
                  : clear
                    ? 'border-slate-700 bg-slate-100 text-ink-900 shadow-[inset_0_0_0_1px_rgba(51,65,85,.22)]'
                    : 'border-brand-700 bg-brand-100 text-brand-900 shadow-[inset_0_0_0_1px_rgba(2,115,52,.45)]'
                : cn(
                    'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
                    clear && 'border-dashed',
                    bad && 'hover:border-danger-500 hover:bg-danger-100 hover:text-danger-800',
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
      className="grid h-[30px] w-[24px] shrink-0 place-items-center rounded-[6px] border-2 border-slate-500 bg-white text-[13px] font-bold leading-none text-ink-900 transition active:scale-[.94] hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800 sm:h-[28px] sm:w-[22px]"
    >
      {dir}
    </button>
  )
}
