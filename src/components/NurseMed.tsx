import { useMemo } from 'react'
import { useStore } from '../lib/store'
import { Badge, Card, CardHead, Icon } from './ui'
import { cn } from '../lib/cn'
import { todayISO } from '../lib/date'
import type { MedOrder, Resident } from '../lib/types'
import { PrintTable } from './PrintDocs'

/* ────────────────────────────────────────────────────────────
 * 3-1 한 화면 안의 투약기록 — 원본 「(아름다운) 2026_ 간호기록지」 투약기록 표
 *  · 아침·점심·저녁·취침·필요시 × 월~일, 처방(약명·1회량)별 제공 체크.
 *  · 체크는 5-1 급여대장·2-1-2(구)와 같은 state.medChecks 를 그대로 쓴다.
 * ──────────────────────────────────────────────────────────── */

/* 원본 투약기록 표의 행 순서 — 아침/점심/저녁은 식사 전·후, 취침 전, 필요시 */
export type MedSlot = '아침 전' | '아침 후' | '점심 전' | '점심 후' | '저녁 전' | '저녁 후' | '취침 전' | '필요시'
export const MED_SLOTS: MedSlot[] = ['아침 전', '아침 후', '점심 전', '점심 후', '저녁 전', '저녁 후', '취침 전', '필요시']

export function slotOfTime(t: string): MedSlot {
  const m = /^(\d{1,2}):(\d{2})/.exec(t.trim())
  if (!m) return '필요시'
  const h = Number(m[1])
  const min = h * 60 + Number(m[2])
  if (min < 9 * 60) return '아침 전'
  if (min < 11 * 60) return '아침 후'
  if (min < 13 * 60) return '점심 전'
  if (min < 15 * 60) return '점심 후'
  if (min < 19 * 60) return '저녁 전'
  if (min < 21 * 60) return '저녁 후'
  if (min < 24 * 60) return '취침 전'
  return '필요시'
}

export function medsOfWeek(state: ReturnType<typeof useStore>['state'], rid: string, days: string[]): MedOrder[] {
  const from = days[0]
  const to = days[days.length - 1]
  return (state.meds ?? []).filter((m) => m.rid === rid && (!m.from || m.from <= to) && (!m.to || m.to >= from))
}

