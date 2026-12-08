import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, CardHead, Icon, Inp } from '../components/ui'
import { addDays, fmtKo, startOfWeek, weekDates, DOW, todayISO } from '../lib/date'
import type { MenuCell } from '../lib/types'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { cn } from '../lib/cn'

const ROWS: { key: keyof MenuCell; label: string }[] = [
  { key: 'breakfast', label: '아침' },
  { key: 'lunch', label: '점심' },
  { key: 'dinner', label: '저녁' },
  { key: 'amSnack', label: '오전간식' },
  { key: 'pmSnack', label: '오후간식' },
]
const DIETS = ['당뇨', '저염', '경관', '고단백']

/** 기본 식단 틀 — 빈 칸을 채울 때만 쓴다(이미 적은 메뉴는 건드리지 않는다) */
const TEMPLATE: MenuCell[] = [
  { breakfast: '흰죽·삶은달걀·배추김치', lunch: '잡곡밥·된장국·고등어구이·시금치나물', dinner: '잡곡밥·미역국·닭가슴살조림·애호박볶음', amSnack: '바나나·두유', pmSnack: '고구마·우유' },
  { breakfast: '잡곡밥·콩나물국·계란찜', lunch: '잡곡밥·육개장·돈육불고기·숙주나물', dinner: '잡곡밥·북어국·두부조림·시래기나물', amSnack: '사과·요구르트', pmSnack: '떡·식혜' },
  { breakfast: '잡곡밥·미역국·어묵볶음', lunch: '잡곡밥·순두부찌개·닭갈비·도라지무침', dinner: '잡곡밥·감자국·생선전·가지나물', amSnack: '귤·두유', pmSnack: '호떡·우유' },
  { breakfast: '죽·삶은달걀·깍두기', lunch: '잡곡밥·콩나물국·제육볶음·청경채나물', dinner: '잡곡밥·된장찌개·조기구이·감자조림', amSnack: '바나나·요구르트', pmSnack: '절편·식혜' },
  { breakfast: '잡곡밥·북어국·두부조림', lunch: '잡곡밥·미역국·소불고기·브로콜리무침', dinner: '잡곡밥·김치찌개·계란말이·시금치나물', amSnack: '사과·두유', pmSnack: '고구마·우유' },
  { breakfast: '잡곡밥·콩나물국·장조림', lunch: '잡곡밥·감자탕·가자미구이·콩나물무침', dinner: '잡곡밥·된장국·닭조림·양배추쌈', amSnack: '귤·요구르트', pmSnack: '약과·식혜' },
  { breakfast: '흰죽·삶은달걀·김', lunch: '잡곡밥·소고기무국·갈비찜·시금치나물', dinner: '잡곡밥·어묵국·두부김치·애호박볶음', amSnack: '바나나·우유', pmSnack: '떡·두유' },
]

const blankCell = (): MenuCell => ({ breakfast: '', lunch: '', dinner: '', amSnack: '', pmSnack: '' })

