import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Btn, Icon } from './ui'
import { registerDocEdit } from './EditGate'

/* ────────────────────────────────────────────────────────────
 * 문서형 화면의 [조회 모드] ↔ [작성·수정 모드] 전환
 * - 기본은 조회 모드: 저장된 내용을 문서 형태로 보여주고 값이 바뀌지 않는다.
 * - 저장본이 없으면 `작성`, 있으면 `수정` — 이 두 버튼만 기본으로 두고,
 *   입력이 끝나면 `저장`(취소는 옆에) 하나로 마친다.
 * - `완료`·`입력하기`·`작성하기`처럼 같은 뜻을 나눠 쓰던 이름은 쓰지 않는다.
 * ──────────────────────────────────────────────────────────── */

export interface DocMode<T> {
  editing: boolean
  /** 화면에 그릴 값 — 조회 중에는 저장본, 수정 중에는 편집본 */
  doc: T
  draft: T
  patch: (p: Partial<T>) => void
  setDraft: (fn: (d: T) => T) => void
  begin: () => void
  cancel: () => void
  commit: () => void
  dirty: boolean
}

export function useDocMode<T>(source: T, save: (v: T) => void, resetKey: string): DocMode<T> {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<T>(source)
  const srcKey = JSON.stringify(source)

  /* 다른 수급자·회차로 이동하면 편집 중이던 값은 버린다 */
  useEffect(() => {
    setEditing(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  const begin = () => {
    setDraft(JSON.parse(srcKey) as T)
    setEditing(true)
  }
  const cancel = () => setEditing(false)
  const commit = () => {
    save(draft)
    setEditing(false)
  }
  const patch = (p: Partial<T>) => setDraft((d) => ({ ...d, ...p }))
  const dirty = editing && JSON.stringify(draft) !== srcKey

  return {
    editing,
    doc: editing ? draft : source,
    draft,
    patch,
    setDraft: (fn) => setDraft(fn),
    begin,
    cancel,
    commit,
    dirty,
  }
}

export function DocToolbar({
  editing,
  hasData,
  onEdit,
  onSave,
  onCancel,
  onPrint,
  extra,
  meta,
  saveLabel = '저장',
  editLabel,
  editable = true,
  canWrite,
  canEdit,
  lockReason,
}: {
  editing: boolean
  hasData: boolean
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
  onPrint?: () => void
  extra?: ReactNode
  meta?: ReactNode
  saveLabel?: string
  editLabel?: string
  /** 현재 사용자가 이 문서를 수정할 수 있는지(작성/수정을 따로 주지 않을 때) */
  editable?: boolean
  /** 새 문서 작성 권한 — 저장된 문서에는 쓰이지 않는다 */
  canWrite?: boolean
  /** 저장된 문서 수정 권한 */
  canEdit?: boolean
  lockReason?: string
}) {
  /* 작성과 수정을 나눠 받으면: 저장본이 없을 때는 작성, 있을 때는 수정 권한을 본다 */
  const allow = hasData ? (canEdit ?? editable) : (canWrite ?? editable)
  const writeOnly = hasData && !allow && (canWrite ?? editable) === true
  /* 조회 모드 양식(FormGate)을 그냥 눌렀을 때도 같은 [수정] 동작이 돌게 연결한다 */
  const onEditRef = useRef(onEdit)
  onEditRef.current = onEdit
  useEffect(() => {
    registerDocEdit(() => onEditRef.current())
    return () => registerDocEdit(null)
  }, [])
  return (
    <div
      className={cn(
        'mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5 transition',
        editing ? 'border-brand-400 bg-brand-50/80 ring-1 ring-brand-200' : 'border-ink-200 bg-white',
      )}
    >
      {editing ? (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-2 py-1 text-[12.5px] font-bold text-white">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
          {hasData ? '수정 중' : '작성 중'}
        </span>
      ) : (
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-bold',
            hasData ? 'bg-ink-100 text-ink-800' : 'bg-warn-50 text-warn-700',
          )}
        >
          <Icon.doc className="h-3.5 w-3.5" />
          {hasData ? '조회 모드' : '미작성'}
        </span>
      )}
      <span className={cn('text-[12.5px] leading-snug', editing ? 'font-semibold text-brand-800' : 'text-ink-700')}>
        {editing
          ? '입력 중 — 다 적었으면 [저장]'
          : !allow
            ? lockReason ?? '이 문서를 수정할 권한이 없습니다.'
            : hasData
              ? '조회 중 — 값을 바꾸려면 [수정]'
              : '저장된 내용이 없습니다 — [작성]으로 시작'}
      </span>
      {meta ? <span className="ml-auto hidden items-center gap-2 text-[12.5px] text-ink-700 sm:flex">{meta}</span> : null}
      <div className={cn('flex flex-wrap items-center gap-1.5', meta ? '' : 'ml-auto')}>
        {extra}
        {editing ? (
          <>
            <Btn size="sm" onClick={onCancel}>
              취소
            </Btn>
            <Btn variant="primary" size="sm" className="min-w-[86px] px-4 font-extrabold shadow-md ring-2 ring-brand-200" onClick={onSave}>
              <Icon.save className="h-3.5 w-3.5" /> {saveLabel}
            </Btn>
          </>
        ) : (
          <>
            {onPrint ? (
              <Btn size="sm" onClick={onPrint}>
                <Icon.print className="h-3.5 w-3.5" /> 출력
              </Btn>
            ) : null}
            <Btn
              variant="primary"
              size="sm"
              className="min-w-[78px] px-4 font-extrabold shadow-md"
              onClick={onEdit}
              disabled={!allow}
              title={!allow ? lockReason : undefined}
            >
              {hasData ? <Icon.pen className="h-3.5 w-3.5" /> : <Icon.plus className="h-3.5 w-3.5" />} {editLabel ?? (hasData ? '수정' : '작성')}
            </Btn>
          </>
        )}
      </div>
    </div>
  )
}

/* ── 조회 모드 값 표시 ── */
export function Ro({ value, unit, className, empty = '—' }: { value?: string; unit?: string; className?: string; empty?: string }) {
  const v = (value ?? '').trim()
  return (
    <span className={cn('text-[13px] leading-relaxed', v ? 'font-semibold text-ink-900' : 'text-ink-500', className)}>
      {v || empty}
      {v && unit ? <span className="ml-0.5 text-[12.5px] font-normal text-ink-600">{unit}</span> : null}
    </span>
  )
}

/* ── 라디오(단일선택) ── */
export function Radios({
  options,
  value,
  onChange,
  ro,
  compact,
}: {
  options: string[]
  value: string
  onChange: (v: string) => void
  ro: boolean
  compact?: boolean
}) {
  if (ro) {
    if (!value) return <Ro value="" />
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-[2px] text-[13.5px] font-bold text-brand-800 ring-1 ring-brand-200">
        {value}
      </span>
    )
  }
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const on = o === value
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o === value ? '' : o)}
            className={cn(
              'rounded-md border font-semibold transition',
              compact ? 'px-1.5 py-[2px] text-[12px]' : 'px-2 py-[3px] text-[12.5px]',
              on
                ? 'border-brand-500 bg-brand-500 text-white shadow-sm'
                : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300 hover:text-brand-700',
            )}
          >
            {o}
          </button>
        )
      })}
    </div>
  )
}

