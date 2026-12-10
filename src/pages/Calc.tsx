import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Banner, Btn, Card, CardHead, Field, Icon, Inp, Pick, Stat } from '../components/ui'
import { PrintPage } from '../components/PrintDocs'
import {
  COPAY_PRESETS,
  copayLabel,
  extraMonthlyOf,
  FEE_UNITS,
  feeBreakdown,
  GRADE_FEES,
  ROOM_PRESETS,
  roomTypeOf,
  won,
  type FeeUnit,
} from '../data/fees'
import { fmtKoFull, todayISO } from '../lib/date'

/* ────────────────────────────────────────────────────────────
 * 6-1 본인부담금 간편계산기
 *  · 등급별 일당 수가 × 급여일수 × 본인부담률(감경 포함) + 비급여
 *  · 비급여는 [별지 제24호서식] 항목(④ 식사재료비 · ⑤ 상급침실료 · ⑥ 이·미용비 ·
 *    ⑦ 간식비·기타)으로 나누어 넣고, 계약서(1-1-1) 금액을 그대로 불러올 수 있다.
 * ──────────────────────────────────────────────────────────── */

const blankExtra = {
  mealFee: '4500',
  mealUnit: '일' as FeeUnit,
  roomFee: '0',
  roomUnit: '월' as FeeUnit,
  beautyFee: '0',
  snackFee: '1000',
  snackUnit: '일' as FeeUnit,
  otherExtraFee: '0',
  extraNote: '',
  roomType: '다인실',
}

