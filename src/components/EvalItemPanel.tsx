import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../lib/store'
import { Icon } from '../components/ui'
import { cn } from '../lib/cn'
import { staffName } from '../lib/office'
import { fmtKo, todayISO } from '../lib/date'
import type { EvalPrepItem } from '../data/evalPrep'
import type { ManualItem } from '../data/evalManual'
import type { EvalFormDef } from '../data/evalForms'
import { formOf, primaryFormOf, selfFormOf } from '../data/evalForms'
import type { EvalStatus } from '../lib/evalStatus'
import { isResultForm, nextSubState, subChecksOf, subKey, orgFormTitle, type SubState } from '../lib/evalForms'
import { resolveKickList, type KickState } from '../lib/evalKicks'
import { itemScoreOf } from '../lib/evalScore'
import { EvalCutline, EvalFirstYear } from './EvalCutline'
import { EvalInfographic } from './EvalInfographic'
import { type EvalKick } from '../data/evalKicks'
import { menuText } from '../data/catalog'
import { CommitteeSignPanel } from './CommitteeSign'
import { EvalCheckList } from './EvalCheckList'
import { GrievanceTriple } from './GrievanceTriple'
import { StaffRightsNotice } from './StaffRightsNotice'
import { DisasterTriple } from './DisasterTriple'
import { FacilitySafety } from './FacilitySafety'
import { MedicalService } from './MedicalService'
import { WeightManage } from './WeightManage'
import { VaccineSummary } from './VaccineSummary'
import { WoundHeal } from './WoundHeal'

/* ────────────────────────────────────────────────────────────
 * 지표 행을 눌렀을 때 그 줄 아래에서 열리는 패널 — 네이버식으로 단순하게
 *   ① [작성]·[수정] (인쇄가 필요한 공단서식만 [출력], 첨부·체크 중심 서식은 [결과 보기])
 *   ② 필수 확인사항 + [저장]
 *   ③ 감점 방지 — 누르면 확인, 다시 누르면 해제
 *   ④ 평가자가 확인하는 것(매뉴얼 원문)
 *  · 배지의 '자체' 표기는 지표번호-순번(2-1, 3-1)으로만 쓴다.
 *  · 설명 줄·보조 단추('칸으로', '보강 필요')·상태 칩은 세우지 않는다.
 * ──────────────────────────────────────────────────────────── */

/* 액션 버튼 색 — 역할마다 하나씩 (케어온 1~3번 화면의 솔리드 버튼 톤) */
type ActTone = 'write' | 'edit' | 'save' | 'print' | 'result'
const ACT_STYLE: Record<ActTone, string> = {
  write: 'bg-brand-600 hover:bg-brand-700 focus-visible:ring-brand-300',
  edit: 'bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-300',
  save: 'bg-emerald-700 hover:bg-emerald-800 focus-visible:ring-emerald-300',
  print: 'bg-hq-800 hover:bg-hq-900 focus-visible:ring-hq-300',
  /* 결과 보기 — 계획·결과·보고서·확인 사항을 한 번에 보는 자리(짙은 청록) */
  result: 'bg-teal-700 hover:bg-teal-800 focus-visible:ring-teal-300',
}

function ActBtn({
  tone,
  icon,
  children,
  onClick,
  title,
  small,
  dim,
}: {
  tone: ActTone
  icon?: ReactNode
  children: ReactNode
  onClick: () => void
  title?: string
  small?: boolean
  /** 아직 저장할 것이 없을 때 — 자리는 지키고 눈만 낮춘다 */
  dim?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-bold text-white shadow-sm transition focus:outline-none focus-visible:ring-2',
        small ? 'h-8 px-3 text-[13px]' : 'h-9 min-w-[68px] px-4 text-[13px]',
        ACT_STYLE[tone],
        dim && 'opacity-45 saturate-50',
      )}
    >
      {icon}
      {children}
    </button>
  )
}

const SUB_STYLE: Record<SubState, { box: string }> = {
  확인: { box: 'border-brand-600 bg-brand-600 text-white' },
  '해당 없음': { box: 'border-ink-400 bg-ink-300 text-white' },
  미확인: { box: 'border-ink-300 bg-white text-transparent' },
}

