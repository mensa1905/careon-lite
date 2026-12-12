import type { AppState } from './types'
import { addDays, startOfWeek } from './date'

/* ────────────────────────────────────────────────────────────
 * 자동 연계 — 간호(3-1·3-2·3-4·3-9)에서 기록한 값을 요양보호사 일지(2-1)가
 * 같은 날짜·어르신 기준으로 그대로 읽어 온다. 손으로 두 번 적지 않게 한다.
 *
 *  3-1 간호기록지(주간 셀)  → 혈압·맥박·체온·호흡·체중·당뇨·욕창·배설·특이사항
 *  3-4 활력징후(일일 vitals) → 시각별 혈압·체온 (2-1 [혈압/체온] 칸)
 *  3-9 투약관리              → 그날 처방·투약 체크 수 (2-1 건강·간호 특이사항)
 * ──────────────────────────────────────────────────────────── */

export interface MedLink {
  id: string
  drug: string
  dose: string
  route: string
  times: string[]
  checked: string[]
}

export interface DayLink {
  date: string
  /** 3-1 주간 기록지 셀에서 온 값 */
  bp: string
  pulse: string
  temp: string
  breath: string
  weight: string
  sugar: string
  /** 3-4 일일 활력징후에서 온 값(시각별) — 있으면 우선 */
  vitals: { time: string; bp: string; temp: string; pulse: string; breath: string; sugar: string; weight: string }[]
  /** 건강·간호 관련 표시(욕창·배설·관·투약 등) */
  conditions: string[]
  /** 간호 특이사항(주간 특이사항 + 일일 상세) */
  special: string
  pain: string
  /** 그날 투약 처방·체크 */
  meds: MedLink[]
  /** 어느 화면에서 왔는지 (배지 표시용) */
  from: string[]
  /** 연계할 값이 하나라도 있는가 */
  any: boolean
}

const clean = (v?: string) => (v ?? '').trim()

export function nurseCell(state: AppState, rid: string, date: string, key: string) {
  const ws = startOfWeek(date)
  return clean(state.nurseWeek?.[`${rid}|${ws}`]?.cells?.[date]?.[key])
}

export function nurseWeekSpecial(state: AppState, rid: string, date: string) {
  const ws = startOfWeek(date)
  return clean(state.nurseWeek?.[`${rid}|${ws}`]?.special)
}

/** 그날 그 어르신의 3-1 간호기록 값(활력·체중·투약·특이) — 2-1 표 안에서 그대로 읽어 보여 준다 */
export function dayLink(state: AppState, rid: string, date: string): DayLink {
  const ws = startOfWeek(date)
  const week = state.nurseWeek?.[`${rid}|${ws}`]
  const cell = (k: string) => clean(week?.cells?.[date]?.[k])
  const day = state.nurse?.[`${rid}|${date}`]

  const vitals = (day?.vitals ?? [])
    .filter((v) => clean(v.bp) || clean(v.temp) || clean(v.pulse) || clean(v.breath) || clean(v.sugar) || clean(v.weight))
    .map((v) => ({ time: clean(v.time), bp: clean(v.bp), temp: clean(v.temp), pulse: clean(v.pulse), breath: clean(v.breath), sugar: clean(v.sugar), weight: clean(v.weight) }))

  const lastVital = vitals[vitals.length - 1]
  const sugar = [cell('sugarPre') ? `식전 ${cell('sugarPre')}` : '', cell('sugarPost') ? `식후 ${cell('sugarPost')}` : '']
    .filter(Boolean)
    .join(' / ')

  const conditions: string[] = []
  if (cell('pressure') === '유') conditions.push(`욕창 유${cell('woundSite') ? `(${cell('woundSite')})` : ''}`)
  if (cell('position') === '변경 확인') conditions.push('체위변경 확인')
  if (cell('antiTool')) conditions.push(`욕창방지 ${cell('antiTool')}`)
  if (cell('foleyUse') === '유') conditions.push(`유치도뇨관${cell('foleyCare') ? ` ${cell('foleyCare')}` : ''}`)
  if (cell('suction')) conditions.push(`흡인 ${cell('suction')}회`)
  if (cell('bowel') && cell('bowel') !== '양호') conditions.push(`배변 ${cell('bowel')}`)
  ;(day?.health ?? []).forEach((h) => {
    const v = clean(h)
    if (v && !conditions.includes(v)) conditions.push(v)
  })

  const special = [clean(day?.detail), clean(day?.special), nurseWeekSpecial(state, rid, date)].filter(Boolean).join(' / ')

  const meds: MedLink[] = (state.meds ?? [])
    .filter((m) => m.rid === rid && (!m.from || m.from <= date) && (!m.to || m.to >= date))
    .map((m) => ({
      id: m.id,
      drug: m.drug,
      dose: m.dose,
      route: m.route,
      times: m.times ?? [],
      checked: state.medChecks?.[`${m.id}|${date}`] ?? [],
    }))

  /* 3-1 기록지에 적은 값이 우선, 비어 있으면 3-4 활력징후의 마지막 측정값 */
  const bp = cell('bp') || lastVital?.bp || ''
  const temp = cell('temp') || lastVital?.temp || ''
  const pulse = cell('pulse') || lastVital?.pulse || ''
  const breath = cell('breath') || lastVital?.breath || ''
  const weight = cell('weight') || lastVital?.weight || ''
  const from: string[] = []
  if (cell('bp') || cell('temp') || cell('pulse') || cell('breath') || cell('weight') || sugar || conditions.length) from.push('3-1')
  if (vitals.length) from.push('3-4')
  if (meds.length) from.push('3-9')

  return {
    date,
    bp,
    pulse,
    temp,
    breath,
    weight,
    sugar,
    vitals,
    conditions,
    special,
    pain: clean(day?.pain) || cell('pain'),
    meds,
    from,
    any: !!(bp || temp || pulse || breath || weight || sugar || conditions.length || special || meds.length),
  }
}

/** 투약 요약 — '아침약 08:00 ✓ / 저녁약 20:00' */
export function medText(link?: DayLink) {
  if (!link?.meds?.length) return ''
  return link.meds
    .map((m) => {
      const done = m.checked.length
      return `${m.drug} ${m.times.join('·')}${done ? ` (${done}/${m.times.length} 투약)` : ''}`
    })
    .join(' / ')
}

/** 주간(월~일) 연계 요약 */
export function weekLinks(state: AppState, rid: string, weekStart: string): DayLink[] {
  return Array.from({ length: 7 }, (_, i) => dayLink(state, rid, addDays(weekStart, i)))
}
