import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { PrintPage } from '../components/PrintDocs'
import { nurseSpecial } from '../lib/ai'
import { polish } from '../lib/ai'
import { access, rolesTextOf} from '../lib/permissions'
import { addDays, dowIdx, startOfWeek, todayISO, weekDates, DOW } from '../lib/date'
import type { MedOrder, MenuRecord, NurseDay, Vitals } from '../lib/types'
import { cn } from '../lib/cn'
import { prevPlaceholder, vitalPrev, vitalWarning } from '../lib/vitals'
import { logEdit, staffName } from '../lib/office'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 2-1-2 간호급여 제공기록(바이탈·투약)
 *  · 바이탈: 주간 일일 측정표(오전·오후) — 이상 수치 자동 표시
 *  · 투약: 처방 목록 + 요일×시각 체크리스트
 *  · 진료·응급: 3-3 진료내역 / 3-1-4 응급상황 기록을 한 화면에서
 * ──────────────────────────────────────────────────────────── */

const SLOTS = [
  { key: 0, label: '오전', time: '09:00' },
  { key: 1, label: '오후', time: '15:00' },
]
const ABNORMAL = (v: Vitals) => {
  const sys = Number((v.bp ?? '').split('/')[0])
  const dia = Number((v.bp ?? '').split('/')[1])
  const temp = Number(v.temp)
  const sugar = Number(v.sugar)
  const pulse = Number(v.pulse)
  return (
    (sys >= 140 || sys <= 90 || dia >= 90 || dia <= 50) ||
    (temp >= 37.3) ||
    (sugar >= 180 || (sugar > 0 && sugar <= 70)) ||
    (pulse >= 100 || (pulse > 0 && pulse <= 55))
  )
}

const emptyVital = (time: string): Vitals => ({ time, bp: '', pulse: '', temp: '', breath: '', sugar: '', weight: '' })

/**
 * 2-1-2 간호급여 제공기록(바이탈·투약) — 2026-12-01부터 3-1 [활력·투약] 탭으로 통합.
 *  embedded=true 이면 3-1 안에서 그린다(자체 머리글 감추고 주차는 3-1과 함께 움직인다).
 */
