import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { EvalTabs } from '../components/EvalTabs'
import { AIBtn, Area, Badge, Btn, Card, CardHead, CellInp, Choice, Field, Icon, Inp, Stat } from '../components/ui'
import { DocToolbar, Ro, useDocMode } from '../components/DocMode'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { AIDialog } from '../components/AIDialog'
import { RESULT_SERVICE_OPTIONS } from '../data/planCatalog'
import { polish } from '../lib/ai'
import type { CareResult, CareResultRow } from '../lib/types'
import { GuardianSignButton, SigImage } from '../components/Signature'
import { docSnapshot } from '../lib/signDoc'
import {  access, rolesTextOf } from '../lib/permissions'
import { staffName } from '../lib/office'
import { ApprovalRequest } from '../components/ApprovalRequest'
import { cn } from '../lib/cn'
import { InlinePick, type InlineOpt } from '../components/InlinePick'

/* 필요영역 — 저장 값은 법정 급여영역 이름 그대로 두고 버튼 글자만 줄인다 */
const AREA_OPTS: InlineOpt[] = [
  { value: '신체활동지원(1)', label: '신체1', hint: '신체활동지원(1)' },
  { value: '신체활동지원(2)', label: '신체2', hint: '신체활동지원(2)' },
  { value: '인지관리지원, 정서지원', label: '인지·정서', hint: '인지관리지원, 정서지원' },
  { value: '건강관리', label: '건강', hint: '건강관리' },
  { value: '간호처치', label: '간호', hint: '간호처치' },
  { value: '기능회복훈련', label: '기능회복', hint: '기능회복훈련' },
  { value: '응급지원, 생활 및 환경관리', label: '응급·환경', hint: '응급지원, 생활 및 환경관리' },
]

export function blankResult(rid: string): CareResult {
  const y = new Date().getFullYear()
  return {
    rid,
    date: new Date().toISOString().slice(0, 10),
    author: '직7',
    from: `${y}-01-01`,
    to: `${y}-06-30`,
    planDate: '',
    checks: { services: [], needReflected: '', stateChange: '', rewrite: '' },
    rows: [],
    opinion: '',
    reflected: false,
    reflectedDate: '',
    confirmed: false,
  }
}

