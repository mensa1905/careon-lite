import { Fragment, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { CareTopTabs } from '../components/CareTopTabs'
import { Badge, Btn, Card, CardHead, Icon, Modal } from '../components/ui'
import { InlinePick } from '../components/InlinePick'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction } from '../lib/permissions'
import { addDays, DOW, dowIdx, fmtKo, startOfWeek, todayISO, weekDates } from '../lib/date'
import { PrintPage } from '../components/PrintDocs'
import { findDocSign, PrintApproval } from '../components/DocSign'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'
import { cn } from '../lib/cn'
import type { CareDay } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 2-5 목욕기록 — 요양기록지(2026) 뒷면 네 번째 표(목욕제공기록)
 *  · 날짜(요일) | 상태관찰(목욕 전·후 : 혈압·체온·얼굴·입술·손톱색깔·피부손상·인지상태)
 *    | 특이사항(목욕 불가 사유) | 제공자 서명
 *  · 2-1 주간 표의 「목욕」 칸과 같은 저장값(state.care `marks.bath`)을 써서
 *    날짜·제공 여부가 어느 쪽에서 바꿔도 함께 맞춰진다.
 * ──────────────────────────────────────────────────────────── */

type BathPhase = 'pre' | 'post'
const BATH_PHASES: { key: BathPhase; label: string }[] = [
  { key: 'pre', label: '목욕 전' },
  { key: 'post', label: '목욕 후' },
]
const BATH_OBS: { key: string; label: string; kind: 'text' | 'pick'; placeholder?: string; opts?: string[] }[] = [
  { key: 'Bp', label: '혈압', kind: 'text', placeholder: '120/80' },
  { key: 'Temp', label: '체온(℃)', kind: 'text', placeholder: '36.5' },
  /* 2026-12-10 사용자 지시 — 「정상」과 「양호」는 같은 뜻이라 양호 하나만 남긴다 */
  { key: 'Face', label: '얼굴', kind: 'pick', opts: ['양호', '창백', '홍조'] },
  { key: 'Lip', label: '입술', kind: 'pick', opts: ['양호', '청색증', '건조'] },
  { key: 'Nail', label: '손톱색깔', kind: 'pick', opts: ['양호', '청색증'] },
  { key: 'Skin', label: '피부손상', kind: 'pick', opts: ['없음', '발적', '찰과상'] },
  { key: 'Mind', label: '인지상태', kind: 'pick', opts: ['양호', '명료', '혼돈'] },
]
const bathKey = (phase: BathPhase, key: string) => `bath${phase === 'pre' ? 'Pre' : 'Post'}${key}`
const BATH_OBS_KEYS = BATH_PHASES.flatMap((p) => BATH_OBS.map((o) => bathKey(p.key, o.key)))
const bathHasDetail = (day: CareDay) => [...BATH_OBS_KEYS, 'bathNote'].some((k) => (day.texts[k] ?? '').trim() !== '')
const EMPTY: CareDay = { marks: {}, texts: {}, notes: {} }

