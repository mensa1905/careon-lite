import type { AppState, MedGroupKey, MedMonthSheet, MedPlanSheet, MedRxRow, MedStop } from './types'
import { addDays, daysInMonth, isoOf, todayISO } from './date'

/* ────────────────────────────────────────────────────────────
 * 3-2 투약기록 — 처방과별 잔여 개수 자동 차감
 *
 *  · 실제 종이 양식처럼 시간대(아침·점심·저녁·취침·필요시)마다 처방과 줄을 여러 개 둔다.
 *  · 처방과 줄마다 시작일과 시작 잔여 개수를 적으면 1일 1개씩 자동 차감된다.
 *      예) 1일 신경과 41개 → 1일 40 → 2일 39 → 3일 38 … 0에서 멈춤
 *  · 2026-12-10 사용자 지시 — 시작일 당일에도 그날 투약한 1개를 빼고 보여 준다
 *    (40개를 타 왔으면 시작일 잔여는 39개, 40일째에 0). 손으로 적은 칸은 그 숫자 그대로.
 *  · 10일에 새로 탄 감염내과 6개는 그날부터 5, 4 … 로 따로 줄어든다.
 *  · 병원입원 등 중지 기간에는 차감하지 않고 칸을 비우며 사유를 표시한다.
 *  · 그날 칸에 숫자를 직접 적으면 그날부터 다시 그 숫자에서 차감한다(재개).
 *  · 2026-12-10 사용자 지시 — 투약시간은 자동으로 채우지 않는다(프리셋 제거).
 *    칸에 직접 적은 시각만 그날의 값으로 남는다.
 *  · 제공자는 그 칸을 누르면 지금 로그인한 직원으로 채워진다.
 * ──────────────────────────────────────────────────────────── */

export const MED_GROUPS: { key: MedGroupKey; label: string; timings: ('전' | '후' | '')[]; hint: string }[] = [
  { key: 'am', label: '아침 식사', timings: ['전', '후'], hint: '전/후 × 4줄까지' },
  { key: 'pm', label: '점심 식사', timings: ['전', '후'], hint: '전/후 × 2~4줄' },
  { key: 'ev', label: '저녁 식사', timings: ['전', '후'], hint: '전/후 × 4줄까지' },
  { key: 'bed', label: '취침 시', timings: ['전'], hint: '전 × 2줄까지' },
  { key: 'prn', label: '필요 시', timings: [''], hint: '아침 식전 등 추가 처방' },
]

/** 예전 저장본(slots)을 처방과 줄로 읽기 위한 매핑 */
const LEGACY: Record<string, { group: MedGroupKey; timing: '전' | '후' | '' }> = {
  amPre: { group: 'am', timing: '전' },
  amPost: { group: 'am', timing: '후' },
  pmPre: { group: 'pm', timing: '전' },
  pmPost: { group: 'pm', timing: '후' },
  evPre: { group: 'ev', timing: '전' },
  evPost: { group: 'ev', timing: '후' },
  bed: { group: 'bed', timing: '전' },
  prn: { group: 'prn', timing: '' },
}

export const EMPTY_PLAN: MedPlanSheet = { rows: [], stops: [], memo: '' }

/* ── 2026-12-10 사용자 지시 — 투약시간 «자동 설정(프리셋)»은 없앴다.
 *  시간대마다 실제 투약 시각이 달라 자동으로 채운 시각이 맞지 않았기 때문이다.
 *  표의 투약시간 칸(직접 적은 값)만 남고, 예전 저장본의 timePresets 는 읽지 않는다. */
export type MedTimePreset = { pre: string; post: string }

/** 그 시간대에 실제로 있는 전/후 구분(줄이 없으면 [''], 취침은 '전', 필요시는 '') */
export function groupTimings(rows: MedRxRow[], group: MedGroupKey): ('전' | '후' | '')[] {
  const list = rows.filter((r) => r.group === group).map((r) => r.timing)
  const uniq: ('전' | '후' | '')[] = []
  list.forEach((t) => {
    if (!uniq.includes(t)) uniq.push(t)
  })
  if (!uniq.length) return [group === 'prn' ? '' : group === 'bed' ? '전' : '']
  return uniq
}

