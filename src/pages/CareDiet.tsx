import { Fragment, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { CareTopTabs } from '../components/CareTopTabs'
import { Badge, Btn, Card, CardHead, Icon } from '../components/ui'
import { InlinePick } from '../components/InlinePick'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction, rolesSuffixOf } from '../lib/permissions'
import { addDays, fmtKo, isWeekend, startOfWeek, todayISO, weekDates, DOW, dowIdx } from '../lib/date'
import { PrintPage } from '../components/PrintDocs'
import { findDocSign, PrintApproval } from '../components/DocSign'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'
import { sheetInput } from '../components/CareCells'
import type { CareSheet } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 2-2 식이형태 및 섭취량 — 아름다운요양원 요양기록지(2026) 뒷면 첫 번째 표
 *  · 월~일 7일 · 식사종류 ①~⑦ · 섭취량 1/½이상/½미만/X · 아침·점심·저녁(물 ml) · 간식 · 비고
 *  · 저장: state.careDiet[`${rid}|${date}`] — 빈 값은 남기지 않는다.
 * ──────────────────────────────────────────────────────────── */

/** 식사종류 ①~④ — 2026-12-10 사용자 지시로 ⑤~⑦(물 섭취량)은 없앴다(물은 아침·점심·저녁 줄의 ml 칸에 적는다) */
const KINDS: { key: string; no: string; label: string; tube?: boolean }[] = [
  { key: 'k1', no: '①', label: '일반식' },
  { key: 'k2', no: '②', label: '죽' },
  { key: 'k3', no: '③', label: '경관식', tube: true },
  { key: 'k4', no: '④', label: '보충식' },
]
/** 섭취량 — 1 / ½이상 / ½미만 / X */
const INTAKE: { value: string; label: string }[] = [
  { value: '1', label: '1' },
  { value: '½이상', label: '½이상' },
  { value: '½미만', label: '½미만' },
  { value: 'X', label: 'X' },
]
const MEALS: { key: string; label: string; water: boolean }[] = [
  { key: 'am', label: '아침', water: true },
  { key: 'no', label: '점심', water: true },
  { key: 'ev', label: '저녁', water: true },
  { key: 'sn', label: '간식', water: false },
]

