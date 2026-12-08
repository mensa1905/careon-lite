import { useEffect, useId, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/cn'
import { useBackClose } from '../lib/historyNav'

/* ───────────── 아이콘 ───────────── */
type IconProps = { className?: string }
const S = ({ children, className }: { children: ReactNode; className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.65"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={cn('h-4 w-4', className)}
    aria-hidden="true"
  >
    {children}
  </svg>
)

export const Icon = {
  chevron: (p: IconProps) => (
    <S {...p}>
      <path d="m9 18 5-6-6-6" />
    </S>
  ),
  chevronDown: (p: IconProps) => (
    <S {...p}>
      <path d="m6 9 6 6 5-6" />
    </S>
  ),
  close: (p: IconProps) => (
    <S {...p}>
      <path d="M18 6 6 18M6 6l12 12" />
    </S>
  ),
  check: (p: IconProps) => (
    <S {...p}>
      <path d="m20 5-11 11-5-5" />
    </S>
  ),
  save: (p: IconProps) => (
    <S {...p}>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
      <path d="M17 21v-8H7v8M7 3v5h8" />
    </S>
  ),
  pen: (p: IconProps) => (
    <S {...p}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </S>
  ),
  download: (p: IconProps) => (
    <S {...p}>
      <path d="M12 3v11M7.5 10 12 14.5 16.5 10" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </S>
  ),
  print: (p: IconProps) => (
    <S {...p}>
      <path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 14h12v8H6z" />
    </S>
  ),
  reset: (p: IconProps) => (
    <S {...p}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </S>
  ),
  grid: (p: IconProps) => (
    <S {...p}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </S>
  ),
  search: (p: IconProps) => (
    <S {...p}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </S>
  ),
  sparkle: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn('h-4 w-4', p.className)} aria-hidden="true">
      <path d="M12 2.5l1.6 4.9a3 3 0 0 0 1.9 1.9l4.9 1.5-4.9 1.6a3 3 0 0 0-1.9 1.9L12 19.3l-1.5-4.9a3 3 0 0 0-1.8-1.9L3.6 10.9l4.8-1.6a3 3 0 0 0 1.8-1.9L12 2.5Z" />
      <path d="M19.5 15.5l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1Z" opacity=".65" />
    </svg>
  ),
  doc: (p: IconProps) => (
    <S {...p}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 13h8M8 17h5" />
    </S>
  ),
  user: (p: IconProps) => (
    <S {...p}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.5-6 7-6s8 2 8 6" />
    </S>
  ),
  camera: (p: IconProps) => (
    <S {...p}>
      <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2l1.2-1.7A1 1 0 0 1 8.5 5h7a1 1 0 0 1 .8.4L17.5 7h2A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5Z" />
      <circle cx="12" cy="13" r="3.2" />
    </S>
  ),
  plus: (p: IconProps) => (
    <S {...p}>
      <path d="M12 5v14M5 12h14" />
    </S>
  ),
  copy: (p: IconProps) => (
    <S {...p}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </S>
  ),
  history: (p: IconProps) => (
    <S {...p}>
      <path d="M3 12a9 9 0 1 0 8-9 9 9 0 0 0-7 3.3" />
      <path d="M3 4v5h5M12 8v5l3 2" />
    </S>
  ),
  alert: (p: IconProps) => (
    <S {...p}>
      <path d="M12 9v4M12 17h.01" />
      <path d="M10.3 3.6 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0Z" />
    </S>
  ),
  menu: (p: IconProps) => (
    <S {...p}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </S>
  ),
  home: (p: IconProps) => (
    <S {...p}>
      <path d="m3 10.5 8-7.5 9 7.5" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M10 20v-5.5h4V20" />
    </S>
  ),
  monitor: (p: IconProps) => (
    <S {...p}>
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M8.5 21h7M12 17v4" />
    </S>
  ),
  bell: (p: IconProps) => (
    <S {...p}>
      <path d="M18 8a6 6 0 1 0-12 0c0 5-2 5-2 6h16s-2-1-2-6" />
      <path d="M10.3 20a2 2 0 0 0 3.4 0" />
    </S>
  ),
  clock: (p: IconProps) => (
    <S {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </S>
  ),
}

/* ───────────── 버튼 ───────────── */
type BtnProps = {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'accent' | 'ghost' | 'soft' | 'ai' | 'danger'
  size?: 'sm' | 'xs' | 'md'
  disabled?: boolean
  className?: string
  title?: string
  type?: 'button' | 'submit'
}
export function Btn({ children, onClick, variant = 'ghost', size = 'md', disabled, className, title, type = 'button' }: BtnProps) {
  const v =
    variant === 'primary'
      ? 'btn-primary'
      : variant === 'accent'
        ? 'btn-accent'
        : variant === 'soft'
          ? 'btn-soft'
          : variant === 'ai'
            ? 'btn-ai'
            : variant === 'danger'
              ? 'btn-danger'
              : 'btn-ghost'
  const s = size === 'sm' ? 'px-3 py-1.5 text-[13px]' : size === 'xs' ? 'btn-xs' : ''
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick} className={cn(v, s, className)}>
      {children}
    </button>
  )
}

