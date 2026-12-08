import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import type { ScreenKey } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 5-2 프로그램 계획·일정 — 일정·계획·그룹/정보·강사교류·리포트를
 * 한 메뉴 안의 탭으로 오간다(쪽지처럼 흩어져 있던 5-3·5-4·5-6 통합).
 * ──────────────────────────────────────────────────────────── */

const TABS: { key: ScreenKey; label: string; match: string[] }[] = [
  { key: 'progPlan', label: '프로그램 일정', match: ['progPlan'] },
  { key: 'm-5-6', label: '프로그램 계획', match: ['m-5-6'] },
  { key: 'm-5-4', label: '프로그램·그룹', match: ['m-5-4', 'm-5-3', 'm-5-9'] },
  { key: 'm-5-1-1', label: '강사·가족교류', match: ['m-5-1-1', 'm-5-1-2'] },
  { key: 'm-5-7', label: '운영·참여 리포트', match: ['m-5-7', 'm-5-8', 'm-5-10'] },
]

export function ProgTabs() {
  const { screen, go } = useStore()
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
      {TABS.map((t) => {
        const on = t.match.includes(screen)
        return (
          <button key={t.key} onClick={() => go(t.key)} className={cn('tab', on && 'tab-active')}>
            {t.label}
          </button>
        )
      })}
      <span className="ml-auto mr-1 hidden text-[11.5px] text-ink-600 sm:block">계획 → 일정 → 제공기록 → 리포트</span>
    </div>
  )
}
