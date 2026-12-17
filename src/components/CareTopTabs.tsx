import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import type { ScreenKey } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 2-1 ~ 2-5 상단 전환 버튼 줄 — 2026-12-12 사용자 지시
 *
 *  · 2-1 화면에만 있던 「뒷면 기록지」 줄을 없애고, 2-1 안의 세 탭(2-1·2-1-1·2-1-3)과
 *    2-2~2-5 기록지를 **한 줄**에 나란히 둔다. 안내 설명 문구는 넣지 않는다.
 *  · 2-2~2-5 화면에서도 같은 줄이 늘 위에 있어 서로 바로 오갈 수 있다(지금 화면은 진하게).
 *  · 좁은 화면에서도 줄은 접지 않고 그 줄만 옆으로 밀린다(가로 넘침은 이 상자 안에서만).
 * ──────────────────────────────────────────────────────────── */

type Key = 'sheet' | 'meal' | 'special' | 'care-diet' | 'care-oral' | 'care-excretion' | 'care-bath'

const ITEMS: { k: Key; no: string; label: string; screen?: ScreenKey }[] = [
  { k: 'sheet', no: '2-1', label: '요양급여제공 기록' },
  { k: 'meal', no: '2-1-1', label: '식사 도움' },
  { k: 'special', no: '2-1-3', label: '특이사항' },
  { k: 'care-diet', no: '2-2', label: '식이형태·섭취량', screen: 'care-diet' },
  { k: 'care-oral', no: '2-3', label: '구강관리', screen: 'care-oral' },
  { k: 'care-excretion', no: '2-4', label: '배설관찰기록', screen: 'care-excretion' },
  { k: 'care-bath', no: '2-5', label: '목욕기록', screen: 'care-bath' },
]

export function CareTopTabs({ current }: { current: Key }) {
  const { go, setTabHint } = useStore()
  const pick = (it: (typeof ITEMS)[number]) => {
    if (it.screen) {
      go(it.screen)
      return
    }
    /* 2-1 안의 탭 — 같은 화면에서 탭만 옮긴다 */
    setTabHint(it.k)
    go('care')
  }
  return (
    <div
      data-care-topbar="1"
      className="mb-3 min-w-0 overflow-x-auto rounded-xl border border-[color:var(--m-200)] bg-[color:var(--m-50)] px-2 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
    >
      <div role="tablist" aria-label="2-1~2-5 요양급여 기록 전환" className="flex w-max min-w-full flex-nowrap items-stretch gap-1">
        {ITEMS.map((it) => {
          const on = current === it.k
          return (
            <button
              key={it.k}
              type="button"
              role="tab"
              aria-selected={on}
              aria-current={on ? 'page' : undefined}
              data-on={on ? '1' : undefined}
              onClick={() => pick(it)}
              title={`${it.no} ${it.label}`}
              className={cn(
                'flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-[5px] text-[12.5px] font-bold transition',
                on
                  ? 'mp-bg border-[color:var(--m-800)] shadow-[0_4px_12px_-6px_rgba(16,40,60,0.55)]'
                  : 'border-[color:var(--m-200)] bg-white text-ink-800 hover:border-[color:var(--m-400)] hover:bg-[color:var(--m-50)] hover:text-[color:var(--m-900)]',
              )}
            >
              <span
                className={cn(
                  'num rounded px-1 text-[10.5px] font-extrabold leading-4 tracking-tight',
                  on ? 'bg-white/25 text-white' : 'bg-[color:var(--m-100)] text-[color:var(--m-800)]',
                )}
              >
                {it.no}
              </span>
              <span>{it.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
