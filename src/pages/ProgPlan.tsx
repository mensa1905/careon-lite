import { rolesTextOf } from '../lib/permissions'
import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel } from '../components/ui'
import { addDays, daysInMonth, dowIdx, fmtKo, isoOf, monthDates, startOfWeek, weekDates, DOW, todayISO } from '../lib/date'
import type { ProgramSched } from '../lib/types'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { ProgTabs } from '../components/ProgTabs'
import { cn } from '../lib/cn'
import { staffName } from '../lib/office'

const TYPE_TONE: Record<string, 'brand' | 'blue' | 'violet' | 'warn' | 'gray'> = {
  인지: 'blue',
  신체: 'brand',
  정서: 'violet',
  사회: 'warn',
  기능회복: 'gray',
}

export function ProgPlanPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const [view, setView] = useState<'week' | 'month'>('week')
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() + 1 }
  })
  const [form, setForm] = useState<ProgramSched | null>(null)

  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const programOf = (id: string) => state.programs.find((p) => p.id === id)

  const byDay = (dow: number) => state.programScheds.filter((s) => s.dowIdx === dow).sort((a, b) => a.time.localeCompare(b.time))

  const openNew = () =>
    setForm({
      id: `ps${Date.now()}`,
      dowIdx: dowIdx(todayISO()),
      time: '10:00',
      programId: state.programs[0]?.id ?? '',
      group: 'A그룹',
      place: '프로그램실',
      lead: '직7',
    })

  const save = () => {
    if (!form) return
    update((d) => {
      const i = d.programScheds.findIndex((s) => s.id === form.id)
      if (i >= 0) d.programScheds[i] = form
      else d.programScheds.push(form)
    })
    setForm(null)
    setFlash('프로그램 일정을 저장했습니다.')
  }

  const print = () =>
    printDoc(
      <PrintPage title="주간 프로그램 운영일정" sub={`${fmtKo(days[0])} ~ ${fmtKo(days[6])}`}>
        <PrintTable
          head={['요일', '시간', '프로그램', '유형', '그룹', '장소', '진행자']}
          rows={days.flatMap((date) => {
            const s = byDay(dowIdx(date))
            return s.map((x) => [DOW[dowIdx(date)], x.time, programOf(x.programId)?.name ?? '', programOf(x.programId)?.type ?? '', x.group, x.place, staffName(state, x.lead)])
          })}
        />
      </PrintPage>,
    )

  const monthGrid = useMemo(() => {
    const all = monthDates(month.y, month.m)
    const first = startOfWeek(all[0])
    const cells: (string | null)[] = []
    let cur = first
    while (cells.length % 7 !== 0 || cur <= all[all.length - 1]) {
      cells.push(cur.slice(0, 7) === `${month.y}-${String(month.m).padStart(2, '0')}` ? cur : null)
      cur = addDays(cur, 1)
      if (cells.length > 42) break
    }
    return cells
  }, [month])

  return (
    <>
      <PageHead
        no="프로그램"
        title="프로그램 일정관리"
        desc="주별·월별 프로그램 일정을 수립합니다. 일정이 있어야 5-2 제공기록의 행이 생성됩니다."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-xl bg-ink-100 p-1">
              {(['week', 'month'] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={cn('tab', view === v && 'tab-active')}>
                  {v === 'week' ? '주별' : '월별'}
                </button>
              ))}
            </div>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 운영일정
            </Btn>
            <Btn variant="primary" onClick={openNew}>
              <Icon.plus className="h-4 w-4" /> 일정 추가
            </Btn>
          </>
        }
      />
      <ProgTabs />

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">
          <div className="flex items-center gap-1">
            <button
              onClick={() => (view === 'week' ? setWeekStart(addDays(weekStart, -7)) : setMonth((m) => (m.m === 1 ? { y: m.y - 1, m: 12 } : { ...m, m: m.m - 1 })))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">
              {view === 'week' ? `${days[0].replace(/-/g, '.')} ~ ${days[6].replace(/-/g, '.')}` : `${month.y}년 ${month.m}월`}
            </span>
            <button
              onClick={() => (view === 'week' ? setWeekStart(addDays(weekStart, 7)) : setMonth((m) => (m.m === 12 ? { y: m.y + 1, m: 1 } : { ...m, m: m.m + 1 })))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
          </div>
          <Badge tone="gray">주간 반복 {state.programScheds.length}건</Badge>
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {Object.entries(TYPE_TONE).map(([k, t]) => (
              <Badge key={k} tone={t}>
                {k}
              </Badge>
            ))}
          </div>
        </div>

        {view === 'week' ? (
          <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {days.map((date, i) => {
              const isToday = date === todayISO()
              const items = byDay(dowIdx(date))
              return (
                <div key={date} className={cn('rounded-xl border p-2', isToday ? 'border-brand-300 bg-brand-50/40' : 'border-ink-100 bg-white')}>
                  <div className="mb-1.5 flex items-center justify-between px-0.5">
                    <span className={cn('text-[13px] font-bold', isToday ? 'text-brand-700' : 'text-ink-700')}>{DOW[i]}</span>
                    <span className="num text-[11.5px] text-ink-600">{date.slice(5).replace('-', '.')}</span>
                  </div>
                  <div className="space-y-1">
                    {items.map((s) => {
                      const p = programOf(s.programId)
                      return (
                        <button
                          key={s.id}
                          onClick={() => setForm(s)}
                          className="w-full rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-left transition hover:border-brand-300 hover:shadow-sm"
                        >
                          <div className="flex items-center justify-between">
                            <span className="num text-[11.5px] font-bold text-ink-700">{s.time}</span>
                            <Badge tone={TYPE_TONE[p?.type ?? '인지'] ?? 'gray'} className="px-1.5 py-0 text-[10.5px]">
                              {p?.type}
                            </Badge>
                          </div>
                          <div className="mt-0.5 text-[12.5px] font-bold leading-tight text-ink-800">{p?.name}</div>
                          <div className="mt-0.5 text-[11px] text-ink-600">
                            {s.group} · {s.place}
                          </div>
                        </button>
                      )
                    })}
                    {!items.length ? <div className="px-1 py-4 text-center text-[11.5px] text-ink-500">일정 없음</div> : null}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="p-3">
            <div className="mb-1 grid grid-cols-7 gap-1">
              {DOW.map((d) => (
                <div key={d} className="py-1 text-center text-[12px] font-bold text-ink-600">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthGrid.map((d, i) => {
                if (!d) return <div key={`e${i}`} className="min-h-[92px] rounded-lg bg-ink-50/40" />
                const items = byDay(dowIdx(d))
                const isToday = d === todayISO()
                return (
                  <div key={d} className={cn('min-h-[92px] rounded-lg border p-1', isToday ? 'border-brand-300 bg-brand-50/40' : 'border-ink-100')}>
                    <div className={cn('mb-1 text-[11.5px] font-bold', isToday ? 'text-brand-700' : 'text-ink-700')}>
                      {Number(d.slice(8))}
                    </div>
                    <div className="space-y-0.5">
                      {items.slice(0, 3).map((s) => (
                        <div key={s.id} className="truncate rounded bg-ink-50 px-1 py-0.5 text-[10.5px] text-ink-800">
                          {s.time} {programOf(s.programId)?.name}
                        </div>
                      ))}
                      {items.length > 3 ? <div className="px-1 text-[10px] text-ink-600">+{items.length - 3}</div> : null}
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="mt-2 px-1 text-[12px] text-ink-600">
              월별 보기는 주간 반복 일정을 달력에 배치한 것입니다. {daysInMonth(month.y, month.m)}일 · 일정 {state.programScheds.length}종
            </p>
          </div>
        )}
      </Card>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title="프로그램 일정"
        sub="요일 기준으로 매주 반복됩니다."
        footer={
          <>
            {form && state.programScheds.some((s) => s.id === form.id) ? (
              <Btn
                variant="danger"
                onClick={() => {
                  update((d) => {
                    d.programScheds = d.programScheds.filter((s) => s.id !== form.id)
                  })
                  setForm(null)
                  setFlash('일정을 삭제했습니다.')
                }}
              >
                삭제
              </Btn>
            ) : null}
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="프로그램" className="sm:col-span-2">
              <Sel
                value={form.programId}
                onChange={(v) => {
                  const p = programOf(v)
                  setForm({ ...form, programId: v, place: p?.place ?? form.place, lead: p?.lead ?? form.lead })
                }}
                options={state.programs.map((p) => ({ value: p.id, label: `${p.name} (${p.type}·${p.minutes}분)` }))}
              />
            </Field>
            <Field label="요일">
              <Pick
                value={String(form.dowIdx)}
                ariaLabel="요일"
                size="sm"
                onPick={(v) => setForm({ ...form, dowIdx: Number(v) })}
                options={DOW.map((d, i) => ({ value: String(i), label: d }))}
              />
            </Field>
            <Field label="시간">
              <Inp value={form.time} onChange={(v) => setForm({ ...form, time: v })} />
            </Field>
            <Field label="수급자 그룹">
              <Pick
                value={form.group}
                ariaLabel="수급자 그룹"
                size="sm"
                onPick={(v) => setForm({ ...form, group: v })}
                options={['A그룹', 'B그룹', 'C그룹', '전체'].map((g) => ({ value: g, label: g }))}
              />
            </Field>
            <Field label="장소">
              <Inp value={form.place} onChange={(v) => setForm({ ...form, place: v })} />
            </Field>
            <Field label="진행자">
              <Sel
                value={form.lead}
                onChange={(v) => setForm({ ...form, lead: v })}
                options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
              />
            </Field>
            <div className="sm:col-span-2 rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] text-ink-700">
              준비물: {programOf(form.programId)?.prep ?? '-'} · 소요 {programOf(form.programId)?.minutes ?? '-'}분
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
