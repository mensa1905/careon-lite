import { useMemo, useState } from 'react'
import { Badge, Banner, Btn, Card, CardHead, Icon, Modal } from './ui'
import { PrintPage, PrintTable } from './PrintDocs'
import { useStore } from '../lib/store'
import { HQ_NAME, PLAN_TONE, feeOfPlan, memberNoText, won } from '../data/hq'
import { billingRowsFor, type HqBillingRow } from '../lib/hqBench'
import { orgCodeText } from '../lib/orgs'
import { cn } from '../lib/cn'
import { fmtKo, nowStamp, todayISO } from '../lib/date'
import { Pager } from './HqMembers'
import type { AppState, HqBilling as HqBillingRowType, MemberOrg } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * HQ-7 정산 · 세금계산서 — 회원사 1,000곳 대응
 *  · 월별 KPI(전체 기관 기준) · 상태/검색 필터 · 페이지네이션
 *  · 미청구 일괄 청구 · 발행 대기 일괄 세금계산서 · 입금 예정 일괄 납부 확인
 *  · 처리 내역 CSV 내려받기 · 인쇄
 * ──────────────────────────────────────────────────────────── */

type StateFilter = '전체' | '완납' | '결제 예정' | '연체'
type InvFilter = '전체' | '발행 대기' | '발행 완료' | '해당 없음'
type BulkKind = 'charge' | 'invoice' | 'paid'

const stateOfFilter: Record<StateFilter, HqBillingRow['state'] | null> = {
  전체: null,
  완납: '결제 완료',
  '결제 예정': '결제 예정',
  연체: '연체',
}

