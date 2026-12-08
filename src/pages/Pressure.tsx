import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Pick, Stat } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { PrintPage } from '../components/PrintDocs'
import { access } from '../lib/permissions'
import { addDays, dowIdx, startOfWeek, todayISO, weekDates, DOW } from '../lib/date'
import type { NurseWeek } from '../lib/types'
import { cn } from '../lib/cn'
import { staffName } from '../lib/office'

/* ────────────────────────────────────────────────────────────
 * 3-2 욕창예방 관리 — 체위변경(2시간 간격) + 욕창 상태
 *  · 08~22시 2시간 간격 8회를 주간 격자에 체크
 *  · 욕창 부위·단계·사용 도구를 주 단위로 기록
 *  · 체위변경 기록지 A4 인쇄(기관 직인)
 * ──────────────────────────────────────────────────────────── */

const TIMES = ['08', '10', '12', '14', '16', '18', '20', '22']
const STAGES = ['없음', '1단계(발적)', '2단계(부분결손)', '3단계(전층결손)', '4단계(심부조직손상)', '심부조직손상 의심']
const TOOLS = ['욕창예방매트리스', '에어매트', '방석', '쿠션', '체위변경 보조기', '미사용']
/** 가로 버튼 — 저장 값은 그대로, 버튼 글자만 짧게(전체 이름은 마우스에) */
const STAGE_OPTS = STAGES.map((v) => ({
  value: v,
  label: v.startsWith('없음') ? '없음' : v.startsWith('심부') ? '심부의심' : v.slice(0, 3),
  tone: v.startsWith('없음') ? ('ok' as const) : ('off' as const),
  hint: v,
}))
const TOOL_OPTS = TOOLS.map((v) => ({
  value: v,
  label:
    v === '욕창예방매트리스' ? '예방매트' : v === '체위변경 보조기' ? '체위 보조기' : v === '미사용' ? '미사용' : v,
  tone: v === '미사용' ? ('clear' as const) : undefined,
  hint: v,
}))

