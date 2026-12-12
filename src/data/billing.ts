import type { AppState, BillRow, CareContract, CmsAccount, ExtraCostItem, FeeTable, LivingRoom, Resident } from '../lib/types'
import { addDays, todayISO } from '../lib/date'
import { copayLabel, extraMonthlyOf, feeBreakdown, feeOfGrade, roomTypeOf, won, type ExtraSummary } from './fees'
import { contractDaily, DEFAULT_FEE_TABLE, extraCostKey, extraCostTotal, feeModeOf, tableExtras, typeOfRoom, withExtraCosts } from './rateTable'

/**
 * 본인부담률·등급은 「1-1 수급자 기본정보」가 기준이다.
 * 계약서(1-1-1)에도 같은 값이 적혀 있지만, 어르신 정보를 고쳤을 때
 * 본인부담금(6번)·계약서·편철이 서로 다른 숫자를 보이지 않도록 한 곳에서 읽는다.
 */
export function copayRateOf(state: AppState, rid: string): number {
  const r = state.residents.find((x) => x.id === rid)
  if (r?.copayRate !== undefined && Number.isFinite(Number(r.copayRate))) return Number(r.copayRate)
  return Number(state.contracts?.[rid]?.copayRate) || 20
}

export function gradeOf(state: AppState, rid: string): string {
  return state.residents.find((x) => x.id === rid)?.grade ?? state.contracts?.[rid]?.grade ?? '3등급'
}

/* ────────────────────────────────────────────────────────────
 * 7 본인부담금 — 월별 청구·수납 원장
 *  · 입소 계약서(1-1)의 일일 수가·급여일수·본인부담률·비급여로 그 달 청구액을 계산한다.
 *  · 청구서를 낸 뒤에는 계약이 바뀌어도 그 달 금액이 흔들리지 않도록
 *    계산값을 원장에 그대로 남긴다(증빙·정산 근거).
 * ──────────────────────────────────────────────────────────── */

export const billKey = (month: string, rid: string) => `${month}|${rid}`