export function medPlanOf(state: AppState, rid: string): MedPlanSheet {
  return state.medPlans?.[rid] ?? EMPTY_PLAN
}

export function monthKeyOf(rid: string, ym: string) {
  return `${rid}|${ym}`
}

export function medMonthOf(state: AppState, rid: string, ym: string): MedMonthSheet {
  return state.medMonths?.[monthKeyOf(rid, ym)] ?? { days: {}, note: '' }
}

export const dayKey = (day: number) => String(day).padStart(2, '0')

let seq = 0
export function newRowId() {
  seq += 1
  return `rx-${Date.now().toString(36)}-${seq}`
}

/** 새 처방과 줄 — 그 달 1일부터 시작(화면에서 고칠 수 있다) */
export function newRow(group: MedGroupKey, ym: string, timing?: '전' | '후' | ''): MedRxRow {
  return {
    id: newRowId(),
    group,
    timing: timing ?? MED_GROUPS.find((g) => g.key === group)?.timings[0] ?? '',
    dept: '',
    startDate: `${ym}-01`,
    startCount: 0,
  }
}

/** 그 수급자의 처방과 줄 — 없으면 예전 slots 를 매일 같은 개수(fixed)로 읽는다 */
export function rowsOf(plan: MedPlanSheet, ym: string): MedRxRow[] {
  if (plan.rows?.length) return plan.rows
  const out: MedRxRow[] = []
  Object.entries(plan.slots ?? {}).forEach(([key, v]) => {
    const m = LEGACY[key]
    const count = Number((v?.count ?? '').trim())
    if (!m || !Number.isFinite(count) || count <= 0) return
    out.push({
      id: `legacy-${key}`,
      group: m.group,
      timing: m.timing,
      dept: v.dept ?? '',
      startDate: `${ym}-01`,
      startCount: count,
      fixed: true,
    })
  })
  return out
}

export const rowsInGroup = (rows: MedRxRow[], group: MedGroupKey) => rows.filter((r) => r.group === group)

/** 그날이 중지 기간(병원입원 등)에 들어가는가 */
export function stopOn(plan: MedPlanSheet, date: string): MedStop | undefined {
  return (plan.stops ?? []).find((s) => s.from <= date && (!s.to || date <= s.to))
}

function stopDaysIn(plan: MedPlanSheet, from: string, to: string): number {
  let n = 0
  let d = from
  while (d <= to) {
    if (stopOn(plan, d)) n += 1
    d = addDays(d, 1)
  }
  return n
}

/**
 * 그날 그 처방과의 남은 개수.
 *  · 시작일 전: null(빈칸) · 중지일: null(사유 배지) · 0에서 멈춤
 */
export function countOn(row: MedRxRow, plan: MedPlanSheet, date: string, manualAnchors?: Record<string, number>): number | null {
  if (!row.startDate || date < row.startDate) return null
  if (row.fixed) return Math.max(0, row.startCount)
  const all = { ...(row.anchors ?? {}), ...(manualAnchors ?? {}) }
  const manual = all[date]
  const stop = stopOn(plan, date)
  if (stop && manual === undefined) return null
  const anchors: { date: string; count: number }[] = [{ date: row.startDate, count: row.startCount }]
  Object.entries(all).forEach(([d, c]) => anchors.push({ date: d, count: c }))
  anchors.sort((a, b) => a.date.localeCompare(b.date))
  const anchor = anchors.filter((a) => a.date <= date).at(-1)
  if (!anchor) return null
  let n = Math.max(0, anchor.count)
  /* 시작일 기준으로 세는 칸이면 시작일 당일에도 1개 차감한다 —
   * 40개를 타 와서 그날 이미 1개를 투약했으므로 시작일 잔여는 39개다.
   * 손으로 적은 칸(anchor)은 적은 숫자 그대로 두고 다음 날부터 차감한다. */
  const fromStart = anchor.date === row.startDate && anchor.count === row.startCount && manual === undefined
  if (fromStart && !stopOn(plan, anchor.date)) n = Math.max(0, n - 1)
  let d = addDays(anchor.date, 1)
  while (d <= date) {
    if (!stopOn(plan, d)) n = Math.max(0, n - 1)
    d = addDays(d, 1)
  }
  return n
}

