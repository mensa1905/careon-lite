/* ────────────────────────────────────────────────────────────
 * 7-2 요양급여 수가설정 — 기관 표준 수가표
 *
 *  · 7-2 화면에서 한 번 정해 두면
 *      1-1 수급자 기본정보의 생활실(호실)  →  6번 본인부담금 청구
 *    로 이어져 비급여(식대·상급침실료·기타)가 자동 산정된다.
 *  · 수급자별로 다른 단가가 필요하면 계약서(1-1-1)에서 그 어르신만
 *    '개별 단가(custom)'로 바꿔 쓸 수 있다 — 기본은 이 표(table)를 따른다.
 *  · 기본값은 아름다운요양원(노인요양공동생활가정) 비급여 신고액과
 *    2026년 공단 고시 수가를 그대로 넣었다. 값은 7-2에서 고칠 수 있다.
 * ──────────────────────────────────────────────────────────── */

import {
  DEFAULT_FEE_KIND,
  DEFAULT_FEE_YEAR,
  FACILITY_KIND_LABEL,
  FEE_PRESETS,
  GRADE_FEES,
  SNACK_DAY_DEFAULT,
  extraMonthlyOf,
  feePresetOf,
  roomTypeOf,
  won,
  type ExtraSummary,
  type FacilityKind,
} from './fees'
import type { CareContract, ExtraCostItem, ExtraFeeItem, FeeTable, LivingRoom, MealRates, RoomTypeRate } from '../lib/types'

/** 급여일수 기본값 — 1일 단가를 월액으로 환산할 때 쓴다 */
export const DEFAULT_DAYS = 30

/** 식대 기본값 — 3식 1일 13,500원(조·중·석 각 4,500원) · 간식 1일 1,500원 */
export const DEFAULT_MEAL: MealRates = { breakfast: 4500, lunch: 4500, dinner: 4500, snack: SNACK_DAY_DEFAULT }

/** 상급침실료 기본값 — 아름다운요양원 신고액(1인실 5,000 · 2인실 4,000원/일) */
export const DEFAULT_ROOM_TYPES: RoomTypeRate[] = [
  { name: '다인실', daily: 0, note: '3·4인실 공용 — 추가비용 없음' },
  { name: '2인실', daily: 4000 },
  { name: '1인실', daily: 5000 },
]

/** 기타 비급여 기본값 — 실제 소요 시 실비로 부과한다 */
export const DEFAULT_EXTRAS: ExtraFeeItem[] = [
  { id: 'beauty', name: '이·미용비', group: 'beauty', amount: 0, unit: '월', on: true, note: '이용 시 실비' },
  { id: 'hygiene', name: '위생용품·기저귀', group: 'etc', amount: 0, unit: '월', on: false, note: '희망자만 부과' },
]

/** 기본 수가 벌 — 2027년 노인요양공동생활가정(2026.10.30 의결값) */
export const DEFAULT_PRESET = feePresetOf(DEFAULT_FEE_YEAR, DEFAULT_FEE_KIND)

export const DEFAULT_FEE_TABLE: FeeTable = {
  year: DEFAULT_FEE_YEAR,
  kind: DEFAULT_FEE_KIND,
  grades: { ...DEFAULT_PRESET.grades },
  daysPerMonth: DEFAULT_DAYS,
  meal: { ...DEFAULT_MEAL },
  roomTypes: DEFAULT_ROOM_TYPES.map((r) => ({ ...r })),
  extras: DEFAULT_EXTRAS.map((e) => ({ ...e })),
  from: DEFAULT_PRESET.from,
}

/** 수가표의 연도·기관 유형 — 저장본에 없으면 적용일에서 읽는다 */
export function yearOfTable(t?: Partial<FeeTable> | null): number {
  const y = Number(t?.year)
  if (y) return y
  const from = String(t?.from ?? '')
  const letter = /^(\d{4})/.exec(from)
  return letter ? Number(letter[1]) : DEFAULT_FEE_YEAR
}

