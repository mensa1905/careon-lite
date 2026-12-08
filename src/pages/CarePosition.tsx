import { Fragment, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, Icon, Stat } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction } from '../lib/permissions'
import { PrintPage } from '../components/PrintDocs'
import { findDocSign, PrintApproval } from '../components/DocSign'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { PositionLinkBanner } from '../components/PositionLink'
import { cn } from '../lib/cn'
import { ageOf, DOW, dowIdx, daysInMonth, isoOf, monthDates, nowTime, startOfWeek, todayISO } from '../lib/date'
import { POS_CODES, POS_HOURS, positionSince, positionStatus, posLabel, posShort, recordedCount } from '../lib/positionCheck'
import type { CareSheet } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 2-6 월별 체위변경기록 — 요양기록지(2026) 앞면「(월) 체위변경기록」
 *  · 한 달을 전반부(1~15일) · 후반부(16~31일) 두 장으로 나눠 원본처럼 적는다.
 *  · 시간(01~24시) × 일자 칸에 체위 ①~⑥ 을 남기고, 서명 칸에는 그 시간대의 제공자 실서명을
 *    따로 남긴다(누가 했는지 이름을 적는 칸이 아니라 서명 칸 — 시간마다 눌러 서명·취소).
 *  · 3-1 간호기록지 「체위변경 관리 = 변경 확인」이 찍힌 수급자는 그날부터 대상자가 되고,
 *    2시간 간격 회차가 비면 일일 현황판·교차점검에 즉시 알람이 뜬다(작성하면 그 자리에서 해소).
 * ──────────────────────────────────────────────────────────── */

const ALL_HOURS = Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0'))
const EMPTY: CareSheet = {}

