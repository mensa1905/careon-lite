import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Stat } from '../components/ui'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { navOf } from '../data/catalog'
import { addDays, dowIdx, fmtKo, monthDates, startOfWeek, weekDates, DOW, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import type { MenuRecord, Program } from '../lib/types'
import { ProgTabs } from '../components/ProgTabs'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 5 프로그램 급여제공 — 운영·참여·강사·계획을 한 화면에서
 *  · 5-2 제공기록·5-1 일정은 그대로 두고, 그 뒤의 빈약한 하위 메뉴
 *    (5-1-1 강사 · 5-1-2 교류 · 5-3 그룹 · 5-4 프로그램 정보 · 5-6 계획
 *     5-3 참여리포트 · 5-4 운영기록지 · 5-5 그룹이력 · 5-6 수급자 일정)를
 *    실제 데이터(일정·일지·그룹)로 계산해 보여 준다.
 *  · 5-1 일지에 참여자를 찍으면 참여 리포트·운영기록지·40지표(13·14·30·31)가
 *    같은 값을 본다 — 두 번 적지 않는다.
 * ──────────────────────────────────────────────────────────── */

type Tab = 'report' | 'setup' | 'people' | 'plan'

const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: 'report', label: '운영·참여 리포트', hint: '5-3 참여 · 5-4 운영기록지 · 5-6 수급자 일정' },
  { key: 'setup', label: '프로그램·그룹', hint: '5-4 프로그램 정보 · 5-3 그룹 편성 · 5-9 변경 이력' },
  { key: 'people', label: '강사·가족교류', hint: '5-1-1 외부강사·봉사자 · 5-1-2 가족·지역사회 교류' },
  { key: 'plan', label: '월간 계획', hint: '5-6 프로그램 계획' },
]

const TAB_OF: Record<string, Tab> = {
  'm-5-7': 'report',
  'm-5-8': 'report',
  'm-5-10': 'report',
  'm-5-9': 'setup',
  'm-5-3': 'setup',
  'm-5-4': 'setup',
  'm-5-1-1': 'people',
  'm-5-1-2': 'people',
  'm-5-6': 'plan',
}

const TYPE_TONE: Record<string, 'brand' | 'blue' | 'violet' | 'warn' | 'gray'> = {
  신체: 'brand',
  기능회복: 'brand',
  인지: 'blue',
  정서: 'violet',
  사회: 'warn',
  여가: 'warn',
  맞춤형: 'gray',
}

const PROGRAM_TYPES = ['신체', '인지', '정서', '사회', '여가', '기능회복', '맞춤형']

const emptyProgram = (): Program => ({
  id: `p${Date.now()}`,
  name: '',
  type: '인지',
  minutes: 40,
  place: '프로그램실',
  lead: '직7',
  prep: '',
})

