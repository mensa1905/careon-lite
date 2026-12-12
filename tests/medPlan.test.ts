/* ────────────────────────────────────────────────────────────
 * 3-2 투약기록 단위 테스트 — 처방과별 자동 차감(medPlan.ts)
 *
 *  실행:  cd work/areumdaun-care && npx jiti tests/medPlan.test.ts
 *  (테스트 러너를 따로 두지 않고, 이 파일 하나로 통과/실패를 찍는다)
 *
 *  지키는 약속
 *   · 시작일 당일에도 1개 차감(40개를 적으면 시작일 잔여 39개 → 40일째 0개)
 *   · 중지 기간(병원입원 등)에는 차감 없음 · 중지일은 빈칸
 *   · 손으로 적은 칸은 그 숫자 그대로, 다음 날부터 다시 1개씩
 *   · 2026-12-12 사용자 지시 ④⑤⑥⑦
 *       ④ <처방내역>은 그 달에 적은 줄만
 *       ⑤ <투약기록>은 달을 넘어 이어짐(말일 → 다음 달 1일)
 *       ⑥ 잔여 0으로 끝난 처방은 다음 달 <투약기록>에서 숨김
 *       ⑦ 잔여 0이 된 다음 날부터는 0이 아니라 빈칸
 * ──────────────────────────────────────────────────────────── */

import { countOn, carriedRowsOf, newRow, rawCountOn, rxMonthOf, rxRowsOf, tableRowsOf, monthData } from '../src/lib/medPlan'
import type { AppState, MedPlanSheet, MedRxRow, MedStop } from '../src/lib/types'

