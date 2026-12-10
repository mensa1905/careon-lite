import type { AppState, ShiftSymbol, Staff, WorkTime } from './types'
import { BASE_SHIFT_META, COOK_META, fmtWorkTime, hoursOfWorkTime, isCook, spanMinutes, workTimeMeta, type ShiftMeta } from './workhours'
import { absWeek, pongPhase } from './shiftPattern'
import { isHoliday } from '../data/holidays'

/* ────────────────────────────────────────────────────────────
 * 5-1 직원정보관리 ↔ 5-2 근무일정표 — 종사자별 근무형태·근무시간
 *
 *  · 한 사람이 여러 개의 근무형태·근무시간을 가질 수 있다.
 *      예) 이인숙 — 주간 09:00~18:00(휴게 1h) + 토요일 주간 08:30~17:30
 *          조수경 — 퐁당당 09:00~익일 09:00(휴게 7h)
 *  · 5-1에서 저장하면 5-2가 그 목록을 그대로 불러와 날짜 칸마다 고른다.
 *  · workTimes 가 없는 예전 저장본은 workType·직책으로 기본값을 '계산해서' 쓴다 —
 *    저장본을 함부로 고쳐 쓰지 않는다(하위 호환).
 *  · 공단인정시간 = 체류시간 − 휴게시간. 야간(22:00~06:00) 몫은 휴게 중 1시간을
 *    야간 휴게로 보고 뺀다(◉ 24시간: 24h − 7h = 17h = 주간 10h + 야간 7h).
 * ──────────────────────────────────────────────────────────── */

/** 근무형태 이름 — 기관에서 쓰는 이름을 그대로 고를 수 있게 둔다 */
export const WORK_TYPES = ['주간', '퐁당당', '오후', '야간', '교대', '격일', '시간제']

/** 근무일정표 기호(공단 표기) — 5-1에서 근무시간마다 하나 고른다 */
export const WORK_SYMBOLS: ShiftSymbol[] = ['○', '●', '◉', '◐', '△']

export const WORK_SYMBOL_LABEL: Record<string, string> = {
  '○': '주간',
  '●': '야간',
  '◉': '24시간',
  '◐': '전일야간',
  '△': '반차',
  'Ⅹ': '휴가',
  '―': '휴무',
}

/** 5-1 저장값이 없을 때 근무형태·직책으로 만드는 기본 근무시간(저장하지 않는다) */
export function defaultWorkTimes(workType: string, staff?: Pick<Staff, 'roles'> | null): WorkTime[] {
  const t = workType || '주간'
  if (t === '퐁당당' || t === '격일') {
    return [{ id: 'wt-◉', type: t, start: '09:00', end: '09:00', overnight: true, breakHours: 7, symbol: '◉', memo: '24시간 체류 · 휴게 7시간(주간 6h·야간 1h)' }]
  }
  if (t === '야간') {
    return [{ id: 'wt-●', type: t, start: '17:00', end: '09:00', overnight: true, breakHours: 0, symbol: '●' }]
  }
  if (t === '교대') {
    return [
      { id: 'wt-○', type: '교대(주간)', start: '09:00', end: '18:00', overnight: false, breakHours: 1, symbol: '○' },
      { id: 'wt-●', type: '교대(야간)', start: '17:00', end: '09:00', overnight: true, breakHours: 0, symbol: '●' },
    ]
  }
  if (t === '오후') {
    return [{ id: 'wt-○', type: t, start: '13:00', end: '22:00', overnight: false, breakHours: 1, symbol: '○' }]
  }
  if (t === '시간제') {
    return [{ id: 'wt-○', type: t, start: '09:00', end: '13:00', overnight: false, breakHours: 0, symbol: '○' }]
  }
  /* 주간 — 조리원은 07:00~16:00 */
  const m = isCook(staff) ? COOK_META : BASE_SHIFT_META['○']
  return [{ id: 'wt-○', type: '주간', start: m.start, end: m.end, overnight: false, breakHours: m.breakHours, symbol: '○' }]
}

/** 그 직원의 근무시간 목록 — 저장된 값이 없으면 기본값을 계산해 돌려준다 */
export function workTimesOf(staff: Staff | undefined | null): WorkTime[] {
  if (!staff) return []
  if (staff.workTimes?.length) return staff.workTimes
  return defaultWorkTimes(staff.workType, staff)
}

/** 근무일정표 기호에 맞는 그 직원의 근무시간 — 없으면 첫 근무시간 */
export function workTimeOfSymbol(staff: Staff | undefined | null, sym: ShiftSymbol): WorkTime | undefined {
  const list = workTimesOf(staff)
  return list.find((w) => w.symbol === sym) ?? (list.length === 1 ? list[0] : undefined)
}

/** 그 날 그 직원이 고른 근무시간 — 고른 값이 없으면 기호에 맞는 기본 근무시간 */
export function cellWorkTime(state: AppState, staff: Staff | undefined | null, date: string): WorkTime | undefined {
  if (!staff) return undefined
  const list = workTimesOf(staff)
  const id = state.shiftTimes?.[staff.id]?.[date]
  const picked = id ? list.find((w) => w.id === id) : undefined
  if (picked) return picked
  const sym = state.shifts[staff.id]?.[date] ?? '―'
  if (sym === '―' || sym === 'Ⅹ') return undefined
  return workTimeOfSymbol(staff, sym)
}