export function CareBathPage() {
  const { state, rid, update, setFlash, printDoc, go } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const gate = useEditGate()
  const editing = gate.editing
  /* 2026-12-12 사용자 지시 — 기록이 남아 있는 날은 목욕 「제공」 표시를 해제하지 않는다(팝업으로 알림) */
  const [blockDate, setBlockDate] = useState('')
  useResetEditOn(rid, editing, gate.cancel)

  const getDay = (date: string): CareDay => state.care[`${rid}|${date}`] ?? EMPTY
  /** 이번 주에 목욕 기록이 있는가 (주간 표의 목욕 칸 포함) */
  const hasWeekData = days.some((d) => {
    const x = getDay(d)
    return !!(x.marks.bath ?? '') || bathHasDetail(x)
  })
  const acc = docAction(state, 'care-bath', hasWeekData, resident.staffId)

  const patch = (date: string, fn: (d: CareDay) => void) =>
    update((s) => {
      const k = `${rid}|${date}`
      const cur = s.care[k] ?? { marks: {}, texts: {}, notes: {} }
      const next: CareDay = { marks: { ...cur.marks }, texts: { ...cur.texts }, notes: { ...cur.notes }, links: { ...(cur.links ?? {}) } }
      fn(next)
      s.care[k] = next
    })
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
  const pickBath = (date: string, v: string) => {
    /* 그 날 2-5에 실제로 적힌 것(상태관찰·특이사항·서명)이 있으면 제공 표시를 해제하지 않는다. */
    if (v === '' && (bathHasDetail(getDay(date)) || recordSigners(state, 'care-bath', `${rid}|${date}`).length > 0)) {
      setBlockDate(date)
      return
    }
    touch()
    patch(date, (x) => {
      x.marks.bath = v
    })
  }
  const setText = (date: string, key: string, v: string) => {
    touch()
    patch(date, (x) => {
      x.texts[key] = v
    })
  }

  /** 기록에 잡히는 날 — 2-1 「목욕」 칸에 ✓/●을 찍은 날 + 기본 목욕 요일 + 이미 적힌 날 */
  const bathDates = days.filter((d) => {
    const m = getDay(d).marks.bath ?? ''
    return m === '✓' || m === '●' || DOW[dowIdx(d)] === resident.bathDay || bathHasDetail(getDay(d))
  })
  const otherDays = days.filter((d) => !bathDates.includes(d))
  const doneCount = days.filter((d) => (getDay(d).marks.bath ?? '') === '✓').length
  const signedCount = bathDates.filter((d) => recordSigners(state, 'care-bath', `${rid}|${d}`).length > 0).length

  const doPrint = () => {
    const rows = bathDates.length ? bathDates : ['']
    printDoc(
      <PrintPage
        title="목욕 제공 기록"
        sub={`${resident.name} · ${resident.grade} · ${fmtKo(days[0])} ~ ${fmtKo(days[6])}`}
        wide
        approvalNode={<PrintApproval staffSign={findDocSign(state, 'care-bath', `${rid}|${weekStart}`, 'staff')} />}
        approval="top"
      >
        <table className="w-full border-collapse text-[8px]">
          <tbody>
            <tr>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">수급자명</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.name}</td>
              <th className="w-[56px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">생년월일</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.birth}</td>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">등급</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.grade}</td>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">목욕 요일</th>
              <td className="border border-neutral-500 px-1 py-[3px]">{resident.bathDay}</td>
            </tr>
          </tbody>
        </table>
        <table className="mt-1 w-full border-collapse text-[8px]">
          <thead>
            <tr>
              <th rowSpan={2} className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                날짜(요일)
              </th>
              <th colSpan={8} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                상태관찰
              </th>
              <th rowSpan={2} className="w-[76px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                제공자 서명
              </th>
            </tr>
            <tr>
              <th className="w-[34px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center text-[7px] font-bold">구분</th>
              {BATH_OBS.map((o) => (
                <th key={`ph-${o.key}`} className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center text-[7px] font-bold">
                  {o.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const day = d ? getDay(d) : EMPTY
              const sigs = d ? recordSigners(state, 'care-bath', `${rid}|${d}`) : []
              return (
                <Fragment key={`pb-${d || 'blank'}`}>
                  <tr>
                    <td rowSpan={3} className="border border-neutral-500 px-1 py-[2px] text-center align-middle leading-tight">
                      {d ? (
                        <>
                          <div className="num font-bold">
                            {Number(d.slice(5, 7))}.{d.slice(8)} ({DOW[dowIdx(d)]})
                          </div>
                          <div className="text-[7px] text-neutral-600">
                            {day.marks.bath === '✓' ? '☑ 제공' : ''}
                          </div>
                        </>
                      ) : (
                        <span className="text-neutral-400">　</span>
                      )}
                    </td>
                    <th className="h-[16px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center text-[7px] font-medium">목욕 전</th>
                    {BATH_OBS.map((o) => (
                      <td key={`pre-${o.key}`} className="num h-[16px] border border-neutral-500 px-1 py-[1px] text-center">
                        {day.texts[bathKey('pre', o.key)] ?? ''}
                      </td>
                    ))}
                    <td rowSpan={3} className="border border-neutral-500 px-1 py-[1px] text-center align-middle">
                      {sigs.length ? (
                        <>
                          <SignerMarks signers={sigs} height={15} />
                          <div className="text-[6.5px] leading-tight text-neutral-600">
                            {sigs.map((s) => s.signedAt.slice(5, 10).replace('-', '.')).join(' · ')}
                          </div>
                        </>
                      ) : (
                        <span className="text-[7px] text-neutral-400">서명</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th className="h-[16px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center text-[7px] font-medium">목욕 후</th>
                    {BATH_OBS.map((o) => (
                      <td key={`post-${o.key}`} className="num h-[16px] border border-neutral-500 px-1 py-[1px] text-center">
                        {day.texts[bathKey('post', o.key)] ?? ''}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center text-[6.5px] font-medium leading-tight">
                      특이사항
                      <br />
                      (목욕 불가 사유)
                    </th>
                    <td colSpan={7} className="h-[16px] border border-neutral-500 px-1 py-[1px] align-top">
                      {day.texts.bathNote ?? ''}
                    </td>
                  </tr>
                </Fragment>
              )
            })}
          </tbody>
        </table>
        <div className="mt-1 flex justify-between text-[7px] text-neutral-500">
          <span>■ 아름다운요양원 요양기록지(2026) 「목욕 제공 기록」 양식 준용(가상 데이터)</span>
          <span>{fmtKo(days[0])} ~ {fmtKo(days[6])}</span>
        </div>
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="2-5"
        title="목욕기록"
        sign={false}
        desc="요양기록지(2026) 뒷면 「목욕 제공 기록」 그대로입니다 — 날짜 · 상태관찰(목욕 전·후 혈압·체온·얼굴·입술·손톱색깔·피부손상·인지상태) · 특이사항(목욕 불가 사유) · 제공자 서명. 2-1 주간 표의 「목욕」 칸과 같은 기록입니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 기록지 출력
          </Btn>
        }
      />
      {/* 2-1~2-5 전환 버튼 줄 — 2026-12-12 사용자 지시로 모든 화면 위에 같은 자리 */}
      <CareTopTabs current="care-bath" />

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
          <Badge tone={doneCount ? 'brand' : 'gray'}>제공 {doneCount}일</Badge>
          <Badge tone={signedCount ? 'blue' : 'gray'}>
            서명 {signedCount}/{bathDates.length}
          </Badge>
          <span className="text-[12.5px] font-semibold text-ink-700">목욕 요일 {resident.bathDay}</span>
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
          setFlash('목욕 기록을 저장했습니다.')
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

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-brand-100 bg-brand-50/40 px-3 py-1.5 text-[12px] font-semibold text-brand-800 sm:px-4">
          <Icon.pen className="h-3 w-3" />
          <span>
            날짜·제공 여부는 2-1 주간 표의 「목욕」 칸과 같은 값입니다 — 한쪽에서 바꾸면 다른 쪽도 즉시 같아집니다.
          </span>
          <button
            type="button"
            onClick={() => go('care')}
            className="ml-auto rounded-md border border-brand-300 bg-white px-2 py-[2px] text-[11.5px] font-bold text-brand-700 hover:bg-brand-50"
          >
            2-1 주간 표에서 보기 →
          </button>
        </div>

        {bathDates.length ? (
          <FormGate editing={editing} hint={false}>
            {/* PC·태블릿 — 원본과 같은 표 */}
            <div className="freeze-tbl hidden overflow-x-auto md:block">
              {/* 2026-12-17 사용자 지시 — 표를 고정 폭으로 바꿔 8개 상태관찰 칸이 똑같은 너비를 갖게 하고,
               *  칸 안 체크 버튼(양호·창백·홍조 …)은 .bath-grid 두 열 그리드로 반듯하게 내려오게 했다. */}
              <table className="w-full min-w-[1010px] table-fixed border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-ink-50 text-ink-700">
                    <th rowSpan={2} className="w-[94px] border border-ink-200 px-1 py-1 text-center font-bold">
                      날짜(요일)
                    </th>
                    <th colSpan={8} className="border border-ink-200 px-2 py-1 text-center font-bold">
                      상태관찰
                    </th>
                    <th rowSpan={2} className="w-[104px] border border-ink-200 px-1 py-1 text-center font-bold">
                      제공자 서명
                    </th>
                  </tr>
                  <tr className="bg-ink-50 text-ink-700">
                    <th className="w-[48px] border border-ink-200 px-1 py-1 text-center font-bold">구분</th>
                    {BATH_OBS.map((o) => (
                      <th key={`bath-h-${o.key}`} className="border border-ink-200 px-1 py-1 text-center font-bold">
                        {o.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bathDates.map((d) => {
                    const day = getDay(d)
                    const planned = DOW[dowIdx(d)] === resident.bathDay
                    return (
                      <Fragment key={`bath-${d}`}>
                        <tr className={cn(d === todayISO() ? 'bg-brand-50/80' : planned && 'bg-brand-50/40')}>
                          <td rowSpan={3} className={cn('border border-ink-200 px-2 py-1.5 text-center align-middle', d === todayISO() && 'bg-brand-100')}>
                            <div className="num font-bold text-ink-800">
                              {Number(d.slice(5, 7))}.{d.slice(8)} ({DOW[dowIdx(d)]})
                            </div>
                            {planned ? (
                              <span className="mt-0.5 inline-block rounded bg-brand-100 px-1 text-[10.5px] font-bold text-brand-700">목욕일</span>
                            ) : null}
                            <div className="mt-1 flex justify-center">
                              <InlinePick
                                ariaLabel={`${d} 목욕 여부`}
                                options={[{ value: '✓', label: '✓ 제공' }]}
                                value={day.marks.bath ?? ''}
                                onPick={(v) => pickBath(d, v)}
                              />
                            </div>
                          </td>
                          <th className="border border-ink-200 bg-ink-50/60 px-1 py-1 text-center font-semibold text-ink-800">목욕 전</th>
                          {BATH_OBS.map((o) => (
                            <td key={`pre-${d}-${o.key}`} className="border border-ink-200 px-1 py-1 align-middle">
                              <BathObsCell
                                phase="pre"
                                obs={o}
                                day={day}
                                editing={editing}
                                onType={(v) => setText(d, bathKey('pre', o.key), v)}
                                onPick={(v) => setText(d, bathKey('pre', o.key), v)}
                              />
                            </td>
                          ))}
                          <td rowSpan={3} className="border border-ink-200 px-1 py-1 text-center align-middle">
                            <RecordSign
                              screen="care-bath"
                              docKey="care-bath"
                              docNo="2-5"
                              docTitle="목욕 제공 기록"
                              scope={`${rid}|${d}`}
                              date={d}
                              snapshot={`목욕 제공 기록 · ${resident.name} · ${d.replace(/-/g, '.')}`}
                              compact
                              multiple
                              label="서명"
                            />
                          </td>
                        </tr>
                        <tr className={cn(d === todayISO() ? 'bg-brand-50/80' : planned && 'bg-brand-50/40')}>
                          <th className="border border-ink-200 bg-ink-50/60 px-1 py-1 text-center font-semibold text-ink-800">목욕 후</th>
                          {BATH_OBS.map((o) => (
                            <td key={`post-${d}-${o.key}`} className="border border-ink-200 px-1 py-1 align-middle">
                              <BathObsCell
                                phase="post"
                                obs={o}
                                day={day}
                                editing={editing}
                                onType={(v) => setText(d, bathKey('post', o.key), v)}
                                onPick={(v) => setText(d, bathKey('post', o.key), v)}
                              />
                            </td>
                          ))}
                        </tr>
                        <tr className={cn(d === todayISO() ? 'bg-brand-50/80' : planned && 'bg-brand-50/40')}>
                          <th className="border border-ink-200 bg-ink-50/60 px-1 py-1 text-center text-[11.5px] font-semibold leading-tight text-ink-800">
                            특이사항
                            <br />
                            (목욕 불가 사유)
                          </th>
                          <td colSpan={7} className="border border-ink-200 px-1.5 py-1 align-middle">
                            <input
                              value={day.texts.bathNote ?? ''}
                              readOnly={!editing}
                              onChange={(e) => setText(d, 'bathNote', e.target.value)}
                              placeholder="예) 목욕 중 어지럼 호소 — 30분 휴식 후 안정 / 목욕 거부"
                              aria-label={`${d} 목욕 특이사항 (목욕 불가 사유)`}
                              className="h-[30px] w-full rounded-[6px] border border-ink-200 bg-white px-2 text-[12px] text-ink-800 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none"
                            />
                          </td>
                        </tr>
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* 모바일 — 날짜별 카드 */}
            <div className="grid gap-2 p-2 md:hidden">
              {bathDates.map((d) => {
                const day = getDay(d)
                const planned = DOW[dowIdx(d)] === resident.bathDay
                return (
                  <div key={`bath-m-${d}`} className={cn('rounded-xl border p-2.5', d === todayISO() ? 'border-brand-300 bg-brand-50/80' : planned ? 'border-brand-200 bg-brand-50/30' : 'border-ink-200 bg-white')}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <b className="num text-[13px] text-ink-800">
                        {Number(d.slice(5, 7))}.{d.slice(8)} ({DOW[dowIdx(d)]})
                      </b>
                      {planned ? <span className="rounded bg-brand-100 px-1 text-[10.5px] font-bold text-brand-700">목욕일</span> : null}
                      <span className="ml-auto">
                        <InlinePick
                          ariaLabel={`${d} 목욕 여부`}
                          options={[{ value: '✓', label: '✓ 제공' }]}
                          value={day.marks.bath ?? ''}
                          onPick={(v) => pickBath(d, v)}
                        />
                      </span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {BATH_PHASES.map((ph) => (
                        <div key={`${d}-${ph.key}`} className="rounded-lg bg-ink-50/70 p-1.5">
                          <div className="text-[11.5px] font-bold text-ink-800">{ph.label}</div>
                          <div className="mt-1 grid grid-cols-2 gap-x-1.5 gap-y-1">
                            {BATH_OBS.map((o) => (
                              <div key={`${ph.key}-${o.key}`} className={cn('min-w-0', o.kind === 'pick' && 'col-span-2')}>
                                <div className="mb-[2px] text-[10.5px] font-semibold text-ink-600">{o.label}</div>
                                <BathObsCell
                                  phase={ph.key}
                                  obs={o}
                                  day={day}
                                  editing={editing}
                                  onType={(v) => setText(d, bathKey(ph.key, o.key), v)}
                                  onPick={(v) => setText(d, bathKey(ph.key, o.key), v)}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-1.5">
                      <div className="mb-[2px] text-[10.5px] font-semibold text-ink-600">특이사항 (목욕 불가 사유)</div>
                      <input
                        value={day.texts.bathNote ?? ''}
                        readOnly={!editing}
                        onChange={(e) => setText(d, 'bathNote', e.target.value)}
                        placeholder="예) 목욕 중 어지럼 호소 — 30분 휴식 후 안정"
                        aria-label={`${d} 목욕 특이사항 (목욕 불가 사유)`}
                        className="h-[32px] w-full rounded-[6px] border border-ink-200 bg-white px-2 text-[12.5px] text-ink-800 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none"
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-ink-200 bg-white px-2 py-1.5">
                      <span className="text-[11.5px] font-bold text-ink-800">제공자 서명</span>
                      <RecordSign
                        screen="care-bath"
                        docKey="care-bath"
                        docNo="2-5"
                        docTitle="목욕 제공 기록"
                        scope={`${rid}|${d}`}
                        date={d}
                        snapshot={`목욕 제공 기록 · ${resident.name} · ${d.replace(/-/g, '.')}`}
                        compact
                        multiple
                        label="서명"
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </FormGate>
        ) : (
          <div className="px-4 py-8 text-center text-[13px] text-ink-600">
            이번 주에 목욕 기록이 없습니다 — 2-1 주간 표의 「목욕」 칸에서 제공한 날을 찍으면 이 표에 그 날이 나옵니다.
          </div>
        )}

        {/* 2026-12-10 사용자 지시 — 「다른 날 목욕 기록」 줄은 없앴다(목욕 기록은 2-1 주간 표의 목욕 칸으로 정한다). */}

        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · 상태관찰은 목욕 전·후로 나누어 혈압·체온은 직접 적고, 얼굴·입술·손톱색깔·피부손상·인지상태는 눌러서 고릅니다.
          <br />· 제공자 서명은 5-1에 등록한 서명으로 한 번에 날인되고(미등록 시 휴대폰 서명·PC QR), 10-12 전자서명 관리에 기록됩니다.
        </div>
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('목욕 기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={`${resident.name} · ${days[0].replace(/-/g, '.')}~${days[6].replace(/-/g, '.')}`}
      />

      {/* 기록이 남아 있는 날의 제공 표시를 해제하려 할 때 — 2-1과 같은 규칙 */}
      <Modal
        open={!!blockDate}
        onClose={() => setBlockDate('')}
        size="sm"
        title="목욕기록이 있습니다"
        sub={blockDate ? `${resident.name} · ${fmtKo(blockDate)}` : undefined}
        footer={<Btn variant="primary" onClick={() => setBlockDate('')}>확인</Btn>}
      >
        <p className="text-[14px] font-semibold leading-relaxed text-ink-900">
          이 날 목욕기록이 남아 있습니다. 기록을 먼저 삭제해주세요.
        </p>
        <p className="mt-2 text-[12.5px] leading-relaxed text-ink-600">
          목욕 전·후 상태관찰과 특이사항을 지우고 제공자 서명을 취소하면 「✓ 제공」을 해제할 수 있습니다.
        </p>
      </Modal>
    </>
  )
}

/* ───────── 목욕 상태관찰 한 칸 — 혈압·체온은 입력, 나머지는 빠른 선택 ───────── */
function BathObsCell({
  phase,
  obs,
  day,
  editing,
  onType,
  onPick,
}: {
  phase: BathPhase
  obs: (typeof BATH_OBS)[number]
  day: CareDay
  editing: boolean
  onType: (v: string) => void
  onPick: (v: string) => void
}) {
  const label = `${phase === 'pre' ? '목욕 전' : '목욕 후'} ${obs.label}`
  const v = day.texts[bathKey(phase, obs.key)] ?? ''
  if (obs.kind === 'pick')
    return (
      <InlinePick
        ariaLabel={label}
        options={(obs.opts ?? []).map((o) => ({ value: o, label: o }))}
        value={v}
        onPick={onPick}
        grid
        className="justify-center"
      />
    )
  return (
    <input
      value={v}
      readOnly={!editing}
      onChange={(e) => onType(e.target.value)}
      placeholder={obs.key === 'Bp' ? '120/80' : obs.key === 'Temp' ? '36.5' : ''}
      inputMode={obs.key === 'Bp' ? 'text' : 'decimal'}
      aria-label={label}
      className="num h-[30px] w-full min-w-[56px] rounded-[6px] border border-ink-200 bg-white px-1 text-center text-[12px] text-ink-800 placeholder:text-ink-400 read-only:border-transparent read-only:bg-transparent focus:border-brand-400 focus:outline-none"
    />
  )
}