export interface DayCell {
  date: string
  /** 처방과 줄 id → 그날 남은 개수(빈칸·중지면 null) */
  counts: Record<string, number | null>
  /** 시간대 키 → 그날 직접 적은 투약시간 */
  times: Record<string, string>
  /** `${시간대}|${전/후}` → 그날 실제로 볼 투약시간(직접 적은 값만) */
  partTimes: Record<string, string>
  /** `${시간대}|{전/후}` → 직접 적었는가 */
  manualTimes: Record<string, boolean>
  /** 시간대 키 → 제공자 직원 id */
  bys: Record<string, string>
  /** 그날 중지 사유 */
  stop?: string
}

export interface MonthData {
  plan: MedPlanSheet
  rows: MedRxRow[]
  month: MedMonthSheet
  days: DayCell[]
  /** 이번 달 총 투약(개) — 적힌 개수의 합 */
  total: number
  /** 오늘 남은 약 합계 */
  remain: number
  /** 오늘 0개이거나 3개 이하로 임박한 처방과 수 */
  near: number
  /** 이번 달 중지 일수 */
  stopDays: number
  /** 오늘 제공자·시간이 적힌 시간대 수 */
  checkedGroups: number
}

/** 한 달치 계산 — 표·요약·인쇄가 같은 값을 쓴다 */
export function monthData(state: AppState, rid: string, ym: string, today: string): MonthData {
  const plan = medPlanOf(state, rid)
  const month = medMonthOf(state, rid, ym)
  const rows = rowsOf(plan, ym)
  const y = Number(ym.slice(0, 4))
  const m = Number(ym.slice(5, 7))
  const last = daysInMonth(y, m)
  const days: DayCell[] = []
  let total = 0
  for (let n = 1; n <= last; n++) {
    const date = isoOf(y, m, n)
    const day = month.days?.[dayKey(n)] ?? {}
    const counts: Record<string, number | null> = {}
    rows.forEach((r) => {
      /* 그 달에 손으로 적은 칸은 모두 '그날부터의 새 기준'으로 넘긴다 */
      const manualMap: Record<string, number> = {}
      Object.entries(month.days ?? {}).forEach(([dd, vals]) => {
        const v = vals?.[r.id]?.c
        if (v !== undefined && v !== '') manualMap[`${ym}-${dd}`] = Number(v)
      })
      const manual = day[r.id]?.c
      const c = manual !== undefined && manual !== '' ? Number(manual) : countOn(r, plan, date, manualMap)
      counts[r.id] = c === null || !Number.isFinite(c) ? null : Math.max(0, c)
      if (counts[r.id] !== null) total += counts[r.id] as number
    })
    const times: Record<string, string> = {}
    const bys: Record<string, string> = {}
    const partTimes: Record<string, string> = {}
    const manualTimes: Record<string, boolean> = {}
    MED_GROUPS.forEach((g) => {
      times[g.key] = day[`t:${g.key}`]?.t ?? ''
      bys[g.key] = day[`by:${g.key}`]?.by ?? ''
      groupTimings(rows, g.key).forEach((t) => {
        /* 2026-12-10 사용자 지시 — 프리셋으로 자동으로 채우지 않는다. 직접 적은 시각만 남긴다. */
        const manual = day[`t:${g.key}:${t}`]?.t ?? ''
        if (manual) partTimes[`${g.key}|${t}`] = manual
        manualTimes[`${g.key}|${t}`] = !!manual
      })
    })
    const stop = stopOn(plan, date)?.reason
    days.push({ date, counts, times, partTimes, manualTimes, bys, stop })
  }
  const todayDay = days.find((d) => d.date === today)
  const remain = todayDay ? rows.reduce((a, r) => a + (todayDay.counts[r.id] ?? 0), 0) : 0
  const near = todayDay
    ? rows.filter((r) => {
        const c = todayDay.counts[r.id]
        return c !== null && c !== undefined && c <= 3 && r.startDate <= today
      }).length
    : 0
  const checkedGroups = todayDay
    ? MED_GROUPS.filter((g) => rowsInGroup(rows, g.key).some((r) => (todayDay.counts[r.id] ?? null) !== null) && (todayDay.bys[g.key] || todayDay.times[g.key])).length
    : 0
  return {
    plan,
    rows,
    month,
    days,
    total,
    remain,
    near,
    stopDays: stopDaysIn(plan, `${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`),
    checkedGroups,
  }
}

