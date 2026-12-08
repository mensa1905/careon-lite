import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { EvalTabs } from '../components/EvalTabs'
import { AIBtn, Area, Badge, Btn, Card, CardHead, Choice, Field, Icon, Inp, Modal, Pick, Sel } from '../components/ui'
import { InlinePick, type InlineOpt } from '../components/InlinePick'
import { DocToolbar, Ro, useDocMode } from '../components/DocMode'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { AIDialog } from '../components/AIDialog'
import { CHANGE_REASONS, PLAN_AREAS, areaOfGroup } from '../data/planCatalog'

/** 표 칸 안 주기 버튼 */
const CYCLE_OPTS: InlineOpt[] = ['일', '주', '월', '필요시'].map((v) => ({ value: v, label: v }))
import { buildOpinion, suggestItems } from '../lib/planSuggest'
import { ASSESS_SECTIONS, summarizeSection } from '../data/assessCatalog'
import { polish } from '../lib/ai'
import type { Assessment, CareItemPlan, CarePlan, PlanChange, Resident } from '../lib/types'
import { GuardianSignButton, SigImage } from '../components/Signature'
import { docSnapshot } from '../lib/signDoc'
import { access, rolesTextOf} from '../lib/permissions'
import { staffName } from '../lib/office'
import { ApprovalRequest } from '../components/ApprovalRequest'
import { cn } from '../lib/cn'

/* ── 빈 항목 ── */
function emptyItem(area: string): CareItemPlan {
  return {
    key: `x${Math.random().toString(36).slice(2, 8)}`,
    area,
    goal: '',
    group: '',
    need: '',
    detail: '',
    cycle: '일',
    count: '1',
    minutes: '10',
    author: '직2',
    content: '',
    freq: '',
    owner: '',
  }
}

export function blankPlan(rid: string, resident?: Resident): CarePlan {
  const y = new Date().getFullYear()
  return {
    rid,
    from: `${y}-01-01`,
    to: `${y + 1}-12-31`,
    date: new Date().toISOString().slice(0, 10),
    author: '직7',
    changeReason: '',
    posture: resident?.posture ?? '',
    goal: '',
    opinion: '',
    supervisor: '직1',
    noticeDate: '',
    agreeDate: '',
    agreeBy: resident?.guardian.name ?? '',
    agreeRel: resident?.guardian.relation ?? '',
    agreePhone: resident?.guardian.phone ?? '',
    director: '직1',
    summary: resident ? `${resident.grade} / ${resident.disease}` : '',
    items: [],
    note: '',
    changes: [],
  }
}

/** 구버전(4줄 요약) 저장본을 새 구조로 옮긴다 */
function normalize(p: CarePlan): CarePlan {
  return {
    ...p,
    from: p.from ?? '2026-01-01',
    to: p.to ?? '2027-12-31',
    author: p.author ?? '직2',
    changeReason: p.changeReason ?? '',
    posture: p.posture ?? '',
    goal: p.goal ?? '',
    opinion: p.opinion ?? p.summary ?? '',
    supervisor: p.supervisor ?? '직1',
    agreeRel: p.agreeRel ?? '',
    agreePhone: p.agreePhone ?? '',
    director: p.director ?? '직1',
    items: (p.items ?? []).map((it) => ({
      ...it,
      group: it.group ?? it.area ?? '',
      need: it.need ?? it.content ?? '',
      detail: it.detail ?? it.content ?? '',
      cycle: it.cycle ?? it.freq ?? '',
      count: it.count ?? '',
      minutes: it.minutes ?? '',
      author: it.author ?? it.owner ?? '직2',
      content: it.content ?? '',
      freq: it.freq ?? '',
      owner: it.owner ?? '',
    })),
    changes: p.changes ?? [],
  }
}

