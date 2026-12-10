import type { AppState } from './types'
import { shiftHours } from './ai'
import { hoursOfCell } from './worktime'
import { workdaysInMonth } from '../data/holidays'

/* ────────────────────────────────────────────────────────────
 * 월간 인력배치 판정 — 노인요양공동생활가정(정원 9인) 기준
 *  · 요양보호사: 입소자 3명당 1명 (9인 → 3명)
 *  · 간호조무사 1명 · 조리원 1명 · 시설장 1명
 *  · 판정은 '사람 수'가 아니라 **월 근무시간**으로 한다.
 *    「장기요양급여 제공기준 및 급여비용 산정방법 등에 관한 고시」 제49조는
 *    근무인원 1인당 월 기준 근무시간을 (공휴일·토요일 제외 근무가능일수) × 8시간으로
 *    정하고, 인력배치를 그 시간의 합으로 본다. 24시간 격일(퐁당당) 근무는 하루에
 *    한 사람만 서 있어도 인정시간이 17시간이라 사람 수로만 세면 감산으로 잘못 나온다.
 *  · 날짜별로는 '아무도 없는 날(미배치)'만 위험으로 본다 — 요양보호사가 한 명도
 *    서지 않는 날은 실제 감산·급여 정지 사유가 된다.
 * ──────────────────────────────────────────────────────────── */

export type StaffRoleKey = '요양보호사' | '간호조무사' | '조리원' | '시설장'

export interface StaffingRow {
  role: StaffRoleKey
  /** 기준 인원 */
  required: number
  /** 편성 인원(그 달에 하루라도 근무가 있는 사람) */
  assigned: number
  /** 기준 − 편성 (사람 수) */
  diff: number
  /** 기준 시간 = 기준 인원 × 월 기준 근무시간 */
  hoursRequired: number
  /** 편성 시간 = 그 역할 직원들의 공단인정시간 합 */
  hoursAssigned: number
  verdict: '충족' | '가산' | '감산'
  detail: string
}

export interface StaffingResult {
  headcount: number
  rows: StaffingRow[]
  /** 그 달 기준 근무시간(평일−공휴일 × 8) */
  baseHours: number
  /** 요양보호사가 한 명도 없는 날 */
  emptyDays: string[]
  /** 요양보호사가 서긴 했지만 하루 인정시간이 8시간에 못 미치는 날(반차만 있는 날 등) */
  shortDays: { date: string; have: number; need: number }[]
  summary: string
  tone: 'brand' | 'warn' | 'danger'
}

const WORKING = ['○', '●', '◉', '◐', '△']

const ROLE_LABEL: Record<StaffRoleKey, string> = {
  요양보호사: '요양보호사',
  간호조무사: '간호조무사',
  조리원: '조리원',
  시설장: '시설장',
}

