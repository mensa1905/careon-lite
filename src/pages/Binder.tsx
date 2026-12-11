import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick } from '../components/ui'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { DocConsentCard, PrintConsentBlock } from '../components/GuardianConsent'
import { RestraintPrintSection, RestraintRecord } from '../components/RestraintRecord'
import { BINDER_DOC_ORDER, DOC_SPECS, DOC_SPEC_MAP, choiceGroupsOf, choiceLabelOf } from '../data/consentDocs'
import { docItemsOf, presenceOf, presenceSummary, setDocItemPresence, setPresence, PRESENCE_SLOTS, type Presence, type PresenceSlot } from '../lib/docPresence'
import { PresenceCard, PresenceList, ResidentAutoStrip } from '../components/DocPresence'
import { CertFilePanel } from '../components/CertFile'
import { STANDARD_TERMS, TERMS_PREFIX, TERMS_TITLE } from '../data/contractTerms'
import { copayLabel, extraMonthlyOf, won } from '../data/fees'
import { contractExtras, ensureFeeTable, roomRateOf, typeOfRoom } from '../data/rateTable'
import { copayRateOf } from '../data/billing'
import { BasicPage } from './Basic'
import { AssessPage, assessDone } from './Assess'
import { PlanPage } from './Plan'
import { ResultPage } from './Result'
import { consentOf, pledgeConsentSummary, signSlotOf } from '../lib/guardian'
import { emergencyRows, guideRows } from '../lib/pledgeInfo'
import { ageOf, fmtKoFull, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import type { AppState, ConsentDoc, Resident, ScreenKey } from '../lib/types'
import { staffName } from '../lib/office'

/** 7-2 표준 수가(기본) 또는 계약서 개별 단가 — 편철 요약과 인쇄가 같은 값을 쓰게 한다 */
function binderFees(state: AppState, r: Resident) {
  const t = ensureFeeTable(state.feeTable)
  const c = state.contracts?.[r.id]
  const days = Number(c?.daysPerMonth) || t.daysPerMonth
  return { table: t, contract: c, days, ex: contractExtras(c, t, { roomName: r.room, days }) }
}

/* ────────────────────────────────────────────────────────────
 * 1-1 수급자 개인 편철(정보관리) — 어르신 한 분 = 서류철 한 권
 *  · 편철 순서는 사용자가 정한 6단계 그대로다.
 *      1-1-1 입소 계약서                       (보호자 동의란)
 *      1-1-2 표준장기요양이용계획서·인정서
 *      1-1-3 각종 서약서 및 동의서               (보호자 동의란)
 *      1-1-4 종합적 욕구사정
 *      1-1-5 장기요양급여 제공계획 및 변경내역    (보호자 동의란)
 *      1-1-6 급여제공 결과평가
 *  · 각 단계는 원래 서식(1-1·1-1-4·1-1-5·1-1-6)의 저장 데이터를 그대로 읽고,
 *    좌측 메뉴의 1-1-1~1-1-6 하부 메뉴로 그 단계만 따로 열 수 있다.
 *  · 보호자 동의가 필요한 서류에는 보호자 동의란(성명·관계·상태·일시·방법)을 두고
 *    원클릭 동의 처리 / 모바일 전자서명 / 인쇄 서명란까지 한 흐름으로 잇는다.
 * ──────────────────────────────────────────────────────────── */

type ItemState = '완료' | '미비' | '해당없음'
type StepKey = 'contract' | 'cert' | 'pledges' | 'assess' | 'plan' | 'result'

interface StepMeta {
  key: StepKey
  no: string
  title: string
  sub: string
  desc: string
  screen: ScreenKey
  /** 연결 서식 번호 — 인쇄 목차에 찍는다 */
  link: string
  consent?: ConsentDoc
}

/** 6단계 표준 편철 순서 — 좌측 메뉴·편철 목차·일괄 출력이 모두 이 배열을 쓴다 */
export const BINDER_STEPS: StepMeta[] = [
  {
    key: 'contract',
    no: '1-1-1',
    title: '입소 계약서',
    sub: '1-1 입소 계약서·계약 연동',
    desc: '입소 계약서(장기요양급여 이용계약서)과 입소 시 제공문서를 모으고, 수급자·보호자 서명과 보호자 동의를 확인합니다.',
    screen: 'basic',
    link: '1-1',
    consent: 'contract',
  },
  {
    key: 'cert',
    no: '1-1-2',
    title: '표준장기요양이용계획서·인정서',
    sub: '1-1 인정정보 · 표준 이용계획 연동',
    desc: '공단이 내려 준 ① 장기요양인정서(등급·인정번호·인정기간)와 ② 표준장기요양이용계획서(급여종류·수가·제공일정)를 각각 따로 보관하고 확인합니다.',
    screen: 'basic',
    link: '1-1',
  },
  {
    key: 'pledges',
    no: '1-1-3',
    title: '각종 서약서 및 동의서',
    sub: '1-1 제공문서 탭 연동',
    desc: '개인정보·초상권·응급이송·CCTV 촬영 등 각종 서약서·동의서의 수령 상태를 확인하고, 서류를 눌러 본문을 보며 그 자리에서 보호자 동의·서명을 받습니다.',
    screen: 'basic',
    link: '1-1',
    consent: 'pledges',
  },
  {
    key: 'assess',
    no: '1-1-4',
    title: '종합적 욕구사정',
    sub: '1-1-4 기초평가 관리 연동',
    desc: '낙상(허헌식)·욕창(Braden)·인지(CIST) 기초평가와 욕구사정 11개 영역의 판단 근거를 모은 종합 사정 기록입니다.',
    screen: 'assess',
    link: '1-1-4',
  },
  {
    key: 'plan',
    no: '1-1-5',
    title: '장기요양급여 제공계획 및 변경내역',
    sub: '1-1-5 급여제공계획 연동',
    desc: '욕구사정에 따른 필요영역별 제공계획과 그동안 바뀐 내역을 함께 두고, 보호자 동의(동의일·동의자·서명)를 받습니다.',
    screen: 'plan',
    link: '1-1-5',
    consent: 'plan',
  },
  {
    key: 'result',
    no: '1-1-6',
    title: '급여제공 결과평가',
    sub: '1-1-6 결과평가 연동',
    desc: '반기 1회 급여제공 결과를 항목별로 평가하고, 그 결과가 다음 계획에 반영됐는지 확인합니다.',
    screen: 'result',
    link: '1-1-6',
  },
]

/* ── 가로 탭 7개 — 기본정보 + 표준 6단계 ──
 *  2026-12-08 사용자 지시: 좌측 메뉴의 1-1-1~1-1-6을 1-1 하나로 합치고,
 *  화면 안에서는 Basic.tsx(1-1 입소 계약서)처럼 옆으로 쭉 배열한 가로 탭으로 오간다. */
export type BinderTab = 'basic' | StepKey

export const BINDER_TABS: { key: BinderTab; no: string; label: string }[] = [
  { key: 'basic', no: '1-1', label: '기본정보' },
  { key: 'contract', no: '1-1-1', label: '입소 계약서' },
  { key: 'cert', no: '1-1-2', label: '표준이용계획·인정서' },
  { key: 'pledges', no: '1-1-3', label: '각종 서약서·동의서' },
  { key: 'assess', no: '1-1-4', label: '욕구사정' },
  { key: 'plan', no: '1-1-5', label: '급여계획·변경' },
  { key: 'result', no: '1-1-6', label: '급여제공평가' },
]

/** 다른 화면에서 넘어온 tabHint → 탭 키 (편철 탭이 아니면 null) */
export function tabOfHint(hint: string | null | undefined): BinderTab | null {
  if (!hint) return null
  if (hint === 'basic') return 'basic'
  return BINDER_STEPS.some((s) => s.key === hint) ? (hint as StepKey) : null
}

interface BStep extends StepMeta {
  state: ItemState
  note: string
  facts: [string, string][]
  action: '수정' | '작성' | '보기'
}

/** 부록(표준 편철 밖 서류) — 목록·완비율에 함께 센다 */
interface BItem {
  key: string
  no: string
  title: string
  state: ItemState
  note: string
  facts: [string, string][]
  screen: ScreenKey
  action: '수정' | '작성' | '보기'
}

interface Supply {
  key: string
  no: string
  title: string
  count: number
  unit: string
  last: string
  detail: string
  screen: string
}

interface Binder {
  r: Resident
  steps: BStep[]
  appendix: BItem[]
  items: (BStep | BItem)[]
  supply: Supply[]
  done: number
  applicable: number
  pct: number
  caution: string[]
  consentDone: number
  consentNeed: number
  /** 서류 보유(있다/없다) 현황 — 기본정보 탭·요약이 같은 값을 본다 */
  flags: ReturnType<typeof presenceSummary>
}

const STATE_STYLE: Record<ItemState, { badge: string; dot: string; label: string }> = {
  완료: { badge: 'border-brand-200 bg-brand-50 text-brand-700', dot: 'bg-brand-500', label: '완료' },
  미비: { badge: 'border-warn-200 bg-warn-50 text-warn-800', dot: 'bg-warn-500', label: '미비' },
  해당없음: { badge: 'border-ink-200 bg-ink-100 text-ink-700', dot: 'bg-ink-300', label: '해당없음' },
}

function sumOf(rec: Record<string, number> | undefined): number {
  return rec ? Object.values(rec).reduce((a, b) => a + (Number(b) || 0), 0) : 0
}

function monthOf(iso: string): string {
  return iso.slice(0, 7)
}

/** 입소 시 제공문서 가운데 '제공'으로 확인된 종수 */
function docsCountOf(r: Resident): number {
  return (r.docs ?? []).filter((d) => d.state === '제공').length
}

/** 어르신 한 분의 편철 — 화면과 인쇄가 같은 계산을 쓴다 */
function binderOf(state: AppState, rid: string, today: string): Binder {
  const r = state.residents.find((x) => x.id === rid) ?? state.residents[0]
  const year = today.slice(0, 4)
  const ym = monthOf(today)

  /* ── 1-1-1 입소 계약서 · 1-1-2 인정서·표준이용계획서 ──
   *  2026-12-11부터는 서류마다 고른 「있다 / 없다」(docFlags)가 완료 여부를 정한다.
   *  본문·서명·파일은 보조 자료다 — 있다로 골랐으면 본문이 비어 있어도 갖춰진 서류로 센다. */
  const contract = state.contracts?.[r.id]
  const flags = presenceSummary(state, r)
  /* 제공문서는 표준 목록(DOC_SPECS)만 센다 — 예전 저장본에만 있던 사용자 문서는 완비율을 막지 않는다 */
  const docList = (r.docs ?? []).filter((d) => d.key !== 'contract' && !!DOC_SPEC_MAP[d.key])
  const docsOk = docList.filter((d) => d.state === '제공').length
  const docsTotal = docList.length
  const signOk = !!(contract?.guardianSigned && contract?.residentSigned)
  const contractOk = flags.contract === '있다'

  /* ── 1-1-2 인정서·표준 이용계획서 ── */
  const certOk = flags.cert === '있다'
  const stdplanOk = flags.stdplan === '있다'
  const certAllOk = certOk && stdplanOk
  const plan = state.plans?.[r.id]
  const certNote = certAllOk
    ? `① 인정서 있음 · ② 표준이용계획서 있음 — ${r.grade}${r.certFrom && r.certTo ? ` · 인정 ${r.certFrom} ~ ${r.certTo}` : ''}${contract?.serviceType ? ` · ${contract.serviceType}` : ''}`
    : [certOk ? '' : '① 장기요양인정서 없음', stdplanOk ? '' : '② 표준장기요양이용계획서 없음'].filter(Boolean).join(' · ') +
      ' — 위에서 [있다]로 확인하거나, 파일·내용을 아래에 넣어 두세요'

  /* ── 1-1-3 각종 서약서 및 동의서 ── */
  const privacy = (r.docs ?? []).find((d) => d.key === 'privacy')
  const missingDocs = docList.filter((d) => d.state !== '제공')
  const pledge = pledgeConsentSummary(state, r.id)
  const pledgeOk = docsTotal > 0 && docsOk === docsTotal

  /* 1-1-4 종합적 욕구사정 — 영역 완료 수는 1-1-4 화면(Assess)과 같은 기준(11영역)으로 센다 */
  const assess = state.assessments?.[r.id]?.[0]
  const fall = sumOf(assess?.fall)
  const pressure = sumOf(assess?.pressure)
  const cog = sumOf(assess?.cognition)
  const areaDone = assessDone(assess?.form)
  const assessOk = !!(assess && (fall > 0 || pressure > 0))

  /* ── 1-1-5 급여제공계획·변경내역 ── */
  const planOk = !!(plan && (plan.items ?? []).length > 0)
  const changes = plan?.changes ?? []

  /* ── 1-1-6 급여제공 결과평가 ── */
  const result = state.results?.[r.id]
  const verdicts = result?.rows ?? []
  const achieved = verdicts.filter((v) => v.verdict === '달성').length
  const partial = verdicts.filter((v) => v.verdict === '부분달성').length
  const resultOk = !!(result && verdicts.length > 0)

  const steps: BStep[] = [
    {
      ...BINDER_STEPS[0],
      state: contractOk ? '완료' : '미비',
      note: contractOk
        ? contract
          ? `서류 있음 · 계약 ${contract.no} (${contract.from} ~ ${contract.to})${signOk ? ' · 수급자·보호자 서명 완료' : ' · 수급자·보호자 서명은 아래 「계약 내용·보호자 서명」에서'}`
          : '서류 있음으로 확인했습니다 — 계약 조건은 아래 「계약 내용·보호자 서명」에서 채울 수 있습니다(입력은 선택).'
        : `입소 계약서 없음으로 표시${contract ? ' — 계약서 저장본은 있지만 서류 보유를 [없다]로 골랐습니다' : ''}`,
      facts: [
        ['보유', flags.contract],
        ['계약번호', contract?.no ?? '—'],
        ['계약기간', contract ? `${contract.from} ~ ${contract.to}` : '—'],
        ['급여종류', contract?.serviceType ?? '—'],
        ['본인부담률', copayLabel(copayRateOf(state, r.id))],
        ['서명', contract ? `수급자 ${contract.residentSigned ? '완료' : '대기'} · 보호자 ${contract.guardianSigned ? '완료' : '대기'}` : '—'],
        ['제공문서', docsTotal ? `${docsOk}/${docsTotal}종` : '—'],
      ],
      action: contractOk ? '보기' : '작성',
    },
    {
      ...BINDER_STEPS[1],
      state: certAllOk ? '완료' : '미비',
      note: certNote,
      facts: [
        ['① 인정서', flags.cert],
        ['② 표준이용계획서', flags.stdplan],
        ['인정등급', r.grade],
        ['인정번호', r.certNo || '—'],
        ['인정기간', `${r.certFrom || '—'} ~ ${r.certTo || '—'}`],
        ['본인부담률', copayLabel(copayRateOf(state, r.id))],
        ['입소일', r.admitDate || '—'],
        ['공단 통보일', plan?.noticeDate || '—'],
      ],
      action: '보기',
    },
    {
      ...BINDER_STEPS[2],
      state: pledgeOk ? '완료' : '미비',
      note: !docsTotal
        ? '입소 시 받은 서류 목록이 비어 있음 — 아래에서 서류를 확인해 주세요'
        : missingDocs.length
          ? `서류 있다 ${docsOk}/${docsTotal}종 · 없는 서류 ${missingDocs.length}종(${missingDocs.map((d) => d.label).join(', ')})`
          : `서류 있다 ${docsOk}/${docsTotal}종 모두 확인 · 개인정보·초상권·응급이송·CCTV 포함`,
      facts: [
        ['서류 있다', docsTotal ? `${docsOk}/${docsTotal}종` : '—'],
        ['보호자 동의', `${pledge.done}/${pledge.total}종`],
        ['개인정보', privacy?.state === '제공' ? '있다' : '없다'],
        ['초상권', (r.docs ?? []).find((d) => d.key === 'portrait')?.state === '제공' ? '있다' : '없다'],
        ['응급이송', (r.docs ?? []).find((d) => d.key === 'emergencyCare')?.state === '제공' ? '있다' : '없다'],
        ['CCTV 촬영', (r.docs ?? []).find((d) => d.key === 'cctv')?.state === '제공' ? '있다' : '없다'],
      ],
      action: '보기',
    },
    {
      ...BINDER_STEPS[3],
      state: assessOk ? '완료' : '미비',
      note: assessOk
        ? `최근 ${assess.date} ${assess.reason} 평가 · ${Math.max(0, Math.floor((Date.parse(today) - Date.parse(assess.date)) / 86400000))}일 경과`
        : '기초평가 기록이 없음 — 이 자리에서 작성',
      facts: [
        ['낙상(허헌식)', `${fall}점 ${fall >= 5 ? '· 고위험' : ''}`.trim()],
        ['욕창(Braden)', `${pressure}점 ${pressure <= 18 ? '· 체위변경 대상' : ''}`.trim()],
        ['인지(CIST)', `${cog}점`],
        ['욕구사정', areaDone >= 11 ? '11/11 영역 완료' : `${areaDone}/11 영역 작성 · ${11 - areaDone}개 필요`],
      ],
      action: assess ? '수정' : '작성',
    },
    {
      ...BINDER_STEPS[4],
      state: planOk ? '완료' : '미비',
      note: planOk
        ? plan.agreeDate
          ? `${plan.date} 작성 · ${plan.agreeDate} 보호자 동의(${plan.agreeBy})`
          : `${plan.date} 작성 · 보호자 동의 미확인`
        : '급여제공계획서가 없음 — 이 자리에서 작성',
      facts: [
        ['적용기간', plan ? `${plan.from} ~ ${plan.to}` : '—'],
        ['급여항목', plan ? `${(plan.items ?? []).length}개` : '—'],
        ['변경내역', `${changes.length}건`],
        ['총괄확인', plan?.supervisor ? staffName(state, plan.supervisor) : '—'],
      ],
      action: plan ? '수정' : '작성',
    },
    {
      ...BINDER_STEPS[5],
      state: resultOk ? '완료' : '미비',
      note: resultOk
        ? `${result.date} 평가 · 계획 반영 ${result.reflected ? '완료' : '필요'}${result.confirmed ? ' · 확정' : ''}`
        : '결과평가 기록이 없음 — 이 자리에서 작성',
      facts: [
        ['대상기간', result ? `${result.from} ~ ${result.to}` : '—'],
        ['평가항목', resultOk ? `${verdicts.length}개` : '—'],
        ['달성', resultOk ? `달성 ${achieved} · 부분달성 ${partial}` : '—'],
        ['재작성', result?.checks?.rewrite || '—'],
      ],
      action: result ? '수정' : '작성',
    },
  ]

  /* ── 부록 — 상담 · 외출/외박 · 가정통신문 · 연간 현황 ── */
  const counsel = (state.counsel ?? []).filter((c) => c.rid === r.id).slice().sort((a, b) => b.date.localeCompare(a.date))
  const outings = (state.records?.['m-1-5'] ?? [])
    .filter((x) => x.rid === r.id)
    .slice()
    .sort((a, b) => String(b.values.outDate ?? '').localeCompare(String(a.values.outDate ?? '')))
  const openOuting = outings.find((o) => !o.values.backDate)
  const letters = (state.letters ?? [])
    .filter((l) => l.scope === '전체' || (l.rids ?? []).includes(r.id))
    .slice()
    .sort((a, b) => b.month.localeCompare(a.month))
  const sentLetters = letters.filter((l) => l.sentAt)
  const personalLetter = letters.find((l) => l.personal?.[r.id])
  const annual = state.annuals?.[`${year}|${r.id}`]
  const annualOk = !!(annual && annual.checkupDate && annual.rightsDate)

  const appendix: BItem[] = [
    {
      key: 'counsel',
      no: '1-4',
      title: '상담일지 · 면담일지',
      state: counsel.length ? '완료' : '미비',
      note: counsel.length
        ? `최근 ${counsel[0].date} ${counsel[0].kind}(${counsel[0].target}) · 올해 ${counsel.filter((c) => c.date.startsWith(year)).length}건`
        : '상담 기록이 없음 — 1-4에서 작성',
      facts: [
        ['최근 상담', counsel.length ? `${counsel[0].date}` : '—'],
        ['상담 건수', `전체 ${counsel.length}건`],
        ['급여 반영', counsel.length ? (counsel[0].reflected ? '반영됨' : '미반영') : '—'],
        ['담당', counsel.length ? state.staff.find((s) => s.id === counsel[0].staffId)?.name ?? counsel[0].staffId : '—'],
      ],
      screen: 'counsel',
      action: counsel.length ? '수정' : '작성',
    },
    {
      key: 'outing',
      no: '1-5',
      title: '외출 · 외박 · 병원 입퇴원 대장',
      state: outings.length ? (openOuting ? '미비' : '완료') : '해당없음',
      note: openOuting
        ? `${openOuting.values.outDate} ${openOuting.values.kind} 중 — 귀원 확인 필요`
        : outings.length
          ? `최근 ${outings[0].values.outDate} ${outings[0].values.kind}(${outings[0].values.place || '—'})`
          : '외출·외박 기록 없음 (대장 해당 없음)',
      facts: [
        ['전체 건수', `${outings.length}건`],
        ['최근 외출', outings.length ? `${outings[0].values.outDate}` : '—'],
        ['현황', r.status],
        ['동의', outings.length ? outings[0].values.agree ?? '—' : '—'],
      ],
      screen: 'm-1-5',
      action: outings.length ? '수정' : '작성',
    },
    {
      key: 'letter',
      no: '1-6',
      title: '가정통신문 (발송·수신 확인)',
      state: sentLetters.length ? '완료' : '미비',
      note: sentLetters.length
        ? `최근 ${sentLetters[0].month} 「${sentLetters[0].title}」 ${sentLetters[0].sentAt.slice(0, 10)} 발송`
        : '발송한 가정통신문이 없음 — 1-6에서 작성·발송',
      facts: [
        ['발송 건수', `${sentLetters.length}건`],
        ['개별 안내문', personalLetter ? personalLetter.month : '없음'],
        ['수신 확인', sentLetters.length ? `${(sentLetters[0].receipts ?? []).filter((x) => x.rid === r.id && x.confirmedAt).length ? '확인' : '미확인'}` : '—'],
        ['채널', sentLetters.length ? sentLetters[0].channel : '—'],
      ],
      screen: 'm-1-6',
      action: '보기',
    },
    {
      key: 'annual',
      no: '1-7',
      title: '연간 현황 (건강검진·예방접종·인권교육)',
      state: annualOk ? '완료' : '미비',
      note: !annual
        ? `${year}년 연간 현황이 없음 — 1-7에서 작성`
        : !annual.checkupDate
          ? '건강검진 미실시 — 1-7에서 보완'
          : annual.rightsDate
            ? `${year}년 건강검진 ${annual.checkupResult} · 인권교육 ${annual.rightsDate}`
            : '노인인권 교육일 미기록',
      facts: [
        ['건강검진', annual?.checkupDate ? `${annual.checkupDate} ${annual.checkupResult}` : '미실시'],
        ['독감접종', annual?.fluDate || '—'],
        ['폐렴접종', annual?.pneumoDate || '—'],
        ['인권교육', annual?.rightsDate ? `${annual.rightsDate} ${annual.rightsMethod}` : '—'],
      ],
      screen: 'm-1-7',
      action: annual ? '수정' : '작성',
    },
  ]

  /* ── 제공 현황 (이번 달 기록) ── */
  const careDays = Object.keys(state.care ?? {}).filter((k) => k.startsWith(`${r.id}|${ym}`))
  const careLast = careDays.slice().sort().at(-1)?.split('|')[1] ?? ''
  const careTotal = careDays.reduce((n, k) => n + Object.values(state.care[k].marks ?? {}).filter((v) => v === '✓' || v === '●').length, 0)

  const nurseDays = Object.keys(state.nurse ?? {}).filter((k) => k.startsWith(`${r.id}|${ym}`))
  const nurseLast = nurseDays.slice().sort().at(-1)?.split('|')[1] ?? ''
  const meds = (state.meds ?? []).filter((m) => m.rid === r.id && (!m.to || m.to >= today))

  const progLogs = Object.entries(state.programLogs ?? {})
    .filter(([, v]) => (v.participants ?? []).includes(r.id) && v.done)
    .map(([k, v]) => ({ date: k.split('|')[1], content: v.content }))
    .sort((a, b) => b.date.localeCompare(a.date))
  const progMonth = progLogs.filter((p) => p.date.startsWith(ym)).length

  const supply: Supply[] = [
    {
      key: 'care',
      no: '2-1',
      title: '요양급여 제공기록',
      count: careDays.length,
      unit: '일',
      last: careLast,
      detail: careDays.length ? `서비스 기록 ${careTotal.toLocaleString('ko-KR')}칸` : '이번 달 기록 없음',
      screen: 'care',
    },
    {
      key: 'nurse',
      no: '3-1',
      title: '간호급여 제공기록',
      count: nurseDays.length,
      unit: '일',
      last: nurseLast,
      detail: meds.length ? `현재 투약 ${meds.length}건` : nurseDays.length ? '활력·간호 기록' : '이번 달 기록 없음',
      screen: 'nurse',
    },
    {
      key: 'program',
      no: '5-2',
      title: '프로그램 참여',
      count: progMonth,
      unit: '회',
      last: progLogs[0]?.date ?? '',
      detail: progLogs.length ? `누적 ${progLogs.length}회 참여` : '참여 기록 없음',
      screen: 'progRec',
    },
  ]

  /* ── 주의사항 칩 ── */
  const caution: string[] = []
  if (r.posture !== '활동') caution.push(r.posture)
  if (r.disease?.includes('욕창') || pressure <= 18) caution.push('욕창 주의')
  if (r.foley) caution.push('유치도뇨')
  if (r.ltube) caution.push('L-tube')
  if (meds.length) caution.push(`투약 ${meds.length}건`)
  if (fall >= 5) caution.push('낙상 고위험')
  if (r.status === '외출중') caution.push('외출 중')

  const items: (BStep | BItem)[] = [...steps, ...appendix]
  const done = items.filter((i) => i.state === '완료').length
  const applicable = items.filter((i) => i.state !== '해당없음').length
  const pct = applicable ? Math.round((done / applicable) * 100) : 100

  /* 보호자 동의가 필요한 3건 가운데 완료 건수 */
  const consentDocs = BINDER_STEPS.filter((s) => s.consent).map((s) => s.consent as ConsentDoc)
  const consentDone = consentDocs.filter((d) => consentOf(state, r.id, d).state === '동의 완료').length

  return {
    r,
    steps,
    appendix,
    items,
    supply,
    done,
    applicable,
    pct,
    caution,
    consentDone,
    consentNeed: consentDocs.length,
    flags,
  }
}

/* ───────── 작은 표시 부품 ───────── */

function StateChip({ state }: { state: ItemState }) {
  const s = STATE_STYLE[state]
  return (
    <span className={cn('chip', s.badge)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', s.dot)} />
      {s.label}
    </span>
  )
}

function FactList({ facts }: { facts: [string, string][] }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
      {facts.map(([k, v]) => (
        <span key={k} className="flex items-baseline gap-1 text-[12.5px] text-ink-700">
          <span className="font-semibold text-ink-600">{k}</span>
          <span className="num font-semibold text-ink-700">{v}</span>
        </span>
      ))}
    </div>
  )
}

/** 가로 탭 — 개인 편철 7단계(기본정보 + 1-1-1~1-1-6).
 *  · 칸을 크게(높이 52px 이상, 글씨 13.5px 굵게) 두 줄로 짠다 — 위 줄에 단계 번호와 상태 점,
 *    아래 줄에 서류 이름. 한 줄에 7개가 넣히면서도 글씨가 작아지지 않는다.
 *  · 색: 고른 탭은 케어온 진한 녹색 바탕에 흰 글씨, 나머지는 흰 칸에 연한 민트 테두리.
 *    탭 줄 전체는 민트 바탕 패널로 감싸 위의 수급자 선택 줄과 눈으로 갈라 둔다.
 *  · 좁은 화면에서도 줄을 접지 않고 옆으로 밀어서 본다(탭 순서가 눈에 그대로 남게). */
function BinderTabs({
  active,
  onPick,
  states,
  pct,
}: {
  active: BinderTab
  onPick: (k: BinderTab) => void
  states: Record<StepKey, ItemState>
  pct: number
}) {
  const bar = useRef<HTMLDivElement | null>(null)
  /* 좁은 화면에서 탭 줄이 옆으로 밀려 있을 때 — 지금 탭이 밖에 있으면 보이게 따라간다 */
  useEffect(() => {
    bar.current?.querySelector<HTMLElement>('[data-on="1"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])
  return (
    <div
      ref={bar}
      role="tablist"
      aria-label="수급자 개인 편철 7단계"
      className="mb-3 flex items-stretch gap-1.5 overflow-x-auto rounded-2xl border border-brand-200 bg-brand-100/70 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
      data-binder-tabs="1"
    >
      {BINDER_TABS.map((t) => {
        const on = t.key === active
        const st = t.key === 'basic' ? null : states[t.key]
        return (
          <button
            key={t.key}
            onClick={() => onPick(t.key)}
            title={t.key === 'basic' ? '1-1 기본정보 — 어르신 기본정보 · 전체 편철 요약' : `${t.no} ${BINDER_STEPS.find((s) => s.key === t.key)?.title ?? t.label}`}
            role="tab"
            aria-selected={on}
            aria-current={on ? 'page' : undefined}
            data-on={on ? '1' : undefined}
            className={cn(
              'tab flex min-h-[52px] grow shrink-0 basis-auto flex-col items-center justify-center gap-[3px] rounded-xl border px-3 py-1.5 text-center transition',
              on
                ? 'tab-active border-brand-800 bg-brand-700 bg-gradient-to-b from-brand-600 to-brand-800 text-white shadow-[0_6px_16px_-6px_rgba(1,94,43,0.7)] ring-2 ring-brand-300'
                : 'border-brand-200 bg-gradient-to-b from-white to-brand-50 text-ink-800 hover:-translate-y-px hover:border-brand-400 hover:from-white hover:to-brand-100 hover:text-brand-900 hover:shadow-[0_3px_10px_-6px_rgba(1,94,43,0.5)]',
            )}
          >
            <span className="flex items-center gap-1">
              <span
                className={cn(
                  'num rounded px-1 text-[11.5px] font-extrabold leading-4 tracking-tight',
                  on ? 'bg-white/25 text-white' : 'bg-brand-100 text-brand-800',
                )}
              >
                {t.no}
              </span>
              {st ? (
                <span
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    /* 고른 탭(진한 녹색 바탕) 위에서는 완료 점을 흰 점으로 — 초록 점은 바탕에 묻힌다 */
                    on && st === '완료' ? 'bg-white shadow-[0_0_0_2px_rgba(255,255,255,0.35)]' : STATE_STYLE[st].dot,
                    on && st !== '완료' && 'ring-2 ring-white/90',
                  )}
                  aria-label={st}
                  title={STATE_STYLE[st].label}
                />
              ) : (
                <span
                  className={cn(
                    'num rounded px-1 text-[11px] font-extrabold leading-4',
                    on
                      ? 'bg-white text-brand-800'
                      : pct === 100
                        ? 'bg-brand-100 text-brand-800'
                        : 'bg-warn-100 text-warn-800',
                  )}
                >
                  {pct}%
                </span>
              )}
            </span>
            <span className={cn('whitespace-nowrap text-[13.5px] font-bold leading-5 tracking-tight', on ? 'text-white' : 'text-ink-800')}>
              {t.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* ───────── 서류 보유 현황 카드 — 1-1 기본정보 탭 맨 위 ─────────
 *  사용자 지시(2026-12-11): 「기본정보에서 서류 받아 온 걸 한눈에 보고 바로 고를 수 있게.」
 *  · 입소 계약서·인정서·표준이용계획서·서약서·동의서를 한 자리에 모아 [있다]/[없다]만 누르면
 *    바로 저장된다(1-1-3 탭과 같은 값을 양방향으로 고친다 — 어느 쪽에서 눌러도 즉시 반영).
 */
function PresenceSummaryCard({ state, r, onOpen }: { state: AppState; r: Resident; onOpen: (t: BinderTab) => void }) {
  const { update, setFlash } = useStore()
  const items = docItemsOf(r).map((d) => ({ ...d, sub: DOC_SPECS.find((s) => s.key === d.key)?.purpose }))
  const present = items.filter((i) => i.presence === '있다').length
  const sum = presenceSummary(state, r)
  const setSlot = (slot: PresenceSlot, title: string, v: Presence) => {
    update((d) => {
      setPresence(d, r.id, slot, v)
    })
    setFlash(`${title} 서류를 「${v}」로 저장했습니다.`)
  }
  const setDoc = (key: string, v: Presence) => {
    update((d) => {
      setDocItemPresence(d, r.id, key, v)
    })
    setFlash(`${DOC_SPECS.find((s) => s.key === key)?.label ?? key} — 「${v}」로 저장했습니다.`)
  }
  const slotDone = [sum.contract, sum.cert, sum.stdplan].filter((v) => v === '있다').length
  return (
    <Card className="mb-4">
      <CardHead
        title={
          <span className="flex flex-wrap items-center gap-1.5">
            서류 보유 현황 — 있다 / 없다
            <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[11.5px] font-bold text-brand-800">누르면 바로 저장</span>
          </span>
        }
        sub="입소 계약서 · 표준장기요양이용계획서 · 장기요양인정서 · 각종 서약서·동의서 — 받아 오면 [있다]만 눌러 두면 됩니다"
        icon={<Icon.check />}
        right={
          <span className="flex items-center gap-1.5">
            <Badge tone={slotDone === 3 ? 'brand' : 'warn'}>기본서류 {slotDone}/3</Badge>
            <Badge tone={present === items.length ? 'brand' : 'warn'}>
              서약·동의 {present}/{items.length}
            </Badge>
          </span>
        }
      />
      <div className="grid gap-2 p-3.5">
        {PRESENCE_SLOTS.map((s) => (
          <PresenceCard
            key={s.slot}
            no={s.no}
            title={s.title}
            sub={s.sub}
            value={sum[s.slot]}
            onChange={(v) => setSlot(s.slot, s.title, v)}
            right={
              <button
                type="button"
                onClick={() => onOpen('cert')}
                className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11.5px] font-bold text-ink-700 transition hover:border-brand-300 hover:text-brand-800"
              >
                서류 보기
              </button>
            }
          />
        ))}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12.5px] font-bold text-ink-800">
            각종 서약서·동의서 <b className="num text-brand-800">{present}</b>
            <span className="num text-ink-600">/{items.length} 있다</span>
          </span>
          <button
            type="button"
            onClick={() => onOpen('pledges')}
            className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[12px] font-bold text-brand-800 transition hover:bg-brand-100"
          >
            1-1-3 서류 본문·서명 열기 <Icon.chevron className="inline h-3 w-3" />
          </button>
        </div>
        <PresenceList items={items} onPick={setDoc} compact />
      </div>
    </Card>
  )
}

/** 납부일 표시 — 계약서에 「매월 5일」처럼 적혀 있어도 「5」처럼 적혀 있어도 한 번만 붙인다 */function payDayText(c?: { payDay?: string }): string {
  const v = (c?.payDay ?? '').trim()
  if (!v) return '—'
  if (v.includes('일')) return v
  return v.includes('월') ? `${v} 일` : `매월 ${v}일`
}

/* ───────── 화면 ───────── */

export function BinderPage({ part }: { part?: StepKey }) {
  const { state, rid, setRid, go, screen, tabHint, setTabHint } = useStore()
  const today = todayISO()
  const [preview, setPreview] = useState(false)
  const [bodyPreview, setBodyPreview] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  /* 가로 탭 — 기본정보 + 1-1-1~1-1-6. 탭을 눌러도 화면(1-1)을 벗어나지 않고 이 화면 안에서만 바뀐다. */
  const [tab, setTab] = useState<BinderTab>(() => tabOfHint(tabHint) ?? part ?? 'basic')
  /* 다른 화면(기초평가·급여계획·결과평가·옛 1-1-1~6 메뉴)에서 들어오면 그 탭을 열어 준다 */
  useEffect(() => {
    const t = tabOfHint(tabHint)
    if (!t) return
    setTab(t)
    setTabHint(null)
  }, [tabHint, setTabHint])
  /* 단계별 '이 자리에서 작성·수정' 펼침 — 단계 화면(1-1-1~6)에서는 그 단계가 기본으로 열린다 */
  const [editOpen, setEditOpen] = useState<Record<string, boolean>>({})
  const [basicOpen, setBasicOpen] = useState(false)
  const binder = useMemo(() => binderOf(state, rid, today), [state, rid, today])
  /* 수급자 칩에는 각 어르신의 완비율을 함께 보여 준다 — 서류가 빈 어르신을 한눈에 */
  const chips = useMemo(
    () =>
      state.residents
        .filter((x) => x.status !== '퇴소')
        .map((x) => {
          const b = binderOf(state, x.id, today)
          return { id: x.id, name: x.name, pct: b.pct, done: b.done, total: b.applicable }
        }),
    [state, today],
  )

  const r = binder.r
  const planChanges = state.plans?.[r.id]?.changes ?? []
  const docs = useMemo(() => printDocs(state, binder, today), [state, binder, today])
  const pledgeDocs = useMemo(() => printPledgeDocs(state, binder.r), [state, binder.r])
  const step = tab === 'basic' ? undefined : binder.steps.find((s) => s.key === tab)
  const idx = tab === 'basic' ? -1 : BINDER_STEPS.findIndex((s) => s.key === tab)
  /* 탭마다 붙는 상태 점 — 완료(초록) · 미비(주황) · 해당없음(회색) */
  const stepStates = useMemo(() => {
    const m = {} as Record<StepKey, ItemState>
    binder.steps.forEach((s) => {
      m[s.key] = s.state
    })
    return m
  }, [binder])

  /* 단계 화면의 「이 자리에서 작성·수정」 입력판은 접어 둔다 — 서류 보유(있다/없다)와
   * 서류 본문·파일은 접이 영역으로 내려 두어 화면이 길어지지 않게 한다(2026-12-11). */
  const editorOn = (k: StepKey) => editOpen[k] ?? false
  const toggleEditor = (k: StepKey) => setEditOpen((prev) => ({ ...prev, [k]: !(prev[k] ?? false) }))
  /* 탭 이동 — 화면(1-1)은 그대로 두고 이 화면 안에서만 바뀐다 */
  const openTab = (k: BinderTab) => {
    setTab(k)
    if (screen !== 'binder') go('binder')
  }
  const openStep = (k: StepKey) => openTab(k)
  const scrollTo = (id: string) => {
    document.getElementById(`binder-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const printBtn = (
    <Btn variant={step ? 'ghost' : 'primary'} onClick={() => setPreview(true)}>
      <Icon.print className="h-4 w-4" /> 개인 편철 일괄 출력
    </Btn>
  )

  /* 수급자 선택 줄 — 전체 편철과 단계 화면이 같이 쓴다 */
  const residentRow = (
    <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-2.5 py-2">
      <span className="mr-0.5 flex items-center gap-1 text-[12.5px] font-bold text-ink-600">
        <Icon.user className="h-3.5 w-3.5" /> 수급자
      </span>
      <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
        {chips.map((c) => (
          <button
            key={c.id}
            onClick={() => setRid(c.id)}
            title={`${c.name} 개인 편철 — ${c.done}/${c.total} 항목 완료`}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[13px] font-bold transition',
              c.id === r.id
                ? 'border-brand-400 bg-brand-50 text-brand-800 shadow-[inset_0_0_0_1px_rgba(5,148,112,0.15)]'
                : 'border-ink-200 bg-white text-ink-800 hover:border-brand-200 hover:bg-ink-50',
            )}
          >
            {c.name}
            <span
              className={cn(
                'num rounded px-1 text-[11px] font-extrabold',
                c.pct === 100 ? 'bg-brand-100 text-brand-700' : 'bg-warn-50 text-warn-700',
              )}
            >
              {c.done}/{c.total}
            </span>
            <span className="text-[11px] font-semibold opacity-70">완료</span>
          </button>
        ))}
      </div>
      <span className="hidden shrink-0 text-[12px] text-ink-600 sm:inline">배지 숫자는 완료/대상 항목</span>
    </div>
  )

  /* ── 화면 하나(1-1) — 위에는 가로 탭, 아래는 고른 탭의 내용 ── */
  return (
    <>
      <PageHead
        no="1-1"
        title="수급자 개인 편철(정보관리)"
        desc={
          step
            ? `${step.no} ${step.title} — ${step.desc}`
            : '어르신 한 분의 기본정보·계약과 서류를 표준 6단계 순서로 한 권에 모았습니다. 위의 가로 탭에서 기본정보와 1-1-1~1-1-6을 바로 오갑니다.'
        }
        sign={false}
        actions={
          <>
            {tab === 'pledges' ? (
              <Btn variant="ghost" onClick={() => setBodyPreview(true)} title="서약·동의서 본문을 서류별 한 장으로 인쇄합니다">
                <Icon.print className="h-4 w-4" /> 서류 본문 출력
              </Btn>
            ) : null}
            {printBtn}
          </>
        }
      />

      {residentRow}
      <BinderTabs active={tab} onPick={openTab} states={stepStates} pct={binder.pct} />

      {step ? (
        <Card className="mb-4">
          <CardHead
            title={
              <span className="flex items-center gap-1.5">
                <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[12px] font-bold text-ink-700">{step.no}</span>
                {step.title}
                <StateChip state={step.state} />
              </span>
            }
            sub={`${r.name} · ${step.sub}`}
            icon={<Icon.doc />}
            right={
              step.consent ? null : (
                <Btn size="sm" variant={editorOn(step.key) ? 'soft' : 'primary'} onClick={() => toggleEditor(step.key)}>
                  <Icon.pen className="h-3.5 w-3.5" /> {editorOn(step.key) ? '작성·수정 접기' : '이 자리에서 작성·수정'}
                </Btn>
              )
            }
          />
          <div className="px-4 py-3">
            <div className="text-[13px] leading-relaxed text-ink-700">{step.note}</div>
            <FactList facts={step.facts} />

            {step.consent || step.key === 'cert' ? <StepDocCards step={step.key} state={state} r={r} open={tab === step.key} /> : null}

            {step.key === 'cert' ? (
              <div className="mt-3 rounded-xl border border-ink-200 bg-white">
                <div className="border-b border-ink-100 px-3 py-2 text-[12.5px] font-bold text-ink-800">인정서 · 표준 이용계획</div>
                <div className="grid gap-x-4 gap-y-1.5 px-3 py-2 text-[12.5px] sm:grid-cols-2">
                  <span className="text-ink-700">
                    <b className="text-ink-700">급여종류</b> {state.contracts?.[r.id]?.serviceType || '—'}
                  </span>
                  <span className="text-ink-700">
                    <b className="text-ink-700">제공일정</b>{' '}
                    {state.contracts?.[r.id]
                      ? `주 ${state.contracts[r.id].scheduleDays}일 · ${state.contracts[r.id].scheduleTimes}`
                      : '—'}
                  </span>
                  <span className="text-ink-700">
                    <b className="text-ink-700">납부</b> {state.contracts?.[r.id] ? `${payDayText(state.contracts[r.id])} · ${state.contracts[r.id].payMethod}` : '—'}
                  </span>
                  <span className="text-ink-700">
                    <b className="text-ink-700">비급여</b>{' '}
                    {(() => {
                      const ex = binderFees(state, r).ex
                      return ex.total ? `${ex.total.toLocaleString('ko-KR')}원` : '없음'
                    })()}
                  </span>
                </div>
              </div>
            ) : null}

            {/* 각종 서약서·동의서 목록은 위 StepDocCards 의 「있다/없다」 목록으로 통합했다(2026-12-11) */}

            {step.key === 'plan' ? (
              <div className="mt-3 rounded-xl border border-ink-200 bg-white">
                <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2">
                  <span className="text-[12.5px] font-bold text-ink-800">급여제공 변경내역</span>
                  <Badge tone={planChanges.length ? 'warn' : 'gray'}>{planChanges.length}건</Badge>
                </div>
                {planChanges.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[12.5px]">
                      <thead>
                        <tr className="bg-ink-50 text-ink-700">
                          <th className="px-2.5 py-1.5 text-left font-bold">변경일</th>
                          <th className="px-2.5 py-1.5 text-left font-bold">사유</th>
                          <th className="px-2.5 py-1.5 text-left font-bold">항목</th>
                          <th className="px-2.5 py-1.5 text-left font-bold">이전 → 이후</th>
                        </tr>
                      </thead>
                      <tbody>
                        {planChanges.slice(-5).map((c) => (
                          <tr key={c.id} className="border-t border-ink-100">
                            <td className="num px-2.5 py-1.5 text-ink-800">{c.date}</td>
                            <td className="px-2.5 py-1.5 text-ink-800">{c.reason}</td>
                            <td className="px-2.5 py-1.5 text-ink-700">{c.target}</td>
                            <td className="px-2.5 py-1.5 text-ink-700">
                              {c.before} → <b className="text-ink-700">{c.after}</b>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="px-3 py-2 text-[12.5px] text-ink-600">아직 변경된 내역이 없습니다.</div>
                )}
              </div>
            ) : null}

            {editorOn(step.key) && !step.consent ? (
              <div className="mt-3 rounded-xl border border-brand-200 bg-white p-2.5">
                <div className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-brand-700">
                  <Icon.pen className="h-3.5 w-3.5" /> 이 자리에서 작성·수정 — [수정]을 누르면 칸이 열리고, [저장]하면 바로 반영됩니다.
                </div>
                <StepEditor step={step.key} rid={r.id} />
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 bg-ink-50/50 px-4 py-2">
            <span className="text-[12px] text-ink-600">
              편철 완비율 {binder.done}/{binder.applicable} ({binder.pct}%) · 보호자 동의 {binder.consentDone}/
              {binder.consentNeed} 완료
            </span>
            <span className="flex items-center gap-1.5">
              {idx > 0 ? (
                <Btn size="sm" onClick={() => openStep(BINDER_STEPS[idx - 1].key)}>
                  이전 단계
                </Btn>
              ) : null}
              {idx >= 0 && idx < BINDER_STEPS.length - 1 ? (
                <Btn size="sm" onClick={() => openStep(BINDER_STEPS[idx + 1].key)}>
                  다음 단계 <Icon.chevron className="h-3.5 w-3.5" />
                </Btn>
              ) : null}
            </span>
          </div>
        </Card>
      ) : (
        <>
      {/* 기본정보 — 1-1 수급자 정보관리를 편철 첫 영역으로 흡수(조회·수정·신규 등록) */}
      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
            <Icon.user className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13px] font-extrabold text-ink-900">수급자 기본정보</span>
          <Badge tone="gray">1-1 정보관리 통합</Badge>
          <span className="text-[12px] text-ink-600">인적사항 · 인정기간 · 보호자 · 입소 계약서 · 제공문서</span>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            <Btn size="sm" variant={basicOpen ? 'soft' : 'ghost'} onClick={() => setBasicOpen((v) => !v)} title="인적사항·인정기간·입소 계약서·제공문서를 이 자리에서 고칩니다">
              <Icon.pen className="h-3.5 w-3.5" /> {basicOpen ? '기본정보 접기' : '기본정보 수정'}
            </Btn>
            <Btn size="sm" variant="primary" onClick={() => setNewOpen(true)}>
              <Icon.plus className="h-3.5 w-3.5" /> 신규 입소자 등록
            </Btn>
          </span>
        </div>
        <div className="grid gap-x-4 gap-y-1.5 px-4 py-2.5 text-[12.5px] text-ink-700 sm:grid-cols-2 lg:grid-cols-3">
          <span><b className="text-ink-700">성명</b> {r.name} · {r.gender}</span>
          <span><b className="text-ink-700">생년월일</b> {r.birth} (만 {ageOf(r.birth)}세)</span>
          <span><b className="text-ink-700">등급·인정번호</b> {r.grade} · {r.certNo || '—'}</span>
          <span><b className="text-ink-700">인정기간</b> {r.certFrom} ~ {r.certTo}</span>
          <span>
            <b className="text-ink-700">본인부담률</b>{' '}
            <span className="num rounded bg-brand-50 px-1.5 py-[1px] text-[12px] font-extrabold text-brand-800">
              {copayLabel(copayRateOf(state, r.id))}
            </span>
            <span className="ml-1 text-[11.5px] text-ink-600"> · 6번 본인부담금 청구에 적용</span>
          </span>
          <span><b className="text-ink-700">입소일·생활실</b> {r.admitDate} · {r.room || '미배정'}</span>
          {(() => {
            /* 7-2 수가설정 × 7-3 생활실 — 이 어르신에게 적용되는 상급침실료를 기본정보에서 바로 보여 준다 */
            const t = ensureFeeTable(state.feeTable)
            const type = typeOfRoom(state.rooms, r.room)
            const days = Number(state.contracts?.[r.id]?.daysPerMonth) || t.daysPerMonth
            const ex = contractExtras(state.contracts?.[r.id], t, { roomName: r.room, roomType: type, days })
            return (
              <span>
                <b className="text-ink-700">상급침실료</b> {type} 1일{' '}
                <span className="num">{won(roomRateOf(t, type))}</span> · 월{' '}
                <span className="num font-semibold text-ink-800">{won(ex.room)}</span>
                <span className="ml-1 text-[11.5px] text-ink-600">
                  (7-2 수가설정 × 생활실{state.contracts?.[r.id]?.feeMode === 'custom' ? ' · 계약서 개별 단가' : ''})
                </span>
              </span>
            )
          })()}
          <span><b className="text-ink-700">보호자</b> {r.guardian?.name || '—'}({r.guardian?.relation || '—'}) {r.guardian?.phone || ''}</span>
          <span><b className="text-ink-700">담당</b> {state.staff.find((s) => s.id === r.staffId)?.name ?? r.staffId}</span>
          <span>
            <b className="text-ink-700">서류 보유</b> 입소 계약서 {binder.flags.contract} · 인정서 {binder.flags.cert} · 서약·동의서{' '}
            {binder.flags.docsPresent}/{binder.flags.docsTotal} 있다
          </span>
        </div>
        {basicOpen ? (
          <div className="border-t border-ink-100 px-3 py-3">
            <BasicPage key={`basic-${r.id}`} embedded />
          </div>
        ) : null}
      </Card>

      {/* 서류 보유 현황 — 기본정보에서 한눈에 보고 바로 [있다]/[없다] (2026-12-11) */}
      <PresenceSummaryCard state={state} r={r} onOpen={openTab} />

      {/* 표지 — 인적사항 + 주의사항 + 완비율 */}
      <Card className="mb-4">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_288px]">
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-500 text-[15px] font-extrabold text-white">
                {r.name.slice(0, 1)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[19px] font-extrabold tracking-tight text-ink-900">{r.name}</span>
                  <Badge tone="blue">{r.grade}</Badge>
                  <Badge tone={r.status === '입소중' ? 'brand' : r.status === '외출중' ? 'warn' : 'gray'}>{r.status}</Badge>
                </div>
                <div className="mt-0.5 text-[13px] text-ink-700">
                  {r.birth} (만 {ageOf(r.birth)}세) · {r.gender} · {r.room} · 담당{' '}
                  {state.staff.find((s) => s.id === r.staffId)?.name ?? r.staffId}
                </div>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <span className="chip border-ink-200 bg-white text-ink-800">인정 {r.certFrom} ~ {r.certTo}</span>
                <span className="chip border-brand-200 bg-brand-50 text-brand-800">본인부담 {copayLabel(copayRateOf(state, r.id))}</span>
                <span className="chip border-ink-200 bg-white text-ink-800">입소 {r.admitDate}</span>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-bold text-ink-700">
                <Icon.alert className="h-3.5 w-3.5 text-warn-500" /> 주요 주의사항
              </div>
              <div className="flex flex-wrap gap-1.5">
                {binder.caution.length ? (
                  binder.caution.map((c) => (
                    <span key={c} className="chip border-warn-200 bg-warn-50 text-warn-800">
                      {c}
                    </span>
                  ))
                ) : (
                  <span className="text-[12.5px] text-ink-600">특이 주의사항 없음</span>
                )}
              </div>
              <div className="mt-2 text-[12.5px] leading-relaxed text-ink-700">
                <b className="text-ink-700">질환</b> {r.disease || '—'}
                {r.note ? (
                  <>
                    {' '}
                    · <b className="text-ink-700">특이</b> {r.note}
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="border-t border-ink-200 bg-brand-50/40 p-4 sm:p-5 lg:border-l lg:border-t-0">
            <div className="flex items-baseline justify-between">
              <span className="text-[13px] font-bold text-ink-800">편철 완비율</span>
              <span className="num text-[24px] font-extrabold leading-none text-brand-700">{binder.pct}%</span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-ink-200">
              <div
                className={cn('h-full rounded-full transition-all', binder.pct === 100 ? 'bg-brand-500' : 'bg-warn-400')}
                style={{ width: `${binder.pct}%` }}
              />
            </div>
            <div className="mt-2 text-[13.5px] font-bold text-ink-800">
              {binder.done}/{binder.applicable} 항목 완료
              {binder.done < binder.applicable ? (
                <span className="ml-1 font-semibold text-warn-700">· {binder.applicable - binder.done}건 보완 필요</span>
              ) : (
                <span className="ml-1 font-semibold text-brand-700">· 평가 제출 가능</span>
              )}
            </div>
            <div className="mt-1 text-[12px] text-ink-600">
              대상 항목 {binder.applicable}개 기준 · 외출·외박처럼 기록이 없어 해당 없는 항목은 빼고 셉니다.
            </div>
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              {(['완료', '미비', '해당없음'] as ItemState[]).map((s) => (
                <div key={s} className="rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-center">
                  <div className="num text-[15px] font-extrabold text-ink-800">
                    {binder.items.filter((i) => i.state === s).length}
                  </div>
                  <div className="text-[11.5px] font-semibold text-ink-600">{s}</div>
                </div>
              ))}
            </div>
            <div className="mt-2 rounded-lg border border-brand-200 bg-white px-2 py-1.5 text-[12.5px] text-ink-800">
              보호자 동의 <b className="num text-brand-700">{binder.consentDone}/{binder.consentNeed}</b> 완료
              <div className="text-[11.5px] text-ink-600">1-1-1 계약서 · 1-1-3 서약·동의서 · 1-1-5 급여제공계획</div>
            </div>
          </div>
        </div>
      </Card>

      {/* 목차 — 6단계 + 부록 + 제공현황 */}
      <Card className="mb-4">
        <CardHead
          title="편철 목차 — 표준 6단계"
          sub={`${r.name} · ①~⑥ 순서 그대로 · 부록 ${binder.appendix.length}종`}
          icon={<Icon.grid />}
          right={
            <span className="text-[12.5px] font-semibold text-ink-600">
              {binder.done}/{binder.applicable} 완료 · {fmtKoFull(today)} 기준
            </span>
          }
        />
        <div className="divide-y divide-ink-100">
          {binder.steps.map((s, i) => (
            <div key={s.key} className="flex items-center gap-2 px-4 py-1.5">
              <span className="num grid h-5 w-5 shrink-0 place-items-center rounded bg-ink-100 text-[11.5px] font-extrabold text-ink-700">
                {i + 1}
              </span>
              <span className="num w-[42px] shrink-0 text-[11.5px] font-bold text-ink-600">{s.no}</span>
              <button
                onClick={() => scrollTo(`s${i + 1}`)}
                className="min-w-0 flex-1 truncate text-left text-[13.5px] font-semibold text-ink-700 hover:text-brand-700"
                title={`${s.title} — ${s.note}`}
              >
                {s.title}
                {s.consent ? <span className="ml-1 rounded bg-brand-50 px-1 text-[10.5px] font-bold text-brand-700">보호자 동의</span> : null}
              </button>
              <StateChip state={s.state} />
              <button
                onClick={() => openStep(s.key)}
                className="shrink-0 rounded px-1.5 py-0.5 text-[11.5px] font-bold text-ink-600 hover:bg-ink-50 hover:text-brand-700"
                title="이 단계만 열기"
              >
                열기 <Icon.chevron className="inline h-3 w-3" />
              </button>
            </div>
          ))}
          <button
            onClick={() => scrollTo('appendix')}
            className="flex w-full items-center gap-2 px-4 py-1.5 text-left hover:bg-ink-50"
            title="상담·외출·가정통신문·연간현황"
          >
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-ink-100 text-[11.5px] font-extrabold text-ink-600">＋</span>
            <span className="num w-[42px] shrink-0 text-[11.5px] font-bold text-ink-600">부록</span>
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink-700">
              상담 · 외출·외박 · 가정통신문 · 연간현황
            </span>
            <span className="shrink-0 rounded bg-ink-100 px-1 text-[11px] font-bold text-ink-700">{binder.appendix.length}종</span>
          </button>
          <button
            onClick={() => scrollTo('s7')}
            className="flex w-full items-center gap-2 px-4 py-1.5 text-left hover:bg-ink-50"
            title="요양·간호·프로그램 제공 현황"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500" />
            <span className="num w-[42px] shrink-0 text-[11.5px] font-bold text-ink-600">2-1~</span>
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink-700">
              요양·간호·치료·프로그램 제공 현황
            </span>
            <span className="shrink-0 rounded bg-ink-100 px-1 text-[11px] font-bold text-ink-700">연동</span>
          </button>
        </div>
      </Card>

      {/* 6단계 본문 */}
      <div className="grid gap-4">
        {binder.steps.map((s, i) => (
          <Card key={s.key} className="scroll-mt-3">
            <div id={`binder-s${i + 1}`} className="scroll-mt-3" />
            <CardHead
              title={
                <span className="flex items-center gap-1.5">
                  <span className="text-[13px] text-brand-600">{['①', '②', '③', '④', '⑤', '⑥'][i]}</span>
                  <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-700">{s.no}</span>
                  {s.title}
                  <StateChip state={s.state} />
                </span>
              }
              sub={s.sub}
              icon={<Icon.doc />}
              right={
                <>
                  <Btn size="sm" onClick={() => openStep(s.key)} title="이 단계만 열기">
                    단계 열기
                  </Btn>
                  {s.consent ? null : (
                    <Btn size="sm" variant={editorOn(s.key) ? 'soft' : 'primary'} onClick={() => toggleEditor(s.key)}>
                      <Icon.pen className="h-3.5 w-3.5" /> {editorOn(s.key) ? '작성·수정 접기' : '이 자리에서 작성·수정'}
                    </Btn>
                  )}
                </>
              }
            />
            <div className="px-4 py-3">
              <div className="text-[12.5px] leading-relaxed text-ink-700">{s.note}</div>
              <FactList facts={s.facts} />
              {s.consent || s.key === 'cert' ? <StepDocCards step={s.key} state={state} r={r} open={false} summary /> : null}
              {editorOn(s.key) && !s.consent ? (
                <div className="mt-3 rounded-xl border border-brand-200 bg-white p-2.5">
                  <StepEditor step={s.key} rid={r.id} />
                </div>
              ) : null}
            </div>
          </Card>
        ))}

        {/* 부록 */}
        <Card className="scroll-mt-3">
          <div id="binder-appendix" className="scroll-mt-3" />
          <CardHead
            title={
              <span className="flex items-center gap-1.5">
                <span className="text-[13px] text-ink-600">＋</span>
                부록 — 상담 · 외출 · 가정통신문 · 연간 현황
              </span>
            }
            sub="1-4 · 1-5 · 1-6 · 1-7 연동"
            icon={<Icon.history />}
          />
          <div className="divide-y divide-ink-100">
            {binder.appendix.map((it) => (
              <div key={it.key} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-700">{it.no}</span>
                    <span className="text-[13.5px] font-bold text-ink-900">{it.title}</span>
                    <StateChip state={it.state} />
                  </div>
                  <div className="mt-0.5 text-[12.5px] leading-relaxed text-ink-700">{it.note}</div>
                  <FactList facts={it.facts} />
                </div>
                <Btn
                  size="sm"
                  className="justify-self-start sm:justify-self-end"
                  onClick={() => {
                    setRid(r.id)
                    go(it.screen)
                  }}
                >
                  <Icon.pen className="h-3.5 w-3.5" /> 해당 서식에서 {it.action}
                </Btn>
              </div>
            ))}
          </div>
        </Card>

        {/* ⑦ 제공 현황 */}
        <Card>
          <div id="binder-s7" className="scroll-mt-3" />
          <CardHead
            title={
              <span className="flex items-center gap-1.5">
                <span className="text-[13px] text-brand-600">⑦</span>
                요양 · 간호 · 프로그램 제공 현황
              </span>
            }
            sub="2-1 · 3-1 · 5-2 기록 연동 · 이번 달 기준"
            icon={<Icon.history />}
            right={<span className="text-[12.5px] font-semibold text-ink-600">{today.slice(0, 7)}</span>}
          />
          <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-4">
            {binder.supply.map((s) => (
              <div key={s.key} className="rounded-xl border border-ink-200 bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-700">{s.no}</span>
                  <span
                    className={cn(
                      'rounded px-1 py-[1px] text-[11px] font-bold',
                      s.count ? 'bg-brand-50 text-brand-700' : 'bg-warn-50 text-warn-700',
                    )}
                  >
                    {s.count ? '기록 있음' : '기록 없음'}
                  </span>
                </div>
                <div className="mt-1.5 text-[13.5px] font-bold text-ink-800">{s.title}</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="num text-[21px] font-extrabold leading-none text-ink-900">{s.count}</span>
                  <span className="text-[12.5px] font-semibold text-ink-600">{s.unit} / 이번 달</span>
                </div>
                <div className="mt-1 text-[12px] text-ink-700">{s.detail}</div>
                <div className="mt-1 text-[12px] text-ink-600">최근 {s.last || '—'}</div>
                <button
                  onClick={() => {
                    setRid(r.id)
                    go(s.screen)
                  }}
                  className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-ink-200 px-2 py-1 text-[12.5px] font-bold text-ink-800 transition hover:border-brand-300 hover:text-brand-700"
                >
                  기록 열기 <Icon.chevron className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="border-t border-ink-100 px-4 py-2.5 text-[12.5px] leading-relaxed text-ink-600">
            제공 기록은 날마다 쌓이는 대장이라 편철 완비율에는 넣지 않고, 이번 달 기록이 있는지만 보여 줍니다.
            평가 때는 <b className="text-ink-800">[개인 편철 일괄 출력]</b>으로 표지와 함께 한 번에 인쇄합니다.
          </div>
        </Card>
      </div>
        </>
      )}

      <DocPreviewModal
        open={preview}
        onClose={() => setPreview(false)}
        docs={docs}
        title={`${r.name} 개인 편철 일괄 출력`}
        sub={`표지 + 6단계 서류 ${docs.length}장 · 확인 후 인쇄하거나 PDF로 저장합니다.`}
      />

      <DocPreviewModal
        open={bodyPreview}
        onClose={() => setBodyPreview(false)}
        docs={pledgeDocs}
        title={`${r.name} 서약·동의서 본문`}
        sub={`1-1-3 서류 ${pledgeDocs.length}종 · 서류마다 한 장으로 인쇄해 손으로 서명받습니다.`}
      />

      <NewResidentModal open={newOpen} onClose={() => setNewOpen(false)} />
    </>
  )
}

/* ───────── 서류 보유(있다/없다) — 계약서·인정서·서약서 화면의 첫 줄 ─────────
 *  2026-12-11 사용자 지시: 「서류 본문을 다 넣지 말고, 받아 오면 있다/없다만 고르자.」
 *   · [있다]·[없다]를 누르면 그 자리에서 저장된다(따로 [저장]을 누르지 않는다).
 *   · 수급자 기본정보(성명·등급·인정번호·인정기간·입소일·보호자)는 위 「자동으로 가져온 값」에
 *     그대로 뜨고, 서류 본문·보호자 동의·서명·파일은 「선택」 접이 영역으로 내려 둔다.
 *   · 예전에 적어 둔 본문이 있으면 접이 영역 안에 그대로 남아 있다(지우지 않는다).
 */
function StepDocCards({ step, state, r, open, summary = false }: { step: StepKey; state: AppState; r: Resident; open: boolean; summary?: boolean }) {
  const { update, setFlash } = useStore()
  const contract = state.contracts?.[r.id]

  const pickSlot = (slot: PresenceSlot, title: string, v: Presence) => {
    update((d) => {
      setPresence(d, r.id, slot, v)
    })
    setFlash(`${title} 서류를 「${v}」로 저장했습니다.`)
  }
  const pickDoc = (key: string, v: Presence) => {
    update((d) => {
      setDocItemPresence(d, r.id, key, v)
    })
    const label = DOC_SPECS.find((s) => s.key === key)?.label ?? key
    setFlash(`${label} — 「${v}」로 저장했습니다.`)
  }
  /* 기본정보(1-1) 탭에서는 같은 선택을 위 「서류 보유 현황」 카드에서 하므로 여기서는 그리지 않는다 */
  if (summary) return null

  if (step === 'contract') {
    return (
      <div className="mt-3 space-y-2">
        <ResidentAutoStrip state={state} r={r} />
        <PresenceCard
          no="1-1-1"
          title="입소 계약서"
          sub="장기요양급여 이용계약서 — 원본·사본을 보관 중이면 [있다]"
          value={presenceOf(state, r, 'contract')}
          onChange={(v) => pickSlot('contract', '입소 계약서', v)}
          note={
            contract
              ? `계약 ${contract.no} · ${contract.from} ~ ${contract.to}${contract.guardianSigned ? ' · 보호자 서명 완료' : ' · 보호자 서명 전'}`
              : '저장된 계약 내용은 없습니다 — 서류만 있으면 [있다]로 충분하고, 계약 조건은 아래에서 채울 수 있습니다.'
          }
        />
        <details className="rounded-xl border border-ink-200 bg-white">
          <summary className="cursor-pointer select-none px-3 py-2 text-[12.5px] font-bold text-ink-800">
            계약 내용 · 보호자 동의 · 서명 (선택 — 비워 두어도 됩니다)
          </summary>
          <div className="border-t border-ink-100 px-2.5 py-2.5">
            <DocConsentCard
              rid={r.id}
              doc="contract"
              title="입소 계약서"
              subtitle="장기요양급여 이용계약서 · 눌러서 본문·서명"
              defaultOpen={open}
              body={<ContractBody state={state} r={r} />}
              editor={<BasicPage key={`c-${r.id}`} embedded initialTab="contract" />}
            />
          </div>
        </details>
      </div>
    )
  }
  if (step === 'cert') {
    const certFile = state.certDocs?.[r.id]
    return (
      <div className="mt-3 space-y-2">
        <ResidentAutoStrip state={state} r={r} />
        <PresenceCard
          no="1-1-2 ①"
          title="장기요양인정서"
          sub="공단이 발행한 인정서 — 인정번호·등급·인정기간은 기본정보와 같습니다"
          value={presenceOf(state, r, 'cert')}
          onChange={(v) => pickSlot('cert', '장기요양인정서', v)}
          note={
            <>
              인정번호 <b className="num">{r.certNo || '—'}</b> · {r.grade} · {r.certFrom || '—'} ~ {r.certTo || '—'}
              {certFile?.name ? ` · 파일 ${certFile.name}` : ''}
            </>
          }
        />
        <PresenceCard
          no="1-1-2 ②"
          title="표준장기요양이용계획서"
          sub="공단이 발행한 표준이용계획서 — 급여종류·제공일정"
          value={presenceOf(state, r, 'stdplan')}
          onChange={(v) => pickSlot('stdplan', '표준장기요양이용계획서', v)}
          note={contract ? `${contract.serviceType} · 주 ${contract.scheduleDays}일 · ${contract.scheduleTimes}` : undefined}
        />
        <details className="rounded-xl border border-ink-200 bg-white">
          <summary className="cursor-pointer select-none px-3 py-2 text-[12.5px] font-bold text-ink-800">
            인정서·표준이용계획서 파일 올리기 · 인정정보 수정 (선택 — 비워 두어도 됩니다)
          </summary>
          <div className="border-t border-ink-100 px-2.5 py-2.5">
            <CertFilePanel rid={r.id} />
          </div>
        </details>
      </div>
    )
  }
  if (step === 'plan') {
    return (
      <div className="mt-3">
        <DocConsentCard
          rid={r.id}
          doc="plan"
          title="장기요양급여 제공계획 및 변경내역"
          subtitle="급여제공계획서 · 눌러서 본문·서명"
          defaultOpen={open}
          body={<PlanBody state={state} r={r} />}
          editor={<PlanPage key={`p-${r.id}`} embedded />}
        />
      </div>
    )
  }

  /* 각종 서약서 및 동의서 — 개인정보·초상권·응급이송·CCTV … 서류마다 [있다]/[없다] */
  const items = docItemsOf(r).map((d) => ({ ...d, sub: DOC_SPECS.find((s) => s.key === d.key)?.purpose }))
  const present = items.filter((i) => i.presence === '있다').length
  return (
    <div className="mt-3 space-y-2">
      <ResidentAutoStrip state={state} r={r} />
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-xl border-2 border-brand-200 bg-brand-50/60 px-3 py-2">
        <span className="text-[12.5px] font-extrabold text-ink-800">서약서·동의서 보유</span>
        <span className="flex items-baseline gap-0.5">
          <span className="num text-[17px] font-extrabold leading-none text-brand-800">{present}</span>
          <span className="num text-[12.5px] font-bold text-ink-600">/{items.length} 있다</span>
        </span>
        <span className="text-[12px] leading-snug text-ink-600">받아 오면 [있다]만 눌러 두세요 — 본문·서명은 비워 두어도 됩니다.</span>
        <button
          type="button"
          onClick={() => {
            update((d) => {
              items.forEach((i) => setDocItemPresence(d, r.id, i.key, '있다'))
            })
            setFlash(`서약서·동의서 ${items.length}종을 모두 「있다」로 저장했습니다. 받지 않은 서류는 [없다]로 다시 눌러 주세요.`)
          }}
          className="ml-auto rounded-lg border-2 border-brand-600 bg-white px-2.5 py-1 text-[12.5px] font-extrabold text-brand-800 transition hover:bg-brand-50"
        >
          모두 있다로 표시
        </button>
      </div>
      <PresenceList
        items={items}
        onPick={pickDoc}
        bodyOf={(k) => {
          const spec = DOC_SPECS.find((s) => s.key === k)
          if (!spec) return null
          const st = (r.docs ?? []).find((d) => d.key === k)
          return (
            <div className="space-y-2">
              <DocConsentCard
                rid={r.id}
                doc={`pledges:${spec.key}`}
                title={spec.label}
                subtitle={`${st?.state === '제공' ? '수령 확인' : '보유 없음'} · 보호자 동의`}
                defaultOpen
                body={<PledgeBody spec={spec} state={state} r={r} />}
              />
              {/* 1-1-3 안의 '수급자 제재 기록' 대장은 문서가 아니라 날마다 쌓는 기록이라
                  접지 않고 목록 아래에 늘 펼쳐 둔다(삭제·확인 절차도 그대로). */}
            </div>
          )
        }}
      />
      <RestraintRecord rid={r.id} />
    </div>
  )
}

/** 입소 계약서 본문 */
function ContractBody({ state, r }: { state: AppState; r: Resident }) {
  const c = state.contracts?.[r.id]
  const ex = c ? extraMonthlyOf(c, Number(c.daysPerMonth) || 30) : undefined
  const extraText = ex
    ? ex.total
      ? `월 ${won(ex.total)} (④ 식사 ${won(ex.meal)} · ⑤ 상급침실 ${won(ex.room)} · ⑥ 이·미용 ${won(ex.beauty)} · ⑦ 간식 ${won(ex.snack)}${ex.other ? ` · ⑦ 기타 ${won(ex.other)}` : ''})`
      : '없음'
    : '없음'
  const rows: [string, string][] = [
    ['계약기간', c ? `${c.from} ~ ${c.to}` : '—'],
    ['급여종류', c?.serviceType ?? '시설급여(노인요양시설)'],
    ['일일수가', c?.dailyFee ? `${Number(c.dailyFee).toLocaleString('ko-KR')}원` : '—'],
    ['월 급여일수', c?.daysPerMonth ? `${c.daysPerMonth}일` : '—'],
    ['본인부담률', copayLabel(copayRateOf(state, r.id))],
    ['비급여(월)', extraText],
    ['납부', c ? `${payDayText(c)} · ${c.payMethod}` : '—'],
    ['제공일정', c ? `주 ${c.scheduleDays}일 · ${c.scheduleTimes}${c.scheduleNote ? ` · ${c.scheduleNote}` : ''}` : '—'],
  ]
  return (
    <div className="space-y-2">
      <div className="text-center text-[13px] font-bold">장기요양급여 이용계약서</div>
      <p>
        수급자 <b>{r.name}</b>({r.birth}, {r.gender}·{r.grade})와 아름다운요양원은 장기요양급여 이용에 관하여 아래와 같이
        계약을 체결합니다.
      </p>
      <table className="w-full border-collapse text-[11.5px]">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th className="w-[26%] border border-ink-200 bg-ink-50 px-1.5 py-0.5 text-left font-bold">{k}</th>
              <td className="border border-ink-200 px-1.5 py-0.5">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {c?.special ? <p className="whitespace-pre-wrap">특약사항: {c.special}</p> : null}
      <p>
        계약일 {c?.date || '—'} · 수급자와 보호자는 계약서 1부와 약관 전문 1부를 교부받았으며, 계약 내용을 설명받고 이에
        동의합니다.
      </p>
      <div className="rounded-md border border-ink-200 bg-ink-50/60 px-2 py-1.5">
        <div className="mb-1 text-[11.5px] font-bold text-ink-700">이 계약서에 붙는 표준약관(제10068호) 조문</div>
        <ol className="grid grid-cols-2 gap-x-3 gap-y-[1px] text-[10.5px] leading-snug text-ink-800">
          {STANDARD_TERMS.flatMap((ch) => ch.articles).map((a) => (
            <li key={a.no} className="truncate" title={`${a.no} ${a.title}`}>
              <b className="text-ink-700">{a.no}</b> {a.title}
            </li>
          ))}
        </ol>
      </div>
      <details className="rounded-md border border-ink-200 bg-white px-2 py-1.5">
        <summary className="cursor-pointer text-[11.5px] font-bold text-brand-700">
          약관 전문 보기 — {TERMS_TITLE} (제1조 ~ 제{STANDARD_TERMS.flatMap((c) => c.articles).length}조)
        </summary>
        <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-ink-700">
          <div className="text-center text-[12px] font-bold">{TERMS_TITLE}</div>
          {TERMS_PREFIX.map((t) => (
            <p key={t.slice(0, 20)} className="whitespace-pre-wrap">
              {t}
            </p>
          ))}
          {STANDARD_TERMS.map((ch) => (
            <div key={ch.title} className="space-y-1">
              <div className="mt-1 border-t border-ink-100 pt-1 text-[11.5px] font-bold text-ink-800">{ch.title}</div>
              {ch.articles.map((a) => (
                <div key={a.no}>
                  <div className="font-semibold text-ink-800">
                    {a.no}({a.title})
                  </div>
                  {a.body.map((b, i) => (
                    <p key={i} className="whitespace-pre-wrap pl-1">
                      {['', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'][i] ?? `${i}.`} {b}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          ))}
          <p className="pt-1 text-right">아름다운요양원장 (직인)</p>
        </div>
      </details>
      <p className="text-right">아름다운요양원장 (직인)</p>
    </div>
  )
}

/** 급여제공계획서 본문 */
function PlanBody({ state, r }: { state: AppState; r: Resident }) {
  const p = state.plans?.[r.id]
  if (!p) return <p className="text-[12px]">아직 급여제공계획서가 없습니다.</p>
  return (
    <div className="space-y-2">
      <div className="text-center text-[13px] font-bold">장기요양급여 제공계획서</div>
      <p>
        {r.name}({r.grade}) · 적용기간 {p.from} ~ {p.to} · 작성일 {p.date} · 총괄확인 {staffName(state, p.supervisor)}
      </p>
      <p>
        <b>목표</b> {p.goal || '—'}
      </p>
      <p className="whitespace-pre-wrap">
        <b>종합의견</b> {p.opinion || '—'}
      </p>
      {(p.items ?? []).length ? (
        <table className="w-full border-collapse text-[11.5px]">
          <thead>
            <tr>
              {['필요영역', '급여항목', '세부제공내용', '주기', '횟수'].map((h) => (
                <th key={h} className="border border-ink-200 bg-ink-50 px-1.5 py-0.5 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(p.items ?? []).slice(0, 8).map((i) => (
              <tr key={i.key}>
                <td className="border border-ink-200 px-1.5 py-0.5">{i.area}</td>
                <td className="border border-ink-200 px-1.5 py-0.5">{i.group}</td>
                <td className="border border-ink-200 px-1.5 py-0.5">{i.detail || i.need}</td>
                <td className="border border-ink-200 px-1.5 py-0.5">{i.cycle}</td>
                <td className="border border-ink-200 px-1.5 py-0.5">{i.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <p>위 계획을 설명받고 이에 동의합니다. 동의자: {p.agreeBy || '(서명)'} ({p.agreeRel || '보호자'})</p>
    </div>
  )
}

/** 서약서·동의서 본문 — 아름다운요양원 실제 양식 문구 */
function PledgeBody({ spec, state, r }: { spec: (typeof DOC_SPECS)[number]; state?: AppState; r?: Resident }) {
  /* 보호자 서명 — 서류마다 따로 보관한 슬롯(guardian:수급자:etc:pledges:키)에서 그대로 찍는다 */
  const gsig = state && r ? state.signatures?.[`guardian:${r.id}:${signSlotOf(`pledges:${spec.key}`)}`] : undefined
  const head = state?.staff.find((s) => s.roles.includes('시설장'))
  const headSig = state && head ? state.signatures?.[`staff:${head.id}`] : undefined
  const contract = state && r ? state.contracts?.[r.id] : undefined
  const { update, setFlash } = useStore()
  /* 이 서류에서 고른 항목 — 응급이송 기도삽관·심폐소생술 실시/미실시 등 */
  const chosen = (r?.docs ?? []).find((d) => d.key === spec.key)?.choices ?? []
  /* 한 묶음(기도삽관 / 심폐소생술) 안에서는 하나만 고른다 — 고른 것을 다시 누르면 비운다 */
  const pickChoice = (options: string[], option: string) => {
    if (!r) return
    const was = chosen.includes(option)
    update((d) => {
      const res = d.residents.find((x) => x.id === r.id)
      if (!res) return
      res.docs = res.docs ?? []
      let it = res.docs.find((x) => x.key === spec.key)
      if (!it) {
        it = { key: spec.key, label: spec.label, state: '미작성' }
        res.docs.push(it)
      }
      const cur = it.choices ?? []
      const others = cur.filter((c) => !options.includes(c))
      it.choices = was ? others : [...others, option]
    })
    setFlash(was ? `${spec.label} — ‘${option}’ 선택을 지웠습니다.` : `${spec.label} — ‘${option}’ 로 저장했습니다.`)
  }
  return (
    <div className="space-y-1.5">
      <div className="text-center text-[13px] font-bold">{spec.label}</div>
      <p className="text-[11.5px] text-ink-700">{spec.purpose}</p>
      {spec.paragraphs?.map((p, i) => (
        <p key={i} className="whitespace-pre-wrap">
          {p}
        </p>
      ))}
      {/* 급여제공 안내문 — 1-1-1 계약서·1-1-3 보호자 정보에서 그대로 채운다 */}
      {spec.key === 'guide' && r ? (
        <table className="w-full border-collapse text-[11.5px]">
          <tbody>
            {guideRows(state, r).map(([k, v]) => (
              <tr key={k}>
                <th className="w-[96px] border border-ink-300 bg-ink-50 px-1.5 py-0.5 text-left font-bold">{k}</th>
                <td className="border border-ink-300 px-1.5 py-0.5">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {/* 응급연락 안내문 — 보호자·기관·119 연락 체계 */}
      {spec.key === 'emergency' && r ? (
        <table className="w-full border-collapse text-[11.5px]">
          <thead>
            <tr>
              {['구분', '연락처', '연락 순서·내용'].map((h) => (
                <th key={h} className="border border-ink-300 bg-ink-50 px-1.5 py-0.5 text-left font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {emergencyRows(state, r).map(([k, v, m]) => (
              <tr key={k}>
                <th className="w-[82px] border border-ink-300 bg-ink-50 px-1.5 py-0.5 text-left font-bold">{k}</th>
                <td className="w-[150px] border border-ink-300 px-1.5 py-0.5">{v}</td>
                <td className="border border-ink-300 px-1.5 py-0.5">{m}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {spec.sections?.map((sec) => (
        <div key={sec.title} className="mt-1 space-y-1">
          <div className="mt-2 flex items-center gap-2">
            <span className="grid h-4 w-4 shrink-0 place-items-center bg-ink-800 text-[10px] font-bold text-white">■</span>
            <span className="border-b border-ink-400 pb-0.5 text-[12.5px] font-extrabold text-ink-900">{sec.title}</span>
          </div>
          {sec.paragraphs?.map((p, i) => (
            <p key={i} className="whitespace-pre-wrap font-semibold">
              {p}
            </p>
          ))}
          {sec.bullets?.length ? (
            <ul className="ml-3 list-disc space-y-0.5">
              {sec.bullets.map((b) => (
                <li key={b} className="whitespace-pre-wrap">
                  {b}
                </li>
              ))}
            </ul>
          ) : null}
          {sec.note ? <p className="font-semibold">■ {sec.note}</p> : null}
          {sec.table?.length ? (
            <table className="w-full border-collapse text-[11.5px]">
              <tbody>
                {sec.table.map(([k, v]) => (
                  <tr key={k}>
                    <th className="w-[110px] border border-ink-600 bg-ink-50 px-1.5 py-1 text-center font-bold">{k}</th>
                    <td className="border border-ink-600 px-1.5 py-1 leading-relaxed">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {sec.law ? (
            <div className="whitespace-pre-wrap border border-ink-700 bg-white px-2 py-1.5 text-[11px] leading-relaxed text-ink-800">{sec.law}</div>
          ) : null}
        </div>
      ))}
      {spec.choices?.length ? (
        <div className="mt-1 space-y-1 rounded-lg border border-ink-200 bg-ink-50/40 px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[12px] font-bold text-ink-700">선택 항목</span>
            <span className="text-[11.5px] text-ink-600">누르면 바로 저장되고 인쇄에도 ☑ 로 찍힙니다. 한 묶음에서는 하나만 골라집니다.</span>
            {r ? null : <span className="text-[11.5px] text-warn-700">어르신을 먼저 골라 주세요.</span>}
          </div>
          {choiceGroupsOf(spec).map((g) => {
            const picked = g.options.filter((o) => chosen.includes(o))
            return (
              <div key={g.label || '기본'} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {g.label ? <span className="w-[86px] shrink-0 text-[12px] font-bold text-ink-800">{g.label}</span> : null}
                <Pick
                  size="sm"
                  ariaLabel={g.label ? `${spec.label} ${g.label}` : spec.label}
                  options={g.options.map((o) => ({
                    value: o,
                    label: (
                      <span className="inline-flex items-center gap-1">
                        <span>{chosen.includes(o) ? '☑' : '□'}</span>
                        {choiceLabelOf(g.label, o)}
                      </span>
                    ),
                  }))}
                  value={picked[0] ?? ''}
                  onPick={(v) => pickChoice(g.options, v)}
                />
              </div>
            )
          })}
        </div>
      ) : null}
      {spec.bullets?.length ? (
        <ul className="ml-3 list-disc space-y-0.5">
          {spec.bullets.map((i) => (
            <li key={i} className="whitespace-pre-wrap">
              {i}
            </li>
          ))}
        </ul>
      ) : null}
      {spec.retention ? <p>· 보유·이용 기간: {spec.retention}</p> : null}
      <p className="font-semibold">· {spec.statement}</p>
      <p>· 동의자는 언제든지 동의를 철회할 수 있으며, 철회 시에도 이미 제공한 급여에는 영향을 주지 않습니다.</p>
      {spec.signatures?.length ? (
        <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-ink-300 pt-2 text-[11.5px]">
          {spec.signatures.map((sg) => {
            /* 보호자·수급자란 → 보호자 서명, 확인자(시설장)·기관란 → 시설장 서명 */
            const isGuardian = sg.includes('보호자') || sg.includes('수급자')
            const isHead = sg.includes('시설장') || sg.includes('기관')
            const sig = isGuardian ? gsig : isHead ? headSig : undefined
            const signerName = isGuardian ? (r?.guardian?.name ?? '') : isHead ? (head?.name ?? '') : ''
            return (
              <div key={sg} className="flex items-end gap-1">
                <span className="shrink-0 font-semibold">{sg}:</span>
                {sig?.dataUrl ? (
                  <span className="flex min-w-0 items-end gap-1">
                    <img src={sig.dataUrl} alt={`${sg} 서명`} style={{ height: 26 }} className="rounded border border-ink-200 bg-white object-contain px-1" />
                    <span className="shrink-0 text-[10px] text-ink-700">{sig.signedAt.slice(0, 10).replace(/-/g, '.')}</span>
                  </span>
                ) : (
                  <>
                    <span className="min-w-[70px] flex-1 border-b border-ink-500">
                      {signerName ? <span className="text-[10.5px] text-ink-800">{signerName}</span> : null}
                    </span>
                    <span className="shrink-0 text-ink-700">(서명)</span>
                  </>
                )}
              </div>
            )
          })}
        </div>
      ) : null}
      <div className="flex items-end justify-between pt-1">
        <span className="text-[11px] text-ink-700">
          장기요양기관명(기관기호): {state?.orgInfo.name ?? '아름다운요양원'}
          {state?.orgInfo.orgNo && !/^0+$/.test(state.orgInfo.orgNo) ? (
            ` (${state.orgInfo.orgNo})`
          ) : (
            <span className="text-ink-600"> · 기관기호 미등록 — 7-1 시설정보에서 입력</span>
          )}
        </span>
        <span>아름다운요양원장</span>
      </div>
    </div>
  )
}

/* ───────── 편철 안에서 바로 작성·수정 — 기존 서식 화면을 그대로 끼워 넣는다 ───────── */

function StepEditor({ step, rid }: { step: StepKey; rid: string }) {
  if (step === 'contract') return <BasicPage key={`contract-${rid}`} embedded initialTab="contract" />
  if (step === 'cert') return <BasicPage key={`cert-${rid}`} embedded initialTab="basic" />
  if (step === 'pledges') return <BasicPage key={`pledges-${rid}`} embedded initialTab="docs" />
  if (step === 'assess') return <AssessPage key={`assess-${rid}`} embedded />
  if (step === 'plan') return <PlanPage key={`plan-${rid}`} embedded />
  return <ResultPage key={`result-${rid}`} embedded />
}

/* ───────── 신규 입소자 등록 — 1-1 정보관리를 편철 안으로 흡수 ───────── */

const EMPTY_NEW = {
  name: '',
  birth: '',
  gender: '남',
  grade: '3등급',
  certNo: '',
  certFrom: '',
  certTo: '',
  copayRate: '20',
  admitDate: '',
  room: '',
  gName: '',
  gRel: '자',
  gPhone: '',
}

function NewResidentModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, update, setRid, setFlash } = useStore()
  const [f, setF] = useState(EMPTY_NEW)
  const set = (p: Partial<typeof EMPTY_NEW>) => setF((prev) => ({ ...prev, ...p }))

  const submit = () => {
    if (!f.name.trim()) {
      setFlash('수급자 성명을 입력해 주세요.')
      return
    }
    const nums = state.residents.map((r) => Number(r.id.replace('어', ''))).filter((n) => Number.isFinite(n))
    const id = `어${Math.max(0, ...nums) + 1}`
    const r: Resident = {
      id,
      name: f.name.trim(),
      birth: f.birth || '1950-01-01',
      gender: f.gender as Resident['gender'],
      grade: f.grade,
      certNo: f.certNo,
      certFrom: f.certFrom,
      certTo: f.certTo,
      copayRate: Math.min(100, Number(f.copayRate) || 0),
      admitDate: f.admitDate || todayISO(),
      room: f.room || '미배정',
      status: '입소중',
      posture: '활동',
      foley: false,
      ltube: false,
      disease: '',
      note: '',
      mealForm: '일반식',
      dietKind: '일반',
      teeth: '자연치',
      bowel: '정상',
      height: 160,
      weight: 55,
      bathDay: '화',
      guardian: { name: f.gName || '보호자', relation: f.gRel, phone: f.gPhone },
      staffId: state.staff[0]?.id ?? '직1',
      docs: [
        { key: 'std', label: '입소 계약서', state: '미작성' },
        { key: 'privacy', label: '개인정보 동의서', state: '미작성' },
        { key: 'guide', label: '급여제공 안내문', state: '미작성' },
        { key: 'emergency', label: '응급연락 안내문', state: '미작성' },
      ],
    }
    update((d) => {
      d.residents.push(r)
    })
    setRid(id)
    setF(EMPTY_NEW)
    onClose()
    setFlash(`${r.name} 님을 새로 등록했습니다. 편철 1-1-1(입소 계약서)부터 차례로 채워 주세요.`)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="신규 입소자 등록"
      sub="등록하면 그 어르신의 개인 편철이 새로 열립니다. 인정서 정보는 나중에 [기본정보 수정]에서 보완할 수 있습니다."
      footer={
        <>
          <Btn onClick={onClose}>취소</Btn>
          <Btn variant="primary" onClick={submit}>
            <Icon.plus className="h-4 w-4" /> 등록하고 편철 열기
          </Btn>
        </>
      }
    >
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Field label="성명" required>
          <Inp value={f.name} onChange={(v) => set({ name: v })} placeholder="수급자 성명" />
        </Field>
        <Field label="생년월일">
          <Inp type="date" value={f.birth} onChange={(v) => set({ birth: v })} />
        </Field>
        <Field label="성별">
          <Pick value={f.gender} ariaLabel="성별" size="sm" onPick={(v) => set({ gender: v })} options={[{ value: '남', label: '남' }, { value: '여', label: '여' }]} />
        </Field>
        <Field label="인정등급">
          <Pick
            value={f.grade}
            ariaLabel="인정등급"
            size="sm"
            onPick={(v) => set({ grade: v })}
            options={['1등급', '2등급', '3등급', '4등급', '5등급', '인지지원등급'].map((g) => ({ value: g, label: g }))}
          />
        </Field>
        <Field label="인정번호">
          <Inp value={f.certNo} onChange={(v) => set({ certNo: v })} placeholder="인정번호" />
        </Field>
        <Field label="입소일">
          <Inp type="date" value={f.admitDate} onChange={(v) => set({ admitDate: v })} />
        </Field>
        <Field label="인정 시작일">
          <Inp type="date" value={f.certFrom} onChange={(v) => set({ certFrom: v })} />
        </Field>
        <Field label="인정 종료일">
          <Inp type="date" value={f.certTo} onChange={(v) => set({ certTo: v })} />
        </Field>
        <Field label="본인부담률" className="sm:col-span-2" hint="급여비용 중 어르신이 부담하는 비율 — 일반 20% · 감경 12%·8% · 기초 0%">
          <div className="flex flex-wrap items-center gap-1.5">
            <Pick
              value={f.copayRate}
              ariaLabel="본인부담률"
              size="sm"
              onPick={(v) => set({ copayRate: v })}
              options={[
                { value: '20', label: '일반 20%' },
                { value: '12', label: '감경 12%' },
                { value: '8', label: '감경 8%' },
                { value: '0', label: '기초 0%' },
              ]}
            />
            <span className="flex items-center gap-1">
              <Inp
                value={f.copayRate}
                onChange={(v) => set({ copayRate: v.replace(/[^0-9]/g, '').slice(0, 2) })}
                className="w-[52px] text-center"
              />
              <span className="text-[13px] font-semibold text-ink-600">%</span>
            </span>
          </div>
        </Field>
        <Field label="생활실">
          <Inp value={f.room} onChange={(v) => set({ room: v })} placeholder="예: 203호 2인실" />
        </Field>
        <Field label="보호자 성명">
          <Inp value={f.gName} onChange={(v) => set({ gName: v })} placeholder="보호자 이름" />
        </Field>
        <Field label="보호자 관계">
          <Inp value={f.gRel} onChange={(v) => set({ gRel: v })} placeholder="자·녀·배우자" />
        </Field>
        <Field label="보호자 연락처">
          <Inp value={f.gPhone} onChange={(v) => set({ gPhone: v })} placeholder="010-0000-0000" />
        </Field>
      </div>
    </Modal>
  )
}

/* ───────── 인쇄물 ───────── */

/** 1-1-3 서류 본문 인쇄 — 서약·동의서를 서류별 한 장으로 인쇄한다(손으로 서명받는 원본) */
function PrintPledgeBody({ spec, state, r }: { spec: (typeof DOC_SPECS)[number]; state: AppState; r: Resident }) {
  const chosen = (r.docs ?? []).find((d) => d.key === spec.key)?.choices ?? []
  return (
    <div className="text-[8.8px] leading-relaxed">
      {spec.purpose ? <p className="text-[8px] text-neutral-600">{spec.purpose}</p> : null}
      {spec.paragraphs?.map((p, i) => (
        <p key={i} className="mt-1 whitespace-pre-wrap">
          {p}
        </p>
      ))}
      {spec.key === 'guide' ? (
        <table className="mt-1 w-full border-collapse text-[8.4px]">
          <tbody>
            {guideRows(state, r).map(([k, v]) => (
              <tr key={k}>
                <th className="w-[86px] border border-neutral-500 bg-neutral-50 px-1 py-0.5 text-left font-bold">{k}</th>
                <td className="border border-neutral-500 px-1 py-0.5">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {spec.key === 'emergency' ? (
        <table className="mt-1 w-full border-collapse text-[8.4px]">
          <thead>
            <tr>
              {['구분', '연락처', '연락 순서·내용'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-50 px-1 py-0.5 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {emergencyRows(state, r).map(([k, v, m]) => (
              <tr key={k}>
                <th className="w-[72px] border border-neutral-500 bg-neutral-50 px-1 py-0.5 text-left font-bold">{k}</th>
                <td className="w-[132px] border border-neutral-500 px-1 py-0.5">{v}</td>
                <td className="border border-neutral-500 px-1 py-0.5">{m}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {spec.sections?.map((sec) => (
        <div key={sec.title} className="mt-1.5">
          <div className="border-b border-neutral-400 pb-0.5 text-[10px] font-bold">■ {sec.title}</div>
          {sec.paragraphs?.map((p, i) => (
            <p key={i} className="mt-0.5 whitespace-pre-wrap font-semibold">
              {p}
            </p>
          ))}
          {sec.bullets?.map((b) => (
            <p key={b} className="ml-2 whitespace-pre-wrap">
              · {b}
            </p>
          ))}
          {sec.note ? <p className="mt-0.5 font-semibold">{sec.note}</p> : null}
          {sec.table?.length ? (
            <table className="mt-1 w-full border-collapse text-[8px]">
              <tbody>
                {sec.table.map(([k, v]) => (
                  <tr key={k}>
                    <th className="w-[80px] border border-neutral-500 bg-neutral-50 px-1 py-0.5 text-center font-bold">{k}</th>
                    <td className="border border-neutral-500 px-1 py-0.5 leading-relaxed">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {sec.law ? (
            <div className="mt-1 whitespace-pre-wrap border border-neutral-500 px-1.5 py-1 text-[7.8px] leading-relaxed">{sec.law}</div>
          ) : null}
        </div>
      ))}
      {spec.choices?.length ? (
        <div className="mt-1.5 space-y-[2px]">
          {choiceGroupsOf(spec).map((g) => (
            <div key={g.label || '기본'} className="flex flex-wrap gap-x-3 gap-y-[1px]">
              {g.label ? <span className="font-semibold">{g.label}:</span> : null}
              {g.options.map((o) => (
                <span key={o} className="whitespace-nowrap">
                  {chosen.includes(o) ? '☑' : '□'} {choiceLabelOf(g.label, o)}
                </span>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      {spec.bullets?.length ? (
        <div className="mt-1">
          {spec.bullets.map((b) => (
            <p key={b} className="whitespace-pre-wrap">
              · {b}
            </p>
          ))}
        </div>
      ) : null}
      {spec.retention ? <p className="mt-1">· 보유·이용 기간: {spec.retention}</p> : null}
      <p className="mt-1 font-semibold">· {spec.statement}</p>
      <p>· 동의자는 언제든지 동의를 철회할 수 있으며, 철회 시에도 이미 제공한 급여에는 영향을 주지 않습니다.</p>
      {spec.signatures?.length ? (
        <table className="mt-2 w-full border-collapse text-[8.6px]">
          <tbody>
            <tr>
              {spec.signatures.map((sg) => (
                <th key={sg} className="border border-neutral-500 bg-neutral-50 px-1 py-1 text-left font-bold">
                  {sg}
                </th>
              ))}
            </tr>
            <tr>
              {spec.signatures.map((sg) => (
                <td key={sg} className="h-[46px] border border-neutral-500 px-1 py-1 align-bottom text-center text-[8px] text-neutral-500">
                  (서명)
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      ) : (
        /* 서명란을 따로 정하지 않은 서류 — 수급자·보호자 서명란을 기본으로 둔다 */
        <table className="mt-3 w-full border-collapse text-[8.6px]">
          <tbody>
            <tr>
              <th className="w-[16%] border border-neutral-500 bg-neutral-50 px-1 py-1 text-left font-bold">수급자</th>
              <td className="h-[40px] border border-neutral-500 px-1 py-1 align-bottom text-center text-[8px] text-neutral-500">
                (서명 또는 인)
              </td>
              <th className="w-[16%] border border-neutral-500 bg-neutral-50 px-1 py-1 text-left font-bold">보호자</th>
              <td className="h-[40px] border border-neutral-500 px-1 py-1 align-bottom text-center text-[8px] text-neutral-500">
                (서명 또는 인)
              </td>
            </tr>
          </tbody>
        </table>
      )}
      <div className="mt-1 flex items-end justify-between text-[8px] text-neutral-600">
        <span>보관: 수급자 개인 편철 1-1-3</span>
        <span>아름다운요양원장 (직인)</span>
      </div>
    </div>
  )
}

function printPledgeDocs(state: AppState, r: Resident): PreviewDoc[] {
  const head = `${r.name} · ${r.birth} · ${r.grade} · 입소 ${r.admitDate}`
  const items = BINDER_DOC_ORDER.map((k) => DOC_SPECS.find((d) => d.key === k)).filter(
    (spec): spec is (typeof DOC_SPECS)[number] => !!spec && spec.consent && spec.key !== 'contract' && spec.key !== 'std',
  )
  return items.map((spec) => ({
    name: spec.label,
    node: (
      <PrintPage key={spec.key} title={spec.label} sub={`1-1-3 · ${head}`}>
        <PrintPledgeBody spec={spec} state={state} r={r} />
        <PrintConsentBlock rid={r.id} doc={`pledges:${spec.key}`} title={spec.label} className="mt-2" />
      </PrintPage>
    ),
    hint: `${spec.purpose} — 본문·체크 항목·서명란·보호자 동의란이 한 장에 들어 있습니다.`,
  }))
}

function printDocs(state: AppState, b: Binder, today: string): PreviewDoc[] {
  const r = b.r
  const contract = state.contracts?.[r.id]
  const assess = state.assessments?.[r.id]?.[0]
  const plan = state.plans?.[r.id]
  const result = state.results?.[r.id]
  const counsel = (state.counsel ?? []).filter((c) => c.rid === r.id).slice().sort((a, b2) => b2.date.localeCompare(a.date))
  const outings = (state.records?.['m-1-5'] ?? [])
    .filter((x) => x.rid === r.id)
    .slice()
    .sort((a, b2) => String(b2.values.outDate ?? '').localeCompare(String(a.values.outDate ?? '')))
  const letters = (state.letters ?? [])
    .filter((l) => l.scope === '전체' || (l.rids ?? []).includes(r.id))
    .slice()
    .sort((a, b2) => b2.month.localeCompare(a.month))
  const year = today.slice(0, 4)
  const annual = state.annuals?.[`${year}|${r.id}`]
  const head = `${r.name} · ${r.birth} · ${r.grade} · ${r.room} · 입소 ${r.admitDate}`

  const cover = (
    <PrintPage title="수급자 개인 편철" sub={`${b.done}/${b.applicable} 항목 완료 · 기준일 ${today}`} seal={['org']} sign={false}>
      <div className="rounded border-2 border-black px-4 py-3">
        <div className="text-center">
          <div className="text-[10px] tracking-[0.4em] text-neutral-600">개 인 편 철</div>
          <div className="mt-1 text-[26px] font-bold leading-tight">{r.name}</div>
          <div className="mt-0.5 text-[11px] text-neutral-600">
            {r.grade} · {r.room} · {r.status}
          </div>
        </div>
        <div className="mt-4">
          <PrintTable
            head={['성명', '생년월일', '인정등급', '인정번호', '인정기간']}
            rows={[[r.name, r.birth, r.grade, r.certNo, `${r.certFrom} ~ ${r.certTo}`]]}
          />
        </div>
        <div className="mt-1.5">
          <PrintTable
            head={['입소일', '생활실', '담당 직원', '보호자', '연락처']}
            rows={[
              [
                r.admitDate,
                r.room,
                state.staff.find((s) => s.id === r.staffId)?.name ?? r.staffId,
                `${r.guardian?.name ?? '—'}(${r.guardian?.relation ?? '—'})`,
                r.guardian?.phone ?? '—',
              ],
            ]}
          />
        </div>
        <div className="mt-1.5">
          <PrintTable head={['주요질환', '주의사항']} rows={[[r.disease || '—', b.caution.join(' · ') || '없음']]} />
        </div>
        <div className="mb-1 mt-4 text-[12px] font-bold">편철 목차 (표준 6단계)</div>
        <PrintTable
          head={['번호', '편철 항목', '연결 서식', '상태', '보호자 동의', '확인']}
          widths={['12%', '38%', '12%', '12%', '12%', '14%']}
          rows={b.steps.map((s) => [s.no, s.title, s.link, s.state, s.consent ? '동의란' : '해당 없음', ''])}
        />
        <div className="mb-1 mt-2 text-[12px] font-bold">부록</div>
        <PrintTable
          head={['번호', '편철 항목', '상태', '확인']}
          widths={['12%', '56%', '12%', '20%']}
          rows={b.appendix.map((it) => [it.no, it.title, it.state, ''])}
        />
        <div className="mt-1.5">
          <PrintTable
            head={['연동', '제공 현황(이번 달)']}
            rows={[['2-1 외', '요양·간호·프로그램 제공 기록 — 상세는 제공 현황 장 참조']]}
          />
        </div>
        <div className="mt-3 flex items-end justify-between">
          <div className="text-[11px] leading-relaxed">
            편철 완비율 <b>{b.done}/{b.applicable}</b> 항목 완료 ({b.pct}%) · 보호자 동의 {b.consentDone}/{b.consentNeed}
            <br />
            작성일 {today} · 아름다운요양원
          </div>
          <div className="text-[11px]">
            <div className="flex gap-8 border-b border-black pb-6">담당자 서명</div>
            <div className="mt-1 text-center text-[8.5px] text-neutral-500">시설장 확인</div>
          </div>
        </div>
      </div>
    </PrintPage>
  )

  /* 1-1-1 입소 계약서 */
  const contractDoc = (
    <PrintPage title="입소 계약서" sub={`1-1-1 · ${head}`}>
      <PrintSection title="계약 당사자">
        <PrintTable
          head={['성명', '생년월일', '성별', '인정등급', '인정번호', '입소일', '생활실']}
          rows={[[r.name, r.birth, r.gender, r.grade, r.certNo, r.admitDate, r.room]]}
        />
        <div className="mt-1">
          <PrintTable
            head={['보호자', '관계', '연락처', '주요질환', '식사형태']}
            rows={[[r.guardian?.name ?? '—', r.guardian?.relation ?? '—', r.guardian?.phone ?? '—', r.disease || '—', r.mealForm]]}
          />
        </div>
      </PrintSection>
      <PrintSection title="입소 계약서(장기요양급여 이용계약서) 요약">
        <PrintTable
          head={['계약번호', '계약기간', '급여종류', '일일수가', '본인부담률', '비급여']}
          rows={[
            [
              contract?.no ?? '미작성',
              contract ? `${contract.from} ~ ${contract.to}` : '—',
              contract?.serviceType ?? '—',
              contract?.dailyFee ? `${Number(contract.dailyFee).toLocaleString('ko-KR')}원` : '—',
              copayLabel(copayRateOf(state, r.id)),
              (() => {
                const ex = binderFees(state, r).ex.total
                return ex ? `${ex.toLocaleString('ko-KR')}원` : '없음'
              })(),
            ],
          ]}
        />
        <div className="mt-1">
          <PrintTable
            head={['제공일정', '납부일', '납부방법', '수급자 서명', '보호자 서명']}
            rows={[
              [
                contract ? `주 ${contract.scheduleDays}일 · ${contract.scheduleTimes}` : '—',
                contract?.payDay ? payDayText(contract) : '—',
                contract?.payMethod ?? '—',
                contract ? (contract.residentSigned ? '서명 완료' : '미서명') : '—',
                contract ? (contract.guardianSigned ? '서명 완료' : '미서명') : '—',
              ],
            ]}
          />
        </div>
        {contract?.special ? <p className="mt-1 whitespace-pre-wrap">특약: {contract.special}</p> : null}
      </PrintSection>
      <PrintConsentBlock rid={r.id} doc="contract" />
      <p className="mt-1 text-[10px] leading-relaxed text-neutral-600">
        ※ 위 계약 내용을 설명받고 이에 동의하며, 서명 원본은 10-12 전자서명·보호자 서명에 보관되어 있습니다.
      </p>
    </PrintPage>
  )

  /* 1-1-2 표준장기요양이용계획서·인정서 — ① 인정서 / ② 이용계획서 두 칸 */
  const certDoc = (
    <PrintPage title="장기요양인정서 · 표준장기요양이용계획서" sub={`1-1-2 · ${head}`} sign={false}>
      <PrintSection title="① 장기요양인정서">
        <PrintTable
          head={['인정번호', '인정등급', '인정기간', '본인부담률', '인정일', '신청 구분']}
          rows={[[r.certNo, r.grade, `${r.certFrom} ~ ${r.certTo}`, copayLabel(copayRateOf(state, r.id)), r.certFrom, '시설급여(노인요양시설)']]}
        />
        <div className="mt-1 text-[10px] text-neutral-600">첨부: {state.certDocs?.[r.id]?.name ?? '인정서 스캔본·PDF 없음'}</div>
      </PrintSection>
      <PrintSection title="② 표준장기요양이용계획서">
        <PrintTable
          head={['급여종류', '일일수가', '월 급여일수', '본인부담률', '비급여(월)']}
          rows={[
            [
              state.certDocs?.[r.id]?.serviceType || contract?.serviceType || '시설급여',
              contract?.dailyFee ? `${Number(contract.dailyFee).toLocaleString('ko-KR')}원` : '—',
              contract?.daysPerMonth ? `${contract.daysPerMonth}일` : '—',
              copayLabel(copayRateOf(state, r.id)),
              (() => {
                const ex = binderFees(state, r).ex.total
                return ex ? `${ex.toLocaleString('ko-KR')}원` : '없음'
              })(),
            ],
          ]}
        />
        <div className="mt-1">
          <PrintTable
            head={['제공일정', '제공 시간대', '특이사항', '공단 통보일']}
            rows={[
              [
                contract ? `주 ${contract.scheduleDays}일` : '—',
                contract?.scheduleTimes ?? '—',
                contract?.scheduleNote ?? '—',
                plan?.noticeDate || '—',
              ],
            ]}
          />
        </div>
        <div className="mt-1 text-[10px] text-neutral-600">
          핵심 내용: {state.certDocs?.[r.id]?.summary || '—'} · 첨부: {state.planDocs?.[r.id]?.name ?? '이용계획서 스캔본·PDF 없음'}
        </div>
      </PrintSection>
      <PrintSection title="급여 이용 안내">
        <PrintTable
          head={['항목', '내용']}
          rows={[
            ['급여제공 원칙', '수급자의 욕구와 기능상태에 맞추어 급여제공계획에 따라 제공하며, 변경 시 보호자에게 알리고 동의를 받습니다.'],
            ['본인부담금', `급여비용의 ${copayRateOf(state, r.id)}% (${payDayText(contract)} 납부, ${contract?.payMethod ?? '—'})`],
            ['상담·불만', '기관 담당자 및 보호자 상담(1-4 상담일지)을 통해 접수·처리합니다.'],
          ]}
        />
      </PrintSection>
    </PrintPage>
  )

  /* 1-1-3 각종 서약서 및 동의서 */
  const pledgeDoc = (
    <PrintPage title="각종 서약서 및 동의서" sub={`1-1-3 · ${head}`}>
      <PrintSection title="입소 시 제공문서 수령 확인">
        <PrintTable
          head={['문서', '수령 상태', '확인일']}
          widths={['58%', '18%', '24%']}
          rows={(r.docs ?? []).map((d) => [d.label, d.state, d.state === '제공' ? r.admitDate : '미확인'])}
        />
      </PrintSection>
      <PrintSection title="서류별 보호자 동의">
        <PrintTable
          head={['문서', '보호자 동의', '동의 일시', '방법', '서명']}
          widths={['42%', '16%', '16%', '16%', '10%']}
          rows={pledgeConsentSummary(state, r.id).items.map(({ spec, c }) => {
            const sig = state.signatures?.[`guardian:${r.id}:etc:pledges:${spec.key}`]
            return [spec.label, c.state, c.date || '—', c.state === '동의 완료' ? c.method : '—', sig ? '전자서명' : c.state === '동의 완료' ? '서명(인)' : '—']
          })}
        />
      </PrintSection>
      <RestraintPrintSection rid={r.id} />
      {(() => {
        const coop = DOC_SPECS.find((d) => d.key === 'coop')
        if (!coop) return null
        const gsig = state.signatures?.[`guardian:${r.id}:etc:pledges:coop`]
        return (
          <PrintSection title="장기요양급여 제공 상호협력 동의서 (본문)">
            <p className="text-[8.5px] leading-relaxed text-neutral-700">{coop.paragraphs?.[0]}</p>
            {coop.sections?.map((sec) => (
              <div key={sec.title} className="mt-1.5">
                <div className="border-b border-neutral-400 pb-0.5 text-[10px] font-bold">■ {sec.title}</div>
                {sec.paragraphs?.map((p, i) => (
                  <p key={i} className="mt-0.5 text-[8.5px] font-semibold leading-relaxed">
                    {p}
                  </p>
                ))}
                {sec.bullets?.map((b) => (
                  <p key={b} className="ml-2 text-[8.5px] leading-relaxed">
                    · {b}
                  </p>
                ))}
                {sec.note ? <p className="mt-0.5 text-[8.5px] font-semibold">{sec.note}</p> : null}
                {sec.table?.length ? (
                  <table className="mt-1 w-full border-collapse text-[8px]">
                    <tbody>
                      {sec.table.map(([k, v]) => (
                        <tr key={k}>
                          <th className="w-[80px] border border-neutral-500 bg-neutral-50 px-1 py-0.5 text-center font-bold">{k}</th>
                          <td className="border border-neutral-500 px-1 py-0.5 leading-relaxed">{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : null}
                {sec.law ? <div className="mt-1 whitespace-pre-wrap border border-neutral-500 px-1.5 py-1 text-[7.8px] leading-relaxed">{sec.law}</div> : null}
              </div>
            ))}
            <p className="mt-1 text-[8.5px] font-semibold">{coop.statement}</p>
            <table className="mt-2 w-full border-collapse text-[8.5px]">
              <tbody>
                <tr>
                  <th className="w-[80px] border border-neutral-500 bg-neutral-50 px-1 py-1 text-left">수급자</th>
                  <td className="border border-neutral-500 px-1 py-1">{r.name} (서명)</td>
                  <th className="w-[80px] border border-neutral-500 bg-neutral-50 px-1 py-1 text-left">보호자</th>
                  <td className="border border-neutral-500 px-1 py-1">
                    <span className="inline-flex items-center gap-1">
                      {gsig ? <img src={gsig.dataUrl} alt="보호자 서명" style={{ height: 14 }} /> : '(서명)'}
                      <span className="text-[7.5px] text-neutral-500">{gsig ? gsig.signedAt.slice(0, 10).replace(/-/g, '.') : ''}</span>
                    </span>
                  </td>
                </tr>
                <tr>
                  <th className="border border-neutral-500 bg-neutral-50 px-1 py-1 text-left">요양보호사 등</th>
                  <td className="border border-neutral-500 px-1 py-1">(서명)</td>
                  <th className="border border-neutral-500 bg-neutral-50 px-1 py-1 text-left">기관</th>
                  <td className="border border-neutral-500 px-1 py-1">아름다운요양원장 (서명)</td>
                </tr>
              </tbody>
            </table>
          </PrintSection>
        )
      })()}
      <p className="mt-2 text-[10px] leading-relaxed text-neutral-600">
        ※ 서명 원본은 10-12 전자서명·보호자 서명에 보관되어 있으며, 이 장은 편철 확인용 요약입니다. 서류 본문은 1-1-3 화면에서 눌러 확인합니다.
      </p>
    </PrintPage>
  )

  /* 1-1-4 종합적 욕구사정 */
  const assessDoc = (
    <PrintPage title="종합적 욕구사정" sub={`1-1-4 · ${head} · 최근 평가 ${assess?.date ?? '없음'}`} sign={false}>
      {assess ? (
        <>
          <PrintSection title="기초평가 개요">
            <PrintTable
              head={['평가연도', '평가일', '구분', '작성자', '낙상(허헌식)', '욕창(Braden)', '인지(CIST)']}
              rows={[
                [
                  String(assess.year),
                  assess.date,
                  assess.reason,
                  assess.author,
                  `${sumOf(assess.fall)}점`,
                  `${sumOf(assess.pressure)}점`,
                  `${sumOf(assess.cognition)}점`,
                ],
              ]}
            />
          </PrintSection>
          <PrintSection title="욕구사정 영역별 판단">
            <PrintTable
              head={['영역', '필요 판정', '판단근거']}
              rows={Object.entries(assess.needs?.checks ?? {}).map(([k, v]) => [k, (v ?? []).length ? (v ?? []).join(', ') : '해당 없음', assess.needs?.basis?.[k] ?? ''])}
            />
          </PrintSection>
          {assess.summary ? <PrintSection title="종합 소견">{assess.summary}</PrintSection> : null}
        </>
      ) : (
        <p className="text-[12px]">기초평가 기록이 없습니다.</p>
      )}
    </PrintPage>
  )

  /* 1-1-5 급여제공계획 및 변경내역 */
  const planDoc = (
    <PrintPage title="장기요양급여 제공계획 및 변경내역" sub={`1-1-5 · ${head} · ${plan ? `${plan.from} ~ ${plan.to}` : '미작성'}`} wide>
      {plan ? (
        <>
          <PrintSection title="계획 개요">
            <PrintTable
              head={['작성일', '적용기간', '변경사유', '총괄확인자', '공단 통보일', '변경 건수']}
              rows={[[plan.date, `${plan.from} ~ ${plan.to}`, plan.changeReason || '해당 없음', staffName(state, plan.supervisor), plan.noticeDate || '—', `${(plan.changes ?? []).length}건`]]}
            />
          </PrintSection>
          <PrintSection title="목표 · 종합의견">
            <div className="whitespace-pre-wrap">{plan.goal || '—'}</div>
            <div className="mt-1 whitespace-pre-wrap">{plan.opinion || '—'}</div>
          </PrintSection>
          <PrintSection title="필요영역별 제공계획">
            <PrintTable
              head={['필요영역', '급여항목', '장기요양 필요내용', '세부제공내용', '주기', '횟수', '시간(분)']}
              widths={['16%', '12%', '20%', '32%', '8%', '5%', '7%']}
              rows={(plan.items ?? []).map((i) => [i.area, i.group, i.need, i.detail, i.cycle, i.count, i.minutes])}
            />
          </PrintSection>
          {(plan.changes ?? []).length ? (
            <PrintSection title="급여제공 변경내역">
              <PrintTable
                head={['변경일', '사유', '항목', '이전', '이후', '작성자']}
                rows={(plan.changes ?? []).map((c) => [c.date, c.reason, c.target, c.before, c.after, c.author])}
              />
            </PrintSection>
          ) : null}
          <PrintConsentBlock rid={r.id} doc="plan" />
        </>
      ) : (
        <p className="text-[12px]">급여제공계획서가 없습니다.</p>
      )}
    </PrintPage>
  )

  /* 1-1-6 급여제공 결과평가 */
  const resultDoc = (
    <PrintPage title="급여제공 결과평가" sub={`1-1-6 · ${head} · ${result ? `${result.from} ~ ${result.to}` : '미작성'}`} wide>
      {result ? (
        <>
          <PrintSection title="평가 개요">
            <PrintTable
              head={['평가일', '대상기간', '계획 수립일', '작성자', '계획 반영', '확정']}
              rows={[[result.date, `${result.from} ~ ${result.to}`, result.planDate, result.author, result.reflected ? `반영(${result.reflectedDate || '—'})` : '미반영', result.confirmed ? '확정' : '미확정']]}
            />
          </PrintSection>
          <PrintSection title="항목별 평가">
            <PrintTable
              head={['필요영역', '계획', '평가 결과', '판정']}
              widths={['16%', '30%', '42%', '12%']}
              rows={(result.rows ?? []).map((row) => [row.area, row.plan, row.result, row.verdict])}
            />
          </PrintSection>
          <PrintSection title="총평">{result.opinion || '—'}</PrintSection>
          <PrintSection title="체크사항">
            <PrintTable
              head={['기능상태에 맞는 급여', '욕구 반영', '상태 변화', '계획 재작성']}
              rows={[[(result.checks?.services ?? []).join(', '), result.checks?.needReflected ?? '—', result.checks?.stateChange ?? '—', result.checks?.rewrite ?? '—']]}
            />
          </PrintSection>
        </>
      ) : (
        <p className="text-[12px]">급여제공결과평가 기록이 없습니다.</p>
      )}
    </PrintPage>
  )

  const counselDoc = (
    <PrintPage title="상담일지 · 면담일지 목록" sub={`부록 1-4 · ${head} · ${counsel.length}건`} sign={false}>
      <PrintTable
        head={['일자', '시간', '구분', '대상', '방법', '상담내용', '조치내용', '급여반영']}
        widths={['10%', '9%', '8%', '8%', '8%', '29%', '22%', '6%']}
        rows={counsel.slice(0, 20).map((c) => [
          c.date,
          c.unavailable ? '—' : `${c.start}~${c.end}`,
          c.kind,
          `${c.target}(${c.relation})`,
          c.method,
          c.content,
          c.action,
          c.reflected ? '반영' : '—',
        ])}
      />
      {!counsel.length ? <p className="mt-2 text-[12px]">상담 기록이 없습니다.</p> : null}
      <p className="mt-2 text-[10px] text-neutral-600">※ 최근 20건까지 수록. 전체 기록은 1-4 상담일지에서 확인합니다.</p>
    </PrintPage>
  )

  const outingDoc = (
    <PrintPage title="외출 · 외박 · 병원 입퇴원 대장" sub={`부록 1-5 · ${head} · ${outings.length}건`} sign={false}>
      <PrintTable
        head={['구분', '외출일', '출발', '복귀일', '복귀', '목적', '장소·병원', '보호자 동의']}
        widths={['11%', '11%', '8%', '11%', '8%', '22%', '16%', '13%']}
        rows={outings.slice(0, 20).map((o) => [
          o.values.kind ?? '',
          o.values.outDate ?? '',
          o.values.outTime ?? '',
          o.values.backDate || '미복귀',
          o.values.backTime || '—',
          o.values.purpose ?? '',
          o.values.place || o.values.hospital || '—',
          o.values.agree ?? '—',
        ])}
      />
      {!outings.length ? <p className="mt-2 text-[12px]">외출·외박 기록이 없습니다(대장 해당 없음).</p> : null}
    </PrintPage>
  )

  const letterDoc = (
    <PrintPage title="가정통신문 발송 · 개별 안내 확인" sub={`부록 1-6 · ${head} · 발송 ${letters.filter((l) => l.sentAt).length}건`} sign={false}>
      <PrintTable
        head={['발송월', '제목', '발송일시', '채널', '수신 확인', '개별 안내']}
        widths={['10%', '34%', '16%', '14%', '12%', '14%']}
        rows={letters.slice(0, 12).map((l) => {
          const rc = (l.receipts ?? []).find((x) => x.rid === r.id)
          return [
            l.month,
            l.title,
            l.sentAt || '미발송',
            l.channel,
            rc?.confirmedAt ? '확인' : l.sentAt ? '미확인' : '—',
            l.personal?.[r.id] ?? '—',
          ]
        })}
      />
      {!letters.length ? <p className="mt-2 text-[12px]">가정통신문 기록이 없습니다.</p> : null}
    </PrintPage>
  )

  const annualDoc = (
    <PrintPage title="수급자 연간 현황 (건강검진 · 예방접종 · 인권교육)" sub={`부록 1-7 · ${head} · ${year}년`} sign={false}>
      <PrintTable
        head={['건강검진일', '검진기관', '결과', '독감접종', '폐렴접종', '코로나19', '인권교육일', '교육방법']}
        rows={[
          [
            annual?.checkupDate || '미실시',
            annual?.checkupPlace || '—',
            annual?.checkupResult || '—',
            annual?.fluDate || '—',
            annual?.pneumoDate || '—',
            annual?.covidDate || '—',
            annual?.rightsDate || '—',
            annual?.rightsMethod || '—',
          ],
        ]}
      />
      {annual?.memo ? <p className="mt-2 text-[11px]">비고: {annual.memo}</p> : null}
      <p className="mt-2 text-[10px] text-neutral-600">※ 검진 결과지는 1-7 수급자 연간 현황에 원본이 보관되어 있습니다.</p>
    </PrintPage>
  )

  const supplyDoc = (
    <PrintPage title="요양 · 간호 · 프로그램 제공 현황" sub={`${head} · ${today.slice(0, 7)} 기준`} wide sign={false}>
      <PrintTable
        head={['구분', '연결 서식', '이번 달 기록', '최근 기록일', '내용']}
        widths={['24%', '12%', '14%', '16%', '34%']}
        rows={b.supply.map((s) => [s.title, s.no, `${s.count}${s.unit}`, s.last || '—', s.detail])}
      />
      <p className="mt-2 text-[10px] leading-relaxed text-neutral-600">
        ※ 제공 기록은 일자별 대장으로, 상세 내용은 2-1 요양급여제공 기록·3-1 간호급여 제공기록·5-2 프로그램
        제공기록에서 확인합니다.
      </p>
    </PrintPage>
  )

  return [
    { name: '표지·목차', node: cover, hint: '수급자 인적사항과 6단계 편철 목차·완비율이 담긴 표지입니다.' },
    { name: '1-1-1 입소 계약서', node: contractDoc, hint: '입소 계약서 요약과 수급자·보호자 서명, 보호자 동의란입니다.' },
    { name: '1-1-2 이용계획서·인정서', node: certDoc, hint: '인정서(등급·기간)와 표준장기요양이용계획서 요약입니다.' },
    { name: '1-1-3 서약서·동의서', node: pledgeDoc, hint: '제공문서 수령과 서약·동의서 서명 상태, 보호자 동의란입니다.' },
    { name: '1-1-4 종합적 욕구사정', node: assessDoc, hint: '기초평가 점수와 욕구사정 영역별 판단입니다.' },
    { name: '1-1-5 급여제공계획', node: planDoc, hint: '필요영역별 제공계획·변경내역과 보호자 동의란입니다.' },
    { name: '1-1-6 급여제공결과평가', node: resultDoc, hint: '항목별 판정과 총평·계획 반영 확인입니다.' },
    { name: '부록 · 상담일지', node: counselDoc, hint: '1-4 상담일지 최근 20건입니다.' },
    { name: '부록 · 외출·외박', node: outingDoc, hint: '1-5 외출·외박·병원 입퇴원 기록입니다.' },
    { name: '부록 · 가정통신문', node: letterDoc, hint: '1-6 발송 이력과 개별 안내 문구입니다.' },
    { name: '부록 · 연간 현황', node: annualDoc, hint: '1-7 건강검진·예방접종·인권교육 현황입니다.' },
    { name: '제공 현황', node: supplyDoc, hint: '2-1·3-1·5-2 이번 달 제공 기록 요약입니다.' },
  ]
}
