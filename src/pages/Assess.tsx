import { useMemo, useState, useEffect } from 'react'
import { useStore } from '../lib/store'
import { DateWarn, PrintDateWarn } from '../components/DateWarn'
import { PageHead } from '../components/PageHead'
import { EvalTabs } from '../components/EvalTabs'
import { AIBtn, Area, Badge, Btn, Card, CardHead, Choice, Icon, Inp, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { Checks, DocToolbar, FormRow, FormTable, Radios, Ro, useDocMode } from '../components/DocMode'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { BRADEN_ITEMS, COG_ITEMS, FALL_ITEMS } from '../data/catalog'
import { ASSESS_SECTIONS } from '../data/assessCatalog'
import { polish } from '../lib/ai'
import type { Assessment, AssessForm } from '../lib/types'
import { useDraft } from '../lib/useDraft'
import {  access, rolesTextOf } from '../lib/permissions'
import { cn } from '../lib/cn'

/* ───────────── 점수 계산 ───────────── */
function sumOf(items: { id: string }[], map: Record<string, number>) {
  return items.reduce((a, i) => a + (map[i.id] ?? 0), 0)
}

export function fallLevelOf(total: number) {
  return total >= 15
    ? { label: '아주 높음', tone: 'danger' as const }
    : total >= 10
      ? { label: '높음', tone: 'danger' as const }
      : total >= 5
        ? { label: '주의', tone: 'warn' as const }
        : { label: '낮음', tone: 'brand' as const }
}

export function pressLevelOf(total: number) {
  return total <= 12
    ? { label: '고위험', tone: 'danger' as const }
    : total <= 14
      ? { label: '중위험', tone: 'warn' as const }
      : total <= 18
        ? { label: '위험', tone: 'warn' as const }
        : { label: '양호', tone: 'brand' as const }
}

export function cogLevelOf(total: number) {
  return total <= 20
    ? { label: '인지저하 의심', tone: 'danger' as const }
    : total <= 24
      ? { label: '경계', tone: 'warn' as const }
      : { label: '정상 범위', tone: 'brand' as const }
}

/** 영역별 입력 여부 — 값 또는 판단근거가 있으면 작성으로 본다 */
export function sectionFilled(form: AssessForm | undefined, id: string): boolean {
  if (!form) return false
  const sec = ASSESS_SECTIONS.find((s) => s.id === id)
  if (!sec) return false
  if ((form.basis[id] ?? '').trim()) return true
  return sec.rows.some((r) =>
    r.fields.some((f) =>
      f.kind === 'multi' ? (form.lists[f.id] ?? []).length > 0 : f.kind === 'area' ? (form.vals[f.id] ?? '').trim() : (form.vals[f.id] ?? '').trim(),
    ),
  )
}

export function assessDone(form: AssessForm | undefined): number {
  return ASSESS_SECTIONS.filter((s) => sectionFilled(form, s.id)).length
}

/** 선택값 → needs.checks (계획·평가·지표에서 참조하는 11영역 체크 요약) */
export function checksFromForm(form: AssessForm | undefined): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  if (!form) return out
  for (const sec of ASSESS_SECTIONS) {
    const arr: string[] = []
    for (const row of sec.rows) {
      for (const f of row.fields) {
        if (f.kind === 'multi') {
          for (const v of form.lists[f.id] ?? []) if (v !== '없음' && v !== '양호' && v !== '무교') arr.push(v)
        } else if (f.kind === 'radio') {
          const v = form.vals[f.id] ?? ''
          if (v && !['없음', '양호', '미착용', '무', '미복용', '자립'].includes(v)) arr.push(`${f.label} ${v}`)
        }
      }
    }
    out[sec.id] = Array.from(new Set(arr))
  }
  return out
}

/* ───────────── 빈 문서 ───────────── */
function blankAssess(rid: string, year: number, admitDate?: string): Assessment {
  return {
    year,
    date: admitDate || new Date().toISOString().slice(0, 10),
    author: '직7',
    reason: '신규',
    fall: {},
    pressure: {},
    cognition: {},
    needs: { checks: {}, basis: {} },
    summary: '',
    form: { vals: {}, lists: {}, basis: {} },
  }
}