/** 근무일정표 한 칸의 공단인정시간 — 고른 근무시간이 있으면 그 값, 없으면 기호 기본값 */
export function hoursOfCell(state: AppState, staff: Staff | undefined | null, date: string): number {
  const sym = staff ? state.shifts[staff.id]?.[date] ?? '―' : '―'
  if (sym === '―' || sym === 'Ⅹ') return 0
  const w = cellWorkTime(state, staff, date)
  if (w) return hoursOfWorkTime(w).total
  return BASE_SHIFT_META[sym]?.hours ?? 0
}

/** 그 칸의 야간시간 */
export function nightOfCell(state: AppState, staff: Staff | undefined | null, date: string): number {
  const w = cellWorkTime(state, staff, date)
  return w ? hoursOfWorkTime(w).night : 0
}

/** 근무시간 → 근무일정표·출퇴근이 쓰는 기준 — 계산은 workhours.ts 한 곳에 있다 */
export const metaOfWorkTime = workTimeMeta
export { fmtWorkTime, hoursOfWorkTime, spanMinutes }

/**
 * 5-1에 등록된 근무시간을 그대로 쓰는 기호별 기준.
 *  · workTimes 가 없으면 예전과 똑같이 BASE/COOK 기준을 돌려준다.
 *  · 근무일정표 칸이 고른 근무시간(timeId)이 있으면 그것을 먼저 쓴다.
 */
export function staffShiftMeta(staff: Staff | undefined | null, sym: ShiftSymbol, timeId?: string): ShiftMeta {
  const list = staff?.workTimes ?? []
  const picked = timeId ? list.find((w) => w.id === timeId) : undefined
  if (picked) return metaOfWorkTime(picked)
  const own = list.find((w) => w.symbol === sym)
  if (own) return metaOfWorkTime(own)
  if (sym === '○' && isCook(staff)) return COOK_META
  return BASE_SHIFT_META[sym]
}

/** 근무형태에 맞는 근무표 기호 — 퐁당당·격일 ◉, 야간 ●, 그 밖은 ○ */
export function symbolForType(type: string): ShiftSymbol {
  if (type === '퐁당당' || type === '격일') return '◉'
  if (type === '야간') return '●'
  return '○'
}

/** 새 근무시간 하나 — 5-1 [근무시간 추가]·5-2 [직접 추가]가 함께 쓴다 */
export function newWorkTime(seed?: Partial<WorkTime>): WorkTime {
  return {
    id: `wt${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`,
    type: seed?.type ?? '주간',
    start: seed?.start ?? '09:00',
    end: seed?.end ?? '18:00',
    overnight: seed?.overnight ?? false,
    breakHours: seed?.breakHours ?? 1,
    symbol: seed?.symbol ?? '○',
    memo: seed?.memo,
  }
}

/* ── 5-2 일괄등록 — 5-1에 등록한 근무형태 그대로 한 달을 채운다 ───────── */

export interface AutoCell {
  sym: ShiftSymbol
  timeId?: string
}

/**
 * 한 사람의 한 달 배치.
 *  · 퐁당당·격일(또는 24시간 근무) → 3일 순환(◉ 1일 → 휴무 2일), 달이 바뀌어도 이어진다.
 *  · 교대 → 주(월~일) 단위로 주간·야간을 번갈아, 주말은 휴무.
 *  · 그 밖(주간·야간·오후·시간제) → 월~금 근무, 토·일 휴무, 공휴일은 선택에 따라.
 */
export function autoMonth(staff: Staff, dates: string[], opt: { offset?: number; holidayOff?: boolean } = {}): Record<string, AutoCell> {
  const out: Record<string, AutoCell> = {}
  const list = workTimesOf(staff)
  if (!list.length) return out
  const type = staff.workType || '주간'
  const primary = list.find((w) => w.type === type) ?? list[0]
  const dow = (d: string) => new Date(`${d}T00:00:00`).getDay()
  const rotating = type === '퐁당당' || type === '격일' || primary.symbol === '◉'

  const day = (d: string) => {
    if (rotating) return pongPhase(d, opt.offset ?? 0) === 0 ? { sym: primary.symbol, timeId: primary.id } : { sym: '―' as ShiftSymbol }
    if (dow(d) === 0 || dow(d) === 6) return { sym: '―' as ShiftSymbol }
    if (opt.holidayOff && isHoliday(d)) return { sym: '―' as ShiftSymbol }
    if (type === '교대') {
      const night = list.find((w) => w.symbol === '●') ?? primary
      const dayW = list.find((w) => w.symbol === '○') ?? primary
      const w = absWeek(d) % 2 === 0 ? dayW : night
      return { sym: w.symbol, timeId: w.id }
    }
    return { sym: primary.symbol, timeId: primary.id }
  }

  dates.forEach((d) => {
    out[d] = day(d)
  })
  return out
}
