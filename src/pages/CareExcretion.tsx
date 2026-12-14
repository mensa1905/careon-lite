import { Fragment, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { CareTopTabs } from '../components/CareTopTabs'
import { Badge, Btn, Card, CardHead, Icon, Sel } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction, hasRole, rolesTextOf } from '../lib/permissions'
import { addDays, DOW, dowIdx, fmtKo, isWeekend, startOfWeek, todayISO, weekDates } from '../lib/date'
import { PrintPage } from '../components/PrintDocs'
import { findDocSign, PrintApproval } from '../components/DocSign'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'
import { MiniPick, MinuteBox } from '../components/CareCells'
import { cn } from '../lib/cn'
import { dutyOf } from '../lib/roster'

/* ────────────────────────────────────────────────────────────
 * 2-4 배설관찰기록 — 요양기록지(2026) 뒷면 세 번째 표
 *  · 배설방법(스스로·이동식변기·유치도뇨관삽입·기저귀·기타)
 *  · 요일(월~일) × 시간(01: ~ 24:) 24행
 *  · 요일마다 [시간(분)] [소변 ○/△] [대변 ○/△/□] [교환 ✓]
 *  · 분 칸은 네모 칸에 직접 치거나(00~60) 칸을 눌러 00~60에서 바로 고른다.
 *  · 2026-12-09 사용자 지시 — 소변·대변을 찍으면 같은 시간대 교환이 비어 있을 때 ✓를 함께 찍는다
 *    (교환만 빼려면 ✓를 한 번 더 눌러 끈다).
 *  · 저장: state.careExcretion[`${rid}|${date}`]['01'] = '분|소변|대변|교환'
 * ──────────────────────────────────────────────────────────── */

const HOURS = Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0'))
const METHODS = ['스스로', '이동식변기', '유치도뇨관삽입', '기저귀']
const URINE: { value: string; label: string }[] = [
  { value: '○', label: '○' },
  { value: '△', label: '△' },
]
const STOOL: { value: string; label: string }[] = [
  { value: '○', label: '○' },
  { value: '△', label: '△' },
  { value: '□', label: '□' },
]

const partsOf = (v: string) => {
  const p = (v ?? '').split('|')
  return [p[0] ?? '', p[1] ?? '', p[2] ?? '', p[3] ?? '']
}

