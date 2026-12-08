import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 2-2 ~ 2-5 원본 기록지의 칸 안 버튼
 *  · InlinePick(2-1)과 같은 방식으로, 조회 모드에서 칸을 그냥 누르면
 *    수정 모드로 바뀌면서 그 값이 찍히도록 data-pickgrp/data-pickv를 붙인다.
 *    (EditGate의 조회 모드 탭 처리가 이 두 속성을 찾아 같은 버튼을 대신 눌러 준다)
 * ──────────────────────────────────────────────────────────── */

export type MiniOpt = { value: string; label: string; tone?: 'off' | 'clear' }

/* 2026-12-08 시인성 강화 — 24시간 표의 네모·동그라미 칸도 진한 윤곽으로 */

/** 여러 값 중 하나를 찍는 아주 작은 버튼 — 24시간 표의 소변·대변·교환 칸 */
export function MiniPick({
  options,
  value,
  onPick,
  ariaLabel,
  className,
}: {
  options: MiniOpt[]
  value: string
  onPick: (v: string) => void
  ariaLabel?: string
  className?: string
}) {
  const gid = useId()
  return (
    <div role="radiogroup" aria-label={ariaLabel} data-pickgrp={gid} className={cn('flex items-center justify-center gap-[1px]', className)}>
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
            aria-label={ariaLabel ? `${ariaLabel} ${o.label}` : o.label}
            onClick={() => onPick(on && !clear ? '' : o.value)}
            className={cn(
              'grid h-[22px] min-w-[20px] select-none place-items-center rounded-[4px] border-2 px-[2px] text-[11.5px] font-bold leading-none transition active:scale-[.95]',
              on
                ? bad
                  ? 'border-danger-600 bg-danger-100 text-danger-800'
                  : clear
                    ? 'border-slate-700 bg-slate-100 text-ink-900'
                    : 'border-brand-700 bg-brand-100 text-brand-900'
                : cn(
                    'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
                    bad && 'hover:border-danger-500 hover:text-danger-800',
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

/** 한 가지 표시만 켜고 끄는 칸 (식사종류·교환처럼 ✓ 하나) */
export function TickCell({
  on,
  onToggle,
  ariaLabel,
  mark = '✓',
  empty = '□',
  className,
}: {
  on: boolean
  onToggle: () => void
  ariaLabel?: string
  mark?: string
  empty?: string
  className?: string
}) {
  const gid = useId()
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={ariaLabel}
      data-pickgrp={gid}
      data-pickv={on ? '' : mark}
      onClick={onToggle}
      className={cn(
        'grid h-[26px] w-full min-w-[28px] select-none place-items-center rounded-[5px] border-2 text-[14px] font-extrabold leading-none transition active:scale-[.96]',
        on
          ? 'border-brand-700 bg-brand-100 text-brand-900'
          : 'border-slate-500 bg-white text-ink-700 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
        className,
      )}
    >
      {on ? mark : empty}
    </button>
  )
}

/* ────────────────────────────────────────────────────────────
 * 배설관찰기록의 「시간(분)」 칸
 *  · 네모 칸에 직접 숫자를 치거나(00~60),
 *  · 칸을 누르면 00~60을 한 번에 고르는 작은 판이 뜬다(데스크톱·모바일 공통).
 *  · 칸을 벗어날 때 5 → 05로 두 자리로 맞추고 60을 넘으면 60으로 당긴다.
 * ──────────────────────────────────────────────────────────── */
export function MinuteBox({
  value,
  onChange,
  disabled,
  label,
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  label?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ left: 0, top: 0 })
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (popRef.current?.contains(t) || inputRef.current?.contains(t)) return
      setOpen(false)
    }
    const close = () => setOpen(false)
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  const openPicker = () => {
    if (disabled) return
    const r = inputRef.current?.getBoundingClientRect()
    if (!r) return
    const w = 176
    const h = 168
    const left = Math.max(6, Math.min(r.left - 24, window.innerWidth - w - 6))
    const top = r.bottom + h + 10 > window.innerHeight ? Math.max(6, r.top - h - 4) : r.bottom + 4
    setPos({ left, top })
    setOpen(true)
  }

  const commit = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 2)
    onChange(digits)
  }

  const tidy = () => {
    const n = Number(value || '')
    if (!value) return
    if (Number.isNaN(n)) {
      onChange('')
      return
    }
    const clamped = Math.max(0, Math.min(60, n))
    onChange(String(clamped).padStart(2, '0'))
  }

  return (
    <>
      <input
        ref={inputRef}
        value={value}
        readOnly={disabled}
        disabled={disabled}
        inputMode="numeric"
        autoComplete="off"
        aria-label={label ? `${label} 분` : '분'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        placeholder="--"
        onFocus={openPicker}
        onClick={openPicker}
        onChange={(e) => commit(e.target.value)}
        onBlur={tidy}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            openPicker()
          }
          if (e.key === 'Escape') setOpen(false)
        }}
        className={cn(
          'num h-[24px] w-[30px] rounded-[4px] border bg-white text-center text-[12px] font-bold leading-none text-ink-800 focus:border-brand-400 focus:outline-none',
          value ? 'border-brand-500' : 'border-slate-400',
          disabled && 'border-transparent bg-transparent text-ink-700',
        )}
      />
      {open
        ? createPortal(
            <div
              ref={popRef}
              id={listId}
              role="listbox"
              aria-label="분 선택 (00~60)"
              style={{ left: pos.left, top: pos.top, width: 176 }}
              className="fixed z-[90] rounded-xl border border-ink-200 bg-white p-1.5 shadow-lift"
            >
              <div className="mb-1 flex items-center justify-between px-0.5 text-[11px] font-bold text-ink-600">
                <span>분 선택 (00~60)</span>
                <button
                  type="button"
                  onClick={() => {
                    onChange('')
                    setOpen(false)
                  }}
                  className="rounded px-1 py-[1px] text-[11px] font-bold text-ink-600 hover:bg-ink-50 hover:text-danger-600"
                >
                  지우기
                </button>
              </div>
              <div className="grid max-h-[136px] grid-cols-6 gap-[3px] overflow-y-auto">
                {Array.from({ length: 61 }, (_, i) => String(i).padStart(2, '0')).map((m) => {
                  const on = (value || '') === m
                  return (
                    <button
                      key={m}
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() => {
                        onChange(m)
                        setOpen(false)
                      }}
                      className={cn(
                        'num grid h-[20px] place-items-center rounded-[4px] border text-[11.5px] font-bold leading-none transition',
                        on
                          ? 'border-brand-500 bg-brand-50 text-brand-800'
                          : 'border-ink-100 bg-white text-ink-700 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700',
                      )}
                    >
                      {m}
                    </button>
                  )
                })}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** 기록지 칸 안 기본 입력칸 — 조회 모드에서는 테두리 없이 값만 보인다 */
export const sheetInput =
  'w-full rounded-[5px] border border-ink-200 bg-white px-1.5 text-[12px] text-ink-800 placeholder:text-ink-400 read-only:border-transparent read-only:bg-transparent focus:border-brand-400 focus:outline-none'