/* ───────────── 카드 ───────────── */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('card', className)}>{children}</div>
}

export function CardHead({
  title,
  sub,
  right,
  icon,
}: {
  title: ReactNode
  sub?: ReactNode
  right?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="card-head">
      <div className="flex min-w-0 items-center gap-2.5">
        {icon ? <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">{icon}</div> : null}
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[14.5px] font-bold text-ink-900">
            <span className="whitespace-nowrap">{title}</span>
            {sub ? <span className="text-[13px] font-medium leading-relaxed text-ink-600">{sub}</span> : null}
          </div>
        </div>
      </div>
      {right ? <div className="flex flex-wrap items-center gap-1.5">{right}</div> : null}
    </div>
  )
}

/* ───────────── 필드 ───────────── */
export function Field({
  label,
  children,
  required,
  hint,
  className,
  right,
  labelClassName,
}: {
  label?: ReactNode
  children: ReactNode
  required?: boolean
  hint?: ReactNode
  className?: string
  right?: ReactNode
  /** 라벨 글자 크기 — 가입·로그인처럼 어르신이 직접 쓰는 화면은 크게 */
  labelClassName?: string
}) {
  return (
    <div className={className}>
      {label ? (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className={cn('text-[13.5px] font-semibold text-ink-700', labelClassName)}>
            {label}
            {required ? <span className="ml-0.5 text-danger-500">*</span> : null}
          </span>
          {right}
        </div>
      ) : null}
      {children}
      {hint ? <div className="mt-1 text-[12.5px] leading-relaxed text-ink-600">{hint}</div> : null}
    </div>
  )
}

export function Inp({
  value,
  onChange,
  placeholder,
  className,
  type = 'text',
  disabled,
  maxLength,
  onEnter,
  ariaLabel,
  inputMode,
  autoComplete,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  type?: string
  disabled?: boolean
  maxLength?: number
  /** Enter 키로 다음 동작(로그인 등)을 바로 실행한다 */
  onEnter?: () => void
  /** 화면에 보이는 라벨이 따로 없는 칸의 이름(접근성·화면 검사용) */
  ariaLabel?: string
  /** 휴대폰 번호처럼 숫자 자리에서 숫자 키패드를 띄운다 */
  inputMode?: 'text' | 'numeric' | 'tel' | 'email'
  autoComplete?: string
}) {
  return (
    <input
      type={type}
      value={value}
      disabled={disabled}
      maxLength={maxLength}
      aria-label={ariaLabel}
      placeholder={placeholder}
      inputMode={inputMode}
      autoComplete={autoComplete}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter) onEnter()
      }}
      className={cn('field', disabled && 'bg-ink-50 text-ink-700', className)}
    />
  )
}

/**
 * 비밀번호 칸 — 오른쪽 [보기]/[가리기] 단추로 적은 글자를 그대로 확인한다.
 * 50~70대는 점(••••)만 보이면 오타를 찾기 어려워, 누르면 보이게 된다.
 * 글자 크기는 화면에서 className으로 키운다.
 */
export function PwInp({
  value,
  onChange,
  placeholder,
  className,
  ariaLabel,
  onEnter,
  autoComplete,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  ariaLabel?: string
  onEnter?: () => void
  autoComplete?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        aria-label={ariaLabel}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) onEnter()
        }}
        className={cn('field pr-[52px]', className)}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-pressed={show}
        aria-label={show ? '비밀번호 가리기' : '비밀번호 보기'}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[13px] font-bold text-ink-700 hover:bg-ink-100 hover:text-ink-800"
      >
        {show ? '가리기' : '보기'}
      </button>
    </div>
  )
}

export function CellInp({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <input
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn('field-cell', className)}
    />
  )
}

export function Area({
  value,
  onChange,
  placeholder,
  rows = 4,
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
  className?: string
}) {
  return (
    <textarea
      value={value}
      rows={rows}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn('field resize-y', className)}
    />
  )
}

