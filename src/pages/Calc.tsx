import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Banner, Btn, Card, CardHead, Field, Icon, Inp, Pick, Stat } from '../components/ui'
import { PrintPage } from '../components/PrintDocs'
import {
  COPAY_PRESETS,
  copayLabel,
  extraMonthlyOf,
  feeBreakdown,
  feeOfGrade,
  FEE_PRESETS,
  GRADE_NAMES,
  roomTypeLabel,
  won,
} from '../data/fees'
import {
  ensureFeeTable,
  extraCostKey,
  extraCostTotal,
  mealDayOf,
  roomRateOf,
  tableBasis,
  typeOfRoom,
  withExtraCosts,
} from '../data/rateTable'
import type { ExtraCostItem } from '../lib/types'
import { fmtKoFull, todayISO } from '../lib/date'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 6-1 본인부담금 간편계산기
 *  · 구조: 수가(7-2 장기요양급여) → 본인부담금 + 비급여(식대 + 간식비 + 상급침실료 + 기타 실비)
 *  · 두 가지 모드
 *     ① 어르신 정보(1-1)에서 불러오기 — 그 어르신의 등급·본인부담률·호실(상급침실료)을 그대로 쓴다.
 *     ② 직접 계산 — 등급·본인부담률·인실 구분을 직접 골라 시뮬레이션한다.
 *  · 수가·식대·간식·상급침실료는 7-2 요양급여 수가설정을 실시간으로 읽는다(값을 직접 고칠 수도 있다).
 *  · 기타 실비(약값·병원비·의류 구입비 등)는 항목 + 금액으로 여러 건 적어 ⑦ 기타에 합산한다.
 *    어르신 모드에서는 6번 본인부담금과 같은 저장칸(`${YYYY-MM}|${수급자}`)을 본다.
 * ──────────────────────────────────────────────────────────── */

type Overrides = {
  daily?: string
  meal?: string
  snack?: string
  beauty?: string
  other?: string
  roomFee?: string
}

const ROOM_TYPES = ['다인실', '2인실', '1인실'] as const

