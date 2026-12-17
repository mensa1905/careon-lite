import type { AppState, CareSheet, PositionGuide } from './types'
import { nowTime, todayISO } from './date'

/* ────────────────────────────────────────────────────────────
 * 2-6 체위변경 지침 — 수급자별 24시간 시간대표
 *
 *  · 실물 지침(『체위변경 매뉴얼』「○○○ 어르신 체위변경 지침」)은 하루를 19개 시간대로
 *    나누고 시간대마다 자세를 하나씩 정해 둔다. 같은 사람은 무슨 요일이든 09시엔 같은 자세다.
 *  · 그래서 2-6 기록은 '매 시간 찍는 일'이 아니라 '지침대로 실시했음을 확인·서명하는 일'이 된다.
 *    지침값은 채워 두되 서명 전에는 「서명 대기」, 서명해야 「실시 기록」으로 확정된다.
 *  · 미래 날짜·아직 오지 않은 시간대는 지침 예정표만 보여 주고 서명·확정을 잠근다
 *    (공단 평가에서 '미리 한꺼번에 적어 둔 기록'으로 보이지 않게 하는 장치).
 *  · 특이사항이 있던 시간대는 그 칸만 자세를 바꾸고 사유를 남겨 「예외 수정」으로 구분한다.
 * ──────────────────────────────────────────────────────────── */

export interface PosSlot {
  /** 시간대 시작 시각 — 저장 키로 쓴다('06'·'24'…) */
  key: string
  from: string
  to: string
  /** 이 시간대에 속한 기록 시간(01~24시) */
  hours: string[]
  label: string
}

/** 실물 지침표 그대로의 19시간대 (06~07 … 05~06) */
export const POS_SLOTS: PosSlot[] = [
  { key: '06', from: '06', to: '07', hours: ['06'], label: '06:00~07:00' },
  { key: '07', from: '07', to: '09', hours: ['07', '08'], label: '07:00~09:00' },
  { key: '09', from: '09', to: '10', hours: ['09'], label: '09:00~10:00' },
  { key: '10', from: '10', to: '11', hours: ['10'], label: '10:00~11:00' },
  { key: '11', from: '11', to: '12', hours: ['11'], label: '11:00~12:00' },
  { key: '12', from: '12', to: '14', hours: ['12', '13'], label: '12:00~14:00' },
  { key: '14', from: '14', to: '15', hours: ['14'], label: '14:00~15:00' },
  { key: '15', from: '15', to: '16', hours: ['15'], label: '15:00~16:00' },
  { key: '16', from: '16', to: '17', hours: ['16'], label: '16:00~17:00' },
  { key: '17', from: '17', to: '19', hours: ['17', '18'], label: '17:00~19:00' },
  { key: '19', from: '19', to: '20', hours: ['19'], label: '19:00~20:00' },
  { key: '20', from: '20', to: '21', hours: ['20'], label: '20:00~21:00' },
  { key: '21', from: '21', to: '22', hours: ['21'], label: '21:00~22:00' },
  { key: '22', from: '22', to: '24', hours: ['22', '23'], label: '22:00~24:00' },
  { key: '24', from: '24', to: '01', hours: ['24'], label: '24:00~01:00' },
  { key: '01', from: '01', to: '02', hours: ['01'], label: '01:00~02:00' },
  { key: '02', from: '02', to: '04', hours: ['02', '03'], label: '02:00~04:00' },
  { key: '04', from: '04', to: '05', hours: ['04'], label: '04:00~05:00' },
  { key: '05', from: '05', to: '06', hours: ['05'], label: '05:00~06:00' },
]

/** 기록 시간(01~24시) → 그 시간이 속한 시간대 */
export const SLOT_OF_HOUR: Record<string, PosSlot> = (() => {
  const out: Record<string, PosSlot> = {}
  POS_SLOTS.forEach((s) => s.hours.forEach((h) => (out[h] = s)))
  return out
})()

/** 기록지의 01~24시 */
export const ALL_HOURS = Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0'))