export function kindOfTable(t?: Partial<FeeTable> | null): FacilityKind {
  return t?.kind === 'facility' ? 'facility' : 'home'
}

/** 「2027년 노인요양공동생활가정 · 적용일 2027-01-01」 — 화면에 기준으로 적는다 */
export function tableBasis(t: FeeTable): string {
  const p = feePresetOf(t.year ?? yearOfTable(t), t.kind ?? kindOfTable(t))
  return `${p.year}년 ${FACILITY_KIND_LABEL[p.kind]} · 적용일 ${t.from}`
}

const sameGrades = (a: Record<string, number> | undefined, b: Record<string, number>) =>
  Object.keys(b).every((k) => Number(a?.[k]) === Number(b[k]))

/** 저장본에 담긴 수가표를 지금 형식으로 맞춘다 — 빠진 칸은 기본값으로 채운다 */
export function ensureFeeTable(t?: Partial<FeeTable> | null): FeeTable {
  /* 7-2를 한 번도 손대지 않은 예전 저장본(2026년 값 그대로 · 저장 기록 없음)은
   * 2027년 수가로 올려 둔다 — 사용자 지시(2026-12-12) “27년 거 넣어 놔”.
   *  기관이 값을 고친 저장본은 그대로 둔다(updatedAt이 있거나 값이 다르면 손대지 않는다). */
  const legacy2026 = FEE_PRESETS.find((p) => p.key === 'home-2026')!
  const untouched = !!t && !t.year && !t.updatedAt && sameGrades(t.grades, legacy2026.grades)
  if (untouched) t = { ...t, year: DEFAULT_FEE_YEAR, kind: DEFAULT_FEE_KIND, grades: { ...DEFAULT_PRESET.grades }, from: DEFAULT_PRESET.from }

  const year = yearOfTable(t)
  const kind = kindOfTable(t)
  const preset = feePresetOf(year, kind)
  const base = preset.grades
  const grades: Record<string, number> = { ...base }
  Object.entries(t?.grades ?? {}).forEach(([k, v]) => {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) grades[k] = Math.round(n)
  })
  const roomTypes = (t?.roomTypes ?? DEFAULT_ROOM_TYPES)
    .map((r) => ({ name: String(r?.name ?? '').trim(), daily: Math.max(0, Math.round(Number(r?.daily) || 0)), note: r?.note }))
    .filter((r) => r.name)
  const extras = (t?.extras ?? DEFAULT_EXTRAS)
    .map((e, i) => ({
      id: String(e?.id ?? `x${i + 1}`),
      name: String(e?.name ?? '').trim() || `항목 ${i + 1}`,
      group: (e?.group === 'beauty' ? 'beauty' : 'etc') as ExtraFeeItem['group'],
      amount: Math.max(0, Math.round(Number(e?.amount) || 0)),
      unit: (e?.unit === '일' ? '일' : '월') as ExtraFeeItem['unit'],
      on: e?.on !== false,
      note: e?.note,
    }))
  const mealIn = t?.meal ?? DEFAULT_MEAL
  return {
    year,
    kind,
    grades,
    daysPerMonth: Math.max(1, Math.round(Number(t?.daysPerMonth) || DEFAULT_DAYS)),
    meal: {
      breakfast: Math.max(0, Math.round(Number(mealIn.breakfast) || 0)),
      lunch: Math.max(0, Math.round(Number(mealIn.lunch) || 0)),
      dinner: Math.max(0, Math.round(Number(mealIn.dinner) || 0)),
      snack: Math.max(0, Math.round(Number(mealIn.snack) || 0)),
    },
    roomTypes: roomTypes.length ? roomTypes : DEFAULT_ROOM_TYPES.map((r) => ({ ...r })),
    extras,
    from: t?.from || `${year}-01-01`,
    updatedAt: t?.updatedAt,
  }
}