const out: string[] = []
let fails = 0
const ok = (name: string, cond: boolean, detail = '') => {
  if (!cond) fails += 1
  out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const eq = (name: string, got: unknown, want: unknown) =>
  ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} / want ${JSON.stringify(want)}`)

const plan = (rows: MedRxRow[], stops: MedStop[] = []): MedPlanSheet => ({ rows, stops, memo: '' })
const rx = (p: Partial<MedRxRow> = {}): MedRxRow => ({
  id: 'r1',
  group: 'am',
  timing: '전',
  dept: '신경과',
  startDate: '2026-12-01',
  startCount: 40,
  ym: '2026-12',
  ...p,
})

/* ── ① 시작일 −1 차감(기존 동작 유지) ── */
{
  const p = plan([rx()])
  const r = p.rows![0]
  eq('시작일 40개 → 시작일 잔여 39개', countOn(r, p, '2026-12-01'), 39)
  eq('시작일 다음 날 38개', countOn(r, p, '2026-12-02'), 38)
  eq('시작일 전날은 빈칸', countOn(r, p, '2026-11-30'), null)
}

/* ── ⑤ 달 경계 — 12월 말일과 1월 1일이 이어진다 ── */
{
  const p = plan([rx()])
  const r = p.rows![0]
  eq('12/31 잔여 9개', countOn(r, p, '2026-12-31'), 9)
  eq('1/1 잔여 8개(달을 넘어 1개 차감)', countOn(r, p, '2027-01-01'), 8)
  eq('1/9 잔여 0개(40일째)', countOn(r, p, '2027-01-09'), 0)
}

/* ── ⑦ 잔여 0 이후는 빈칸(0을 계속 찍지 않는다) ── */
{
  const p = plan([rx()])
  const r = p.rows![0]
  eq('0이 된 다음 날은 빈칸', countOn(r, p, '2027-01-10'), null)
  eq('그다음 날도 빈칸', countOn(r, p, '2027-01-11'), null)
  eq('raw 는 0 아래로 내려간다(-1)', rawCountOn(r, p, '2027-01-10'), -1)
  eq('2월 1일도 빈칸', countOn(r, p, '2027-02-01'), null)
}

/* ── ④⑤⑥ 그 달 처방내역 / 이월 / 숨김 ── */
{
  const p = plan([rx()])
  eq('12월 처방내역에 그 줄이 있다', rxRowsOf(p, '2026-12').length, 1)
  eq('1월 처방내역은 빈칸(새로 적는 달)', rxRowsOf(p, '2027-01').length, 0)
  eq('12월 투약기록에 보인다', tableRowsOf(p, '2026-12').length, 1)
  eq('1월 투약기록에 이어져 보인다', tableRowsOf(p, '2027-01').length, 1)
  eq('1월 이월 줄 수 1', carriedRowsOf(p, '2027-01').length, 1)
  eq('2월 투약기록에는 안 보인다(0으로 끝난 처방)', tableRowsOf(p, '2027-02').length, 0)

  /* 새 처방을 1월에 적으면 투약기록에 새 줄이 생긴다 */
  const jan = rx({ id: 'r2', dept: '내과', startDate: '2027-01-01', startCount: 30, ym: '2027-01' })
  const p2 = plan([rx(), jan])
  eq('1월 처방내역에 새 처방 1줄', rxRowsOf(p2, '2027-01').map((r) => r.id), ['r2'])
  eq('1월 투약기록은 이월 1 + 새 처방 1 = 2줄', tableRowsOf(p2, '2027-01').map((r) => r.id), ['r1', 'r2'])
}

/* ── 중지 기간(병원입원 등) — 차감 없음 ── */
{
  const p = plan([rx()], [{ id: 's1', from: '2026-12-05', to: '2026-12-09', reason: '병원입원' }])
  const r = p.rows![0]
  eq('중지 전날 36개', countOn(r, p, '2026-12-04'), 36)
  eq('중지일은 빈칸', countOn(r, p, '2026-12-05'), null)
  eq('중지가 끝난 날 35개(중지 5일은 차감 없음)', countOn(r, p, '2026-12-10'), 35)
}

/* ── 손으로 적은 칸은 그 숫자 그대로, 다음 날부터 다시 1개씩 ── */
{
  const p = plan([rx()])
  const r = p.rows![0]
  const manual = { '2026-12-03': 20 }
  eq('손으로 적은 날은 적은 숫자 그대로', countOn(r, p, '2026-12-03', manual), 20)
  eq('다음 날은 19개', countOn(r, p, '2026-12-04', manual), 19)
}

/* ── 예전 저장본(ym 없음) · fixed 줄 ── */
{
  const legacy = rx({ ym: undefined })
  eq('ym 이 없으면 시작일의 달로 본다', rxMonthOf(legacy), '2026-12')
  eq('ym 이 없어도 그 달 처방내역에 보인다', rxRowsOf(plan([legacy]), '2026-12').length, 1)
  const fixed = rx({ fixed: true, startCount: 3 })
  const p = plan([fixed])
  eq('fixed 줄은 차감하지 않는다', countOn(fixed, p, '2027-03-01'), 3)
  eq('fixed 줄은 끝나지 않아 계속 보인다', tableRowsOf(p, '2027-03').length, 1)
}

/* ── 새 줄은 그 달로 적힌다 ── */
{
  const r = newRow('pm', '2027-02')
  eq('새 처방과 줄의 달', r.ym, '2027-02')
  eq('새 처방과 줄의 시작일', r.startDate, '2027-02-01')
}

/* ── monthData(화면이 쓰는 한 달치) — 12월 표와 1월 표 ── */
{
  const state = {
    residents: [{ id: '어1', name: '어1' }],
    medPlans: { 어1: plan([rx()]) },
    medMonths: {},
  } as unknown as AppState
  const dec = monthData(state, '어1', '2026-12', '2026-12-12')
  eq('12월 표에 처방내역 1줄', dec.rxRows.length, 1)
  eq('12월 표에 표시 줄 1줄', dec.rows.length, 1)
  eq('12월 31일 칸 9', dec.days.find((d) => d.date === '2026-12-31')?.counts.r1, 9)
  const jan = monthData(state, '어1', '2027-01', '2026-12-12')
  eq('1월 표에 이어지는 줄 1줄', jan.rows.length, 1)
  eq('1월 1일 칸 8', jan.days.find((d) => d.date === '2027-01-01')?.counts.r1, 8)
  eq('1월 10일 칸은 빈칸', jan.days.find((d) => d.date === '2027-01-10')?.counts.r1, null)
  const feb = monthData(state, '어1', '2027-02', '2026-12-12')
  eq('2월 표에는 줄이 없다', feb.rows.length, 0)
  eq('2월 처방내역도 빈칸', feb.rxRows.length, 0)
}

console.log(out.join('\n'))
console.log(`\n${out.length - fails}/${out.length} 통과${fails ? ` · 실패 ${fails}건` : ''}`)
if (fails) throw new Error(`medPlan 단위 테스트 실패 ${fails}건`)