export function staffingOf(state: AppState, dates: string[]): StaffingResult {
  const headcount = state.residents.filter((r) => r.status !== '퇴소').length
  const first = dates[0] ?? ''
  const y = Number(first.slice(0, 4)) || new Date().getFullYear()
  const m = Number(first.slice(5, 7)) || new Date().getMonth() + 1
  const baseHours = workdaysInMonth(y, m, dates) * 8
  const needRP = Math.max(1, Math.ceil(headcount / 3))
  const need = (role: StaffRoleKey) => {
    if (role === '요양보호사') return needRP
    if (role === '간호조무사') return headcount > 0 ? 1 : 0
    if (role === '조리원') return headcount > 0 ? 1 : 0
    return headcount > 0 ? 1 : 0
  }

  const staffOf = (role: StaffRoleKey) => state.staff.filter((s) => !s.locked && (s.roles ?? []).includes(role))
  const assignedOf = (role: StaffRoleKey) =>
    staffOf(role).filter((s) => dates.some((d) => WORKING.includes(state.shifts[s.id]?.[d] ?? ''))).length
  /* 5-1에 등록한 근무시간(종사자별 복수)이 있으면 그 인정시간으로 센다 */
  const hoursOf = (role: StaffRoleKey) =>
    staffOf(role).reduce((a, s) => a + dates.reduce((b, d) => b + hoursOfCell(state, s, d), 0), 0)

  /* 날짜별 요양보호사 — 아무도 없는 날(미배치)과 8시간을 못 채운 날만 본다 */
  const shortDays: { date: string; have: number; need: number }[] = []
  const emptyDays: string[] = []
  for (const d of dates) {
    const working = staffOf('요양보호사').filter((s) => WORKING.includes(state.shifts[s.id]?.[d] ?? ''))
    const hours = working.reduce((a, s) => a + hoursOfCell(state, s, d), 0)
    if (!working.length) emptyDays.push(d)
    else if (hours < 8) shortDays.push({ date: d, have: Math.round(hours * 10) / 10, need: 8 })
  }

  const rows: StaffingRow[] = (['요양보호사', '간호조무사', '조리원', '시설장'] as StaffRoleKey[]).map((role) => {
    const required = need(role)
    const assigned = assignedOf(role)
    const hoursRequired = required * baseHours
    const hoursAssigned = hoursOf(role)
    const diff = assigned - required
    let verdict: StaffingRow['verdict'] = required === 0 ? '충족' : hoursAssigned > hoursRequired ? '가산' : hoursAssigned < hoursRequired ? '감산' : '충족'
    let detail =
      role === '요양보호사'
        ? `입소 ${headcount}명 ÷ 3명당 1명 = 기준 ${required}명(${hoursRequired}h) · 편성 ${assigned}명 ${hoursAssigned}h`
        : required === 0
          ? '입소자 없음'
          : `${ROLE_LABEL[role]} ${required}명(${hoursRequired}h) 기준 · 편성 ${assigned}명 ${hoursAssigned}h`
    /* 요양보호사가 한 명도 없는 날은 실제 감산·급여 정지 사유 — 시간과 무관하게 감산 */
    if (role === '요양보호사' && emptyDays.length) {
      verdict = '감산'
      detail = `기준 ${required}명(${hoursRequired}h) · 편성 ${hoursAssigned}h · 요양보호사 미배치 ${emptyDays.length}일`
    }
    return { role, required, assigned, diff, hoursRequired, hoursAssigned, verdict, detail }
  })

  const bad = rows.filter((r) => r.verdict === '감산')
  const extra = rows.filter((r) => r.verdict === '가산')
  const tone: StaffingResult['tone'] = bad.length ? 'danger' : shortDays.length ? 'warn' : 'brand'
  const summary = emptyDays.length
    ? `요양보호사 미배치 ${emptyDays.length}일 — 감산 위험`
    : bad.length
      ? `${bad.map((b) => `${b.role} ${b.hoursAssigned}h(${b.hoursRequired}h 기준)`).join(' · ')} — 시간 부족`
      : extra.length
        ? `${extra.map((e) => `${e.role} +${Math.max(0, e.hoursAssigned - e.hoursRequired)}h`).join(' · ')} — 가산(초과배치)`
        : '기준 충족'

  return { headcount, rows, baseHours, emptyDays, shortDays, summary, tone }
}

/** 5-2·5-4가 같이 쓰는 한 줄 요약 */
export function staffingLine(r: StaffingResult): string {
  return r.rows
    .map((x) => `${x.role} ${x.assigned}/${x.required}명 ${x.hoursAssigned}h${x.verdict === '감산' ? '(−)' : x.verdict === '가산' ? '(+)' : ''}`)
    .join(' · ')
}

/** 월 공단인정시간 합계 — 5-2 월 기준(공휴일 제외) 확인용 */
export function monthHours(state: AppState, dates: string[]): number {
  let h = 0
  for (const d of dates) for (const s of state.staff) h += shiftHours(state.shifts[s.id]?.[d] ?? '―')
  return h
}
