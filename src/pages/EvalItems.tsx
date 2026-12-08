import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, CardHead, Icon, Stat } from '../components/ui'
import { EVAL_ROWS, menuText } from '../data/catalog'
import { computeEvalStatus, summarize, activeEvalItems, activeEvalSet } from '../lib/evalStatus'
import { EvalBadge, STATUS_LABEL, STATUS_STYLE, STATUS_DOT } from '../components/EvalBadge'
import type { EvalRow, EvalSource } from '../data/catalog'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { fmtKo, todayISO } from '../lib/date'
import { cn } from '../lib/cn'

type Level = '충족' | '미흡' | '부족' | '대상 없음'

const TONE: Record<Level, 'brand' | 'warn' | 'danger' | 'gray'> = {
  충족: 'brand',
  미흡: 'warn',
  부족: 'danger',
  '대상 없음': 'gray',
}

export function EvalItemsPage() {
  const { state, go, printDoc } = useStore()
  const [tab, setTab] = useState<'수급자' | '직원' | '기관운영'>('수급자')
  const [sel, setSel] = useState<EvalRow | null>(null)
  const set = activeEvalSet(state)
  const items = activeEvalItems(state)
  const evalStatus = useMemo(() => computeEvalStatus(state, undefined, items), [state, items])
  const sum = useMemo(() => summarize(evalStatus, items), [evalStatus, items])

  const ready = useMemo<Record<EvalSource, { level: Level; detail: string }>>(() => {
    const residents = state.residents
    const assessDone = residents.filter((r) => {
      const a = state.assessments[r.id]?.[0]
      if (!a) return false
      const sections = Object.keys(a.needs.checks).filter((k) => (a.needs.checks[k] ?? []).length > 0)
      return sections.length >= 8
    }).length
    const planDone = Object.keys(state.plans).length
    const resultDone = Object.values(state.results).filter((r) => r.confirmed).length
    const pressureTargets = residents.filter((r) => {
      const a = state.assessments[r.id]?.[0]
      const score = a ? Object.values(a.pressure).reduce((x, y) => x + y, 0) : 99
      return score <= 18
    }).length
    const nurseDays = Object.keys(state.nurseWeek).length
    const mealDays = Object.values(state.care).filter((c) => c.texts.mealKind).length
    const bathDays = Object.values(state.care).filter((c) => c.marks.bath === '✓').length
    const progLogs = Object.values(state.programLogs).filter((l) => l.done).length
    const insurance = state.staff.filter((s) => s.insurance === '4대보험 가입').length
    const menuCells = Object.values(state.menus).reduce((a, w) => a + w.filter((x) => x.cell.lunch).length, 0)
    const theraRec = Object.keys(state.therapyRecords).length
    const counsel = state.counsel.length

    return {
      needs: { level: assessDone >= 9 ? '충족' : assessDone >= 5 ? '미흡' : '부족', detail: `욕구사정 8영역 이상 작성 ${assessDone}/9명` },
      plan: { level: planDone >= 9 ? '충족' : planDone ? '미흡' : '부족', detail: `계획서 ${planDone}/9명` },
      result: { level: resultDone >= 5 ? '충족' : resultDone ? '미흡' : '부족', detail: `보호자 확인 완료 ${resultDone}건` },
      counsel: { level: counsel >= 6 ? '충족' : counsel ? '미흡' : '부족', detail: `상담일지 ${counsel}건` },
      program: { level: progLogs >= 5 ? '충족' : progLogs ? '미흡' : '부족', detail: `프로그램 일지 ${progLogs}건` },
      programPlan: { level: state.programScheds.length >= 8 ? '충족' : '미흡', detail: `주간 일정 ${state.programScheds.length}종` },
      edu: { level: state.educations.length >= 4 ? '충족' : state.educations.length ? '미흡' : '부족', detail: `교육일지 ${state.educations.length}건` },
      eduHealth: { level: '부족', detail: '건강검진·근골격계 조사표 미등록' },
      insurance: { level: insurance === state.staff.length ? '충족' : '미흡', detail: `4대보험 가입 ${insurance}/${state.staff.length}명` },
      pressure: { level: pressureTargets ? '충족' : '부족', detail: `체위변경 대상 ${pressureTargets}명 · 욕창 기록 연동` },
      tube: { level: state.tubes.length ? '충족' : '부족', detail: `관리 기록 ${state.tubes.length}건` },
      nurse: { level: nurseDays >= 10 ? '충족' : nurseDays ? '미흡' : '부족', detail: `간호일지 ${nurseDays}건` },
      meal: { level: mealDays >= 40 ? '충족' : mealDays ? '미흡' : '부족', detail: `식사량 기록 ${mealDays}칸` },
      bath: { level: bathDays >= 9 ? '충족' : bathDays ? '미흡' : '부족', detail: `목욕 제공 기록 ${bathDays}건` },
      basic: { level: residents.every((r) => r.disease) ? '충족' : '미흡', detail: `수급자 정보 ${residents.length}명 등록` },
      menu: { level: menuCells >= 5 ? '충족' : menuCells ? '미흡' : '부족', detail: `식단 ${menuCells}일 입력` },
      thera: { level: theraRec ? '충족' : '부족', detail: `치료 제공기록 ${theraRec}건` },
      none: { level: '대상 없음', detail: '이 시제품에는 해당 화면이 없습니다' },
    }
  }, [state])

  const list = EVAL_ROWS.filter((r) => r.tab === tab)
  const allLevel = (l: Level) => l === '충족'
  /* 10-11·상단 배지와 같은 계산값을 쓴다(단일 상태 함수) */
  const overall = useMemo(() => ({ ok: sum.done, total: sum.total, pct: sum.pct }), [sum])

  const print = () =>
    printDoc(
      <PrintPage title="평가 사전 준비자료" sub={`아름다운요양원 · 2026년 장기요양기관 평가 대비 · 출력일 ${fmtKo(todayISO())}`}>
        <PrintSection title="준비 현황 요약">
          {sum.total}지표 중 완료 {sum.done}개 ({sum.pct}%) · 부족 {sum.short} · 주의 {sum.warn} · 현장확인 {sum.field} (10-11 평가 서류 계산)
        </PrintSection>
        {(['수급자', '직원', '기관운영'] as const).map((t) => (
          <PrintSection key={t} title={`${t} 영역`}>
            <PrintTable
              head={['번호', '평가항목', '확인내용', '확인기간', '작성메뉴', '출력', '준비']}
              rows={EVAL_ROWS.filter((r) => r.tab === t).map((r) => [
                r.no,
                r.title,
                r.check,
                r.period,
                menuText(r.menuKey, r.menu),
                r.output,
                ready[r.source].level,
              ])}
            />
          </PrintSection>
        ))}
        <PrintSection title="확인 필요">
          <PrintTable
            head={['번호', '평가항목', '사유']}
            rows={EVAL_ROWS.filter((r) => !allLevel(ready[r.source].level)).map((r) => [r.no, r.title, ready[r.source].detail])}
          />
        </PrintSection>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="10-10"
        title="평가항목 및 사전 준비자료 출력"
        desc={`${set.label} ${items.length}지표 준비율은 평가 서류·상단 배지와 같은 계산값입니다. 아래 표는 사전 준비자료(참고)로 평가번호 → 확인내용 → 작성메뉴 → 출력을 정리했습니다.`}
        actions={
          <>
            <Btn onClick={() => go('evalPrep')} className="border-manual-700 bg-manual-700 text-white hover:bg-manual-800">
              <Icon.doc className="h-4 w-4" /> 평가 서류 40지표
            </Btn>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 사전 준비자료 양식 출력
            </Btn>
            <Btn variant="primary" onClick={() => setSel(EVAL_ROWS[0])}>
              지표 상세 보기
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="평가 서류 준비율" value={`${sum.pct}%`} tone={sum.pct >= 70 ? 'brand' : 'warn'} />
        <Stat label="완료" value={sum.done} unit={`/ ${sum.total}`} tone="brand" />
        <Stat label="부족" value={sum.short} unit="지표" tone="danger" />
        <Stat label="주의" value={sum.warn} unit="지표" tone="warn" />
        <Stat label="현장확인" value={`${sum.fieldDone}/${sum.field}`} tone="gray" />
      </div>

      <Card className="mb-3 border-manual-200">
        <div className="flex flex-wrap items-center gap-2 border-b border-manual-200 bg-manual-50/60 px-4 py-2.5">
          <span className="text-[13.5px] font-bold text-manual-800">{items.length}지표 상태 (10-11 평가 서류과 동일 계산)</span>
          <span className="num rounded bg-white px-1.5 py-[1px] text-[11.5px] font-bold text-manual-700 ring-1 ring-manual-200">{sum.done}/{sum.total} · {sum.pct}%</span>
          {(['충족', '진행 중', '주의', '부족', '현장 확인'] as const).map((v) => (
            <span key={v} className="flex items-center gap-1 text-[11.5px] text-ink-700">
              <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[v])} />
              {STATUS_LABEL[v]}
            </span>
          ))}
          <button onClick={() => go('evalPrep')} className="ml-auto rounded-md border border-manual-300 bg-white px-2 py-[3px] text-[12px] font-bold text-manual-700 hover:bg-manual-100">
            평가 서류에서 보기
          </button>
        </div>
        <div className="flex flex-wrap gap-1 bg-manual-50/30 px-4 py-2.5">
          {items.map((i) => {
            const st = evalStatus[i.no]
            return (
              <button
                key={i.no}
                onClick={() => go('evalPrep')}
                title={`${i.no}. ${i.title} — ${STATUS_LABEL[st.verdict]} · ${st.note}`}
                className={cn('num grid h-6 min-w-[26px] place-items-center rounded-md border px-1 text-[11.5px] font-bold transition hover:brightness-[0.97]', STATUS_STYLE[st.verdict])}
              >
                {i.no}
              </button>
            )
          })}
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl bg-ink-100 p-1">
          {(['수급자', '직원', '기관운영'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cn('tab', tab === t && 'tab-active')}>
              {t}
              <span className="ml-1 num text-[11.5px] text-ink-600">{EVAL_ROWS.filter((r) => r.tab === t).length}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-1.5 text-[12.5px] text-ink-600">
          <Badge tone="brand">충족</Badge>
          <Badge tone="warn">미흡</Badge>
          <Badge tone="danger">부족</Badge>
          <Badge tone="gray">대상 없음</Badge>
        </div>
      </div>

      <Card>
        <CardHead title={`${tab} 영역 사전 준비자료`} sub={`${list.length}개 항목 · 참고용`} icon={<Icon.check />} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse">
            <thead>
              <tr className="border-b border-ink-200 text-left text-[12.5px] text-ink-700">
                <th className="w-[58px] px-3 py-2 font-semibold">번호</th>
                <th className="w-[132px] px-2 py-2 font-semibold">평가항목</th>
                <th className="px-2 py-2 font-semibold">확인내용</th>
                <th className="w-[86px] px-2 py-2 font-semibold">확인기간</th>
                <th className="w-[80px] px-2 py-2 font-semibold">작성메뉴</th>
                <th className="w-[136px] px-2 py-2 font-semibold">출력</th>
                <th className="w-[88px] px-2 py-2 font-semibold">준비</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const st = ready[r.source]
                return (
                  <tr key={r.no + r.tab} className="border-b border-ink-100 hover:bg-brand-50/20">
                    <td className="num px-3 py-2 text-[13.5px] font-bold text-ink-700">{r.no}</td>
                    <td className="px-2 py-2 text-[13.5px] font-semibold text-ink-800">{r.title}</td>
                    <td className="px-2 py-2 text-[13px] text-ink-800">{r.check}</td>
                    <td className="px-2 py-2 text-[12.5px] text-ink-700">{r.period}</td>
                    <td className="px-2 py-2">
                      {r.menuKey ? (
                        <button onClick={() => go(r.menuKey!)} className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[12.5px] font-bold text-brand-700 hover:bg-brand-100">
                          {menuText(r.menuKey, r.menu)}
                        </button>
                      ) : (
                        <span className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[12.5px] font-semibold text-ink-600" title="이 시제품에는 없는 화면">
                          {menuText(r.menuKey, r.menu)}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-[12.5px] text-ink-700">{r.output}</td>
                    <td className="px-2 py-2">
                      <button onClick={() => setSel(r)}>
                        <Badge tone={TONE[st.level]}>{st.level}</Badge>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {sel ? (
        <Card className="mt-3">
          <CardHead
            title={`지표 ${sel.no} · ${sel.title}`}
            sub={ready[sel.source].detail}
            icon={<Icon.doc />}
            right={
              <>
                <Badge tone={TONE[ready[sel.source].level]}>{ready[sel.source].level}</Badge>
                {sel.menuKey ? (
                  <Btn size="sm" onClick={() => go(sel.menuKey!)}>
                    {menuText(sel.menuKey, sel.menu)} 열기
                  </Btn>
                ) : null}
                <Btn size="sm" onClick={() => setSel(null)}>
                  닫기
                </Btn>
              </>
            }
          />
          <div className="grid gap-3 p-4 sm:grid-cols-3">
            <div className="rounded-xl border border-ink-100 p-3">
              <div className="text-[12px] font-semibold text-ink-600">확인내용</div>
              <div className="mt-1 text-[13.5px] leading-relaxed text-ink-700">{sel.check}</div>
            </div>
            <div className="rounded-xl border border-ink-100 p-3">
              <div className="text-[12px] font-semibold text-ink-600">확인기간 / 작성메뉴</div>
              <div className="mt-1 text-[13.5px] leading-relaxed text-ink-700">
                {sel.period} · {menuText(sel.menuKey, sel.menu)}
              </div>
            </div>
            <div className="rounded-xl border border-ink-100 p-3">
              <div className="text-[12px] font-semibold text-ink-600">출력 자료</div>
              <div className="mt-1 text-[13.5px] leading-relaxed text-ink-700">{sel.output}</div>
            </div>
          </div>
        </Card>
      ) : null}
    </>
  )
}
