import type { AppState, MenuRecord, Resident } from './types'
import { EVAL_PREP, type EvalPeriod, type EvalPrepItem } from '../data/evalPrep'
import { EVAL_SETS, defaultSetOf, type EvalSet } from '../data/evalSets'
import { manualFallback, manualOf } from '../data/evalManual'
import { subChecksOf } from './evalForms'
import { kickSummary, type KickItemSummary } from './evalKicks'
import { addDays, parseISO, startOfWeek, todayISO, toISO } from './date'
import { consentOf } from './guardian'
import { healSummary, residentVac, vaccineTally, weightLoss, woundCases } from './careStats'
import { excretionTally } from './excretion'

export type Verdict = '충족' | '진행 중' | '주의' | '부족' | '현장 확인'

export interface EvalStatus {
  no: number
  verdict: Verdict
  /** 부족·주의로 남은 건수 */
  count: number
  /** 충족에 필요한 건수와 실제 완료 건수 — 진행률 표시용 */
  done?: number
  need?: number
  /** 판정 사유·근거 한 줄 */
  note: string
  /** 어르신별 완료 여부 (지표 대상이 아니면 항목 없음) */
  per?: Record<string, boolean>
  /** 다음 기한 */
  due?: string
  /** 최근 작성 */
  last?: string
  /** 현장 확인 지표를 자가 점검까지 마쳤는지 */
  checked?: boolean
  /** 판정에 쓴 산식 */
  formula?: string
  /** '킥(감점 방지)' 판정 요약 — 충족을 막는 누락 요소 */
  kick?: KickItemSummary
}

export interface EvalSummary {
  total: number
  /** 충족 지표 수 */
  ok: number
  /** 현장 확인 중 자가 점검까지 끝난 수 */
  fieldDone: number
  done: number
  short: number
  warn: number
  going: number
  field: number
  pct: number
  pointDone: number
  pointTotal: number
}

/* ───────────── 지금 기관의 평가 세트 ───────────── */

/** 지금 기관의 평가 세트 기준 유형 — 보고 있는 기관기호(사업체)의 유형을 먼저 본다 */
export function orgFacilityTypes(state: AppState): string[] {
  /* 원격 지원으로 다른 회원사에 들어가 있으면 그 회원사의 유형을 따른다 */
  const remoteId = state.hq?.remote?.memberId
  if (remoteId) {
    const member = state.hq?.members.find((m) => m.id === remoteId)
    if (member?.facilityTypes?.length) return member.facilityTypes
  }
  /* 지금 열려 있는 기관기호(사업체)의 유형 — 사업체를 바꾸면 평가지표 세트도 바뀐다 */
  const org = state.orgs?.find((o) => o.id === state.activeOrg)
  if (org?.type) return [org.type]
  const member = state.hq?.members.find((m) => m.primary)
  return member?.facilityTypes ?? ['노인요양공동생활가정']
}

/** 화면에 열 세트 — 사용자가 고른 유형(state.evalSet) 우선, 없으면 기관 유형 */
export function activeEvalSet(state: AppState): EvalSet {
  const key = state.evalSet ?? defaultSetOf(orgFacilityTypes(state))
  return EVAL_SETS[key] ?? EVAL_SETS['노인요양공동생활가정']
}

export function activeEvalItems(state: AppState): EvalPrepItem[] {
  return activeEvalSet(state).items
}

/* ───────────── 기간 계산 ───────────── */

const lastDayOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0)

export function endOfPeriod(period: EvalPeriod, today: string): string | undefined {
  const d = parseISO(today)
  switch (period) {
    case 'day':
      return today
    case 'week':
      return addDays(startOfWeek(today), 6)
    case 'month':
      return toISO(lastDayOfMonth(d))
    case 'quarter': {
      const q = Math.floor(d.getMonth() / 3)
      return toISO(lastDayOfMonth(new Date(d.getFullYear(), q * 3 + 2, 1)))
    }
    case 'half':
      return d.getMonth() < 6 ? `${d.getFullYear()}-06-30` : `${d.getFullYear()}-12-31`
    case 'year':
      return `${d.getFullYear()}-12-31`
    default:
      return undefined
  }
}

function rangeOf(period: EvalPeriod, today: string): { from: string; to: string } {
  const d = parseISO(today)
  switch (period) {
    case 'day':
      return { from: today, to: today }
    case 'week': {
      const s = startOfWeek(today)
      return { from: s, to: addDays(s, 6) }
    }
    case 'month': {
      const from = toISO(new Date(d.getFullYear(), d.getMonth(), 1))
      return { from, to: toISO(lastDayOfMonth(d)) }
    }
    case 'quarter': {
      const q = Math.floor(d.getMonth() / 3)
      const from = toISO(new Date(d.getFullYear(), q * 3, 1))
      return { from, to: toISO(lastDayOfMonth(new Date(d.getFullYear(), q * 3 + 2, 1))) }
    }
    case 'half':
      return d.getMonth() < 6
        ? { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-06-30` }
        : { from: `${d.getFullYear()}-07-01`, to: `${d.getFullYear()}-12-31` }
    case 'year':
      return { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` }
    default:
      return { from: '2000-01-01', to: today }
  }
}

const daysLeft = (due: string, today: string) =>
  Math.round((parseISO(due).getTime() - parseISO(today).getTime()) / 86400000)

const inRange = (iso: string, from: string, to: string) => !!iso && iso >= from && iso <= to

/* ───────────── 기록 접근 ───────────── */

const rows = (s: AppState, key: string): MenuRecord[] => s.records[key] ?? []

/** 월간 점검표(4-2 일일점검·정기점검·감염병 관리)에서 값이 찍힌 날짜 수 — 기록 엔진과 같은 저장본을 본다 */
function checkDays(s: AppState, screen: string, month: string, prefix?: string): number {
  const sheet = s.checklists?.[`${screen}|${month}`]
  if (!sheet) return 0
  const days = new Set<number>()
  Object.entries(sheet.cells).forEach(([k, v]) => {
    if (!v) return
    const [item, day] = k.split('|')
    if (prefix && !item.startsWith(prefix)) return
    days.add(Number(day))
  })
  return days.size
}
const val = (r: MenuRecord, key: string) => r.values[key] ?? ''
const dateOf = (r: MenuRecord, keys: string[] = ['date', 'year', 'month', '일자']) => {
  for (const k of keys) {
    const v = val(r, k)
    if (v) return v.slice(0, 10)
  }
  return ''
}