/** 오늘 자동 차감이 켜져 있는가(예전 호환) */
export function autoOnToday(plan: MedPlanSheet, today: string): boolean {
  if (plan.autoOff) return false
  if (plan.autoStopFrom && today >= plan.autoStopFrom) return false
  return true
}

export function fmtCount(c: number | null): string {
  return c === null ? '' : String(c)
}

/**
 * 2-8 하루 마감 · 홈이 쓰는 「그날 투약 현황」 — 3-2 투약기록(처방과 줄)에서 그대로 센다.
 *  · 그날 남은 개수가 0보다 큰 처방과(시간대)가 제공 대상이다.
 *  · 그 시간대에 투약시간이나 제공자가 적혀 있으면 제공으로 본다.
 *  · 3-2에 적은 처방이 없으면(예전 저장본) null — 부르는 쪽이 예전 meds·medChecks 로 대신 센다.
 */
export function medDoseOf(state: AppState, rid: string, date: string): { total: number; checked: number } | null {
  const ym = date.slice(0, 7)
  const plan = medPlanOf(state, rid)
  const rows = rowsOf(plan, ym)
  if (!rows.length) return null
  const day = monthData(state, rid, ym, date).days.find((d) => d.date === date)
  if (!day) return null
  let total = 0
  let checked = 0
  MED_GROUPS.forEach((g) => {
    const has = rowsInGroup(rows, g.key).some((r) => {
      const c = day.counts[r.id]
      return c !== null && c !== undefined && c > 0
    })
    if (!has) return
    total += 1
    if ((day.times[g.key] ?? '').trim() || (day.bys[g.key] ?? '').trim()) checked += 1
  })
  return { total, checked }
}

/* ── 시간대별 제공 기준 시각 ──
 *   홈·하루 마감이 '아직 오지 않은 투약 시간대'를 누락으로 세지 않게 쓴다.
 *   필요 시(prn) 처방은 하루가 다 지나야 센다. */
export const MED_GROUP_DUE: Record<MedGroupKey, string> = {
  am: '09:00',
  pm: '13:00',
  ev: '19:00',
  bed: '22:00',
  prn: '23:59',
}

/**
 * 그날 투약 현황 — 전체 시간대와 '지금 시각까지 제공해야 하는 시간대'를 나눠 센다.
 *   total/checked      : 그날 처방된 전체 시간대
 *   dueTotal/dueChecked: 기준 시각이 지난 시간대(지금 누락으로 볼 수 있는 것)
 *   next               : 아직 오지 않은 다음 시간대
 */
export function medDoseDue(
  state: AppState,
  rid: string,
  date: string,
  nowHM: string,
): { total: number; checked: number; dueTotal: number; dueChecked: number; next: { label: string; at: string } | null } | null {
  const ym = date.slice(0, 7)
  const plan = medPlanOf(state, rid)
  const rows = rowsOf(plan, ym)
  if (!rows.length) return null
  const day = monthData(state, rid, ym, date).days.find((d) => d.date === date)
  if (!day) return null
  let total = 0
  let checked = 0
  let dueTotal = 0
  let dueChecked = 0
  let next: { label: string; at: string } | null = null
  MED_GROUPS.forEach((g) => {
    const has = rowsInGroup(rows, g.key).some((r) => {
      const c = day.counts[r.id]
      return c !== null && c !== undefined && c > 0
    })
    if (!has) return
    const done = !!(day.times[g.key] ?? '').trim() || !!(day.bys[g.key] ?? '').trim()
    total += 1
    if (done) checked += 1
    const at = MED_GROUP_DUE[g.key]
    if (nowHM >= at) {
      dueTotal += 1
      if (done) dueChecked += 1
    } else if (!next) {
      next = { label: g.label, at }
    }
  })
  return { total, checked, dueTotal, dueChecked, next }
}

export const todayOf = () => todayISO()