export function PlanPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { state, rid, update, setFlash, printDoc, go, focus, clearFocus } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const found = state.plans[rid]
  const source = useMemo(() => normalize(found ?? blankPlan(rid, resident)), [found, rid, resident])
  const dm = useDocMode<CarePlan>(source, savePlan, rid)
  const p = dm.doc
  const editing = dm.editing
  const assessment = state.assessments[rid]?.[0]
  const [tab, setTab] = useState('기본정보')
  const [pickGroup, setPickGroup] = useState<{ area: string; group: string } | null>(null)
  const [aiRow, setAiRow] = useState<number | null>(null)
  const [aiOpinion, setAiOpinion] = useState(false)
  const [changeDraft, setChangeDraft] = useState<PlanChange>({
    id: '',
    date: new Date().toISOString().slice(0, 10),
    reason: CHANGE_REASONS[0],
    target: '',
    before: '',
    after: '',
    author: '직2',
  })

  /* 1-2 전체 현황에서 넘어온 경우 — 바로 수정 모드로 열어 준다 */
  useEffect(() => {
    if (!focus || focus.screen !== 'plan' || focus.rid !== rid) return
    const t = window.setTimeout(() => {
      if (focus.edit && !dm.editing) dm.begin()
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' })
      clearFocus()
    }, 150)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const byArea = (area: string) => p.items.filter((i) => i.area === area)
  const areaCount = (area: string) => (area === '급여제공 변경' ? p.changes?.length ?? 0 : byArea(area).length)

  function savePlan(v: CarePlan) {
    const prev = state.plans[rid]
    const changes: PlanChange[] = [...(v.changes ?? [])]
    if (prev) {
      const before = normalize(prev).items
      const key = (i: CareItemPlan) => `${i.area}|${i.group}|${i.need}`
      const prevMap = new Map(before.map((i) => [key(i), i]))
      v.items.forEach((i) => {
        const old = prevMap.get(key(i))
        if (!old) {
          if (!changes.some((c) => c.target === `${i.group}·${i.need}` && c.after === i.detail))
            changes.push({
              id: `c${Date.now()}${Math.random().toString(36).slice(2, 5)}`,
              date: v.date,
              reason: v.changeReason || '기타',
              target: `${i.area} · ${i.group} · ${i.need}`,
              before: '—',
              after: i.detail || i.need,
              author: v.author,
            })
        } else if (old.detail !== i.detail || old.count !== i.count || old.minutes !== i.minutes || old.cycle !== i.cycle) {
          changes.push({
            id: `c${Date.now()}${Math.random().toString(36).slice(2, 5)}`,
            date: v.date,
            reason: v.changeReason || '기타',
            target: `${i.area} · ${i.group} · ${i.need}`,
            before: `${old.cycle || '-'} ${old.count || '-'}회 ${old.minutes || '-'}분 / ${old.detail}`,
            after: `${i.cycle || '-'} ${i.count || '-'}회 ${i.minutes || '-'}분 / ${i.detail}`,
            author: v.author,
          })
        }
      })
    }
    update((d) => {
      d.plans[rid] = { ...v, changes }
    })
    setFlash('급여제공계획서를 저장했습니다. 결과평가·확인서(문서 3종)에 반영됩니다.')
  }

  const setItem = (key: string, patch: Partial<CareItemPlan>) =>
    dm.patch({ items: p.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) })

  const addItems = (items: CareItemPlan[]) => dm.patch({ items: [...p.items, ...items] })

  const fillFromAssess = () => {
    const items = suggestItems(assessment, resident)
    const newOnes = items.filter((i) => !p.items.some((x) => x.area === i.area && x.group === i.group && x.need === i.need))
    dm.patch({
      items: [...p.items, ...newOnes],
      goal:
        p.goal ||
        `${resident.name} 어르신이 현재의 신체·인지 기능을 유지하고, ${resident.posture === '와상' ? '욕창·낙상 없이' : '낙상 없이'} 안전하게 생활할 수 있도록 한다.`,
      opinion:
        p.opinion ||
        buildOpinion(assessment, resident),
      posture: p.posture || (assessment?.form?.vals.bodyState ?? resident.posture),
    })
    setFlash(`욕구사정·수급자 정보로 제공내역 ${newOnes.length}건과 종합의견 초안을 채웠습니다.`)
  }

  const printForm = () =>
    printDoc(
      <PrintPage
        title="장기요양급여 제공계획서"
        sub={`${resident.name} (${resident.birth} / ${resident.gender}) · ${resident.grade} · ${resident.room} · 작성일 ${p.date} · 작성자 ${staffName(state, p.author)}`}
        wide
      >
        <PrintSection title="기관·수급자 정보">
          <PrintTable
            head={['장기요양기관', '기관기호', '급여종류', '수급자', '생년월일', '등급', '인정번호', '적용기간']}
            rows={[['아름다운요양원', '00000000000', '노인요양공동생활가정', resident.name, resident.birth, resident.grade, resident.certNo, `${p.from} ~ ${p.to}`]]}
          />
        </PrintSection>
        <PrintSection title="목표">
          <p className="whitespace-pre-wrap">{p.goal || '—'}</p>
        </PrintSection>
        <PrintSection title="종합의견">
          <p className="whitespace-pre-wrap">{p.opinion || '—'}</p>
        </PrintSection>
        {PLAN_AREAS.map((area) => {
          const rows = byArea(area.label)
          if (!rows.length) return null
          return (
            <PrintSection key={area.id} title={`필요영역 · ${area.label}`}>
              <PrintTable
                head={['세부목표', '급여항목', '장기요양 필요내용', '세부제공내용', '주기', '횟수', '시간(분)', '작성자']}
                widths={['24%', '11%', '18%', '28%', '7%', '5%', '6%', '6%']}
                rows={rows.map((i) => [i.goal, i.group, i.need, i.detail, i.cycle, i.count, i.minutes, staffName(state, i.author)])}
              />
            </PrintSection>
          )
        })}
        {p.changes?.length ? (
          <PrintSection title="급여제공 변경 내역">
            <PrintTable
              head={['일자', '사유', '대상', '변경 전', '변경 후']}
              rows={p.changes.map((c) => [c.date, c.reason, c.target, c.before, c.after])}
            />
          </PrintSection>
        ) : null}
        <PrintSection title="수립 · 통보 · 동의">
          <PrintTable
            head={['총괄확인자', '공단 통보일', '동의일', '동의자', '관계', '기관장(대표자)']}
            rows={[[staffName(state, p.supervisor), p.noticeDate || '—', p.agreeDate || '—', p.agreeBy || '—', p.agreeRel || '—', staffName(state, p.director)]]}
          />
          <p className="mt-1 flex items-center gap-1 text-[10.5px]">
            위의 급여제공계획에 대해 상세히 설명 들었음을 확인합니다. 동의자 : {p.agreeBy || '(서명)'} (서명 또는 인)
            {state.signatures[`staff:${p.author}`] ? <img src={state.signatures[`staff:${p.author}`].dataUrl} alt="작성자 서명" style={{ height: 24 }} /> : null}
          </p>
          {state.signatures[`guardian:${rid}:plan`] ? (
            <div className="mt-1 flex items-center gap-2 text-[10px]">
              <span>보호자 전자서명</span>
              <img src={state.signatures[`guardian:${rid}:plan`].dataUrl} alt="보호자 서명" style={{ height: 36 }} />
              <span className="text-neutral-500">
                {state.signatures[`guardian:${rid}:plan`].signerName}({state.signatures[`guardian:${rid}:plan`].relation}) ·{' '}
                {state.signatures[`guardian:${rid}:plan`].signedAt.replace('T', ' ').slice(0, 19)} · {state.signatures[`guardian:${rid}:plan`].device}
              </span>
            </div>
          ) : null}
        </PrintSection>
      </PrintPage>,
    )

  /* ── 필요내용 선택 팝업 ── */
  const picker = pickGroup ? PLAN_AREAS.find((a) => a.label === pickGroup.area)?.groups.find((g) => g.label === pickGroup.group) : null
  const [picked, setPicked] = useState<string[]>([])
  const togglePick = (need: string) => setPicked((v) => (v.includes(need) ? v.filter((x) => x !== need) : [...v, need]))
  const commitPick = () => {
    if (!picker || !pickGroup) return
    const rows = picker.items
      .filter((i) => picked.includes(i.need))
      .map<CareItemPlan>((i) => ({
        key: `${pickGroup.group}-${i.need}-${Math.random().toString(36).slice(2, 6)}`,
        area: pickGroup.area,
        group: pickGroup.group,
        goal: picker.goal,
        need: i.need,
        detail: i.detail,
        cycle: i.cycle || '필요시',
        count: i.count || '-',
        minutes: i.minutes || '10',
        author: p.author,
        content: i.detail,
        freq: i.cycle,
        owner: p.author,
      }))
    addItems(rows)
    setPicked([])
    setPickGroup(null)
    setFlash(`${rows.length}개 필요내용을 계획에 추가했습니다. 저장을 눌러 반영하세요.`)
  }

  return (
    <>
      {embedded ? null : <EvalTabs />}
      {embedded ? null : (
        <PageHead
          no="1-1-5"
          title="급여제공계획"
          signScope={`${rid}|${p.from}`}
          desc="욕구사정 결과를 근거로 필요영역별 세부목표·필요내용·세부제공내용·주기·횟수·시간을 수립하고, 보호자 동의와 공단 통보까지 기록합니다."
          actions={
            <>
              <Btn onClick={() => go('assess')}>
                <Icon.history className="h-4 w-4" /> 욕구사정 보기
              </Btn>
              <Btn onClick={() => go('result')}>결과평가 →</Btn>
              <Badge tone={p.items.length ? 'brand' : 'warn'}>{p.items.length}개 제공내역</Badge>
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
        canWrite={access(state, 'plan').canWrite}
        canEdit={access(state, 'plan', p.author).canEdit}
        lockReason={`${access(state, 'plan').roleText}은(는) 이 계획서를 ${found ? '수정' : '작성'}할 권한이 없습니다 — 작성자 ${staffName(state, p.author)}. 5-4에서 조정합니다.`}
        meta={
          <>
            <span>
              적용기간 <b className="num text-ink-700">{p.from} ~ {p.to}</b>
            </span>
            <span>
              작성자 <b className="text-ink-700">{staffName(state, p.author)}</b>
            </span>
          </>
        }
        extra={
          <>
            {editing ? (
              <Btn size="sm" onClick={fillFromAssess} variant="ai">
                <Icon.sparkle className="h-3.5 w-3.5" /> 욕구사정으로 자동 채우기
              </Btn>
            ) : (
              <ApprovalRequest
                docKey={`plan-${rid}-${p.from}`}
                screen="plan"
                kind="계획 기안문"
                no="1-1-5"
                title={`${resident.name} 장기요양급여 제공계획`}
                summary={`${resident.grade} · ${p.from} ~ ${p.to} · ${p.items.length}개 제공내역 — ${p.goal || p.opinion || '목표 미작성'}`}
                rid={rid}
                disabled={!p.items.length}
                lockReason="제공내역을 먼저 작성한 뒤 결재에 올릴 수 있습니다."
              />
            )}
          </>
        }
      />


      {/* 기본 정보 */}
      <Card className="mb-2">
        <CardHead title="급여제공 계획서 기본정보" sub="적용기간·작성자·변경사유" icon={<Icon.doc />} />
        <div className="grid grid-cols-2 gap-0 border-t border-ink-200 sm:grid-cols-2 lg:grid-cols-4 [&>div]:border-b [&>div]:border-r [&>div]:border-ink-200 [&>div]:px-2 [&>div]:py-1.5 [&>div]:last:border-r-0">
          <Field label="적용기간 시작" required>
            {editing ? <Inp type="date" value={p.from} onChange={(v) => dm.patch({ from: v })} /> : <Ro value={p.from} />}
          </Field>
          <Field label="적용기간 종료" required>
            {editing ? <Inp type="date" value={p.to} onChange={(v) => dm.patch({ to: v })} /> : <Ro value={p.to} />}
          </Field>
          <Field label="작성일" required>
            {editing ? <Inp type="date" value={p.date} onChange={(v) => dm.patch({ date: v })} /> : <Ro value={p.date} />}
          </Field>
          <Field label="작성자명" required>
            {editing ? (
              <Sel value={p.author} onChange={(v) => dm.patch({ author: v })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
            ) : (
              <Ro value={`${staffName(state, p.author)} (${rolesTextOf(state.staff.find((s) => s.id === p.author))})`} />
            )}
          </Field>
          <Field label="급여제공 변경 사유">
            {editing ? (
              <Pick
                value={p.changeReason}
                ariaLabel="급여제공 변경 사유"
                size="sm"
                onPick={(v) => dm.patch({ changeReason: v })}
                options={[{ value: '', label: '해당 없음', tone: 'clear' }, ...CHANGE_REASONS.map((r) => ({ value: r, label: r }))]}
              />
            ) : (
              <Ro value={p.changeReason} empty="해당 없음" />
            )}
          </Field>
          <Field label="신체기능상태">
            <Ro value={p.posture || assessment?.form?.vals.bodyState || resident.posture} />
          </Field>
          <Field label="총괄확인자">
            {editing ? (
              <Sel value={p.supervisor} onChange={(v) => dm.patch({ supervisor: v })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
            ) : (
              <Ro value={`${staffName(state, p.supervisor)} (${rolesTextOf(state.staff.find((s) => s.id === p.supervisor))})`} />
            )}
          </Field>
          <Field label="기관장(대표자)">
            {editing ? (
              <Pick value={p.director} onPick={(v) => dm.patch({ director: v })} ariaLabel="기관장(대표자)" size="sm" options={state.staff.map((s) => ({ value: s.id, label: s.name }))} />
            ) : (
              <Ro value={staffName(state, p.director)} />
            )}
          </Field>
        </div>
      </Card>

      {/* 수급자 기초평가 정보 (자동 참조) */}
      <Card className="mb-2">
        <CardHead title="수급자 기초평가 정보" sub={`작성일 ${p.date} 이전 기초평가 · 욕구사정 자동 반영`} icon={<Icon.history />} right={<Btn size="sm" onClick={() => go('assess')}>욕구사정 열기</Btn>} />
        <div className="grid gap-3 p-4 lg:grid-cols-2">
          <div className="space-y-2">
            {['body', 'rehab', 'disease'].map((id) => {
              const s = ASSESS_SECTIONS.find((x) => x.id === id)
              const lines = summarizeSection(assessment?.form, id)
              if (!s) return null
              return (
                <div key={id} className="rounded-xl border border-ink-100 p-2.5">
                  <div className="mb-1 flex items-center justify-between text-[12.5px] font-bold text-ink-800">
                    <span>
                      {s.no}. {s.label.split(' (')[0]}
                    </span>
                    <Badge tone={lines.length ? 'brand' : 'gray'}>{lines.length ? `${lines.length}항목` : '미작성'}</Badge>
                  </div>
                  <p className="line-clamp-3 text-[12.5px] leading-relaxed text-ink-700">
                    {lines
                      .filter((l) => !/^(키|체중|혈압|체온|아들|딸|병원 연락처|기피식품 내용)/.test(l))
                      .map((l) => l.replace(': ', ' '))
                      .join(' · ') || '욕구사정 미작성'}
                  </p>
                </div>
              )
            })}
            <div className="rounded-xl border border-ink-100 p-2.5">
              <div className="mb-1 text-[12.5px] font-bold text-ink-800">욕구사정 총평</div>
              <p className="line-clamp-5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-700">
                {assessment?.form?.vals.summaryText || assessment?.needs.basis.summary || '총평 미작성'}
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="rounded-xl border border-ink-100 p-2.5 text-[12.5px] text-ink-800">
              <b className="text-ink-800">낙상위험도</b> {sum(state, rid, 'fall')}점 · <b className="text-ink-800">욕창위험도</b>{' '}
              {sum(state, rid, 'pressure')}점 · <b className="text-ink-800">인지기능</b> {sum(state, rid, 'cognition')}점
            </div>
            <Field label="목표">
              {editing ? (
                <Area value={p.goal} onChange={(v) => dm.patch({ goal: v })} rows={3} placeholder="이번 적용기간의 급여제공 목표" />
              ) : (
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-800">{p.goal || <span className="text-ink-500">—</span>}</p>
              )}
            </Field>
            <Field
              label="종합의견"
              right={editing ? <AIBtn label="AI 다듬기" onClick={() => setAiOpinion(true)} size="xs" /> : null}
            >
              {editing ? (
                <Area value={p.opinion} onChange={(v) => dm.patch({ opinion: v })} rows={4} placeholder="상태·욕구·제공 방향을 종합한 의견" />
              ) : (
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-800">{p.opinion || <span className="text-ink-500">—</span>}</p>
              )}
            </Field>
          </div>
        </div>
      </Card>

      {/* 섹션 탭 */}
      <div className="mb-2 flex flex-wrap items-center gap-1 rounded-lg border border-ink-300 bg-ink-100 p-1">
        {[{ label: '기본정보' }, ...PLAN_AREAS.map((a) => ({ label: a.label })), { label: '급여제공 변경' }].map((t) => (
          <button
            key={t.label}
            onClick={() => setTab(t.label)}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold transition',
              tab === t.label ? 'bg-white text-brand-800 shadow-sm ring-1 ring-ink-200' : 'text-ink-700 hover:bg-white/60 hover:text-ink-800',
            )}
          >
            {t.label}
            {t.label !== '기본정보' ? (
              <span className={cn('num rounded px-1 text-[11px] font-bold', areaCount(t.label) ? 'bg-brand-100 text-brand-700' : 'bg-ink-200/60 text-ink-600')}>
                {areaCount(t.label)}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === '기본정보' ? (
        <Card>
          <CardHead title="수립 · 통보 · 동의" sub="보호자에게 설명하고 동의를 받은 뒤 공단에 통보합니다" icon={<Icon.check />} />
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="공단 통보일">
              {editing ? <Inp type="date" value={p.noticeDate} onChange={(v) => dm.patch({ noticeDate: v })} /> : <Ro value={p.noticeDate} />}
            </Field>
            <Field label="동의일">
              {editing ? <Inp type="date" value={p.agreeDate} onChange={(v) => dm.patch({ agreeDate: v })} /> : <Ro value={p.agreeDate} />}
            </Field>
            <Field label="동의자">
              {editing ? <Inp value={p.agreeBy} onChange={(v) => dm.patch({ agreeBy: v })} placeholder="김상현" /> : <Ro value={p.agreeBy} />}
            </Field>
            <Field label="관계">
              {editing ? <Inp value={p.agreeRel} onChange={(v) => dm.patch({ agreeRel: v })} placeholder="자" /> : <Ro value={p.agreeRel} />}
            </Field>
            <Field label="휴대폰번호">
              {editing ? (
                <Inp value={p.agreePhone} onChange={(v) => dm.patch({ agreePhone: v })} placeholder="010-0000-0000" />
              ) : (
                <Ro value={p.agreePhone} />
              )}
            </Field>
            <Field label="비고" className="sm:col-span-2 lg:col-span-5">
              {editing ? <Area value={p.note} onChange={(v) => dm.patch({ note: v })} rows={2} /> : <Ro value={p.note} className="font-normal" />}
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-ink-100 bg-ink-50/50 px-4 py-2.5 text-[12.5px] text-ink-700">
            <Badge tone="brand">서명</Badge>
            <SigImage dataUrl={state.signatures[`guardian:${rid}:plan`]?.dataUrl} height={38} label="보호자 서명" />
            <GuardianSignButton
              rid={rid}
              docType="plan"
              docTitle="급여제공계획 동의"
              snapshot={docSnapshot(state, rid, 'plan')}
            />
            <span className="min-w-[180px] flex-1">
              보호자가 서명하면 이 서식의 동의 서명란에 이미지가 들어가고, 발송·열람·서명 증빙이 함께 보관됩니다.
            </span>
            {editing ? <Btn size="sm" onClick={fillFromAssess} variant="ai"><Icon.sparkle className="h-3.5 w-3.5" /> 수급자·욕구사정으로 기본정보 채우기</Btn> : null}
          </div>
        </Card>
      ) : tab === '급여제공 변경' ? (
        <Card>
          <CardHead
            title="급여제공 변경"
            sub="이전 계획 대비 바뀐 항목을 사유와 함께 기록합니다 (저장 시 자동 감지)"
            icon={<Icon.history />}
            right={<Badge tone={p.changes?.length ? 'warn' : 'gray'}>{p.changes?.length ?? 0}건</Badge>}
          />
          <div className="p-4">
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <Field label="변경 사유">
                <Ro value={p.changeReason} empty="선택 안 함" />
              </Field>
              <Field label="변경 기록일">
                <Ro value={p.date} />
              </Field>
            </div>
            {p.changes?.length ? (
              <div className="overflow-x-auto">
                <table className="grid-table min-w-[720px] text-[13px]">
                  <thead>
                    <tr className="border-b border-ink-200 text-left text-[12px] text-ink-700">
                      <th className="px-2 py-2">일자</th>
                      <th className="px-2 py-2">사유</th>
                      <th className="px-2 py-2">대상</th>
                      <th className="px-2 py-2">변경 전</th>
                      <th className="px-2 py-2">변경 후</th>
                      <th className="px-2 py-2">작성자</th>
                      {editing ? <th className="px-2 py-2" /> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {p.changes.map((c) => (
                      <tr key={c.id} className="border-b border-ink-100 align-top">
                        <td className="px-2 py-1.5 num">{c.date}</td>
                        <td className="px-2 py-1.5">{c.reason}</td>
                        <td className="px-2 py-1.5 font-semibold text-ink-800">{c.target}</td>
                        <td className="px-2 py-1.5 text-ink-700">{c.before}</td>
                        <td className="px-2 py-1.5 text-ink-700">{c.after}</td>
                        <td className="px-2 py-1.5">{staffName(state, c.author)}</td>
                        {editing ? (
                          <td className="px-2 py-1.5">
                            <button
                              onClick={() => dm.patch({ changes: (p.changes ?? []).filter((x) => x.id !== c.id) })}
                              className="rounded p-1 text-ink-500 hover:bg-danger-50 hover:text-danger-600"
                            >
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
              <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50/50 px-4 py-6 text-center text-[13.5px] text-ink-600">
                변경 내역이 없습니다. 제공내역을 추가·수정하고 저장하면 변경 기록이 자동으로 쌓입니다.
              </div>
            )}
            {editing ? (
              <div className="mt-3 rounded-xl border border-ink-200 bg-ink-50/40 p-3">
                <div className="mb-2 text-[13px] font-bold text-ink-700">변경 기록 직접 추가</div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="일자">
                    <Inp type="date" value={changeDraft.date} onChange={(v) => setChangeDraft({ ...changeDraft, date: v })} />
                  </Field>
                  <Field label="사유">
                    <Pick
                      value={changeDraft.reason}
                      ariaLabel="변경 사유"
                      size="sm"
                      onPick={(v) => setChangeDraft({ ...changeDraft, reason: v })}
                      options={CHANGE_REASONS.map((x) => ({ value: x, label: x }))}
                    />
                  </Field>
                  <Field label="대상">
                    <Inp value={changeDraft.target} onChange={(v) => setChangeDraft({ ...changeDraft, target: v })} placeholder="예) 신체활동지원(1) · 세면하기" />
                  </Field>
                  <Field label="작성자">
                    <Sel value={changeDraft.author} onChange={(v) => setChangeDraft({ ...changeDraft, author: v })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
                  </Field>
                  <Field label="변경 전" className="sm:col-span-2">
                    <Inp value={changeDraft.before} onChange={(v) => setChangeDraft({ ...changeDraft, before: v })} />
                  </Field>
                  <Field label="변경 후" className="sm:col-span-2">
                    <Inp value={changeDraft.after} onChange={(v) => setChangeDraft({ ...changeDraft, after: v })} />
                  </Field>
                </div>
                <Btn
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    if (!changeDraft.target.trim()) {
                      setFlash('변경 대상을 입력해 주세요.')
                      return
                    }
                    dm.patch({
                      changes: [...(p.changes ?? []), { ...changeDraft, id: `c${Date.now()}`, reason: changeDraft.reason || '기타' }],
                    })
                    setChangeDraft({ ...changeDraft, target: '', before: '', after: '' })
                    setFlash('변경 기록을 추가했습니다. 저장을 눌러 반영하세요.')
                  }}
                >
                  <Icon.plus className="h-3.5 w-3.5" /> 기록 추가
                </Btn>
              </div>
            ) : null}
            <p className="mt-3 text-[12.5px] leading-relaxed text-ink-600">
              변경 사유는 결과평가(반기)·상담·사례관리에서 발생한 변경을 구분하기 위해 케어포와 같은 목록(급여제공 결과평가 / 상담관리 / 사례관리 / 기타)을 사용합니다.
            </p>
          </div>
        </Card>
      ) : (
        <AreaSection
          areaLabel={tab}
          items={byArea(tab)}
          editing={editing}
          staffOptions={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
          onAdd={() => setPickGroup({ area: tab, group: PLAN_AREAS.find((a) => a.label === tab)?.groups[0].label ?? '' })}
          onSet={setItem}
          onDelete={(key) => dm.patch({ items: p.items.filter((i) => i.key !== key) })}
          onAi={(idx) => setAiRow(idx)}
          onQuickAdd={(group, need) => {
            const g = PLAN_AREAS.find((x) => x.label === tab)?.groups.find((x) => x.label === group)
            const def = g?.items.find((i) => i.need === need)
            if (!g || !def) return
            addItems([
              {
                key: `${group}-${Date.now()}`,
                area: tab,
                group,
                goal: g.goal,
                need: def.need,
                detail: def.detail,
                cycle: def.cycle || '필요시',
                count: def.count || '-',
                minutes: def.minutes || '10',
                author: p.author,
                content: def.detail,
                freq: def.cycle,
                owner: p.author,
              },
            ])
          }}
        />
      )}

      {editing ? (
        <div className="sticky bottom-3 z-10 mt-3 flex items-center justify-between gap-3 rounded-xl border border-brand-300 bg-white/95 px-4 py-2.5 shadow-lift backdrop-blur">
          <span className="text-[13px] font-semibold text-ink-800">
            수정 중 · 제공내역 {p.items.length}개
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

      {/* 필요내용 선택 */}
      <Modal
        open={Boolean(pickGroup)}
        onClose={() => setPickGroup(null)}
        title="장기요양 필요내용 추가"
        sub={pickGroup ? `${pickGroup.area} · ${pickGroup.group}` : ''}
        size="lg"
        footer={
          <>
            <Btn onClick={() => setPickGroup(null)}>닫기</Btn>
            <Btn variant="primary" onClick={commitPick} disabled={!picked.length}>
              선택한 {picked.length}개 추가
            </Btn>
          </>
        }
      >
        <div className="mb-3 flex flex-wrap gap-1">
          {(PLAN_AREAS.find((a) => a.label === pickGroup?.area)?.groups ?? []).map((g) => (
            <button
              key={g.id}
              onClick={() => {
                setPicked([])
                setPickGroup({ area: pickGroup?.area ?? '', group: g.label })
              }}
              className={cn(
                'rounded-lg border px-2 py-1 text-[12.5px] font-semibold transition',
                pickGroup?.group === g.label ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:text-ink-800',
              )}
            >
              {g.label}
            </button>
          ))}
        </div>
        <div className="rounded-xl border border-ink-100">
          <div className="border-b border-ink-100 bg-ink-50/60 px-3 py-2 text-[12.5px] font-bold text-ink-800">세부목표 · {picker?.goal}</div>
          <div className="divide-y divide-ink-100">
            {(picker?.items ?? []).map((i) => (
              <label key={i.need} className="flex cursor-pointer items-start gap-2 px-3 py-2 hover:bg-brand-50/40">
                <input type="checkbox" checked={picked.includes(i.need)} onChange={() => togglePick(i.need)} className="mt-0.5 h-3.5 w-3.5 accent-brand-600" />
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold text-ink-800">{i.need}</span>
                  <span className="block text-[12.5px] leading-relaxed text-ink-700">{i.detail}</span>
                  <span className="mt-0.5 block text-[11.5px] text-ink-600">
                    기본 주기 {i.cycle || '—'} · {i.count || '—'}회 · {i.minutes || '—'}분
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>
      </Modal>

      <AIDialog
        open={aiRow !== null}
        title="세부제공내용 다듬기"
        before={aiRow !== null ? p.items[aiRow]?.detail ?? '' : ''}
        after={polish(aiRow !== null ? p.items[aiRow]?.detail ?? '' : '', 'record')}
        onApply={(v) => {
          if (aiRow !== null) setItem(p.items[aiRow].key, { detail: v })
          setAiRow(null)
        }}
        onClose={() => setAiRow(null)}
      />
      <AIDialog
        open={aiOpinion}
        title="종합의견 다듬기"
        before={p.opinion}
        after={polish(p.opinion, 'record')}
        onApply={(v) => {
          dm.patch({ opinion: v })
          setAiOpinion(false)
        }}
        onClose={() => setAiOpinion(false)}
      />
    </>
  )
}

function sum(state: ReturnType<typeof useStore>['state'], rid: string, key: 'fall' | 'pressure' | 'cognition') {
  const a = state.assessments[rid]?.[0]
  return Object.values(a?.[key] ?? {}).reduce((x, y) => x + (y || 0), 0)
}

/* ───────────── 영역별 제공내역 표 ───────────── */
function AreaSection({
  areaLabel,
  items,
  editing,
  staffOptions,
  onAdd,
  onSet,
  onDelete,
  onAi,
  onQuickAdd,
}: {
  areaLabel: string
  items: CareItemPlan[]
  editing: boolean
  staffOptions: { value: string; label: string }[]
  onAdd: () => void
  onSet: (key: string, patch: Partial<CareItemPlan>) => void
  onDelete: (key: string) => void
  onAi: (idx: number) => void
  onQuickAdd: (group: string, need: string) => void
}) {
  const area = PLAN_AREAS.find((a) => a.label === areaLabel)
  const groups = area?.groups ?? []

  return (
    <Card>
      <CardHead
        title={`필요영역 · ${areaLabel}`}
        sub={area?.hint}
        icon={<Icon.check />}
        right={
          <>
            <Badge tone={items.length ? 'brand' : 'gray'}>{items.length}개 제공내역</Badge>
            {editing ? (
              <Btn size="sm" onClick={onAdd}>
                <Icon.plus className="h-3.5 w-3.5" /> 장기요양 필요내용 추가
              </Btn>
            ) : null}
          </>
        }
      />
      {items.length ? (
        <div className="overflow-x-auto p-3">
          <table className="grid-table min-w-[1040px]">
            <thead>
              <tr className="border-b border-ink-200 text-left text-[12px] text-ink-700">
                <th className="w-[190px] px-2 py-2 font-semibold">장기요양 세부목표</th>
                <th className="w-[120px] px-2 py-2 font-semibold">급여항목</th>
                <th className="w-[168px] px-2 py-2 font-semibold">장기요양 필요내용</th>
                <th className="px-2 py-2 font-semibold">세부제공내용</th>
                <th className="w-[74px] px-2 py-2 font-semibold">주기</th>
                <th className="w-[58px] px-2 py-2 font-semibold">횟수</th>
                <th className="w-[62px] px-2 py-2 font-semibold">시간(분)</th>
                <th className="w-[96px] px-2 py-2 font-semibold">작성자명</th>
                {editing ? <th className="w-[40px]" /> : null}
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => (
                <tr key={it.key} className="border-b border-ink-100 align-top">
                  <td className="px-1.5 py-1">
                    {editing ? (
                      <Area value={it.goal} onChange={(v) => onSet(it.key, { goal: v })} rows={2} className="!text-[13px]" />
                    ) : (
                      <span className="block whitespace-pre-wrap text-[13px] leading-relaxed text-ink-700">{it.goal || '—'}</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1">
                    {editing ? (
                      <Sel
                        value={it.group}
                        onChange={(v) => {
                          const g = groups.find((x) => x.label === v)
                          onSet(it.key, { group: v, goal: g?.goal ?? it.goal })
                        }}
                        options={groups.map((g) => ({ value: g.label, label: g.label }))}
                        className="!text-[13px]"
                      />
                    ) : (
                      <span className="text-[13px] font-semibold text-ink-800">{it.group || '—'}</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1">
                    {editing ? (
                      <Sel
                        value={it.need}
                        onChange={(v) => {
                          const g = groups.find((x) => x.label === it.group)
                          const def = g?.items.find((x) => x.need === v)
                          onSet(it.key, {
                            need: v,
                            detail: def?.detail ?? it.detail,
                            cycle: def?.cycle || it.cycle,
                            count: def?.count || it.count,
                            minutes: def?.minutes || it.minutes,
                          })
                        }}
                        options={[
                          { value: it.need, label: it.need || '선택' },
                          ...((groups.find((x) => x.label === it.group)?.items ?? []).filter((x) => x.need !== it.need).map((x) => ({ value: x.need, label: x.need }))),
                        ]}
                        className="!text-[13px]"
                      />
                    ) : (
                      <span className="text-[13px] font-semibold text-ink-800">{it.need || '—'}</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1">
                    {editing ? (
                      <div className="flex items-start gap-1">
                        <Area value={it.detail} onChange={(v) => onSet(it.key, { detail: v })} rows={2} className="!text-[13px]" />
                        <button onClick={() => onAi(idx)} className="mt-0.5 shrink-0 rounded border border-violet-200 bg-violet-50 p-1 text-violet-600" title="AI 다듬기">
                          <Icon.sparkle className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <span className="block text-[13px] leading-relaxed text-ink-700">{it.detail || '—'}</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1">
                    {editing ? (
                      <InlinePick ariaLabel="주기" className="w-full" value={it.cycle} onPick={(v) => onSet(it.key, { cycle: v })} options={CYCLE_OPTS} />
                    ) : (
                      <span className="text-[13px]">{it.cycle || '—'}</span>
                    )}
                  </td>
                  <td className="px-1.5 py-1">
                    {editing ? <Inp value={it.count} onChange={(v) => onSet(it.key, { count: v })} className="!text-[13px]" /> : <span className="num text-[13px]">{it.count || '—'}</span>}
                  </td>
                  <td className="px-1.5 py-1">
                    {editing ? <Inp value={it.minutes} onChange={(v) => onSet(it.key, { minutes: v })} className="!text-[13px]" /> : <span className="num text-[13px]">{it.minutes || '—'}</span>}
                  </td>
                  <td className="px-1.5 py-1">
                    {editing ? (
                      <Sel value={it.author} onChange={(v) => onSet(it.key, { author: v })} options={staffOptions} className="!text-[13px]" />
                    ) : (
                      <span className="text-[13px]">{it.author || '—'}</span>
                    )}
                  </td>
                  {editing ? (
                    <td className="px-1 py-1">
                      <button onClick={() => onDelete(it.key)} className="rounded p-1 text-ink-500 hover:bg-danger-50 hover:text-danger-600" title="삭제">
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
            <p className="text-[13.5px] font-semibold text-ink-800">{areaLabel} 영역에 제공내역이 없습니다.</p>
            <p className="mt-1 text-[12.5px] text-ink-600">
              {editing ? '급여항목을 골라 필요내용을 추가하세요.' : '[수정]을 누르면 필요내용을 추가할 수 있습니다.'}
            </p>
            {editing ? (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => onQuickAdd(g.label, g.items[0].need)}
                    className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[12.5px] font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
                  >
                    + {g.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
      <div className="border-t border-ink-100 bg-ink-50/40 px-4 py-2 text-[12px] text-ink-600">
        필요영역·세부목표·필요내용·세부제공내용·주기·횟수·시간은 공단 급여제공계획 연동 양식(아름다운요양원 2026 양식)과 같은 항목입니다 · 현재 영역 {areaOfGroup(items[0]?.group ?? '') === areaLabel ? '' : ''}
        {items.length}건
      </div>
    </Card>
  )
}