/* ── 체크(복수선택) ── */
export function Checks({
  options,
  values,
  onToggle,
  ro,
}: {
  options: string[]
  values: string[]
  onToggle: (v: string) => void
  ro: boolean
}) {
  if (ro) {
    if (!values.length) return <Ro value="" />
    return <span className="text-[13.5px] font-semibold leading-relaxed text-ink-800">{values.join(' · ')}</span>
  }
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const on = values.includes(o)
        return (
          <button
            key={o}
            type="button"
            onClick={() => onToggle(o)}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-[3px] text-[12.5px] font-semibold transition',
              on
                ? 'border-brand-500 bg-brand-50 text-brand-800'
                : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300 hover:text-brand-700',
            )}
          >
            <span
              className={cn(
                'grid h-3 w-3 place-items-center rounded-[3px] border text-[8px]',
                on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 text-transparent',
              )}
            >
              ✓
            </span>
            {o}
          </button>
        )
      })}
    </div>
  )
}

/* ── 문서형 표 ── */
export function FormTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rounded-lg border border-ink-300', className)}>
      <table className="w-full border-collapse text-left text-[13.5px]">{children}</table>
    </div>
  )
}

export function FormRow({ label, children, className, labelWidth = 'w-[132px]' }: { label: ReactNode; children: ReactNode; className?: string; labelWidth?: string }) {
  return (
    <tr className={cn('border-b-2 border-ink-200 last:border-b-0', className)}>
      <th className={cn(labelWidth, 'whitespace-pre-line border-r border-ink-300 bg-ink-100 px-2.5 py-2 align-middle text-[13px] font-extrabold leading-snug text-ink-700')}>
        {label}
      </th>
      <td className="bg-white px-2.5 py-2 align-middle">{children}</td>
    </tr>
  )
}
