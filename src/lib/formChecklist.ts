import type { AppState } from './types'
import type { EvalFormDef } from '../data/evalForms'
import { MANUAL_40, type ManualItem } from '../data/evalManual'
import { subKey } from './evalForms'

/* ────────────────────────────────────────────────────────────
 * 서식 [수정] 창과 [결과 보기]의「확인 사항」줄
 *
 *  · 901 운영규정·902 사업계획서처럼 서식 안에 확인 칸을 직접 세워 둔 서식은
 *    그 칸을 그대로 쓴다(저장본 values 에 남는다).
 *  · 나머지 서식은 그 지표의 2025년 평가매뉴얼 원문(①②③ …)을 확인 사항으로 세운다.
 *    이 줄은 지표 패널의「필수 확인사항」과 같은 칸(evalSubChecks)을 쓰므로,
 *    서식에서 눌러도 지표 판정에 그대로 반영되고 두 곳이 어긋나지 않는다.
 *  (2026-12-07 사용자 지시 — 첨부 아래에 매뉴얼 필수 사항·감점 방지를 놓는다)
 * ──────────────────────────────────────────────────────────── */

export interface ChecklistRow {
  /** 화면·저장 키 (form: 서식 칸 키 / manual: 지표 하위 점검 순번) */
  key: string
  /** ① ② ③ … (번호가 없으면 '') */
  no: string
  label: string
  hint?: string
  /** form — 서식 저장본(values)에 남는다 · manual — 지표 필수 확인사항과 같은 칸 */
  source: 'form' | 'manual'
}

const NUM = /^[①-⑳]/
const stripNum = (label: string) => (NUM.test(label) ? label.slice(1).trim() : label)

/** 이 서식의 확인 사항 줄 — 서식 자체 확인 칸이 있으면 그것, 없으면 그 지표 매뉴얼 원문 */
export function checklistRowsOf(form: EvalFormDef | null | undefined, itemNo: number): ChecklistRow[] {
  const own = (form?.fields ?? []).filter((f) => f.kind === 'check')
  if (own.length) {
    return own.map((f) => ({
      key: f.key,
      no: NUM.test(f.label) ? f.label.slice(0, 1) : '',
      label: stripNum(f.label),
      hint: f.hint,
      source: 'form',
    }))
  }
  const m = manualItemOf(itemNo)
  /* 매뉴얼 기호 순으로 보여 준다 — 지표 모델에 나중에 되살린 기준(예: 26①)이 배열 뒤에 있어도 ①이 먼저 보인다 */
  const SYM = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮'
  return (m?.subs ?? [])
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const x = SYM.indexOf(a.s.m)
      const y = SYM.indexOf(b.s.m)
      return (x < 0 ? 99 : x) - (y < 0 ? 99 : y)
    })
    .map(({ s, i }) => ({
      key: `m${i}`,
      no: s.m,
      label: s.t,
      source: 'manual' as const,
    }))
}

export const manualItemOf = (itemNo: number): ManualItem | undefined => MANUAL_40.find((x) => x.no === itemNo)

/** manual 줄의 하위 점검 순번 */
export const manualIdxOf = (row: ChecklistRow) => Number(row.key.slice(1))

/** 서식 저장본(values)에서 읽는 확인 여부 — manual 줄은 저장본에 없다(지표 칸에 있다) */
export const rowCheckedInValues = (row: ChecklistRow, values: Record<string, string>) =>
  row.source === 'form' && !!(values[row.key] ?? '').trim()

/** 지표 칸(evalSubChecks)에서 읽는 확인 여부 */
export function rowCheckedInState(state: AppState, row: ChecklistRow, itemNo: number) {
  if (row.source !== 'manual') return false
  const v = state.evalSubChecks?.[subKey(itemNo, manualIdxOf(row))]
  return !!v && (v.mark ?? '확인') === '확인'
}

/** 확인 사항 한 줄의 지금 상태 — 어느 쪽 저장소든 한 함수로 읽는다 */
export function rowChecked(state: AppState, row: ChecklistRow, itemNo: number, values: Record<string, string>) {
  return row.source === 'form' ? rowCheckedInValues(row, values) : rowCheckedInState(state, row, itemNo)
}

/* ── 감점 방지 — 지표 패널과 같은 칸(evalKicks)을 쓴다 ── */

export interface KickRow {
  id: string
  label: string
  reason: string
  basis?: string
  /** 자동 판정(앱 기록을 읽어 계산) — 사람이 누르는 확인이 아니다 */
  auto: boolean
  done: boolean
  blocked: boolean
}

export function kickRowsOf(
  list: { kick: { id: string; label: string; basis?: string; kind?: string }; state: string; reason: string }[],
): KickRow[] {
  return list
    .filter((x) => x.state !== '통과' || x.reason)
    .map((x) => ({
      id: x.kick.id,
      label: x.kick.label,
      reason: x.reason,
      basis: x.kick.basis,
      auto: x.kick.kind === 'auto',
      done: x.state === '통과',
      blocked: x.state === '위험' || x.state === '불인정' || x.state === '주의',
    }))
}
