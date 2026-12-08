import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { EvalTabs } from '../components/EvalTabs'
import { Badge, Btn, Card, CardHead, Choice, Icon, Modal, Pick } from '../components/ui'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { BRADEN_ITEMS, COG_ITEMS, FALL_ITEMS } from '../data/catalog'
import { ASSESS_SECTIONS } from '../data/assessCatalog'
import { assessDone, cogLevelOf, fallLevelOf, pressLevelOf, sectionFilled } from './Assess'
import { computeEvalStatus, endOfPeriod } from '../lib/evalStatus'
import { EVAL_SETS } from '../data/evalSets'
import { addDays, fmtKo, todayISO } from '../lib/date'
import { staffName } from '../lib/office'
import { cn } from '../lib/cn'
import type { Assessment, CarePlan, CareResult, Resident } from '../lib/types'

/* ────────────────────────────────────────────────────────────────
 * 1-2 전체 기초평가 현황
 *  · 1-1-4(기초평가 관리·급여제공계획·급여제공결과평가)와 같은 저장본을 그대로 집계한다.
 *    별도 더미나 분리된 state를 두지 않는다 — 여기서 고치면 1-1-4에, 1-1-4에서 저장하면 즉시 여기에 반영된다.
 *  · 케어포 1-2 화면의 표 구성(수급자·기초평가 4항목·계획·결과·변경)과 셀 클릭 동작을 따른다.
 * ──────────────────────────────────────────────────────────────── */

type CellKind = 'fall' | 'pressure' | 'cog' | 'needs' | 'plan' | 'result' | 'program' | 'change' | 'history'

const sumOf = (items: { id: string }[], map: Record<string, number>) => items.reduce((a, i) => a + (map[i.id] ?? 0), 0)
const halfOf = (iso: string) => (iso ? (Number(iso.slice(5, 7)) <= 6 ? 'H1' : 'H2') : '')

interface View {
  r: Resident
  rounds: Assessment[]
  cur?: Assessment
  fall: number
  press: number
  cog: number
  needsDone: number
  plan?: CarePlan
  result?: CareResult
  programCount: number
  changeCount: number
  changeLast?: string
}

