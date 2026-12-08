import { useMemo, useState } from 'react'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import { fmtKo } from '../lib/date'
import type { CrossIssue, CrossKind } from '../lib/crossCheck'

/* ────────────────────────────────────────────────────────────
 * 서식 교차점검 — 같은 유형의 불일치를 유형별로 묶어 보여 준다.
 *
 *  어르신 6명의 '체위변경 기록 비어 있음'이 이름만 바뀐 채 6줄로 늘어서면
 *  시설장은 같은 문장을 여섯 번 읽어야 하고, 정작 서로 다른 문제를 놓친다.
 *  그래서 유형(kind)별로 묶어 "6명: 체위변경 기록이 비어 있음"으로 먼저 보이고,
 *  어르신 이름은 배지로 붙여 눌러 들어가게 한다.
 * ──────────────────────────────────────────────────────────── */

const KIND_LABEL: Record<CrossKind, string> = {
  'pressure-stage': '욕창이 있다고 적었는데 12-8에 단계가 없음',
  'pressure-conflict': '욕창 여부·단계가 서로 다름',
  'position-conflict': '체위변경 제공 여부가 서로 다름',
  'position-missing': '체위변경 기록이 한쪽만 있음',
  'pos32-conflict': '체위변경 체크와 2-1이 서로 다름',
  'position-sheet': '체위변경 기록이 비어 있음',
}

const KIND_HINT: Record<CrossKind, string> = {
  'pressure-stage': '3-1 간호기록지에 욕창 ‘유’인데 12-8 욕창예방 관리에 부위·단계가 비어 있습니다.',
  'pressure-conflict': '12-8에 욕창 단계가 있는데 3-1 간호기록지 욕창 여부는 ‘무’입니다.',
  'position-conflict': '2-1 요양급여와 3-1 간호기록지의 체위변경 제공 여부가 반대로 적혀 있습니다.',
  'position-missing': '체위변경을 한 서식에만 적고 다른 서식의 칸을 비워 두었습니다.',
  'pos32-conflict': '12-8에 체위변경 체크가 있는데 2-1은 ‘미제공’으로 적혀 있습니다.',
  'position-sheet': '3-1이 ‘변경 확인’인데 2-6 체위변경기록의 그 시각이 비어 있습니다.',
}

export interface CrossGroup {
  kind: CrossKind
  label: string
  hint: string
  level: 'high' | 'low'
  items: CrossIssue[]
  rids: string[]
  from: string
  to: string
}

/** 같은 유형끼리 묶고, 모순(high)을 먼저 · 사람 수가 많은 것부터 */
export function groupCross(items: CrossIssue[]): CrossGroup[] {
  const map = new Map<CrossKind, CrossIssue[]>()
  items.forEach((i) => {
    const arr = map.get(i.kind) ?? []
    arr.push(i)
    map.set(i.kind, arr)
  })
  return [...map.entries()]
    .map(([kind, list]) => {
      const dates = list.map((i) => i.date).sort()
      return {
        kind,
        label: KIND_LABEL[kind],
        hint: KIND_HINT[kind],
        level: list.some((i) => i.level === 'high') ? ('high' as const) : ('low' as const),
        items: list.slice().sort((a, b) => b.date.localeCompare(a.date)),
        rids: [...new Set(list.map((i) => i.rid))],
        from: dates[0],
        to: dates[dates.length - 1],
      }
    })
    .sort((a, b) => (a.level === b.level ? b.rids.length - a.rids.length : a.level === 'high' ? -1 : 1))
}

