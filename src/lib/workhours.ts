import type { ShiftSymbol, Staff, WorkTime } from './types'

/* ────────────────────────────────────────────────────────────
 * 5-2 근무일정표 · 5-4 출퇴근이 함께 쓰는 근무시간 기준
 *  2026-12-01 사용자 확정값
 *   · 주간 근무자  09:00~18:00 · 휴게 1시간 → 공단인정 8시간
 *   · 조리원       07:00~16:00 · 휴게 1시간 → 공단인정 8시간
 *   · 퐁당당       09:00~익일 09:00(24시간 체류) · 휴게 7시간
 *                  (주간 휴게 6시간 + 야간 휴게 1시간) → 공단인정 17시간
 *                  = 주간 10시간 + 야간 7시간
 * ──────────────────────────────────────────────────────────── */

export interface ShiftMeta {
  label: string
  /** 달력 칸에서 쓰는 한 글자 표기 */
  short: string
  /** 공단인정 근무시간 */
  hours: number
  /** 공단 기준 주간 근무시간(야간 22:00~06:00 제외) */
  day: number
  night: number
  time: string
  /** 계획 근무 출근·퇴근 시각 */
  start: string
  end: string
  /** 퇴근이 다음 날인 근무(◉ 24시간 근무 등) */
  overnight: boolean
  /** 휴게시간(시간 단위) */
  breakHours: number
  /** 휴게시간 표기 */
  breakText: string
}

/** 기호별 기본 기준 — 조리원의 주간(○)만 직책에 따라 아래 COOK_META로 바뀐다 */
export const BASE_SHIFT_META: Record<ShiftSymbol, ShiftMeta> = {
  '○': {
    label: '주간',
    short: '주',
    hours: 8,
    day: 8,
    night: 0,
    time: '09:00~18:00',
    start: '09:00',
    end: '18:00',
    overnight: false,
    breakHours: 1,
    breakText: '1h',
  },
  '●': {
    label: '야간',
    short: '야',
    hours: 16,
    day: 8,
    night: 8,
    time: '17:00~09:00',
    start: '17:00',
    end: '09:00',
    overnight: true,
    breakHours: 0,
    breakText: '—',
  },
  '◉': {
    label: '24시간 근무',
    short: '당',
    hours: 17,
    day: 10,
    night: 7,
    time: '09:00~익일 09:00',
    start: '09:00',
    end: '09:00',
    overnight: true,
    breakHours: 7,
    breakText: '7h(주간 6h·야간 1h)',
  },
  '◐': {
    label: '전일야간',
    short: '전',
    hours: 8,
    day: 0,
    night: 8,
    time: '21:00~06:00',
    start: '21:00',
    end: '06:00',
    overnight: true,
    breakHours: 0,
    breakText: '—',
  },
  '△': {
    label: '반차',
    short: '반',
    hours: 4,
    day: 4,
    night: 0,
    time: '09:00~13:00',
    start: '09:00',
    end: '13:00',
    overnight: false,
    breakHours: 0,
    breakText: '—',
  },
  'Ⅹ': { label: '휴가', short: '휴', hours: 0, day: 0, night: 0, time: '―', start: '', end: '', overnight: false, breakHours: 0, breakText: '—' },
  '―': { label: '휴무', short: '−', hours: 0, day: 0, night: 0, time: '―', start: '', end: '', overnight: false, breakHours: 0, breakText: '—' },
}

/** 조리원의 주간(○) — 07:00~16:00, 휴게 1시간, 인정 8시간 */
export const COOK_META: ShiftMeta = {
  label: '주간(조리원)',
  short: '주',
  hours: 8,
  day: 8,
  night: 0,
  time: '07:00~16:00',
  start: '07:00',
  end: '16:00',
  overnight: false,
  breakHours: 1,
  breakText: '1h',
}

/** 직책에 조리원이 있는가 */
export const isCook = (s?: Pick<Staff, 'roles'> | null) => !!s?.roles?.includes('조리원')

/* ── 종사자별 근무시간(5-1) — 시간 계산은 여기 한 곳에 둔다 ─────────
 *  · 5-1 근무형태·근무시간 카드·5-2 근무일정표·5-3 출퇴근이 같은 식을 쓴다
 *    (worktime.ts 가 이 함수들을 그대로 가져다 쓴다 — 계산이 갈라지지 않게).
 *  · 공단인정 = 체류 − 휴게. 야간(22:00~06:00) 몫은 휴게 중 1시간을 야간 휴게로 본다.
 *      ◉ 09:00~익일 09:00 · 휴게 7h → 17h = 주간 10h + 야간 7h
 * ──────────────────────────────────────────────────────────── */
const toMinutes = (t: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? '').trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
}

/** 체류시간(분) — 익일이거나 종료가 시작보다 이르면 다음 날로 본다 */
export function spanMinutes(w: Pick<WorkTime, 'start' | 'end' | 'overnight'>): number {
  const s = toMinutes(w.start)
  const e = toMinutes(w.end)
  if (Number.isNaN(s) || Number.isNaN(e)) return 0
  let d = e - s
  if (d < 0) d += 1440
  else if (d === 0 && w.overnight) d = 1440
  return d
}

