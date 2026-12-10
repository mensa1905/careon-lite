import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, Field, Icon, Inp, Modal, Sel } from '../components/ui'
import { DOW_ALL, daysInMonth, fmtKo, monthDates, todayISO, weekdayKo } from '../lib/date'
import type { ShiftSymbol } from '../lib/types'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate } from '../components/EditGate'
import { access, rolesSuffixOf, rolesTextOf } from '../lib/permissions'
import { cn } from '../lib/cn'
import { CHIP_STYLE, SHIFT_META, SYMBOL_ORDER, ShiftCalendar, monthWeeks } from '../components/ShiftCalendar'
import { SHIFT_LEGEND_TEXT, STAFF_HOURS_TEXT } from '../lib/workhours'
import { holidaysInMonth, holidayOf, isRestDay, restDayName, workdaysInMonth } from '../data/holidays'
import { staffingOf, staffingLine } from '../lib/staffing'
import { patternMonth, type PatternId } from '../lib/shiftPattern'
import {
  WORK_SYMBOL_LABEL,
  autoMonth,
  fmtWorkTime,
  hoursOfCell,
  hoursOfWorkTime,
  newWorkTime,
  symbolForType,
  staffShiftMeta,
  workTimeOfSymbol,
  workTimesOf,
  type AutoCell,
} from '../lib/worktime'
import type { WorkTime } from '../lib/types'

const STYLE: Record<ShiftSymbol, string> = {
  '○': 'bg-brand-50 text-brand-700 border-brand-200',
  '●': 'bg-brand-700 text-white border-brand-700',
  '◉': 'bg-accent-600 text-white border-accent-700',
  '◐': 'bg-brand-100 text-brand-800 border-brand-300',
  '△': 'bg-warn-50 text-warn-700 border-warn-200',
  'Ⅹ': 'bg-danger-50 text-danger-600 border-danger-200',
  '―': 'bg-ink-50 text-ink-500 border-ink-200',
}

const PATTERNS: { id: PatternId | 'auto'; label: string; desc: string }[] = [
  {
    id: 'auto',
    label: '5-1 근무형태 그대로 (종사자별 자동)',
    desc: '5-1 직원정보관리에 등록한 종사자별 근무형태·근무시간을 그대로 불러와 한 달을 채웁니다. 퐁당당·격일은 그 사람의 24시간 근무시간으로 3일 순환(◉ 1일 → 휴무 2일), 교대는 주 단위 주·야간, 주간·야간·오후·시간제는 월~금 근무로 편성합니다.',
  },
  {
    id: 'pong3',
    label: '퐁당당 3일 순환 (24시간 근무 → 휴무 → 휴무)',
    desc: '◉ 24시간 근무(09:00~익일 09:00 · 체류 24시간, 휴게 7시간=주간 6h+야간 1h, 공단인정 17시간) 1일 → ― 휴무 2일(48시간 휴무)을 3명이 하루씩 어긋나게 돌립니다. 달이 바뀌어도 순환이 끊기지 않게 날짜의 절대 일수로 위상을 잡습니다.',
  },
  { id: 'week5', label: '주간 5일 (09:00-18:00)', desc: '월~금 ○, 토·일 ―. 휴게 60분, 인정 8시간 기준입니다(조리원은 07:00~16:00). 공휴일도 근무를 고르지 않으면 공휴일은 ―로 비웁니다.' },
  { id: 'shift2', label: '2교대 (격주 주·야간)', desc: '한 주 ○, 다음 주 ●를 반복합니다. 주(월~일) 단위로 위상을 잡아 달이 바뀌어도 주·야간이 이어집니다.' },
  { id: 'clear', label: '일정 비우기', desc: '해당 월의 일정을 ― 로 초기화합니다.' },
]

/** 공단 근무형태 표기 — 달력·인쇄·상세의 공통 보기 */
const LEGEND: [ShiftSymbol, string][] = [
  ['○', '주간'],
  ['●', '야간'],
  ['◉', '24시간 근무(당직 · 17h)'],
  ['◐', '전일야간'],
  ['△', '반차'],
  ['Ⅹ', '휴가'],
  ['―', '휴무'],
]

