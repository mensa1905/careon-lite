import { useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Icon, Modal } from './ui'
import { cn } from '../lib/cn'
import { fmtKo } from '../lib/date'
import type { CrossIssue } from '../lib/crossCheck'
import { ALL_ITEMS, menuText } from '../data/catalog'

/* 이 앱에 실제로 열리는 화면 키 — 바로잡기 버튼이 없는 화면(옛 메뉴 키)으로 가
 * 빈 화면이 뜨는 일을 막는다(2026-12-12 사용자 제보). */
const KNOWN_SCREENS = new Set<string>(ALL_ITEMS.map((i) => i.key as string))

/* ────────────────────────────────────────────────────────────
 * 서식 교차점검 배너 — 2-1·3-1 화면 위쪽에 붙는다.
 *  · 불일치가 있으면 무슨 어르신 · 무슨 날 · 어떤 항목이 어긋났는지 바로 보여 주고
 *    누르면 그 어르신의 그 화면으로 이동한다.
 *  · 없으면 얇은 한 줄로 '일치'만 조용히 알린다(점검은 하고 있다는 표시).
 * ──────────────────────────────────────────────────────────── */

export function CrossBanner({
  items,
  scopeLabel = '이번 주',
  limit = 4,
  className,
}: {
  items: CrossIssue[]
  scopeLabel?: string
  limit?: number
  className?: string
}) {
  const { setRid, go, setFlash } = useStore()
  const [allOpen, setAllOpen] = useState(false)
  const high = items.filter((i) => i.level === 'high').length
  const low = items.length - high

  const jump = (issue: CrossIssue, screen = issue.screen) => {
    setRid(issue.rid)
    /* 없는 화면으로는 절대 가지 않는다 — 대신 실제로 있는 화면(대체 화면 → 3-1)으로 보낸다 */
    if (!KNOWN_SCREENS.has(screen)) {
      const fallback = issue.alt && KNOWN_SCREENS.has(issue.alt.screen) ? issue.alt.screen : 'nurse'
      setFlash(`바로잡을 화면(${screen})이 지금 메뉴에 없습니다 — ${menuText(fallback, '3-1 간호기록지')}(으)로 안내합니다.`)
      go(fallback)
      return
    }
    go(screen)
  }

  if (!items.length) {
    return (
      <div
        data-cross="banner"
        data-cross-count="0"
        className={cn(
          'mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border border-brand-200/70 bg-brand-50/50 px-3.5 py-2 text-[13px] text-brand-800',
          className,
        )}
      >
        <Icon.check className="h-3.5 w-3.5 shrink-0" />
        <b className="shrink-0 whitespace-nowrap font-bold">서식 교차점검</b>
        <span className="text-brand-700/80">
          3-1 간호기록지 · 12-8 욕창관리 · 2-1 요양급여가 {scopeLabel} 기준으로 모두 일치합니다.
        </span>
      </div>
    )
  }

  return (
    <div
      data-cross="banner"
      data-cross-count={items.length}
      data-cross-high={high}
      className={cn(
        'mb-3 overflow-hidden rounded-xl border-2 border-danger-300 bg-danger-50/40 shadow-[0_1px_3px_rgba(190,52,52,0.10)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-danger-200/70 bg-danger-50/80 px-3.5 py-2">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-danger-600 text-white">
          <Icon.alert className="h-3.5 w-3.5" />
        </span>
        <b className="text-[13.5px] font-extrabold tracking-tight text-danger-800">서식 교차점검 — {scopeLabel} 불일치 {items.length}건</b>
        {high ? <Badge tone="danger">모순 {high}</Badge> : null}
        {low ? <Badge tone="warn">한쪽 누락 {low}</Badge> : null}
        <span className="ml-auto hidden text-[12px] text-danger-700/80 sm:inline">
          3-1 간호기록지 ↔ 12-8 욕창관리 ↔ 2-1 요양급여
        </span>
      </div>
      <ul className="divide-y divide-danger-100">
        {items.slice(0, limit).map((i) => (
          <li key={i.id} data-cross-row={i.kind} className="flex flex-wrap items-start gap-x-2 gap-y-1 px-3 py-2">
            <span
              className={cn(
                'mt-[2px] shrink-0 rounded px-1.5 py-[1px] text-[10.5px] font-extrabold leading-normal text-white',
                i.level === 'high' ? 'bg-danger-600' : 'bg-warn-500',
              )}
            >
              {i.level === 'high' ? '모순' : '누락'}
            </span>
            <span className="shrink-0 rounded bg-white px-1.5 py-[1px] text-[11px] font-bold text-ink-700 ring-1 ring-ink-200">
              {i.item}
            </span>
            <button
              onClick={() => jump(i)}
              className="min-w-0 flex-1 text-left text-[13px] leading-relaxed text-ink-700 hover:text-ink-900"
              title={`${i.name} · ${fmtKo(i.date)} — ${i.fix}`}
            >
              <b className="text-[13.5px] font-bold text-ink-900">{i.name}</b>
              <span className="num ml-1.5 text-[12px] font-semibold text-danger-700">{fmtKo(i.date)}</span>
              <span className="ml-1.5">{i.detail}</span>
            </button>
            <span className="flex shrink-0 items-center gap-1">
              <button
                onClick={() => jump(i)}
                className="rounded-lg border border-danger-300 bg-white px-2 py-[3px] text-[11.5px] font-bold text-danger-700 transition hover:bg-danger-50"
              >
                바로잡기
              </button>
              {i.alt ? (
                <button
                  onClick={() => jump(i, i.alt!.screen)}
                  className="rounded-lg border border-ink-200 bg-white px-2 py-[3px] text-[11.5px] font-semibold text-ink-700 transition hover:bg-ink-50"
                >
                  {i.alt.label}
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {items.length > limit ? (
        <button
          onClick={() => setAllOpen(true)}
          className="flex w-full items-center justify-center gap-1 border-t border-danger-200/70 bg-white/70 py-1.5 text-[12px] font-bold text-danger-700 hover:bg-white"
        >
          나머지 {items.length - limit}건 포함 전체 보기 <Icon.chevron className="h-3 w-3" />
        </button>
      ) : null}
      <div className="border-t border-danger-200/70 bg-white/60 px-3.5 py-1.5 text-[11.5px] leading-relaxed text-ink-700">
        같은 사실을 서로 다른 서식에 다르게 적으면 평가(기록의 일관성)에서 지적됩니다. 두 서식 중 실제와 다른 쪽을 그 자리에서 고치면 이 알림이 사라집니다.
      </div>

      <Modal
        open={allOpen}
        onClose={() => setAllOpen(false)}
        size="lg"
        title={`서식 교차점검 — ${scopeLabel} 불일치 ${items.length}건`}
        sub="3-1 간호기록지 · 12-8 욕창관리 · 2-1 요양급여를 같은 날짜·어르신 기준으로 맞춰 봤습니다."
        footer={<Btn onClick={() => setAllOpen(false)}>닫기</Btn>}
      >
        <CrossIssueList items={items} onJump={(i, s) => { setAllOpen(false); jump(i, s) }} />
      </Modal>
    </div>
  )
}

/** 불일치 목록(모달·알림센터 공용) */
export function CrossIssueList({
  items,
  onJump,
  compact,
}: {
  items: CrossIssue[]
  onJump?: (i: CrossIssue, screen?: string) => void
  compact?: boolean
}) {
  if (!items.length) {
    return (
      <div className="grid h-[80px] place-items-center rounded-lg bg-brand-50/50 text-[13px] font-semibold text-brand-700">
        교차점검에서 어긋난 기록이 없습니다.
      </div>
    )
  }
  return (
    <ul className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-200">
      {items.map((i) => (
        <li key={i.id} className="flex flex-wrap items-start gap-x-2 gap-y-1 bg-white px-2.5 py-2">
          <span
            className={cn(
              'mt-[2px] shrink-0 rounded px-1.5 py-[1px] text-[10.5px] font-extrabold leading-normal text-white',
              i.level === 'high' ? 'bg-danger-600' : 'bg-warn-500',
            )}
          >
            {i.level === 'high' ? '모순' : '누락'}
          </span>
          <button
            onClick={() => onJump?.(i)}
            className="min-w-0 flex-1 text-left text-[13px] leading-relaxed text-ink-700 hover:text-ink-900"
          >
            <b className="font-bold text-ink-900">{i.name}</b>
            <span className="num ml-1.5 text-[12px] font-semibold text-danger-700">{fmtKo(i.date)}</span>
            <span className="ml-1.5 rounded bg-ink-50 px-1 py-[1px] text-[11px] font-bold text-ink-700">{i.item}</span>
            <span className={cn('ml-1.5', compact ? 'line-clamp-2' : '')}>{i.detail}</span>
            {!compact ? <span className="mt-0.5 block text-[12px] text-ink-600">→ {i.fix}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  )
}