export function CalcPage() {
  const { state, update, printDoc, go, setRid } = useStore()
  const today = todayISO()
  const table = useMemo(() => ensureFeeTable(state.feeTable), [state.feeTable])
  const preset = FEE_PRESETS.find((p) => p.year === (table.year ?? 0) && p.kind === (table.kind ?? 'home'))

  const [mode, setMode] = useState<'resident' | 'direct'>('resident')
  const [pickRid, setPickRid] = useState('')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [grade, setGrade] = useState('3등급')
  const [days, setDays] = useState(String(table.daysPerMonth))
  const [rate, setRate] = useState('20')
  const [roomType, setRoomType] = useState<string>('다인실')
  const [ov, setOv] = useState<Overrides>({})
  const [paid, setPaid] = useState('0')
  /** 직접 계산 모드의 기타 실비 — 저장하지 않는다 */
  const [simItems, setSimItems] = useState<ExtraCostItem[]>([])

  const resident = mode === 'resident' ? state.residents.find((r) => r.id === pickRid) : undefined
  const contract = resident ? state.contracts[resident.id] : undefined
  const alive = state.residents.filter((r) => r.status !== '퇴소')

  /* ── 7-2 수가표에서 읽은 기본값 ── */
  const gradeDaily = Number(table.grades[grade]) || feeOfGrade(grade).daily
  const mealDay = mealDayOf(table)
  const snackDay = Number(table.meal.snack) || 0
  const onExtras = (table.extras ?? []).filter((e) => e.on)
  const monthlyOf = (list: typeof onExtras) =>
    list.reduce((a, e) => a + (e.unit === '일' ? (Number(e.amount) || 0) * (Number(days) || 30) : Number(e.amount) || 0), 0)
  const beautyDay = monthlyOf(onExtras.filter((e) => e.group === 'beauty'))
  const otherDay = monthlyOf(onExtras.filter((e) => e.group !== 'beauty'))
  const etcNames = onExtras.filter((e) => e.group !== 'beauty' && (Number(e.amount) || 0) > 0).map((e) => e.name).join('·')

  const daily = ov.daily !== undefined ? Number(ov.daily) || 0 : gradeDaily
  const roomDaily = ov.roomFee !== undefined ? Number(ov.roomFee) || 0 : roomRateOf(table, roomType)
  const mealNow = ov.meal !== undefined ? Number(ov.meal) || 0 : mealDay
  const snackNow = ov.snack !== undefined ? Number(ov.snack) || 0 : snackDay
  const beautyNow = ov.beauty !== undefined ? Number(ov.beauty) || 0 : beautyDay
  const otherNow = ov.other !== undefined ? Number(ov.other) || 0 : otherDay

  /* ── 기타 실비(항목 + 금액) ── */
  const items: ExtraCostItem[] = mode === 'resident' && resident ? state.extraCosts?.[extraCostKey(month, resident.id)] ?? [] : simItems
  const setItems = (next: ExtraCostItem[]) => {
    if (mode === 'resident' && resident) {
      update((d) => {
        d.extraCosts = { ...(d.extraCosts ?? {}), [extraCostKey(month, resident.id)]: next }
      })
    } else {
      setSimItems(next)
    }
  }
  const itemsTotal = extraCostTotal(items)

  const ex = useMemo(() => {
    const base = extraMonthlyOf(
      {
        mealFee: String(mealNow),
        mealUnit: '일',
        snackFee: String(snackNow),
        snackUnit: '일',
        roomFee: String(roomDaily),
        roomUnit: '일',
        roomType,
        beautyFee: String(beautyNow),
        otherExtraFee: String(otherNow),
        extraNote: etcNames,
        daysPerMonth: days,
      },
      Number(days) || 30,
    )
    return withExtraCosts(base, items)
  }, [mealNow, snackNow, roomDaily, roomType, beautyNow, otherNow, etcNames, days, items])

  const calc = useMemo(() => feeBreakdown({ daily, days, copayRate: rate, extra: ex.total }), [daily, days, rate, ex.total])
  const balance = Number(paid) || 0
  const due = calc.copay + calc.extra - balance
  const perDay = Number(days) ? Math.round((calc.copay + calc.extra) / Number(days)) : 0

  /* ── 어르신을 고르면 1-1의 등급·본인부담률·호실을 그대로 가져온다 ── */
  const loadResident = (rid: string) => {
    setPickRid(rid)
    const r = state.residents.find((x) => x.id === rid)
    if (!r) return
    const c = state.contracts[rid]
    setRid(rid)
    setGrade(r.grade)
    setRate(String(r.copayRate ?? c?.copayRate ?? 20))
    setDays(String(c?.daysPerMonth || table.daysPerMonth))
    setRoomType(typeOfRoom(state.rooms, r.room))
    /* 계약서가 '개별 단가'면 그 값을, 7-2 표준 수가면 표를 따른다 */
    setOv(c?.feeMode === 'custom' && Number(String(c?.dailyFee ?? '').replace(/[^\d]/g, '')) > 0 ? { daily: String(c?.dailyFee ?? '') } : {})
  }

  const switchMode = (m: 'resident' | 'direct') => {
    setMode(m)
    if (m === 'direct') {
      setPickRid('')
      setOv({})
    }
  }

  const print = () =>
    printDoc(
      <PrintPage title="본인부담금 산출 내역서" sub={`${state.orgInfo.name} · ${fmtKoFull(today)}`}>
        <table className="w-full border-collapse text-[10.5px]">
          <tbody>
            <tr>
              <th className="w-[104px] border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">대상</th>
              <td className="border border-neutral-500 px-2 py-1.5">
                {resident ? `${resident.name} (${resident.grade} · ${resident.room || '생활실 미배정'})` : '수급자 (가상)'} · {grade} · {days}일 · {month}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">수가 기준</th>
              <td className="border border-neutral-500 px-2 py-1.5">
                {tableBasis(table)} · 일당 {won(daily)} × {days}일 = {won(calc.total)} (③ 급여 계)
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
            {items.map((it) => (
              <tr key={it.id}>
                <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">⑦ 기타 실비</th>
                <td className="border border-neutral-500 px-2 py-1.5">
                  {it.name || '기타'} · {won(it.amount)}
                  {it.note ? <span className="text-[8.6px] text-neutral-500"> ({it.note})</span> : null}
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
          수가는 {tableBasis(table)} 기준입니다.
          {preset && !preset.confirmed ? ' 2027년 금액은 2026. 10. 30. 장기요양위원회 의결값으로, 개정 고시가 나오면 원문과 대조해 주세요.' : ''}
          실제 청구·납부 금액은 공단 청구 결과와 기관 회계 기준에 따라 확정됩니다.
        </p>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="6-1"
        title="본인부담금 간편계산기"
        desc="수가(7-2 요양급여)에서 본인부담금과 비급여(식대·간식비·상급침실료·기타 실비)를 계산합니다. 어르신 정보(1-1)를 불러오면 그분의 등급·본인부담률·호실이 그대로 적용되고, 어르신 없이 직접 골라 계산할 수도 있습니다."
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

          {/* 모드 — 어르신 정보 / 직접 계산 */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-100 px-5 py-2.5">
            {(
              [
                ['resident', '어르신 정보에서 불러오기'],
                ['direct', '직접 계산(시뮬레이션)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => switchMode(k)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition',
                  mode === k ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                )}
              >
                {label}
              </button>
            ))}
            <span className="ml-auto text-[11.5px] text-ink-600">
              수가 기준 — {tableBasis(table)}
              {preset && !preset.confirmed ? ' (고시 개정 전 의결값)' : ''}
            </span>
          </div>

          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {mode === 'resident' ? (
              <>
                <Field
                  label="어르신 (1-1 수급자 기본정보)"
                  className="sm:col-span-2"
                  hint="고르면 그분의 등급·본인부담률·호실(1인실·2인실)이 그대로 들어가고, 기타 실비도 6번과 같은 장부를 봅니다."
                >
                  <Pick
                    value={pickRid}
                    ariaLabel="어르신 선택"
                    onPick={loadResident}
                    options={alive.map((r) => ({ value: r.id, label: `${r.name} (${r.grade} · ${r.room || '생활실 미배정'} · ${r.copayRate ?? 20}%)` }))}
                  />
                </Field>
                <Field label="적용 월" hint="그 달의 기타 실비를 6번 본인부담금과 함께 씁니다.">
                  <Inp type="month" value={month} onChange={setMonth} />
                </Field>
                {resident ? (
                  <Field label="불러온 값">
                    <span className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-700">
                      <span className="rounded bg-ink-50 px-1.5 py-[1px] font-semibold">{resident.grade}</span>
                      <span className="rounded bg-ink-50 px-1.5 py-[1px] font-semibold">{copayLabel(rate)}</span>
                      <span className="rounded bg-ink-50 px-1.5 py-[1px] font-semibold">
                        {resident.room || '생활실 미배정'} · {roomTypeLabel(roomType)}
                      </span>
                    </span>
                  </Field>
                ) : (
                  <Field label="불러온 값">
                    <span className="text-[12.5px] text-ink-600">어르신을 고르면 자동으로 채워집니다.</span>
                  </Field>
                )}
              </>
            ) : (
              <Field label="적용 월" className="sm:col-span-2" hint="직접 계산 모드의 기타 실비는 저장하지 않습니다.">
                <Inp type="month" value={month} onChange={setMonth} />
              </Field>
            )}

            <Field label="인정등급">
              <Pick
                value={grade}
                ariaLabel="인정등급"
                onPick={(v) => {
                  setGrade(v)
                  setOv((o) => ({ ...o, daily: undefined }))
                }}
                options={GRADE_NAMES.map((g) => ({ value: g, label: g, hint: `일당 ${won(Number(table.grades[g]) || feeOfGrade(g).daily)}` }))}
              />
            </Field>
            <Field
              label="일당 수가"
              hint={
                ov.daily !== undefined
                  ? `직접 입력값입니다 — 7-2 ${grade} 수가는 ${won(gradeDaily)}`
                  : `7-2 수가설정의 ${grade} 1일 수가`
              }
            >
              <span className="flex items-center gap-1.5">
                <Inp
                  value={ov.daily ?? String(gradeDaily)}
                  onChange={(v) => setOv((o) => ({ ...o, daily: v === '' ? undefined : v.replace(/[^\d]/g, '') }))}
                />
                {ov.daily !== undefined ? (
                  <button onClick={() => setOv((o) => ({ ...o, daily: undefined }))} className="shrink-0 text-[11.5px] font-semibold text-brand-700 underline">
                    7-2 값
                  </button>
                ) : null}
              </span>
            </Field>
            <Field label="급여일수 (월)" hint={`7-2 기본 ${table.daysPerMonth}일`}>
              <Inp value={days} onChange={(v) => setDays(v.replace(/[^\d]/g, ''))} />
            </Field>
            <Field label="본인부담률" hint="일반 20% · 감경 12%·8% · 기초 0% (어르신마다 다릅니다)">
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

            <Field label="⑤ 상급침실료" hint={`${roomTypeLabel(roomType)} · 1일 ${won(roomDaily)} × ${days}일`}>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  {ROOM_TYPES.map((type) => {
                    const r = roomRateOf(table, type)
                    const on = roomType === type && ov.roomFee === undefined
                    return (
                      <button
                        key={type}
                        onClick={() => {
                          setRoomType(type)
                          setOv((o) => ({ ...o, roomFee: undefined }))
                        }}
                        className={cn(
                          'rounded-lg border px-2 py-[3px] text-[12.5px] font-semibold transition',
                          on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                        )}
                        title={`${roomTypeLabel(type)} · 1일 ${won(r)}`}
                      >
                        {roomTypeLabel(type)}
                        <span className="ml-1 text-[11px] font-normal text-ink-600">{r ? won(r) : '0원'}</span>
                      </button>
                    )
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <Inp
                    value={ov.roomFee ?? String(roomDaily)}
                    onChange={(v) => setOv((o) => ({ ...o, roomFee: v === '' ? undefined : v.replace(/[^\d]/g, '') }))}
                    className="w-[92px] text-right"
                  />
                  <span className="text-[12px] text-ink-600">원 / 1일</span>
                  {ov.roomFee !== undefined ? (
                    <button onClick={() => setOv((o) => ({ ...o, roomFee: undefined }))} className="text-[11.5px] font-semibold text-brand-700 underline">
                      7-2 값
                    </button>
                  ) : null}
                </div>
              </div>
            </Field>
            <Field label="④ 식사재료비" hint={`1일 ${won(mealDay)} × ${days}일${ov.meal !== undefined ? ' — 직접 입력값' : ' (7-2 조·중·석 합계)'}`}>
              <div className="flex items-center gap-1.5">
                <Inp
                  value={ov.meal ?? String(mealDay)}
                  onChange={(v) => setOv((o) => ({ ...o, meal: v === '' ? undefined : v.replace(/[^\d]/g, '') }))}
                  className="w-[92px] text-right"
                />
                <span className="text-[12px] text-ink-600">원 / 1일</span>
                {ov.meal !== undefined ? (
                  <button onClick={() => setOv((o) => ({ ...o, meal: undefined }))} className="text-[11.5px] font-semibold text-brand-700 underline">
                    7-2 값
                  </button>
                ) : null}
              </div>
            </Field>
            <Field label="⑦ 간식비" hint={`1일 ${won(snackDay)} × ${days}일${ov.snack !== undefined ? ' — 직접 입력값' : ' (7-2 간식 단가)'}`}>
              <div className="flex items-center gap-1.5">
                <Inp
                  value={ov.snack ?? String(snackDay)}
                  onChange={(v) => setOv((o) => ({ ...o, snack: v === '' ? undefined : v.replace(/[^\d]/g, '') }))}
                  className="w-[92px] text-right"
                />
                <span className="text-[12px] text-ink-600">원 / 1일</span>
                {ov.snack !== undefined ? (
                  <button onClick={() => setOv((o) => ({ ...o, snack: undefined }))} className="text-[11.5px] font-semibold text-brand-700 underline">
                    7-2 값
                  </button>
                ) : null}
              </div>
            </Field>
            <Field label="⑥ 이·미용비" hint={`월 정액${ov.beauty !== undefined ? ' — 직접 입력값' : ' (7-2 기타 비용)'}`}>
              <span className="flex items-center gap-1.5">
                <Inp
                  value={ov.beauty ?? String(beautyNow)}
                  onChange={(v) => setOv((o) => ({ ...o, beauty: v === '' ? undefined : v.replace(/[^\d]/g, '') }))}
                  className="w-[92px] text-right"
                />
                <span className="text-[12.5px] text-ink-600">원</span>
              </span>
            </Field>
            <Field label="⑦ 기타 비급여" hint={etcNames ? `${etcNames} (7-2 기타 비용 · 실비는 아래에서 따로)` : '7-2에 부과로 켜 둔 기타 항목'}>
              <span className="flex items-center gap-1.5">
                <Inp
                  value={ov.other ?? String(otherNow)}
                  onChange={(v) => setOv((o) => ({ ...o, other: v === '' ? undefined : v.replace(/[^\d]/g, '') }))}
                  className="w-[92px] text-right"
                />
                <span className="text-[12.5px] text-ink-600">원</span>
              </span>
            </Field>

            {/* 기타 실비 — 항목 + 금액 다중 입력 */}
            <div className="sm:col-span-2 rounded-xl border border-ink-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 bg-ink-50/70 px-3 py-2">
                <div className="text-[12.5px] font-bold text-ink-800">
                  ⑦ 기타 실비 — 항목 + 금액
                  <span className="ml-1.5 font-normal text-ink-600">
                    약값 · 병원비 · 의류 구입비 등 실제 나간 비용을 여러 건 적으면 ⑧ 비급여와 ⑩ 총액에 바로 더해집니다
                  </span>
                </div>
                <span className="flex items-center gap-2">
                  <b className="num text-[13px] text-ink-900">{won(itemsTotal)}</b>
                  <Btn size="xs" onClick={() => setItems([...items, { id: `ec${Date.now()}`, name: '', amount: 0 }])}>
                    <Icon.plus className="h-3 w-3" /> 항목 추가
                  </Btn>
                </span>
              </div>
              {items.length ? (
                <div className="divide-y divide-ink-100">
                  {items.map((it, i) => (
                    <div key={it.id} className="flex flex-wrap items-center gap-1.5 px-3 py-1.5">
                      <Inp
                        value={it.name}
                        onChange={(v) => setItems(items.map((x, j) => (j === i ? { ...x, name: v } : x)))}
                        placeholder="항목명 — 예) 약값"
                        ariaLabel="기타 실비 항목명"
                        className="min-w-0 flex-1"
                      />
                      <Inp
                        value={String(it.amount || '')}
                        onChange={(v) => setItems(items.map((x, j) => (j === i ? { ...x, amount: Number(v.replace(/[^\d]/g, '')) || 0 } : x)))}
                        placeholder="0"
                        ariaLabel="기타 실비 금액"
                        className="w-[96px] text-right"
                      />
                      <span className="text-[12px] text-ink-600">원</span>
                      <Inp
                        value={it.note ?? ''}
                        onChange={(v) => setItems(items.map((x, j) => (j === i ? { ...x, note: v } : x)))}
                        placeholder="날짜·메모"
                        ariaLabel="기타 실비 메모"
                        className="w-[110px]"
                      />
                      <Btn size="xs" onClick={() => setItems(items.filter((_, j) => j !== i))} title="이 항목 삭제">
                        삭제
                      </Btn>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-3 py-2.5 text-[12px] text-ink-600">
                  {mode === 'resident' ? '이 어르신·이 달에 등록된 기타 실비가 없습니다.' : '등록된 기타 실비가 없습니다 — [항목 추가]로 적어 보세요.'}
                </div>
              )}
              <div className="border-t border-ink-100 px-3 py-1.5 text-[11.5px] leading-relaxed text-ink-600">
                {mode === 'resident' && resident
                  ? `6번 본인부담금(${month})의 ⑦ 기타 실비와 같은 장부입니다 — 어느 화면에서 고쳐도 함께 바뀝니다.`
                  : '직접 계산 모드의 기타 실비는 계산에만 쓰고 저장하지 않습니다.'}
              </div>
            </div>

            <Field label="기납부액">
              <Inp value={paid} onChange={(v) => setPaid(v.replace(/[^\d]/g, ''))} />
            </Field>
            <div className="sm:col-span-2 rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
              급여 ①은 <b>7-2 1일 수가 × 급여일수 × 본인부담률</b>, 비급여 ⑧은 <b>④ 식사재료비 + ⑤ 상급침실료 + ⑥ 이·미용비 + ⑦ 간식비·기타(실비 포함)</b>로 계산합니다.
              7-2 수가설정·7-1 상급침실료를 고치면 이 화면도 바로 새 값으로 계산합니다. 6번 본인부담금 청구도 같은 값을 씁니다.
            </div>
          </div>

          <CardHead title="등급별 비교" sub={`${days || 30}일 · 본인부담 20% 기준 (7-2 수가)`} icon={<Icon.history />} />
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
                {GRADE_NAMES.map((g) => {
                  const d = Number(table.grades[g]) || feeOfGrade(g).daily
                  const c = feeBreakdown({ daily: d, days: 30, copayRate: 20 })
                  return (
                    <tr key={g} className={`border-b border-ink-100 ${g === grade ? 'bg-brand-50/50' : ''}`}>
                      <td className="px-3 py-1.5 font-semibold text-ink-800">{g}</td>
                      <td className="num px-3 py-1.5 text-ink-700">{won(d)}</td>
                      <td className="num px-3 py-1.5 text-ink-700">{won(c.total)}</td>
                      <td className="num px-3 py-1.5 font-bold text-warn-700">{won(c.copay)}</td>
                      <td className="num px-3 py-1.5 text-ink-700">{won(c.copay / 30)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="px-3 pb-3 text-[11.5px] leading-relaxed text-ink-600">
            공동생활가정은 인지지원등급 시설급여가 없어 3~5등급과 같은 금액으로 둡니다. 7-2에서 값을 고치면 이 표도 함께 바뀝니다.
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHead
              title="계산 결과"
              sub={`${grade} · ${days}일 · ${copayLabel(rate)}${resident ? ` · ${resident.name}` : ''}`}
              icon={<Icon.check />}
            />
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
              <div className="rounded-lg bg-ink-50 px-3 py-2">
                <div className="mb-1 flex items-center justify-between text-[12px] font-bold text-ink-700">
                  <span>비급여 내역 (④~⑦)</span>
                  <span className="num">{won(calc.extra)}</span>
                </div>
                {ex.lines.map((l) => (
                  <div key={`${l.no}-${l.key}`} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="min-w-0 truncate text-ink-700">
                      {l.no} {l.label}
                    </span>
                    <span className="num shrink-0 text-ink-700">{won(l.amount)}</span>
                  </div>
                ))}
                {items.map((it) => (
                  <div key={it.id} className="flex items-baseline justify-between gap-2 pl-4 text-[12px] text-ink-600">
                    <span className="min-w-0 truncate">· {it.name || '기타 실비'}{it.note ? ` · ${it.note}` : ''}</span>
                    <span className="num shrink-0">{won(it.amount)}</span>
                  </div>
                ))}
              </div>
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
            본인부담금은 <b>수가 × 급여일수 × 본인부담률</b>로 계산하고, 비급여(식대·간식비·상급침실료·기타 실비)는 항목별로 더합니다.
            미납이 생기면 6-4 미납관리에 등록해 독촉·분납 이력을 남겨 주세요.
          </Banner>
        </div>
      </div>
    </>
  )
}