export function CalcPage() {
  const { state, printDoc, go, setRid } = useStore()
  const today = todayISO()
  const [grade, setGrade] = useState('3등급')
  const [days, setDays] = useState('30')
  const [rate, setRate] = useState('20')
  const [extra, setExtra] = useState({ ...blankExtra })
  const [dailyOverride, setDailyOverride] = useState('')
  const [paid, setPaid] = useState('0')

  const fee = GRADE_FEES.find((g) => g.grade === grade) ?? GRADE_FEES[2]
  const daily = dailyOverride ? Number(dailyOverride) || 0 : fee.daily
  const ex = useMemo(() => extraMonthlyOf({ ...extra, daysPerMonth: days }, Number(days) || 30), [extra, days])
  const calc = useMemo(() => feeBreakdown({ daily, days, copayRate: rate, extra: ex.total }), [daily, days, rate, ex.total])
  const balance = Number(paid) || 0
  const due = calc.copay + calc.extra - balance
  const perDay = Number(days) ? Math.round((calc.copay + calc.extra) / Number(days)) : 0

  /* 계약서(1-1-1)의 등급·일수·본인부담률·비급여를 그대로 불러온다 */
  const loadContract = (rid: string) => {
    const r = state.residents.find((x) => x.id === rid)
    const c = state.contracts[rid]
    if (!r || !c) return
    setRid(rid)
    setGrade(r.grade)
    setDays(c.daysPerMonth || '30')
    setDailyOverride(c.dailyFee || '')
    setRate(String(r.copayRate ?? c.copayRate ?? 20))
    setExtra({
      mealFee: c.mealFee ?? '0',
      mealUnit: c.mealUnit ?? '일',
      roomFee: c.roomFee ?? '0',
      roomUnit: c.roomUnit ?? '월',
      beautyFee: c.beautyFee ?? '0',
      snackFee: c.snackFee ?? '0',
      snackUnit: c.snackUnit ?? '일',
      otherExtraFee: c.otherExtraFee ?? '0',
      extraNote: c.extraNote ?? '',
      roomType: c.roomType ?? roomTypeOf(r.room),
    })
  }

  const print = () =>
    printDoc(
      <PrintPage title="본인부담금 산출 내역서" sub={`${state.orgInfo.name} · ${fmtKoFull(today)}`}>
        <table className="w-full border-collapse text-[10.5px]">
          <tbody>
            <tr>
              <th className="w-[96px] border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">대상</th>
              <td className="border border-neutral-500 px-2 py-1.5">수급자 (가상) · {grade} · {days}일</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">적용 수가</th>
              <td className="border border-neutral-500 px-2 py-1.5">
                일당 {won(daily)} × {days}일 = {won(calc.total)} (③ 급여 계)
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">① 본인부담금</th>
              <td className="border border-neutral-500 px-2 py-1.5">{copayLabel(rate)} · {won(calc.copay)}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">② 공단부담금</th>
              <td className="border border-neutral-500 px-2 py-1.5">{won(calc.benefit)}</td>
            </tr>
            {ex.lines.map((l) => (
              <tr key={`${l.no}-${l.key}`}>
                <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">
                  {l.no} {l.label}
                </th>
                <td className="border border-neutral-500 px-2 py-1.5">
                  {won(l.amount)} <span className="text-[8.6px] text-neutral-500">({l.hint})</span>
                </td>
              </tr>
            ))}
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">⑧ 비급여 계</th>
              <td className="border border-neutral-500 px-2 py-1.5">{won(calc.extra)}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">⑩ 본인부담총액</th>
              <td className="border border-neutral-500 px-2 py-1.5 font-bold">
                {won(calc.copay + calc.extra)} (일평균 {won(perDay)})
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">납부·잔액</th>
              <td className="border border-neutral-500 px-2 py-1.5">납부 {won(balance)} · 잔액 {won(Math.max(0, due))}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-[8.6px] leading-relaxed text-neutral-600">
          본 계산은 2026년 시설급여 수가(가상)를 기준으로 한 참고 금액이며, 실제 청구·납부 금액은 공단 청구 결과와 기관 회계 기준에 따라 확정됩니다.
        </p>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="6-1"
        title="본인부담금 간편계산기"
        desc="등급별 수가와 급여일수, 본인부담률(감경 포함), 비급여를 넣으면 월 납부액과 공단부담금을 바로 계산합니다. 계약서(1-1-1) 금액을 불러와 확인할 수도 있습니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 산출 내역서
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="월 급여비용 ③" value={Math.round((calc.copay + calc.benefit) / 10000)} unit="만원" />
        <Stat label="본인부담금 ①" value={Math.round(calc.copay / 10000)} unit="만원" tone="warn" />
        <Stat label="비급여 ⑧" value={Math.round(calc.extra / 10000)} unit="만원" tone="blue" />
        <Stat label="본인부담총액 ⑩" value={Math.round((calc.copay + calc.extra) / 10000)} unit="만원" tone="brand" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHead title="계산 조건" sub="값을 바꾸면 오른쪽에 바로 반영" icon={<Icon.grid />} />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <Field label="계약서에서 불러오기" className="sm:col-span-2" hint="입소 계약서(1-1-1)의 본인부담률·비급여 금액을 그대로 채웁니다.">
              <Pick
                value=""
                ariaLabel="계약서에서 불러오기"
                onPick={loadContract}
                options={state.residents
                  .filter((r) => state.contracts[r.id])
                  .map((r) => ({ value: r.id, label: `${r.name} (${r.grade} · ${r.room})` }))}
              />
            </Field>
            <Field label="인정등급">
              <Pick
                value={grade}
                ariaLabel="인정등급"
                onPick={(v) => {
                  setGrade(v)
                  setDailyOverride('')
                }}
                options={GRADE_FEES.map((g) => ({ value: g.grade, label: g.grade, hint: `일당 ${won(g.daily)}` }))}
              />
            </Field>
            <Field label="일당 수가" hint="직접 입력하면 등급 수가 대신 적용됩니다.">
              <Inp value={dailyOverride || String(daily)} onChange={(v) => setDailyOverride(v.replace(/[^\d]/g, ''))} />
            </Field>
            <Field label="급여일수 (월)">
              <Inp value={days} onChange={(v) => setDays(v.replace(/[^\d]/g, ''))} />
            </Field>
            <Field label="본인부담률" hint="일반 20% · 감경 12%·8% · 기초 0% (그 밖은 직접입력)">
              <div className="flex flex-wrap items-center gap-1">
                {COPAY_PRESETS.map((p) => (
                  <button
                    key={p.value}
                    onClick={() => setRate(p.value)}
                    className={`rounded-lg border px-2.5 py-1 text-[13px] font-semibold transition ${
                      rate === p.value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300'
                    }`}
                  >
                    {p.caption} {p.label}
                  </button>
                ))}
                <span className="ml-1 flex items-center gap-1">
                  <Inp value={rate} onChange={(v) => setRate(v.replace(/[^\d]/g, '').slice(0, 2))} className="w-[52px] text-center" />
                  <span className="text-[12.5px] font-semibold text-ink-600">%</span>
                </span>
              </div>
            </Field>

            <div className="sm:col-span-2 mt-1 rounded-lg bg-ink-50 px-3 py-1.5 text-[12px] font-semibold text-ink-700">
              비급여 — 장기요양급여비용 명세서(별지 제24호서식) 항목
            </div>
            <Field label="④ 식사재료비" hint={`1일 단가 × ${days}일`}>
              <div className="flex items-center gap-1.5">
                <Inp value={extra.mealFee} onChange={(v) => setExtra({ ...extra, mealFee: v.replace(/[^\d]/g, '') })} className="w-[92px] text-right" />
                <UnitPick value={extra.mealUnit} onPick={(u) => setExtra({ ...extra, mealUnit: u })} />
              </div>
            </Field>
            <Field label="⑤ 상급침실료" hint={extra.roomType}>
              <div className="flex flex-wrap items-center gap-1">
                {ROOM_PRESETS.map((p) => (
                  <button
                    key={p.value}
                    onClick={() => setExtra({ ...extra, roomType: p.value, roomFee: String(p.monthly), roomUnit: '월' })}
                    className={`rounded-lg border px-2 py-[3px] text-[12.5px] font-semibold transition ${
                      extra.roomType === p.value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <Inp value={extra.roomFee} onChange={(v) => setExtra({ ...extra, roomType: '직접입력', roomFee: v.replace(/[^\d]/g, '') })} className="w-[84px] text-right" />
                <UnitPick value={extra.roomUnit} onPick={(u) => setExtra({ ...extra, roomUnit: u })} />
              </div>
            </Field>
            <Field label="⑥ 이·미용비" hint="월 정액">
              <div className="flex items-center gap-1.5">
                <Inp value={extra.beautyFee} onChange={(v) => setExtra({ ...extra, beautyFee: v.replace(/[^\d]/g, '') })} className="w-[92px] text-right" />
                <span className="text-[12.5px] text-ink-600">원</span>
              </div>
            </Field>
            <Field label="⑦ 간식비" hint={`1일 단가 × ${days}일`}>
              <div className="flex items-center gap-1.5">
                <Inp value={extra.snackFee} onChange={(v) => setExtra({ ...extra, snackFee: v.replace(/[^\d]/g, '') })} className="w-[92px] text-right" />
                <UnitPick value={extra.snackUnit} onPick={(u) => setExtra({ ...extra, snackUnit: u })} />
              </div>
            </Field>
            <Field label="⑦ 기타" hint="기저귀·소모품 등">
              <div className="flex items-center gap-1.5">
                <Inp value={extra.otherExtraFee} onChange={(v) => setExtra({ ...extra, otherExtraFee: v.replace(/[^\d]/g, '') })} className="w-[92px] text-right" />
                <Inp value={extra.extraNote} onChange={(v) => setExtra({ ...extra, extraNote: v })} className="w-[120px]" placeholder="항목명" />
              </div>
            </Field>
            <Field label="기납부액">
              <Inp value={paid} onChange={(v) => setPaid(v.replace(/[^\d]/g, ''))} />
            </Field>
            <div className="sm:col-span-2 rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
              실제 계약서 금액은 1-1 입소 계약서의 일일 수가·본인부담률·비급여 칸과 같아야 합니다. 6번 본인부담금 관리의 청구액도 같은 계약서 값을 씁니다.
            </div>
          </div>

          <CardHead title="등급별 비교" sub="30일 · 본인부담 20% 기준" icon={<Icon.history />} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                  <th className="px-3 py-2 font-semibold">등급</th>
                  <th className="px-3 py-2 font-semibold">일당 수가</th>
                  <th className="px-3 py-2 font-semibold">월 급여비용</th>
                  <th className="px-3 py-2 font-semibold">본인부담 20%</th>
                  <th className="px-3 py-2 font-semibold">일평균</th>
                </tr>
              </thead>
              <tbody>
                {GRADE_FEES.map((g) => {
                  const c = feeBreakdown({ daily: g.daily, days: 30, copayRate: 20 })
                  return (
                    <tr key={g.grade} className={`border-b border-ink-100 ${g.grade === grade ? 'bg-brand-50/50' : ''}`}>
                      <td className="px-3 py-1.5 font-semibold text-ink-800">{g.grade}</td>
                      <td className="num px-3 py-1.5 text-ink-700">{won(g.daily)}</td>
                      <td className="num px-3 py-1.5 text-ink-700">{won(c.total)}</td>
                      <td className="num px-3 py-1.5 font-bold text-warn-700">{won(c.copay)}</td>
                      <td className="num px-3 py-1.5 text-ink-700">{won(c.copay / 30)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHead title="계산 결과" sub={`${grade} · ${days}일 · ${copayLabel(rate)}`} icon={<Icon.check />} />
            <div className="space-y-2 p-4">
              {calc.lines.map((l) => (
                <div key={l.label} className="flex items-start justify-between gap-2 border-b border-dashed border-ink-100 pb-1.5 last:border-0">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-ink-800">{l.label}</div>
                    <div className="text-[11.5px] text-ink-600">{l.hint}</div>
                  </div>
                  <div className="num shrink-0 text-[13px] font-bold text-ink-800">{won(l.amount)}</div>
                </div>
              ))}
              {ex.lines.filter((l) => l.amount > 0).length ? (
                <div className="rounded-lg bg-ink-50 px-3 py-2">
                  <div className="mb-1 text-[12px] font-bold text-ink-700">비급여 내역 (④~⑦)</div>
                  {ex.lines
                    .filter((l) => l.amount > 0)
                    .map((l) => (
                      <div key={`${l.no}-${l.key}`} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                        <span className="min-w-0 truncate text-ink-700">
                          {l.no} {l.label}
                        </span>
                        <span className="num shrink-0 text-ink-700">{won(l.amount)}</span>
                      </div>
                    ))}
                </div>
              ) : null}
              <div className="rounded-xl bg-brand-50 px-3 py-3">
                <div className="text-[12.5px] font-semibold text-brand-800">⑩ 본인부담총액 (①+⑧)</div>
                <div className="num mt-0.5 text-[22px] font-extrabold text-brand-700">{won(calc.copay + calc.extra)}</div>
                <div className="mt-0.5 text-[11.5px] text-brand-800/70">일평균 {won(perDay)} · 잔액 {won(Math.max(0, due))}</div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Btn size="sm" onClick={print}>
                  <Icon.print className="h-3.5 w-3.5" /> 내역서 출력
                </Btn>
                <Btn size="sm" onClick={() => go('m-7-1')}>
                  <Icon.doc className="h-3.5 w-3.5" /> 청구·수납
                </Btn>
              </div>
              <p className="text-[11.5px] leading-relaxed text-ink-600">
                산출 내역서에는 7-1에서 등록한 기관 직인이 자동 날인됩니다. 감경(0·8·12%)은 소득·재산 기준에 따라 공단 결정을 따릅니다.
              </p>
            </div>
          </Card>

          <Banner tone="blue">
            본인부담금은 <b>월 급여비용 × 본인부담률</b>로 계산하고, 비급여(식사재료비·상급침실료·이·미용비·간식비·기타)는 항목별로 더합니다.
            미납이 생기면 6-4 미납관리에 등록해 독촉·분납 이력을 남겨 주세요.
          </Banner>
        </div>
      </div>
    </>
  )
}

/** 1일 단가 ↔ 월 정액 */
function UnitPick({ value, onPick }: { value: FeeUnit; onPick: (u: FeeUnit) => void }) {
  return (
    <span className="flex gap-1">
      {FEE_UNITS.map((u) => (
        <button
          key={u}
          onClick={() => onPick(u)}
          className={`rounded-md border px-1.5 py-[2px] text-[11.5px] font-semibold transition ${
            value === u ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600 hover:border-brand-300'
          }`}
        >
          {u === '일' ? '1일' : '월'}
        </button>
      ))}
    </span>
  )
}