export function VitalPage({
  embedded = false,
  weekStart: weekStartProp,
  setWeekStart: setWeekStartProp,
  initialTab,
}: {
  embedded?: boolean
  weekStart?: string
  setWeekStart?: (v: string) => void
  initialTab?: 'vital' | 'med' | 'visit'
} = {}) {
  const { state, rid, update, setFlash, printDoc, today } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [tab, setTab] = useState<'vital' | 'visit'>(initialTab === 'med' ? 'vital' : initialTab ?? 'vital')
  useEffect(() => {
    if (initialTab) setTab(initialTab === 'med' ? 'vital' : initialTab)
  }, [initialTab])
  const [ownWeekStart, setOwnWeekStart] = useState(() => startOfWeek(todayISO()))
  const weekStart = weekStartProp ?? ownWeekStart
  const setWeekStart = setWeekStartProp ?? setOwnWeekStart
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const weekKey = `${rid}|${weekStart}`
  const week = state.nurseWeek[weekKey] ?? { cells: {}, special: '', author: '직3' }
  const [editing, setEditing] = useState(false)
  const canEdit = access(state, 'nurse', week.author).canWrite
  const [ai, setAi] = useState(false)

  const nurseDay = (date: string): NurseDay | undefined => state.nurse[`${rid}|${date}`]

  const setVital = (date: string, slot: number, key: keyof Vitals, v: string) =>
    update((d) => {
      const k = `${rid}|${date}`
      const cur = d.nurse[k] ?? {
        rid,
        date,
        vitals: [emptyVital('09:00'), emptyVital('15:00'), emptyVital('')],
        health: [],
        pain: '없음',
        nurseMin: '',
        careMin: '',
        special: '',
        detail: '',
        author: state.session?.userId ?? '직3',
        mealCount: '',
      }
      const vitals = [...cur.vitals]
      while (vitals.length < 3) vitals.push(emptyVital(''))
      vitals[slot] = { ...vitals[slot], time: vitals[slot].time || SLOTS[slot].time, [key]: v }
      d.nurse[k] = { ...cur, vitals }
    })

  const measured = days.filter((d) => nurseDay(d)?.vitals.some((v) => v.bp || v.temp || v.sugar || v.pulse))
  const abnormal = days.flatMap((d) => (nurseDay(d)?.vitals ?? []).filter((v) => ABNORMAL(v) && (v.bp || v.temp || v.sugar || v.pulse)))

  const setWeekSpecial = (v: string) =>
    update((d) => {
      d.nurseWeek[weekKey] = { ...week, special: v }
    })

  const generateSpecial = () => {
    const day = nurseDay(today)
    if (!day) {
      setFlash('오늘 바이탈 기록이 없습니다. 먼저 측정값을 입력해 주세요.')
      return
    }
    setWeekSpecial(nurseSpecial(day, resident))
    setFlash('오늘 기록으로 주간 특이사항을 만들었습니다.')
  }

  const printVitals = () =>
    printDoc(
      <PrintPage title="일일 활력징후 측정표" sub={`${resident.name} (${resident.grade}) · ${days[0]} ~ ${days[6]}`}>
        <table className="w-full border-collapse text-[7.8px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '46px' }}>일자</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '34px' }}>구분</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '40px' }}>시간</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">혈압(mmHg)</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">맥박</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">체온(℃)</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">호흡</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">혈당(mg/dL)</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">체중(kg)</th>
            </tr>
          </thead>
          <tbody>
            {days.map((date, di) =>
              SLOTS.map((slot, si) => {
                const v = nurseDay(date)?.vitals[slot.key] ?? emptyVital(slot.time)
                return (
                  <tr key={`${date}-${slot.key}`}>
                    {si === 0 ? (
                      <td className="border border-neutral-500 px-1 py-0.5 text-center" rowSpan={2}>
                        {DOW[di]} {Number(date.slice(5, 7))}.{date.slice(8)}
                      </td>
                    ) : null}
                    <td className="border border-neutral-500 px-1 py-0.5 text-center">{slot.label}</td>
                    <td className="border border-neutral-500 px-1 py-0.5 text-center">{v.time || slot.time}</td>
                    <td className={cn('border border-neutral-500 px-1 py-0.5 text-center', ABNORMAL(v) && v.bp && 'font-bold')}>{v.bp}</td>
                    <td className="border border-neutral-500 px-1 py-0.5 text-center">{v.pulse}</td>
                    <td className={cn('border border-neutral-500 px-1 py-0.5 text-center', ABNORMAL(v) && v.temp && 'font-bold')}>{v.temp}</td>
                    <td className="border border-neutral-500 px-1 py-0.5 text-center">{v.breath}</td>
                    <td className={cn('border border-neutral-500 px-1 py-0.5 text-center', ABNORMAL(v) && v.sugar && 'font-bold')}>{v.sugar}</td>
                    <td className="border border-neutral-500 px-1 py-0.5 text-center">{v.weight}</td>
                  </tr>
                )
              }),
            )}
          </tbody>
        </table>
        <div className="mt-2 border border-neutral-400 px-2 py-1.5 text-[10px] leading-relaxed">
          <b>주간 특이사항</b> {week.special || '특이사항 없음'}
        </div>
        <div className="mt-1 text-[8.5px] text-neutral-600">측정자 {staffName(state, week.author)} · 이상 수치(수축기 140 이상 또는 90 이하, 체온 37.3℃ 이상, 혈당 180 이상 또는 70 이하)는 굵게 표시.</div>
      </PrintPage>,
    )

  return (
    <>
      {embedded ? (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/50 px-3 py-2">
          <Badge tone="brand">{resident.name} · {resident.grade}</Badge>
          <span className="text-[12.5px] text-ink-700">
            예전 2-1-2 메뉴를 3-1로 합쳤습니다 — 바이탈·투약·진료 기록은 여기서 한 번만 적습니다.
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            {editing ? <Badge tone="warn">수정 중</Badge> : null}
            <Btn size="sm" onClick={printVitals}>
              <Icon.print className="h-3.5 w-3.5" /> 바이탈 측정표
            </Btn>
            <Btn size="sm" variant="primary" onClick={() => setEditing(!editing)} disabled={!canEdit}>
              <Icon.check className="h-3.5 w-3.5" /> {editing ? '수정 끝내기' : '수정'}
            </Btn>
          </span>
        </div>
      ) : (
        <PageHead
          no="2-1-2"
          title="간호급여 제공기록(바이탈,투약)"
          desc="활력징후 일일 측정표와 투약 체크리스트, 진료·응급 이송 기록을 한 화면에서 관리합니다. 수급자를 바꾸면 바로 반영됩니다."
          actions={
            <>
              <Btn onClick={printVitals}>
                <Icon.print className="h-4 w-4" /> 바이탈 측정표
              </Btn>
              <Btn variant="primary" onClick={() => setEditing(!editing)} disabled={!canEdit}>
                <Icon.check className="h-4 w-4" /> {editing ? '수정 끝내기' : '수정'}
              </Btn>
            </>
          }
        />
      )}

      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-white p-1.5">
        {(
          [
            ['vital', '활력징후'],
            ['visit', '진료·응급'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('tab', tab === k && 'tab-active')}>
            {label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-2 pr-1 text-[12.5px] text-ink-600">
          <Badge tone="blue">{resident.name} · {resident.grade}</Badge>
          {editing ? <Badge tone="warn">수정 중</Badge> : <Badge tone="gray">조회 모드</Badge>}
        </span>
      </div>

      {tab === 'vital' ? (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="이번 주 측정일" value={measured.length} unit="일" />
            <Stat label="이상 수치" value={abnormal.length} unit="건" tone={abnormal.length ? 'danger' : 'brand'} />
            <Stat label="체중" value={nurseDay(today)?.vitals.find((v) => v.weight)?.weight || (resident.weight ? String(resident.weight) : '—')} unit="kg" tone="blue" />
            <Stat label="측정자" value={state.staff.find((s) => s.id === week.author)?.name ?? week.author} />
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
              <div className="flex items-center gap-1">
                <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
                  <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
                </button>
                <span className="num px-1 text-[13px] font-bold text-ink-900">
                  {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
                </span>
                <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
                  <Icon.chevron className="h-3.5 w-3.5" />
                </button>
              </div>
              <Badge tone={editing ? 'warn' : 'gray'}>{editing ? '입력 중 — 칸을 눌러 수정' : '조회 중 — [수정]을 누르세요'}</Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] table-fixed border-collapse">
                <thead>
                  <tr className="border-b border-ink-200 text-[12px] text-ink-700">
                    <th className="w-[84px] px-2 py-2 text-left font-semibold">일자</th>
                    <th className="w-[48px] px-1 py-2 text-left font-semibold">구분</th>
                    <th className="w-[62px] px-1 py-2 text-left font-semibold">시간</th>
                    <th className="w-[104px] px-1 py-2 text-left font-semibold">혈압</th>
                    <th className="w-[64px] px-1 py-2 text-left font-semibold">맥박</th>
                    <th className="w-[64px] px-1 py-2 text-left font-semibold">체온</th>
                    <th className="w-[58px] px-1 py-2 text-left font-semibold">호흡</th>
                    <th className="w-[70px] px-1 py-2 text-left font-semibold">혈당</th>
                    <th className="w-[66px] px-1 py-2 text-left font-semibold">체중</th>
                    <th className="w-[54px] px-1 py-2 text-center font-semibold">이상</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((date, di) =>
                    SLOTS.map((slot, si) => {
                      const v = nurseDay(date)?.vitals[slot.key] ?? emptyVital(slot.time)
                      const bad = ABNORMAL(v) && !!(v.bp || v.temp || v.sugar || v.pulse)
                      const prev = vitalPrev(state, rid, date, slot.key)
                      const warn = bad ? vitalWarning(v) : ''
                      return (
                        <tr key={`${date}-${slot.key}`} className={cn('border-b border-ink-100', si === 0 && 'border-t border-t-ink-200', bad && 'bg-danger-50/40')}>
                          {si === 0 ? (
                            <td className="px-2 py-1 text-[13px] font-semibold text-ink-800" rowSpan={2}>
                              {DOW[di]} <span className="num text-[12px] font-normal text-ink-600">{date.slice(5).replace('-', '.')}</span>
                            </td>
                          ) : null}
                          <td className="px-1 py-1 text-[12.5px] text-ink-700">{slot.label}</td>
                          {editing ? (
                            <>
                              <td className="px-1 py-1">
                                <Inp value={v.time} onChange={(x) => setVital(date, slot.key, 'time', x)} className="field-sm px-1.5 py-1 text-[12.5px]" />
                              </td>
                              <td className="px-1 py-1">
                                <Inp value={v.bp} onChange={(x) => setVital(date, slot.key, 'bp', x)} className={cn('field-sm px-1.5 py-1 text-[12.5px]', bad && v.bp && 'border-danger-400 bg-danger-50')} placeholder={prevPlaceholder(prev, 'bp', '120/80')} />
                              </td>
                              <td className="px-1 py-1">
                                <Inp value={v.pulse} onChange={(x) => setVital(date, slot.key, 'pulse', x)} className={cn('field-sm px-1.5 py-1 text-[12.5px]', bad && v.pulse && 'border-danger-400 bg-danger-50')} placeholder={prevPlaceholder(prev, 'pulse', '맥박')} />
                              </td>
                              <td className="px-1 py-1">
                                <Inp value={v.temp} onChange={(x) => setVital(date, slot.key, 'temp', x)} className={cn('field-sm px-1.5 py-1 text-[12.5px]', bad && v.temp && 'border-danger-400 bg-danger-50')} placeholder={prevPlaceholder(prev, 'temp', '체온')} />
                              </td>
                              <td className="px-1 py-1">
                                <Inp value={v.breath} onChange={(x) => setVital(date, slot.key, 'breath', x)} className="field-sm px-1.5 py-1 text-[12.5px]" placeholder={prevPlaceholder(prev, 'breath', '호흡')} />
                              </td>
                              <td className="px-1 py-1">
                                <Inp value={v.sugar} onChange={(x) => setVital(date, slot.key, 'sugar', x)} className={cn('field-sm px-1.5 py-1 text-[12.5px]', bad && v.sugar && 'border-danger-400 bg-danger-50')} placeholder={prevPlaceholder(prev, 'sugar', '혈당')} />
                              </td>
                              <td className="px-1 py-1">
                                <Inp value={v.weight} onChange={(x) => setVital(date, slot.key, 'weight', x)} className="field-sm px-1.5 py-1 text-[12.5px]" placeholder={prevPlaceholder(prev, 'weight', '체중')} />
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="num px-1 py-1 text-[13px] font-semibold text-ink-800">{v.time || slot.time}</td>
                              <td className={cn('num px-1 py-1 text-[13px]', bad && v.bp ? 'font-bold text-danger-600' : 'text-ink-700')}>{v.bp || '—'}</td>
                              <td className="num px-1 py-1 text-[13px] text-ink-700">{v.pulse || '—'}</td>
                              <td className={cn('num px-1 py-1 text-[13px]', bad && v.temp ? 'font-bold text-danger-600' : 'text-ink-700')}>{v.temp || '—'}</td>
                              <td className="num px-1 py-1 text-[13px] text-ink-700">{v.breath || '—'}</td>
                              <td className={cn('num px-1 py-1 text-[13px]', bad && v.sugar ? 'font-bold text-danger-600' : 'text-ink-700')}>{v.sugar || '—'}</td>
                              <td className="num px-1 py-1 text-[13px] text-ink-700">{v.weight || '—'}</td>
                            </>
                          )}
                          <td className="px-1 py-1 text-center">
                            {bad ? (
                              <span
                                data-vital-warn
                                title={warn}
                                className="inline-flex max-w-[104px] flex-col items-center rounded-md bg-danger-600 px-1 py-[2px] text-[10.5px] font-extrabold leading-tight text-white"
                              >
                                정상범위 밖
                                <span className="font-bold text-danger-100">확인 필요</span>
                              </span>
                            ) : null}
                          </td>
                        </tr>
                      )
                    }),
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-ink-200 p-4">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-ink-800">주간 특이사항 및 조치</span>
                {editing ? (
                  <span className="flex gap-1.5">
                    <AIBtn label="기록으로 작성" kind="nurse" onClick={generateSpecial} />
                    <AIBtn label="AI 다듬기" onClick={() => setAi(true)} />
                  </span>
                ) : null}
              </div>
              {editing ? (
                <Area value={week.special} onChange={setWeekSpecial} rows={3} placeholder="이상 수치·통증·투약 부작용·진료 연계 내용을 기록합니다." />
              ) : (
                <p className="whitespace-pre-line rounded-xl bg-ink-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-700">{week.special || '기록된 특이사항이 없습니다.'}</p>
              )}
              <div className="mt-2 flex items-center justify-between text-[12.5px] text-ink-600">
                <span>측정자 {staffName(state, week.author)} · 3-1 건강관리 기록지와 같은 값을 씁니다.</span>
                {editing ? (
                  <Btn
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      setEditing(false)
                      const todayBad = (nurseDay(todayISO())?.vitals ?? []).filter((x) => ABNORMAL(x) && (x.bp || x.temp || x.sugar || x.pulse))
                      setFlash(todayBad.length ? '저장했어요 (정상범위 밖 — 확인 필요)' : '활력징후·특이사항을 저장했습니다.')
                    }}
                  >
                    저장
                  </Btn>
                ) : null}
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-600">
                입력칸의 흐린 글씨는 <b className="text-ink-800">지난번에 잰 값(직전 값)</b>입니다. 정상범위를 벗어나면 저장 전부터 붉게
                표시되고 「정상범위 밖 — 확인 필요」 배지가 붙습니다 (수축기 90~139 · 이완기 50~89 · 체온 35.0~37.2℃ · 맥박 56~99 · 혈당 71~179).
              </p>
            </div>
          </Card>
        </>
      ) : (
        <VisitPanel rid={rid} />
      )}

      <AIDialog
        open={ai}
        title="주간 특이사항 다듬기"
        before={week.special}
        after={polish(week.special, 'nurse')}
        onApply={(v) => {
          setWeekSpecial(v)
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />
    </>
  )
}

/* ══════════════════════════ 투약 ══════════════════════════ */

export function MedPanel({ rid }: { rid: string }) {
  const { state, update, setFlash, printDoc, today, askReason } = useStore()
  const meds = state.meds.filter((m) => m.rid === rid)
  const days = useMemo(() => weekDates(startOfWeek(todayISO())), [])
  const [form, setForm] = useState<MedOrder | null>(null)
  const [editing, setEditing] = useState(false)
  const canEdit = access(state, 'nurse').canWrite
  const resident = state.residents.find((r) => r.id === rid)

  const blank = (): MedOrder => ({
    id: `md${Date.now()}`,
    rid,
    drug: '',
    dose: '',
    route: '경구',
    times: ['08:00'],
    from: todayISO(),
    to: addDays(todayISO(), 30),
    hospital: '한빛요양병원',
    note: '',
    author: state.session?.userId ?? '직3',
  })

  const toggle = (orderId: string, date: string, time: string) =>
    update((d) => {
      const key = `${orderId}|${date}`
      const cur = d.medChecks[key] ?? []
      d.medChecks[key] = cur.includes(time) ? cur.filter((x) => x !== time) : [...cur, time]
    })

  const save = () => {
    if (!form) return
    if (!form.drug.trim()) {
      setFlash('약품명을 입력해 주세요.')
      return
    }
    /* 이미 등록된 처방을 고치는 경우 — 사유를 남기고 변경 이력에 쌓는다 */
    if (editing && state.meds.some((m) => m.id === form.id)) {
      askReason({
        title: '투약 처방 수정 사유',
        sub: `${resident?.name ?? rid} · ${form.drug} 처방을 고칩니다. 남긴 사유는 하루 마감(2-8)의 변경 이력에 그대로 남습니다.`,
        label: '수정 사유',
        placeholder: '예) 처방전 재발급으로 1회 투약량을 1정에서 2정으로 고쳤습니다.',
        onOk: (reason) => commit(reason),
      })
      return
    }
    commit()
  }

  const commit = (reason?: string) => {
    if (!form) return
    const before = state.meds.find((m) => m.id === form.id)
    update((d) => {
      const i = d.meds.findIndex((m) => m.id === form.id)
      if (i >= 0) d.meds[i] = form
      else d.meds.push(form)
      if (reason) {
        logEdit(d, {
          by: state.session?.userId ?? '직2',
          target: `3-2 투약기록 · ${rid} · ${form.drug}`,
          rid,
          action: '수정',
          reason,
          before: before ? `${before.dose} · ${before.times.join(',')}` : undefined,
          after: `${form.dose} · ${form.times.join(',')}`,
        })
      }
    })
    setForm(null)
    setFlash(reason ? '처방을 수정하고 사유를 변경 이력에 남겼습니다.' : editing ? '투약 처방을 수정했습니다.' : '투약 처방을 등록했습니다.')
  }

  const allTimes = Array.from(new Set(meds.flatMap((m) => m.times))).sort()
  const rate = (() => {
    let total = 0
    let done = 0
    days.forEach((d) => meds.forEach((m) => {
      if (d < m.from || d > m.to) return
      m.times.forEach((t) => {
        total += 1
        if ((state.medChecks[`${m.id}|${d}`] ?? []).includes(t)) done += 1
      })
    }))
    return total ? Math.round((done / total) * 100) : 0
  })()

  const print = () =>
    printDoc(
      <PrintPage title="투약 체크리스트" sub={`${resident?.name ?? rid} · ${days[0]} ~ ${days[6]}`}>
        <table className="w-full border-collapse text-[8px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '150px' }}>약품 / 용량</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '44px' }}>경로</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '40px' }}>시각</th>
              {days.map((d) => (
                <th key={d} className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">
                  {DOW[dowIdx(d)]} {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {meds.map((m) =>
              m.times.map((t, ti) => (
                <tr key={`${m.id}-${t}`}>
                  {ti === 0 ? (
                    <td className="border border-neutral-500 px-1 py-0.5" rowSpan={m.times.length}>
                      {m.drug} · {m.dose}
                      <div className="text-[7px] text-neutral-600">{m.note}</div>
                    </td>
                  ) : null}
                  {ti === 0 ? (
                    <td className="border border-neutral-500 px-1 py-0.5 text-center" rowSpan={m.times.length}>{m.route}</td>
                  ) : null}
                  <td className="border border-neutral-500 px-1 py-0.5 text-center">{t}</td>
                  {days.map((d) => (
                    <td key={d} className="border border-neutral-500 px-1 py-0.5 text-center">
                      {(state.medChecks[`${m.id}|${d}`] ?? []).includes(t) ? '✓' : ''}
                    </td>
                  ))}
                </tr>
              )),
            )}
          </tbody>
        </table>
        <div className="mt-1 text-[8.5px]">주간 투약 이행률 {rate}% · 투약자 {state.staff.find((s) => s.id === state.session?.userId)?.name ?? '—'}</div>
      </PrintPage>,
    )

  return (
    <>
      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="처방 약품" value={meds.length} unit="건" />
        <Stat label="1일 투약 횟수" value={meds.reduce((a, m) => a + m.times.length, 0)} unit="회" tone="blue" />
        <Stat label="주간 이행률" value={rate} unit="%" tone={rate >= 90 ? 'brand' : 'warn'} />
        <Stat label="투약 시간" value={allTimes.length} unit="개" />
      </div>

      <Card>
        <CardHead
          title="투약 처방"
          sub="처방별 투약 시각을 정하면 아래 체크리스트에 자동으로 칸이 생깁니다."
          icon={<Icon.doc />}
          right={
            <>
              <Btn size="sm" onClick={print}>
                <Icon.print className="h-3.5 w-3.5" /> 체크리스트 출력
              </Btn>
              <Btn size="sm" variant="primary" disabled={!canEdit} onClick={() => { setEditing(false); setForm(blank()) }}>
                <Icon.plus className="h-3.5 w-3.5" /> 처방 추가
              </Btn>
            </>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                <th className="px-2 py-2 font-semibold">약품</th>
                <th className="w-[80px] px-2 py-2 font-semibold">용량</th>
                <th className="w-[64px] px-2 py-2 font-semibold">경로</th>
                <th className="w-[120px] px-2 py-2 font-semibold">투약 시각</th>
                <th className="w-[176px] px-2 py-2 font-semibold">기간</th>
                <th className="w-[110px] px-2 py-2 font-semibold">처방기관</th>
                <th className="w-[96px] px-2 py-2 text-center font-semibold">관리</th>
              </tr>
            </thead>
            <tbody>
              {meds.map((m) => (
                <tr key={m.id} className="row-hover border-b border-ink-100">
                  <td className="px-2 py-1.5">
                    <div className="font-semibold text-ink-800">{m.drug}</div>
                    <div className="text-[11.5px] text-ink-600">{m.note}</div>
                  </td>
                  <td className="px-2 py-1.5 text-ink-700">{m.dose}</td>
                  <td className="px-2 py-1.5">
                    <Badge tone="blue">{m.route}</Badge>
                  </td>
                  <td className="px-2 py-1.5 text-ink-700">{m.times.join(', ')}</td>
                  <td className="num px-2 py-1.5 text-[12.5px] text-ink-800">{m.from} ~ {m.to}</td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-800">{m.hospital}</td>
                  <td className="px-2 py-1.5 text-center">
                    <div className="flex justify-center gap-1">
                      <button
                        onClick={() => { setEditing(true); setForm(m) }}
                        className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50"
                      >
                        수정
                      </button>
                      <button
                        onClick={() => {
                          askReason({
                            title: '투약 처방 삭제 사유',
                            sub: `${m.drug} 처방을 삭제합니다. 삭제 사유는 변경 이력에 남고, 이미 찍은 투약 체크는 그대로 보존됩니다.`,
                            label: '삭제 사유',
                            placeholder: '예) 처방이 종료되어 목록에서 지웠습니다.',
                            okText: '사유 남기고 삭제',
                            onOk: (reason) => {
                              update((d) => {
                                d.meds = d.meds.filter((x) => x.id !== m.id)
                                logEdit(d, {
                                  by: state.session?.userId ?? '직2',
                                  target: `3-2 투약기록 · ${rid} · ${m.drug}`,
                                  rid,
                                  action: '취소',
                                  reason,
                                  before: `${m.dose} · ${m.times.join(',')}`,
                                })
                              })
                              setFlash('처방을 삭제하고 사유를 변경 이력에 남겼습니다.')
                            },
                          })
                        }}
                        className="rounded-md border border-danger-200 px-1.5 py-0.5 text-[12px] font-semibold text-danger-600 hover:bg-danger-50"
                      >
                        삭제
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!meds.length ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-[13px] text-ink-600">등록된 투약 처방이 없습니다.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-3">
        <CardHead title="이번 주 투약 체크" sub="투약 후 칸을 눌러 체크합니다" icon={<Icon.check />} right={<Badge tone={rate >= 90 ? 'brand' : 'warn'}>이행률 {rate}%</Badge>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-[12px] text-ink-700">
                <th className="px-2 py-2 text-left font-semibold">약품 / 시각</th>
                {days.map((d) => (
                  <th key={d} className={cn('px-1 py-2 text-center font-semibold', d === todayISO() && 'bg-brand-50/60 text-brand-700')}>
                    {DOW[dowIdx(d)]} {d.slice(5).replace('-', '.')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {meds.flatMap((m) =>
                m.times.map((t) => (
                  <tr key={`${m.id}-${t}`} className="border-b border-ink-100">
                    <td className="px-2 py-1">
                      <span className="text-[12.5px] font-semibold text-ink-800">{m.drug}</span>
                      <span className="num ml-1 text-[12px] text-ink-600">{t}</span>
                    </td>
                    {days.map((d) => {
                      const on = (state.medChecks[`${m.id}|${d}`] ?? []).includes(t)
                      const active = d >= m.from && d <= m.to
                      return (
                        <td key={d} className="p-0 text-center">
                          <button
                            disabled={!active || !canEdit}
                            onClick={() => toggle(m.id, d, t)}
                            className={cn(
                              'grid h-8 w-full place-items-center text-[13px] font-bold transition',
                              on ? 'bg-brand-50 text-brand-700' : active ? 'text-ink-200 hover:bg-ink-50' : 'bg-ink-50/60 text-ink-200',
                            )}
                          >
                            {on ? '✓' : active ? '·' : ''}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                )),
              )}
              {!meds.length ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-[13px] text-ink-600">처방을 먼저 등록해 주세요.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? '투약 처방 수정' : '투약 처방 추가'}
        sub={resident ? `${resident.name} · ${resident.grade}` : ''}
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="약품명" className="sm:col-span-2">
              <Inp value={form.drug} onChange={(v) => setForm({ ...form, drug: v })} placeholder="예) 혈압강하제(가상품)" />
            </Field>
            <Field label="1회 투약량">
              <Inp value={form.dose} onChange={(v) => setForm({ ...form, dose: v })} placeholder="1정" />
            </Field>
            <Field label="경로">
              <Pick size="sm" value={form.route} onPick={(v) => setForm({ ...form, route: v })} options={['경구', '주사', '외용', '흡입'].map((r) => ({ value: r, label: r }))} />
            </Field>
            <Field label="투약 시각" hint="여러 개는 쉼표로 구분합니다." className="sm:col-span-2">
              <Inp
                value={form.times.join(', ')}
                onChange={(v) => setForm({ ...form, times: v.split(',').map((x) => x.trim()).filter(Boolean) })}
                placeholder="08:00, 12:00, 20:00"
              />
            </Field>
            <Field label="시작일">
              <Inp type="date" value={form.from} onChange={(v) => setForm({ ...form, from: v })} />
            </Field>
            <Field label="종료일">
              <Inp type="date" value={form.to} onChange={(v) => setForm({ ...form, to: v })} />
            </Field>
            <Field label="처방기관">
              <Inp value={form.hospital} onChange={(v) => setForm({ ...form, hospital: v })} />
            </Field>
            <Field label="투약자">
              <Sel
                value={form.author}
                onChange={(v) => setForm({ ...form, author: v })}
                options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
              />
            </Field>
            <Field label="주의사항" className="sm:col-span-2">
              <Inp value={form.note} onChange={(v) => setForm({ ...form, note: v })} placeholder="식후 30분, 혈압 측정 후 투약 등" />
            </Field>
          </div>
        ) : null}
      </Modal>
    </>
  )
}

/* ══════════════════════════ 진료·응급 ══════════════════════════ */

function VisitPanel({ rid }: { rid: string }) {
  const { state, update, setFlash, printDoc, today } = useStore()
  const visits = (state.records['m-3-8'] ?? []).filter((r) => r.rid === rid)
  const emergencies = (state.records['m-3-1-4'] ?? []).filter((r) => r.rid === rid)
  const [kind, setKind] = useState<'visit' | 'emergency'>('visit')
  const [form, setForm] = useState<MenuRecord | null>(null)
  const resident = state.residents.find((r) => r.id === rid)

  const blankVisit = (): MenuRecord => ({
    id: `v${Date.now()}`,
    rid,
    values: { date: todayISO(), kind: '외래', hospital: '한빛요양병원', reason: '', result: '', author: state.session?.userId ?? '직3' },
  })
  const blankEmerg = (): MenuRecord => ({
    id: `e${Date.now()}`,
    rid,
    values: { date: todayISO(), situation: '', action: '', report: '직1', transport: '', author: state.session?.userId ?? '직3' },
  })

  const save = () => {
    if (!form) return
    const screen = kind === 'visit' ? 'm-3-8' : 'm-3-1-4'
    update((d) => {
      d.records = d.records ?? {}
      const rows = d.records[screen] ?? []
      const i = rows.findIndex((r) => r.id === form.id)
      if (i >= 0) rows[i] = form
      else rows.unshift(form)
      d.records[screen] = rows
    })
    setForm(null)
    setFlash('저장했습니다.')
  }

  const print = () =>
    printDoc(
      <PrintPage title="진료·응급 이송 기록" sub={`${resident?.name ?? rid} · ${state.orgInfo.name}`}>
        <div className="mb-2 text-[11px] font-bold">1. 병의원 진료 내역</div>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '70px' }}>진료일</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '56px' }}>구분</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '110px' }}>병원</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">사유·처방</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '52px' }}>작성</th>
            </tr>
          </thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.id}>
                <td className="border border-neutral-500 px-1 py-0.5 text-center">{v.values.date}</td>
                <td className="border border-neutral-500 px-1 py-0.5 text-center">{v.values.kind}</td>
                <td className="border border-neutral-500 px-1 py-0.5">{v.values.hospital}</td>
                <td className="border border-neutral-500 px-1 py-0.5">{v.values.reason}</td>
                <td className="border border-neutral-500 px-1 py-0.5 text-center">{v.values.author}</td>
              </tr>
            ))}
            {!visits.length ? <tr><td colSpan={5} className="border border-neutral-500 px-1 py-2 text-center">기록 없음</td></tr> : null}
          </tbody>
        </table>
        <div className="mb-2 mt-3 text-[11px] font-bold">2. 응급상황 발생·이송 기록</div>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '70px' }}>발생일</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">상황</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">조치·이송</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '70px' }}>보고</th>
            </tr>
          </thead>
          <tbody>
            {emergencies.map((e) => (
              <tr key={e.id}>
                <td className="border border-neutral-500 px-1 py-0.5 text-center">{e.values.date}</td>
                <td className="border border-neutral-500 px-1 py-0.5">{e.values.situation}</td>
                <td className="border border-neutral-500 px-1 py-0.5">{e.values.action}</td>
                <td className="border border-neutral-500 px-1 py-0.5 text-center">{e.values.report}</td>
              </tr>
            ))}
            {!emergencies.length ? <tr><td colSpan={4} className="border border-neutral-500 px-1 py-2 text-center">기록 없음</td></tr> : null}
          </tbody>
        </table>
      </PrintPage>,
    )

  return (
    <>
      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-ink-100 p-0.5">
            <button onClick={() => setKind('visit')} className={cn('tab', kind === 'visit' && 'tab-active')}>병의원 진료</button>
            <button onClick={() => setKind('emergency')} className={cn('tab', kind === 'emergency' && 'tab-active')}>응급 이송</button>
          </div>
          <span className="text-[12.5px] text-ink-600">{kind === 'visit' ? '3-3 진료내역' : '3-1-4 응급상황'}과 같은 기록을 씁니다.</span>
          <div className="ml-auto flex gap-1.5">
            <Btn size="sm" onClick={print}>
              <Icon.print className="h-3.5 w-3.5" /> 출력
            </Btn>
            <Btn size="sm" variant="primary" onClick={() => setForm(kind === 'visit' ? blankVisit() : blankEmerg())}>
              <Icon.plus className="h-3.5 w-3.5" /> {kind === 'visit' ? '진료 기록' : '응급 기록'}
            </Btn>
          </div>
        </div>
      </Card>

      <Card>
        <CardHead
          title={kind === 'visit' ? '병의원 진료 내역' : '응급상황 발생·이송'}
          sub={resident ? `${resident.name} · ${resident.grade}` : ''}
          icon={<Icon.doc />}
          right={<Badge tone="gray">{kind === 'visit' ? visits.length : emergencies.length}건</Badge>}
        />
        <div className="divide-y divide-ink-100">
          {(kind === 'visit' ? visits : emergencies).map((r) => (
            <div key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-2.5">
              <span className="num w-[86px] shrink-0 text-[13px] font-semibold text-ink-700">{r.values.date}</span>
              <span className="shrink-0">
                <Badge tone={kind === 'visit' ? 'blue' : 'danger'}>{kind === 'visit' ? r.values.kind : '응급'}</Badge>
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-ink-800">{kind === 'visit' ? r.values.hospital : r.values.situation}</div>
                <div className="mt-0.5 text-[12.5px] leading-snug text-ink-700">{kind === 'visit' ? r.values.reason : `${r.values.action} ${r.values.transport ?? ''}`}</div>
              </div>
              <span className="text-[12px] text-ink-600">{r.values.author}</span>
              <button
                onClick={async () => {
                  if (!await askConfirm('이 기록을 삭제할까요?')) return
                  const screen = kind === 'visit' ? 'm-3-8' : 'm-3-1-4'
                  update((d) => {
                    d.records[screen] = (d.records[screen] ?? []).filter((x) => x.id !== r.id)
                  })
                  setFlash('삭제했습니다.')
                }}
                className="rounded-md border border-danger-200 px-1.5 py-0.5 text-[12px] font-semibold text-danger-600 hover:bg-danger-50"
              >
                삭제
              </button>
            </div>
          ))}
          {!(kind === 'visit' ? visits : emergencies).length ? (
            <div className="px-4 py-10 text-center text-[13px] text-ink-600">기록이 없습니다.</div>
          ) : null}
        </div>
      </Card>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={kind === 'visit' ? '병의원 진료 기록' : '응급상황 기록'}
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>저장</Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="일자">
              <Inp type="date" value={form.values.date} onChange={(v) => setForm({ ...form, values: { ...form.values, date: v } })} />
            </Field>
            {kind === 'visit' ? (
              <>
                <Field label="진료 구분">
                  <Pick size="sm" value={form.values.kind} onPick={(v) => setForm({ ...form, values: { ...form.values, kind: v } })} options={['촉탁', '가정간호', '외래', '입원', '퇴원'].map((x) => ({ value: x, label: x }))} />
                </Field>
                <Field label="병원명">
                  <Inp value={form.values.hospital} onChange={(v) => setForm({ ...form, values: { ...form.values, hospital: v } })} />
                </Field>
                <Field label="작성자">
                  <Sel value={form.values.author} onChange={(v) => setForm({ ...form, values: { ...form.values, author: v } })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
                </Field>
                <Field label="진료 사유·처방" className="sm:col-span-2">
                  <Area value={form.values.reason} onChange={(v) => setForm({ ...form, values: { ...form.values, reason: v } })} rows={3} />
                </Field>
              </>
            ) : (
              <>
                <Field label="보고 대상">
                  <Sel value={form.values.report} onChange={(v) => setForm({ ...form, values: { ...form.values, report: v } })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
                </Field>
                <Field label="이송 병원">
                  <Inp value={form.values.transport ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, transport: v } })} placeholder="한빛요양병원 응급실" />
                </Field>
                <Field label="상황" className="sm:col-span-2">
                  <Area value={form.values.situation} onChange={(v) => setForm({ ...form, values: { ...form.values, situation: v } })} rows={2} />
                </Field>
                <Field label="조치·이송 경과" className="sm:col-span-2">
                  <Area value={form.values.action} onChange={(v) => setForm({ ...form, values: { ...form.values, action: v } })} rows={3} />
                </Field>
              </>
            )}
          </div>
        ) : null}
      </Modal>
    </>
  )
}
