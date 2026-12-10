import { Fragment, useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel, Stat } from '../components/ui'
import { InlinePick, type InlineOpt } from '../components/InlinePick'
import { AIDialog } from '../components/AIDialog'
import { nurseWeekSpecial } from '../lib/ai'
import { addDays, dowIdx, fmtKo, startOfWeek, weekDates, DOW, isWeekend, todayISO } from '../lib/date'
import type { NurseWeek, TubeRecord } from '../lib/types'
import { NURSE_GROUPS, NURSE_ROWS } from '../data/catalog'
import { PrintPage } from '../components/PrintDocs'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import {   docAction, roleLabel, rolesTextOf } from '../lib/permissions'
import { staffName } from '../lib/office'
import { cn } from '../lib/cn'
import { crossCheckWeek } from '../lib/crossCheck'
import { excretionTally, type ExcretionTally } from '../lib/excretion'
import { TierDocsForScreen } from '../components/TierDocs'
import { CrossBanner } from '../components/CrossBanner'
import { VitalPage } from './Vital'
import { PositionLinkLine } from '../components/PositionLink'
import { positionStatus } from '../lib/positionCheck'
import { nowTime } from '../lib/date'
import { askConfirm } from '../lib/askConfirm'

const EMPTY_WEEK: NurseWeek = { cells: {}, special: '', author: '직3' }

/** 버튼 글자만 짧게 — 저장되는 값은 간호기록지 원래 값 그대로 */
const NURSE_SHORT: Record<string, string> = {
  '해당 없음': '해당없음',
  '연고 도포': '연고',
  '멸균거즈 처치': '멸균거즈',
  '습윤밴드 처치': '습윤밴드',
  '파스부착·도포': '파스',
  '설사/묽은 변': '설사',
}
/** 선택 항목 버튼 — 값은 기존 저장 값 그대로. 2026-12-09 사용자 지시로 끝에 붙이던 「미기록」 버튼은 없앴다
 *  (고른 버튼을 한 번 더 누르면 값이 비워진다). */
const optList = (options: string[]): InlineOpt[] =>
  options.map((o) => ({
    value: o,
    label: NURSE_SHORT[o] ?? o,
    /* 버튼에는 「연고」처럼 줄여 쓰고, 마우스를 올리면 원래 이름을 보여 준다 */
    hint: NURSE_SHORT[o] ? o : undefined,
    tone: o === '유' ? ('off' as const) : undefined,
  }))