export function CareExcretionPage() {
  const { state, rid, update, setFlash, printDoc } = useStore()
  /* 대표(원장)·시설장만 다른 직원을 작성자로 고른다 — 일반 직원은 본인 서명만 */
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const isManager = !!me && (hasRole(me, '대표') || hasRole(me, '시설장'))
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(rid, editing, gate.cancel)

  const map = state.careExcretion ?? {}
  const weekKey = `${rid}|W|${weekStart}`
  const weekRec = map[weekKey] ?? {}
  const get = (date: string) => map[`${rid}|${date}`] ?? {}
  const hourVal = (date: string, hour: string) => get(date)[hour] ?? ''

  const patchDay = (date: string, fn: (v: Record<string, string>) => void) =>
    update((s) => {
      if (!s.careExcretion) s.careExcretion = {}
      const k = `${rid}|${date}`
      const cur: Record<string, string> = { ...(s.careExcretion[k] ?? {}) }
      fn(cur)
      for (const key of Object.keys(cur)) if (!cur[key]) delete cur[key]
      if (Object.keys(cur).length) s.careExcretion[k] = cur
      else delete s.careExcretion[k]
    })

  const patchWeek = (fn: (v: Record<string, string>) => void) =>
    update((s) => {
      if (!s.careExcretion) s.careExcretion = {}
      const cur: Record<string, string> = { ...(s.careExcretion[weekKey] ?? {}) }
      fn(cur)
      for (const key of Object.keys(cur)) if (!cur[key]) delete cur[key]
      if (Object.keys(cur).length) s.careExcretion[weekKey] = cur
      else delete s.careExcretion[weekKey]
    })

  const hasWeekData = days.some((d) => Object.keys(get(d)).length > 0) || !!weekRec.method || !!weekRec.etc
  const acc = docAction(state, 'care-excretion', hasWeekData, resident.staffId)

  const touch = () => {
    if (!editing) {
      if (!acc.canWrite && !acc.canEdit) {
        setFlash(acc.lockReason)
        return
      }
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 찍은 값은 [저장]을 눌러야 반영됩니다.')
    }
  }

  const setCell = (date: string, hour: string, idx: number, val: string) => {
    touch()
    patchDay(date, (o) => {
      const a = partsOf(o[hour] ?? '')
      a[idx] = val
      /* 2026-12-10 사용자 지시 — 분(0)·소변(1)·대변(2) 중 하나라도 값이 있으면 교환(✓)을 무조건 찍고,
       *  셋 다 비면 교환도 함께 비운다. 교환 칸을 직접 끄고 켜는 것(idx 3)은 손대지 않는다. */
      if (idx !== 3) a[3] = a[0] || a[1] || a[2] ? '✓' : ''
      if (!a.some(Boolean)) delete o[hour]
      else o[hour] = a.join('|')
    })
  }
  const setMethod = (v: string) => {
    touch()
    patchWeek((o) => {
      o.method = o.method === v ? '' : v
    })
  }
  const setEtc = (v: string) => {
    touch()
    patchWeek((o) => {
      o.etc = v
    })
  }
  const setWriter = (date: string, id: string) => {
    touch()
    patchWeek((o) => {
      o[`w.${date}`] = id
    })
  }
  const writerOf = (date: string) =>
    weekRec[`w.${date}`] ?? resident.staffId ?? state.session?.userId ?? ''
  /** 작성자 칸에 이름·서명을 보일지 — 5-2 근무일정표에서 그날 근무가 아닌 사람은
   *  원본 서식처럼 칸을 비워 둔다(대표가 직접 지정한 작성자는 그대로 보인다). */
  const writerShown = (date: string) => {
    const id = writerOf(date)
    const st = state.staff.find((s) => s.id === id)
    if (!st) return { staff: undefined, show: false }
    const explicit = !!weekRec[`w.${date}`]
    const duty = dutyOf(state, id, date)
    return { staff: st, show: explicit || duty !== false }
  }
  const staffOpts = state.staff.filter((s) => !s.locked).map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))

  /* 옛 2-1 배설 관찰 기록(records['m-2-2']) — 지우지 않고 이번 주 것만 모아 보여 준다 */
  const legacy = (state.records['m-2-2'] ?? [])
    .filter((r) => r.rid === rid && (r.values.date ?? '') >= days[0] && (r.values.date ?? '') <= days[6])
    .slice()
    .sort((a, b) => `${a.values.date ?? ''} ${a.values.time ?? ''}`.localeCompare(`${b.values.date ?? ''} ${b.values.time ?? ''}`))

  /* 요일별 합계 — 소변 ○/△ · 대변 ○/△/□ · 교환 횟수 */
  const tally = (date: string) => {
    let u = 0
    let s = 0
    let c = 0
    HOURS.forEach((h) => {
      const a = partsOf(hourVal(date, h))
      if (a[1]) u += 1
      if (a[2]) s += 1
      if (a[3]) c += 1
    })
    return { u, s, c }
  }
  const weekTotal = days.reduce(
    (t, d) => {
      const x = tally(d)
      return { u: t.u + x.u, s: t.s + x.s, c: t.c + x.c }
    },
    { u: 0, s: 0, c: 0 },
  )

  const doPrint = () => {
    const sign = findDocSign(state, 'care-excretion', `${rid}|${weekStart}`, 'staff')
    printDoc(
      <PrintPage
        title="배설관찰기록"
        sub={`${resident.name} · ${resident.grade} · ${fmtKo(days[0])} ~ ${fmtKo(days[6])}`}
        wide
        approvalNode={<PrintApproval staffSign={sign} />}
        approval="top"
      >
        <table className="w-full border-collapse text-[8px]">
          <tbody>
            <tr>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">수급자명</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{resident.name}</td>
              <th className="w-[56px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">생년월일</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{resident.birth}</td>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">등급</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{resident.grade}</td>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">배설방법</th>
              <td className="border border-neutral-500 px-1 py-[2px]">
                {weekRec.method ?? ''}
                {weekRec.etc ? `(${weekRec.etc})` : ''}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">표기방법</th>
              <td colSpan={7} className="border border-neutral-500 px-1 py-[2px] text-[7.5px]">
                대변 : ○일반(다량) △잔변(소량) □설사 및 묽은 변 · 소변 : ○다량 △소량
              </td>
            </tr>
          </tbody>
        </table>
        <table className="mt-1 w-full border-collapse text-[7.5px]">
          <thead>
            <tr>
              <th rowSpan={2} className="w-[26px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">시간</th>
              {days.map((d) => (
                <th key={`h-${d}`} colSpan={4} className="border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">
                  ({DOW[dowIdx(d)]}) {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
            <tr>
              {days.map((d) =>
                ['분', '소변', '대변', '교환'].map((h) => (
                  <th key={`h2-${d}-${h}`} className="border border-neutral-500 bg-neutral-50 px-0 py-[1px] text-center text-[6.5px] font-bold">
                    {h}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {HOURS.map((h) => (
              <tr key={`p-${h}`}>
                <th className="border border-neutral-500 bg-neutral-100 px-0 text-center text-[7px] font-bold">{h}:</th>
                {days.map((d) => {
                  const a = partsOf(hourVal(d, h))
                  return (
                    <Fragment key={`pc-${h}-${d}`}>
                      <td className="num border border-neutral-500 px-0 text-center text-[7px]">{a[0]}</td>
                      <td className="border border-neutral-500 px-0 text-center text-[7.5px]">{a[1]}</td>
                      <td className="border border-neutral-500 px-0 text-center text-[7.5px]">{a[2]}</td>
                      <td className="border border-neutral-500 px-0 text-center text-[7.5px]">{a[3] ? '✓' : ''}</td>
                    </Fragment>
                  )
                })}
              </tr>
            ))}
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-0 text-center text-[6.5px] font-bold leading-tight">작성자<br />성명 (서명)</th>
              {days.map((d) => {
                const w = writerShown(d)
                return (
                  <td key={`w-${d}`} colSpan={4} className="h-[20px] border border-neutral-500 px-0 py-[1px] text-center text-[6.5px] leading-tight">
                    {w.show ? (
                      <>
                        {w.staff?.name ?? ''}
                        <SignerMarks signers={recordSigners(state, 'care-excretion', `${rid}|${d}`)} height={9} showName={false} />
                      </>
                    ) : null}
                  </td>
                )
              })}
            </tr>
          </tbody>
        </table>
        <div className="mt-1 flex justify-between text-[7px] text-neutral-500">
          <span>■ 아름다운요양원 요양기록지(2026) 「배설관찰기록」 양식 준용(가상 데이터)</span>
          <span>{fmtKo(days[0])} ~ {fmtKo(days[6])}</span>
        </div>
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="2-4"
        title="배설관찰기록"
        sign={false}
        desc="요양기록지(2026) 뒷면 「배설관찰기록」 표 그대로입니다 — 01시부터 24시까지 시간대별로 분·소변(○/△)·대변(○/△/□)·교환(✓)을 찍습니다. 분 칸은 직접 치거나 칸을 눌러 00~60에서 고릅니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 기록지 출력
          </Btn>
        }
      />
      {/* 2-1~2-5 전환 버튼 줄 — 2026-12-12 사용자 지시로 모든 화면 위에 같은 자리 */}
      <CareTopTabs current="care-excretion" />

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 바로 아래 같은 자리(2026-12-10) */}
      <PeriodBar label="주간">
        <PeriodNav
          text={`${days[0].replace(/-/g, '.')} ~ ${days[6].replace(/-/g, '.')}`}
          onPrev={() => setWeekStart(addDays(weekStart, -7))}
          onNext={() => setWeekStart(addDays(weekStart, 7))}
          onCurrent={() => setWeekStart(startOfWeek(todayISO()))}
          currentLabel="이번 주"
          isCurrent={weekStart === startOfWeek(todayISO())}
          prevLabel="이전 주"
          nextLabel="다음 주"
          currentTitle="이번 주로 이동"
          jump={{ mode: 'week', value: weekStart, onPick: (v) => setWeekStart(startOfWeek(v)) }}
        />
          <Badge tone="brand">{resident.name} · {resident.grade}</Badge>
          <span className="text-[12.5px] font-semibold text-ink-700">
            소변 <b className="num text-ink-800">{weekTotal.u}</b> · 대변 <b className="num text-ink-800">{weekTotal.s}</b> · 교환{' '}
            <b className="num text-ink-800">{weekTotal.c}</b>
          </span>
      </PeriodBar>

      <DocToolbar
        editing={editing}
        hasData={hasWeekData}
        onEdit={() => {
          if (!acc.canWrite && !acc.canEdit) {
            setFlash(acc.lockReason)
            return
          }
          gate.begin()
        }}
        onSave={() => {
          gate.save()
          setFlash('배설관찰기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={
          <>
            <span>{resident.name} · {resident.grade}</span>
            <span className="num">{days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}</span>
          </>
        }
      />

      <Card>
        {/* 배설방법 + 표기방법 — 원본 표 위쪽 두 줄 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-ink-100 px-3 py-2.5 sm:px-4">
          <span className="text-[12.5px] font-bold text-ink-800">배설방법</span>
          <div className="flex flex-wrap items-center gap-1">
            {METHODS.map((m) => {
              const on = weekRec.method === m
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`배설방법 ${m}`}
                  data-pickgrp="excretion-method"
                  data-pickv={on ? '' : m}
                  onClick={() => setMethod(m)}
                  className={cn(
                    'inline-flex h-[27px] select-none items-center gap-1 rounded-[6px] border-2 px-2 text-[12px] font-semibold transition active:scale-[.97]',
                    on
                      ? 'border-brand-700 bg-brand-100 text-brand-900'
                      : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
                  )}
                >
                  <span className={cn('text-[12.5px] leading-none', on ? 'text-brand-700' : 'text-ink-700')}>{on ? '☑' : '□'}</span>
                  {m}
                </button>
              )
            })}
            <span className="inline-flex items-center gap-1 text-[12px] text-ink-700">
              <button
                type="button"
                role="radio"
                aria-checked={!!weekRec.method && !METHODS.includes(weekRec.method)}
                aria-label="배설방법 기타"
                data-pickgrp="excretion-method-etc"
                data-pickv={weekRec.method === '기타' ? '' : '기타'}
                onClick={() => setMethod('기타')}
                className={cn(
                  'inline-flex h-[27px] items-center gap-1 rounded-[6px] border-2 px-2 text-[12px] font-semibold transition',
                  weekRec.method === '기타'
                    ? 'border-brand-700 bg-brand-100 text-brand-900'
                    : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50',
                )}
              >
                <span className={cn('text-[12.5px] leading-none', weekRec.method === '기타' ? 'text-brand-700' : 'text-ink-700')}>
                  {weekRec.method === '기타' ? '☑' : '□'}
                </span>
                기타
              </button>
              <input
                value={weekRec.etc ?? ''}
                readOnly={!editing}
                onChange={(e) => setEtc(e.target.value)}
                placeholder="직접 입력"
                aria-label="배설방법 기타 내용"
                className="h-[27px] w-[120px] rounded-[6px] border border-ink-200 bg-white px-2 text-[12px] text-ink-800 placeholder:text-ink-400 read-only:border-transparent read-only:bg-transparent focus:border-brand-400 focus:outline-none"
              />
            </span>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-700">
            <span>
              대변 <b className="text-ink-700">○일반(다량) △잔변(소량) □설사 및 묽은 변</b>
            </span>
            <span>
              소변 <b className="text-ink-700">○다량 △소량</b>
              {weekRec.method === '유치도뇨관삽입' ? <b className="ml-1 text-brand-700">· 유치도뇨관: 소변량을 ml로 적습니다</b> : null}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-brand-100 bg-brand-50/40 px-3 py-1.5 text-[12px] font-semibold text-brand-800 sm:px-4">
          <Icon.pen className="h-3 w-3" />
          <span>분 칸을 누르면 00~60을 한 번에 고르는 판이 뜹니다 — 직접 숫자를 쳐도 됩니다. 분·소변·대변 중 하나라도 적히면 그 시간대 교환(✓)이 함께 찍히고, 셋 다 비면 교환도 함께 빕니다 — 교환만 빼려면 ✓를 한 번 더 누릅니다.</span>
        </div>

        <FormGate editing={editing} hint={false} className="freeze-tbl overflow-x-auto">
          <table className="w-full min-w-[1080px] border-collapse">
            <thead>
              <tr>
                <th
                  rowSpan={2}
                  className="sticky left-0 z-20 h-[38px] w-[46px] border-b border-r border-ink-200 bg-white px-0.5 text-center text-[11.5px] font-bold text-ink-800"
                >
                  시간
                </th>
                {days.map((d) => (
                  <th
                    key={`xh-${d}`}
                    colSpan={4}
                    className={cn(
                      'border-b border-l border-ink-100 px-0.5 py-1 text-center',
                      d === todayISO() ? 'bg-brand-100' : isWeekend(d) ? 'bg-ink-50' : 'bg-white',
                    )}
                  >
                    <div className={cn('text-[12.5px] font-bold', d === todayISO() ? 'text-brand-900' : 'text-ink-700')}>{DOW[dowIdx(d)]}</div>
                    <div className={cn('num text-[10.5px]', d === todayISO() ? 'text-brand-800' : 'text-ink-600')}>{d.slice(5).replace('-', '.')}</div>
                  </th>
                ))}
              </tr>
              <tr>
                {days.map((d) =>
                  ['시간(분)', '소변', '대변', '교환'].map((h) => (
                    <th
                      key={`xh2-${d}-${h}`}
                      className={cn(
                        'border-b border-l border-ink-100 bg-ink-50 px-0.5 py-[3px] text-center text-[10px] font-bold text-ink-700',
                        h === '시간(분)' ? 'w-[38px]' : h === '교환' ? 'w-[26px]' : h === '소변' ? 'w-[46px]' : 'w-[60px]',
                      )}
                    >
                      {h}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {HOURS.map((h, hi) => (
                <tr key={`xr-${h}`} className={hi % 2 ? 'bg-ink-50/40' : 'bg-white'}>
                  <th className="num sticky left-0 z-10 h-[26px] border-b border-r border-ink-100 bg-white px-0.5 text-center text-[11.5px] font-bold text-ink-800">
                    {h}:
                  </th>
                  {days.map((d) => {
                    const a = partsOf(hourVal(d, h))
                    const dc = cn('border-b border-l border-ink-100 px-0.5 py-[2px]', d === todayISO() && 'bg-brand-50/60')
                    return (
                      <Fragment key={`xc-${h}-${d}`}>
                        <td className={cn(dc, 'text-center')}>
                          <MinuteBox
                            value={a[0]}
                            disabled={!editing}
                            label={`${DOW[dowIdx(d)]} ${h}시`}
                            onChange={(v) => setCell(d, h, 0, v)}
                          />
                        </td>
                        <td className={dc}>
                          {/* 2026-12-10 사용자 지시 — 유치도뇨관삽입일 때는 ○/△ 대신 소변량을 ml로 직접 적는다 */}
                          {weekRec.method === '유치도뇨관삽입' ? (
                            <input
                              value={a[1]}
                              readOnly={!editing}
                              onChange={(e) => setCell(d, h, 1, e.target.value.replace(/[^0-9.]/g, '').slice(0, 5))}
                              inputMode="decimal"
                              placeholder="ml"
                              aria-label={`${DOW[dowIdx(d)]} ${h}시 소변량(ml)`}
                              className="num h-[22px] w-[42px] rounded-[4px] border border-ink-200 bg-white text-center text-[10.5px] font-semibold text-ink-900 placeholder:text-ink-400 read-only:border-transparent read-only:bg-transparent focus:border-brand-400 focus:outline-none"
                            />
                          ) : (
                            <MiniPick
                              options={URINE}
                              value={a[1]}
                              ariaLabel={`${DOW[dowIdx(d)]} ${h}시 소변`}
                              onPick={(v) => setCell(d, h, 1, v)}
                            />
                          )}
                        </td>
                        <td className={dc}>
                          <MiniPick
                            options={STOOL}
                            value={a[2]}
                            ariaLabel={`${DOW[dowIdx(d)]} ${h}시 대변`}
                            onPick={(v) => setCell(d, h, 2, v)}
                          />
                        </td>
                        <td className={dc}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={!!a[3]}
                            aria-label={`${DOW[dowIdx(d)]} ${h}시 기저귀 교환`}
                            data-pickgrp={`xc-${h}-${d}`}
                            data-pickv={a[3] ? '' : '✓'}
                            onClick={() => setCell(d, h, 3, a[3] ? '' : '✓')}
                            className={cn(
                              'grid h-[22px] w-[22px] place-items-center rounded-[4px] border-2 text-[13px] font-bold leading-none transition active:scale-[.95]',
                              a[3]
                                ? 'border-brand-700 bg-brand-100 text-brand-800'
                                : 'border-slate-500 bg-white text-ink-700 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
                            )}
                          >
                            {a[3] ? '✓' : '·'}
                          </button>
                        </td>
                      </Fragment>
                    )
                  })}
                </tr>
              ))}
              <tr>
                <th className="sticky left-0 z-10 border-r border-ink-100 bg-ink-50 px-0.5 py-1 text-center text-[11px] font-bold leading-tight text-ink-800">
                  합계
                </th>
                {days.map((d) => {
                  const t = tally(d)
                  return (
                    <td key={`t-${d}`} colSpan={4} className="border-l border-ink-100 bg-ink-50/60 px-1 py-1 text-center">
                      <span className="num text-[10.5px] font-semibold text-ink-700">
                        소변 {t.u} · 대변 {t.s} · 교환 {t.c}
                      </span>
                    </td>
                  )
                })}
              </tr>
              <tr>
                <th className="sticky left-0 z-10 border-r border-ink-100 bg-ink-50 px-0.5 py-1 text-center text-[11px] font-bold leading-tight text-ink-800">
                  작성자
                  <br />
                  성명
                </th>
                {days.map((d) => {
                  const w = writerShown(d)
                  return (
                  <td key={`w-${d}`} colSpan={4} className="border-l border-ink-100 px-1 py-1 text-center align-middle">
                  {editing && isManager ? (
                    <Sel value={writerOf(d)} onChange={(v) => setWriter(d, v)} options={staffOpts} className="h-[28px] w-full text-[11.5px]" />
                  ) : w.show ? (
                    <span className="text-[11.5px] font-semibold text-ink-700">{w.staff?.name ?? '—'}</span>
                  ) : null}
                  {w.show ? (
                  <div className="mt-1 flex justify-center">
                    <RecordSign
                      screen="care-excretion"
                      docKey="care-excretion"
                      docNo="2-4"
                      docTitle="배설관찰기록"
                      scope={`${rid}|${d}`}
                      date={d}
                      snapshot={`배설관찰기록 · ${resident.name} · ${d.replace(/-/g, '.')}`}
                      compact
                      multiple
                      label="서명"
                    />
                  </div>
                  ) : null}
                </td>
                )
                })}
              </tr>
            </tbody>
          </table>
        </FormGate>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink-100 px-3 py-2 text-[11.5px] leading-relaxed text-ink-600 sm:px-4">
          <span>· 시간은 01: ~ 24: 로 고정되어 있습니다 — 새벽·야간 기록도 같은 표에 이어서 적습니다.</span>
        </div>
      </Card>

      {/* 옛 2-1 배설 관찰 기록 — 지우지 않고 이번 주 것만 모아 보여 준다 */}
      {legacy.length ? (
        <Card className="mt-3">
          <CardHead
            title="옛 배설 관찰 기록 (보관)"
            sub="예전 2-1 하단 배설 관찰 기록에 적어 둔 값입니다 — 지우지 않고 그대로 보관하며, 새 기록은 위 24시간 표에 적습니다."
            icon={<Icon.history />}
            right={<Badge tone="gray">이번 주 {legacy.length}건</Badge>}
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-ink-50 text-ink-700">
                  {['관찰일', '시간', '소변', '대변', '양상', '작성자'].map((h) => (
                    <th key={`lg-${h}`} className="border border-ink-200 px-2 py-1 text-center font-bold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {legacy.map((r) => (
                  <tr key={`lgr-${r.id}`}>
                    <td className="num border border-ink-200 px-2 py-1 text-center font-semibold text-ink-700">
                      {r.values.date ? `${Number(r.values.date.slice(5, 7))}.${r.values.date.slice(8)} (${DOW[dowIdx(r.values.date)]})` : ''}
                    </td>
                    <td className="num border border-ink-200 px-2 py-1 text-center">{r.values.time ?? ''}</td>
                    <td className="border border-ink-200 px-2 py-1 text-center">{r.values.urine ?? ''}</td>
                    <td className="border border-ink-200 px-2 py-1 text-center">{r.values.stool ?? ''}</td>
                    <td className="border border-ink-200 px-2 py-1 text-center">{r.values.character ?? ''}</td>
                    <td className="border border-ink-200 px-2 py-1 text-center">
                      {state.staff.find((s) => s.id === (r.values.author ?? ''))?.name ?? r.values.author ?? ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </>
  )
}