export function CareDietPage() {
  const { state, rid, update, setFlash, printDoc, today } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(rid, editing, gate.cancel)

  const map = state.careDiet ?? {}
  const get = (date: string): CareSheet => map[`${rid}|${date}`] ?? {}
  const cell = (date: string, key: string) => get(date)[key] ?? ''

  const patch = (date: string, fn: (v: CareSheet) => void) =>
    update((s) => {
      if (!s.careDiet) s.careDiet = {}
      const k = `${rid}|${date}`
      const cur: CareSheet = { ...(s.careDiet[k] ?? {}) }
      fn(cur)
      for (const key of Object.keys(cur)) if (!cur[key]) delete cur[key]
      if (Object.keys(cur).length) s.careDiet[k] = cur
      else delete s.careDiet[k]
    })

  const hasWeekData = days.some((d) => Object.keys(get(d)).length > 0)
  const acc = docAction(state, 'care-diet', hasWeekData, resident.staffId)

  /* 조회 모드에서 칸을 그냥 눌러도 수정 모드로 바뀌며 값이 찍힌다 */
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
  const set = (date: string, key: string, v: string) => {
    touch()
    patch(date, (o) => {
      o[key] = v
    })
  }
  const toggleKind = (date: string, key: string) => set(date, key, cell(date, key) ? '' : '✓')

  /* 작성자 — 주 단위 한 명(2-2 표는 비고 옆 작성자 칸이 없어 맨 아래에 둔다) */
  const writerKey = `${rid}|diet|${weekStart}`
  const writerId = state.careWriters[writerKey] ?? resident.staffId ?? state.session?.userId ?? ''
  const writer = state.staff.find((s) => s.id === writerId)
  const filledDays = days.filter((d) => Object.keys(get(d)).length > 0).length

  const sheet = (weekDays: string[], title: string, sub: string) => {
    const sign = findDocSign(state, 'care-diet', `${rid}|${weekStart}`, 'staff')
    const val = (d: string, key: string) => {
      const v = cell(d, key)
      return v === '✓' ? '✓' : v
    }
    return (
      <PrintPage
        title={title}
        sub={sub}
        wide
        approvalNode={<PrintApproval staffSign={sign} />}
        approval="top"
      >
        <table className="w-full border-collapse text-[10px]">
          <tbody>
            <tr>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">수급자명</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.name}</td>
              <th className="w-[56px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">생년월일</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.birth}</td>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">등급</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.grade}</td>
              <th className="w-[72px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">인정번호</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.certNo}</td>
              <th className="w-[40px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">침실</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.room}</td>
            </tr>
          </tbody>
        </table>

        {/* 식사종류 */}
        <div className="mt-1.5 text-[8.5px] font-bold">■ 식이형태 및 섭취량 — 식사종류</div>
        <table className="w-full table-fixed border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[96px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">식사종류</th>
              {weekDays.map((d) => (
                <th key={`k-${d}`} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                  ({DOW[dowIdx(d)]}) {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
            {KINDS.map((k) => (
              <tr key={k.key}>
                <th className="border border-neutral-500 px-1 py-[1px] text-left font-medium">
                  {k.no}
                  {k.label}
                  {k.tube ? ' (ml)' : ''}
                </th>
                {weekDays.map((d) => (
                  <td key={`${k.key}-${d}`} className="num border border-neutral-500 py-[1px] text-center">
                    {val(d, k.key) ? '✓' : ''}
                    {k.tube && cell(d, 'tube') ? (
                      <span className="ml-[2px] text-[7.5px]">
                        {cell(d, 'tube')}
                        <span className="text-[6.5px]">ml</span>
                      </span>
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {/* 아침/점심/저녁/간식 × 요일 — 원본처럼 요일마다 5칸(1·½이상·½미만·X·물) */}
        <table className="mt-1 w-full border-collapse text-[8.5px]">
          <thead>
            <tr>
              <th rowSpan={2} className="w-[44px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                구분
              </th>
              {weekDays.map((d) => (
                <th key={`h-${d}`} colSpan={5} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                  ({DOW[dowIdx(d)]}) {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
            <tr>
              {weekDays.map((d) =>
                ['1', '½이상', '½미만', 'X', '물'].map((h) => (
                  <th key={`h2-${d}-${h}`} className="border border-neutral-500 bg-neutral-50 px-[1px] py-[1px] text-center text-[7.5px] font-bold">
                    {h}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {MEALS.map((m) => (
              <tr key={`r-${m.key}`}>
                <th className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center font-bold">{m.label}</th>
                {weekDays.map((d) =>
                  m.key === 'sn' ? (
                    /* 간식 줄 — 2026-12-10 사용자 지시로 섭취량 버튼을 없애고 간식 종류를 글로 적는다 */
                    <td key={`c-${m.key}-${d}`} colSpan={5} className="border border-neutral-500 px-1 py-[1px] text-[8px]">
                      {cell(d, 'sn.note')}
                    </td>
                  ) : (
                    <Fragment key={`c-${m.key}-${d}`}>
                      {INTAKE.map((i) => (
                        <td key={`c-${m.key}-${d}-${i.value}`} className="h-[15px] border border-neutral-500 text-center text-[8px]">
                          {cell(d, `${m.key}.i`) === i.value ? '●' : ''}
                        </td>
                      ))}
                      <td className="num border border-neutral-500 text-center text-[8px]">{cell(d, `${m.key}.w`) || ''}</td>
                    </Fragment>
                  ),
                )}
              </tr>
            ))}
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center font-bold">비고</th>
              {weekDays.map((d) => (
                <td key={`n-${d}`} colSpan={5} className="border border-neutral-500 px-1 py-[1px] text-[8px]">
                  {cell(d, 'note')}
                </td>
              ))}
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center font-bold">서명</th>
              {weekDays.map((d) => (
                <td key={`sg-${d}`} colSpan={5} className="h-[22px] border border-neutral-500 px-1 py-[1px] text-center">
                  <SignerMarks signers={recordSigners(state, 'care-diet', `${rid}|${d}`)} height={13} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <table className="mt-1 w-full border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">작성자 성명</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{writer?.name ?? ''} {rolesSuffixOf(writer)}</td>
              <th className="w-[52px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">서명</th>
              <td className="h-[24px] border border-neutral-500 px-1 py-[1px]">
                {sign ? <img src={sign.dataUrl} alt="서명" style={{ height: 18 }} /> : <span className="text-[7px] text-neutral-400">표의 날짜별 서명</span>}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1 flex justify-between text-[7.5px] text-neutral-500">
          <span>■ 아름다운요양원 요양기록지(2026) 「식이형태 및 섭취량」 양식 준용(가상 데이터)</span>
          <span>{fmtKo(weekDays[0])} ~ {fmtKo(weekDays[6])}</span>
        </div>
      </PrintPage>
    )
  }

  const doPrint = () =>
    printDoc(
      sheet(
        days,
        '식이형태 및 섭취량',
        `${resident.name} · ${resident.grade} · ${fmtKo(days[0])} ~ ${fmtKo(days[6])} · ${resident.mealForm} / ${resident.dietKind}`,
      ),
    )

  return (
    <>
      <PageHead
        no="2-2"
        title="식이형태 및 섭취량"
        sign={false}
        desc="아름다운요양원 요양기록지(2026) 뒷면 「식이형태 및 섭취량」 표 그대로입니다 — 요일별 식사종류(①~⑦)와 섭취량(1·½이상·½미만·X), 아침·점심·저녁의 물(ml), 간식, 비고를 한 화면에서 찍습니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 기록지 출력
          </Btn>
        }
      />
      {/* 2-1~2-5 전환 버튼 줄 — 2026-12-12 사용자 지시로 모든 화면 위에 같은 자리 */}
      <CareTopTabs current="care-diet" />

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
          <Badge tone="gray">{resident.mealForm}</Badge>
          <Badge tone="blue">{resident.dietKind}</Badge>
          <span className="text-[12.5px] font-semibold text-ink-700">
            기록 <b className="num text-brand-700">{filledDays}</b>/7일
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
          setFlash('식이형태 및 섭취량을 저장했습니다.')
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
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-brand-100 bg-brand-50/40 px-3 py-1.5 text-[12px] font-semibold text-brand-800 sm:px-4">
          <Icon.pen className="h-3 w-3" />
          <span>조회 중에도 칸을 그냥 누르면 수정 모드로 바뀌며 그 값이 찍힙니다. 고른 값을 한 번 더 누르면 지워집니다.</span>
          <span className="text-ink-700">· 물(ml)은 숫자로 적습니다.</span>
        </div>

        {/* 2026-12-12 사용자 지시 — 「식사종류」와 「섭취량·물」의 날짜 구분이 서로 어긋나 보이던 것을
            한 표로 합쳤다. 요일 하나가 다섯 칸(1 · ½이상 · ½미만 · X · 물)을 묶고, 식사종류도 그 다섯 칸을
            그대로 차지하므로 월~일 날짜선이 위아래로 한 줄도 어긋나지 않는다.
            · 「1. 식사종류(식이형태)」 · 「2. 섭취량 · 물(ml)」 두 소제목으로 무엇을 적는 칸인지도 나눈다. */}
        <FormGate editing={editing} hint={false} className="freeze-tbl overflow-x-auto">
          <table className="w-full min-w-[1360px] border-collapse">
            <thead>
              <tr>
                <th className="w-[120px] border-b border-r border-ink-200 bg-white px-2 py-2 text-left text-[12.5px] font-bold text-ink-800">
                  구분
                </th>
                {days.map((d) => (
                  <th
                    key={`dh-${d}`}
                    colSpan={5}
                    className={cn(
                      'border-b border-l-2 border-l-ink-200 px-1 py-1.5 text-center',
                      d === todayISO() ? 'bg-brand-100' : isWeekend(d) ? 'bg-ink-50' : 'bg-white',
                    )}
                  >
                    <div className={cn('text-[12.5px] font-bold', d === todayISO() ? 'text-brand-900' : 'text-ink-700')}>
                      {DOW[dowIdx(d)]}
                    </div>
                    <div className={cn('num text-[11px]', d === todayISO() ? 'text-brand-800' : 'text-ink-600')}>
                      {d.slice(5).replace('-', '.')}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* ── 1. 요일별 식사종류(식이형태) ── */}
              <tr>
                <td
                  colSpan={1 + days.length * 5}
                  className="border-y border-ink-200 bg-ink-100 px-2 py-1 text-left text-[12px] font-extrabold text-ink-900"
                >
                  1. 요일별 식사종류(식이형태) — 그날 먹은 식사에 ✓
                </td>
              </tr>
              {KINDS.map((k) => (
                <tr key={k.key} className="border-b border-ink-100">
                  <th className="border-r border-ink-100 bg-ink-50/60 px-2 py-1 text-left text-[12px] font-semibold text-ink-800">
                    <span className="mr-1 text-ink-600">{k.no}</span>
                    {k.label}
                    {k.tube ? <span className="ml-1 text-[11px] text-ink-600">(ml)</span> : null}
                  </th>
                  {days.map((d) => (
                    <td
                      key={`${k.key}-${d}`}
                      colSpan={5}
                      className={cn('border-l-2 border-l-ink-200 px-2 py-[3px]', d === todayISO() && 'bg-brand-50/60')}
                    >
                      {/* 2026-12-14 사용자 지시 — ③경관식의 ml 입력칸을 체크박스 바로 옆에 붙이고(칸 밖으로
                          밀려나 보이지 않게), 숫자를 적으면 뒤에 단위 ml 가 함께 보이게 한다. */}
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={!!cell(d, k.key)}
                          aria-label={`${d} ${k.label}`}
                          data-pickgrp={`diet-${k.key}-${d}`}
                          data-pickv={cell(d, k.key) ? '' : '✓'}
                          onClick={() => toggleKind(d, k.key)}
                          className={cn(
                            'grid h-[28px] select-none place-items-center rounded-[5px] border-2 text-[14px] font-extrabold leading-none transition active:scale-[.96]',
                            k.tube ? 'w-[32px] shrink-0' : 'min-w-[28px] max-w-[150px] flex-1',
                            cell(d, k.key)
                              ? 'border-brand-700 bg-brand-100 text-brand-900'
                              : 'border-slate-500 bg-white text-ink-700 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
                          )}
                        >
                          {cell(d, k.key) ? '✓' : '□'}
                        </button>
                        {k.tube ? (
                          <span
                            className={cn(
                              'flex h-[28px] w-[72px] shrink-0 items-center rounded-[5px] border',
                              editing
                                ? 'border-ink-300 bg-white focus-within:border-brand-400'
                                : 'border-transparent bg-transparent',
                            )}
                          >
                            <input
                              value={cell(d, 'tube')}
                              readOnly={!editing}
                              onChange={(e) => set(d, 'tube', e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                              inputMode="numeric"
                              aria-label={`${d} 경관식 용량(ml)`}
                              className="num h-full w-full min-w-0 bg-transparent pl-1.5 text-right text-[11.5px] font-semibold text-ink-800 focus:outline-none"
                            />
                            <span
                              className={cn(
                                'pointer-events-none shrink-0 pr-1 text-[10px] font-bold',
                                cell(d, 'tube') ? 'text-ink-600' : 'text-ink-300',
                              )}
                            >
                              ml
                            </span>
                          </span>
                        ) : null}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}

              {/* ── 2. 요일별 섭취량 · 물(ml) ── */}
              <tr>
                <td
                  colSpan={1 + days.length * 5}
                  className="border-y border-ink-200 bg-ink-100 px-2 py-1 text-left text-[12px] font-extrabold text-ink-900"
                >
                  2. 요일별 섭취량 · 물(ml) — 아침·점심·저녁은 섭취량을 고르고 물은 숫자로 적습니다
                </td>
              </tr>
              <tr className="bg-ink-50/70">
                <td className="border-r border-ink-100 px-2 py-1 text-left text-[11px] font-bold text-ink-600">섭취량 · 물</td>
                {days.map((d) => (
                  <Fragment key={`sh-${d}`}>
                    {['1', '½이상', '½미만', 'X', '물(ml)'].map((h, idx) => (
                      <td
                        key={`sh-${d}-${h}`}
                        className={cn(
                          'border-l border-ink-100 px-[1px] py-1 text-center text-[10.5px] font-bold text-ink-600',
                          idx === 0 && 'border-l-2 border-l-ink-200',
                        )}
                      >
                        {h}
                      </td>
                    ))}
                  </Fragment>
                ))}
              </tr>
              {MEALS.map((m) => (
                <tr key={`mr-${m.key}`} className="border-b border-ink-100">
                  <th className="border-r border-ink-100 bg-ink-50/60 px-2 py-1.5 text-left text-[12.5px] font-semibold text-ink-800">
                    {m.label}
                  </th>
                  {days.map((d) =>
                    m.key === 'sn' ? (
                      /* 간식 — 2026-12-10 사용자 지시: 1·½이상·½미만·X 버튼을 없애고 간식 종류를 직접 적는다 */
                      <td
                        key={`mk-${m.key}-${d}`}
                        colSpan={5}
                        className={cn('border-l-2 border-l-ink-200 px-1 py-1', d === todayISO() && 'bg-brand-50/60')}
                      >
                        <input
                          value={cell(d, 'sn.note')}
                          readOnly={!editing}
                          onChange={(e) => set(d, 'sn.note', e.target.value)}
                          placeholder="간식 종류"
                          aria-label={`${d} 간식 종류`}
                          className={cn(sheetInput, 'h-[27px]')}
                        />
                      </td>
                    ) : (
                      <Fragment key={`mk-${m.key}-${d}`}>
                        {INTAKE.map((i, idx) => {
                          const on = cell(d, `${m.key}.i`) === i.value
                          return (
                            <td
                              key={`mi-${m.key}-${d}-${i.value}`}
                              className={cn(
                                'border-l border-ink-100 px-[1px] py-1 text-center',
                                idx === 0 && 'border-l-2 border-l-ink-200',
                                d === todayISO() && 'bg-brand-50/60',
                              )}
                            >
                              <button
                                type="button"
                                role="radio"
                                aria-checked={on}
                                aria-label={`${d} ${m.label} 섭취량 ${i.label}`}
                                data-pickgrp={`diet-${m.key}-${d}`}
                                data-pickv={on ? '' : i.value}
                                onClick={() => set(d, `${m.key}.i`, on ? '' : i.value)}
                                className={cn(
                                  'grid h-[27px] w-full min-w-[30px] select-none place-items-center rounded-[6px] border-2 px-[1px] text-[11.5px] font-bold leading-none transition active:scale-[.96]',
                                  on
                                    ? 'border-brand-700 bg-brand-100 text-brand-900'
                                    : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
                                )}
                              >
                                {i.label}
                              </button>
                            </td>
                          )
                        })}
                        <td
                          className={cn(
                            'border-l border-ink-100 px-[1px] py-1 text-center',
                            d === todayISO() && 'bg-brand-50/60',
                          )}
                        >
                          {m.water ? (
                            <input
                              value={cell(d, `${m.key}.w`) ?? ''}
                              readOnly={!editing}
                              onChange={(e) => set(d, `${m.key}.w`, e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                              inputMode="numeric"
                              placeholder="ml"
                              aria-label={`${d} ${m.label} 물(ml)`}
                              className="num h-[27px] w-full min-w-[42px] rounded-[5px] border border-ink-200 bg-white text-center text-[11.5px] text-ink-800 placeholder:text-ink-400 read-only:border-transparent read-only:bg-transparent focus:border-brand-400 focus:outline-none"
                            />
                          ) : null}
                        </td>
                      </Fragment>
                    ),
                  )}
                </tr>
              ))}
              <tr>
                <th className="border-r border-ink-100 bg-ink-50/60 px-2 py-1.5 text-left text-[12.5px] font-semibold text-ink-800">비고</th>
                {days.map((d) => (
                  <td
                    key={`nt-${d}`}
                    colSpan={5}
                    className={cn('border-l-2 border-l-ink-200 px-1 py-1', d === todayISO() && 'bg-brand-50/60')}
                  >
                    <input
                      value={cell(d, 'note')}
                      readOnly={!editing}
                      onChange={(e) => set(d, 'note', e.target.value)}
                      placeholder="예) 저녁 식사량 감소 — 죽으로 변경"
                      aria-label={`${d} 비고`}
                      className={cn(sheetInput, 'h-[27px]')}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <th className="border-r border-ink-100 bg-ink-50/60 px-2 py-1.5 text-left text-[12.5px] font-semibold text-ink-800">
                  서명
                </th>
                {days.map((d) => (
                  <td
                    key={`dsg-${d}`}
                    colSpan={5}
                    className={cn('border-l-2 border-l-ink-200 px-1 py-1.5 text-center align-middle', d === todayISO() && 'bg-brand-50/60')}
                  >
                    <RecordSign
                      screen="care-diet"
                      docKey="care-diet"
                      docNo="2-2"
                      docTitle="식이형태 및 섭취량"
                      scope={`${rid}|${d}`}
                      date={d}
                      snapshot={`식이형태 및 섭취량 · ${resident.name} · ${d.replace(/-/g, '.')}`}
                      compact
                      multiple
                      label="서명"
                    />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </FormGate>

        {/* 모바일 — 날짜별 서명 카드(표를 옆으로 밀지 않아도 그날 서명을 바로 남긴다) */}
        <div className="grid gap-2 border-t border-ink-100 p-2 md:hidden">
          {days.map((d) => {
            const n = Object.keys(get(d)).length
            return (
              <div key={`mds-${d}`} className="flex items-center justify-between gap-2 rounded-xl border border-ink-200 bg-white px-2.5 py-2">
                <span className="min-w-0">
                  <b className="num block text-[13.5px] text-ink-800">{DOW[dowIdx(d)]} {d.slice(5).replace('-', '.')}</b>
                  <span className="text-[11px] text-ink-600">{n ? `기록 ${n}칸` : '미기록'}</span>
                </span>
                <RecordSign
                  screen="care-diet"
                  docKey="care-diet"
                  docNo="2-2"
                  docTitle="식이형태 및 섭취량"
                  scope={`${rid}|${d}`}
                  date={d}
                  snapshot={`식이형태 및 섭취량 · ${resident.name} · ${d.replace(/-/g, '.')}`}
                  compact
                  multiple
                  label="서명"
                />
              </div>
            )
          })}
        </div>

        {/* 2026-12-10 사용자 지시 — 표의 날짜별 「서명」 칸이 이미 있는데 맨 아래 작성자 성명·서명을
            또 두면 같은 서명을 두 번 적는 셈이라 하단 작성자 줄은 없앴다(표 안 서명만 남긴다). */}
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('식이형태 및 섭취량을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={`${resident.name} · ${days[0].replace(/-/g, '.')}~${days[6].replace(/-/g, '.')}`}
      />
    </>
  )
}
