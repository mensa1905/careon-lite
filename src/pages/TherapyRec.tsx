import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CellInp, Icon, Pick, Sel, Stat } from '../components/ui'
import { InlinePick, type InlineOpt } from '../components/InlinePick'
import { addDays, fmtKo, todayISO, startOfWeek, weekDates } from '../lib/date'
import { monthDates } from '../lib/attendance'
import { KIND_HINT, THERAPY_KINDS, therapyKindOf, type TherapyKind } from '../lib/therapy'
import type { TherapyRecord } from '../lib/types'
import { PrintPage } from '../components/PrintDocs'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { access, rolesSuffixOf } from '../lib/permissions'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 5-2 물리(작업)치료 제공기록
 *  · 4-2에서 만든 주간 일정(요일·시간·치료방법·담당)이 그대로 행이 된다.
 *  · 주간(7일 전체)과 월간(그 달 전체)을 오가며 기록한다 — 접지 않고 모두 펼친다.
 *  · 실시 구분은 온열·전기·운동·작업 네 버튼으로 한 번에 찍는다(4-2의 치료방법에서 자동).
 *  · 제공 여부·실시·시간·담당·제공내용·특이사항을 적고, 결재란은 휴대폰 서명으로 받는다.
 * ──────────────────────────────────────────────────────────── */

const EMPTY: TherapyRecord = { present: '', minutes: '', content: '', author: '', kind: '', special: '', staffId: '' }

/* 2026-12-10 사용자 지시 — 급여 제공 기록에서 「미제공」은 없앴다. 제공했으면 [제공], 아니면 빈칸(미기록). */
const PRESENT_OPTS: InlineOpt[] = [
  { value: '제공', label: '제공' },
  { value: '', label: '미기록', tone: 'clear' },
]

const KIND_OPTS: InlineOpt[] = THERAPY_KINDS.map((k) => ({ value: k, label: k, hint: KIND_HINT[k] }))

type View = 'week' | 'month'

