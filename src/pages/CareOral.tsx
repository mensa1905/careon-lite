import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { CareTopTabs } from '../components/CareTopTabs'
import { Badge, Btn, Card, Icon, Sel } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction, hasRole, rolesSuffixOf, rolesTextOf } from '../lib/permissions'
import { addDays, DOW, dowIdx, fmtKo, isWeekend, startOfWeek, todayISO, weekDates } from '../lib/date'
import { PrintPage } from '../components/PrintDocs'
import { findDocSign, PrintApproval } from '../components/DocSign'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'
import { sheetInput } from '../components/CareCells'
import type { CareSheet } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 2-3 구강관리 — 요양기록지(2026) 뒷면 두 번째 표
 *  · 월~일 · 관리방법 4가지(복수 선택) · 제공회수(회) · 비고
 *  · 저장: state.careOral[`${rid}|${date}`]
 * ──────────────────────────────────────────────────────────── */

const METHODS: { key: string; label: string }[] = [
  { key: 'm1', label: '양치' },
  { key: 'm2', label: '가글' },
  { key: 'm3', label: '거즈/구강면봉' },
  { key: 'm4', label: '틀니세척/관리' },
]

export function CareOralPage() {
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

  const map = state.careOral ?? {}
  const get = (date: string): CareSheet => map[`${rid}|${date}`] ?? {}
  const cell = (date: string, key: string) => get(date)[key] ?? ''

  const patch = (date: string, fn: (v: CareSheet) => void) =>
    update((s) => {
      if (!s.careOral) s.careOral = {}
      const k = `${rid}|${date}`
      const cur: CareSheet = { ...(s.careOral[k] ?? {}) }
      fn(cur)
      for (const key of Object.keys(cur)) if (!cur[key]) delete cur[key]
      if (Object.keys(cur).length) s.careOral[k] = cur
      else delete s.careOral[k]
    })

  const hasWeekData = days.some((d) => Object.keys(get(d)).length > 0)
  const acc = docAction(state, 'care-oral', hasWeekData, resident.staffId)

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
  const toggle = (date: string, key: string) => set(date, key, cell(date, key) ? '' : '✓')
  const step = (date: string, delta: number) => {
    touch()
    patch(date, (o) => {
      const n = Math.max(0, (Number(o.count ?? 0) || 0) + delta)
      o.count = n ? String(n) : ''
    })
  }

  const writerKey = `${rid}|oral|${weekStart}`
  const writerId = state.careWriters[writerKey] ?? resident.staffId ?? state.session?.userId ?? ''
  const writer = state.staff.find((s) => s.id === writerId)
  const setWriter = (id: string) =>
    update((s) => {
      s.careWriters[writerKey] = id
    })
  const staffOpts = state.staff.filter((s) => !s.locked).map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))

  /* 하루 평균 제공회수 — 원본 표의 「회」 칸 요약 */
  const totalCount = days.reduce((n, d) => n + (Number(cell(d, 'count')) || 0), 0)
  const filledDays = days.filter((d) => Object.keys(get(d)).length > 0).length

  const doPrint = () => {
    const sign = findDocSign(state, 'care-oral', `${rid}|${weekStart}`, 'staff')
    printDoc(
      <PrintPage
        title="구강관리"
        sub={`${resident.name} · ${resident.grade} · ${fmtKo(days[0])} ~ ${fmtKo(days[6])} · ${resident.teeth}`}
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
              <th className="w-[72px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">구강상태</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.teeth}</td>
            </tr>
          </tbody>
        </table>
        <table className="mt-1 w-full border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[48px] border border-neutral-500 bg-neutral-100 px-1 py-1 text-center text-[10px] font-bold leading-snug">
                구
                <br />강
                <br />관
                <br />리
              </th>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">구분</th>
              {days.map((d) => (
                <th key={`h-${d}`} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                  ({DOW[dowIdx(d)]}) {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
            <tr>
              <th rowSpan={2} className="border border-neutral-500 px-1 py-[2px] text-left font-medium">관리방법</th>
              <th className="border border-neutral-500 bg-neutral-50 px-1 py-[1px] text-left font-medium">양치 / 가글</th>
              {days.map((d) => (
                <td key={`a-${d}`} className="border border-neutral-500 py-[2px] text-center text-[8px]">
                  {[cell(d, 'm1') ? '☑양치' : '□양치', cell(d, 'm2') ? '☑가글' : '□가글'].join('\u00A0\u00A0')}
                </td>
              ))}
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-50 px-1 py-[1px] text-left font-medium">거즈 / 틀니</th>
              {days.map((d) => (
                <td key={`b-${d}`} className="border border-neutral-500 py-[2px] text-center text-[8px]">
                  {[cell(d, 'm3') ? '☑거즈' : '□거즈', cell(d, 'm4') ? '☑틀니' : '□틀니'].join('\u00A0\u00A0')}
                </td>
              ))}
            </tr>
            <tr>
              <th colSpan={2} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">제공회수</th>
              {days.map((d) => (
                <td key={`c-${d}`} className="num border border-neutral-500 py-[2px] text-center text-[8.5px]">
                  {cell(d, 'count') ? `${cell(d, 'count')} 회` : ''}
                </td>
              ))}
            </tr>
            <tr>
              <th colSpan={2} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">비고</th>
              {days.map((d) => (
                <td key={`n-${d}`} className="h-[16px] border border-neutral-500 px-1 py-[1px] text-[8px]">
                  {cell(d, 'note')}
                </td>
              ))}
            </tr>
            <tr>
              <th colSpan={2} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">서명</th>
              {days.map((d) => (
                <td key={`sg-${d}`} className="h-[22px] border border-neutral-500 px-1 py-[1px] text-center">
                  <SignerMarks signers={recordSigners(state, 'care-oral', `${rid}|${d}`)} height={13} />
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
          <span>■ 아름다운요양원 요양기록지(2026) 「구강관리」 양식 준용(가상 데이터)</span>
          <span>{fmtKo(days[0])} ~ {fmtKo(days[6])}</span>
        </div>
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="2-3"
        title="구강관리"
        sign={false}
        desc="요양기록지(2026) 뒷면 「구강관리」 표 그대로입니다 — 요일별 관리방법(양치·가글·거즈/구강면봉·틀니세척/관리)을 여러 개 찍고, 제공회수와 비고를 적습니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 기록지 출력
          </Btn>
        }
      />
      {/* 2-1~2-5 전환 버튼 줄 — 2026-12-12 사용자 지시로 모든 화면 위에 같은 자리 */}
      <CareTopTabs current="care-oral" />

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
          <Badge tone="gray">{resident.teeth}</Badge>
          <span className="text-[12.5px] font-semibold text-ink-700">
            기록 <b className="num text-brand-700">{filledDays}</b>/7일 · 제공 <b className="num text-ink-800">{totalCount}</b>회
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
          setFlash('구강관리 기록을 저장했습니다.')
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
          <span>조회 중에도 칸을 그냥 누르면 수정 모드로 바뀌며 그 값이 찍힙니다. 관리방법은 여러 개를 함께 찍을 수 있습니다.</span>
        </div>

        <FormGate editing={editing} hint={false} className="freeze-tbl overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr>
                <th className="w-[116px] border-b border-r border-ink-200 bg-white px-2 py-2 text-left text-[12.5px] font-bold text-ink-800">
                  요일
                </th>
                {days.map((d) => (
                  <th
                    key={`oh-${d}`}
                    className={cn(
                      'border-b border-l border-ink-100 px-1 py-1.5 text-center',
                      d === todayISO() ? 'bg-brand-100' : isWeekend(d) ? 'bg-ink-50' : 'bg-white',
                    )}
                  >
                    <div className={cn('text-[12.5px] font-bold', d === todayISO() ? 'text-brand-900' : 'text-ink-700')}>{DOW[dowIdx(d)]}</div>
                    <div className={cn('num text-[11px]', d === todayISO() ? 'text-brand-800' : 'text-ink-600')}>{d.slice(5).replace('-', '.')}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-ink-100">
                <th className="border-r border-ink-100 bg-ink-50/60 px-2 py-1.5 text-left text-[12.5px] font-semibold text-ink-800">
                  관리방법
                  <div className="text-[10.5px] font-normal text-ink-600">복수 선택</div>
                </th>
                {days.map((d) => (
                  <td key={`om-${d}`} className={cn('border-l border-ink-100 px-1 py-1.5', d === todayISO() && 'bg-brand-50/60')}>
                    <div className="grid gap-[3px]">
                      {METHODS.map((m) => {
                        const on = !!cell(d, m.key)
                        return (
                          <button
                            key={m.key}
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            aria-label={`${d} ${m.label}`}
                            data-pickgrp={`oral-${m.key}-${d}`}
                            data-pickv={on ? '' : '✓'}
                            onClick={() => toggle(d, m.key)}
                            className={cn(
                              'inline-flex h-[27px] select-none items-center justify-center gap-[2px] rounded-[6px] border-2 px-1 text-[11px] font-bold leading-none transition active:scale-[.96]',
                              on
                                ? 'border-brand-700 bg-brand-100 text-brand-900'
                                : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50 hover:text-brand-800',
                            )}
                          >
                            <span className={cn('text-[12.5px] leading-none', on ? 'text-brand-700' : 'text-ink-700')}>{on ? '☑' : '□'}</span>
                            <span className="truncate">{m.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </td>
                ))}
              </tr>
              <tr className="border-b border-ink-100">
                <th className="border-r border-ink-100 bg-ink-50/60 px-2 py-1.5 text-left text-[12.5px] font-semibold text-ink-800">
                  제공회수
                  <div className="text-[10.5px] font-normal text-ink-600">회</div>
                </th>
                {days.map((d) => (
                  <td key={`oc-${d}`} className={cn('border-l border-ink-100 px-1 py-1.5', d === todayISO() && 'bg-brand-50/60')}>
                    <div className="flex items-center justify-center gap-[2px]">
                      <button
                        type="button"
                        aria-label={`${d} 제공회수 줄이기`}
                        onClick={() => step(d, -1)}
                        className="grid h-[27px] w-[22px] shrink-0 place-items-center rounded-[5px] border-2 border-slate-500 bg-white text-[13px] font-bold leading-none text-ink-900 transition hover:border-brand-600 hover:bg-brand-50/60"
                      >
                        −
                      </button>
                      <input
                        value={cell(d, 'count')}
                        readOnly={!editing}
                        onChange={(e) => set(d, 'count', e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                        inputMode="numeric"
                        placeholder="0"
                        aria-label={`${d} 제공회수`}
                        className="num h-[27px] w-[34px] rounded-[5px] border border-ink-200 bg-white text-center text-[12.5px] font-bold text-ink-800 placeholder:text-ink-400 read-only:border-transparent read-only:bg-transparent focus:border-brand-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`${d} 제공회수 늘리기`}
                        onClick={() => step(d, 1)}
                        className="grid h-[27px] w-[22px] shrink-0 place-items-center rounded-[5px] border-2 border-slate-500 bg-white text-[13px] font-bold leading-none text-ink-900 transition hover:border-brand-600 hover:bg-brand-50/60"
                      >
                        +
                      </button>
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <th className="border-r border-ink-100 bg-ink-50/60 px-2 py-1.5 text-left text-[12.5px] font-semibold text-ink-800">비고</th>
                {days.map((d) => (
                  <td key={`on-${d}`} className={cn('border-l border-ink-100 px-1 py-1.5', d === todayISO() && 'bg-brand-50/60')}>
                    <input
                      value={cell(d, 'note')}
                      readOnly={!editing}
                      onChange={(e) => set(d, 'note', e.target.value)}
                      placeholder="예) 틀니 세척 후 보관"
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
                  <td key={`osg-${d}`} className={cn('border-l border-ink-100 px-1 py-1.5 text-center align-middle', d === todayISO() && 'bg-brand-50/60')}>
                    <RecordSign
                      screen="care-oral"
                      docKey="care-oral"
                      docNo="2-3"
                      docTitle="구강관리"
                      scope={`${rid}|${d}`}
                      date={d}
                      snapshot={`구강관리 · ${resident.name} · ${d.replace(/-/g, '.')}`}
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

        {/* 모바일 — 날짜별 서명 카드 */}
        <div className="grid gap-2 border-t border-ink-100 p-2 md:hidden">
          {days.map((d) => {
            const n = Object.keys(get(d)).length
            return (
              <div key={`mos-${d}`} className="flex items-center justify-between gap-2 rounded-xl border border-ink-200 bg-white px-2.5 py-2">
                <span className="min-w-0">
                  <b className="num block text-[13.5px] text-ink-800">{DOW[dowIdx(d)]} {d.slice(5).replace('-', '.')}</b>
                  <span className="text-[11px] text-ink-600">{n ? `기록 ${n}칸 · ${cell(d, 'count') || 0}회` : '미기록'}</span>
                </span>
                <RecordSign
                  screen="care-oral"
                  docKey="care-oral"
                  docNo="2-3"
                  docTitle="구강관리"
                  scope={`${rid}|${d}`}
                  date={d}
                  snapshot={`구강관리 · ${resident.name} · ${d.replace(/-/g, '.')}`}
                  compact
                  multiple
                  label="서명"
                />
              </div>
            )
          })}
        </div>

        {/* 2026-12-10 사용자 지시 — 표의 날짜별 「서명」 칸이 이미 있어 맨 아래 작성자 성명·서명 줄은 없앴다. */}
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('구강관리 기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={`${resident.name} · ${days[0].replace(/-/g, '.')}~${days[6].replace(/-/g, '.')}`}
      />
    </>
  )
}