/** 1일 식사재료비(④) — 조·중·석 합계 */
export function mealDayOf(t: FeeTable): number {
  return (Number(t.meal.breakfast) || 0) + (Number(t.meal.lunch) || 0) + (Number(t.meal.dinner) || 0)
}

/** 인실 유형의 1일 상급침실 차액 — 없는 유형이면 0원(다인실 취급) */
export function roomRateOf(t: FeeTable, type?: string): number {
  const key = String(type ?? '').trim()
  const hit = t.roomTypes.find((r) => r.name === key) ?? t.roomTypes.find((r) => key && r.name.includes(key))
  return hit ? Number(hit.daily) || 0 : 0
}

/** 생활실 이름 → 인실 유형. 7-3에 등록된 생활실의 유형을 먼저 보고, 없으면 이름에서 읽는다 */
export function typeOfRoom(rooms: LivingRoom[] | undefined, roomName?: string): string {
  const name = String(roomName ?? '').trim()
  if (!name) return '다인실'
  const hit = (rooms ?? []).find((r) => r.name === name)
  if (hit?.type) return hit.type
  return roomTypeOf(name)
}

/** 기타 비급여를 명세서 5줄(④⑤⑥⑦)로 묶는다 — 표(7-2) 기준 */
export function tableExtras(
  t: FeeTable,
  opts: { roomName?: string; roomType?: string; days?: number } = {},
): ExtraSummary {
  const days = Math.max(1, Math.round(Number(opts.days) || t.daysPerMonth || DEFAULT_DAYS))
  const meal = mealDayOf(t) * days
  const snack = (Number(t.meal.snack) || 0) * days
  const roomType = opts.roomType || roomTypeOf(opts.roomName)
  const roomDaily = roomRateOf(t, roomType)
  const room = roomDaily * days
  const on = (t.extras ?? []).filter((e) => e.on)
  const amountOf = (e: ExtraFeeItem) => (e.unit === '일' ? (Number(e.amount) || 0) * days : Number(e.amount) || 0)
  const beautyItems = on.filter((e) => e.group === 'beauty')
  const etcItems = on.filter((e) => e.group !== 'beauty')
  const beauty = beautyItems.reduce((a, e) => a + amountOf(e), 0)
  const other = etcItems.reduce((a, e) => a + amountOf(e), 0)
  const names = (list: ExtraFeeItem[]) =>
    list
      .filter((e) => amountOf(e) > 0)
      .map((e) => `${e.name} ${won(amountOf(e))}`)
      .join(' · ')
  const roomLabel = opts.roomName?.trim() ? `${opts.roomName.trim()} ${roomType}` : roomType

  return {
    lines: [
      { key: 'meal', no: '④', label: '식사재료비', amount: meal, hint: `${won(mealDayOf(t))} × ${days}일` },
      {
        key: 'room',
        no: '⑤',
        label: '상급침실 이용 추가비용',
        amount: room,
        hint: roomDaily ? `${roomLabel} · ${won(roomDaily)} × ${days}일` : `${roomLabel} — 해당 없음`,
      },
      { key: 'beauty', no: '⑥', label: '이·미용비', amount: beauty, hint: names(beautyItems) || '해당 없음' },
      { key: 'snack', no: '⑦', label: '간식비', amount: snack, hint: `${won(Number(t.meal.snack) || 0)} × ${days}일` },
      { key: 'other', no: '⑦', label: '기타 비급여', amount: other, hint: names(etcItems) || '해당 없음' },
    ],
    meal,
    room,
    beauty,
    snack,
    other,
    total: meal + room + beauty + snack + other,
    days,
    detailed: true,
  }
}

/** 계약서가 어느 수가를 쓰는가 — 값이 없으면 7-2 표준 수가(table) */
export function feeModeOf(c?: CareContract | null): 'table' | 'custom' {
  return c?.feeMode === 'custom' ? 'custom' : 'table'
}