export function CarePositionPage() {
  const { state, rid, update, setFlash, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const today = todayISO()
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }))
  const [half, setHalf] = useState<1 | 2>(() => (Number(today.slice(8)) > 15 ? 2 : 1))
  const [pick, setPick] = useState('3')
  const [mDay, setMDay] = useState(today)
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(`${rid}|${ym.y}-${ym.m}|${half}`, editing, gate.cancel)

  const month = `${ym.y}-${String(ym.m).padStart(2, '0')}`
  const all = useMemo(() => monthDates(ym.y, ym.m), [ym.y, ym.m])
  const days = all.filter((d) => (half === 1 ? Number(d.slice(8)) <= 15 : Number(d.slice(8)) >= 16))
  const sheetOf = (date: string): CareSheet => state.carePosition?.[`${rid}|${date}`] ?? EMPTY
  const hasData = all.some((d) => Object.keys(sheetOf(d)).length > 0)
  const acc = docAction(state, 'care-position', hasData, resident.staffId)
  const status = positionStatus(state, rid, today, nowTime())
  const since = positionSince(state, rid)
  const pressureSite =
    state.nurseWeek?.[`${rid}|${startOfWeek(today)}`]?.pressure?.site || state.careStatus?.[rid]?.pressureSite || ''

  const patch = (date: string, fn: (s: CareSheet) => void) =>
    update((s) => {
      const k = `${rid}|${date}`
      const cur = s.carePosition?.[k] ?? {}
      const next: CareSheet = { ...cur }
      fn(next)
      if (!s.carePosition) s.carePosition = {}
      s.carePosition[k] = next
    })
  const touch = () => {
    if (!editing) {
      if (!acc.canWrite && !acc.canEdit) {
        setFlash(acc.lockReason)
        return false
      }
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 체위를 찍은 뒤 [저장]을 누르세요.')
    }
    return true
  }
  const stamp = (date: string, hour: string) => {
    if (!touch()) return
    const key = `h${hour}`
    const cur = sheetOf(date)[key] ?? ''
    patch(date, (s) => {
      if (cur === pick) {
        delete s[key]
        delete s[`w${hour}`]
      } else {
        s[key] = pick
        s[`w${hour}`] = state.session?.userId ?? ''
      }
    })
  }

  const stat = useMemo(() => {
    let perDays = 0
    let doneDays = 0
    let slots = 0
    let filled = 0
    let gapDays = 0
    all.filter((d) => d <= today).forEach((d) => {
      const target = !!since && d >= since.since
      if (!target) return
      perDays += 1
      const n = recordedCount(state, rid, d)
      slots += POS_HOURS.length
      filled += n
      if (n > 0) doneDays += 1
      if (n < POS_HOURS.length) gapDays += 1
    })
    return { perDays, doneDays, slots, filled, gapDays, rate: slots ? Math.round((filled / slots) * 100) : 0 }
  }, [state, rid, all, today, since])

  const writerName = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? ''
  /** 그 시간대(01~24시) 서명 — 시간마다 따로 남긴다(누가 했는지 이름이 아니라 실서명) */
  const hourSigners = (d: string, hh: string) => recordSigners(state, 'care-position', `${rid}|${d}|${hh}`)

  const doPrint = () => {
    const halves: { from: number; to: number; dates: string[] }[] = [
      { from: 1, to: 15, dates: all.slice(0, 15) },
      { from: 16, to: daysInMonth(ym.y, ym.m), dates: all.slice(15) },
    ]
    printDoc(
      <>
        {halves.map((h) => (
          <PrintPage
            key={`pt-${h.from}`}
            title={`(${ym.m}월) 체위변경기록`}
            sub={`${resident.name} · ${resident.grade} · ${ym.y}.${ym.m}.${h.from} ~ ${ym.m}.${h.to}`}
            wide
            approvalNode={<PrintApproval staffSign={findDocSign(state, 'care-position', `${rid}|${month}`, 'staff')} />}
            approval="top"
          >
            <table className="w-full border-collapse text-[8px]">
              <tbody>
                <tr>
                  <th className="w-[62px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">수급자 명</th>
                  <td className="border border-neutral-500 px-1 py-[2px]">{resident.name}</td>
                  <th className="w-[34px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">성별</th>
                  <td className="w-[38px] border border-neutral-500 px-1 py-[2px]">{resident.gender}</td>
                  <th className="w-[34px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">나이</th>
                  <td className="w-[38px] border border-neutral-500 px-1 py-[2px]">{ageOf(resident.birth)}</td>
                  <th className="w-[34px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">등급</th>
                  <td className="w-[52px] border border-neutral-500 px-1 py-[2px]">{resident.grade}</td>
                  <th className="w-[58px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">체위구분</th>
                  <td className="border border-neutral-500 px-1 py-[2px]">{since ? '체위변경 대상' : '대상 아님'}</td>
                  <th className="w-[58px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">욕창위치</th>
                  <td className="border border-neutral-500 px-1 py-[2px]">{pressureSite || '없음'}</td>
                </tr>
                <tr>
                  <td colSpan={31} className="border border-neutral-500 px-1 py-[2px] text-[7px] leading-relaxed">
                    자세① 앙와위(바른자세) ・ 자세② 복위(엎드린자세) ・ 자세③ 측위(오른쪽) ・ 자세④ 측위(왼쪽) ・ 자세⑤ 좌위 ・ 자세⑥ 기타
                  </td>
                </tr>
              </tbody>
            </table>
            <table className="mt-1 w-full table-fixed border-collapse text-[7.5px]">
              <thead>
                <tr>
                  <th rowSpan={2} className="w-[30px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">시간</th>
                  {h.dates.map((d) => (
                    <th key={`ph-${d}`} colSpan={2} className="border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">
                      {Number(d.slice(8))} ({DOW[dowIdx(d)]})
                    </th>
                  ))}
                </tr>
                <tr>
                  {h.dates.map((d) => (
                    <Fragment key={`pd-${d}`}>
                      <th className="w-[15px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center text-[5.5px] font-medium">체위</th>
                      <th className="w-[30px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center text-[5.5px] font-medium">서명</th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ALL_HOURS.map((hh) => (
                  <tr key={`ph-r-${hh}`}>
                    <th className="border border-neutral-500 bg-neutral-100 px-0 py-0 text-center text-[6.5px] font-medium">{hh}시</th>
                    {h.dates.map((d) => {
                      const sh = sheetOf(d)
                      const code = sh[`h${hh}`] ?? ''
                      return (
                        <Fragment key={`pc-${d}-${hh}`}>
                          <td className="border border-neutral-500 px-0 py-0 text-center leading-[1.05]">
                            <span className="font-bold">{posShort(code)}</span>
                          </td>
                          <td className="border border-neutral-500 px-0 py-0 text-center text-[5px] leading-[1.05] text-neutral-600">
                            {hourSigners(d, hh).length ? <SignerMarks signers={hourSigners(d, hh)} height={8} showName={false} /> : null}
                          </td>
                        </Fragment>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-1 flex justify-between text-[7px] text-neutral-500">
              <span>■ 아름다운요양원 요양기록지(2026) 「(월) 체위변경기록」 양식 준용(가상 데이터)</span>
              <span>{ym.y}.{String(ym.m).padStart(2, '0')}.{h.from} ~ {ym.m}.{h.to}</span>
            </div>
          </PrintPage>
        ))}
      </>,
    )
  }

  return (
    <>
      <PageHead
        no="2-6"
        title="체위변경기록"
        sign={false}
        desc="요양기록지(2026) 앞면 「(월) 체위변경기록」 그대로입니다 — 01~24시 × 일자 칸에 체위 ①~⑥ 을 찍고, 서명 칸에는 그 시간의 제공자 서명을 시간마다 따로 남깁니다. 15일·16일 두 장으로 나누어 인쇄합니다. 간호기록지 「체위변경 관리 = 변경 확인」 대상자는 2시간 간격 회차가 비면 아래에 즉시 경고가 뜹니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 기록지 2장 출력
          </Btn>
        }
      />

      {status && status.level !== 0 && status.level !== 3 ? (
        <div className="mb-3">
          <PositionLinkBanner target={status} />
        </div>
      ) : since ? (
        <div className="mb-3 rounded-xl border border-brand-200/70 bg-brand-50/50 px-3.5 py-2 text-[13px] text-brand-800">
          <b className="font-bold">간호기록지 연동</b> — {since.since}부터 체위변경 대상자입니다. 오늘 회차 {status?.done.length ?? 0}/{status?.due.length ?? 0}회 기록됨
          {status && status.missing.length ? ` · 남은 회차 ${status.missing.map((h) => `${h}시`).join(', ')}` : ' · 오늘 회차 완료'}
        </div>
      ) : null}

      <DocToolbar
        editing={editing}
        hasData={hasData}
        onEdit={() => {
          if (!acc.canWrite && !acc.canEdit) {
            setFlash(acc.lockReason)
            return
          }
          gate.begin()
        }}
        onSave={() => {
          gate.save()
          setFlash('체위변경기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={
          <>
            <span>{resident.name} · {resident.grade}</span>
            <span className="num">{ym.y}.{String(ym.m).padStart(2, '0')}</span>
          </>
        }
      />

      <Card className="mb-3">
        {/* 월 선택 · 전반부/후반부 */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-ink-100 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setYm((v) => (v.m === 1 ? { y: v.y - 1, m: 12 } : { ...v, m: v.m - 1 }))}
              aria-label="이전 달"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">
              {ym.y}년 {ym.m}월
            </span>
            <button
              type="button"
              onClick={() => setYm((v) => (v.m === 12 ? { y: v.y + 1, m: 1 } : { ...v, m: v.m + 1 }))}
              aria-label="다음 달"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 transition hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
            <Btn
              size="sm"
              className={cn('ml-1', month === today.slice(0, 7) && 'border-brand-300 text-brand-700')}
              onClick={() => {
                setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) })
                setHalf(Number(today.slice(8)) > 15 ? 2 : 1)
              }}
            >
              이번 달
            </Btn>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-ink-50 p-0.5">
            {([1, 2] as const).map((h) => (
              <button
                key={`half-${h}`}
                type="button"
                onClick={() => setHalf(h)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[12.5px] font-bold transition',
                  half === h ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-700 hover:text-ink-800',
                )}
              >
                {h === 1 ? '1~15일' : '16~31일'}
              </button>
            ))}
          </div>
          <Badge tone="brand">{resident.name} · {resident.grade}</Badge>
          <Badge tone={stat.rate >= 90 ? 'brand' : stat.gapDays ? 'warn' : 'gray'}>이번 달 {stat.rate}%</Badge>
          {status && status.level !== 0 ? (
            <Badge tone={status.level === 3 ? 'brand' : 'danger'}>
              오늘 {status.done.length}/{status.due.length}회
            </Badge>
          ) : null}
          <span className="ml-auto text-[12px] font-semibold text-ink-700">
            {since ? `대상 ${since.since}부터 · ${since.source}` : '체위변경 대상 아님'}
          </span>
        </div>

        {/* 수급자 정보 + 자세 범례 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-100 bg-ink-50/50 px-3 py-2 text-[12.5px] text-ink-700 sm:px-4">
          <span><b className="font-bold text-ink-900">수급자</b> {resident.name}</span>
          <span><b className="font-bold text-ink-900">성별</b> {resident.gender}</span>
          <span><b className="font-bold text-ink-900">나이</b> {ageOf(resident.birth)}세</span>
          <span><b className="font-bold text-ink-900">등급</b> {resident.grade}</span>
          <span><b className="font-bold text-ink-900">체위구분</b> {since ? '체위변경 대상(간호기록지 연동)' : '대상 아님'}</span>
          <span><b className="font-bold text-ink-900">욕창위치</b> {pressureSite || '없음'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-ink-100 px-3 py-1.5 text-[12px] text-ink-700 sm:px-4">
          {POS_CODES.map((p) => (
            <span key={`lg-${p.code}`} className="whitespace-nowrap">
              <b className="text-ink-800">{p.short}</b> {p.label}
            </span>
          ))}
        </div>

        {/* 찍을 자세 고르기 — 한 번 고르고 칸을 눌러 찍는다 */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-brand-100 bg-brand-50/40 px-3 py-2 sm:px-4">
          <span className="text-[12.5px] font-bold text-brand-800">찍을 자세</span>
          {POS_CODES.map((p) => (
            <button
              key={`pick-${p.code}`}
              type="button"
              onClick={() => setPick(p.code)}
              aria-pressed={pick === p.code}
              title={p.label}
              className={cn(
                'inline-flex min-h-[30px] items-center gap-1 rounded-lg border-2 px-2 text-[12px] font-bold transition',
                pick === p.code
                  ? 'border-brand-700 bg-brand-100 text-brand-900 shadow-[inset_0_0_0_1px_rgba(2,115,52,.35)]'
                  : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:text-brand-800',
              )}
            >
              <span className="text-[13px]">{p.short}</span>
              {p.label.replace(/\(.*\)/, '')}
            </button>
          ))}
          <span className="ml-auto text-[11.5px] text-ink-600">칸을 누르면 고른 자세가 찍히고, 같은 자세를 다시 누르면 지워집니다.</span>
        </div>

        <FormGate editing={editing} hint={false}>
          {/* PC·태블릿 — 원본과 같은 24시간 × 일자 표 */}
          <div className="freeze-tbl hidden overflow-x-auto md:block">
            <table className="w-full min-w-[900px] table-fixed border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-ink-50 text-ink-700">
                  <th rowSpan={2} className="w-[40px] border border-ink-200 px-1 py-1 text-center font-bold">시간</th>
                  {days.map((d) => (
                    <th
                      key={`dh-${d}`}
                      colSpan={2}
                      className={cn(
                        'border border-ink-200 px-0 py-1 text-center font-bold',
                        d === today && 'bg-brand-50 text-brand-700',
                        dowIdx(d) >= 5 && d !== today && 'text-ink-700',
                      )}
                    >
                      <span className="num text-[12px]">{Number(d.slice(8))}</span>
                      <span className="ml-[1px] text-[10px] font-medium">{DOW[dowIdx(d)]}</span>
                    </th>
                  ))}
                </tr>
                <tr className="bg-ink-50 text-[10px] text-ink-700">
                  {days.map((d) => (
                    <Fragment key={`sub-${d}`}>
                      <th className="w-[20px] whitespace-nowrap border border-ink-200 px-0 py-[1px] text-center text-[8px] font-semibold">체위</th>
                      <th className="w-[46px] whitespace-nowrap border border-ink-200 px-0 py-[1px] text-center text-[8px] font-semibold">서명</th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ALL_HOURS.map((hh) => (
                  <tr key={`r-${hh}`}>
                    <th className="border border-ink-200 bg-ink-50/60 px-0 py-0 text-center text-[10.5px] font-semibold text-ink-700">{hh}시</th>
                    {days.map((d) => {
                      const sh = sheetOf(d)
                      const code = sh[`h${hh}`] ?? ''
                      return (
                        <Fragment key={`c-${d}-${hh}`}>
                          <td className={cn('border border-ink-200 p-0', d === today && 'bg-brand-50/40')}>
                            <button
                              type="button"
                              onClick={() => stamp(d, hh)}
                              title={`${Number(d.slice(8))}일 ${hh}시 — ${code ? posLabel(code) : '미기록'}`}
                              aria-label={`${Number(d.slice(8))}일 ${hh}시 체위`}
                              className={cn(
                                'grid h-[26px] w-full place-items-center text-[13px] font-bold transition',
                                code ? 'text-ink-900' : 'text-slate-500 hover:bg-brand-50',
                              )}
                            >
                              {posShort(code) || '·'}
                            </button>
                          </td>
                          <td className={cn('border border-ink-200 p-0 align-middle', d === today && 'bg-brand-50/40')}>
                            <RecordSign
                              screen="care-position"
                              docKey="care-position"
                              docNo="2-6"
                              docTitle="체위변경기록"
                              scope={`${rid}|${d}|${hh}`}
                              date={d}
                              snapshot={`체위변경기록 · ${resident.name} · ${d.replace(/-/g, '.')} · ${hh}시`}
                              narrow
                              multiple
                              label="서명"
                              shrink={120}
                              className="py-[1px]"
                            />
                          </td>
                        </Fragment>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 모바일 — 하루씩 골라 24시간을 찍는다 */}
          <div className="md:hidden">
            <div className="flex gap-1 overflow-x-auto border-b border-ink-100 px-2 py-2">
              {days.map((d) => (
                <button
                  key={`mchip-${d}`}
                  type="button"
                  onClick={() => setMDay(d)}
                  className={cn(
                    'num shrink-0 rounded-lg border px-2 py-1 text-[12px] font-bold',
                    d === mDay ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-800',
                  )}
                >
                  {Number(d.slice(8))}({DOW[dowIdx(d)]})
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-2">
              {ALL_HOURS.map((hh) => {
                const d = days.includes(mDay) ? mDay : days[0]
                const sh = sheetOf(d)
                const code = sh[`h${hh}`] ?? ''
                return (
                  <div
                    key={`mc-${hh}`}
                    className={cn(
                      'rounded-lg border px-2 py-1.5',
                      code ? 'border-brand-200 bg-brand-50/50' : 'border-ink-200 bg-white',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => stamp(d, hh)}
                      title={code ? `${writerName(sh[`w${hh}`])} 기록 · ${posLabel(code)}` : '미기록'}
                      aria-label={`${Number(d.slice(8))}일 ${hh}시 체위`}
                      className="flex min-h-[30px] w-full items-center gap-1.5 text-left"
                    >
                      <span className="num w-[26px] text-[11.5px] font-bold text-ink-700">{hh}시</span>
                      <span className="text-[15px] font-bold text-ink-900">{posShort(code) || '·'}</span>
                      <span className="min-w-0 flex-1 truncate text-[10.5px] text-ink-600">{code ? posLabel(code) : '미기록'}</span>
                    </button>
                    <div className="mt-1 flex items-center justify-between gap-1 border-t border-ink-100 pt-1">
                      <span className="text-[10px] font-semibold text-ink-600">서명</span>
                      <RecordSign
                        screen="care-position"
                        docKey="care-position"
                        docNo="2-6"
                        docTitle="체위변경기록"
                        scope={`${rid}|${d}|${hh}`}
                        date={d}
                        snapshot={`체위변경기록 · ${resident.name} · ${d.replace(/-/g, '.')} · ${hh}시`}
                        micro
                        multiple
                        label="서명"
                        shrink={200}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </FormGate>

        {/* 이번 달 요약 */}
        <div className="grid grid-cols-2 gap-2 border-t border-ink-100 px-3 py-2.5 sm:grid-cols-4 sm:px-4">
          <Stat label="대상 일수" value={stat.perDays} unit="일" />
          <Stat label="기록한 날" value={stat.doneDays} unit="일" tone="brand" />
          <Stat label="회차 기록" value={`${stat.filled}/${stat.slots}`} unit="회" tone={stat.rate >= 90 ? 'brand' : 'warn'} />
          <Stat label="부족한 날" value={stat.gapDays} unit="일" tone={stat.gapDays ? 'warn' : 'gray'} />
        </div>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · 2시간 간격({POS_HOURS.map((h) => `${h}시`).join('·')}) 회차를 기준으로 오늘 빠진 회차를 셉니다. 체위를 찍으면 알람이 바로 해소됩니다.
          <br />· 서명 칸은 시간(01~24시)마다 따로입니다 — 그 시간의 서명 칸을 눌러 서명하면 그 칸에만 실서명이 찍히고, 다시 눌러 취소할 수 있습니다(5-1 등록 서명은 한 번에 날인, 미등록 시 휴대폰 서명·PC QR·10-12 전자서명 관리에 기록).
        </div>
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('체위변경기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={`${resident.name} · ${ym.y}.${ym.m} ${half === 1 ? '1~15일' : '16~31일'}`}
      />
    </>
  )
}