export function AssessSummaryPage() {
  const { state, printDoc, focusOn, go, today } = useStore()
  const [year, setYear] = useState(2026)
  const [status, setStatus] = useState('전체')
  const [room, setRoom] = useState('전체')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ rid: string; kind: CellKind } | null>(null)

  /* 10-11 평가 서류과 같은 판정 함수 — 지표 23·24·33의 어르신별 결과를 그대로 쓴다 */
  const ev = useMemo(() => computeEvalStatus(state, todayISO(), EVAL_SETS['노인요양공동생활가정'].items), [state])
  const per23 = ev[23]?.per ?? {}
  const per24 = ev[24]?.per ?? {}
  const per33 = ev[33]?.per ?? {}

  const rooms = useMemo(() => Array.from(new Set(state.residents.map((r) => r.room.split(' ')[0]))), [state.residents])

  const views: View[] = useMemo(() => {
    const list = state.residents.filter((r) => {
      if (status !== '전체' && r.status !== status) return false
      if (room !== '전체' && !r.room.startsWith(room)) return false
      if (q.trim() && !`${r.name} ${r.grade} ${r.room}`.includes(q.trim())) return false
      return true
    })
    const from = addDays(todayISO(), -30)
    return list.map((r) => {
      const rounds = [...(state.assessments[r.id] ?? [])].sort((a, b) => b.year - a.year)
      const cur = rounds.find((a) => a.year === year)
      const plan = state.plans[r.id]
      const result = state.results[r.id]
      const logs = Object.entries(state.programLogs).filter(
        ([k, log]) => log.done && (log.participants ?? []).includes(r.id) && k.split('|')[1] >= from,
      )
      const changes = plan?.changes ?? []
      return {
        r,
        rounds,
        cur,
        fall: cur ? sumOf(FALL_ITEMS, cur.fall) : 0,
        press: cur ? sumOf(BRADEN_ITEMS, cur.pressure) : 0,
        cog: cur ? sumOf(COG_ITEMS, cur.cognition) : 0,
        needsDone: cur ? assessDone(cur.form) : 0,
        plan,
        result,
        programCount: logs.length,
        changeCount: changes.length,
        changeLast: changes.map((c) => c.date).sort().at(-1),
      }
    })
  }, [state, status, room, q, year])

  const counts = useMemo(() => {
    const n = views.length
    const has = (fn: (v: View) => boolean) => views.filter(fn).length
    return {
      n,
      fall: has((v) => !!v.cur && v.fall > 0),
      press: has((v) => !!v.cur && v.press > 0),
      cog: has((v) => !!v.cur && v.cog > 0),
      needs: has((v) => !!per23[v.r.id]),
      plan: has((v) => !!per24[v.r.id]),
      result: has((v) => !!per33[v.r.id]),
      program: has((v) => v.programCount > 0),
      change: has((v) => v.changeCount > 0),
    }
  }, [views, per23, per24, per33])

  const openView = open ? views.find((v) => v.r.id === open.rid) ?? views[0] : undefined

  const moveTo = (rid: string, screen: 'assess' | 'plan' | 'result', section?: string, edit = true) => {
    setOpen(null)
    focusOn({ screen, rid, year, section, edit })
  }

  const print = () => {
    const head = ['연번', '현황', '수급자명(생활실)', '입소일', '낙상', '욕창', '인지', '욕구사정', '계획', '결과평가', '변경']
    const rows = views.map((v, i) => [
      String(i + 1),
      v.r.status,
      `${v.r.name}(${v.r.birth})`,
      v.r.admitDate,
      v.cur ? `${v.fall}점` : '미작성',
      v.cur ? `${v.press}점` : '미작성',
      v.cur ? `${v.cog}점` : '미작성',
      v.cur ? `${v.needsDone}/11` : '미작성',
      per24[v.r.id] ? `${v.plan?.date ?? ''} 작성` : '미작성',
      per33[v.r.id] ? `${v.result?.date ?? ''} 작성` : '미작성',
      v.changeCount ? `${v.changeCount}건` : '—',
    ])
    printDoc(
      <PrintPage title={`${year}년 전체 기초평가 현황`} sub={`아름다운요양원 · ${fmtKo(today)} 기준 · 현원 ${views.length}명`} wide>
        <PrintTable head={head} rows={rows} />
        <p className="mt-2 text-[8px] leading-relaxed text-neutral-600">
          ※ 작성건수/대상자수 — 낙상 {counts.fall}/{counts.n} · 욕창 {counts.press}/{counts.n} · 인지 {counts.cog}/{counts.n} · 욕구사정{' '}
          {counts.needs}/{counts.n} · 계획 {counts.plan}/{counts.n} · 결과평가 {counts.result}/{counts.n}
        </p>
      </PrintPage>,
    )
  }

  return (
    <>
      <EvalTabs />
      <PageHead
        no="1-1-4"
        title="전체 기초평가 현황"
        desc="수급자별 낙상·욕창·인지·욕구사정과 급여제공계획·결과평가 작성 현황을 한 표에서 확인합니다. 칸을 누르면 그 내용이 열리고, [1-1-4에서 수정]으로 바로 이어집니다."
        actions={
          <>
            <Choice options={[2026, 2025].map((y) => ({ value: String(y), label: `${y}년` }))} value={String(year)} onChange={(v) => setYear(Number(v))} size="sm" />
            <Btn onClick={() => go('evalPrep')}>
              <Icon.doc className="h-4 w-4" /> 10-11 평가 서류
            </Btn>
            <Btn variant="primary" onClick={print}>
              <Icon.print className="h-4 w-4" /> 양식 출력
            </Btn>
          </>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
          <Pick
            value={status}
            onPick={setStatus}
            ariaLabel="현황"
            size="sm"
            options={['전체', '입소중', '외출중', '퇴소'].map((v) => ({ value: v, label: v === '전체' ? '현황 전체' : v }))}
          />
          <Pick
            value={room}
            onPick={setRoom}
            ariaLabel="생활실"
            size="sm"
            options={['전체', ...rooms].map((v) => ({ value: v, label: v === '전체' ? '생활실 전체' : v }))}
          />
          <div className="relative">
            <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="이름 조회"
              className="w-[150px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
            />
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Badge tone="gray">대상 {counts.n}명</Badge>
            <Badge tone={counts.fall === counts.n ? 'brand' : 'warn'}>기초평가 {counts.fall}/{counts.n}</Badge>
            <Badge tone={counts.needs === counts.n ? 'brand' : 'warn'}>욕구사정 {counts.needs}/{counts.n}</Badge>
            <Badge tone={counts.plan === counts.n ? 'brand' : 'warn'}>계획 {counts.plan}/{counts.n}</Badge>
            <Badge tone={counts.result === counts.n ? 'brand' : 'warn'}>결과평가 {counts.result}/{counts.n}</Badge>
          </div>
        </div>
      </Card>

      <Card>
        <CardHead
          title={`${year}년 전체 기초평가 현황`}
          sub="칸을 누르면 평가 내용이 열립니다 · 작성한 칸은 연녹색"
          icon={<Icon.grid />}
          right={<Badge tone="gray">{year}년 회차 · {views.length}명</Badge>}
        />
        <div className="hidden overflow-x-auto lg:block">
          <table className="grid-table min-w-[1120px]">
            <thead>
              <tr>
                <th rowSpan={2} className="w-[40px] text-center">연번</th>
                <th rowSpan={2} className="w-[52px] text-center">현황</th>
                <th rowSpan={2} className="w-[110px]">수급자명 (생활실)</th>
                <th rowSpan={2} className="w-[82px]">입소일 (퇴소일)</th>
                <th colSpan={5} className="text-center">기초평가 (연 1회)</th>
                <th rowSpan={2} className="w-[66px] text-center">프로그램 참여 (작성여부)</th>
                <th colSpan={2} className="text-center">급여제공 계획 (연 1회)</th>
                <th colSpan={2} className="text-center">급여제공 결과평가 (반기 1회)</th>
                <th rowSpan={2} className="w-[74px] text-center">급여제공변경, 반영 (필요시)</th>
              </tr>
              <tr>
                <th className="w-[92px] text-center">낙상위험도</th>
                <th className="w-[92px] text-center">욕창위험도</th>
                <th className="w-[92px] text-center">인지기능</th>
                <th className="w-[94px] text-center">욕구사정</th>
                <th className="w-[54px] text-center">이력</th>
                <th className="w-[78px] text-center">상반기</th>
                <th className="w-[78px] text-center">하반기</th>
                <th className="w-[78px] text-center">상반기</th>
                <th className="w-[78px] text-center">하반기</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-manual-50/60">
                <td colSpan={4} className="text-left text-[12px] font-bold text-ink-700">
                  * 작성건수 / 대상자수
                </td>
                <td className="text-center text-[12.5px] font-bold text-ink-700 num">{counts.fall} / {counts.n}</td>
                <td className="text-center text-[12.5px] font-bold text-ink-700 num">{counts.press} / {counts.n}</td>
                <td className="text-center text-[12.5px] font-bold text-ink-700 num">{counts.cog} / {counts.n}</td>
                <td className="text-center text-[12.5px] font-bold text-ink-700 num">{counts.needs} / {counts.n}</td>
                <td className="text-center text-[12px] text-ink-600">—</td>
                <td className="text-center text-[12.5px] font-bold text-ink-700 num">{counts.program} / {counts.n}</td>
                <td colSpan={2} className="text-center text-[12.5px] font-bold text-ink-700 num">
                  {counts.plan} / {counts.n}
                </td>
                <td colSpan={2} className="text-center text-[12.5px] font-bold text-ink-700 num">
                  {counts.result} / {counts.n}
                </td>
                <td className="text-center text-[12.5px] font-bold text-ink-700 num">{counts.change} / {counts.n}</td>
              </tr>
              {views.map((v, i) => {
                const planHalf = v.plan && v.plan.date.slice(0, 4) === String(year) ? halfOf(v.plan.date) : ''
                const resHalf = v.result && v.result.date.slice(0, 4) === String(year) ? halfOf(v.result.from || v.result.date) : ''
                return (
                  <tr key={v.r.id}>
                    <td className="num text-center text-[12.5px] text-ink-700">{i + 1}</td>
                    <td className="text-center text-[12.5px]">
                      <span className={cn('rounded px-1 py-[1px] text-[11.5px] font-bold', v.r.status === '입소중' ? 'bg-brand-50 text-brand-700' : v.r.status === '외출중' ? 'bg-warn-50 text-warn-700' : 'bg-ink-100 text-ink-700')}>
                        {v.r.status}
                      </span>
                    </td>
                    <td className="text-[13px]">
                      <button onClick={() => setOpen({ rid: v.r.id, kind: 'history' })} className="text-left font-bold text-ink-800 hover:text-brand-700" title="평가 이력 보기">
                        {v.r.name}
                      </button>
                      <span className="ml-1 text-[11.5px] text-ink-600">({v.r.birth})</span>
                    </td>
                    <td className="num text-[12.5px] text-ink-800">{v.r.admitDate.replace(/-/g, '.')}</td>

                    <ScoreCell v={v} kind="fall" tone={v.cur ? fallLevelOf(v.fall).tone : 'gray'} label={v.cur ? fallLevelOf(v.fall).label : ''} score={v.fall} onOpen={() => setOpen({ rid: v.r.id, kind: 'fall' })} />
                    <ScoreCell v={v} kind="pressure" tone={v.cur ? pressLevelOf(v.press).tone : 'gray'} label={v.cur ? pressLevelOf(v.press).label : ''} score={v.press} onOpen={() => setOpen({ rid: v.r.id, kind: 'pressure' })} />
                    <ScoreCell v={v} kind="cog" tone={v.cur ? cogLevelOf(v.cog).tone : 'gray'} label={v.cur ? cogLevelOf(v.cog).label : ''} score={v.cog} onOpen={() => setOpen({ rid: v.r.id, kind: 'cog' })} />

                    <td className={cn('text-center align-middle', v.needsDone === 11 && 'bg-brand-50/60')}>
                      <button onClick={() => setOpen({ rid: v.r.id, kind: 'needs' })} className="w-full" title="욕구사정 11영역 보기">
                        {v.cur ? (
                          <>
                            <span className={cn('text-[13px] font-bold', v.needsDone === 11 ? 'text-brand-800' : v.needsDone >= 4 ? 'text-warn-700' : 'text-danger-600')}>
                              {v.needsDone === 11 ? '작성완료' : v.needsDone >= 4 ? '작성중' : '미작성'}
                            </span>
                            <span className="block num text-[11.5px] text-ink-700">({v.needsDone}/11)</span>
                            <span className="block text-[11px] text-ink-600">{v.cur.author} ({v.cur.date.slice(5).replace('-', '.')})</span>
                          </>
                        ) : (
                          <span className="text-[12px] text-ink-500">미작성</span>
                        )}
                      </button>
                    </td>

                    <td className="text-center">
                      <button onClick={() => setOpen({ rid: v.r.id, kind: 'history' })} className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50" title={`${v.rounds.length}회 평가 이력`}>
                        {v.rounds.length}회
                      </button>
                    </td>

                    <td className={cn('text-center', v.programCount > 0 && 'bg-brand-50/60')}>
                      <button onClick={() => setOpen({ rid: v.r.id, kind: 'program' })} className="w-full">
                        {v.programCount ? (
                          <span className="text-[12.5px] font-bold text-ink-700">참여 {v.programCount}회</span>
                        ) : (
                          <span className="text-[12px] text-ink-500">미참여</span>
                        )}
                      </button>
                    </td>

                    <HalfCell v={v} on={planHalf === 'H1'} plan={v.plan} complete={!!per24[v.r.id]} onOpen={() => setOpen({ rid: v.r.id, kind: 'plan' })} />
                    <HalfCell v={v} on={planHalf === 'H2'} plan={v.plan} complete={!!per24[v.r.id]} onOpen={() => setOpen({ rid: v.r.id, kind: 'plan' })} />
                    <ResultHalfCell v={v} on={resHalf === 'H1'} complete={!!per33[v.r.id]} onOpen={() => setOpen({ rid: v.r.id, kind: 'result' })} />
                    <ResultHalfCell v={v} on={resHalf === 'H2'} complete={!!per33[v.r.id]} onOpen={() => setOpen({ rid: v.r.id, kind: 'result' })} />

                    <td className={cn('text-center', v.changeCount > 0 && 'bg-brand-50/60')}>
                      <button onClick={() => setOpen({ rid: v.r.id, kind: 'change' })} className="w-full">
                        {v.changeCount ? (
                          <>
                            <span className="text-[12.5px] font-bold text-ink-700">변경 {v.changeCount}건</span>
                            <span className="block num text-[11px] text-ink-600">{v.changeLast?.slice(5).replace('-', '.')}</span>
                          </>
                        ) : (
                          <span className="text-[12px] text-ink-500">—</span>
                        )}
                      </button>
                    </td>
                  </tr>
                )
              })}
              {!views.length ? (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-[13px] text-ink-600">
                    조건에 맞는 수급자가 없습니다.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {/* 모바일 — 표 대신 수급자별 카드 */}
        <div className="divide-y divide-ink-100 lg:hidden">
          {views.map((v) => {
            const planHalf = v.plan && v.plan.date.slice(0, 4) === String(year) ? halfOf(v.plan.date) : ''
            const resHalf = v.result && v.result.date.slice(0, 4) === String(year) ? halfOf(v.result.from || v.result.date) : ''
            return (
              <div key={v.r.id} className="px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setOpen({ rid: v.r.id, kind: 'history' })} className="text-[13px] font-bold text-ink-900">
                    {v.r.name}
                  </button>
                  <span className="text-[12px] text-ink-600">{v.r.grade} · {v.r.room}</span>
                  <span className="rounded bg-brand-50 px-1 py-[1px] text-[11px] font-bold text-brand-700">{v.r.status}</span>
                  <span className="ml-auto text-[11.5px] text-ink-600">{v.rounds.length}회</span>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {([
                    ['낙상', v.cur ? `${v.fall}점 ${fallLevelOf(v.fall).label}` : '미작성', 'fall' as CellKind, v.cur],
                    ['욕창', v.cur ? `${v.press}점 ${pressLevelOf(v.press).label}` : '미작성', 'pressure' as CellKind, v.cur],
                    ['인지', v.cur ? `${v.cog}점 ${cogLevelOf(v.cog).label}` : '미작성', 'cog' as CellKind, v.cur],
                    ['욕구사정', v.cur ? `${v.needsDone}/11` : '미작성', 'needs' as CellKind, v.cur],
                  ] as [string, string, CellKind, unknown][]).map(([label, value, kind, has]) => (
                    <button
                      key={label}
                      onClick={() => setOpen({ rid: v.r.id, kind })}
                      className={cn('rounded-lg border px-2 py-1 text-left', has ? 'border-brand-200 bg-brand-50/60' : 'border-dashed border-ink-200')}
                    >
                      <span className="block text-[11.5px] font-semibold text-ink-600">{label}</span>
                      <span className={cn('block text-[12.5px] font-bold', has ? 'text-ink-800' : 'text-ink-500')}>{value}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <button
                    onClick={() => setOpen({ rid: v.r.id, kind: 'plan' })}
                    className={cn('flex-1 rounded-lg border px-2 py-1 text-[12px] font-semibold', planHalf && per24[v.r.id] ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-dashed border-ink-200 text-ink-600')}
                  >
                    계획 {planHalf && per24[v.r.id] ? '작성완료' : '미작성'}
                  </button>
                  <button
                    onClick={() => setOpen({ rid: v.r.id, kind: 'result' })}
                    className={cn('flex-1 rounded-lg border px-2 py-1 text-[12px] font-semibold', resHalf && per33[v.r.id] ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-dashed border-ink-200 text-ink-600')}
                  >
                    결과평가 {resHalf && per33[v.r.id] ? '작성완료' : '미작성'}
                  </button>
                </div>
              </div>
            )
          })}
          {!views.length ? <div className="py-8 text-center text-[13px] text-ink-600">조건에 맞는 수급자가 없습니다.</div> : null}
        </div>

        <div className="border-t border-ink-200 bg-ink-50/60 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
          ※ 수급자별로 평가를 추가하거나 이전 평가를 확인하려면{' '}
          <button onClick={() => go('assess')} className="font-bold text-brand-700 underline decoration-brand-300 underline-offset-2">
            1-1-4. 기초평가 관리
          </button>
          를 이용하세요.
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink-100 px-3 py-2 text-[12px] text-ink-600">
          <span className="font-semibold text-ink-700">10-11 평가 서류과 같은 저장본·같은 판정</span>
          <button onClick={() => go('evalPrep')} className="hover:text-brand-700">
            23 통합적사정 <b className="num text-ink-700">{counts.needs}/{counts.n}</b>
          </button>
          <button onClick={() => go('evalPrep')} className="hover:text-brand-700">
            24 급여제공계획 <b className="num text-ink-700">{counts.plan}/{counts.n}</b>
          </button>
          <button onClick={() => go('evalPrep')} className="hover:text-brand-700">
            33 급여제공결과평가 <b className="num text-ink-700">{counts.result}/{counts.n}</b>
          </button>
          <span className="text-ink-500">·</span>
          <span>욕구사정은 4영역 이상이면 지표 충족, 11영역을 모두 쓰면 ‘작성완료’로 표시합니다.</span>
        </div>
      </Card>

      <DetailModal
        open={!!open}
        v={openView}
        kind={open?.kind ?? 'history'}
        year={year}
        endOfHalf={endOfPeriod('half', today)}
        onClose={() => setOpen(null)}
        onMove={moveTo}
        onGo={(screen) => {
          setOpen(null)
          go(screen)
        }}
      />
    </>
  )
}

/* ───────── 표 칸 ───────── */

function ScoreCell({
  v,
  tone,
  label,
  score,
  onOpen,
}: {
  v: View
  kind: CellKind
  tone: 'brand' | 'warn' | 'danger' | 'gray'
  label: string
  score: number
  onOpen: () => void
}) {
  const { state } = useStore()
  const badge = { brand: 'bg-brand-50 text-brand-700', warn: 'bg-warn-50 text-warn-700', danger: 'bg-danger-50 text-danger-700', gray: 'bg-ink-100 text-ink-600' }[tone]
  const a = v.cur
  return (
    <td className={cn('text-center align-middle', a && score > 0 && 'bg-brand-50/60')}>
      <button onClick={onOpen} className="w-full" title={a ? `${label} · ${staffName(state, a.author)} ${a.date}` : '미작성 — 눌러서 작성'}>
        {a && score > 0 ? (
          <>
            <span className="num text-[13.5px] font-bold text-ink-800">{score}점</span>
            <span className={cn('ml-1 rounded px-1 py-[1px] text-[11px] font-bold', badge)}>{label}</span>
            <span className="block num text-[11px] text-ink-600">{staffName(state, a.author)} ({a.date.slice(5).replace('-', '.')})</span>
          </>
        ) : (
          <span className="text-[12px] text-ink-500">미작성</span>
        )}
      </button>
    </td>
  )
}

function HalfCell({ v, on, plan, complete, onOpen }: { v: View; on: boolean; plan?: CarePlan; complete: boolean; onOpen: () => void }) {
  const { state } = useStore()
  const filled = on && complete && !!plan
  return (
    <td className={cn('text-center align-middle', filled && 'bg-brand-50/60')}>
      <button onClick={onOpen} className="w-full" title={filled ? `${staffName(state, plan?.author)} ${plan?.date} · ${plan?.from}~${plan?.to}` : '작성 기록 없음'}>
        {filled ? (
          <>
            <span className="text-[12.5px] font-bold text-brand-800">작성완료</span>
            <span className="block num text-[11px] text-ink-700">
              {plan?.from.slice(2).replace(/-/g, '.')}~{plan?.to.slice(2).replace(/-/g, '.')}
            </span>
            <span className="block text-[11px] text-ink-600">{staffName(state, plan?.author)} ({plan?.date.slice(5).replace('-', '.')})</span>
          </>
        ) : on ? (
          <span className="text-[12px] font-semibold text-danger-500">미작성</span>
        ) : (
          <span className="text-[12px] text-ink-500">—</span>
        )}
      </button>
    </td>
  )
}

function ResultHalfCell({ v, on, complete, onOpen }: { v: View; on: boolean; complete: boolean; onOpen: () => void }) {
  const res = v.result
  const filled = on && complete && !!res
  const judged = res ? res.rows.filter((r) => r.verdict !== '미평가').length : 0
  const doneN = res ? res.rows.filter((r) => r.verdict === '달성').length : 0
  return (
    <td className={cn('text-center align-middle', filled && 'bg-brand-50/60')}>
      <button onClick={onOpen} className="w-full" title={filled ? `${res?.author} ${res?.date} · ${res?.from}~${res?.to}` : '평가 기록 없음'}>
        {filled ? (
          <>
            <span className="text-[12.5px] font-bold text-brand-800">작성완료</span>
            <span className="block num text-[11px] text-ink-700">달성 {doneN}/{judged}</span>
            <span className="block text-[11px] text-ink-600">{res?.author} ({res?.date.slice(5).replace('-', '.')})</span>
          </>
        ) : on ? (
          <span className="text-[12px] font-semibold text-danger-500">미작성</span>
        ) : (
          <span className="text-[12px] text-ink-500">—</span>
        )}
      </button>
    </td>
  )
}

/* ───────── 칸 상세 ───────── */

function DetailModal({
  open,
  v,
  kind,
  year,
  onClose,
  onMove,
  onGo,
}: {
  open: boolean
  v?: View
  kind: CellKind
  year: number
  endOfHalf?: string
  onClose: () => void
  onMove: (rid: string, screen: 'assess' | 'plan' | 'result', section?: string, edit?: boolean) => void
  onGo: (screen: 'assess' | 'plan' | 'result') => void
}) {
  const { state } = useStore()
  if (!v) return null
  const r = v.r
  const a = v.cur

  const title =
    kind === 'fall' ? '낙상위험도 평가'
      : kind === 'pressure' ? '욕창위험도 평가'
        : kind === 'cog' ? '인지기능(CIST) 평가'
          : kind === 'needs' ? '욕구사정 기록지'
            : kind === 'plan' ? '급여제공계획'
              : kind === 'result' ? '급여제공결과평가'
                : kind === 'program' ? '프로그램 참여'
                  : kind === 'change' ? '급여제공 변경·반영'
                    : '기초평가 이력'

  const info = (
    <div className="grid grid-cols-2 gap-0 overflow-hidden rounded-xl border border-ink-200 text-[13px] sm:grid-cols-4 [&>div]:border-b [&>div]:border-r [&>div]:border-ink-100 [&>div]:px-2.5 [&>div]:py-1.5">
      <div><span className="label">수급자명</span><b>{r.name}</b></div>
      <div><span className="label">성별/생년월일</span>{r.gender} / {r.birth}</div>
      <div><span className="label">입소일</span><span className="num">{r.admitDate}</span></div>
      <div><span className="label">생활실</span>{r.room}</div>
      <div><span className="label">작성일</span><span className="num">{a?.date ?? '미작성'}</span></div>
      <div><span className="label">조사사유</span>{a?.reason ?? '—'}</div>
      <div><span className="label">작성자</span>{a?.author ?? '—'}</div>
      <div><span className="label">인정등급</span>{r.grade}</div>
    </div>
  )

  const scaleRows = (
    items: { id: string; label: string; options: { label: string; score: number }[] }[],
    map: Record<string, number> | undefined,
  ) =>
    items.map((i) => [
      i.label,
      i.options?.find((o) => o.score === (map?.[i.id] ?? 0))?.label ?? '—',
      String(map?.[i.id] ?? 0),
    ])

  let body: React.ReactNode = null
  if (kind === 'fall' || kind === 'pressure' || kind === 'cog') {
    const items = kind === 'fall' ? FALL_ITEMS : kind === 'pressure' ? BRADEN_ITEMS : COG_ITEMS
    const map = kind === 'fall' ? a?.fall : kind === 'pressure' ? a?.pressure : a?.cognition
    const total = kind === 'fall' ? v.fall : kind === 'pressure' ? v.press : v.cog
    const level = kind === 'fall' ? fallLevelOf(total) : kind === 'pressure' ? pressLevelOf(total) : cogLevelOf(total)
    body = a ? (
      <>
        {info}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[13px] font-bold text-ink-700">합계</span>
          <span className="num text-[15px] font-extrabold text-ink-900">{total}점</span>
          <Badge tone={level.tone}>{level.label}</Badge>
          <span className="ml-auto text-[12px] text-ink-600">
            {kind === 'fall' ? '허헌식 7항목 · 5점 이상 주의' : kind === 'pressure' ? 'Braden 6항목 · 18점 이하 체위변경' : 'CIST 8항목 · 30점 만점'}
          </span>
        </div>
        <div className="mt-2 overflow-hidden rounded-xl border border-ink-200">
          <table className="grid-table text-[13px]">
            <thead>
              <tr>
                <th>항목</th>
                <th>선택</th>
                <th className="w-[64px] text-center">점수</th>
              </tr>
            </thead>
            <tbody>
              {scaleRows(items, map).map(([label, choice, score]) => (
                <tr key={label}>
                  <td className="font-semibold text-ink-700">{label}</td>
                  <td className="text-ink-800">{choice}</td>
                  <td className="num text-center font-bold">{score}점</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {a.form?.basis?.summary ? (
          <p className="mt-2 whitespace-pre-line rounded-lg bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">{a.form.basis.summary}</p>
        ) : null}
      </>
    ) : (
      <EmptyDoc text="이 회차의 기초평가가 아직 작성되지 않았습니다. [작성]으로 1-1-4에서 바로 작성할 수 있습니다." />
    )
  } else if (kind === 'needs') {
    body = a ? (
      <>
        {info}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[13px] font-bold text-ink-700">작성 영역</span>
          <span className="num text-[15px] font-extrabold text-ink-900">{v.needsDone}/11</span>
          <Badge tone={v.needsDone === 11 ? 'brand' : v.needsDone >= 4 ? 'warn' : 'danger'}>
            {v.needsDone === 11 ? '작성완료' : v.needsDone >= 4 ? '작성중(지표 충족)' : '미작성'}
          </Badge>
        </div>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {ASSESS_SECTIONS.map((s) => {
            const ok = sectionFilled(a.form, s.id)
            return (
              <div key={s.id} className={cn('flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[12.5px]', ok ? 'border-brand-200 bg-brand-50/60 text-ink-700' : 'border-ink-100 text-ink-600')}>
                <span className={cn('num grid h-4 w-4 place-items-center rounded-full text-[10px] font-bold', ok ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600')}>{ok ? '✓' : s.no}</span>
                <span className="min-w-0 flex-1 truncate">{s.label}</span>
              </div>
            )
          })}
        </div>
        {a.form?.basis?.summary ? (
          <p className="mt-2 whitespace-pre-line rounded-lg bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">{a.form.basis.summary}</p>
        ) : null}
      </>
    ) : (
      <EmptyDoc text="이 회차의 욕구사정이 아직 작성되지 않았습니다." />
    )
  } else if (kind === 'plan') {
    const p = v.plan
    body = p ? (
      <>
        {info}
        <div className="mt-3 grid grid-cols-2 gap-0 overflow-hidden rounded-xl border border-ink-200 text-[13px] sm:grid-cols-4 [&>div]:border-b [&>div]:border-r [&>div]:border-ink-100 [&>div]:px-2.5 [&>div]:py-1.5">
          <div><span className="label">적용기간</span><span className="num">{p.from} ~ {p.to}</span></div>
          <div><span className="label">작성일</span><span className="num">{p.date}</span></div>
          <div><span className="label">동의일</span><span className="num">{p.agreeDate || '미동의'}</span></div>
          <div><span className="label">작성자</span>{staffName(state, p.author)}</div>
        </div>
        <div className="mt-3 text-[13px]">
          <div className="label">목표</div>
          <p className="mt-0.5 rounded-lg bg-ink-50 px-3 py-2 leading-relaxed text-ink-700">{p.goal || '—'}</p>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <Badge tone="brand">필요영역 {new Set(p.items.map((i) => i.area)).size}개</Badge>
          <Badge tone="gray">제공항목 {p.items.length}개</Badge>
          {p.agreeDate ? <Badge tone="blue">보호자 동의 완료</Badge> : <Badge tone="warn">보호자 동의 전</Badge>}
          {v.changeCount ? <Badge tone="violet">변경 {v.changeCount}건</Badge> : null}
        </div>
      </>
    ) : (
      <EmptyDoc text="급여제공계획이 아직 없습니다. [작성]으로 1-1-5에서 수립할 수 있습니다." />
    )
  } else if (kind === 'result') {
    const res = v.result
    const judged = res ? res.rows.filter((x) => x.verdict !== '미평가').length : 0
    const doneN = res ? res.rows.filter((x) => x.verdict === '달성').length : 0
    const partN = res ? res.rows.filter((x) => x.verdict === '부분달성').length : 0
    body = res ? (
      <>
        {info}
        <div className="mt-3 grid grid-cols-2 gap-0 overflow-hidden rounded-xl border border-ink-200 text-[13px] sm:grid-cols-4 [&>div]:border-b [&>div]:border-r [&>div]:border-ink-100 [&>div]:px-2.5 [&>div]:py-1.5">
          <div><span className="label">평가 기간</span><span className="num">{res.from} ~ {res.to}</span></div>
          <div><span className="label">평가일</span><span className="num">{res.date}</span></div>
          <div><span className="label">작성자</span>{staffName(state, res.author)}</div>
          <div><span className="label">계획 수립일</span><span className="num">{res.planDate || '—'}</span></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <Badge tone="brand">달성 {doneN}</Badge>
          <Badge tone="warn">부분달성 {partN}</Badge>
          <Badge tone="gray">평가 {judged}/{res.rows.length}</Badge>
          <Badge tone={res.reflected ? 'blue' : 'gray'}>{res.reflected ? `계획 반영 ${res.reflectedDate}` : '계획 반영 전'}</Badge>
        </div>
        {res.opinion ? <p className="mt-2 whitespace-pre-line rounded-lg bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">{res.opinion}</p> : null}
      </>
    ) : (
      <EmptyDoc text="급여제공결과평가가 아직 없습니다. [작성]으로 1-1-6에서 평가할 수 있습니다." />
    )
  } else if (kind === 'program') {
    const logs = Object.entries(state.programLogs)
      .filter(([, l]) => l.done && (l.participants ?? []).includes(v.r.id))
      .map(([key, l]) => {
        const [schedId, date] = key.split('|')
        const sched = state.programScheds.find((x) => x.id === schedId)
        const prog = state.programs.find((p) => p.id === sched?.programId)
        return { date, name: prog?.name ?? '프로그램', lead: prog?.lead ?? '', content: l.content }
      })
      .sort((x, y) => y.date.localeCompare(x.date))
      .slice(0, 8)
    body = logs.length ? (
      <div className="overflow-hidden rounded-xl border border-ink-200">
        <table className="grid-table text-[13px]">
          <thead>
            <tr>
              <th className="w-[92px]">일자</th>
              <th>프로그램</th>
              <th className="w-[80px]">진행자</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.date + l.name}>
                <td className="num">{l.date}</td>
                <td>{l.name}</td>
                <td>{l.lead}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <EmptyDoc text="최근 프로그램 참여 기록이 없습니다. 5-2 프로그램 제공기록에서 남길 수 있습니다." />
    )
  } else if (kind === 'change') {
    const changes = v.plan?.changes ?? []
    body = changes.length ? (
      <div className="overflow-hidden rounded-xl border border-ink-200">
        <table className="grid-table text-[13px]">
          <thead>
            <tr>
              <th className="w-[92px]">변경일</th>
              <th className="w-[92px]">사유</th>
              <th>변경 내용</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((c) => (
              <tr key={c.id}>
                <td className="num">{c.date}</td>
                <td>{c.reason}</td>
                <td>
                  {c.target}: {c.before} → {c.after}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <EmptyDoc text="급여제공 변경 기록이 없습니다. 1-1-5 급여제공계획의 [급여제공 변경]에서 남길 수 있습니다." />
    )
  } else {
    body = v.rounds.length ? (
      <div className="space-y-2">
        {v.rounds.map((x) => {
          const f = sumOf(FALL_ITEMS, x.fall)
          const p = sumOf(BRADEN_ITEMS, x.pressure)
          const c = sumOf(COG_ITEMS, x.cognition)
          const n = assessDone(x.form)
          return (
            <div key={x.year} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 px-3 py-2">
              <span className="num rounded-md bg-ink-100 px-1.5 py-[1px] text-[12px] font-bold text-ink-800">{x.year}년</span>
              <span className="num text-[12.5px] text-ink-700">{x.date}</span>
              <span className="text-[12.5px] text-ink-700">{staffName(state, x.author)} · {x.reason}</span>
              <span className="text-[12.5px] text-ink-700">낙상 {f}점 · 욕창 {p}점 · 인지 {c}점 · 욕구 {n}/11</span>
              <Btn size="sm" className="ml-auto" onClick={() => onMove(v.r.id, 'assess', 'scale')}>
                열기
              </Btn>
            </div>
          )
        })}
        <p className="text-[12px] text-ink-600">새 회차를 작성하려면 1-1-4에서 연도를 고른 뒤 [수정]을 눌러 작성합니다.</p>
      </div>
    ) : (
      <EmptyDoc text="기초평가 기록이 없습니다." />
    )
  }

  const screen: 'assess' | 'plan' | 'result' = kind === 'plan' ? 'plan' : kind === 'result' ? 'result' : 'assess'
  const docNo = kind === 'plan' ? '1-1-5' : kind === 'result' ? '1-1-6' : '1-1-4'
  const section = kind === 'needs' ? 'body' : kind === 'fall' || kind === 'pressure' || kind === 'cog' || kind === 'history' ? 'scale' : undefined
  const hasDoc = kind === 'plan' ? !!v.plan : kind === 'result' ? !!v.result : kind === 'needs' ? !!a : true

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${title} — ${r.name}`}
      sub={`${year}년 · ${r.grade} · ${r.room}`}
      size="lg"
      footer={
        <>
          <Btn onClick={onClose}>창닫기</Btn>
          <Btn
            variant="primary"
            onClick={() => onMove(r.id, screen, section, true)}
          >
            <Icon.doc className="h-4 w-4" /> {`${docNo}에서 ${hasDoc ? '수정' : '작성'}`}
          </Btn>
        </>
      }
    >
      {body}
    </Modal>
  )
}

function EmptyDoc({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-ink-300 px-4 py-8 text-center text-[13px] leading-relaxed text-ink-600">
      <Icon.alert className="mx-auto mb-1 h-5 w-5 text-warn-500" />
      {text}
    </div>
  )
}
