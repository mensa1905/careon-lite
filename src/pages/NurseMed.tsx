import { useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'
import { Badge, Btn, Card, CardHead, Icon, Inp, Stat } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction } from '../lib/permissions'
import { PrintPage } from '../components/PrintDocs'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { openAttach, readAttachFile } from '../components/MultiAttach'
import { putAttach } from '../lib/fileStore'
import { cn } from '../lib/cn'
import { DOW, dowIdx, todayISO } from '../lib/date'
import {
  MED_GROUPS,
  countOn,
  groupTimings,
  medPlanOf,
  monthData,
  newRow,
  rowsInGroup,
  rowsOf,
  stopOn,
  type MonthData,
  type DayCell,
} from '../lib/medPlan'
import type { MedGroupKey, MedPlanSheet, MedRxRow, MedSlotVal } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 3-2 투약기록 — 2026년 간호기록지 「[평가지표-28] 투약 및 약품관리」 원본 양식
 *  · 실제 종이 양식처럼 시간대(아침·점심·저녁·취침·필요시)마다 처방과 줄을 여러 개 둔다.
 *  · 처방과 줄마다 시작일·시작 잔여 개수를 적으면 1일 1개씩 자동 차감된다(0에서 멈춤).
 *  · 병원입원 등 중지 기간에는 차감하지 않고 사유를 표시하며, 그날 숫자를 적으면 그날부터 다시 센다.
 *  · 2026-12-10 사용자 지시 — 투약시간 «자동 채우기»는 없앴다. 그 시간대 칸에 직접 적은 시각만 남는다.
 *  · 제공자 서명은 시간대마다 한 칸 — 아침·점심·저녁·취침·필요 시 제공자 칸을
 *    각각 눌러 그 시간대만 서명하고, 한 시간대를 서명·취소해도 다른 시간대는 그대로 둔다.
 *  · 2026-12-12 사용자 지시 — 위는 <처방내역>, 아래는 <투약기록>으로 제목을 나눴다.
 *    <처방내역>은 그 달에 적은 처방만 보이고(달이 바뀌면 빈칸), <투약기록>은 잔여가 0이 될 때까지
 *    달을 넘어 이어진다. 잔여가 0이 된 다음 날부터는 빈칸이고, 끝난 처방은 다음 달 표에서 빠진다.
 *    <자동 차감 중지>는 <투약기록> 제목 바로 밑에 둔다.
 * ──────────────────────────────────────────────────────────── */

const SEGMENTS = [
  { key: 1, label: '1~10일', from: 1, to: 10 },
  { key: 2, label: '11~20일', from: 11, to: 20 },
  { key: 3, label: '21~31일', from: 21, to: 31 },
]

const ME = () => todayISO()