interface Raw {
  done: number
  need: number
  note: string
  per?: Record<string, boolean>
  last?: string
  formula?: string
}

/** 등급 순위 — 숫자가 작을수록 상위(1등급). 인지지원등급은 6으로 본다 */
const gradeRank = (g: string) => {
  const n = Number((g.match(/(\d)/) ?? [])[1])
  if (n) return n
  return g.includes('인지') ? 6 : 9
}

/* ───────────── 판정 ───────────── */

export function computeEvalStatus(
  state: AppState,
  today = todayISO(),
  items: EvalPrepItem[] = EVAL_PREP,
): Record<number, EvalStatus> {
  const admitted = state.residents.filter((r) => r.status !== '퇴소')
  const staff = state.staff
  const out: Record<number, EvalStatus> = {}

  const missingNames = (per: Record<string, boolean>) =>
    admitted.filter((r) => per[r.id] === false).map((r) => r.id)

  const judge = (item: EvalPrepItem): Raw => {
    const s = state
    /* 40번 서비스 만족도(유선) — 공단이 보호자에게 직접 조사하는 지표라 기관 서류·기록이 없다.
     *  예전 924 자체 서식을 걷어낸 뒤에는 '만들 서류 없음'으로 두고, 점수는 공단 조사로 결정된다. */
    if (item.no === 40) {
      return {
        done: 1,
        need: 1,
        note: '공단이 보호자에게 직접 전화해 조사 — 기관이 만들 서류 없음(평소 상담·안내가 응답에 나타남)',
        formula: '공단 유선 조사',
      }
    }
    switch (item.basis) {
      case 'doc': {
        const f = s.evalFiles[String(item.no)]
        return {
          done: f ? 1 : 0,
          need: 1,
          note: f ? `보관함 등록 ${f.date} · ${f.name}` : '보관함에 없음 · 증빙 파일을 올려 주세요',
          last: f?.date,
          formula: '보관함에 올린 증빙 1건 이상',
        }
      }

      /* 문서·활동 기록(평가 서류 [기록 남기기]) — 운영규정·사업계획·생애말기돌봄·수칙·장비점검 등 */
      case 'activity': {
        const kind = item.evidenceKind ?? item.title
        const all = rows(s, 'eval-activity').filter((r) => (val(r, 'kind') || '').includes(kind))
        const range = item.period === 'none' ? rangeOf('year', today) : rangeOf(item.period, today)
        const inPeriod = all.filter((r) => inRange(dateOf(r), range.from, range.to))
        const last = all.map((r) => dateOf(r)).sort().at(-1)
        return {
          done: inPeriod.length,
          need: 1,
          note: inPeriod.length
            ? `${kind} 기록 ${inPeriod.length}건 · 최근 ${dateOf(inPeriod.sort((a, b) => dateOf(b).localeCompare(dateOf(a)))[0])}${val(inPeriod[0], 'title') ? ` · ${val(inPeriod[0], 'title').slice(0, 24)}` : ''}`
            : `${kind} 기록 없음 · 평가 서류의 [기록 남기기]로 남겨 주세요`,
          last,
          formula: '평가 서류 활동·문서 기록',
        }
      }

      case 'committee': {
        /* 5-5에서 저장한 회의록(state.minutes)과 공통 기록(records)을 함께 본다 */
        const recDates = rows(s, 'm-8-5')
          .filter((r) => val(r, 'kind') === '운영위원회')
          .map((r) => dateOf(r))
        const minDates = (s.minutes ?? []).filter((m) => m.kind.includes('운영위원회')).map((m) => m.date)
        const dates = [...new Set([...recDates, ...minDates].filter(Boolean))]
        const r = rangeOf('year', today)
        const thisYear = dates.filter((x) => inRange(x, r.from, r.to))
        const q = rangeOf('quarter', today)
        const thisQ = thisYear.filter((x) => inRange(x, q.from, q.to))
        const last = thisYear.slice().sort().at(-1)
        return {
          done: thisQ.length,
          need: 1,
          note: `올해 운영위원회 ${thisYear.length}회 · 이번 분기 ${thisQ.length}회 / 분기 1회 필요`,
          last,
          formula: '회의록 + 공통 기록 중 구분=운영위원회',
        }
      }

      case 'staffEdu': {
        const need = ['노인인권 및 학대예방', '직무스트레스 해소', '구강건강 교육', '재난상황 대응훈련', '급여제공지침 등 13개 항목']
        const kinds = new Set(s.educations.map((t) => t.kind))
        const done = need.filter((n) => [...kinds].some((k) => k.includes(n.slice(0, 4)))).length
        const attended = new Set(s.educations.flatMap((t) => t.attendees))
        const full = staff.filter((x) => attended.has(x.id)).length
        const last = s.educations.map((t) => t.date).sort().at(-1)
        return {
          done,
          need: need.length,
          note: `법정 교육 항목 ${done}/${need.length} · 전 직원 이수 ${full}/${staff.length}명`,
          last,
          formula: '교육일지의 교육 항목 수',
        }
      }

      case 'staffHealth': {
        const y = today.slice(0, 4)
        /* 건강검진 결과통보서(결핵 포함)와 근골격계 증상조사가 함께 남아야 '완료' —
         * 직원이 5-5 「내 건강·근골격계 자가 문진」에서 직접 저장하면 그대로 반영된다. */
        const done = new Set(
          rows(s, 'm-8-8')
            .filter((r) => val(r, 'checkup') === '실시' && String(val(r, 'year')).startsWith(y) && !!String(val(r, 'musculo')).trim())
            .map((r) => val(r, 'staff')),
        )
        const missing = staff.filter((x) => !done.has(x.id))
        return {
          done: done.size,
          need: staff.length,
          note: done.size
            ? `전체 직원 ${staff.length}명 중 ${done.size}명 완료${missing.length ? ` (미작성: ${missing.slice(0, 4).map((x) => x.name).join('·')}${missing.length > 4 ? ` 외 ${missing.length - 4}명` : ''})` : ''}`
            : `전체 직원 ${staff.length}명 중 0명 완료 — 건강검진 결과통보서·근골격계 증상조사를 자가 문진에서 남겨 주세요`,
          formula: '연간관리현황 건강검진=실시 + 근골격계 결과(자가 문진 포함)',
        }
      }

      /* 7 직원인권보호 ③ — 1-1-3 「직원 인권보호 안내 및 서약서」와 실시간 연동 */
      case 'staffNotice': {
        const per: Record<string, boolean> = {}
        const dates: string[] = []
        for (const r of admitted) {
          const c = consentOf(s, r.id, 'pledges:staffNotice')
          per[r.id] = c.state === '동의 완료'
          if (c.date) dates.push(c.date)
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `수급자·보호자 직원 인권보호 안내 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미안내 ${miss.slice(0, 4).join(', ')}${miss.length > 4 ? ` 외 ${miss.length - 4}명` : ''}` : ''}`,
          per,
          last: dates.sort().at(-1),
          formula: '1-1-3 직원 인권보호 안내 및 서약서(보호자 서명·안내방법)',
        }
      }

      case 'staffRights': {
        const contract = staff.filter((x) => x.contract === '근로계약 완료').length
        const insured = staff.filter((x) => x.insurance === '4대보험 가입').length
        return {
          done: Math.min(contract, insured),
          need: staff.length,
          note: `근로계약 ${contract}/${staff.length}명 · 4대보험 ${insured}/${staff.length}명`,
          formula: '5-1 근로계약·4대보험 가입 인원',
        }
      }

      case 'staffHR': {
        const legacy = rows(s, 'm-9-5').filter((r) => val(r, 'kind') === '고충')
        const cases = (s.rightsCases ?? []).filter((c) => c.kind === '고충' || c.kind === '직원고충')
        const list = [...legacy.map((x) => dateOf(x)), ...cases.map((c) => c.date)].filter(Boolean)
        return {
          done: legacy.length + cases.length,
          need: 1,
          note: legacy.length + cases.length
            ? `고충 접수·처리 ${legacy.length + cases.length}건 (7-3 ${cases.length}건 · 운영관리 ${legacy.length}건)`
            : '고충 접수·처리 기록 없음 · 고충처리·노인인권 기록에 등록',
          last: list.sort().at(-1),
          formula: '고충처리·인권 기록 + 운영관리 고충 기록',
        }
      }

      case 'qi': {
        const y = rangeOf('year', today)
        const list = rows(s, 'm-8-9').filter((r) => inRange(dateOf(r), y.from, y.to))
        return {
          done: list.length,
          need: 1,
          note: list.length
            ? `올해 질향상(QI) 활동 ${list.length}건 · ${val(list[0], 'title') || '자체 평가·개선'}`
            : 'QI 활동 기록 없음 · 질향상노력에 남겨 주세요',
          last: list.map((r) => dateOf(r)).sort().at(-1),
          formula: '질향상노력 기록(올해)',
        }
      }

      case 'field': {
        /* 현장 확인 지표 — 앱이 셀 수 있는 근거만 수치로 보여 준다 */
        return {
          done: 0,
          need: 0,
          note: '평가자의 현장 확인·면담으로 확정하는 지표입니다',
          formula: '자가 점검',
        }
      }

      case 'disaster': {
        const y = today.slice(0, 4)
        const edu = s.educations.filter((t) => t.kind.includes('재난') && t.date.startsWith(y))
        const logs = (s.disasters ?? []).filter((d) => d.date.startsWith(y) && (d.type === '훈련' || d.type === '발생'))
        /* 929 재난대응 훈련 계획·실시 일지 — 실시 일지가 있으면 훈련 실적으로 센다 */
        const formDrill = (s.evalFormDocs ?? []).filter(
          (d) => d.formNo === 929 && val(d, 'kind') === '실시' && !!val(d, 'date') && val(d, 'date').slice(0, 4) === y,
        )
        const last = [...edu.map((t) => t.date), ...logs.map((d) => d.date)].sort().at(-1)
        const drillN = edu.length + logs.length + formDrill.length
        return {
          done: drillN ? 1 : 0,
          need: 1,
          note: drillN
            ? `재난 대응훈련·발생 기록 ${drillN}건 (훈련일지 ${formDrill.length} · 재해재난 ${logs.length} · 교육일지 ${edu.length})`
            : '올해 재난·소방 훈련 기록 없음 · 11번 [훈련 계획·실시 일지]에 등록',
          last: [...(last ? [last] : []), ...formDrill.map((d) => val(d, 'date'))].sort().at(-1),
          formula: '재난대응 훈련 실시 일지(929) + 재해재난·비상연락망 + 교육일지 재난 교육',
        }
      }

      case 'facilityCheck': {
        const r = rangeOf('month', today)
        const year = rangeOf('year', today)
        const list = rows(s, 'm-6-3')
        const sheet = checkDays(s, 'm-6-3', today.slice(0, 7)) > 0 ? 1 : 0
        const thisMonth = list.filter((x) => inRange(dateOf(x), r.from, r.to))
        const kinds = new Set(list.filter((x) => inRange(dateOf(x), year.from, year.to)).map((x) => val(x, 'kind')))
        /* 12-1 월간 소방설비·소화기 점검표(930) · 12-2 월간 전기·가스 자체점검표(932) */
        const monthDocs = (s.evalFormDocs ?? []).filter(
          (d) => (d.formNo === 930 || d.formNo === 932) && inRange(val(d, 'month').slice(0, 7), r.from, r.to),
        )
        /* 12-1 연간 작동기능점검(931) · 12-3 법정점검 결과(933) */
        const yearDocs = (s.evalFormDocs ?? []).filter(
          (d) => (d.formNo === 931 || d.formNo === 933) && inRange(val(d, 'date'), year.from, year.to),
        )
        const monthN = thisMonth.length + sheet + monthDocs.length
        return {
          done: monthN,
          need: 1,
          note: monthN
            ? `이번 달 소방·전기/가스 점검 ${monthN}건${yearDocs.length ? ` · 올해 연간·법정점검 ${yearDocs.length}건` : ' · 연간·법정점검 기록 없음'}`
            : `이번 달 소방·전기/가스 점검 없음 · 올해 ${[...kinds].join('·') || '기록 없음'}`,
          last: [...list.map((x) => dateOf(x)), ...monthDocs.map((d) => val(d, 'date')), ...yearDocs.map((d) => val(d, 'date'))]
            .filter(Boolean)
            .sort()
            .at(-1),
          formula: '정기점검(소방·전기·가스·소독) + 12-1/12-2 월간 점검표 + 12-3 법정점검',
        }
      }

      case 'counsel': {
        const per: Record<string, boolean> = {}
        const from = addDays(today, -180)
        for (const r of admitted) {
          per[r.id] = s.counsel.some((c) => c.rid === r.id && c.date >= from)
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `최근 6개월 상담 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미상담 ${miss.join(', ')}` : ''}`,
          per,
          last: s.counsel.map((c) => c.date).sort().at(-1),
          formula: '1-4 상담일지(최근 6개월)',
        }
      }

      case 'family': {
        const r = rangeOf('quarter', today)
        const list = rows(s, 'm-5-1-2')
        const thisQ = list.filter((x) => inRange(dateOf(x), r.from, r.to))
        return {
          done: thisQ.length,
          need: 1,
          note: `이번 분기 가족·지역사회 교류 ${thisQ.length}건 · 올해 ${list.length}건`,
          last: list.map((x) => dateOf(x)).sort().at(-1),
          formula: '5-2-2 교류 기록(분기 1회)',
        }
      }

      case 'rights': {
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const std = r.docs.find((d) => d.key === 'std')?.state === '제공'
          const privacy = r.docs.find((d) => d.key === 'privacy')?.state === '제공'
          per[r.id] = std && privacy
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `입소계약·개인정보 동의 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미비 ${miss.join(', ')}` : ''}`,
          per,
          formula: '1-1 제공문서(입소 계약서·개인정보 동의서)',
        }
      }

      case 'health': {
        /* 수급자 건강관리(지표 22) — 입소 시 감염병 건강진단서(3-2)와 연 1회 정기 건강검진(1-7)을
         * 실제 기록에서 읽는다. 둘 중 하나라도 이 해에 확인되면 그 어르신은 갖춰진 것으로 본다
         * (건강진단서에는 결핵검진이 포함되고, 정기 검진 결과지는 1-1 제공문서에 함께 보관한다). */
        const y = today.slice(0, 4)
        const per: Record<string, boolean> = {}
        const missing: string[] = []
        let annualN = 0
        let examN = 0
        for (const r of admitted) {
          const a = s.annuals?.[`${y}|${r.id}`]
          const annualOk = !!a && !!a.checkupDate && a.checkupResult !== '미실시'
          const exam = (s.records?.['nurse-checkup'] ?? [])
            .filter((x) => x.rid === r.id)
            .map((x) => x.values)
            .filter((v) => (v.date ?? '').trim() && (v.tb ?? '').trim())
            .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0]
          per[r.id] = annualOk || !!exam
          if (annualOk) annualN += 1
          if (exam) examN += 1
          if (!per[r.id]) missing.push(r.name || r.id)
        }
        return {
          done: admitted.length - missing.length,
          need: admitted.length,
          note: `${y}년 건강검진 ${annualN}명 · 건강진단서 ${examN}명 — 확인 ${admitted.length - missing.length}/${admitted.length}명${missing.length ? ` · 미비 ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` 외 ${missing.length - 5}명` : ''}` : ''}`,
          per,
          formula: '1-7 연간 현황 건강검진 + 3-2 감염병 건강진단(검진일·결핵 결과)',
        }
      }

      case 'night': {
        /* 2-7 야간 순찰 기록 — 1차(24:00)·2차(04:00) 두 장이 각각 점검항목·특이사항·점검자 서명까지 갖춰야 한 날로 센다 */
        const from = addDays(today, -7)
        const nights = Object.entries(s.careNight ?? {}).filter(([d]) => d >= from && d <= today)
        const okDay = (d: string, v: (typeof nights)[number][1]) => {
          const has = (col: '1' | '2') => {
            const checks = v.checks?.[col] ?? {}
            const special = (v.specials?.[col] ?? (col === '1' ? v.special : '') ?? '').trim()
            const signed = Object.keys(s.docSigns ?? {}).some((k) => k.startsWith(`care-night|${d}|${col}|`))
            return Object.keys(checks).length >= 3 && !!special && signed
          }
          return has('1') && has('2')
        }
        const doneDays = nights.filter(([d, v]) => okDay(d, v)).map(([d]) => d)
        const missing: string[] = []
        for (let i = 1; i <= 7; i++) {
          const d = addDays(today, -i)
          if (!doneDays.includes(d)) missing.push(d.slice(5))
        }
        return {
          done: doneDays.length,
          need: 7,
          note: `최근 7일 야간점검 두 장(24:00·04:00) 완비 ${doneDays.length}일${missing.length ? ` · 미완비 ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` 외 ${missing.length - 3}일` : ''}` : ''}`,
          last: [...doneDays, ...nights.map(([d]) => d)].sort().at(-1),
          per: Object.fromEntries(nights.map(([d, v]) => [d, okDay(d, v)])),
          formula: '2-7 1차(24:00)·2차(04:00) 점검표 두 장 — 점검항목·특이사항·점검자 서명',
        }
      }

      case 'notice': {
        const list = rows(s, 'm-10-4')
        return {
          done: list.length,
          need: 4,
          note: `게시·공지 ${list.length}건 · 비급여비용·식단표·직원배치·프로그램 일정 4종`,
          last: list.map((x) => dateOf(x)).sort().at(-1),
          formula: '기관 공지사항·자료실',
        }
      }

      case 'humanRights': {
        const y = today.slice(0, 4)
        const list = s.educations.filter((t) => t.kind.includes('인권') && t.date.startsWith(y))
        const attended = new Set(list.flatMap((t) => t.attendees))
        const checks = (s.rightsCases ?? []).filter((c) => c.date.startsWith(y) && (c.kind === '인권교육' || c.kind === '예방점검' || c.kind === '학대의심'))
        const last = [...list.map((t) => t.date), ...checks.map((c) => c.date)].sort().at(-1)
        return {
          done: list.length + checks.length ? 1 : 0,
          need: 1,
          note: list.length + checks.length
            ? `인권·학대예방 교육 ${list.length}회 · 점검·사안 ${checks.length}건 · 이수 ${attended.size}/${staff.length}명`
            : '올해 인권 교육·예방점검 기록 없음 · 고충처리·인권 기록에 등록',
          last,
          formula: '교육일지 인권 교육 + 고충처리·인권 점검',
        }
      }

      case 'needs': {
        const per: Record<string, boolean> = {}
        const from = addDays(today, -365)
        for (const r of admitted) {
          const a = s.assessments[r.id]?.[0]
          const sections = a ? Object.keys(a.needs.checks).filter((k) => (a.needs.checks[k] ?? []).length > 0).length : 0
          per[r.id] = !!a && a.date >= from && sections >= 4
        }
        const miss = missingNames(per)
        const last = Object.values(s.assessments).map((list) => list[0]?.date).filter(Boolean).sort().at(-1)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `욕구사정 4영역 이상 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미완료 ${miss.join(', ')}` : ''}`,
          per,
          last,
          formula: '1-1-4 욕구사정(4영역 이상, 최근 1년)',
        }
      }

      case 'risk': {
        const per: Record<string, boolean> = {}
        const from = addDays(today, -365)
        for (const r of admitted) {
          const a = s.assessments[r.id]?.[0]
          const full = !!a && a.date >= from && Object.keys(a.fall ?? {}).length > 0 && Object.keys(a.pressure ?? {}).length > 0 && Object.keys(a.cognition ?? {}).length > 0
          per[r.id] = full
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `낙상·욕창·인지 위험도 평가 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미평가 ${miss.join(', ')}` : ''}`,
          per,
          formula: '1-1-4 낙상·욕창 위험도 + 인지기능 평가',
        }
      }

      case 'plan': {
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const p = s.plans[r.id]
          per[r.id] = !!p && !!p.date && !!p.agreeDate
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `계획 수립·동의 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미완료 ${miss.join(', ')}` : ''}`,
          per,
          last: Object.values(s.plans).map((p) => p.date).filter(Boolean).sort().at(-1),
          formula: '1-1-5 급여제공계획(작성일·동의일)',
        }
      }

      case 'planChange': {
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const p = s.plans[r.id]
          per[r.id] = !!p && !!p.noticeDate && (!!p.agreeDate || (p.changes?.length ?? 0) > 0)
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `계획 변경 안내·동의 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미비 ${miss.join(', ')}` : ''}`,
          per,
          formula: '1-1-5 계획 변경 안내일·동의일',
        }
      }

      case 'individual': {
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const p = s.plans[r.id]
          per[r.id] = !!p && (p.items?.length ?? 0) >= 3
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `개별 욕구 3항목 이상 반영 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미비 ${miss.join(', ')}` : ''}`,
          per,
          formula: '1-1-5 급여제공계획의 개별 급여항목 수',
        }
      }

      case 'oral': {
        const per: Record<string, boolean> = {}
        const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i))
        for (const r of admitted) {
          const n = days.filter((d) => s.care[`${r.id}|${d}`]?.marks.body === '✓').length
          per[r.id] = n >= 3
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `최근 7일 구강청결 3회 이상 ${admitted.length - miss.length}/${admitted.length}명`,
          per,
          formula: '2-1 신체활동지원(세면·구강청결) 체크',
        }
      }

      case 'bath': {
        const per: Record<string, boolean> = {}
        const w = rangeOf('week', today)
        for (const r of admitted) {
          per[r.id] = Object.entries(s.care).some(
            ([k, v]) => k.startsWith(`${r.id}|`) && inRange(k.split('|')[1], w.from, w.to) && v.marks.bath === '✓',
          )
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `이번 주 목욕 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미실시 ${miss.join(', ')}` : ''}`,
          per,
          formula: '2-1 목욕 체크(주 1회)',
        }
      }

      case 'excretion': {
        const per: Record<string, boolean> = {}
        const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i))
        for (const r of admitted) {
          const careDone = days.some((d) => {
            const day = s.care[`${r.id}|${d}`]
            /* 2026-12-09 — 2-1 화장실이용 칸은 2-4 배설관찰기록에서 자동으로 센다. 둘 다 본다. */
            return (
              (!!day && (Number(day.texts.toilet ?? '') > 0 || day.marks.toilet === '✓')) ||
              excretionTally(s, r.id, d).slots > 0
            )
          })
          const tubeDone = (s.tubes ?? []).some((t) => t.rid === r.id && t.kind === '도뇨관')
          per[r.id] = careDone || tubeDone || r.foley
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `배설 도움·기록 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미기록 ${miss.join(', ')}` : ''}`,
          per,
          formula: '2-1 화장실이용(2-4 자동) + 3-1 배설 기록',
        }
      }

      case 'pressure': {
        /* 2-6 체위변경기록 — 간호기록지 「변경 확인」 대상자의 2시간 간격 기록 */
        const per: Record<string, boolean> = {}
        const targets = admitted.filter((r) => r.posture === '와상' || r.posture === '준와상')
        const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i))
        for (const r of targets) {
          const n26 = days.filter((d) => {
            const sheet = s.carePosition?.[`${r.id}|${d}`] ?? {}
            return ['08', '10', '12', '14', '16', '18', '20', '22'].filter((h) => (sheet[`h${h}`] ?? '').trim()).length >= 3
          }).length
          const n21 = days.filter((d) => s.care[`${r.id}|${d}`]?.marks.position === '✓').length
          per[r.id] = n26 >= 3 || n21 >= 3
        }
        const miss = targets.filter((r) => per[r.id] === false).map((r) => r.id)
        return {
          done: targets.length - miss.length,
          need: Math.max(1, targets.length),
          note: `체위변경 대상 ${targets.length}명 중 ${targets.length - miss.length}명 기록${miss.length ? ` · 미기록 ${miss.join(', ')}` : ''}`,
          per,
          formula: '2-6 체위변경기록(2시간 간격) · 대상자의 주 3일 이상 기록',
        }
      }

      case 'meds': {
        const from = addDays(today, -7)
        const month = today.slice(0, 7)
        /* 3-1 [활력·투약]의 투약 체크 + 3-2 투약기록(상세 투약정보·월별 자동 카운팅)을 함께 본다 */
        const list = rows(s, 'm-2-1-2').filter((x) => dateOf(x) >= from && dateOf(x) <= today && val(x, 'med'))
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const vital = list.some((x) => x.rid === r.id)
          const plan = Object.values(s.medPlans?.[r.id]?.slots ?? {}).some((sl) => (sl.count ?? '').trim())
          const days = Object.keys(s.medMonths?.[`${r.id}|${month}`]?.days ?? {}).length
          per[r.id] = vital || plan || days > 0
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `투약 기록·상세 투약정보 ${admitted.length - miss.length}/${admitted.length}명 (최근 7일 체크 ${list.length}건)${miss.length ? ` · 미비 ${miss.join(', ')}` : ''}`,
          per,
          last: list.map((x) => dateOf(x)).sort().at(-1),
          formula: '3-2 투약기록(상세 투약정보·자동 집계) + 3-1 활력·투약(최근 7일)',
        }
      }

      case 'progPhysical':
      case 'progCognitive':
      case 'progLeisure': {
        const typeMap: Record<string, string[]> = {
          progPhysical: ['신체', '기능회복'],
          progCognitive: ['인지'],
          progLeisure: ['정서', '사회'],
        }
        const types = typeMap[item.basis]
        const from = addDays(today, -7)
        const logs = Object.entries(s.programLogs).filter(([, log]) => log.done)
        const count = logs.filter(([key]) => {
          const sched = s.programScheds.find((x) => key.startsWith(`${x.id}|`))
          const date = key.split('|')[1] ?? ''
          const prog = s.programs.find((p) => p.id === sched?.programId)
          return !!prog && types.includes(prog.type) && date >= from && date <= today
        }).length
        const need = item.basis === 'progCognitive' ? 3 : 2
        return {
          done: count,
          need,
          note: `최근 7일 ${types.join('·')} 프로그램 ${count}회 / 주 ${need}회 필요`,
          formula: '5-2 프로그램 일지(최근 7일)',
        }
      }

      case 'result': {
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const res = s.results[r.id]
          per[r.id] = !!res && !!res.date
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `결과평가 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미평가 ${miss.join(', ')}` : ''}`,
          per,
          last: Object.values(s.results).map((r) => r.date).filter(Boolean).sort().at(-1),
          formula: '1-1-6 급여제공결과평가(반기 1회)',
        }
      }

      case 'medical': {
        const r = rangeOf('month', today)
        /* 3-3 의료서비스제공기록(nurse-clinic) + 예전 진료내역(m-3-8·nurse-visit)을 id 기준으로 합친다 */
        const seen = new Set<string>()
        const list = [...rows(s, 'nurse-clinic'), ...rows(s, 'nurse-visit'), ...rows(s, 'm-3-8')]
          .filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
          .filter((x) => inRange(dateOf(x), r.from, r.to))
        return {
          done: list.length,
          need: 2,
          note: `이번 달 계약의사·병의원 진료·연계 ${list.length}건 / 월 2회 필요`,
          last: list.map((x) => dateOf(x)).sort().at(-1),
          formula: '3-3 의료서비스제공기록(진료기록)',
        }
      }

      case 'weight': {
        const per: Record<string, boolean> = {}
        const from = addDays(today, -31)
        for (const r of admitted) {
          const n = Object.entries(s.nurse).filter(
            ([key, day]) => key.startsWith(`${r.id}|`) && day.date >= from && day.vitals.some((v) => !!v.weight),
          ).length
          /* 3-1 간호일지의 주간 체중칸도 같은 기록이다 */
          const weekHit = Object.entries(s.nurseWeek ?? {}).some(
            ([key, w]) =>
              key.startsWith(`${r.id}|`) &&
              Object.entries(w.cells ?? {}).some(([d, row]) => d >= from && !!(row?.weight ?? '').trim()),
          )
          per[r.id] = n > 0 || weekHit
        }
        const miss = missingNames(per)
        const losers = admitted.filter((r) => {
          const w = weightLoss(s, r.id)
          return w.warn30 || w.warn180
        })
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `최근 30일 체중 측정 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미측정 ${miss.join(', ')}` : ''}${losers.length ? ` · 급감 ${losers.length}명(1개월 5%↑·6개월 10%↑ 조치 확인)` : ' · 급감 없음'}`,
          per,
          formula: '3-1 간호일지 체중 기록(월 1회) + 급감 자동 계산',
        }
      }

      case 'emergency': {
        const r = rangeOf('month', today)
        const list = rows(s, 'm-6-2').filter(
          (x) => val(x, 'kind') === '간호비품' && inRange(dateOf(x), r.from, r.to),
        )
        const sheet = checkDays(s, 'm-6-2', today.slice(0, 7), 'c') > 0 ? 1 : 0
        return {
          done: list.length + sheet,
          need: 1,
          note: list.length || sheet
            ? `응급의료기기·간호비품 점검 ${list.length + sheet}건 (이번 달)`
            : '이번 달 응급의료기기 점검 없음 · 4-2 일일점검의 간호비품에 남겨 주세요',
          last: list.map((x) => dateOf(x)).sort().at(-1),
          formula: '4-2 점검구분=간호비품(월 1회)',
        }
      }

      case 'infection': {
        const from = addDays(today, -30)
        const dis = rows(s, 'm-6-3').filter((x) => val(x, 'kind') === '소독' && dateOf(x) >= from)
        const inf = rows(s, 'm-6-3-1').filter((x) => dateOf(x) >= from)
        const sheetWeeks = Math.ceil(checkDays(s, 'm-6-3-1', today.slice(0, 7)) / 7)
        const last = [...dis, ...inf].map((x) => dateOf(x)).sort().at(-1)
        return {
          done: Math.max(dis.length + inf.length, sheetWeeks),
          need: 4,
          note: `최근 30일 소독 ${dis.length}건 · 감염관리 ${inf.length}건 · 점검표 ${sheetWeeks}주 / 주 1회 4건 필요`,
          last,
          formula: '정기점검(소독) + 감염병 관리',
        }
      }

      case 'envCheck': {
        const r = rangeOf('month', today)
        const list = rows(s, 'm-6-2')
        const thisMonth = list.filter((x) => inRange(dateOf(x), r.from, r.to))
        const sheetDays = checkDays(s, 'm-6-2', today.slice(0, 7), 's')
        /* 이번 달에 필요한 횟수는 주 1회 — 달 지난 주만큼만 요구한다 */
        const need = Math.max(1, Math.ceil(Number(today.slice(8)) / 7))
        return {
          done: Math.max(thisMonth.length, sheetDays),
          need,
          note: thisMonth.length || sheetDays
            ? `이번 달 일일점검 ${thisMonth.length}건 · 점검표 ${sheetDays}일 / 지금까지 ${need}건 필요`
            : '이번 달 일일점검 기록 없음 · 4-2 일일점검에 환경·안전 점검을 남겨 주세요',
          last: list.map((x) => dateOf(x)).sort().at(-1),
          formula: '4-2 일일점검(위생·안전·야간)',
        }
      }

      case 'meal': {
        const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i))
        const cells = Object.values(s.menus).flat()
        const filled = days.filter((d) => cells.some((c) => c.date === d && c.cell.lunch)).length
        const careMeals = admitted.filter((r) => days.some((d) => !!s.care[`${r.id}|${d}`]?.texts.meal)).length
        return {
          done: filled,
          need: 7,
          note: `최근 7일 식단 ${filled}/7일 · 식사량 기록 ${careMeals}/${admitted.length}명`,
          formula: '주간식단표 + 2-1 식사량',
        }
      }

      case 'rom': {
        const from = addDays(today, -30)
        const therapy = Object.entries(s.therapyRecords).filter(([k]) => (k.split('|')[1] ?? '') >= from).length
        const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i))
        const careRom = Object.entries(s.care).filter(
          ([k, v]) => days.includes(k.split('|')[1]) && (v.marks.adl === '✓' || v.marks.therapy === '✓'),
        ).length
        return {
          done: therapy + careRom,
          need: 1,
          note: `최근 30일 관절운동·치료 ${therapy}회 · 최근 7일 일상동작·물리치료 ${careRom}건`,
          formula: '1-7 연간 현황(호전현황) + 2-1 기능회복훈련 체크',
        }
      }

      case 'vaccine': {
        const y = today.slice(0, 4)
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          /* 2026-12-05 — 어르신 접종은 3-7-1 예방접종 관리가 1-7 연간 현황에 쓰는 값(접종 여부+접종일)을 그대로 읽는다 */
          per[r.id] = (['flu', 'covid', 'etc'] as const).some((k) => residentVac(s, r.id, y, k).state === '접종')
        }
        const miss = missingNames(per)
        const t = vaccineTally(s, y)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `${y}년 접종률 — 어르신 독감 ${t.residents.flu.pct}%(${t.residents.flu.done}/${t.residents.flu.total}) · 코로나19 ${t.residents.covid.pct}%(${t.residents.covid.done}/${t.residents.covid.total}) · 직원 독감 ${t.staff.flu.pct}%(${t.staff.flu.done}/${t.staff.flu.total})${miss.length ? ` · 미접종 ${miss.join(', ')}` : ''}`,
          per,
          formula: '3-7-1 예방접종 관리(어르신) + 5-5 내 건강 문진(직원)',
        }
      }

      case 'heal': {
        /* 2026-12-05 — 3-6 욕창발생 관리·처치 기록에서 치유율을 직접 산출한다 */
        const cases = woundCases(s)
        const hs = healSummary(cases)
        if (!hs.total) {
          return {
            done: 1,
            need: 1,
            note: '입소 중 발생한 욕창 기록 0건 — 치유율 산정 대상 없음(발생 시 3-6 욕창발생 관리·처치 기록에 발생일·부위·단계·치유일 기록)',
            formula: '3-6 욕창발생 관리 및 처치 기록',
          }
        }
        return {
          done: hs.total,
          need: hs.total,
          note: `욕창 발생 ${hs.total}건 중 치유 ${hs.healed}건 — 치유율 ${hs.pct}%${hs.avgDays !== null ? ` · 평균 소요 ${hs.avgDays}일` : ''}${hs.ongoing.length ? ` · 치료 중 ${hs.ongoing.map((c) => `${c.name} ${c.site}`).join(', ')}` : ''}`,
          formula: '3-6 욕창발생 관리·처치 → 치유(마감)일 유무로 산출',
        }
      }

      case 'tenure': {
        const old = staff.filter((x) => x.hireDate && x.hireDate <= addDays(today, -730)).length
        const pct = staff.length ? Math.round((old / staff.length) * 100) : 0
        return {
          done: old,
          need: staff.length,
          note: `2년 이상 근속 ${old}/${staff.length}명 (${pct}%) · 공단 전산에서 비율 산정`,
          formula: '5-1 입사일 기준 2년 이상 근속 인원',
        }
      }

      case 'grade': {
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const ev = (s.admissions ?? []).filter((a) => a.rid === r.id && a.kind === '입소').sort((a, b) => a.date.localeCompare(b.date))[0]
          if (!ev) continue
          per[r.id] = gradeRank(r.grade) <= gradeRank(ev.grade)
        }
        const targets = Object.keys(per)
        const kept = targets.filter((id) => per[id]).length
        return {
          done: kept,
          need: Math.max(1, targets.length),
          note: `입소 대비 등급 유지·호전 ${kept}/${targets.length}명`,
          per,
          formula: '1-3 입소 시 등급 vs 현재 등급',
        }
      }

      case 'timekeeping': {
        const m = today.slice(0, 7)
        const done = new Set(
          Object.entries(s.attendance ?? {})
            .filter(([k, v]) => k.split('|')[1]?.startsWith(m) && v.state !== '결근')
            .map(([k]) => k.split('|')[0]),
        )
        const late = Object.values(s.attendance ?? {}).filter((v) => v.state === '지각' && v.memo !== '').length
        return {
          done: done.size,
          need: staff.length,
          note: `이번 달 출퇴근 기록 ${done.size}/${staff.length}명 · 지각 ${late}건`,
          formula: '5-3 출퇴근·방문 시간 기록',
        }
      }

      case 'retrain': {
        const list = rows(s, 'm-8-6-1').filter((r) => val(r, 'state').includes('이수'))
        const done = new Set(list.map((r) => val(r, 'staff')))
        const need = staff.filter((x) => (x.roles ?? []).some((r) => r.includes('요양보호사'))).length
        return {
          done: done.size,
          need: Math.max(1, need),
          note: `요양보호사 보수교육 이수 ${done.size}/${Math.max(1, need)}명`,
          last: list.map((r) => dateOf(r)).sort().at(-1),
          formula: '보수교육 이수 기록',
        }
      }

      case 'trainingPlan': {
        const per: Record<string, boolean> = {}
        for (const r of admitted) {
          const ev = s.therapyEvals?.[r.id]
          const plan = s.plans[r.id]
          const hasFunc = (plan?.items ?? []).some((it) => (it.area ?? '').includes('기능회복'))
          per[r.id] = !!ev || hasFunc
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `기능회복훈련 계획 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미수립 ${miss.join(', ')}` : ''}`,
          per,
          formula: '1-1-5 계획의 기능회복훈련 항목',
        }
      }

      case 'training': {
        const from = addDays(today, -30)
        const therapy = Object.entries(s.therapyRecords).filter(([k]) => (k.split('|')[1] ?? '') >= from).length
        const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i))
        const careTrain = Object.entries(s.care).filter(
          ([k, v]) => days.includes(k.split('|')[1]) && (v.marks.adl === '✓' || v.marks.cogTrain === '✓' || v.texts.program),
        ).length
        return {
          done: therapy + careTrain,
          need: 1,
          note: `최근 30일 치료·훈련 ${therapy}회 · 최근 7일 일상동작·인지훈련 ${careTrain}건`,
          formula: '2-1 기능회복훈련 기록',
        }
      }

      case 'fallCare': {
        const per: Record<string, boolean> = {}
        const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i))
        for (const r of admitted) {
          const a = s.assessments[r.id]?.[0]
          const assessed = !!a && Object.keys(a.fall ?? {}).length > 0
          const careDone = days.some((d) => {
            const day = s.care[`${r.id}|${d}`]
            return !!day && (day.marks.walk === '✓' || day.marks.position === '✓' || !!day.texts.walk)
          })
          const planDone = (s.plans[r.id]?.items ?? []).some((it) => `${it.group} ${it.goal}`.includes('낙상'))
          per[r.id] = assessed && (careDone || planDone)
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `낙상위험 평가+예방활동 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미비 ${miss.join(', ')}` : ''}`,
          per,
          formula: '1-1-4 낙상위험도 + 2-1 이동·체위 + 계획 반영',
        }
      }

      case 'cogCare': {
        const per: Record<string, boolean> = {}
        const from = addDays(today, -7)
        const cogLogs = Object.entries(s.programLogs).filter(([, l]) => l.done)
        for (const r of admitted) {
          const a = s.assessments[r.id]?.[0]
          const assessed = !!a && Object.keys(a.cognition ?? {}).length > 0
          const prog = cogLogs.some(([key, log]) => {
            const date = key.split('|')[1] ?? ''
            return date >= from && (log.participants ?? []).includes(r.id)
          })
          per[r.id] = assessed && prog
        }
        const miss = missingNames(per)
        return {
          done: admitted.length - miss.length,
          need: admitted.length,
          note: `인지 평가+인지프로그램 참여 ${admitted.length - miss.length}/${admitted.length}명${miss.length ? ` · 미비 ${miss.join(', ')}` : ''}`,
          per,
          formula: '1-1-4 인지기능 평가 + 5-2 인지 프로그램 참여',
        }
      }

      default:
        return { done: 0, need: 0, note: '판정 규칙 없음' }
    }
  }

  const cycleDays: Record<EvalPeriod, number> = { day: 1, week: 7, month: 30, quarter: 92, half: 183, year: 365, none: 0 }

  for (const item of items) {
    const raw = judge(item)
    /* 하위 점검(①②③) — 항목마다 따로 확인한다. 모든 항목을 확인(또는 해당 없음)하면
     * 그 지표를 '자체 확인 완료'로 올린다 — 체크하는 즉시 충족률·부족 수에 반영된다. */
    const manual = manualOf(item.no) ?? manualFallback(item)
    const sub = subChecksOf(state, manual)
    /* 킥(감점 방지) — 필수 요소가 하나라도 빠지면 충족으로 올리지 않는다 */
    const ksum = kickSummary(state, today, item.no)
    const kickNote = ksum.reasons.slice(0, 2).join(' · ')
    const withKick = (base: string) => (kickNote ? (base ? `${kickNote} · ${base}` : kickNote) : base)
    if (item.basis === 'field') {
      const saved = state.evalChecks[String(item.no)]
      const checked = (!!saved && saved.verdict === '잘 됨' && saved.date >= addDays(today, -365)) || sub.all
      out[item.no] = {
        no: item.no,
        verdict: '현장 확인',
        count: ksum.blocked,
        done: raw.done,
        need: raw.need,
        note: withKick(saved ? `${raw.note} · 자가 점검 ${saved.date} ${saved.verdict}` : raw.note),
        formula: raw.formula,
        per: raw.per,
        checked,
        last: saved?.date,
        kick: ksum,
      }
      continue
    }
    /* 기한 = 마지막 작성일 + 주기. 한 번도 없으면 기한이 이미 지난 것으로 본다. */
    const due = raw.last && cycleDays[item.period] ? addDays(raw.last, cycleDays[item.period]) : undefined
    let verdict: Verdict
    let count = 0
    if (raw.need <= 0 || raw.done >= raw.need) {
      verdict = '충족'
    } else {
      count = raw.need - raw.done
      if (!raw.last) verdict = '부족'
      else if (due && today > due) verdict = '부족'
      else if (due && daysLeft(due, today) <= 7) verdict = '주의'
      else verdict = '진행 중'
    }
    /* 하위 점검을 모두 확인했으면 — 기록 판정이 부족·주의여도 자체 확인 완료로 올린다 */
    if (sub.all && verdict !== '충족') {
      verdict = '충족'
      count = 0
    }
    /* 킥이 하나라도 '위험·불인정'이면 절대 충족으로 두지 않는다 — 구체 사유와 함께 부족으로 유지 */
    if (ksum.blocked > 0) {
      verdict = '부족'
      count = ksum.blocked
    } else if (ksum.worst === '주의' && verdict === '충족') {
      verdict = '주의'
    }
    out[item.no] = {
      no: item.no,
      verdict,
      count,
      done: raw.done,
      need: raw.need,
      note: withKick(raw.note),
      per: raw.per,
      due,
      last: raw.last,
      formula: raw.formula,
      kick: ksum,
    }
  }
  return out
}