export function Sel({
  value,
  onChange,
  options,
  className,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  className?: string
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={cn('field cursor-pointer pr-8', className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

/* ───────────── 배지 ───────────── */
export type Tone = 'gray' | 'brand' | 'blue' | 'violet' | 'warn' | 'danger'
export function Badge({ children, tone = 'gray', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  const map: Record<Tone, string> = {
    gray: 'border-ink-200 bg-ink-100 text-ink-800',
    brand: 'border-brand-200 bg-brand-50 text-brand-700',
    blue: 'border-ink-200 bg-white text-ink-700',
    violet: 'border-brand-200 bg-brand-50 text-brand-700',
    warn: 'border-warn-200 bg-warn-50 text-warn-800',
    danger: 'border-danger-200 bg-danger-50 text-danger-700',
  }
  return <span className={cn('chip', map[tone], className)}>{children}</span>
}

export function Dot({ tone = 'brand' }: { tone?: Tone }) {
  const map: Record<Tone, string> = {
    gray: 'bg-ink-300',
    brand: 'bg-brand-500',
    blue: 'bg-accent-500',
    violet: 'bg-violet-500',
    warn: 'bg-warn-500',
    danger: 'bg-danger-500',
  }
  return <span className={cn('inline-block h-1.5 w-1.5 rounded-full', map[tone])} />
}

/* ───────────── 선택 칩 ───────────── */
export function Choice({
  options,
  value,
  onChange,
  size = 'md',
}: {
  options: { value: string; label: string }[]
  value: string
  onChange: (v: string) => void
  size?: 'sm' | 'md'
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cn(
              'rounded-lg border font-semibold transition',
              size === 'sm' ? 'px-2.5 py-1 text-[13px]' : 'px-3 py-1.5 text-[13.5px]',
              on
                ? 'border-brand-500 bg-brand-50 text-brand-700 shadow-[inset_0_0_0_1px_rgba(5,148,112,0.25)]'
                : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:text-ink-700',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function MultiChips({
  options,
  values,
  onToggle,
  size = 'md',
}: {
  options: string[]
  values: string[]
  onToggle: (v: string) => void
  size?: 'sm' | 'md'
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = values.includes(o)
        return (
          <button
            key={o}
            type="button"
            onClick={() => onToggle(o)}
            className={cn(
              'inline-flex items-center gap-1 rounded-lg border font-semibold transition',
              size === 'sm' ? 'px-2 py-[3px] text-[12.5px]' : 'px-2.5 py-1 text-[13.5px]',
              on
                ? 'border-brand-400 bg-brand-50 text-brand-700'
                : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:text-ink-700',
            )}
          >
            {on ? <Icon.check className="h-3 w-3" /> : null}
            {o}
          </button>
        )
      })}
    </div>
  )
}

/* ───────────── 가로 찍기 버튼 (터치용 선택) ─────────────
 * 드롭다운·여러 번 누르는 순환 선택 대신, 선택지를 옆으로 나열해 한 번에 본다.
 * · 폰(390px)에서도 엄지로 정확히 눌리도록 높이 40px·좌우 여백을 넉넉히 준다.
 * · 선택된 값은 연녹색(#E8F8EE) 바탕 + 선명한 그린 테두리로 한눈에 구분된다.
 * · 2026-12-08 시인성 강화 — 미선택도 흐린 연회색 대신 진한 슬레이트 1.5px 윤곽
 * · flex-wrap 이라 좁은 화면에서도 넘치지 않고 줄바꿈된다.
 * ──────────────────────────────────────────────────────────── */
export type PickOpt = { value: string; label: ReactNode; tone?: 'ok' | 'off' | 'clear'; hint?: string }

export function Pick({
  options,
  value,
  onPick,
  ariaLabel,
  size = 'md',
  className,
  allowClear = false,
}: {
  options: PickOpt[]
  value: string
  onPick: (v: string) => void
  ariaLabel?: string
  size?: 'xs' | 'sm' | 'md'
  className?: string
  /** 고른 버튼을 한 번 더 누르면 비운다(선택 사항인 칸) */
  allowClear?: boolean
}) {
  /* 조회 모드에서 이 버튼을 눌렀을 때 같은 값을 그대로 찍을 수 있도록 묶음·값을 표시해 둔다
   * (EditGate가 탭을 감지해 수정 모드로 바꾼 뒤 이 버튼을 그대로 눌러 준다) */
  const gid = useId()
  return (
    <div role="radiogroup" aria-label={ariaLabel} data-pickgrp={gid} className={cn('flex flex-wrap items-stretch gap-1.5', className)}>
      {options.map((o) => {
        const on = o.value === value
        const bad = o.tone === 'off'
        const clear = o.tone === 'clear' || o.value === ''
        return (
          <button
            key={o.value || '_none'}
            type="button"
            role="radio"
            aria-checked={on}
            data-pickv={o.value}
            title={o.hint}
            onClick={() => onPick(on && allowClear && !clear ? '' : o.value)}
            className={cn(
              'inline-flex min-w-[46px] items-center justify-center rounded-xl border-2 font-bold leading-none transition active:scale-[.97]',
              size === 'md'
                ? 'min-h-[40px] px-3.5 text-[13px] sm:min-h-[38px]'
                : size === 'sm'
                  ? 'min-h-[34px] px-3 text-[13.5px]'
                  : 'min-h-[30px] min-w-[34px] rounded-lg px-2 text-[12.5px]',
              on
                ? bad
                  ? 'border-danger-600 bg-danger-100 text-danger-800 shadow-[inset_0_0_0_1px_rgba(225,29,49,.45)]'
                  : clear
                    ? 'border-slate-700 bg-slate-100 text-ink-900'
                    : 'border-brand-700 bg-brand-100 text-brand-900 shadow-[inset_0_0_0_1px_rgba(2,115,52,.45)]'
                : cn(
                    'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50/60',
                    clear && 'text-ink-700',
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

/* ───────────── AI 버튼 ───────────── */
export function AIBtn({
  label,
  onClick,
  kind = 'polish',
  size = 'sm',
  title,
}: {
  label: string
  onClick: () => void
  kind?: 'polish' | 'checks' | 'prev' | 'nurse' | 'report'
  size?: 'sm' | 'xs'
  title?: string
}) {
  const prefix = kind === 'report' ? '📄' : '✨'
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border font-semibold transition',
        kind === 'report'
          ? 'border-ink-300 bg-white text-ink-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700'
          : 'border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-300 hover:bg-brand-100',
        size === 'xs' ? 'px-2 py-[3px] text-[12.5px]' : 'px-2.5 py-1 text-[13px]',
      )}
    >
      <span className="text-[12.5px] leading-none">{prefix}</span>
      {label}
    </button>
  )
}

/* ───────────── 모달 ───────────── */
export function Modal({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  sub?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  /* 모바일·브라우저 뒤로가기 한 번 = 이 창 닫기 */
  useBackClose(open, onClose)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  const w = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }[size]
  /* body에 직접 그린다 — 페이지 안쪽 여백·스크롤 상자의 영향을 받지 않고
     화면(뷰포트) 정중앙에 뜨게 하기 위해서다. */
  return createPortal(
    <div data-app-dialog className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-900/35 p-4 backdrop-blur-[2px] sm:p-8">
      <div className={cn('animate-pop my-auto w-full rounded-2xl bg-white shadow-lift', w)}>
        <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-5 py-4">
          <div>
            <h3 className="text-[16px] font-bold text-ink-900">{title}</h3>
            {sub ? <p className="mt-0.5 text-[13.5px] text-ink-700">{sub}</p> : null}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-600 transition hover:bg-ink-50 hover:text-ink-700">
            <Icon.close />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}

/* ───────────── 표 ───────────── */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-left">{children}</table>
    </div>
  )
}

export function Stat({ label, value, unit, tone = 'gray' }: { label: string; value: ReactNode; unit?: string; tone?: Tone }) {
  const map: Record<Tone, string> = {
    gray: 'text-ink-900',
    brand: 'text-brand-700',
    blue: 'text-accent-700',
    violet: 'text-violet-700',
    warn: 'text-warn-700',
    danger: 'text-danger-600',
  }
  return (
    <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
      <div className="text-[12.5px] font-semibold text-ink-600">{label}</div>
      <div className={cn('mt-0.5 num text-[17px] font-bold leading-tight', map[tone])}>
        {value}
        {unit ? <span className="ml-0.5 text-[12.5px] font-semibold text-ink-600">{unit}</span> : null}
      </div>
    </div>
  )
}

export function Empty({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50/50 px-4 py-8 text-center text-[13px] text-ink-600">{text}</div>
}

export function Banner({
  tone = 'blue',
  children,
  icon,
}: {
  tone?: Tone
  children: ReactNode
  icon?: ReactNode
}) {
  const map: Record<Tone, string> = {
    gray: 'border-ink-200 bg-ink-50 text-ink-800',
    brand: 'border-brand-200 bg-brand-50/70 text-brand-800',
    blue: 'border-accent-200 bg-accent-50/70 text-accent-800',
    violet: 'border-violet-200 bg-violet-50/70 text-violet-800',
    warn: 'border-warn-200 bg-warn-50/80 text-warn-800',
    danger: 'border-danger-200 bg-danger-50/80 text-danger-800',
  }
  return (
    <div className={cn('flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13.5px] leading-relaxed', map[tone])}>
      {icon ?? <Icon.alert className="mt-0.5 h-4 w-4 shrink-0 opacity-70" />}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function Toast({ msg }: { msg: string }) {
  if (!msg) return null
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2">
      <div className="animate-pop flex items-center gap-2 rounded-xl bg-ink-900/90 px-4 py-2.5 text-[13px] font-semibold text-white shadow-lift">
        <Icon.check className="h-4 w-4 text-brand-300" />
        {msg}
      </div>
    </div>
  )
}
