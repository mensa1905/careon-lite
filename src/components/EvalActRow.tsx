import type { ReactNode } from 'react'
import { Icon } from './ui'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 평가 서류 지표 패널 안의 '서류 한 줄' — 7·8·11·12번에서 함께 쓴다.
 *  · 왼쪽: 기호(③, 12-1 …) · 가운데: 서류 이름 + 상태 · 오른쪽: [작성]·[수정]·[출력]
 *  · 버튼은 케어온 1~3번 화면과 같은 솔리드 컬러(작성=초록, 수정=파랑, 출력=먹색)
 * ──────────────────────────────────────────────────────────── */

export type ActTone = 'write' | 'edit' | 'save' | 'print' | 'check' | 'result'

export function ActBtn({
  tone,
  onClick,
  children,
  title,
  small = true,
}: {
  tone: ActTone
  onClick: () => void
  children: ReactNode
  title?: string
  small?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1 rounded-md font-bold text-white shadow-sm transition',
        small ? 'h-7 px-2 text-[12px]' : 'h-8 px-3 text-[13px]',
        tone === 'write' && 'bg-brand-600 hover:bg-brand-700',
        tone === 'edit' && 'bg-blue-600 hover:bg-blue-700',
        tone === 'save' && 'bg-emerald-700 hover:bg-emerald-800',
        tone === 'print' && 'bg-hq-800 hover:bg-hq-900',
        tone === 'check' && 'bg-manual-600 hover:bg-manual-700',
        tone === 'result' && 'bg-teal-700 hover:bg-teal-800',
      )}
    >
      {tone === 'write' ? <Icon.plus className="h-3 w-3" /> : null}
      {tone === 'edit' ? <Icon.pen className="h-3 w-3" /> : null}
      {tone === 'print' ? <Icon.print className="h-3 w-3" /> : null}
      {tone === 'result' ? <Icon.doc className="h-3 w-3" /> : null}
      {tone === 'save' ? <Icon.save className="h-3 w-3" /> : null}
      {children}
    </button>
  )
}

export function ActRow({
  tag,
  title,
  stateText,
  ok,
  buttons,
  tone = 'manual',
  children,
}: {
  /** 왼쪽 기호 — '③', '④', '12-1' … */
  tag: string
  title: string
  stateText: string
  ok?: boolean
  buttons: ReactNode
  /** 기호 칩 색 */
  tone?: 'manual' | 'brand' | 'hq'
  /** 줄 아래에 덧붙이는 안내·입력 */
  children?: ReactNode
}) {
  return (
    <div className="px-3 py-2" data-act-row={tag}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span
          className={cn(
            'grid h-6 min-w-[32px] shrink-0 place-items-center rounded-md px-1 text-[11px] font-extrabold ring-1',
            tone === 'brand' && 'bg-brand-50 text-brand-700 ring-brand-200',
            tone === 'hq' && 'bg-hq-50 text-hq-700 ring-hq-200',
            tone === 'manual' && 'bg-manual-50 text-manual-700 ring-manual-200',
          )}
        >
          {tag}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-bold text-ink-900">{title}</span>
          <span className={cn('block text-[11.5px] leading-snug', ok ? 'text-brand-700' : 'text-ink-600')}>{stateText}</span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center gap-1.5 max-sm:order-last max-sm:w-full max-sm:justify-end">{buttons}</span>
      </div>
      {children}
    </div>
  )
}

/** 패널 안의 작은 머리 — 카드 제목·안내 */
export function PanelHead({
  title,
  sub,
  count,
}: {
  title: string
  sub?: string
  count?: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-manual-100 bg-manual-50/70 px-3 py-2">
      <span className="grid h-5 w-5 place-items-center rounded-md bg-manual-600 text-white">
        <Icon.check className="h-3 w-3" />
      </span>
      <span className="text-[13.5px] font-extrabold text-ink-800">{title}</span>
      {sub ? <span className="hidden text-[11.5px] text-ink-700 sm:inline">{sub}</span> : null}
      {count ? (
        <span className="ml-auto rounded bg-white px-1.5 py-[1px] text-[11.5px] font-bold text-ink-800 ring-1 ring-ink-200">{count}</span>
      ) : null}
    </div>
  )
}

/** 가장 최근에 쓴 서류 — [수정]인지 [작성]인지 정한다 */
export function latestDoc<T extends { formNo: number; at: string }>(list: T[], formNo: number): T | undefined {
  return [...list].filter((d) => d.formNo === formNo).sort((a, b) => b.at.localeCompare(a.at))[0]
}
