import { useMemo } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Stat } from '../components/ui'
import { PrintPage } from '../components/PrintDocs'
import { won } from '../data/fees'
import { fmtKo } from '../lib/date'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 12-1 실버케어존 재무회계 대시보드
 *  · 사회복지시설정보시스템(희망이음) 회계 체계를 기준으로
 *    예산 → 결의서 → 전표 승인 → 현금출납 → 원장 → 결산 흐름을 한 화면에 모은다.
 *  · 실버케어존의 회계자료 입력대행(예산·결산·원천세) 업무 방식에 맞춘 메뉴 구성.
 * ──────────────────────────────────────────────────────────── */

const MENUS = [
  { no: '12-2', key: 'm-12-2', label: '예산편성(본예산)', desc: '세입·세출 계정별 편성' },
  { no: '12-3', key: 'm-12-3', label: '추경예산', desc: '경정 사유와 7일 내 보고' },
  { no: '12-4', key: 'm-12-4', label: '세입·세출 결의서', desc: '수입·지출 결의·증빙' },
  { no: '12-5', key: 'm-12-5', label: '전표·승인 관리', desc: '미결전표·승인' },
  { no: '12-6', key: 'm-12-6', label: '현금출납부', desc: '일자별 수입·지출·잔액' },
  { no: '12-7', key: 'm-12-7', label: '통장·카드 대사', desc: '보조금카드·통장 대사' },
  { no: '12-8', key: 'm-12-8', label: '계정과목별 원장', desc: '총계정원장' },
  { no: '12-9', key: 'm-12-9', label: '후원금 관리', desc: '후원금·영수증' },
  { no: '12-10', key: 'm-12-10', label: '4대보험·급여 연계', desc: '보수월액·보험료' },
  { no: '12-11', key: 'm-12-11', label: '희망이음·W4C 전송', desc: '예산·결산·결의서 전송' },
  { no: '12-12', key: 'm-12-12', label: '세입세출 결산·장부', desc: '결산서·장부 출력' },
]