export function summarize(status: Record<number, EvalStatus>, items: EvalPrepItem[] = EVAL_PREP): EvalSummary {
  const all = items
  const list = all.map((i) => status[i.no])
  const count = (v: Verdict) => list.filter((s) => s?.verdict === v).length
  const ok = count('충족')
  const fieldDone = list.filter((s) => s?.verdict === '현장 확인' && s.checked).length
  const done = ok + fieldDone
  const short = count('부족')
  const warn = count('주의')
  const going = count('진행 중')
  const field = count('현장 확인')
  const pointTotal = all.reduce((a, i) => a + i.point, 0)
  const pointDone = all
    .filter((i) => status[i.no]?.verdict === '충족' || (status[i.no]?.verdict === '현장 확인' && status[i.no]?.checked))
    .reduce((a, i) => a + i.point, 0)
  return {
    total: all.length,
    ok,
    fieldDone,
    done,
    short,
    warn,
    going,
    field,
    pct: Math.round((done / all.length) * 100),
    pointDone,
    pointTotal,
  }
}

/** 어르신별 보기에 쓰는 지표(수급자 대상) 목록 */
export const matrixItemsOf = (items: EvalPrepItem[]) => items.filter((i) => i.perResident)
export const MATRIX_ITEMS = matrixItemsOf(EVAL_PREP)

export const residentName = (r: Resident) => r.name || r.id
