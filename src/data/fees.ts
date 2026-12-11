/* ────────────────────────────────────────────────────────────
 * 2026년 노인장기요양보험 시설급여 수가 — 노인요양공동생활가정
 *  · 장기요양급여 제공기준 및 급여비용 산정방법 등에 관한 고시(제44조제2항)
 *    1등급 74,590원 · 2등급 69,210원 · 3~5등급 63,800원 (2026-01-01 시행)
 *  · 공동생활가정은 인지지원등급 시설급여가 없어 3~5등급과 같은 값을 둔다.
 *  · 7-2 요양급여 수가설정에서 기관 실정에 맞게 고칠 수 있고, 그 값이 1-1·6번에 쓰인다.
 *  · 본인부담률 감경(0·6·8·12%)과 일반(20%), 초과(40·60%)를 함께 둔다.
 * ──────────────────────────────────────────────────────────── */

export interface GradeFee {
  grade: string
  /** 1일당 시설급여 수가(원) */
  daily: number
  /** 월 평균 급여일수 */
  days: number
}

export const GRADE_FEES: GradeFee[] = [
  { grade: '1등급', daily: 74590, days: 30 },
  { grade: '2등급', daily: 69210, days: 30 },
  { grade: '3등급', daily: 63800, days: 30 },
  { grade: '4등급', daily: 63800, days: 30 },
  { grade: '5등급', daily: 63800, days: 30 },
  { grade: '인지지원등급', daily: 63800, days: 30 },
]

export const COPAY_RATES = ['0', '6', '8', '12', '20', '40', '60']

/** 본인부담률 고르기 — 일반 20% · 감경 12%·8% · 기초 0% (그 밖의 비율은 직접 입력) */
export const COPAY_PRESETS: { value: string; label: string; caption: string }[] = [
  { value: '20', label: '20%', caption: '일반' },
  { value: '12', label: '12%', caption: '감경' },
  { value: '8', label: '8%', caption: '감경' },
  { value: '0', label: '0%', caption: '기초' },
]

/** 본인부담률 이름 — 명세서·계약서에 「일반 20%」처럼 적는다 */
export function copayLabel(rate: number | string): string {
  const r = Number(rate) || 0
  if (r === 20) return '일반 20%'
  if (r === 12) return '감경 12%'
  if (r === 8) return '감경 8%'
  if (r === 6) return '감경 6%'
  if (r === 0) return '기초 0%'
  if (r === 40 || r === 60) return `초과 ${r}%`
  return `${r}%`
}

export const feeOfGrade = (grade: string): GradeFee => GRADE_FEES.find((g) => g.grade === grade) ?? GRADE_FEES[2]