export function MenuPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const [dayIdx, setDayIdx] = useState(0)
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const week = state.menus[weekStart] ?? days.map((date) => ({ date, cell: blankCell() }))
  const notes = state.dietNotes[weekStart] ?? {}
  const userName = state.staff.find((s) => s.id === state.session?.userId)?.name ?? '직1'

  /* 기능식이 대상자 — 수급자 정보(1-1)의 식이종류·식사형태에서 자동으로 모은다 */
  const dietTargets = useMemo(() => {
    const alive = state.residents.filter((r) => r.status !== '퇴소')
    const byDiet: Record<string, string[]> = {}
    const byForm: Record<string, string[]> = {}
    alive.forEach((r) => {
      if (r.dietKind && r.dietKind !== '일반식') (byDiet[r.dietKind] = byDiet[r.dietKind] ?? []).push(r.name)
      if (r.mealForm && r.mealForm !== '일반식') (byForm[r.mealForm] = byForm[r.mealForm] ?? []).push(r.name)
    })
    return { byDiet, byForm, alive }
  }, [state.residents])

  const ensureWeek = () => {
    if (state.menus[weekStart]) return
    update((d) => {
      d.menus[weekStart] = days.map((date) => ({ date, cell: blankCell() }))
    })
  }

  /** 빈 칸만 채운다 — 현장에서 이미 고친 메뉴는 그대로 둔다 */
  const fillBlank = (mode: 'template' | 'prev') => {
    const prevStart = addDays(weekStart, -7)
    const prev = state.menus[prevStart]
    if (mode === 'prev' && !prev) {
      setFlash('지난주 식단표가 없습니다. 기본 식단 틀을 먼저 채워 보세요.')
      return
    }
    let filled = 0
    update((d) => {
      const cur = d.menus[weekStart] ?? days.map((date) => ({ date, cell: blankCell() }))
      d.menus[weekStart] = cur.map((w, i) => {
        const src = mode === 'prev' ? prev?.find((p) => p.date === addDays(w.date, -7))?.cell : TEMPLATE[i]
        if (!src) return w
        const cell = { ...w.cell }
        ROWS.forEach((r) => {
          if (!cell[r.key] && src[r.key]) {
            cell[r.key] = src[r.key]
            filled += 1
          }
        })
        return { ...w, cell }
      })
    })
    setFlash(filled ? `${filled}칸을 채웠습니다. 메뉴를 확인하고 필요하면 고쳐 주세요.` : '채울 빈 칸이 없습니다.')
  }

  const review = notes['검토'] ?? ''
  const markReviewed = () => {
    setNote('검토', `${fmtKo(todayISO())} ${userName}`)
    setFlash('식단 검토를 기록했습니다. 출력본에 검토자·날짜가 함께 찍힙니다.')
  }

  const setCell = (date: string, key: keyof MenuCell, v: string) => {
    update((d) => {
      const cur = d.menus[weekStart] ?? days.map((x) => ({ date: x, cell: blankCell() }))
      d.menus[weekStart] = cur.map((x) => (x.date === date ? { ...x, cell: { ...x.cell, [key]: v } } : x))
    })
  }

  const setNote = (key: string, v: string) => {
    update((d) => {
      d.dietNotes[weekStart] = { ...(d.dietNotes[weekStart] ?? {}), [key]: v }
    })
  }

  const print = () =>
    printDoc(
      <PrintPage title="주간 식단표" sub={`${fmtKo(days[0])} ~ ${fmtKo(days[6])} · ${state.orgInfo.name}`} wide sign={false}>
        <PrintTable
          head={['구분', ...days.map((d) => fmtKo(d))]}
          rows={ROWS.map((r) => [r.label, ...week.map((w) => w.cell[r.key] || '-')])}
        />
        <div className="mt-2">
          <PrintTable head={['기능별 식이', '내용']} rows={DIETS.map((k) => [k, notes[k] || '-'])} />
        </div>
        <div className="mt-2">
          <PrintTable
            head={['구분', '대상자']}
            rows={[
              ['식이 종류', Object.entries(dietTargets.byDiet).map(([k, v]) => `${k} ${v.join('·')}`).join(' / ') || '해당 없음'],
              ['식사 형태', Object.entries(dietTargets.byForm).map(([k, v]) => `${k} ${v.join('·')}`).join(' / ') || '해당 없음'],
            ]}
          />
        </div>
        <div className="mt-2 flex justify-between text-[10px]">
          <span>원산지: {notes['원산지'] || '-'}</span>
          <span>검토: {review || '미검토'}</span>
        </div>
      </PrintPage>,
    )

  const filled = week.reduce((a, w) => a + ROWS.filter((r) => w.cell[r.key]).length, 0)

  return (
    <>
      <PageHead
        no="4-1"
        title="주간식단표"
        desc="일~토 × 아침·점심·저녁·간식을 한 표에서 작성합니다. 기능별 식이와 원산지는 주 단위로 함께 관리합니다."
        actions={
          <>
            <Btn onClick={ensureWeek}>
              <Icon.plus className="h-4 w-4" /> 이번 주 식단 만들기
            </Btn>
            <Btn onClick={() => fillBlank('prev')} title="지난주 같은 요일 메뉴로 빈 칸만 채웁니다">
              <Icon.history className="h-4 w-4" /> 지난주 복사
            </Btn>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 식단표 출력
            </Btn>
            <Btn variant="primary" onClick={markReviewed}>
              <Icon.check className="h-4 w-4" /> 식단 검토
            </Btn>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">
          <div className="flex items-center gap-1">
            <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">
              {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
            </span>
            <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
          </div>
          <Badge tone={filled ? 'brand' : 'warn'}>입력 {filled}/35칸</Badge>
          <Badge tone={review ? 'brand' : 'gray'}>{review ? `검토 ${review}` : '검토 전'}</Badge>
          <Btn size="xs" onClick={() => fillBlank('template')} title="빈 칸만 기본 식단으로 채웁니다">
            기본 식단 채우기
          </Btn>
          <Btn size="xs" onClick={() => go('m-2-1-4')} title="2-1-4 식사(간식) 선호도 조사">
            선호도 조사
          </Btn>
          <Btn size="xs" onClick={() => go('facility')} title="7-5 시설운영일지 — 오늘 식단이 자동으로 들어갑니다">
            5-4 운영일지
          </Btn>
        </div>

        {/* 모바일 — 요일을 골라 그날 끼니만 카드로 적는다(가로 스크롤 없이) */}
        <div className="border-b border-ink-100 px-3 py-2 sm:hidden">
          <div className="flex gap-1 overflow-x-auto pb-1">
            {days.map((d, i) => (
              <button
                key={d}
                onClick={() => setDayIdx(i)}
                className={cn(
                  'flex min-w-[46px] shrink-0 flex-col items-center rounded-lg border px-2 py-1 text-[12px] font-bold',
                  i === dayIdx ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700',
                )}
              >
                {DOW[i]}
                <span className="num text-[10.5px] font-normal text-ink-600">{d.slice(5).replace('-', '.')}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 grid gap-1.5">
            {ROWS.map((r) => (
              <label key={r.key} className="flex items-center gap-2">
                <span className="w-[52px] shrink-0 text-[12px] font-bold text-ink-800">{r.label}</span>
                <input
                  value={week[dayIdx]?.cell[r.key] ?? ''}
                  onChange={(e) => setCell(days[dayIdx], r.key, e.target.value)}
                  placeholder={`${DOW[dayIdx]}요일 ${r.label} 메뉴`}
                  className="min-w-0 flex-1 rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-[13px] text-ink-800 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[860px] border-collapse">
            <thead>
              <tr>
                <th className="w-[92px] border-b border-r border-ink-200 bg-white px-3 py-2 text-left text-[12.5px] font-semibold text-ink-700">
                  구분
                </th>
                {days.map((date, i) => (
                  <th key={date} className={cn('border-b border-l border-ink-100 px-1 py-1.5 text-center', date === todayISO() && 'bg-brand-50/60')}>
                    <div className="text-[13px] font-bold text-ink-700">{DOW[i]}</div>
                    <div className="num text-[11.5px] text-ink-600">{date.slice(5).replace('-', '.')}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.key}>
                  <td className="border-b border-r border-ink-100 bg-ink-50/60 px-3 py-2 text-[13px] font-semibold text-ink-800">{r.label}</td>
                  {week.map((w) => (
                    <td key={w.date + r.key} className="border-b border-l border-ink-100 p-1">
                      <input
                        value={w.cell[r.key]}
                        onChange={(e) => setCell(w.date, r.key, e.target.value)}
                        placeholder="메뉴"
                        className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1.5 text-[12.5px] leading-snug text-ink-700 placeholder:text-ink-400 hover:border-ink-200 focus:border-brand-400 focus:bg-white focus:outline-none"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHead
            title="기능식이 대상자"
            sub="1-1 수급자 정보의 식이 종류·식사 형태에서 자동으로 모읍니다"
            icon={<Icon.user />}
            right={<Badge tone="blue">{dietTargets.alive.length}명 중 {Object.values(dietTargets.byDiet).flat().length + Object.values(dietTargets.byForm).flat().length}건</Badge>}
          />
          <div className="grid gap-2 p-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-[12.5px] font-bold text-ink-700">식이 종류</div>
              {Object.entries(dietTargets.byDiet).length ? (
                Object.entries(dietTargets.byDiet).map(([k, names]) => (
                  <div key={k} className="flex items-start gap-1.5 py-[2px] text-[12.5px]">
                    <span className="shrink-0 rounded bg-accent-50 px-1.5 py-[1px] text-[11.5px] font-bold text-accent-700">{k}</span>
                    <span className="min-w-0 text-ink-800">{names.join('·')}</span>
                  </div>
                ))
              ) : (
                <div className="text-[12.5px] text-ink-600">해당 없음</div>
              )}
            </div>
            <div>
              <div className="mb-1 text-[12.5px] font-bold text-ink-700">식사 형태</div>
              {Object.entries(dietTargets.byForm).length ? (
                Object.entries(dietTargets.byForm).map(([k, names]) => (
                  <div key={k} className="flex items-start gap-1.5 py-[2px] text-[12.5px]">
                    <span className="shrink-0 rounded bg-violet-50 px-1.5 py-[1px] text-[11.5px] font-bold text-violet-700">{k}</span>
                    <span className="min-w-0 text-ink-800">{names.join('·')}</span>
                  </div>
                ))
              ) : (
                <div className="text-[12.5px] text-ink-600">해당 없음</div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-100 bg-ink-50/60 px-4 py-2 text-[11.5px] text-ink-700">
            <span>식이 대상자 정보는 1-1 수급자 정보에서 고칩니다.</span>
            <button onClick={() => go('basic')} className="font-bold text-brand-700 hover:underline">1-1 열기 →</button>
            <button onClick={() => go('nurse')} className="ml-auto font-bold text-brand-700 hover:underline">3-1 식사량 기록 →</button>
          </div>
        </Card>
        <Card>
          <CardHead title="기능별 식이" sub="당뇨·저염·경관·고단백" icon={<Icon.check />} />
          <div className="grid gap-2 p-4 sm:grid-cols-2">
            {DIETS.map((k) => (
              <div key={k} className="rounded-xl border border-ink-100 p-2.5">
                <div className="mb-1 text-[12.5px] font-bold text-ink-800">{k}</div>
                <Inp value={notes[k] ?? ''} onChange={(v) => setNote(k, v)} placeholder="식이 내용" className="px-2 py-1.5 text-[13px]" />
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHead title="원산지 · 비고" icon={<Icon.doc />} />
          <div className="p-4">
            <textarea
              value={notes['원산지'] ?? ''}
              onChange={(e) => setNote('원산지', e.target.value)}
              rows={4}
              className="field text-[13.5px]"
              placeholder="쌀(국내산) 배추(국내산) ..."
            />
            <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
              식단표는 10-10 지표 39(식사 제공) 출력 자료로 연결됩니다. 식사 선호도 조사(2-1-4) 결과를 반영해 주세요.
            </p>
            <div className="mt-2 rounded-lg border border-ink-100 bg-ink-50/60 px-2.5 py-2 text-[12px] leading-relaxed text-ink-700">
              <b className="text-ink-700">검토</b> — {review || '아직 검토하지 않았습니다.'}
              <div className="mt-0.5 text-[11px] text-ink-600">조리원이 식단을 확인한 뒤 [식단 검토]를 누르면 출력본 오른쪽 아래에 검토자·날짜가 찍힙니다.</div>
            </div>
          </div>
        </Card>
      </div>
    </>
  )
}
