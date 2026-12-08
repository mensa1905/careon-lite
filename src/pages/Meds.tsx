import { useMemo } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Stat } from '../components/ui'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { MedPanel } from './Vital'
import { DOW, dowIdx, startOfWeek, todayISO } from '../lib/date'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 12-15 투약관리 — 기관 전체 투약대장
 *  · 2-1-2(바이탈·투약)와 같은 처방·체크 저장본을 그대로 쓴다.
 *  · 수급자별 오늘 이행률·미체크를 한눈에 보고, 고른 어르신의
 *    처방 등록·주간 체크리스트·A4 체크리스트 출력은 오른쪽에서 한다.
 *  · 기관 전체 투약관리 대장을 A4로 출력한다(기관 직인).
 * ──────────────────────────────────────────────────────────── */

export function MedsPage() {
  const { state, rid, setRid, printDoc, go } = useStore()
  const today = todayISO()
  const days = useMemo(() => {
    const w = startOfWeek(today)
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(`${w}T00:00:00`)
      d.setDate(d.getDate() + i)
      return d.toISOString().slice(0, 10)
    })
  }, [today])

  const activeOn = (fromDate: string, toDate: string) => fromDate <= today && today <= toDate
  const residentOf = (id: string) => state.residents.find((r) => r.id === id)

  const rows = useMemo(
    () =>
      state.residents
        .filter((r) => r.status !== '퇴소')
        .map((r) => {
          const meds = state.meds.filter((m) => m.rid === r.id)
          const active = meds.filter((m) => activeOn(m.from, m.to))
          const total = active.reduce((a, m) => a + m.times.length, 0)
          const done = active.reduce(
            (a, m) => a + m.times.filter((t) => (state.medChecks[`${m.id}|${today}`] ?? []).includes(t)).length,
            0,
          )
          const week = (() => {
            let t = 0
            let d = 0
            days.forEach((day) =>
              meds.forEach((m) => {
                if (day < m.from || day > m.to) return
                m.times.forEach((time) => {
                  t += 1
                  if ((state.medChecks[`${m.id}|${day}`] ?? []).includes(time)) d += 1
                })
              }),
            )
            return t ? Math.round((d / t) * 100) : 0
          })()
          return { resident: r, meds, active, total, done, rate: total ? Math.round((done / total) * 100) : 0, week }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.residents, state.meds, state.medChecks, days, today],
  )

  const withMeds = rows.filter((r) => r.active.length > 0)
  const totalToday = withMeds.reduce((a, r) => a + r.total, 0)
  const doneToday = withMeds.reduce((a, r) => a + r.done, 0)
  const todayRate = totalToday ? Math.round((doneToday / totalToday) * 100) : 0
  const missingRows = withMeds.filter((r) => r.done < r.total)

  const printLedger = () =>
    printDoc(
      <PrintPage title="투약관리 대장" sub={`${state.orgInfo.name} · ${today} 기준`}>
        <PrintTable
          head={['수급자', '약품', '용량', '경로', '투약 시각', '기간', '처방기관', '오늘']}
          rows={
            state.meds.length
              ? state.meds.map((m) => {
                  const r = residentOf(m.rid)
                  const checked = m.times.filter((t) => (state.medChecks[`${m.id}|${today}`] ?? []).includes(t)).length
                  return [
                    r?.name ?? m.rid,
                    m.drug,
                    m.dose,
                    m.route,
                    m.times.join(', '),
                    `${m.from}~${m.to}`,
                    m.hospital,
                    `${checked}/${m.times.length}`,
                  ]
                })
              : [['기록 없음', '', '', '', '', '', '', '']]
          }
        />
        <div className="mt-2 text-[10px] leading-relaxed">
          투약은 처방전·약봉투와 대조하여 확인하고, 시각·용량을 지켜 투약합니다. 투약 후 이상 반응이 있으면 즉시 간호기록(3-1)과
          진료내역(3-3)에 남기고 보호자·의료기관에 알립니다.
        </div>
        <div className="mt-2 text-[8.5px]">총 {state.meds.length}건 · 오늘 이행률 {todayRate}% · 관리자 {state.staff.find((s) => s.id === state.session?.userId)?.name ?? '—'}</div>
      </PrintPage>,
    )

  const printWeek = () =>
    printDoc(
      <PrintPage title="투약 확인 기록지" sub={`${state.orgInfo.name} · ${days[0]} ~ ${days[6]}`}>
        <table className="w-full border-collapse text-[8px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left" style={{ width: '96px' }}>수급자</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left" style={{ width: '150px' }}>약품 / 용량</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '38px' }}>시각</th>
              {days.map((d) => (
                <th key={d} className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">
                  {DOW[dowIdx(d)]} {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {state.meds.length ? (
              state.meds.map((m) =>
                m.times.map((t, ti) => (
                  <tr key={`${m.id}-${t}`}>
                    {ti === 0 ? (
                      <td className="border border-neutral-500 px-1 py-0.5 text-center" rowSpan={m.times.length}>
                        {residentOf(m.rid)?.name ?? m.rid}
                      </td>
                    ) : null}
                    {ti === 0 ? (
                      <td className="border border-neutral-500 px-1 py-0.5" rowSpan={m.times.length}>
                        {m.drug} · {m.dose}
                      </td>
                    ) : null}
                    <td className="border border-neutral-500 px-1 py-0.5 text-center">{t}</td>
                    {days.map((d) => (
                      <td key={d} className="border border-neutral-500 px-1 py-0.5 text-center">
                        {d < m.from || d > m.to ? '—' : (state.medChecks[`${m.id}|${d}`] ?? []).includes(t) ? '✓' : ''}
                      </td>
                    ))}
                  </tr>
                )),
              )
            ) : (
              <tr>
                <td className="border border-neutral-500 px-1 py-2 text-center" colSpan={10}>
                  처방이 등록되지 않았습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="mt-2 flex justify-between text-[8.5px]">
          <span>확인자(간호) ______________________ (서명)</span>
          <span>관리책임자 ______________________ (서명)</span>
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="12-15"
        title="투약관리"
        desc="기관 전체 투약 처방과 오늘의 투약 이행을 한 화면에서 관리합니다. 처방 등록·체크는 2-1-2(바이탈·투약)와 같은 저장본을 쓰고, 여기서는 수급자별 이행률과 미체크를 먼저 봅니다."
        actions={
          <>
            <Btn onClick={printLedger}>
              <Icon.print className="h-4 w-4" /> 투약관리 대장
            </Btn>
            <Btn onClick={printWeek}>
              <Icon.doc className="h-4 w-4" /> 주간 확인 기록지
            </Btn>
          </>
        }
      />

      <TierDocsForScreen screen="m-3-9" defaultOpen={false} />

      <div className="mb-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Stat label="처방 약품" value={state.meds.length} unit="건" />
        <Stat label="오늘 투약 대상" value={withMeds.length} unit="명" tone="blue" />
        <Stat label="오늘 이행률" value={`${todayRate}`} unit="%" tone={todayRate >= 90 ? 'brand' : 'warn'} />
        <Stat label="미체크 수급자" value={missingRows.length} unit="명" tone={missingRows.length ? 'danger' : 'brand'} />
      </div>

      <div className="grid gap-3 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card>
          <CardHead title="수급자별 투약 현황" sub="오늘 기준 · 누르면 오른쪽에서 처방·체크를 봅니다." icon={<Icon.user />} />
          <div className="divide-y divide-ink-100">
            {rows.map((row) => {
              const on = row.resident.id === rid
              return (
                <button
                  key={row.resident.id}
                  onClick={() => setRid(row.resident.id)}
                  className={cn('w-full px-3 py-2 text-left transition hover:bg-ink-50', on && 'bg-[#E8F8EE] hover:bg-[#E8F8EE]')}
                >
                  <div className="flex items-center gap-1.5">
                    <b className="text-[13px] text-ink-800">{row.resident.name}</b>
                    <span className="text-[11.5px] text-ink-600">{row.resident.grade} · {row.resident.room}</span>
                    {on ? <span className="ml-auto rounded bg-brand-600 px-1.5 py-[1px] text-[10.5px] font-bold text-white">보고 있음</span> : null}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
                      <span
                        className={cn('block h-full rounded-full', row.total === 0 ? 'bg-ink-200' : row.rate >= 100 ? 'bg-brand-600' : row.rate > 0 ? 'bg-warn-500' : 'bg-danger-400')}
                        style={{ width: `${row.total ? Math.max(row.rate, 3) : 0}%` }}
                      />
                    </span>
                    <span className="num w-[74px] text-right text-[11.5px] font-semibold text-ink-700">
                      {row.active.length ? `오늘 ${row.done}/${row.total}` : '처방 없음'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-ink-600">
                    {row.active.length ? `주간 ${row.week}% · ${row.active.length}건 처방` : '2-1-2에서 처방을 등록하세요'}
                  </div>
                </button>
              )
            })}
          </div>
        </Card>

        <div className="min-w-0">
          <MedPanel rid={rid} />
          <div className="mt-3">
            <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
              투약 체크는 누르는 즉시 저장되어 2-1-2·홈 누락 알림과 같은 값을 씁니다. 미체크 수급자는 홈 인수인계 요약에도 올라갑니다.
              <Btn size="xs" className="ml-2" onClick={() => go('m-2-1-2')}>
                3-1 활력·투약으로
              </Btn>
            </Banner>
          </div>
        </div>
      </div>
    </>
  )
}
