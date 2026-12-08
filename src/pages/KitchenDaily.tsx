import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, Icon, Stat } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction } from '../lib/permissions'
import { PrintPage } from '../components/PrintDocs'
import { RecordSign } from '../components/RecordSign'
import { WeekBar } from '../components/CareWeekBar'
import { cn } from '../lib/cn'
import { DOW, dowIdx, fmtKo, startOfWeek, todayISO, weekDates } from '../lib/date'
import type { CareSheet } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 4-1 조리실 일일 위생점검 — 『(공통) 2026_ 조리실위생점검일지』 원본 표 그대로
 *  · 7개 구분 · 25개 세부 점검사항 × 월~일
 *  · 양호 ○ / 보통 △ / 불량 × · 조치사항 · 요일별 서명
 *  · 조리실 관리 기록은 이 화면 하나만 남긴다(사용자 지시 2026-12-03).
 * ──────────────────────────────────────────────────────────── */

export const KITCHEN_GROUPS: { key: string; label: string; items: { key: string; label: string }[] }[] = [
  {
    key: 'dining',
    label: '식당 내부 청결 상태',
    items: [
      { key: 'floor', label: '바닥, 유리창' },
      { key: 'table', label: '식탁' },
      { key: 'serve', label: '배식대' },
      { key: 'water', label: '식수대' },
    ],
  },
  {
    key: 'kitchen',
    label: '조리실 청결 상태',
    items: [
      { key: 'kfloor', label: '바닥' },
      { key: 'tools', label: '조리기구, 기계의 청결 및 정돈' },
      { key: 'dish', label: '식기 보관소' },
      { key: 'board', label: '도마의 세척 및 소독' },
      { key: 'sink', label: '씽크대 및 개수구' },
      { key: 'trash', label: '음식물 쓰레기 분리수거통' },
    ],
  },
  {
    key: 'food',
    label: '식품 취급',
    items: [
      { key: 'prep', label: '전 처리과정의 위생 (생선, 야채 등)' },
      { key: 'keep', label: '조리 후 식품 보관' },
      { key: 'servekeep', label: '배식 시 식품 보관' },
      { key: 'expire', label: '식품의 유통기한 확인' },
    ],
  },
  {
    key: 'fridge',
    label: '냉동·냉장고',
    items: [
      { key: 'order', label: '물품의 정리' },
      { key: 'ffloor', label: '바닥의 청결' },
      { key: 'frozen', label: '온도 (냉동 -18℃ 이하)' },
      { key: 'chill', label: '온도 (냉장 5℃ 이하)' },
    ],
  },
  {
    key: 'steril',
    label: '소독',
    items: [
      { key: 'utensil', label: '식기/조리도구 (열탕)' },
      { key: 'towel', label: '행주 (열탕)' },
      { key: 'facility', label: '주방시설 (살균표백제·살균소독제 등)' },
    ],
  },
  {
    key: 'store',
    label: '창고',
    items: [
      { key: 'arrange', label: '물품의 정리, 정돈' },
      { key: 'pest', label: '쥐, 곤충류의 유무' },
      { key: 'vent', label: '통풍, 습기의 상태' },
    ],
  },
  {
    key: 'cook',
    label: '조리사',
    items: [{ key: 'clean', label: '조리사 손과 복장의 청결' }],
  },
]

const ALL_ITEMS = KITCHEN_GROUPS.flatMap((g) => g.items)
const MARKS = ['○', '△', '×', '']
const EMPTY: CareSheet = {}

