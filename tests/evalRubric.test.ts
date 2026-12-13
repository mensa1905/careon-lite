/* ────────────────────────────────────────────────────────────
 * 2025년 평가 40지표 배점·채점기준 단위 테스트 (A안·B안)
 *
 *  실행:  cd work/areumdaun-care && npx jiti tests/evalRubric.test.ts
 *
 *  지키는 약속
 *   · 40지표 배점 합이 정확히 100점이다 (매뉴얼 부록 A와 같은 값)
 *   · 지표마다 기준 배점의 합이 그 지표 배점과 같다
 *   · 빠져 있던 5.5점이 모델에 되살아났다 — 26①(3점)·19②③(1점)·7①(0.5)·5⑤(0.5)·36①(0.5)
 *   · 지표 26 목욕은 4점이고 ①이 3점이다
 *   · 40지표 모두 인포그래픽 파일 이름이 있다
 * ──────────────────────────────────────────────────────────── */

import { EVAL_INFOGRAPHIC, EVAL_RUBRIC, RUBRIC_TOTAL, evalRubricCheck, rubricOf, rubricSum } from '../src/data/evalRubric'
import { MANUAL_40, manualOf, subsSorted } from '../src/data/evalManual'

let pass = 0
const fails: string[] = []
const ok = (name: string, cond: boolean, detail = '') => {
  if (cond) pass += 1
  else fails.push(`${name}${detail ? ` — ${detail}` : ''}`)
}
const eq = (name: string, got: unknown, want: unknown) => ok(name, got === want, `got ${String(got)} / want ${String(want)}`)

/* 1. 100점 검증 */
const bad = evalRubricCheck()
ok('배점 검증에 문제 없음', bad.length === 0, bad.join(' · '))
eq('40지표 배점 합계', RUBRIC_TOTAL, 100)
eq('채점 기준이 붙은 지표 수', EVAL_RUBRIC.length, 40)
eq('MANUAL_40 지표 수', MANUAL_40.length, 40)

/* 2. 지표별 기준 합 = 지표 배점 */
for (const r of EVAL_RUBRIC) {
  eq(`지표 ${r.no} 기준 배점 합`, rubricSum(r), r.score)
}

/* 3. 누락 5.5점 복원 */
const has = (no: number, m: string, point: number) => {
  const x = MANUAL_40.find((y) => y.no === no)?.subs.find((s) => s.m === m)
  return !!x && x.point === point
}
ok('26 ① 3점 복원', has(26, '①', 3))
ok('26 ② 1점', has(26, '②', 1))
ok('19 ② 0.5점 복원', has(19, '②', 0.5))
ok('19 ③ 0.5점 복원', has(19, '③', 0.5))
ok('7 ① 0.5점 복원', has(7, '①', 0.5))
ok('5 ⑤ 0.5점 복원', has(5, '⑤', 0.5))
ok('5 ⑥ 0.5점', has(5, '⑥', 0.5))
ok('36 ① 0.5점 복원', has(36, '①', 0.5))
ok('36 ② 0.5점', has(36, '②', 0.5))

/* 4. 지표 26 = 4점, ①이 3점 */
eq('26 배점', rubricOf(26)?.score, 4)
eq('26 ① 배점', rubricOf(26)?.lines.find((l) => l.m === '①')?.point, 3)

/* 5. 화면 표시 순서 — 저장 키(idx)는 그대로 두고 기호 순으로 보여 준다 */
const s26 = subsSorted(manualOf(26)!)
eq('26 표시 첫 기준', s26[0].m, '①')
eq('26 저장 키 ①', s26[0].idx, 1)
const s7 = subsSorted(manualOf(7)!)
eq('7 표시 순서', s7.map((s) => s.m).join(''), '①②③④')
eq('7 ② 저장 키 보존', s7[1].idx, 0)
const s5 = subsSorted(manualOf(5)!)
eq('5 표시 순서', s5.map((s) => s.m).join(''), '①②③④⑤⑥')

/* 6. 인포그래픽 40장 */
eq('인포그래픽 매핑 수', Object.keys(EVAL_INFOGRAPHIC).length, 40)
ok(
  '26 인포그래픽 파일',
  EVAL_INFOGRAPHIC[26] === '26_목욕서비스.png',
  EVAL_INFOGRAPHIC[26],
)

/* ── 결과 ── */
if (fails.length) {
  console.error(`\n✗ ${fails.length}건 실패 / ${pass}건 통과`)
  for (const f of fails) console.error('  ·', f)
  process.exit(1)
}
console.log(`✓ 평가 40지표 배점·채점기준 — ${pass}건 통과 (합계 ${RUBRIC_TOTAL}점)`)
