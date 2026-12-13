import type { AppState, EvalFormDoc, Resident } from './types'
import { ABUSE_NOTICE_DOC, EVAL_KICKS, GUIDE13_ITEMS, OPRULE_ITEMS, kicksOf, type EvalKick } from '../data/evalKicks'
import { addDays, parseISO, todayISO } from './date'
import { consentOf } from './guardian'
import { residentVac, vaccineTally, weightLoss, weightSeries, woundCases, healSummary } from './careStats'

/* ────────────────────────────────────────────────────────────
 * '킥(감점 방지)' 판정 — 앱 기록·서식 칸에서 직접 계산한다.
 *  · 통과 / 위험 / 불인정 / 주의 / 미확인 다섯 가지로 돌려준다.
 *  · '위험'은 자료는 있는데 형식이 기준에 못 미침, '불인정'은 Q&A가 명시적으로 불인정한 형태다.
 *  · 사람이 눌러야 하는 field 킥은 state.evalKicks 에 확인/위험 표시를 남긴다.
 * ──────────────────────────────────────────────────────────── */

export type KickState = '통과' | '위험' | '불인정' | '주의' | '미확인'

export interface KickResult {
  kick: EvalKick
  state: KickState
  /** 화면·대시보드에 그대로 뜨는 구체적 누락 사유 (통과면 빈 문자열) */
  reason: string
}

export interface KickItemSummary {
  worst: KickState
  /** 누락 사유 문구 (최대 3줄) */
  reasons: string[]
  /** 충족을 막는 건수(위험·불인정) */
  blocked: number
  /** 사람이 아직 확인하지 않은 건수 */
  open: number
}

const RANK: Record<KickState, number> = { 통과: 0, 미확인: 1, 주의: 2, 위험: 3, 불인정: 4 }

export function worstState(a: KickState, b: KickState): KickState {
  return RANK[b] > RANK[a] ? b : a
}

const fill = (tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (_, key: string) => (vars[key] !== undefined ? String(vars[key]) : `{${key}}`))

const val = (d: EvalFormDoc, key: string) => (d.values[key] ?? '').trim()
/** 기록(MenuRecord)의 칸 — 서식 저장본(val)과 타입이 달라 따로 읽는다 */
const rv = (r: { values: Record<string, string> }, key: string) => String(r.values[key] ?? '').trim()
const docsOf = (s: AppState, formNo: number) =>
  (s.evalFormDocs ?? []).filter((d) => d.formNo === formNo).sort((a, b) => b.at.localeCompare(a.at))
const currentYear = (today: string) => today.slice(0, 4)
const monthOf = (today: string) => today.slice(0, 7)
const quarterOf = (iso: string) => Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1
const halfOf = (iso: string) => (Number(iso.slice(5, 7)) <= 6 ? 1 : 2)
const inY = (iso: string, y: string) => !!iso && iso.slice(0, 4) === y
const rows = (s: AppState, key: string) => s.records?.[key] ?? []

/** 어르신 이름 — 시연본은 어1~어9. 두 명까지 이름, 나머지는 '외 N명' */
function namesOf(list: { name?: string; id: string }[], max = 2): string {
  const names = list.map((r) => r.name || r.id)
  if (!names.length) return '대상자'
  if (names.length <= max) return names.join('·')
  return `${names.slice(0, max).join('·')} 외 ${names.length - max}명`
}

/** 같은 달의 지난 날짜 수(오늘 포함) — 야간점검 기준일 계산 */
const elapsedDays = (today: string) => Number(today.slice(8, 10))

function result(state: KickState, reason = ''): { state: KickState; reason: string } {
  return { state, reason: state === '통과' || state === '미확인' ? '' : reason }
}

/* ───────────── 16번 야간점검 — 1차·2차 두 장 판정 ───────────── */

/** 그 회차의 특이사항 (예전 저장본은 1회차 공통 칸 special을 읽는다) */
const nightSpecialOf = (v: { special?: string; specials?: Record<string, string> }, col: '1' | '2') =>
  (v.specials?.[col] ?? (col === '1' ? v.special : '') ?? '').trim()

/** 그 날 그 회차가 '한 장'으로 성립하는가 — 점검 3항목 이상 + 특이사항 + 점검자 서명 */
function nightRoundComplete(
  s: AppState,
  date: string,
  v: { checks?: Record<string, Record<string, boolean>>; special?: string; specials?: Record<string, string> },
  col: '1' | '2',
): boolean {
  const checks = v.checks?.[col] ?? {}
  if (Object.keys(checks).length < 3) return false
  if (!nightSpecialOf(v, col)) return false
  return Object.keys(s.docSigns ?? {}).some((k) => k.startsWith(`care-night|${date}|${col}|`))
}

/* ───────────── 개별 판정 ───────────── */

