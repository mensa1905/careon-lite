import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { Icon } from '../components/ui'
import { addDays, fmtKoFull, isoOf, nowTime, parseISO, todayISO, weekdayKo } from '../lib/date'
import { PrintPage } from '../components/PrintDocs'
import { Badge, Btn, Modal } from '../components/ui'
import { NOTICE_ORDER, OPERATOR_SENDER, type NoticeCat } from '../data/operatorNotices'
import type { ScreenKey } from '../lib/types'
import { crossCheckSummary } from '../lib/crossCheck'
import { residentName } from '../lib/office'
import { collectAdmitIssues } from '../lib/admitCheck'
import { CrossGroupList, groupCross } from '../components/CrossGroupList'
import { dayMissing, missingSummary } from '../lib/homeMissing'
import { NotifyAdmin } from '../components/NotifyAdmin'
import { approveQueue, myOpenRequests, rejectedMine, reviewQueue, staffName, unclosedYesterday } from '../lib/office'
import { access } from '../lib/permissions'
import { medDoseDue } from '../lib/medPlan'
import { activeEvalSet, computeEvalStatus, summarize } from '../lib/evalStatus'
import { kickBoard, requestEvalOpen } from '../lib/evalKicks'
import { mySignTasks, SIGN_TASK_KIND_LABEL } from '../lib/signTask'
import { IS_LITE_MODE, menuOn } from '../config/appMode'

/* ────────────────────────────────────────────────────────────
   첫 화면(홈) — 케어포 일일현황판과 같은 구성
   상단: 제목·날짜 이동·기준시각
   1단: 수급자 현황 | 직원 근무 현황 | 목욕/야간·면회·프로그램급여(3단 스택)
   2단: 일정 계획(달력·프로그램·치료·상담·면회 통합) | 오늘의 누락·미작성 | 인수인계 요약·알림센터(맨 아래)
   ──────────────────────────────────────────────────────────── */

const WD = ['일', '월', '화', '수', '목', '금', '토']

/** 프로그램 유형 → 케어포 대시보드 구분 */
const PROGRAM_CATS: { label: string; types: string[] }[] = [
  { label: '신체', types: ['신체'] },
  { label: '인지', types: ['인지'] },
  { label: '여가', types: ['정서', '여가'] },
  { label: '기타', types: ['사회', '기타'] },
  { label: '맞춤형', types: ['기능회복'] },
]