/** `YYYY-MM` 더하기 — 12월 → 다음 해 1월 */
export function shiftMonth(month: string, n: number): string {
  const y = Number(month.slice(0, 4))
  const m = Number(month.slice(5, 7))
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(month: string): string {
  return `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`
}

export interface DueOf {
  /** ① 본인부담금(급여비용 중 본인부담) */
  copay: number
  /** ② 공단부담금 */
  benefit: number
  /** ⑧ 비급여 계(월) */
  extra: number
  /** ⑩ 본인부담총액(①+⑧) = 청구 총액 */
  amount: number
  /** 산식 — 화면·출력에 그대로 보여 준다 */
  basis: string
  daily: number
  days: number
  rate: number
  /** 비급여 항목별(④⑤⑥⑦) — 명세서·청구서 산출 근거 */
  extras: ExtraSummary
  /** 수가 기준 — 'table' 7-2 표준 수가 · 'custom' 계약서 개별 단가 */
  mode: 'table' | 'custom'
  /** 상급침실 유형·생활실 이름 — 명세서 ⑤ 근거 */
  roomType: string
  roomName: string
  /** ⑦ 기타 실비 — 항목별로 적은 그 달 잡비(약값·병원비·의류 등) */
  items: ExtraCostItem[]
  /** 기타 실비 합계 */
  itemsTotal: number
}

/**
 * 그 달 청구액을 계산한다.
 *  · 7-2 요양급여 수가설정(기관 표준) + 1-1 생활실(호실) → 비급여 자동 산정.
 *  · 계약서에서 '개별 단가(custom)'로 바꾼 어르신은 계약서의 칸을 쓴다.
 *  · 그 달 기타 실비(항목+금액)는 ⑦ 기타에 더해 ⑧ 비급여·⑩ 총액에 들어간다.
 */
export function dueOf(
  contract: CareContract | undefined,
  grade?: string,
  residentRate?: number,
  opts: { table?: FeeTable; rooms?: LivingRoom[]; roomName?: string; items?: ExtraCostItem[] } = {},
): DueOf {
  const table = opts.table ?? DEFAULT_FEE_TABLE
  const g = grade ?? contract?.grade ?? '3등급'
  const fee = feeOfGrade(g)
  const mode = feeModeOf(contract)
  const daily = contractDaily(contract, table) || fee.daily
  const days = Number(contract?.daysPerMonth) || table.daysPerMonth || fee.days
  const rate = residentRate !== undefined && Number.isFinite(residentRate) ? residentRate : Number(contract?.copayRate) || 20
  const roomName = String(opts.roomName ?? '').trim()
  const roomType = typeOfRoom(opts.rooms, roomName) || roomTypeOf(roomName)
  /* 비급여는 7-2 표준 수가(식대·상급침실료·기타)로 계산한다 — 계약서가 개별 단가면 그 값을 쓴다 */
  const items = opts.items ?? []
  const itemsTotal = extraCostTotal(items)
  const extras = withExtraCosts(
    mode === 'custom' ? extraMonthlyOf(contract ?? {}, days) : tableExtras(table, { roomName, roomType, days }),
    items,
  )
  const extra = extras.total
  const b = feeBreakdown({ daily, days, copayRate: rate })
  const where = roomName ? ` · ${roomName}` : ''
  const basis = `${mode === 'table' ? '7-2 표준 수가' : '계약서 개별 단가'} · ${copayLabel(rate)} · ${won(daily)} × ${days}일 = ${won(b.total)} → 본인부담 ${won(b.copay)}${extra ? ` + 비급여 ${won(extra)}${where}` : ''}`
  return {
    copay: b.copay,
    benefit: b.benefit,
    extra,
    amount: b.copay + extra,
    basis,
    daily,
    days,
    rate,
    extras,
    mode,
    roomType,
    roomName,
    items,
    itemsTotal,
  }
}

/** 1-1 기본정보·생활실을 읽어 그 어르신의 청구액을 계산한다(화면·장부 공통) */
export function dueForResident(state: AppState, rid: string, month?: string): DueOf {
  const r = state.residents?.find((x) => x.id === rid)
  const c = state.contracts?.[rid]
  const m = month || todayISO().slice(0, 7)
  const items = state.extraCosts?.[extraCostKey(m, rid)] ?? []
  return dueOf(c, r?.grade, r?.copayRate, { table: state.feeTable, rooms: state.rooms, roomName: r?.room, items })
}

const methodOf = (contract?: CareContract) =>
  contract?.payMethod === '자동이체' ? '자동이체' : contract?.payMethod === '카드' ? '카드' : '계좌이체'

/** 청구·수납 상태를 금액으로 다시 판정한다 — 손으로 고친 상태가 금액과 어긋나지 않게 */
export function settleState(amount: number, paid: number): BillRow['state'] {
  if (amount <= 0) return '면제'
  if (paid <= 0) return '청구 전'
  if (paid >= amount) return '수납 완료'
  return '일부 납부'
}

/**
 * 기본 원장 — 지난 두 달은 완납, 이번 달은 청구 완료로 둔다.
 * 미납·독촉 화면을 바로 확인할 수 있도록 지난달 1건(일부 납부)·1건(미납)을 남긴다.
 */
export function seedBilling(
  residents: Resident[],
  contracts: Record<string, CareContract>,
  today = todayISO(),
  table: FeeTable = DEFAULT_FEE_TABLE,
  rooms?: LivingRoom[],
): Record<string, BillRow> {
  const out: Record<string, BillRow> = {}
  const cur = today.slice(0, 7)
  const prev = shiftMonth(cur, -1)
  const prev2 = shiftMonth(cur, -2)
  const alive = residents.filter((r) => r.status !== '퇴소')

  alive.forEach((r, i) => {
    const due = dueOf(contracts[r.id], r.grade, r.copayRate, { table, rooms, roomName: r.room })
    const method = methodOf(contracts[r.id])
    const billDay = (m: string, d = 5) => `${m}-${String(d).padStart(2, '0')}`

    /* 두 달 전 — 전액 수납 */
    out[billKey(prev2, r.id)] = {
      rid: r.id,
      month: prev2,
      amount: due.amount,
      paid: due.amount,
      state: '수납 완료',
      billedAt: billDay(prev2),
      paidAt: billDay(prev2, 8),
      method,
      memo: '',
      basis: due.basis,
    }

    if (i === 5) {
      /* 지난달 미납 — 독촉 1차 안내까지 간 건 */
      out[billKey(prev, r.id)] = {
        rid: r.id,
        month: prev,
        amount: due.amount,
        paid: 0,
        state: '청구 완료',
        billedAt: billDay(prev),
        method,
        dunning: '1차 안내',
        memo: '보호자 유선 안내 후 문자 발송',
        basis: due.basis,
      }
    } else if (i === 2) {
      /* 지난달 일부 납부 */
      out[billKey(prev, r.id)] = {
        rid: r.id,
        month: prev,
        amount: due.amount,
        paid: Math.round(due.amount * 0.6),
        state: '일부 납부',
        billedAt: billDay(prev),
        paidAt: billDay(prev, 12),
        method,
        dunning: '1차 안내',
        memo: '분할 납부 약속(12월 10일 잔액)',
        basis: due.basis,
      }
    } else {
      out[billKey(prev, r.id)] = {
        rid: r.id,
        month: prev,
        amount: due.amount,
        paid: due.amount,
        state: '수납 완료',
        billedAt: billDay(prev),
        paidAt: billDay(prev, 7),
        method,
        memo: '',
        basis: due.basis,
      }
    }

    /* 이번 달 — 5일 전에는 청구 전, 5일이 지났으면 청구 발행으로 둔다.
     * 2026-12-11 — 청구 전에는 7-2 수가·1-1 생활실을 고치면 금액이 바로 따라오도록
     * 이번 달은 청구 전으로 시작한다(청구 발행을 누르면 그 금액이 원장에 고정된다). */
    out[billKey(cur, r.id)] = {
      rid: r.id,
      month: cur,
      amount: due.amount,
      paid: 0,
      state: '청구 전',
      billedAt: undefined,
      method,
      memo: '',
      basis: due.basis,
    }
  })
  return out
}

/** 7-4 CMS — 자동이체 계약자는 이체 중, 나머지는 신청/미신청 샘플 */
export function seedCms(residents: Resident[], contracts: Record<string, CareContract>): Record<string, CmsAccount> {
  const out: Record<string, CmsAccount> = {}
  residents
    .filter((r) => r.status !== '퇴소')
    .forEach((r, i) => {
      const auto = contracts[r.id]?.payMethod === '자동이체'
      if (!auto && i % 3 === 2) return
      out[r.id] = {
        rid: r.id,
        bank: ['○○은행', '△△은행', '□□은행'][i % 3],
        account: `000-000-${String(100001 + i * 7)}`,
        holder: r.guardian.name,
        start: addDays(todayISO(), -120 + i * 9),
        state: auto ? '이체 중' : '신청',
        memo: auto ? '매월 5일 자동 출금' : '계좌 확인 후 이체 시작',
      }
    })
  return out
}