export function NurseMedPage() {
  const { state, rid, update, setFlash, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const today = ME()
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }))
  const [seg, setSeg] = useState(() => (Number(today.slice(8)) > 20 ? 3 : Number(today.slice(8)) > 10 ? 2 : 1))
  const [mDay, setMDay] = useState(() => Number(today.slice(8)))
  const gate = useEditGate()
  const editing = gate.editing
  const ymText = `${ym.y}-${String(ym.m).padStart(2, '0')}`
  useResetEditOn(`${rid}|${ymText}`, editing, gate.cancel)

  const data = useMemo(() => monthData(state, rid, ymText, today), [state, rid, ymText, today])
  const plan = medPlanOf(state, rid)
  /** <투약기록> 표에 보이는 줄 — 이번 달 처방 + 지난달에서 이어지는 처방 */
  const rows = data.rows
  /** 이번 달 <처방내역>에 적은 줄 — 달이 바뀌면 빈칸에서 새로 적는다 */
  const rxRows = data.rxRows
  const segDays = data.days.filter((d) => Number(d.date.slice(8)) >= (SEGMENTS.find((s) => s.key === seg)?.from ?? 1) && Number(d.date.slice(8)) <= (SEGMENTS.find((s) => s.key === seg)?.to ?? 31))
  const hasData = rxRows.length > 0 || rows.length > 0 || Object.keys(data.month.days ?? {}).length > 0 || !!data.month.note.trim()
  const acc = docAction(state, 'nurse-med', hasData, resident?.staffId)
  const staffName = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? ''
  /** 그 시간대(아침·점심·저녁·취침·필요 시) 제공자 서명 — 시간대마다 따로 남긴다 */
  const groupSigners = (d: string, g: MedGroupKey) => recordSigners(state, 'nurse-med', `${rid}|${d}|${g}`)
  /** 인쇄·화면 공통 — 그 시간대의 전/후 투약시간(직접 적은 시각만) */
  const timeText = (d: DayCell, g: MedGroupKey) =>
    groupTimings(rows, g)
      .map((t) => {
        const v = d.partTimes[`${g}|${t}`] ?? ''
        return v ? (t ? `${t} ${v}` : v) : ''
      })
      .filter(Boolean)
      .join(' / ')
  const activeGroups = MED_GROUPS.filter((g) => rowsInGroup(rows, g.key).length > 0)
  /** 오늘 잔여가 남아 있는 처방 줄 수 — 「투약 중」 요약 */
  const todayCell = data.days.find((d) => d.date === today)
  const taking = todayCell ? rows.filter((r) => (todayCell.counts[r.id] ?? 0) > 0).length : 0
  const mDayCell = data.days.find((d) => Number(d.date.slice(8)) === mDay) ?? segDays[0]

  const touch = () => {
    if (!editing) {
      if (!acc.canWrite && !acc.canEdit) {
        setFlash(acc.lockReason)
        return false
      }
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 처방과·잔여 개수를 고치면 그날부터 자동 계산됩니다.')
    }
    return true
  }

  /** 처방과 줄 고치기 */
  const patchPlan = (fn: (p: MedPlanSheet) => void) => {
    if (!touch()) return
    update((s) => {
      const cur = s.medPlans?.[rid] ?? { rows: [], stops: [], memo: '' }
      const next: MedPlanSheet = {
        ...cur,
        rows: (cur.rows ?? []).map((r) => ({ ...r, anchors: { ...(r.anchors ?? {}) } })),
        stops: (cur.stops ?? []).map((x) => ({ ...x })),
      }
      if (!next.rows?.length && cur.slots) {
        /* 예전 저장본을 처음 고칠 때는 저장된 줄(모든 달)을 그대로 옮겨 둔다 */
        next.rows = rowsOf(plan, ymText).map((r) => ({ ...r, anchors: { ...(r.anchors ?? {}) } }))
      }
      fn(next)
      if (!s.medPlans) s.medPlans = {}
      s.medPlans[rid] = { ...next, updatedAt: new Date().toISOString() }
    })
  }
  const patchRow = (id: string, patch: Partial<MedRxRow>) =>
    patchPlan((p) => {
      p.rows = (p.rows ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r))
    })
  const addRow = (group: MedGroupKey) =>
    patchPlan((p) => {
      p.rows = [...(p.rows ?? []), newRow(group, ymText)]
      setFlash(`${MED_GROUPS.find((g) => g.key === group)?.label ?? ''} 처방과 줄을 추가했습니다. 처방과·시작 개수를 적어 주세요.`)
    })
  const removeRow = (id: string) =>
    patchPlan((p) => {
      p.rows = (p.rows ?? []).filter((r) => r.id !== id)
    })
  const setPlanMeta = (patch: Partial<MedPlanSheet>) => patchPlan((p) => Object.assign(p, patch))

  /** 그날 칸(개수·시간·제공자) */
  const setCell = (date: string, key: string, patch: MedSlotVal) => {
    if (!touch()) return
    update((s) => {
      const k = `${rid}|${ymText}`
      const cur = s.medMonths?.[k] ?? { days: {}, note: '' }
      const dd = date.slice(8)
      const row = { ...(cur.days?.[dd] ?? {}) }
      row[key] = { ...(row[key] ?? {}), ...patch }
      if (!s.medMonths) s.medMonths = {}
      s.medMonths[k] = { ...cur, days: { ...cur.days, [dd]: row } }
    })
  }
  const setCount = (date: string, row: MedRxRow, v: string) => {
    const digits = v.replace(/[^0-9]/g, '').slice(0, 3)
    setCell(date, row.id, { c: digits })
  }
  const setNote = (v: string) => {
    if (!touch()) return
    update((s) => {
      const k = `${rid}|${ymText}`
      const cur = s.medMonths?.[k] ?? { days: {}, note: '' }
      if (!s.medMonths) s.medMonths = {}
      s.medMonths[k] = { ...cur, note: v }
    })
  }

  /* 중지 기간 */
  const [stopFrom, setStopFrom] = useState(today)
  const [stopTo, setStopTo] = useState('')
  const [stopReason, setStopReason] = useState('병원입원')
  const addStop = () => {
    if (!stopFrom) return
    patchPlan((p) => {
      p.stops = [...(p.stops ?? []), { id: `stop-${Date.now()}`, from: stopFrom, to: stopTo || undefined, reason: stopReason.trim() || '중지' }]
    })
    setFlash(`${stopFrom}${stopTo ? `~${stopTo}` : '부터'} 자동 차감을 중지했습니다. (${stopReason || '중지'})`)
  }
  const removeStop = (id: string) => patchPlan((p) => (p.stops = (p.stops ?? []).filter((x) => x.id !== id)))

  /* 처방전 첨부 */
  const fileRef = useRef<HTMLInputElement>(null)
  const attach = async (f: File | undefined) => {
    if (!f) return
    if (!touch()) return
    const nf = await readAttachFile(f, { maxPdfBytes: 5 * 1024 * 1024 })
    if (!nf) {
      setFlash(`${f.name} — PDF(5MB까지)·JPG·PNG 파일만 첨부할 수 있습니다.`)
      return
    }
    const stored = await putAttach(nf)
    update((s) => {
      const cur = s.medPlans?.[rid] ?? { rows: [], stops: [], memo: '' }
      if (!s.medPlans) s.medPlans = {}
      s.medPlans[rid] = { ...cur, rx: stored, updatedAt: new Date().toISOString() }
    })
    setFlash('처방전을 첨부했습니다. (IndexedDB 보관)')
  }

  const monthLabel = `${ym.y}년 ${ym.m}월`
  const doPrint = () => {
    const printSegs = SEGMENTS.map((s) => ({
      ...s,
      days: data.days.filter((d) => Number(d.date.slice(8)) >= s.from && Number(d.date.slice(8)) <= s.to),
    }))
    printDoc(
      <>
        {printSegs.map((s) => (
          <PrintPage
            key={`pm-${s.key}`}
            title={`(${ym.m}월) 투약기록`}
            sub={`${resident.name} · ${resident.grade} · ${s.label} · [평가지표-28] 투약 및 약품관리`}
            wide
            approval="none"
          >
            <table className="w-full border-collapse text-[7.5px]">
              <tbody>
                <tr>
                  <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-left font-bold">수급자명</th>
                  <td className="w-[70px] border border-neutral-500 px-1 py-[1px]">{resident.name}</td>
                  <th className="w-[52px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-left font-bold">등급</th>
                  <td className="w-[52px] border border-neutral-500 px-1 py-[1px]">{resident.grade}</td>
                  <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-left font-bold">처방과</th>
                  <td className="border border-neutral-500 px-1 py-[1px]">
                    {MED_GROUPS.map((g) => {
                      const list = rowsInGroup(rows, g.key).filter((r) => r.dept)
                      return list.length ? `${g.label}: ${list.map((r) => (r.timing ? `${r.timing} ` : '') + r.dept).join(', ')}` : ''
                    })
                      .filter(Boolean)
                      .join(' / ') || '미등록'}
                  </td>
                  <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-left font-bold">중지</th>
                  <td className="border border-neutral-500 px-1 py-[1px]">
                    {(plan.stops ?? []).map((x) => `${x.from}${x.to ? `~${x.to}` : ''} ${x.reason}`).join(' · ') || '없음'}
                  </td>
                </tr>
              </tbody>
            </table>
            <table className="mt-1 w-full table-fixed border-collapse text-[7px]">
              <thead>
                <tr>
                  <th className="w-[72px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center font-bold">처방과</th>
                  <th className="w-[30px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">구분</th>
                  {s.days.map((d) => (
                    <th key={`ph-${d.date}`} className="border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">
                      {Number(d.date.slice(8))}일
                    </th>
                  ))}
                  <th className="w-[32px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">합계</th>
                </tr>
              </thead>
              <tbody>
                {MED_GROUPS.map((g) => {
                  const groupRows = rowsInGroup(rows, g.key)
                  if (!groupRows.length) return null
                  return (
                    <>
                      <tr key={`ph-g-${g.key}`}>
                        <td colSpan={3 + s.days.length} className="border border-neutral-500 bg-neutral-200 px-1 py-[1px] text-left font-bold">
                          {g.key === 'prn' ? plan.prnLabel || '필요 시 / 아침 식전' : g.label}
                        </td>
                      </tr>
                      {groupRows.map((r) => {
                        const tot = s.days.reduce((a, d) => a + (d.counts[r.id] ?? 0), 0)
                        return (
                          <tr key={`ph-r-${r.id}`}>
                            <td className="border border-neutral-500 px-1 py-[1px] text-center">{r.dept || '—'}</td>
                            <td className="border border-neutral-500 px-0 py-[1px] text-center">{r.timing || '—'}</td>
                            {s.days.map((d) => (
                              <td key={`pc-${d.date}-${r.id}`} className="num border border-neutral-500 px-0 py-[1px] text-center">
                                {d.counts[r.id] === null ? (d.stop ? '중지' : '') : d.counts[r.id]}
                              </td>
                            ))}
                            <td className="num border border-neutral-500 px-0 py-[1px] text-center font-bold">{tot || ''}</td>
                          </tr>
                        )
                      })}
                      <tr key={`ph-t-${g.key}`}>
                        <td colSpan={2} className="border border-neutral-500 bg-neutral-50 px-1 py-[1px] text-center text-[6.5px]">투약시간</td>
                        {s.days.map((d) => (
                          <td key={`pt-${d.date}-${g.key}`} className="num border border-neutral-500 px-0 py-[1px] text-center text-[6px]">{timeText(d, g.key)}</td>
                        ))}
                        <td className="border border-neutral-500" />
                      </tr>
                      <tr key={`ph-b-${g.key}`}>
                        <td colSpan={2} className="border border-neutral-500 bg-neutral-50 px-1 py-[1px] text-center text-[6.5px]">제공자</td>
                        {s.days.map((d) => (
                          <td key={`pb-${d.date}-${g.key}`} className="border border-neutral-500 px-0 py-[1px] text-center text-[6.5px]">
                            {groupSigners(d.date, g.key).length ? (
                              <SignerMarks signers={groupSigners(d.date, g.key)} height={9} showName={false} />
                            ) : (
                              staffName(d.bys[g.key])
                            )}
                          </td>
                        ))}
                        <td className="border border-neutral-500" />
                      </tr>
                    </>
                  )
                })}
                <tr>
                  <td colSpan={2} className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-left font-bold">일 합계(개)</td>
                  {s.days.map((d) => (
                    <td key={`pd-${d.date}`} className="num border border-neutral-500 px-0 py-[1px] text-center font-bold">
                      {rows.reduce((a, r) => a + (d.counts[r.id] ?? 0), 0) || ''}
                    </td>
                  ))}
                  <td className="num border border-neutral-500 px-0 py-[1px] text-center font-bold">{s.days.reduce((a, d) => a + rows.reduce((b, r) => b + (d.counts[r.id] ?? 0), 0), 0)}</td>
                </tr>
              </tbody>
            </table>
            <div className="mt-1 border border-neutral-500 px-1 py-[2px] text-[7px]">
              <b>[비고]</b> 의약품 폐기 정보 및 투약 시 특이사항 — {data.month.note || ''}
            </div>
          </PrintPage>
        ))}
      </>
    )
  }

  return (
    <>
      <PageHead
        no="3-2"
        title="투약기록"
        sign={false}
        desc="2026 간호기록지 「[평가지표-28] 투약 및 약품관리」 그대로입니다 — 위 <처방내역>은 그 달에 적은 처방만 보이고(달이 바뀌면 빈칸에서 새로 적습니다), 아래 <투약기록>은 잔여가 0이 될 때까지 달을 넘어 이어집니다. 처방과 줄마다 시작일·시작 개수를 적으면 1일 1개씩 자동 차감되고(시작일 당일도 1개 차감), 중지 기간은 차감하지 않습니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 투약기록 출력
          </Btn>
        }
      />

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 바로 아래 같은 자리(2026-12-10) */}
      <PeriodBar
        label="월간"
        right={
          <>
            <Badge tone="brand">{resident?.name} · {resident?.grade}</Badge>
            <Badge tone={data.near ? 'warn' : 'gray'}>오늘 잔여 {data.remain}개</Badge>
            {data.stopDays ? <Badge tone="danger">중지 {data.stopDays}일</Badge> : null}
          </>
        }
      >
        <PeriodNav
          text={monthLabel}
          onPrev={() => setYm((v) => (v.m === 1 ? { y: v.y - 1, m: 12 } : { ...v, m: v.m - 1 }))}
          onNext={() => setYm((v) => (v.m === 12 ? { y: v.y + 1, m: 1 } : { ...v, m: v.m + 1 }))}
          onCurrent={() => setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) })}
          currentLabel="이번 달"
          isCurrent={ymText === today.slice(0, 7)}
          prevLabel="이전 달"
          nextLabel="다음 달"
          currentTitle="이번 달로 이동"
          jump={{ mode: 'month', value: ymText, onPick: (v) => setYm({ y: Number(v.slice(0, 4)), m: Number(v.slice(5, 7)) }) }}
        />
      </PeriodBar>

      <DocToolbar
        editing={editing}
        hasData={hasData}
        onEdit={() => {
          if (!acc.canWrite && !acc.canEdit) {
            setFlash(acc.lockReason)
            return
          }
          gate.begin()
        }}
        onSave={() => {
          gate.save()
          setFlash('투약기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={
          <>
            <span>{resident?.name} · {resident?.grade}</span>
            <span className="num">{monthLabel}</span>
          </>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-ink-100 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-1 rounded-lg bg-ink-50 p-0.5">
            {SEGMENTS.map((s) => (
              <button
                key={`sg-${s.key}`}
                type="button"
                onClick={() => setSeg(s.key)}
                className={cn('rounded-md px-2.5 py-1 text-[12.5px] font-bold transition', seg === s.key ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-700 hover:text-ink-800')}
              >
                {s.label}
              </button>
            ))}
          </div>
          <Badge tone={data.stopDays ? 'warn' : 'gray'}>중지 {data.stopDays}일</Badge>
          <span className="ml-auto flex items-center gap-1">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,image/*"
              className="hidden"
              aria-label="처방전 파일"
              onChange={(e) => {
                void attach(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <Btn size="sm" onClick={() => fileRef.current?.click()}>
              <Icon.doc className="h-3.5 w-3.5" /> 처방전 {plan.rx ? '교체' : '첨부'}
            </Btn>
            {plan.rx ? (
              <button
                type="button"
                onClick={() => void openAttach(plan.rx)}
                className="rounded-lg border border-brand-300 bg-brand-50 px-2 py-1 text-[12px] font-bold text-brand-700 hover:bg-brand-100"
              >
                처방전 보기
              </button>
            ) : (
              <Badge tone="warn">처방전 미첨부</Badge>
            )}
          </span>
        </div>

        {/* 요약 — 실무에서 먼저 보는 네 가지 */}
        <div className="grid grid-cols-2 gap-2 border-b border-ink-100 px-3 py-2.5 sm:grid-cols-4 sm:px-4">
          <Stat label="이번 달 처방내역" value={rxRows.length} unit="줄" tone="blue" />
          <Stat label="투약 중(잔여>0)" value={taking} unit="건" tone={taking ? 'brand' : 'gray'} />
          <Stat label="현재 잔여 약" value={data.remain} unit="개" tone={data.near ? 'warn' : 'brand'} />
          <Stat label="0개 임박·소진" value={data.near} unit="건" tone={data.near ? 'danger' : 'gray'} />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 bg-brand-50/30 px-3 py-1.5 text-[12px] text-ink-800 sm:px-4">
          <span>
            오늘 투약 체크 <b className="num text-brand-700">{data.checkedGroups}</b>/{activeGroups.length} 시간대
          </span>
          <span className="text-ink-500">·</span>
          <span>잔여 0이 된 다음 날부터 빈칸 · 중지 기간은 차감 없음 · 칸에 숫자를 적으면 그날은 그 숫자, 다음 날부터 다시 1개씩</span>
          {data.carried.length ? (
            <>
              <span className="text-ink-500">·</span>
              <b className="text-warn-800">지난달에서 이어지는 처방 {data.carried.length}줄</b>
            </>
          ) : null}
          <span className="ml-auto text-[11.5px] text-ink-600">잔여는 오늘 기준</span>
        </div>

        {/* <처방내역> — 이번 달에 적은 처방만 */}
        <FormGate editing={editing} hint={false}>
          <div className="border-b border-ink-100 px-3 py-2.5 sm:px-4">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[14px] font-extrabold text-ink-900">&lt;처방내역&gt;</span>
              <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700">[평가지표-28]</span>
              <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[10.5px] font-bold text-brand-800">{monthLabel}에 적은 처방</span>
            </div>
            <p className="mb-1.5 text-[11.5px] leading-relaxed text-ink-600">
              처방내역은 달마다 새로 적습니다 — 달이 바뀌면 이 칸은 빈칸이 되고, 그 달에 적은 처방만 보입니다. 처방과마다 시작일과
              시작 개수를 적으면 하루 1개씩 줄어들며(시작일 당일에도 1개가 빠져 40개를 적으면 시작일 잔여는 39개), 잔여가 0이 될 때까지
              아래 &lt;투약기록&gt;에 이어집니다.
            </p>
            {data.carried.length ? (
              <p className="mb-1.5 rounded-lg border border-warn-200 bg-warn-50/70 px-2 py-1 text-[11.5px] font-semibold text-warn-800">
                지난달에서 이어지는 처방 {data.carried.length}줄
                {data.carried.map((r) => ` · ${r.dept || '처방과 미입력'}${r.timing ? `(${r.timing})` : ''}`).join('')}
                — 잔여가 남아 아래 &lt;투약기록&gt;에 계속 표시됩니다(처방내역은 이번 달에 적은 것만).
              </p>
            ) : null}
            <div className="space-y-2">
              {MED_GROUPS.map((g) => {
                const groupRows = rowsInGroup(rxRows, g.key)
                return (
                  <div key={`pl-${g.key}`} className="rounded-xl border border-ink-200 bg-white">
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-100 bg-ink-50/70 px-2 py-1">
                      <b className="text-[12px] text-ink-700">
                        {g.key === 'prn' ? (
                          <input
                            value={plan.prnLabel ?? '필요 시 / 아침 식전'}
                            readOnly={!editing}
                            onChange={(e) => setPlanMeta({ prnLabel: e.target.value.slice(0, 20) })}
                            aria-label="필요 시 구분명"
                            className="w-[132px] rounded border border-transparent bg-transparent px-1 text-[12px] font-bold text-ink-700 read-only:bg-transparent hover:border-ink-200 focus:border-brand-400 focus:bg-white focus:outline-none"
                          />
                        ) : (
                          g.label
                        )}
                      </b>
                      <span className="text-[10.5px] text-ink-600">{g.hint}</span>
                      <Badge tone={groupRows.length ? 'gray' : 'warn'}>{groupRows.length}줄</Badge>
                      {editing ? (
                        <button
                          type="button"
                          onClick={() => addRow(g.key)}
                          className="ml-auto rounded-md border border-brand-300 bg-brand-50 px-1.5 py-[2px] text-[11.5px] font-bold text-brand-700 hover:bg-brand-100"
                        >
                          + 처방과 추가
                        </button>
                      ) : null}
                    </div>
                    {groupRows.length ? (
                      <div className="divide-y divide-ink-100">
                        {groupRows.map((r) => (
                          <div key={`pr-${r.id}`} className="flex flex-wrap items-center gap-1.5 px-2 py-1.5">
                            {g.timings.length > 1 || g.key === 'bed' ? (
                              <select
                                value={r.timing}
                                disabled={!editing}
                                onChange={(e) => patchRow(r.id, { timing: e.target.value as '전' | '후' | '' })}
                                aria-label={`${g.label} ${r.dept || '처방과'} 전후`}
                                className="h-[26px] w-[52px] rounded-md border border-ink-200 bg-white px-1 text-[11.5px] font-semibold disabled:border-transparent disabled:bg-transparent"
                              >
                                {g.timings.map((t) => (
                                  <option key={t} value={t}>
                                    {t || '—'}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="w-[52px] text-center text-[11.5px] text-ink-600">{r.timing || '—'}</span>
                            )}
                            <input
                              value={r.dept}
                              readOnly={!editing}
                              onChange={(e) => patchRow(r.id, { dept: e.target.value.slice(0, 20) })}
                              placeholder="처방과 (예: 내과)"
                              aria-label={`${g.label} 처방과`}
                              className="h-[26px] min-w-[92px] flex-1 rounded-md border border-ink-200 px-1.5 text-[12px] read-only:border-transparent read-only:bg-transparent"
                            />
                            <label className="flex items-center gap-1 text-[11px] text-ink-700">
                              시작일
                              <Inp
                                type="date"
                                value={r.startDate}
                                readOnly={!editing}
                                onChange={(v) => patchRow(r.id, { startDate: v })}
                                ariaLabel={`${r.dept || g.label} 시작일`}
                                className="num w-[128px] shrink-0 px-1 py-0 text-[11.5px]"
                              />
                            </label>
                            <label className="flex items-center gap-1 text-[11px] text-ink-700">
                              시작
                              <input
                                value={String(r.startCount ?? '')}
                                readOnly={!editing}
                                onChange={(e) => patchRow(r.id, { startCount: Number(e.target.value.replace(/[^0-9]/g, '').slice(0, 3)) || 0 })}
                                inputMode="numeric"
                                aria-label={`${r.dept || g.label} 시작 개수`}
                                className="num h-[26px] w-[46px] rounded-md border border-ink-200 px-1 text-center text-[12px] font-bold read-only:border-transparent read-only:bg-transparent"
                              />
                              개
                            </label>
                            {editing ? (
                              <button
                                type="button"
                                onClick={() => removeRow(r.id)}
                                className="rounded-md px-1.5 py-1 text-[11.5px] font-bold text-danger-600 hover:bg-danger-50"
                              >
                                삭제
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="px-2 py-2 text-[11.5px] text-ink-600">
                        이번 달 처방내역이 없습니다. {editing ? '[+ 처방과 추가]로 이번 달 처방을 적으세요.' : '[수정]에서 추가할 수 있습니다.'}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* 2026-12-10 사용자 지시 — 「투약시간 자동 설정」 상자는 없앴다(투약시간은 표 칸에 직접 적는다). */}
          </div>
        </FormGate>

        {/* <투약기록> — 일별 잔여 개수·투약시간·제공자 (2026-12-12 사용자 지시로 제목을 세움) */}
        <div className="border-t border-ink-200 px-3 pb-1 pt-2.5 sm:px-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[14px] font-extrabold text-ink-900">&lt;투약기록&gt;</span>
            <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700">[평가지표-28]</span>
            <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[10.5px] font-bold text-brand-800">연속 기록 · {monthLabel}</span>
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600">
            지난달 처방도 잔여가 남아 있으면 이 달 1일로 이어져 1개씩 줄어들고, 잔여가 0이 된 다음 날부터는 빈칸입니다. 잔여가 0으로
            끝난 처방은 다음 달 &lt;투약기록&gt;에 처방과 정보까지 보이지 않습니다.
            {data.carried.length ? ` 지난달에서 이어지는 처방 ${data.carried.length}줄이 표에 함께 있습니다.` : ''}
          </p>
        </div>

        {/* 자동 차감 중지 — <투약기록> 제목 바로 밑 (2026-12-12 사용자 지시) */}
        <FormGate editing={editing} hint={false}>
          <div className="mx-3 mb-2 rounded-xl border border-ink-200 bg-white px-2 py-2 sm:mx-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <b className="text-[12px] text-ink-700">자동 차감 중지</b>
              <span className="text-[11px] text-ink-600">병원입원 등 — 중지 기간은 개수가 줄지 않습니다.</span>
              <Inp
                type="date"
                value={stopFrom}
                onChange={setStopFrom}
                ariaLabel="중지 시작일"
                className="num w-[128px] shrink-0 px-1 py-0 text-[11.5px]"
              />
              <span className="text-[11px] text-ink-600">~</span>
              <Inp
                type="date"
                value={stopTo}
                onChange={setStopTo}
                ariaLabel="중지 종료일"
                className="num w-[128px] shrink-0 px-1 py-0 text-[11.5px]"
              />
              <input
                value={stopReason}
                onChange={(e) => setStopReason(e.target.value.slice(0, 20))}
                placeholder="사유 (병원입원)"
                aria-label="중지 사유"
                className="h-[26px] w-[110px] rounded-md border border-ink-200 px-1 text-[11.5px]"
              />
              {editing ? (
                <Btn size="sm" onClick={addStop}>
                  중지 추가
                </Btn>
              ) : null}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {(plan.stops ?? []).length ? (
                (plan.stops ?? []).map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1 rounded-md border border-warn-300 bg-warn-50 px-1.5 py-[2px] text-[11.5px] font-bold text-warn-800">
                    {s.from.replace(/-/g, '.')}
                    {s.to ? `~${s.to.replace(/-/g, '.')}` : '부터'} · {s.reason}
                    {editing ? (
                      <button type="button" onClick={() => removeStop(s.id)} aria-label={`${s.reason} 중지 삭제`} className="text-warn-700 hover:text-danger-600">
                        ✕
                      </button>
                    ) : null}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-ink-600">등록된 중지 기간이 없습니다.</span>
              )}
            </div>
          </div>
        </FormGate>

        {/* 투약기록 표 — PC */}
        <FormGate editing={editing} hint={false}>
          {!rows.length ? (
            <div className="px-4 py-8 text-center text-[13px] leading-relaxed text-ink-600">
              이 달 &lt;투약기록&gt;에 표시할 처방이 없습니다.
              <br />위 &lt;처방내역&gt;에 처방과·시작 개수를 적으면 이 표에 새 줄로 생깁니다.
            </div>
          ) : null}
          <div className={cn('freeze-tbl hidden overflow-x-auto md:block', !rows.length && 'md:hidden')}>
            <table className="w-full min-w-[1040px] table-fixed border-collapse text-[11px]">
              <thead>
                <tr className="bg-ink-50 text-ink-700">
                  <th className="w-[104px] border border-ink-200 px-1 py-1 text-left font-bold">처방과</th>
                  <th className="w-[38px] border border-ink-200 px-0 py-1 text-center font-bold">구분</th>
                  {segDays.map((d) => (
                    <th
                      key={`h-${d.date}`}
                      className={cn('h-[38px] border border-ink-200 px-0 py-1 text-center align-middle font-bold', d.date === today && 'bg-brand-50 text-brand-700')}
                    >
                      <span className="num block text-[12px] leading-[13px]">{Number(d.date.slice(8))}일</span>
                      <span className="block text-[10px] font-medium leading-[11px] text-ink-600">{DOW[dowIdx(d.date)]}</span>
                    </th>
                  ))}
                  <th className="w-[38px] border border-ink-200 px-0 py-1 text-center text-[10px] font-bold">합계</th>
                </tr>
              </thead>
              <tbody>
                {MED_GROUPS.map((g) => {
                  const groupRows = rowsInGroup(rows, g.key)
                  return (
                    <>
                      <tr key={`g-${g.key}`}>
                        <td colSpan={3 + segDays.length} className="border border-ink-200 bg-ink-100/80 px-2 py-1 text-left text-[11px] font-bold text-ink-700">
                          {g.key === 'prn' ? plan.prnLabel || '필요 시 / 아침 식전' : g.label}
                          <span className="ml-1.5 font-medium text-ink-600">{groupRows.length}줄</span>
                        </td>
                      </tr>
                      {groupRows.map((r) => {
                        const tot = segDays.reduce((a, d) => a + (d.counts[r.id] ?? 0), 0)
                        return (
                          <tr key={`r-${r.id}`} className="align-middle">
                            <td className="border border-ink-200 px-1 py-[2px] text-[11px] font-semibold text-ink-800">
                              <span className="block max-w-[96px] truncate" title={r.dept}>{r.dept || '처방과 미입력'}</span>
                            </td>
                            <td className="border border-ink-200 px-0 py-[2px] text-center text-[10.5px] text-ink-700">{r.timing || '—'}</td>
                            {segDays.map((d) => {
                              const v = d.counts[r.id]
                              return (
                                <td key={`c-${d.date}-${r.id}`} className={cn('border border-ink-200 px-0 py-0 text-center', d.stop && v === null && 'bg-warn-50/60')}>
                                  {d.stop && v === null ? (
                                    <span className="block text-[8px] font-bold leading-tight text-warn-700" title={`${d.stop} — 자동 차감 중지`}>
                                      중지
                                    </span>
                                  ) : (
                                    <input
                                      value={v === null ? '' : String(v)}
                                      readOnly={!editing}
                                      onChange={(e) => setCount(d.date, r, e.target.value)}
                                      inputMode="numeric"
                                      placeholder="·"
                                      aria-label={`${Number(d.date.slice(8))}일 ${r.dept || g.label} ${r.timing} 개수`}
                                      className={cn(
                                        'num h-[24px] w-full rounded-[4px] border border-transparent bg-transparent px-0 text-center text-[12px] font-bold read-only:bg-transparent focus:border-brand-400 focus:bg-white focus:outline-none',
                                        v === 0 ? 'text-danger-600' : v !== null && v <= 3 ? 'text-warn-700' : 'text-ink-900',
                                      )}
                                    />
                                  )}
                                </td>
                              )
                            })}
                            <td className="num border border-ink-200 px-0 py-[2px] text-center text-[11px] font-bold text-brand-700">{tot || ''}</td>
                          </tr>
                        )
                      })}
                      <tr key={`t-${g.key}`}>
                        <td colSpan={2} className="border border-ink-200 bg-ink-50/50 px-1 py-[2px] text-left text-[10px] font-semibold text-ink-700">
                          투약시간
                        </td>
                        {segDays.map((d) => (
                          <td key={`t-${d.date}-${g.key}`} className="border border-ink-200 px-[1px] py-[1px] align-top">
                            <div className="flex flex-col gap-[1px]">
                              {groupTimings(rows, g.key).map((t) => {
                                const tk = `${g.key}|${t}`
                                const v = d.partTimes[tk] ?? ''
                                return (
                                  <label key={tk} className="flex items-center justify-center gap-[1px] leading-none">
                                    {t ? <span className="w-[7px] shrink-0 text-[7.5px] text-ink-600">{t}</span> : null}
                                    <input
                                      value={v}
                                      readOnly={!editing}
                                      onChange={(e) => setCell(d.date, `t:${g.key}:${t}`, { t: e.target.value.slice(0, 5) })}
                                      placeholder="--:--"
                                      aria-label={`${Number(d.date.slice(8))}일 ${g.label} ${t} 투약시간`}
                                      className="num h-[18px] w-full min-w-0 rounded-[3px] border border-transparent bg-transparent px-[1px] text-center text-[10px] text-ink-700 read-only:bg-transparent focus:border-brand-400 focus:bg-white focus:outline-none"
                                    />
                                  </label>
                                )
                              })}
                            </div>
                          </td>
                        ))}
                        <td className="border border-ink-200" />
                      </tr>
                      <tr key={`b-${g.key}`}>
                        <td colSpan={2} className="border border-ink-200 bg-ink-50/50 px-1 py-[2px] text-left text-[10px] font-semibold text-ink-700">
                          제공자
                          <span className="ml-1 block text-[8px] font-normal text-ink-600">이 시간대만 서명</span>
                        </td>
                        {segDays.map((d) => (
                          <td key={`b-${d.date}-${g.key}`} className={cn('border border-ink-200 px-0 py-0 text-center align-middle', d.date === today && 'bg-brand-50/20')}>
                            <RecordSign
                              screen="nurse-med"
                              docKey="nurse-med"
                              docNo="3-2"
                              docTitle="투약기록"
                              scope={`${rid}|${d.date}|${g.key}`}
                              date={d.date}
                              snapshot={`투약기록 · ${resident?.name ?? rid} · ${d.date.replace(/-/g, '.')} · ${g.key === 'prn' ? plan.prnLabel || '필요 시' : g.label}`}
                              micro
                              multiple
                              label="서명"
                              shrink={120}
                              className="py-[2px]"
                            />
                            {!groupSigners(d.date, g.key).length && staffName(d.bys[g.key]) ? (
                              <span
                                className="block max-w-full truncate px-0 text-[8px] leading-tight text-ink-600"
                                title={`${staffName(d.bys[g.key])} — 예전 하루 일괄 서명으로 채워진 제공자 이름`}
                              >
                                {staffName(d.bys[g.key])}
                              </span>
                            ) : null}
                          </td>
                        ))}
                        <td className="border border-ink-200" />
                      </tr>
                    </>
                  )
                })}
                <tr>
                  <td colSpan={2} className="border border-ink-200 bg-ink-50/60 px-2 py-1 text-left text-[11px] font-bold text-ink-800">일 합계(개)</td>
                  {segDays.map((d) => {
                    const n = rows.reduce((a, r) => a + (d.counts[r.id] ?? 0), 0)
                    return (
                      <td key={`dt-${d.date}`} className={cn('num border border-ink-200 px-0 py-1 text-center text-[11.5px] font-bold', n ? 'text-ink-900' : 'text-ink-500')}>
                        {n || '·'}
                      </td>
                    )
                  })}
                  <td className="num border border-ink-200 px-0 py-1 text-center text-[11.5px] font-bold text-brand-700">
                    {segDays.reduce((a, d) => a + rows.reduce((b, r) => b + (d.counts[r.id] ?? 0), 0), 0)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* 모바일 — 하루씩 골라 처방과별 잔여 개수·시간·제공자를 적는다 */}
          <div className={cn('md:hidden', !rows.length && 'hidden')}>
            <div className="flex gap-1 overflow-x-auto border-b border-ink-100 px-2 py-2">
              {segDays.map((d) => (
                <button
                  key={`mc-${d.date}`}
                  type="button"
                  onClick={() => setMDay(Number(d.date.slice(8)))}
                  className={cn(
                    'flex min-w-[46px] shrink-0 flex-col items-center rounded-lg border px-2 py-1',
                    Number(d.date.slice(8)) === (mDayCell ? Number(mDayCell.date.slice(8)) : 0)
                      ? 'border-brand-500 bg-brand-50 text-brand-700'
                      : 'border-ink-200 bg-white text-ink-800',
                  )}
                >
                  <span className="num text-[13px] font-bold">{Number(d.date.slice(8))}</span>
                  <span className="text-[10.5px] font-medium text-ink-600">{DOW[dowIdx(d.date)]}</span>
                </button>
              ))}
            </div>
            {mDayCell ? (
              <>
                <div className="flex items-center justify-between bg-brand-50/40 px-2.5 py-1.5 text-[11.5px] font-semibold text-brand-800">
                  <span>{Number(mDayCell.date.slice(8))}일 ({DOW[dowIdx(mDayCell.date)]}) 투약</span>
                  <span className="num">합계 {rows.reduce((a, r) => a + (mDayCell.counts[r.id] ?? 0), 0)}개{mDayCell.stop ? ` · ${mDayCell.stop}` : ''}</span>
                </div>
                {MED_GROUPS.map((g) => {
                  const groupRows = rowsInGroup(rows, g.key)
                  if (!groupRows.length) return null
                  return (
                    <div key={`mg-${g.key}`} className="border-b border-ink-100">
                      <div className="flex items-center gap-1.5 bg-ink-50/70 px-2.5 py-1 text-[11.5px] font-bold text-ink-800">
                        {g.key === 'prn' ? plan.prnLabel || '필요 시 / 아침 식전' : g.label}
                        <span className="font-medium text-ink-600">{groupRows.length}줄</span>
                      </div>
                      {groupRows.map((r) => {
                        const v = mDayCell.counts[r.id]
                        return (
                          <div key={`ms-${r.id}`} className="flex items-center gap-2 border-b border-ink-100 px-2.5 py-2 last:border-0">
                            <span className="min-w-0 flex-1">
                              <span className="block text-[12.5px] font-bold text-ink-800">{r.dept || '처방과 미입력'} <span className="text-[10.5px] font-medium text-ink-600">{r.timing}</span></span>
                              <span className="block text-[10.5px] text-ink-600">시작 {r.startDate?.slice(5)} · {r.startCount}개</span>
                            </span>
                            <input
                              value={v === null ? '' : String(v)}
                              readOnly={!editing}
                              onChange={(e) => setCount(mDayCell.date, r, e.target.value)}
                              inputMode="numeric"
                              placeholder={mDayCell.stop ? '중지' : '·'}
                              aria-label={`${Number(mDayCell.date.slice(8))}일 ${r.dept || g.label} 개수`}
                              className={cn(
                                'num h-10 w-12 rounded-lg border text-center text-[16px] font-bold',
                                v === 0 ? 'border-danger-300 text-danger-600' : v !== null && v <= 3 ? 'border-warn-300 text-warn-700' : 'border-ink-200 text-ink-900',
                              )}
                            />
                          </div>
                        )
                      })}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-ink-100 px-2.5 py-1.5">
                        <span className="text-[11px] font-bold text-ink-700">투약시간</span>
                        {groupTimings(rows, g.key).map((t) => {
                          const tk = `${g.key}|${t}`
                          const v = mDayCell.partTimes[tk] ?? ''
                          return (
                            <span key={tk} className="inline-flex items-center gap-1">
                              {t ? <span className="text-[11px] text-ink-600">{t}</span> : null}
                              <input
                                value={v}
                                readOnly={!editing}
                                onChange={(e) => setCell(mDayCell.date, `t:${g.key}:${t}`, { t: e.target.value.slice(0, 5) })}
                                placeholder="08:00"
                                aria-label={`${Number(mDayCell.date.slice(8))}일 ${g.label} ${t} 투약시간`}
                                className="num h-8 w-[66px] rounded-md border border-ink-200 px-1 text-center text-[12px] text-ink-800"
                              />
                            </span>
                          )
                        })}
                        <span className="ml-auto text-[11px] font-bold text-ink-700">제공자</span>
                        <RecordSign
                          screen="nurse-med"
                          docKey="nurse-med"
                          docNo="3-2"
                          docTitle="투약기록"
                          scope={`${rid}|${mDayCell.date}|${g.key}`}
                          date={mDayCell.date}
                          snapshot={`투약기록 · ${resident?.name ?? rid} · ${mDayCell.date.replace(/-/g, '.')} · ${g.key === 'prn' ? plan.prnLabel || '필요 시' : g.label}`}
                          micro
                          multiple
                          label="서명"
                          shrink={120}
                        />
                      </div>
                    </div>
                  )
                })}
              </>
            ) : null}
          </div>
        </FormGate>

        {/* 비고 */}
        <div className="border-t border-ink-100 px-3 py-2.5 sm:px-4">
          <div className="mb-1 flex items-center gap-1.5">
            <span className="text-[13px] font-bold text-ink-800">[비고]</span>
            <span className="text-[11.5px] text-ink-600">의약품 폐기 정보 및 투약 시 특이사항 등을 적어 주세요.</span>
          </div>
          <FormGate editing={editing} hint={false}>
            <textarea
              value={data.month.note}
              readOnly={!editing}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="예) 12/02 어지럼으로 아침 투약 1회 보류(의사 확인). 12/10 유효기간 경과 약품 3정 폐기 — 폐기대장 기록."
              aria-label="투약 비고"
              className="w-full rounded-lg border border-ink-200 px-2 py-1.5 text-[12.5px] leading-relaxed read-only:border-transparent read-only:bg-ink-50/50"
            />
          </FormGate>
        </div>

        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · <b className="text-ink-800">&lt;처방내역&gt;</b>은 그 달에 적은 처방만 보입니다 — 달이 바뀌면 빈칸이 되고 그 달 처방을 새로 적습니다. 지난달 처방이라도 잔여가 남아 있으면 아래 &lt;투약기록&gt;에 이어집니다.
          <br />· <b className="text-ink-800">&lt;투약기록&gt;</b>은 연속 기록입니다 — 이번 달 말일과 다음 달 1일이 그대로 이어지고, 중지 기록이 없으면 잔여가 0이 될 때까지 1개씩 줄어듭니다.
          <br />· 처방과 줄마다 시작일·시작 개수를 적으면 하루 1개씩 자동 차감됩니다. 시작일 당일에도 그날 투약한 1개를 빼고 보여 줍니다(40개를 적으면 시작일 잔여 39개 → 40일째 0개). 같은 날 숫자를 고치면 그날은 적은 숫자 그대로 보이고 다음 날부터 다시 1개씩 줄어듭니다.
          <br />· 잔여가 0이 된 다음 날부터는 0이 아니라 <b className="text-ink-800">빈칸</b>이고, 0으로 끝난 처방은 그다음 달 &lt;투약기록&gt;에 처방과 정보까지 보이지 않습니다(새 처방을 적으면 새 줄로 생깁니다).
          <br />· 중지 기간(병원입원 등)은 개수가 줄지 않고 칸에 사유가 표시됩니다.
          <br />· 투약시간은 저마다 다른 때가 있어 자동으로 채우지 않습니다 — 그 시간대 칸에 실제로 투약한 시각을 직접 적으면 그날 값으로 남습니다.
          <br />· 제공자 서명은 시간대마다 따로 남깁니다 — 각 시간대 표의 제공자 칸을 눌러 서명하면 그 시간대에만 실서명이 찍히고, 다른 시간대는 빈 칸으로 남습니다(그 칸에서 다시 눌러 취소).
        </div>
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('투약기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={`${resident?.name} · ${monthLabel} · 잔여 ${data.remain}개`}
      />
    </>
  )
}

export type { MonthData }
