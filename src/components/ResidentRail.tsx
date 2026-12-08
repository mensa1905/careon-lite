import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Icon } from './ui'
import { cn } from '../lib/cn'

export function ResidentRail() {
  const { state, rid, setRid, go, today } = useStore()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'전체' | '입소중' | '외출중'>('전체')

  const list = useMemo(
    () =>
      state.residents.filter((r) => {
        if (filter !== '전체' && r.status !== filter) return false
        if (!q.trim()) return true
        const hay = `${r.name} ${r.grade} ${r.room} ${r.disease} ${r.guardian.name}`
        return hay.includes(q.trim())
      }),
    [state.residents, q, filter],
  )

  const counts = useMemo(() => {
    const m = state.residents.filter((r) => r.gender === '남').length
    return { total: state.residents.length, m, f: state.residents.length - m }
  }, [state.residents])

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-ink-100 px-3 pb-3 pt-3">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink-900">
          <Icon.user className="h-4 w-4 shrink-0 text-brand-600" />
          <span className="whitespace-nowrap">수급자 목록</span>
          <span className="num text-[12.5px] font-semibold text-ink-600">{list.length}</span>
        </div>
        {/* 필터는 제목과 같은 줄에 밀어 넣지 않고 한 줄을 따로 쓴다 — 패널이 좁아도 말줄임이 생기지 않게 */}
        <div className="mt-1.5 flex gap-1">
          {(['전체', '입소중', '외출중'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                'flex-1 rounded-md px-1 py-[3px] text-[12px] font-semibold transition',
                filter === f ? 'bg-brand-600 text-white' : 'bg-ink-50 text-ink-700 hover:bg-ink-100 hover:text-ink-700',
              )}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="relative mt-2">
          <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이름·등급·생활실"
            className="w-full rounded-lg border border-ink-200 bg-ink-50/60 py-1.5 pl-8 pr-2 text-[13.5px] placeholder:text-ink-500 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
        </div>
        <div className="mt-2">
          <button
            onClick={() => go('binder')}
            title="보고 있는 어르신의 개인 편철(1-0)을 엽니다"
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2 py-1.5 text-[12.5px] font-bold text-brand-700 transition hover:bg-brand-100"
          >
            <Icon.doc className="h-3.5 w-3.5" /> 개인 편철 열기
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2">
        {list.map((r) => {
          const active = r.id === rid
          const careToday = state.care[`${r.id}|${today}`]
          const filled = careToday ? Object.values(careToday.marks).filter((v) => v === '✓' || v === '●').length : 0
          const state3 = filled === 0 ? 'none' : filled >= 12 ? 'done' : 'part'
          return (
            <button
              key={r.id}
              onClick={() => setRid(r.id)}
              className={cn(
                'rail-row relative mb-1',
                active
                  ? 'border-brand-400 border-l-[4px] border-l-brand-500 bg-brand-50 pl-1.5 shadow-[inset_0_0_0_1px_rgba(5,148,112,0.25)]'
                  : 'border-transparent hover:border-ink-200 hover:bg-ink-50',
              )}
            >
              <span
                className={cn(
                  'grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13.5px] font-bold',
                  active ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-800',
                )}
              >
                {r.name.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className={cn('shrink-0 text-[13px] font-bold', active ? 'text-brand-700' : 'text-ink-900')}>{r.name}</span>
                  <span className="shrink-0 text-[12px] font-semibold text-ink-600">{r.grade}{r.copayRate !== undefined ? ` · ${r.copayRate}%` : ''}</span>
                  {r.status === '외출중' ? <Badge tone="warn" className="shrink-0 px-1.5 py-0 text-[11px]">외출</Badge> : null}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[12px] text-ink-700">
                  <span>{r.room}</span>
                  <span className="text-ink-500">·</span>
                  <span>{r.posture}</span>
                  {r.foley ? <span className="font-semibold text-ink-700">도뇨</span> : null}
                  {r.ltube ? <span className="font-semibold text-ink-700">L-tube</span> : null}
                  <span
                    className={cn(
                      'ml-0.5 rounded px-1 text-[10.5px] font-bold',
                      state3 === 'done' ? 'bg-brand-50 text-brand-700' : state3 === 'part' ? 'bg-warn-50 text-warn-700' : 'bg-ink-100 text-ink-600',
                    )}
                    title={state3 === 'none' ? '오늘 요양급여제공 기록 없음' : `오늘 ${filled}개 서비스 기록`}
                  >
                    {state3 === 'done' ? '기록' : state3 === 'part' ? '일부' : '미기록'}
                  </span>
                </span>
              </span>
            </button>
          )
        })}
        {!list.length ? <div className="px-3 py-8 text-center text-[13px] text-ink-600">검색 결과가 없습니다.</div> : null}
      </div>

      <div className="border-t border-ink-100 px-3.5 py-2.5 text-[12.5px] text-ink-700">
        전체 <span className="num font-semibold text-ink-700">{counts.total}</span>명 · 남{' '}
        <span className="num font-semibold text-ink-700">{counts.m}</span> · 여{' '}
        <span className="num font-semibold text-ink-700">{counts.f}</span>
      </div>
    </div>
  )
}
