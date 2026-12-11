import type { ReactNode } from 'react'
import { useState } from 'react'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import type { Presence } from '../lib/docPresence'
import type { AppState, Resident } from '../lib/types'
import { copayLabel } from '../data/fees'
import { copayRateOf } from '../data/billing'
import { ageOf } from '../lib/date'

/* ────────────────────────────────────────────────────────────
 * 서류 보유 「있다 / 없다」 단추 — 2026-12-11 사용자 지시
 *  · 서류 본문을 다 입력하지 않아도 [있다]·[없다] 한 번으로 그 서류의 보유를 기록한다.
 *  · 케어온 톤: 있다 = 진한 녹색(브랜드), 없다 = 진한 회색(잉크) — 고른 쪽만 꽉 찬 색으로 서서
 *    한눈에 어느 쪽을 골랐는지 보이게 한다. 크기는 최소 46px, 글씨 15px 굵게(모바일에서도 손가락으로).
 * ──────────────────────────────────────────────────────────── */

export function PresenceButtons({
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className,
}: {
  value: Presence
  onChange: (v: Presence) => void
  ariaLabel?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const box =
    size === 'lg'
      ? 'min-h-[54px] min-w-[104px] px-6 text-[16px]'
      : size === 'sm'
        ? 'min-h-[38px] min-w-[70px] px-3.5 text-[13.5px]'
        : 'min-h-[46px] min-w-[86px] px-5 text-[15px]'
  return (
    <div role="radiogroup" aria-label={ariaLabel ?? '서류 보유'} className={cn('flex shrink-0 items-stretch gap-1.5', className)}>
      {(['있다', '없다'] as Presence[]).map((v) => {
        const on = value === v
        const yes = v === '있다'
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            data-presence={v}
            data-on={on ? '1' : undefined}
            onClick={() => onChange(v)}
            className={cn(
              'inline-flex items-center justify-center gap-1 rounded-xl border-2 font-extrabold leading-none tracking-tight transition active:scale-[.97]',
              box,
              on
                ? yes
                  ? 'border-brand-800 bg-brand-700 text-white shadow-[0_4px_12px_-4px_rgba(1,94,43,0.6)]'
                  : 'border-ink-700 bg-ink-200 text-ink-900 shadow-[inset_0_0_0_1px_rgba(16,17,20,0.12)]'
                : 'border-ink-300 bg-white text-ink-700 hover:border-brand-400 hover:bg-brand-50/60',
            )}
          >
            <span
              className={cn(
                'grid h-4 w-4 shrink-0 place-items-center rounded-full border text-[10px] font-black',
                on
                  ? yes
                    ? 'border-white/70 bg-white/20 text-white'
                    : 'border-ink-700 bg-ink-700 text-white'
                  : 'border-ink-300 bg-white text-transparent',
              )}
              aria-hidden
            >
              ✓
            </span>
            {v}
          </button>
        )
      })}
    </div>
  )
}

/** 목록·요약에서 쓰는 작은 상태 표시 */
export function PresenceChip({ value, className }: { value: Presence; className?: string }) {
  const yes = value === '있다'
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-[2px] text-[12px] font-extrabold',
        yes ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-ink-300 bg-ink-100 text-ink-700',
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', yes ? 'bg-brand-600' : 'bg-ink-400')} />
      {value}
    </span>
  )
}

/** 서류 한 장 — 이름·설명 + [있다][없다]. 계약서·인정서·표준이용계획서 화면 위에 놓는다 */
export function PresenceCard({
  no,
  title,
  sub,
  value,
  onChange,
  right,
  note,
}: {
  no?: string
  title: string
  sub?: string
  value: Presence
  onChange: (v: Presence) => void
  right?: ReactNode
  note?: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border-2 px-3 py-2.5',
        value === '있다' ? 'border-brand-200 bg-brand-50/40' : 'border-ink-200 bg-white',
      )}
    >
      <span
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-lg',
          value === '있다' ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600',
        )}
        aria-hidden
      >
        <Icon.doc className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {no ? <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-700">{no}</span> : null}
          <span className="text-[14.5px] font-extrabold tracking-tight text-ink-900">{title}</span>
          <PresenceChip value={value} />
        </div>
        {sub ? <div className="mt-0.5 text-[12px] leading-snug text-ink-600">{sub}</div> : null}
        {note ? <div className="mt-1 text-[12px] leading-snug text-ink-700">{note}</div> : null}
      </div>
      <div className="flex items-center gap-2">
        {right}
        <PresenceButtons value={value} onChange={onChange} ariaLabel={`${title} 보유`} size="md" />
      </div>
    </div>
  )
}

