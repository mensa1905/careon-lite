import type { AppState } from './types'
import { manualOf, type ManualItem } from '../data/evalManual'
import { rubricOf, rubricSum, type RubricLine } from '../data/evalRubric'
import { subChecksOf } from './evalForms'
import { kickSummary } from './evalKicks'
import type { EvalStatus } from './evalStatus'

/* ────────────────────────────────────────────────────────────
 * '지금 몇 점인가' — 만점 컷라인(rubric)으로 계산한다
 *  · 기준 하나를 확인하면 그 기준의 배점을 얻는다(해당 없음도 환산해 인정).
 *  · 킥(감점 방지)이 위험·불인정이면 그 지표는 아직 0점 — 충족 판정과 같은 규칙이다
 *    (lib/evalStatus.ts 의 '킥이 하나라도 위험·불인정이면 충족으로 두지 않는다').
 *  · 표본 지표(23·24·32·33·35①)는 표본 확인 상태를 그대로 따라간다 — 화면에서는
 *    '기준 확인 점수'로만 쓰고, 매뉴얼의 75%/50% 구간은 카드의 note에 적어 둔다.
 * ──────────────────────────────────────────────────────────── */

export interface ScoreLine {
  m: string
  t: string
  point: number
  /** 매뉴얼 기호에 해당하는 하위 점검 상태 */
  state: '확인' | '미확인' | '해당 없음'
  earned: number
  note?: string
}

export interface ItemScore {
  no: number
  /** 지표 배점 */
  score: number
  /** 지금까지 얻은 점수(킥이 막으면 0) */
  earned: number
  /** 킥이 막고 있는가 */
  blocked: boolean
  lines: ScoreLine[]
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** 기준 줄과 매뉴얼 하위 점검을 짝지어 그 지표의 지금 점수를 낸다 */
export function itemScoreOf(state: AppState, today: string, manual: ManualItem, st?: EvalStatus): ItemScore | undefined {
  const r = rubricOf(manual.no)
  if (!r) return undefined
  const sub = subChecksOf(state, manual)
  const bySym = new Map(sub.list.map((s) => [s.m, s]))
  const empty = sub.total === 0
  /* 기록으로 이미 '충족'이 된 지표는 기준을 다 채운 것으로 본다(자가점검까지 끝난 현장 확인 지표도 같다).
   *  부분점수는 아직 충족이 아닌 지표에서만 의미가 있다 — 체크하지 않았다고 0점이 되면 화면이 거짓말을 한다. */
  const satisfied = st?.verdict === '충족' || (st?.verdict === '현장 확인' && !!st.checked)

  const lines: ScoreLine[] = r.lines.map((l: RubricLine) => {
    const hit = bySym.get(l.m)
    /* 표본·조사처럼 기호가 없는 기준은 그 지표의 하위 점검 전체를 본다 */
    const state: ScoreLine['state'] = satisfied
      ? '확인'
      : hit
        ? (hit.state as ScoreLine['state'])
        : empty
          ? '미확인'
          : sub.list.every((s) => s.state === '확인' || s.state === '해당 없음')
            ? '확인'
            : '미확인'
    return {
      m: l.m,
      t: l.t,
      point: l.point,
      state,
      earned: state === '미확인' ? 0 : l.point,
      note: l.note,
    }
  })
  const blocked = kickSummary(state, today, manual.no).blocked > 0
  const earned = blocked ? 0 : round1(lines.reduce((a, l) => a + l.earned, 0))
  return { no: manual.no, score: r.score, earned, blocked, lines }
}

export interface ScoreBoard {
  /** 지금 예상 점수 */
  earned: number
  /** 만점 (보통 100) */
  total: number
  byItem: Record<number, ItemScore>
  /** 아직 0점인 지표 수 (점수 있는 지표 중) */
  zero: number
}

/**
 * 40지표 전체의 지금 예상 점수.
 *  · 채점 기준(rubric)이 없는 세트(요양원 45지표 등)는 기존처럼 '충족 지표의 배점 합'으로 센다.
 */
export function scoreBoard(
  state: AppState,
  today: string,
  items: { no: number; point: number }[],
  status?: Record<number, EvalStatus>,
): ScoreBoard {
  const byItem: Record<number, ItemScore> = {}
  let earned = 0
  let total = 0
  let zero = 0
  for (const item of items) {
    total += item.point
    const manual = manualOf(item.no)
    const s = manual ? itemScoreOf(state, today, manual, status?.[item.no]) : undefined
    if (s) {
      byItem[item.no] = s
      earned += s.earned
      if (s.earned === 0) zero += 1
    } else {
      const ok = status?.[item.no]?.verdict === '충족' || (status?.[item.no]?.verdict === '현장 확인' && status?.[item.no]?.checked)
      earned += ok ? item.point : 0
      if (!ok) zero += 1
    }
  }
  return { earned: round1(earned), total: round1(total), byItem, zero }
}

/** 이 지표의 만점 */
export const itemMaxOf = (no: number) => {
  const r = rubricOf(no)
  return r ? rubricSum(r) : 0
}
