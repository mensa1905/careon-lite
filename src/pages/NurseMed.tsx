import { useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, CardHead, Icon, Stat } from '../components/ui'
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
  DEFAULT_TIME_PRESETS,
  MED_GROUPS,
  countOn,
  groupTimings,
  medPlanOf,
  monthData,
  newRow,
  rowsInGroup,
  stopOn,
  timePresetOf,
  type MonthData,
  type DayCell,
} from '../lib/medPlan'
import type { MedGroupKey, MedPlanSheet, MedRxRow, MedSlotVal } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 3-2 투약기록 — 2026년 간호기록지 「[평가지표-28] 투약 및 약품관리」 원본 양식
 *  · 실제 종이 양식처럼 시간대(아침·점심·저녁·취침·필요시)마다 처방과 줄을 여러 개 둔다.
 *  · 처방과 줄마다 시작일·시작 잔여 개수를 적으면 1일 1개씩 자동 차감된다(0에서 멈춤).
 *  · 병원입원 등 중지 기간에는 차감하지 않고 사유를 표시하며, 그날 숫자를 적으면 그날부터 다시 센다.
 *  · 투약시간은 처방과의 전/후 구분에 맞춰 자동으로 채워지고, 직접 고치면 그날만 바뀐다.
 *  · 제공자 서명은 시간대마다 한 칸 — 아침·점심·저녁·취침·필요 시 제공자 칸을
 *    각각 눌러 그 시간대만 서명하고, 한 시간대를 서명·취소해도 다른 시간대는 그대로 둔다.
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
  const rows = data.rows
  const segDays = data.days.filter((d) => Number(d.date.slice(8)) >= (SEGMENTS.find((s) => s.key === seg)?.from ?? 1) && Number(d.date.slice(8)) <= (SEGMENTS.find((s) => s.key === seg)?.to ?? 31))
  const hasData = rows.length > 0 || Object.keys(data.month.days ?? {}).length > 0 || !!data.month.note.trim()
  const acc = docAction(state, 'nurse-med', hasData, resident?.staffId)
  const staffName = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? ''
  /** 그 시간대(아침·점심·저녁·취침·필요 시) 제공자 서명 — 시간대마다 따로 남긴다 */
  const groupSigners = (d: string, g: MedGroupKey) => recordSigners(state, 'nurse-med', `${rid}|${d}|${g}`)
  /** 인쇄·화면 공통 — 그 시간대의 전/후 투약시간(자동 포함) */
  const timeText = (d: DayCell, g: MedGroupKey) =>
    groupTimings(rows, g)
      .map((t) => {
        const v = d.partTimes[`${g}|${t}`] ?? ''
        return v ? (t ? `${t} ${v}` : v) : ''
      })
      .filter(Boolean)
      .join(' / ')
  const activeGroups = MED_GROUPS.filter((g) => rowsInGroup(rows, g.key).length > 0)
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
        /* 예전 저장본을 처음 고칠 때는 화면에 보이는 줄을 그대로 옮겨 둔다 */
        next.rows = rows.map((r) => ({ ...r, anchors: { ...(r.anchors ?? {}) } }))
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

  /* 투약시간 프리셋 — 전/후 시각 */
  const presetOf = (g: MedGroupKey, t: '전' | '후') => timePresetOf(plan, g, t)
  const setPreset = (g: MedGroupKey, t: '전' | '후', v: string) => {
    const pre = t === '전' ? v : presetOf(g, '전')
    const post = t === '후' ? v : presetOf(g, '후')
    setPlanMeta({ timePresets: { ...(plan.timePresets ?? {}), [g]: { pre, post } } })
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
        desc="2026년 간호기록지 「[평가지표-28] 투약 및 약품관리」와 실제 투약기록지 그대로입니다 — 시간대·처방과별 줄마다 시작일과 잔여 개수를 적으면 1일 1개씩 자동 차감되고(0에서 멈춤), 병원입원 등 중지 기간에는 차감하지 않습니다. 투약시간은 처방과의 전·후에 맞춰 자동으로 채워지고, 제공자 서명은 아침·점심·저녁·취침·필요 시 각 시간대 제공자 칸을 눌러 그 시간대만 따로 남깁니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 투약기록 출력
          </Btn>
        }
      />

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
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setYm((v) => (v.m === 1 ? { y: v.y - 1, m: 12 } : { ...v, m: v.m - 1 }))}
              aria-label="이전 달"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">{monthLabel}</span>
            <button
              type="button"
              onClick={() => setYm((v) => (v.m === 12 ? { y: v.y + 1, m: 1 } : { ...v, m: v.m + 1 }))}
              aria-label="다음 달"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
            <Btn size="sm" className="ml-1" onClick={() => setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) })}>
              이번 달
            </Btn>
          </div>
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
          <Stat label="등록 처방과" value={rows.length} unit="줄" tone="blue" />
          <Stat label="현재 잔여 약" value={data.remain} unit="개" tone={data.near ? 'warn' : 'brand'} />
          <Stat label="0개 임박·소진" value={data.near} unit="건" tone={data.near ? 'danger' : 'gray'} />
          <Stat label="중지(입원 등)" value={data.stopDays} unit="일" tone={data.stopDays ? 'warn' : 'gray'} />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 bg-brand-50/30 px-3 py-1.5 text-[12px] text-ink-800 sm:px-4">
          <span>
            오늘 투약 체크 <b className="num text-brand-700">{data.checkedGroups}</b>/{activeGroups.length} 시간대
          </span>
          <span className="text-ink-500">·</span>
          <span>0개에서 멈춤 · 중지 기간은 차감 없음 · 칸에 숫자를 적으면 그날부터 다시 셉니다</span>
          <span className="ml-auto text-[11.5px] text-ink-600">잔여는 오늘 기준</span>
        </div>

        {/* 처방과 줄 · 중지 기간 */}
        <FormGate editing={editing} hint={false}>
          <div className="border-b border-ink-100 px-3 py-2.5 sm:px-4">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-bold text-ink-800">처방과 · 자동 차감</span>
              <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700">[평가지표-28]</span>
              <span className="text-[11.5px] text-ink-600">처방과마다 시작일과 시작 잔여 개수를 적으면 하루 1개씩 줄어듭니다.</span>
            </div>
            <div className="space-y-2">
              {MED_GROUPS.map((g) => {
                const groupRows = rowsInGroup(rows, g.key)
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
                              <input
                                type="date"
                                value={r.startDate}
                                readOnly={!editing}
                                onChange={(e) => patchRow(r.id, { startDate: e.target.value })}
                                aria-label={`${r.dept || g.label} 시작일`}
                                className="num h-[26px] rounded-md border border-ink-200 px-1 text-[11.5px] read-only:border-transparent read-only:bg-transparent"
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
                      <div className="px-2 py-2 text-[11.5px] text-ink-600">처방과 줄이 없습니다. {editing ? '[+ 처방과 추가]로 등록하세요.' : '[수정]에서 추가할 수 있습니다.'}</div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* 중지 기간 */}
            <div className="mt-2 rounded-xl border border-ink-200 bg-white px-2 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <b className="text-[12px] text-ink-700">자동 차감 중지</b>
                <span className="text-[11px] text-ink-600">병원입원 등 — 중지 기간은 개수가 줄지 않습니다.</span>
                <input
                  type="date"
                  value={stopFrom}
                  onChange={(e) => setStopFrom(e.target.value)}
                  aria-label="중지 시작일"
                  className="num h-[26px] rounded-md border border-ink-200 px-1 text-[11.5px]"
                />
                <span className="text-[11px] text-ink-600">~</span>
                <input
                  type="date"
                  value={stopTo}
                  onChange={(e) => setStopTo(e.target.value)}
                  aria-label="중지 종료일"
                  className="num h-[26px] rounded-md border border-ink-200 px-1 text-[11.5px]"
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

            {/* 투약시간 자동 설정 — 전/후 시각 프리셋 */}
            <div className="mt-2 rounded-xl border border-ink-200 bg-white px-2 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <b className="text-[12px] text-ink-700">투약시간 자동 설정</b>
                <span className="text-[11px] text-ink-600">
                  처방과를 전·후로 나눈 대로 그날 시각이 자동으로 채워집니다. 칸에 직접 적은 시각이 우선하고, 비우면 다시 자동입니다.
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {MED_GROUPS.filter((g) => g.key !== 'prn').map((g) => (
                  <span key={`tp-${g.key}`} className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-ink-200 bg-ink-50/40 px-1.5 py-1">
                    <b className="text-[11.5px] text-ink-700">{g.label.replace(' 식사', '')}</b>
                    <label className="inline-flex items-center gap-0.5 text-[10.5px] text-ink-700">
                      전
                      <input
                        type="time"
                        value={presetOf(g.key, '전')}
                        readOnly={!editing}
                        disabled={!editing}
                        onChange={(e) => setPreset(g.key, '전', e.target.value)}
                        aria-label={`${g.label} 전 투약시간 프리셋`}
                        className="num h-[26px] w-[76px] rounded-md border border-ink-200 bg-white px-1 text-[11px] disabled:border-transparent disabled:bg-transparent"
                      />
                    </label>
                    {g.key !== 'bed' ? (
                      <label className="inline-flex items-center gap-0.5 text-[10.5px] text-ink-700">
                        후
                        <input
                          type="time"
                          value={presetOf(g.key, '후')}
                          readOnly={!editing}
                          disabled={!editing}
                          onChange={(e) => setPreset(g.key, '후', e.target.value)}
                          aria-label={`${g.label} 후 투약시간 프리셋`}
                          className="num h-[26px] w-[76px] rounded-md border border-ink-200 bg-white px-1 text-[11px] disabled:border-transparent disabled:bg-transparent"
                        />
                      </label>
                    ) : null}
                  </span>
                ))}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-600">
                기본값 — 아침 {DEFAULT_TIME_PRESETS.am.pre}/{DEFAULT_TIME_PRESETS.am.post} · 점심 {DEFAULT_TIME_PRESETS.pm.pre}/{DEFAULT_TIME_PRESETS.pm.post} · 저녁{' '}
                {DEFAULT_TIME_PRESETS.ev.pre}/{DEFAULT_TIME_PRESETS.ev.post} · 취침 {DEFAULT_TIME_PRESETS.bed.pre}
              </p>
            </div>
          </div>
        </FormGate>

        {/* 투약기록 표 — PC */}
        <FormGate editing={editing} hint={false}>
          <div className="freeze-tbl hidden overflow-x-auto md:block">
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
                          <span className="ml-1 text-[8px] font-normal text-ink-600">전/후 자동</span>
                        </td>
                        {segDays.map((d) => (
                          <td key={`t-${d.date}-${g.key}`} className="border border-ink-200 px-[1px] py-[1px] align-top">
                            <div className="flex flex-col gap-[1px]">
                              {groupTimings(rows, g.key).map((t) => {
                                const tk = `${g.key}|${t}`
                                const v = d.partTimes[tk] ?? ''
                                const auto = !!v && !d.manualTimes[tk]
                                return (
                                  <label key={tk} className="flex items-center justify-center gap-[1px] leading-none">
                                    {t ? <span className="w-[7px] shrink-0 text-[7.5px] text-ink-600">{t}</span> : null}
                                    <input
                                      value={v}
                                      readOnly={!editing}
                                      onChange={(e) => setCell(d.date, `t:${g.key}:${t}`, { t: e.target.value.slice(0, 5) })}
                                      placeholder="--:--"
                                      aria-label={`${Number(d.date.slice(8))}일 ${g.label} ${t} 투약시간`}
                                      title={auto ? `${v} — 자동(전/후 프리셋). 고치면 그날만 이 시각으로 바뀝니다` : ''}
                                      className={cn(
                                        'num h-[18px] w-full min-w-0 rounded-[3px] border border-transparent bg-transparent px-[1px] text-center text-[10px] read-only:bg-transparent focus:border-brand-400 focus:bg-white focus:outline-none',
                                        auto ? 'text-ink-600' : 'text-ink-700',
                                      )}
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
          <div className="md:hidden">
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
                          const auto = !!v && !mDayCell.manualTimes[tk]
                          return (
                            <span key={tk} className="inline-flex items-center gap-1">
                              {t ? <span className="text-[11px] text-ink-600">{t}</span> : null}
                              <input
                                value={v}
                                readOnly={!editing}
                                onChange={(e) => setCell(mDayCell.date, `t:${g.key}:${t}`, { t: e.target.value.slice(0, 5) })}
                                placeholder="08:00"
                                aria-label={`${Number(mDayCell.date.slice(8))}일 ${g.label} ${t} 투약시간`}
                                title={auto ? '자동(전/후 프리셋) — 고치면 그날만 바뀝니다' : ''}
                                className={cn('num h-8 w-[66px] rounded-md border border-ink-200 px-1 text-center text-[12px]', auto && 'text-ink-600')}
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
          · 처방과 줄마다 시작일·시작 개수를 적으면 하루 1개씩 자동 차감되고 0에서 멈춥니다. 같은 날 숫자를 고치면 그날부터 그 숫자로 다시 셉니다.
          <br />· 중지 기간(병원입원 등)은 개수가 줄지 않고 칸에 사유가 표시됩니다.
          <br />· 투약시간은 처방과의 전/후 구분에 맞춰 프리셋에서 자동으로 채워집니다(위 「투약시간 자동 설정」). 직접 적으면 그날만 그 시각으로 바뀝니다.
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