export const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`

export interface FeeLine {
  label: string
  amount: number
  /** 설명·산식 */
  hint?: string
}

/** 계약·계산기 공통 — 월 급여비용과 본인부담 분해 */
export function feeBreakdown(input: {
  daily: number | string
  days: number | string
  copayRate: number | string
  extra?: number | string
}): { lines: FeeLine[]; total: number; benefit: number; copay: number; extra: number } {
  const daily = Number(input.daily) || 0
  const days = Number(input.days) || 0
  const rate = Number(input.copayRate) || 0
  const extra = Number(input.extra) || 0
  const total = daily * days
  const copay = Math.round((total * rate) / 100)
  const benefit = total - copay
  return {
    total,
    benefit,
    copay,
    extra,
    lines: [
      { label: '③ 월 급여비용', amount: total, hint: `${won(daily)} × ${days}일` },
      { label: `② 공단부담금(${100 - rate}%)`, amount: benefit, hint: '월 급여비용 − 본인부담금' },
      { label: `① 본인부담금(${rate}%)`, amount: copay, hint: '월 급여비용 × 본인부담률' },
      { label: '⑧ 비급여 계', amount: extra, hint: '④ 식사재료비 + ⑤ 상급침실료 + ⑥ 이·미용비 + ⑦ 간식비·기타' },
      { label: '⑩ 본인부담총액', amount: copay + extra, hint: '① 본인부담금 + ⑧ 비급여' },
    ],
  }
}

/* ════════════════════════════════════════════════════════════
 * 비급여 세부 항목 — 「노인장기요양보험법 시행규칙 [별지 제24호서식]
 * 장기요양급여비용 명세서」의 항목 번호를 그대로 쓴다.
 *   ④ 식사재료비 · ⑤ 상급침실 이용에 따른 추가비용 · ⑥ 이·미용비
 *   ⑦ 기타(간식비 포함)
 *  · 급여(① 본인부담금 · ② 공단부담금 · ③ 급여 계)는 등급·일수·본인부담률로 계산한다.
 * ──────────────────────────────────────────────────────────── */

export type FeeUnit = '월' | '일'

export const FEE_UNITS: FeeUnit[] = ['일', '월']

/** 계약(CareContract)에 담기는 비급여 입력값 */
export interface ExtraTerms {
  /** 상급침실 구분 — 다인실 · 2인실 · 1인실 · 직접입력 */
  roomType?: string
  /** ⑤ 상급침실 이용에 따른 추가비용 */
  roomFee?: string
  roomUnit?: FeeUnit
  /** ④ 식사재료비(식대) */
  mealFee?: string
  mealUnit?: FeeUnit
  /** ⑦ 간식비 */
  snackFee?: string
  snackUnit?: FeeUnit
  /** ⑥ 이·미용비 */
  beautyFee?: string
  /** ⑦ 기타 비급여 */
  otherExtraFee?: string
  /** 기타 비급여 항목명 — 예) 기저귀·위생소모품 */
  extraNote?: string
  /** ⑧ 비급여 계(월) — 세부 항목 합계를 자동으로 담는다 */
  extraFee?: string
  /** 월 급여일수 — 1일 단가를 월액으로 환산할 때 쓴다 */
  daysPerMonth?: string
}

/** 상급침실 선택 — 방 구분을 고르면 월 금액이 함께 들어간다(금액은 직접 고칠 수 있다)
 *  · 아름다운요양원 비급여 신고액 — 1인실 1일 5,000원 · 2인실 1일 4,000원 (30일 = 150,000 / 120,000) */
export const ROOM_PRESETS: { value: string; label: string; monthly: number }[] = [
  { value: '다인실', label: '다인실', monthly: 0 },
  { value: '2인실', label: '2인실', monthly: 120000 },
  { value: '1인실', label: '1인실', monthly: 150000 },
]

/** 1일 단가 기본값 — 아름다운요양원 비급여 신고액(식재료비 3식 13,500원 · 간식 1,500원) */
export const MEAL_DAY_DEFAULT = 13500
export const SNACK_DAY_DEFAULT = 1500

/** 생활실 이름에서 상급침실 구분을 읽는다 — '201호 1인실' → '1인실' */
export function roomTypeOf(room?: string): string {
  if (!room) return '다인실'
  if (room.includes('1인실')) return '1인실'
  if (room.includes('2인실')) return '2인실'
  return '다인실'
}

const numOf = (v?: string | number) => (v === undefined || v === null ? 0 : Number(String(v).replace(/[^\d]/g, '')) || 0)

/** 세부 칸이 한 번이라도 저장된 계약인가 — 예전 저장본(extraFee만 있음)과 구분한다 */
export function hasExtraTerms(c: ExtraTerms): boolean {
  return (
    c.roomFee !== undefined ||
    c.mealFee !== undefined ||
    c.snackFee !== undefined ||
    c.beautyFee !== undefined ||
    c.otherExtraFee !== undefined
  )
}

export interface ExtraLine {
  key: 'meal' | 'room' | 'beauty' | 'snack' | 'other'
  /** 명세서 항목 번호 */
  no: string
  label: string
  amount: number
  hint: string
}

export interface ExtraSummary {
  lines: ExtraLine[]
  meal: number
  room: number
  beauty: number
  snack: number
  other: number
  /** ⑧ 비급여 계(월) */
  total: number
  days: number
  /** 세부 칸이 있는 계약인지 */
  detailed: boolean
}

/**
 * 비급여 월 금액을 항목별로 계산한다.
 *  · 1일 단가로 넣은 칸은 월 급여일수를 곱한다.
 *  · 세부 칸이 없는 예전 저장본은 extraFee 합계를 상급침실료로 읽어 금액이 바뀌지 않게 한다.
 */
export function extraMonthlyOf(c: ExtraTerms, daysArg?: number): ExtraSummary {
  const days = Math.max(1, Math.round(daysArg ?? (numOf(c.daysPerMonth) || 30)))
  const detailed = hasExtraTerms(c)
  const mul = (fee?: string | number, unit: FeeUnit = '월') => (unit === '일' ? numOf(fee) * days : numOf(fee))
  const hintOf = (fee: string | undefined, unit: FeeUnit, blank = '해당 없음') => {
    const n = numOf(fee)
    if (!n) return blank
    return unit === '일' ? `${won(n)} × ${days}일` : `${won(n)} 월정액`
  }

  const room = detailed ? mul(c.roomFee, c.roomUnit ?? '월') : numOf(c.extraFee)
  const meal = detailed ? mul(c.mealFee, c.mealUnit ?? '일') : 0
  const beauty = detailed ? numOf(c.beautyFee) : 0
  const snack = detailed ? mul(c.snackFee, c.snackUnit ?? '일') : 0
  const other = detailed ? numOf(c.otherExtraFee) : 0

  const lines: ExtraLine[] = [
    { key: 'meal', no: '④', label: '식사재료비', amount: meal, hint: detailed ? hintOf(c.mealFee, c.mealUnit ?? '일') : '예전 계약(합계 기준)' },
    {
      key: 'room',
      no: '⑤',
      label: '상급침실 이용 추가비용',
      amount: room,
      hint: detailed ? `${c.roomType && c.roomType !== '직접입력' ? `${c.roomType} · ` : ''}${hintOf(c.roomFee, c.roomUnit ?? '월', '다인실(해당 없음)')}` : '예전 계약(합계 기준)',
    },
    { key: 'beauty', no: '⑥', label: '이·미용비', amount: beauty, hint: hintOf(c.beautyFee, '월') },
    { key: 'snack', no: '⑦', label: '간식비', amount: snack, hint: detailed ? hintOf(c.snackFee, c.snackUnit ?? '일') : '예전 계약(합계 기준)' },
    { key: 'other', no: '⑦', label: c.extraNote?.trim() || '기타 비급여', amount: other, hint: hintOf(c.otherExtraFee, '월') },
  ]

  const total = meal + room + beauty + snack + other
  return { lines, meal, room, beauty, snack, other, total, days, detailed }
}

/** ⑧ 비급여 계(월)만 */
export function extraTotalOf(c: ExtraTerms, days?: number): number {
  return extraMonthlyOf(c, days).total
}

/**
 * 저장본을 지금 형식으로 맞춘다 — 세부 칸이 없는 예전 계약은
 * extraFee(비급여 합계)를 상급침실료로 옮겨 금액을 그대로 지킨다.
 */
export function withExtraTerms<T extends ExtraTerms>(c: T, roomLabel?: string): T {
  if (hasExtraTerms(c)) {
    const total = extraMonthlyOf(c).total
    return String(c.extraFee ?? '') === String(total) ? c : { ...c, extraFee: String(total) }
  }
  const legacy = numOf(c.extraFee)
  return {
    ...c,
    roomType: roomTypeOf(roomLabel),
    roomFee: String(legacy),
    roomUnit: '월',
    mealFee: '0',
    mealUnit: '일',
    beautyFee: '0',
    snackFee: '0',
    snackUnit: '일',
    otherExtraFee: '0',
    extraNote: '',
    extraFee: String(legacy),
  }
}