export function NursePage() {
  const { state, rid, update, setFlash, printDoc, today, go } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  /* 3-1 통합 탭 — 간호일지(원천) / 활력·투약(2-1-2) / 비위관 / 도뇨관 / 체중·구강·응급(3-1-2·3·4) */
  const [tab, setTab] = useState<'log' | 'vital' | 'ltube' | 'foley' | 'extra'>('log')
  const [vitalTab, setVitalTab] = useState<'vital' | 'med' | 'visit'>('vital')
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const [ai, setAi] = useState<null | 'special'>(null)
  const [tubeForm, setTubeForm] = useState<TubeRecord | null>(null)
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(`${rid}|${weekStart}`, editing, gate.cancel)

  /* 정리된 옛 메뉴(2-1-2·3-1-2·3-1-3·3-1-4)로 들어오면 이 화면의 해당 탭을 연다 */
  const { tabHint, setTabHint } = useStore()
  useEffect(() => {
    if (!tabHint) return
    if (tabHint === 'vital' || tabHint === 'extra' || tabHint === 'log') setTab(tabHint)
    setTabHint(null)
  }, [tabHint, setTabHint])

  const key = `${rid}|${weekStart}`
  const week = state.nurseWeek[key] ?? EMPTY_WEEK
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const cell = (date: string, rowKey: string) => week.cells[date]?.[rowKey] ?? ''
  /* 저장된 기록이 있는 주인가 — 없으면 [작성], 있으면 [수정] */
  const hasWeekData = Object.values(week.cells).some((row) => Object.values(row).some((v) => (v ?? '').trim())) || !!week.special.trim()
  const acc = docAction(state, 'nurse', hasWeekData, week.author)
  /* 찍기 — 조회 모드에서 버튼 한 번이면 수정 모드로 바뀌면서 그 값이 바로 찍힌다 */
  const stamp = (fn: () => void) => {
    if (!acc.canWrite && !acc.canEdit) {
      setFlash(acc.lockReason)
      return
    }
    if (!editing) {
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 찍은 값은 [저장]을 눌러야 반영됩니다.')
    }
    fn()
  }
  /** 글자를 칠 때도 수정 모드로 들어간다 */
  const touch = () => {
    if (!editing) stamp(() => {})
  }
  const patch = (fn: (w: NurseWeek) => void) =>
    update((s) => {
      const cur = s.nurseWeek[key] ?? { cells: {}, special: '', author: '직3' }
      const next: NurseWeek = { ...cur, cells: { ...cur.cells } }
      fn(next)
      s.nurseWeek[key] = next
    })

  const setCell = (date: string, rowKey: string, v: string) =>
    patch((w) => {
      w.cells[date] = { ...(w.cells[date] ?? {}), [rowKey]: v }
    })

  const filledDays = days.filter((d) => Object.values(week.cells[d] ?? {}).some((v) => v && v.trim())).length
  /* 서식 교차점검 — 3-1·3-2·2-1이 이번 주 같은 날 같은 어르신으로 어긋난 곳 */
  const issues = useMemo(() => crossCheckWeek(state, rid, weekStart), [state, rid, weekStart])
  const tubes = state.tubes.filter((t) => t.rid === rid && t.kind === (tab === 'ltube' ? '비위관' : '도뇨관'))

  /* 한 주치 인쇄 — 간호기록 + 투약기록 + 주간 욕창 기록을 한 세트로 */
  const logPage = (ds: string[], ws: string, key?: string) => {
    const w = state.nurseWeek[`${rid}|${ws}`] ?? EMPTY_WEEK
    const cellOf = (d: string, k: string) => w.cells[d]?.[k] ?? ''
    /* 소변·대변은 2-4 배설관찰기록에서 센 횟수로 찍는다 — 3-1 화면과 같은 값이 나가야 한다.
     *  2-4 기록이 없는 날은 예전에 손으로 적어 둔 값을 그대로 쓴다. */
    const autoText = (d: string, k: string, unit?: string) => {
      const t = excretionTally(state, rid, d)
      if (t.slots > 0) return `${k === 'urine' ? t.urine : t.stool}${unit ?? ''}`
      return cellOf(d, k)
    }
    return (
      <PrintPage
        key={key ?? ws}
        title={`(${Number(ws.slice(5, 7))}월) 수급자 건강관리 기록`}
        sub={`${resident.name} · ${resident.grade} · ${fmtKo(ds[0])} ~ ${fmtKo(ds[6])}`}
        wide
        approval="none"
      >
        <table className="w-full border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">수급자명</th>
              <td className="border border-neutral-500 px-1 py-0.5">{resident.name}</td>
              <th className="w-[60px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">생년월일</th>
              <td className="border border-neutral-500 px-1 py-0.5">{resident.birth}</td>
              <th className="w-[56px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">요양등급</th>
              <td className="border border-neutral-500 px-1 py-0.5">{resident.grade}</td>
              <th className="w-[56px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">생활실</th>
              <td className="border border-neutral-500 px-1 py-0.5">{resident.room}</td>
              <th className="w-[48px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">기관</th>
              <td className="border border-neutral-500 px-1 py-0.5">아름다운요양원</td>
            </tr>
          </tbody>
        </table>

        <table className="mt-1 w-full border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[148px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">날짜(요일)</th>
              {ds.map((d) => (
                <th key={d} className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-center font-bold">
                  ({DOW[dowIdx(d)]}) {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
            {NURSE_GROUPS.map((g) => {
              const rows = NURSE_ROWS.filter((r) => r.group === g)
              return (
                <Fragment key={g}>
                  <tr>
                    <td colSpan={8} className="border border-neutral-500 bg-neutral-200 px-1 py-0.5 text-left font-bold">
                      {g}
                    </td>
                  </tr>
                  {rows.map((row) => (
                    <tr key={row.key}>
                      <th className="border border-neutral-500 px-1 py-0.5 text-left font-medium">
                        {row.label}
                        {row.unit ? <span className="ml-0.5 text-[7.5px] text-neutral-500">({row.unit})</span> : null}
                      </th>
                      {ds.map((d) => (
                        <td key={d} className="border border-neutral-500 px-1 py-0.5 text-center">
                          {row.key === 'urine' || row.key === 'stool' ? autoText(d, row.key, row.unit) : cellOf(d, row.key)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              )
            })}
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">날짜별 서명 (작성자)</th>
              {ds.map((d) => (
                <td key={`dsg-${d}`} className="h-[24px] border border-neutral-500 px-1 py-0.5 text-center">
                  <SignerMarks signers={recordSigners(state, 'nurse', `${rid}|day|${d}`)} height={13} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        {/* 주간 특이사항 및 조치사항 — 화면과 같게 박스 하나만(담당자·확인자 서명 줄은 2026-12-09 사용자 지시로 뻐다).
         *  날짜별 서명은 위 표의 「날짜별 서명」 줄에 이미 찍힌다. */}
        <table className="mt-1 w-full border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[148px] border border-neutral-500 px-1 py-0.5 text-left font-bold">주간 특이사항 및 조치사항</th>
              <td className="h-[46px] border border-neutral-500 px-1 py-0.5 align-top leading-snug" colSpan={7}>
                {w.special || ''}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1 text-[8px] text-neutral-500">
          아름다운요양원 간호기록지(수급자 건강관리 기록) 양식 준용 · 투약기록·주간 욕창 기록 포함 · 가상 데이터 · 시제품 출력본
        </div>
      </PrintPage>
    )
  }
  const printLog = () => printDoc(logPage(days, weekStart))
  /* 월 단위 저장·출력 — 그 달의 주별 기록을 한 번에 */
  const printMonth = () => {
    const first = `${weekStart.slice(0, 7)}-01`
    const lastDay = new Date(Number(weekStart.slice(0, 4)), Number(weekStart.slice(5, 7)), 0).getDate()
    const last = `${weekStart.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`
    const weeks: string[] = []
    let cur = startOfWeek(first)
    while (cur <= last) {
      weeks.push(cur)
      cur = addDays(cur, 7)
    }
    printDoc(<>{weeks.map((w) => logPage(weekDates(w), w))}</>)
  }

  return (
    <>
      <PageHead
        no="3-1"
        title="간호급여제공기록"
        sign={tab === 'log'}
        signScope={`${resident.id}|${weekStart}`}
        desc="아름다운요양원 간호기록지(수급자 건강관리 기록)의 항목·순서 그대로 주간으로 기록합니다. 아래 주간 일지의 요일 칸 안 버튼을 누르면 그 자리에서 바로 찍힙니다."
        actions={
          <>
            <Btn onClick={printMonth}>
              <Icon.doc className="h-4 w-4" /> 월간 기록지
            </Btn>
            <Btn onClick={printLog}>
              <Icon.print className="h-4 w-4" /> 주간 기록지
            </Btn>
          </>
        }
      />

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 바로 아래 같은 자리(2026-12-10) */}
      <PeriodBar
        label="주간"
        right={
          <>
            <Badge tone="brand">
              {resident.name} · {resident.grade}
            </Badge>
            {resident.foley ? <Badge tone="blue">유치도뇨</Badge> : null}
            {resident.ltube ? <Badge tone="violet">비위관</Badge> : null}
          </>
        }
      >
        <PeriodNav
          text={`${days[0].replace(/-/g, '.')} ~ ${days[6].replace(/-/g, '.')}`}
          onPrev={() => setWeekStart(addDays(weekStart, -7))}
          onNext={() => setWeekStart(addDays(weekStart, 7))}
          onCurrent={() => setWeekStart(startOfWeek(todayISO()))}
          currentLabel="이번 주"
          isCurrent={weekStart === startOfWeek(todayISO())}
          prevLabel="이전 주"
          nextLabel="다음 주"
          currentTitle="이번 주로 이동"
        />
      </PeriodBar>

      {tab === 'log' ? (
        <>
      <CrossBanner items={issues} scopeLabel={`${resident.name} · 이번 주`} />
        <PositionLinkLine rid={rid} status={positionStatus(state, rid, todayISO(), nowTime())} />
        <DocToolbar
          editing={editing}
          hasData={hasWeekData}
          onEdit={() => {
            if (!acc.canWrite && !acc.canEdit) {
              setFlash(acc.lockReason)
              return
            }
            gate.begin()
          }}
          onSave={() => {
            gate.save()
            setFlash(`${fmtKo(days[0])} ~ ${fmtKo(days[6])} 건강관리 기록을 저장했습니다.`)
          }}
          onCancel={() => gate.cancel()}
          canWrite={acc.canWrite}
          canEdit={acc.canEdit}
          lockReason={acc.lockReason}
          meta={
            <>
              <span>{resident.name} · {resident.grade}</span>
              <span className="num">
                {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
              </span>
            </>
          }
        />
        </>
      ) : null}

      {/* 2026-12-10 사용자 지시 — 1-1 수급자 개인편철 상단 탭처럼 «누를 수 있는 버튼»으로 보이게.
          색은 1-1(진한 초록)과 구분해 인디고로 둔다. */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label="3-1 간호기록지 탭"
          data-nurse-tabs="1"
          className="flex flex-wrap items-stretch gap-1.5 rounded-2xl border border-indigo-200 bg-indigo-100/70 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
        >
          {[
            { k: 'log', no: '3-1', label: '간호일지', hint: '건강관리 기록' },
            { k: 'vital', no: '3-1-2', label: '활력', hint: '혈압·체온' },
            { k: 'ltube', no: '3-1', label: '비위관관리', hint: 'L-tube' },
            { k: 'foley', no: '3-1', label: '도뇨관관리', hint: '유치도뇨' },
            { k: 'extra', no: '3-1-4', label: '체중·구강·응급', hint: '통합' },
          ].map((t) => {
            const on = tab === t.k
            return (
              <button
                key={t.k}
                type="button"
                role="tab"
                aria-selected={on}
                aria-current={on ? 'page' : undefined}
                data-on={on ? '1' : undefined}
                onClick={() => setTab(t.k as typeof tab)}
                title={`${t.label} — ${t.hint}`}
                className={cn(
                  'flex min-h-[46px] shrink-0 flex-col items-start justify-center gap-[2px] rounded-xl border px-2.5 py-1.5 text-left transition',
                  on
                    ? 'border-indigo-800 bg-gradient-to-b from-indigo-600 to-indigo-800 text-white shadow-[0_6px_16px_-6px_rgba(49,46,129,0.75)] ring-2 ring-indigo-300'
                    : 'border-indigo-200 bg-gradient-to-b from-white to-indigo-50 text-ink-800 hover:-translate-y-px hover:border-indigo-400 hover:from-white hover:to-indigo-100 hover:text-indigo-900 hover:shadow-[0_3px_10px_-6px_rgba(49,46,129,0.55)]',
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'num rounded px-1 text-[11px] font-extrabold leading-4 tracking-tight',
                      on ? 'bg-white/25 text-white' : 'bg-indigo-100 text-indigo-800',
                    )}
                  >
                    {t.no}
                  </span>
                  <span className="whitespace-nowrap text-[13px] font-bold">{t.label}</span>
                  {t.k === 'ltube' && resident.ltube ? <span className={cn('text-[10.5px] font-bold', on ? 'text-indigo-100' : 'text-violet-600')}>대상</span> : null}
                  {t.k === 'foley' && resident.foley ? <span className={cn('text-[10.5px] font-bold', on ? 'text-indigo-100' : 'text-accent-600')}>대상</span> : null}
                </span>
                <span className={cn('whitespace-nowrap text-[10.5px] font-semibold leading-tight', on ? 'text-indigo-100' : 'text-ink-600')}>
                  {t.hint}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {tab === 'log' ? (
        <div className="space-y-3">
          <Card>
            <CardHead
              title="수급자 건강관리 기록"
              sub="혈압·체온 등 수치 칸은 칸을 눌러 직접 입력하고, 선택 항목은 칸 안 버튼을 한 번 누르면 그 자리에서 찍힙니다. 옆으로 밀어도 왼쪽 항목명은 고정됩니다."
              icon={<Icon.check />}
              right={
                <div className="flex items-center gap-1.5">
                  <Badge tone="gray">
                    기록 {filledDays}/7일
                  </Badge>
                  <Badge tone="brand">가로 인쇄(A4)</Badge>
                </div>
              }
            />
            <div data-ro={editing ? undefined : '1'} className="freeze-tbl overflow-x-auto">
              <table className="nurse-matrix">
                <thead>
                  <tr>
                    <th className="n-sec tbl-head sticky top-0 border-b border-r border-ink-200" />
                    <th className="n-svc tbl-head sticky top-0 border-b border-r border-ink-200 px-3 py-2 text-left text-[12.5px] font-bold text-ink-800">
                      기록 항목
                    </th>
                    {days.map((date) => {
                      const isToday = date === todayISO()
                      return (
                        <th
                          key={date}
                          className={cn(
                            'n-day sticky top-0 z-20 border-b border-l border-ink-100 px-1 py-1.5 text-center',
                            'tbl-head',
                            /* 2026-12-10 사용자 지시 — 오늘 날짜 열은 모든 주간 표에서 같은 진한 녹색 음영 */
                            isToday && 'bg-brand-100',
                          )}
                        >
                          <div className={cn('text-[13px] font-bold', isToday ? 'text-brand-900' : isWeekend(date) ? 'text-ink-700' : 'text-ink-700')}>
                            {DOW[dowIdx(date)]}
                          </div>
                          <div className={cn('num text-[11.5px]', isToday ? 'text-brand-800' : 'text-ink-600')}>
                            {date.slice(5).replace('-', '.')}
                          </div>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {NURSE_GROUPS.map((g) => {
                    const rows = NURSE_ROWS.filter((r) => r.group === g)
                    return rows.map((row, i) => (
                      <tr key={row.key} className={cn(i === 0 && 'border-t-2 border-ink-200')}>
                        {i === 0 ? (
                          <td
                            rowSpan={rows.length}
                            className={cn(
                              'n-sec border-b border-r border-ink-200 bg-ink-50 px-0 py-1 text-center align-middle',
                              i === 0 && 'border-t-2 border-ink-200',
                            )}
                          >
                            <span className="block text-[11px] font-bold leading-tight text-ink-800">
                              {g.split('').map((ch) => (
                                <span key={ch} className="block">
                                  {ch}
                                </span>
                              ))}
                            </span>
                          </td>
                        ) : null}
                        <td
                          className={cn(
                            'n-svc tbl-side border-b border-r border-ink-200 px-3 py-[5px] text-[13px] font-semibold text-ink-800',
                            i === 0 && 'border-t-2 border-ink-200',
                          )}
                        >
                          {row.label}
                          {row.unit ? <span className="ml-1 text-[11px] text-ink-600">({row.unit})</span> : null}
                          {/* 2026-12-09 — 외상 처치 방법은 소독·연고 도포처럼 둘 이상을 함께 찍을 수 있다 */}
                          {row.key === 'woundCare' ? (
                            <span className="mt-0.5 block text-[10.5px] font-bold leading-tight text-brand-700">(복수 선택)</span>
                          ) : null}
                        </td>
                        {days.map((date) => {
                          const isToday = date === todayISO()
                          return (
                            <td
                              key={date}
                              className={cn(
                                'n-day border-b border-l border-ink-100 align-middle',
                                isWeekend(date) && 'bg-ink-50/40',
                                isToday && 'bg-brand-50/80',
                              )}
                            >
                              {(row.key === 'urine' || row.key === 'stool') ? (
                                /* 2-4 배설관찰기록 자동 연동 — 손 입력 대신 2-4에서 센 횟수를 보여 준다 */
                                <ExcretionLinkCell
                                  tally={excretionTally(state, rid, date)}
                                  kind={row.key}
                                  unit={row.unit}
                                  legacy={cell(date, row.key)}
                                  label={row.label}
                                  onGo={() => go('care-excretion')}
                                />
                              ) : row.kind === 'text' ? (
                                <input
                                  value={cell(date, row.key)}
                                  readOnly={!editing}
                                  onFocus={touch}
                                  onChange={(e) => setCell(date, row.key, e.target.value)}
                                  inputMode={row.unit ? 'decimal' : 'text'}
                                  placeholder={row.placeholder ?? '-'}
                                  aria-label={`${row.label} ${date.slice(5).replace('-', '.')}`}
                                  className="h-[30px] w-full rounded-[6px] border border-ink-200 bg-white px-1 text-center text-[12px] sm:h-[28px] text-ink-800 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none"
                                />
                              ) : (
                                <InlinePick
                                  /* 외상 처치 방법은 소독하면서 연고도 바르는 식으로 둘 이상을 함께 찍는다 —
                                   *  저장 값은 예전 단일 선택과 같은 문자열(「소독, 연고 도포」)이라 기존 기록도 그대로 읽힌다 */
                                  multiple={row.key === 'woundCare'}
                                  ariaLabel={`${row.label}${row.key === 'woundCare' ? ' (여러 개 선택 가능)' : ''} ${date.slice(5).replace('-', '.')}`}
                                  options={optList(row.options ?? [])}
                                  value={cell(date, row.key)}
                                  onPick={(v) => stamp(() => setCell(date, row.key, v))}
                                />
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))
                  })}
                  <tr>
                    <td className="n-sec border-b border-r border-ink-200 bg-ink-50 px-0 py-1 text-center align-middle">
                      <span className="block text-[11px] font-bold leading-tight text-ink-800">
                        서
                        <br />명
                      </span>
                    </td>
                    <td className="n-svc border-b border-r border-ink-100 bg-ink-50/60 px-3 py-[5px] text-[13px] font-semibold text-ink-800">
                      날짜별 서명 (작성자)
                      <span className="ml-1 block text-[11px] font-normal text-ink-600">그날 기록한 간호조무사 · 2인 이상 가능</span>
                    </td>
                    {days.map((date) => {
                      const isToday = date === todayISO()
                      return (
                        <td
                          key={`dsign-${date}`}
                          className={cn(
                            'n-day border-b border-l border-ink-100 px-1 py-1 text-center align-middle',
                            isWeekend(date) && 'bg-ink-50/40',
                            isToday && 'bg-brand-50/80',
                          )}
                        >
                          <RecordSign
                            screen="nurse"
                            docKey="nurse"
                            docNo="3-1"
                            docTitle="간호급여 제공기록"
                            scope={`${rid}|day|${date}`}
                            date={date}
                            snapshot={`간호급여 제공기록 · ${resident.name} · ${date.replace(/-/g, '.')}`}
                            compact
                            multiple
                            label="서명"
                          />
                        </td>
                      )
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>

          {/* 투약기록은 3-2로 분리(사용자 지시) — 3-1에는 간호일지와 주간 욕창 기록만 남긴다 */}
          {/* 주간 특이사항 및 조치사항 — 2026-12-09 사용자 지시로 오른쪽 칸(담당자 서명 선택·서명함·확인자 서명·수급자 상태 요약)을
           *  모두 없애고 특이사항 박스 하나만 전체 폭으로 남겼다. 서명은 위 표의 「날짜별 서명」 줄에서 한다. */}
          <Card>
            <CardHead
              title="주간 특이사항 및 조치사항"
              sub="기록지 하단 칸입니다. 주간 수치·피부·배설·통증 기록을 종합해 문장을 만들 수 있습니다."
              icon={<Icon.doc />}
              right={editing ? <AIBtn label="기록으로 작성" kind="nurse" onClick={() => setAi('special')} size="xs" /> : <Badge tone="gray">조회 전용</Badge>}
            />
            <div className="p-2.5">
              <FormGate editing={editing} className="block">
                <Area
                  value={week.special}
                  onChange={(v) => patch((w) => (w.special = v))}
                  rows={3}
                  placeholder="예) 주간 혈압 118/74~120/76mmHg로 안정, 욕창 없음. 배변 1회/일 양호, 통증 호소 없음."
                />
              </FormGate>
            </div>
          </Card>

          <EditFooterBar
            editing={editing}
            onSave={() => {
              gate.save()
              setFlash(`${fmtKo(days[0])} ~ ${fmtKo(days[6])} 건강관리 기록을 저장했습니다.`)
            }}
            onCancel={() => gate.cancel()}
            summary={<>{resident.name} · 기록 {filledDays}/7일</>}
          />


          <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
            항목·구분·서명란은 아름다운요양원의 간호기록지(수급자 건강관리 기록) 순서를 그대로 따랐고, 기록 대상자는 모두 가상 이름(김영수 등 9명)입니다.
            인쇄는 A4 가로 1장으로 나옵니다.
          </Banner>
        </div>
      ) : tab === 'vital' ? (
        <VitalPage embedded weekStart={weekStart} setWeekStart={setWeekStart} initialTab={vitalTab} />
      ) : tab === 'extra' ? (
        <ExtraTab
          weekStart={weekStart}
          setWeekStart={setWeekStart}
          onGoVital={(t) => {
            setVitalTab(t)
            setTab('vital')
          }}
        />
      ) : (
        <Card>
          <CardHead
            title={tab === 'ltube' ? '비위관관리' : '도뇨관관리'}
            sub={`${resident.name} · ${tubes.length}건`}
            icon={<Icon.doc />}
            right={
              <>
                {tab === 'ltube' && !resident.ltube ? <Badge tone="warn">정보 미등록</Badge> : null}
                {tab === 'foley' && !resident.foley ? <Badge tone="warn">정보 미등록</Badge> : null}
                <Btn
                  size="sm"
                  variant="primary"
                  onClick={() =>
                    setTubeForm({
                      id: `t${Date.now()}`,
                      rid,
                      kind: tab === 'ltube' ? '비위관' : '도뇨관',
                      date: todayISO(),
                      insertedAt: todayISO(),
                      changeDue: '',
                      amount: '',
                      fluid: '',
                      character: '',
                      times: '',
                      training: '',
                      observation: '',
                      author: '직3',
                    })
                  }
                >
                  <Icon.plus className="h-3.5 w-3.5" /> 기록 추가
                </Btn>
              </>
            }
          />
          <div className="p-4">
            {!(tab === 'ltube' ? resident.ltube : resident.foley) ? (
              <div className="mb-3">
                <Banner tone="warn">
                  {resident.name}은(는) {tab === 'ltube' ? '비위관' : '도뇨관'} 대상자로 등록되어 있지 않습니다. 1-1 수급자 정보관리에서 표시하면 이 화면의
                  기록과 3-1 요약에 반영됩니다.
                </Banner>
              </div>
            ) : null}
            {tubes.length ? (
              <div className="space-y-2">
                {tubes.map((t) => (
                  <div key={t.id} className="rounded-xl border border-ink-200 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge tone={t.kind === '비위관' ? 'violet' : 'blue'}>{t.kind}</Badge>
                        <span className="num text-[13.5px] font-semibold text-ink-800">{t.date}</span>
                        <span className="text-[12.5px] text-ink-600">작성 {staffName(state, t.author)}</span>
                      </div>
                      <div className="flex gap-1">
                        <Btn size="xs" onClick={() => setTubeForm(t)}>
                          수정
                        </Btn>
                        <Btn
                          size="xs"
                          variant="danger"
                          onClick={async () => {
                            if (!await askConfirm('이 기록을 삭제할까요?')) return
                            update((d) => {
                              d.tubes = d.tubes.filter((x) => x.id !== t.id)
                            })
                            setFlash('삭제했습니다.')
                          }}
                        >
                          삭제
                        </Btn>
                      </div>
                    </div>
                    <div className="grid gap-2 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
                      <Cell label="삽입일" value={t.insertedAt} />
                      <Cell label="교환 예정" value={t.changeDue} />
                      <Cell label={t.kind === '비위관' ? '잔여량' : '소변량'} value={t.amount ? `${t.amount} ml` : '-'} />
                      <Cell label={t.kind === '비위관' ? '영양액' : '소변 성상'} value={t.kind === '비위관' ? t.fluid : t.character} />
                      <Cell label={t.kind === '비위관' ? '주입 횟수' : '배뇨 횟수'} value={t.times} />
                      <Cell label={t.kind === '비위관' ? '관찰' : '방광 훈련'} value={t.kind === '비위관' ? t.observation : t.training} span2 />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50/40 px-4 py-10 text-center text-[13.5px] text-ink-600">
                등록된 {tab === 'ltube' ? '비위관' : '도뇨관'} 기록이 없습니다.
              </div>
            )}
          </div>
        </Card>
      )}

      <Modal
        open={tubeForm !== null}
        onClose={() => setTubeForm(null)}
        title={`${tubeForm?.kind ?? ''} 기록`}
        sub={`${resident.name} · ${tubeForm?.date ?? ''}`}
        footer={
          <>
            <Btn onClick={() => setTubeForm(null)}>취소</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                if (!tubeForm) return
                update((d) => {
                  const i = d.tubes.findIndex((x) => x.id === tubeForm.id)
                  if (i >= 0) d.tubes[i] = tubeForm
                  else d.tubes.unshift(tubeForm)
                })
                setTubeForm(null)
                setFlash('관리 기록을 저장했습니다.')
              }}
            >
              저장
            </Btn>
          </>
        }
      >
        {tubeForm ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="기록일">
              <Inp type="date" value={tubeForm.date} onChange={(v) => setTubeForm({ ...tubeForm, date: v })} />
            </Field>
            <Field label="삽입일">
              <Inp type="date" value={tubeForm.insertedAt} onChange={(v) => setTubeForm({ ...tubeForm, insertedAt: v })} />
            </Field>
            <Field label="교환 예정일">
              <Inp type="date" value={tubeForm.changeDue} onChange={(v) => setTubeForm({ ...tubeForm, changeDue: v })} />
            </Field>
            <Field label={tubeForm.kind === '비위관' ? '잔여량(ml)' : '소변량(ml)'}>
              <Inp value={tubeForm.amount} onChange={(v) => setTubeForm({ ...tubeForm, amount: v })} />
            </Field>
            <Field label={tubeForm.kind === '비위관' ? '영양액' : '소변 성상'}>
              <Inp
                value={tubeForm.kind === '비위관' ? tubeForm.fluid : tubeForm.character}
                onChange={(v) => setTubeForm(tubeForm.kind === '비위관' ? { ...tubeForm, fluid: v } : { ...tubeForm, character: v })}
              />
            </Field>
            <Field label={tubeForm.kind === '비위관' ? '주입 횟수' : '배뇨 횟수'}>
              <Inp value={tubeForm.times} onChange={(v) => setTubeForm({ ...tubeForm, times: v })} />
            </Field>
            <Field label="관찰 / 훈련" className="sm:col-span-2">
              <Area
                value={tubeForm.kind === '비위관' ? tubeForm.observation : tubeForm.training}
                onChange={(v) => setTubeForm(tubeForm.kind === '비위관' ? { ...tubeForm, observation: v } : { ...tubeForm, training: v })}
                rows={3}
              />
            </Field>
            <Field label="작성자">
              <Sel
                value={tubeForm.author}
                onChange={(v) => setTubeForm({ ...tubeForm, author: v })}
                options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
              />
            </Field>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai === 'special'}
        title="건강관리 기록 기반 특이사항 작성"
        label="기록 종합 생성"
        before={week.special}
        after={nurseWeekSpecial(
          week,
          resident,
          days,
          days.map((d) => {
            const t = excretionTally(state, rid, d)
            return t.slots > 0 ? t.stool : Number((week.cells[d]?.stool ?? '').trim()) || 0
          }),
        )}
        onApply={(v) => {
          patch((w) => (w.special = v))
          setAi(null)
        }}
        onClose={() => setAi(null)}
      />
    </>
  )
}

/* ────────────────────────────────────────────────────────────
 * 3-1 「소변」「대변」 칸 — 2026-12-09 사용자 지시로 손으로 적던 칸을 없애고
 *  2-4 배설관찰기록에서 센 횟수를 그대로 가져와 보여 준다(2-1 화장실이용하기와 같은 흐름).
 *   · 2-4 기록이 있으면(slots>0) 소변·대변 횟수와 「2-4 자동」 배지를 보인다 — 0회도 그대로 보인다.
 *   · 2-4 기록이 없으면 예전에 손으로 적어 둔 값을 「이전 기록」으로, 그것도 없으면 「2-4에 기록」으로 안내한다.
 *   · 칸을 누르면 2-4 배설관찰기록으로 바로 간다.
 * ──────────────────────────────────────────────────────────── */
function ExcretionLinkCell({
  tally,
  kind,
  unit,
  legacy,
  label,
  onGo,
}: {
  tally: ExcretionTally
  kind: 'urine' | 'stool'
  unit?: string
  legacy: string
  label: string
  onGo: () => void
}) {
  const auto = tally.slots > 0
  const old = Number((legacy ?? '').trim())
  const n = auto ? tally[kind] : old > 0 ? old : 0
  const name = kind === 'urine' ? '소변' : '대변'
  return (
    <button
      type="button"
      onClick={onGo}
      aria-label={`${name} ${n}회 — 2-4 배설관찰기록에서 자동으로 가져옵니다. 누르면 2-4로 이동합니다.`}
      title={
        auto
          ? `2-4 배설관찰기록 자동 집계 — 소변 ${tally.urine} · 대변 ${tally.stool} · 교환 ${tally.change}. 누르면 2-4로 이동합니다.`
          : n
            ? '2-4에 기록하기 전에 손으로 적어 둔 값입니다 — 2-4에 기록하면 그 값으로 바뀝니다.'
            : '2-4 배설관찰기록에 이 날짜 기록이 없습니다 — 누르면 2-4로 이동합니다.'
      }
      className="grid w-full justify-items-center gap-[1px] rounded-[6px] px-[1px] py-[2px] transition hover:bg-brand-50/70 active:scale-[.98]"
    >
      <span className="flex items-baseline justify-center gap-[2px] leading-none">
        <b className="num text-[15px] font-extrabold text-ink-900">{n || '–'}</b>
        {n ? <span className="text-[10.5px] font-semibold text-ink-600">{unit ?? '회'}</span> : null}
      </span>
      {auto ? (
        <>
          <span className="num block w-full text-center text-[9.5px] font-semibold leading-none text-ink-700">
            소변{tally.urine}·대변{tally.stool}·교환{tally.change}
          </span>
          <span className="block text-[9px] font-bold leading-none text-brand-700">2-4 자동</span>
        </>
      ) : (
        <span className="text-[10px] leading-none text-ink-500">{n ? '이전 기록' : '2-4에 기록'}</span>
      )}
    </button>
  )
}

/* ────────────────────────────────────────────────────────────
 * 3-1 [체중·구강·응급] 탭 — 예전 3-1-2·3-1-3·3-1-4를 이 화면 안으로 통합
 *  · 체중: 3-1 간호일지의 체중 칸·활력 측정값을 모아 전월 대비 ±5%를 표시(자동 집계)
 *  · 구강: 월 1회 점검 기록(예전 3-1-3 기록 유지) — 여기서 바로 추가
 *  · 응급: 예전 3-1-4 기록을 모아 보여 주고, 입력은 [활력·투약 → 진료·응급]에서 한 번만
 * ──────────────────────────────────────────────────────────── */
function ExtraTab({
  weekStart,
  setWeekStart,
  onGoVital,
}: {
  weekStart: string
  setWeekStart: (v: string) => void
  onGoVital: (t: 'vital' | 'med' | 'visit') => void
}) {
  const { state, rid, update, setFlash, today } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const week = state.nurseWeek[`${rid}|${weekStart}`] ?? EMPTY_WEEK

  /* ── 체중 ── */
  const weekWeights = days.map((d) => ({ d, v: (week.cells[d]?.weight ?? '').trim() })).filter((x) => x.v)
  const prevWeight = Object.entries(state.nurse)
    .filter(([k]) => k.startsWith(`${rid}|`) && k.slice(-10) < weekStart)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .flatMap(([, day]) => (day.vitals ?? []).map((v) => v.weight).filter((w) => !!w))
    .find((w) => !!w)
  const lastWeight = weekWeights.length ? weekWeights[weekWeights.length - 1].v : String(resident.weight || '')
  const pw = Number(prevWeight)
  const lw = Number(lastWeight)
  const diff = pw > 0 && lw > 0 ? ((lw - pw) / pw) * 100 : null
  const weightWarn = diff !== null && Math.abs(diff) >= 5

  /* ── 구강 점검 (월 1회) ── */
  const oral = (state.records['m-3-1-3'] ?? [])
    .filter((r) => r.rid === rid)
    .slice()
    .sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))
  const lastOral = oral[0]?.values.date ?? ''
  const oralMonth = today.slice(0, 7)
  const oralDoneThisMonth = oral.some((r) => (r.values.date ?? '').startsWith(oralMonth))
  const [form, setForm] = useState<{ date: string; denture: string; item: string; action: string } | null>(null)

  const saveOral = () => {
    if (!form) return
    if (!form.date) {
      setFlash('점검일을 적어 주세요.')
      return
    }
    update((d) => {
      d.records['m-3-1-3'] = [
        ...(d.records['m-3-1-3'] ?? []),
        {
          id: `o${Date.now()}`,
          rid,
          values: { ...form, author: state.session?.userId ?? '' },
        },
      ]
    })
    setFlash(`${resident.name} 구강 점검을 기록했습니다 (${form.date}).`)
    setForm(null)
  }

  /* ── 응급 ── */
  const emergencies = (state.records['m-3-1-4'] ?? [])
    .filter((r) => r.rid === rid)
    .slice()
    .sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))

  return (
    <div className="space-y-3">
      <p className="text-[12px] leading-relaxed text-ink-600">
        예전 3-1-2·3-1-3·3-1-4 메뉴를 이 탭 하나로 합쳤습니다 — 체중은 자동 집계, 구강은 여기서 기록, 응급은 [활력·투약 → 진료·응급]에서 적습니다.
      </p>

      {/* 체중 */}
      <Card>
        <CardHead
          title="체중 관리 (3-1-2)"
          sub="3-1 간호일지의 체중 칸과 활력 측정값에서 자동으로 모읍니다. 월 1회 이상 측정하고 전월 대비 ±5% 이상이면 표시합니다."
          icon={<Icon.doc />}
          right={
            <div className="flex items-center gap-1.5">
              {diff !== null ? (
                <Badge tone={weightWarn ? 'danger' : 'brand'}>
                  전월 대비 {diff > 0 ? '+' : ''}{diff.toFixed(1)}%
                </Badge>
              ) : (
                <Badge tone="gray">비교할 지난 체중 없음</Badge>
              )}
              <Btn size="sm" onClick={() => onGoVital('vital')}>
                활력·투약에서 측정
              </Btn>
            </div>
          }
        />
        <div className="grid gap-2 p-4 sm:grid-cols-4">
          <Stat label="최근 체중" value={lastWeight || '—'} unit="kg" tone={weightWarn ? 'warn' : 'brand'} />
          <Stat label="지난 체중" value={prevWeight ? `${prevWeight}` : '—'} unit="kg" />
          <Stat label="이번 주 측정" value={`${weekWeights.length}`} unit="일" />
          <Stat label="1-1 등록 체중" value={`${resident.weight || '—'}`} unit="kg" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-100 px-4 py-2.5">
          <span className="text-[12.5px] font-bold text-ink-800">이번 주</span>
          {days.map((d) => {
            const v = (week.cells[d]?.weight ?? '').trim()
            return (
              <span
                key={d}
                className={cn(
                  'num inline-flex items-center gap-1 rounded-lg border px-2 py-[3px] text-[12px]',
                  v ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-500',
                )}
              >
                <b className="font-bold">{DOW[dowIdx(d)]}</b>
                {v ? `${v}kg` : '—'}
              </span>
            )
          })}
        </div>
        {weightWarn ? (
          <div className="border-t border-danger-100 bg-danger-50/50 px-4 py-2 text-[12.5px] font-semibold text-danger-700">
            전월 대비 {diff! > 0 ? '+' : ''}{diff!.toFixed(1)}% — 5% 이상 변동입니다. 영양·부종·투약을 확인하고 2-1 급여기록에 특이사항으로 남겨 주세요.
          </div>
        ) : null}
      </Card>

      {/* 구강 */}
      <Card>
        <CardHead
          title="구강상태 점검 (3-1-3)"
          sub="월 1회 점검합니다. 점검 결과는 40지표 구강관리 증빙으로도 쓰입니다."
          icon={<Icon.check />}
          right={
            <div className="flex items-center gap-1.5">
              <Badge tone={oralDoneThisMonth ? 'brand' : 'warn'}>
                {oralDoneThisMonth ? '이번 달 완료' : '이번 달 미점검'}
              </Badge>
              <Btn size="sm" variant="primary" onClick={() => setForm({ date: todayISO(), denture: resident.teeth?.includes('틀니') ? '유' : '무', item: '구강건조증', action: '' })}>
                <Icon.plus className="h-3.5 w-3.5" /> 구강 점검 기록
              </Btn>
            </div>
          }
        />
        {oral.length ? (
          <div className="divide-y divide-ink-100">
            {oral.slice(0, 6).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px]">
                <b className="num text-ink-800">{r.values.date}</b>
                <Badge tone={r.values.denture === '유' ? 'violet' : 'gray'}>틀니 {r.values.denture || '—'}</Badge>
                <span className="font-semibold text-ink-700">{r.values.item || '점검'}</span>
                <span className="text-ink-700">{r.values.action || ''}</span>
                <span className="ml-auto text-[12px] text-ink-600">{state.staff.find((x) => x.id === r.values.author)?.name ?? ''}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-4 py-6 text-center text-[13px] text-ink-600">구강 점검 기록이 없습니다. [구강 점검 기록]으로 이번 달 점검을 남겨 주세요.</div>
        )}
        <div className="border-t border-ink-100 bg-ink-50/60 px-4 py-2 text-[12px] text-ink-700">
          최근 점검 {lastOral || '—'} · 대상자 구강상태(1-1) {resident.teeth || '미등록'}
        </div>
      </Card>

      <TierDocsForScreen screen="nurse-oral" headings={false} defaultOpen={false} />

      {/* 응급 */}
      <Card>
        <CardHead
          title="응급상황 기록 (3-1-4)"
          sub="발생·조치·보고 이력은 [활력·투약 → 진료·응급]에서 한 번만 적습니다. 여기서는 이 어르신의 응급 기록만 모아 봅니다."
          icon={<Icon.alert />}
          right={
            <div className="flex items-center gap-1.5">
              <Badge tone={emergencies.length ? 'danger' : 'gray'}>{emergencies.length}건</Badge>
              <Btn size="sm" onClick={() => onGoVital('visit')}>
                진료·응급에서 기록
              </Btn>
            </div>
          }
        />
        {emergencies.length ? (
          <div className="divide-y divide-ink-100">
            {emergencies.slice(0, 5).map((r) => (
              <div key={r.id} className="px-4 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <b className="num text-ink-800">{r.values.date}</b>
                  <Badge tone="danger">응급</Badge>
                  <span className="ml-auto text-[12px] text-ink-600">{state.staff.find((x) => x.id === r.values.author)?.name ?? ''}</span>
                </div>
                <div className="mt-0.5 leading-snug text-ink-700">{r.values.situation || ''}</div>
                {r.values.action ? <div className="text-[12.5px] text-ink-700">조치 {r.values.action}</div> : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="px-4 py-6 text-center text-[13px] text-ink-600">응급상황 기록이 없습니다.</div>
        )}
      </Card>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title="구강상태 점검 기록"
        sub={`${resident.name} · 월 1회 점검 — 점검일·틀니 여부·점검항목·조치사항을 남깁니다.`}
        size="md"
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveOral}>
              저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="점검일" required>
              <Inp value={form.date} onChange={(v) => setForm({ ...form, date: v })} type="date" />
            </Field>
            <Field label="틀니 여부">
              <Pick
                value={form.denture}
                onPick={(v) => setForm({ ...form, denture: v })}
                size="sm"
                options={[
                  { value: '유', label: '유' },
                  { value: '무', label: '무' },
                ]}
              />
            </Field>
            <Field label="점검항목" className="sm:col-span-2">
              <Pick
                value={form.item}
                onPick={(v) => setForm({ ...form, item: v })}
                size="sm"
                options={['구강건조증', '치아상실', '치주질환', '의치성 구내염'].map((v) => ({ value: v, label: v }))}
              />
            </Field>
            <Field label="조치사항" className="sm:col-span-2">
              <Area value={form.action} onChange={(v) => setForm({ ...form, action: v })} rows={3} placeholder="예) 구강 세정 교육, 의치 세척 지도" />
            </Field>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}

function Cell({ label, value, span2 }: { label: string; value: string; span2?: boolean }) {
  return (
    <div className={cn('rounded-lg bg-ink-50/70 px-2.5 py-1.5', span2 && 'sm:col-span-2')}>
      <div className="text-[11.5px] font-semibold text-ink-600">{label}</div>
      <div className="mt-0.5 text-[13px] font-medium text-ink-700">{value || '-'}</div>
    </div>
  )
}
