import { useStore } from '../lib/store'
import { cn } from '../lib/cn'

/** 1-1-4 기초평가 관리 안의 세 화면(기초평가 · 급여제공계획 · 결과평가) 전환 탭 — 케어포 1-1-4 매트릭스 구성 */
const TABS = [
  { key: 'assess', label: '기초평가 관리' },
  { key: 'm-1-2', label: '전체 현황' },
  { key: 'plan', label: '급여제공계획' },
  { key: 'result', label: '급여제공결과평가' },
]

export function EvalTabs() {
  const { screen, go } = useStore()
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
      {TABS.map((t) => (
        <button key={t.key} onClick={() => go(t.key)} className={cn('tab', screen === t.key && 'tab-active')}>
          {t.label}
        </button>
      ))}
      <span className="ml-auto mr-1 text-[11.5px] text-ink-600">1-1-4 · 1-1-5 · 1-1-6 한 흐름 — 사정 → 계획 → 결과평가</span>
    </div>
  )
}