export function ResultPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { state, rid, update, setFlash, printDoc, go, focus, clearFocus } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const plan = state.plans[rid]
  const found = state.results[rid]
  const source = useMemo(() => ({ ...blankResult(rid), ...(found ?? {}) }), [found, rid])
  const dm = useDocMode<CareResult>(source, saveResult, rid)
  const r = dm.doc
  const editing = dm.editing
  const [ai, setAi] = useState(false)

  /* 1-2 전체 현황에서 넘어온 경우 — 바로 수정 모드로 열어 준다 */
  useEffect(() => {
    if (!focus || focus.screen !== 'result' || focus.rid !== rid) return
    const t = window.setTimeout(() => {
      if (focus.edit && !dm.editing) dm.begin()
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' })
      clearFocus()
    }, 150)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const stats = useMemo(() => {
    const t = r.rows.length
    const d = r.rows.filter((x) => x.verdict === '달성').length
    const p = r.rows.filter((x) => x.verdict === '부분달성').length
    const m = r.rows.filter((x) => x.verdict === '미달성').length
    const u = r.rows.filter((x) => x.verdict === '미평가').length
    const judged = t - u
    return { t, d, p, m, u, rate: judged ? Math.round(((d + p * 0.5) / judged) * 100) : 0 }
  }, [r.rows])

  function saveResult(v: CareResult) {
    update((d) => {
      d.results[rid] = v
    })
    setFlash('급여제공결과평가를 저장했습니다. [급여제공결과평가 반영]으로 계획에 이어 기록할 수 있습니다.')
  }

  const setRow = (i: number, patch: Partial<CareResultRow>) =>
    dm.patch({ rows: r.rows.map((x, j) => (j === i ? { ...x, ...patch } : x)) })

  const loadPlanRows = () => {
    if (!plan) {
      setFlash('급여제공계획이 없습니다. 1-1-5 급여제공계획을 먼저 수립하세요.')
      return
    }
    const rows: CareResultRow[] = plan.items.map((i, idx) => {
      const old = r.rows[idx]
      return {
        key: i.key,
        area: i.area,
        plan: `${i.group}: ${i.need}`,
        result: old?.result ?? '',
        verdict: old?.verdict ?? '미평가',
      }
    })
    dm.patch({
      rows,
      planDate: plan.date,
      from: plan.from,
      to: plan.to,
      author: r.author || plan.author,
      checks: { ...r.checks, services: r.checks.services.length ? r.checks.services : RESULT_SERVICE_OPTIONS.slice(0, 2) },
    })
    setFlash(`계획서 제공내역 ${rows.length}건을 평가 항목으로 불러왔습니다.`)
  }

  const reflect = () => {
    if (!plan) {
      setFlash('반영할 급여제공계획이 없습니다.')
      return
    }
    const notDone = r.rows.filter((x) => x.verdict === '부분달성' || x.verdict === '미달성')
    update((d) => {
      const p = d.plans[rid]
      if (p) {
        const target = notDone.map((x) => `${x.area} · ${x.plan}`).join(' / ')
        p.changeReason = r.checks.rewrite === '30일 이내 재작성' ? '급여제공 결과평가' : p.changeReason || '급여제공 결과평가'
        p.changes = [
          ...(p.changes ?? []),
          {
            id: `c${Date.now()}`,
            date: r.date,
            reason: '급여제공 결과평가',
            target: target || '전체 계획 유지',
            before: r.planDate ? `계획 ${r.planDate}` : '기존 계획',
            after: `${r.checks.stateChange || '기능유지'} · ${r.checks.rewrite || '필요없음 (급여계획 유지)'}`,
            author: r.author,
          },
        ]
        p.note = [p.note, `${r.date} 결과평가 반영: ${r.checks.rewrite || '계획 유지'}${notDone.length ? ` / 미달성 ${notDone.length}건(다음 계획에 반영)` : ''}`]
          .filter(Boolean)
          .join('\n')
      }
      d.results[rid] = { ...r, reflected: true, reflectedDate: r.date }
    })
    setFlash('결과평가를 급여제공계획에 반영했습니다. 계획의 ‘급여제공 변경’ 탭에서 확인할 수 있습니다.')
  }

  const printForm = () =>
    printDoc(
      <PrintPage
        title="장기요양급여 제공결과 평가서"
        sub={`${resident.name} (${resident.birth} / ${resident.gender}) · ${resident.grade} · 평가일 ${r.date} · 작성자 ${staffName(state, r.author)}`}
        wide
      >
        <PrintSection title="기관·수급자 정보">
          <PrintTable
            head={['장기요양기관', '기관기호', '급여종류', '수급자', '등급', '평가기간', '계획 수립일']}
            rows={[['아름다운요양원', '00000000000', '노인요양공동생활가정', resident.name, resident.grade, `${r.from} ~ ${r.to}`, r.planDate || '—']]}
          />
        </PrintSection>
        {plan ? (
          <PrintSection title="평가대상 급여제공계획">
            <p>
              <b>목표:</b> {plan.goal || '—'}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap">
              <b>종합의견:</b> {plan.opinion || '—'}
            </p>
          </PrintSection>
        ) : null}
        <PrintSection title="항목별 급여제공 결과평가">
          <PrintTable
            head={['필요영역', '계획(급여항목·필요내용)', '제공 결과', '판정']}
            widths={['16%', '30%', '42%', '12%']}
            rows={r.rows.length ? r.rows.map((x) => [x.area, x.plan, x.result || '—', x.verdict === '미평가' ? '미평가' : x.verdict]) : [['—', '평가 항목 없음', '—', '—']]}
          />
        </PrintSection>
        <PrintSection title="급여제공결과평가 체크사항">
          <PrintTable
            head={['구분', '평가']}
            widths={['52%', '48%']}
            rows={[
              ['1. 수급자의 기능상태에 맞는 급여제공계획으로 진행된 급여 서비스', r.checks.services.join(', ') || '—'],
              ['2. 수급자의 욕구나 보호자의 욕구 반영 여부', r.checks.needReflected || '—'],
              ['3. 급여제공계획 이후 어르신의 상태 변화 여부', r.checks.stateChange || '—'],
              ['4. 평가결과에 따른 급여제공계획서 재작성 필요 여부', r.checks.rewrite || '—'],
            ]}
          />
        </PrintSection>
        <PrintSection title="총평">
          <p className="whitespace-pre-wrap">{r.opinion || '—'}</p>
        </PrintSection>
        <div className="mt-3 flex items-end justify-between border-t border-black pt-2 text-[11px]">
          <span className="inline-flex items-center gap-1">
            작성자 : {staffName(state, r.author)}
            {state.signatures[`staff:${r.author}`] ? <img src={state.signatures[`staff:${r.author}`].dataUrl} alt="작성자 서명" style={{ height: 26 }} /> : '(인)'}
          </span>
          <span>총괄확인자 : {plan?.supervisor ? staffName(state, plan.supervisor) : '—'} (인)</span>
        </div>
        {state.signatures[`guardian:${rid}:result`] ? (
          <div className="mt-1 flex items-center justify-end gap-2 text-[10px]">
            <span>보호자 확인 서명</span>
            <img src={state.signatures[`guardian:${rid}:result`].dataUrl} alt="보호자 서명" style={{ height: 36 }} />
            <span className="text-neutral-500">
              {state.signatures[`guardian:${rid}:result`].signerName}({state.signatures[`guardian:${rid}:result`].relation}) ·{' '}
              {state.signatures[`guardian:${rid}:result`].signedAt.replace('T', ' ').slice(0, 19)}
            </span>
          </div>
        ) : null}
      </PrintPage>,
    )

  return (
    <>
      {embedded ? null : <EvalTabs />}
      {embedded ? null : (
        <PageHead
          no="1-1-6"
          title="급여제공결과평가"
          desc="반기 1회, 계획 대비 제공 결과를 항목별로 평가하고 체크사항·총평을 남긴 뒤 급여제공계획에 반영합니다."
          actions={
            <>
              <Btn onClick={() => go('plan')}>
                <Icon.doc className="h-4 w-4" /> 계획서 보기
              </Btn>
              <Badge tone={r.rows.length ? 'brand' : 'warn'}>평가항목 {r.rows.length}건</Badge>
            </>
          }
        />
      )}

      <DocToolbar
        editing={editing}
        hasData={Boolean(found)}
        onEdit={dm.begin}
        onSave={dm.commit}
        onCancel={dm.cancel}
        onPrint={printForm}
        editable={found ? access(state, 'result', r.author).canEdit : access(state, 'result').canWrite}
        lockReason={`본인 작성 문서만 수정할 수 있습니다 — 작성자 ${staffName(state, r.author)} (현재 ${access(state, 'result').me?.name}).`}
        meta={
          <>
            <span>
              평가일 <b className="num text-ink-700">{r.date}</b>
            </span>
            <span>
              작성자 <b className="text-ink-700">{staffName(state, r.author)}</b>
            </span>
            {r.reflected ? <Badge tone="brand">계획 반영됨 {r.reflectedDate}</Badge> : null}
          </>
        }
        extra={
          editing ? (
            <>
              <Btn size="sm" onClick={loadPlanRows} variant="ai">
                <Icon.history className="h-3.5 w-3.5" /> 계획 불러오기
              </Btn>
              <Btn size="sm" onClick={reflect}>
                계획에 반영
              </Btn>
            </>
          ) : (
            <ApprovalRequest
              docKey={`result-${rid}-${r.date}`}
              screen="result"
              kind="결과 보고 기안문"
              no="1-1-6"
              title={`${resident.name} 급여제공 결과평가`}
              summary={`${resident.grade} · ${r.from} ~ ${r.to} · 평가 ${r.rows.length}건`}
              rid={rid}
              disabled={!r.rows.length}
              lockReason="평가항목을 먼저 작성한 뒤 결재에 올릴 수 있습니다."
            />
          )
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="달성" value={stats.d} unit="건" tone="brand" />
        <Stat label="부분달성" value={stats.p} unit="건" tone="warn" />
        <Stat label="미달성" value={stats.m} unit="건" tone="danger" />
        <Stat label="달성률" value={stats.u === stats.t && stats.t > 0 ? '—' : `${stats.rate}%`} unit={stats.u ? `미평가 ${stats.u}건` : undefined} tone={stats.rate >= 80 ? 'brand' : 'warn'} />
      </div>

      {/* 평가 표가 7~8열이라 오른쪽 체크리스트를 옆에 두면 표가 잘린다 — 체크리스트는 아래로 내린다 */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div className="space-y-2">
          <Card>
            <CardHead
              title="평가 정보"
              sub={plan ? `계획 수립일 ${plan.date} · ${plan.items.length}개 제공내역` : '계획서 미수립'}
              icon={<Icon.user />}
            />
            <div className="grid grid-cols-2 gap-0 border-t border-ink-200 sm:grid-cols-2 lg:grid-cols-4 [&>div]:border-b [&>div]:border-r [&>div]:border-ink-200 [&>div]:px-2 [&>div]:py-1.5 [&>div]:last:border-r-0">
              <Field label="작성일(평가일)" required>
                {editing ? <Inp type="date" value={r.date} onChange={(v) => dm.patch({ date: v })} /> : <Ro value={r.date} />}
              </Field>
              <Field label="작성자명" required>
                {editing ? (
                  <Choice options={state.staff.map((s) => ({ value: s.id, label: s.name }))} value={r.author} onChange={(v) => dm.patch({ author: v })} size="sm" />
                ) : (
                  <Ro value={`${staffName(state, r.author)} (${rolesTextOf(state.staff.find((s) => s.id === r.author))})`} />
                )}
              </Field>
              <Field label="평가기간 시작">
                {editing ? <Inp type="date" value={r.from} onChange={(v) => dm.patch({ from: v })} /> : <Ro value={r.from} />}
              </Field>
              <Field label="평가기간 종료">
                {editing ? <Inp type="date" value={r.to} onChange={(v) => dm.patch({ to: v })} /> : <Ro value={r.to} />}
              </Field>
            </div>
          </Card>

          <Card>
            <CardHead
              title="장기요양 급여제공계획"
              sub="계획서에서 불러온 항목별 제공 결과 평가"
              icon={<Icon.check />}
              right={
                <>
                  {editing ? (
                    <Btn size="sm" onClick={loadPlanRows}>
                      <Icon.history className="h-3.5 w-3.5" /> 계획 다시 불러오기
                    </Btn>
                  ) : null}
                  <Btn size="sm" onClick={() => go('plan')}>
                    계획서 열기
                  </Btn>
                </>
              }
            />
            {r.rows.length ? (
              <div className="overflow-x-auto p-3">
                <table className="grid-table min-w-[860px]">
                  <thead>
                    <tr className="border-b border-ink-200 text-left text-[12px] text-ink-700">
                      <th className="w-[150px] px-2 py-2 font-semibold">필요영역</th>
                      <th className="w-[210px] px-2 py-2 font-semibold">계획(급여항목·필요내용)</th>
                      <th className="px-2 py-2 font-semibold">제공 결과</th>
                      <th className="w-[178px] px-2 py-2 font-semibold">판정</th>
                      {editing ? <th className="w-[36px]" /> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {r.rows.map((row, i) => (
                      <tr key={row.key} className="border-b border-ink-100 align-top">
                        <td className="px-1.5 py-1">
                          {editing ? (
                            <InlinePick ariaLabel="필요영역" className="w-full" options={AREA_OPTS} value={row.area} onPick={(v) => setRow(i, { area: v })} />
                          ) : (
                            <span className="text-[13px] font-semibold text-ink-800">{row.area}</span>
                          )}
                        </td>
                        <td className="px-1.5 py-1">
                          {editing ? <CellInp value={row.plan} onChange={(v) => setRow(i, { plan: v })} /> : <span className="text-[13px] text-ink-700">{row.plan || '—'}</span>}
                        </td>
                        <td className="px-1.5 py-1">
                          {editing ? (
                            <CellInp value={row.result} onChange={(v) => setRow(i, { result: v })} placeholder="실제 제공 결과·상태 변화" />
                          ) : (
                            <span className="text-[13px] leading-relaxed text-ink-700">{row.result || '—'}</span>
                          )}
                        </td>
                        <td className="px-1.5 py-1">
                          {editing ? (
                            <Choice
                              options={[
                                { value: '달성', label: '달성' },
                                { value: '부분달성', label: '부분' },
                                { value: '미달성', label: '미달' },
                                { value: '미평가', label: '미평가' },
                              ]}
                              value={row.verdict}
                              onChange={(v) => setRow(i, { verdict: v as CareResultRow['verdict'] })}
                              size="sm"
                            />
                          ) : (
                            <Badge tone={row.verdict === '달성' ? 'brand' : row.verdict === '부분달성' ? 'warn' : row.verdict === '미달성' ? 'danger' : 'gray'}>
                              {row.verdict === '미평가' ? '미평가' : row.verdict}
                            </Badge>
                          )}
                        </td>
                        {editing ? (
                          <td className="px-1 py-1">
                            <button onClick={() => dm.patch({ rows: r.rows.filter((_, j) => j !== i) })} className="rounded p-1 text-ink-500 hover:bg-danger-50 hover:text-danger-600">
                              <Icon.close className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-4">
                <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50/50 px-4 py-5 text-center">
                  <p className="text-[13.5px] font-semibold text-ink-800">평가 항목이 없습니다.</p>
                  <p className="mt-1 text-[12.5px] text-ink-600">
                    {editing ? '‘계획 불러오기’를 누르면 급여제공계획의 제공내역이 평가 항목으로 채워집니다.' : '[수정]을 누르면 계획서의 제공내역을 불러올 수 있습니다.'}
                  </p>
                  {editing ? (
                    <Btn className="mt-3" size="sm" onClick={loadPlanRows} variant="primary">
                      <Icon.history className="h-3.5 w-3.5" /> 계획 불러오기
                    </Btn>
                  ) : null}
                </div>
              </div>
            )}
          </Card>

          <Card>
            <CardHead title="급여제공결과평가 체크사항" sub="케어포 결과평가 체크 4문항" icon={<Icon.alert />} />
            <div className="space-y-3 p-4">
              <div>
                <div className="mb-1.5 text-[13px] font-semibold text-ink-800">1. 수급자의 기능상태에 맞는 급여제공계획으로 진행된 급여 서비스 선택</div>
                {editing ? (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => dm.patch({ checks: { ...r.checks, services: r.checks.services.length === RESULT_SERVICE_OPTIONS.length ? [] : [...RESULT_SERVICE_OPTIONS] } })}
                      className="rounded-lg border border-ink-200 bg-ink-50 px-2 py-1 text-[12.5px] font-semibold text-ink-800"
                    >
                      전체선택
                    </button>
                    {RESULT_SERVICE_OPTIONS.map((o) => {
                      const on = r.checks.services.includes(o)
                      return (
                        <button
                          key={o}
                          onClick={() =>
                            dm.patch({
                              checks: { ...r.checks, services: on ? r.checks.services.filter((x) => x !== o) : [...r.checks.services, o] },
                            })
                          }
                          className={cn(
                            'rounded-lg border px-2 py-1 text-[12.5px] font-semibold transition',
                            on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:text-ink-800',
                          )}
                        >
                          {o}
                        </button>
                      )
                    })}
                  </div>
                ) : r.checks.services.length ? (
                  <div className="flex flex-wrap gap-1">
                    {r.checks.services.map((s) => (
                      <Badge key={s} tone="brand">{s}</Badge>
                    ))}
                  </div>
                ) : (
                  <Ro value="" />
                )}
              </div>
              {[
                { id: 'needReflected' as const, no: 2, label: '2. 수급자의 욕구나 보호자의 욕구가 반영되었는지 여부', opts: ['반영', '미반영'] },
                { id: 'stateChange' as const, no: 3, label: '3. 급여제공계획 이후 어르신의 상태 변화 여부', opts: ['상태변화', '기능유지'] },
                { id: 'rewrite' as const, no: 4, label: '4. 평가결과에 따라 급여제공계획서 재작성 필요 여부', opts: ['30일 이내 재작성', '필요없음 (급여계획 유지)'] },
              ].map((q) => (
                <div key={q.id}>
                  <div className="mb-1.5 text-[13px] font-semibold text-ink-800">{q.label}</div>
                  {editing ? (
                    <RadiosRow options={q.opts} value={r.checks[q.id]} onChange={(v) => dm.patch({ checks: { ...r.checks, [q.id]: v } })} />
                  ) : (
                    <Ro value={r.checks[q.id]} />
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHead title="총평" sub="상태변화가 없을 경우 동일하다는 판단근거를 작성" icon={<Icon.doc />} right={editing ? <AIBtn label="AI 다듬기" onClick={() => setAi(true)} /> : null} />
            <div className="p-4">
              {editing ? (
                <Area
                  value={r.opinion}
                  onChange={(v) => dm.patch({ opinion: v })}
                  rows={6}
                  placeholder={'현재 제공 중인 신체활동, 정서지원, 건강관리, 기능회복훈련 급여는 어르신의 상태에 알맞게 제공되고 있으며, 전반적인 기능 또한 안정적으로 유지되고 있습니다. 따라서 급여제공계획서를 새로 작성할 필요는 없으며, 기존 계획을 토대로 돌봄을 지속할 예정입니다.'}
                />
              ) : (
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-800">
                  {r.opinion.trim() || <span className="text-ink-500">총평 미작성 — [수정]에서 작성할 수 있습니다.</span>}
                </p>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-2">
          <Card>
            <CardHead title="계획 반영" icon={<Icon.history />} />
            <div className="space-y-2 p-4 text-[12.5px] leading-relaxed text-ink-700">
              <div className="flex items-center justify-between">
                <span>반영 여부</span>
                {r.reflected ? <Badge tone="brand">반영 완료 {r.reflectedDate}</Badge> : <Badge tone="warn">미반영</Badge>}
              </div>
              <div className="flex items-center justify-between">
                <span>재작성 필요</span>
                <span className="font-semibold text-ink-700">{r.checks.rewrite || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>상태 변화</span>
                <span className="font-semibold text-ink-700">{r.checks.stateChange || '—'}</span>
              </div>
              <Btn className="w-full" onClick={reflect} disabled={!plan}>
                급여제공결과평가 반영
              </Btn>
              <p>미달성 항목과 재작성 필요 여부가 계획의 ‘급여제공 변경’에 기록됩니다.</p>
            </div>
          </Card>

          <Card>
            <CardHead title="미달성 항목" icon={<Icon.alert />} />
            <div className="space-y-1.5 p-4 text-[12.5px] leading-relaxed text-ink-700">
              {r.rows.filter((x) => x.verdict === '부분달성' || x.verdict === '미달성').length ? (
                r.rows
                  .filter((x) => x.verdict === '부분달성' || x.verdict === '미달성')
                  .map((x) => (
                    <div key={x.key} className="rounded-lg border border-warn-200 bg-warn-50/70 px-2.5 py-1.5 text-warn-800">
                      {x.area} · {x.plan} · {x.verdict}
                    </div>
                  ))
              ) : (
                <Badge tone="brand">모든 항목 달성</Badge>
              )}
              <p className="pt-1">미달성 항목은 다음 반기 계획서의 목표·제공 내용에 반영해야 합니다.</p>
            </div>
          </Card>

          <Card>
            <CardHead title="확인" icon={<Icon.check />} />
            <div className="p-4">
              <button
                onClick={() => editing && dm.patch({ confirmed: !r.confirmed })}
                className={cn(
                  'flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-[13.5px] font-semibold transition',
                  r.confirmed ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700',
                  !editing && 'cursor-default',
                )}
              >
                <span className={cn('grid h-4 w-4 place-items-center rounded border text-[11px]', r.confirmed ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-300 text-transparent')}>✓</span>
                보호자 통보 · 확인 완료
              </button>
              <div className="mt-3 rounded-xl border border-ink-100 p-3">
                <div className="mb-1.5 text-[12.5px] font-bold text-ink-700">보호자 확인 서명</div>
                <div className="flex flex-wrap items-center gap-2">
                  <SigImage dataUrl={state.signatures[`guardian:${rid}:result`]?.dataUrl} height={38} label="보호자 서명" />
                  <GuardianSignButton
                    rid={rid}
                    docType="result"
                    docTitle="급여제공결과평가 보호자 확인"
                    snapshot={docSnapshot(state, rid, 'result')}
                  />
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {editing ? (
        <div className="sticky bottom-3 z-10 mt-3 flex items-center justify-between gap-3 rounded-xl border border-brand-300 bg-white/95 px-4 py-2.5 shadow-lift backdrop-blur">
          <span className="text-[13px] font-semibold text-ink-800">
            수정 중 · 평가항목 {r.rows.length}건
            {dm.dirty ? <span className="ml-2 text-warn-700">저장하지 않은 변경이 있습니다.</span> : null}
          </span>
          <div className="flex gap-1.5">
            <Btn size="sm" onClick={dm.cancel}>취소</Btn>
            <Btn variant="primary" size="sm" onClick={dm.commit}>
              <Icon.save className="h-3.5 w-3.5" /> 저장
            </Btn>
          </div>
        </div>
      ) : null}

      <AIDialog
        open={ai}
        title="총평 다듬기"
        before={r.opinion}
        after={polish(r.opinion, 'record')}
        onApply={(v) => {
          dm.patch({ opinion: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />
    </>
  )
}

function RadiosRow({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o === value
        return (
          <button
            key={o}
            onClick={() => onChange(on ? '' : o)}
            className={cn(
              'rounded-lg border px-2.5 py-1 text-[12.5px] font-semibold transition',
              on ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300 hover:text-brand-700',
            )}
          >
            {o}
          </button>
        )
      })}
    </div>
  )
}
