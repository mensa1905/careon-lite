import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { polish } from '../lib/ai'
import { access } from '../lib/permissions'
import { cn } from '../lib/cn'
import { todayISO } from '../lib/date'
import { EVAL_SCHEDULE } from '../data/evalSchedule'
import { TierDocsCard } from '../components/TierDocs'

/* ────────────────────────────────────────────────────────────
 * 5-3 연간 일정계획
 *  · 12개월 중점 계획을 적고, 교육·회의·점검·프로그램·상담 실적을 자동 집계
 *  · 연간 일정계획표를 A4 한 장으로 출력
 * ──────────────────────────────────────────────────────────── */

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1))

function countCheckDays(state: ReturnType<typeof useStore>['state'], screen: string, month: string) {
  const sheet = state.checklists?.[`${screen}|${month}`]
  if (!sheet) return 0
  const days = new Set<string>()
  Object.entries(sheet.cells).forEach(([k, v]) => {
    if (!v) return
    days.add(k.split('|')[1])
  })
  return days.size
}

export function AnnualPlanPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const plan = state.annualPlan ?? { months: {}, goal: '', author: '직2' }
  const [year, setYear] = useState(todayISO().slice(0, 4))
  const [evYear, setEvYear] = useState<'전체' | '2026' | '2027'>('전체')
  /* 5-3 초기 일정 — 저장본에 없으면 캘린더에서 옮긴 원본을 그대로 보여 준다 */
  const events = plan.events?.length ? plan.events : EVAL_SCHEDULE
  const shownEvents = events.filter((e) => evYear === '전체' || e.date.startsWith(evYear))
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(plan)
  const [ai, setAi] = useState(false)
  const [preview, setPreview] = useState<PreviewDoc[] | null>(null)

  const canEdit = access(state, 'm-8-3').canEdit

  const stats = useMemo(() => {
    const out: Record<string, { edu: number; meet: number; check: number; prog: number; counsel: number }> = {}
    MONTHS.forEach((m) => {
      const key = `${year}-${m.padStart(2, '0')}`
      out[m] = {
        edu: state.educations.filter((e) => e.date.startsWith(key)).length,
        meet: state.minutes.filter((e) => e.date.startsWith(key)).length,
        check: countCheckDays(state, 'm-6-2', key) + countCheckDays(state, 'm-6-3', key) + countCheckDays(state, 'm-6-3-1', key),
        prog: Object.entries(state.programLogs).filter(([k, log]) => log.done && k.split('|')[1]?.startsWith(key)).length,
        counsel: state.counsel.filter((c) => c.date.startsWith(key)).length,
      }
    })
    return out
  }, [state, year])

  const total = useMemo(
    () =>
      MONTHS.reduce(
        (a, m) => ({
          edu: a.edu + stats[m].edu,
          meet: a.meet + stats[m].meet,
          check: a.check + stats[m].check,
          prog: a.prog + stats[m].prog,
          counsel: a.counsel + stats[m].counsel,
        }),
        { edu: 0, meet: 0, check: 0, prog: 0, counsel: 0 },
      ),
    [stats],
  )

  const begin = () => {
    setDraft({
      months: { ...plan.months },
      goal: plan.goal,
      author: plan.author,
    })
    setEditing(true)
  }

  const save = () => {
    update((d) => {
      d.annualPlan = { months: { ...draft.months }, goal: draft.goal, author: draft.author }
    })
    setEditing(false)
    setFlash('연간 일정계획을 저장했습니다.')
  }

  const printDocPlan = () =>
    printDoc(
      <PrintPage title={`${year}년 연간 일정계획표`} sub={`${state.orgInfo.name} · 월별 중점 계획과 실적`} seal={['org']} wide>
        <div className="mb-2 rounded border border-neutral-400 px-2 py-1.5 text-[10.5px] leading-relaxed">
          <b>연간 운영 목표</b> {plan.goal || '—'}
        </div>
        <PrintTable
          head={['월', '중점 계획', '교육', '회의', '점검(일)', '프로그램', '상담']}
          widths={['5%', '50%', '8%', '8%', '9%', '10%', '10%']}
          rows={MONTHS.map((m) => [
            `${Number(m)}월`,
            plan.months[m] || '-',
            stats[m].edu,
            stats[m].meet,
            stats[m].check,
            stats[m].prog,
            stats[m].counsel,
          ]).concat([['합계', '', total.edu, total.meet, total.check, total.prog, total.counsel]])}
        />
        <div className="mt-2 text-[10px] leading-relaxed">
          교육·회의·점검·프로그램·상담 수치는 이 시제품에 저장된 기록에서 자동으로 집계한 값입니다. 월별 중점 계획은 5-3에서 직접 적습니다.
        </div>
        <div className="mt-2 text-[11px] font-bold">평가 점검 일정</div>
        <PrintTable
          head={['날짜', '시간', '구분', '일정']}
          widths={['14%', '12%', '14%', '60%']}
          rows={events.map((e) => [e.date, e.start ? `${e.start}~${e.end ?? ''}` : '종일', e.kind, e.title])}
        />
      </PrintPage>,
    )

  const docs = (): PreviewDoc[] => [
    {
      name: `${year}년 연간 일정계획표`,
      hint: '월별 중점 계획과 자동 집계 실적을 한 장에 정리합니다.',
      node: (
        <PrintPage title={`${year}년 연간 일정계획표`} sub={`${state.orgInfo.name} · 월별 중점 계획과 실적`} seal={['org']} wide>
          <div className="mb-2 rounded border border-neutral-400 px-2 py-1.5 text-[10.5px] leading-relaxed">
            <b>연간 운영 목표</b> {plan.goal || '—'}
          </div>
          <PrintTable
            head={['월', '중점 계획', '교육', '회의', '점검(일)', '프로그램', '상담']}
            widths={['5%', '50%', '8%', '8%', '9%', '10%', '10%']}
            rows={MONTHS.map((m) => [`${Number(m)}월`, plan.months[m] || '-', stats[m].edu, stats[m].meet, stats[m].check, stats[m].prog, stats[m].counsel]).concat([
              ['합계', '', total.edu, total.meet, total.check, total.prog, total.counsel] as (string | number)[],
            ])}
          />
        </PrintPage>
      ),
    },
  ]

  return (
    <>
      <PageHead
        no="5-3"
        title="연간 일정계획"
        desc="월별 중점 계획을 세우고, 교육·회의·점검·프로그램·상담 실적을 자동으로 모아 연간 일정계획표로 출력합니다."
        actions={
          <>
            <Btn onClick={printDocPlan}>
              <Icon.print className="h-4 w-4" /> 계획표 인쇄
            </Btn>
            <Btn onClick={() => setPreview(docs())}>
              <Icon.doc className="h-4 w-4" /> 계획표 미리보기
            </Btn>
            {editing ? (
              <>
                <Btn onClick={() => setEditing(false)}>취소</Btn>
                <Btn variant="primary" onClick={save}>
                  <Icon.save className="h-4 w-4" /> 저장
                </Btn>
              </>
            ) : (
              <Btn variant="primary" onClick={begin} disabled={!canEdit} title={!canEdit ? '작성 권한이 없습니다.' : undefined}>
                <Icon.check className="h-4 w-4" /> {plan.goal ? '수정' : '작성'}
              </Btn>
            )}
          </>
        }
      />

      <TierDocsCard
        docKey="annual-plan"
        no="5-3"
        title="연간 사업계획"
        periodLabel={`${year}년`}
        seed={{
          recipient: '아름다운요양원 운영위원회',
          planTitle: `${year}년 사업계획 및 운영계획`,
          planBody: `1. 목표\n${plan.goal || '어르신의 존엄과 안전을 지키는 돌봄을 실천합니다.'}\n\n2. 중점 추진\n${MONTHS.map((m) => `${Number(m)}월: ${plan.months[m] || '—'}`).join('\n')}\n\n3. 운영 원칙\n· 급여 제공 기록의 누락 없는 작성과 보호자 소통\n· 인권·안전 교육과 정기 점검의 정례화\n· 평가 지표에 근거한 자체 점검`,
          reportTitle: `${year}년 사업 운영 결과보고서`,
          reportBody: `1. 개요\n${year}년 사업계획에 따라 월별 중점 계획을 추진하였습니다.\n\n2. 실적 요약\n교육 ${total.edu}회 · 회의 ${total.meet}회 · 점검 ${total.check}일 · 프로그램 ${total.prog}회 · 상담 ${total.counsel}건\n\n3. 평가\n계획 대비 실적을 월별로 확인하고, 미흡한 항목은 다음 계획에 반영합니다.`,
          resultTitle: `${year}년 사업 운영 결과 보고`,
          resultBody: `1. ${year}년 사업 운영 결과를 붙임과 같이 보고합니다.\n2. 주요 실적: 교육 ${total.edu}회, 회의 ${total.meet}회, 점검 ${total.check}일, 프로그램 ${total.prog}회, 상담 ${total.counsel}건\n3. 향후 계획: 평가 결과를 반영하여 다음 연도 사업계획을 수립하겠습니다.\n\n붙임 1. 연간 일정계획표 1부.\n붙임 2. 월별 실적 집계 1부. 끝.`,
        }}
        resultRows={MONTHS.map((m) => [`${Number(m)}월`, `${year}-${m.padStart(2, '0')}`, '전체', `교육 ${stats[m].edu} · 회의 ${stats[m].meet} · 점검 ${stats[m].check} · 프로그램 ${stats[m].prog} · 상담 ${stats[m].counsel}`, '', ''])}
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label={`${year}년 교육`} value={total.edu} unit="건" tone="brand" />
        <Stat label="회의" value={total.meet} unit="회" />
        <Stat label="점검" value={total.check} unit="일" />
        <Stat label="프로그램" value={total.prog} unit="회" tone="blue" />
        <Stat label="상담" value={total.counsel} unit="건" />
      </div>

      <Card className="mb-3">
        <CardHead
          title={`${year}년 연간 운영 목표`}
          sub="월별 계획의 기준"
          icon={<Icon.doc />}
          right={
            <div className="flex items-center gap-1.5">
              <input type="number" value={year} onChange={(e) => setYear(e.target.value.slice(0, 4))} className="w-[86px] rounded-lg border border-ink-200 px-2 py-1 text-[13px]" />
              {editing ? <AIBtn label="AI 다듬기" onClick={() => setAi(true)} /> : <Badge tone={plan.goal ? 'brand' : 'warn'}>{plan.goal ? '작성됨' : '미작성'}</Badge>}
            </div>
          }
        />
        <div className="px-4 py-3">
          {editing ? (
            <Area value={draft.goal} onChange={(v) => setDraft({ ...draft, goal: v })} rows={3} placeholder="예) 기록의 적시성과 개별 급여의 질을 높이고, 안전·인권 중심 운영을 유지한다." />
          ) : (
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-ink-700">{plan.goal || '연간 운영 목표가 아직 없습니다. [작성]을 눌러 적어 주세요.'}</p>
          )}
        </div>
      </Card>

      <Card>
        <CardHead title="월별 중점 계획" sub="실적은 저장된 기록에서 자동 집계" icon={<Icon.grid />} />
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
          {MONTHS.map((m) => {
            const s = stats[m]
            const text = editing ? draft.months[m] ?? '' : plan.months[m] ?? ''
            const has = !!text.trim()
            return (
              <div key={m} className="rounded-xl border border-ink-200 bg-white p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="num text-[13px] font-extrabold text-ink-900">{m}월</span>
                  <div className="flex gap-1">
                    {s.edu ? <Badge tone="brand">교육 {s.edu}</Badge> : null}
                    {s.meet ? <Badge tone="blue">회의 {s.meet}</Badge> : null}
                    {s.check ? <Badge tone="gray">점검 {s.check}</Badge> : null}
                  </div>
                </div>
                {editing ? (
                  <Area value={text} onChange={(v) => setDraft({ ...draft, months: { ...draft.months, [m]: v } })} rows={3} placeholder="이달의 중점 계획" />
                ) : (
                  <p className={has ? 'whitespace-pre-line text-[13px] leading-relaxed text-ink-700' : 'text-[13px] text-ink-500'}>{text || '계획 없음'}</p>
                )}
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11.5px] text-ink-600">
                  <span>프로그램 {s.prog}회</span>
                  <span>· 상담 {s.counsel}건</span>
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      <Card className="mt-3">
        <CardHead
          title="평가 점검 일정(구글 캘린더)"
          sub="2026~2027 월간·분기·반기·연간 지표 점검과 보수교육·안전점검 — 캘린더에서 옮겨 온 초기 일정입니다."
          icon={<Icon.grid />}
          right={
            <div className="flex items-center gap-1">
              {(['전체', '2026', '2027'] as const).map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setEvYear(y)}
                  className={cn(
                    'num rounded-lg border px-2 py-[3px] text-[12px] font-bold transition',
                    evYear === y ? 'border-ink-700 bg-ink-700 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-ink-400',
                  )}
                >
                  {y}
                </button>
              ))}
            </div>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-ink-50">
                <th className="w-[96px] border border-ink-200 px-2 py-1.5 text-left">날짜</th>
                <th className="w-[92px] border border-ink-200 px-2 py-1.5 text-left">시간</th>
                <th className="w-[88px] border border-ink-200 px-2 py-1.5 text-left">구분</th>
                <th className="border border-ink-200 px-2 py-1.5 text-left">일정</th>
              </tr>
            </thead>
            <tbody>
              {shownEvents.map((e) => (
                <tr key={e.id}>
                  <td className="num border border-ink-200 px-2 py-1 whitespace-nowrap">{e.date}</td>
                  <td className="num border border-ink-200 px-2 py-1 whitespace-nowrap text-ink-700">{e.start ? `${e.start}~${e.end ?? ''}` : '종일'}</td>
                  <td className="border border-ink-200 px-2 py-1"><Badge tone={e.kind === '안전점검' ? 'warn' : e.kind === '교육' ? 'violet' : e.kind === '월간 점검' ? 'blue' : 'brand'}>{e.kind}</Badge></td>
                  <td className="border border-ink-200 px-2 py-1">
                    <div className="font-semibold text-ink-800">{e.title}</div>
                    {e.detail ? (
                      <details className="mt-0.5">
                        <summary className="cursor-pointer text-[11.5px] text-ink-600">지표별 확인 내용</summary>
                        <div className="mt-1 whitespace-pre-line rounded bg-ink-50 px-2 py-1 text-[11.5px] leading-relaxed text-ink-800">{e.detail}</div>
                      </details>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-3">
        <Banner tone="gray">
          점검 일수는 일일점검·정기점검·감염병 관리에 값이 찍힌 날짜를 셉니다. 교육은 교육일지, 회의는 회의록, 프로그램은 5-2 일지, 상담은 1-4 상담일지에서 자동으로 모읍니다.
        </Banner>
      </div>

      <AIDialog
        open={ai}
        title="연간 목표 다듬기"
        before={draft.goal}
        after={polish(draft.goal, 'record')}
        onApply={(v) => {
          setDraft({ ...draft, goal: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />

      <DocPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        docs={preview ?? []}
        title="연간 일정계획표 미리보기"
        sub="A4 가로 한 장으로 인쇄하거나 PDF로 저장할 수 있습니다."
      />
    </>
  )
}