export function KitchenDailyPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  /* 모바일 — 하루씩 골라 25개 항목을 큰 버튼으로 찍는다 */
  const [mDow, setMDow] = useState(() => dowIdx(todayISO()))
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const sheet = state.kitchenDaily?.[weekStart] ?? EMPTY
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(weekStart, editing, gate.cancel)
  const acc = docAction(state, 'kitchen-daily', Object.keys(sheet).length > 0)
  const cellOf = (key: string, dow: number) => sheet[`${key}|${dow}`] ?? ''

  const patch = (fn: (s: CareSheet) => void) =>
    update((s) => {
      const cur = s.kitchenDaily?.[weekStart] ?? {}
      const next: CareSheet = { ...cur }
      fn(next)
      if (!s.kitchenDaily) s.kitchenDaily = {}
      s.kitchenDaily[weekStart] = next
    })
  const touch = () => {
    if (!editing) {
      if (!acc.canWrite && !acc.canEdit) {
        setFlash(acc.lockReason)
        return false
      }
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 점검 결과를 찍고 [저장]을 누르세요.')
    }
    return true
  }
  const cycle = (key: string, dow: number) => {
    if (!touch()) return
    const cur = cellOf(key, dow)
    const next = MARKS[(MARKS.indexOf(cur) + 1) % MARKS.length]
    patch((s) => {
      if (next) s[`${key}|${dow}`] = next
      else delete s[`${key}|${dow}`]
    })
  }
  const setNote = (dow: number, v: string) => {
    if (!touch()) return
    patch((s) => {
      if (v) s[`action|${dow}`] = v
      else delete s[`action|${dow}`]
    })
  }

  const stat = useMemo(() => {
    let ok = 0
    let mid = 0
    let bad = 0
    let filled = 0
    days.forEach((d, dow) => {
      ALL_ITEMS.forEach((it) => {
        const v = cellOf(it.key, dow)
        if (!v) return
        filled += 1
        if (v === '○') ok += 1
        else if (v === '△') mid += 1
        else bad += 1
      })
    })
    const need = ALL_ITEMS.length * days.length
    return { ok, mid, bad, filled, need, rate: need ? Math.round((filled / need) * 100) : 0 }
  }, [sheet, days])

  const doPrint = () =>
    printDoc(
      <PrintPage title={`(${Number(weekStart.slice(5, 7))}월) 위 생 점 검 일 지`} sub={`${fmtKo(days[0])} ~ ${fmtKo(days[6])} · ${state.orgInfo?.name ?? '아름다운요양원'}`} wide seal={['org']}>
        <table className="w-full border-collapse text-[8px]">
          <tbody>
            <tr>
              <th className="w-[52px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">담당</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{state.staff.find((s) => s.id === state.session?.userId)?.name ?? ''}</td>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">원장/시설장</th>
              <td className="border border-neutral-500 px-1 py-[2px]">&nbsp;</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1 text-right text-[7px] text-neutral-500">점검 결과 (양호 ○ / 보통 △ / 불량 ×)</div>
        <table className="mt-1 w-full table-fixed border-collapse text-[7.5px]">
          <thead>
            <tr>
              <th className="w-[74px] border border-neutral-500 bg-neutral-100 px-0 py-[2px] text-center font-bold">구분</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">세 부 점 검 사 항</th>
              {days.map((d, dow) => (
                <th key={`kh-${d}`} className="w-[44px] border border-neutral-500 bg-neutral-100 px-0 py-[2px] text-center font-bold">
                  {DOW[dow]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {KITCHEN_GROUPS.map((g) =>
              g.items.map((it, i) => (
                <tr key={`kp-${g.key}-${it.key}`}>
                  {i === 0 ? (
                    <td rowSpan={g.items.length} className="border border-neutral-500 bg-neutral-50 px-1 py-[1px] text-center text-[7px] font-bold leading-tight">
                      {g.label}
                    </td>
                  ) : null}
                  <td className="border border-neutral-500 px-1 py-[1px] text-[7px]">{it.label}</td>
                  {days.map((d, dow) => (
                    <td key={`kc-${d}-${it.key}`} className="border border-neutral-500 px-0 py-[1px] text-center">
                      {cellOf(it.key, dow)}
                    </td>
                  ))}
                </tr>
              )),
            )}
            <tr>
              <th rowSpan={2} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">비고</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-left font-bold">조 치 사 항</th>
              <td colSpan={days.length} className="border border-neutral-500 px-1 py-[1px] text-left text-[6.5px] leading-snug">
                {days
                  .map((d, dow) => {
                    const note = (sheet[`action|${dow}`] ?? '').trim()
                    return note ? `${DOW[dow]} ${note}` : ''
                  })
                  .filter(Boolean)
                  .join('  /  ') || ' '}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-left font-bold">서 명</th>
              {days.map((d, dow) => {
                const sig = state.docSigns?.[`kitchen-daily|${weekStart}|${dow}|staff`]
                return (
                  <td key={`ks-${d}`} className="h-[16px] border border-neutral-500 px-0 py-[1px] text-center">
                    {sig ? (
                      <>
                        <img src={sig.dataUrl} alt="서명" style={{ height: 10, margin: '0 auto' }} />
                        <div className="text-[5.5px] leading-tight text-neutral-600">{sig.name}</div>
                      </>
                    ) : null}
                  </td>
                )
              })}
            </tr>
          </tbody>
        </table>
        <div className="mt-1 flex justify-between text-[7px] text-neutral-500">
          <span>■ (공통) 2026_ 조리실위생점검일지 양식 준용(가상 데이터)</span>
          <span>점검률 {stat.rate}% · ○{stat.ok} △{stat.mid} ×{stat.bad}</span>
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="4-1"
        title="조리실 일일 위생점검"
        sign={false}
        desc="『조리실위생점검일지』 원본 그대로입니다 — 식당·조리실·식품취급·냉동냉장·소독·창고·조리사 25개 항목을 월요일부터 일요일까지 양호 ○ / 보통 △ / 불량 × 로 찍고, 조치사항과 요일별 서명을 남깁니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 점검일지 출력
          </Btn>
        }
      />

      <DocToolbar
        editing={editing}
        hasData={Object.keys(sheet).length > 0}
        onEdit={() => {
          if (!acc.canWrite && !acc.canEdit) {
            setFlash(acc.lockReason)
            return
          }
          gate.begin()
        }}
        onSave={() => {
          gate.save()
          setFlash('조리실 위생점검을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={
          <>
            <span className="num">{days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}</span>
            <span>점검 {stat.filled}/{stat.need}칸</span>
          </>
        }
      />

      <Card className="mb-3">
        <WeekBar days={days} weekStart={weekStart} onChange={setWeekStart}>
          <Badge tone={stat.rate >= 90 ? 'brand' : 'warn'}>점검률 {stat.rate}%</Badge>
          <Badge tone={stat.bad ? 'danger' : 'gray'}>불량 {stat.bad}</Badge>
          <Badge tone="gray">보통 {stat.mid}</Badge>
        </WeekBar>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-brand-100 bg-brand-50/40 px-3 py-1.5 text-[12px] font-semibold text-brand-800 sm:px-4">
          <Icon.pen className="h-3 w-3" />
          <span>양호 ○ · 보통 △ · 불량 × — 칸을 누를 때마다 ○ → △ → × → 비우기로 바뀝니다.</span>
          <span className="ml-auto text-[11.5px] font-medium text-ink-700">담당 {state.staff.find((s) => s.id === state.session?.userId)?.name ?? '—'}</span>
        </div>

        <FormGate editing={editing} hint={false}>
          <div className="freeze-tbl hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] table-fixed border-collapse text-[12px]">
              <thead>
                <tr className="bg-ink-50 text-ink-700">
                  <th className="w-[74px] border border-ink-200 px-1 py-1.5 text-center font-bold">구분</th>
                  <th className="border border-ink-200 px-2 py-1.5 text-left font-bold">세부 점검사항</th>
                  {days.map((d) => (
                    <th
                      key={`h-${d}`}
                      className={cn(
                        'h-[38px] w-[48px] border border-ink-200 px-0 py-1 text-center align-middle font-bold',
                        d === todayISO() && 'bg-brand-50 text-brand-700',
                      )}
                    >
                      <span className="block text-[12px] leading-[13px]">{DOW[dowIdx(d)]}</span>
                      <span className="num block text-[10.5px] font-medium leading-[11px] text-ink-600">{Number(d.slice(8))}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {KITCHEN_GROUPS.map((g) =>
                  g.items.map((it, i) => (
                    <tr key={`p-${g.key}-${it.key}`} className={i === 0 ? 'border-t-2 border-ink-200' : undefined}>
                      {i === 0 ? (
                        <td rowSpan={g.items.length} className="border border-ink-200 bg-ink-50/70 px-1 py-1 text-center text-[11.5px] font-bold leading-tight text-ink-800">
                          {g.label}
                        </td>
                      ) : null}
                      <td className="border border-ink-200 px-2 py-[5px] text-[12px] text-ink-700">{it.label}</td>
                      {days.map((d, dow) => {
                        const v = cellOf(it.key, dow)
                        return (
                          <td key={`c-${d}-${it.key}`} className="border border-ink-200 px-0 py-0 text-center">
                            <button
                              type="button"
                              onClick={() => cycle(it.key, dow)}
                              aria-label={`${DOW[dow]}요일 ${it.label} 점검`}
                              className={cn(
                                'grid h-[26px] w-full place-items-center text-[14px] font-bold transition',
                                v === '○' ? 'text-brand-700' : v === '△' ? 'text-warn-600' : v === '×' ? 'text-danger-600' : 'text-slate-500 hover:bg-brand-50',
                              )}
                            >
                              {v || '·'}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  )),
                )}
                <tr className="border-t-2 border-ink-200">
                  <th rowSpan={2} className="border border-ink-200 bg-ink-50/70 px-1 py-1 text-center text-[11.5px] font-bold text-ink-800">비고</th>
                  <th className="border border-ink-200 bg-ink-50/40 px-2 py-1 text-left text-[11.5px] font-bold text-ink-800">조치사항</th>
                  {days.map((d, dow) => (
                    <td key={`a-${d}`} className="border border-ink-200 px-0.5 py-0.5">
                      <input
                        value={sheet[`action|${dow}`] ?? ''}
                        readOnly={!editing}
                        onChange={(e) => setNote(dow, e.target.value)}
                        aria-label={`${DOW[dow]}요일 조치사항`}
                        placeholder=""
                        className="h-[26px] w-full rounded-[5px] border border-transparent bg-transparent px-1 text-center text-[11px] text-ink-800 placeholder:text-ink-400 focus:border-brand-400 focus:bg-white focus:outline-none"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th className="border border-ink-200 bg-ink-50/40 px-2 py-1 text-left text-[11.5px] font-bold text-ink-800">서명</th>
                  {days.map((d, dow) => (
                    <td key={`s-${d}`} className="border border-ink-200 px-0 py-0.5 text-center align-middle">
                      <RecordSign
                        screen="kitchen-daily"
                        docKey="kitchen-daily"
                        docNo="4-1"
                        docTitle="조리실 일일 위생점검"
                        scope={`${weekStart}|${dow}`}
                        snapshot={`조리실 위생점검 · ${d} (${DOW[dow]})`}
                        compact
                      />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {/* 모바일 — 하루씩 골라 25개 항목을 큰 버튼으로 찍는다(가로 스크롤 없이) */}
          <div className="md:hidden">
            <div className="flex gap-1 overflow-x-auto border-b border-ink-100 px-2 py-2">
              {days.map((d, dow) => (
                <button
                  key={`mchip-${d}`}
                  type="button"
                  onClick={() => setMDow(dow)}
                  className={cn(
                    'flex min-w-[46px] shrink-0 flex-col items-center rounded-lg border px-2 py-1',
                    dow === mDow ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-800',
                  )}
                >
                  <span className="text-[12px] font-bold">{DOW[dow]}</span>
                  <span className="num text-[10.5px] font-medium text-ink-600">{Number(d.slice(8))}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between bg-brand-50/40 px-2.5 py-1.5 text-[11.5px] font-semibold text-brand-800">
              <span>{DOW[mDow]}요일 점검</span>
              <span className="num">
                {ALL_ITEMS.filter((it) => cellOf(it.key, mDow)).length}/{ALL_ITEMS.length}칸
              </span>
            </div>
            {KITCHEN_GROUPS.map((g) => (
              <div key={`mg-${g.key}`} className="border-b border-ink-100 last:border-0">
                <div className="bg-ink-50/70 px-2.5 py-1 text-[11.5px] font-bold text-ink-800">{g.label}</div>
                {g.items.map((it) => {
                  const v = cellOf(it.key, mDow)
                  return (
                    <button
                      key={`mi-${it.key}`}
                      type="button"
                      onClick={() => cycle(it.key, mDow)}
                      aria-label={`${DOW[mDow]}요일 ${it.label} 점검 — 지금 ${v || '미기록'}`}
                      className="flex w-full items-center gap-2 border-b border-ink-100 px-2.5 py-2 text-left last:border-0 hover:bg-ink-50"
                    >
                      <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink-700">{it.label}</span>
                      <span
                        className={cn(
                          'grid h-10 w-12 shrink-0 place-items-center rounded-lg border-2 text-[17px] font-bold',
                          v === '○'
                            ? 'border-brand-600 bg-brand-100 text-brand-800'
                            : v === '△'
                              ? 'border-warn-500 bg-warn-50 text-warn-700'
                              : v === '×'
                                ? 'border-danger-600 bg-danger-50 text-danger-700'
                                : 'border-slate-500 bg-white text-slate-600',
                        )}
                      >
                        {v || '·'}
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
            <div className="border-t border-ink-100 px-2.5 py-2">
              <div className="mb-1 text-[11.5px] font-bold text-ink-800">조치사항</div>
              <input
                value={sheet[`action|${mDow}`] ?? ''}
                readOnly={!editing}
                onChange={(e) => setNote(mDow, e.target.value)}
                aria-label={`${DOW[mDow]}요일 조치사항`}
                placeholder="불량(×) 원인과 조치를 적습니다"
                className="h-9 w-full rounded-lg border border-ink-200 px-2 text-[12.5px] read-only:border-transparent read-only:bg-ink-50/50"
              />
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-ink-100 px-2.5 py-2">
              <span className="text-[11.5px] font-bold text-ink-800">{DOW[mDow]}요일 서명</span>
              <RecordSign
                screen="kitchen-daily"
                docKey="kitchen-daily"
                docNo="4-1"
                docTitle="조리실 일일 위생점검"
                scope={`${weekStart}|${mDow}`}
                snapshot={`조리실 위생점검 · ${days[mDow]} (${DOW[mDow]})`}
                compact
              />
            </div>
          </div>
        </FormGate>

        <div className="grid grid-cols-2 gap-2 border-t border-ink-100 px-3 py-2.5 sm:grid-cols-4 sm:px-4">
          <Stat label="점검률" value={`${stat.rate}%`} tone={stat.rate >= 90 ? 'brand' : 'warn'} />
          <Stat label="양호" value={stat.ok} unit="칸" tone="brand" />
          <Stat label="보통" value={stat.mid} unit="칸" tone={stat.mid ? 'warn' : 'gray'} />
          <Stat label="불량" value={stat.bad} unit="칸" tone={stat.bad ? 'danger' : 'gray'} />
        </div>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · 불량(×)은 조치사항에 원인과 조치를 남기고, 다음 점검에서 확인합니다. 조리원 계정으로도 이 화면을 작성·서명할 수 있습니다.
        </div>
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('조리실 위생점검을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={`${days[0].replace(/-/g, '.')}~${days[6].replace(/-/g, '.')} · 점검률 ${stat.rate}%`}
      />
    </>
  )
}