/** 유형 묶음 목록 — 알림센터(compact)와 상세 모달(full)이 함께 쓴다 */
export function CrossGroupList({
  items,
  onJump,
  compact,
  maxGroups,
  onMore,
}: {
  items: CrossIssue[]
  onJump?: (i: CrossIssue, screen?: string) => void
  /** 알림센터처럼 좁은 자리 — 묶음 제목과 어르신 배지만 */
  compact?: boolean
  maxGroups?: number
  /** 묶음 제목을 눌렀을 때 전체 보기로 보낸다 */
  onMore?: () => void
}) {
  const groups = useMemo(() => groupCross(items), [items])
  const [open, setOpen] = useState<string[]>([])

  if (!items.length) {
    return (
      <div className="rounded-lg bg-brand-50/60 px-2 py-1 text-[11.5px] font-semibold text-brand-700">
        이번 주는 세 서식이 모두 맞습니다.
      </div>
    )
  }

  const shown = maxGroups ? groups.slice(0, maxGroups) : groups
  const hiddenItems = groups.slice(shown.length).reduce((n, g) => n + g.items.length, 0)

  const toggle = (k: string) => setOpen((prev) => (prev.includes(k) ? prev.filter((v) => v !== k) : [...prev, k]))

  return (
    <div className="space-y-1">
      {shown.map((g) => {
        const expanded = compact ? open.includes(g.kind) : true
        return (
          <div
            key={g.kind}
            data-cross-group={g.kind}
            className={cn(
              'rounded-lg border bg-white',
              g.level === 'high' ? 'border-danger-200' : 'border-warn-200',
            )}
          >
            <button
              onClick={() => (compact ? toggle(g.kind) : onMore?.())}
              className="flex w-full items-center gap-1.5 px-2 py-[5px] text-left"
              title={g.hint}
            >
              <span
                className={cn(
                  'shrink-0 rounded px-1 py-[1px] text-[10px] font-extrabold text-white',
                  g.level === 'high' ? 'bg-danger-600' : 'bg-warn-500',
                )}
              >
                {g.level === 'high' ? '모순' : '누락'}
              </span>
              <b className="num shrink-0 text-[12.5px] font-extrabold text-ink-800">{g.rids.length}명</b>
              <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-ink-700">{g.label}</span>
              <span className="num shrink-0 whitespace-nowrap text-[10.5px] text-ink-700">
                {g.from === g.to ? fmtKo(g.from) : `${fmtKo(g.from)}~${fmtKo(g.to)}`}
              </span>
              {compact ? (
                <Icon.chevronDown
                  className={cn('h-3 w-3 shrink-0 text-ink-600 transition-transform', expanded ? 'rotate-0' : '-rotate-90')}
                />
              ) : null}
            </button>

            {!compact ? (
              <p className="border-t border-ink-100 bg-ink-50/60 px-2 py-[3px] text-[11.5px] leading-snug text-ink-800">{g.hint}</p>
            ) : null}

            {expanded ? (
              <ul className={cn('border-t border-ink-100', !compact && 'border-t-0')}>
                {g.items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-start gap-x-2 gap-y-1 px-2 py-1.5">
                    <button
                      onClick={() => onJump?.(i)}
                      className="min-w-0 flex-1 text-left"
                      title={`${i.name} · ${fmtKo(i.date)} — ${i.fix}`}
                    >
                      <span className="flex flex-wrap items-center gap-x-1.5">
                        <b className="whitespace-nowrap text-[12.5px] text-ink-900">{i.name}</b>
                        <span className="num whitespace-nowrap text-[11.5px] font-semibold text-danger-700">{fmtKo(i.date)}</span>
                        <span className="shrink-0 rounded bg-ink-100 px-1 text-[10.5px] font-bold text-ink-800">{i.item}</span>
                      </span>
                      {/* 같은 유형은 안내문이 이미 위에 한 번 나오므로, 한 건짜리 묶음만 상세를 붙인다 */}
                      {!compact && g.items.length === 1 ? (
                        <span className="mt-[1px] block text-[11.5px] leading-snug text-ink-800">{i.detail}</span>
                      ) : null}
                    </button>
                    {!compact ? (
                      <span className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => onJump?.(i)}
                          className="rounded-md border border-danger-300 bg-white px-1.5 py-[2px] text-[11px] font-bold text-danger-700 hover:bg-danger-50"
                        >
                          바로잡기
                        </button>
                        {i.alt ? (
                          <button
                            onClick={() => onJump?.(i, i.alt!.screen)}
                            className="rounded-md border border-ink-200 bg-white px-1.5 py-[2px] text-[11px] font-semibold text-ink-700 hover:bg-ink-50"
                          >
                            {i.alt.label}
                          </button>
                        ) : null}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}

            {compact && !expanded && g.rids.length ? (
              <div className="flex flex-wrap gap-1 px-2 pb-1.5">
                {g.rids.slice(0, 6).map((rid) => {
                  const one = g.items.find((i) => i.rid === rid)
                  return (
                    <button
                      key={rid}
                      onClick={() => one && onJump?.(one)}
                      className="rounded bg-ink-50 px-1 py-[1px] text-[10.5px] font-bold text-ink-800 hover:bg-brand-50 hover:text-brand-700"
                      title={`${itemTitle(one)} — 눌러서 그 화면으로`}
                    >
                      {one?.name ?? rid}
                    </button>
                  )
                })}
                {g.rids.length > 6 ? <span className="text-[10.5px] font-bold text-ink-600">+{g.rids.length - 6}</span> : null}
              </div>
            ) : null}
          </div>
        )
      })}
      {hiddenItems ? (
        <button onClick={onMore} className="px-1 pt-0.5 text-[11px] font-semibold text-danger-700 hover:underline">
          다른 유형 {groups.length - shown.length}묶음 · {hiddenItems}건 더 보기
        </button>
      ) : null}
    </div>
  )
}

function itemTitle(i?: CrossIssue) {
  return i ? `${i.name} · ${fmtKo(i.date)}` : ''
}
