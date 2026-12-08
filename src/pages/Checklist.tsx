import { Fragment, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Icon, Stat } from '../components/ui'
import { DocToolbar, useDocMode } from '../components/DocMode'
import { AIDialog } from '../components/AIDialog'
import { PrintPage } from '../components/PrintDocs'
import { CHECK_MARKS, CHECK_SETS } from '../data/checks'
import { access } from '../lib/permissions'
import { polish } from '../lib/ai'
import { daysInMonth, isoOf, todayISO } from '../lib/date'
import type { CheckSheet } from '../lib/types'
import { cn } from '../lib/cn'
import { TierDocsCard } from '../components/TierDocs'

/* ────────────────────────────────────────────────────────────
 * 4-2 일일점검 · 7-1 정기점검 · 7-2 감염병 관리
 *  · 항목 × 날짜 격자에 ○ 양호 / △ 보완 / × 미실시를 찍는다.
 *  · 조회 모드에서는 값만 보이고, [수정]을 눌러야 칸이 열린다.
 *  · A4 가로 점검표로 인쇄(기관 직인 자동).
 * ──────────────────────────────────────────────────────────── */

const EMPTY: CheckSheet = { cells: {}, memo: '', author: '직3' }

export function ChecklistPage({ screen }: { screen: string }) {
  const { state, update, setFlash, printDoc, today } = useStore()
  const set = CHECK_SETS[screen] ?? CHECK_SETS['m-6-2']
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }))
  const key = `${screen}|${ym.y}-${String(ym.m).padStart(2, '0')}`
  const sheet = state.checklists[key] ?? EMPTY
  const doc = useDocMode<CheckSheet>(sheet, (v) => update((d) => { d.checklists[key] = v }), key)
  const [ai, setAi] = useState(false)
  const canEdit = access(state, screen).canWrite
  const days = daysInMonth(ym.y, ym.m)
  const dayList = Array.from({ length: days }, (_, i) => i + 1)
  const items = set.groups.flatMap((g) => g.items)
  const isDaily = screen === 'm-6-2'

  /* 항목별 최근 결과·누락 — 평가 때 바로 확인할 수 있게 위에 모아 보여 준다 */
  const itemStats = useMemo(() => {
    const gapAllowed = isDaily ? 1 : screen === 'm-6-3' ? 7 : 3
    return items.map((it) => {
      let lastDay = 0
      let lastVal = ''
      dayList.forEach((d) => {
        const v = doc.doc.cells[`${it.key}|${d}`]
        if (v) {
          lastDay = d
          lastVal = v
        }
      })
      const isThisMonth = ym.y === Number(today.slice(0, 4)) && ym.m === Number(today.slice(5, 7))
      const daysSince = isThisMonth && lastDay ? Number(today.slice(8)) - lastDay : null
      const overdue = isThisMonth && lastDay ? daysSince !== null && daysSince > gapAllowed : isThisMonth
      return { it, lastDay, lastVal, overdue, gapAllowed }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    })
  }, [doc.doc.cells, items.length, ym.y, ym.m, isDaily, screen])

  const issues = itemStats.filter((s) => s.lastVal !== '○').slice().sort((a, b) => (a.lastVal === '×' ? 0 : a.lastVal === '△' ? 1 : 2) - (b.lastVal === '×' ? 0 : b.lastVal === '△' ? 1 : 2))
  const todayDay = Number(today.slice(8))
  const todayChecked = items.some((it) => !!doc.doc.cells[`${it.key}|${todayDay}`])

  const cell = (itemKey: string, day: number) => (doc.doc.cells[`${itemKey}|${day}`] ?? '')
  const stat = useMemo(() => {
    let ok = 0
    let fix = 0
    let miss = 0
    let filled = 0
    dayList.forEach((d) => items.forEach((it) => {
      const v = doc.doc.cells[`${it.key}|${d}`] ?? ''
      if (!v) return
      filled += 1
      if (v === '○') ok += 1
      else if (v === '△') fix += 1
      else miss += 1
    }))
    return { ok, fix, miss, filled }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.doc.cells, ym.y, ym.m])

  const cycle = (itemKey: string, day: number) => {
    const cur = cell(itemKey, day)
    const i = CHECK_MARKS.indexOf(cur as (typeof CHECK_MARKS)[number])
    const next = i === CHECK_MARKS.length - 1 ? '' : CHECK_MARKS[i + 1]
    doc.setDraft((d) => ({ ...d, cells: { ...d.cells, [`${itemKey}|${day}`]: next } }))
  }

  const fill = (mode: 'today' | 'week' | 'all') => {
    const td = today.slice(0, 7) === `${ym.y}-${String(ym.m).padStart(2, '0')}` ? Number(today.slice(8)) : null
    const targets =
      mode === 'today' && td
        ? [td]
        : mode === 'week'
          ? dayList.slice(Math.max(0, (td ?? 1) - 7), td ?? dayList.length).filter((d) => d >= 1)
          : dayList
    doc.setDraft((d) => {
      const cells = { ...d.cells }
      targets.forEach((day) => items.forEach((it) => {
        if (!cells[`${it.key}|${day}`]) cells[`${it.key}|${day}`] = '○'
      }))
      return { ...d, cells }
    })
  }

  const print = () =>
    printDoc(
      <PrintPage
        title={`${set.printTitle} (${ym.y}년 ${ym.m}월)`}
        sub={`${state.orgInfo.name} · 점검 주기 ${set.cycle}`}
        wide
        seal={['org']}
      >
        <div className="mb-1 flex flex-wrap gap-x-4 text-[8.5px]">
          <span>점검률 {rate}%</span>
          <span>○ 양호 {stat.ok}</span>
          <span>△ 보완 {stat.fix}</span>
          <span>× 미실시 {stat.miss}</span>
          <span>항목 {items.length}개 · 기록 {stat.filled}칸</span>
        </div>
        <table className="w-full border-collapse text-[7.5px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left" style={{ width: '118px' }}>점검 항목</th>
              {dayList.map((d) => (
                <th key={d} className="border border-neutral-500 bg-neutral-100 px-0 py-0.5 text-center">{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {set.groups.map((g) => (
              <Fragment key={g.label}>
                <tr>
                  <td colSpan={days + 1} className="border border-neutral-500 bg-neutral-200 px-1 py-0.5 text-left font-bold">{g.label}</td>
                </tr>
                {g.items.map((it) => (
                  <tr key={it.key}>
                    <th className="border border-neutral-500 px-1 py-0.5 text-left font-medium">{it.label}</th>
                    {dayList.map((d) => (
                      <td key={d} className="border border-neutral-500 px-0 py-0.5 text-center">{doc.doc.cells[`${it.key}|${d}`] ?? ''}</td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
            <tr>
              <th className="border border-neutral-500 px-1 py-0.5 text-left">특이사항 및 조치</th>
              <td className="border border-neutral-500 px-1 py-0.5 align-top leading-snug" colSpan={days}>
                {doc.doc.memo || ''}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 px-1 py-0.5 text-left">점검자</th>
              <td className="border border-neutral-500 px-1 py-0.5 text-center" colSpan={days}>
                {doc.doc.author}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1 flex items-center justify-between text-[7.5px]">
          <span>○ 양호 · △ 보완 필요 · × 미실시 · 공란 미점검 / 근거: {set.indicators}</span>
          <span>점검일 {todayISO()}</span>
        </div>
      </PrintPage>,
    )

  const target = isDaily ? days : screen === 'm-6-3' ? 12 : Math.ceil(days / 3)
  const rate = Math.min(100, Math.round((dayList.filter((d) => items.some((it) => doc.doc.cells[`${it.key}|${d}`])).length / target) * 100))

  return (
    <>
      <PageHead
        no={set.no}
        title={set.title}
        desc={set.sub}
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 점검표 출력
            </Btn>
          </>
        }
      />

      <TierDocsCard
        docKey={`check-${screen}`}
        no={set.no}
        title={set.title}
        periodLabel={`${ym.y}년 ${ym.m}월`}
        seed={{
          recipient: '아름다운요양원 운영위원회',
          planTitle: `${ym.y}년 ${ym.m}월 ${set.title} 계획`,
          planBody: `1. 목적\n${set.title}을(를) 월 1회 이상 실시하여 시설의 안전과 위생을 유지합니다.\n\n2. 점검 항목\n${set.groups.map((g) => `· ${g.label}: ${g.items.map((i) => i.label).join(', ')}`).join('\n')}\n\n3. 실시 방법\n점검표에 ○ 양호 / △ 보완 필요 / × 미실시로 기록하고, 보완 사항은 조치 후 재확인합니다.`,
          reportTitle: `${ym.y}년 ${ym.m}월 ${set.title} 결과보고서`,
          reportBody: `1. 실시 개요\n${ym.y}년 ${ym.m}월 점검표에 따라 ${set.title}을(를) 실시하였습니다.\n\n2. 점검 결과\n${dayList.length}일 중 ${dayList.filter((d) => items.some((it) => doc.doc.cells[`${it.key}|${d}`])).length}일 기록\n\n3. 조치\n${doc.doc.memo || '특이사항 없음'}\n\n4. 향후 계획\n미점검 항목은 다음 달 점검 시 우선 확인합니다.`,
          resultTitle: `${ym.y}년 ${ym.m}월 ${set.title} 결과 보고`,
          resultBody: `1. ${ym.y}년 ${ym.m}월 ${set.title} 실시 결과를 붙임과 같이 보고합니다.\n2. 특이사항: ${doc.doc.memo || '없음'}\n3. 보완 사항은 조치 완료 후 재점검하겠습니다.\n\n붙임 1. ${set.title} 점검표 1부. 끝.`,
        }}
        resultRows={[[set.title, `${ym.y}-${String(ym.m).padStart(2, '0')}`, '시설 전체', `${dayList.filter((d) => items.some((it) => doc.doc.cells[`${it.key}|${d}`])).length}일 점검`, doc.doc.author, doc.doc.memo || '']]}
      />

      <DocToolbar
        editing={doc.editing}
        hasData={Object.keys(sheet.cells).length > 0}
        onEdit={doc.begin}
        onSave={() => {
          doc.commit()
          setFlash(`${set.title} 점검표를 저장했습니다.`)
        }}
        onCancel={doc.cancel}
        onPrint={print}
        editable={canEdit}
        lockReason={`${set.title}는 담당 직책만 작성할 수 있습니다.`}
        meta={
          <>
            <span>점검 주기 <b className="text-ink-700">{set.cycle}</b></span>
            <span>근거 지표 <b className="text-ink-800">{set.indicators}</b></span>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="점검률" value={rate} unit="%" tone={rate >= 80 ? 'brand' : 'warn'} />
        <Stat label="○ 양호" value={stat.ok} unit="칸" tone="brand" />
        <Stat label="△ 보완" value={stat.fix} unit="칸" tone={stat.fix ? 'warn' : 'gray'} />
        <Stat label="× 미실시" value={stat.miss} unit="칸" tone={stat.miss ? 'danger' : 'gray'} />
      </div>

      {isDaily && !todayChecked ? (
        <div className="mb-3">
          <Banner tone="warn" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
            오늘({ym.m}월 {todayDay}일) 점검 기록이 아직 없습니다. 야간 근무자 인계 전에 점검표를 채워 주세요.
          </Banner>
        </div>
      ) : null}

      <Card className="mb-3">
        <CardHead
          title="항목별 점검 현황"
          sub={`${set.cycle} · 최근 결과와 누락 확인`}
          icon={<Icon.check />}
          right={<Badge tone={issues.length ? 'warn' : 'brand'}>{issues.length ? `확인 필요 ${issues.length}개` : '모두 양호'}</Badge>}
        />
        <div className="grid gap-1.5 p-3 sm:grid-cols-2 xl:grid-cols-3">
          {itemStats.map(({ it, lastDay, lastVal, overdue }) => (
            <div
              key={it.key}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-2.5 py-1.5',
                lastVal === '×' ? 'border-danger-200 bg-danger-50/40' : lastVal === '△' ? 'border-warn-200 bg-warn-50/40' : overdue ? 'border-warn-200 bg-white' : 'border-ink-100 bg-white',
              )}
            >
              <span
                className={cn(
                  'grid h-5 w-5 shrink-0 place-items-center rounded-md text-[12px] font-bold',
                  lastVal === '○' ? 'bg-brand-50 text-brand-700' : lastVal === '△' ? 'bg-warn-50 text-warn-700' : lastVal === '×' ? 'bg-danger-50 text-danger-600' : 'bg-ink-100 text-ink-600',
                )}
              >
                {lastVal || '·'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold text-ink-700">{it.label}</span>
                <span className="block text-[11px] text-ink-600">
                  {lastDay ? `최근 ${ym.m}/${lastDay}` : '이번 달 기록 없음'}
                  {overdue && lastVal !== '○' ? ' · 확인 필요' : ''}
                </span>
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] text-ink-600">
          최근 결과가 ○가 아니거나 점검 주기를 넘긴 항목을 위쪽에 모았습니다. 출력물에는 점검률과 함께 인쇄됩니다.
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setYm((v) => (v.m === 1 ? { y: v.y - 1, m: 12 } : { ...v, m: v.m - 1 }))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">{ym.y}년 {ym.m}월</span>
            <button
              onClick={() => setYm((v) => (v.m === 12 ? { y: v.y + 1, m: 1 } : { ...v, m: v.m + 1 }))}
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
          </div>
          <Badge tone="blue">{set.cycle}</Badge>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {doc.editing ? (
              <>
                <Btn size="xs" onClick={() => fill('today')}>
                  오늘 전체 ○
                </Btn>
                <Btn size="xs" onClick={() => fill('week')}>
                  이번 주 채우기
                </Btn>
                <Btn size="xs" onClick={() => fill('all')}>
                  빈칸 전체 ○
                </Btn>
              </>
            ) : (
              <span className="text-[12.5px] text-ink-600">[수정]을 누르면 칸을 찍을 수 있습니다</span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-[150px] border-b border-r border-ink-200 bg-white px-2 py-1.5 text-left text-[12px] font-semibold text-ink-700">점검 항목</th>
                {dayList.map((d) => {
                  const wd = new Date(ym.y, ym.m - 1, d).getDay()
                  const isToday = isoOf(ym.y, ym.m, d) === todayISO()
                  return (
                    <th
                      key={d}
                      className={cn(
                        'border-b border-l border-ink-100 px-0 py-1 text-center text-[11px] font-bold',
                        isToday ? 'bg-brand-50 text-brand-700' : wd === 0 ? 'text-danger-500' : wd === 6 ? 'text-accent-700' : 'text-ink-700',
                      )}
                    >
                      {d}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {set.groups.map((g) => (
                <Fragment key={g.label}>
                  <tr>
                    <td colSpan={days + 1} className="border-b border-ink-200 bg-ink-50 px-2 py-1 text-left text-[12px] font-bold text-ink-800">
                      {g.label}
                    </td>
                  </tr>
                  {g.items.map((it) => (
                    <tr key={it.key}>
                      <th className="sticky left-0 z-10 border-b border-r border-ink-100 bg-white px-2 py-1 text-left text-[12.5px] font-medium text-ink-700">{it.label}</th>
                      {dayList.map((d) => {
                        const v = cell(it.key, d)
                        return (
                          <td key={d} className="border-b border-l border-ink-100 p-0 text-center">
                            <button
                              disabled={!doc.editing}
                              onClick={() => cycle(it.key, d)}
                              title={`${it.label} · ${ym.m}월 ${d}일`}
                              className={cn(
                                'grid h-7 w-full place-items-center text-[13px] font-bold transition',
                                v === '○' && 'bg-brand-50 text-brand-700',
                                v === '△' && 'bg-warn-50 text-warn-700',
                                v === '×' && 'bg-danger-50 text-danger-600',
                                doc.editing ? 'hover:bg-ink-100' : 'cursor-default',
                              )}
                            >
                              {v || <span className="text-ink-200">·</span>}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-ink-200 p-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[13px] font-bold text-ink-800">특이사항 및 조치</span>
            {doc.editing ? <AIBtn label="AI 다듬기" onClick={() => setAi(true)} /> : null}
          </div>
          {doc.editing ? (
            <Area value={doc.draft.memo} onChange={(v) => doc.patch({ memo: v })} rows={3} placeholder="예) 11/12 소방점검 — 소화기 2대 압력 저하로 교체 완료. 11/18 욕실 미끄럼 방지 매트 교체." />
          ) : (
            <p className="whitespace-pre-line rounded-xl bg-ink-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-700">{doc.doc.memo || '기록된 특이사항이 없습니다.'}</p>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-600">
            <span>점검자 {doc.doc.author} · 이번 달 {stat.filled}칸 기록</span>
            <span>○ 양호 / △ 보완 필요 / × 미실시 (칸을 누르면 순서대로 바뀝니다)</span>
          </div>
        </div>
      </Card>

      <div className="mt-3">
        <Banner tone="blue">
          이 점검표는 <b>{set.indicators}</b>의 근거 자료로 쓰입니다. 보완(△)·미실시(×) 칸은 특이사항에 사유와 조치를 남겨 주세요. 출력물에는
          7-1에서 등록한 기관 직인이 함께 찍힙니다.
        </Banner>
      </div>

      <AIDialog
        open={ai}
        title={`${set.title} 특이사항 다듬기`}
        before={doc.draft.memo}
        after={polish(doc.draft.memo, 'record')}
        onApply={(v) => {
          doc.patch({ memo: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />
    </>
  )
}
