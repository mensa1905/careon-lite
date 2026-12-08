import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Inp, Stat } from '../components/ui'
import { InlinePick, type InlineOpt } from '../components/InlinePick'
import { DocToolbar } from '../components/DocMode'
import { PrintPage } from '../components/PrintDocs'
import {  access, rolesTextOf } from '../lib/permissions'
import { staffingOf } from '../lib/staffing'
import { ATT_STATES, monthDates, monthStat, netHours, nightHours, planOf, shiftOf, workedHours } from '../lib/attendance'

/** 근태 — 저장 값 그대로, 결근만 붉게 */
const ATT_OPTS: InlineOpt[] = ATT_STATES.map((s) => ({ value: s, label: s, tone: s === '결근' ? 'off' : undefined }))
import { dowIdx, fmtKoFull } from '../lib/date'
import type { AttState, AttendanceDay } from '../lib/types'
import { cn } from '../lib/cn'
import { holidayOf, restDayName } from '../data/holidays'

/* ────────────────────────────────────────────────────────────
 * 5-3 출퇴근 및 근무관리
 *  · 5-2 근무일정표(○●◐△)를 그 달의 계획 근무로 불러와 일별로 대조한다.
 *  · 출근·퇴근 시각으로 실근무·야간(22~06시)·주 40시간 초과를 자동 집계한다.
 *  · 기본은 조회 모드, [수정]을 눌러야 시각·상태를 고칠 수 있고 [저장]/[취소].
 * ──────────────────────────────────────────────────────────── */

const DOW = ['일', '월', '화', '수', '목', '금', '토']

