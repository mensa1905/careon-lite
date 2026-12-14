import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, Field, Icon, Inp, Modal, Sel, Stat, Area, Empty } from '../components/ui'
import { cn } from '../lib/cn'
import { addDays, isoOf, monthDates, nowStamp, nowTime, parseISO, dowIdx, DOW } from '../lib/date'
import {
  closingKey,
  closingOf,
  canViewAs,
  logEdit,
  missingOf,
  monthGrid,
  openRequestsOf,
  requiredItems,
  residentName,
  staffName,
  unclosedBefore,
  type ClosingItem,
} from '../lib/office'
import { rolesTextOf } from '../lib/permissions'
import { PeriodBar, PeriodJump, PeriodNav } from '../components/PeriodBar'
import { bucketLabel, staffClosingRows, type StaffCloseItem } from '../lib/staffClosing'
import type { MissingRequest, ScreenKey } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 2-8 하루 마감 — 현장에서 입력한 그날 기록을 쭉 보고 닫는 일.
 *  · 하루: 어르신별 필수 기록(요양·간호·활력·체위·투약·식이·배설·구강)을 확인하고
 *          [확인하고 마감] / [담당자에게 빠진 기록 요청] / [대리 입력(사유)] / [사유 남기고 마감].
 *  · 직원별: 재직 직원 전원 × 그 직책의 오늘 몫(요양·간호·조리실·치료·운영) — 2026-12-10 사용자 지시.
 *  · 한 달: 어르신 × 날짜 표 — ✓ 마감, 빨간 숫자 = 빈칸 수, · = 미마감, ✉ = 담당에게 요청함.
 *  · 변경 이력: 마감 해제·대리 입력·수정 사유를 누가·언제·무엇을·왜 남겼는지.
 * ──────────────────────────────────────────────────────────── */

type Tab = 'day' | 'staff' | 'month' | 'log'