/** 표준 지침 — 사용자가 첨부한 실물 지침표(김행지 어르신 2024-08-17 지침)의 시간대별 자세 */
export const STANDARD_GUIDE: Record<string, string> = {
  '06': '5',
  '07': '1',
  '09': '3',
  '10': '4',
  '11': '5',
  '12': '1',
  '14': '3',
  '15': '4',
  '16': '5',
  '17': '1',
  '19': '3',
  '20': '4',
  '21': '5',
  '22': '1',
  '24': '3',
  '01': '4',
  '02': '1',
  '04': '3',
  '05': '4',
}

/** 표준 지침 한 줄 설명 — 설정 창·매뉴얼에 그대로 쓴다 */
export const STANDARD_GUIDE_NOTE = '2021년 전반기 급여계획 및 수급자 상태를 반영하여 작성한 지침'

export const guideOf = (state: AppState, rid: string): PositionGuide | undefined => state.positionGuides?.[rid]

export const hasGuide = (state: AppState, rid: string) => !!guideOf(state, rid)?.slots && Object.keys(guideOf(state, rid)!.slots).length > 0

/** 그 시간(01~24시)의 지침 자세 — 시간대 시작 시각으로 찾는다 */
export function guideCodeAt(guide: PositionGuide | undefined, hh: string): string {
  if (!guide) return ''
  const slot = SLOT_OF_HOUR[hh]
  return slot ? (guide.slots[slot.key] ?? '') : ''
}

/** 지침이 정한 시간대인지(빈 시간대가 있으면 기록지만 있고 지침은 없는 칸이 생긴다) */
export function guideSlotCode(guide: PositionGuide | undefined, slotKey: string): string {
  return guide?.slots?.[slotKey] ?? ''
}

export const sheetOf = (state: AppState, rid: string, date: string): CareSheet => state.carePosition?.[`${rid}|${date}`] ?? {}

/** 그 시간대의 실시 자세(기록) */
export const recordedCode = (state: AppState, rid: string, date: string, hh: string) => (sheetOf(state, rid, date)[`h${hh}`] ?? '').trim()

/** 그 시간대에 남긴 예외 사유 */
export const exceptionReason = (state: AppState, rid: string, date: string, hh: string) => (sheetOf(state, rid, date)[`x${hh}`] ?? '').trim()

/** 그 시간대에 남긴 서명 수 — 5-1 등록 서명 날인·휴대폰 서명 모두 docSigns에 남는다 */
export function positionSignCount(state: AppState, rid: string, date: string, hh: string): number {
  const scope = `${rid}|${date}|${hh}`
  return Object.values(state.docSigns ?? {}).filter(
    (s) => s.docKey === 'care-position' && s.scope === scope && (!s.cell || s.cell === 'staff'),
  ).length
}

/**
 * 한 시간대의 상태
 *  · future    미래(또는 오늘 아직 오지 않은 시간) — 지침 예정표만, 서명·확정 잠금
 *  · pending   지침은 있는데 아직 서명 전 — 「서명 대기」
 *  · unsigned  실시 자세를 적었지만 서명이 없다 — 「서명 대기」
 *  · done      지침대로 실시하고 서명까지 끝남 — 「실시」
 *  · exception 자세를 바꿨거나 사유를 남김 — 「예외 수정」
 *  · none      지침도 기록도 없음
 */
export type PosHourState = 'future' | 'pending' | 'unsigned' | 'done' | 'exception' | 'none'

/** 'HH:MM' → 지금까지 지난 시간(01~24시) 목록 */
export function hoursSoFar(nowHM: string = nowTime()): string[] {
  const hh = nowHM.slice(0, 2)
  return ALL_HOURS.filter((h) => h <= hh)
}

/**
 * 그 날짜에서 지금 확정할 수 있는(이미 지난) 시간 목록
 *  · 지난 날짜는 하루 24시간 전부
 *  · 오늘은 지금 시각까지
 *  · 미래 날짜는 없음(빈 배열) — 서명·확정 잠금
 */