export function FinancePage() {
  const { state, go, printDoc } = useStore()
  const budget = state.records['m-12-2'] ?? []
  const 결의 = state.records['m-12-4'] ?? []
  const 전표 = state.records['m-12-5'] ?? []
  const 전송 = state.records['m-12-11'] ?? []
  const 후원 = state.records['m-12-9'] ?? []

  const num = (v?: string) => Number((v ?? '').replace(/[^\d-]/g, '')) || 0
  const income = budget.filter((b) => b.values.fund === '세입').reduce((a, b) => a + num(b.values.budget), 0)
  const outflow = budget.filter((b) => b.values.fund === '세출').reduce((a, b) => a + num(b.values.budget), 0)
  const settle = state.records['m-12-12'] ?? []
  const outAccounts = new Set(budget.filter((b) => b.values.fund === '세출').map((b) => b.values.account))
  const spentFromSettle = settle.filter((z) => outAccounts.has(z.values.account)).reduce((a, z) => a + num(z.values.settled), 0)
  const spentFromDocs = 결의
    .filter((j) => (j.values.kind ?? '').includes('세출') && j.values.state === '승인')
    .reduce((a, j) => a + num(j.values.amount), 0)
  const spent = spentFromSettle || spentFromDocs
  const rate = outflow ? Math.round((spent / outflow) * 100) : 0
  const pending = 전표.filter((p) => p.values.state === '미결').length
  const waitSend = 전송.filter((s) => s.values.state === '전송 대기').length
  const donation = 후원.reduce((a, d) => a + num(d.values.amount), 0)

  const byAccount = useMemo(() => {
    const rows = new Map<string, { budget: number; spent: number }>()
    budget.filter((b) => b.values.fund === '세출').forEach((b) => {
      const k = b.values.account || '기타'
      rows.set(k, { budget: num(b.values.budget), spent: 0 })
    })
    settle.forEach((z) => {
      const k = z.values.account || '기타'
      const cur = rows.get(k) ?? { budget: 0, spent: 0 }
      cur.spent = num(z.values.settled)
      rows.set(k, cur)
    })
    return Array.from(rows.entries()).sort((a, b) => b[1].budget - a[1].budget)
  }, [budget, 결의, settle])

  const recent = 결의.slice().sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? '')).slice(0, 5)

  const print = () =>
    printDoc(
      <PrintPage title="2026년 예산 집행 현황" sub={`${state.orgInfo.name} · 실버케어존 재무회계 기준`}>
        <table className="w-full border-collapse text-[10px]">
          <tbody>
            <tr>
              <th className="w-[80px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">세입 예산</th>
              <td className="border border-neutral-500 px-2 py-1">{won(income)}</td>
              <th className="w-[80px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">세출 예산</th>
              <td className="border border-neutral-500 px-2 py-1">{won(outflow)}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">집행액</th>
              <td className="border border-neutral-500 px-2 py-1">{won(spent)}</td>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">집행률</th>
              <td className="border border-neutral-500 px-2 py-1">{rate}%</td>
            </tr>
          </tbody>
        </table>
        <table className="mt-2 w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">계정과목</th>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1">예산액</th>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1">집행액</th>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1">잔액</th>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1">집행률</th>
            </tr>
          </thead>
          <tbody>
            {byAccount.map(([account, v]) => (
              <tr key={account}>
                <td className="border border-neutral-500 px-2 py-1">{account}</td>
                <td className="border border-neutral-500 px-2 py-1 text-right">{won(v.budget)}</td>
                <td className="border border-neutral-500 px-2 py-1 text-right">{won(v.spent)}</td>
                <td className="border border-neutral-500 px-2 py-1 text-right">{won(v.budget - v.spent)}</td>
                <td className="border border-neutral-500 px-2 py-1 text-center">{v.budget ? Math.round((v.spent / v.budget) * 100) : 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 text-[8.5px] leading-relaxed">
          작성일 {fmtKo(new Date().toISOString().slice(0, 10))} · 미결전표 {pending}건 · 희망이음 전송 대기 {waitSend}건. 본 문서는 시제품 출력본이며 실제 보고용이 아닙니다.
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="12-1"
        title="재무회계 대시보드"
        desc="실버케어존 재무회계 기준으로 예산 → 세입·세출 결의서 → 전표 승인 → 현금출납·원장 → 결산 → 희망이음 전송까지 한 화면에서 확인합니다."
        actions={
          <>
            <Badge tone="blue">사회복지시설 재무·회계 규칙</Badge>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 예산 집행 현황
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="세입 예산" value={Math.round(income / 10000)} unit="만원" />
        <Stat label="세출 예산" value={Math.round(outflow / 10000)} unit="만원" />
        <Stat label="집행액" value={Math.round(spent / 10000)} unit="만원" tone="brand" />
        <Stat label="집행률" value={rate} unit="%" tone={rate >= 90 ? 'warn' : 'brand'} />
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          <Card>
            <CardHead title="계정과목별 예산 집행" sub="결산 누계·승인 결의서 기준" icon={<Icon.grid />} right={<Badge tone="gray">단식부기</Badge>} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                    <th className="px-3 py-2 font-semibold">계정과목</th>
                    <th className="px-3 py-2 text-right font-semibold">예산액</th>
                    <th className="px-3 py-2 text-right font-semibold">집행액</th>
                    <th className="px-3 py-2 text-right font-semibold">잔액</th>
                    <th className="w-[150px] px-3 py-2 font-semibold">집행률</th>
                  </tr>
                </thead>
                <tbody>
                  {byAccount.map(([account, v]) => {
                    const r = v.budget ? Math.round((v.spent / v.budget) * 100) : 0
                    return (
                      <tr key={account} className="border-b border-ink-100">
                        <td className="px-3 py-1.5 font-semibold text-ink-800">{account}</td>
                        <td className="num px-3 py-1.5 text-right text-ink-700">{won(v.budget)}</td>
                        <td className="num px-3 py-1.5 text-right text-ink-700">{won(v.spent)}</td>
                        <td className={cn('num px-3 py-1.5 text-right font-semibold', v.budget - v.spent < 0 ? 'text-danger-600' : 'text-brand-700')}>
                          {won(v.budget - v.spent)}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
                              <div className={cn('h-full rounded-full', r > 100 ? 'bg-danger-500' : r >= 90 ? 'bg-warn-500' : 'bg-brand-500')} style={{ width: `${Math.min(100, r)}%` }} />
                            </div>
                            <span className="num w-9 text-right text-[12px] font-bold text-ink-800">{r}%</span>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  {!byAccount.length ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-[13px] text-ink-600">12-2 예산편성에 예산을 먼저 등록해 주세요.</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHead
              title="최근 결의서"
              sub="세입·세출 결의서"
              icon={<Icon.doc />}
              right={<Btn size="xs" onClick={() => go('m-12-4')}>전체 보기</Btn>}
            />
            <div className="divide-y divide-ink-100">
              {recent.map((j) => (
                <button
                  key={j.id}
                  onClick={() => go('m-12-4')}
                  className="flex w-full flex-wrap items-center gap-2 px-4 py-2 text-left transition hover:bg-ink-50/60"
                >
                  <span className="num w-[84px] shrink-0 text-[12.5px] text-ink-700">{j.values.date}</span>
                  <Badge tone={j.values.kind?.includes('세입') ? 'brand' : 'blue'}>{j.values.kind}</Badge>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink-800">
                    {j.values.account} · {j.values.summary}
                  </span>
                  <span className="num text-[13px] font-bold text-ink-800">{won(num(j.values.amount))}</span>
                  <Badge tone={j.values.state === '승인' ? 'brand' : 'warn'}>{j.values.state}</Badge>
                </button>
              ))}
              {!recent.length ? <div className="px-4 py-8 text-center text-[13px] text-ink-600">등록된 결의서가 없습니다.</div> : null}
            </div>
          </Card>
        </div>

        <div className="space-y-3">
          <Card>
            <CardHead title="처리할 일" icon={<Icon.alert />} />
            <div className="space-y-1.5 p-3">
              <button onClick={() => go('m-12-5')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-brand-300 hover:bg-brand-50/40">
                <span className="text-[13px] font-semibold text-ink-700">미결전표</span>
                <Badge tone={pending ? 'warn' : 'brand'}>{pending}건</Badge>
              </button>
              <button onClick={() => go('m-12-11')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-brand-300 hover:bg-brand-50/40">
                <span className="text-[13px] font-semibold text-ink-700">희망이음 전송 대기</span>
                <Badge tone={waitSend ? 'warn' : 'brand'}>{waitSend}건</Badge>
              </button>
              <button onClick={() => go('m-12-7')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-brand-300 hover:bg-brand-50/40">
                <span className="text-[13px] font-semibold text-ink-700">통장 대사 확인</span>
                <Badge tone="blue">{(state.records['m-12-7'] ?? []).filter((t) => t.values.matched === '확인 필요').length}건</Badge>
              </button>
              <button onClick={() => go('m-12-9')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-brand-300 hover:bg-brand-50/40">
                <span className="text-[13px] font-semibold text-ink-700">후원금 수입</span>
                <span className="num text-[13px] font-bold text-ink-800">{won(donation)}</span>
              </button>
            </div>
          </Card>

          <Card>
            <CardHead title="실버케어존 재무회계 메뉴" sub="회계 흐름 순서" icon={<Icon.doc />} />
            <div className="grid gap-1 p-2.5">
              {MENUS.map((m) => (
                <button
                  key={m.key}
                  onClick={() => go(m.key)}
                  className="flex items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition hover:border-ink-200 hover:bg-ink-50"
                >
                  <span className="num w-[38px] shrink-0 rounded bg-ink-100 px-1 py-[1px] text-center text-[11px] font-bold text-ink-700">{m.no}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink-800">{m.label}</span>
                    <span className="block text-[11.5px] text-ink-600">{m.desc}</span>
                  </span>
                  <Icon.chevron className="h-3 w-3 shrink-0 text-ink-500" />
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Banner tone="blue">
          <b>보고 기한</b> — 본예산은 회계연도 개시 5일 전, 추경은 편성 후 7일, 세입세출결산은 다음 해 3월 31일까지 시·군·구에 보고합니다. 2025.1.31부터 인사·회계는{' '}
          <b>희망이음(ssis.go.kr)</b>으로 통합되어 W4C는 기존 자료 조회용입니다.
        </Banner>
        <Banner tone="gray">
          결의서를 저장만 하고 승인하지 않으면 <b>미결전표</b>로 남아 장부·결산에 반영되지 않습니다. 12-5에서 승인 상태를 확인하세요. 전송은 실제 시스템과
          연동하지 않고 이 브라우저에 기록만 남기는 시제품입니다.
        </Banner>
      </div>
    </>
  )
}