export function ClosingPage() {
  const { state, update, setFlash, go, setRid, askReason, today } = useStore()
  const [tab, setTab] = useState<Tab>('day')
  const [date, setDate] = useState(today)
  const [pick, setPick] = useState<string>(() => state.residents.find((r) => r.status !== '퇴소')?.id ?? '어1')
  const [reqOpen, setReqOpen] = useState<{ items: ClosingItem[] } | null>(null)
  const [reqTo, setReqTo] = useState('')
  const [reqMemo, setReqMemo] = useState('')
  const [subOpen, setSubOpen] = useState<{ item: ClosingItem } | null>(null)
  const [subText, setSubText] = useState('')
  const [subReason, setSubReason] = useState('')

  const residents = state.residents.filter((r) => r.status !== '퇴소')
  const resident = state.residents.find((r) => r.id === pick) ?? residents[0]
  const now = nowTime()
  const items = resident ? requiredItems(state, resident.id, date, now) : []
  const missing = resident ? missingOf(state, resident.id, date, now) : []
  const closed = resident ? closingOf(state, resident.id, date) : undefined
  const reqs = resident ? openRequestsOf(state, resident.id, date) : []

  const rowOf = (rid: string) => {
    const miss = missingOf(state, rid, date, now)
    const c = closingOf(state, rid, date)
    const rq = openRequestsOf(state, rid, date)
    return { miss, c, rq, out: state.residents.find((x) => x.id === rid)?.status === '외출중' }
  }

  const closeable = residents.filter((r) => !closingOf(state, r.id, date) && missingOf(state, r.id, date, now).length === 0)

  const doClose = (rid: string, reason?: string) => {
    update((d) => {
      d.closings = d.closings ?? {}
      d.closings[closingKey(rid, date)] = {
        rid,
        date,
        state: '마감',
        by: state.session?.userId ?? '직1',
        at: nowStamp(),
        reason,
      }
    })
    if (reason) {
      update((d) =>
        logEdit(d, {
          by: state.session?.userId ?? '직1',
          target: `2-8 하루 마감 · ${residentName(state, rid)} · ${date}`,
          rid,
          date,
          action: '수정',
          reason,
          after: '사유 남기고 마감',
        }),
      )
    }
    setFlash(reason ? `${residentName(state, rid)} — 사유를 남기고 마감했습니다.` : `${residentName(state, rid)} — 오늘 기록을 확인하고 마감했습니다.`)
  }

  const closeWithCheck = () => {
    if (!resident) return
    if (!missing.length) return doClose(resident.id)
    askReason({
      title: `${resident.name} — 빈칸 ${missing.length}개를 남기고 마감`,
      sub: `비어 있는 기록: ${missing.map((m) => m.label).join(' · ')}`,
      label: '마감 사유',
      placeholder: '예) 외박으로 저녁 식사·구강관리 기록 없음',
      okText: '사유 남기고 마감',
      onOk: (reason) => doClose(resident.id, reason),
    })
  }

  const unclose = () => {
    if (!resident) return
    askReason({
      title: `${resident.name} — ${date} 마감 해제`,
      sub: '마감을 풀면 그날 기록을 다시 고칠 수 있습니다. 푼 사유도 변경 이력에 남습니다.',
      label: '마감 해제 사유',
      placeholder: '예) 저녁 기록이 잘못 입력되어 다시 확인',
      okText: '마감 해제',
      onOk: (reason) => {
        update((d) => {
          if (d.closings) delete d.closings[closingKey(resident.id, date)]
          logEdit(d, {
            by: state.session?.userId ?? '직1',
            target: `2-8 하루 마감 · ${resident.name} · ${date}`,
            rid: resident.id,
            date,
            action: '마감해제',
            reason,
          })
        })
        setFlash(`${resident.name} — 마감을 풀었습니다. 사유가 변경 이력에 남았습니다.`)
      },
    })
  }

  const sendRequest = () => {
    if (!resident || !reqOpen) return
    const to = reqTo || resident.staffId
    /* 받는 직원이 열 수 있는 화면으로 보낸다 — 권한 없는 화면으로 보내면 띠를 눌러도 열리지 않는다
     *  (요양급여 기록을 먼저, 그다음 식이·배설·구강·투약·간호 순) */
    const PREF = ['care', 'care-diet', 'care-excretion', 'care-oral', 'nurse-med', 'nurse', 'care-position']
    const viewableItems = reqOpen.items
      .filter((i) => canViewAs(state, to, i.screen))
      .sort((a, b) => (PREF.indexOf(a.screen) + 99) % 99 - ((PREF.indexOf(b.screen) + 99) % 99))
    const firstScreen = viewableItems[0]?.screen ?? reqOpen.items[0]?.screen ?? 'care'
    const row: MissingRequest = {
      id: `mr${Date.now()}`,
      rid: resident.id,
      date,
      items: (viewableItems.length ? viewableItems : reqOpen.items).map((i) => i.label),
      screen: firstScreen,
      toId: to,
      fromId: state.session?.userId ?? '직1',
      memo: reqMemo.trim(),
      at: nowStamp(),
      state: '요청',
    }
    update((d) => {
      d.missingReqs = [row, ...(d.missingReqs ?? [])]
    })
    setReqOpen(null)
    setReqMemo('')
    setFlash(`${staffName(state, to)}에게 빠진 기록 요청을 보냈습니다. 그 직원 화면 위 띠에 뜹니다.`)
  }

  const saveSubstitute = () => {
    if (!resident || !subOpen) return
    const item = subOpen.item
    const text = subText.trim()
    const reason = subReason.trim()
    if (!text || reason.length < 2) {
      setFlash('대신 입력할 내용과 사유(2자 이상)를 적어 주세요.')
      return
    }
    const me = state.session?.userId ?? '직1'
    update((d) => {
      const label = `[대리 입력 ${nowStamp().slice(5, 16)} · ${staffName(state, me)}] ${text}`
      if (item.substitute === 'care') {
        const k = closingKey(resident.id, date)
        const cur = d.care[k] ?? { marks: {}, texts: {}, notes: {} }
        cur.notes = { ...cur.notes, health: `${(cur.notes.health ?? '').trim()}\n${label}`.trim() }
        d.care[k] = cur
      } else if (item.substitute === 'nurse') {
        const k = closingKey(resident.id, date)
        const cur = d.nurse[k] ?? {
          rid: resident.id,
          date,
          vitals: [],
          health: [],
          pain: '없음',
          nurseMin: '',
          careMin: '',
          special: '',
          detail: '',
          author: me,
          mealCount: '',
        }
        cur.detail = `${(cur.detail ?? '').trim()}\n${label}`.trim()
        d.nurse[k] = cur
        const ws = weekStart(date)
        const wk = d.nurseWeek[`${resident.id}|${ws}`]
        if (wk) {
          wk.cells[date] = { ...(wk.cells[date] ?? {}), nursing: wk.cells[date]?.nursing || '대리' }
        } else {
          d.nurseWeek[`${resident.id}|${ws}`] = { cells: { [date]: { nursing: '대리' } }, special: '', author: me }
        }
      } else if (item.substitute === 'diet' || item.substitute === 'oral' || item.substitute === 'excretion') {
        const bucket =
          item.substitute === 'diet' ? (d.careDiet = d.careDiet ?? {}) : item.substitute === 'oral' ? (d.careOral = d.careOral ?? {}) : (d.careExcretion = d.careExcretion ?? {})
        const k = closingKey(resident.id, date)
        bucket[k] = { ...(bucket[k] ?? {}), note: `${(bucket[k]?.note ?? '').trim()} ${label}`.trim() }
      }
      const c = d.closings?.[closingKey(resident.id, date)]
      if (c) c.substitute = true
      logEdit(d, {
        by: me,
        target: `2-8 하루 마감 · ${resident.name} · ${date} · ${item.label}`,
        rid: resident.id,
        date,
        action: '대리입력',
        reason,
        after: text,
      })
    })
    setSubOpen(null)
    setSubText('')
    setSubReason('')
    setFlash('대신 입력했습니다. 작성자·시각과 사유가 변경 이력에 함께 남습니다.')
  }

  /* 한 달 보기 */
  const [cursor, setCursor] = useState(() => {
    const d = parseISO(today)
    return { y: d.getFullYear(), m: d.getMonth() + 1 }
  })
  const days = useMemo(() => monthDates(cursor.y, cursor.m), [cursor])
  const grid = useMemo(
    () => monthGrid(state, cursor.y, cursor.m, residents.map((r) => ({ id: r.id, name: r.name })), now),
    [state, cursor, residents, now],
  )
  const monthStat = useMemo(() => {
    let closedN = 0
    let missN = 0
    grid.forEach((row) => row.cells.forEach((c) => {
      if (c.closed) closedN++
      else if (c.date <= today) missN += c.missing
    }))
    return { closedN, missN }
  }, [grid, today])

  const moveMonth = (n: number) => {
    const d = new Date(cursor.y, cursor.m - 1 + n, 1)
    setCursor({ y: d.getFullYear(), m: d.getMonth() + 1 })
  }

  const log = [...(state.editLog ?? [])].sort((a, b) => b.at.localeCompare(a.at))

  /* 직원별 보기 — 재직 직원 전원의 오늘 몫(직책별 항목만) */
  const staffRows = useMemo(() => staffClosingRows(state, date, now), [state, date, now])
  const openItem = (it: StaffCloseItem) => {
    if (it.rid) setRid(it.rid)
    if (it.screen && it.screen !== 'closing') go(it.screen)
  }

  return (
    <div className="animate-in space-y-3">
      <PageHead
        no="2-8"
        title="하루 마감"
        desc="현장에서 입력한 그날 기록을 어르신별로 확인하고 닫습니다. 빈칸은 담당자에게 요청하거나, 사유를 남기고 마감합니다."
        actions={
          <>
            <Btn size="sm" onClick={() => go('care')} title="2-1 요양급여제공 기록으로">
              <Icon.doc className="h-3.5 w-3.5" /> 2-1 기록
            </Btn>
            <Btn size="sm" variant="primary" onClick={() => setTab('month')}>
              <Icon.grid className="h-3.5 w-3.5" /> 한 달 마감표
            </Btn>
          </>
        }
      />

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 바로 아래 같은 자리(2026-12-10) */}
      {tab !== 'log' ? (
        <PeriodBar
          label="일자"
          right={<Badge tone="brand">{resident ? `${resident.name} · ${resident.grade}` : '어르신 선택'}</Badge>}
        >
          <PeriodNav
            text={`${date.replace(/-/g, '.')} (${DOW[dowIdx(date)]})`}
            onPrev={() => setDate(addDays(date, -1))}
            onNext={() => (date < today ? setDate(addDays(date, 1)) : undefined)}
            onCurrent={() => setDate(today)}
            currentLabel="오늘"
            isCurrent={date === today}
            prevLabel="이전 날"
            nextLabel="다음 날"
            currentTitle="오늘로 이동"
            jump={{ mode: 'day', value: date, onPick: (v) => { setDate(v > today ? today : v); setTab('day') } }}
          />
        </PeriodBar>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-white p-1.5">
        {(
          [
            ['day', '하루'],
            ['staff', '직원별'],
            ['month', '한 달'],
            ['log', '변경 이력'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} data-closing-tab={k} onClick={() => setTab(k)} className={cn('tab', tab === k && 'tab-active')}>
            {label}
          </button>
        ))}
        <span className="ml-auto flex flex-wrap items-center gap-1.5 pr-1 text-[12px] text-ink-600">
          <span className="rounded bg-brand-50 px-1.5 py-[1px] font-bold text-brand-700">✓ 마감</span>
          <span className="rounded bg-danger-50 px-1.5 py-[1px] font-bold text-danger-700">빨간 숫자 = 빈칸</span>
          <span className="rounded bg-ink-100 px-1.5 py-[1px] font-bold text-ink-800">· 미마감</span>
          <span className="rounded bg-warn-50 px-1.5 py-[1px] font-bold text-warn-700">✉ 요청함</span>
        </span>
      </div>

      {tab === 'day' ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="오늘 마감" value={`${grid.length ? grid.reduce((a, row) => a + (row.cells.find((c) => c.date === date)?.closed ? 1 : 0), 0) : 0}`} unit={`/ ${residents.length}명`} tone="brand" />
            <Stat label="빈칸 있는 어르신" value={residents.filter((r) => missingOf(state, r.id, date, now).length > 0 && !closingOf(state, r.id, date)).length} unit="명" tone="warn" />
            <Stat label="보낸 요청(처리 전)" value={(state.missingReqs ?? []).filter((r) => r.date === date && r.state === '요청').length} unit="건" tone="blue" />
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2">
            <b className="text-[13.5px] font-bold text-ink-800">{date} 하루 마감</b>
            <span className="text-[12.5px] text-ink-700">
              빈칸 없는 어르신 {closeable.length}명 · 최근 7일 마감 남음 {unclosedBefore(state, date).reduce((a, x) => a + x.dates.length, 0)}일
            </span>
            <Btn
              size="sm"
              variant="primary"
              className="ml-auto"
              disabled={!closeable.length}
              onClick={() => {
                const ids = closeable.map((r) => r.id)
                update((d) => {
                  d.closings = d.closings ?? {}
                  ids.forEach((rid) => {
                    d.closings![closingKey(rid, date)] = { rid, date, state: '마감', by: state.session?.userId ?? '직1', at: nowStamp() }
                  })
                })
                setFlash(`빈칸 없는 ${ids.length}명을 한 번에 마감했습니다.`)
              }}
            >
              <Icon.check className="h-3.5 w-3.5" /> 빈칸 없는 {closeable.length}명 모두 마감
            </Btn>
          </div>

          <div className="grid gap-3 lg:grid-cols-[250px_1fr]">
            {/* 왼쪽: 어르신 목록 */}
            <Card className="h-fit">
              <div className="border-b border-ink-100 px-3 py-2 text-[12.5px] font-bold text-ink-700">어르신 {residents.length}명</div>
              <ul className="max-h-[280px] overflow-y-auto lg:max-h-[560px]">
                {residents.map((r) => {
                  const row = rowOf(r.id)
                  const on = r.id === resident?.id
                  return (
                    <li key={r.id}>
                      <button
                        data-closing-row={r.id}
                        onClick={() => setPick(r.id)}
                        className={cn(
                          'flex w-full items-center gap-2 border-b border-ink-50 px-2.5 py-2 text-left transition hover:bg-ink-50',
                          on && 'bg-brand-50/70',
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <b className="text-[13px] text-ink-900">{r.name}</b>
                            <span className="text-[12px] text-ink-700">{r.grade}</span>
                            {row.out ? <span className="rounded bg-ink-100 px-1 text-[10.5px] font-bold text-ink-700">외출</span> : null}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1">
                            {row.c ? (
                              <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[11px] font-extrabold text-brand-700">
                                ✓ 마감{row.c.reason ? ' · 사유' : ''}
                              </span>
                            ) : row.miss.length ? (
                              <span className="rounded bg-danger-50 px-1.5 py-[1px] text-[11px] font-extrabold text-danger-700">빈칸 {row.miss.length}</span>
                            ) : (
                              <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[11px] font-bold text-ink-800">미마감</span>
                            )}
                            {row.rq.length ? <span className="rounded bg-warn-50 px-1.5 py-[1px] text-[11px] font-bold text-warn-700">✉ 요청</span> : null}
                          </span>
                        </span>
                        <Icon.chevron className={cn('h-3 w-3 shrink-0', on ? 'text-brand-500' : 'text-ink-500')} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Card>

            {/* 오른쪽: 그 어르신의 그날 기록 */}
            <Card className="min-w-0">
              {resident ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
                    <b className="text-[15px] font-extrabold text-ink-900">
                      {resident.name}
                    </b>
                    <Badge tone="blue">{resident.grade}</Badge>
                    <span className="text-[12.5px] text-ink-700">
                      {date} · 담당 {staffName(state, resident.staffId)}
                    </span>
                    {closed ? (
                      <Badge tone="brand">마감 · {staffName(state, closed.by)} {closed.at.slice(11, 16)}</Badge>
                    ) : missing.length ? (
                      <Badge tone="danger">빈칸 {missing.length}</Badge>
                    ) : (
                      <Badge tone="warn">확인하고 마감하세요</Badge>
                    )}
                    <span className="ml-auto flex gap-1.5">
                      <Btn size="sm" onClick={() => { setRid(resident.id); go('care') }}>
                        <Icon.doc className="h-3.5 w-3.5" /> 2-1 기록 열기
                      </Btn>
                    </span>
                  </div>

                  <ul className="divide-y divide-ink-100">
                    {items.map((it) => (
                      <li key={it.key} data-closing-item={it.key} className={cn('flex flex-wrap items-center gap-2 px-4 py-2.5', !it.done && 'bg-danger-50/30')}>
                        <span className="w-[168px] shrink-0 text-[13.5px] font-semibold text-ink-800">{it.label}</span>
                        <span className={cn('min-w-0 flex-1 text-[12.5px]', it.done ? 'text-ink-700' : 'font-semibold text-danger-700')}>{it.detail}</span>
                        {it.done ? (
                          <Badge tone="brand">작성</Badge>
                        ) : (
                          <>
                            <Badge tone="danger">빠짐</Badge>
                            <Btn
                              size="xs"
                              onClick={() => {
                                setReqTo(resident.staffId)
                                setReqMemo('')
                                setReqOpen({ items: missing })
                              }}
                            >
                              <Icon.bell className="h-3 w-3" /> 담당자에게 요청
                            </Btn>
                            {it.substitute ? (
                              <Btn
                                size="xs"
                                onClick={() => {
                                  setSubText('')
                                  setSubReason('')
                                  setSubOpen({ item: it })
                                }}
                              >
                                <Icon.pen className="h-3 w-3" /> 대리 입력
                              </Btn>
                            ) : null}
                            <Btn size="xs" onClick={() => { setRid(resident.id); go(it.screen as ScreenKey) }}>
                              기록 열기
                            </Btn>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>

                  {reqs.length ? (
                    <div className="border-t border-warn-200 bg-warn-50/60 px-4 py-2 text-[12.5px] text-warn-800">
                      ✉ {reqs.map((r) => `${staffName(state, r.toId)}에게 ${r.items.join('·')} 요청`).join(' / ')} — 그 직원 화면 위 띠에 떠 있습니다.
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 border-t border-ink-200 bg-ink-50/60 px-4 py-3">
                    {closed ? (
                      <>
                        <span className="text-[13px] font-semibold text-ink-800">
                          {closed.at.slice(0, 16).replace('T', ' ')} · {staffName(state, closed.by)} 마감
                          {closed.reason ? ` — ${closed.reason}` : ''}
                        </span>
                        <Btn size="sm" className="ml-auto" onClick={unclose}>
                          마감 해제
                        </Btn>
                      </>
                    ) : (
                      <>
                        <Btn size="sm" variant="primary" data-close-btn onClick={closeWithCheck}>
                          <Icon.check className="h-3.5 w-3.5" /> 확인하고 마감
                        </Btn>
                        <Btn
                          size="sm"
                          onClick={() => {
                            askReason({
                              title: `${resident.name} — 사유를 남기고 마감`,
                              label: '마감 사유',
                              placeholder: '예) 외박으로 저녁 식사·구강관리 기록 없음',
                              okText: '사유 남기고 마감',
                              onOk: (reason) => doClose(resident.id, reason),
                            })
                          }}
                        >
                          사유 남기고 마감
                        </Btn>
                        <span className="ml-auto text-[12px] text-ink-600">
                          {missing.length ? `빈칸 ${missing.length}개 — 요청·대리 입력·사유 마감 중 하나를 고르세요.` : '빈칸 없음 — 바로 마감할 수 있습니다.'}
                        </span>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <Empty text="어르신이 없습니다." />
              )}
            </Card>
          </div>
        </>
      ) : null}

      {tab === 'staff' ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="재직 직원" value={staffRows.length} unit="명" />
            <Stat label="오늘 몫을 다 한 직원" value={staffRows.filter((r) => r.done).length} unit="명" tone="brand" />
            <Stat label="아직 남은 직원" value={staffRows.filter((r) => !r.done).length} unit="명" tone={staffRows.some((r) => !r.done) ? 'warn' : 'brand'} />
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
              <b className="text-[13.5px] font-bold text-ink-900">직원별 하루 마감</b>
              <span className="text-[12.5px] text-ink-700">
                재직 직원 {staffRows.length}명이 모두 나오고, 각자 <b>자기 직책에 맞는 항목만</b> 봅니다 — 요양보호사는 요양 기록, 간호조무사는 간호 기록, 조리원은 조리실 점검·식단, 대표·시설장·사회복지사는 전체 운영 확인.
              </span>
              <span className="ml-auto text-[12px] font-semibold text-ink-700">{date}</span>
            </div>
            <div className="divide-y divide-ink-100">
              {staffRows.map((r) => (
                <div key={r.id} data-staff-close={r.id} className="px-3 py-2.5 sm:px-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="text-[13.5px] font-extrabold text-ink-900">{r.name}</b>
                    <span className="text-[12px] text-ink-700">{rolesTextOf(state.staff.find((s) => s.id === r.id))}</span>
                    {r.buckets.map((b) => (
                      <span key={`${r.id}-${b}`} className="rounded bg-ink-100 px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700">
                        {bucketLabel(b)}
                      </span>
                    ))}
                    <span className="ml-auto">
                      {r.done ? (
                        <span className="rounded bg-brand-50 px-2 py-[1px] text-[11.5px] font-extrabold text-brand-700">✓ 오늘 몫 완료</span>
                      ) : (
                        <span className="rounded bg-danger-50 px-2 py-[1px] text-[11.5px] font-extrabold text-danger-700">
                          남음 {r.total - r.doneCount}/{r.total}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
                    {r.items.map((it) => (
                      <button
                        key={`${r.id}-${it.key}`}
                        type="button"
                        data-staff-item={it.key}
                        onClick={() => openItem(it)}
                        title={`${it.label} — ${it.detail}`}
                        className={cn(
                          'flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left transition',
                          it.done
                            ? 'border-brand-200 bg-brand-50/50 hover:border-brand-300'
                            : 'border-danger-200 bg-danger-50/40 hover:border-danger-300',
                        )}
                      >
                        <span className={cn('text-[12px] font-extrabold leading-none', it.done ? 'text-brand-700' : 'text-danger-700')}>
                          {it.done ? '✓' : '빠짐'}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-bold text-ink-800">{it.label}</span>
                          <span className={cn('block truncate text-[11px]', it.done ? 'text-ink-600' : 'font-semibold text-danger-700')}>{it.detail}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {!staffRows.length ? <Empty text="재직 직원이 없습니다." /> : null}
            </div>
            <p className="border-t border-ink-100 px-4 py-2 text-[12px] leading-relaxed text-ink-600">
              · 항목을 누르면 그 기록 화면으로 바로 갑니다(빈칸이 있으면 그 어르신으로 열립니다). 어르신별 마감은 「하루」 탭에서 한 그대로입니다 —
              이 화면은 직원이 자기 몫을 다 했는지만 모아 봅니다.
            </p>
          </Card>
        </>
      ) : null}

      {tab === 'month' ? (
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
            <button onClick={() => moveMonth(-1)} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              ‹
            </button>
            <b className="num px-1 text-[14px] font-extrabold text-ink-900">
              {cursor.y}년 {cursor.m}월
            </b>
            <button onClick={() => moveMonth(1)} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              ›
            </button>
            <PeriodJump
              mode="month"
              value={`${cursor.y}-${String(cursor.m).padStart(2, '0')}`}
              onPick={(v) => setCursor({ y: Number(v.slice(0, 4)), m: Number(v.slice(5, 7)) })}
            />
            <span className="text-[12.5px] text-ink-700">
              마감 {monthStat.closedN}칸 · 지난 날 빈칸 {monthStat.missN}개
            </span>
            <span className="ml-auto text-[12px] text-ink-600">칸을 누르면 그날 하루 마감으로 갑니다.</span>
          </div>
          <div className="freeze-tbl overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50 text-ink-700">
                  <th className="sticky left-0 z-10 w-[92px] bg-ink-50 px-2 py-1.5 text-left font-semibold">어르신</th>
                  {days.map((d) => (
                    <th key={d} className={cn('px-0.5 py-1.5 text-center font-semibold', d === today && 'bg-brand-50 text-brand-700')}>
                      <span className="block">{Number(d.slice(8))}</span>
                      <span className="block text-[10px] text-ink-600">{DOW[dowIdx(d)]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.map((row) => (
                  <tr key={row.rid} className="border-b border-ink-100">
                    <th className="sticky left-0 z-10 bg-white px-2 py-1 text-left text-[13px] font-bold text-ink-800">{residentName(state, row.rid)}</th>
                    {row.cells.map((c) => (
                      <td key={c.date} className="p-0 text-center">
                        <button
                          data-closing-cell={`${row.rid}|${c.date}`}
                          onClick={() => {
                            setPick(row.rid)
                            setDate(c.date)
                            const p = parseISO(c.date)
                            setCursor({ y: p.getFullYear(), m: p.getMonth() + 1 })
                            setTab('day')
                          }}
                          className={cn(
                            'grid h-7 w-full place-items-center text-[12px] font-bold transition hover:bg-brand-50',
                            c.closed ? 'bg-brand-50/70 text-brand-700' : c.missing ? 'bg-danger-50/60 text-danger-700' : 'text-ink-600',
                            c.out && !c.closed && 'opacity-40',
                          )}
                          title={`${residentName(state, row.rid)} ${c.date} — ${c.closed ? '마감' : c.missing ? `빈칸 ${c.missing}` : '미마감'}${c.requested ? ' · 요청함' : ''}`}
                        >
                          {c.closed ? '✓' : c.requested ? '✉' : c.missing ? c.missing : '·'}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-ink-100 px-4 py-2 text-[12px] leading-relaxed text-ink-600">
            ✓ 마감 · 빨간 숫자 = 그날 빈칸 수 · ✉ = 담당자에게 요청함 · · = 마감 안 됨 · 외출·외박 중인 날은 흐리게 보입니다.
          </p>
        </Card>
      ) : null}

      {tab === 'log' ? (
        <Card>
          <div className="flex items-center gap-2 border-b border-ink-100 px-4 py-2.5">
            <b className="text-[13.5px] font-bold text-ink-900">변경 이력</b>
            <span className="text-[12.5px] text-ink-700">누가 · 언제 · 무엇을 · 왜 고쳤는지 남습니다. (최근 {log.length}건)</span>
          </div>
          {log.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12px] text-ink-700">
                    <th className="w-[132px] px-3 py-2 font-semibold">일시</th>
                    <th className="w-[92px] px-2 py-2 font-semibold">직원</th>
                    <th className="w-[72px] px-2 py-2 font-semibold">구분</th>
                    <th className="px-2 py-2 font-semibold">무엇을</th>
                    <th className="w-[180px] px-2 py-2 font-semibold">이전 → 이후</th>
                    <th className="px-2 py-2 font-semibold">사유</th>
                  </tr>
                </thead>
                <tbody>
                  {log.map((e) => (
                    <tr key={e.id} className="border-b border-ink-100 align-top">
                      <td className="num px-3 py-1.5 text-[12.5px] text-ink-800">{e.at.slice(0, 16).replace('T', ' ')}</td>
                      <td className="px-2 py-1.5 text-ink-800">{staffName(state, e.by)}</td>
                      <td className="px-2 py-1.5">
                        <Badge tone={e.action === '취소' || e.action === '마감해제' ? 'danger' : e.action === '대리입력' ? 'warn' : 'blue'}>{e.action}</Badge>
                      </td>
                      <td className="px-2 py-1.5 text-ink-700">{e.target}</td>
                      <td className="px-2 py-1.5 text-[12.5px] text-ink-700">
                        {e.before || e.after ? `${e.before ?? '—'} → ${e.after ?? '—'}` : '—'}
                      </td>
                      <td className="px-2 py-1.5 text-[12.5px] font-medium text-ink-700">{e.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="아직 수정·취소 이력이 없습니다." />
          )}
        </Card>
      ) : null}

      {/* 담당자에게 빠진 기록 요청 */}
      <Modal
        open={!!reqOpen}
        onClose={() => setReqOpen(null)}
        title={resident ? `${resident.name} — 빠진 기록 요청` : '빠진 기록 요청'}
        sub="받은 직원의 화면 위에 「빠진 기록 요청」 띠가 뜨고, 누르면 그 어르신 기록으로 바로 갑니다."
        footer={
          <>
            <Btn onClick={() => setReqOpen(null)}>취소</Btn>
            <Btn variant="primary" onClick={sendRequest}>
              <Icon.bell className="h-4 w-4" /> 요청 보내기
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-warn-200 bg-warn-50 px-3 py-2 text-[13px] text-warn-900">
            빠진 기록: <b>{reqOpen?.items.map((i) => i.label).join(' · ')}</b>
          </div>
          <Field label="받을 직원">
            <Sel
              value={reqTo || resident?.staffId || ''}
              onChange={setReqTo}
              options={state.staff.filter((s) => !s.locked).map((s) => ({ value: s.id, label: `${s.name} (${s.roles.join('·')})` }))}
            />
          </Field>
          <Field label="메모" hint="무엇이 빠졌는지 짧게 적어 주세요.">
            <Inp value={reqMemo} onChange={setReqMemo} placeholder="예) 점심 드신 뒤 기록이 비어 있어요." />
          </Field>
        </div>
      </Modal>

      {/* 대리 입력 */}
      <Modal
        open={!!subOpen}
        onClose={() => setSubOpen(null)}
        title={resident ? `${resident.name} — 대리 입력` : '대리 입력'}
        sub="기록한 사람 대신 입력합니다. 내용·작성자·시각과 사유가 함께 남고, 기록에는 「대리」로 표시됩니다."
        footer={
          <>
            <Btn onClick={() => setSubOpen(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveSubstitute}>
              <Icon.save className="h-4 w-4" /> 대리 입력 저장
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-[13px] text-ink-700">
            {subOpen?.item.label} · {date}
          </div>
          <Field label="대신 입력할 내용">
            <Area value={subText} onChange={setSubText} rows={3} placeholder="예) 점심 식사 전량 완료, 식후 구강관리 시행." />
          </Field>
          <Field label="대신 입력하는 사유" hint="2자 이상 — 변경 이력에 그대로 남습니다.">
            <Inp value={subReason} onChange={setSubReason} placeholder="예) 담당자가 퇴근 후 기록을 남기지 못함" />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

/** 그 날짜가 속한 주의 월요일 — 간호기록지 주간 키 */
function weekStart(date: string) {
  const d = parseISO(date)
  const dow = (d.getDay() + 6) % 7
  return isoOf(d.getFullYear(), d.getMonth() + 1, d.getDate() - dow)
}
