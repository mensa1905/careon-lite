import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Pick, Stat } from '../components/ui'
import { PrintPage } from '../components/PrintDocs'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate } from '../components/EditGate'
import { access, rolesTextOf } from '../lib/permissions'
import { monthDates } from '../lib/attendance'
import { won, feeOfGrade } from '../data/fees'
import { fmtKoFull, todayISO } from '../lib/date'
import {
  DEFAULT_RATES,
  RATE_DEFS,
  contractOf,
  latestWorkMonth,
  monthKeyOf,
  payOf,
  payrollMonth,
  payrollTotal,
  retireOf,
  type PayResult,
} from '../lib/payroll'
import type { AppState, PayAdjust, PayContract } from '../lib/types'
import { cn } from '../lib/cn'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 9 직원 급여관리 — 급여기초 설정(8-1) · 급여대장(8-2) · 퇴직적립금(8-3) · 인건비(8-4) · 명세서(8-5)
 *  · 5-1 직원정보(입사일·근로계약·4대보험)와 5-2 근무일정표·5-3 출퇴근 실적을 그대로 받아
 *    기본급·야간/연장수당·4대보험·소득세·실지급액을 계산한다.
 *  · 급여대장(8-2)·퇴직적립금(8-3)·급여계약(11-3)·요율(8-1)은 대표(원장)가 관리하고
 *    시설장은 조회한다. 급여명세서(8-5)는 본인 것이 먼저 보이고, 대표·시설장은 전 직원을 본다.
 *  · 서버가 없는 시제품이므로 값은 이 브라우저(localStorage)에만 남는다.
 * ──────────────────────────────────────────────────────────── */

type PayScreen = 'm-11-1' | 'm-11-2' | 'm-11-3' | 'm-11-4' | 'm-11-5' | 'm-11-6'

const TABS: { key: PayScreen; no: string; label: string }[] = [
  { key: 'm-11-4', no: '8-1', label: '급여기초 설정' },
  { key: 'm-11-1', no: '8-2', label: '월별 급여대장' },
  { key: 'm-11-2', no: '8-3', label: '퇴직적립금' },
  { key: 'm-11-5', no: '8-4', label: '인건비 비율' },
  { key: 'm-11-6', no: '8-5', label: '급여명세서' },
]

function PayTabs({ screen }: { screen: PayScreen }) {
  const { state, go } = useStore()
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
      {TABS.filter((t) => access(state, t.key).canView).map((t) => (
        <button key={t.key} onClick={() => go(t.key)} className={cn('tab', screen === t.key && 'tab-active')}>
          <span className="num mr-1 text-[11px] opacity-60">{t.no}</span>
          {t.label}
        </button>
      ))}
    </div>
  )
}

const num = (n: number) => Math.round(n).toLocaleString('ko-KR')
const monthLabel = (ym: { y: number; m: number }) => `${ym.y}년 ${ym.m}월`

function MonthNav({ ym, setYm, note }: { ym: { y: number; m: number }; setYm: (f: (p: { y: number; m: number }) => { y: number; m: number }) => void; note?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2">
      <div className="flex items-center gap-1">
        <button
          onClick={() => setYm((p) => (p.m === 1 ? { y: p.y - 1, m: 12 } : { y: p.y, m: p.m - 1 }))}
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
          aria-label="이전 달"
        >
          <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
        </button>
        <span className="num px-1 text-[13px] font-bold text-ink-900">{monthLabel(ym)}</span>
        <button
          onClick={() => setYm((p) => (p.m === 12 ? { y: p.y + 1, m: 1 } : { y: p.y, m: p.m + 1 }))}
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
          aria-label="다음 달"
        >
          <Icon.chevron className="h-3.5 w-3.5" />
        </button>
      </div>
      <span className="text-[12.5px] text-ink-600">{note ?? '5-2 근무일정표 · 5-3 출퇴근 기록 · 11-3 급여계약 기준'}</span>
      <span className="ml-auto text-[12.5px] text-ink-600">지급일 25일 · 4대보험·소득세는 참고 계산</span>
    </div>
  )
}

/** 지급·공제 조정 한 칸 — 빈 값이면 0 */
function Money({ value, onChange, placeholder = '0' }: { value: number | undefined; onChange: (n: number) => void; placeholder?: string }) {
  return (
    <Inp
      value={value ? String(value) : ''}
      onChange={(v) => onChange(Number(v.replace(/[^\d-]/g, '')) || 0)}
      placeholder={placeholder}
      className="w-[104px] px-1.5 py-1 text-right text-[12.5px]"
    />
  )
}

/* ══════════════════════════ 8-2 월별 급여대장 ══════════════════════════ */

function LedgerPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const [ym, setYm] = useState(() => latestWorkMonth(state))
  const [selId, setSelId] = useState('')
  const gate = useEditGate()
  const [draft, setDraft] = useState<Record<string, PayAdjust> | null>(null)
  const canWrite = access(state, 'm-11-1').canWrite
  const viewState: AppState = useMemo(() => (draft ? { ...state, payroll: { ...state.payroll, adjusts: draft } } : state), [state, draft])
  const rows = useMemo(() => payrollMonth(viewState, ym.y, ym.m), [viewState, ym])
  const total = payrollTotal(rows)
  const sel = rows.find((r) => r.staff.id === selId) ?? rows[0]
  const key = sel ? `${sel.staff.id}|${monthKeyOf(ym.y, ym.m)}` : ''
  const cur = draft ? draft[key] ?? {} : state.payroll?.adjusts?.[key] ?? {}
  const paidRows = rows.filter((r) => r.adjust.paid)
  const unpaid = rows.length - paidRows.length

  /* 지급 처리 — 급여대장에서 바로 지급 완료·해제를 남긴다(대표만) */
  const setPaid = (staffId: string, paid: boolean) => {
    if (!canWrite) {
      setFlash('급여 지급 처리는 대표(원장)만 할 수 있습니다.')
      return
    }
    const k = `${staffId}|${monthKeyOf(ym.y, ym.m)}`
    update((d) => {
      d.payroll = d.payroll ?? { contracts: {}, rates: { ...DEFAULT_RATES }, adjusts: {}, retire: {} }
      d.payroll.adjusts[k] = { ...(d.payroll.adjusts[k] ?? {}), paid, paidAt: paid ? todayISO() : '' }
    })
    const name = state.staff.find((x) => x.id === staffId)?.name ?? staffId
    setFlash(paid ? `${name} 급여를 지급 완료로 남겼습니다. (${todayISO()})` : `${name} 지급 표시를 해제했습니다.`)
  }
  const payAll = async () => {
    if (!canWrite) {
      setFlash('급여 지급 처리는 대표(원장)만 할 수 있습니다.')
      return
    }
    if (!await askConfirm(`${monthLabel(ym)} 급여 ${unpaid}명을 모두 지급 완료로 남길까요?`)) return
    update((d) => {
      d.payroll = d.payroll ?? { contracts: {}, rates: { ...DEFAULT_RATES }, adjusts: {}, retire: {} }
      rows.forEach((r) => {
        const k = `${r.staff.id}|${monthKeyOf(ym.y, ym.m)}`
        d.payroll.adjusts[k] = { ...(d.payroll.adjusts[k] ?? {}), paid: true, paidAt: todayISO() }
      })
    })
    setFlash(`${monthLabel(ym)} 급여 ${unpaid}명을 지급 완료로 남겼습니다.`)
  }

  const begin = () => {
    setDraft({ ...(state.payroll?.adjusts ?? {}) })
    gate.begin()
  }
  const save = () => {
    if (!draft) return
    update((d) => {
      d.payroll = d.payroll ?? { contracts: {}, rates: { ...DEFAULT_RATES }, adjusts: {}, retire: {} }
      d.payroll.adjusts = draft
    })
    gate.save()
    setDraft(null)
    setFlash('급여대장의 지급·공제 조정을 저장했습니다.')
  }
  const cancel = () => {
    gate.cancel()
    setDraft(null)
  }
  const patch = (p: Partial<PayAdjust>) => {
    if (!draft) return
    setDraft({ ...draft, [key]: { ...(draft[key] ?? {}), ...p } })
  }

  const print = () =>
    printDoc(
      <PrintPage title={`${ym.y}년 ${ym.m}월 급여대장`} sub={`${state.orgInfo.name} · 귀속월 ${ym.y}-${String(ym.m).padStart(2, '0')}`} wide seal={['org', 'rep']}>
        <table className="w-full border-collapse text-[8.4px]">
          <thead>
            <tr>
              {['연번', '성명', '직책', '근무일', '인정시간', '기본급', '야간수당', '연장·휴일수당', '직책·식대', '지급계', '4대보험', '소득세', '공제계', '실지급액', '지급'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.staff.id}>
                <td className="num border border-neutral-500 px-1 py-1">{i + 1}</td>
                <td className="border border-neutral-500 px-1 py-1">{r.staff.name}</td>
                <td className="border border-neutral-500 px-1 py-1">{rolesTextOf(r.staff)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{r.work.workedDays}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">{r.work.workedHours}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.basePay)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{r.contract.inclusive ? '포함' : num(r.nightPay)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{r.contract.inclusive ? '포함' : num(r.overtimePay + r.holidayPay)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.duty + r.meal + r.other)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right font-bold">{num(r.gross)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.pension + r.health + r.ltc + r.employ)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.incomeTax + r.localTax)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.deductTotal)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right font-bold">{num(r.net)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-center">
                  {r.adjust.paid ? `지급 ${r.adjust.paidAt ?? ''}` : '미지급'}
                </td>
              </tr>
            ))}
            <tr>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold" colSpan={5}>
                합계
              </td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold" colSpan={5}>
                지급 {num(total.gross)}
              </td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold" colSpan={3}>
                공제 {num(total.deduct)}
              </td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold">{num(total.net)}</td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold">
                {paidRows.length}/{rows.length}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.2px] leading-relaxed">
          · 인정시간 = 출·퇴근 차이 − 휴게(주간·조리원 1h, ◉ 24시간 근무 7h). 야간은 22:00~06:00에서 야간 휴게(◉ 1h)를 뺀 시간입니다.
          <br />· 연장·휴일수당 = 주 40시간 초과 × 시급 × 1.5 + 일요일·공휴일 인정시간 × 시급 × 0.5(휴일 유급분은 월급 포함).
          <br />· 포괄임금(퐁당당)은 월급액에 야간·연장·휴일 가산이 포함되어 지급계에 더하지 않습니다. 4대보험·소득세는 참고 계산입니다.
          <br />· 사업주 부담 포함 인건비 {won(total.cost)} (지급 {won(total.gross)} + 사업주 부담 {won(total.cost - total.gross)}).
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="8-2"
        title="월별 급여대장"
        desc="5-2 근무일정표와 5-3 출퇴근 실적, 11-3 급여계약으로 한 달 급여를 계산해 대장으로 모읍니다. 지급·공제 조정은 [수정]에서 적습니다."
        actions={
          <>
            <Btn onClick={() => go('m-8-4')}>
              <Icon.clock className="h-4 w-4" /> 5-3 출퇴근
            </Btn>
            <Btn onClick={() => go('m-11-6')}>
              <Icon.doc className="h-4 w-4" /> 명세서
            </Btn>
            <Btn onClick={payAll} disabled={!unpaid} title={canWrite ? '미지급 급여를 모두 지급 완료로 남깁니다' : '대표(원장)만 지급 처리할 수 있습니다'}>
              <Icon.check className="h-4 w-4" /> 지급 완료 {unpaid ? `${unpaid}명` : '처리됨'}
            </Btn>
            <Btn variant="primary" onClick={print}>
              <Icon.print className="h-4 w-4" /> 급여대장 출력
            </Btn>
          </>
        }
      />
      <PayTabs screen="m-11-1" />
      <div className="mb-3">
        <MonthNav ym={ym} setYm={setYm} note={rows.some((r) => r.work.workedHours > 0) ? '5-3 출퇴근 실적 반영' : '출퇴근 기록 없음 — 계약 기준으로 계산'} />
      </div>

      <DocToolbar
        editing={gate.editing}
        hasData={rows.length > 0}
        onEdit={begin}
        onSave={save}
        onCancel={cancel}
        editable={canWrite}
        lockReason={`급여대장은 대표(원장)만 수정합니다 (현재 ${access(state, 'm-11-1').roleText}).`}
        meta={<span className="num">{monthLabel(ym)} · {rows.length}명</span>}
      />

      <div className="mb-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Stat label="지급 총액" value={num(total.gross)} unit="원" />
        <Stat label="공제 총액" value={num(total.deduct)} unit="원" />
        <Stat label="실지급 총액" value={num(total.net)} unit="원" tone="brand" />
        <Stat label="인건비(사업주 부담 포함)" value={num(total.cost)} unit="원" tone="blue" />
      </div>

      <Card>
        <CardHead
          title={`${monthLabel(ym)} 급여대장`}
          sub="행을 누르면 아래에 산출 근거와 조정 칸이 열립니다"
          icon={<Icon.grid />}
          right={
            <>
              <Badge tone={unpaid ? 'warn' : 'brand'}>
                지급 {paidRows.length}/{rows.length}명{unpaid ? ` · 미지급 ${unpaid}` : ' · 완료'}
              </Badge>
              <Badge tone={total.night ? 'brand' : 'gray'}>
                야간 {total.night}h · 연장 {total.overtime}h{total.holiday ? ` · 휴일 ${total.holiday}h` : ''}
              </Badge>
            </>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12px] text-ink-700">
                <th className="w-[112px] px-2 py-2 font-semibold">직원</th>
                <th className="w-[86px] px-2 py-2 font-semibold">근무</th>
                <th className="px-2 py-2 text-right font-semibold">기본급</th>
                <th className="px-2 py-2 text-right font-semibold">야간</th>
                <th className="px-2 py-2 text-right font-semibold" title="연장근로 + 휴일(일요일·공휴일)근로">
                  연장·휴일
                </th>
                <th className="px-2 py-2 text-right font-semibold">직책·식대</th>
                <th className="px-2 py-2 text-right font-semibold">지급계</th>
                <th className="px-2 py-2 text-right font-semibold">4대보험</th>
                <th className="px-2 py-2 text-right font-semibold">소득세</th>
                <th className="px-2 py-2 text-right font-semibold">실지급액</th>
                <th className="w-[54px] px-2 py-2 text-center font-semibold">지급</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.staff.id}
                  onClick={() => setSelId(r.staff.id)}
                  className={cn('cursor-pointer border-b border-ink-100 transition', sel?.staff.id === r.staff.id ? 'bg-brand-50/60' : 'hover:bg-ink-50/60')}
                >
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13.5px] font-bold text-ink-800">{r.staff.name}</span>
                      {r.contract.inclusive ? <span className="rounded bg-ink-100 px-1 py-[1px] text-[10px] font-bold text-ink-700">포괄</span> : null}
                    </div>
                    <div className="text-[11.5px] text-ink-600">{rolesTextOf(r.staff)}</div>
                  </td>
                  <td className="num px-2 py-2 text-[12.5px] text-ink-800">
                    {r.work.workedDays}일 · {r.work.workedHours}h
                    {r.work.absent ? <div className="text-[11px] text-danger-600">결근 {r.work.absent}일</div> : null}
                  </td>
                  <td className="num px-2 py-2 text-right text-ink-700">{num(r.basePay)}</td>
                  <td className={cn('num px-2 py-2 text-right', r.contract.inclusive ? 'text-ink-600' : r.nightPay ? 'text-ink-700' : 'text-ink-500')}>
                    {num(r.nightPay)}
                    {r.contract.inclusive && r.nightPay ? <span className="ml-1 text-[10px] font-normal text-ink-600">포함</span> : null}
                  </td>
                  <td className={cn('num px-2 py-2 text-right', r.contract.inclusive ? 'text-ink-600' : r.overtimePay + r.holidayPay ? 'text-ink-700' : 'text-ink-500')}>
                    {num(r.overtimePay + r.holidayPay)}
                    {r.contract.inclusive && (r.overtimePay || r.holidayPay) ? <span className="ml-1 text-[10px] font-normal text-ink-600">포함</span> : null}
                    {r.holidayPay ? <div className="text-[10.5px] font-normal text-ink-600">휴일 {r.work.holidayHours}h</div> : null}
                  </td>
                  <td className="num px-2 py-2 text-right text-ink-700">{num(r.duty + r.meal + r.other)}</td>
                  <td className="num px-2 py-2 text-right font-bold text-ink-800">{num(r.gross)}</td>
                  <td className="num px-2 py-2 text-right text-ink-800">{num(r.pension + r.health + r.ltc + r.employ)}</td>
                  <td className="num px-2 py-2 text-right text-ink-800">{num(r.incomeTax + r.localTax)}</td>
                  <td className="num px-2 py-2 text-right font-extrabold text-brand-700">{num(r.net)}</td>
                  <td className="px-2 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                    {r.adjust.paid ? (
                      <button
                        type="button"
                        onClick={() => setPaid(r.staff.id, false)}
                        title={`${r.adjust.paidAt ?? ''} 지급 완료 — 눌러서 해제`}
                        className="rounded border border-brand-300 bg-brand-50 px-1.5 py-[2px] text-[11px] font-bold text-brand-700"
                      >
                        완료 {r.adjust.paidAt ? r.adjust.paidAt.slice(5) : ''}
                      </button>
                    ) : canWrite ? (
                      <button
                        type="button"
                        onClick={() => setPaid(r.staff.id, true)}
                        className="rounded border border-ink-200 bg-white px-1.5 py-[2px] text-[11px] font-bold text-ink-700 hover:border-brand-400 hover:text-brand-700"
                      >
                        지급
                      </button>
                    ) : (
                      <span className="text-[11px] text-ink-500">미지급</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {sel ? (
        <Card className="mt-3">
          <CardHead
            title={`${sel.staff.name} 급여 산출`}
            sub={`${rolesTextOf(sel.staff)} · ${monthLabel(ym)}`}
            icon={<Icon.user />}
            right={
              <>
                <Badge tone="blue">{sel.contract.kind}</Badge>
                {sel.contract.inclusive ? <Badge tone="warn">포괄임금</Badge> : null}
              </>
            }
          />
          <div className="grid gap-3 p-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="인정시간" value={sel.work.workedHours} unit="h" />
                <Stat label="야간 인정" value={sel.work.nightHours} unit="h" />
                <Stat label="초과" value={sel.work.overtime} unit="h" tone={sel.work.overtime ? 'warn' : 'gray'} />
                <Stat label="휴일근무" value={sel.work.holidayHours} unit="h" tone={sel.work.holidayHours ? 'warn' : 'gray'} />
                <Stat label="시급 환산" value={num(sel.hourly)} unit="원" />
              </div>
              <div className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {sel.lines.map((l) => (
                  <div key={l.key} className="flex items-start justify-between gap-2 border-b border-dashed border-ink-100 py-1 last:border-0">
                    <div className="min-w-0">
                      <div className={cn('text-[13px] font-semibold', l.kind === 'included' ? 'text-ink-600' : 'text-ink-700')}>
                        {l.label}
                        {l.kind === 'included' ? <span className="ml-1 text-[11px] text-ink-600">(포함)</span> : null}
                      </div>
                      {l.hint ? <div className="text-[11.5px] text-ink-600">{l.hint}</div> : null}
                    </div>
                    <div className={cn('num shrink-0 text-[13.5px] font-bold', l.kind === 'deduct' ? 'text-danger-600' : l.kind === 'included' ? 'text-ink-600' : 'text-ink-800')}>
                      {l.kind === 'deduct' ? '−' : ''}
                      {num(l.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <FormGate editing={gate.editing} className="rounded-xl border border-ink-200 bg-ink-50/40 p-3">
              <div className="mb-1.5 text-[13px] font-bold text-ink-700">지급·공제 조정</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="지급 조정(+)">
                  <Money value={cur.pay} onChange={(v) => patch({ pay: v })} />
                </Field>
                <Field label="공제 조정(+)">
                  <Money value={cur.deduct} onChange={(v) => patch({ deduct: v })} />
                </Field>
                <Field label="사유" className="sm:col-span-2">
                  <Inp value={cur.memo ?? ''} onChange={(v) => patch({ memo: v })} placeholder="예) 11월 휴일근무 가산, 학자금 상환" className="py-1 text-[12.5px]" />
                </Field>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-ink-200 pt-2">
                <button
                  type="button"
                  onClick={() => patch({ paid: !cur.paid, paidAt: !cur.paid ? fmtKoFull(new Date().toISOString().slice(0, 10)) : '' })}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px] font-semibold transition',
                    cur.paid ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700',
                  )}
                >
                  <span className={cn('grid h-3.5 w-3.5 place-items-center rounded border', cur.paid ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-300')}>
                    {cur.paid ? '✓' : ''}
                  </span>
                  지급 완료
                </button>
                <div className="text-right">
                  <div className="text-[11.5px] text-ink-600">실지급액</div>
                  <div className="num text-[18px] font-extrabold text-brand-700">{won(sel.net)}</div>
                </div>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-600">
                조정은 계산값을 덮지 않고 더합니다. 저장하면 위 대장과 인쇄본에 함께 반영됩니다.
              </p>
            </FormGate>
          </div>
        </Card>
      ) : null}

      <EditFooterBar editing={gate.editing} onSave={save} onCancel={cancel} summary={<>지급 조정 {won(draft?.[key]?.pay ?? 0)}</>} />

      <div className="mt-3">
        <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
          급여는 <b>5-2 근무일정표(인정시간)</b>와 <b>5-3 출퇴근(실제 시각)</b>을 함께 봅니다. 4대보험·소득세는 참고 계산이며, 실제
          원천징수는 국세청 간이세액표와 공제 신고에 따릅니다. 직원·금액은 모두 가상입니다.
        </Banner>
      </div>
    </>
  )
}

/* ══════════════════════════ 8-3 퇴직적립금 ══════════════════════════ */

function RetirePage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const [ym, setYm] = useState(() => latestWorkMonth(state))
  const gate = useEditGate()
  const [draft, setDraft] = useState<Record<string, { opening: number; paid: number; memo: string }> | null>(null)
  const canWrite = access(state, 'm-11-2').canWrite
  const dates = useMemo(() => monthDates(ym.y, ym.m), [ym])
  const rows = useMemo(
    () =>
      state.staff
        .filter((s) => !s.locked)
        .map((s) => {
          const pay = payOf(s, monthKeyOf(ym.y, ym.m), dates, state.attendance ?? {}, state.shifts ?? {}, state.payroll)
          const fund = draft?.[s.id] ?? state.payroll?.retire?.[s.id] ?? { opening: 0, paid: 0, memo: '' }
          const r = retireOf(s, pay, { ...(state.payroll ?? { contracts: {}, rates: {}, adjusts: {}, retire: {} }), retire: { ...(state.payroll?.retire ?? {}), [s.id]: fund } }, dates[dates.length - 1])
          return { staff: s, pay, fund, ...r }
        }),
    [state, dates, ym, draft],
  )
  const totalAccrued = rows.reduce((a, r) => a + r.accrued, 0)
  const totalPaid = rows.reduce((a, r) => a + r.paid, 0)

  const begin = () => {
    const snap: Record<string, { opening: number; paid: number; memo: string }> = {}
    state.staff.forEach((s) => {
      const f = state.payroll?.retire?.[s.id]
      snap[s.id] = { opening: f?.opening ?? 0, paid: f?.paid ?? 0, memo: f?.memo ?? '' }
    })
    setDraft(snap)
    gate.begin()
  }
  const save = () => {
    if (!draft) return
    update((d) => {
      d.payroll = d.payroll ?? { contracts: {}, rates: { ...DEFAULT_RATES }, adjusts: {}, retire: {} }
      d.payroll.retire = draft
    })
    gate.save()
    setDraft(null)
    setFlash('퇴직적립금을 저장했습니다.')
  }
  const cancel = () => {
    gate.cancel()
    setDraft(null)
  }
  const patch = (id: string, p: Partial<{ opening: number; paid: number; memo: string }>) => {
    if (!draft) return
    setDraft({ ...draft, [id]: { ...draft[id], ...p } })
  }

  const print = () =>
    printDoc(
      <PrintPage title="퇴직적립금 대장" sub={`${state.orgInfo.name} · ${monthLabel(ym)} 기준`} wide seal={['org']}>
        <table className="w-full border-collapse text-[8.8px]">
          <thead>
            <tr>
              {['연번', '성명', '입사일', '근속', '월 적립액', '누적 적립', '지급액', '잔액', '대상'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.staff.id}>
                <td className="num border border-neutral-500 px-1 py-1">{i + 1}</td>
                <td className="border border-neutral-500 px-1 py-1">{r.staff.name}</td>
                <td className="num border border-neutral-500 px-1 py-1">{r.staff.hireDate}</td>
                <td className="num border border-neutral-500 px-1 py-1">{Math.floor(r.months / 12)}년 {r.months % 12}개월</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.monthly)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.accrued)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.paid)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right font-bold">{num(r.balance)}</td>
                <td className="border border-neutral-500 px-1 py-1 text-center">{r.eligible ? '대상' : '1년 미만'}</td>
              </tr>
            ))}
            <tr>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold" colSpan={5}>
                합계
              </td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold">{num(totalAccrued)}</td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold">{num(totalPaid)}</td>
              <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold">{num(totalAccrued - totalPaid)}</td>
              <td />
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.4px] leading-relaxed">
          · 적립액 = 월 지급총액 ÷ 12 × 근속 개월 + 이전 누적 − 지급(중간정산). 근로기준법상 계속근로 1년 이상에게 퇴직급여가 발생합니다.
          <br />· 시제품의 가상 명부·금액이며 실제 퇴직급여는 평균임금·근속기간으로 확정됩니다.
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="8-3"
        title="퇴직적립금 관리"
        desc="직원별 근속과 월 지급액으로 퇴직적립금을 계산하고, 이전 누적·중간정산(지급)을 적어 잔액을 관리합니다."
        actions={
          <>
            <Btn onClick={() => go('m-11-1')}>
              <Icon.grid className="h-4 w-4" /> 급여대장
            </Btn>
            <Btn variant="primary" onClick={print}>
              <Icon.print className="h-4 w-4" /> 대장 출력
            </Btn>
          </>
        }
      />
      <PayTabs screen="m-11-2" />
      <div className="mb-3">
        <MonthNav ym={ym} setYm={setYm} note="기준월 말일까지의 근속으로 계산" />
      </div>

      <DocToolbar editing={gate.editing} hasData={rows.length > 0} onEdit={begin} onSave={save} onCancel={cancel} editable={canWrite} lockReason={`퇴직적립금은 대표(원장)만 수정합니다.`} />

      <div className="mb-3 grid grid-cols-3 gap-2">
        <Stat label="누적 적립" value={num(totalAccrued)} unit="원" />
        <Stat label="지급(중간정산)" value={num(totalPaid)} unit="원" tone="warn" />
        <Stat label="잔액" value={num(totalAccrued - totalPaid)} unit="원" tone="brand" />
      </div>

      <Card>
        <CardHead title="퇴직적립금" sub={`${monthLabel(ym)} 말일 기준 · 1년 미만은 대상 아님`} icon={<Icon.history />} />
        <FormGate editing={gate.editing} className="overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12px] text-ink-700">
                <th className="w-[130px] px-2 py-2 font-semibold">직원</th>
                <th className="w-[94px] px-2 py-2 font-semibold">입사일</th>
                <th className="w-[96px] px-2 py-2 font-semibold">근속</th>
                <th className="px-2 py-2 text-right font-semibold">월 적립액</th>
                <th className="w-[120px] px-2 py-2 text-right font-semibold">이전 누적</th>
                <th className="px-2 py-2 text-right font-semibold">누적 적립</th>
                <th className="w-[110px] px-2 py-2 text-right font-semibold">지급액</th>
                <th className="px-2 py-2 text-right font-semibold">잔액</th>
                <th className="px-2 py-2 text-center font-semibold">대상</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.staff.id} className="border-b border-ink-100">
                  <td className="px-2 py-2">
                    <div className="text-[13.5px] font-bold text-ink-800">{r.staff.name}</div>
                    <div className="text-[11.5px] text-ink-600">{rolesTextOf(r.staff)}</div>
                  </td>
                  <td className="num px-2 py-2 text-[12.5px] text-ink-800">{r.staff.hireDate}</td>
                  <td className="num px-2 py-2 text-[12.5px] text-ink-800">
                    {Math.floor(r.months / 12)}년 {r.months % 12}개월
                  </td>
                  <td className="num px-2 py-2 text-right text-ink-700">{num(r.monthly)}</td>
                  <td className="px-2 py-1 text-right">
                    {gate.editing ? <Money value={r.fund.opening} onChange={(v) => patch(r.staff.id, { opening: v })} /> : <span className="num text-[12.5px] text-ink-800">{num(r.opening)}</span>}
                  </td>
                  <td className="num px-2 py-2 text-right font-semibold text-ink-800">{num(r.accrued)}</td>
                  <td className="px-2 py-1 text-right">
                    {gate.editing ? <Money value={r.fund.paid} onChange={(v) => patch(r.staff.id, { paid: v })} /> : <span className="num text-[12.5px] text-warn-700">{num(r.paid)}</span>}
                  </td>
                  <td className="num px-2 py-2 text-right font-extrabold text-brand-700">{num(r.balance)}</td>
                  <td className="px-2 py-2 text-center">{r.eligible ? <Badge tone="brand">대상</Badge> : <Badge tone="gray">1년 미만</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </FormGate>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          월 적립액은 그 달 지급총액의 1/12입니다. 퇴직연금(DC)으로 운용하면 적립금 운용수익이 더해지므로 이 표는 참고 대장입니다.
        </div>
      </Card>

      <EditFooterBar editing={gate.editing} onSave={save} onCancel={cancel} summary={<>누적 적립 {num(totalAccrued)}원</>} />
    </>
  )
}