export function AssessPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { state, rid, update, setFlash, printDoc, go, focus, clearFocus } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const rounds = state.assessments[rid] ?? []
  const [year, setYear] = useState(rounds[0]?.year ?? 2026)
  const found = rounds.find((r) => r.year === year)
  const source = useMemo(() => found ?? blankAssess(rid, year, resident.admitDate), [found, rid, year, resident.admitDate])
  const dm = useDocMode<Assessment>(source, saveAssessment, `${rid}|${year}`)
  const a = dm.doc
  const editing = dm.editing
  /* 입소일 이후 작성일 경고는 「신규」 회차에만 — 재사정·상태변화는 입소일 이후가 정상이다 */
  const isNewRound = (a.reason ?? '신규') === '신규'
  const [aiSec, setAiSec] = useState<string | null>(null)
  const [aiTotal, setAiTotal] = useState(false)
  const [showScale, setShowScale] = useState(true)

  /* 1-2 전체 현황에서 「수정」으로 넘어오면 그 어르신·회차의 해당 영역으로 이동한다 */
  useEffect(() => {
    if (!focus || focus.screen !== 'assess' || focus.rid !== rid) return
    if (focus.year && focus.year !== year) {
      setYear(focus.year)
      return
    }
    const t = window.setTimeout(() => {
      const sec = focus.section
      const el = sec ? document.getElementById(sec === 'scale' ? 'sec-scale' : `sec-${sec}`) : null
      if (focus.edit && !dm.editing) dm.begin()
      /* 수정 모드로 펼쳐지면 위쪽 내용이 늘어나므로, 그다음에 한 번 더 맞춘다 */
      window.setTimeout(() => {
        if (el && el.isConnected) el.scrollIntoView({ block: 'start' })
        else document.querySelector('main')?.scrollTo({ top: 0 })
        clearFocus()
      }, 260)
    }, 140)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, year])

  const fallTotal = sumOf(FALL_ITEMS, a.fall)
  const pressTotal = sumOf(BRADEN_ITEMS, a.pressure)
  const cogTotal = sumOf(COG_ITEMS, a.cognition)
  const done = assessDone(a.form)

  const fallLevel = fallLevelOf(fallTotal)
  const pressLevel = pressLevelOf(pressTotal)
  const cogLevel = cogLevelOf(cogTotal)

  function saveAssessment(v: Assessment) {
    update((d) => {
      const arr = d.assessments[rid] ?? []
      const idx = arr.findIndex((x) => x.year === v.year)
      const next: Assessment = { ...v, needs: { ...v.needs, checks: checksFromForm(v.form) } }
      if (idx >= 0) arr[idx] = next
      else arr.unshift(next)
      d.assessments[rid] = arr
    })
    setFlash(`${v.year}년 욕구사정을 저장했습니다. 급여제공계획·결과평가에 바로 반영됩니다.`)
  }

  const setVal = (id: string, v: string) => {
    const form = a.form ?? { vals: {}, lists: {}, basis: {} }
    dm.patch({ form: { ...form, vals: { ...form.vals, [id]: v } } })
  }
  const toggleList = (id: string, v: string) => {
    const form = a.form ?? { vals: {}, lists: {}, basis: {} }
    const cur = form.lists[id] ?? []
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]
    dm.patch({ form: { ...form, lists: { ...form.lists, [id]: next } } })
  }
  const setBasis = (id: string, v: string) => {
    const form = a.form ?? { vals: {}, lists: {}, basis: {} }
    dm.patch({ form: { ...form, basis: { ...form.basis, [id]: v } } })
  }
  const setScore = (kind: 'fall' | 'pressure' | 'cognition', id: string, score: number) =>
    dm.patch({ [kind]: { ...a[kind], [id]: score } } as Partial<Assessment>)

  const basisText = (id: string) => a.form?.basis[id] ?? ''

  const autoTotal = () => {
    const lines: string[] = []
    for (const s of ASSESS_SECTIONS) {
      if (s.id === 'summary' || s.id === 'wish') continue
      const vals: string[] = []
      for (const row of s.rows) {
        for (const f of row.fields) {
          if (f.kind === 'multi') vals.push(...(a.form?.lists[f.id] ?? []))
          else if (f.kind === 'radio' && a.form?.vals[f.id]) vals.push(`${f.label} ${a.form.vals[f.id]}`)
        }
      }
      if (vals.length) lines.push(`${s.no}. ${s.label.split(' ')[0]}: ${Array.from(new Set(vals)).slice(0, 8).join(', ')}`)
    }
    const text = `${resident.name}(${resident.gender}, ${resident.grade}, ${a.form?.vals.bodyState || resident.posture}) — ${resident.disease}.\n${lines.join('\n')}\n낙상위험도 ${fallTotal}점(${fallLevel.label}) · 욕창위험도 ${pressTotal}점(${pressLevel.label}) · 인지기능 ${cogTotal}점(${cogLevel.label}) 기준으로 위 항목의 유지·악화 예방을 위한 개인별 급여제공계획 수립이 필요함.`
    setVal('summaryText', text)
    setFlash('선택 항목을 모아 총평을 작성했습니다. 문장은 자유롭게 고쳐 쓰세요.')
  }

  const printForm = () =>
    printDoc(
      <PrintPage
        title="욕구사정 기록지"
        sub={`${resident.name} · ${resident.gender} / ${resident.birth} · ${resident.grade} · ${a.year}년 · 작성일 ${a.date} · 작성자 ${state.staff.find((s) => s.id === a.author)?.name ?? a.author}`}
        wide
      >
        <PrintSection title="기본 정보">
          <PrintTable
            head={['수급자명', '생년월일/성별', '인정등급', '생활실', '조사사유', '혈압', '체온', '키', '체중']}
            rows={[
              [
                resident.name,
                `${resident.birth} / ${resident.gender}`,
                resident.grade,
                resident.room,
                a.reason,
                a.form?.vals.bp || '—',
                a.form?.vals.temp || '—',
                a.form?.vals.height || '—',
                a.form?.vals.weight || '—',
              ],
            ]}
          />
        </PrintSection>
        {isNewRound ? <PrintDateWarn date={a.date} admit={resident.admitDate} label="욕구사정 작성일" /> : null}
        <PrintSection title="평가 요약">
          낙상위험도 {fallTotal}점({fallLevel.label}) · 욕창위험도 {pressTotal}점({pressLevel.label}) · 인지기능 {cogTotal}점({cogLevel.label}) ·
          욕구사정 {done}/11 영역 작성
        </PrintSection>
        {ASSESS_SECTIONS.map((sec) => (
          <PrintSection key={sec.id} title={`${sec.no}. ${sec.label}`}>
            <PrintTable
              head={['항목', '확인']}
              widths={['30%', '70%']}
              rows={sec.rows.flatMap((row) =>
                row.fields.map((f) => [
                  f.label,
                  f.kind === 'multi'
                    ? (a.form?.lists[f.id] ?? []).join(', ') || '—'
                    : (a.form?.vals[f.id] ?? '') || '—',
                ]),
              )}
            />
            {sec.basis ? (
              <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed">
                <b>판단근거(작성자 의견):</b> {basisText(sec.id) || '—'}
              </p>
            ) : null}
          </PrintSection>
        ))}
        <PrintSection title="척도 상세">
          <PrintTable
            head={['척도', '항목', '점수']}
            rows={[
              ...FALL_ITEMS.map((i) => ['낙상(허헌식)', i.label, a.fall[i.id] ?? 0] as (string | number)[]),
              ...BRADEN_ITEMS.map((i) => ['욕창(Braden)', i.label, a.pressure[i.id] ?? 0] as (string | number)[]),
              ...COG_ITEMS.map((i) => ['인지(CIST)', i.label, a.cognition[i.id] ?? 0] as (string | number)[]),
            ]}
          />
        </PrintSection>
        <div className="mt-3 flex items-end justify-between border-t border-black pt-2 text-[11px]">
          <span className="inline-flex items-center gap-1">
            작성자 : {state.staff.find((s) => s.id === a.author)?.name ?? a.author}
            {state.signatures[`staff:${a.author}`] ? <img src={state.signatures[`staff:${a.author}`].dataUrl} alt="작성자 서명" style={{ height: 28 }} /> : '(인)'}
          </span>
          <span className="inline-flex items-center gap-1">
            원장/시설장 : 직1
            {state.signatures['staff:직1'] ? <img src={state.signatures['staff:직1'].dataUrl} alt="시설장 서명" style={{ height: 28 }} /> : '(인)'}
          </span>
        </div>
      </PrintPage>,
    )

  const jump = (id: string) => document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <>
      {embedded ? null : <EvalTabs />}
      {embedded ? null : (
        <PageHead
          no="1-1-4"
          title="기초평가 관리"
          desc="낙상·욕창·인지 척도와 욕구사정 11개 영역을 공단 양식 그대로 사정합니다. 저장한 내용은 급여제공계획·결과평가·평가항목(10-10)에 그대로 이어집니다."
          actions={
            <>
              <Choice options={[2026, 2025].map((y) => ({ value: String(y), label: `${y}년` }))} value={String(year)} onChange={(v) => setYear(Number(v))} size="sm" />
              <Badge tone={done === 11 ? 'brand' : 'warn'}>욕구사정 {done}/11</Badge>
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
        editable={found ? access(state, 'assess', a.author).canEdit : access(state, 'assess').canWrite}
        lockReason={`본인 작성 문서만 수정할 수 있습니다 — 작성자 ${state.staff.find((s) => s.id === a.author)?.name ?? a.author} (현재 ${access(state, 'assess').me?.name}). 대표는 5-10에서 권한을 조정할 수 있습니다.`}
        meta={
          <>
            <span>
              작성일 <b className="num text-ink-700">{a.date}</b>
            </span>
            <span>
              작성자 <b className="text-ink-700">{state.staff.find((s) => s.id === a.author)?.name ?? a.author}</b>
            </span>
          </>
        }
        extra={
          <Btn size="sm" onClick={() => go('plan')}>
            <Icon.chevron className="h-3.5 w-3.5" /> 급여제공계획
          </Btn>
        }
      />

      {/* 수급자 기초평가 현황 — 케어포 1-1-4 하단부(회차·신규작성) 구조 */}
      <CaseStatus
        rid={rid}
        year={year}
        onYear={setYear}
        rounds={rounds}
        onOpenPlan={() => go('plan')}
        onOpenResult={() => go('result')}
        onNew={() => {
          setYear(2026)
          dm.begin()
        }}
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="낙상 위험도(허헌식)" value={`${fallTotal}점`} unit={fallLevel.label} tone={fallLevel.tone} />
        <Stat label="욕창 위험도(Braden)" value={`${pressTotal}점`} unit={pressLevel.label} tone={pressLevel.tone} />
        <Stat label="인지기능(CIST)" value={`${cogTotal}점`} unit={cogLevel.label} tone={cogLevel.tone} />
        <Stat label="욕구사정 작성" value={`${done}/11`} unit="영역" tone={done === 11 ? 'brand' : 'warn'} />
      </div>

      <div className="grid gap-3 lg:grid-cols-[190px_minmax(0,1fr)]">
        {/* 영역 목차 */}
        <Card className="hidden self-start lg:block">
          <CardHead title="욕구사정 11영역" sub="이동" />
          <div className="p-1.5">
            {ASSESS_SECTIONS.map((s) => {
              const ok = sectionFilled(a.form, s.id)
              return (
                <button
                  key={s.id}
                  onClick={() => jump(s.id)}
                  className="mb-0.5 flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[13px] text-ink-800 transition hover:bg-brand-50 hover:text-brand-800"
                >
                  <span
                    className={cn(
                      'num grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold',
                      ok ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600',
                    )}
                  >
                    {ok ? '✓' : s.no}
                  </span>
                  <span className="line-clamp-2 min-w-0 flex-1 break-keep leading-snug">{s.label.split(' (')[0]}</span>
                </button>
              )
            })}
          </div>
          <div className="border-t border-ink-100 p-2">
            <div className="text-[12px] leading-relaxed text-ink-600">
              판단근거(작성자 의견)는 11영역 모두 필수입니다. 저장 시 급여제공계획의 ‘수급자 기초평가 정보’에 자동으로 표시됩니다.
            </div>
          </div>
        </Card>

        <div className="min-w-0 space-y-3">
          <Card>
            <CardHead title="욕구사정 기본정보" sub="작성일 · 조사사유 · 작성자" icon={<Icon.user />} />
            <div className="grid grid-cols-1 gap-0 border-t border-ink-200 sm:grid-cols-2 lg:grid-cols-4 [&>div]:min-w-0 [&>div]:border-b [&>div]:border-ink-200 [&>div]:px-3 [&>div]:py-2 sm:[&>div]:border-r sm:[&>div:nth-child(2n)]:border-r-0 lg:[&>div:nth-child(4n+2)]:border-r [&>div:last-child]:border-r-0">
              <div>
                <div className="label">수급자</div>
                <div className="text-[13px] font-bold text-ink-900">
                  {resident.name}{' '}
                  <span className="num text-[12.5px] font-normal text-ink-700">
                    ({resident.gender}, {resident.birth}, {resident.grade}, {resident.certNo})
                  </span>
                </div>
              </div>
              <div>
                <div className="label">작성일 <span className="font-normal text-ink-600">(기본: 입소일)</span></div>
                {editing ? (
                  <Inp type="date" value={a.date} onChange={(v) => dm.patch({ date: v })} />
                ) : (
                  <Ro value={a.date} />
                )}
                {isNewRound ? <DateWarn date={a.date} admit={resident.admitDate} label="욕구사정 작성일" /> : null}
              </div>
              <div>
                <div className="label">조사사유</div>
                {editing ? (
                  <Radios options={['신규', '재사정', '상태변화']} value={a.reason} onChange={(v) => dm.patch({ reason: v as Assessment['reason'] })} ro={false} compact />
                ) : (
                  <Ro value={a.reason} />
                )}
              </div>
              <div>
                <div className="label">작성자</div>
                {editing ? (
                  <Sel
                    value={a.author}
                    onChange={(v) => dm.patch({ author: v })}
                    options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                  />
                ) : (
                  <Ro value={`${state.staff.find((s) => s.id === a.author)?.name ?? a.author} (${rolesTextOf(state.staff.find((s) => s.id === a.author))})`} />
                )}
              </div>
              {([
                ['혈압', a.form?.vals.bp || '—', 'mmHg'],
                ['체온', a.form?.vals.temp || '—', '℃'],
                ['키', a.form?.vals.height || '—', 'cm'],
                ['체중', a.form?.vals.weight || '—', 'kg'],
                ['치매 진단', a.form?.vals.dementiaDx || '미확인', ''],
              ] as [string, string, string][]).map(([label, value, unit]) => (
                <div key={label}>
                  <div className="label">{label}</div>
                  <div className="num text-[13px] font-semibold text-ink-800">
                    {value} <span className="text-[12px] font-normal text-ink-600">{unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {ASSESS_SECTIONS.map((sec) => {
            const ok = sectionFilled(a.form, sec.id)
            return (
              <Card key={sec.id} className="scroll-mt-4" >
                <div id={`sec-${sec.id}`} />
                <CardHead
                  title={
                    <span className="flex items-center gap-2">
                      <span className={cn('num grid h-5 w-5 place-items-center rounded-md text-[12px] font-extrabold', ok ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-700')}>
                        {sec.no}
                      </span>
                      {sec.label}
                    </span>
                  }
                  sub={sec.hint}
                  right={
                    <>
                      {ok ? <Badge tone="brand">작성됨</Badge> : <Badge tone="gray">미작성</Badge>}
                      {sec.id === 'summary' && editing ? <AIBtn label="선택항목 기반 생성" kind="checks" onClick={autoTotal} /> : null}
                      {sec.basis ? <AIBtn label="AI 다듬기" kind="prev" onClick={() => setAiSec(sec.id)} /> : null}
                    </>
                  }
                />
                <div className="p-3">
                  <FormTable>
                    <tbody>
                      {sec.rows.map((row) => (
                        <FormRow key={row.id} label={row.label} labelWidth="w-[104px]">
                          <div className="space-y-1.5">
                            {row.fields.map((f) => (
                              <div key={f.id} className={cn(f.kind === 'area' ? '' : 'flex flex-wrap items-start gap-x-2 gap-y-1')}>
                                {f.kind === 'area' ? (
                                  editing ? (
                                    <Area value={a.form?.vals[f.id] ?? ''} onChange={(v) => setVal(f.id, v)} rows={4} placeholder={f.placeholder} />
                                  ) : (
                                    <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-800">
                                      {(a.form?.vals[f.id] ?? '').trim() || <span className="text-ink-500">—</span>}
                                    </p>
                                  )
                                ) : (
                                  <>
                                    {row.fields.length > 1 ? (
                                      <span className="w-[128px] shrink-0 pt-[3px] text-[12.5px] font-semibold text-ink-800">{f.label}</span>
                                    ) : null}
                                    {f.kind === 'multi' ? (
                                      <Checks options={f.options ?? []} values={a.form?.lists[f.id] ?? []} onToggle={(v) => toggleList(f.id, v)} ro={!editing} />
                                    ) : f.kind === 'radio' ? (
                                      <Radios options={f.options ?? []} value={a.form?.vals[f.id] ?? ''} onChange={(v) => setVal(f.id, v)} ro={!editing} />
                                    ) : editing ? (
                                      <div className="flex items-center gap-1">
                                        <Inp value={a.form?.vals[f.id] ?? ''} onChange={(v) => setVal(f.id, v)} placeholder={f.placeholder} className="max-w-[220px]" />
                                        {f.unit ? <span className="text-[12.5px] text-ink-600">{f.unit}</span> : null}
                                      </div>
                                    ) : (
                                      <Ro value={a.form?.vals[f.id]} unit={f.unit} />
                                    )}
                                  </>
                                )}
                              </div>
                            ))}
                          </div>
                        </FormRow>
                      ))}
                      {sec.basis ? (
                        <FormRow label="판단근거 (작성자 의견)" labelWidth="w-[104px]" className="bg-warn-50/30">
                          {editing ? (
                            <Area
                              value={basisText(sec.id)}
                              onChange={(v) => setBasis(sec.id, v)}
                              rows={3}
                              placeholder="관찰·면담 내용을 근거로 이 영역의 판단 이유를 구체적으로 작성하세요."
                            />
                          ) : (
                            <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-700">
                              {basisText(sec.id).trim() || <span className="text-ink-500">미작성 — [수정]을 눌러 작성하세요.</span>}
                            </p>
                          )}
                        </FormRow>
                      ) : null}
                    </tbody>
                  </FormTable>
                </div>
              </Card>
            )
          })}

          {/* 척도 */}
          <Card className="scroll-mt-4">
            <div id="sec-scale" />
            <CardHead
              title="기초평가 척도"
              sub="낙상(허헌식) · 욕창(Braden) · 인지(CIST) — 연 1회"
              right={
                <Btn size="sm" onClick={() => setShowScale((v) => !v)}>
                  {showScale ? '접기' : '펼치기'}
                </Btn>
              }
            />
            {showScale ? (
              <div className="grid gap-0 divide-y divide-ink-100 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
                <ScaleBlock title="낙상 위험도" sub="허헌식 7항목" items={FALL_ITEMS} values={a.fall} total={fallTotal} onChange={(id, s) => setScore('fall', id, s)} ro={!editing} badge={<Badge tone={fallLevel.tone}>{fallLevel.label}</Badge>} />
                <ScaleBlock title="욕창 위험도" sub="Braden 6항목 · 18점 이하 체위변경" items={BRADEN_ITEMS} values={a.pressure} total={pressTotal} onChange={(id, s) => setScore('pressure', id, s)} ro={!editing} badge={<Badge tone={pressLevel.tone}>{pressLevel.label}</Badge>} />
                <ScaleBlock title="인지기능" sub="CIST 8항목 · 30점 만점" items={COG_ITEMS} values={a.cognition} total={cogTotal} onChange={(id, s) => setScore('cognition', id, s)} ro={!editing} badge={<Badge tone={cogLevel.tone}>{cogLevel.label}</Badge>} />
              </div>
            ) : null}
          </Card>

        </div>
      </div>
      {editing ? (
            <div className="sticky bottom-2 z-20 mt-2 flex items-center justify-between gap-3 rounded-lg border border-brand-400 bg-white/95 px-3 py-2 shadow-lift backdrop-blur">
              <span className="text-[13px] font-semibold text-ink-800">
                수정 중 · 욕구사정 {done}/11 영역
                {dm.dirty ? <span className="ml-2 text-warn-700">저장하지 않은 변경이 있습니다.</span> : null}
              </span>
              <div className="flex gap-1.5">
                <Btn size="sm" onClick={dm.cancel}>
                  취소
                </Btn>
                <Btn variant="primary" size="sm" onClick={dm.commit}>
                  <Icon.save className="h-3.5 w-3.5" /> 저장
                </Btn>
              </div>
            </div>
          ) : null}

      <AIDialog
        open={Boolean(aiSec)}
        title="판단근거 다듬기"
        before={aiSec ? basisText(aiSec) : ''}
        after={polish(aiSec ? basisText(aiSec) : '', 'record')}
        onApply={(v) => {
          if (aiSec) {
            setBasis(aiSec, v)
            if (!editing) setFlash('조회 모드에서는 저장되지 않습니다. [수정]에서 저장하세요.')
          }
          setAiSec(null)
        }}
        onClose={() => setAiSec(null)}
      />
    </>
  )
}

/* ───────────── 수급자 기초평가 현황 (케어포 하단 매트릭스) ───────────── */
function CaseStatus({
  rid,
  year,
  onYear,
  rounds,
  onOpenPlan,
  onOpenResult,
  onNew,
}: {
  rid: string
  year: number
  onYear: (y: number) => void
  rounds: Assessment[]
  onOpenPlan: () => void
  onOpenResult: () => void
  onNew: () => void
}) {
  const { state } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const plan = state.plans[rid]
  const result = state.results[rid]
  const yearRounds = rounds.filter((r) => r.year === year)
  const cur = yearRounds[0]

  const cell = (label: string, value: React.ReactNode, done: boolean) => (
    <div className="min-w-0">
      <div className="mb-0.5 text-[11.5px] font-semibold text-ink-600">{label}</div>
      {done ? <div className="text-[13px] font-bold text-ink-800">{value}</div> : <div className="text-[12.5px] text-ink-500">미작성</div>}
    </div>
  )

  return (
    <Card className="mb-3 overflow-hidden">
      <CardHead
        title="수급자 기초평가 현황"
        sub={`${resident.name} · ${resident.grade} · ${resident.room} · 입소 ${resident.admitDate}`}
        icon={<Icon.grid />}
        right={
          <>
            <Choice options={[2026, 2025].map((y) => ({ value: String(y), label: `${y}년` }))} value={String(year)} onChange={(v) => onYear(Number(v))} size="sm" />
            <Badge tone="gray">낙상·욕창·인지 연 1회 / 결과평가 반기 1회</Badge>
          </>
        }
      />
      <div className="grid gap-x-4 gap-y-1 border-b border-ink-300 bg-ink-100/60 px-3 py-1.5 text-[12.5px] sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <span className="text-ink-600">주요질환 </span>
          <span className="font-semibold text-ink-700">{resident.disease}</span>
        </div>
        <div>
          <span className="text-ink-600">신체기능 </span>
          <span className="font-semibold text-ink-700">
            {resident.posture}
            {resident.foley ? ' · 유치도뇨' : ''}
            {resident.ltube ? ' · L-tube' : ''}
          </span>
        </div>
        <div>
          <span className="text-ink-600">식사 </span>
          <span className="font-semibold text-ink-700">
            {resident.mealForm} / {resident.dietKind}
          </span>
        </div>
        <div>
          <span className="text-ink-600">보호자 </span>
          <span className="font-semibold text-ink-700">
            {resident.guardian.name} ({resident.guardian.relation})
          </span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="grid-table min-w-[900px]">
          <thead>
            <tr className="border-b border-ink-200 bg-white text-[12px] text-ink-700">
              <th className="w-[54px] px-2 py-2 font-semibold">회차</th>
              <th className="px-2 py-2 font-semibold">낙상위험도</th>
              <th className="px-2 py-2 font-semibold">욕창위험도</th>
              <th className="px-2 py-2 font-semibold">인지기능</th>
              <th className="px-2 py-2 font-semibold">욕구사정</th>
              <th className="px-2 py-2 font-semibold">급여제공 계획</th>
              <th className="px-2 py-2 font-semibold">급여제공결과평가</th>
              <th className="px-2 py-2 font-semibold">급여제공 변경·반영</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-ink-100 align-top">
              <td className="px-2 py-2.5 num text-[13px] font-bold text-ink-800">{yearRounds.length || 1}</td>
              <td className="px-2 py-2.5">
                {cell(
                  cur ? `${cur.date} · ${state.staff.find((s) => s.id === cur.author)?.name ?? cur.author}` : '',
                  <span className="flex items-center gap-1">
                    {sumOf(FALL_ITEMS, cur?.fall ?? {})}점
                    <Badge tone={fallLevelOf(sumOf(FALL_ITEMS, cur?.fall ?? {})).tone}>{fallLevelOf(sumOf(FALL_ITEMS, cur?.fall ?? {})).label}</Badge>
                  </span>,
                  Boolean(cur),
                )}
              </td>
              <td className="px-2 py-2.5">
                {cell(
                  cur ? `${cur.date} · ${state.staff.find((s) => s.id === cur.author)?.name ?? cur.author}` : '',
                  <span className="flex items-center gap-1">
                    {sumOf(BRADEN_ITEMS, cur?.pressure ?? {})}점
                    <Badge tone={pressLevelOf(sumOf(BRADEN_ITEMS, cur?.pressure ?? {})).tone}>{pressLevelOf(sumOf(BRADEN_ITEMS, cur?.pressure ?? {})).label}</Badge>
                  </span>,
                  Boolean(cur),
                )}
              </td>
              <td className="px-2 py-2.5">
                {cell(
                  cur ? `${cur.date} · ${state.staff.find((s) => s.id === cur.author)?.name ?? cur.author}` : '',
                  <span className="flex items-center gap-1">
                    {sumOf(COG_ITEMS, cur?.cognition ?? {})}점
                    <Badge tone={cogLevelOf(sumOf(COG_ITEMS, cur?.cognition ?? {})).tone}>{cogLevelOf(sumOf(COG_ITEMS, cur?.cognition ?? {})).label}</Badge>
                  </span>,
                  Boolean(cur),
                )}
              </td>
              <td className="px-2 py-2.5">
                {cell(
                  cur ? `${cur.date} · ${state.staff.find((s) => s.id === cur.author)?.name ?? cur.author}` : '',
                  <span className="inline-flex items-center gap-1">
                    <Badge tone={assessDone(cur?.form) === 11 ? 'brand' : 'warn'}>{assessDone(cur?.form)}/11 작성완료</Badge>
                  </span>,
                  Boolean(cur),
                )}
              </td>
              <td className="px-2 py-2.5">
                <div className="mb-0.5 text-[11.5px] font-semibold text-ink-600">연 1회</div>
                {plan ? (
                  <button onClick={onOpenPlan} className="text-left text-[13px] font-bold text-brand-800 underline decoration-brand-300 underline-offset-2">
                    {plan.from.replaceAll('-', '.')}~{plan.to.replaceAll('-', '.')}
                    <span className="block text-[11.5px] font-normal text-ink-600">
                      {plan.date} · {state.staff.find((s) => s.id === plan.author)?.name ?? plan.author} · {plan.items.length}개 항목
                    </span>
                  </button>
                ) : (
                  <button onClick={onOpenPlan} className="rounded-md border border-brand-300 bg-brand-50 px-2 py-1 text-[12px] font-bold text-brand-700">
                    + 작성
                  </button>
                )}
              </td>
              <td className="px-2 py-2.5">
                <div className="mb-0.5 text-[11.5px] font-semibold text-ink-600">반기 1회</div>
                {result ? (
                  <button onClick={onOpenResult} className="text-left text-[13px] font-bold text-brand-800 underline decoration-brand-300 underline-offset-2">
                    {result.date} 작성완료
                    <span className="block text-[11.5px] font-normal text-ink-600">
                      {state.staff.find((s) => s.id === result.author)?.name ?? result.author} · {result.rows.filter((r) => r.verdict === '달성').length}/{result.rows.length} 달성
                    </span>
                  </button>
                ) : (
                  <button onClick={onOpenResult} className="rounded-md border border-brand-300 bg-brand-50 px-2 py-1 text-[12px] font-bold text-brand-700">
                    + 작성
                  </button>
                )}
              </td>
              <td className="px-2 py-2.5">
                <div className="mb-0.5 text-[11.5px] font-semibold text-ink-600">필요시</div>
                {plan?.changes?.length ? (
                  <span className="text-[12.5px] font-semibold text-ink-700">{plan.changes.length}건 변경</span>
                ) : (
                  <span className="text-[12.5px] text-ink-500">변경 없음</span>
                )}
              </td>
            </tr>
            <tr className="bg-ink-50/40 align-top">
              <td className="px-2 py-2 text-center text-[12px] text-ink-600">신규</td>
              <td className="px-2 py-2" colSpan={4}>
                <div className="flex flex-wrap gap-1.5">
                  {['낙상위험도', '욕창위험도', '인지기능', '욕구사정'].map((label) => (
                    <button
                      key={label}
                      onClick={onNew}
                      className="rounded-md border border-ink-200 bg-white px-2 py-1 text-[12px] font-semibold text-ink-800 transition hover:border-brand-300 hover:text-brand-700"
                    >
                      {label} 작성
                    </button>
                  ))}
                </div>
              </td>
              <td className="px-2 py-2" colSpan={3}>
                <span className="text-[12px] text-ink-600">계획·결과평가는 각 화면에서 작성합니다 · 변경·반영은 계획의 ‘급여제공 변경’ 탭에서 기록합니다.</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function ScaleBlock({
  title,
  sub,
  items,
  values,
  total,
  onChange,
  ro,
  badge,
}: {
  title: string
  sub: string
  items: { id: string; label: string; options: { label: string; score: number }[] }[]
  values: Record<string, number>
  total: number
  onChange: (id: string, score: number) => void
  ro: boolean
  badge: React.ReactNode
}) {
  return (
    <div>
      <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2">
        <div>
          <div className="text-[13px] font-bold text-ink-900">{title}</div>
          <div className="text-[12px] text-ink-600">{sub}</div>
        </div>
        {badge}
      </div>
      <div className="divide-y divide-ink-100">
        {items.map((it) => (
          <div key={it.id} className="px-3 py-1.5">
            <div className="mb-0.5 flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-ink-700">{it.label}</span>
              <span className="num text-[12px] font-bold text-ink-700">{values[it.id] ?? 0}점</span>
            </div>
            {ro ? (
              <span className="text-[12.5px] text-ink-800">{it.options.find((o) => o.score === (values[it.id] ?? 0))?.label ?? '—'}</span>
            ) : (
              <div className="flex flex-wrap gap-0.5">
                {it.options.map((o) => {
                  const on = (values[it.id] ?? 0) === o.score
                  return (
                    <button
                      key={o.label}
                      onClick={() => onChange(it.id, o.score)}
                      className={cn(
                        'rounded border px-1.5 py-[2px] text-[11.5px] font-semibold transition',
                        on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-600 hover:text-ink-700',
                      )}
                    >
                      {o.label}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-ink-100 bg-ink-50/60 px-3 py-1.5">
        <span className="text-[12px] font-semibold text-ink-700">합계</span>
        <span className="num text-[15px] font-extrabold text-ink-900">{total}</span>
      </div>
    </div>
  )
}