const KICK_STYLE: Record<KickState, { dot: string; text: string }> = {
  불인정: { dot: 'bg-danger-500', text: 'text-danger-700' },
  위험: { dot: 'bg-danger-500', text: 'text-danger-600' },
  주의: { dot: 'bg-warn-500', text: 'text-warn-700' },
  미확인: { dot: 'bg-ink-300', text: 'text-ink-700' },
  통과: { dot: 'bg-brand-500', text: 'text-brand-700' },
}

/* 지표 패널 안에서 따로 체크하는 묶음 — 4번 직원교육의 점검표(915)처럼 항목마다 하나씩 */
const CHECK_GROUP: Record<number, { formNo: number; title: string; hint?: string }> = {
  4: {
    formNo: 915,
    title: '직원교육 확인 사항',
    hint: '급여제공지침 등 13개 항목 비치 + 운영규정·급여제공지침 교육(면담) + 신규 직원 7일 이내 전체 교육(면담) — 항목마다 따로 확인',
  },
}

/* 8번 질향상노력 — 하위 점검 줄 오른쪽에 붙는 [작성]/[수정] 서식 (MYBOX 실서식) */
const QI_FORM: Record<string, number> = { '④': 926, '⑤': 927 }

export function EvalItemPanel({
  item,
  st,
  manual,
  onWrite,
  onIssue,
  onResult,
  onJump,
  onLedger,
  onKickGo,
  onRequest,
}: {
  item: EvalPrepItem
  st: EvalStatus
  manual: ManualItem
  onWrite: (form: EvalFormDef) => void
  onIssue: (form: EvalFormDef) => void
  /** 첨부·체크 중심 서식 — 계획 → 결과 → 보고서 → 확인 사항 통합 미리보기 */
  onResult: (form: EvalFormDef) => void
  /** 열람 및 서명 요청 — 직원건강관리(49)·직원교육(50)·운영위원회(8) 서류 */
  onRequest?: (form: EvalFormDef) => void
  onJump: (rid?: string) => void
  onLedger: () => void
  /** 킥의 동선 — 서식 쓰기 또는 연결 화면으로 이동 */
  onKickGo: (kick: EvalKick) => void
}) {
  const { state, update, setFlash } = useStore()

  const sub = subChecksOf(state, manual)
  /* 필수 확인사항은 고친 뒤 [저장]으로 남긴다 — 조회 중에는 저장본 그대로 보인다 */
  const savedSig = sub.list.map((s) => s.state).join('|')
  const [draft, setDraft] = useState<Record<number, SubState>>(() => Object.fromEntries(sub.list.map((s) => [s.idx, s.state])))
  useEffect(() => {
    setDraft(Object.fromEntries(subChecksOf(state, manual).list.map((s) => [s.idx, s.state])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.no, savedSig])

  const stateOf = (idx: number) => draft[idx] ?? sub.list[idx]?.state ?? '미확인'
  const dirty = sub.list.some((s) => stateOf(s.idx) !== s.state)
  const doneDraft = sub.list.filter((s) => stateOf(s.idx) === '확인').length
  const naDraft = sub.list.filter((s) => stateOf(s.idx) === '해당 없음').length
  const allDraft = sub.total > 0 && doneDraft + naDraft === sub.total

  const kicks = resolveKickList(state, todayISO(), item.no)
  /* 만점 컷라인 — 이 지표가 몇 점이고 지금 몇 점인가 (A안) */
  const score = itemScoreOf(state, todayISO(), manual, st)
  /* 하위 점검은 매뉴얼 기호 순으로 보여 준다 — 저장 키(idx)는 배열 위치 그대로 */
  const SYM = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮'
  const ordered = [...sub.list].sort((a, b) => {
    const x = SYM.indexOf(a.m)
    const y = SYM.indexOf(b.m)
    return (x < 0 ? 99 : x) - (y < 0 ? 99 : y)
  })
  const kickBlocked = kicks.filter((x) => x.state === '위험' || x.state === '불인정').length
  const kickOpen = kicks.filter((x) => x.state === '미확인').length
  /* 5번은 직원이 5-5 자가 문진에서 올린 건강진단 결과통보서(5-self:직N)도 함께 센다 */
  const selfFiles =
    item.no === 5
      ? Object.entries(state.evalAttach ?? {})
          .filter(([k]) => k.startsWith('5-self:'))
          .flatMap(([, v]) => v)
      : []
  const files = [
    ...(state.evalAttach?.[String(item.no)] ?? (state.evalFiles[String(item.no)] ? [state.evalFiles[String(item.no)]] : [])),
    ...selfFiles,
  ]
  const per = st.per
  const missing = per ? state.residents.filter((r) => r.status !== '퇴소' && per[r.id] === false) : []

  const toggle = (idx: number) => setDraft((p) => ({ ...p, [idx]: nextSubState(stateOf(idx)) }))

  const saveSubs = () => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO())
    update((d) => {
      const map = d.evalSubChecks ?? {}
      sub.list.forEach((s) => {
        const next = stateOf(s.idx)
        if (next === s.state) return
        const k = subKey(item.no, s.idx)
        if (next === '미확인') delete map[k]
        else map[k] = { mark: next, at, by }
      })
      d.evalSubChecks = map
    })
    setFlash(`필수 확인사항 ${manual.subs.length}개를 저장했습니다 — 판정에 바로 반영됩니다.`)
  }

  const toggleKick = (kick: EvalKick) => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO())
    update((d) => {
      d.evalKicks = d.evalKicks ?? {}
      /* 누를 때마다 확인 ↔ 해제 두 단계만 — 느낌표(위험)는 따로 보강이 필요할 때만 남긴다 */
      if (d.evalKicks[kick.id]?.state === '확인') delete d.evalKicks[kick.id]
      else d.evalKicks[kick.id] = { state: '확인', at, by }
    })
  }

  const primary = primaryFormOf(item.no, manual.forms)
  const otherForms = manual.forms.map((n) => n).filter((n) => n !== primary?.form.no)
  const own = selfFormOf(item.no)
  const ledgerLabel = manual.ledger.replace(/\(.*?\)/g, '').trim()

  /* 이 지표에서 주로 쓰는 서류 — 주 서식 + 그 밖의 공단서식 + 자체 서식(중복 제거) */
  const mainForms = useMemo(() => {
    const list: { form: EvalFormDef; main: boolean }[] = []
    if (primary) list.push({ form: primary.form, main: true })
    otherForms.forEach((n) => {
      const fo = formOf(n)
      if (fo && !list.some((x) => x.form.no === fo.no)) list.push({ form: fo, main: false })
    })
    if (own && !list.some((x) => x.form.no === own.no)) list.push({ form: own, main: false })
    return list
  }, [primary?.form.no, own?.no, manual.forms.join(',')])

  /* 이미 쓴 서류가 있으면 [작성] 대신 [수정] */
  const writtenNo = new Set(
    (state.evalFormDocs ?? []).filter((d) => d.itemNo === item.no).map((d) => d.formNo),
  )
  /* 현장·면담 지표는 서류를 보는 지표가 아니다 — 체크박스 목록만 바로 보여 준다.
   * 6번은 고충처리 3요소 카드가 서류·현장 확인을 한곳에서 맡는다(같은 줄이 두 번 보이지 않게). */
  const isField = manual.mode === 'field'
  const docsInCard = item.no === 6
  /* 8·11·12번은 지표마다 서류 카드 대신 전용 3요소/2줄 카드를 쓴다(2026-12-05 사용자 지시)
   *  — 8번은 ①~③·⑥ 전산 확인이라 상단 '서류 작성·출력' 카드를 두지 않는다. */
  const ownCardItem = item.no === 7 || item.no === 8 || item.no === 11 || item.no === 12
  /* 34·35·36·37·40번도 전용 카드가 서류 목록을 대신한다(2026-12-05 지시). */
  const customCardItem = item.no === 34 || item.no === 35 || item.no === 36 || item.no === 37 || item.no === 40
  const hideDocsCard = isField || docsInCard || ownCardItem || customCardItem
  const checkGroup = CHECK_GROUP[item.no]

  return (
    <div className="border-t border-ink-200 bg-ink-50/60 px-2 py-3 sm:px-4" data-panel-item={item.no}>
      {/* ⓪ 만점 컷라인 — 기준별 배점·부분점수 규칙·적용기간·특례 + 지금 몇 점인가 (2026-12-13 A안) */}
      <EvalCutline manual={manual} score={score} dirty={dirty} />
      <EvalFirstYear manual={manual} state={state} />

      {/* ① 서류 — [작성]·[수정] (인쇄가 필요한 공단서식만 [출력]) */}
      {!hideDocsCard ? (
        <div className="overflow-hidden rounded-xl border border-ink-200 bg-white" data-docs-card={item.no}>
          <div className="flex items-center gap-2 border-b border-ink-100 px-3 py-1.5">
            <span className="text-[13px] font-bold text-ink-700">서류</span>
            <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11px] font-bold text-ink-700">{mainForms.length}</span>
            {files.length ? (
              /* 2026-12-06 — 작성 창의 3단 첨부 카드(계획=초록 · 결과=파랑 · 보고서=앰버)와 같은 색 점을 붙여
               *  지표 패널에서도 어느 칸이 차 있는지 같은 색으로 읽히게 한다. */
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-ink-700">
                <span className="num font-bold text-ink-800">첨부 {files.length}건</span>
                {([
                  ['plan', '계획', 'bg-emerald-500'],
                  ['result', '결과', 'bg-blue-500'],
                  ['report', '보고서', 'bg-amber-500'],
                ] as const).map(([slot, label, dot]) => {
                  const n = files.filter((f) => (f.slot ?? 'report') === slot).length
                  return (
                    <span key={slot} className="inline-flex items-center gap-1">
                      <span className={cn('h-1.5 w-1.5 rounded-full', n ? dot : 'bg-ink-200')} />
                      {label} <b className={cn('num', n ? 'text-ink-700' : 'text-ink-500')}>{n}</b>
                    </span>
                  )
                })}
                {files.some((f) => f.slot === 'photo') ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-ink-400" />사진{' '}
                    <b className="num text-ink-700">{files.filter((f) => f.slot === 'photo').length}</b>
                  </span>
                ) : null}
              </span>
            ) : null}
            <button
              type="button"
              onClick={onLedger}
              title={item.menuKey ? `${menuText(item.menuKey, item.menu)} 화면으로 이동` : '서류함으로 이동'}
              className="ml-auto inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-ink-600 hover:text-brand-700"
            >
              {ledgerLabel || '서류함'} <Icon.chevron className="h-3 w-3" />
            </button>
          </div>

          <div className="divide-y divide-ink-100">
            {mainForms.map(({ form }, idx) => (
              <div key={form.no} className="flex items-center gap-2 px-3 py-2" data-form-row={form.no}>
                <span
                  className="num grid h-6 min-w-[28px] shrink-0 place-items-center rounded-md bg-ink-100 px-1 text-[11.5px] font-extrabold text-ink-800"
                  title={`${item.no}번 지표의 ${idx + 1}번째 서류`}
                >
                  {item.no}-{idx + 1}
                </span>
                <span className="min-w-0 flex-1 break-keep text-[13.5px] font-semibold leading-snug text-ink-800" title={orgFormTitle(form, state)}>
                  {orgFormTitle(form, state)}
                </span>
                {!form.self ? (
                  <span className="hidden shrink-0 text-[11px] font-semibold text-ink-600 sm:inline">공단서식 {form.no}</span>
                ) : null}
                <div className="flex shrink-0 items-center gap-1.5">
                  {writtenNo.has(form.no) ? (
                    <ActBtn tone="edit" small onClick={() => onWrite(form)} title="이미 쓴 서류를 고칩니다">
                      <Icon.pen className="h-3.5 w-3.5" /> 수정
                    </ActBtn>
                  ) : (
                    <ActBtn tone="write" small onClick={() => onWrite(form)} title="이 서류를 새로 씁니다">
                      <Icon.plus className="h-3.5 w-3.5" /> 작성
                    </ActBtn>
                  )}
                  {isResultForm(form) ? (
                    <ActBtn
                      tone="result"
                      small
                      onClick={() => onResult(form)}
                      title="계획 → 결과 → 보고서 → 확인 사항을 한 화면에서 보고 인쇄합니다"
                    >
                      <Icon.doc className="h-3.5 w-3.5" /> 결과 보기
                    </ActBtn>
                  ) : (
                    <>
                      {!form.noPrint ? (
                        <ActBtn tone="print" small onClick={() => onIssue(form)} title="원본 양식으로 미리 보고 인쇄합니다">
                          <Icon.print className="h-3.5 w-3.5" /> 출력
                        </ActBtn>
                      ) : null}
                      {/* 원본 점검표·조사표(930·932·49)는 표 입력을 지키되 [결과 보기]도 함께 준다 */}
                      {form.keepFields ? (
                        <ActBtn
                          tone="result"
                          small
                          onClick={() => onResult(form)}
                          title="첨부한 파일과 확인 사항을 한 화면에서 봅니다"
                        >
                          <Icon.doc className="h-3.5 w-3.5" /> 결과 보기
                        </ActBtn>
                      ) : null}
                    </>
                  )}
                  {onRequest && [8, 49, 50].includes(form.no) ? (
                    <ActBtn
                      tone="write"
                      small
                      onClick={() => onRequest(form)}
                      title="직원·운영위원에게 보내 열람·서명(또는 양식 작성)을 받습니다"
                    >
                      <Icon.pen className="h-3.5 w-3.5" /> 서명 요청
                    </ActBtn>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 현장·면담 지표의 머리 — 서류 카드 대신 이 한 줄만 */}
      {isField ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-manual-200 bg-manual-50/60 px-3 py-2">
          <span className="grid h-5 w-5 place-items-center rounded-md bg-manual-600 text-white">
            <Icon.check className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13.5px] font-extrabold text-ink-800">현장·면담 확인</span>
          <span className="text-[12px] text-ink-800">{manual.period} · 서류가 아니라 눈으로 보고 물어서 확인하는 지표입니다</span>
          <span className="ml-auto rounded bg-white px-1.5 py-[1px] text-[11.5px] font-bold text-manual-700 ring-1 ring-manual-200">
            확인 {sub.done}/{sub.total}
          </span>
        </div>
      ) : null}

      {/* 운영위원 개인별 서명 등록 — 3번 운영위원회 */}
      {item.no === 3 ? <CommitteeSignPanel /> : null}

      {/* 6번 직원권익향상 — 고충처리 3요소(지침·대장·현장 확인) */}
      {item.no === 6 ? <GrievanceTriple itemNo={item.no} onWrite={onWrite} onIssue={onIssue} onResult={onResult} onLedger={onLedger} /> : null}

      {/* 7번 직원인권보호 ③ — 1-1-3 직원 인권보호 안내·서약서와 실시간 연동 */}
      {item.no === 7 ? <StaffRightsNotice itemNo={item.no} /> : null}

      {/* 11번 재난상황대응 — 매뉴얼·훈련일지·현장 시연 3요소 */}
      {item.no === 11 ? <DisasterTriple itemNo={item.no} onWrite={onWrite} onIssue={onIssue} onResult={onResult} /> : null}

      {/* 12번 시설안전 — 12-1 소방 / 12-2 전기·가스 / 12-3 법정점검·부적합 조치 */}
      {item.no === 12 ? <FacilitySafety itemNo={item.no} onWrite={onWrite} onIssue={onIssue} onResult={onResult} /> : null}

      {/* 34번 간호 및 의료서비스 — 보관 확인(10·65) · 의료적 조치 · 연계기록지(94) */}
      {item.no === 34 ? <MedicalService itemNo={item.no} onWrite={onWrite} onIssue={onIssue} onResult={onResult} /> : null}

      {/* 35번 체중관리 — 3-1 확인 · 급감 조치 · 특수 체중계 */}
      {item.no === 35 ? <WeightManage /> : null}

      {/* 36번 백신 접종률 — 어르신·직원 접종률 자동 집계 */}
      {item.no === 36 ? <VaccineSummary onWrite={onWrite} /> : null}

      {/* 37번 욕창 회복관리 — 욕창 치유율 산출표(자동 채움) */}
      {item.no === 37 ? <WoundHeal itemNo={item.no} onWrite={onWrite} /> : null}

      {/* 40번 서비스 만족도 유선조사 — 공단이 직접 조사하는 지표라 기관 서류가 없다 */}
      {item.no === 40 ? (
        <div className="overflow-hidden rounded-xl border border-ink-200 bg-white" data-nodoc-item="40">
          <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-3 py-1.5">
            <span className="text-[13px] font-bold text-ink-700">기관 서류 없음 — 공단 유선 조사</span>
            <span className="ml-auto text-[11.5px] text-ink-600">{manual.period}</span>
          </div>
          <div className="px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-700">
            공단이 <b>보호자에게 직접 전화</b>해 친절도·청결도·전반 만족도를 묻는 지표입니다. 기관이 작성·출력하거나 보관할 서류는 없습니다.
            <div className="mt-1 text-[11.5px] text-ink-700">평가위원이 보는 것 — 평소 보호자 상담·안내(1-4 상담일지)와 정보 게시(7-8)가 유선 응답에 그대로 나타납니다.</div>
          </div>
        </div>
      ) : null}

      {/* ② 판정 한 줄 */}
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5 text-[12.5px]">
        <Icon.alert className="mt-[2px] h-3.5 w-3.5 shrink-0 text-ink-500" />
        <span className="min-w-0 flex-1 basis-[calc(100%-1.5rem)] break-keep font-medium text-ink-800 sm:basis-0">{st.note}</span>
        {st.due && st.verdict !== '충족' ? (
          <span className="num shrink-0 font-bold text-warn-700">다음 기한 {fmtKo(st.due)}</span>
        ) : null}
      </div>

      {/* ②-1 미완료 어르신 — 이름을 그대로 (누르면 그 기록 화면) */}
      {per ? (
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5">
          {missing.length ? (
            <>
              <span className="text-[12px] font-bold text-danger-600">미완료 {missing.length}명</span>
              {missing.slice(0, 8).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onJump(r.id)}
                  title={`${r.name} · ${item.title} 기록 화면으로 이동`}
                  className="text-[12px] font-semibold text-danger-700 underline decoration-danger-200 underline-offset-2 hover:decoration-danger-500"
                >
                  {r.name}
                </button>
              ))}
              {missing.length > 8 ? (
                <button onClick={() => onJump()} className="text-[12px] font-semibold text-ink-700 underline underline-offset-2">
                  외 {missing.length - 8}명
                </button>
              ) : null}
            </>
          ) : (
            <span className="text-[12px] font-semibold text-brand-700">대상 어르신 모두 완료</span>
          )}
        </div>
      ) : null}

      {/* ③ 필수 확인사항 — 누르면 확인(녹색), 다시 누르면 해제. 고친 뒤 [저장] */}
      <div className="mt-2 overflow-hidden rounded-xl border-2 border-emerald-200 bg-white shadow-card" data-required-checks={item.no}>
        <div className="relative flex flex-wrap items-center gap-2 border-b-2 border-emerald-200 bg-emerald-50 px-3 py-2 pl-4">
          <span className="absolute inset-y-0 left-0 w-1.5 bg-emerald-500" aria-hidden="true" />
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white shadow-sm">
            <Icon.check className="h-4 w-4" />
          </span>
          <span className="text-[14px] font-extrabold tracking-tight text-emerald-900 sm:text-[14.5px]">
            {isField ? '현장·면담에서 확인할 세부사항' : '필수 확인사항'}
          </span>
          <span className="num rounded-full bg-emerald-600 px-2 py-[2px] text-[12.5px] font-extrabold text-white shadow-sm ring-2 ring-emerald-200">
            {doneDraft + naDraft}/{sub.total}
          </span>
          <span className="hidden text-[11.5px] font-semibold text-emerald-800/80 sm:inline">누르면 확인 — 다시 누르면 해제</span>
          {dirty ? <span className="rounded bg-danger-50 px-1.5 py-[1px] text-[11.5px] font-bold text-danger-600 ring-1 ring-danger-200">저장 안 됨</span> : null}
          <div className="ml-auto flex items-center gap-1.5">
            <ActBtn tone="save" small onClick={saveSubs} title="점검 결과를 저장합니다" dim={!dirty}>
              <Icon.save className="h-3.5 w-3.5" /> 저장
            </ActBtn>
          </div>
        </div>
        <div className="divide-y divide-ink-100">
          {ordered.map((s) => {
            const i = s.idx
            const now = stateOf(i)
            /* 8번 ④·⑤ — 그 줄 오른쪽에 바로 [작성]/[수정] (MYBOX 실서식: 인권지킴이·친환경 ESG) */
            const qiNo = item.no === 8 ? QI_FORM[s.m] : undefined
            const qiForm = qiNo ? formOf(qiNo) : undefined
            const qiLatest = qiNo ? (state.evalFormDocs ?? []).filter((d) => d.formNo === qiNo).sort((a, b) => b.at.localeCompare(a.at))[0] : undefined
            const check = (
              <button
                type="button"
                onClick={() => toggle(i)}
                title="누르면 확인(녹색) — 다시 누르면 해제"
                className={cn('flex min-w-0 flex-1 items-start gap-2.5 px-3 py-2 text-left transition hover:bg-brand-50/40', qiForm && 'pr-1')}
              >
                <span className={cn('mt-[1px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border text-[12px] font-bold', SUB_STYLE[now].box)}>
                  {now === '확인' ? '✓' : now === '해당 없음' ? '–' : ''}
                </span>
                <span className="num mt-[1px] w-4 shrink-0 text-[12.5px] font-bold text-ink-600">{s.m}</span>
                {typeof s.point === 'number' ? (
                  <span className="num mt-[2px] shrink-0 rounded bg-indigo-50 px-1 text-[10.5px] font-extrabold text-indigo-700 ring-1 ring-indigo-100" title="이 기준의 배점(만점 컷라인)">
                    {s.point}점
                  </span>
                ) : null}
                <span className="min-w-0 flex-1">
                  <span className={cn('block break-keep text-[13px] leading-relaxed', now === '확인' ? 'text-ink-800' : 'text-ink-800')}>{s.t}</span>
                  {qiForm ? (
                    <span className={cn('mt-[2px] block text-[11px] font-semibold', qiLatest ? 'text-brand-700' : 'text-ink-600')}>
                      {qiLatest ? `최근 기록 ${qiLatest.at.slice(0, 10).replace(/-/g, '.')} · ${staffName(state, qiLatest.author)}` : '아직 기록 없음 — 오른쪽 [작성]으로 계획·결과를 남기세요'}
                    </span>
                  ) : null}
                </span>
              </button>
            )
            if (!qiForm) {
              return <div key={i}>{check}</div>
            }
            return (
              <div key={i} className="flex items-stretch" data-qi-row={s.m}>
                {check}
                <span className="flex shrink-0 items-center gap-1 pr-3">
                  <ActBtn
                    tone={qiLatest ? 'edit' : 'write'}
                    small
                    onClick={() => onWrite(qiForm)}
                    title={qiLatest ? `${qiForm.title} — 지난 기록을 고칩니다` : `${qiForm.title} — 새로 작성합니다`}
                  >
                    {qiLatest ? '수정' : '작성'}
                  </ActBtn>
                </span>
              </div>
            )
          })}
        </div>
        {/* 필수 확인사항 안으로 합친 감점 방지 — 평가위원이 지적하는 함정을 같은 카드에서 체크·이해한다.
         *  (2026-12-07 지시: 따로 떨어진 '감점 방지' 박스를 없애고 필수 확인사항에 통합 — 40지표 공통) */}
        {kicks.length ? (
          <div className="border-t-2 border-amber-200 bg-amber-50/40" data-kick-inline={item.no}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-1 pt-2">
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-amber-500 text-white">
                <Icon.alert className="h-3 w-3" />
              </span>
              <span className="text-[13px] font-extrabold tracking-tight text-amber-900">감점 방지</span>
              <span className="text-[11.5px] font-semibold text-amber-800/80">평가위원이 지적하는 함정 — 같은 카드에서 함께 확인합니다</span>
              {kickBlocked ? <span className="rounded bg-danger-600 px-1.5 py-[1px] text-[11px] font-extrabold text-white">막는 항목 {kickBlocked}</span> : null}
              {kickOpen ? <span className="text-[11.5px] font-semibold text-amber-800">미확인 {kickOpen}</span> : null}
            </div>
            <div className="divide-y divide-amber-100 border-t border-amber-100">
              {kicks.map(({ kick, state: ks, reason }) => {
                const auto = kick.kind === 'auto'
                const canGo = auto || !!kick.go.form || (!!kick.go.menu && kick.go.menu !== 'evalPrep')
                const done = ks === '통과'
                return (
                  <div key={kick.id} className="flex items-stretch" data-kick-row={kick.id}>
                    <button
                      type="button"
                      onClick={() => (auto ? onKickGo(kick) : toggleKick(kick))}
                      title={auto ? '자동 판정 — 기록을 고치면 다시 계산합니다. 눌러서 해당 칸으로 이동' : kick.basis ?? kick.reason}
                      className="flex min-w-0 flex-1 items-start gap-2.5 px-3 py-2 text-left transition hover:bg-amber-50"
                    >
                      <span className={cn('mt-[5px] h-2 w-2 shrink-0 rounded-full', KICK_STYLE[ks].dot)} />
                      <span className="min-w-0 flex-1">
                        <span className={cn('block break-keep text-[13px] font-semibold leading-relaxed', done ? 'text-ink-800' : 'text-ink-900')}>
                          {kick.label}
                        </span>
                        {reason ? (
                          <span className={cn('mt-[1px] block break-keep text-[11.5px] font-semibold leading-snug', KICK_STYLE[ks].text)}>{reason}</span>
                        ) : null}
                        {kick.basis ? (
                          <span className="mt-[2px] block break-keep text-[11px] font-medium leading-snug text-amber-800/80">
                            <b className="font-extrabold text-amber-900">감점 포인트</b> · {kick.basis}
                          </span>
                        ) : null}
                      </span>
                      <span className={cn('shrink-0 rounded px-1.5 py-[1px] text-[10.5px] font-extrabold', done ? 'bg-emerald-100 text-emerald-700' : ks === '미확인' ? 'bg-white text-ink-600 ring-1 ring-ink-200' : 'bg-danger-50 text-danger-700')}>
                        {done ? '확인' : ks === '불인정' || ks === '위험' || ks === '주의' ? ks : auto ? '자동' : '미확인'}
                      </span>
                    </button>
                    {canGo ? (
                      <button
                        type="button"
                        onClick={() => onKickGo(kick)}
                        title="이 칸으로 이동"
                        aria-label="이 칸으로 이동"
                        className="grid w-7 shrink-0 place-items-center text-ink-500 hover:bg-amber-100 hover:text-ink-700"
                      >
                        <Icon.chevron className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span className="grid w-7 shrink-0 place-items-center">
                        <button
                          type="button"
                          onClick={() => toggleKick(kick)}
                          title={kick.basis ?? '현장에서 확인했으면 눌러 주세요'}
                          aria-label={`${kick.label} 확인`}
                          className={cn(
                            'grid h-5 w-5 place-items-center rounded-[5px] border text-[11px] font-bold transition',
                            done ? 'border-emerald-700 bg-emerald-600 text-white' : 'border-amber-400 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500',
                          )}
                        >
                          ✓
                        </button>
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}

        {item.no === 8 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 px-3 py-1 text-[11.5px] text-ink-600">
            <span>증빙 첨부 {files.length}건 — ④·⑤ [작성] 창 맨 위 파일 첨부로 올립니다</span>
          </div>
        ) : null}
        <div className="border-t border-ink-100 px-3 py-1 text-[11.5px] text-ink-600">
          {allDraft ? (
            <span className={kickBlocked ? 'font-bold text-danger-600' : 'font-bold text-brand-700'}>
              {kickBlocked ? `모두 확인했지만 감점 방지 ${kickBlocked}건이 남아 충족이 아닙니다.` : '모두 확인 — [저장]을 누르면 이 지표가 충족으로 올라갑니다.'}
            </span>
          ) : (
            <span>
              {sub.total - doneDraft - naDraft}개 남으면 이 지표는 <b className="text-ink-800">자체 확인 완료</b>로 바뀝니다.
            </span>
          )}
        </div>
      </div>

      {/* ③-1 서식 체크 칸을 항목마다 따로 — 급여제공지침 13개 / 고충처리 비치·운영 */}
      {checkGroup ? <EvalCheckList itemNo={item.no} formNo={checkGroup.formNo} title={checkGroup.title} hint={checkGroup.hint} /> : null}

      {/* 감점 방지 — 필수 확인사항 카드 안으로 통합했다(2026-12-07 지시). 위 목록의 앰버 구역이 그 자리다. */}

      {/* ⑤ 평가자가 확인하는 것 — 매뉴얼 원문 */}
      {!isField ? (
        <div className="mt-3 px-0.5">
          <div className="text-[12px] font-bold text-ink-700">평가자가 확인하는 것</div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-700">
            {manual.lead ? <b className="text-ink-900">{manual.lead} </b> : null}
            {ordered.map((s) => (
              <span key={s.idx}>
                <b className="text-brand-700">{s.m}</b> {s.t}{' '}
              </span>
            ))}
          </p>
          {manual.ambiguous ? <p className="mt-1 text-[11.5px] text-manual-700">해석 주의 — {manual.ambiguous}</p> : null}
          {manual.tip ? <p className="mt-1 text-[11.5px] leading-relaxed text-ink-700">{manual.tip}</p> : null}
        </div>
      ) : null}

      {/* ⑥ 인포그래픽 — 2025년 매뉴얼 그림 1장(확대·인쇄) */}
      <EvalInfographic manual={manual} />
    </div>
  )
}