/** 서약서·동의서 목록 — 서류마다 [있다][없다]. 줄 높이를 넉넉히 두고, 좁은 화면에서는 단추가 아래로 내려온다 */
export function PresenceList({
  items,
  onPick,
  actionOf,
  bodyOf,
  compact = false,
}: {
  items: { key: string; label: string; sub?: string; presence: Presence; legacy?: string }[]
  onPick: (key: string, v: Presence) => void
  /** 줄 오른쪽에 붙는 보조 단추(본문 보기 등) */
  actionOf?: (key: string) => ReactNode
  /** [본문]을 눌렀을 때 줄 아래 펼칠 내용 — 서류 본문·보호자 동의·서명 */
  bodyOf?: (key: string) => ReactNode
  compact?: boolean
}) {
  const [openKey, setOpenKey] = useState<string | null>(null)
  return (
    <div className="overflow-hidden rounded-xl border border-ink-200 bg-white" data-presence-list="1">
      {items.map((it, i) => (
        <div key={it.key} className={cn(i > 0 && 'border-t border-ink-100', it.presence === '있다' ? 'bg-white' : 'bg-ink-50/40')}>
          <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-3', compact ? 'py-1.5' : 'py-2')}>
            <span className="num w-6 shrink-0 text-[12px] font-bold text-ink-500">{String(i + 1).padStart(2, '0')}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[13.5px] font-bold leading-snug text-ink-900">{it.label}</span>
                {it.legacy ? <span className="rounded bg-ink-100 px-1 text-[10.5px] font-semibold text-ink-600">{it.legacy}</span> : null}
              </div>
              {it.sub ? <div className="mt-0.5 truncate text-[11.5px] text-ink-600">{it.sub}</div> : null}
            </div>
            <div className="ml-auto flex w-full items-center justify-end gap-1.5 sm:w-auto">
              {bodyOf ? (
                <button
                  type="button"
                  onClick={() => setOpenKey(openKey === it.key ? null : it.key)}
                  aria-expanded={openKey === it.key}
                  className={cn(
                    'rounded-lg border px-2 py-1 text-[12px] font-bold transition',
                    openKey === it.key
                      ? 'border-brand-400 bg-brand-50 text-brand-800'
                      : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300 hover:bg-ink-50',
                  )}
                >
                  본문 {openKey === it.key ? '접기' : '보기'}
                </button>
              ) : null}
              {actionOf ? actionOf(it.key) : null}
              <PresenceButtons value={it.presence} onChange={(v) => onPick(it.key, v)} ariaLabel={`${it.label} 보유`} size="sm" />
            </div>
          </div>
          {bodyOf && openKey === it.key ? <div className="border-t border-ink-100 bg-ink-50/40 px-3 py-2.5">{bodyOf(it.key)}</div> : null}
        </div>
      ))}
    </div>
  )
}

/** 기본정보에서 자동으로 가져온 값 — 계약서·인정서·서약서 화면 위에 그대로 띄운다(다시 입력하지 않는다) */
export function ResidentAutoStrip({ state, r }: { state: AppState; r: Resident }) {
  const rows: [string, string][] = [
    ['성명', `${r.name} (${r.gender}, 만 ${ageOf(r.birth)}세)`],
    ['생년월일', r.birth || '—'],
    ['등급·인정번호', `${r.grade} · ${r.certNo || '인정번호 없음'}`],
    ['인정기간', r.certFrom && r.certTo ? `${r.certFrom} ~ ${r.certTo}` : '—'],
    ['입소일·생활실', `${r.admitDate || '—'} · ${r.room || '—'}`],
    ['보호자', `${r.guardian?.name || '—'}(${r.guardian?.relation || '—'}) ${r.guardian?.phone || ''}`.trim()],
    ['본인부담률', copayLabel(copayRateOf(state, r.id))],
  ]
  return (
    <div className="rounded-xl border border-accent-200 bg-accent-50/60 px-3 py-2" data-auto-strip="1">
      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12px] font-bold text-accent-800">
        <Icon.user className="h-3.5 w-3.5" />
        수급자 기본정보에서 자동으로 가져온 값
        <span className="font-semibold text-accent-700/80">— 1-1 기본정보를 고치면 이 서류에도 그대로 반영됩니다</span>
      </div>
      <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map(([k, v]) => (
          <span key={k} className="flex min-w-0 items-baseline gap-1 text-[12.5px]">
            <span className="shrink-0 font-semibold text-ink-600">{k}</span>
            <span className="num truncate font-bold text-ink-800" title={v}>
              {v}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