/* ────────────── ⑦ 기타 실비 — 항목 + 금액 다중 입력 ──────────────
 *  · 약값 · 병원비 · 의류 구입비처럼 그 달 실제로 나간 잡비를 어르신별로 적는다.
 *  · 6-1 간편계산기와 6 본인부담금이 같은 저장칸(`${YYYY-MM}|${rid}`)을 본다.
 *  · 7-2의 표준 기타 비용(이·미용·위생용품)과는 별도로 ⑦ 기타에 더해진다.
 * ──────────────────────────────────────────────── */

export const extraCostKey = (month: string, rid: string) => `${month}|${rid}`

/** 그 어르신·그 달의 기타 실비 목록 */
export function extraCostsOf(items: Record<string, ExtraCostItem[]> | undefined, month: string, rid?: string): ExtraCostItem[] {
  if (!rid) return []
  return items?.[extraCostKey(month, rid)] ?? []
}

export function extraCostTotal(items?: ExtraCostItem[]): number {
  return (items ?? []).reduce((a, i) => a + (Number(i.amount) || 0), 0)
}

/** 비급여 ⑧에 기타 실비를 더한다 — 명세서 ⑦ 기타 줄에 항목명과 함께 합산 */
export function withExtraCosts(sum: ExtraSummary, items?: ExtraCostItem[]): ExtraSummary {
  const add = extraCostTotal(items)
  if (!add) return sum
  const names = (items ?? []).filter((i) => Number(i.amount) > 0).map((i) => `${i.name || '기타'} ${won(i.amount)}`).join(' · ')
  return {
    ...sum,
    other: sum.other + add,
    total: sum.total + add,
    lines: sum.lines.map((l) =>
      l.key === 'other'
        ? { ...l, amount: l.amount + add, hint: [l.hint && l.hint !== '해당 없음' ? l.hint : '', names].filter(Boolean).join(' · ') }
        : l,
    ),
  }
}

/** 계약에 적용되는 비급여 — 'table'이면 7-2 표준, 'custom'이면 계약서의 개별 단가 */
export function contractExtras(
  c: CareContract | undefined,
  t: FeeTable,
  opts: { roomName?: string; roomType?: string; days?: number } = {},
): ExtraSummary {
  const days = Math.max(1, Math.round(Number(opts.days ?? c?.daysPerMonth) || t.daysPerMonth || DEFAULT_DAYS))
  if (feeModeOf(c) === 'custom') return extraMonthlyOf(c ?? {}, days)
  return tableExtras(t, { roomName: opts.roomName, roomType: opts.roomType || typeOfRoom(undefined, opts.roomName), days })
}

/** 계약에 적용되는 1일 급여수가 */
export function contractDaily(c: CareContract | undefined, t: FeeTable): number {
  const grade = c?.grade ?? '3등급'
  const tableDaily = Number(t.grades[grade]) || 0
  if (feeModeOf(c) === 'custom') return Number(String(c?.dailyFee ?? '').replace(/[^\d]/g, '')) || tableDaily
  return tableDaily || Number(String(c?.dailyFee ?? '').replace(/[^\d]/g, '')) || 0
}

/** 표준 수가를 계약서의 개별 칸으로 옮겨 적는다 — '개별 단가'로 바꿀 때 시작값 */
export function tableToContractPatch(
  t: FeeTable,
  opts: { grade?: string; roomName?: string; roomType?: string; days?: number },
): Partial<CareContract> {
  const days = Math.max(1, Math.round(Number(opts.days) || t.daysPerMonth || DEFAULT_DAYS))
  const roomType = opts.roomType || typeOfRoom(undefined, opts.roomName)
  const roomDaily = roomRateOf(t, roomType)
  const beauty = (t.extras ?? []).filter((e) => e.on && e.group === 'beauty')
  const etc = (t.extras ?? []).filter((e) => e.on && e.group !== 'beauty')
  const monthly = (list: ExtraFeeItem[]) =>
    list.reduce((a, e) => a + (e.unit === '일' ? (Number(e.amount) || 0) * days : Number(e.amount) || 0), 0)
  const beautySum = monthly(beauty)
  const etcSum = monthly(etc)
  const ex = mealDayOf(t) * days + (Number(t.meal.snack) || 0) * days + roomDaily * days + beautySum + etcSum
  return {
    grade: opts.grade,
    dailyFee: String(Number(t.grades[opts.grade ?? '3등급']) || 0),
    daysPerMonth: String(days),
    roomType,
    roomFee: String(roomDaily * days),
    roomUnit: '월',
    mealFee: String(mealDayOf(t)),
    mealUnit: '일',
    snackFee: String(Number(t.meal.snack) || 0),
    snackUnit: '일',
    beautyFee: String(beautySum),
    otherExtraFee: String(etcSum),
    extraNote: etc.map((e) => e.name).join('·'),
    extraFee: String(ex),
  }
}