const monthText = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`
const shiftMonth = (month: string, n: number) => {
  const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const datesOf = (month: string) => monthDates(Number(month.slice(0, 4)), Number(month.slice(5, 7)))

export function ProgramOpsPage({ screen = 'm-5-7' }: { screen?: string }) {
  const { state, update, setFlash, printDoc, go } = useStore()
  const { item } = navOf(screen)
  const today = todayISO()
  const [tab, setTab] = useState<Tab>(TAB_OF[screen] ?? 'report')

  const rowsOf = (key: string) => state.records[key] ?? []
  const ridOf = (name: string) => state.residents.find((r) => r.name === name)?.id ?? name
  const nameOf = (id: string) => state.residents.find((r) => r.id === id)?.name ?? id
  const programOf = (id: string) => state.programs.find((p) => p.id === id)
  const alive = state.residents.filter((r) => r.status !== '퇴소')

  /* ── 그룹 편성 — 5-3 기록이 있으면 그것을, 없으면 5-1 일지의 기본 편성(A/B/C)을 따른다 ── */
  const groupRows = rowsOf('m-5-3')
  const groupMap = useMemo(() => {
    const map: Record<string, string[]> = {}
    groupRows.forEach((r) => {
      const g = r.values.group || '미지정'
      const rid = ridOf(r.values.name ?? '')
      if (!rid) return
      map[g] = map[g] ?? []
      if (!map[g].includes(rid)) map[g].push(rid)
    })
    if (!Object.keys(map).length) {
      map['A그룹'] = alive.slice(0, 3).map((r) => r.id)
      map['B그룹'] = alive.slice(3, 6).map((r) => r.id)
      map['C그룹'] = alive.slice(6, 9).map((r) => r.id)
      map['전체'] = alive.map((r) => r.id)
    }
    /* 5-3에 아직 배정하지 않은 사람은 5-1 일지의 참여 이력으로 그룹을 짚어 준다 */
    const assigned = new Set(Object.values(map).flat())
    alive.forEach((r) => {
      if (assigned.has(r.id)) return
      const hit = Object.entries(state.programLogs).find(([key, log]) => {
        const sched = state.programScheds.find((s) => key.startsWith(`${s.id}|`))
        return !!sched && sched.group !== '전체' && (log.participants ?? []).includes(r.id)
      })
      const sched = hit ? state.programScheds.find((s) => hit[0].startsWith(`${s.id}|`)) : undefined
      const g = sched?.group ?? '미지정'
      map[g] = map[g] ?? []
      map[g].push(r.id)
    })
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupRows, state.residents])

  const groupOf = (rid: string) => Object.keys(groupMap).find((g) => groupMap[g].includes(rid)) ?? '미지정'
  const membersOf = (group: string) => (group === '전체' ? alive.map((r) => r.id) : groupMap[group] ?? [])

  /* ── 기간별 회차·참여 집계 ── */
  const [month, setMonth] = useState(today.slice(0, 7))
  const dates = useMemo(() => datesOf(month), [month])
  const sessions = useMemo(() => {
    const out: { schedId: string; date: string; time: string; group: string; place: string; lead: string; programId: string }[] = []
    dates.forEach((date) => {
      state.programScheds.forEach((s) => {
        if (s.dowIdx === dowIdx(date)) out.push({ schedId: s.id, date, time: s.time, group: s.group, place: s.place, lead: s.lead, programId: s.programId })
      })
    })
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  }, [dates, state.programScheds])

  const logOf = (schedId: string, date: string) => state.programLogs[`${schedId}|${date}`]
  const doneSessions = sessions.filter((s) => logOf(s.schedId, s.date)?.done)
  const pastSessions = sessions.filter((s) => s.date <= today)
  const missed = pastSessions.filter((s) => !logOf(s.schedId, s.date)?.done)
  const participantsTotal = doneSessions.reduce((a, s) => a + (logOf(s.schedId, s.date)?.participants?.length ?? 0), 0)

  const participation = useMemo(() => {
    return alive.map((r) => {
      const group = groupOf(r.id)
      /* 그 수급자가 들을 수 있는 회차(자기 그룹 + 전체)를 분모로 둔다 — 다른 그룹 회차는 빠진다 */
      const mine = doneSessions.filter((s) => s.group === group || s.group === '전체')
      const total = mine.length
      const joined = mine.filter((s) => (logOf(s.schedId, s.date)?.participants ?? []).includes(r.id))
      const last = joined.map((s) => s.date).sort().at(-1)
      return { rid: r.id, name: r.name, group, total, joined: joined.length, rate: total ? Math.round((joined.length / total) * 100) : 0, last }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alive, doneSessions, groupMap, state.programLogs])

  /* ── 수급자별 주간 일정 ── */
  const [rid, setRid] = useState(alive[0]?.id ?? '어1')
  const [weekStart, setWeekStart] = useState(startOfWeek(today))
  const week = weekDates(weekStart)
  const myGroup = groupOf(rid)
  const myWeek = useMemo(
    () =>
      week.flatMap((date) =>
        state.programScheds
          .filter((s) => s.dowIdx === dowIdx(date) && (s.group === myGroup || s.group === '전체'))
          .map((s) => ({ ...s, date })),
      ).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
    [week, state.programScheds, myGroup],
  )

  /* ── 모달 ── */
  const [progForm, setProgForm] = useState<Program | null>(null)
  const [groupForm, setGroupForm] = useState<{ id: string; group: string; rid: string; memo: string } | null>(null)
  const [personForm, setPersonForm] = useState<MenuRecord | null>(null)
  const [exchangeForm, setExchangeForm] = useState<MenuRecord | null>(null)
  const [planForm, setPlanForm] = useState<MenuRecord | null>(null)

  const saveProgram = () => {
    if (!progForm) return
    if (!progForm.name.trim()) {
      setFlash('프로그램 이름을 넣어 주세요.')
      return
    }
    update((d) => {
      const i = d.programs.findIndex((p) => p.id === progForm.id)
      if (i >= 0) d.programs[i] = progForm
      else d.programs.push(progForm)
    })
    setFlash(`${progForm.name} 프로그램을 저장했습니다. 5-1 일정에서 시간을 잡으면 5-2 기록지에 자동으로 생깁니다.`)
    setProgForm(null)
  }

  const removeProgram = async (p: Program) => {
    const used = state.programScheds.some((s) => s.programId === p.id)
    if (used) {
      setFlash(`${p.name}은(는) 5-1 일정에 들어 있어 지울 수 없습니다. 일정을 먼저 정리해 주세요.`)
      return
    }
    if (!await askConfirm(`${p.name} 프로그램을 지울까요?`)) return
    update((d) => {
      d.programs = d.programs.filter((x) => x.id !== p.id)
    })
    setFlash('프로그램을 지웠습니다.')
  }

  const saveGroup = () => {
    if (!groupForm) return
    if (!groupForm.group.trim() || !groupForm.rid) {
      setFlash('그룹과 수급자를 골라 주세요.')
      return
    }
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['m-5-3'] ?? []
      const rec: MenuRecord = {
        id: groupForm.id || `g${Date.now()}`,
        values: { group: groupForm.group, name: nameOf(groupForm.rid), date: today, memo: groupForm.memo },
      }
      const i = list.findIndex((r) => r.id === rec.id)
      if (i >= 0) list[i] = rec
      else list.unshift(rec)
      d.records['m-5-3'] = list
    })
    setFlash(`${nameOf(groupForm.rid)} 님을 ${groupForm.group}에 배정했습니다.`)
    setGroupForm(null)
  }

  const removeGroupRow = async (r: MenuRecord) => {
    if (!await askConfirm(`${r.values.name} 님의 ${r.values.group} 배정을 지울까요?`)) return
    update((d) => {
      d.records['m-5-3'] = (d.records['m-5-3'] ?? []).filter((x) => x.id !== r.id)
    })
    setFlash('그룹 배정을 지웠습니다.')
  }

  const saveRecord = (key: string, rec: MenuRecord, msg: string) => {
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records[key] ?? []
      const i = list.findIndex((r) => r.id === rec.id)
      if (i >= 0) list[i] = rec
      else list.unshift(rec)
      d.records[key] = list
    })
    setFlash(msg)
  }

  const removeRecord = async (key: string, id: string) => {
    if (!await askConfirm('이 기록을 삭제할까요?')) return
    update((d) => {
      d.records[key] = (d.records[key] ?? []).filter((r) => r.id !== id)
    })
    setFlash('삭제했습니다.')
  }

  const newPerson = (): MenuRecord => ({
    id: `per${Date.now()}`,
    values: { name: '', kind: '자원봉사자', field: '', contact: '', active: '활동' },
  })
  const newExchange = (): MenuRecord => ({
    id: `ex${Date.now()}`,
    values: { date: today, kind: '가족 교류', content: '', participant: '', author: state.session?.userId ?? '직7' },
  })
  const newPlan = (): MenuRecord => ({
    id: `pl${Date.now()}`,
    values: { period: monthText(month), subject: '', content: '', author: state.session?.userId ?? '직7' },
  })

  /* ── 출력 ── */
  const printOps = () =>
    printDoc(
      <PrintPage title={`${monthText(month)} 프로그램 운영기록지`} sub={`${state.orgInfo.name} · 제공 ${doneSessions.length}회 · 참여 연인원 ${participantsTotal}명`} wide sign={false}>
        <PrintTable
          head={['일자', '시간', '프로그램', '대상', '장소', '진행자', '참여', '주요 내용']}
          rows={
            doneSessions.length
              ? doneSessions.map((s) => {
                  const log = logOf(s.schedId, s.date)
                  return [
                    s.date,
                    s.time,
                    programOf(s.programId)?.name ?? '',
                    s.group,
                    s.place,
                    s.lead,
                    `${log?.participants?.length ?? 0}명`,
                    (log?.content ?? '').slice(0, 40),
                  ]
                })
              : [['-', '-', '기록 없음', '-', '-', '-', '-', '-']]
          }
        />
        <div className="mt-1.5 text-[8.5px] leading-relaxed">
          미기록 {missed.length}회 · 5-2 프로그램 제공기록의 참여자·일지를 그대로 모은 출력본입니다. 참여자 명단은 5-3 참여 리포트에 있습니다.
        </div>
      </PrintPage>,
    )

  const printParticipation = () =>
    printDoc(
      <PrintPage title={`${monthText(month)} 프로그램 참여 리포트`} sub={`${state.orgInfo.name} · 제공 ${doneSessions.length}회 기준`} sign={false}>
        <PrintTable
          head={['수급자', '그룹', '참여/전체', '참여율', '최근 참여']}
          rows={participation.map((p) => [p.name, p.group, `${p.joined}/${p.total}`, `${p.rate}%`, p.last ?? '—'])}
        />
        <div className="mt-1.5 text-[8.5px]">평균 참여율 {participation.length ? Math.round(participation.reduce((a, p) => a + p.rate, 0) / participation.length) : 0}% · 참여 연인원 {participantsTotal}명</div>
      </PrintPage>,
    )

  const printGroups = () =>
    printDoc(
      <PrintPage title="프로그램 그룹 편성표" sub={`${state.orgInfo.name} · ${fmtKo(today)} 기준`} sign={false}>
        <PrintTable
          head={['그룹', '인원', '수급자']}
          rows={Object.keys(groupMap).map((g) => [g, `${membersOf(g).length}명`, membersOf(g).map(nameOf).join(', ')])}
        />
      </PrintPage>,
    )

  const printExchange = () => {
    const list = rowsOf('m-5-1-2').slice().sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))
    printDoc(
      <PrintPage title="가족·지역사회 교류 기록" sub={`${state.orgInfo.name} · 최근 ${Math.min(list.length, 30)}건`} wide sign={false}>
        <PrintTable
          head={['일자', '구분', '내용', '참여자', '작성자']}
          rows={list.length ? list.map((r) => [r.values.date ?? '', r.values.kind ?? '', r.values.content ?? '', r.values.participant ?? '', r.values.author ?? '']) : [['-', '-', '기록 없음', '-', '-']]}
        />
      </PrintPage>,
    )
  }

  const printPlan = () => {
    const list = rowsOf('m-5-6').filter((r) => (r.values.period ?? '').includes(monthText(month)) || (r.values.period ?? '').includes(`${Number(month.slice(5, 7))}월`))
    printDoc(
      <PrintPage title={`${monthText(month)} 프로그램 계획`} sub={`${state.orgInfo.name} · 주간 일정 ${state.programScheds.length}건 반영`} sign={false}>
        <PrintTable
          head={['주제', '내용', '작성자']}
          rows={(list.length ? list : rowsOf('m-5-6')).map((r) => [r.values.subject ?? '', r.values.content ?? '', r.values.author ?? ''])}
        />
        <div className="mt-1.5 text-[8.5px]">프로그램 유형 — 신체·인지·정서·사회·여가·기능회복·맞춤형. 주 5회 이상, 수급자별 주 3회 이상 제공을 기준으로 편성합니다.</div>
      </PrintPage>,
    )
  }

  const quarterCount = rowsOf('m-5-1-2').filter((r) => (r.values.date ?? '') >= addDays(today, -92)).length

  return (
    <>
      <PageHead
        no={item.no}
        title={item.label}
        desc="5-2 제공기록·5-1 일정과 같은 데이터로 참여 리포트·운영기록지·수급자별 일정·그룹·강사·월간 계획을 이어서 관리합니다."
        actions={
          <>
            <Btn size="sm" onClick={() => go('progRec')}>
              <Icon.doc className="h-3.5 w-3.5" /> 5-2 제공기록
            </Btn>
            <Btn size="sm" onClick={() => go('progPlan')}>
              <Icon.grid className="h-3.5 w-3.5" /> 5-1 일정
            </Btn>
            <Btn size="sm" onClick={() => go('evalPrep')}>
              <Icon.check className="h-3.5 w-3.5" /> 10-11 평가
            </Btn>
          </>
        }
      />
      <TierDocsForScreen screen={screen} />
      <ProgTabs />

      {/* 탭은 위의 [프로그램 일정 | 계획 | 그룹 | 강사·교류 | 리포트] 하나로 통일 — 여기서는 지금 탭 이름만 알린다 */}
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink-100 bg-white px-3 py-2">
        <span className="rounded-md bg-ink-100 px-1.5 py-[2px] text-[12px] font-extrabold text-ink-700">
          {TABS.find((t) => t.key === tab)?.label}
        </span>
        <span className="text-[12px] text-ink-600">{TABS.find((t) => t.key === tab)?.hint}</span>
        <span className="ml-auto hidden items-center gap-1.5 text-[12px] text-ink-600 md:flex">
          <Icon.check className="h-3.5 w-3.5 text-brand-500" /> 이번 달 제공 <b className="num text-ink-700">{doneSessions.length}</b>회 · 참여 연인원 {participantsTotal}명
          {missed.length ? <span className="num rounded bg-warn-100 px-1.5 py-[1px] font-extrabold text-warn-800">미기록 {missed.length}</span> : null}
        </span>
      </div>

      {tab === 'report' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label="이달 계획 회차" value={`${sessions.length}`} unit="회" />
            <Stat label="제공 완료" value={`${doneSessions.length}`} unit="회" tone="brand" />
            <Stat label="미기록" value={`${missed.length}`} unit="회" tone={missed.length ? 'warn' : 'gray'} />
            <Stat label="평균 참여율" value={`${participation.length ? Math.round(participation.reduce((a, p) => a + p.rate, 0) / participation.length) : 0}`} unit="%" tone="blue" />
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
              <button onClick={() => setMonth(shiftMonth(month, -1))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
                <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
              </button>
              <span className="num px-1 text-[13px] font-bold text-ink-900">{monthText(month)}</span>
              <button onClick={() => setMonth(shiftMonth(month, 1))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
                <Icon.chevron className="h-3.5 w-3.5" />
              </button>
              <Badge tone={missed.length ? 'warn' : 'brand'}>{missed.length ? `미기록 ${missed.length}회` : '모두 기록됨'}</Badge>
              <div className="ml-auto flex gap-1.5">
                <Btn size="xs" onClick={printParticipation}>
                  <Icon.print className="h-3 w-3" /> 참여 리포트
                </Btn>
                <Btn size="xs" onClick={printOps}>
                  <Icon.print className="h-3 w-3" /> 운영기록지
                </Btn>
              </div>
            </div>
            <div className="grid gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="mb-1.5 flex items-center gap-1.5">
                  <b className="text-[13.5px] text-ink-800">수급자별 참여 (5-7)</b>
                  <span className="text-[11.5px] text-ink-600">5-1 일지의 참여자 기준</span>
                </div>
                <div className="divide-y divide-ink-100 rounded-lg border border-ink-100 sm:hidden">
                  {participation.map((p) => (
                    <div key={p.rid} className="flex items-center gap-2 px-2.5 py-2">
                      <b className="w-[46px] shrink-0 text-[13px] text-ink-900">{p.name}</b>
                      <span className="shrink-0 rounded bg-ink-50 px-1.5 py-[1px] text-[11px] font-semibold text-ink-700">{p.group}</span>
                      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-100">
                        <div className={cn('h-full rounded-full', p.rate >= 80 ? 'bg-brand-500' : p.rate >= 50 ? 'bg-warn-400' : 'bg-danger-400')} style={{ width: `${p.rate}%` }} />
                      </div>
                      <span className="num w-[62px] shrink-0 text-right text-[11.5px] text-ink-700">{p.joined}/{p.total}</span>
                      <span className="num w-[38px] shrink-0 text-right text-[12px] font-bold text-ink-700">{p.rate}%</span>
                    </div>
                  ))}
                </div>
                <div className="hidden max-h-[300px] overflow-auto rounded-lg border border-ink-100 sm:block">
                  <table className="grid-table min-w-[440px]">
                    <thead className="sticky top-0">
                      <tr>
                        <th>수급자</th>
                        <th className="w-[78px]">그룹</th>
                        <th className="w-[80px] text-right">참여/전체</th>
                        <th className="w-[86px]">참여율</th>
                        <th className="w-[88px]">최근 참여</th>
                      </tr>
                    </thead>
                    <tbody>
                      {participation.map((p) => (
                        <tr key={p.rid}>
                          <td>
                            <button onClick={() => { setRid(p.rid); setTab('report') }} className="text-[13px] font-semibold text-ink-800 hover:text-brand-700">
                              {p.name}
                            </button>
                          </td>
                          <td className="text-[12px] text-ink-700">{p.group}</td>
                          <td className="num text-right text-[12.5px] text-ink-800">
                            {p.joined}/{p.total}
                          </td>
                          <td>
                            <div className="flex items-center gap-1.5">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
                                <div className={cn('h-full rounded-full', p.rate >= 80 ? 'bg-brand-500' : p.rate >= 50 ? 'bg-warn-400' : 'bg-danger-400')} style={{ width: `${p.rate}%` }} />
                              </div>
                              <span className="num w-7 text-right text-[11.5px] font-bold text-ink-800">{p.rate}%</span>
                            </div>
                          </td>
                          <td className="num text-[11.5px] text-ink-700">{p.last?.slice(5) ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="min-w-0">
                <div className="mb-1.5 flex items-center gap-1.5">
                  <b className="text-[13.5px] text-ink-800">{nameOf(rid)} 주간 일정 (5-10)</b>
                  <Badge tone="gray">{myGroup}</Badge>
                  <div className="ml-auto flex items-center gap-1">
                    <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="grid h-6 w-6 place-items-center rounded border border-ink-200 text-ink-700">
                      <Icon.chevron className="h-3 w-3 rotate-180" />
                    </button>
                    <span className="num text-[11.5px] text-ink-700">{week[0].slice(5)}~{week[6].slice(5)}</span>
                    <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="grid h-6 w-6 place-items-center rounded border border-ink-200 text-ink-700">
                      <Icon.chevron className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="mb-1.5 flex flex-wrap gap-1">
                  {alive.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => setRid(r.id)}
                      className={cn(
                        'rounded-lg border px-2 py-1 text-[12px] font-semibold',
                        r.id === rid ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:text-ink-800',
                      )}
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
                <div className="divide-y divide-ink-100 rounded-lg border border-ink-100 sm:hidden">
                  {myWeek.map((s) => (
                    <div key={s.id + s.date} className="flex items-center gap-2 px-2.5 py-2">
                      <span className="w-[32px] shrink-0 text-[12px] font-bold text-ink-800">{DOW[dowIdx(s.date)]}</span>
                      <span className="num w-[42px] shrink-0 text-[12px] text-ink-700">{s.time}</span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink-800">{programOf(s.programId)?.name}</span>
                      <span className="shrink-0 text-[11.5px] text-ink-600">{s.place}</span>
                    </div>
                  ))}
                  {!myWeek.length ? <div className="px-3 py-6 text-center text-[12.5px] text-ink-600">이 주에는 이 그룹의 일정이 없습니다.</div> : null}
                </div>
                <div className="hidden max-h-[240px] overflow-auto rounded-lg border border-ink-100 sm:block">
                  <table className="grid-table min-w-[440px]">
                    <thead className="sticky top-0">
                      <tr>
                        <th className="w-[62px]">요일</th>
                        <th className="w-[54px]">시간</th>
                        <th>프로그램</th>
                        <th className="w-[78px]">장소</th>
                        <th className="w-[64px]">진행</th>
                      </tr>
                    </thead>
                    <tbody>
                      {myWeek.map((s) => (
                        <tr key={s.id + s.date}>
                          <td className="text-[12px] font-bold text-ink-800">{DOW[dowIdx(s.date)]}</td>
                          <td className="num text-[12px] text-ink-700">{s.time}</td>
                          <td className="text-[12.5px] font-semibold text-ink-800">{programOf(s.programId)?.name ?? '—'}</td>
                          <td className="text-[12px] text-ink-700">{s.place}</td>
                          <td className="text-[12px] text-ink-700">{s.lead}</td>
                        </tr>
                      ))}
                      {!myWeek.length ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-[12.5px] text-ink-600">
                            이 주에는 이 그룹의 일정이 없습니다.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead
              title={`운영기록지 ${doneSessions.length}회`}
              sub="5-1에 저장된 일지를 회차별로 모았습니다. 미기록 회차는 5-1에서 바로 작성할 수 있습니다."
              icon={<Icon.history />}
              right={
                <div className="flex gap-1.5">
                  <Badge tone={missed.length ? 'warn' : 'brand'}>{missed.length ? `미기록 ${missed.length}` : '완료'}</Badge>
                  <Btn size="xs" onClick={printOps}>
                    <Icon.print className="h-3 w-3" /> 운영기록지
                  </Btn>
                </div>
              }
            />
            <div className="divide-y divide-ink-100 sm:hidden">
              {[...doneSessions, ...missed].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((s) => {
                const log = logOf(s.schedId, s.date)
                return (
                  <button key={s.schedId + s.date} onClick={() => go('progRec')} className="block w-full px-3 py-2 text-left">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="num text-[12px] font-bold text-ink-800">{s.date.slice(5)} {s.time}</span>
                      <span className="text-[13px] font-semibold text-ink-900">{programOf(s.programId)?.name}</span>
                      <Badge tone={log?.done ? 'brand' : 'warn'}>{log?.done ? `${log.participants?.length ?? 0}명` : '미기록'}</Badge>
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-ink-700">{s.group} · {s.place} · {s.lead}{log?.content ? ` · ${log.content.slice(0, 28)}` : ''}</div>
                  </button>
                )
              })}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="grid-table min-w-[860px]">
                <thead>
                  <tr>
                    <th className="w-[86px]">일자</th>
                    <th className="w-[56px]">시간</th>
                    <th>프로그램</th>
                    <th className="w-[74px]">대상</th>
                    <th className="w-[86px]">장소</th>
                    <th className="w-[64px]">진행</th>
                    <th className="w-[72px]">참여</th>
                    <th>주요 내용</th>
                    <th className="w-[64px]">기록</th>
                  </tr>
                </thead>
                <tbody>
                  {[...doneSessions, ...missed].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((s) => {
                    const log = logOf(s.schedId, s.date)
                    return (
                      <tr key={s.schedId + s.date} className={cn(!log?.done && 'bg-warn-50/40')}>
                        <td className="num text-[12px] text-ink-800">{s.date.slice(5)}</td>
                        <td className="num text-[12px] text-ink-700">{s.time}</td>
                        <td className="text-[13px] font-semibold text-ink-800">{programOf(s.programId)?.name ?? '—'}</td>
                        <td className="text-[12px] text-ink-700">{s.group}</td>
                        <td className="text-[12px] text-ink-700">{s.place}</td>
                        <td className="text-[12px] text-ink-700">{s.lead}</td>
                        <td className="num text-[12px] text-ink-800">{log?.done ? `${log.participants?.length ?? 0}명` : '—'}</td>
                        <td className="max-w-[280px] text-[12px] text-ink-700">
                          <div className="line-clamp-2 break-keep" title={log?.content ?? ''}>{log?.content ?? '—'}</div>
                        </td>
                        <td>
                          <button onClick={() => go('progRec')} className={cn('rounded px-1.5 py-0.5 text-[11.5px] font-bold', log?.done ? 'text-brand-700 hover:bg-brand-50' : 'bg-warn-100 text-warn-800 hover:bg-warn-200')}>
                            {log?.done ? '보기' : '작성'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Banner tone="blue">
            5-1 일지에서 <b>참여자를 고르면</b> 이 화면의 참여 리포트·운영기록지와 40지표(13 참여 강화·14 가족 교류·30 계획·31 제공)가 같은
            값으로 갱신됩니다. 미기록 회차는 주간 일정에서 빠지면 자동으로 줄어듭니다.
          </Banner>
        </div>
      ) : null}

      {tab === 'setup' ? (
        <div className="space-y-3">
          <Card>
            <CardHead
              title="프로그램 정보 (5-4)"
              sub="프로그램의 유형·소요시간·장소·준비물을 정해 두면 5-1 일정과 5-2 기록지가 이 값을 그대로 씁니다."
              icon={<Icon.grid />}
              right={
                <div className="flex gap-1.5">
                  <Badge tone="gray">{state.programs.length}개</Badge>
                  <Btn size="xs" variant="primary" onClick={() => setProgForm(emptyProgram())}>
                    <Icon.plus className="h-3 w-3" /> 프로그램 추가
                  </Btn>
                </div>
              }
            />
            <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
              {state.programs.map((p) => {
                const used = state.programScheds.filter((s) => s.programId === p.id).length
                return (
                  <div key={p.id} className="rounded-xl border border-ink-200 p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={TYPE_TONE[p.type] ?? 'gray'}>{p.type}</Badge>
                      <b className="min-w-0 flex-1 truncate text-[13px] text-ink-900">{p.name}</b>
                      <button onClick={() => setProgForm({ ...p })} className="rounded p-1 text-ink-600 hover:bg-ink-50 hover:text-ink-700" title="수정">
                        <Icon.pen className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => removeProgram(p)} className="rounded p-1 text-ink-500 hover:bg-danger-50 hover:text-danger-600" title="삭제">
                        <Icon.close className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1 text-[12px] text-ink-700">
                      {p.minutes}분 · {p.place} · 진행 {p.lead}
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-ink-600">준비물 {p.prep || '—'} · 주간 {used}회 편성</div>
                  </div>
                )
              })}
            </div>
          </Card>

          <Card>
            <CardHead
              title="그룹 편성 (5-3)"
              sub="수급자를 그룹에 배정하면 5-1 일정의 '대상'과 5-6 수급자별 일정이 함께 맞춰집니다."
              icon={<Icon.user />}
              right={
                <div className="flex gap-1.5">
                  <Btn size="xs" onClick={printGroups}>
                    <Icon.print className="h-3 w-3" /> 편성표
                  </Btn>
                  <Btn size="xs" variant="primary" onClick={() => setGroupForm({ id: '', group: Object.keys(groupMap)[0] ?? 'A그룹', rid: alive[0]?.id ?? '', memo: '' })}>
                    <Icon.plus className="h-3 w-3" /> 배정
                  </Btn>
                </div>
              }
            />
            <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
              {Object.keys(groupMap).map((g) => (
                <div key={g} className="rounded-xl border border-ink-200 p-3">
                  <div className="flex items-center gap-1.5">
                    <b className="text-[13.5px] text-ink-900">{g}</b>
                    <Badge tone="blue">{membersOf(g).length}명</Badge>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {membersOf(g).map((id) => (
                      <span key={id} className="rounded-md bg-ink-50 px-1.5 py-[2px] text-[11.5px] font-semibold text-ink-800">
                        {nameOf(id)}
                      </span>
                    ))}
                    {!membersOf(g).length ? <span className="text-[11.5px] text-ink-600">없음</span> : null}
                  </div>
                </div>
              ))}
            </div>
            {groupRows.length ? (
              <div className="border-t border-ink-100">
                <div className="px-3 pt-2 text-[12px] font-bold text-ink-700">배정 이력 (5-9)</div>
                <div className="overflow-x-auto">
                  <table className="grid-table min-w-[560px]">
                    <thead>
                      <tr>
                        <th className="w-[90px]">설정일</th>
                        <th className="w-[90px]">그룹</th>
                        <th className="w-[90px]">수급자</th>
                        <th>비고</th>
                        <th className="w-[56px]" />
                      </tr>
                    </thead>
                    <tbody>
                      {groupRows.slice(0, 12).map((r) => (
                        <tr key={r.id}>
                          <td className="num text-[12px] text-ink-700">{r.values.date}</td>
                          <td className="text-[12.5px] font-semibold text-ink-700">{r.values.group}</td>
                          <td className="text-[12.5px] text-ink-700">{r.values.name}</td>
                          <td className="text-[12px] text-ink-700">{r.values.memo || '—'}</td>
                          <td className="text-right">
                            <button onClick={() => removeGroupRow(r)} className="rounded px-1 py-0.5 text-[11.5px] font-semibold text-danger-600 hover:bg-danger-50">
                              삭제
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      ) : null}

      {tab === 'people' ? (
        <div className="space-y-3">
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card>
              <CardHead
                title={`외부강사·자원봉사자 ${rowsOf('m-5-1-1').length}명 (5-1-1)`}
                sub="활동 중인 강사·봉사자를 등록해 두면 5-1 일정의 진행자와 5-4 운영기록지에 연결됩니다."
                icon={<Icon.user />}
                right={
                  <Btn size="xs" variant="primary" onClick={() => setPersonForm(newPerson())}>
                    <Icon.plus className="h-3 w-3" /> 등록
                  </Btn>
                }
              />
              <div className="divide-y divide-ink-100">
                {rowsOf('m-5-1-1').map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2">
                    <Badge tone={r.values.kind === '외부강사' ? 'blue' : 'violet'}>{r.values.kind}</Badge>
                    <b className="text-[13.5px] text-ink-900">{r.values.name}</b>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-ink-700">{r.values.field}</span>
                    <span className="num text-[11.5px] text-ink-600">{r.values.contact}</span>
                    <Badge tone={r.values.active === '활동' ? 'brand' : 'gray'}>{r.values.active}</Badge>
                    <button onClick={() => setPersonForm({ ...r })} className="rounded p-1 text-ink-600 hover:bg-ink-50 hover:text-ink-700">
                      <Icon.pen className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => removeRecord('m-5-1-1', r.id)} className="rounded p-1 text-ink-500 hover:bg-danger-50 hover:text-danger-600">
                      <Icon.close className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {!rowsOf('m-5-1-1').length ? <div className="px-3 py-8 text-center text-[13px] text-ink-600">등록된 강사·봉사자가 없습니다.</div> : null}
              </div>
            </Card>

            <Card>
              <CardHead
                title={`가족·지역사회 교류 ${rowsOf('m-5-1-2').length}건 (5-1-2)`}
                sub={`이번 분기 ${quarterCount}건 · 40지표 14번(분기 1회)과 같은 기록`}
                icon={<Icon.doc />}
                right={
                  <div className="flex gap-1.5">
                    <Btn size="xs" onClick={printExchange}>
                      <Icon.print className="h-3 w-3" /> 출력
                    </Btn>
                    <Btn size="xs" variant="primary" onClick={() => setExchangeForm(newExchange())}>
                      <Icon.plus className="h-3 w-3" /> 기록
                    </Btn>
                  </div>
                }
              />
              <div className="divide-y divide-ink-100">
                {rowsOf('m-5-1-2')
                  .slice()
                  .sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))
                  .map((r) => (
                    <div key={r.id} className="flex items-start gap-2 px-3.5 py-2">
                      <span className="num mt-0.5 w-[70px] shrink-0 text-[11.5px] text-ink-700">{r.values.date}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={r.values.kind === '가족 교류' ? 'brand' : 'blue'}>{r.values.kind}</Badge>
                          <span className="text-[11.5px] text-ink-600">{r.values.participant}</span>
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink-700">{r.values.content}</div>
                      </div>
                      <button onClick={() => setExchangeForm({ ...r })} className="rounded p-1 text-ink-600 hover:bg-ink-50 hover:text-ink-700">
                        <Icon.pen className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                {!rowsOf('m-5-1-2').length ? <div className="px-3 py-8 text-center text-[13px] text-ink-600">교류 기록이 없습니다.</div> : null}
              </div>
            </Card>
          </div>
          <Banner tone="blue">
            가족·지역사회 교류는 <b>분기 1회 이상</b>이 평가 기준입니다. 가족 간담회·생일잔치·지역 자원봉사 방문처럼 실제로 한 일을 날짜와 참여자로
            남겨 두면 5-1-2와 10-11 14번이 함께 채워집니다.
          </Banner>
        </div>
      ) : null}

      {tab === 'plan' ? (
        <div className="space-y-3">
          <Card>
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
              <button onClick={() => setMonth(shiftMonth(month, -1))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
                <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
              </button>
              <span className="num px-1 text-[13px] font-bold text-ink-900">{monthText(month)}</span>
              <button onClick={() => setMonth(shiftMonth(month, 1))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
                <Icon.chevron className="h-3.5 w-3.5" />
              </button>
              <Badge tone="gray">주간 일정 {state.programScheds.length}건</Badge>
              <div className="ml-auto flex gap-1.5">
                <Btn size="xs" onClick={printPlan}>
                  <Icon.print className="h-3 w-3" /> 월간 계획 출력
                </Btn>
                <Btn size="xs" variant="primary" onClick={() => setPlanForm(newPlan())}>
                  <Icon.plus className="h-3 w-3" /> 계획 추가
                </Btn>
              </div>
            </div>
            <div className="grid gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="mb-1.5 text-[13px] font-bold text-ink-700">이달의 중점 계획 (5-6)</div>
                <div className="space-y-2">
                  {rowsOf('m-5-6')
                    .filter((r) => (r.values.period ?? '').includes(monthText(month)) || (r.values.period ?? '').includes(`${Number(month.slice(5, 7))}월`))
                    .map((r) => (
                      <div key={r.id} className="rounded-xl border border-ink-200 p-3">
                        <div className="flex items-start gap-2">
                          <b className="min-w-0 flex-1 text-[13.5px] text-ink-900">{r.values.subject}</b>
                          <button onClick={() => setPlanForm({ ...r })} className="rounded p-1 text-ink-600 hover:bg-ink-50 hover:text-ink-700">
                            <Icon.pen className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => removeRecord('m-5-6', r.id)} className="rounded p-1 text-ink-500 hover:bg-danger-50 hover:text-danger-600">
                            <Icon.close className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-1 whitespace-pre-line text-[12.5px] leading-relaxed text-ink-800">{r.values.content}</p>
                        <div className="mt-1 text-[11px] text-ink-600">{r.values.period} · 작성 {r.values.author}</div>
                      </div>
                    ))}
                  {!rowsOf('m-5-6').filter((r) => (r.values.period ?? '').includes(monthText(month)) || (r.values.period ?? '').includes(`${Number(month.slice(5, 7))}월`)).length ? (
                    <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50/50 px-3 py-6 text-center text-[12.5px] text-ink-600">
                      이 달 계획이 없습니다. [계획 추가]로 주제와 내용을 남겨 주세요.
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="min-w-0">
                <div className="mb-1.5 text-[13px] font-bold text-ink-700">달력에 잡힌 프로그램</div>
                <div className="grid grid-cols-7 gap-[3px]">
                  {['월', '화', '수', '목', '금', '토', '일'].map((d) => (
                    <div key={d} className="pb-1 text-center text-[11px] font-bold text-ink-600">
                      {d}
                    </div>
                  ))}
                  {Array.from({ length: dowIdx(`${month}-01`) }, (_, i) => (
                    <div key={`lead-${i}`} />
                  ))}
                  {dates.map((d) => {
                    const items = state.programScheds.filter((s) => s.dowIdx === dowIdx(d))
                    const logCount = items.filter((s) => state.programLogs[`${s.id}|${d}`]?.done).length
                    return (
                      <div
                        key={d}
                        className={cn(
                          'min-h-[58px] rounded-md border p-1',
                          d === today ? 'border-brand-400 bg-brand-50/60' : 'border-ink-100 bg-white',
                        )}
                      >
                        <div className="num flex items-center justify-between text-[10.5px] font-bold text-ink-700">
                          {Number(d.slice(8))}
                          {items.length ? <span className={cn('rounded px-1', logCount === items.length ? 'bg-brand-100 text-brand-700' : 'bg-warn-100 text-warn-700')}>{logCount}/{items.length}</span> : null}
                        </div>
                        <div className="mt-0.5 space-y-[1px]">
                          {items.slice(0, 2).map((s) => (
                            <div key={s.id} className="truncate text-[8.5px] leading-tight text-ink-700">
                              {s.time} {programOf(s.programId)?.name}
                            </div>
                          ))}
                          {items.length > 2 ? <div className="text-[8px] text-ink-600">+{items.length - 2}</div> : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-[10.5px] text-ink-600">
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-brand-100" /> 기록 완료</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-warn-100" /> 미기록 있음</span>
                </div>
              </div>
            </div>
          </Card>
          <Banner tone="blue">
            월간 계획은 5-2 주간 일정과 함께 봅니다. 계획에 적은 주제·목표를 5-1 일지의 내용으로 이어 쓰면, 평가 때 계획 → 제공 → 결과가 한 줄로
            이어집니다. <b>주 5회 이상</b> 제공이 기준입니다.
          </Banner>
        </div>
      ) : null}

      {/* 프로그램 정보 */}
      <Modal
        open={!!progForm}
        onClose={() => setProgForm(null)}
        title="프로그램 정보 (5-4)"
        sub="5-1 일정을 잡을 때 이 목록에서 고릅니다. 유형은 40지표의 신체·인지·정서 분류에 그대로 쓰입니다."
        footer={
          <>
            <Btn onClick={() => setProgForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveProgram}>저장</Btn>
          </>
        }
      >
        {progForm ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="프로그램명" required className="sm:col-span-2">
              <Inp value={progForm.name} onChange={(v) => setProgForm({ ...progForm, name: v })} placeholder="예) 인지 자극 회상요법" />
            </Field>
            <Field label="유형">
              <Pick value={progForm.type} onPick={(v) => setProgForm({ ...progForm, type: v })} size="sm" options={PROGRAM_TYPES.map((t) => ({ value: t, label: t }))} />
            </Field>
            <Field label="소요시간(분)">
              <Inp value={String(progForm.minutes)} onChange={(v) => setProgForm({ ...progForm, minutes: Number(v.replace(/[^\d]/g, '')) || 0 })} />
            </Field>
            <Field label="장소">
              <Inp value={progForm.place} onChange={(v) => setProgForm({ ...progForm, place: v })} />
            </Field>
            <Field label="진행자(직원 id 또는 강사명)">
              <Inp value={progForm.lead} onChange={(v) => setProgForm({ ...progForm, lead: v })} placeholder="예) 직7 · 강사1" />
            </Field>
            <Field label="준비물" className="sm:col-span-2">
              <Inp value={progForm.prep} onChange={(v) => setProgForm({ ...progForm, prep: v })} placeholder="예) 회상 사진카드, 스피커" />
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* 그룹 배정 */}
      <Modal
        open={!!groupForm}
        onClose={() => setGroupForm(null)}
        title="프로그램 그룹 배정 (5-3)"
        sub="한 사람은 주 그룹 하나에 두는 것을 기본으로 합니다. 바꾸면 이전 배정은 이력으로 남습니다."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setGroupForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveGroup}>저장</Btn>
          </>
        }
      >
        {groupForm ? (
          <div className="grid gap-2.5">
            <Field label="그룹">
              <Pick
                value={groupForm.group}
                onPick={(v) => setGroupForm({ ...groupForm, group: v })}
                size="sm"
                options={['A그룹', 'B그룹', 'C그룹', '전체', '맞춤형'].map((g) => ({ value: g, label: g }))}
              />
            </Field>
            <Field label="수급자" required>
              <Pick
                value={groupForm.rid}
                onPick={(v) => setGroupForm({ ...groupForm, rid: v })}
                size="sm"
                options={alive.map((r) => ({ value: r.id, label: r.name }))}
              />
            </Field>
            <Field label="비고">
              <Inp value={groupForm.memo} onChange={(v) => setGroupForm({ ...groupForm, memo: v })} placeholder="예) 인지기능 유지 대상" />
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* 강사·봉사자 */}
      <Modal
        open={!!personForm}
        onClose={() => setPersonForm(null)}
        title="외부강사·자원봉사자 (5-1-1)"
        sub="연락처는 가상 번호로 등록해 주세요."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setPersonForm(null)}>취소</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                if (!personForm?.values.name?.trim()) {
                  setFlash('이름을 넣어 주세요.')
                  return
                }
                saveRecord('m-5-1-1', personForm, '강사·봉사자 정보를 저장했습니다.')
                setPersonForm(null)
              }}
            >
              저장
            </Btn>
          </>
        }
      >
        {personForm ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="성명" required>
              <Inp value={personForm.values.name ?? ''} onChange={(v) => setPersonForm({ ...personForm, values: { ...personForm.values, name: v } })} />
            </Field>
            <Field label="구분">
              <Pick
                value={personForm.values.kind ?? ''}
                onPick={(v) => setPersonForm({ ...personForm, values: { ...personForm.values, kind: v } })}
                size="sm"
                options={['외부강사', '자원봉사자'].map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="전문분야">
              <Inp value={personForm.values.field ?? ''} onChange={(v) => setPersonForm({ ...personForm, values: { ...personForm.values, field: v } })} placeholder="예) 음악활동·이미용" />
            </Field>
            <Field label="연락처">
              <Inp value={personForm.values.contact ?? ''} onChange={(v) => setPersonForm({ ...personForm, values: { ...personForm.values, contact: v } })} placeholder="010-0000-0000" />
            </Field>
            <Field label="활동 여부" className="sm:col-span-2">
              <Pick
                value={personForm.values.active ?? ''}
                onPick={(v) => setPersonForm({ ...personForm, values: { ...personForm.values, active: v } })}
                size="sm"
                options={['활동', '중지'].map((k) => ({ value: k, label: k }))}
              />
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* 가족·지역사회 교류 */}
      <Modal
        open={!!exchangeForm}
        onClose={() => setExchangeForm(null)}
        title="가족·지역사회 교류 (5-1-2)"
        sub="분기 1회 이상 남기면 40지표 14번이 채워집니다."
        footer={
          <>
            <Btn onClick={() => setExchangeForm(null)}>취소</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                if (!exchangeForm?.values.content?.trim()) {
                  setFlash('교류 내용을 적어 주세요.')
                  return
                }
                saveRecord('m-5-1-2', exchangeForm, '교류 기록을 저장했습니다.')
                setExchangeForm(null)
              }}
            >
              저장
            </Btn>
          </>
        }
      >
        {exchangeForm ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="일자">
              <Inp type="date" value={exchangeForm.values.date ?? ''} onChange={(v) => setExchangeForm({ ...exchangeForm, values: { ...exchangeForm.values, date: v } })} />
            </Field>
            <Field label="구분">
              <Pick
                value={exchangeForm.values.kind ?? ''}
                onPick={(v) => setExchangeForm({ ...exchangeForm, values: { ...exchangeForm.values, kind: v } })}
                size="sm"
                options={['가족 교류', '지역사회 교류'].map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="참여자" className="sm:col-span-2">
              <Inp value={exchangeForm.values.participant ?? ''} onChange={(v) => setExchangeForm({ ...exchangeForm, values: { ...exchangeForm.values, participant: v } })} placeholder="예) 김영수·이만복 보호자, ○○봉사단 5명" />
            </Field>
            <Field label="내용" className="sm:col-span-2">
              <Area
                value={exchangeForm.values.content ?? ''}
                onChange={(v) => setExchangeForm({ ...exchangeForm, values: { ...exchangeForm.values, content: v } })}
                rows={3}
                placeholder="누구와 무엇을 했는지, 수급자 반응은 어땠는지 적습니다."
              />
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* 월간 계획 */}
      <Modal
        open={!!planForm}
        onClose={() => setPlanForm(null)}
        title="프로그램 월간 계획 (5-6)"
        sub="이달의 주제와 운영 방향을 남깁니다."
        footer={
          <>
            <Btn onClick={() => setPlanForm(null)}>취소</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                if (!planForm?.values.subject?.trim()) {
                  setFlash('계획 주제를 넣어 주세요.')
                  return
                }
                saveRecord('m-5-6', planForm, '월간 계획을 저장했습니다.')
                setPlanForm(null)
              }}
            >
              저장
            </Btn>
          </>
        }
      >
        {planForm ? (
          <div className="grid gap-2.5">
            <Field label="기간">
              <Inp value={planForm.values.period ?? ''} onChange={(v) => setPlanForm({ ...planForm, values: { ...planForm.values, period: v } })} placeholder="예) 2026년 12월" />
            </Field>
            <Field label="주제" required>
              <Inp value={planForm.values.subject ?? ''} onChange={(v) => setPlanForm({ ...planForm, values: { ...planForm.values, subject: v } })} placeholder="예) 겨울 실내 신체활동" />
            </Field>
            <Field label="내용">
              <Area value={planForm.values.content ?? ''} onChange={(v) => setPlanForm({ ...planForm, values: { ...planForm.values, content: v } })} rows={3} placeholder="프로그램 종류·횟수·목표" />
            </Field>
          </div>
        ) : null}
      </Modal>

      <p className="mt-3 text-[12px] text-ink-600">
        {monthText(month)} · 5-1·5-2의 일정·일지를 그대로 모아 계산합니다. 참여자·진행자는 모두 가상 데이터입니다.
      </p>
    </>
  )
}
