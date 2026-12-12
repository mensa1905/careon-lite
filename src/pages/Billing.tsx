import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Stat } from '../components/ui'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { billKey, dueForResident, monthLabel, seedCms, settleState, shiftMonth } from '../data/billing'
import { navOf } from '../data/catalog'
import { copayLabel, won } from '../data/fees'
import { extraCostKey } from '../data/rateTable'
import { fmtKo, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import type { AppState, BillRow, CmsAccount, ExtraCostItem, Resident } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 6 본인부담금관리 — 청구 → 수납 → 미납·독촉 → CMS → 결산 자료
 *  · 1-1 수급자 기본정보의 본인부담률(없으면 입소 계약서 값)·일일 수가·일수·비급여로 그 달 청구액을 계산한다.
 *  · 청구서를 발행하면 그 달 금액을 원장(state.billing)에 고정해 두고,
 *    수납·독촉·자동이체는 그 원장 한 장을 계속 고쳐 쓴다.
 *  · 6-1~6-7 화면은 모두 이 원장을 같은 기준으로 본다.
 * ──────────────────────────────────────────────────────────── */

type Tab = 'bill' | 'unpaid' | 'cms' | 'report'

const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: 'bill', label: '월별 청구·수납', hint: '6-2 청구 · 6-3 입금 · 6-6 수납/환불' },
  { key: 'unpaid', label: '미납·독촉', hint: '6-4 미납관리' },
  { key: 'cms', label: '자동이체·수납내역', hint: 'CMS·간편결제(메뉴에서 내림) · 6-7 의료비' },
  { key: 'report', label: '리포트·마감', hint: '6-5 수납대장 출력' },
]

const STATE_TONE: Record<BillRow['state'], 'gray' | 'blue' | 'brand' | 'warn' | 'danger'> = {
  '청구 전': 'gray',
  '청구 완료': 'blue',
  '일부 납부': 'warn',
  '수납 완료': 'brand',
  면제: 'gray',
}

const METHODS = ['자동이체', '카드', '현금', '계좌이체', '간편결제']

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const el = document.createElement('textarea')
      el.value = text
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(el)
      return ok
    } catch {
      return false
    }
  }
}

const TAB_OF: Record<string, Tab> = {
  'm-7-3': 'unpaid',
  'm-7-4': 'cms',
  'm-7-5': 'cms',
  'm-7-2-1': 'cms',
  'm-7-2': 'bill',
  'm-7-6': 'report',
  'm-7-7': 'report',
  'm-7-8': 'report',
  'm-7-9': 'bill',
}