/* ══════════════════════════ 11-3 급여계약 ══════════════════════════ */

function ContractPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const gate = useEditGate()
  const canWrite = access(state, 'm-11-3').canWrite
  const [draft, setDraft] = useState<Record<string, PayContract> | null>(null)
  const rows = state.staff.filter((s) => !s.locked).map((s) => draft?.[s.id] ?? contractOf(state.payroll, s))

  const begin = () => {
    const snap: Record<string, PayContract> = {}
    state.staff.forEach((s) => {
      snap[s.id] = { ...contractOf(state.payroll, s) }
    })
    setDraft(snap)
    gate.begin()
  }
  const save = () => {
    if (!draft) return
    update((d) => {
      d.payroll = d.payroll ?? { contracts: {}, rates: { ...DEFAULT_RATES }, adjusts: {}, retire: {} }
      d.payroll.contracts = draft
    })
    gate.save()
    setDraft(null)
    setFlash('급여계약을 저장했습니다. 급여대장 계산에 바로 반영됩니다.')
  }
  const cancel = () => {
    gate.cancel()
    setDraft(null)
  }
  const patch = (id: string, p: Partial<PayContract>) => {
    if (!draft) return
    setDraft({ ...draft, [id]: { ...draft[id], ...p } })
  }

  const print = () =>
    printDoc(
      <PrintPage title="직원 급여계약 확인서" sub={`${state.orgInfo.name} · ${fmtKoFull(new Date().toISOString().slice(0, 10))}`} wide seal={['org', 'rep']}>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              {['성명', '직책', '근무형태', '급여형태', '월급/시급', '직책수당', '식대', '기타', '지급일', '적용시작', '포괄'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const s = state.staff.find((x) => x.id === c.staffId)
              return (
                <tr key={c.staffId}>
                  <td className="border border-neutral-500 px-1 py-1">{s?.name}</td>
                  <td className="border border-neutral-500 px-1 py-1">{rolesTextOf(s)}</td>
                  <td className="border border-neutral-500 px-1 py-1">{s?.workType}</td>
                  <td className="border border-neutral-500 px-1 py-1">{c.kind}</td>
                  <td className="num border border-neutral-500 px-1 py-1 text-right">{num(c.wage)}</td>
                  <td className="num border border-neutral-500 px-1 py-1 text-right">{num(c.duty)}</td>
                  <td className="num border border-neutral-500 px-1 py-1 text-right">{num(c.meal)}</td>
                  <td className="num border border-neutral-500 px-1 py-1 text-right">{num(c.other)}</td>
                  <td className="border border-neutral-500 px-1 py-1 text-center">{c.payDay}일</td>
                  <td className="num border border-neutral-500 px-1 py-1">{c.start}</td>
                  <td className="border border-neutral-500 px-1 py-1 text-center">{c.inclusive ? '포괄' : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.4px] leading-relaxed">
          · 근로계약서의 임금 조항과 같은 값을 적습니다. 월급제는 월 소정근로 209시간으로 시급을 환산합니다.
          <br />· 포괄임금은 월급액에 야간·연장·휴일 가산을 포함한 경우입니다(퐁당당 24시간 근무 등).
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="11-3"
        title="직원 급여계약 설정"
        desc="5-1 직원명부의 입사일·근무형태에 맞춰 급여형태·월급(시급)·직책수당·식대·지급일을 정합니다. 이 값이 8-2 급여대장의 기준이 됩니다."
        actions={
          <>
            <Btn onClick={() => go('staff')}>
              <Icon.user className="h-4 w-4" /> 5-1 직원정보
            </Btn>
            <Btn variant="primary" onClick={print}>
              <Icon.print className="h-4 w-4" /> 계약 확인서
            </Btn>
          </>
        }
      />
      <PayTabs screen="m-11-3" />
      <DocToolbar editing={gate.editing} hasData={rows.length > 0} onEdit={begin} onSave={save} onCancel={cancel} editable={canWrite} lockReason="급여계약은 대표(원장)만 수정합니다." meta={<span>{rows.length}명</span>} />

      <Card>
        <CardHead title="급여계약" sub="[수정]에서 값을 바꾸면 8-2·8-5 계산에 바로 반영됩니다" icon={<Icon.doc />} />
        <FormGate editing={gate.editing} className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12px] text-ink-700">
                <th className="w-[130px] px-2 py-2 font-semibold">직원</th>
                <th className="w-[122px] px-2 py-2 font-semibold">급여형태</th>
                <th className="w-[122px] px-2 py-2 text-right font-semibold">월급/시급</th>
                <th className="w-[100px] px-2 py-2 text-right font-semibold">직책수당</th>
                <th className="w-[90px] px-2 py-2 text-right font-semibold">식대</th>
                <th className="w-[92px] px-2 py-2 text-right font-semibold">기타</th>
                <th className="w-[84px] px-2 py-2 text-center font-semibold">지급일</th>
                <th className="w-[104px] px-2 py-2 font-semibold">적용시작</th>
                <th className="w-[86px] px-2 py-2 text-center font-semibold">포괄임금</th>
                <th className="px-2 py-2 font-semibold">비고</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const s = state.staff.find((x) => x.id === c.staffId)
                return (
                  <tr key={c.staffId} className="border-b border-ink-100">
                    <td className="px-2 py-2">
                      <div className="text-[13.5px] font-bold text-ink-800">{s?.name}</div>
                      <div className="text-[11.5px] text-ink-600">
                        {rolesTextOf(s)} · {s?.workType}
                      </div>
                      <div className="text-[11px] text-ink-600">
                        {s?.contract === '근로계약 완료' ? '계약 완료' : '계약 미작성'} · {s?.insurance === '4대보험 가입' ? '4대보험' : '보험 미가입'}
                      </div>
                    </td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <Pick
                          value={c.kind}
                          ariaLabel="급여형태"
                          size="xs"
                          options={[
                            { value: '월급', label: '월급' },
                            { value: '시급', label: '시급' },
                            { value: '일급', label: '일급' },
                          ]}
                          onPick={(v) => patch(c.staffId, { kind: v as PayContract['kind'] })}
                        />
                      ) : (
                        <Badge tone="blue">{c.kind}</Badge>
                      )}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {gate.editing ? <Money value={c.wage} onChange={(v) => patch(c.staffId, { wage: v })} /> : <span className="num text-[13px] font-semibold text-ink-800">{num(c.wage)}</span>}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {gate.editing ? <Money value={c.duty} onChange={(v) => patch(c.staffId, { duty: v })} /> : <span className="num text-[12.5px] text-ink-700">{num(c.duty)}</span>}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {gate.editing ? <Money value={c.meal} onChange={(v) => patch(c.staffId, { meal: v })} /> : <span className="num text-[12.5px] text-ink-700">{num(c.meal)}</span>}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {gate.editing ? <Money value={c.other} onChange={(v) => patch(c.staffId, { other: v })} /> : <span className="num text-[12.5px] text-ink-700">{num(c.other)}</span>}
                    </td>
                    <td className="px-2 py-1 text-center">
                      {gate.editing ? (
                        <Inp value={c.payDay} onChange={(v) => patch(c.staffId, { payDay: v.replace(/[^\d]/g, '') })} className="w-[48px] px-1 py-0.5 text-center text-[12px]" />
                      ) : (
                        <span className="num text-[12.5px] text-ink-800">{c.payDay}일</span>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <Inp type="date" value={c.start} onChange={(v) => patch(c.staffId, { start: v })} className="px-1 py-0.5 text-[11.5px]" />
                      ) : (
                        <span className="num text-[12px] text-ink-800">{c.start}</span>
                      )}
                    </td>
                    <td className="px-2 py-1 text-center">
                      <button
                        type="button"
                        disabled={!gate.editing}
                        onClick={() => patch(c.staffId, { inclusive: !c.inclusive })}
                        className={cn(
                          'rounded-lg border px-2 py-1 text-[11.5px] font-bold transition',
                          c.inclusive ? 'border-warn-300 bg-warn-50 text-warn-800' : 'border-ink-200 bg-white text-ink-700',
                          !gate.editing && 'cursor-default',
                        )}
                      >
                        {c.inclusive ? '포괄' : '별도'}
                      </button>
                    </td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <Inp value={c.memo} onChange={(v) => patch(c.staffId, { memo: v })} placeholder="계약 비고" className="px-1 py-0.5 text-[11.5px]" />
                      ) : (
                        <span className="text-[12px] text-ink-700">{c.memo || '—'}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </FormGate>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          월급제는 월 소정근로 209시간으로 시급을 환산합니다. 포괄임금은 월급액에 야간·연장·휴일 가산이 포함된 계약(퐁당당 24시간 근무)으로,
          급여대장에서 가산액을 참고로만 보여 주고 지급계에 더하지 않습니다.
        </div>
      </Card>

      <EditFooterBar editing={gate.editing} onSave={save} onCancel={cancel} summary={<>{rows.length}명 계약</>} />
    </>
  )
}