function downloadCsv(name: string, rows: (string | number)[][]) {
  const body = rows
    .map((r) =>
      r
        .map((v) => {
          const s = String(v ?? '')
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\r\n')
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function HqBilling({
  members,
  focusIds,
  onClearFocus,
}: {
  members: MemberOrg[]
  focusIds: string[] | null
  onClearFocus: () => void
}) {
  const { state, update, setFlash, printDoc } = useStore()
  const hq = state.hq
  const today = todayISO()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [q, setQ] = useState('')
  const [stateFilter, setStateFilter] = useState<StateFilter>('전체')
  const [invFilter, setInvFilter] = useState<InvFilter>('전체')
  const [pageSize, setPageSize] = useState(20)
  const [page, setPage] = useState(1)
  const [ask, setAsk] = useState<{ kind: BulkKind; ids: string[]; amount: number } | null>(null)
  const thisMonth = month === today.slice(0, 7)

  const shiftMonth = (n: number) => {
    const [y, m] = month.split('-').map(Number)
    const d = new Date(y, m - 1 + n, 1)
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    setPage(1)
  }

  const all = useMemo(() => billingRowsFor(hq, members, month), [hq, members, month])
  const focusKey = (focusIds ?? []).join('|')
  const focusCount = focusIds?.length ?? 0

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const st = stateOfFilter[stateFilter]
    const focus = focusKey ? new Set(focusKey.split('|')) : null
    return all.filter((r) => {
      if (focus && !focus.has(r.member.id)) return false
      if (st && r.state !== st) return false
      if (invFilter !== '전체' && r.invoice !== invFilter) return false
      if (needle) {
        const hay = `${r.member.name} ${r.member.ceo} ${r.member.contact} ${r.member.phone} ${memberNoText(r.member.memberNo)} ${(r.member.orgs ?? []).map((o) => o.code + ' ' + orgCodeText(o.code)).join(' ')}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [all, q, stateFilter, invFilter, focusKey])

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const cur = Math.min(page, pageCount)
  const from = (cur - 1) * pageSize
  const slice = filtered.slice(from, from + pageSize)

  /* 승인 대기 회원사는 아직 청구 대상이 아니다 */
  const sumFee = all.filter((r) => r.member.status !== '승인대기').reduce((a, r) => a + r.fee, 0)
  const sumPaid = all.filter((r) => r.state === '결제 완료').reduce((a, r) => a + r.fee, 0)
  const sumPlan = all.filter((r) => r.state === '결제 예정').reduce((a, r) => a + r.fee, 0)
  const sumOver = all.filter((r) => r.state === '연체').reduce((a, r) => a + r.fee, 0)
  const invWaitRows = all.filter((r) => r.invoice === '발행 대기')
  const uncharged = all.filter((r) => !r.charged && r.fee > 0 && r.member.status !== '승인대기')
  const unpaidReady = all.filter((r) => r.state === '결제 예정')
  const tone = (s: HqBillingRow['state']) => (s === '결제 완료' ? 'brand' : s === '연체' ? 'danger' : 'warn') as 'brand' | 'danger' | 'warn'
  const invTone = (s: HqBillingRow['invoice']) => (s === '발행 완료' ? 'brand' : s === '발행 대기' ? 'warn' : 'gray') as 'brand' | 'warn' | 'gray'

  const audit = (d: AppState, action: '정산 · 청구' | '세금계산서', detail: string, m?: MemberOrg) => {
    d.hq.audit.unshift({
      id: `au${Date.now()}${Math.random().toString(36).slice(2, 5)}`,
      at: nowStamp(),
      actor: d.hq.session?.name ?? HQ_NAME,
      memberId: m?.id,
      memberName: m?.name,
      action,
      detail,
    })
    if (d.hq.audit.length > 500) d.hq.audit = d.hq.audit.slice(0, 500)
  }

  /** 실제 회원사 1건 처리 — 저장본의 청구 행을 고친다 */
  const writeReal = (m: MemberOrg, next: Partial<HqBillingRowType>, note?: string, action: '정산 · 청구' | '세금계산서' = '정산 · 청구') =>
    update((d) => {
      d.hq.billing = d.hq.billing ?? []
      const i = d.hq.billing.findIndex((b) => b.memberId === m.id && b.month === month)
      const base: HqBillingRowType =
        i >= 0
          ? d.hq.billing[i]
          : {
              id: `bl-${m.id}-${month}`,
              memberId: m.id,
              month,
              plan: m.plan,
              fee: feeOfPlan(m.plan),
              method: m.primary ? '카드 자동결제' : '계좌이체',
              state: '결제 예정',
              invoice: '해당 없음',
            }
      const merged: HqBillingRowType = { ...base, ...next, fee: feeOfPlan(m.plan), plan: m.plan }
      if (i >= 0) d.hq.billing[i] = merged
      else d.hq.billing.push(merged)
      if (note) audit(d, action, note, m)
    })

  /** 가상 회원사 1건 처리 — 시뮬레이션 기록에만 남긴다 */
  const markBench = (m: MemberOrg, patch: { c?: string; p?: string; i?: string }, note: string, action: '정산 · 청구' | '세금계산서' = '정산 · 청구') =>
    update((d) => {
      const bench = (d.hq.bench = d.hq.bench ?? { on: false, status: {}, billing: {} })
      bench.billing[month] = bench.billing[month] ?? {}
      bench.billing[month][m.id] = { ...(bench.billing[month][m.id] ?? {}), ...patch }
      audit(d, action, note, m)
    })

  const chargeOne = (m: MemberOrg) => {
    const row = all.find((r) => r.member.id === m.id)
    const fee = feeOfPlan(m.plan)
    const free = fee === 0
    const auto = (row?.method ?? '계좌이체') === '카드 자동결제'
    const memo = free ? '체험 — 구독료 면제' : auto ? '카드 자동결제 완료' : '계좌이체 청구 — 입금 대기'
    const note = `${month} 구독료 ${won(fee)} 청구${free ? ' (체험 면제)' : auto ? ' · 카드 자동결제 완료' : ' · 계좌이체 입금 대기'}`
    if (m.id.startsWith('bench-')) {
      markBench(m, { c: today }, note)
      return
    }
    writeReal(
      m,
      {
        method: row?.method ?? (auto ? '카드 자동결제' : '계좌이체'),
        state: free || auto ? '결제 완료' : '결제 예정',
        paidAt: free || auto ? today : undefined,
        invoice: free ? '해당 없음' : '발행 대기',
        invoiceNo: undefined,
        issuedAt: undefined,
        memo,
      },
      note,
    )
  }

  const invoiceOne = (m: MemberOrg) => {
    const no = `${month}-${String(m.memberNo).padStart(3, '0')}`
    if (m.id.startsWith('bench-')) {
      markBench(m, { i: today }, `${month} 세금계산서 발행 ${no}`, '세금계산서')
      return
    }
    writeReal(m, { invoice: '발행 완료', invoiceNo: no, issuedAt: today }, `${month} 세금계산서 발행 ${no}`, '세금계산서')
  }

  const paidOne = (m: MemberOrg) => {
    const note = `${month} 납부 확인 ${won(feeOfPlan(m.plan))}`
    if (m.id.startsWith('bench-')) {
      markBench(m, { p: today }, note)
      return
    }
    writeReal(m, { state: '결제 완료', paidAt: today }, note)
  }

  const setMethod = (m: MemberOrg, method: HqBillingRowType['method']) => {
    if (m.id.startsWith('bench-')) {
      setFlash('가상 회원사는 결제수단을 바꿀 수 없습니다. 시뮬레이션 값으로만 보입니다.')
      return
    }
    writeReal(m, { method })
  }

  /** 일괄 처리 — 실제·가상 회원사를 한 번에, 감사로그에는 요약 1건 */
  const runBulk = (kind: BulkKind, ids: string[]) => {
    const targets = all.filter((r) => ids.includes(r.member.id))
    if (!targets.length) return
    const sum = targets.reduce((a, r) => a + r.fee, 0)
    const label = kind === 'charge' ? '일괄 청구' : kind === 'invoice' ? '세금계산서 일괄 발행' : '납부 일괄 확인'
    update((d) => {
      d.hq.billing = d.hq.billing ?? []
      const bench = (d.hq.bench = d.hq.bench ?? { on: false, status: {}, billing: {} })
      bench.billing[month] = bench.billing[month] ?? {}
      targets.forEach((r) => {
        const m = r.member
        if (m.id.startsWith('bench-')) {
          const cur = bench.billing[month][m.id] ?? {}
          bench.billing[month][m.id] =
            kind === 'charge'
              ? { ...cur, c: today }
              : kind === 'invoice'
                ? { ...cur, i: today }
                : { ...cur, p: today }
        } else {
          const i = d.hq.billing.findIndex((b) => b.memberId === m.id && b.month === month)
          const base: HqBillingRowType =
            i >= 0
              ? d.hq.billing[i]
              : {
                  id: `bl-${m.id}-${month}`,
                  memberId: m.id,
                  month,
                  plan: m.plan,
                  fee: feeOfPlan(m.plan),
                  method: m.primary ? '카드 자동결제' : '계좌이체',
                  state: '결제 예정',
                  invoice: '해당 없음',
                }
          let next: HqBillingRowType
          if (kind === 'charge') {
            const free = feeOfPlan(m.plan) === 0
            const auto = (base.method ?? '계좌이체') === '카드 자동결제'
            next = {
              ...base,
              fee: feeOfPlan(m.plan),
              plan: m.plan,
              state: free || auto ? '결제 완료' : '결제 예정',
              paidAt: free || auto ? today : undefined,
              invoice: free ? '해당 없음' : '발행 대기',
              invoiceNo: undefined,
              issuedAt: undefined,
              memo: free ? '체험 — 구독료 면제' : auto ? '카드 자동결제 완료' : '계좌이체 청구 — 입금 대기',
            }
          } else if (kind === 'invoice') {
            next = { ...base, invoice: '발행 완료', invoiceNo: `${month}-${String(m.memberNo).padStart(3, '0')}`, issuedAt: today }
          } else {
            next = { ...base, state: '결제 완료', paidAt: today }
          }
          if (i >= 0) d.hq.billing[i] = next
          else d.hq.billing.push(next)
        }
      })
      audit(d, kind === 'invoice' ? '세금계산서' : '정산 · 청구', `${month} ${label} ${targets.length.toLocaleString('ko-KR')}건 · ${won(sum)}${targets.some((r) => r.virtual) ? ' (시뮬레이션 포함)' : ''}`)
    })
    setFlash(`${month} ${label} — ${targets.length.toLocaleString('ko-KR')}건을 처리했습니다.`)
    setAsk(null)
  }

  const csv = () =>
    downloadCsv(
      `careon-hq-billing-${month}.csv`,
      [
        ['회원번호', '기관명', '기관기호', '요금제', '월 구독료', '결제수단', '청구 상태', '납부일', '세금계산서', '계산서 번호', '비고'],
        ...filtered.map((r) => [
          memberNoText(r.member.memberNo),
          r.member.name,
          (r.member.orgs ?? []).map((o) => orgCodeText(o.code)).join(' / '),
          r.member.plan,
          r.fee,
          r.method,
          r.state,
          r.paidAt ?? '',
          r.invoice,
          r.invoiceNo ?? '',
          r.memo ?? '',
        ]),
      ],
    )

  const printRows = () =>
    printDoc(
      <PrintPage title={`${month} 회원사 구독료 정산 내역`} sub={`케어온 운영사 · ${fmtKo(today)} 기준 · ${filtered.length.toLocaleString('ko-KR')}건`} wide sign={false}>
        <PrintTable
          head={['회원번호', '기관명', '요금제', '월 구독료', '결제수단', '청구 상태', '납부일', '세금계산서']}
          widths={['9%', '30%', '9%', '12%', '11%', '10%', '9%', '10%']}
          rows={filtered.slice(0, 300).map((r) => [
            memberNoText(r.member.memberNo),
            r.member.name,
            r.member.plan,
            won(r.fee),
            r.method,
            r.state,
            r.paidAt ?? '—',
            r.invoice + (r.invoiceNo ? ` (${r.invoiceNo})` : ''),
          ])}
        />
        <div className="mt-1.5 text-[8px] leading-relaxed">
          {filtered.length > 300 ? `앞 300건만 인쇄했습니다(전체 ${filtered.length.toLocaleString('ko-KR')}건 — CSV로 전체 내려받기). ` : ''}
          합계 {won(filtered.reduce((a, r) => a + r.fee, 0))} · 수납 {won(filtered.filter((r) => r.state === '결제 완료').reduce((a, r) => a + r.fee, 0))} · 연체{' '}
          {won(filtered.filter((r) => r.state === '연체').reduce((a, r) => a + r.fee, 0))} — VAT 별도.
        </div>
      </PrintPage>,
    )

  const bulkLabel = (k: BulkKind) => (k === 'charge' ? '일괄 청구' : k === 'invoice' ? '세금계산서 일괄 발행' : '납부 일괄 확인')

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-tight text-ink-900">정산 · 세금계산서</h1>
          <p className="mt-0.5 text-[13px] text-ink-700">
            회원사 전체의 월 구독료를 청구하고 카드 자동결제·계좌이체 수납과 세금계산서 발행을 처리합니다. 1,000곳 규모에서도 필터·일괄 처리로 한 번에 정리합니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-1">
            <button onClick={() => shiftMonth(-1)} className="grid h-7 w-7 place-items-center rounded text-ink-700 hover:bg-ink-50" title="이전 달">
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13.5px] font-bold text-ink-900">{month}</span>
            <button onClick={() => shiftMonth(1)} disabled={thisMonth} className="grid h-7 w-7 place-items-center rounded text-ink-700 hover:bg-ink-50 disabled:opacity-30" title="다음 달">
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
          </div>
          <Btn size="sm" onClick={csv} title="지금 필터에 맞는 내역을 CSV로 내려받습니다">
            <Icon.download className="h-3.5 w-3.5" /> CSV
          </Btn>
          <Btn size="sm" onClick={printRows} title="지금 필터에 맞는 내역을 인쇄합니다">
            <Icon.print className="h-3.5 w-3.5" /> 인쇄
          </Btn>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">이번 달 청구 (대상 {all.filter((r) => r.member.status !== '승인대기').length.toLocaleString('ko-KR')}곳)</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-ink-900">{won(sumFee)}</div>
        </div>
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">수납 완료 ({all.filter((r) => r.state === '결제 완료').length.toLocaleString('ko-KR')}곳)</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-brand-700">{won(sumPaid)}</div>
        </div>
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">입금 예정 ({all.filter((r) => r.state === '결제 예정').length.toLocaleString('ko-KR')}곳)</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-warn-700">{won(sumPlan)}</div>
        </div>
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">연체 · 미납 ({all.filter((r) => r.state === '연체').length.toLocaleString('ko-KR')}곳)</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-danger-600">{won(sumOver)}</div>
        </div>
      </div>

      <Banner tone="blue">
        체험 <b>0원</b> · 베이직 <b>99,000원</b> · 스탠다드 <b>199,000원</b> (월, VAT 별도). 카드 자동결제는 청구와 동시에 수납되고, 계좌이체는 입금 확인 후
        <b> [납부 확인]</b>을 누릅니다. 세금계산서는 청구된 건만 발행할 수 있습니다.
      </Banner>

      <Card>
        <CardHead
          title={`${month} 회원사별 청구`}
          sub={`${filtered.length.toLocaleString('ko-KR')}곳 표시 · 수납 ${all.filter((r) => r.state === '결제 완료').length.toLocaleString('ko-KR')}곳 · 발행 대기 ${invWaitRows.length.toLocaleString('ko-KR')}건`}
          icon={<Icon.doc />}
          right={<Badge tone={sumOver ? 'danger' : 'brand'}>{sumOver ? `미납 ${all.filter((r) => r.state === '연체').length.toLocaleString('ko-KR')}곳` : '미납 없음'}</Badge>}
        />

        {/* 필터 · 일괄 처리 */}
        <div className="space-y-1.5 border-b border-ink-100 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative min-w-[170px] flex-1 sm:max-w-[320px]">
              <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  setPage(1)
                }}
                placeholder="기관명 · 기관기호 · 대표자 · 연락처"
                aria-label="정산 검색"
                className="w-full rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-hq-400 focus:outline-none"
              />
            </div>
            {focusCount ? (
              <button onClick={onClearFocus} className="flex items-center gap-1 rounded-lg border border-hq-400 bg-hq-50 px-2 py-1 text-[11.5px] font-bold text-hq-800">
                선택 기관 {focusCount.toLocaleString('ko-KR')}곳만 보는 중 <Icon.close className="h-3 w-3" />
              </button>
            ) : null}
            <div className="ml-auto flex items-center gap-1">
              <span className="text-[11.5px] text-ink-600">페이지당</span>
              {[20, 50, 100].map((n) => (
                <button
                  key={n}
                  onClick={() => {
                    setPageSize(n)
                    setPage(1)
                  }}
                  className={cn(
                    'num rounded-lg border px-2 py-1 text-[11.5px] font-semibold',
                    pageSize === n ? 'border-hq-500 bg-hq-50 text-hq-800' : 'border-ink-200 bg-white text-ink-700',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(['전체', '완납', '결제 예정', '연체'] as const).map((s) => (
              <button
                key={s}
                onClick={() => {
                  setStateFilter(s)
                  setPage(1)
                }}
                className={cn(
                  'rounded-lg border px-2 py-1 text-[12px] font-semibold',
                  stateFilter === s ? 'border-hq-500 bg-hq-50 text-hq-800' : 'border-ink-200 bg-white text-ink-700',
                )}
              >
                {s}
                <span className="num ml-1 text-[11px] text-ink-600">{all.filter((r) => (s === '전체' ? true : r.state === stateOfFilter[s])).length.toLocaleString('ko-KR')}</span>
              </button>
            ))}
            <span className="mx-1 hidden h-4 w-px bg-ink-200 sm:block" />
            {(['전체', '발행 대기', '발행 완료', '해당 없음'] as const).map((s) => (
              <button
                key={s}
                onClick={() => {
                  setInvFilter(s)
                  setPage(1)
                }}
                className={cn(
                  'rounded-lg border px-2 py-1 text-[11.5px] font-semibold',
                  invFilter === s ? 'border-hq-500 bg-hq-50 text-hq-800' : 'border-ink-200 bg-white text-ink-700',
                )}
              >
                계산서 {s}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-ink-50 px-2 py-1.5">
            <span className="text-[11.5px] font-bold text-ink-700">일괄 처리</span>
            <Btn size="xs" variant="primary" disabled={!uncharged.length} onClick={() => setAsk({ kind: 'charge', ids: uncharged.map((r) => r.member.id), amount: uncharged.reduce((a, r) => a + r.fee, 0) })} title="아직 청구하지 않은 회원사를 한 번에 청구합니다">
              미청구 {uncharged.length.toLocaleString('ko-KR')}곳 청구
            </Btn>
            <Btn size="xs" disabled={!invWaitRows.length} onClick={() => setAsk({ kind: 'invoice', ids: invWaitRows.map((r) => r.member.id), amount: invWaitRows.reduce((a, r) => a + r.fee, 0) })} title="발행 대기 건의 세금계산서를 한 번에 발행합니다">
              계산서 발행 대기 {invWaitRows.length.toLocaleString('ko-KR')}건 발행
            </Btn>
            <Btn size="xs" disabled={!unpaidReady.length} onClick={() => setAsk({ kind: 'paid', ids: unpaidReady.map((r) => r.member.id), amount: unpaidReady.reduce((a, r) => a + r.fee, 0) })} title="입금 예정 건을 한 번에 납부 완료로 바꿉니다">
              입금 예정 {unpaidReady.length.toLocaleString('ko-KR')}건 납부 확인
            </Btn>
            <span className="ml-auto num text-[11px] text-ink-600">필터와 무관하게 이번 달 전체 기준입니다</span>
          </div>
        </div>

        {/* 모바일 */}
        <div className="divide-y divide-ink-100 lg:hidden">
          {slice.map((r) => (
            <div key={r.member.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <b className="text-[13px] text-ink-900">{r.member.name}</b>
                <Badge tone={PLAN_TONE[r.member.plan]}>{r.member.plan}</Badge>
                <Badge tone={tone(r.state)}>{r.state}</Badge>
                <span className="num ml-auto text-[13px] font-bold text-ink-800">{won(r.fee)}</span>
              </div>
              <div className="mt-0.5 text-[11.5px] text-ink-700">
                {r.method} · 세금계산서 {r.invoice}
                {r.invoiceNo ? ` (${r.invoiceNo})` : ''}
                {r.paidAt ? ` · 납부 ${r.paidAt}` : ''}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {r.state !== '결제 완료' ? (
                  <Btn size="xs" variant="primary" disabled={r.member.status === '승인대기'} onClick={() => chargeOne(r.member)}>
                    청구 실행
                  </Btn>
                ) : null}
                {r.state !== '결제 완료' && r.fee > 0 ? <Btn size="xs" onClick={() => paidOne(r.member)}>납부 확인</Btn> : null}
                {r.invoice === '발행 대기' ? <Btn size="xs" variant="primary" onClick={() => invoiceOne(r.member)}>세금계산서 발행</Btn> : null}
              </div>
            </div>
          ))}
          {!slice.length ? <div className="px-3 py-10 text-center text-[13px] text-ink-600">조건에 맞는 청구 건이 없습니다.</div> : null}
        </div>

        {/* 데스크톱 */}
        <div className="hidden overflow-x-auto lg:block">
          <table className="grid-table min-w-[1060px]">
            <thead>
              <tr>
                <th>회원사</th>
                <th className="w-[88px]">요금제</th>
                <th className="w-[104px] text-right">월 구독료</th>
                <th className="w-[112px]">결제수단</th>
                <th className="w-[92px]">청구 상태</th>
                <th className="w-[96px]">납부일</th>
                <th className="w-[132px]">세금계산서</th>
                <th className="w-[208px]">조치</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((r) => (
                <tr key={r.member.id}>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <span className="num rounded bg-ink-100 px-1 py-[1px] text-[10.5px] font-bold text-ink-700">{memberNoText(r.member.memberNo)}</span>
                      <b className="text-[13px] text-ink-900">{r.member.name}</b>
                      {r.member.primary ? <Badge tone="brand">이 화면</Badge> : null}
                      {r.virtual ? <span className="rounded bg-accent-50 px-1 py-[1px] text-[10px] font-bold text-accent-700">가상</span> : null}
                    </div>
                    <div className="text-[11px] text-ink-600">
                      {r.member.status} · {r.memo || '—'}
                    </div>
                  </td>
                  <td>
                    <Badge tone={PLAN_TONE[r.member.plan]}>{r.member.plan}</Badge>
                  </td>
                  <td className="num text-right text-[12.5px] font-bold text-ink-800">{r.fee ? won(r.fee) : '0원'}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {(['카드 자동결제', '계좌이체'] as const).map((m) => (
                        <button
                          key={m}
                          onClick={() => setMethod(r.member, m)}
                          className={cn(
                            'rounded-md border px-1.5 py-[2px] text-[11px] font-bold',
                            r.method === m ? 'border-hq-500 bg-hq-50 text-hq-800' : 'border-ink-200 bg-white text-ink-600',
                            r.virtual && 'opacity-60',
                          )}
                          title={r.virtual ? '가상 회원사 — 결제수단 변경 불가' : undefined}
                        >
                          {m === '카드 자동결제' ? '카드' : '계좌'}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td>
                    <Badge tone={tone(r.state)}>{r.state}</Badge>
                  </td>
                  <td className="num text-[11.5px] text-ink-700">{r.paidAt ?? '—'}</td>
                  <td>
                    <Badge tone={invTone(r.invoice)}>{r.invoice}</Badge>
                    {r.invoiceNo ? <div className="num mt-0.5 text-[10.5px] text-ink-600">{r.invoiceNo}</div> : null}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {r.state !== '결제 완료' ? (
                        <Btn size="xs" variant="primary" disabled={r.member.status === '승인대기'} title={r.member.status === '승인대기' ? '가입 승인 후 청구할 수 있습니다' : undefined} onClick={() => chargeOne(r.member)}>
                          청구 실행
                        </Btn>
                      ) : null}
                      {r.state !== '결제 완료' && r.fee > 0 ? (
                        <Btn size="xs" onClick={() => paidOne(r.member)}>
                          납부 확인
                        </Btn>
                      ) : null}
                      {r.invoice === '발행 대기' ? (
                        <Btn size="xs" variant="primary" onClick={() => invoiceOne(r.member)}>
                          세금계산서 발행
                        </Btn>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!slice.length ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-[13px] text-ink-600">조건에 맞는 청구 건이 없습니다.</td>
                </tr>
              ) : null}
            </tbody>
            <tfoot>
              <tr className="bg-ink-50 font-bold">
                <td colSpan={2} className="px-3 py-2 text-[12.5px] text-ink-700">
                  표시 합계
                </td>
                <td className="num px-2 py-2 text-right text-[12.5px]">{won(filtered.reduce((a, r) => a + r.fee, 0))}</td>
                <td colSpan={5} className="px-2 py-2 text-[11.5px] text-ink-700">
                  이번 달 전체 수납 {won(sumPaid)} · 입금 예정 {won(sumPlan)} · 연체 {won(sumOver)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <Pager
          page={cur}
          pageCount={pageCount}
          total={filtered.length}
          from={filtered.length ? from + 1 : 0}
          to={Math.min(filtered.length, from + pageSize)}
          onPage={setPage}
        />
      </Card>

      <Modal
        open={!!ask}
        onClose={() => setAsk(null)}
        title={ask ? `${bulkLabel(ask.kind)} 확인` : ''}
        sub={ask ? `${month} · ${ask.ids.length.toLocaleString('ko-KR')}건 · ${won(ask.amount)}` : ''}
        size="sm"
        footer={
          <>
            <Btn onClick={() => setAsk(null)}>취소</Btn>
            <Btn variant="primary" onClick={() => ask && runBulk(ask.kind, ask.ids)}>
              {ask ? bulkLabel(ask.kind) : ''} 실행
            </Btn>
          </>
        }
      >
        {ask ? (
          <div className="space-y-2 text-[13px] leading-relaxed text-ink-700">
            <div className="rounded-xl border border-ink-200 bg-ink-50/70 px-3 py-2.5">
              <b>{ask.ids.length.toLocaleString('ko-KR')}곳</b>에 한 번에 처리합니다. 합계 <b className="num">{won(ask.amount)}</b> (VAT 별도).
            </div>
            {ask.ids.some((id) => id.startsWith('bench-')) ? (
              <div className="rounded-xl border border-accent-200 bg-accent-50/70 px-3 py-2 text-[12px] text-accent-800">
                가상 회원사 {ask.ids.filter((id) => id.startsWith('bench-')).length.toLocaleString('ko-KR')}곳이 포함되어 있습니다. 시뮬레이션 기록에만 반영되고 실제 저장본에는 남지 않습니다.
              </div>
            ) : null}
            <div className="text-[12px] text-ink-600">처리 결과는 본사 감사로그에 요약 1건으로 남습니다.</div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