export function BillingPage({ screen = 'm-7-1' }: { screen?: string }) {
  const { state, update, setFlash, printDoc, go, setRid, setTabHint } = useStore()
  const { item } = navOf(screen)
  const today = todayISO()
  const [tab, setTab] = useState<Tab>(TAB_OF[screen] ?? 'bill')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [settle, setSettle] = useState<{ rid: string; month: string; amount: string; method: string; date: string; memo: string } | null>(null)
  const [dun, setDun] = useState<{ rid: string; month: string; step: string; memo: string } | null>(null)
  const [cmsEdit, setCmsEdit] = useState<CmsAccount | null>(null)
  const [year, setYear] = useState(today.slice(0, 4))
  const [detail, setDetail] = useState<{ rid: string; month: string } | null>(null)

  const alive = useMemo(() => state.residents.filter((r) => r.status !== '퇴소'), [state.residents])
  const billing = state.billing ?? {}
  const dueFor = (rid: string, m = month) => dueForResident(state, rid, m)
  const rowOf = (rid: string, m = month) => billing[billKey(m, rid)]
  const nameOf = (rid: string) => state.residents.find((r) => r.id === rid)?.name ?? rid
  /* 1-1 수급자 기본정보로 바로 이동 — 본인부담률을 고치고 돌아오면 이 화면 금액이 그대로 바뀐다 */
  const openBasic = (rid: string) => {
    setRid(rid)
    setTabHint('basic')
    go('binder')
  }
  /* 계약서(1-1-1)로 바로 이동 — 비급여·수가를 고치고 돌아오면 이 화면 금액이 그대로 바뀐다 */
  const openContract = (rid: string) => {
    setRid(rid)
    go('binder-1')
  }
  const printStatement = (rid: string, m = month) => printDoc(<FeeStatement rid={rid} month={m} />)

  /* 그 달 청구액 — 청구서를 발행한 달은 원장 금액, 아직 발행 전이면 지금 계약서로 다시 계산한다.
   *  계약서에서 본인부담률·비급여를 고친 뒤 돌아오면 미발행분 예상액이 바로 바뀌는다. */
  const billAmountOf = (rid: string, m = month) => {
    const row = billing[billKey(m, rid)]
    return row && row.state !== '청구 전' ? row.amount : dueFor(rid).amount
  }
  /* 기타 실비(약값·병원비·의류 등) — 6-1 간편계산기와 같은 저장칸(`${YYYY-MM}|${수급자}`)을 본다 */
  const costItems = (rid: string, m = month): ExtraCostItem[] => state.extraCosts?.[extraCostKey(m, rid)] ?? []
  const setCostItems = (rid: string, next: ExtraCostItem[], m = month) => {
    update((d) => {
      d.extraCosts = { ...(d.extraCosts ?? {}), [extraCostKey(m, rid)]: next }
    })
  }

  /* 이번 달 원장 — 아직 청구서를 만들지 않은 사람은 계약 기준 예상액으로 보여 준다 */
  const board = useMemo(
    () =>
      alive.map((r) => {
        const row = billing[billKey(month, r.id)]
        const due = dueFor(r.id)
        const issued = !!row && row.state !== '청구 전'
        const amount = issued ? (row?.amount ?? due.amount) : due.amount
        const paid = row?.paid ?? 0
        return { r, row, due, amount, paid, issued, remain: issued ? Math.max(0, amount - paid) : 0, state: row?.state ?? '청구 전' }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alive, billing, month, state.contracts, state.feeTable, state.rooms, state.extraCosts, state.residents],
  )

  const totals = useMemo(() => {
    const billed = board.filter((b) => b.row && b.state !== '청구 전').reduce((a, b) => a + b.amount, 0)
    const expected = board.reduce((a, b) => a + b.amount, 0)
    const collected = board.reduce((a, b) => a + Math.min(b.paid, b.amount), 0)
    const unpaid = board.reduce((a, b) => a + (b.issued ? b.remain : 0), 0)
    const rate = billed ? Math.round((collected / billed) * 100) : 0
    return { billed, expected, collected, unpaid, rate, issued: board.filter((b) => b.row && b.state !== '청구 전').length }
  }, [board])

  /* 지난 6개월 추이 — 저장된 원장만 센다 */
  const trend = useMemo(() => {
    const list: { month: string; billed: number; paid: number; unpaid: number }[] = []
    for (let i = 5; i >= 0; i -= 1) {
      const m = shiftMonth(today.slice(0, 7), -i)
      const rows = Object.values(billing).filter((b) => b.month === m)
      list.push({
        month: m,
        billed: rows.reduce((a, b) => a + b.amount, 0),
        paid: rows.reduce((a, b) => a + b.paid, 0),
        unpaid: rows.reduce((a, b) => a + Math.max(0, b.amount - b.paid), 0),
      })
    }
    return list
  }, [billing, today])

  /* 미납 — 청구된 뒤 잔액이 남은 건(최근 6개월) */
  const unpaidRows = useMemo(() => {
    const from = shiftMonth(today.slice(0, 7), -5)
    return Object.values(billing)
      .filter((b) => b.month >= from && b.amount > b.paid && b.state !== '청구 전')
      .map((b) => {
        const dueDate = `${b.month}-05`
        const overdue = Math.round((new Date(today).getTime() - new Date(dueDate).getTime()) / 86400000)
        return { ...b, overdue, remain: b.amount - b.paid }
      })
      /* 납부기한(매월 5일)이 지난 건만 미납으로 본다 — 이번 달 청구서는 아직 기한 전 */
      .filter((b) => b.overdue > 0)
      .sort((a, b) => b.overdue - a.overdue)
  }, [billing, today])

  const unpaidTotal = unpaidRows.reduce((a, b) => a + b.remain, 0)

  const patch = (rid: string, m: string, p: Partial<BillRow>) => {
    update((d) => {
      d.billing = d.billing ?? {}
      const k = billKey(m, rid)
      const base: BillRow =
        d.billing[k] ??
        ({
          rid,
          month: m,
          amount: dueFor(rid).amount,
          paid: 0,
          state: '청구 전',
          basis: dueFor(rid).basis,
          memo: '',
        } as BillRow)
      const next: BillRow = { ...base, ...p, rid, month: m }
      /* 금액과 상태가 어긋나지 않게 — 수납액이 차면 수납 완료로(상태를 따로 지정한 경우는 그대로) */
      if (p.paid !== undefined && p.state === undefined) next.state = next.state === '면제' ? '면제' : settleState(next.amount, next.paid)
      d.billing[k] = next
    })
  }

  const issueOne = (rid: string) => {
    const due = dueFor(rid)
    patch(rid, month, {
      amount: due.amount,
      paid: rowOf(rid)?.paid ?? 0,
      state: '청구 완료',
      billedAt: today,
      basis: due.basis,
    })
  }

  const issueAll = () => {
    const targets = board.filter((b) => !b.row || b.row.state === '청구 전')
    if (!targets.length) {
      setFlash('이 달은 이미 모든 수급자의 청구서가 발행되었습니다.')
      return
    }
    update((d) => {
      d.billing = d.billing ?? {}
      targets.forEach((b) => {
        const due = dueFor(b.r.id)
        d.billing[billKey(month, b.r.id)] = {
          ...(d.billing[billKey(month, b.r.id)] ?? { rid: b.r.id, month, paid: 0, memo: '' }),
          rid: b.r.id,
          month,
          amount: due.amount,
          state: '청구 완료',
          billedAt: today,
          basis: due.basis,
        }
      })
    })
    setFlash(`${targets.length}명의 ${monthLabel(month)} 본인부담금 청구서를 발행했습니다. 청구대장에서 출력할 수 있습니다.`)
  }

  const openSettle = (rid: string, m = month) => {
    const row = rowOf(rid, m)
    const remain = Math.max(0, billAmountOf(rid, m) - (row?.paid ?? 0))
    setSettle({ rid, month: m, amount: String(remain), method: row?.method ?? state.contracts[rid]?.payMethod ?? '계좌이체', date: today, memo: '' })
  }

  const saveSettle = () => {
    if (!settle) return
    const amount = Number(settle.amount.replace(/[^\d]/g, '')) || 0
    if (amount <= 0) {
      setFlash('수납 금액을 넣어 주세요.')
      return
    }
    const row = rowOf(settle.rid, settle.month)
    const paid = (row?.paid ?? 0) + amount
    patch(settle.rid, settle.month, {
      paid,
      method: settle.method,
      paidAt: settle.date,
      memo: settle.memo || row?.memo,
      state: settleState(billAmountOf(settle.rid, settle.month), paid),
    })
    setFlash(`${nameOf(settle.rid)} 님 ${won(amount)} 수납을 기록했습니다. (누적 ${won(paid)})`)
    setSettle(null)
  }

  const openDun = (rid: string, m: string) => {
    const row = rowOf(rid, m)
    setDun({ rid, month: m, step: row?.dunning || '1차 안내', memo: row?.memo || '' })
  }

  const saveDun = () => {
    if (!dun) return
    patch(dun.rid, dun.month, { dunning: dun.step, memo: dun.memo })
    setFlash(`${nameOf(dun.rid)} 님 ${monthLabel(dun.month)} 미납 — ${dun.step}로 기록했습니다.`)
    setDun(null)
  }

  const saveCms = () => {
    if (!cmsEdit) return
    update((d) => {
      d.cms = { ...(d.cms ?? {}), [cmsEdit.rid]: cmsEdit }
    })
    setFlash(`${nameOf(cmsEdit.rid)} 님 자동이체 정보를 저장했습니다.`)
    setCmsEdit(null)
  }

  const toggleCms = (rid: string) => {
    const cur = state.cms?.[rid]
    if (!cur) {
      const seed = seedCms([state.residents.find((r) => r.id === rid)!], state.contracts)[rid]
      setCmsEdit(seed ?? { rid, bank: '○○은행', account: '', holder: '', start: today, state: '신청', memo: '' })
      return
    }
    const next: CmsAccount = { ...cur, state: cur.state === '해지' ? '이체 중' : '해지' }
    update((d) => {
      d.cms = { ...(d.cms ?? {}), [rid]: next }
    })
    setFlash(next.state === '해지' ? `${nameOf(rid)} 님 자동이체를 해지했습니다.` : `${nameOf(rid)} 님 자동이체를 다시 시작했습니다.`)
  }

  const medicalRows = useMemo(() => {
    return alive
      .map((r) => {
        const rows = Object.values(billing).filter((b) => b.rid === r.id && b.month.startsWith(year) && b.paid > 0)
        return { rid: r.id, name: r.name, months: rows.length, amount: rows.reduce((a, b) => a + b.paid, 0) }
      })
      .filter((x) => x.amount > 0)
  }, [alive, billing, year])

  const printCharges = () =>
    printDoc(
      <PrintPage title={`${monthLabel(month)} 본인부담금 청구대장`} sub={`${state.orgInfo.name} · 입소 계약서 기준 · 작성일 ${fmtKo(today)}`} wide sign={false}>
        <PrintTable
          head={['연번', '수급자', '등급', '부담률', '급여 본인부담①', '비급여⑧', '청구액⑩', '수납액', '잔액', '상태']}
          rows={board.map((b, i) => [
            i + 1,
            b.r.name,
            b.r.grade,
            copayLabel(b.due.rate),
            won(b.due.copay),
            won(b.due.extra),
            won(b.amount),
            won(b.paid),
            won(b.remain),
            b.state,
          ])}
        />
        <div className="mt-1.5 flex justify-between text-[10px]">
          <span>청구 {totals.issued}명 · 청구액 {won(totals.billed)} · 수납 {won(totals.collected)} · 미수 {won(totals.unpaid)}</span>
          <span>수납률 {totals.rate}%</span>
        </div>
        <div className="mt-1 text-[8px] text-neutral-600">
          청구 근거 — ① 급여 본인부담(일일 수가 × 급여일수 × 본인부담률) + ⑧ 비급여(④ 식사재료비 + ⑤ 상급침실료 + ⑥ 이·미용비 + ⑦ 간식비·기타) = ⑩ 본인부담총액
        </div>
      </PrintPage>,
    )

  const printReceipts = () => {
    const rows = Object.values(billing)
      .filter((b) => b.month === month && b.paid > 0)
      .sort((a, b) => (a.paidAt ?? '').localeCompare(b.paidAt ?? ''))
    printDoc(
      <PrintPage title={`${monthLabel(month)} 본인부담금 수납대장`} sub={`${state.orgInfo.name} · 수납 ${rows.length}건`} wide sign={false}>
        <PrintTable
          head={['수납일', '수급자', '금액', '수납방법', '비고']}
          rows={
            rows.length
              ? rows.map((b) => [b.paidAt ?? '-', nameOf(b.rid), won(b.paid), b.method ?? '-', b.memo ?? ''])
              : [['-', '수납 내역 없음', '-', '-', '-']]
          }
        />
        <div className="mt-1.5 text-[10px]">수납 합계 {won(rows.reduce((a, b) => a + b.paid, 0))}</div>
      </PrintPage>,
    )
  }

  const printUnpaid = () =>
    printDoc(
      <PrintPage title="본인부담금 미납 현황" sub={`${state.orgInfo.name} · ${fmtKo(today)} 기준`} wide sign={false}>
        <PrintTable
          head={['귀속월', '수급자', '청구액', '수납액', '미납액', '연체일', '독촉 단계']}
          rows={
            unpaidRows.length
              ? unpaidRows.map((b) => [b.month, nameOf(b.rid), won(b.amount), won(b.paid), won(b.remain), `${b.overdue}일`, b.dunning ?? '—'])
              : [['-', '미납 없음', '-', '-', '-', '-', '-']]
          }
        />
        <div className="mt-1.5 text-[10px]">미납 합계 {won(unpaidTotal)} · 납부기한은 매월 5일 기준으로 계산했습니다.</div>
      </PrintPage>,
    )

  const printMedical = () =>
    printDoc(
      <PrintPage title={`${year}년 의료비 세액공제 자료`} sub={`${state.orgInfo.name} · 보호자 요청용`} sign={false}>
        <PrintTable
          head={['수급자', '납부 개월', '본인부담금 납부액', '비고']}
          rows={
            medicalRows.length
              ? medicalRows.map((m) => [m.name, `${m.months}개월`, won(m.amount), '연말정산 제출용(참고)'])
              : [['-', '-', '납부 내역 없음', '-']]
          }
        />
        <div className="mt-1.5 text-[8px] leading-relaxed text-neutral-600">
          본인부담금 중 실제 납부한 금액을 기준으로 한 참고 자료입니다. 상급침실료 등 비급여는 공제 대상이 아닐 수 있으므로 보호자가 의료비
          영수증과 함께 확인해야 합니다.
        </div>
      </PrintPage>,
    )

  const selRow = settle ? rowOf(settle.rid, settle.month) : undefined
  const selAmount = settle ? (selRow?.amount ?? dueFor(settle.rid).amount) : 0
  const selPaid = settle ? (selRow?.paid ?? 0) : 0
  const selRemain = Math.max(0, selAmount - selPaid)

  return (
    <>
      <PageHead
        no={item.no}
        title={item.label}
        desc="1-1 수급자 기본정보의 본인부담률(일반 20%·감경 12%·8%·기초 0%)과 7-2 요양급여 수가설정(기본 수가·식대·상급침실료·기타)을 생활실(호실)과 함께 불러와 이달 청구액을 자동으로 만들고, 수납·미납·자동이체를 한 원장에서 관리합니다. 청구서는 [별지 제24호서식] 장기요양급여비용 명세서 구조로 출력합니다."
        actions={
          <>
            <Btn onClick={() => setMonth(shiftMonth(month, -1))} title="이전 달">
              <Icon.chevron className="h-4 w-4 rotate-180" />
            </Btn>
            <span className="num min-w-[112px] rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-center text-[13.5px] font-bold text-ink-800">
              {monthLabel(month)}
            </span>
            <Btn onClick={() => setMonth(shiftMonth(month, 1))} title="다음 달">
              <Icon.chevron className="h-4 w-4" />
            </Btn>
            <Btn onClick={() => setMonth(today.slice(0, 7))}>이번 달</Btn>
            <Btn variant="primary" onClick={issueAll}>
              <Icon.doc className="h-4 w-4" /> 이달 청구 일괄 발행
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="이달 청구 예상" value={Math.round(totals.expected / 10000)} unit="만원" />
        <Stat label="청구 발행" value={Math.round(totals.billed / 10000)} unit="만원" tone="blue" />
        <Stat label="수납" value={Math.round(totals.collected / 10000)} unit="만원" tone="brand" />
        <Stat label="미수" value={Math.round(totals.unpaid / 10000)} unit="만원" tone={totals.unpaid ? 'warn' : 'gray'} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={cn('tab flex items-center gap-1.5', tab === t.key && 'tab-active')} title={t.hint}>
            {t.label}
            {t.key === 'unpaid' && unpaidRows.length ? (
              <span className="num rounded bg-warn-300 px-1.5 py-[1px] text-[11.5px] font-extrabold text-manual-900">{unpaidRows.length}</span>
            ) : null}
          </button>
        ))}
        <span className="ml-auto hidden items-center gap-1.5 pr-1 text-[12px] text-ink-600 md:flex">
          <Icon.check className="h-3.5 w-3.5 text-brand-500" />
          수납률 <b className="num text-ink-700">{totals.rate}%</b> · 청구 {totals.issued}/{board.length}명
        </span>
      </div>

      {tab === 'bill' ? (
        <div className="space-y-3">
          {board.some((b) => !b.r.room) ? (
            <Banner tone="warn">
              <b>생활실이 배정되지 않은 어르신 {board.filter((b) => !b.r.room).length}명</b> — 상급침실료가 0원으로 계산됩니다.
              7-3 건물 및 생활실 설정에 방을 등록한 뒤 1-1 수급자 기본정보에서 생활실을 배정하면 그 방의 상급침실료가 자동으로 붙습니다.
            </Banner>
          ) : null}
          <Card>
            <CardHead
              title={`${monthLabel(month)} 수급자별 청구·수납`}
              sub="1-1 기본정보의 본인부담률·생활실과 7-2 요양급여 수가설정으로 계산합니다. 청구서를 발행하면 그 달 금액이 고정됩니다."
              icon={<Icon.doc />}
              right={
                <div className="flex items-center gap-1.5">
                  <Badge tone="gray">{board.length}명</Badge>
                  <Btn size="xs" onClick={printCharges}>
                    <Icon.print className="h-3 w-3" /> 청구대장
                  </Btn>
                  <Btn size="xs" onClick={printReceipts}>
                    <Icon.print className="h-3 w-3" /> 수납대장
                  </Btn>
                </div>
              }
            />
            {/* 모바일 — 카드로 청구·수납·독촉을 바로 누른다 */}
            <div className="divide-y divide-ink-100 sm:hidden">
              {board.map((b) => (
                <div key={b.r.id} className={cn('px-3 py-2.5', b.remain > 0 && b.issued && 'bg-warn-50/30')}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="text-[13px] text-ink-900">{b.r.name}</b>
                    <span className="text-[11.5px] text-ink-600">{b.r.grade} · {b.r.room}</span>
                    <Badge tone={STATE_TONE[b.state]}>{b.state}</Badge>
                    <span className="num ml-auto text-[13.5px] font-bold text-ink-900">{won(b.amount)}</span>
                  </div>
                  <div className="mt-0.5 text-[12px] text-ink-700">
                    수납 {won(b.paid)} · 잔액 {b.issued ? won(b.remain) : '—'}
                    {b.row?.dunning ? ` · ${b.row.dunning}` : ''}
                  </div>
                  <div className="mt-1 rounded-lg bg-ink-50 px-2 py-1 text-[11.5px] leading-relaxed text-ink-700">
                    급여 본인부담 ① {won(b.due.copay)} <span className="text-ink-500">({copayLabel(b.due.rate)}·{b.due.days}일)</span>
                    <br />
                    비급여 ⑧ {won(b.due.extra)}{' '}
                    <span className="text-ink-500">
                      (상급침실 {won(b.due.extras.room)}
                      {b.due.roomName ? ` · ${b.due.roomName} ${b.due.roomType}` : ''}·식대 {won(b.due.extras.meal)}·간식 {won(b.due.extras.snack)})
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {!b.row || b.state === '청구 전' ? (
                      <Btn size="sm" variant="primary" onClick={() => issueOne(b.r.id)}>청구 발행</Btn>
                    ) : b.remain > 0 ? (
                      <Btn size="sm" variant="primary" onClick={() => openSettle(b.r.id)}>수납 처리</Btn>
                    ) : (
                      <Badge tone="brand">완납</Badge>
                    )}
                    {b.row && b.remain > 0 ? (
                      <Btn size="sm" onClick={() => openDun(b.r.id, month)}>독촉</Btn>
                    ) : null}
                    <Btn size="sm" onClick={() => setDetail({ rid: b.r.id, month })}>산출 내역</Btn>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="grid-table min-w-[980px]">
                <thead>
                  <tr>
                    <th className="w-[36px]">no</th>
                    <th className="w-[124px]">수급자</th>
                    <th className="w-[84px]">등급</th>
                    <th className="w-[58px] text-right">부담률</th>
                    <th className="w-[96px] text-right">급여 ①</th>
                    <th className="w-[96px] text-right">비급여 ⑧</th>
                    <th className="w-[104px] text-right">청구액 ⑩</th>
                    <th className="w-[98px] text-right">수납액</th>
                    <th className="w-[90px] text-right">잔액</th>
                    <th className="w-[96px]">상태</th>
                    <th className="w-[216px]">조치</th>
                  </tr>
                </thead>
                <tbody>
                  {board.map((b, i) => (
                    <tr key={b.r.id} className={cn(b.remain > 0 && b.row && 'bg-warn-50/30')}>
                      <td className="num text-[12px] text-ink-600">{i + 1}</td>
                      <td>
                        <b className="text-[13.5px] text-ink-900">{b.r.name}</b>
                        <div className="text-[11.5px] text-ink-600">
                          {b.r.room || <span className="font-semibold text-warn-700">생활실 미배정</span>}
                        </div>
                        <div className="num text-[10.5px] text-ink-600">
                          {won(b.due.daily)}×{b.due.days}일
                        </div>
                        {b.issued && Math.abs(b.amount - b.due.amount) > 0 ? (
                          <div className="num text-[10.5px] font-semibold text-warn-700" title="7-2 수가·1-1 생활실로 다시 계산한 금액 — 다음 달 청구부터 적용됩니다">
                            재산정 {won(b.due.amount)}
                          </div>
                        ) : null}
                      </td>
                      <td className="text-[12.5px] text-ink-800">{b.r.grade}</td>
                      <td className="num text-right text-[12.5px] text-ink-800">{b.due.rate}%</td>
                      <td className="num text-right text-[12.5px] text-ink-700">{won(b.due.copay)}</td>
                      <td className="num text-right text-[12.5px] text-ink-700">{won(b.due.extra)}</td>
                      <td className="num text-right text-[13px] font-bold text-ink-900">{won(b.amount)}</td>
                      <td className="num text-right text-[13px] text-brand-700">{won(b.paid)}</td>
                      <td className={cn('num text-right text-[13px] font-semibold', b.remain ? 'text-warn-700' : 'text-ink-600')}>{b.issued ? won(b.remain) : '—'}</td>
                      <td>
                        <Badge tone={STATE_TONE[b.state]}>{b.state}</Badge>
                        {b.row?.dunning ? <div className="mt-0.5 text-[10.5px] text-danger-600">{b.row.dunning}</div> : null}
                      </td>
                      <td>
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          {!b.row || b.state === '청구 전' ? (
                            <Btn size="xs" variant="primary" onClick={() => issueOne(b.r.id)}>
                              청구 발행
                            </Btn>
                          ) : b.remain > 0 ? (
                            <Btn size="xs" variant="primary" onClick={() => openSettle(b.r.id)}>
                              수납 처리
                            </Btn>
                          ) : (
                            <Badge tone="brand">완납</Badge>
                          )}
                          {b.row && b.remain > 0 ? (
                            <Btn size="xs" onClick={() => openDun(b.r.id, month)}>
                              독촉
                            </Btn>
                          ) : null}
                          <Btn size="xs" onClick={() => setDetail({ rid: b.r.id, month })} title="급여·비급여 산출 근거와 명세서 출력">
                            내역
                          </Btn>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-ink-50 font-bold">
                    <td colSpan={6} className="text-right text-[12.5px] text-ink-800">
                      합계
                    </td>
                    <td className="num text-right text-[13px] text-ink-900">{won(totals.billed)}</td>
                    <td className="num text-right text-[13px] text-brand-700">{won(totals.collected)}</td>
                    <td className="num text-right text-[13px] text-warn-700">{won(totals.unpaid)}</td>
                    <td colSpan={2} className="text-[11.5px] text-ink-700">
                      수납률 {totals.rate}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="border-t border-ink-100 bg-ink-50/60 px-4 py-2 text-[12px] leading-relaxed text-ink-700">
              · <b>청구액 ⑩</b> = 급여 본인부담 ①(7-2 1일 수가 × 급여일수 × 본인부담률) + 비급여 ⑧(④ 식사재료비 + ⑤ 상급침실료 + ⑥ 이·미용비 + ⑦
              간식비·기타). 비급여는 7-2 요양급여 수가설정과 1-1 생활실(호실)로 자동 산정되고, 1-1-1 계약서에서 '개별 단가'로 바꾼 어르신만 계약서 금액을 씁니다. 수급자의 감경(0·8·12%)은 1-1 수급자 기본정보의 본인부담률을 따릅니다.<br />· 청구서를 발행하기 전에는 7-2 수가·1-1 생활실·본인부담률을 고치면 이 화면의 예상액과 새로 발행하는 청구서에 바로 반영되고, 이미 발행한 달은 원장에 남은 금액을 그대로 청구합니다.
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Card>
              <CardHead title="이달 청구 요약" sub="수급자별 금액을 눌러 수납을 기록합니다" icon={<Icon.grid />} />
              <div className="p-3">
                <div className="flex h-[168px] items-end gap-1.5">
                  {board.map((b) => {
                    const h = totals.billed ? Math.max(4, Math.round((b.amount / Math.max(...board.map((x) => x.amount), 1)) * 150)) : 4
                    return (
                      <button
                        key={b.r.id}
                        onClick={() => (b.remain ? openSettle(b.r.id) : undefined)}
                        title={`${b.r.name} ${won(b.amount)} (수납 ${won(b.paid)})`}
                        className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-1"
                      >
                        <span className="num text-[10px] text-ink-600 opacity-0 group-hover:opacity-100">{Math.round(b.amount / 10000)}</span>
                        <span className={cn('w-full rounded-t', b.remain ? 'bg-warn-400 group-hover:bg-warn-500' : 'bg-brand-400')} style={{ height: h }} />
                        <span className="w-full truncate text-center text-[10.5px] text-ink-700">{b.r.name}</span>
                      </button>
                    )
                  })}
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-ink-600">막대를 누르면 그 수급자의 수납 처리 창이 열립니다. 금액 단위 만원.</p>
              </div>
            </Card>
            <Card>
              <CardHead title="6번 화면 안내" sub="같은 원장을 보는 화면" icon={<Icon.doc />} />
              <div className="grid gap-1 p-2.5">
                {[
                  { no: '6-2', label: '본인부담금 청구관리', to: 'm-7-1' },
                  { no: '6-3', label: '본인부담금 입금관리', to: 'm-7-2' },
                  { no: '6-4', label: '본인부담금 미납관리', to: 'm-7-3' },
                  { no: '6-6', label: '본인부담금 수납·환불내역', to: 'm-7-9' },
                  { no: '6-7', label: '의료비 공제(연말정산)', to: 'm-7-2-1' },
                  { no: '6-1', label: '본인부담금 간편계산기', to: 'm-7-10' },
                ].map((m) => (
                  <button
                    key={m.to}
                    onClick={() => go(m.to)}
                    className="flex items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition hover:border-ink-200 hover:bg-ink-50"
                  >
                    <span className="num w-[38px] shrink-0 rounded bg-ink-100 px-1 py-[1px] text-center text-[11px] font-bold text-ink-700">{m.no}</span>
                    <span className="min-w-0 flex-1 text-[13px] font-semibold text-ink-800">{m.label}</span>
                    <Icon.chevron className="h-3 w-3 text-ink-500" />
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'unpaid' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label="미납 건" value={`${unpaidRows.length}`} unit="건" tone={unpaidRows.length ? 'warn' : 'gray'} />
            <Stat label="미납 합계" value={Math.round(unpaidTotal / 10000)} unit="만원" tone={unpaidTotal ? 'danger' : 'gray'} />
            <Stat label="30일 초과" value={`${unpaidRows.filter((b) => b.overdue > 30).length}`} unit="건" tone="danger" />
            <Stat label="분납 약정" value={`${unpaidRows.filter((b) => (b.memo ?? '').includes('분납')).length}`} unit="건" />
          </div>
          <Banner tone="warn">
            <b>납부기한은 매월 5일</b>입니다. 30일이 넘은 미납은 [안내 문자] → [2차 안내] → [내용증명] 순서로 남기고, 분납은 약정 내용을
            비고에 적어 두세요. 모든 독촉은 기록으로 남아 평가·정산 때 근거가 됩니다.
          </Banner>
          <Card>
            <CardHead
              title={`미납 ${unpaidRows.length}건`}
              sub="귀속월·연체일 기준 정렬 · 독촉 단계와 분납 약정을 함께 기록합니다"
              icon={<Icon.alert />}
              right={
                <Btn size="xs" onClick={printUnpaid}>
                  <Icon.print className="h-3 w-3" /> 미납현황 출력
                </Btn>
              }
            />
            <div className="divide-y divide-ink-100 sm:hidden">
              {unpaidRows.map((b) => (
                <div key={billKey(b.month, b.rid)} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="text-[13px] text-ink-900">{nameOf(b.rid)}</b>
                    <Badge tone="gray">{b.month}</Badge>
                    {b.overdue > 30 ? <Badge tone="danger">{b.overdue}일 연체</Badge> : <Badge tone="warn">{b.overdue}일</Badge>}
                    <span className="num ml-auto text-[13px] font-bold text-danger-600">{won(b.remain)}</span>
                  </div>
                  <div className="mt-0.5 text-[12px] text-ink-700">
                    청구 {won(b.amount)} · 수납 {won(b.paid)} · {b.dunning ?? '독촉 전'}
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <Btn size="sm" variant="primary" onClick={() => openSettle(b.rid, b.month)}>
                      수납 처리
                    </Btn>
                    <Btn size="sm" onClick={() => openDun(b.rid, b.month)}>
                      독촉 기록
                    </Btn>
                    <Btn
                      size="sm"
                      onClick={async () =>
                        setFlash(
                          (await copyText(
                            `[아름다운요양원] ${nameOf(b.rid)} 님 ${monthLabel(b.month)} 본인부담금 ${won(b.remain)}이 미납되어 안내드립니다. 납부기한은 매월 5일이며, 문의는 031-000-0000으로 연락 주세요.`,
                          ))
                            ? '안내 문자 문구를 복사했습니다. 문자 발송 메뉴에서 붙여 넣으세요.'
                            : '복사가 막혀 있습니다. 문구를 직접 확인해 주세요.',
                        )
                      }
                    >
                      문자 문구
                    </Btn>
                  </div>
                </div>
              ))}
              {!unpaidRows.length ? <div className="px-3 py-8 text-center text-[13px] text-ink-600">미납이 없습니다.</div> : null}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="grid-table min-w-[900px]">
                <thead>
                  <tr>
                    <th className="w-[84px]">귀속월</th>
                    <th>수급자</th>
                    <th className="w-[110px] text-right">청구액</th>
                    <th className="w-[110px] text-right">수납액</th>
                    <th className="w-[110px] text-right">미납액</th>
                    <th className="w-[92px]">연체</th>
                    <th className="w-[110px]">독촉 단계</th>
                    <th className="w-[250px]">조치</th>
                  </tr>
                </thead>
                <tbody>
                  {unpaidRows.map((b) => (
                    <tr key={billKey(b.month, b.rid)}>
                      <td className="num text-[12.5px] text-ink-800">{b.month}</td>
                      <td>
                        <b className="text-[13.5px] text-ink-900">{nameOf(b.rid)}</b>
                        {b.memo ? <div className="truncate text-[11.5px] text-ink-600">{b.memo}</div> : null}
                      </td>
                      <td className="num text-right text-[12.5px]">{won(b.amount)}</td>
                      <td className="num text-right text-[12.5px] text-brand-700">{won(b.paid)}</td>
                      <td className="num text-right text-[13px] font-bold text-danger-600">{won(b.remain)}</td>
                      <td>
                        <Badge tone={b.overdue > 30 ? 'danger' : 'warn'}>{b.overdue}일</Badge>
                      </td>
                      <td className="text-[12.5px] text-ink-800">{b.dunning ?? '—'}</td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <Btn size="xs" variant="primary" onClick={() => openSettle(b.rid, b.month)}>
                            수납
                          </Btn>
                          <Btn size="xs" onClick={() => openDun(b.rid, b.month)}>
                            독촉
                          </Btn>
                          <Btn
                            size="xs"
                            onClick={async () =>
                              setFlash(
                                (await copyText(
                                  `[아름다운요양원] ${nameOf(b.rid)} 님 ${monthLabel(b.month)} 본인부담금 ${won(b.remain)}이 미납되어 안내드립니다. 납부기한은 매월 5일이며, 문의는 031-000-0000으로 연락 주세요.`,
                                ))
                                  ? '안내 문자 문구를 복사했습니다.'
                                  : '복사가 막혀 있습니다.',
                              )
                            }
                          >
                            문자
                          </Btn>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!unpaidRows.length ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-10 text-center text-[13px] text-ink-600">
                        최근 6개월 미납이 없습니다.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'cms' ? (
        <div className="space-y-3">
          <Card>
            <CardHead
              title="자동이체(CMS) 신청·해지"
              sub="수급자별 출금 계좌를 관리합니다. 해지해도 이미 수납된 내역은 그대로 남습니다."
              icon={<Icon.check />}
              right={<Badge tone="brand">{Object.values(state.cms ?? {}).filter((c) => c.state !== '해지').length}명 이체 중</Badge>}
            />
            <div className="divide-y divide-ink-100 sm:hidden">
              {alive.map((r) => {
                const c = state.cms?.[r.id]
                return (
                  <div key={r.id} className="flex flex-wrap items-center gap-1.5 px-3 py-2">
                    <b className="text-[13.5px] text-ink-900">{r.name}</b>
                    <Badge tone={!c ? 'gray' : c.state === '해지' ? 'danger' : 'brand'}>{c?.state ?? '미신청'}</Badge>
                    <span className="num ml-auto text-[11.5px] text-ink-700">{c ? `${c.bank} ${c.account}` : '—'}</span>
                    <div className="flex w-full gap-1.5 pt-1">
                      <Btn size="xs" onClick={() => (c ? setCmsEdit({ ...c }) : toggleCms(r.id))}>
                        {c ? '정보 수정' : '신청'}
                      </Btn>
                      {c ? (
                        <Btn size="xs" variant={c.state === '해지' ? 'primary' : 'danger'} onClick={() => toggleCms(r.id)}>
                          {c.state === '해지' ? '다시 시작' : '해지'}
                        </Btn>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="grid-table min-w-[760px]">
                <thead>
                  <tr>
                    <th>수급자</th>
                    <th className="w-[110px]">은행</th>
                    <th className="w-[150px]">계좌</th>
                    <th className="w-[84px]">예금주</th>
                    <th className="w-[96px]">신청일</th>
                    <th className="w-[92px]">상태</th>
                    <th className="w-[150px]">조치</th>
                  </tr>
                </thead>
                <tbody>
                  {alive.map((r) => {
                    const c = state.cms?.[r.id]
                    return (
                      <tr key={r.id}>
                        <td>
                          <b className="text-[13.5px] text-ink-900">{r.name}</b>
                          <div className="text-[11.5px] text-ink-600">{r.grade}</div>
                        </td>
                        <td className="text-[12.5px] text-ink-800">{c?.bank ?? '—'}</td>
                        <td className="num text-[12.5px] text-ink-800">{c?.account ?? '—'}</td>
                        <td className="text-[12.5px] text-ink-800">{c?.holder ?? '—'}</td>
                        <td className="num text-[12.5px] text-ink-700">{c?.start ?? '—'}</td>
                        <td>
                          <Badge tone={!c ? 'gray' : c.state === '해지' ? 'danger' : 'brand'}>{c?.state ?? '미신청'}</Badge>
                        </td>
                        <td>
                          <div className="flex gap-1">
                            <Btn size="xs" onClick={() => (c ? setCmsEdit({ ...c }) : toggleCms(r.id))}>
                              {c ? '수정' : '신청'}
                            </Btn>
                            {c ? (
                              <Btn size="xs" variant={c.state === '해지' ? 'primary' : 'danger'} onClick={() => toggleCms(r.id)}>
                                {c.state === '해지' ? '다시 시작' : '해지'}
                              </Btn>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Card>
              <CardHead title="수납 내역" sub="최근 3개월 · 방법별로 확인" icon={<Icon.history />} right={<Badge tone="gray">{Object.values(billing).filter((b) => b.paid > 0).length}건</Badge>} />
              <div className="max-h-[360px] overflow-y-auto">
                <table className="grid-table min-w-[560px]">
                  <thead>
                    <tr>
                      <th className="w-[96px]">수납일</th>
                      <th>수급자</th>
                      <th className="w-[92px]">귀속월</th>
                      <th className="w-[104px] text-right">금액</th>
                      <th className="w-[92px]">방법</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.values(billing)
                      .filter((b) => b.paid > 0 && b.paidAt)
                      .sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
                      .slice(0, 40)
                      .map((b) => (
                        <tr key={billKey(b.month, b.rid)}>
                          <td className="num text-[12px] text-ink-700">{b.paidAt}</td>
                          <td className="text-[13px] font-semibold text-ink-800">{nameOf(b.rid)}</td>
                          <td className="num text-[12px] text-ink-700">{b.month}</td>
                          <td className="num text-right text-[13px] text-brand-700">{won(b.paid)}</td>
                          <td className="text-[12px] text-ink-800">{b.method ?? '—'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <CardHead
                title="의료비 세액공제 자료"
                sub="연말정산용 · 보호자 요청 시 출력"
                icon={<Icon.doc />}
                right={
                  <div className="flex items-center gap-1">
                    <Pick
                      value={year}
                      onPick={setYear}
                      size="xs"
                      ariaLabel="연도"
                      options={['2024', '2025', '2026'].map((y) => ({ value: y, label: y }))}
                    />
                    <Btn size="xs" onClick={printMedical}>
                      <Icon.print className="h-3 w-3" /> 출력
                    </Btn>
                  </div>
                }
              />
              <div className="divide-y divide-ink-100">
                {medicalRows.map((m) => (
                  <div key={m.rid} className="flex items-center gap-2 px-3.5 py-2">
                    <b className="text-[13.5px] text-ink-800">{m.name}</b>
                    <span className="text-[11.5px] text-ink-600">{m.months}개월</span>
                    <span className="num ml-auto text-[13px] font-bold text-ink-900">{won(m.amount)}</span>
                  </div>
                ))}
                {!medicalRows.length ? <div className="px-3 py-8 text-center text-[13px] text-ink-600">{year}년 납부 내역이 없습니다.</div> : null}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'report' ? (
        <div className="space-y-3">
          <Card>
            <CardHead title="최근 6개월 청구·수납 추이" sub="원장에 남은 청구액·수납액·미수금" icon={<Icon.grid />} />
            <div className="p-4">
              <div className="flex h-[190px] items-end gap-3">
                {trend.map((t) => {
                  const max = Math.max(...trend.map((x) => x.billed), 1)
                  return (
                    <div key={t.month} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                      <div className="flex h-[150px] w-full items-end justify-center gap-1">
                        <span className="w-[46%] rounded-t bg-accent-400" style={{ height: Math.max(2, Math.round((t.billed / max) * 150)) }} title={`청구 ${won(t.billed)}`} />
                        <span className="w-[46%] rounded-t bg-brand-500" style={{ height: Math.max(2, Math.round((t.paid / max) * 150)) }} title={`수납 ${won(t.paid)}`} />
                      </div>
                      <span className="num text-[11px] text-ink-700">{t.month.slice(2)}</span>
                      <span className="num text-[10.5px] text-ink-600">{t.billed ? `${Math.round((t.paid / t.billed) * 100)}%` : '—'}</span>
                    </div>
                  )
                })}
              </div>
              <div className="mt-2 flex items-center gap-3 text-[11.5px] text-ink-700">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-accent-400" /> 청구
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-brand-500" /> 수납
                </span>
                <span className="ml-auto">% 는 수납률</span>
              </div>
            </div>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { title: '월별 청구대장', sub: '수급자별 청구·수납·잔액', run: printCharges, no: '6-2' },
              { title: '수납대장', sub: '수납일·방법·금액', run: printReceipts, no: '6-5·6-6' },
              { title: '미납 현황', sub: '연체일·독촉 단계', run: printUnpaid, no: '6-4' },
              { title: '의료비 공제 자료', sub: `${year}년 납부액`, run: printMedical, no: '6-7' },
            ].map((c) => (
              <Card key={c.title}>
                <div className="p-3.5">
                  <Badge tone="gray">{c.no}</Badge>
                  <div className="mt-1.5 text-[13px] font-bold text-ink-900">{c.title}</div>
                  <div className="mt-0.5 text-[12px] text-ink-600">{c.sub}</div>
                  <Btn size="sm" className="mt-2 w-full" onClick={c.run}>
                    <Icon.print className="h-3.5 w-3.5" /> 출력
                  </Btn>
                </div>
              </Card>
            ))}
          </div>

          <Banner tone="blue">
            <b>마감 순서</b> — ① 이달 청구 일괄 발행 → ② 입금·카드 수납 확인 → ③ 미납 독촉 기록 → ④ 청구대장·수납대장 출력·보관. 청구액은
            입소 계약서(1-1-1)나 1-1 기본정보의 본인부담률이 바뀌면 다음 달부터 새 값으로 계산되고, 이미 발행한 달은 그대로 남습니다.
          </Banner>
        </div>
      ) : null}

      {/* 산출 내역 — 급여 ①·②·③ + 비급여 ④~⑦ = ⑩ */}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={`${detail ? nameOf(detail.rid) : ''} 본인부담금 산출 내역`}
        sub={detail ? `${monthLabel(detail.month)} · 1-1 기본정보의 본인부담률 + 계약서 비급여로 자동 계산` : ''}
        size="md"
        footer={
          <>
            <Btn onClick={() => setDetail(null)}>닫기</Btn>
            {detail ? (
              <Btn onClick={() => openBasic(detail.rid)} title="1-1 수급자 기본정보에서 본인부담률 수정">
                <Icon.pen className="h-3.5 w-3.5" /> 본인부담률 수정
              </Btn>
            ) : null}
            {detail ? (
              <Btn onClick={() => openContract(detail.rid)} title="입소 계약서에서 수가·비급여 수정">
                <Icon.pen className="h-3.5 w-3.5" /> 계약서 수정
              </Btn>
            ) : null}
            {detail ? (
              <Btn variant="primary" onClick={() => printStatement(detail.rid, detail.month)}>
                <Icon.print className="h-3.5 w-3.5" /> 명세서 출력
              </Btn>
            ) : null}
          </>
        }
      >
        {detail
          ? (() => {
              const d = dueFor(detail.rid, detail.month)
              const res = state.residents.find((x) => x.id === detail.rid)
              const ledger = rowOf(detail.rid, detail.month)
              const amount = ledger && ledger.state !== '청구 전' ? ledger.amount : d.amount
              const paid = ledger?.paid ?? 0
              const c = state.contracts[detail.rid]
              return (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-ink-200">
                    <div className="flex items-center justify-between gap-2 border-b border-ink-100 bg-ink-50/70 px-3 py-2">
                      <b className="text-[13.5px] text-ink-700">
                        급여 ③ <span className="font-normal text-ink-600">({res?.grade} · {d.days}일 · {copayLabel(d.rate)})</span>
                      </b>
                      <span className="num text-[13.5px] font-bold text-ink-900">{won(d.copay + d.benefit)}</span>
                    </div>
                    <div className="space-y-1.5 px-3 py-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-semibold text-ink-700">① 본인부담금</span>
                        <span className="flex items-baseline gap-2">
                          <span className="num text-[11.5px] text-ink-600">{won(d.daily)} × {d.days}일 × {d.rate}%</span>
                          <b className="num text-[13px] text-ink-900">{won(d.copay)}</b>
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] text-ink-800">② 공단부담금</span>
                        <span className="flex items-baseline gap-2">
                          <span className="text-[11.5px] text-ink-600">급여비용 − 본인부담</span>
                          <b className="num text-[13.5px] text-ink-700">{won(d.benefit)}</b>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-ink-200">
                    <div className="flex items-center justify-between gap-2 border-b border-ink-100 bg-ink-50/70 px-3 py-2">
                      <b className="text-[13.5px] text-ink-700">
                        비급여 ⑧{' '}
                        <span className="font-normal text-ink-600">
                          {d.mode === 'custom' ? '(계약서 개별 단가)' : '(7-2 표준 수가)'}
                          {d.roomName ? ` · ${d.roomName} ${d.roomType}` : ' · 생활실 미배정'}
                        </span>
                      </b>
                      <span className="num text-[13.5px] font-bold text-ink-900">{won(d.extra)}</span>
                    </div>
                    <div className="space-y-1.5 px-3 py-2.5">
                      {d.extras.lines.map((l) => (
                        <div key={`${l.no}-${l.key}`} className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 text-[13px] text-ink-800">
                            <span className="mr-1 text-[11.5px] text-ink-600">{l.no}</span>
                            {l.label}
                          </span>
                          <span className="flex shrink-0 items-baseline gap-2">
                            <span className="text-[11.5px] text-ink-600">{l.hint}</span>
                            <b className={cn('num text-[13.5px]', l.amount ? 'text-ink-800' : 'text-ink-500')}>{won(l.amount)}</b>
                          </span>
                        </div>
                      ))}
                      {!d.extra ? <div className="text-[12px] text-ink-600">등록된 비급여가 없습니다 — 7-2 요양급여 수가설정에서 식대·상급침실료·기타 비용을 확인해 주세요.</div> : null}
                    </div>

                    {/* ⑦ 기타 실비 — 항목 + 금액 다중 입력 (6-1 간편계산기와 같은 장부) */}
                    <div className="border-t border-ink-100 px-3 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[12.5px] font-bold text-ink-800">
                          ⑦ 기타 실비
                          <span className="ml-1.5 font-normal text-ink-600">{monthLabel(detail.month)} · 약값·병원비·의류 구입비 등</span>
                        </div>
                        <span className="flex items-center gap-2">
                          <b className="num text-[13px] text-ink-900">{won(d.itemsTotal)}</b>
                          <Btn size="xs" onClick={() => setCostItems(detail.rid, [...costItems(detail.rid, detail.month), { id: `ec${Date.now()}`, name: '', amount: 0 }], detail.month)}>
                            <Icon.plus className="h-3 w-3" /> 항목 추가
                          </Btn>
                        </span>
                      </div>
                      {costItems(detail.rid, detail.month).length ? (
                        <div className="mt-1.5 space-y-1">
                          {costItems(detail.rid, detail.month).map((it, i) => {
                            const list = costItems(detail.rid, detail.month)
                            return (
                              <div key={it.id} className="flex flex-wrap items-center gap-1.5">
                                <Inp
                                  value={it.name}
                                  onChange={(v) => setCostItems(detail.rid, list.map((x, j) => (j === i ? { ...x, name: v } : x)), detail.month)}
                                  placeholder="항목명 — 예) 약값"
                                  ariaLabel="기타 실비 항목명"
                                  className="min-w-0 flex-1"
                                />
                                <Inp
                                  value={String(it.amount || '')}
                                  onChange={(v) => setCostItems(detail.rid, list.map((x, j) => (j === i ? { ...x, amount: Number(v.replace(/[^\d]/g, '')) || 0 } : x)), detail.month)}
                                  placeholder="0"
                                  ariaLabel="기타 실비 금액"
                                  className="w-[92px] text-right"
                                />
                                <span className="text-[12px] text-ink-600">원</span>
                                <Btn size="xs" onClick={() => setCostItems(detail.rid, list.filter((_, j) => j !== i), detail.month)} title="이 항목 삭제">
                                  삭제
                                </Btn>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <div className="mt-1 text-[11.5px] text-ink-600">
                          이 달에 적어 둔 기타 실비가 없습니다 — [항목 추가]로 적으면 ⑦ 기타 · ⑧ 비급여 · ⑩ 총액에 바로 더해집니다.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-brand-50 px-3 py-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-brand-800">⑩ 본인부담총액 (①+⑧)</span>
                      <span className="num text-[20px] font-extrabold text-brand-700">{won(amount)}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11.5px] text-brand-800/70">
                      <span>수납 {won(paid)}</span>
                      <span>잔액 {won(Math.max(0, amount - paid))}</span>
                      <span>{ledger?.state ?? '청구 전'}</span>
                      <span>계약 {c?.no ?? '미작성'}</span>
                    </div>
                  </div>

                  <p className="text-[11.5px] leading-relaxed text-ink-600">
                    급여 ①은 7-2 기본 수가 × 급여일수 × 본인부담률이고, 비급여 ⑧은 7-2 수가설정(식대 · 상급침실료 · 기타)과 1-1 생활실로 자동 산정됩니다.
                    [본인부담률 수정]에서 감경 구분을, [계약서 수정]에서 그 어르신만의 개별 단가를 고칠 수 있습니다. 이미 발행한 달은 원장에 남은 금액을 그대로 청구합니다.
                  </p>
                </div>
              )
            })()
          : null}
      </Modal>

      {/* 수납 처리 */}
      <Modal
        open={!!settle}
        onClose={() => setSettle(null)}
        title={`${settle ? nameOf(settle.rid) : ''} 본인부담금 수납`}
        sub={settle ? `${monthLabel(settle.month)} · 청구 ${won(selAmount)} · 수납 ${won(selPaid)} · 잔액 ${won(selRemain)}` : ''}
        size="sm"
        footer={
          <>
            <Btn onClick={() => setSettle(null)}>취소</Btn>
            <Btn
              onClick={() => {
                if (!settle) return
                setSettle({ ...settle, amount: String(selRemain) })
              }}
            >
              잔액 채우기
            </Btn>
            <Btn variant="primary" onClick={saveSettle}>
              수납 기록
            </Btn>
          </>
        }
      >
        {settle ? (
          <div className="grid gap-2.5">
            <Field label="수납 금액" required hint={`잔액 ${won(selRemain)}`}>
              <Inp value={settle.amount} onChange={(v) => setSettle({ ...settle, amount: v })} />
            </Field>
            <Field label="수납일">
              <Inp type="date" value={settle.date} onChange={(v) => setSettle({ ...settle, date: v })} />
            </Field>
            <Field label="수납 방법">
              <Pick
                value={settle.method}
                onPick={(v) => setSettle({ ...settle, method: v })}
                size="sm"
                options={METHODS.map((m) => ({ value: m, label: m }))}
              />
            </Field>
            <Field label="비고" hint="분납 약정·입금자명 등">
              <Inp value={settle.memo} onChange={(v) => setSettle({ ...settle, memo: v })} placeholder="예) 보호자 계좌 이체" />
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* 독촉 기록 */}
      <Modal
        open={!!dun}
        onClose={() => setDun(null)}
        title={`${dun ? nameOf(dun.rid) : ''} 미납 독촉 기록`}
        sub={dun ? `${monthLabel(dun.month)} · 잔액 ${won(rowOf(dun.rid, dun.month)?.amount ? Math.max(0, (rowOf(dun.rid, dun.month)?.amount ?? 0) - (rowOf(dun.rid, dun.month)?.paid ?? 0)) : 0)}` : ''}
        size="sm"
        footer={
          <>
            <Btn onClick={() => setDun(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveDun}>
              기록
            </Btn>
          </>
        }
      >
        {dun ? (
          <div className="grid gap-2.5">
            <Field label="독촉 단계">
              <Pick
                value={dun.step}
                onPick={(v) => setDun({ ...dun, step: v })}
                size="sm"
                options={['1차 안내', '2차 안내', '내용증명', '방문 안내', '분납 약정'].map((s) => ({ value: s, label: s }))}
              />
            </Field>
            <Field label="메모" hint="통화 내용·분납 일정 등">
              <Inp value={dun.memo} onChange={(v) => setDun({ ...dun, memo: v })} placeholder="예) 12월 10일 잔액 입금 약속" />
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* CMS 정보 */}
      <Modal
        open={!!cmsEdit}
        onClose={() => setCmsEdit(null)}
        title={`${cmsEdit ? nameOf(cmsEdit.rid) : ''} 자동이체 정보`}
        sub="계좌는 시제품 가상 정보입니다. 실제 출금은 금융기관 CMS 연동 후에 이뤄집니다."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setCmsEdit(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveCms}>
              저장
            </Btn>
          </>
        }
      >
        {cmsEdit ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="은행">
              <Inp value={cmsEdit.bank} onChange={(v) => setCmsEdit({ ...cmsEdit, bank: v })} />
            </Field>
            <Field label="계좌번호">
              <Inp value={cmsEdit.account} onChange={(v) => setCmsEdit({ ...cmsEdit, account: v })} />
            </Field>
            <Field label="예금주">
              <Inp value={cmsEdit.holder} onChange={(v) => setCmsEdit({ ...cmsEdit, holder: v })} />
            </Field>
            <Field label="신청일">
              <Inp type="date" value={cmsEdit.start} onChange={(v) => setCmsEdit({ ...cmsEdit, start: v })} />
            </Field>
            <Field label="상태" className="sm:col-span-2">
              <Pick
                value={cmsEdit.state}
                onPick={(v) => setCmsEdit({ ...cmsEdit, state: v as CmsAccount['state'] })}
                size="sm"
                options={['신청', '이체 중', '해지'].map((s) => ({ value: s, label: s }))}
              />
            </Field>
            <Field label="메모" className="sm:col-span-2">
              <Inp value={cmsEdit.memo} onChange={(v) => setCmsEdit({ ...cmsEdit, memo: v })} />
            </Field>
          </div>
        ) : null}
      </Modal>

      <p className="mt-3 text-[12px] text-ink-600">
        기준일 {fmtKo(today)} · 청구액은 1-1 수급자 기본정보의 본인부담률·생활실과 7-2 요양급여 수가설정(기본 수가·식대·상급침실료·기타)으로
        계산한 참고 금액입니다. 실제 청구는 공단 청구 결과와 보호자 감경 확인 후 확정됩니다. · 납부기한 매월 5일
      </p>
    </>
  )
}

/* ════════════════════════════════════════════════════════════
 * [별지 제24호서식] 장기요양급여비용 명세서 — 계약서 비급여 칸에서 자동 산출
 *   ③ 급여 계(①+②) · ⑧ 비급여 계(④+⑤+⑥+⑦) · ⑨ 총액 · ⑩ 본인부담총액
 *   ⑪ 이미 납부한 금액 · ⑫ 수납금액 — 원장(청구·수납) 상태를 그대로 읽는다.
 * ════════════════════════════════════════════════════════════ */
export function FeeStatement({ rid, month }: { rid: string; month: string }) {
  const { state } = useStore()
  const r = state.residents.find((x) => x.id === rid)
  const c = state.contracts[rid]
  const row = state.billing?.[billKey(month, rid)]
  const due = dueForResident(state, rid, month)
  const ex = due.extras
  /* 청구서를 발행한 달은 원장 금액, 아직 발행 전이면 지금 계약서로 계산한 금액 */
  const amount = row && row.state !== '청구 전' ? row.amount : due.amount
  const paid = row?.paid ?? 0
  const done = amount > 0 && paid >= amount
  const prev = done ? 0 : paid
  const receipt = Math.max(0, amount - prev)
  const method = row?.method ?? c?.payMethod ?? '계좌이체'
  const byCard = done && method === '카드' ? paid : 0
  const byCashR = done && method === '현금영수증' ? paid : 0
  const byCash = done && method === '현금' ? paid : 0
  const sum = done ? paid : 0
  const y = Number(month.slice(0, 4))
  const mo = Number(month.slice(5, 7))
  const lastDay = new Date(y, mo, 0).getDate()
  const period = `${y}.${mo}.1. ~ ${y}.${mo}.${lastDay}.`
  const receiptNo = `${c?.no ?? '—'}-${month.replace('-', '')}`
  const perDay = due.days ? Math.round(due.copay / due.days) : 0
  const notes: string[] = []
  if (amount <= 0) notes.push('면제')
  else if (!paid) notes.push('청구 전(수납 전)')
  else if (!done) notes.push(`일부 납부 ${won(paid)} · 미수 ${won(amount - paid)}`)
  if (done && !['카드', '현금', '현금영수증'].includes(method)) notes.push(`수납방법 ${method}`)
  notes.push(`급여 1일 ${won(perDay)}`)
  if (due.roomName) notes.push(`상급침실 ${due.roomName}(${due.roomType}) ${won(due.extras.room)}`)
  else if (due.extras.room) notes.push(`상급침실 ${due.roomType} ${won(due.extras.room)}`)

  const th = 'border border-neutral-500 bg-neutral-100 px-1.5 py-[3px] text-left align-middle font-bold'
  const td = 'border border-neutral-500 px-1.5 py-[3px] align-middle'

  return (
    <PrintPage
      title="장기요양급여비용 명세서"
      sub="노인장기요양보험법 시행규칙 [별지 제24호서식] <개정 2013.6.10>"
      sign={false}
      seal={false}
    >
      <div className="mb-1 flex justify-end gap-3 text-[8.6px]">
        <span>□ 퇴소</span>
        <span>□ 중간</span>
      </div>
      <table className="w-full border-collapse text-[8.4px]">
        <tbody>
          <tr>
            <th className={`${th} w-[92px]`}>장기요양기관기호</th>
            <td className={td}>{state.orgInfo.orgNo}</td>
            <th className={`${th} w-[92px]`}>장기요양기관명</th>
            <td className={td}>{state.orgInfo.name}</td>
          </tr>
          <tr>
            <th className={th}>주소</th>
            <td className={td}>{state.orgInfo.address}</td>
            <th className={th}>사업자등록번호</th>
            <td className={td}>{state.orgInfo.bizNo}</td>
          </tr>
        </tbody>
      </table>
      <table className="w-full border-collapse border-t-0 text-[8.4px]">
        <thead>
          <tr className="bg-neutral-100 text-center">
            <th className={`${th} text-center`}>성명</th>
            <th className={`${th} text-center`}>장기요양 인정번호</th>
            <th className={`${th} text-center`}>급여제공기간</th>
            <th className={`${th} text-center`}>영수증 번호</th>
          </tr>
        </thead>
        <tbody>
          <tr className="text-center">
            <td className={td}>{r?.name ?? rid}</td>
            <td className={`${td} num`}>{r?.certNo ?? '—'}</td>
            <td className={`${td} num`}>{period}</td>
            <td className={`${td} num`}>{receiptNo}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse border-t-0 text-[8.4px]">
        <thead>
          <tr className="bg-neutral-100 text-center">
            <th className={`${th} text-center`} colSpan={2}>
              항목
            </th>
            <th className={`${th} w-[86px] text-center`}>금액</th>
            <th className={`${th} text-center`} colSpan={2}>
              금액산정내역
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th className={`${th} w-[34px] text-center`} rowSpan={3}>
              급여
            </th>
            <td className={`${td} text-center`}>본인부담금①</td>
            <td className={`${td} num text-right`}>{won(due.copay)}</td>
            <td className={td}>총액(급여+비급여) ⑨(③+⑧)</td>
            <td className={`${td} num text-right`}>{won(due.copay + due.benefit + ex.total)}</td>
          </tr>
          <tr>
            <td className={`${td} text-center`}>공단부담금②</td>
            <td className={`${td} num text-right`}>{won(due.benefit)}</td>
            <td className={td}>본인부담총액 ⑩(①+⑧)</td>
            <td className={`${td} num text-right`}>{won(amount)}</td>
          </tr>
          <tr>
            <td className={`${td} text-center`}>급여 계③(①+②)</td>
            <td className={`${td} num text-right`}>{won(due.copay + due.benefit)}</td>
            <td className={td}>이미 납부한 금액⑪</td>
            <td className={`${td} num text-right`}>{won(prev)}</td>
          </tr>
          <tr>
            <th className={`${th} text-center`} rowSpan={6}>
              비급여
            </th>
            <td className={`${td} text-center`}>식사재료비④</td>
            <td className={`${td} num text-right`}>{won(ex.meal)}</td>
            <td className={td}>수납금액 ⑫(⑩-⑪)</td>
            <td className={`${td} num text-right`}>{won(receipt)}</td>
          </tr>
          <tr>
            <td className={`${td} text-center`}>상급침실 이용에 따른 추가비용⑤</td>
            <td className={`${td} num text-right`}>{won(ex.room)}</td>
            <td className={`${td} text-center`}>카드</td>
            <td className={`${td} num text-right`}>{byCard ? won(byCard) : ''}</td>
          </tr>
          <tr>
            <td className={`${td} text-center`}>이·미용비⑥</td>
            <td className={`${td} num text-right`}>{won(ex.beauty)}</td>
            <td className={`${td} text-center`}>현금영수증</td>
            <td className={`${td} num text-right`}>{byCashR ? won(byCashR) : ''}</td>
          </tr>
          <tr>
            <td className={`${td} text-center`}>간식비⑦</td>
            <td className={`${td} num text-right`}>{won(ex.snack)}</td>
            <td className={`${td} text-center`}>현금</td>
            <td className={`${td} num text-right`}>{byCash ? won(byCash) : ''}</td>
          </tr>
          <tr>
            <td className={`${td} text-center`}>
              기타⑦{c?.extraNote ? `(${c.extraNote})` : ''}
              {due.items.length ? `[${due.items.map((i) => `${i.name || '실비'} ${won(i.amount)}`).join(' · ')}]` : ''}
            </td>
            <td className={`${td} num text-right`}>{won(ex.other)}</td>
            <td className={`${td} text-center`}>합계</td>
            <td className={`${td} num text-right`}>{sum ? won(sum) : ''}</td>
          </tr>
          <tr>
            <td className={`${td} text-center`}>비급여 계⑧(④+⑤+⑥+⑦)</td>
            <td className={`${td} num text-right`}>{won(ex.total)}</td>
            <td className={td}>※ 비고</td>
            <td className={td}>{notes.join(' · ')}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse border-t-0 text-[8.2px]">
        <tbody>
          <tr>
            <th className={`${th} w-[80px] text-center`} rowSpan={2}>
              현금영수증
            </th>
            <th className={`${th} w-[92px]`}>신분확인번호</th>
            <td className={td} />
            <th className={`${th} w-[92px]`}>현금승인번호</th>
            <td className={td} />
          </tr>
          <tr>
            <th className={th}>발급 구분</th>
            <td className={td} colSpan={3}>
              □ 소득세법 □ 조세특례제한법 (해당 없으면 비워 둡니다)
            </td>
          </tr>
          <tr>
            <th className={`${th} text-center`} rowSpan={2}>
              신용카드
              <br />
              사용하실 때
            </th>
            <th className={th}>회원번호</th>
            <td className={td} />
            <th className={th}>승인번호</th>
            <td className={td} />
          </tr>
          <tr>
            <th className={th}>카드종류</th>
            <td className={td} />
            <th className={th}>할부 · 유효기간 · 가맹점번호</th>
            <td className={td} />
          </tr>
        </tbody>
      </table>

      <div className="mt-3 text-center text-[10px]">
        {y}년 {mo}월 {Number(todayISO().slice(8))}일
      </div>
      <div className="mt-1 flex justify-between px-2 text-[10px]">
        <span>장기요양기관 : {state.orgInfo.name}</span>
        <span>대표자 : {state.orgInfo.ceo} (인)</span>
      </div>
      <div className="mt-2 space-y-0.5 text-[7.4px] leading-relaxed text-neutral-600">
        <p>
          * 이 명세서(영수증)는 「소득세법」에 따른 의료비 또는 「조세특례제한법」에 따른 현금영수증(현금영수증 승인번호가 적힌 경우) 공제신청에 사용할 수
          있습니다. 다만, 지출증빙용으로 발급된 현금영수증(지출증빙)은 공제신청에 사용할 수 없습니다.
        </p>
        <p>* 이 명세서(영수증)에 대한 세부내역을 요구할 수 있습니다.</p>
        <p>* 비고란은 장기요양기관의 임의활용 란으로 사용하며, 복지용구의 경우 품목과 구입·대여를 구분하여 적습니다.</p>
      </div>
    </PrintPage>
  )
}
