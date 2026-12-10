import { cn } from '../lib/cn'
import { DOW_ALL, isoOf, weekdayKo } from '../lib/date'
import type { Staff, ShiftSymbol } from '../lib/types'
import { BASE_SHIFT_META, shiftMetaOf } from '../lib/workhours'
import type { ShiftMeta } from '../lib/workhours'

/* ────────────────────────────────────────────────────────────
 * 5-2 근무일정표 — 달력으로 보기
 * 공단 「장기요양급여비용 청구 및 심사지급업무 처리기준」 별지 제12호
 * 종사자 근무현황 통보서(근무형태·시작/종료시간·주간/야간 구분)의 골자를
 * 그대로 쓰되, 달력 칸에는 근무자만 짧은 기호+이름으로 찍는다.
 * ──────────────────────────────────────────────────────────── */

export type { ShiftMeta }

/** 기호별 기준 — 5-2/5-4가 함께 쓰는 근무시간 기준(lib/workhours.ts) */
export const SHIFT_META = BASE_SHIFT_META

export const SYMBOL_ORDER: ShiftSymbol[] = ['○', '●', '◉', '◐', '△', 'Ⅹ', '―']

/** 달력 칸 배지 색 — 주간은 연한 초록, 야간은 진한 초록으로 한눈에 갈린다 */
export const CHIP_STYLE: Record<ShiftSymbol, string> = {
  '○': 'border-brand-200 bg-brand-50 text-brand-700',
  '●': 'border-brand-700 bg-brand-700 text-white',
  '◉': 'border-accent-700 bg-accent-600 text-white',
  '◐': 'border-brand-300 bg-brand-100 text-brand-800',
  '△': 'border-warn-200 bg-warn-50 text-warn-800',
  'Ⅹ': 'border-danger-200 bg-danger-50 text-danger-700',
  '―': 'border-ink-200 bg-ink-50 text-ink-600',
}

/** 일요일 시작 달력의 주 단위 묶음 (앞뒤 빈칸은 null) */
export function monthWeeks(year: number, month: number): (string | null)[][] {
  const lead = new Date(year, month - 1, 1).getDay()
  const last = new Date(year, month, 0).getDate()
  const cells: (string | null)[] = Array.from({ length: lead }, () => null)
  for (let d = 1; d <= last; d++) cells.push(isoOf(year, month, d))
  while (cells.length % 7) cells.push(null)
  const weeks: (string | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

export function ShiftCalendar({
  year,
  month,
  staff,
  shiftOf,
  editing,
  today,
  selected,
  onChip,
  onDay,
  holidays,
}: {
  year: number
  month: number
  staff: Staff[]
  shiftOf: (staffId: string, date: string) => ShiftSymbol
  editing: boolean
  today: string
  selected: string | null
  onChip: (staffId: string, date: string) => void
  onDay: (date: string) => void
  /** 공휴일 — 날짜 → 이름 (없으면 평일과 같게) */
  holidays?: Record<string, string>
}) {
  const weeks = monthWeeks(year, month)

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[780px] table-fixed border-collapse">
        <thead>
          <tr>
            {DOW_ALL.map((d, i) => (
              <th
                key={d}
                className={cn(
                  'border border-ink-200 bg-ink-50/80 py-1.5 text-center text-[12px] font-bold',
                  i === 0 ? 'text-danger-600' : i === 6 ? 'text-accent-600' : 'text-ink-800',
                )}
              >
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, wi) => (
            <tr key={wi}>
              {week.map((date, di) => {
                if (!date) return <td key={`e${wi}-${di}`} className="border border-ink-100 bg-ink-50/50" />
                const isToday = date === today
                const holiday = holidays?.[date]
                const workers = staff
                  .filter((s) => shiftOf(s.id, date) !== '―')
                  .sort(
                    (a, b) =>
                      SYMBOL_ORDER.indexOf(shiftOf(a.id, date)) - SYMBOL_ORDER.indexOf(shiftOf(b.id, date)) ||
                      a.id.localeCompare(b.id),
                  )
                return (
                  <td
                    key={date}
                    className={cn(
                      'h-[104px] border border-ink-200 p-1 align-top transition',
                      isToday ? 'bg-brand-50/70' : holiday ? 'bg-danger-50/40' : di === 0 ? 'bg-danger-50/25' : di === 6 ? 'bg-accent-50/30' : 'bg-white',
                    )}
                  >
                    <div className="mb-1 flex items-baseline gap-1">
                      <button
                        onClick={() => onDay(date)}
                        title={`${month}월 ${Number(date.slice(8))}일 근무 자세히 보기`}
                        className="flex items-baseline gap-1 rounded px-0.5 hover:bg-white/70"
                      >
                        <span
                          className={cn(
                            'num text-[13.5px] font-bold leading-none',
                            isToday
                              ? 'text-brand-700'
                              : di === 0
                                ? 'text-danger-600'
                                : di === 6
                                  ? 'text-accent-600'
                                  : 'text-ink-800',
                          )}
                        >
                          {Number(date.slice(8))}
                        </span>
                        <span className="text-[10px] text-ink-500">{weekdayKo(date)}</span>
                      </button>
                      {holiday ? (
                        <span className="max-w-[76px] truncate rounded bg-danger-100 px-1 py-[1px] text-[8.5px] font-bold leading-none text-danger-700" title={holiday}>
                          {holiday}
                        </span>
                      ) : null}
                      {isToday ? (
                        <span className="rounded bg-brand-600 px-1 py-[1px] text-[8.5px] font-bold leading-none text-white">
                          오늘
                        </span>
                      ) : null}
                      <span className="num ml-auto text-[10.5px] font-semibold text-ink-500">
                        {workers.length ? `${workers.length}명` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-[2px]">
                      {workers.map((s) => {
                        const sym = shiftOf(s.id, date)
                        return (
                          <button
                            key={s.id}
                            onClick={() => (editing ? onChip(s.id, date) : onDay(date))}
                            title={
                              editing
                                ? `${s.name} · ${shiftMetaOf(s, sym).label}(${shiftMetaOf(s, sym).time}) — 누르면 5-1에 등록한 이 직원의 근무시간에서 고릅니다`
                                : `${s.name} · ${shiftMetaOf(s, sym).label}(${shiftMetaOf(s, sym).time}) — 누르면 그 날 근무를 자세히 봅니다`
                            }
                            className={cn(
                              'flex items-center gap-[3px] rounded border px-1 py-[1px] text-[11px] font-semibold leading-[15px] transition',
                              CHIP_STYLE[sym],
                              editing ? 'hover:opacity-80' : 'cursor-pointer',
                              selected === s.id && 'ring-2 ring-brand-500 ring-offset-[1px]',
                            )}
                          >
                            <span className="text-[10.5px] leading-none">{sym}</span>
                            {s.name}
                          </button>
                        )
                      })}
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