/* ══════════════════════════ 8-1 수당·공제 요율 ══════════════════════════ */

function RatesPage() {
  const { state, update, setFlash, today, go } = useStore()
  const gate = useEditGate()
  const canWrite = access(state, 'm-11-4').canWrite
  const [draft, setDraft] = useState<Record<string, number> | null>(null)
  const rates = draft ?? { ...DEFAULT_RATES, ...(state.payroll?.rates ?? {}) }
  const sample = useMemo(() => {
    const staff = state.staff.find((s) => s.id === '직1') ?? state.staff[0]
    const dates = monthDates(Number(today.slice(0, 4)), Number(today.slice(5, 7)))
    return payOf(staff, 'sample', dates, state.attendance ?? {}, state.shifts ?? {}, { contracts: state.payroll?.contracts ?? {}, rates: draft ?? state.payroll?.rates ?? {}, adjusts: {}, retire: {} })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, draft, today])

  const begin = () => {
    setDraft({ ...DEFAULT_RATES, ...(state.payroll?.rates ?? {}) })
    gate.begin()
  }
  const save = () => {
    if (!draft) return
    update((d) => {
      d.payroll = d.payroll ?? { contracts: {}, rates: {}, adjusts: {}, retire: {} }
      d.payroll.rates = draft
    })
    gate.save()
    setDraft(null)
    setFlash('수당·공제 요율을 저장했습니다. 급여대장 계산에 바로 반영됩니다.')
  }
  const cancel = () => {
    gate.cancel()
    setDraft(null)
  }

  return (
    <>
      <PageHead
        no="8-1"
        title="급여기초 설정(수당·공제)"
        desc="야간·연장 가산율과 4대보험·소득세 요율을 정합니다. 여기서 바꾼 값이 8-2 급여대장과 8-5 명세서 계산에 쓰입니다."
        actions={
          <Btn onClick={() => go('m-11-3')}>
            <Icon.user className="h-4 w-4" /> 직원별 급여계약
          </Btn>
        }
      />
      <PayTabs screen="m-11-4" />
      <DocToolbar
        editing={gate.editing}
        hasData
        onEdit={begin}
        onSave={save}
        onCancel={cancel}
        editable={canWrite}
        lockReason="수당·공제 요율은 대표(원장)만 수정합니다."
        extra={
          gate.editing ? (
            <Btn size="sm" onClick={() => setDraft({ ...DEFAULT_RATES })}>
              <Icon.reset className="h-3.5 w-3.5" /> 기본값
            </Btn>
          ) : null
        }
      />

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHead title="요율" sub="근로자 부담과 사업주 부담을 구분합니다" icon={<Icon.grid />} />
          <FormGate editing={gate.editing}>
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12px] text-ink-700">
                  <th className="px-3 py-2 font-semibold">구분</th>
                  <th className="px-3 py-2 font-semibold">항목</th>
                  <th className="w-[110px] px-3 py-2 text-right font-semibold">값</th>
                  <th className="px-3 py-2 font-semibold">산정 기준</th>
                </tr>
              </thead>
              <tbody>
                {RATE_DEFS.map((d) => (
                  <tr key={d.key} className="border-b border-ink-100">
                    <td className="px-3 py-2">
                      <Badge tone={d.kind === '수당' ? 'brand' : 'gray'}>{d.kind}</Badge>
                    </td>
                    <td className="px-3 py-2 font-semibold text-ink-800">{d.label}</td>
                    <td className="px-3 py-1 text-right">
                      {gate.editing ? (
                        <Inp
                          value={String(rates[d.key] ?? '')}
                          onChange={(v) => setDraft({ ...rates, [d.key]: Number(v.replace(/[^\d.]/g, '')) || 0 })}
                          className="w-[76px] px-1.5 py-1 text-right text-[12.5px]"
                        />
                      ) : (
                        <span className="num text-[13.5px] font-bold text-ink-800">
                          {rates[d.key]}
                          <span className="ml-0.5 text-[11.5px] font-normal text-ink-600">{d.unit}</span>
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[12px] leading-relaxed text-ink-600">{d.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </FormGate>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHead title="계산 예시" sub={`${sample.staff.name} · 이번 달 기준`} icon={<Icon.check />} />
            <div className="space-y-1.5 p-4 text-[13px]">
              {[
                ['과세소득', sample.taxable],
                ['국민연금', sample.pension],
                ['건강보험', sample.health],
                ['장기요양보험', sample.ltc],
                ['고용보험', sample.employ],
                ['소득세', sample.incomeTax],
                ['지방소득세', sample.localTax],
              ].map(([label, v]) => (
                <div key={String(label)} className="flex items-center justify-between border-b border-dashed border-ink-100 pb-1 last:border-0">
                  <span className="text-ink-800">{label}</span>
                  <span className="num font-semibold text-ink-800">{num(Number(v))}원</span>
                </div>
              ))}
              <div className="mt-1 rounded-lg bg-brand-50 px-3 py-2">
                <div className="text-[12px] font-semibold text-brand-800">공제 합계</div>
                <div className="num text-[18px] font-extrabold text-brand-700">{won(sample.deductTotal)}</div>
              </div>
            </div>
          </Card>
          <Card>
            <CardHead title="근무시간 기준" icon={<Icon.clock />} />
            <div className="space-y-1 p-4 text-[12.5px] leading-relaxed text-ink-800">
              <div>· 주간 09:00~18:00 · 휴게 1h → 인정 8h</div>
              <div>· 조리원 07:00~16:00 · 휴게 1h → 인정 8h</div>
              <div>· 퐁당당 09:00~익일 09:00 · 휴게 7h(주간 6h·야간 1h) → 인정 17h</div>
              <div className="pt-1 text-ink-600">야간 인정은 22:00~06:00에서 야간 휴게 1h를 뺀 7시간입니다.</div>
            </div>
          </Card>
        </div>
      </div>

      <EditFooterBar editing={gate.editing} onSave={save} onCancel={cancel} summary={<>요율 {RATE_DEFS.length}개</>} />
    </>
  )
}

/* ══════════════════════════ 8-4 인건비 비율 ══════════════════════════ */

function RatioPage() {
  const { state, printDoc } = useStore()
  const [ym, setYm] = useState(() => latestWorkMonth(state))
  const rows = useMemo(() => payrollMonth(state, ym.y, ym.m), [state, ym])
  const total = payrollTotal(rows)

  /* 총수입 — 입소 수급자의 월 급여비용(등급 일당 × 30일) + 계약 비급여 */
  const revenue = useMemo(() => {
    let benefit = 0
    let extra = 0
    state.residents
      .filter((r) => r.status !== '퇴소')
      .forEach((r) => {
        const daily = feeOfGrade(r.grade).daily
        benefit += daily * 30
        extra += Number(state.contracts?.[r.id]?.extraFee) || 0
      })
    return { benefit, extra, total: benefit + extra }
  }, [state])

  const ratio = revenue.total ? Math.round((total.cost / revenue.total) * 100) : 0

  const months = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const m = i + 1
      const t = payrollTotal(payrollMonth(state, ym.y, m))
      return { m, cost: t.cost, gross: t.gross }
    })
  }, [state, ym.y])

  const print = () =>
    printDoc(
      <PrintPage title={`${ym.y}년 인건비 지출비율 참고자료`} sub={`${state.orgInfo.name} · ${monthLabel(ym)} 기준`} wide seal={['org']}>
        <table className="mb-2 w-full border-collapse text-[10px]">
          <tbody>
            <tr>
              <th className="w-[120px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">총수입(월)</th>
              <td className="border border-neutral-500 px-2 py-1">급여수입 {num(revenue.benefit)}원 + 비급여 {num(revenue.extra)}원 = {num(revenue.total)}원</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">인건비(월)</th>
              <td className="border border-neutral-500 px-2 py-1">지급 {num(total.gross)}원 + 사업주 부담 {num(total.cost - total.gross)}원 = {num(total.cost)}원</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">인건비 비율</th>
              <td className="border border-neutral-500 px-2 py-1 font-bold">{ratio}%</td>
            </tr>
          </tbody>
        </table>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              {['월', '지급 총액', '인건비(사업주 포함)', '비율'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.m}>
                <td className="num border border-neutral-500 px-1 py-1">{m.m}월</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(m.gross)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(m.cost)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{revenue.total ? Math.round((m.cost / revenue.total) * 100) : 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.2px] leading-relaxed">
          · 총수입은 입소 수급자의 등급별 월 급여비용(일당 × 30일)과 계약 비급여를 더한 참고값입니다.
          <br />· 출퇴근 기록이 있는 달은 실적, 없는 달은 급여계약 기준으로 계산했습니다. 9인 시설의 가상 수치입니다.
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="8-4"
        title="인건비 지출비율 참고자료"
        desc="한 달 총수입 대비 인건비(지급총액 + 사업주 부담) 비율을 봅니다. 급여대장·급여계약이 바뀌면 함께 움직입니다."
        actions={
          <Btn variant="primary" onClick={print}>
            <Icon.print className="h-4 w-4" /> 참고자료 출력
          </Btn>
        }
      />
      <PayTabs screen="m-11-5" />
      <div className="mb-3">
        <MonthNav ym={ym} setYm={setYm} note="급여계약·출퇴근 실적 기준" />
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Stat label="총수입(월)" value={num(revenue.total)} unit="원" />
        <Stat label="인건비(사업주 포함)" value={num(total.cost)} unit="원" tone="blue" />
        <Stat label="인건비 비율" value={ratio} unit="%" tone={ratio > 80 ? 'warn' : 'brand'} />
        <Stat label="1인당 급여" value={num(total.gross / Math.max(1, rows.length))} unit="원" />
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHead title={`${ym.y}년 월별 인건비`} sub="사업주 부담 포함 · 막대 눈금 150%(세로선 100%)" icon={<Icon.history />} />
          <div className="space-y-1.5 p-4">
            {months.map((m) => {
              const pct = revenue.total ? Math.round((m.cost / revenue.total) * 100) : 0
              return (
                <div key={m.m} className="flex items-center gap-2">
                  <span className="num w-[34px] shrink-0 text-[12.5px] font-semibold text-ink-700">{m.m}월</span>
                  <div className="relative h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-100">
                    <div
                      className={cn('h-full rounded-full', pct > 100 ? 'bg-danger-400' : pct > 80 ? 'bg-warn-400' : 'bg-brand-400')}
                      style={{ width: `${Math.min(100, (pct / 150) * 100)}%` }}
                    />
                    {/* 100% 기준선 — 막대 눈금은 150%까지 */}
                    <span className="absolute inset-y-0 left-[66.7%] w-px bg-ink-400/60" />
                  </div>
                  <span className="num w-[74px] shrink-0 text-right text-[12px] text-ink-800">{num(m.cost)}</span>
                  <span className={cn('num w-[40px] shrink-0 text-right text-[12px] font-bold', pct > 100 ? 'text-danger-600' : pct > 80 ? 'text-warn-700' : 'text-brand-700')}>{pct}%</span>
                </div>
              )
            })}
          </div>
          <div className="overflow-x-auto border-t border-ink-100">
            <table className="w-full min-w-[520px] border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-ink-50 text-ink-700">
                  {['월', '급여수입', '비급여', '지급 총액', '사업주 부담', '인건비', '비율', '전월 대비'].map((h) => (
                    <th key={h} className="border-b border-ink-200 px-2 py-1.5 text-right font-semibold first:text-left">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {months.map((m, i) => {
                  const pct = revenue.total ? Math.round((m.cost / revenue.total) * 100) : 0
                  const prev = i > 0 ? m.cost - months[i - 1].cost : 0
                  return (
                    <tr key={m.m} className={cn('border-b border-ink-100 last:border-0', m.m === ym.m && 'bg-brand-50/50')}>
                      <td className="num px-2 py-1 font-semibold text-ink-700">{m.m}월</td>
                      <td className="num px-2 py-1 text-right text-ink-800">{num(revenue.benefit)}</td>
                      <td className="num px-2 py-1 text-right text-ink-800">{num(revenue.extra)}</td>
                      <td className="num px-2 py-1 text-right text-ink-800">{num(m.gross)}</td>
                      <td className="num px-2 py-1 text-right text-ink-800">{num(m.cost - m.gross)}</td>
                      <td className="num px-2 py-1 text-right font-semibold text-ink-800">{num(m.cost)}</td>
                      <td className={cn('num px-2 py-1 text-right font-bold', pct > 100 ? 'text-danger-600' : pct > 80 ? 'text-warn-700' : 'text-brand-700')}>{pct}%</td>
                      <td className={cn('num px-2 py-1 text-right', prev > 0 ? 'text-danger-600' : prev < 0 ? 'text-brand-700' : 'text-ink-500')}>
                        {i === 0 ? '—' : prev === 0 ? '0' : `${prev > 0 ? '+' : '−'}${num(Math.abs(prev))}`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHead title="이번 달" sub={monthLabel(ym)} icon={<Icon.check />} />
            <div className="space-y-1.5 p-4 text-[13px]">
              {[
                ['급여수입', revenue.benefit],
                ['비급여', revenue.extra],
                ['지급 총액', total.gross],
                ['사업주 부담', total.cost - total.gross],
              ].map(([label, v]) => (
                <div key={String(label)} className="flex items-center justify-between border-b border-dashed border-ink-100 pb-1 last:border-0">
                  <span className="text-ink-800">{label}</span>
                  <span className="num font-semibold text-ink-800">{won(Number(v))}</span>
                </div>
              ))}
            </div>
          </Card>
          <Banner tone={ratio > 80 ? 'warn' : 'blue'}>
            {ratio > 80
              ? '9인 시설의 가상 수치라 인건비 비율이 높게 나옵니다. 실제 시설의 적정 비율(50~60% 안팎)과 비교해 참고하세요.'
              : '총수입 대비 인건비는 보통 50~60% 안팎을 적정선으로 봅니다. 급여계약·근무형태를 바꾸면 이 화면에 바로 반영됩니다.'}
          </Banner>

          <Card>
            <CardHead title="인건비 구성" sub={`${monthLabel(ym)} · 사업주 부담 포함`} icon={<Icon.grid />} />
            <div className="space-y-2 p-4">
              {(() => {
                const base = rows.reduce((a, r) => a + r.basePay, 0)
                const allow = rows.reduce((a, r) => a + r.nightPay + r.overtimePay + r.duty + r.meal + r.other, 0)
                const owner = total.cost - total.gross
                const parts = [
                  { k: '기본급', v: base, c: 'bg-brand-500' },
                  { k: '수당', v: allow, c: 'bg-brand-300' },
                  { k: '사업주 부담(4대보험 등)', v: owner, c: 'bg-ink-300' },
                ]
                const sum = parts.reduce((a, p) => a + p.v, 0) || 1
                return (
                  <>
                    <div className="flex h-3 overflow-hidden rounded-full bg-ink-100">
                      {parts.map((p) => (
                        <div key={p.k} className={p.c} style={{ width: `${(p.v / sum) * 100}%` }} title={`${p.k} ${num(p.v)}원`} />
                      ))}
                    </div>
                    {parts.map((p) => (
                      <div key={p.k} className="flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="flex items-center gap-1.5 text-ink-800">
                          <span className={cn('h-2 w-2 rounded-sm', p.c)} />
                          {p.k}
                        </span>
                        <span className="num font-semibold text-ink-800">
                          {won(p.v)} <span className="text-[11px] font-normal text-ink-600">{Math.round((p.v / sum) * 100)}%</span>
                        </span>
                      </div>
                    ))}
                  </>
                )
              })()}
              <p className="rounded-lg bg-ink-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-ink-600">
                인건비는 급여대장의 지급 총액과 사업주 부담 4대보험을 더한 값입니다. 퇴직적립금은 8-3에서 따로 관리합니다.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}

/* ══════════════════════════ 8-5 급여명세서 ══════════════════════════ */

function SlipPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const [ym, setYm] = useState(() => latestWorkMonth(state))
  const meId = state.session?.userId ?? state.staff[0]?.id
  const canAll = access(state, 'm-11-1').canView
  const all = useMemo(() => payrollMonth(state, ym.y, ym.m), [state, ym])
  const rows = canAll ? all : all.filter((r) => r.staff.id === meId)
  const [selId, setSelId] = useState('')
  const sel: PayResult | undefined = rows.find((r) => r.staff.id === selId) ?? rows[0]

  /* 급여명세서 교부 기록 — 직원별·귀속월별 1건('m-11-6-issue' | staffId|YYYY-MM) */
  const issues = state.records['m-11-6-issue'] ?? []
  const issueOf = (staffId: string, month: string) => issues.find((r) => r.id === `${staffId}|${month}`)
  const issuedCount = all.filter((r) => issueOf(r.staff.id, r.month)).length
  const markIssued = (r: PayResult, on: boolean) => {
    if (!canAll) {
      setFlash('명세서 교부 확인은 대표(원장)·시설장만 남길 수 있습니다.')
      return
    }
    const id = `${r.staff.id}|${r.month}`
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['m-11-6-issue'] ?? []
      if (on) {
        const row = { id, values: { staffId: r.staff.id, month: r.month, date: todayISO(), by: state.session?.userId ?? '직1' } }
        const i = list.findIndex((x) => x.id === id)
        if (i >= 0) list[i] = row
        else list.unshift(row)
      } else {
        d.records['m-11-6-issue'] = list.filter((x) => x.id !== id)
        return
      }
      d.records['m-11-6-issue'] = list
    })
    setFlash(on ? `${r.staff.name} 급여명세서 교부를 확인했습니다. (${todayISO()})` : `${r.staff.name} 교부 확인을 해제했습니다.`)
  }

  const slipPrint = (r: PayResult) =>
    printDoc(
      <PrintPage title="급여명세서" sub={`${state.orgInfo.name} · ${r.month.slice(0, 4)}년 ${Number(r.month.slice(5))}월분`} seal={['org']}>
        <table className="mb-2 w-full border-collapse text-[10.5px]">
          <tbody>
            <tr>
              <th className="w-[74px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">성명</th>
              <td className="border border-neutral-500 px-2 py-1">{r.staff.name}</td>
              <th className="w-[74px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">직책</th>
              <td className="border border-neutral-500 px-2 py-1">{rolesTextOf(r.staff)}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">입사일</th>
              <td className="border border-neutral-500 px-2 py-1">{r.staff.hireDate}</td>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">지급일</th>
              <td className="border border-neutral-500 px-2 py-1">{r.contract.payDay}일</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">근무</th>
              <td className="border border-neutral-500 px-2 py-1" colSpan={3}>
                {r.work.workedDays}일 · 인정 {r.work.workedHours}시간 · 야간 {r.work.nightHours}시간 · 초과 {r.work.overtime}시간
              </td>
            </tr>
          </tbody>
        </table>
        <div className="flex gap-2">
          <table className="w-1/2 border-collapse text-[10px]">
            <thead>
              <tr>
                <th className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold" colSpan={2}>
                  지급 내역
                </th>
              </tr>
            </thead>
            <tbody>
              {r.lines
                .filter((l) => l.kind !== 'deduct')
                .map((l) => (
                  <tr key={l.key}>
                    <td className="border border-neutral-500 px-1 py-1">{l.label}</td>
                    <td className="num border border-neutral-500 px-1 py-1 text-right">{num(l.amount)}</td>
                  </tr>
                ))}
              <tr>
                <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 font-bold">지급계</td>
                <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold">{num(r.gross)}</td>
              </tr>
            </tbody>
          </table>
          <table className="w-1/2 border-collapse text-[10px]">
            <thead>
              <tr>
                <th className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold" colSpan={2}>
                  공제 내역
                </th>
              </tr>
            </thead>
            <tbody>
              {r.lines
                .filter((l) => l.kind === 'deduct')
                .map((l) => (
                  <tr key={l.key}>
                    <td className="border border-neutral-500 px-1 py-1">{l.label}</td>
                    <td className="num border border-neutral-500 px-1 py-1 text-right">{num(l.amount)}</td>
                  </tr>
                ))}
              <tr>
                <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 font-bold">공제계</td>
                <td className="num border border-neutral-500 bg-neutral-100 px-1 py-1 text-right font-bold">{num(r.deductTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <table className="mt-2 w-full border-collapse text-[12px]">
          <tbody>
            <tr>
              <th className="w-[120px] border border-neutral-600 bg-neutral-100 px-2 py-2 text-left">실지급액</th>
              <td className="num border border-neutral-600 px-2 py-2 text-right text-[14px] font-bold">{won(r.net)}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.2px] leading-relaxed">
          · 이 명세서는 시제품에서 계산한 예시이며, 실제 원천징수는 국세청 간이세액표와 공제 신고에 따릅니다.
          <br />· 문의: {state.orgInfo.name} ({state.orgInfo.phone})
        </div>
        <table className="mt-2 w-full border-collapse text-[8.8px]">
          <tbody>
            <tr>
              <th className="w-[92px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">교부 확인</th>
              <td className="border border-neutral-500 px-1.5 py-1">
                {issueOf(r.staff.id, r.month) ? `${issueOf(r.staff.id, r.month)!.values.date} 교부 (${state.staff.find((s) => s.id === issueOf(r.staff.id, r.month)!.values.by)?.name ?? ''})` : '미교부 — 교부 후 확인란에 서명을 받습니다.'}
              </td>
              <th className="w-[92px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">수령 서명</th>
              <td className="border border-neutral-500 px-1.5 py-3" />
            </tr>
          </tbody>
        </table>
      </PrintPage>,
    )

  const simplePrint = () =>
    printDoc(
      <PrintPage title="간이지급명세서" sub={`${ym.y}년 ${ym.m}월분 · 소득세법 시행규칙 별지`} wide seal={['org']}>
        <table className="w-full border-collapse text-[8.8px]">
          <thead>
            <tr>
              {['연번', '성명', '주민등록번호(가상)', '귀속월', '지급액', '소득세', '지방소득세', '4대보험', '차감지급액'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {all.map((r, i) => (
              <tr key={r.staff.id}>
                <td className="num border border-neutral-500 px-1 py-1">{i + 1}</td>
                <td className="border border-neutral-500 px-1 py-1">{r.staff.name}</td>
                <td className="border border-neutral-500 px-1 py-1">가상-*******</td>
                <td className="border border-neutral-500 px-1 py-1">{r.month}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.gross)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.incomeTax)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.localTax)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right">{num(r.pension + r.health + r.ltc + r.employ)}</td>
                <td className="num border border-neutral-500 px-1 py-1 text-right font-bold">{num(r.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.4px] leading-relaxed">
          · 간이지급명세서(근로소득)는 지급일이 속하는 달의 다음 달 10일까지 제출합니다. 주민등록번호는 시제품이라 가상으로 표시했습니다.
        </div>
      </PrintPage>,
    )

  if (!rows.length) {
    return (
      <>
        <PageHead no="8-5" title="직원 급여대장 리포트(간이지급명세서)" desc="본인 급여명세서를 봅니다." />
        <PayTabs screen="m-11-6" />
        <Banner tone="warn">표시할 급여명세서가 없습니다. 대표(원장)가 8-2에서 급여를 확정하면 여기에 나옵니다.</Banner>
      </>
    )
  }

  return (
    <>
      <PageHead
        no="8-5"
        title="직원 급여대장 리포트(간이지급명세서)"
        desc={canAll ? '직원별 급여명세서를 확인·출력하고, 전 직원 간이지급명세서를 만듭니다.' : '본인 급여명세서만 볼 수 있습니다.'}
        actions={
          <>
            {canAll ? (
              <Btn onClick={() => go('m-11-1')}>
                <Icon.grid className="h-4 w-4" /> 급여대장
              </Btn>
            ) : null}
            {canAll ? <Btn onClick={simplePrint}>간이지급명세서</Btn> : null}
            {sel ? (
              <Btn variant="primary" onClick={() => slipPrint(sel)}>
                <Icon.print className="h-4 w-4" /> 명세서 출력
              </Btn>
            ) : null}
          </>
        }
      />
      <PayTabs screen="m-11-6" />
      <div className="mb-3">
        <MonthNav ym={ym} setYm={setYm} note="귀속월 기준" />
      </div>

      {canAll ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2">
          <span className="text-[12.5px] font-semibold text-ink-700">직원</span>
          <Pick
            value={sel?.staff.id ?? ''}
            onPick={setSelId}
            ariaLabel="직원"
            size="sm"
            options={rows.map((r) => ({ value: r.staff.id, label: r.staff.name }))}
          />
          <span className="ml-auto flex items-center gap-1.5 text-[12px] text-ink-600">
            명세서 교부
            <Badge tone={issuedCount >= all.length ? 'brand' : 'warn'}>
              {issuedCount}/{all.length}명
            </Badge>
          </span>
        </div>
      ) : null}

      {sel ? (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Card>
            <CardHead
              title={`${sel.staff.name} 급여명세서`}
              sub={`${sel.month.slice(0, 4)}년 ${Number(sel.month.slice(5))}월분 · ${rolesTextOf(sel.staff)}`}
              icon={<Icon.doc />}
              right={<Badge tone="brand">{sel.contract.kind}{sel.contract.inclusive ? ' · 포괄' : ''}</Badge>}
            />
            <div className="p-4">
              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="근무일" value={sel.work.workedDays} unit="일" />
                <Stat label="인정시간" value={sel.work.workedHours} unit="h" />
                <Stat label="야간" value={sel.work.nightHours} unit="h" />
                <Stat label="초과" value={sel.work.overtime} unit="h" tone={sel.work.overtime ? 'warn' : 'gray'} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-ink-200">
                  <div className="border-b border-ink-100 bg-ink-50/70 px-3 py-2 text-[13px] font-bold text-ink-700">지급 내역</div>
                  <div className="space-y-1 p-3">
                    {sel.lines.filter((l) => l.kind !== 'deduct').map((l) => (
                      <div key={l.key} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className={cn('min-w-0', l.kind === 'included' ? 'text-ink-600' : 'text-ink-800')}>{l.label}</span>
                        <span className={cn('num shrink-0 font-semibold', l.kind === 'included' ? 'text-ink-600' : 'text-ink-800')}>{num(l.amount)}</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between border-t border-ink-200 pt-1.5 text-[13.5px] font-bold">
                      <span>지급계</span>
                      <span className="num text-brand-700">{num(sel.gross)}</span>
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-ink-200">
                  <div className="border-b border-ink-100 bg-ink-50/70 px-3 py-2 text-[13px] font-bold text-ink-700">공제 내역</div>
                  <div className="space-y-1 p-3">
                    {sel.lines.filter((l) => l.kind === 'deduct').map((l) => (
                      <div key={l.key} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="min-w-0 text-ink-800">{l.label}</span>
                        <span className="num shrink-0 font-semibold text-danger-600">{num(l.amount)}</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between border-t border-ink-200 pt-1.5 text-[13.5px] font-bold">
                      <span>공제계</span>
                      <span className="num text-danger-600">{num(sel.deductTotal)}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-3 rounded-xl bg-brand-50 px-4 py-3">
                <div className="text-[12.5px] font-semibold text-brand-800">실지급액</div>
                <div className="num mt-0.5 text-[24px] font-extrabold text-brand-700">{won(sel.net)}</div>
                <div className="mt-0.5 text-[11.5px] text-brand-800/70">지급 {won(sel.gross)} − 공제 {won(sel.deductTotal)}</div>
              </div>
            </div>
          </Card>

          <div className="space-y-3">
            <Card>
              <CardHead title="산출 근거" icon={<Icon.check />} />
              <div className="space-y-1.5 p-4 text-[12.5px] leading-relaxed text-ink-800">
                <div>· 계약: {sel.contract.kind} {num(sel.contract.wage)}원</div>
                <div>· 시급 환산: {num(sel.hourly)}원</div>
                <div>· 야간수당: {sel.work.nightHours}h × 시급 × 0.5</div>
                <div>· 연장수당: {sel.work.overtime}h × 시급 × 1.5</div>
                <div>· 휴일수당: {sel.work.holidayHours}h(일요일·공휴일) × 시급 × 0.5</div>
                <div>· 식대 20만원까지 비과세</div>
                {sel.contract.inclusive ? <div className="text-warn-700">· 포괄임금 — 월급액에 야간·연장·휴일 가산 포함</div> : null}
              </div>
            </Card>
            <Banner tone="blue">
              4대보험·소득세는 참고 계산입니다. 실제 원천징수는 국세청 간이세액표와 부양가족·연금보험료 공제 신고에 따라 달라집니다.
            </Banner>

            <Card>
              <CardHead
                title="명세서 교부 현황"
                sub={`${ym.y}년 ${ym.m}월분 · 교부 확인 ${issuedCount}/${all.length}명`}
                icon={<Icon.check />}
                right={<Badge tone={issuedCount >= all.length ? 'brand' : 'warn'}>{issuedCount >= all.length ? '전원 교부' : `미교부 ${all.length - issuedCount}명`}</Badge>}
              />
              <div className="divide-y divide-ink-100">
                {all.map((r) => {
                  const it = issueOf(r.staff.id, r.month)
                  return (
                    <div key={r.staff.id} className={cn('flex items-center gap-2 px-3 py-1.5', r.staff.id === sel.staff.id && 'bg-brand-50/40')}>
                      <span className="w-[64px] shrink-0 truncate text-[12.5px] font-semibold text-ink-800">{r.staff.name}</span>
                      <span className={cn('num min-w-0 flex-1 truncate text-[11.5px]', it ? 'text-ink-700' : 'text-ink-500')}>
                        {it ? `${it.values.date} 교부 · ${state.staff.find((s) => s.id === it.values.by)?.name ?? ''}` : '미교부'}
                      </span>
                      {it ? (
                        <Btn size="xs" onClick={() => markIssued(r, false)}>
                          해제
                        </Btn>
                      ) : (
                        <Btn size="xs" variant="primary" onClick={() => markIssued(r, true)}>
                          교부 확인
                        </Btn>
                      )}
                    </div>
                  )
                })}
              </div>
              <div className="border-t border-ink-100 px-3 py-2 text-[11.5px] leading-relaxed text-ink-600">
                급여명세서는 직원에게 교부하고 수령 확인을 받아야 합니다(근로기준법 제48조). 교부 확인은 인쇄물의 수령 서명란과 함께 남깁니다.
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </>
  )
}

/* ══════════════════════════ 화면 연결 ══════════════════════════ */

export function PayrollPage({ screen }: { screen: PayScreen }) {
  if (screen === 'm-11-2') return <RetirePage />
  if (screen === 'm-11-3') return <ContractPage />
  if (screen === 'm-11-4') return <RatesPage />
  if (screen === 'm-11-5') return <RatioPage />
  if (screen === 'm-11-6') return <SlipPage />
  return <LedgerPage />
}