/** 7-3 생활실 목록이 비어 있으면 수급자의 생활실 이름에서 만들어 준다 */
export function roomsFromResidents(residents: { room?: string }[] = []): LivingRoom[] {
  const count = new Map<string, number>()
  residents.forEach((r) => {
    const name = String(r.room ?? '').trim()
    if (name) count.set(name, (count.get(name) ?? 0) + 1)
  })
  const bedsOfName = (name: string) => {
    const m = name.match(/(\d)\s*인실/)
    return m ? Math.max(1, Number(m[1])) : 1
  }
  const seen = new Map<string, LivingRoom>()
  residents.forEach((r, i) => {
    const name = String(r.room ?? '').trim()
    if (!name || seen.has(name)) return
    seen.set(name, {
      id: `rm${i + 1}`,
      name,
      type: roomTypeOf(name),
      beds: Math.max(bedsOfName(name), count.get(name) ?? 1),
      use: '사용',
      memo: '',
    })
  })
  return Array.from(seen.values())
}

/**
 * 7-3 생활실 목록을 지금 형식으로 맞춘다.
 *  · 저장본에 rooms가 있으면 그대로 쓴다(비어 있어도 다시 만들지 않는다 — 지운 방이 되살아나지 않게).
 *  · 없으면 예전 7-3 기록(m-9-2)·수급자 생활실에서 한 번만 만들어 준다.
 */
export function ensureRooms(
  rooms: LivingRoom[] | undefined,
  legacyRows: { id?: string; values?: Record<string, string> }[] | undefined,
  residents: { room?: string }[] | undefined,
): LivingRoom[] {
  const norm = (r: LivingRoom, i: number): LivingRoom => ({
    id: String(r?.id || `rm${i + 1}`),
    name: String(r?.name ?? '').trim(),
    type: String(r?.type ?? '').trim() || roomTypeOf(String(r?.name ?? '')),
    beds: Math.max(1, Math.round(Number(r?.beds) || 1)),
    use: String(r?.use ?? '사용') || '사용',
    memo: r?.memo ?? '',
  })
  if (Array.isArray(rooms)) return rooms.map(norm).filter((r) => r.name)
  const fromRecords = (legacyRows ?? [])
    .map((row, i) =>
      norm(
        {
          id: String(row?.id ?? `rmL${i + 1}`),
          name: String(row?.values?.room ?? ''),
          type: roomTypeOf(String(row?.values?.room ?? '')),
          beds: Number(row?.values?.beds) || 1,
          use: String(row?.values?.use ?? '사용'),
          memo: row?.values?.memo ?? '',
        },
        i,
      ),
    )
    .filter((r) => r.name)
  if (fromRecords.length) return fromRecords
  return roomsFromResidents(residents ?? [])
}

/** 표준 수가표 한 줄 요약 — 1-1·계약서 화면에 근거로 보여 준다 */
export function rateHint(t: FeeTable, roomName?: string): string {
  const type = typeOfRoom(undefined, roomName)
  const roomDaily = roomRateOf(t, type)
  return `${type} 1일 ${won(roomDaily)} · 식대 1일 ${won(mealDayOf(t))} · 간식 1일 ${won(Number(t.meal.snack) || 0)}`
}