export function ShiftPage() {
  const { state, update, setFlash, printDoc, today, go } = useStore()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 })
  const [view, setView] = useState<'calendar' | 'staff'>('calendar')
  const [sel, setSel] = useState<string | null>(null)
  const [dayOpen, setDayOpen] = useState<string | null>(null)
  const [applyOpen, setApplyOpen] = useState(false)
  const [pattern, setPattern] = useState<PatternId | 'auto'>('auto')
  /* 적용 기간 — 비워 두면 그 달 전체 */
  const [rangeFrom, setRangeFrom] = useState('')
  const [rangeTo, setRangeTo] = useState('')
  /* 한 칸의 근무를 5-1에 등록된 근무시간 중에서 고르는 창 */
  const [pick, setPick] = useState<{ staffId: string; date: string } | null>(null)
  /* 5-2에서 바로 근무시간을 하나 더 만들 때 쓰는 입력값 */
  const [wtAdd, setWtAdd] = useState({ open: false, type: '주간', start: '09:00', end: '18:00', overnight: false, brk: 1, sym: '○' as ShiftSymbol })
  /* 퐁당당 교대 직원이 기본 대상 — 명부의 근무형태(5-1)를 그대로 따른다 */
  const [targets, setTargets] = useState<string[]>(() => state.staff.filter((s) => s.workType === '퐁당당' && !s.locked).map((s) => s.id))
  /* 공휴일도 근무할지 — 요양원은 365일 돌아가므로 기본은 근무(휴무로 비우지 않음) */
  const [holidayOff, setHolidayOff] = useState(false)
  const gate = useEditGate()
  const editing = gate.editing

  const dates = useMemo(() => monthDates(ym.y, ym.m), [ym])
  const shiftOf = (staffId: string, date: string): ShiftSymbol => state.shifts[staffId]?.[date] ?? '―'
  const staffOf = (staffId: string) => state.staff.find((s) => s.id === staffId)
  const timesOf = (staffId: string) => workTimesOf(staffOf(staffId))
  const pickedTimeId = (staffId: string, date: string) => state.shiftTimes?.[staffId]?.[date]

  /** 한 칸에 근무를 넣는다 — 기호와 함께 5-1의 어느 근무시간인지도 남긴다 */
  const assign = (staffId: string, date: string, sym: ShiftSymbol, timeId?: string) => {
    update((d) => {
      d.shifts[staffId] = { ...(d.shifts[staffId] ?? {}), [date]: sym }
      if (timeId) {
        d.shiftTimes = d.shiftTimes ?? {}
        d.shiftTimes[staffId] = { ...(d.shiftTimes[staffId] ?? {}), [date]: timeId }
      } else if (d.shiftTimes?.[staffId]?.[date]) {
        const m = { ...d.shiftTimes[staffId] }
        delete m[date]
        d.shiftTimes[staffId] = m
      }
    })
  }

  /** 이 직원의 근무시간 중 그 칸에 찍혀 있는 것인가 */
  const cellOn = (staffId: string, date: string, w: WorkTime, sym: ShiftSymbol) => {
    if (sym !== w.symbol) return false
    const id = pickedTimeId(staffId, date)
    if (id) return id === w.id
    return workTimeOfSymbol(staffOf(staffId), sym)?.id === w.id
  }

  const addTimeFor = (staffId: string, date: string) => {
    const w = newWorkTime({ type: wtAdd.type, start: wtAdd.start, end: wtAdd.end, overnight: wtAdd.overnight, breakHours: Number(wtAdd.brk) || 0, symbol: wtAdd.sym })
    const h = hoursOfWorkTime(w)
    if (h.total <= 0) {
      setFlash('근무 종료 시각을 확인해 주세요 — 인정시간이 0시간입니다.')
      return
    }
    update((d) => {
      const it = d.staff.find((x) => x.id === staffId)
      if (!it) return
      it.workTimes = [...(it.workTimes?.length ? it.workTimes : workTimesOf(it)), w]
      d.shifts[staffId] = { ...(d.shifts[staffId] ?? {}), [date]: w.symbol }
      d.shiftTimes = d.shiftTimes ?? {}
      d.shiftTimes[staffId] = { ...(d.shiftTimes[staffId] ?? {}), [date]: w.id }
    })
    setWtAdd((v) => ({ ...v, open: false }))
    setFlash(`${staffOf(staffId)?.name ?? ''} 님에게 '${w.type} ${fmtWorkTime(w)}' 근무시간을 더하고 그 날 근무로 넣었습니다. (5-1 직원정보에도 저장됩니다)`)
  }

  const stat = (staffId: string) => {
    const stf = staffOf(staffId)
    let days = 0
    let hours = 0
    let holidayDays = 0
    let holidayHours = 0
    dates.forEach((d) => {
      const s = shiftOf(staffId, d)
      /* 5-1에 등록한 근무시간이 있으면 그 인정시간으로 센다(한 사람이 여러 시간을 가질 수 있으므로) */
      const h = hoursOfCell(state, stf, d)
      if (s === '○' || s === '●' || s === '◉' || s === '◐' || s === '△') {
        days++
        /* 공휴일·일요일 근무 — 8 급여관리의 휴일근로 가산 판정에 그대로 쓴다 */
        if (isRestDay(d)) {
          holidayDays++
          holidayHours += h
        }
      }
      hours += h
    })
    return {
      days,
      hours: Math.round(hours * 10) / 10,
      holidayDays,
      holidayHours: Math.round(holidayHours * 10) / 10,
    }
  }

  /** 고시 제51조④ — 연차 등 휴가는 근무시간으로 인정한다(판정에만 반영) */
  const leaveHours = (staffId: string) => dates.filter((d) => shiftOf(staffId, d) === 'Ⅹ').length * 8
  /** 24시간 교대(퐁당당) 직원 — 월 기준(평일×8) 대신 편성된 근무일수로 보므로 '교대'로 표시한다 */
  const isRotating = (staffId: string) => state.staff.find((s) => s.id === staffId)?.workType === '퐁당당'
  const judged = (staffId: string) => {
    const h = stat(staffId).hours
    if (!h && !leaveHours(staffId)) return '―'
    if (isRotating(staffId)) return '교대'
    return h + leaveHours(staffId) >= baseHours ? '충족' : '미달'
  }

  /** 고시 제49조 — 근무인원 1인당 월 기준 근무시간 = (공휴일·토요일 제외 근무가능일수) × 8시간 */
  const baseHours = useMemo(() => workdaysInMonth(ym.y, ym.m, dates) * 8, [dates, ym])
  const monthHolidays = useMemo(() => holidaysInMonth(ym.y, ym.m), [ym])
  const holidayMap = useMemo(() => Object.fromEntries(monthHolidays.map((h) => [h.date, h.name])), [monthHolidays])
  const staffing = useMemo(() => staffingOf(state, dates), [state, dates])
  const totalHours = state.staff.reduce((a, s) => a + stat(s.id).hours, 0)
  const nightDays = state.staff.reduce((a, s) => a + dates.filter((d) => ['●', '◉', '◐'].includes(shiftOf(s.id, d))).length, 0)
  const holidayWork = state.staff.reduce(
    (a, s) => {
      const st = stat(s.id)
      return { days: a.days + st.holidayDays, hours: a.hours + st.holidayHours }
    },
    { days: 0, hours: 0 },
  )

  /** 퐁당당 위상 — 명부의 퐁당당 순서로 고정해, 일부만 골라 적용해도 순환이 바뀌지 않는다 */
  const pongStaff = state.staff.filter((s) => s.workType === '퐁당당').map((s) => s.id)
  const offsetOf = (sid: string) => {
    const i = pongStaff.indexOf(sid)
    return i >= 0 ? i % 3 : Math.max(0, targets.indexOf(sid)) % 3
  }

  /** 적용할 날짜 — 기간을 비우면 그 달 전체 */
  const applyDates = useMemo(
    () => dates.filter((d) => (!rangeFrom || d >= rangeFrom) && (!rangeTo || d <= rangeTo)),
    [dates, rangeFrom, rangeTo],
  )

  /** 한 사람의 배치 — 미리보기와 실제 적용이 같은 함수를 쓴다(5-1 근무시간 포함) */
  const cellsFor = (sid: string, use: string[]): Record<string, AutoCell> => {
    const st = staffOf(sid)
    if (!st) return {}
    if (pattern === 'auto') return autoMonth(st, use, { offset: offsetOf(sid), holidayOff })
    const m = patternMonth(pattern as PatternId, use, { offset: pattern === 'pong3' ? offsetOf(sid) : 0, holidayOff })
    const out: Record<string, AutoCell> = {}
    Object.entries(m).forEach(([date, sym]) => {
      out[date] = { sym, timeId: workTimeOfSymbol(st, sym)?.id }
    })
    return out
  }

  const applyPattern = () => {
    if (!applyDates.length) {
      setFlash('적용할 기간을 확인해 주세요 — 시작일이 끝일보다 늦습니다.')
      return
    }
    update((d) => {
      targets.forEach((sid) => {
        const cells = cellsFor(sid, applyDates)
        const map = { ...(d.shifts[sid] ?? {}) }
        d.shiftTimes = d.shiftTimes ?? {}
        const tm = { ...(d.shiftTimes[sid] ?? {}) }
        Object.entries(cells).forEach(([date, c]) => {
          map[date] = c.sym
          if (c.timeId && c.sym !== '―' && c.sym !== 'Ⅹ') tm[date] = c.timeId
          else delete tm[date]
        })
        d.shifts[sid] = map
        d.shiftTimes[sid] = tm
      })
    })
    setApplyOpen(false)
    const p = PATTERNS.find((x) => x.id === pattern)
    const span = rangeFrom || rangeTo ? `${applyDates[0].slice(5).replace('-', '/')}~${applyDates[applyDates.length - 1].slice(5).replace('-', '/')}` : monthLabel
    setFlash(`${p?.label} 을(를) ${targets.length}명에게 적용했습니다 · ${span} (5-1에 등록한 근무시간대로 편성)${holidayOff ? ' · 공휴일은 휴무로 비웠습니다.' : ''}`)
  }

  const workingToday = state.staff.filter((s) => ['○', '●', '◉', '◐'].includes(state.shifts[s.id]?.[today] ?? ''))

  const monthLabel = `${ym.y}년 ${ym.m}월`
  const legendText = SHIFT_LEGEND_TEXT

  /** 공단 청구 서식(별지 제12호)형 — 직원 × 일자 격자 */
  const printStaffGrid = () =>
    printDoc(
      <PrintPage title="근 무 편 성 표" sub={`${monthLabel} · 아름다운요양원(노인요양공동생활가정) · 직원별 일자 근무현황`}>
        <PrintTable
          head={['연번', '성명', '직위', ...dates.map((d) => String(Number(d.slice(8))))]}
          rows={state.staff.map((s, i) => [i + 1, s.name, rolesTextOf(s), ...dates.map((d) => shiftOf(s.id, d))])}
        />
        <div className="mt-1.5 text-[8.5px] leading-relaxed text-neutral-700">보기 : {legendText}</div>
        <div className="mt-1.5 text-[8.5px] leading-relaxed text-neutral-700">{STAFF_HOURS_TEXT}</div>
        <div className="mt-2">
          <PrintTable
            head={['성명', '직종', '근무형태', '근무일수', '공단인정시간', '휴일근무', '월 기준', '판정']}
            rows={state.staff.map((s) => {
              const st = stat(s.id)
              return [
                s.name,
                rolesTextOf(s),
                s.workType || '전임',
                st.days,
                `${st.hours}시간`,
                st.holidayDays ? `${st.holidayDays}일 ${st.holidayHours}h` : '-',
                `${baseHours}시간`,
                judged(s.id),
              ]
            })}
          />
        </div>
        <div className="mt-1.5 text-[8px] leading-relaxed text-neutral-600">
          월 기준 근무시간은 「장기요양급여 제공기준 및 급여비용 산정방법 등에 관한 고시」 제49조(공휴일·토요일 제외 근무가능일수 × 8시간)에
          따른 값이며, 야간은 22:00~06:00, 주간은 24시간 중 야간을 제외한 시간으로 봅니다(제51조).
        </div>
      </PrintPage>,
    )

  /** 공단 청구 서식의 달력형 — 월간 달력에 근무자·근무형태를 그대로 편성 */
  const printCalendar = () =>
    printDoc(
      <PrintPage title="근 무 편 성 표" sub={`${monthLabel} · 아름다운요양원(노인요양공동생활가정) · 달력형 일자 근무현황`} wide>
        <table className="w-full table-fixed border-collapse text-[8.5px]">
          <thead>
            <tr>
              {DOW_ALL.map((d, i) => (
                <th
                  key={d}
                  className={cn(
                    'border border-neutral-400 bg-neutral-100 py-1 text-center font-bold',
                    i === 0 ? 'text-neutral-900' : 'text-neutral-700',
                  )}
                >
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthWeeks(ym.y, ym.m).map((week, wi) => (
              <tr key={wi}>
                {week.map((date, di) => {
                  if (!date) return <td key={`e${wi}-${di}`} className="border border-neutral-400 bg-neutral-50" />
                  const workers = state.staff
                    .filter((s) => shiftOf(s.id, date) !== '―')
                    .sort((a, b) => SYMBOL_ORDER.indexOf(shiftOf(a.id, date)) - SYMBOL_ORDER.indexOf(shiftOf(b.id, date)))
                  return (
                    <td key={date} className="border border-neutral-400 p-1 align-top" style={{ height: '30mm' }}>
                      <div className="font-bold">
                        {Number(date.slice(8))}일 ({weekdayKo(date)})
                        {holidayOf(date) ? <span className="ml-1 font-normal text-danger-700">· {holidayOf(date)}</span> : di === 0 ? <span className="ml-1 font-normal">· 휴</span> : null}
                      </div>
                      <div className="leading-[1.5]">
                        {workers.map((s) => (
                          <span key={s.id} className="mr-1.5 inline-block whitespace-nowrap">
                            {s.name} {shiftOf(s.id, date)}
                          </span>
                        ))}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-1.5 text-[8px] leading-relaxed text-neutral-700">보기 : {legendText}</div>
        <div className="mt-1.5 text-[8px] leading-relaxed text-neutral-700">{STAFF_HOURS_TEXT}</div>
        <div className="mt-2">
          <PrintTable
            head={['성명', '직종', '근무일수', '공단인정시간', '휴일근무', '월 기준', '판정']}
            rows={state.staff.map((s) => {
              const st = stat(s.id)
              return [
                s.name,
                rolesTextOf(s),
                st.days,
                `${st.hours}시간`,
                st.holidayDays ? `${st.holidayDays}일 ${st.holidayHours}h` : '-',
                `${baseHours}시간`,
                judged(s.id),
              ]
            })}
          />
        </div>
        <div className="mt-2">
          <PrintTable
            head={['직종', '기준', '배치', '판정', '산정 근거']}
            rows={staffing.rows.map((r) => [r.role, `${r.required}명`, `${r.assigned}명`, r.verdict, r.detail]).concat([
              ['공휴일', `${monthHolidays.length}일`, monthHolidays.map((h) => `${Number(h.date.slice(8))}일 ${h.name}`).join(', ') || '-', '', ''],
            ])}
          />
          <div className="mt-1 text-[8px] leading-relaxed text-neutral-700">
            인력배치 판정: {staffing.summary}. 공동생활가정 정원 9인 기준(요양보호사 3명당 1명·간호조무사 1명·조리원 1명)으로 비교한 참고값입니다.
          </div>
        </div>
      </PrintPage>,
    )

  const print = () => (view === 'calendar' ? printCalendar() : printStaffGrid())

  /* 날짜 상세 — 달력에서 하루를 골라 그 날 전체 근무를 확인·수정한다 */
  const dayDate = dayOpen
  const dayWorkers = dayDate ? state.staff.filter((s) => shiftOf(s.id, dayDate) !== '―') : []
  const dayHours = dayWorkers.reduce((a, s) => a + hoursOfCell(state, s, dayDate!), 0)
  const dayNight = dayWorkers.reduce((a, s) => a + staffShiftMeta(s, shiftOf(s.id, dayDate!), pickedTimeId(s.id, dayDate!)).night, 0)

  useEffect(() => {
    setDayOpen(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ym.y, ym.m])

  return (
    <>
      <PageHead
        no="5-2"
        title="근무일정표"
        desc="달력으로 보기와 직원별 보기 두 가지로 같은 근무일정을 봅니다. 어느 쪽에서 고쳐도 2-1 요양급여·5-3 출퇴근에 그대로 반영됩니다."
        actions={
          <Btn onClick={print}>
            <Icon.print className="h-4 w-4" /> 월간 출력
          </Btn>
        }
      />

      <DocToolbar
        editing={editing}
        hasData
        onEdit={() => gate.begin()}
        onSave={() => {
          gate.save()
          setFlash('근무일정표를 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        editable={access(state, 'shift').canWrite}
        lockReason={`근무일정표를 작성할 권한이 없습니다 (현재 ${access(state, 'shift').roleText}).`}
        meta={<span className="num">{monthLabel} · 직원 {state.staff.length}명</span>}
        extra={
          editing ? (
            <Btn size="sm" onClick={() => setApplyOpen(true)}>
              <Icon.grid className="h-3.5 w-3.5" /> 일괄등록
            </Btn>
          ) : null
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl bg-ink-100 p-1">
          <button onClick={() => setView('calendar')} className={cn('tab', view === 'calendar' && 'tab-active')}>
            달력으로 보기
          </button>
          <button onClick={() => setView('staff')} className={cn('tab', view === 'staff' && 'tab-active')}>
            직원별 보기
          </button>
        </div>
        <span className="text-[12px] text-ink-600">
          {view === 'calendar'
            ? '칸의 근무자를 누르면 5-1에 등록한 그 직원의 근무시간에서 고르고, 날짜를 누르면 그 날 전체를 고칠 수 있습니다.'
            : '표의 칸을 누르면 5-1에 등록한 그 직원의 근무시간에서 고릅니다. 고친 내용은 달력으로 보기에도 그대로 나타납니다.'}
        </span>
      </div>

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-2.5 text-[13px] text-ink-700">
          <span>
            오늘 근무{' '}
            <b className="font-bold text-brand-700">
              {workingToday.length ? workingToday.map((s) => s.name).join(' · ') : '없음'}
            </b>
          </span>
          <span className="hidden h-3 w-px bg-ink-200 sm:block" />
          <span>
            총 공단인정 <b className="num font-bold text-ink-900">{totalHours}시간</b>
          </span>
          <span>
            야간·전일야간 <b className="num font-bold text-ink-900">{nightDays}일</b>
          </span>
          <span title="일요일·법정공휴일에 편성된 근무 — 8 급여관리 휴일근로 가산 판정에 쓰입니다">
            휴일 근무{' '}
            <b className="num font-bold text-ink-900">{holidayWork.days}일</b>
            <span className="ml-1 text-[12px] text-ink-500">{holidayWork.hours}h · 가산 대상</span>
          </span>
          <span>
            월 기준 <b className="num font-bold text-ink-900">{baseHours}시간</b>
            <span className="ml-1 text-[12px] text-ink-500">평일−공휴일×8</span>
          </span>
          <span>
            공휴일 <b className="num font-bold text-ink-900">{monthHolidays.length}일</b>
          </span>
          <span className="ml-auto text-[12px] text-ink-500">기준에 못 미치는 직원은 직원별 보기에서 &lsquo;미달&rsquo;로 표시됩니다.</span>
        </div>
        <div className="border-t border-ink-100 px-4 py-1.5 text-[12px] text-ink-600">{STAFF_HOURS_TEXT}</div>
      </Card>

      {/* ── 인력배치 판정 — 공동생활가정 9인 기준 대비 가산·감산 ── */}
      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
          <span className="text-[13.5px] font-bold text-ink-800">월간 인력배치 판정</span>
          <Badge tone={staffing.tone}>{staffing.summary}</Badge>
          <span className="text-[12px] text-ink-600">현원 {staffing.headcount}명 · 공동생활가정 9인 기준</span>
          <span className="ml-auto text-[12px] text-ink-600">{staffingLine(staffing)}</span>
        </div>
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
          {staffing.rows.map((r) => (
            <div key={r.role} className="rounded-xl border border-ink-200 bg-white px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-ink-800">{r.role}</span>
                <Badge tone={r.verdict === '감산' ? 'danger' : r.verdict === '가산' ? 'blue' : 'brand'}>
                  {r.verdict === '감산'
                    ? `감산 위험 ${Math.max(0, r.hoursRequired - r.hoursAssigned)}h`
                    : r.verdict === '가산'
                      ? `가산 +${Math.max(0, r.hoursAssigned - r.hoursRequired)}h`
                      : '충족'}
                </Badge>
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="num text-[19px] font-extrabold text-ink-900">{r.assigned}</span>
                <span className="text-[12.5px] text-ink-600">/ 기준 {r.required}명 · {r.hoursAssigned}h</span>
              </div>
              <div className="text-[11.5px] leading-relaxed text-ink-600">{r.detail}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink-100 px-4 py-1.5 text-[12px] text-ink-700">
          <span>
            공휴일 {monthHolidays.length}일
            {monthHolidays.length ? <span className="text-ink-600"> — {monthHolidays.map((h) => `${Number(h.date.slice(8))}일 ${h.name}`).join(' · ')}</span> : null}
          </span>
          {staffing.emptyDays.length ? <span className="font-semibold text-danger-600">요양보호사 미배치 {staffing.emptyDays.length}일</span> : null}
          {staffing.shortDays.length ? <span className="font-semibold text-warn-700">하루 8시간 미만 {staffing.shortDays.length}일</span> : null}
          <span className="w-full text-[11.5px] text-ink-600">
            판정은 사람 수가 아니라 월 근무시간(기준 인원 × 월 기준 {staffing.baseHours}시간)으로 비교합니다 — 24시간 격일 근무는 하루에 한
            명이 서도 17시간으로 잡힙니다.
          </span>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 px-4 py-3">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setYm((v) => (v.m === 1 ? { y: v.y - 1, m: 12 } : { ...v, m: v.m - 1 }))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">{monthLabel}</span>
            <button
              onClick={() => setYm((v) => (v.m === 12 ? { y: v.y + 1, m: 1 } : { ...v, m: v.m + 1 }))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() + 1 })}
              className="ml-1 rounded-lg border border-ink-200 px-2 py-1 text-[12.5px] font-semibold text-ink-700 hover:bg-ink-50"
            >
              이번 달
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-700">
            {LEGEND.map(([s, l]) => (
              <span key={s} className="inline-flex items-center gap-1">
                <span className={cn('grid h-5 w-5 place-items-center rounded-md border text-[12px] font-bold', STYLE[s])}>{s}</span>
                {l}
              </span>
            ))}
          </div>
          {sel ? (
            <button
              onClick={() => setSel(null)}
              className="ml-auto rounded-lg border border-brand-300 bg-brand-50 px-2 py-1 text-[12px] font-semibold text-brand-700"
            >
              {sel} 강조 해제
            </button>
          ) : null}
        </div>

        {view === 'calendar' ? (
          <ShiftCalendar
            year={ym.y}
            month={ym.m}
            staff={state.staff}
            shiftOf={shiftOf}
            editing={editing}
            today={today}
            selected={sel}
            onChip={(staffId, date) => setPick({ staffId, date })}
            onDay={(date) => setDayOpen(date)}
            holidays={holidayMap}
          />
        ) : (
          <FormGate editing={editing} className="block overflow-x-auto">
            <table className="border-collapse">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 w-[128px] border-b border-r border-ink-200 bg-white px-3 py-2 text-left text-[12.5px] font-semibold text-ink-700">
                    직원
                  </th>
                  {dates.map((d) => {
                    const wd = weekdayKo(d)
                    const weekend = wd === '토' || wd === '일'
                    return (
                      <th
                        key={d}
                        className={cn(
                          'w-[30px] border-b border-l border-ink-100 px-0.5 py-1 text-center',
                          weekend ? 'bg-ink-50' : 'bg-white',
                          d === today && 'bg-brand-50',
                        )}
                      >
                        <div className={cn('num text-[11px] font-bold', d === today ? 'text-brand-700' : holidayOf(d) ? 'text-danger-600' : weekend ? 'text-ink-600' : 'text-ink-800')}>
                          {Number(d.slice(8))}
                        </div>
                        <div className="text-[8.5px] text-ink-500">{wd}</div>
                        {holidayOf(d) ? <div className="truncate text-[7.5px] font-bold text-danger-600" title={holidayOf(d)}>휴</div> : null}
                      </th>
                    )
                  })}
                  <th className="w-[52px] border-b border-l border-ink-200 bg-ink-50 px-1 text-center text-[11px] font-semibold text-ink-700">일수</th>
                  <th className="w-[44px] border-b border-ink-200 bg-ink-50 px-1 text-center text-[11px] font-semibold text-ink-700" title="일요일·법정공휴일 근무">휴일</th>
                  <th className="w-[76px] border-b border-ink-200 bg-ink-50 px-1 text-center text-[11px] font-semibold text-ink-700">공단인정시간</th>
                </tr>
              </thead>
              <tbody>
                {state.staff.map((s) => {
                  const st = stat(s.id)
                  return (
                    <tr key={s.id} className={cn('hover:bg-brand-50/20', sel === s.id && 'bg-brand-50')}>
                      <td className={cn('sticky left-0 z-10 border-b border-r border-ink-100 px-3 py-1.5', sel === s.id ? 'bg-brand-50' : 'bg-white')}>
                        <button onClick={() => setSel((v) => (v === s.id ? null : s.id))} className="block text-left">
                          <div className="text-[13px] font-bold text-ink-800">{s.name}</div>
                          <div className="text-[11px] text-ink-600">
                            {rolesSuffixOf(s) ? `${rolesSuffixOf(s)} · ` : ''}
                            {s.workType}
                          </div>
                          <div className="text-[10.5px] leading-tight text-brand-700">
                            {timesOf(s.id)
                              .map((w) => `${w.symbol} ${fmtWorkTime(w)}`)
                              .join(' · ')}
                          </div>
                        </button>
                      </td>
                      {dates.map((d) => {
                        const sym = shiftOf(s.id, d)
                        return (
                          <td key={d} className="border-b border-l border-ink-100 p-[2px]">
                            <button
                              onClick={() => setPick({ staffId: s.id, date: d })}
                              title={`${s.name} · ${shiftOf(s.id, d)} ${staffShiftMeta(s, shiftOf(s.id, d), pickedTimeId(s.id, d)).label} — 5-1에 등록한 근무시간에서 고릅니다`}
                              className={cn(
                                'grid h-6 w-full place-items-center rounded border text-[12px] font-bold transition hover:opacity-80',
                                STYLE[sym],
                              )}
                            >
                              {sym}
                            </button>
                          </td>
                        )
                      })}
                      <td className="num border-b border-l border-ink-200 bg-ink-50/60 text-center text-[12.5px] font-bold text-ink-700">{st.days}</td>
                      <td className={cn('num border-b border-ink-200 bg-ink-50/60 text-center text-[12px]', st.holidayDays ? 'font-bold text-warn-700' : 'text-ink-500')}>
                        {st.holidayDays || '—'}
                      </td>
                      <td className="num border-b border-ink-200 bg-ink-50/60 text-center text-[12.5px] font-bold text-accent-700">
                        {st.hours}h
                        {judged(s.id) === '미달' ? <span className="ml-1 text-[10px] font-semibold text-warn-800">미달</span> : null}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </FormGate>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px] text-ink-600">
          <span>공단인정시간: ○ 8h · ● 16h · ◉ 17h(체류 24h − 휴게 7h) · ◐ 8h · △ 4h · Ⅹ/― 0h 기준 · 휴가(연차)는 근무인정시간에 포함해 판정</span>
          <span className="text-[12px] text-ink-500">
            판정: 월 기준(평일−공휴일)×8시간 이상이면 충족, 퐁당당(24시간 교대)은 월 기준 대신 편성 근무일수로 보아 &lsquo;교대&rsquo;로 표시합니다. 휴일(일요일·공휴일) 근무는 8 급여관리의 휴일근로 가산으로 이어집니다.
          </span>
          <span>
            <span className="mr-2 sm:hidden">달력은 옆으로 넘겨서 봅니다.</span>
            {daysInMonth(ym.y, ym.m)}일 · 직원 {state.staff.length}명
          </span>
        </div>
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('근무일정표를 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={<>{monthLabel} · 직원 {state.staff.length}명</>}
      />

      <Modal
        open={!!dayDate}
        onClose={() => setDayOpen(null)}
        size="lg"
        title={dayDate ? `${Number(dayDate.slice(5, 7))}월 ${Number(dayDate.slice(8))}일 (${weekdayKo(dayDate)}) 근무` : ''}
        sub={
          dayDate
            ? `${dayWorkers.length}명 근무 · 인정 ${dayHours}시간 (야간 ${dayNight}시간) · 표시가 없는 직원은 휴무입니다.${restDayName(dayDate) ? ` · ${restDayName(dayDate)}` : ''}`
            : ''
        }
        footer={
          <>
            <Btn onClick={() => setDayOpen(null)}>닫기</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                const d = dayDate
                if (!d) return
                setDayOpen(null)
                setFlash(`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 근무를 확인했습니다.`)
              }}
            >
              확인
            </Btn>
          </>
        }
      >
        {dayDate ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="w-[104px] border border-ink-200 bg-ink-50 px-2 py-1.5 text-left text-[12px] font-bold text-ink-800">직원</th>
                  <th className="w-[92px] border border-ink-200 bg-ink-50 px-2 py-1.5 text-left text-[12px] font-bold text-ink-800">직종</th>
                  <th className="border border-ink-200 bg-ink-50 px-2 py-1.5 text-left text-[12px] font-bold text-ink-800">
                    근무형태 {editing ? '(눌러서 바꾸기)' : ''}
                  </th>
                  <th className="w-[92px] border border-ink-200 bg-ink-50 px-2 py-1.5 text-center text-[12px] font-bold text-ink-800">시간</th>
                  <th className="w-[78px] border border-ink-200 bg-ink-50 px-2 py-1.5 text-center text-[12px] font-bold text-ink-800">인정</th>
                </tr>
              </thead>
              <tbody>
                {state.staff.map((s) => {
                  const sym = shiftOf(s.id, dayDate)
                  const meta = staffShiftMeta(s, sym, pickedTimeId(s.id, dayDate))
                  const list = timesOf(s.id)
                  const extraSym = (['△', 'Ⅹ', '―'] as ShiftSymbol[]).filter((x) => !list.some((w) => w.symbol === x))
                  return (
                    <tr key={s.id} className={cn(sel === s.id && 'bg-brand-50')}>
                      <td className="border border-ink-100 px-2 py-1 text-[13px] font-bold text-ink-800">{s.name}</td>
                      <td className="border border-ink-100 px-2 py-1 text-[12.5px] text-ink-700">{rolesTextOf(s)}</td>
                      <td className="border border-ink-100 px-2 py-1">
                        {editing ? (
                          <div className="flex flex-wrap gap-1" data-shift-picks>
                            {list.map((w) => {
                              const on = cellOn(s.id, dayDate, w, sym)
                              const h = hoursOfWorkTime(w)
                              return (
                                <button
                                  key={w.id}
                                  onClick={() => assign(s.id, dayDate, w.symbol, w.id)}
                                  title={`${w.type} ${fmtWorkTime(w)} · 휴게 ${w.breakHours}h · 인정 ${h.total}h — 5-1에 등록한 근무시간`}
                                  data-shift-pick={w.id}
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-lg border-2 px-2 py-1 text-[12.5px] font-bold transition',
                                    on ? 'border-brand-700 bg-brand-100 text-brand-900 shadow-[inset_0_0_0_1px_rgba(2,115,52,.35)]' : 'border-slate-400 bg-white text-ink-800 hover:border-brand-600',
                                  )}
                                >
                                  <span className="text-[13px]">{w.symbol}</span>
                                  {w.type} <span className="num font-semibold">{fmtWorkTime(w)}</span>
                                </button>
                              )
                            })}
                            {extraSym.map((v) => (
                              <button
                                key={v}
                                onClick={() => assign(s.id, dayDate, v)}
                                title={SHIFT_META[v].label}
                                className={cn(
                                  'grid h-7 w-7 place-items-center rounded border text-[12px] font-bold transition',
                                  STYLE[v],
                                  v === sym && !pickedTimeId(s.id, dayDate) ? 'ring-2 ring-brand-500' : 'opacity-70 hover:opacity-100',
                                )}
                              >
                                {v}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className={cn('inline-flex items-center gap-1 rounded border px-1.5 py-[1px] text-[12px] font-semibold', CHIP_STYLE[sym])}>
                            {sym} {meta.label}
                          </span>
                        )}
                      </td>
                      <td className="num border border-ink-100 px-2 py-1 text-center text-[12px] text-ink-800">{meta.time}</td>
                      <td className="num border border-ink-100 px-2 py-1 text-center text-[12.5px] font-bold text-ink-800">{meta.hours}h</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
              ◉ 24시간 근무는 09:00~익일 09:00까지 체류 24시간 중 휴게 7시간(주간 6h + 야간 1h)을 빼고 주간 10시간·야간 7시간,
              합쳐 17시간을 공단인정으로 봅니다. ○ 주간은 09:00~18:00에서 휴게 1시간을 뺀 8시간이며, 조리원은 07:00~16:00(휴게 1h)입니다.
            </p>
          </div>
        ) : null}
      </Modal>

      {/* ── 한 칸의 근무 고르기 — 5-1에 등록된 그 직원의 근무시간에서 고른다 ── */}
      <Modal
        open={!!pick}
        onClose={() => setPick(null)}
        size="md"
        title={pick ? `${staffOf(pick.staffId)?.name ?? ''} 님 · ${Number(pick.date.slice(5, 7))}월 ${Number(pick.date.slice(8))}일 근무` : ''}
        sub="5-1 직원정보관리에 등록한 이 직원의 근무형태·근무시간입니다 — 누르면 그 날 근무로 들어갑니다."
        footer={
          <>
            <Btn onClick={() => setPick(null)}>닫기</Btn>
            <Btn variant="primary" onClick={() => setPick(null)}>
              확인
            </Btn>
          </>
        }
      >
        {pick
          ? (() => {
              const st = staffOf(pick.staffId)
              if (!st) return null
              const sym = shiftOf(pick.staffId, pick.date)
              const list = timesOf(pick.staffId)
              const dayLabel = `${Number(pick.date.slice(5, 7))}월 ${Number(pick.date.slice(8))}일`
              return (
                <div className="space-y-3" data-shift-pick-modal>
                  <div className="space-y-1.5">
                    {list.map((w) => {
                      const h = hoursOfWorkTime(w)
                      const on = cellOn(pick.staffId, pick.date, w, sym)
                      return (
                        <button
                          key={w.id}
                          onClick={() => assign(pick.staffId, pick.date, w.symbol, w.id)}
                          data-pick-time={w.id}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition',
                            on ? 'border-brand-700 bg-brand-50 shadow-[inset_0_0_0_1px_rgba(2,115,52,.35)]' : 'border-slate-400 bg-white hover:border-brand-600 hover:bg-brand-50/50',
                          )}
                        >
                          <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg border text-[16px] font-bold', STYLE[w.symbol])}>{w.symbol}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14.5px] font-extrabold text-ink-900">
                              {w.type} <span className="num">{fmtWorkTime(w)}</span>
                            </span>
                            <span className="block text-[12px] text-ink-600">
                              휴게 {w.breakHours ? `${w.breakHours}h` : '없음'} · 인정 <b className="text-accent-700">{h.total}h</b>
                              {h.night ? ` (주간 ${h.day}h · 야간 ${h.night}h)` : ''}
                            </span>
                          </span>
                          {on ? <span className="shrink-0 rounded bg-brand-600 px-1.5 py-[1px] text-[11px] font-bold text-white">이 날 근무</span> : null}
                        </button>
                      )
                    })}
                  </div>

                  <Field label="그 밖">
                    <div className="flex flex-wrap gap-1.5">
                      {(['△', 'Ⅹ', '―'] as ShiftSymbol[]).map((v) => (
                        <button
                          key={v}
                          onClick={() => assign(pick.staffId, pick.date, v)}
                          className={cn(
                            'inline-flex h-9 items-center gap-1.5 rounded-lg border-2 px-3 text-[13px] font-bold transition',
                            sym === v && !pickedTimeId(pick.staffId, pick.date) ? 'border-brand-700 ring-2 ring-brand-300' : 'border-slate-400',
                            STYLE[v],
                          )}
                        >
                          {v} {SHIFT_META[v].label}
                        </button>
                      ))}
                    </div>
                  </Field>

                  <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-bold text-ink-800">이 직원의 근무시간 더 만들기</span>
                      <span className="text-[11.5px] text-ink-600">추가하면 5-1 직원정보관리에도 함께 저장됩니다.</span>
                      <span className="ml-auto" data-add-time-toggle>
                        <Btn size="sm" onClick={() => setWtAdd((v) => ({ ...v, open: !v.open }))}>
                          <Icon.plus className="h-3.5 w-3.5" /> {wtAdd.open ? '닫기' : '근무시간 추가'}
                        </Btn>
                      </span>
                    </div>
                    {wtAdd.open ? (
                      <div className="mt-2 space-y-2 rounded-lg border border-ink-200 bg-white p-2.5">
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">근무형태</span>
                            <Sel
                              value={wtAdd.type}
                              onChange={(v) => setWtAdd((x) => ({ ...x, type: v, sym: symbolForType(v) }))}
                              options={['주간', '퐁당당', '오후', '야간', '교대', '격일', '시간제'].map((t) => ({ value: t, label: t }))}
                              className="min-w-[96px]"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">시작</span>
                            <Inp type="time" value={wtAdd.start} onChange={(v) => setWtAdd((x) => ({ ...x, start: v }))} className="num w-[104px] text-center" ariaLabel="새 근무 시작 시각" />
                          </label>
                          <span className="pb-2 text-[14px] font-bold text-ink-500">~</span>
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">종료</span>
                            <Inp type="time" value={wtAdd.end} onChange={(v) => setWtAdd((x) => ({ ...x, end: v }))} className="num w-[104px] text-center" ariaLabel="새 근무 종료 시각" />
                          </label>
                          <button
                            type="button"
                            onClick={() => setWtAdd((x) => ({ ...x, overnight: !x.overnight }))}
                            aria-pressed={wtAdd.overnight}
                            className={cn(
                              'h-[38px] rounded-lg border-2 px-2 text-[12.5px] font-bold',
                              wtAdd.overnight ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800',
                            )}
                          >
                            익일
                          </button>
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">휴게(h)</span>
                            <Inp
                              value={String(wtAdd.brk)}
                              onChange={(v) => setWtAdd((x) => ({ ...x, brk: Math.max(0, Number(v.replace(/[^0-9.]/g, '')) || 0) }))}
                              inputMode="numeric"
                              className="num w-[64px] text-center"
                              ariaLabel="새 근무 휴게시간"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">기호</span>
                            <Sel
                              value={wtAdd.sym}
                              onChange={(v) => setWtAdd((x) => ({ ...x, sym: v as ShiftSymbol }))}
                              options={(['○', '●', '◉', '◐', '△'] as ShiftSymbol[]).map((s) => ({ value: s, label: `${s} ${WORK_SYMBOL_LABEL[s]}` }))}
                              className="min-w-[96px]"
                            />
                          </label>
                          <span className="num pb-2 text-[13px] font-bold text-accent-700">
                            인정 {hoursOfWorkTime({ id: 'n', type: wtAdd.type, start: wtAdd.start, end: wtAdd.end, overnight: wtAdd.overnight, breakHours: wtAdd.brk, symbol: wtAdd.sym }).total}h
                          </span>
                          <span data-add-time-apply>
                            <Btn variant="primary" size="sm" className="mb-[1px]" onClick={() => addTimeFor(pick.staffId, pick.date)}>
                              추가하고 {dayLabel}에 넣기
                            </Btn>
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-700">
                    <span>근무시간이 여러 개면 날짜마다 다른 시간을 고를 수 있습니다.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPick(null)
                        go('staff')
                      }}
                      className="font-bold text-brand-700 underline"
                    >
                      5-1 직원정보관리에서 고치기
                    </button>
                  </div>
                </div>
              )
            })()
          : null}
      </Modal>

      <Modal
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        size="lg"
        title="근무일정 일괄등록"
        sub={`${monthLabel} · 선택한 직원에게 패턴을 적용합니다.`}
        footer={
          <>
            <Btn onClick={() => setApplyOpen(false)}>취소</Btn>
            <Btn variant="primary" onClick={applyPattern} disabled={!targets.length}>
              적용
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {PATTERNS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPattern(p.id)}
                className={cn(
                  'rounded-xl border p-3 text-left transition',
                  pattern === p.id ? 'border-brand-400 bg-brand-50/70' : 'border-ink-200 bg-white hover:border-ink-300',
                )}
              >
                <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink-800">
                  <span className={cn('grid h-4 w-4 place-items-center rounded-full border', pattern === p.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300')}>
                    {pattern === p.id ? '✓' : ''}
                  </span>
                  {p.label}
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-700">{p.desc}</p>
              </button>
            ))}
          </div>

          <Field label={`적용 대상 (${targets.length}명)`}>
            <div className="flex flex-wrap gap-1.5">
              {state.staff.map((s) => {
                const on = targets.includes(s.id)
                return (
                  <button
                    key={s.id}
                    onClick={() => setTargets((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]))}
                    className={cn(
                      'rounded-lg border px-2.5 py-1 text-[13px] font-semibold transition',
                      on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600 hover:text-ink-700',
                    )}
                  >
                    {s.name}{' '}
                    {s.locked ? <span className="text-[11px] font-bold text-danger-600">잠금</span> : null}{' '}
                    <span className="text-[11.5px] font-normal">
                      {rolesSuffixOf(s) ? `${rolesSuffixOf(s)} · ` : ''}
                      {timesOf(s.id)
                        .map((w) => `${w.type} ${fmtWorkTime(w)}`)
                        .join(' + ')}
                    </span>
                  </button>
                )
              })}
            </div>
          </Field>

          <Field label="적용 기간" hint="비워 두면 이 달 전체에 적용합니다 — 기간을 적으면 그 날짜에만 편성합니다">
            <div className="flex flex-wrap items-center gap-2">
              <Inp type="date" value={rangeFrom} onChange={setRangeFrom} className="w-[150px]" ariaLabel="적용 시작일" />
              <span className="text-[13px] font-bold text-ink-500">~</span>
              <Inp type="date" value={rangeTo} onChange={setRangeTo} className="w-[150px]" ariaLabel="적용 끝일" />
              <Btn size="sm" onClick={() => { setRangeFrom(''); setRangeTo('') }}>
                이 달 전체
              </Btn>
              <span className="num text-[12.5px] font-bold text-brand-700">{applyDates.length}일 적용</span>
            </div>
          </Field>

          <Field label="공휴일 처리" hint="공휴일은 근무로 둘지, 휴무로 비울지 고릅니다">
            <div className="flex flex-wrap gap-1.5">
              {[
                { v: false, label: '공휴일도 근무 (요양원 365일)' },
                { v: true, label: '공휴일은 휴무(―)' },
              ].map((o) => (
                <button
                  key={String(o.v)}
                  onClick={() => setHolidayOff(o.v)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[13px] font-semibold transition',
                    holidayOff === o.v ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600 hover:text-ink-700',
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {pattern === 'pong3' || pattern === 'clear' || pattern === 'auto' ? (
              <p className="mt-1 text-[12px] text-ink-600">
                {pattern === 'pong3' || pattern === 'auto'
                  ? '24시간 순환 근무는 날짜 위상으로만 돌아가므로 이 선택과 상관없이 공휴일에도 근무가 들어갑니다(주간·교대 근무자는 이 선택을 따릅니다).'
                  : '일정 비우기는 모든 날을 ―로 만듭니다.'}
              </p>
            ) : null}
          </Field>

          {targets.length ? (
            <Field
              label={`미리보기 — ${applyDates[0] ? `${Number(applyDates[0].slice(5, 7))}/${Number(applyDates[0].slice(8))}` : ''}~${applyDates.length ? `${Number(applyDates[applyDates.length - 1].slice(5, 7))}/${Number(applyDates[applyDates.length - 1].slice(8))}` : ''} · 적용 기간 합계`}
            >
              <div className="overflow-x-auto rounded-lg border border-ink-200">
                <table className="w-full min-w-[560px] border-collapse text-[12px]">
                  <thead>
                    <tr className="bg-ink-50 text-[11px] text-ink-700">
                      <th className="border-b border-ink-200 px-1.5 py-1 text-left font-semibold">직원 · 5-1 근무시간</th>
                      {applyDates.slice(0, 10).map((d) => (
                        <th key={d} className={cn('border-b border-l border-ink-100 px-0.5 py-1 text-center font-semibold', holidayOf(d) && 'bg-danger-50')}>
                          {Number(d.slice(8))}
                          <span className="ml-0.5 text-[8.5px] font-normal text-ink-600">{weekdayKo(d)}</span>
                        </th>
                      ))}
                      <th className="border-b border-l border-ink-200 px-1.5 py-1 text-center font-semibold">근무일</th>
                      <th className="border-b border-ink-200 px-1.5 py-1 text-center font-semibold">인정시간</th>
                      <th className="border-b border-ink-200 px-1.5 py-1 text-center font-semibold">휴일근무</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targets.map((sid) => {
                      const s = state.staff.find((x) => x.id === sid)
                      if (!s) return null
                      const cells = cellsFor(sid, applyDates)
                      const vals = applyDates.map((d) => cells[d]?.sym ?? '―')
                      const duty = vals.filter((v) => v === '◉').length
                      const workDays = vals.filter((v) => v !== '―' && v !== 'Ⅹ').length
                      const hrs = applyDates.reduce((a, d) => {
                        const c = cells[d]
                        if (!c || c.sym === '―' || c.sym === 'Ⅹ') return a
                        const w = c.timeId ? timesOf(sid).find((x) => x.id === c.timeId) : workTimeOfSymbol(s, c.sym)
                        return a + (w ? hoursOfWorkTime(w).total : SHIFT_META[c.sym].hours)
                      }, 0)
                      const holidayWork = applyDates.filter((d) => vals[applyDates.indexOf(d)] !== '―' && vals[applyDates.indexOf(d)] !== 'Ⅹ' && isRestDay(d)).length
                      return (
                        <tr key={sid} className="border-b border-ink-100 last:border-0">
                          <td className="px-1.5 py-1 text-[12px] font-bold text-ink-800">
                            {s.name}
                            <div className="text-[10.5px] font-normal text-brand-700">
                              {timesOf(sid)
                                .map((w) => `${w.type} ${fmtWorkTime(w)}`)
                                .join(' / ')}
                            </div>
                          </td>
                          {applyDates.slice(0, 10).map((d) => (
                            <td key={d} className={cn('border-l border-ink-100 px-0.5 py-1 text-center font-bold', STYLE[cells[d]?.sym ?? '―'])}>
                              {cells[d]?.sym ?? '―'}
                            </td>
                          ))}
                          <td className="num border-l border-ink-200 px-1.5 py-1 text-center font-bold text-ink-800">
                            {workDays}일
                            {duty ? <span className="ml-1 text-[10.5px] font-normal text-accent-700">◉{duty}</span> : null}
                          </td>
                          <td className="num border-l border-ink-100 px-1.5 py-1 text-center font-bold text-accent-700">{Math.round(hrs * 10) / 10}h</td>
                          <td className={cn('num px-1.5 py-1 text-center', holidayWork ? 'font-bold text-warn-700' : 'text-ink-500')}>
                            {holidayWork}일
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-[12px] text-ink-600">
                미리보기는 실제 적용과 같은 계산식입니다. 근무일 칸은 5-1에 등록한 근무시간으로 인정시간을 계산하며, 휴일근무는 일요일·법정공휴일에 편성된 근무입니다.
              </p>
            </Field>
          ) : null}

          <Banner tone="warn">
            고른 날짜의 이미 등록된 일정은 덮어씁니다. 24시간 순환(퐁당당·격일)은 ◉(휴게 7h · 인정 17h) 1일 → ―(휴무) 2일이
            하루씩 돌아가고, 휴무는 연속 48시간이 됩니다. 날짜의 절대 일수로 위상을 잡아 지난달 근무와 이어집니다.
          </Banner>
          <div className="rounded-xl bg-ink-50 p-3 text-[12.5px] text-ink-700">
            오늘({fmtKo(todayISO())}) 근무자: {workingToday.map((s) => s.name).join(' · ') || '없음'} · 이 값이 2-1 요양급여제공 기록의
            작성자 후보와 시설운영일지에 바로 반영됩니다.
          </div>
        </div>
      </Modal>
    </>
  )
}