export function PressurePage() {
  const { state, rid, update, setFlash, printDoc, today, go } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const key = `${rid}|${weekStart}`
  const week: NurseWeek = state.nurseWeek[key] ?? { cells: {}, special: '', author: '직3' }
  const p = week.pressure ?? { site: '', stage: '없음', tool: '욕창예방매트리스', note: '' }
  const [editing, setEditing] = useState(false)
  const canEdit = access(state, 'nurse', week.author).canWrite

  const cell = (date: string, t: string) => week.cells[date]?.[`pos_${t}`] ?? ''
  const patch = (fn: (w: NurseWeek) => void) =>
    update((d) => {
      const cur = d.nurseWeek[key] ?? { cells: {}, special: '', author: '직3' }
      const next: NurseWeek = { ...cur, cells: { ...cur.cells } }
      fn(next)
      d.nurseWeek[key] = next
    })
  const toggle = (date: string, t: string) =>
    patch((w) => {
      w.cells[date] = { ...(w.cells[date] ?? {}), [`pos_${t}`]: cell(date, t) ? '' : '✓' }
    })
  const setPressure = (part: Partial<NonNullable<NurseWeek['pressure']>>) =>
    patch((w) => {
      w.pressure = { ...p, ...part }
    })

  const total = days.reduce((a, d) => a + TIMES.filter((t) => cell(d, t)).length, 0)
  const goal = days.filter((d) => d <= today).length * TIMES.length
  const rate = goal ? Math.round((total / goal) * 100) : 0
  const highRisk = Object.values(state.assessments[rid]?.[0]?.pressure ?? {}).reduce((a, b) => a + b, 0)
  /* 3-1 간호기록지와 연동 — 같은 주의 욕창 여부·체위변경 기록 */
  const w31 = state.nurseWeek?.[key]
  const c31 = (d: string, k: string) => (w31?.cells?.[d]?.[k] ?? '').trim()
  const wound31 = days.filter((d) => c31(d, 'pressure') === '유')
  const pos31 = days.filter((d) => c31(d, 'position') === '변경 확인')
  const none31 = days.filter((d) => c31(d, 'position') === '해당 없음')
  /* 3-1과 3-2가 서로 다른 상태인가 — (3-1 유 · 단계 없음) 또는 (3-1 무 · 단계 있음) */
  const noStage = !p.stage || p.stage === '없음'
  const mismatch = wound31.length ? noStage : !noStage

  const print = () =>
    printDoc(
      <PrintPage title="체위변경·욕창예방 기록지" sub={`${resident.name} (${resident.grade}) · ${days[0]} ~ ${days[6]}`}>
        <table className="w-full border-collapse text-[8px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '78px' }}>구분</th>
              {days.map((d) => (
                <th key={d} className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">
                  {DOW[dowIdx(d)]} {Number(d.slice(5, 7))}.{d.slice(8)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TIMES.map((t) => (
              <tr key={t}>
                <th className="border border-neutral-500 px-1 py-0.5 text-left">{t}:00 체위변경</th>
                {days.map((d) => (
                  <td key={d} className="border border-neutral-500 px-1 py-0.5 text-center">{cell(d, t)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <table className="mt-1 w-full border-collapse text-[8.5px]">
          <tbody>
            <tr>
              <th className="w-[90px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">욕창 부위</th>
              <td className="border border-neutral-500 px-1.5 py-1">{p.site || '없음'}</td>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">단계</th>
              <td className="border border-neutral-500 px-1.5 py-1">{p.stage}</td>
              <th className="w-[80px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">사용 도구</th>
              <td className="border border-neutral-500 px-1.5 py-1">{p.tool}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">관찰·조치</th>
              <td className="border border-neutral-500 px-1.5 py-1" colSpan={5}>{p.note || '—'}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1 flex justify-between text-[8px]">
          <span>주간 체위변경 {total}회 · 이행률 {rate}% (2시간 간격 8회 기준)</span>
          <span>담당 {staffName(state, week.author)} · 욕창위험도(Braden) {highRisk}점</span>
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="12-8"
        title="욕창예방 관리"
        desc="2시간 간격 체위변경을 주간 격자에 기록하고, 욕창 부위·단계·예방도구를 관리합니다. 3-1 건강관리 기록지와 같은 주차를 씁니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 체위변경 기록지
            </Btn>
            <Btn variant="primary" onClick={() => setEditing(!editing)} disabled={!canEdit}>
              <Icon.check className="h-4 w-4" /> {editing ? '수정 끝내기' : '수정'}
            </Btn>
          </>
        }
      />

      <DocToolbar
        editing={editing}
        hasData={total > 0 || !!p.site}
        onEdit={() => setEditing(true)}
        onSave={() => {
          setEditing(false)
          setFlash('체위변경·욕창 기록을 저장했습니다.')
        }}
        onCancel={() => setEditing(false)}
        onPrint={print}
        editable={canEdit}
        lockReason="간호 직책만 수정할 수 있습니다."
        meta={
          <>
            <span>수급자 <b className="text-ink-800">{resident.name}</b></span>
            <span>Braden <b className="num text-ink-800">{highRisk}</b>점 {highRisk <= 18 ? '(고위험)' : ''}</span>
          </>
        }
      />

      {/* 3-1 간호기록지 연동 — 같은 주에 간호기록지가 적은 욕창 여부·체위변경 */}
      <div
        data-31-link
        className={cn(
          'mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-3.5 py-2.5',
          mismatch ? 'border-danger-200 bg-danger-50/50' : 'border-ink-200 bg-white',
        )}
      >
        <span className="flex items-center gap-1.5 text-[13px] font-extrabold text-ink-800">
          <Icon.doc className="h-3.5 w-3.5 text-brand-600" /> 3-1 간호기록지 연동
          <span className="rounded bg-white px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700 ring-1 ring-ink-200">3-2 ↔ 3-1</span>
        </span>
        <span className="text-[12.5px] text-ink-700">
          욕창 여부{' '}
          {wound31.length ? (
            <b className="text-danger-700">유 ({wound31.map((d) => `${Number(d.slice(5, 7))}.${d.slice(8)}`).join('·')})</b>
          ) : (
            <b className="text-ink-700">무</b>
          )}
        </span>
        <span className="text-[12.5px] text-ink-700">
          체위변경 <b className="text-ink-700">변경 확인 {pos31.length}일</b>
          {none31.length ? <span className="text-ink-600"> · 해당 없음 {none31.length}일</span> : null}
        </span>
        {mismatch ? (
          <span className="rounded-md bg-danger-600 px-1.5 py-[2px] text-[11.5px] font-bold text-white">
            {noStage ? "간호기록지에 욕창 '유' — 아래에서 부위·단계를 등록하세요" : `간호기록지 욕창 '무' — 단계 ${p.stage}와 서로 다릅니다`}
          </span>
        ) : null}
        <button
          onClick={() => go('nurse')}
          className="ml-auto flex items-center gap-0.5 rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11.5px] font-bold text-ink-800 transition hover:border-brand-300 hover:text-brand-700"
        >
          3-1 간호기록지 <Icon.chevron className="h-3 w-3" />
        </button>
      </div>

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="주간 체위변경" value={total} unit="회" tone="brand" />
        <Stat label="이행률" value={rate} unit="%" tone={rate >= 80 ? 'brand' : 'warn'} />
        <Stat label="욕창 단계" value={p.stage.replace(/\(.*\)/, '')} tone={p.stage === '없음' ? 'brand' : 'danger'} />
        <Stat label="예방 도구" value={p.tool} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2.5">
          <div className="flex items-center gap-1">
            <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">{days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}</span>
            <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
          </div>
          <Badge tone={editing ? 'warn' : 'gray'}>{editing ? '체크하려면 칸을 누르세요' : '조회 모드'}</Badge>
          <span className="ml-auto text-[12.5px] text-ink-600">목표 {goal}회 · 08~22시 2시간 간격</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr>
                <th className="w-[118px] border-b border-r border-ink-200 bg-white px-2 py-2 text-left text-[12px] font-semibold text-ink-700">시간</th>
                {days.map((d) => (
                  <th key={d} className={cn('border-b border-l border-ink-100 py-1.5 text-center text-[12px] font-bold', d === todayISO() ? 'bg-brand-50 text-brand-700' : 'text-ink-700')}>
                    {DOW[dowIdx(d)]} <span className="num text-[11px] font-normal text-ink-600">{d.slice(5).replace('-', '.')}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TIMES.map((t) => (
                <tr key={t}>
                  <th className="border-b border-r border-ink-100 bg-white px-2 py-1 text-left text-[13px] font-semibold text-ink-700">{t}:00</th>
                  {days.map((d) => {
                    const on = !!cell(d, t)
                    return (
                      <td key={d} className="border-b border-l border-ink-100 p-0 text-center">
                        <button
                          disabled={!editing}
                          onClick={() => toggle(d, t)}
                          className={cn('grid h-9 w-full place-items-center text-[14px] font-bold transition', on ? 'bg-brand-50 text-brand-700' : editing ? 'hover:bg-ink-50' : '')}
                        >
                          {on ? '✓' : <span className="text-ink-200">·</span>}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 border-t border-ink-200 p-4 sm:grid-cols-4">
          <Field label="욕창 부위">
            {editing ? <Inp value={p.site} onChange={(v) => setPressure({ site: v })} placeholder="천골부, 우 둔부 등" /> : <span className="text-[13.5px] font-semibold text-ink-800">{p.site || '없음'}</span>}
          </Field>
          <Field label="단계">
            {editing ? (
              <Pick value={p.stage} ariaLabel="욕창 단계" size="sm" onPick={(v) => setPressure({ stage: v })} options={STAGE_OPTS} />
            ) : (
              <Badge tone={p.stage === '없음' ? 'brand' : 'danger'}>{p.stage}</Badge>
            )}
          </Field>
          <Field label="예방 도구">
            {editing ? (
              <Pick value={p.tool} ariaLabel="예방 도구" size="sm" onPick={(v) => setPressure({ tool: v })} options={TOOL_OPTS} />
            ) : (
              <span className="text-[13.5px] font-semibold text-ink-800">{p.tool}</span>
            )}
          </Field>
          <Field label="담당자">
            <span className="text-[13.5px] font-semibold text-ink-800">{state.staff.find((s) => s.id === week.author)?.name ?? week.author}</span>
          </Field>
          <Field label="관찰·조치" className="sm:col-span-4">
            {editing ? (
              <Inp value={p.note} onChange={(v) => setPressure({ note: v })} placeholder="발적 여부, 드레싱 교체, 피부 상태 변화 등" />
            ) : (
              <p className="whitespace-pre-line rounded-lg bg-ink-50 px-3 py-2 text-[13px] leading-relaxed text-ink-700">{p.note || '기록 없음'}</p>
            )}
          </Field>
        </div>
      </Card>

      <div className="mt-3">
        <Banner tone={highRisk <= 18 ? 'warn' : 'blue'}>
          Braden 점수 {highRisk}점{highRisk <= 18 ? '으로 체위변경 대상자입니다. 2시간 간격 체위변경과 피부 관찰을 유지하세요.' : '은 위험 범위가 아닙니다. 상태 변화 시 재사정하세요.'}{' '}
          이 기록은 <b>지표 21 욕창 예방</b>·<b>지표 22 피부 관리</b>의 근거가 됩니다.
        </Banner>
      </div>
    </>
  )
}