const fmtLong = (iso: string) => {
  const d = parseISO(iso)
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`
}

const fmtShort = (iso: string) => {
  const d = parseISO(iso)
  return `${d.getMonth() + 1}.${d.getDate()}`
}

/** 운영사 알림 구분 꼬리표 — 연회색 카드 위에서도 튀지 않는 낮은 채도 */
const NOTICE_TONE: Record<NoticeCat, string> = {
  '고시·평가': 'border-ink-300 bg-white text-ink-800',
  업데이트: 'border-brand-200 bg-brand-50 text-brand-700',
  점검: 'border-warn-200 bg-warn-50 text-warn-700',
  안내: 'border-ink-200 bg-white text-ink-700',
}
const NOTICE_READ_KEY = 'areumdaun-notice-read'

/** 일정 계획 카드의 하루 일정 한 줄 — 상담은 '상담' 꼬리표로 구분 */
type DayEvent = { time: string; title: string; sub: string; to: ScreenKey; tag?: string }

function Bar({ pct, tone = 'brand' }: { pct: number; tone?: 'brand' | 'muted' }) {
  return (
    <div className="h-[6px] w-full overflow-hidden rounded-full bg-ink-100">
      <div
        className={cn('h-full rounded-full transition-all', tone === 'brand' ? 'bg-brand-500' : 'bg-ink-300')}
        style={{ width: `${Math.max(0, Math.min(100, Math.round(pct)))}%` }}
      />
    </div>
  )
}

function Metric({
  label,
  value,
  tail,
  unit,
  strong,
  tone,
  big,
}: {
  label: string
  value: string | number
  tail?: string
  unit?: string
  strong?: boolean
  tone?: 'brand' | 'ink'
  /** 위 3열 스택과 높이를 맞추는 카드에서 큰 숫자로 채움 */
  big?: boolean
}) {
  return (
    <div className={cn(big ? 'px-2 py-2' : 'px-3 py-2', strong && 'rounded-lg bg-ink-50')}>
      <div
        className={cn(
          'flex items-end font-medium leading-[1.3] text-ink-700',
          big ? 'min-h-[18px] text-[12px] [overflow-wrap:anywhere]' : 'h-[28px] text-[11px]',
        )}
      >
        {label}
      </div>
      <div className={cn('flex items-baseline gap-1', big ? 'mt-1' : 'mt-0.5')}>
        <span
          className={cn(
            'num font-extrabold leading-none tracking-tight',
            big ? 'text-[30px]' : 'text-[26px]',
            tone === 'brand' ? 'text-brand-600' : 'text-ink-900',
          )}
        >
          {value}
        </span>
        {tail ? <span className="num text-[13px] font-semibold text-ink-700">{tail}</span> : null}
        {unit ? <span className="text-[12.5px] font-medium text-ink-700">{unit}</span> : null}
      </div>
    </div>
  )
}

function MoveBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-full border border-ink-200 bg-white px-2.5 py-[3px] text-[12px] font-semibold text-ink-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
    >
      메뉴이동
    </button>
  )
}

/* 첫 방문·구버전 안내 — 이 브라우저에 기록이 없거나 예전 판을 옮겨 왔을 때 홈 맨 위에 한 번 보여 준다 */
function FirstRunNote() {
  const { loadReport } = useStore()
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem('areumdaun-firstrun-dismissed') === '1'
    } catch {
      return false
    }
  })
  if (closed) return null
  if (!loadReport.fresh && (!loadReport.from || loadReport.from === 'areumdaun-care-v31')) return null
  const fresh = loadReport.fresh
  const close = () => {
    setClosed(true)
    try {
      sessionStorage.setItem('areumdaun-firstrun-dismissed', '1')
    } catch {
      /* 저장소를 못 쓰는 환경 */
    }
  }
  return (
    <div
      className={cn(
        'flex flex-wrap items-start gap-2 rounded-xl border px-3 py-2 text-[13px] leading-relaxed',
        fresh ? 'border-warn-200 bg-warn-50 text-warn-900' : 'border-brand-200 bg-brand-50 text-brand-900',
      )}
    >
      <Icon.alert className={cn('mt-[2px] h-4 w-4 shrink-0', fresh ? 'text-warn-600' : 'text-brand-600')} />
      <span className="min-w-0 flex-1">
        {fresh ? (
          <>
            <b>이 브라우저에는 저장된 기록이 없어 시연용 기본 자료로 시작했습니다.</b> 다른 PC에서 쓰던 기록은 우측 상단{' '}
            <b>저장본 관리</b>에서 불러올 수 있습니다.
          </>
        ) : (
          <>
            이전에 쓰시던 기록을 <b>새 버전으로 그대로 옮겼습니다.</b> 어르신·직원·기록은 모두 그대로이니 화면 그대로 이어서 쓰시면 됩니다.
          </>
        )}
      </span>
      <button onClick={close} className="shrink-0 rounded-md border border-ink-200 bg-white px-2 py-0.5 text-[12px] font-bold text-ink-700 hover:bg-ink-50">
        확인
      </button>
    </div>
  )
}

export function HomePage() {
  const { state, go, today, setRid, printDoc, update, setFlash } = useStore()
  /* 본사 배포(공지·매뉴얼·서식)가 이 목록에 바로 쌓인다 — 코드 기본값 + 배포판 */
  const notices = useMemo(() => {
    const list = state.notices?.length ? state.notices : NOTICE_ORDER
    return [...list].sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
      return b.date.localeCompare(a.date)
    })
  }, [state.notices])
  const [date, setDate] = useState(today)
  const [now, setNow] = useState(() => nowTime())

  useEffect(() => {
    const t = window.setInterval(() => setNow(nowTime()), 30_000)
    return () => window.clearInterval(t)
  }, [])
  const [cursor, setCursor] = useState(() => {
    const d = parseISO(today)
    return { y: d.getFullYear(), m: d.getMonth() + 1 }
  })

  const admitted = state.residents.filter((r) => r.status !== '퇴소')
  const outNow = state.residents.filter((r) => r.status === '외출중')
  const stayedOut = (state.records['m-1-5'] ?? []).filter((r) => r.values.kind === '외박' && r.values.outDate === date).length
  const newAdmits = admitted.filter((r) => r.admitDate >= addDays(date, -30) && r.admitDate <= date).length

  /* ── 평가 감점 방지(킥) — 지표 판정과 같은 계산을 홈에서도 한 번에 본다 ── */
  const evalSet = useMemo(() => activeEvalSet(state), [state])
  const evalItems = evalSet.items
  const evalStatus = useMemo(() => computeEvalStatus(state, today, evalItems), [state, today, evalItems])
  const evalSum = useMemo(() => summarize(evalStatus, evalItems), [evalStatus, evalItems])
  const kicks = useMemo(() => kickBoard(state, today, evalItems), [state, today, evalItems])

  const staff = state.staff
  const symOf = (id: string) => state.shifts[id]?.[date] ?? ''
  const working = staff.filter((s) => ['○', '●', '◉', '◐'].includes(symOf(s.id)))
  const night = working.filter((s) => symOf(s.id) === '●' || symOf(s.id) === '◉').length
  const vacation = staff.filter((s) => symOf(s.id) === 'Ⅹ').length
  const training = staff.filter((s) => symOf(s.id) === '△').length
  const off = staff.filter((s) => symOf(s.id) === '―').length

  /* ── 오늘의 누락·미작성 — 급여제공 시간대(아침 09:30·점심 13:30·저녁 19:00·마감 21:00)를
   *    반영해, 아직 시각이 오지 않은 기록은 누락으로 세지 않고 '예정'으로 나눈다. ── */
  const dayRec = useMemo(() => dayMissing(state, date, today, now), [state, date, today, now])
  /* 간략판 — 켜 두지 않은 화면(상담·외출 등)의 누락은 세지 않는다 */
  const missing = IS_LITE_MODE ? dayRec.missing.filter((m) => menuOn(m.screen)) : dayRec.missing
  const upcoming = IS_LITE_MODE ? dayRec.upcoming.filter((m) => menuOn(m.screen)) : dayRec.upcoming
  const missingChips = useMemo(() => missingSummary(missing), [missing])

  /* ── 입소일 역전(3-2·3-4-1~4·1-1-4) — 시설장이 먼저 봐야 하는 날짜 경고(누락 건수와 따로 센다) ── */
  const dateIssues = collectAdmitIssues(state)

  /* ── 인수인계 요약: 요양·간호·외출·응급 특이사항 ── */
  const handoverRows: { rid: string; tag: string; text: string; screen: ScreenKey }[] = []
  admitted.forEach((r) => {
    ;[0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, -n)).forEach((d) => {
      const day = state.care[`${r.id}|${d}`]
      Object.entries(day?.notes ?? {}).forEach(([, v]) => {
        if (v && v.trim()) handoverRows.push({ rid: r.id, tag: d === today ? '요양' : `요양 ${d.slice(5).replace('-', '.')}`, text: v, screen: 'care' })
      })
    })
    const nd = state.nurse[`${r.id}|${today}`]
    if (nd?.special?.trim()) handoverRows.push({ rid: r.id, tag: '간호', text: nd.special, screen: 'nurse' })
    if (nd?.detail?.trim()) handoverRows.push({ rid: r.id, tag: '간호', text: nd.detail, screen: 'nurse' })
    /* 투약 — 지난 시간대 중 아직 확인 안 된 건이 있으면 인수인계에 한 줄 남긴다(3-2로 바로감) */
    const dose = medDoseDue(state, r.id, today, now)
    if (dose && dose.dueTotal > dose.dueChecked)
      handoverRows.push({
        rid: r.id,
        tag: '투약',
        text: `3-2 투약기록 ${dose.dueChecked}/${dose.dueTotal}시간대 확인 — 지난 시간대 투약 확인 필요`,
        screen: 'nurse-med',
      })
  })
  ;(state.records['m-1-5'] ?? [])
    .filter((x) => x.values.outDate === today || (!x.values.backDate && x.values.outDate < today))
    .forEach((x) =>
      handoverRows.push({
        rid: x.rid ?? '',
        tag: x.values.backDate ? '외출' : '미복귀',
        text: `${x.values.kind} ${x.values.outTime} ${x.values.place || x.values.hospital || ''}${x.values.backDate ? ` → 복귀 ${x.values.backTime}` : ' — 복귀 확인 필요'}`,
        screen: 'm-1-5',
      }),
    )
  ;(state.records['m-2-1-3'] ?? [])
    .filter((x) => x.values.date === today)
    .forEach((x) => handoverRows.push({ rid: x.rid ?? '', tag: '특이', text: x.values.content || x.values.action || '', screen: 'm-2-1-3' }))

  /* 고충·인권 처리 중 사안과 오늘의 재난·안전 기록도 인수인계에 포함 */
  ;(state.rightsCases ?? [])
    .filter((c) => c.state === '접수' || c.state === '조사 중')
    .forEach((c) =>
      handoverRows.push({
        rid: c.rid ?? '',
        tag: '고충',
        text: `${c.kind}(${c.state}) ${c.content}`,
        screen: 'm-6-5',
      }),
    )
  ;(state.disasters ?? [])
    .filter((d) => d.date === today)
    .forEach((d) => handoverRows.push({ rid: '', tag: '재난', text: `${d.type} · ${d.kind} — ${d.content}`, screen: 'm-6-6' }))

  const tomorrow = addDays(today, 1)
  const nextShift = staff.filter((s) => ['○', '●', '◉', '◐'].includes(state.shifts[s.id]?.[tomorrow] ?? ''))

  const handoverPrint = () =>
    (
      <PrintPage title="일일 인수인계 요약" sub={`${date} · 아름다운요양원`}>
        <table className="w-full border-collapse text-[10.5px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left" style={{ width: '54px' }}>수급자</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left" style={{ width: '46px' }}>구분</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">내용</th>
            </tr>
          </thead>
          <tbody>
            {handoverRows.length ? (
              handoverRows.map((h, i) => (
                <tr key={i}>
                  <td className="border border-neutral-500 px-1.5 py-1 text-center">{state.residents.find((r) => r.id === h.rid)?.name ?? h.rid}</td>
                  <td className="border border-neutral-500 px-1.5 py-1 text-center">{h.tag}</td>
                  <td className="border border-neutral-500 px-1.5 py-1">{h.text}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={3} className="border border-neutral-500 px-1.5 py-6 text-center">특이사항 없음</td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="mt-2 text-[10px] leading-relaxed text-neutral-600">
          야간 근무자 인수인계용 요약입니다. 미복귀·응급·투약 관련 사항은 반드시 구두로 다시 확인하세요.
        </div>
      </PrintPage>
    )

  const programRows = useMemo(() => {
    const di = ['월', '화', '수', '목', '금', '토', '일'].indexOf(weekdayKo(date))
    return PROGRAM_CATS.map((cat) => {
      const scheds = state.programScheds.filter((s) => {
        const p = state.programs.find((x) => x.id === s.programId)
        return s.dowIdx === di && p && cat.types.includes(p.type)
      })
      const done = scheds.filter((s) => state.programLogs[`${s.id}|${date}`]?.done).length
      const first = scheds.slice().sort((a, b) => a.time.localeCompare(b.time))[0]
      return { ...cat, planned: scheds.length, done, time: first?.time ?? '' }
    })
  }, [state.programScheds, state.programs, state.programLogs, date])

  /* ── 알림센터: 운영사(사업자)가 고객 기관에 보내는 공지 ──
   * 기관 자체 공지(10-4)와 섞지 않는다. 상세는 모달로 읽고, ESC·뒤로가기로 닫힌다. */
  const [noticeOpen, setNoticeOpen] = useState<'list' | string | null>(null)
  /* 기관 → 보호자·직원 알림 발송 관리자(발송 이력·수동 발송) */
  const [notifyOpen, setNotifyOpen] = useState(false)
  const [readNotices, setReadNotices] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(NOTICE_READ_KEY)
      return raw ? (JSON.parse(raw) as string[]) : []
    } catch {
      return []
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(NOTICE_READ_KEY, JSON.stringify(readNotices))
    } catch {
      /* 저장 공간이 없으면 무시 — 읽음 표시는 화면에서만 유지 */
    }
  }, [readNotices])
  const openNotice = (id: string) => {
    setNoticeOpen(id)
    setReadNotices((prev) => (prev.includes(id) ? prev : [...prev, id]))
    /* 본사 배포 확인율 — 이 기관(primary 회원사)이 열었다고 남긴다 */
    const mid = state.hq?.members.find((m) => m.primary)?.id
    if (mid) {
      update((d) => {
        const n = d.notices?.find((x) => x.id === id)
        if (n && !n.readBy?.includes(mid)) n.readBy = [...(n.readBy ?? []), mid]
      })
    }
  }
  const unread = notices.filter((n) => !readNotices.includes(n.id)).length
  /* 서식 교차점검 — 3-1 간호기록지 · 12-8 욕창관리 · 2-1 요양급여 불일치(이번 주) */
  const cross = useMemo(() => crossCheckSummary(state, todayISO()), [state])
  /* 같은 유형은 한 줄로 묶어 센다 — 이름만 바뀐 문장이 6줄 늘어서지 않게 */
  const crossGroupCount = useMemo(() => groupCross(cross.week).length, [cross])
  const [crossOpen, setCrossOpen] = useState(false)
  const selNotice = noticeOpen && noticeOpen !== 'list' ? notices.find((n) => n.id === noticeOpen) ?? null : null

  const counsels = useMemo(
    () => state.counsel.filter((c) => c.date === date).sort((a, b) => a.start.localeCompare(b.start)),
    [state.counsel, date],
  )

  const visits = useMemo(
    () =>
      (state.records['m-10-7'] ?? [])
        .filter((r) => r.values.date === date && r.values.state !== '취소')
        .sort((a, b) => (a.values.time ?? '').localeCompare(b.values.time ?? '')),
    [state.records, date],
  )

  const bathList = admitted.filter((r) => r.bathDay === weekdayKo(date))
  const handover = state.facility[date] ? 1 : 0

  /* 달력 */
  const grid = useMemo(() => {
    const first = isoOf(cursor.y, cursor.m, 1)
    const lead = parseISO(first).getDay()
    const last = new Date(cursor.y, cursor.m, 0).getDate()
    const cells: (string | null)[] = Array.from({ length: lead }, () => null)
    for (let d = 1; d <= last; d++) cells.push(isoOf(cursor.y, cursor.m, d))
    return cells
  }, [cursor])

  const eventsOn = (d: string) => {
    const di = ['월', '화', '수', '목', '금', '토', '일'].indexOf(weekdayKo(d))
    const progs = state.programScheds
      .filter((s) => s.dowIdx === di)
      .map((s): DayEvent => ({
        time: s.time,
        title: state.programs.find((p) => p.id === s.programId)?.name ?? '프로그램',
        sub: `${s.group} · ${s.place}`,
        to: 'progRec',
      }))
    const cs = state.counsel
      .filter((c) => c.date === d)
      .map((c): DayEvent => ({
        time: c.start,
        title: `${residentName(state, c.rid)} ${c.kind} 상담`,
        sub: `${c.method} · ${staffName(state, c.staffId)}`,
        to: 'counsel',
        tag: '상담',
      }))
    const vs = (state.records['m-10-7'] ?? [])
      .filter((r) => r.values.date === d && r.values.state !== '취소')
      .map((r): DayEvent => ({ time: r.values.time ?? '', title: `면회 ${r.values.name ?? ''}`, sub: r.values.visitor ?? '', to: 'm-10-7' }))
    return [...progs, ...cs, ...vs].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
  }

  /** 달력 점 — 매주 반복되는 프로그램은 빼고, 날짜가 지정된 상담·면회만 표시 */
  const monthEvents = useMemo(() => {
    const map: Record<string, number> = {}
    grid.forEach((d) => {
      if (!d) return
      const cs = state.counsel.filter((c) => c.date === d).length
      const vs = (state.records['m-10-7'] ?? []).filter((r) => r.values.date === d && r.values.state !== '취소').length
      if (cs + vs > 0) map[d] = cs + vs
    })
    return map
  }, [grid, state.counsel, state.records])

  const dayEvents = eventsOn(date)
  const dayCounsels = dayEvents.filter((e) => e.tag === '상담').length
  /* 간략판(careon-lite) — 켜 두지 않은 화면(프로그램·면회·상담 등)으로 가는 일정 줄은 목록에서 뺀다 */
  const shownEvents = IS_LITE_MODE ? dayEvents.filter((e) => menuOn(e.to)) : dayEvents

  const moveMonth = (n: number) => {
    const d = new Date(cursor.y, cursor.m - 1 + n, 1)
    setCursor({ y: d.getFullYear(), m: d.getMonth() + 1 })
  }

  const pickDate = (d: string) => {
    setDate(d)
    const p = parseISO(d)
    if (p.getFullYear() !== cursor.y || p.getMonth() + 1 !== cursor.m) setCursor({ y: p.getFullYear(), m: p.getMonth() + 1 })
  }

  const shiftDate = (n: number) => pickDate(addDays(date, n))

  const capacity = Math.max(admitted.length, 9)
  const ratio = capacity ? Math.round((admitted.length / capacity) * 100) : 0
  const workPct = staff.length ? (working.length / staff.length) * 100 : 0

  /* ── 내 업무 — 검토·승인할 서류, 반려된 서류, 받은 빠진 기록 요청, 어제 마감 남음 ── */
  const me = state.session?.userId ?? ''
  const canClose = access(state, 'closing').canView
  const myWork = useMemo(() => {
    const review = reviewQueue(state, me).length
    const approve = approveQueue(state, me).length
    const rejected = rejectedMine(state, me).length
    const reqs = myOpenRequests(state, me).length
    const unclosed = unclosedYesterday(state, today).length
    return { review, approve, rejected, reqs, unclosed }
  }, [state, me, today])

  return (
    <div className="animate-in space-y-3">
      <FirstRunNote />
      {IS_LITE_MODE ? null : <SignTaskBanner staffId={me} />}
      {/* ── 머리: 일일 현황 · 날짜 이동 · 기준시각 ── */}
      <div className="grid items-end gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-ink-700">
            <Icon.home className="h-3.5 w-3.5 text-brand-600" />
            <span className="font-semibold text-ink-800">홈</span>
            <Icon.chevron className="h-3 w-3" />
            <span className="font-semibold text-ink-800">일일 현황</span>
          </div>
          <h1 className="text-[23px] font-extrabold tracking-tight text-ink-900">일일 현황</h1>
          <p className="mt-1 text-[13.5px] text-ink-700">
            아름다운요양원 · 수급자·직원·프로그램·일정을 한 화면에서 확인합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-center">
          <div className="flex items-center gap-0.5 rounded-xl border border-ink-200 bg-white p-1 shadow-sm">
            <button
              onClick={() => shiftDate(-1)}
              title="이전 날짜"
              className="grid h-7 w-7 place-items-center rounded-lg text-[17px] leading-none text-ink-600 transition hover:bg-ink-50 hover:text-ink-800"
            >
              ‹
            </button>
            <button
              onClick={() => pickDate(today)}
              title="오늘로 이동"
              className="num min-w-[168px] px-2 text-center text-[13.5px] font-bold text-ink-900"
            >
              {fmtLong(date)}
            </button>
            <button
              onClick={() => shiftDate(1)}
              title="다음 날짜"
              className="grid h-7 w-7 place-items-center rounded-lg text-[17px] leading-none text-ink-600 transition hover:bg-ink-50 hover:text-ink-800"
            >
              ›
            </button>
          </div>
          {date !== today ? (
            <button
              onClick={() => pickDate(today)}
              className="rounded-xl border border-brand-200 bg-brand-50 px-2.5 py-2 text-[13px] font-bold text-brand-700 hover:bg-brand-100"
            >
              오늘
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2 lg:justify-end">
          <div className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-[8px] text-[13px] font-medium text-ink-700 shadow-sm">
            <Icon.clock className="h-3.5 w-3.5 text-brand-600" />
            <span className="num font-bold text-ink-800">{now}</span>
            <span>기준</span>
            <button
              onClick={() => setNow(nowTime())}
              title="새로고침"
              className="grid h-6 w-6 place-items-center rounded-md text-ink-600 transition hover:bg-ink-50 hover:text-brand-700"
            >
              <Icon.reset className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ── 내 업무 — 서류 결재·빠진 기록 요청·하루 마감을 홈 위에서 바로 ── */}
      <section data-my-work className="rounded-2xl border border-ink-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-[14.5px] font-bold tracking-tight text-ink-900">
            <Icon.check className="h-4 w-4 text-brand-600" /> 내 업무
          </h2>
          <span className="text-[12.5px] text-ink-700">내가 검토·승인할 서류와 받은 요청, 마감할 기록입니다.</span>
          {canClose ? (
            <button
              onClick={() => go('closing')}
              className="ml-auto rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[12.5px] font-bold text-brand-700 hover:bg-brand-100"
            >
              하루 마감 열기
            </button>
          ) : null}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 xl:grid-cols-5">
          {[
            { key: 'review', label: '검토할 서류', value: myWork.review, unit: '건', to: 'approval', tone: myWork.review ? 'warn' : 'ink' },
            { key: 'approve', label: '승인할 서류', value: myWork.approve, unit: '건', to: 'approval', tone: myWork.approve ? 'blue' : 'ink' },
            { key: 'rejected', label: '반려된 내 서류', value: myWork.rejected, unit: '건', to: 'approval', tone: myWork.rejected ? 'danger' : 'ink' },
            { key: 'reqs', label: '빠진 기록 요청', value: myWork.reqs, unit: '건', to: 'closing', tone: myWork.reqs ? 'warn' : 'ink' },
            { key: 'unclosed', label: '어제 마감 남음', value: myWork.unclosed, unit: '명', to: 'closing', tone: myWork.unclosed ? 'danger' : 'ink' },
          ]
            .filter((t) => (t.key === 'unclosed' ? canClose : true))
            .filter((t) => menuOn(t.to))
            .map((t) => (
            <button
              key={t.key}
              data-work-tile={t.key}
              onClick={() => {
                if (t.to === 'closing' && !canClose) {
                  setFlash('빠진 기록은 화면 위 「빠진 기록 요청」 띠에서 바로 열 수 있습니다.')
                  return
                }
                go(t.to as ScreenKey)
              }}
              className={cn(
                'flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition hover:border-brand-300 hover:bg-brand-50/40',
                t.tone === 'danger' ? 'border-danger-200 bg-danger-50/40' : t.tone === 'warn' ? 'border-warn-200 bg-warn-50/40' : t.tone === 'blue' ? 'border-accent-200 bg-accent-50/40' : 'border-ink-200 bg-white',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-medium text-ink-700">{t.label}</span>
                <span className="mt-0.5 block text-[12px] text-ink-700">{t.value ? '눌러서 바로가기' : '없음'}</span>
              </span>
              <span
                className={cn(
                  'num text-[22px] font-extrabold leading-none',
                  t.tone === 'danger' ? 'text-danger-600' : t.tone === 'warn' ? 'text-warn-700' : t.tone === 'blue' ? 'text-accent-700' : 'text-ink-500',
                )}
              >
                {t.value}
                <span className="ml-0.5 text-[12px] font-bold text-ink-700">{t.unit}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* ── 평가 감점 방지(킥) — 충족을 막는 누락 요소를 홈에서 바로 (간략판에는 평가 서류가 없다) ── */}
      {IS_LITE_MODE ? null : (
      <section className="rounded-2xl border border-ink-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-[14.5px] font-bold tracking-tight text-ink-900">
            <Icon.alert className="h-4 w-4 text-warn-600" /> 평가 감점 방지 (킥)
          </h2>
          <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-800">{evalSet.label} {evalItems.length}지표</span>
          <span className="text-[12.5px] text-ink-700">필수 요소가 하나라도 빠지면 그 지표는 충족이 아닙니다.</span>
          <button onClick={() => go('evalPrep')} className="ml-auto rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[12.5px] font-bold text-brand-700 hover:bg-brand-100">
            평가 서류 열기
          </button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: '충족', value: evalSum.done, tone: 'brand' },
            { label: '부족', value: evalSum.short, tone: 'danger' },
            { label: '충족 차단 킥', value: kicks.blockedKicks, tone: 'danger' },
            { label: '미확인 킥', value: kicks.openKicks, tone: 'ink' },
          ].map((t) => (
            <div
              key={t.label}
              className={cn(
                'rounded-xl border px-2.5 py-1.5',
                t.tone === 'danger' ? 'border-danger-200 bg-danger-50/40' : t.tone === 'brand' ? 'border-brand-200 bg-brand-50/40' : 'border-ink-200 bg-white',
              )}
            >
              <div className="text-[11.5px] font-medium text-ink-700">{t.label}</div>
              <div className={cn('num text-[20px] font-extrabold leading-tight', t.tone === 'danger' ? 'text-danger-600' : t.tone === 'brand' ? 'text-brand-700' : 'text-ink-600')}>{t.value}</div>
            </div>
          ))}
        </div>
        {kicks.top.length ? (
          <div className="mt-2 space-y-1">
            {kicks.top.slice(0, 3).map((r) => (
              <button
                key={r.item}
                onClick={() => {
                  requestEvalOpen(r.item)
                  go('evalPrep')
                }}
                className="flex w-full items-start gap-2 rounded-lg border border-danger-100 bg-danger-50/30 px-2 py-1.5 text-left transition hover:border-danger-300"
              >
                <span className="num mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded bg-white text-[11.5px] font-extrabold text-danger-700 ring-1 ring-danger-200">{r.item}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-bold text-ink-800">
                    {r.title} <span className="text-[11px] font-bold text-ink-600">· {r.point}점</span>
                  </span>
                  <span className="block break-keep text-[12px] text-danger-700">{r.reason}</span>
                </span>
                <Icon.chevron className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-500" />
              </button>
            ))}
            {kicks.top.length > 3 ? <div className="text-[11.5px] text-ink-600">외 {kicks.top.length - 3}지표 — 평가 서류에서 확인</div> : null}
          </div>
        ) : (
          <div className="mt-2 rounded-lg border border-brand-100 bg-brand-50/40 px-2.5 py-1.5 text-[12.5px] font-semibold text-brand-700">
            충족을 막는 킥이 없습니다. 미확인 {kicks.openKicks}건만 눌러 확인하면 됩니다.
          </div>
        )}
      </section>
      )}

      {/* ── 누락·미작성 — 내 업무 바로 아래에서 가장 먼저 확인 ── */}
      <section
        data-missing-card
        className="rounded-2xl border border-ink-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="flex items-center gap-1.5 text-[14.5px] font-bold tracking-tight text-ink-900">
            <Icon.alert className="h-4 w-4 text-warn-600" /> 오늘의 누락·미작성
          </h2>
          <span className="text-[12.5px] text-ink-800">
            {date === today ? `${now} 기준` : `${date.slice(5).replace('-', '.')} 하루 마감 기준`} · 급여제공 시각이 지난 기록만 셉니다.
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {dateIssues.length ? <Badge tone="danger">시설장 확인 {dateIssues.length}</Badge> : null}
            {upcoming.length ? <Badge tone="gray">예정 {upcoming.length}</Badge> : null}
            <Badge tone={missing.length ? 'warn' : 'brand'}>{missing.length ? `${missing.length}건` : '모두 완료'}</Badge>
          </span>
        </div>

        {dateIssues.length ? (
          <button
            onClick={() => {
              setRid(dateIssues[0].rid)
              go(dateIssues[0].screen as ScreenKey)
            }}
            className="mt-2 flex w-full items-start gap-1.5 rounded-lg border border-danger-200 bg-danger-50 px-2 py-1.5 text-left text-[12px] font-semibold leading-relaxed text-danger-700"
          >
            <Icon.alert className="mt-[1px] h-3.5 w-3.5 shrink-0" />
            <span>
              입소일 기준 날짜가 어긋난 기록 {dateIssues.length}건 — {dateIssues[0].name} {dateIssues[0].no} {dateIssues[0].label}
              {dateIssues.length > 1 ? ` 외 ${dateIssues.length - 1}건` : ''}. 눌러서 확인하세요.
            </span>
          </button>
        ) : null}

        {missingChips.length ? (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {missingChips.map((c) => (
              <span key={c.label} className="rounded-md bg-ink-50 px-1.5 py-[2px] text-[11.5px] font-semibold text-ink-800">
                {c.label} <b className="num text-ink-800">{c.n}</b>
              </span>
            ))}
          </div>
        ) : null}

        <div className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
          {missing.length ? (
            missing.slice(0, 9).map((m, i) => (
              <button
                key={`${m.screen}-${m.rid ?? ''}-${i}`}
                onClick={() => {
                  if (m.rid) setRid(m.rid)
                  go(m.screen)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-ink-50"
              >
                <span className="mt-[5px] h-1.5 w-1.5 shrink-0 self-start rounded-full bg-warn-500" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    {m.rid ? <b className="shrink-0 text-[13px] text-ink-800">{residentName(state, m.rid)}</b> : null}
                    <span className="truncate text-[12.5px] font-medium text-ink-700">{m.label}</span>
                  </span>
                  <span className="block truncate text-[11.5px] text-ink-700">{m.desc}</span>
                </span>
                <Icon.chevron className="h-3 w-3 shrink-0 text-ink-600" />
              </button>
            ))
          ) : (
            <div className="grid h-[58px] place-items-center rounded-lg bg-brand-50/40 text-center text-[12.5px] font-semibold text-brand-700 sm:col-span-2 xl:col-span-3">
              지금 시각 기준으로 밀린 기록이 없습니다.
            </div>
          )}
        </div>
        {missing.length > 9 ? (
          <div className="mt-1 px-1 text-[11.5px] text-ink-700">외 {missing.length - 9}건 — 2-8 하루 마감에서 어르신별로 확인할 수 있습니다.</div>
        ) : null}
        {upcoming.length ? (
          <p className="mt-2 rounded-lg bg-ink-50 px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-800">
            <b className="font-bold text-ink-700">예정 {upcoming.length}건</b> ·{' '}
            {upcoming
              .slice(0, 4)
              .map((u) => `${u.rid ? `${u.rid} ` : ''}${u.label}`)
              .join(' / ')}
            {upcoming.length > 4 ? ` 외 ${upcoming.length - 4}건` : ''}
            <span className="text-ink-700"> — 아직 시간이 되지 않아 누락으로 세지 않았습니다.</span>
          </p>
        ) : null}
      </section>

      {/* ── 1단: 수급자 · 직원 · (목욕/야간·면회·프로그램) ── */}
      <section className="rounded-2xl bg-ink-200/60 p-3">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {/* 수급자 현황 */}
          <div className="flex flex-col rounded-xl border border-ink-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="text-[16.5px] font-bold tracking-tight text-ink-900">수급자 현황</h2>
              <MoveBtn onClick={() => go('basic')} />
            </div>
            <div className="flex flex-1 flex-col justify-center">
              <div className="grid grid-cols-2 gap-x-1 gap-y-3">
                <Metric big label="재원(입소자)" value={admitted.length} tail={`신규 ${newAdmits}명`} />
                <Metric big label="외출중" value={outNow.length} unit="명" />
                <Metric big label="외박(산정제외)" value={stayedOut} unit="명" />
                <Metric big label="퇴소자" value={state.residents.filter((r) => r.status === '퇴소').length} unit="명" strong />
              </div>
              <div className="mt-5">
                <Bar pct={ratio} />
              </div>
              <p className="mt-2 text-[12.5px] font-medium text-ink-800">
                현원 <span className="num font-bold text-ink-800">{admitted.length}/{capacity}</span>명 · 정원 대비 {ratio}%
              </p>
            </div>
          </div>

          {/* 직원 근무 현황 */}
          <div className="flex flex-col rounded-xl border border-ink-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="text-[16.5px] font-bold tracking-tight text-ink-900">직원 근무 현황</h2>
              <MoveBtn onClick={() => go('shift')} />
            </div>
            <div className="flex flex-1 flex-col justify-center">
              <div className="grid grid-cols-2 gap-x-1 gap-y-3">
                <Metric big label="근무 인원(야간)" value={working.length} tail={`야간 ${night}명`} tone="brand" />
                <Metric big label="휴가" value={vacation} unit="명" />
                <Metric big label="교육,공가" value={training} unit="명" />
                <Metric big label="휴무" value={off} unit="명" />
              </div>
              <div className="mt-5">
                <Bar pct={workPct} />
              </div>
              <p className="mt-2 text-[12.5px] font-medium text-ink-800">
                전체 {staff.length}명 중 {working.length}명 근무
              </p>
            </div>
          </div>

          {/* 3열: 목욕/야간 · 면회 · 프로그램 (위에서부터 3단 스택) */}
          <div className="grid min-w-0 content-start gap-3">
          {/* 목욕일정 / 야간 인수인계 */}
          <div className="rounded-xl bg-ink-100 p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-bold text-ink-800">목욕일정/야간 인수인계 업무현황</h2>
              <Icon.grid className="h-3.5 w-3.5 text-ink-600" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                onClick={() => go('m-2-3')}
                className="rounded-lg border border-ink-200/70 bg-white px-2 py-2 text-center transition hover:border-brand-300 hover:bg-brand-50/40"
              >
                <span className="block text-[12.5px] font-medium text-ink-700">목욕일정</span>
                <span className="mt-0.5 block text-[22px] font-extrabold leading-tight text-ink-900">
                  <span className="num">{bathList.length}</span>
                  <span className="ml-0.5 text-[13px] font-bold text-ink-700">건</span>
                </span>
              </button>
              {menuOn('facility') ? (
              <button
                onClick={() => go('facility')}
                className="rounded-lg border border-ink-200/70 bg-white px-2 py-2 text-center transition hover:border-brand-300 hover:bg-brand-50/40"
              >
                <span className="block text-[12.5px] font-medium text-ink-700">야간 인수인계</span>
                <span className="mt-0.5 block text-[22px] font-extrabold leading-tight text-ink-900">
                  <span className="num">{handover}</span>
                  <span className="ml-0.5 text-[13px] font-bold text-ink-700">건</span>
                </span>
              </button>
              ) : null}
            </div>
          </div>

          {/* 면회일정 */}
          {menuOn('m-10-7') ? (
          <div className="flex flex-col rounded-xl border border-ink-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-bold text-ink-800">면회일정</h2>
              <button onClick={() => go('m-10-7')} className="text-[12.5px] font-semibold text-ink-700 hover:text-brand-700">
                총 <span className="num font-bold text-ink-700">{visits.length}</span>건
              </button>
            </div>
            <div className="mt-2 flex-1">
              {visits.length ? (
                <div className="space-y-1">
                  {visits.slice(0, 2).map((v) => (
                    <button
                      key={v.id}
                      onClick={() => go('m-10-7')}
                      className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left transition hover:bg-ink-50"
                    >
                      <span className="num w-[38px] shrink-0 text-[12.5px] font-bold text-brand-700">{v.values.time}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink-800">
                        {v.values.name} · {v.values.visitor}
                      </span>
                      <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-800">
                        {v.values.state}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="grid h-full min-h-[52px] place-items-center text-center text-[12.5px] text-ink-700">
                  금일 면회일정이 없습니다.
                </p>
              )}
            </div>
          </div>
          ) : null}

            {/* 프로그램급여 제공일정 */}
            {menuOn('progRec') ? (
            <div className="flex flex-col rounded-xl border border-ink-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <h2 className="text-[13.5px] font-bold tracking-tight text-ink-900">프로그램급여 제공일정</h2>
                <MoveBtn onClick={() => go('progRec')} />
              </div>
              <div className="flex flex-1 flex-col justify-between gap-[5px]">
                {programRows.map((row) => {
                  const pct = row.planned ? (row.done / row.planned) * 100 : 0
                  return (
                    <button
                      key={row.label}
                      data-prog={row.label}
                      data-prog-done={row.done}
                      data-prog-planned={row.planned}
                      onClick={() => go('progRec')}
                      className="group flex items-center gap-2 text-left"
                      title={`${row.label} · ${row.done}/${row.planned}건`}
                    >
                      <span className="w-[38px] shrink-0 text-[13px] font-semibold text-ink-800">{row.label}</span>
                      <span
                        className={cn(
                          'relative h-[19px] flex-1 overflow-hidden rounded-[5px] transition',
                          row.planned ? 'bg-ink-100 group-hover:bg-ink-200/70' : 'bg-transparent',
                        )}
                      >
                        {row.planned ? (
                          <span
                            data-prog-fill={Math.round(pct)}
                            className="absolute inset-y-0 left-0 rounded-[5px] bg-brand-500"
                            style={{ width: `${Math.round(pct)}%` }}
                          />
                        ) : null}
                        {row.time ? (
                          <span
                            data-prog-time
                            className={cn(
                              'num absolute inset-0 flex items-center justify-center text-[12.5px] font-bold',
                              pct >= 45 ? 'text-white' : 'text-ink-700',
                            )}
                          >
                            {row.time}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          'num w-[54px] shrink-0 whitespace-nowrap text-right text-[13px] font-bold',
                          row.planned ? 'text-ink-800' : 'text-[12px] font-semibold text-ink-600',
                        )}
                      >
                        {row.planned ? `${row.done}/${row.planned}건` : '일정 없음'}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* ── 2단: 일정 계획 · 인수인계 · 알림센터 ── */}
      <section className="grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">
        {/* 일정 계획(달력) */}
        <div className="flex flex-col rounded-xl border border-ink-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[16.5px] font-bold tracking-tight text-ink-900">일정 계획</h2>
            {menuOn('progPlan') ? <MoveBtn onClick={() => go('progPlan')} /> : null}
          </div>
          <div className="mt-2 flex items-center justify-center gap-3">
            <button
              onClick={() => moveMonth(-1)}
              className="grid h-7 w-7 place-items-center rounded-full bg-ink-100 text-[16px] leading-none text-ink-700 transition hover:bg-ink-200 hover:text-ink-800"
              title="이전 달"
            >
              ‹
            </button>
            <button
              onClick={() => {
                const p = parseISO(today)
                setCursor({ y: p.getFullYear(), m: p.getMonth() + 1 })
                setDate(today)
              }}
              className="num min-w-[124px] text-center text-[18px] font-extrabold tracking-tight text-ink-900"
              title="이번 달·오늘로"
            >
              {cursor.y}년 {cursor.m}월
            </button>
            <button
              onClick={() => moveMonth(1)}
              className="grid h-7 w-7 place-items-center rounded-full bg-ink-100 text-[16px] leading-none text-ink-700 transition hover:bg-ink-200 hover:text-ink-800"
              title="다음 달"
            >
              ›
            </button>
          </div>

          <div className="mt-2 grid grid-cols-7 text-center">
            {WD.map((w, i) => (
              <div
                key={w}
                className={cn(
                  'py-1.5 text-[12.5px] font-bold',
                  i === 0 ? 'text-danger-500' : i === 6 ? 'text-accent-600' : 'text-ink-700',
                )}
              >
                {w}
              </div>
            ))}
            {grid.map((d, i) => {
              if (!d) return <div key={`e${i}`} />
              const day = Number(d.slice(8))
              const dow = (i % 7)
              const isToday = d === today
              const sel = d === date
              const has = (monthEvents[d] ?? 0) > 0
              const past = d < today
              return (
                <button
                  key={d}
                  onClick={() => pickDate(d)}
                  className={cn(
                    'relative mx-auto mb-1 flex h-9 w-9 justify-self-center items-center justify-center rounded-full text-[13.5px] transition',
                    sel && !isToday ? 'ring-2 ring-brand-300' : '',
                    sel && !isToday ? 'bg-brand-50' : '',
                    isToday
                      ? 'bg-brand-500 font-extrabold text-white shadow-sm'
                      : cn(
                          'num font-semibold hover:bg-ink-50',
                          past ? 'text-ink-600' : dow === 0 ? 'text-danger-500' : dow === 6 ? 'text-accent-600' : 'text-ink-700',
                        ),
                  )}
                  title={`${fmtLong(d)}${has ? ` · 일정 ${monthEvents[d]}건` : ''}`}
                >
                  {day}
                  {has && !isToday ? (
                    <span className="absolute bottom-[3px] left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-brand-500" />
                  ) : null}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex-1 border-t border-ink-100 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-bold text-ink-800">
                {fmtShort(date)} 일정 <span className="num text-brand-700">{shownEvents.length}</span>건
                {dayCounsels ? (
                  <span className="ml-1.5 font-medium text-ink-700">상담 <b className="num font-bold text-accent-700">{dayCounsels}</b>건</span>
                ) : null}
              </span>
              {menuOn('counsel') ? (
              <button
                onClick={() => go('counsel')}
                title="1-4 상담일지로 이동"
                className="flex shrink-0 items-center gap-0.5 rounded-md border border-ink-200 bg-white px-1.5 py-[1px] text-[11.5px] font-semibold text-ink-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
              >
                상담일지 <span className="text-[10.5px]">↗</span>
              </button>
              ) : null}
            </div>
            <div className="mt-1.5 max-h-[132px] space-y-[3px] overflow-y-auto">
              {shownEvents.length ? (
                shownEvents.slice(0, 6).map((e, i) => (
                  <button
                    key={i}
                    onClick={() => go(e.to)}
                    className="flex w-full items-center gap-2 rounded-lg px-1.5 py-[3px] text-left transition hover:bg-ink-50"
                  >
                    <span className="num w-[38px] shrink-0 whitespace-nowrap text-[12px] font-bold text-ink-700">{e.time || '―'}</span>
                    {e.tag ? (
                      <span className="shrink-0 rounded bg-accent-50 px-1 py-[1px] text-[10.5px] font-bold text-accent-700">{e.tag}</span>
                    ) : null}
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink-800">{e.title}</span>
                    <span className="max-w-[110px] shrink-0 truncate text-[11.5px] text-ink-700">{e.sub}</span>
                  </button>
                ))
              ) : (
                <div className="rounded-lg bg-ink-50 px-2 py-4 text-center text-[12.5px] text-ink-700">
                  선택한 날짜의 일정이 없습니다.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2열: 인수인계 요약 — 카드 안에서 따로 스크롤하지 않고 그대로 펼친다(모바일 이중 스크롤 방지) */}
        <div
          data-handover-card
          className="flex min-w-0 flex-col rounded-xl border border-ink-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
        >
            <div className="flex items-center justify-between">
              <h2 className="text-[14.5px] font-bold text-ink-900">인수인계 요약</h2>
              <button onClick={() => printDoc(handoverPrint())} className="text-[12.5px] font-semibold text-ink-600 hover:text-brand-700">
                출력
              </button>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-700">
              <span>요양·간호·외출·투약·고충·재난 특이사항</span>
              {nextShift.length ? (
                <span className="text-ink-700">
                  · 내일 근무 <b className="font-semibold text-ink-700">{nextShift.map((s) => s.name).join('·')}</b>
                </span>
              ) : null}
            </div>
            <div className="mt-2 space-y-1.5">
              {handoverRows.filter((h) => menuOn(h.screen)).length ? (
                handoverRows.filter((h) => menuOn(h.screen)).map((h, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setRid(h.rid)
                      go(h.screen)
                    }}
                    className="flex w-full items-start gap-2 rounded-lg px-1.5 py-1.5 text-left transition hover:bg-ink-50"
                  >
                    <span className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <b className="text-[12.5px] text-ink-800">{residentName(state, h.rid)}</b>
                        <span className="rounded bg-ink-100 px-1 py-[1px] text-[10.5px] font-bold text-ink-700">{h.tag}</span>
                      </span>
                      <span className="mt-[1px] block text-[12px] leading-snug text-ink-800">{h.text}</span>
                    </span>
                  </button>
                ))
              ) : (
                <div className="grid h-[120px] place-items-center rounded-lg bg-ink-50 text-center text-[12.5px] text-ink-700">
                  오늘 특이사항·외출·응급 기록이 없습니다.
                </div>
              )}
            </div>
          </div>

        {/* 3열: 알림센터 — 운영사 공지·서식 교차점검 */}
        <div id="notice-center" className="flex min-w-0 flex-col rounded-xl border border-ink-200/70 bg-ink-50/70 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <Icon.bell className="h-[15px] w-[15px] shrink-0 text-ink-600" />
                  <h2 className="text-[13.5px] font-bold tracking-tight text-ink-800">알림센터</h2>
                  <span className="shrink-0 rounded-[4px] border border-ink-200 bg-white px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700">
                    운영사 알림
                  </span>
                  {unread ? (
                    <span className="shrink-0 rounded-full bg-brand-50 px-1.5 py-[1px] text-[10.5px] font-bold text-brand-700">
                      새 알림 <span className="num">{unread}</span>
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 pl-[21px] text-[11.5px] text-ink-700">서비스 공지·고시·점검 안내</p>
              </div>
              <button
                onClick={() => setNoticeOpen('list')}
                className="shrink-0 rounded-md px-1 py-0.5 text-[11.5px] font-medium text-ink-600 transition hover:bg-white hover:text-ink-800"
              >
                총 <span className="num font-bold">{notices.length}</span>건
              </button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-[21px]">
              <button
                onClick={() => setNotifyOpen(true)}
                className="rounded-md border border-ink-200 bg-white px-1.5 py-[2px] text-[11px] font-bold text-ink-800 transition hover:border-brand-300 hover:text-brand-700"
                title="보호자·직원에게 보내는 알림의 발송 내역과 수동 발송"
              >
                발송 관리
              </button>
              <span className="text-[11px] text-ink-700">보호자·직원 발송 내역</span>
            </div>
            {/* 서식 교차점검 — 3-1·3-2·2-1이 서로 어긋난 건. 있으면 운영사 알림보다 위에 띄운다 */}
            <div
              data-cross-center
              data-cross-count={cross.week.length}
              className={cn(
                'mt-2 rounded-lg border bg-white p-2',
                cross.week.length ? 'border-danger-300 ring-1 ring-danger-100' : 'border-ink-200',
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <Icon.alert className={cn('h-3.5 w-3.5', cross.week.length ? 'text-danger-600' : 'text-ink-500')} />
                <b className="text-[12.5px] font-extrabold text-ink-800">서식 교차점검</b>
                <span
                  className={cn(
                    'rounded px-1.5 py-[1px] text-[10.5px] font-extrabold',
                    cross.week.length ? 'bg-danger-600 text-white' : 'bg-brand-50 text-brand-700',
                  )}
                >
                  {cross.week.length ? `불일치 ${cross.week.length}건` : '불일치 없음'}
                </span>
                {cross.week.length ? (
                  <span className="num rounded bg-danger-50 px-1 py-[1px] text-[10.5px] font-bold text-danger-700">
                    {crossGroupCount}묶음
                  </span>
                ) : null}
                {cross.today.length ? <span className="text-[10.5px] font-bold text-danger-600">오늘 {cross.today.length}건</span> : null}
                <span className="hidden text-[10.5px] text-ink-600 sm:inline">3-1 ↔ 3-2 ↔ 2-1</span>
                <button
                  onClick={() => setCrossOpen(true)}
                  className="ml-auto shrink-0 rounded px-1 py-[1px] text-[11px] font-semibold text-ink-600 transition hover:bg-ink-50 hover:text-ink-700"
                >
                  전체 <span className="num">{cross.week.length}</span>건
                </button>
              </div>
              <div className="mt-1">
                <CrossGroupList
                  items={cross.week}
                  compact
                  maxGroups={3}
                  onJump={(i, screen) => {
                    setRid(i.rid)
                    go((screen ?? i.screen) as ScreenKey)
                  }}
                  onMore={() => setCrossOpen(true)}
                />
              </div>
            </div>

            <div className="mt-2 space-y-0.5">
              {notices.slice(0, 4).map((n) => {
                const isRead = readNotices.includes(n.id)
                return (
                  <button
                    key={n.id}
                    onClick={() => openNotice(n.id)}
                    className="flex w-full items-center gap-1.5 rounded-md px-1 py-[4px] text-left transition hover:bg-white"
                    title={`${n.title} — 눌러서 상세 보기`}
                  >
                    <span
                      className={cn('h-1 w-1 shrink-0 rounded-full', isRead ? 'bg-ink-200' : 'bg-brand-500')}
                      aria-label={isRead ? '읽음' : '새 알림'}
                    />
                    <span
                      className={cn(
                        'shrink-0 rounded-[3px] border px-1 py-[0.5px] text-[10.5px] font-semibold',
                        NOTICE_TONE[n.cat],
                      )}
                    >
                      [{n.cat}]
                    </span>
                    <span
                      className={cn('min-w-0 flex-1 truncate text-[12px]', isRead ? 'text-ink-700' : 'font-medium text-ink-700')}
                    >
                      {n.title}
                    </span>
                    <span className="num shrink-0 whitespace-nowrap text-[11px] text-ink-700">{fmtShort(n.date)}</span>
                  </button>
                )
              })}
            </div>
            <button
              onClick={() => setNoticeOpen('list')}
              className="mt-auto flex items-center gap-1 pt-2 text-[11.5px] font-semibold text-ink-600 hover:text-ink-700"
            >
              운영사 알림 전체 보기 <Icon.chevron className="h-3 w-3" />
            </button>
        </div>
      </section>

      <p className="pt-1 text-[12px] text-ink-700">
        케어온 일일현황판과 같은 구성입니다. 메뉴이동을 누르면 해당 업무 화면으로 바로 이동합니다. · 가상 데이터(어르신·직원 모두 가상 이름)로 동작합니다.
      </p>

      {/* ── 서식 교차점검 상세 — 어긋난 기록 전체 ── */}
      <Modal
        open={crossOpen}
        onClose={() => setCrossOpen(false)}
        size="lg"
        title={`서식 교차점검 — 이번 주 불일치 ${cross.week.length}건`}
        sub="3-1 간호기록지 · 12-8 욕창관리 · 2-1 요양급여를 같은 날짜·어르신 기준으로 맞춰 봤습니다. 누르면 그 화면으로 이동합니다."
        footer={<Btn onClick={() => setCrossOpen(false)}>닫기</Btn>}
      >
        <CrossGroupList
          items={cross.week}
          onJump={(i, screen) => {
            setCrossOpen(false)
            setRid(i.rid)
            go((screen ?? i.screen) as ScreenKey)
          }}
        />
      </Modal>

      {/* ── 운영사 알림 목록·상세 — ESC·닫기·뒤로가기로 닫힌다 ── */}
      <NotifyAdmin open={notifyOpen} onClose={() => setNotifyOpen(false)} />
      <Modal
        open={noticeOpen !== null}
        onClose={() => setNoticeOpen(null)}
        title={
          selNotice ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className={cn('rounded-[4px] border px-1.5 py-[1px] text-[12px] font-bold', NOTICE_TONE[selNotice.cat])}>
                [{selNotice.cat}]
              </span>
              <span>{selNotice.title}</span>
            </span>
          ) : (
            '운영사 알림'
          )
        }
        sub={
          selNotice
            ? `발송일 ${fmtKoFull(selNotice.date)} · 발신 ${OPERATOR_SENDER} · 모든 고객 기관 공통 안내`
            : `서비스 공지·고시·점검 안내 · 최근 ${notices.length}건`
        }
        footer={
          selNotice ? (
            <>
              <Btn onClick={() => setNoticeOpen(null)}>닫기</Btn>
              <Btn onClick={() => setNoticeOpen('list')}>목록으로</Btn>
              {selNotice.link ? (
                <Btn
                  variant="primary"
                  onClick={() => {
                    setNoticeOpen(null)
                    go(selNotice.link!.to as ScreenKey)
                  }}
                >
                  {selNotice.link.label}
                </Btn>
              ) : null}
            </>
          ) : (
            <Btn onClick={() => setNoticeOpen(null)}>닫기</Btn>
          )
        }
      >
        {selNotice ? (
          <>
            <div className="flex items-start gap-2 rounded-lg border border-ink-200/70 bg-ink-50 px-3 py-2">
              <Icon.bell className="mt-[2px] h-3.5 w-3.5 shrink-0 text-ink-600" />
              <p className="text-[13.5px] font-semibold leading-relaxed text-ink-700">{selNotice.summary}</p>
            </div>
            <div className="mt-3 space-y-2.5 text-[13px] leading-[1.8] text-ink-700">
              {selNotice.body.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            <p className="mt-4 border-t border-ink-100 pt-2.5 text-[12px] leading-relaxed text-ink-700">
              이 알림은 운영사가 모든 고객 기관에 보내는 안내입니다. 기관에서 직접 등록한 공지·자료는 기관 공지·자료실에
              있습니다.
            </p>
          </>
        ) : (
          <ul className="divide-y divide-ink-100">
            {notices.map((n) => {
              const isRead = readNotices.includes(n.id)
              return (
                <li key={n.id}>
                  <button
                    onClick={() => openNotice(n.id)}
                    className="flex w-full items-start gap-2 px-1 py-3 text-left transition hover:bg-ink-50/70"
                  >
                    <span className={cn('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', isRead ? 'bg-ink-200' : 'bg-brand-500')} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className={cn('rounded-[3px] border px-1 py-[0.5px] text-[11px] font-semibold', NOTICE_TONE[n.cat])}
                        >
                          [{n.cat}]
                        </span>
                        <b className={cn('text-[13px]', isRead ? 'font-semibold text-ink-800' : 'text-ink-900')}>{n.title}</b>
                        <span className="num ml-auto whitespace-nowrap text-[12px] text-ink-700">{fmtKoFull(n.date)}</span>
                      </span>
                      <span className="mt-1 block text-[13px] leading-snug text-ink-700">{n.summary}</span>
                    </span>
                    <Icon.chevron className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-500" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Modal>
    </div>
  )
}


/* ───────────── 홈 상단 — 열람 및 서명 요청 알림함 ─────────────
 * 나에게 온 요청(교육자료·공람문서·회의록·근골격계 조사표)을 한 줄 배너로 알린다.
 * 누르면 5-7 「내 서명·제출함」으로 바로 간다.
 */
function SignTaskBanner({ staffId }: { staffId: string }) {
  const { state, go } = useStore()
  const rows = useMemo(
    () => mySignTasks(state, staffId).filter((r) => r.target.state !== 'done' && r.task.status === 'open'),
    [state, staffId],
  )
  if (!rows.length) return null
  return (
    <section
      data-signtask-banner
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border-2 border-brand-300 bg-brand-50/70 px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
        <Icon.pen className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 basis-[210px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <b className="text-[13.5px] font-extrabold text-brand-900">열람 및 서명 요청 {rows.length}건</b>
          <Badge tone="brand">내가 서명할 차례</Badge>
        </div>
        <div className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink-800">
          {rows.length > 1
            ? `${rows[0].task.title}(${SIGN_TASK_KIND_LABEL[rows[0].task.kind]}) 외 ${rows.length - 1}건`
            : `${rows[0].task.title} — ${SIGN_TASK_KIND_LABEL[rows[0].task.kind]}`}
        </div>
      </div>
      <button
        type="button"
        onClick={() => go('signreq')}
        className="w-full shrink-0 rounded-xl bg-brand-600 px-3 py-2 text-[13.5px] font-bold text-white shadow-sm transition hover:bg-brand-700 sm:w-auto"
      >
        열람 및 서명 요청함 열기
      </button>
    </section>
  )
}
