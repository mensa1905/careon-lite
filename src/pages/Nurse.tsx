import { Fragment, useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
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
import {   docAction, roleLabel, rolesTextOf, hasRole } from '../lib/permissions'
import { staffName } from '../lib/office'
import { cn } from '../lib/cn'
import { crossCheckWeek } from '../lib/crossCheck'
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
/** 선택 항목 버튼 — 값은 기존 저장 값 그대로, 끝에 '미기록'만 비우기 버튼으로 붙인다 */
const optList = (options: string[]): InlineOpt[] => [
  ...options.map((o) => ({ value: o, label: NURSE_SHORT[o] ?? o, tone: o === '유' ? ('off' as const) : undefined })),
  { value: '', label: '미기록', tone: 'clear' as const },
]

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
  /* 주간 기록 담당자 서명 — 이 주에 찍은 서명이 우선, 없으면 5-1에 등록된 그 사람 서명 */
  const weekSigns = recordSigners(state, 'nurse', `${rid}|${weekStart}`)
  const weekSign = weekSigns[0]
  const authorSign = weekSign ?? state.signatures['staff:' + week.author]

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
    const wSigns = recordSigners(state, 'nurse', `${rid}|${ws}`)
    const wAuthorSign = wSigns[0] ?? state.signatures['staff:' + w.author]
    const headSigns = recordSigners(state, 'nurse', `${rid}|${ws}`, 'head')
    const headSign = headSigns[0]
    const cellOf = (d: string, k: string) => w.cells[d]?.[k] ?? ''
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
                          {cellOf(d, row.key)}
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

        <table className="mt-1 w-full border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[148px] border border-neutral-500 px-1 py-0.5 text-left font-bold">주간 특이사항 및 조치사항</th>
              <td className="border border-neutral-500 px-1 py-0.5 align-top leading-snug" colSpan={7}>
                {w.special || ''}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 px-1 py-0.5 text-left font-bold">담당자 서명</th>
              <td className="border border-neutral-500 px-1 py-0.5 text-center" colSpan={7}>
                <span className="inline-flex flex-wrap items-center justify-center gap-2">
                  {wAuthorSign ? (
                    <>
                      <SignerMarks signers={wSigns} height={22} showName={false} />
                      {wSigns.length ? null : wAuthorSign.name ? <span className="text-[7.5px] text-neutral-600">{wAuthorSign.name}</span> : null}
                    </>
                  ) : (
                    state.staff.find((x) => x.id === w.author)?.name ?? ''
                  )}
                  {wSigns[0] ? (
                    <span style={{ fontSize: 7.5, color: '#777' }}>{wSigns[0].signedAt.slice(0, 10).replace(/-/g, '.')}</span>
                  ) : null}
                </span>
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 px-1 py-0.5 text-left font-bold">확인자(시설장) 서명</th>
              <td className="border border-neutral-500 px-1 py-0.5 text-center" colSpan={7}>
                <span className="inline-flex items-center gap-2">
                  {headSign ? headSign.name : ''}
                  {headSign ? <img src={headSign.dataUrl} alt="확인자 서명" style={{ height: 22 }} /> : null}
                  {headSign ? (
                    <span style={{ fontSize: 7.5, color: '#777' }}>{headSign.signedAt.slice(0, 10).replace(/-/g, '.')}</span>
                  ) : null}
                </span>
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

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
          {[
            { k: 'log', label: '간호일지', tag: '' },
            { k: 'vital', label: '활력', tag: '2-1-2' },
            { k: 'ltube', label: '비위관관리', tag: '' },
            { k: 'foley', label: '도뇨관관리', tag: '' },
            { k: 'extra', label: '체중·구강·응급', tag: '3-1-2·3·4' },
          ].map((t) => (
            <button key={t.k} onClick={() => setTab(t.k as typeof tab)} className={cn('tab flex items-center gap-1', tab === t.k && 'tab-active')}>
              {t.label}
              {t.tag ? <span className="rounded bg-ink-100 px-1 py-[1px] text-[10px] font-bold text-ink-700">통합</span> : null}
              {t.k === 'ltube' && resident.ltube ? <span className="text-[11px] text-violet-600">대상</span> : null}
              {t.k === 'foley' && resident.foley ? <span className="text-[11px] text-accent-600">대상</span> : null}
            </button>
          ))}
        </div>
        <Badge tone="brand">
          {resident.name} · {resident.grade}
        </Badge>
        {resident.foley ? <Badge tone="blue">유치도뇨</Badge> : null}
        {resident.ltube ? <Badge tone="violet">비위관</Badge> : null}
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => setWeekStart(addDays(weekStart, -7))}
            className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-50"
          >
            <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
          </button>
          <span className="num text-[13px] font-bold text-ink-900">
            {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
          </span>
          <button
            onClick={() => setWeekStart(addDays(weekStart, 7))}
            className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-50"
          >
            <Icon.chevron className="h-3.5 w-3.5" />
          </button>
          <Btn size="sm" onClick={() => setWeekStart(startOfWeek(todayISO()))}>
            이번 주
          </Btn>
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
                            isToday && 'bg-brand-50',
                          )}
                        >
                          <div className={cn('text-[13px] font-bold', isToday ? 'text-brand-700' : isWeekend(date) ? 'text-ink-700' : 'text-ink-700')}>
                            {DOW[dowIdx(date)]}
                          </div>
                          <div className={cn('num text-[11.5px]', isToday ? 'text-brand-600' : 'text-ink-600')}>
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
                        </td>
                        {days.map((date) => {
                          const isToday = date === todayISO()
                          return (
                            <td
                              key={date}
                              className={cn(
                                'n-day border-b border-l border-ink-100 align-top',
                                isWeekend(date) && 'bg-ink-50/40',
                                isToday && 'bg-brand-50/30',
                              )}
                            >
                              {row.kind === 'text' ? (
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
                                  ariaLabel={`${row.label} ${date.slice(5).replace('-', '.')}`}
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
                            isToday && 'bg-brand-50/30',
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
          <Card>
            <CardHead
              title="주간 특이사항 및 조치사항"
              sub="기록지 하단 칸입니다. 주간 수치·피부·배설·통증 기록을 종합해 문장을 만들 수 있습니다."
              icon={<Icon.doc />}
              right={editing ? <AIBtn label="기록으로 작성" kind="nurse" onClick={() => setAi('special')} size="xs" /> : <Badge tone="gray">조회 전용</Badge>}
            />
            <div className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_280px]">
              <FormGate editing={editing} className="block">
                <Area
                  value={week.special}
                  onChange={(v) => patch((w) => (w.special = v))}
                  rows={5}
                  placeholder="예) 주간 혈압 118/74~120/76mmHg로 안정, 욕창 없음. 배변 1회/일 양호, 통증 호소 없음."
                />
              </FormGate>
              <div className="space-y-3">
                <FormGate editing={editing} className="block">
                  <Field label="담당자 서명">
                    <Sel
                      value={week.author}
                      onChange={(v) => patch((w) => (w.author = v))}
                      options={state.staff.filter((s) => ['간호조무사', '시설장', '대표'].some((r) => hasRole(s, r))).map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                    />
                  </Field>
                </FormGate>
                <div className="grid gap-2">
                  <div className="rounded-[10px] border border-ink-200 bg-ink-50/60 px-2.5 py-2.5">
                    <p className="text-[12px] font-bold leading-tight text-ink-700">담당자 서명</p>
                    <p className="mb-2 mt-0.5 text-[11px] leading-snug text-ink-600">5-1에 등록한 서명으로 한 번에 날인되고, 서명 일시·직책·기기가 함께 남습니다.</p>
                    <RecordSign
                      screen="nurse"
                      docKey="nurse"
                      docNo="3-1"
                      docTitle="간호급여 제공기록"
                      scope={rid + '|' + weekStart}
                      snapshot={`간호급여 제공기록 · ${resident.name} · ${fmtKo(days[0])} ~ ${fmtKo(days[6])}`}
                      multiple
                    />
                  </div>
                  <div className="rounded-[10px] border border-ink-200 bg-white px-2.5 py-2.5">
                    <p className="text-[12px] font-bold leading-tight text-ink-700">확인자(시설장) 서명</p>
                    <p className="mb-2 mt-0.5 text-[11px] leading-snug text-ink-600">주간 기록을 확인한 시설장이 서명합니다. 서명 기록은 10-12 전자서명 관리에 함께 남습니다.</p>
                    <RecordSign
                      screen="nurse"
                      docKey="nurse"
                      docNo="3-1"
                      docTitle="간호급여 제공기록(확인)"
                      scope={rid + '|' + weekStart + '|head'}
                      snapshot={`간호급여 제공기록 확인 · ${resident.name} · ${fmtKo(days[0])} ~ ${fmtKo(days[6])}`}
                    />
                  </div>
                </div>
                <Field label="수급자 상태 요약">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="gray">{resident.posture}</Badge>
                    {resident.foley ? <Badge tone="blue">도뇨</Badge> : null}
                    {resident.ltube ? <Badge tone="violet">L-tube</Badge> : null}
                    <Badge tone="warn">욕창 {Object.values(state.assessments[rid]?.[0]?.pressure ?? {}).reduce((a, b) => a + b, 0)}점</Badge>
                  </div>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-ink-700">{resident.disease}</p>
                </Field>
              </div>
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
        after={nurseWeekSpecial(week, resident, days)}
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