function judge(state: AppState, today: string, kick: EvalKick): { state: KickState; reason: string } {
  const s = state
  const y = currentYear(today)
  const month = monthOf(today)
  const admitted = s.residents.filter((r) => r.status !== '퇴소')
  const staff = s.staff

  switch (kick.probe) {
    /* ── 사람이 누르는 field 킥 ── */
    case 'manual': {
      const mark = s.evalKicks?.[kick.id]
      if (mark?.state === '확인') return result('통과')
      if (mark?.state === '위험') return result('위험', fill(kick.reason, { names: '대상자', name: '대상자', n: 1, need: 1, list: '확인 필요', period: '이번 기간', ver: '—', year: y }))
      return result('미확인')
    }

    /* ── 1 운영규정 ── */
    case 'oprule.items': {
      const d = docsOf(s, 901)[0]
      if (!d) return result('불인정', fill(kick.reason, { n: 11, list: '필수항목 표 미작성' }))
      const miss = OPRULE_ITEMS.filter((it) => !val(d, it.key))
      if (!miss.length) return result('통과')
      const list =
        miss.slice(0, 2).map((m) => `${m.no}${m.label}`).join(', ') + (miss.length > 2 ? ` 외 ${miss.length - 2}개` : '')
      return result('위험', fill(kick.reason, { n: miss.length, list }))
    }
    case 'oprule.procedure': {
      const d = docsOf(s, 901)[0]
      if (!d) return result('미확인')
      return val(d, 'procMeet') ? result('통과') : result('위험', kick.reason)
    }
    case 'oprule.meetMemo': {
      const d = docsOf(s, 901)[0]
      if (!d || !val(d, 'procMeet')) return result('미확인')
      return val(d, 'procMeetMemo') ? result('통과') : result('주의', kick.reason)
    }

    /* ── 2 사업계획 ── */
    case 'plan.fields': {
      const d = docsOf(s, 902)[0]
      if (!d) return result('불인정', '사업계획서(2-1)가 아직 없습니다 — 계획 칸에 사업계획서·예산안을 올리고 3분야를 확인하세요')
      const miss = [
        ['chkField1', '기관운영'],
        ['chkField2', '서비스제공'],
        ['chkField3', '직원관리'],
      ]
        .filter(([key]) => !val(d, key))
        .map(([, label]) => label)
      return miss.length ? result('위험', fill(kick.reason, { list: miss.join('·') })) : result('통과')
    }
    case 'plan.elements': {
      const d = docsOf(s, 902)[0]
      if (!d) return result('미확인')
      const miss = [
        ['chkElements', '세부사업 필수 6요소'],
        ['chkBudget', '예산 수립 내역(총수입·총지출)'],
      ]
        .filter(([key]) => !val(d, key))
        .map(([, label]) => label)
      return miss.length ? result('위험', fill(kick.reason, { list: miss.join(', ') })) : result('통과')
    }
    case 'plan.review': {
      const d = docsOf(s, 902)[0]
      if (!d) return result('미확인')
      return val(d, 'chkEval') ? result('통과') : result('주의', kick.reason)
    }
    case 'plan.oprule': {
      const d = docsOf(s, 902)[0]
      if (!d) return result('미확인')
      return val(d, 'chkOpRule') ? result('통과') : result('주의', kick.reason)
    }

    /* ── 3 운영위원회 ── */
    case 'meeting.staffSpeech': {
      const list = docsOf(s, 8).filter((d) => inY(val(d, 'date'), y))
      if (!list.length) return result('위험', fill(kick.reason, { period: '올해' }))
      const byQ = new Map<number, EvalFormDoc>()
      for (const d of list) if (val(d, 'date')) byQ.set(quarterOf(val(d, 'date')), d)
      const bad = [...byQ.entries()].sort((a, b) => b[0] - a[0]).find(([, d]) => !val(d, 'speechStaff'))
      return bad
        ? result('위험', fill(kick.reason, { period: `${bad[0]}분기` }))
        : result('통과')
    }
    case 'meeting.guardHalf': {
      const list = docsOf(s, 8).filter((d) => inY(val(d, 'date'), y) && !!val(d, 'date'))
      const okHalf = (h: number) => list.some((d) => halfOf(val(d, 'date')) === h && (val(d, 'guardRep') === '예' || !!val(d, 'speechGuard')))
      const needHalves = halfOf(today) === 1 ? [1] : [1, 2]
      const miss = needHalves.filter((h) => !okHalf(h))
      return miss.length
        ? result('위험', fill(kick.reason, { n: needHalves.length - miss.length, period: `${miss[0] === 1 ? '상' : '하'}반기` }))
        : result('통과')
    }
    case 'meeting.improve': {
      const d = docsOf(s, 8).filter((x) => inY(val(x, 'date'), y))[0]
      if (!d) return result('위험', kick.reason)
      return val(d, 'improve') && val(d, 'improveDone') === '반영' ? result('통과') : result('위험', kick.reason)
    }
    case 'meeting.rights': {
      const ok = docsOf(s, 8).some((d) => inY(val(d, 'date'), y) && !!val(d, 'rightsEdu'))
      return ok ? result('통과') : result('주의', kick.reason)
    }

    /* ── 4 직원교육 — 서식 915 확인 사항과 교육일지(5-6)를 함께 본다 ── */
    case 'edu.newHire7': {
      const from = addDays(today, -120)
      const newbies = staff.filter((x) => x.hireDate && x.hireDate >= from && x.hireDate <= today)
      const bad: { x: typeof staff[number]; days: number }[] = []
      for (const x of newbies) {
        const deadline = addDays(x.hireDate, 7)
        const edu = s.educations.filter((t) => t.attendees.includes(x.id) && t.date >= x.hireDate && t.date <= deadline)
        if (!edu.length) {
          const days = Math.round((parseISO(today).getTime() - parseISO(x.hireDate).getTime()) / 86400000)
          bad.push({ x, days })
        }
      }
      if (!bad.length) return result('통과')
      return result('위험', fill(kick.reason, { names: bad.slice(0, 2).map((b) => b.x.name).join('·'), n: bad[0].days }))
    }
    case 'edu.items13': {
      const d = docsOf(s, 915)[0]
      /* 점검표를 아직 시작하지 않았으면 '미확인' — 교육일지 등 다른 근거로 이미 확인된 지표를
       * 새 서식이 비었다고 부족으로 떨어뜨리지 않는다(판정은 서식을 쓴 뒤부터). */
      if (!d) return result('미확인')
      const miss = GUIDE13_ITEMS.filter((it) => !val(d, it.key))
      if (!miss.length) return result('통과')
      const list =
        miss.slice(0, 2).map((m) => `${m.no}${m.label}`).join(', ') + (miss.length > 2 ? ` 외 ${miss.length - 2}개` : '')
      return result('위험', fill(kick.reason, { n: miss.length, list }))
    }
    case 'edu.rule': {
      const d = docsOf(s, 915)[0]
      if (!d) return result('미확인')
      return val(d, 'chkRule') ? result('통과') : result('위험', kick.reason)
    }
    case 'edu.guide': {
      const d = docsOf(s, 915)[0]
      if (!d) return result('미확인')
      const marked = !!val(d, 'chkGuide')
      const log = s.educations.some((t) => inY(t.date, y) && t.kind.includes('급여제공지침'))
      /* 확인 사항과 교육일지가 서로 다른 말을 하면 어느 쪽도 혼자 통과시키지 않는다 */
      if (marked && log) return result('통과')
      if (marked && !log) return result('주의', '확인 사항은 체크됐지만 올해 급여제공지침 교육일지(공단서식 50) 기록이 없습니다 — 5-6 교육일지에 남겨 주세요')
      if (!marked && log) return result('주의', '올해 급여제공지침 교육일지는 있지만 확인 사항이 비어 있습니다 — 915 점검표에서 면담 확인을 눌러 주세요')
      return result('위험', kick.reason)
    }
    case 'qi.year': {
      const ok = rows(s, 'm-8-9').some((r) => inY(r.values.date ?? '', y))
      return ok ? result('통과') : result('위험', kick.reason)
    }

    /* ── 5 직원건강관리 ── */
    case 'health.musculo': {
      const done = new Set(
        rows(s, 'm-8-8')
          .filter((r) => inY(String(r.values.year ?? ''), y) && (r.values.checkup === '실시') && !!String(r.values.musculo ?? '').trim())
          .map((r) => String(r.values.staff ?? '')),
      )
      const miss = staff.filter((x) => !done.has(x.id))
      return miss.length
        ? result('위험', fill(kick.reason, { names: namesOf(miss), done: done.size, total: staff.length }))
        : result('통과')
    }
    case 'health.stress': {
      const list = s.educations.filter((t) => inY(t.date, y) && t.kind.includes('스트레스'))
      if (!list.length) return result('위험', kick.reason)
      const onlyMeal = list.every((t) => t.content.includes('회식만'))
      return onlyMeal ? result('불인정', kick.reason) : result('통과')
    }
    case 'rights.insurance': {
      const miss = staff.filter((x) => x.insurance !== '4대보험 가입' || x.contract !== '근로계약 완료')
      return miss.length ? result('위험', fill(kick.reason, { names: miss.slice(0, 2).map((x) => x.name).join('·') })) : result('통과')
    }

    /* ── 7 직원인권보호 — 1-1-3 「직원 인권보호 안내 및 서약서」와 연동 ── */
    case 'rights.staffNotice': {
      const miss = admitted.filter((r) => consentOf(s, r.id, 'pledges:staffNotice').state !== '동의 완료')
      return miss.length ? result('위험', fill(kick.reason, { names: namesOf(miss) })) : result('통과')
    }

    /* ── 8 질향상노력 — 인권지킴이·친환경(ESG) 기록 ── */
    case 'qi.rights': {
      const list = docsOf(s, 926).filter((d) => inY(val(d, 'date'), y))
      if (!list.length) return result('위험', kick.reason)
      const ok = list.some((d) => /지자체|신청|방문|모니터링|캠페인|간담회/.test(val(d, 'activity')))
      return ok ? result('통과') : result('불인정', kick.reason)
    }
    case 'qi.esg': {
      const ok = docsOf(s, 927).some((d) => inY(val(d, 'date'), y))
      return ok ? result('통과') : result('위험', kick.reason)
    }

    /* ── 11 재난 ── */
    case 'drill.year': {
      const disasterLogs = (s.disasters ?? []).filter((d) => inY(d.date, y) && (d.type === '훈련' || d.type === '발생'))
      /* 929 재난대응 훈련 계획·실시 일지 + 공단서식 30 소방훈련·교육 결과기록부
       *  2026-12-07 — 서식이 3단 첨부 중심으로 바뀌어 참가자·훈련내용을 앱에 타이핑하지 않는다.
       *  → 실시 일지에 파일(계획·결과·보고서)을 올렸거나, 예전처럼 참가자·내용을 적었으면 실시로 센다. */
      const hasFile = (s.evalAttach?.['11'] ?? []).some((f) => f.slot !== 'photo')
      const formDrill = (s.evalFormDocs ?? []).filter((d) => {
        if (!inY(val(d, 'date'), y)) return false
        if (d.formNo === 929) return val(d, 'kind') === '실시' && (hasFile || (!!val(d, 'attendees') && !!val(d, 'body')))
        if (d.formNo === 30) return hasFile || (!!val(d, 'attendees') && !!val(d, 'body'))
        return false
      })
      const ok = disasterLogs.length > 0 || formDrill.length > 0
      return ok ? result('통과') : result('위험', kick.reason)
    }

    /* ── 12 시설안전 ── */
    case 'electric.year': {
      const list = rows(s, 'm-6-3').filter((r) => inY(String(r.values.date ?? ''), y) && String(r.values.kind ?? '') === '전기')
      const legal = list.find((r) => /전기안전공사|법적 대행|대행업체/.test(String(r.values.agency ?? '')))
      if (legal) return result('통과')
      /* 933 법정점검 결과 기록(한국전기안전공사)도 같은 근거로 본다 */
      const form = (s.evalFormDocs ?? []).find(
        (d) => d.formNo === 933 && inY(val(d, 'date'), y) && /전기/.test(val(d, 'kind')) && /전기안전공사|대행/.test(`${val(d, 'kind')} ${val(d, 'agency')}`),
      )
      if (form) return result('통과')
      const agency = list[0]?.values.agency ?? '점검 기록 없음'
      return result('주의', fill(kick.reason, { list: agency }))
    }
    case 'facility.defect': {
      const list = docsOf(s, 933).filter((d) => inY(val(d, 'date'), y))
      if (!list.length) return result('미확인')
      const bad = list.filter((d) => {
        if (val(d, 'result') !== '부적합') return false
        if (/부적합\s*없음/.test(val(d, 'defectBody'))) return false
        return !val(d, 'fixDate') || !val(d, 'fixResult')
      })
      return bad.length ? result('위험', fill(kick.reason, { n: bad.length })) : result('통과')
    }

    /* ── 13 상담 ── */
    case 'counsel.newbie': {
      const from = addDays(today, -28)
      const news = admitted.filter((r) => r.admitDate >= from)
      const bad = news.filter((r) => s.counsel.filter((c) => c.rid === r.id && c.date >= r.admitDate).length < 4)
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad), n: 4 - Math.min(4, s.counsel.filter((c) => c.rid === bad[0].id).length) })) : result('통과')
    }

    /* ── 14 가족·지역사회 ── */
    case 'family.half': {
      const h = halfOf(today)
      const ok = rows(s, 'm-5-1-2').some((r) => inY(String(r.values.date ?? ''), y) && halfOf(String(r.values.date ?? '')) === h)
      return ok ? result('통과') : result('위험', fill(kick.reason, { period: `${h === 1 ? '상' : '하'}반기` }))
    }

    /* ── 16 야간보호 — 1차(24:00)·2차(04:00) 두 장을 각각 판정 ── */
    case 'night.round1':
    case 'night.round2': {
      const col = kick.probe === 'night.round1' ? '1' : '2'
      const need = Math.max(1, elapsedDays(today))
      const nights = Object.entries(s.careNight ?? {}).filter(([d]) => d.startsWith(month))
      const done = nights.filter(([d, v]) => nightRoundComplete(s, d, v, col)).length
      return done >= need ? result('통과') : result('위험', fill(kick.reason, { period: `${Number(month.slice(5))}월`, n: done, need }))
    }
    case 'night.note': {
      const nights = Object.entries(s.careNight ?? {})
        .filter(([d]) => d.startsWith(month))
        .sort((a, b) => b[0].localeCompare(a[0]))
      for (const col of ['1', '2'] as const) {
        const blank = nights.find(([, v]) => !nightSpecialOf(v, col).trim())
        if (blank) {
          return result('불인정', fill(kick.reason, { period: `${Number(blank[0].slice(5, 7))}/${Number(blank[0].slice(8, 10))}`, col }))
        }
      }
      return result('통과')
    }

    /* ── 17 정보제공 ── */
    case 'notice.year': {
      const n = rows(s, 'm-10-4').filter((r) => inY(String(r.values.date ?? ''), y)).length
      return n >= 7 ? result('통과') : result('위험', fill(kick.reason, { n }))
    }

    /* ── 18 노인인권보호 ── */
    case 'abuse.noticeSign': {
      const miss = admitted.filter((r) => consentOf(s, r.id, ABUSE_NOTICE_DOC).state !== '동의 완료')
      return miss.length ? result('불인정', fill(kick.reason, { names: namesOf(miss) })) : result('통과')
    }
    case 'abuse.quarterEdu': {
      const qNow = quarterOf(today)
      const missing: number[] = []
      for (let q = 1; q < qNow; q++) {
        const ok = s.educations.some((t) => inY(t.date, y) && t.kind.includes('인권') && quarterOf(t.date) === q)
        if (!ok) missing.push(q)
      }
      return missing.length ? result('위험', fill(kick.reason, { period: `${missing[0]}분기` })) : result('통과')
    }

    /* ── 19 생애말기돌봄 ── */
    case 'end.edu': {
      const ok = s.educations.some((t) => inY(t.date, y) && (t.kind.includes('임종') || t.kind.includes('생애말기')))
      return ok ? result('통과') : result('위험', kick.reason)
    }

    /* ── 21 감염관리 ── */
    case 'infection.quarter': {
      const q = quarterOf(today)
      const ok = rows(s, 'm-6-3').some((r) => String(r.values.kind ?? '') === '소독' && inY(String(r.values.date ?? ''), y) && quarterOf(String(r.values.date ?? '')) === q)
      return ok ? result('통과') : result('위험', fill(kick.reason, { period: `${q}분기` }))
    }

    /* ── 23 통합적사정 ── */
    case 'risk.four': {
      const from = addDays(today, -365)
      const bad = admitted.filter((r) => {
        const a = s.assessments[r.id]?.[0]
        return !a || a.date < from || !Object.keys(a.fall ?? {}).length || !Object.keys(a.pressure ?? {}).length || !Object.keys(a.cognition ?? {}).length
      })
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 24 급여제공계획 ── */
    case 'plan.agree': {
      const bad = admitted.filter((r) => {
        const p = s.plans[r.id]
        return !p || !p.date || !p.agreeDate
      })
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 25 구강관리 ── */
    case 'oral.edu': {
      const h = halfOf(today)
      const ok = s.educations.some((t) => inY(t.date, y) && t.kind.includes('구강') && halfOf(t.date) === h)
      return ok ? result('통과') : result('위험', fill(kick.reason, { period: `${h === 1 ? '상' : '하'}반기` }))
    }

    /* ── 26 목욕 ── */
    case 'bath.prepost': {
      const detailKeys = (d: { texts: Record<string, string> }) => Object.entries(d.texts ?? {}).filter(([key, v]) => (key.startsWith('bathPre') || key.startsWith('bathPost') || key === 'bathNote') && (v ?? '').trim())
      const bad: Resident[] = []
      for (const r of admitted) {
        const days = Object.entries(s.care ?? {}).filter(([key, day]) => {
          const [rid, d] = key.split('|')
          return rid === r.id && (d ?? '').startsWith(month) && day.marks?.bath === '✓'
        })
        if (days.length && days.some(([, day]) => detailKeys(day).length === 0)) bad.push(r)
      }
      return bad.length ? result('불인정', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }
    case 'bath.count': {
      const bad: { r: Resident; n: number }[] = []
      for (const r of admitted) {
        const n = Object.entries(s.care ?? {}).filter(([key, day]) => {
          const [rid, d] = key.split('|')
          return rid === r.id && (d ?? '').startsWith(month) && day.marks?.bath === '✓'
        }).length
        if (n < 4) bad.push({ r, n })
      }
      if (!bad.length) return result('통과')
      return result('위험', fill(kick.reason, { name: bad[0].r.name, n: bad[0].n, period: `${Number(month.slice(5))}월` }))
    }

    /* ── 27 욕창 ── */
    case 'position.gap': {
      const targets = admitted.filter((r) => r.posture !== '활동')
      const bad: Resident[] = []
      for (const r of targets) {
        for (let i = 0; i < 7; i++) {
          const d = addDays(today, -i)
          const cells = s.carePosition?.[`${r.id}|${d}`]
          if (!cells) continue
          const hours = ['08', '10', '12', '14', '16', '18', '20', '22'].filter((h) => (cells[`h${h}`] ?? '').trim()).map(Number)
          for (let j = 1; j < hours.length; j++) {
            if (hours[j] - hours[j - 1] > 2) {
              bad.push(r)
              break
            }
          }
          if (bad.includes(r)) break
        }
      }
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }
    case 'wound.weekly': {
      const from = addDays(today, -7)
      const holders = admitted.filter((r) => {
        const weeks = Object.entries(s.nurseWeek ?? {}).filter(([key]) => key.startsWith(`${r.id}|`))
        return weeks.some(([, w]) => {
          const stage = w.pressure?.stage ?? ''
          return !!stage && stage !== '없음'
        })
      })
      const bad = holders.filter((r) => !rows(s, 'nurse-wound').some((x) => x.rid === r.id && String(x.values.date ?? '') >= from))
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 28 투약 ── */
    case 'meds.check': {
      const from = addDays(today, -7)
      const bad = admitted.filter((r) => !rows(s, 'm-2-1-2').some((x) => x.rid === r.id && String(x.values.date ?? '') >= from && !!String(x.values.med ?? '').trim()))
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 29~31 프로그램 ── */
    case 'prog.physical':
    case 'prog.cognitive':
    case 'prog.leisure': {
      const types: Record<string, string[]> = {
        'prog.physical': ['신체', '기능회복'],
        'prog.cognitive': ['인지'],
        'prog.leisure': ['정서', '사회', '여가'],
      }
      const need = kick.probe === 'prog.cognitive' ? 3 : 2
      const from = addDays(today, -7)
      const n = Object.keys(s.programLogs ?? {}).filter((key) => {
        const log = s.programLogs[key]
        if (!log?.done) return false
        const date = key.split('|')[1] ?? ''
        if (date < from || date > today) return false
        const sched = s.programScheds.find((x) => key.startsWith(`${x.id}|`))
        const prog = s.programs.find((p) => p.id === sched?.programId)
        return !!prog && types[kick.probe].includes(prog.type)
      }).length
      return n >= need ? result('통과') : result('위험', fill(kick.reason, { n }))
    }

    /* ── 33 결과평가 ── */
    case 'result.half': {
      const h = halfOf(today)
      const bad = admitted.filter((r) => {
        const res = s.results[r.id]
        return !res?.date || !inY(res.date, y) || halfOf(res.date) !== h
      })
      return bad.length ? result('위험', fill(kick.reason, { period: `${h === 1 ? '상' : '하'}반기` })) : result('통과')
    }

    /* ── 34 간호·의료 ── */
    case 'doctor.two': {
      const n = [...rows(s, 'nurse-clinic'), ...rows(s, 'nurse-visit'), ...rows(s, 'm-3-8')].filter((r) => String(r.values.date ?? '').startsWith(month)).length
      return n >= 2 ? result('통과') : result('위험', fill(kick.reason, { period: `${Number(month.slice(5))}월`, n }))
    }

    /* ── 35 체중 ── */
    case 'weight.month': {
      /* 3-1 간호일지(주간 체중칸) + 활력 측정값을 함께 본다 — 35번 카드와 같은 계산 */
      const bad = admitted.filter((r) => !weightSeries(s, r.id).some((p) => p.date >= addDays(today, -31)))
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }
    case 'weight.drop': {
      for (const r of admitted) {
        const w = weightLoss(s, r.id)
        if (w.warn30) return result('주의', fill(kick.reason, { name: r.name, n: Math.abs(w.pct30 ?? 0).toFixed(1) }))
        if (w.warn180) return result('주의', fill(kick.reason, { name: r.name, n: Math.abs(w.pct180 ?? 0).toFixed(1) }))
      }
      return result('통과')
    }

    /* ── 36 백신 ── */
    case 'vaccine.proof': {
      /* 어르신 접종 여부·접종일이 하나도 기록되지 않은 사람만 — 미접종으로 남긴 사람은 사유가 있다 */
      const bad = admitted.filter((r) => ['flu', 'covid', 'etc'].every((k) => residentVac(s, r.id, y, k as 'flu').state === ''))
      return bad.length ? result('주의', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 37 욕창 회복 ── */
    case 'heal.record': {
      /* 욕창 기록은 있는데 치유(마감)일이 하나도 없으면 치유율을 낼 수 없다 */
      const cases = woundCases(s)
      if (!cases.length) return result('통과')
      return cases.some((c) => c.healed) ? result('통과') : result('주의', kick.reason)
    }

    /* ── 38 장기근속 ── */
    case 'tenure.year': {
      const old = staff.filter((x) => x.hireDate && x.hireDate <= addDays(today, -730)).length
      return old > 0 ? result('통과') : result('주의', fill(kick.reason, { n: old }))
    }

    /* ── 13 상담 — 반기·의견 반영·보호자 소통 ── */
    case 'counsel.half': {
      const from = addDays(today, -183)
      const bad = admitted.filter((r) => !s.counsel.some((c) => c.rid === r.id && !c.unavailable && c.date >= from))
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }
    case 'counsel.reflect': {
      const ok = s.counsel.some((c) => inY(c.date, y) && c.reflected)
      return ok ? result('통과') : result('위험', kick.reason)
    }
    case 'family.contact': {
      const h = halfOf(today)
      const doc = docsOf(s, 918).some((d) => inY(val(d, 'date'), y) && halfOf(val(d, 'date')) === h)
      const msg = s.counsel.some((c) => inY(c.date, y) && halfOf(c.date) === h && /문자|전화|소식지|안내/.test(`${c.method} ${c.kind}`))
      return doc || msg ? result('통과') : result('위험', fill(kick.reason, { period: `${h === 1 ? '상' : '하'}반기` }))
    }

    /* ── 18 ④ 신체제한 통지 — 통지일시가 제재일시보다 이르면 일괄 동의서로 본다 ── */
    case 'abuse.notifyTime': {
      const list = rows(s, 'm-2-4').filter((r) => rv(r, 'at'))
      if (!list.length) return result('통과')
      const bad = list.filter((r) => {
        const at = rv(r, 'at')
        const n = rv(r, 'notifyAt')
        return !n || n < at
      })
      return bad.length ? result('불인정', fill(kick.reason, { names: namesOf(bad.map((r) => ({ id: r.id, name: rv(r, 'name') }))) })) : result('통과')
    }

    /* ── 19 ② 연명의료결정 제도 안내 ── */
    case 'end.lifecare': {
      const act = rows(s, 'eval-activity').some(
        (r) => inY(String(r.values.date ?? ''), y) && /생애말기|임종/.test(String(r.values.kind ?? '')) && /연명의료/.test(`${r.values.title ?? ''} ${r.values.content ?? ''}`),
      )
      const doc = docsOf(s, 903).some((d) => /연명의료/.test(`${val(d, 'body')} ${val(d, 'kind')}`))
      return act || doc ? result('통과') : result('위험', kick.reason)
    }

    /* ── 22 ① 전 수급자 연 1회 건강진단 ── */
    case 'health.annual': {
      const bad = admitted.filter((r) => {
        const a = s.annuals?.[`${y}|${r.id}`]
        const annualOk = !!a && !!a.checkupDate && a.checkupResult !== '미실시'
        const exam = rows(s, 'nurse-checkup').some((x) => x.rid === r.id && !!rv(x, 'date') && !!rv(x, 'tb'))
        return !(annualOk || exam)
      })
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 23 ① 욧구사정 11영역 ── */
    case 'assess.areas': {
      const bad = admitted.filter((r) => {
        const a = s.assessments[r.id]?.[0]
        const n = a ? Object.keys(a.needs?.checks ?? {}).length : 0
        return n < 8
      })
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 26 ② 월 5회 이상 목욕 ── */
    case 'bath.count5': {
      let worst: { r: Resident; n: number } | undefined
      for (const r of admitted) {
        const n = Object.entries(s.care ?? {}).filter(([key, day]) => {
          const [rid, d] = key.split('|')
          return rid === r.id && (d ?? '').startsWith(month) && day.marks?.bath === '✓'
        }).length
        if (n < 5 && (!worst || n < worst.n)) worst = { r, n }
      }
      return worst ? result('위험', fill(kick.reason, { name: worst.r.name, n: worst.n, period: `${Number(month.slice(5))}월` })) : result('통과')
    }

    /* ── 27 ① 위험도 분기 평가 ── */
    case 'wound.riskQuarter': {
      const q = quarterOf(today)
      const bad = admitted.filter((r) => {
        const list = s.assessments[r.id] ?? []
        return !list.some((a) => inY(a.date, y) && quarterOf(a.date) === q && Object.keys(a.pressure ?? {}).length > 0)
      })
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 27 ⑥ 욕창 기록의 부위·크기·조치 ── */
    case 'wound.detail': {
      const list = rows(s, 'nurse-wound').filter((r) => inY(String(r.values.date ?? ''), y))
      if (!list.length) return result('미확인')
      const bad = list.filter((r) => !rv(r, 'site') || !rv(r, 'size') || (!rv(r, 'care') && !rv(r, 'note')))
      return bad.length ? result('위험', fill(kick.reason, { n: bad.length })) : result('통과')
    }

    /* ── 32 표본 — 재고사정 2회 보유 비율 ── */
    case 'rom.sample': {
      if (!admitted.length) return result('통과')
      const ok = admitted.filter((r) => (s.assessments[r.id] ?? []).length >= 2)
      const pct = Math.round((ok.length / admitted.length) * 100)
      return pct >= 75 ? result('통과') : result('위험', fill(kick.reason, { names: namesOf(admitted.filter((r) => (s.assessments[r.id] ?? []).length < 2)), n: pct }))
    }

    /* ── 29~31 ① 계획 · ② 참석자·진행자 ── */
    case 'prog.plan.physical':
    case 'prog.plan.cognitive':
    case 'prog.plan.leisure': {
      const types: Record<string, string[]> = {
        'prog.plan.physical': ['신체', '기능회복'],
        'prog.plan.cognitive': ['인지'],
        'prog.plan.leisure': ['정서', '사회', '여가'],
      }
      const list = s.programs.filter((p) => types[kick.probe].includes(p.type))
      return list.length ? result('통과') : result('위험', kick.reason)
    }
    case 'prog.detail.physical':
    case 'prog.detail.cognitive':
    case 'prog.detail.leisure': {
      const types: Record<string, string[]> = {
        'prog.detail.physical': ['신체', '기능회복'],
        'prog.detail.cognitive': ['인지'],
        'prog.detail.leisure': ['정서', '사회', '여가'],
      }
      const from = addDays(today, -7)
      const logs = Object.entries(s.programLogs ?? {}).filter(([key, log]) => {
        if (!log?.done) return false
        const date = key.split('|')[1] ?? ''
        if (date < from || date > today) return false
        const sched = s.programScheds.find((x) => key.startsWith(`${x.id}|`))
        const prog = s.programs.find((p) => p.id === sched?.programId)
        return !!prog && types[kick.probe].includes(prog.type)
      })
      if (!logs.length) return result('미확인')
      const bad = logs.filter(([, log]) => !(log.participants ?? []).length)
      return bad.length ? result('위험', kick.reason) : result('통과')
    }

    /* ── 33 ② 결과평가 후 30일 이내 계획 재작성 ── */
    case 'result.rewrite': {
      const bad: Resident[] = []
      for (const r of admitted) {
        const res = s.results[r.id]
        if (!res?.date) continue
        const plan = s.plans[r.id]
        if (!plan?.date) {
          bad.push(r)
          continue
        }
        const gap = Math.round((parseISO(plan.date).getTime() - parseISO(res.date).getTime()) / 86400000)
        if (gap < 0 || gap > 30) bad.push(r)
      }
      return bad.length ? result('위험', fill(kick.reason, { names: namesOf(bad) })) : result('통과')
    }

    /* ── 35 ② 급감 수급자 조치 — 체중관리 화면의 확인 칸과 같은 저장소 ── */
    case 'weight.action': {
      let worst: { r: Resident; n: number } | undefined
      for (const r of admitted) {
        const w = weightLoss(s, r.id)
        if (!(w.warn30 || w.warn180)) continue
        if (s.evalKicks?.[`weight.action.${r.id}`]?.state === '확인') continue
        const n = Math.abs((w.warn30 ? w.pct30 : w.pct180) ?? 0)
        worst = { r, n: Number(n.toFixed(1)) }
        break
      }
      return worst ? result('위험', fill(kick.reason, { name: worst.r.name, n: worst.n })) : result('통과')
    }

    /* ── 36 ①·② 접종률 / 미접종 사유 ── */
    case 'vaccine.flu':
    case 'vaccine.covid': {
      const t = vaccineTally(s, y)
      const key = kick.probe === 'vaccine.flu' ? 'flu' : 'covid'
      const pct = t.residents[key].pct
      return pct >= 100 ? result('통과') : result('위험', fill(kick.reason, { n: pct }))
    }
    case 'vaccine.reason': {
      const bad = admitted.filter((r) => {
        const v = residentVac(s, r.id, y, 'flu')
        return v.state === '미접종'
      })
      /* 미접종으로 남긴 사람은 사유를 상담·동의서로 남긴다 — 상담일지에 사유 언급이 있는지만 본다 */
      const noReason = bad.filter((r) => !s.counsel.some((c) => c.rid === r.id && inY(c.date, y) && /접종|백신|예방/.test(`${c.content} ${c.kind}`)))
      return noReason.length ? result('주의', fill(kick.reason, { names: namesOf(noReason) })) : result('통과')
    }

    /* ── 37 ① 치유율 20% ── */
    case 'heal.rate': {
      const hs = healSummary(woundCases(s))
      if (!hs.total) return result('통과')
      return hs.pct >= 20 ? result('통과') : result('위험', fill(kick.reason, { n: hs.pct }))
    }

    /* ── 38 ① 장기근속 장려금 청구 ── */
    case 'tenure.claim': {
      const list = docsOf(s, 913).filter((d) => !val(d, 'year') || inY(val(d, 'year'), y) || inY(val(d, 'date'), y))
      if (!list.length) return result('위험', kick.reason)
      const claimed = list.some((d) => /청구/.test(JSON.stringify(d.values)))
      return claimed ? result('통과') : result('위험', kick.reason)
    }

    /* ── 39 ① 기호도 조사 · ② 욕구 반영 식사 ── */
    case 'meal.preference': {
      const ok = docsOf(s, 934).some((d) => !val(d, 'date') || inY(val(d, 'date'), y))
      return ok ? result('통과') : result('위험', kick.reason)
    }
    case 'meal.monthly': {
      const menuOk = Object.values(s.menus ?? {})
        .flat()
        .some((c) => (c.date ?? '').startsWith(month) && !!c.cell?.lunch)
      const careOk = Object.entries(s.care ?? {}).some(([key, day]) => (key.split('|')[1] ?? '').startsWith(month) && !!day.texts?.meal)
      return menuOk && careOk ? result('통과') : result('위험', fill(kick.reason, { period: `${Number(month.slice(5))}월` }))
    }

    /* ── 40 유선 — 결과·개선 / 비용 안내 ── */
    case 'satisfy.result': {
      const ok = docsOf(s, 924).some((d) => inY(val(d, 'year'), y) && (!!val(d, 'action') || !!val(d, 'result')))
      return ok ? result('통과') : result('위험', kick.reason)
    }
    case 'satisfy.notice': {
      const ok = rows(s, 'm-10-4').some((r) => inY(String(r.values.date ?? ''), y) && /비급여|본인부담|비용/.test(`${r.values.title ?? ''} ${r.values.content ?? ''}`))
      return ok ? result('통과') : result('위험', kick.reason)
    }

    default:
      return result('미확인')
  }
}

/* ───────────── 공개 API ───────────── */

export function resolveKick(state: AppState, today: string, kick: EvalKick): KickResult {
  const r = judge(state, today, kick)
  /* '주의' 등급 킥은 자료가 약한 것이지 충족을 막는 불인정이 아니다 — 위험을 주의로 낮춰 보여 준다 */
  const st: KickState = kick.severity === '주의' && (r.state === '위험' || r.state === '불인정') ? '주의' : r.state
  return { kick, state: st, reason: r.reason }
}

export function resolveKickList(state: AppState, today: string, itemNo: number): KickResult[] {
  return kicksOf(itemNo).map((kick) => resolveKick(state, today, kick))
}

export function kickSummary(state: AppState, today: string, itemNo: number): KickItemSummary {
  const list = resolveKickList(state, today, itemNo)
  let worst: KickState = '통과'
  const reasons: string[] = []
  let blocked = 0
  let open = 0
  for (const r of list) {
    worst = worstState(worst, r.state)
    if (r.state === '위험' || r.state === '불인정') blocked += 1
    if (r.state === '미확인') open += 1
    if (r.reason && (r.state === '위험' || r.state === '불인정' || r.state === '주의') && reasons.length < 3) reasons.push(r.reason)
  }
  return { worst, reasons, blocked, open }
}

export interface KickBoard {
  /** 지표번호 → 요약 */
  byItem: Record<number, KickItemSummary>
  /** 위험·불인정이 있는 지표 수 */
  hit: number
  /** 미확인만 있는 지표 수 */
  open: number
  /** 가장 큰 감점 위험 — 배점 × 불인정 순 */
  top: { item: number; title: string; point: number; reason: string; state: KickState }[]
  totalKicks: number
  blockedKicks: number
  openKicks: number
}

/** 대시보드·매뉴얼 상단 요약 — 40지표 전체의 킥 상태를 한 번에 센다 */
export function kickBoard(
  state: AppState,
  today: string,
  items: { no: number; title: string; point: number }[],
): KickBoard {
  const byItem: Record<number, KickItemSummary> = {}
  const top: KickBoard['top'] = []
  let totalKicks = 0
  let blockedKicks = 0
  let openKicks = 0
  let hit = 0
  let open = 0
  for (const item of items) {
    const sum = kickSummary(state, today, item.no)
    byItem[item.no] = sum
    totalKicks += kicksOf(item.no).length
    blockedKicks += sum.blocked
    openKicks += sum.open
    if (sum.blocked) {
      hit += 1
      top.push({ item: item.no, title: item.title, point: item.point, reason: sum.reasons[0] ?? '', state: sum.worst })
    } else if (sum.open) open += 1
  }
  top.sort((a, b) => {
    const w = (s: KickState) => (s === '불인정' ? 2 : s === '위험' ? 1 : 0)
    return b.point * 10 + w(b.state) - (a.point * 10 + w(a.state))
  })
  return { byItem, hit, open, top, totalKicks, blockedKicks, openKicks }
}

/** 킥이 하나라도 '위험·불인정'이면 지표를 충족으로 올리지 않는다 */
export function kickBlocks(sum: KickItemSummary | undefined): boolean {
  return !!sum && sum.blocked > 0
}

/* ── 홈 대시보드 → 평가 서류 해당 지표로 바로 열기 (화면 간 인계) ── */
const EVAL_OPEN_KEY = 'careon-eval-open'

export function requestEvalOpen(item: number) {
  try {
    sessionStorage.setItem(EVAL_OPEN_KEY, String(item))
  } catch {
    /* 저장소를 못 쓰면 그냥 매뉴얼 첫 화면으로 */
  }
}

export function takeEvalOpen(): number | undefined {
  try {
    const v = sessionStorage.getItem(EVAL_OPEN_KEY)
    if (v) sessionStorage.removeItem(EVAL_OPEN_KEY)
    return v ? Number(v) : undefined
  } catch {
    return undefined
  }
}

export { EVAL_KICKS }
