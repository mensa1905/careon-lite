import type { AppState } from './types'

/* ────────────────────────────────────────────────────────────
 * 2-4 배설관찰기록 → 2-1 요양급여제공기록 「화장실이용하기 (기저귀 교환)」 자동 집계
 *
 *  2-4 표는 한 시간대(01:~24:)마다 `분|소변|대변|교환` 네 값을 저장한다.
 *  2-1의 화장실이용 칸은 예전에 − / + 로 손으로 세었다 — 2-4에는 배설 2회·교환 2회인데
 *  2-1에는 3회가 찍혀 두 서식이 어긋나는 일이 생겼다(2026-12-09 사용자 지적).
 *  그래서 2-1은 값을 직접 받지 않고 이 함수로 2-4에서 그대로 세어 보여 준다.
 *
 *    slots  : 소변·대변·교환 가운데 하나라도 적힌 시간대 수 (2-1에 찍히는 횟수)
 *    urine  : 소변을 적은 시간대 수
 *    stool  : 대변을 적은 시간대 수
 *    change : 기저귀 교환(✓)을 적은 시간대 수
 *
 *  · 저장본에 값이 없으면 0 — 화면에서는 이전에 손으로 적어 둔 texts.toilet 값으로 대신 보여 준다.
 * ──────────────────────────────────────────────────────────── */

export interface ExcretionTally {
  slots: number
  urine: number
  stool: number
  change: number
}

export const EMPTY_TALLY: ExcretionTally = { slots: 0, urine: 0, stool: 0, change: 0 }

/** 2-4 배설관찰기록 한 사람 · 하루치를 센다 */
export function excretionTally(state: AppState, rid: string, date: string): ExcretionTally {
  const day = state.careExcretion?.[`${rid}|${date}`] ?? {}
  const out: ExcretionTally = { ...EMPTY_TALLY }
  Object.values(day).forEach((raw) => {
    const p = String(raw ?? '').split('|')
    const urine = !!(p[1] ?? '').trim()
    const stool = !!(p[2] ?? '').trim()
    const change = !!(p[3] ?? '').trim()
    if (urine || stool || change) out.slots += 1
    if (urine) out.urine += 1
    if (stool) out.stool += 1
    if (change) out.change += 1
  })
  return out
}

/** 2-1에 찍을 횟수 — 2-4 기록이 있으면 그 값, 없으면 예전에 손으로 적어 둔 값을 그대로 살린다 */
export function excretionCount(state: AppState, rid: string, date: string, legacy?: string): { n: number; auto: boolean; tally: ExcretionTally } {
  const tally = excretionTally(state, rid, date)
  if (tally.slots > 0) return { n: tally.slots, auto: true, tally }
  const old = Number((legacy ?? '').trim())
  return { n: old > 0 ? old : 0, auto: false, tally }
}