const overlapMin = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

function nightMinutes(startMin: number, span: number): number {
  if (!span || Number.isNaN(startMin)) return 0
  let n = 0
  for (let k = -1; k <= 2; k++) n += overlapMin(startMin, startMin + span, k * 1440 + 22 * 60, k * 1440 + 30 * 60)
  return n
}

export interface WorkHours {
  total: number
  day: number
  night: number
  span: number
  overnight: boolean
}

/** 근무시간 하나의 공단인정시간 */
export function hoursOfWorkTime(w: WorkTime): WorkHours {
  const span = spanMinutes(w)
  const brk = Math.max(0, Number(w.breakHours) || 0) * 60
  const totalMin = Math.max(0, span - brk)
  const nightRaw = nightMinutes(toMinutes(w.start), span)
  const nightBreak = nightRaw > 0 ? Math.min(brk, 60) : 0
  const night = Math.max(0, nightRaw - nightBreak) / 60
  return {
    total: Math.round((totalMin / 60) * 10) / 10,
    day: Math.round((totalMin / 60 - night) * 10) / 10,
    night: Math.round(night * 10) / 10,
    span: Math.round((span / 60) * 10) / 10,
    overnight: !!w.overnight || span > 1440,
  }
}

/** '09:00~18:00' · '09:00~익일 09:00' */
export function fmtWorkTime(w: Pick<WorkTime, 'start' | 'end' | 'overnight'>): string {
  const over = w.overnight || toMinutes(w.end) < toMinutes(w.start)
  return `${w.start}~${over ? '익일 ' : ''}${w.end}`
}

/** 근무시간 → 근무일정표·출퇴근이 쓰는 기준(ShiftMeta) */
export function workTimeMeta(w: WorkTime): ShiftMeta {
  const h = hoursOfWorkTime(w)
  return {
    label: w.type || BASE_SHIFT_META[w.symbol]?.label || '근무',
    short: (w.type || '근').slice(0, 1),
    hours: h.total,
    day: h.day,
    night: h.night,
    time: fmtWorkTime(w),
    start: w.start,
    end: w.end,
    overnight: h.overnight,
    breakHours: w.breakHours,
    breakText: w.breakHours ? `${w.breakHours}h` : '—',
  }
}

/** 직원별 기호 기준 — 5-1에 등록한 근무시간이 있으면 그것을, 없으면 기본 기준을 쓴다 */
export function shiftMetaOf(staff: (Pick<Staff, 'roles'> & { workTimes?: WorkTime[] }) | undefined | null, sym: ShiftSymbol): ShiftMeta {
  const own = staff?.workTimes?.find((w) => w.symbol === sym)
  if (own) return workTimeMeta(own)
  if (sym === '○' && isCook(staff)) return COOK_META
  return BASE_SHIFT_META[sym]
}

/** 기호별 공단인정시간 — 여러 화면의 합계 계산용 */
export const SHIFT_HOURS: Record<ShiftSymbol, number> = {
  '○': BASE_SHIFT_META['○'].hours,
  '●': BASE_SHIFT_META['●'].hours,
  '◉': BASE_SHIFT_META['◉'].hours,
  '◐': BASE_SHIFT_META['◐'].hours,
  '△': BASE_SHIFT_META['△'].hours,
  'Ⅹ': 0,
  '―': 0,
}

/** 근무형태 안내 문구 — 5-2 범례·인쇄본·5-4 안내줄이 같은 문장을 쓴다 */
export const SHIFT_LEGEND_TEXT =
  '○ 주간(09:00~18:00, 휴게 1h, 인정 8h) · ● 야간(17:00~09:00, 16h) · ◉ 24시간 근무(09:00~익일 09:00, 휴게 7h=주간 6h+야간 1h, 인정 17h) · ◐ 전일야간(21:00~06:00, 8h) · △ 반차(4h) · Ⅹ 휴가 · ― 휴무'

/** 조리원·퐁당당처럼 기본과 다른 기준을 쓰는 직원 안내 */
export const STAFF_HOURS_TEXT = '조리원 주간은 07:00~16:00(휴게 1h, 인정 8h) · 퐁당당(◉)은 24시간 체류 중 휴게 7h(주간 6h·야간 1h)를 뺀 17h 인정'

export interface PlanHours {
  in: string
  out: string
  /** 공단인정 근무시간 */
  hours: number
  /** 휴게시간 */
  breakHours: number
  /** 야간(22:00~06:00) 시간 포함 여부 */
  night: boolean
  overnight: boolean
  time: string
  breakText: string
}

/** 5-4 계획 근무 — 직원·기호로 시각·인정시간·휴게를 함께 돌려준다 */
export function planOfStaff(staff: Pick<Staff, 'roles'> | undefined | null, sym: ShiftSymbol): PlanHours | null {
  const m = shiftMetaOf(staff, sym)
  if (!m.hours) return null
  return {
    in: m.start,
    out: m.end,
    hours: m.hours,
    breakHours: m.breakHours,
    night: m.night > 0,
    overnight: m.overnight,
    time: m.time,
    breakText: m.breakText,
  }
}