export function AttendancePage() {
  const { state, update, setFlash, printDoc, today, go } = useStore()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 })
  const [staffId, setStaffId] = useState(state.staff[0]?.id ?? '직1')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Record<string, AttendanceDay> | null>(null)
  const canEdit = access(state, 'm-8-4').canWrite

  const dates = useMemo(() => monthDates(ym.y, ym.m), [ym])
  const att = draft ?? state.attendance ?? {}
  const monthKey = `${ym.y}-${String(ym.m).padStart(2, '0')}`

  const row = (sid: string, d: string) => att[`${sid}|${d}`]
  const patchRow = (sid: string, d: string, p: Partial<AttendanceDay>) => {
    if (!draft) return
    const key = `${sid}|${d}`
    const cur: AttendanceDay = draft[key] ?? { in: '', out: '', state: '정상', night: false, memo: '' }
    setDraft({ ...draft, [key]: { ...cur, ...p } })
  }

  const begin = () => {
    const snap: Record<string, AttendanceDay> = {}
    state.staff.forEach((s) =>
      dates.forEach((d) => {
        const k = `${s.id}|${d}`
        if (state.attendance?.[k]) snap[k] = { ...state.attendance[k] }
      }),
    )
    setDraft(snap)
    setEditing(true)
  }

  const save = () => {
    if (!draft) return
    update((st) => {
      st.attendance = { ...(st.attendance ?? {}) }
      dates.forEach((d) => {
        state.staff.forEach((s) => {
          const k = `${s.id}|${d}`
          if (draft[k]) st.attendance[k] = draft[k]
          else delete st.attendance[k]
        })
      })
    })
    setDraft(null)
    setEditing(false)
    setFlash('출퇴근·근무 기록을 저장했습니다. 월간 근무시간이 다시 계산됩니다.')
  }

  const cancel = () => {
    setDraft(null)
    setEditing(false)
  }

  /* 5-2 계획대로 빈 날을 채운다(실제 시각은 계획 시각으로 두고 상태는 정상) */
  const fillPlan = () => {
    if (!draft) return
    let n = 0
    state.staff.forEach((s) =>
      dates.forEach((d) => {
        const k = `${s.id}|${d}`
        if (draft[k]) return
        const plan = planOf(s, shiftOf(state.shifts, s.id, d))
        if (!plan) return
        draft[k] = { in: plan.in, out: plan.out, state: '정상', night: plan.night, memo: '계획 근무 불러옴' }
        n += 1
      }),
    )
    setDraft({ ...draft })
    setFlash(`5-2 근무일정표의 계획 근무 ${n}건을 채웠습니다. 실제 출·퇴근 시각으로 고쳐 주세요.`)
  }

  const checkNow = (kind: 'in' | 'out') => {
    if (!draft) return
    const k = `${staffId}|${today}`
    const cur: AttendanceDay = draft[k] ?? { in: '', out: '', state: '정상', night: false, memo: '' }
    const hhmm = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`
    const name = state.staff.find((s) => s.id === staffId)?.name ?? ''
    if (kind === 'in') {
      draft[k] = { ...cur, in: hhmm }
      setFlash(`${name}님 출근 ${hhmm}을 기록했습니다. [저장]을 누르세요.`)
    } else {
      draft[k] = { ...cur, out: hhmm, night: cur.night || nightHours(cur.in, hhmm) > 0 }
      setFlash(`${name}님 퇴근 ${hhmm}을 기록했습니다. [저장]을 누르세요.`)
    }
    setDraft({ ...draft })
  }

  const stats = state.staff.map((s) => ({ staff: s, stat: monthStat(s, dates, att, state.shifts) }))
  const total = stats.reduce(
    (a, x) => ({
      planHours: a.planHours + x.stat.planHours,
      worked: a.worked + x.stat.workedHours,
      night: a.night + x.stat.nightHours,
      overtime: a.overtime + x.stat.overtime,
      missing: a.missing + x.stat.missing,
    }),
    { planHours: 0, worked: 0, night: 0, overtime: 0, missing: 0 },
  )
  const staffing = staffingOf(state, monthDates(ym.y, ym.m))

  const sel = state.staff.find((s) => s.id === staffId) ?? state.staff[0]
  const selStat = stats.find((x) => x.staff.id === staffId)?.stat

  const print = () =>
    printDoc(
      <PrintPage title={`${ym.y}년 ${ym.m}월 출퇴근 및 근무시간 집계표`} sub={`${state.orgInfo.name} · 5-2 근무일정표 기준`} wide seal={['org']}>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              {['직원', '직책', '계획일수', '계획시간', '근무일수', '실근무시간', '야간시간', '초과시간', '지각', '조퇴', '결근', '미기록'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stats.map(({ staff, stat }) => (
              <tr key={staff.id}>
                <td className="border border-neutral-500 px-1 py-1">{staff.name}</td>
                <td className="border border-neutral-500 px-1 py-1">{rolesTextOf(staff)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.planDays}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.planHours}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.workedDays}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.workedHours}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.nightHours}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.overtime}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.late}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.early}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.absent}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{stat.missing}</td>
              </tr>
            ))}
            <tr>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 font-bold" colSpan={3}>
                합계
              </td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold">{Math.round(total.planHours)}</td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" />
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold">{Math.round(total.worked * 10) / 10}</td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold">{Math.round(total.night * 10) / 10}</td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold">{Math.round(total.overtime * 10) / 10}</td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" colSpan={4} />
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.5px] leading-relaxed">
          · 실근무시간은 출근·퇴근 시각의 차이이며, 퇴근이 출근보다 이른 경우 다음 날로 계산합니다.
          <br />· 실근무(인정)는 휴게시간을 뺀 시간입니다 — 주간·조리원 1시간, ◉ 24시간 근무 7시간(주간 6h+야간 1h)을 제외해 17시간.
          <br />· 야간시간은 22:00~06:00에 해당하는 시간, 초과시간은 주 40시간을 넘는 시간의 합입니다.
          <br />· 이 표는 시제품 화면에서 출력한 예시이며 실제 근로계약·급여 정산은 근로기준법과 취업규칙에 따릅니다.
        </div>
        <div className="mt-5 flex items-end justify-end gap-8 text-[10.5px]">
          <span>작성자 {state.staff.find((s) => s.id === state.session?.userId)?.name ?? '—'}</span>
          <span>확인자 {state.orgInfo.director}</span>
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="5-3"
        title="출퇴근 및 근무관리"
        desc="5-2 근무일정표의 계획 근무와 실제 출·퇴근을 일별로 대조하고, 월간 근무시간·야간·초과·지각을 자동 집계합니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 월간 집계표 출력
            </Btn>
            <Btn onClick={() => go('shift')}>
              <Icon.clock className="h-4 w-4" /> 5-2 근무일정표 보기
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="계획 근무시간" value={Math.round(total.planHours)} unit="시간" />
        <Stat label="실근무 합계" value={Math.round(total.worked * 10) / 10} unit="시간" tone="brand" />
        <Stat label="야간 근무" value={Math.round(total.night * 10) / 10} unit="시간" />
        <Stat label="초과 근무" value={Math.round(total.overtime * 10) / 10} unit="시간" tone={total.overtime ? 'warn' : 'gray'} />
      </div>

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[12.5px]">
          <span className="text-[13.5px] font-bold text-ink-800">인력배치 판정</span>
          <Badge tone={staffing.tone}>{staffing.summary}</Badge>
          <span className="text-ink-600">현원 {staffing.headcount}명 · 요양보호사 {staffing.rows[0].assigned}/{staffing.rows[0].required}명</span>
          {staffing.emptyDays.length ? <span className="font-semibold text-danger-600">미배치 {staffing.emptyDays.length}일</span> : null}
          {staffing.shortDays.length ? <span className="font-semibold text-warn-700">하루 8시간 미만 {staffing.shortDays.length}일</span> : null}
          <span className="ml-auto text-[12px] text-ink-600">5-2 근무일정표 기준 · 공동생활가정 9인 기준</span>
        </div>
      </Card>

      <DocToolbar
        editing={editing}
        hasData={Object.keys(state.attendance ?? {}).length > 0}
        onEdit={begin}
        onSave={save}
        onCancel={cancel}
        onPrint={print}
        editable={canEdit}
        lockReason="출퇴근 기록은 시설장·대표만 수정할 수 있습니다."
        meta={
          <>
            <span className="num">
              {ym.y}.{String(ym.m).padStart(2, '0')}
            </span>
            <span>
              미기록 <b className={cn('num', total.missing ? 'text-warn-700' : 'text-ink-800')}>{total.missing}</b>건
            </span>
          </>
        }
        extra={
          editing ? (
            <>
              <Btn size="sm" onClick={fillPlan}>
                <Icon.reset className="h-3.5 w-3.5" /> 계획대로 채우기
              </Btn>
              <Btn size="sm" onClick={() => checkNow('in')}>
                <Icon.clock className="h-3.5 w-3.5" /> 출근 체크
              </Btn>
              <Btn size="sm" onClick={() => checkNow('out')}>
                <Icon.clock className="h-3.5 w-3.5" /> 퇴근 체크
              </Btn>
            </>
          ) : undefined
        }
      />

      {/* 월 선택 + 기호 안내 */}
      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setYm((p) => (p.m === 1 ? { y: p.y - 1, m: 12 } : { y: p.y, m: p.m - 1 }))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">
              {ym.y}년 {ym.m}월
            </span>
            <button
              onClick={() => setYm((p) => (p.m === 12 ? { y: p.y + 1, m: 1 } : { y: p.y, m: p.m + 1 }))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="ml-2 hidden text-[12px] text-ink-600 sm:inline">
            ○ 주간 09:00–18:00(휴게 1h) · 조리원 07:00–16:00(휴게 1h) · ◉ 24시간 근무 09:00–익일 09:00(휴게 7h · 인정 17h)
          </span>
          <span className="ml-auto text-[12.5px] text-ink-600">
            오늘 <b className="text-ink-800">{fmtKoFull(today)}</b>
          </span>
        </div>
      </Card>

      <div className="grid gap-3 2xl:grid-cols-[minmax(0,1fr)_392px]">
        {/* 직원별 월 집계 */}
        <Card>
          <CardHead
            title="직원별 월간 집계"
            sub={`${monthKey} · 계획은 5-2 근무일정표, 실근무는 출·퇴근 기록`}
            icon={<Icon.grid />}
            right={<Badge tone={total.missing ? 'warn' : 'brand'}>{total.missing ? `미기록 ${total.missing}` : '기록 완료'}</Badge>}
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                  <th className="w-[92px] px-2 py-2 font-semibold">직원</th>
                  <th className="w-[80px] px-2 py-2 font-semibold">계획</th>
                  <th className="w-[86px] px-2 py-2 font-semibold">근무일</th>
                  <th className="w-[86px] px-2 py-2 font-semibold">실근무(인정)</th>
                  <th className="w-[86px] px-2 py-2 font-semibold">야간</th>
                  <th className="w-[86px] px-2 py-2 font-semibold">초과</th>
                  <th className="whitespace-nowrap px-2 py-2 font-semibold">지각/조퇴/결근</th>
                  <th className="w-[64px] px-2 py-2 text-center font-semibold">미기록</th>
                </tr>
              </thead>
              <tbody>
                {stats.map(({ staff, stat }) => (
                  <tr
                    key={staff.id}
                    onClick={() => setStaffId(staff.id)}
                    className={cn('cursor-pointer border-b border-ink-100 transition', staffId === staff.id ? 'bg-brand-50/60' : 'hover:bg-ink-50/60')}
                  >
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13.5px] font-bold text-ink-800">{staff.name}</span>
                        {staffId === staff.id ? <span className="rounded bg-brand-600 px-1 py-[1px] text-[10px] font-bold text-white">보고 있음</span> : null}
                      </div>
                      <div className="text-[11.5px] text-ink-600">{rolesTextOf(staff)}</div>
                    </td>
                    <td className="num px-2 py-2 text-ink-800">
                      {stat.planDays}일 · {stat.planHours}h
                    </td>
                    <td className="num px-2 py-2 font-semibold text-ink-800">{stat.workedDays}일</td>
                    <td className="num px-2 py-2 font-bold text-brand-700">{stat.workedHours}h</td>
                    <td className="num px-2 py-2 text-ink-800">{stat.nightHours}h</td>
                    <td className={cn('num px-2 py-2', stat.overtime > 0 ? 'font-bold text-warn-700' : 'text-ink-600')}>{stat.overtime}h</td>
                    <td className="px-2 py-2 text-[12.5px] text-ink-800">
                      {stat.late} · {stat.early} · {stat.absent}
                    </td>
                    <td className="px-2 py-2 text-center">
                      {stat.missing ? <Badge tone="warn">{stat.missing}</Badge> : <span className="text-[12px] text-ink-500">0</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* 일별 상세 */}
        <Card className="h-fit">
          <CardHead
            title={`${sel?.name ?? ''} 일별 출퇴근`}
            sub={`${rolesTextOf(sel)} · ${monthKey}`}
            icon={<Icon.clock />}
            right={selStat ? <Badge tone="blue">{selStat.workedHours}h</Badge> : null}
          />
          <div className="max-h-[620px] overflow-auto">
            <table className="w-full min-w-[460px] border-collapse text-[12.5px]">
              <thead className="sticky top-0 bg-ink-50/95 backdrop-blur">
                <tr className="border-b border-ink-200 text-left text-[11.5px] text-ink-700">
                  <th className="w-[52px] px-1.5 py-1.5 font-semibold">일자</th>
                  <th className="w-[34px] px-1 py-1.5 font-semibold">계획</th>
                  <th className="w-[46px] px-1 py-1.5 font-semibold">출근</th>
                  <th className="w-[46px] px-1 py-1.5 font-semibold">퇴근</th>
                  <th className="w-[40px] px-1 py-1.5 text-right font-semibold">체류</th>
                  <th className="w-[38px] px-1 py-1.5 text-right font-semibold">휴게</th>
                  <th className="w-[40px] px-1 py-1.5 text-right font-semibold">인정</th>
                  <th className="w-[72px] px-1 py-1.5 font-semibold">상태</th>
                </tr>
              </thead>
              <tbody>
                {dates.map((d) => {
                  const sym = shiftOf(state.shifts, staffId, d)
                  const plan = planOf(sel, sym)
                  const rec = row(staffId, d)
                  const h = rec ? workedHours(rec.in, rec.out, plan?.overnight) : 0
                  const brk = plan?.breakHours ?? 0
                  const net = rec ? netHours(rec.in, rec.out, brk, plan?.overnight) : 0
                  const planTitle = plan ? `${plan.time} · 휴게 ${plan.breakText} · 인정 ${plan.hours}h` : '휴무'
                  return (
                    <tr key={d} className={cn('border-b border-ink-100', d === today && 'bg-brand-50/40')}>
                      <td className="num px-1.5 py-1 text-[12px] text-ink-800">
                        {Number(d.slice(8))}일 <span className="text-[10.5px] text-ink-600">{DOW[dowIdx(d)]}</span>
                        {holidayOf(d) ? (
                          <div className="max-w-[52px] truncate text-[8.5px] font-bold text-danger-600" title={holidayOf(d)}>
                            {holidayOf(d)}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-1 py-1 text-center text-[13px] text-ink-700" title={planTitle}>
                        {sym}
                      </td>
                      {editing ? (
                        <>
                          <td className="px-1 py-0.5">
                            <Inp
                              type="time"
                              value={rec?.in ?? ''}
                              onChange={(v) => patchRow(staffId, d, { in: v })}
                              className="px-1 py-0.5 text-[12px]"
                            />
                          </td>
                          <td className="px-1 py-0.5">
                            <Inp
                              type="time"
                              value={rec?.out ?? ''}
                              onChange={(v) => patchRow(staffId, d, { out: v, night: nightHours(rec?.in ?? '', v, plan?.overnight) > 0 })}
                              className="px-1 py-0.5 text-[12px]"
                            />
                          </td>
                          <td className="num px-1 py-1 text-right text-[12px] text-ink-800">{h ? `${h}h` : '—'}</td>
                          <td className="num px-1 py-1 text-right text-[12px] text-ink-600">{rec && brk ? `${brk}h` : '—'}</td>
                          <td className="num px-1 py-1 text-right text-[12px] font-semibold text-ink-800">{rec ? `${net}h` : '—'}</td>
                          <td className="px-1 py-0.5">
                            <InlinePick
                              ariaLabel="근태"
                              className="w-full"
                              value={rec?.state ?? '정상'}
                              onPick={(v) => patchRow(staffId, d, { state: v as AttState })}
                              options={ATT_OPTS}
                            />
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="num px-1 py-1 text-[12px] text-ink-700">{rec?.in || <span className="text-ink-500">—</span>}</td>
                          <td className="num px-1 py-1 text-[12px] text-ink-700">{rec?.out || <span className="text-ink-500">—</span>}</td>
                          <td className="num px-1 py-1 text-right text-[12px] text-ink-800">{h ? `${h}h` : <span className="text-ink-500">—</span>}</td>
                          <td className="num px-1 py-1 text-right text-[12px] text-ink-600">{rec && brk ? `${brk}h` : <span className="text-ink-500">—</span>}</td>
                          <td className="num px-1 py-1 text-right text-[12px] font-semibold text-ink-800">{rec ? `${net}h` : <span className="font-normal text-ink-500">—</span>}</td>
                          <td className="px-1 py-1">
                            {rec ? (
                              <Badge tone={rec.state === '정상' ? 'brand' : rec.state === '휴무' ? 'gray' : rec.state === '결근' ? 'danger' : 'warn'}>
                                {rec.state}
                              </Badge>
                            ) : plan ? (
                              <Badge tone="warn">미기록</Badge>
                            ) : restDayName(d) ? (
                              <Badge tone="gray">{restDayName(d) === '일요일' ? '휴일' : '공휴일'}</Badge>
                            ) : (
                              <span className="text-[11.5px] text-ink-500">휴무</span>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
            계획 기호는 5-2 근무일정표에서 가져옵니다. 수정 모드에서 [계획대로 채우기]를 누르면 빈 날이 계획 시각으로 채워집니다.
            <br />
            인정 = 체류 − 휴게. {sel?.name ?? ''} 기준 {rolesTextOf(sel)?.includes('조리원') ? '○ 07:00~16:00(휴게 1h)' : '○ 09:00~18:00(휴게 1h)'}
            {' · '}◉ 09:00~익일 09:00(휴게 7h → 인정 17h)입니다.
          </div>
        </Card>
      </div>

      <div className="mt-3">
        <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
          출퇴근 기록은 이 브라우저에 저장되는 시제품 기준이며, 직원은 모두 가상 인물입니다. 초과·야간 시간은 근로기준법과 취업규칙에 따라 가산
          여부를 정해야 하므로 참고 집계로만 사용하세요.
        </Banner>
      </div>
    </>
  )
}

/* 5-2로 이동 */