export function NurseMedGrid({ resident, days, editing, authorName, onTouch }: { resident: Resident; days: string[]; editing: boolean; authorName: string; onTouch: () => void }) {
  const { state, update } = useStore()
  const meds = useMemo(() => medsOfWeek(state, resident.id, days), [state, resident.id, days])
  const active = (m: MedOrder, date: string) => date >= m.from && date <= m.to
  const checked = (m: MedOrder, date: string, time: string) => (state.medChecks?.[`${m.id}|${date}`] ?? []).includes(time)
  const toggle = (m: MedOrder, date: string, time: string) => {
    onTouch()
    update((d) => {
      d.medChecks = d.medChecks ?? {}
      const key = `${m.id}|${date}`
      const cur = d.medChecks[key] ?? []
      d.medChecks[key] = cur.includes(time) ? cur.filter((x) => x !== time) : [...cur, time]
    })
  }

  const total = meds.reduce(
    (a, m) => a + days.filter((d) => active(m, d)).reduce((b, d) => b + m.times.filter((t) => checked(m, d, t)).length, 0),
    0,
  )
  const need = meds.reduce((a, m) => a + days.filter((d) => active(m, d)).reduce((b, d) => b + m.times.length, 0), 0)

  return (
    <Card>
      <CardHead
        title="투약기록"
        sub="원본 간호기록지의 투약기록 표 — 아침·점심·저녁·취침·필요시별로 처방약 제공을 체크합니다. 체크는 급여대장·투약관리와 같은 저장값입니다."
        icon={<Icon.check />}
        right={
          <div className="flex items-center gap-1.5">
            <Badge tone={need && total === need ? 'brand' : 'warn'}>
              {total}/{need}회
            </Badge>
            <Badge tone="gray">처방 {meds.length}건</Badge>
          </div>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] table-fixed border-collapse text-[12px]">
          <thead>
            <tr className="bg-ink-50 text-[11.5px] text-ink-700">
              <th className="w-[76px] border border-ink-200 px-1 py-1 text-left font-semibold">투약시각</th>
              {days.map((d) => (
                <th key={d} className="border border-ink-200 px-1 py-1 text-center font-semibold">
                  {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MED_SLOTS.map((slot) => (
              <tr key={slot}>
                <th className="border border-ink-200 bg-ink-50/60 px-1.5 py-1 text-left text-[12px] font-bold text-ink-700">{slot}</th>
                {days.map((d) => {
                  const items = meds.filter((m) => active(m, d) && m.times.some((t) => slotOfTime(t) === slot))
                  return (
                    <td key={d} className="border border-ink-200 px-1 py-1 align-top">
                      {items.length ? (
                        <div className="flex flex-wrap gap-[2px]">
                          {items.map((m) =>
                            m.times.filter((t) => slotOfTime(t) === slot).map((t) => {
                              const on = checked(m, d, t)
                              return (
                                <button
                                  key={`${m.id}-${t}`}
                                  onClick={() => (editing ? toggle(m, d, t) : onTouch())}
                                  title={`${m.drug} ${m.dose} · ${t} · 눌러서 ${on ? '체크 해제' : '제공 체크'}`}
                                  className={cn(
                                    'flex items-center gap-0.5 rounded border-2 px-1 py-[1px] text-[11px] font-semibold leading-[15px] transition',
                                    on
                                      ? 'border-brand-700 bg-brand-100 text-brand-900'
                                      : 'border-slate-500 bg-white text-ink-800',
                                    editing ? 'hover:border-brand-600 hover:bg-brand-50' : 'cursor-pointer',
                                  )}
                                >
                                  <span className={cn('text-[12.5px] leading-none', on ? 'text-brand-700' : 'text-ink-700')}>{on ? '☑' : '☐'}</span>
                                  <span className="max-w-[80px] truncate">{m.drug}</span>
                                  <span className="text-[8.5px] text-ink-600">{t}</span>
                                </button>
                              )
                            }),
                          )}
                        </div>
                      ) : (
                        <span className="block text-center text-[10.5px] text-ink-500">—</span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
            <tr>
              <th className="border border-ink-200 bg-ink-50/60 px-1.5 py-1 text-left text-[12px] font-bold text-ink-700">제공자</th>
              {days.map((d) => (
                <td key={d} className="border border-ink-200 px-1 py-1 text-center text-[11.5px] text-ink-800">
                  {authorName || '—'}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 px-3 py-1.5 text-[11.5px] text-ink-600">
        <span>☑ 제공 — 누르면 체크, 한 번 더 누르면 해제(제공하지 않은 날은 비워 둡니다)</span>
        <span className="text-ink-500">|</span>
        <span>처방 등록·수정은 [활력·투약] 탭에서 합니다.</span>
        <span className="ml-auto">기준일 {todayISO().replace(/-/g, '.')}</span>
      </div>
    </Card>
  )
}

/** 인쇄용 투약기록 표 — 원본 표 구조 그대로 */
export function NurseMedPrint({ resident, days, authorName }: { resident: Resident; days: string[]; authorName: string }) {
  const { state } = useStore()
  const meds = medsOfWeek(state, resident.id, days)
  const checked = (m: MedOrder, date: string, time: string) => (state.medChecks?.[`${m.id}|${date}`] ?? []).includes(time)
  return (
    <>
      <div className="mt-1 text-[10px] font-bold">■ 투약기록</div>
      <PrintTable
        head={['투약시각', ...days.map((d) => `${Number(d.slice(5, 7))}.${d.slice(8)}`)]}
        rows={MED_SLOTS.map((slot) => [
          slot,
          ...days.map((d) =>
            meds
              .filter((m) => d >= m.from && d <= m.to && m.times.some((t) => slotOfTime(t) === slot))
              .map((m) =>
                m.times
                  .filter((t) => slotOfTime(t) === slot)
                  .map((t) => `${checked(m, d, t) ? '☑' : '☐'}${m.drug}`)
                  .join(' '),
              )
              .join(' / ') || '—',
          ),
        ]).concat([['제공자', ...days.map(() => authorName || '—')]])}
      />
    </>
  )
}
