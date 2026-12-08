import { hasRole } from '../lib/permissions'
import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, MultiChips, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { polish } from '../lib/ai'
import { addDays, dowIdx, fmtKo, startOfWeek, weekDates, DOW, todayISO } from '../lib/date'
import type { AppState, ProgramLog } from '../lib/types'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { SealImg } from '../components/Seal'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { cn } from '../lib/cn'

const groupMembers = (group: string, ids: string[]) =>
  group === '전체'
    ? ids
    : group === 'A그룹'
      ? ids.slice(0, 3)
      : group === 'B그룹'
        ? ids.slice(3, 6)
        : ids.slice(6, 9)

export function ProgRecPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  const [editing, setEditing] = useState<{ schedId: string; date: string } | null>(null)
  const [log, setLog] = useState<ProgramLog | null>(null)
  const [ai, setAi] = useState(false)
  const [preview, setPreview] = useState<PreviewDoc[] | null>(null)

  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const allIds = state.residents.map((r) => r.id)

  const rows = useMemo(() => {
    const out: { schedId: string; date: string; time: string; group: string; place: string; lead: string; programId: string }[] = []
    state.programScheds.forEach((s) => {
      days.forEach((date) => {
        if (dowIdx(date) === s.dowIdx) out.push({ schedId: s.id, date, time: s.time, group: s.group, place: s.place, lead: s.lead, programId: s.programId })
      })
    })
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  }, [state.programScheds, days])

  const programOf = (id: string) => state.programs.find((p) => p.id === id)
  const logOf = (schedId: string, date: string) => state.programLogs[`${schedId}|${date}`]
  const written = rows.filter((r) => logOf(r.schedId, r.date)?.done).length

  const openLog = (schedId: string, date: string) => {
    const row = rows.find((r) => r.schedId === schedId && r.date === date)
    const existing = logOf(schedId, date)
    setEditing({ schedId, date })
    setLog(
      existing ?? {
        content: '',
        participants: row ? groupMembers(row.group, allIds) : [],
        special: '',
        author: row?.lead ?? '직7',
        done: false,
      },
    )
  }

  const saveLog = () => {
    if (!editing || !log) return
    update((d) => {
      d.programLogs[`${editing.schedId}|${editing.date}`] = { ...log, done: true }
    })
    setEditing(null)
    setLog(null)
    setFlash('프로그램 일지를 저장했습니다.')
  }

  const print = () =>
    printDoc(
      <PrintPage title="프로그램 운영기록지" sub={`${fmtKo(days[0])} ~ ${fmtKo(days[6])}`}>
        <PrintTable
          head={['제공일', '시간', '프로그램', '그룹', '장소', '진행자', '참여', '일지']}
          rows={rows.map((r) => {
            const l = logOf(r.schedId, r.date)
            return [fmtKo(r.date), r.time, programOf(r.programId)?.name ?? '', r.group, r.place, r.lead, l?.participants.length ?? 0, l?.done ? '작성' : '미작성']
          })}
        />
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="프로그램"
        title="프로그램 제공기록"
        desc="5-1 일정에서 생성된 회차별로 참여 수급자와 일지를 기록합니다. 일지가 없으면 운영기록지에 미작성으로 남습니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 운영기록지
            </Btn>
            <Btn onClick={() => setPreview(programDocs(state, days))}>
              <Icon.doc className="h-4 w-4" /> 계획→수행→평가 3단 문서
            </Btn>
            <Btn variant="primary" onClick={() => setFlash('프로그램 기록을 저장했습니다. (자동 저장)')}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      />

      <TierDocsForScreen screen="progRec" />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="이번 주 회차" value={rows.length} unit="건" />
        <Stat label="일지 작성" value={written} unit="건" tone="brand" />
        <Stat label="미작성" value={rows.length - written} unit="건" tone={rows.length - written ? 'warn' : 'brand'} />
        <Stat label="참여 기록" value={rows.reduce((a, r) => a + (logOf(r.schedId, r.date)?.participants.length ?? 0), 0)} unit="명" tone="blue" />
      </div>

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
          <Badge tone="gray">일정 {state.programScheds.length}종</Badge>
        </div>

        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse">
              <thead>
                <tr className="border-b border-ink-200 text-left text-[12.5px] text-ink-700">
                  <th className="w-[92px] px-3 py-2 font-semibold">제공일</th>
                  <th className="w-[60px] px-2 py-2 font-semibold">시간</th>
                  <th className="w-[68px] px-2 py-2 font-semibold">유형</th>
                  <th className="px-2 py-2 font-semibold">프로그램</th>
                  <th className="w-[80px] px-2 py-2 font-semibold">그룹</th>
                  <th className="w-[92px] px-2 py-2 font-semibold">장소</th>
                  <th className="w-[70px] px-2 py-2 font-semibold">진행자</th>
                  <th className="w-[80px] px-2 py-2 font-semibold">참여</th>
                  <th className="w-[92px] px-2 py-2 font-semibold">일지</th>
                  <th className="w-[64px] px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const p = programOf(r.programId)
                  const l = logOf(r.schedId, r.date)
                  const isToday = r.date === todayISO()
                  return (
                    <tr key={`${r.schedId}-${r.date}`} className={cn('border-b border-ink-100 hover:bg-ink-50/40', isToday && 'bg-brand-50/40')}>
                      <td className="px-3 py-2 text-[13.5px] font-semibold text-ink-800">
                        {fmtKo(r.date)}
                        {isToday ? <span className="ml-1 text-[11px] text-brand-600">오늘</span> : null}
                      </td>
                      <td className="num px-2 py-2 text-[13.5px] text-ink-800">{r.time}</td>
                      <td className="px-2 py-2">
                        <Badge tone="blue">{p?.type}</Badge>
                      </td>
                      <td className="px-2 py-2 text-[13.5px] font-medium text-ink-800">{p?.name}</td>
                      <td className="px-2 py-2 text-[13px] text-ink-800">{r.group}</td>
                      <td className="px-2 py-2 text-[13px] text-ink-700">{r.place}</td>
                      <td className="px-2 py-2 text-[13px] text-ink-800">{r.lead}</td>
                      <td className="px-2 py-2 text-[13px] text-ink-800">{l ? `${l.participants.length}명` : '-'}</td>
                      <td className="px-2 py-2">
                        <Badge tone={l?.done ? 'brand' : 'warn'}>{l?.done ? '작성' : '미작성'}</Badge>
                      </td>
                      <td className="px-2 py-2">
                        <Btn size="xs" onClick={() => openLog(r.schedId, r.date)}>
                          {l?.done ? '조회' : '작성'}
                        </Btn>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4">
            <Banner tone="warn">이번 주 프로그램 일정이 없습니다. 5-2에서 일정을 먼저 등록해 주세요.</Banner>
          </div>
        )}
      </Card>

      <Modal
        open={editing !== null}
        onClose={() => {
          setEditing(null)
          setLog(null)
        }}
        title="프로그램 일지"
        sub={editing ? `${fmtKo(editing.date)} · ${programOf(rows.find((r) => r.schedId === editing.schedId)?.programId ?? '')?.name ?? ''}` : ''}
        size="lg"
        footer={
          <>
            <Btn
              onClick={() => {
                setEditing(null)
                setLog(null)
              }}
            >
              닫기
            </Btn>
            <Btn variant="primary" onClick={saveLog}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {log ? (
          <div className="grid gap-3">
            <Field
              label="일지 내용"
              right={<AIBtn label="AI 다듬기" onClick={() => setAi(true)} />}
            >
              <Area
                value={log.content}
                onChange={(v) => setLog({ ...log, content: v })}
                rows={4}
                placeholder="예) 실버체조 30분. 상체 스트레칭 후 의자 체조. 박종수 어지럼 호소해 10분 휴식."
              />
            </Field>
            <Field label={`참여 수급자 (${log.participants.length}명)`}>
              <MultiChips
                options={allIds}
                values={log.participants}
                onToggle={(v) =>
                  setLog({ ...log, participants: log.participants.includes(v) ? log.participants.filter((x) => x !== v) : [...log.participants, v] })
                }
              />
            </Field>
            <Field label="특이사항">
              <Inp value={log.special} onChange={(v) => setLog({ ...log, special: v })} placeholder="참여 태도·건강 변화" />
            </Field>
            <Field label="작성자">
              <Inp value={log.author} onChange={(v) => setLog({ ...log, author: v })} />
            </Field>
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
              <span className="text-[12.5px] font-semibold text-ink-700">이전 회차 불러오기</span>
              <button
                type="button"
                onClick={() => {
                  if (!editing) return
                  const entries = Object.entries(state.programLogs)
                    .filter(([k, l]) => l.done && k.split('|')[0] === editing.schedId && k.split('|')[1] < editing.date)
                    .sort((a, b) => a[0].localeCompare(b[0]))
                  const lastEntry = entries.at(-1)?.[1]
                  if (!lastEntry) {
                    setFlash('같은 프로그램의 이전 회차 일지가 없습니다.')
                    return
                  }
                  setLog({ ...log, content: lastEntry.content, special: lastEntry.special })
                  setFlash('직전 회차 일지 내용을 불러왔습니다. 오늘 내용으로 고쳐 주세요.')
                }}
                className="rounded-md border border-ink-200 bg-white px-2 py-[3px] text-[12px] font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
              >
                직전 회차 내용·특이사항
              </button>
            </div>
            <Banner tone="blue">
              그룹({rows.find((r) => r.schedId === editing?.schedId)?.group}) 구성원이 기본 선택됩니다. 참여하지 않은 수급자는 해제해 주세요.
            </Banner>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai}
        title="프로그램 일지 다듬기"
        before={log?.content ?? ''}
        after={polish(log?.content ?? '', 'record')}
        onApply={(v) => {
          if (log) setLog({ ...log, content: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />

      <DocPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        docs={preview ?? []}
        title="프로그램 3단 문서 미리보기"
        sub="계획서 → 수행일지 → 결과평가서를 확인하고 인쇄하거나 PDF로 저장하세요."
      />
    </>
  )
}


/* ── 5-2 프로그램 3단 문서: 계획서 → 수행일지 → 결과평가서 ── */
function programDocs(state: AppState, days: string[]): PreviewDoc[] {
  const programOf = (id: string) => state.programs.find((p) => p.id === id)
  const rows = state.programScheds
    .flatMap((s) =>
      days
        .filter((d) => dowIdx(d) === s.dowIdx)
        .map((d) => ({ s, d, log: state.programLogs[`${s.id}|${d}`] })),
    )
    .sort((a, b) => (a.d + a.s.time).localeCompare(b.d + b.s.time))
  const done = rows.filter((r) => r.log?.done)
  const participants = Array.from(new Set(rows.flatMap((r) => r.log?.participants ?? [])))
  const rate = rows.length ? Math.round((done.length / rows.length) * 100) : 0
  const specials = rows.map((r) => r.log?.special).filter(Boolean) as string[]
  const typeOf = (id: string) => programOf(id)?.type ?? '기타'
  const types = ['신체', '인지', '정서', '사회', '기능회복', '기타']
  const byType = types.map((t) => {
    const hit = rows.filter((r) => typeOf(r.s.programId) === t)
    return { t, count: hit.length, done: hit.filter((r) => r.log?.done).length }
  })
  const byResident = state.residents
    .map((r) => ({ r, count: done.filter((x) => x.log?.participants.includes(r.id)).length }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
  const range = `${days[0]} ~ ${days[6]}`
  const todayKo = `${new Date().getFullYear()}. ${new Date().getMonth() + 1}. ${new Date().getDate()}.`
  const th = 'border border-neutral-500 bg-neutral-100 px-1 py-0.5'
  const td = 'border border-neutral-500 px-1 py-0.5'

  const plan: PreviewDoc = {
    name: '프로그램 운영 계획서',
    hint: '이번 주 일정표를 그대로 계획서로 만듭니다. 회차·대상·장소·준비물이 들어갑니다.',
    node: (
      <PrintPage title="프로그램 운영 계획서" sub={`${range} · ${state.orgInfo.name}`} seal={['org']}>
        <table className="w-full border-collapse text-[8.6px]">
          <thead>
            <tr>
              <th className={th}>요일</th>
              <th className={th}>시간</th>
              <th className={th}>프로그램</th>
              <th className={th}>유형</th>
              <th className={th}>대상</th>
              <th className={th}>장소</th>
              <th className={th}>진행</th>
              <th className={th}>준비물</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.s.id}-${r.d}`}>
                <td className={`${td} text-center`}>{DOW[dowIdx(r.d)]}</td>
                <td className={`${td} text-center`}>{r.s.time}</td>
                <td className={td}>{programOf(r.s.programId)?.name}</td>
                <td className={`${td} text-center`}>{typeOf(r.s.programId)}</td>
                <td className={`${td} text-center`}>{r.s.group}</td>
                <td className={td}>{r.s.place}</td>
                <td className={`${td} text-center`}>{r.s.lead}</td>
                <td className={td}>{programOf(r.s.programId)?.prep || '-'}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={8} className={`${td} py-2 text-center`}>이번 주 일정이 없습니다.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        <div className="mt-2 text-[10px] leading-relaxed">
          <b>운영 방침</b> 수급자의 신체·인지·정서 기능 유지와 사회적 교류를 위해 유형별 프로그램을 주 5회 이상 제공하며, 참여 태도와 건강 변화를 회차별 일지에 기록한다.
          <br />
          <b>안전 관리</b> 이동이 어려운 수급자는 진행자와 보조 인력이 함께 이동을 돕고, 프로그램 전후 건강 상태를 확인한다.
        </div>
        <div className="mt-5 flex justify-end gap-8 pr-4 text-[10.5px]">
          <div>담당자 {state.staff.find((s) => hasRole(s, '사회복지사'))?.name ?? '김병조'}</div>
          <div>시설장 {state.orgInfo.director}</div>
        </div>
      </PrintPage>
    ),
  }

  const 수행일지: PreviewDoc = {
    name: '프로그램 수행일지',
    hint: '회차별 일지·참여자·특이사항을 모아 수행일지로 만듭니다. 미실시 회차는 사유를 적을 수 있습니다.',
    node: (
      <PrintPage title="프로그램 수행일지" sub={`${range} · ${state.orgInfo.name}`} seal={['org']} wide>
        <div className="mb-1.5 text-[10px]">
          계획 {rows.length}회차 · 실시 {done.length}회차 · 이행률 {rate}% · 참여 수급자 {participants.length}명
        </div>
        <table className="w-full border-collapse text-[8.4px]">
          <thead>
            <tr>
              <th className={th}>일자</th>
              <th className={th}>시간</th>
              <th className={th}>프로그램</th>
              <th className={th}>유형</th>
              <th className={th}>장소</th>
              <th className={th}>진행</th>
              <th className={th}>참여 인원</th>
              <th className={th}>일지 내용</th>
              <th className={th}>특이사항</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.s.id}-${r.d}`}>
                <td className={`${td} text-center`}>{r.d}</td>
                <td className={`${td} text-center`}>{r.s.time}</td>
                <td className={td}>{programOf(r.s.programId)?.name}</td>
                <td className={`${td} text-center`}>{typeOf(r.s.programId)}</td>
                <td className={td}>{r.s.place}</td>
                <td className={`${td} text-center`}>{r.s.lead}</td>
                <td className={`${td} text-center`}>{r.log?.done ? `${r.log.participants.length}명` : '미실시'}</td>
                <td className={td}>{r.log?.done ? r.log.content || '-' : '—'}</td>
                <td className={td}>{r.log?.special || '-'}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={9} className={`${td} py-2 text-center`}>이번 주 일정이 없습니다.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        <div className="mt-2 text-[10px] leading-relaxed">
          작성 요령: 실시하지 못한 회차는 사유(인력·건강·날씨)를 특이사항에 적고, 참여하지 않은 수급자는 개별 격려 내용을 남깁니다.
        </div>
        <div className="mt-5 flex justify-end gap-8 pr-4 text-[10.5px]">
          <div>작성자 ______________</div>
          <div>시설장 ______________</div>
        </div>
      </PrintPage>
    ),
  }

  const 평가서: PreviewDoc = {
    name: '프로그램 결과평가서',
    hint: '이행률·참여율을 자동 계산하고 종합평가 문구를 만들어 넣습니다. 저장된 내용을 확인한 뒤 인쇄하세요.',
    node: (
      <PrintPage title="프로그램 결과평가서" sub={`${range} · ${state.orgInfo.name}`} seal={['org', 'rep']}>
        <div className="mb-2 rounded border border-neutral-400 px-2 py-1.5 text-[10px] leading-relaxed">
          <b>1. 운영 개요</b> 이번 주 프로그램 계획 {rows.length}회차 중 {done.length}회차를 실시하여 이행률 {rate}%를 기록하였다.
          참여 수급자는 총 {participants.length}명이며, 회차별 참여 인원과 일지 내용은 수행일지에 기록되어 있다.
        </div>
        <div className="mb-1 text-[10.5px] font-bold">2. 유형별 이행률</div>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className={th}>유형</th>
              <th className={th}>계획 회차</th>
              <th className={th}>실시 회차</th>
              <th className={th}>이행률</th>
            </tr>
          </thead>
          <tbody>
            {byType.filter((b) => b.count).map((b) => (
              <tr key={b.t}>
                <td className={`${td} text-center`}>{b.t}</td>
                <td className={`${td} text-center`}>{b.count}</td>
                <td className={`${td} text-center`}>{b.done}</td>
                <td className={`${td} text-center`}>{b.count ? Math.round((b.done / b.count) * 100) : 0}%</td>
              </tr>
            ))}
            <tr>
              <th className={th}>합계</th>
              <td className={`${td} text-center`}>{rows.length}</td>
              <td className={`${td} text-center`}>{done.length}</td>
              <td className={`${td} text-center`}>{rate}%</td>
            </tr>
          </tbody>
        </table>

        <div className="mb-1 mt-3 text-[10.5px] font-bold">3. 수급자별 참여</div>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className={th}>수급자</th>
              <th className={th}>참여 횟수</th>
              <th className={th}>참여율</th>
              <th className={th}>비고</th>
            </tr>
          </thead>
          <tbody>
            {byResident.length ? (
              byResident.map(({ r, count }) => (
                <tr key={r.id}>
                  <td className={`${td} text-center`}>{r.name}</td>
                  <td className={`${td} text-center`}>{count}</td>
                  <td className={`${td} text-center`}>{done.length ? Math.round((count / done.length) * 100) : 0}%</td>
                  <td className={td}>{count === 1 ? '참여 독려 필요' : '-'}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className={`${td} py-2 text-center`}>참여 기록이 없습니다.</td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="mt-3 space-y-1 border border-neutral-400 px-2 py-1.5 text-[10px] leading-relaxed">
          <p>
            <b>4. 평가</b>{' '}
            {rate >= 90
              ? '계획 대비 이행률이 높고 참여도 양호하여 현재 운영 방식을 유지한다.'
              : '일부 회차가 미실시되어 다음 주 일정을 조정하고, 참여 저조 수급자는 개별 격려한다.'}
          </p>
          <p>
            <b>5. 참여 특이사항</b> {specials.length ? specials.join(' / ') : '특이사항 없이 운영되었다.'}
          </p>
          <p>
            <b>6. 개선·향후 계획</b> 참여율이 낮은 프로그램은 시간대·그룹을 조정하고, 보호자 요청(주말 프로그램 등)을 다음 달 계획에 반영한다.
            프로그램 전후 건강 상태 확인을 강화한다.
          </p>
        </div>
        <div className="mt-5 flex items-end justify-between text-[10.5px]">
          <div>평가일 {todayKo}</div>
          <div className="text-center">
            <div className="mb-1">작성자 {state.staff.find((s) => hasRole(s, '사회복지사'))?.name ?? '김병조'} (서명)</div>
            <div className="flex justify-center gap-4">
              <SealImg kind="org" size={44} />
              <SealImg kind="rep" size={44} />
            </div>
            <div className="mt-0.5 text-[8.5px] text-neutral-600">아름다운요양원장</div>
          </div>
        </div>
      </PrintPage>
    ),
  }

  return [plan, 수행일지, 평가서]
}