export function TherapyRecPage() {
  const { state, rid, update, setFlash, printDoc, go } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [view, setView] = useState<View>('week')
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const [ym, setYm] = useState(() => ({ y: Number(todayISO().slice(0, 4)), m: Number(todayISO().slice(5, 7)) }))
  const days = useMemo(
    () => (view === 'week' ? weekDates(weekStart) : monthDates(ym.y, ym.m)),
    [view, weekStart, ym],
  )
  const rangeKey = view === 'week' ? weekStart : `${ym.y}-${String(ym.m).padStart(2, '0')}`
  const evalDone = Boolean(state.therapyEvals[rid])
  const evalMinutes = state.therapyEvals[rid]?.minutes ?? '30'
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(`${rid}|${rangeKey}`, editing, gate.cancel)

  const staffOf = (id?: string) => state.staff.find((s) => s.id === id)
  const nameOf = (id?: string) => {
    const s = staffOf(id)
    return s ? s.name : id || '—'
  }

  const rows = useMemo(() => {
    const scheds = state.therapyScheds.filter((s) => s.rid === rid)
    const out: { schedId: string; date: string; time: string; method: string; staffId: string }[] = []
    scheds.forEach((s) => {
      days.forEach((date) => {
        if (dowIdxOf(date) === s.dowIdx) out.push({ schedId: s.id, date, time: s.time, method: s.method, staffId: s.staffId })
      })
    })
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
  }, [state.therapyScheds, rid, days])

  const get = (schedId: string, date: string): TherapyRecord => {
    const r = state.therapyRecords[`${schedId}|${date}`]
    /* 예전 저장본의 「미제공」은 제공하지 않은 것으로 보고 빈칸으로 읽는다 */
    return r ? { ...EMPTY, ...r, present: r.present === '제공' ? '제공' : '' } : EMPTY
  }
  const set = (schedId: string, date: string, p: Partial<TherapyRecord>) => {
    update((d) => {
      const k = `${schedId}|${date}`
      d.therapyRecords[k] = { ...(d.therapyRecords[k] ?? { ...EMPTY }), ...p }
    })
  }

  const stat = useMemo(() => {
    let done = 0
    let minutes = 0
    const byKind: Record<string, { count: number; minutes: number }> = {}
    rows.forEach((r) => {
      const rec = state.therapyRecords[`${r.schedId}|${r.date}`] ?? EMPTY
      if (rec.present === '제공') {
        done += 1
        const m = Number(rec.minutes) || 0
        minutes += m
        const k = rec.kind || therapyKindOf(r.method)
        byKind[k] = { count: (byKind[k]?.count ?? 0) + 1, minutes: (byKind[k]?.minutes ?? 0) + m }
      }
    })
    return { done, empty: rows.length - done, minutes, byKind }
  }, [rows, state.therapyRecords])

  const periodText =
    view === 'week'
      ? `${days[0].replace(/-/g, '.')} ~ ${days[6].replace(/-/g, '.')}`
      : `${ym.y}.${String(ym.m).padStart(2, '0')} (${days.length}일)`

  const shift = (dir: -1 | 1) => {
    if (view === 'week') setWeekStart(addDays(weekStart, dir * 7))
    else
      setYm((p) => {
        const m = p.m + dir
        return m === 0 ? { y: p.y - 1, m: 12 } : m === 13 ? { y: p.y + 1, m: 1 } : { y: p.y, m }
      })
  }

  const print = () => {
    const title = '물리(작업)치료 급여제공 기록지'
    const sub = `${resident.name} · ${resident.grade} · ${periodText}`
    printDoc(
      <PrintPage title={title} sub={`${state.orgInfo.name} · ${sub}`} seal={false}>
        <table className="mb-1.5 w-full border-collapse text-[10px]">
          <tbody>
            <tr>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">수급자</th>
              <td className="border border-neutral-500 px-1.5 py-1">
                {resident.name} ({resident.grade} · {resident.birth})
              </td>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">기간</th>
              <td className="border border-neutral-500 px-1.5 py-1">
                {days[0]} ~ {days[days.length - 1]}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">치료계획</th>
              <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>
                {state.therapyEvals[rid]
                  ? `주 ${state.therapyEvals[rid]?.freq ?? '3'}회 · 회당 ${evalMinutes}분 · 물리 ${state.therapyEvals[rid]?.physical.join('·') || '—'} / 작업 ${state.therapyEvals[rid]?.occupational.join('·') || '—'}`
                  : '평가 미작성 — 4-2에서 치료계획을 작성하세요'}
              </td>
            </tr>
          </tbody>
        </table>
        <table className="w-full border-collapse text-[8.6px]">
          <thead>
            <tr>
              {['일자', '시간', '치료방법', '실시', '제공여부', '시간(분)', '제공내용', '특이사항', '담당'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const rec = get(r.schedId, r.date)
              return (
                <tr key={`${r.schedId}-${r.date}`}>
                  <td className="num border border-neutral-500 px-1 py-1">{fmtKo(r.date)}</td>
                  <td className="num border border-neutral-500 px-1 py-1">{r.time}</td>
                  <td className="border border-neutral-500 px-1 py-1">{r.method}</td>
                  <td className="border border-neutral-500 px-1 py-1">{rec.kind || therapyKindOf(r.method)}</td>
                  <td className="border border-neutral-500 px-1 py-1">{rec.present || '미기록'}</td>
                  <td className="num border border-neutral-500 px-1 py-1 text-center">{rec.minutes || '—'}</td>
                  <td className="border border-neutral-500 px-1 py-1">{rec.content || '—'}</td>
                  <td className="border border-neutral-500 px-1 py-1">{rec.special || '—'}</td>
                  <td className="border border-neutral-500 px-1 py-1">{nameOf(rec.staffId || r.staffId)}</td>
                </tr>
              )
            })}
            {!rows.length ? (
              <tr>
                <td className="border border-neutral-500 px-1 py-3 text-center" colSpan={9}>
                  이 기간에 등록된 치료 일정이 없습니다.
                </td>
              </tr>
            ) : null}
            <tr>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 font-bold" colSpan={4}>
                기간 합계 — 제공 {stat.done}건 · 미기록 {stat.empty}건
              </td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold" colSpan={2}>
                {stat.minutes}분
              </td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" colSpan={3}>
                {THERAPY_KINDS.filter((k) => stat.byKind[k]).map((k) => `${k} ${stat.byKind[k]?.count}회/${stat.byKind[k]?.minutes}분`).join(' · ') || '—'}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.2px] leading-relaxed">
          · 실시 구분 — 온열: 온열치료(핫팩·초음파 등) / 전기: 전기치료(TENS·간섭파 등) / 운동: 보행·균형·관절·근력훈련 / 작업: 일상동작·인지·소근육·작업수행.
          <br />· 근무·치료시간 기준은 5-2 근무일정표와 5-1 치료계획(주 N회·회당 N분)을 따릅니다.
          <br />· 이 기록지는 시제품 화면에서 출력한 예시이며 실제 평가·청구 제출용이 아닙니다.
        </div>
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="5-2"
        title="물리(작업)치료 제공기록"
        signScope={`${rid}|${rangeKey}`}
        desc="4-2에서 만든 일정에 따라 제공 여부·실시 구분·시간·특이사항을 기록합니다. 일정이 있어야 행이 생깁니다."
        actions={
          <>
            <Btn onClick={() => go('therEval')}>
              <Icon.doc className="h-4 w-4" /> 5-1 평가·일정
            </Btn>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 공단 서식 출력
            </Btn>
          </>
        }
      />

      <DocToolbar
        editing={editing}
        hasData={rows.length > 0}
        onEdit={() => gate.begin()}
        onSave={() => {
          gate.save()
          setFlash('치료 제공기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        editable={access(state, 'therRec').canWrite}
        lockReason={`치료 제공기록을 작성할 권한이 없습니다 (현재 ${access(state, 'therRec').roleText}).`}
        meta={<span className="num">{periodText}</span>}
      />

      <div className="mb-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Stat label={view === 'week' ? '이번 주 일정' : '이번 달 일정'} value={rows.length} unit="건" />
        <Stat label="제공" value={stat.done} unit="건" tone="brand" />
        <Stat label="실시 시간" value={stat.minutes} unit="분" tone="blue" />
        <Stat label="미기록" value={stat.empty} unit="건" tone={stat.empty ? 'warn' : 'brand'} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">
          <Pick
            value={view}
            onPick={(v) => setView(v as View)}
            ariaLabel="보기 단위"
            size="sm"
            options={[
              { value: 'week', label: '주간' },
              { value: 'month', label: '월간' },
            ]}
          />
          <div className="flex items-center gap-1">
            <button onClick={() => shift(-1)} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">{periodText}</span>
            <button onClick={() => shift(1)} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
          </div>
          <Badge tone="brand">
            {resident.name} · {resident.grade}
          </Badge>
          {evalDone ? <Badge tone="blue">평가 {state.therapyEvals[rid]?.date}</Badge> : <Badge tone="warn">평가 미작성</Badge>}
          <span className="ml-auto hidden text-[12px] text-ink-600 sm:inline">
            실시 구분 — 온열·전기·운동·작업 (칸 버튼 한 번으로 찍기)
          </span>
        </div>

        {rows.length ? (
          <FormGate editing={editing} className="block overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse">
              <thead>
                <tr className="border-b border-ink-200 text-left text-[12px] text-ink-700">
                  <th className="w-[92px] px-2 py-2 font-semibold">일자 · 시간</th>
                  <th className="w-[104px] px-1.5 py-2 font-semibold">치료방법</th>
                  <th className="w-[150px] px-1.5 py-2 font-semibold">제공 여부</th>
                  <th className="w-[170px] px-1.5 py-2 font-semibold">실시 구분</th>
                  <th className="w-[58px] px-1 py-2 font-semibold">분</th>
                  <th className="w-[104px] px-1 py-2 font-semibold">담당 치료사</th>
                  <th className="px-1.5 py-2 font-semibold">제공 내용</th>
                  <th className="w-[150px] px-1.5 py-2 font-semibold">특이사항</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const rec = get(r.schedId, r.date)
                  const isToday = r.date === todayISO()
                  const kind = rec.kind || therapyKindOf(r.method)
                  return (
                    <tr key={`${r.schedId}-${r.date}`} className={cn('border-b border-ink-100 align-top', isToday && 'bg-brand-50/40')}>
                      <td className="px-2 py-1.5">
                        <div className="num text-[13px] font-semibold text-ink-800">{fmtKo(r.date)}</div>
                        <div className="num text-[11.5px] text-ink-600">
                          {r.time}
                          {isToday ? <span className="ml-1 text-brand-600">오늘</span> : null}
                        </div>
                      </td>
                      <td className="px-1.5 py-1.5">
                        <div className="text-[13px] text-ink-700">{r.method}</div>
                        <div className="text-[10.5px] text-ink-600">{therapyKindOf(r.method)}</div>
                      </td>
                      <td className="px-1.5 py-1.5">
                        <InlinePick
                          ariaLabel="제공 여부"
                          options={PRESENT_OPTS}
                          value={rec.present}
                          onPick={(v) => set(r.schedId, r.date, { present: v as TherapyRecord['present'] })}
                        />
                      </td>
                      <td className="px-1.5 py-1.5">
                        <InlinePick
                          ariaLabel="실시 구분"
                          className="justify-start"
                          options={KIND_OPTS}
                          value={kind}
                          onPick={(v) => set(r.schedId, r.date, { kind: (v || therapyKindOf(r.method)) as TherapyKind })}
                        />
                      </td>
                      <td className="px-1 py-1">
                        <CellInp
                          value={rec.minutes}
                          onChange={(v) => set(r.schedId, r.date, { minutes: v.replace(/[^\d]/g, '') })}
                          placeholder={evalMinutes}
                        />
                      </td>
                      <td className="px-1 py-1">
                        {editing ? (
                          <Sel
                            value={rec.staffId || r.staffId}
                            onChange={(v) => set(r.schedId, r.date, { staffId: v })}
                            options={state.staff.map((s) => ({ value: s.id, label: s.name }))}
                            className="px-1 py-1 text-[12px]"
                          />
                        ) : (
                          <div>
                            <div className="text-[13px] text-ink-700">{nameOf(rec.staffId || r.staffId)}</div>
                            {rolesSuffixOf(staffOf(rec.staffId || r.staffId)) ? (
                              <div className="text-[10.5px] text-ink-600">{rolesSuffixOf(staffOf(rec.staffId || r.staffId))}</div>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="px-1.5 py-1">
                        <CellInp
                          value={rec.content}
                          onChange={(v) => set(r.schedId, r.date, { content: v })}
                          placeholder="실시 내용·반응"
                        />
                      </td>
                      <td className="px-1 py-1">
                        <CellInp
                          value={rec.special ?? ''}
                          onChange={(v) => set(r.schedId, r.date, { special: v })}
                          placeholder="통증·거부 등"
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </FormGate>
        ) : (
          <div className="p-4">
            <Banner tone="warn">
              이 기간에 치료 일정이 없습니다. 5-1 치료 평가·일정에서 요일과 시간을 먼저 등록하면 이 화면에 행이 생성됩니다.
            </Banner>
          </div>
        )}

        {rows.length ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-100 px-4 py-2 text-[12.5px] text-ink-700">
            {THERAPY_KINDS.map((k) => (
              <span key={k} className={cn(stat.byKind[k] ? 'font-semibold text-ink-700' : 'text-ink-500')}>
                {k} {stat.byKind[k]?.count ?? 0}회 · {stat.byKind[k]?.minutes ?? 0}분
              </span>
            ))}
            <span className="ml-auto">
              미기록 <b className="num text-warn-700">{stat.empty}</b>건
            </span>
          </div>
        ) : null}
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('치료 제공기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={<>제공 {stat.done} · 미기록 {stat.empty}</>}
      />

      <div className="mt-3 grid gap-2 text-[12.5px] text-ink-600 sm:grid-cols-3">
        <span>· 일정 요일 기준으로 자동 생성되며, 일정 변경은 4-2에서 합니다.</span>
        <span>· 결재란은 휴대폰에서 손가락 서명으로 받고, 인쇄 서식에 그대로 찍힙니다.</span>
        <span>· 미기록은 10-11 평가 서류의 물리(작업)치료 지표에 미작성으로 잡힙니다.</span>
      </div>
    </>
  )
}

/** 0=월 … 6=일 (달력 요일) */
function dowIdxOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  const day = new Date(y, m - 1, d).getDay()
  return day === 0 ? 6 : day - 1
}