export function dueHoursOf(date: string, today: string = todayISO(), nowHM: string = nowTime()): string[] {
  if (date > today) return []
  if (date < today) return ALL_HOURS
  return hoursSoFar(nowHM)
}

export function hourState(
  state: AppState,
  rid: string,
  date: string,
  hh: string,
  today: string = todayISO(),
  nowHM: string = nowTime(),
): PosHourState {
  const code = recordedCode(state, rid, date, hh)
  const reason = exceptionReason(state, rid, date, hh)
  const g = guideCodeAt(guideOf(state, rid), hh)
  const signed = positionSignCount(state, rid, date, hh) > 0
  if (code) {
    if (reason || (g && code !== g)) return 'exception'
    if (signed) return 'done'
    return 'unsigned'
  }
  if (g) return dueHoursOf(date, today, nowHM).includes(hh) ? 'pending' : 'future'
  return 'none'
}

/** 오늘 지금까지 지침 대비 확인해야 할 시간대·확인한 시간대 — 상단 진행 표시용 */
export function dayProgress(state: AppState, rid: string, date: string, today: string = todayISO(), nowHM: string = nowTime()) {
  const due = dueHoursOf(date, today, nowHM)
  let need = 0
  let confirmed = 0
  let exceptions = 0
  let pending = 0
  due.forEach((hh) => {
    const st = hourState(state, rid, date, hh, today, nowHM)
    if (st === 'done') {
      need += 1
      confirmed += 1
    } else if (st === 'exception') {
      need += 1
      confirmed += 1
      exceptions += 1
    } else if (st === 'pending' || st === 'unsigned') {
      need += 1
      pending += 1
    }
  })
  return { due: due.length, need, confirmed, pending, exceptions, rate: need ? Math.round((confirmed / need) * 100) : 0 }
}

/** 시간대 하나의 상태 — 그 시간대에 속한 시간들을 모아 하나로 표현한다 */
export function slotState(
  state: AppState,
  rid: string,
  date: string,
  slot: PosSlot,
  today: string = todayISO(),
  nowHM: string = nowTime(),
): { state: PosHourState; dueHours: string[]; openHours: string[]; codes: string[]; reasons: string[] } {
  const due = dueHoursOf(date, today, nowHM).filter((h) => slot.hours.includes(h))
  const states = slot.hours.map((h) => hourState(state, rid, date, h, today, nowHM))
  const codes = slot.hours.map((h) => recordedCode(state, rid, date, h))
  const reasons = slot.hours.map((h) => exceptionReason(state, rid, date, h)).filter(Boolean)
  const hasEx = states.includes('exception')
  const hasFuture = states.includes('future')
  const hasPending = states.some((s) => s === 'pending' || s === 'unsigned')
  const hasDone = states.includes('done')
  let out: PosHourState = 'none'
  if (hasEx) out = 'exception'
  else if (hasPending) out = 'pending'
  else if (hasDone && states.every((s) => s === 'done')) out = 'done'
  else if (hasDone) out = 'done'
  else if (hasFuture) out = 'future'
  else if (states.every((s) => s === 'none')) out = 'none'
  return { state: out, dueHours: due, openHours: due.filter((h) => !recordedCode(state, rid, date, h)), codes, reasons }
}

/** 지침을 저장할 때 쓰는 기본값 — 표준 지침 사본 */
export const standardGuideSlots = (): Record<string, string> => ({ ...STANDARD_GUIDE })

/** 지침 자세 분포 — 설정 창 요약(① 6시간 · ② 0시간 …) */
export function guideHoursByCode(guide: PositionGuide | undefined): { code: string; hours: number }[] {
  const out: Record<string, number> = {}
  ALL_HOURS.forEach((h) => {
    const c = guideCodeAt(guide, h)
    if (c) out[c] = (out[c] ?? 0) + 1
  })
  return Object.keys(out)
    .sort()
    .map((code) => ({ code, hours: out[code] }))
}
