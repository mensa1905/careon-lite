import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Btn, Card, CardHead, Icon, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { polish } from '../lib/ai'
import { addDays, dowIdx, fmtKo, startOfWeek, todayISO, weekDates, DOW } from '../lib/date'
import type { FacilityLog } from '../lib/types'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { DocToolbar } from '../components/DocMode'
import { FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import {  access, rolesTextOf } from '../lib/permissions'
import { shiftMetaOf } from '../lib/workhours'
import { staffName } from '../lib/office'

const blank = (date: string): FacilityLog => ({ date, work: '', note: '', author: '직1' })

export function FacilityPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const [date, setDate] = useState(todayISO())
  const source = state.facility[date] ?? blank(date)
  const [draft, setDraft] = useState<FacilityLog>(source)
  const [ai, setAi] = useState(false)
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(date, editing, gate.cancel)
  const hasData = Boolean(state.facility[date])

  useEffect(() => {
    setDraft(state.facility[date] ?? blank(date))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date])

  const agg = useMemo(() => {
    const alive = state.residents.filter((r) => r.status !== '퇴소')
    const grade = alive.reduce<Record<string, number>>((a, r) => {
      a[r.grade] = (a[r.grade] ?? 0) + 1
      return a
    }, {})
    const ws = startOfWeek(date)
    const week = state.menus[ws]
    const menu = week?.find((w) => w.date === date)?.cell
    const programs = state.programScheds
      .filter((s) => s.dowIdx === dowIdx(date))
      .map((s) => ({ ...s, program: state.programs.find((p) => p.id === s.programId) }))
    const working = state.staff.filter((s) => ['○', '●', '◉', '◐'].includes((state.shifts[s.id] ?? {})[date] ?? ''))
    const bath = alive.filter((r) => r.bathDay === DOW[dowIdx(date)])
    const out = alive.filter((r) => r.status === '외출중')
    const admitted = alive.filter((r) => r.admitDate === date)
    return { alive, grade, menu, programs, working, bath, out, admitted, ws }
  }, [state, date])

  const save = () => {
    update((d) => {
      d.facility[date] = draft
    })
    gate.save()
    setFlash(`${fmtKo(date)} 시설운영일지를 저장했습니다.`)
  }

  const cancel = () => {
    gate.cancel()
    setDraft(state.facility[date] ?? blank(date))
  }

  const print = () =>
    printDoc(
      <PrintPage title="시설운영일지" sub={`${fmtKo(date)} · 아름다운요양원`}>
        <PrintSection title="수급자 현황">
          현인원 {agg.alive.length}명 ({Object.entries(agg.grade)
            .map(([g, n]) => `${g} ${n}`)
            .join(', ')})
          {' · '}남 {agg.alive.filter((r) => r.gender === '남').length}명 / 여 {agg.alive.filter((r) => r.gender === '여').length}명
          {' · '}외출 {agg.out.length}명
        </PrintSection>
        <PrintSection title="금일 식단">
          아침 {agg.menu?.breakfast || '-'} / 점심 {agg.menu?.lunch || '-'} / 저녁 {agg.menu?.dinner || '-'} / 간식{' '}
          {agg.menu?.amSnack || '-'}, {agg.menu?.pmSnack || '-'}
        </PrintSection>
        <PrintSection title="프로그램 일정">
          {agg.programs.length ? agg.programs.map((p) => `${p.time} ${p.program?.name}(${p.group}, ${p.place})`).join(' / ') : '없음'}
        </PrintSection>
        <PrintSection title="근무 현황">
          {agg.working.map((s) => `${s.name}(${rolesTextOf(s)}, ${state.shifts[s.id]?.[date]})`).join(' · ') || '없음'}
        </PrintSection>
        <PrintSection title="목욕자 명단">
          {agg.bath.map((r) => r.name).join(', ') || '없음'}
        </PrintSection>
        <PrintSection title="시설 업무">
          <p className="whitespace-pre-wrap">{draft.work || '-'}</p>
        </PrintSection>
        <PrintSection title="특이사항">
          <p className="whitespace-pre-wrap">{draft.note || '-'}</p>
        </PrintSection>
        <div className="mt-2 flex items-center gap-2 text-[10px]">
          <span>근거: 노인복지법 시행규칙 제22조 제2항 별표 5의 6항 다 · 작성자 {staffName(state, draft.author)}</span>
          {state.signatures[`staff:${draft.author}`] ? (
            <img src={state.signatures[`staff:${draft.author}`].dataUrl} alt="서명" style={{ height: 26 }} />
          ) : null}
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="7-7"
        title="시설운영일지"
        signScope={date}
        desc="수급자 현황·식단·프로그램·외출·근무·목욕이 한 장에 자동으로 모입니다. 사람이 쓰는 칸은 시설업무와 특이사항뿐입니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 시설운영일지 출력
            </Btn>
          </>
        }
      />

      <DocToolbar
        editing={editing}
        hasData={hasData}
        onEdit={() => gate.begin()}
        onSave={save}
        onCancel={cancel}
        canWrite={access(state, 'facility').canWrite}
        canEdit={access(state, 'facility', draft.author).canEdit}
        lockReason={`${access(state, 'facility').roleText}은(는) 이 일지를 ${hasData ? '수정' : '작성'}할 권한이 없습니다 — 작성자 ${staffName(state, draft.author)}. 5-4에서 조정합니다.`}
        meta={<span className="num">{fmtKo(date)}</span>}
      />


      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button onClick={() => setDate(addDays(date, -1))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-50">
          <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
        </button>
        <span className="num text-[13px] font-bold text-ink-900">{fmtKo(date)}</span>
        <button onClick={() => setDate(addDays(date, 1))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 hover:bg-ink-50">
          <Icon.chevron className="h-3.5 w-3.5" />
        </button>
        <Btn size="sm" onClick={() => setDate(todayISO())}>
          오늘
        </Btn>
        <Badge tone="brand">자동 집계</Badge>
        <Badge tone="gray">근거: 노인복지법 시행규칙 별표 5</Badge>
      </div>

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="현인원" value={agg.alive.length} unit="명" tone="brand" />
        <Stat label="외출·외박" value={agg.out.length} unit="명" tone={agg.out.length ? 'warn' : 'gray'} />
        <Stat label="금일 근무" value={agg.working.length} unit="명" tone="blue" />
        <Stat label="목욕 대상" value={agg.bath.length} unit="명" />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHead title="수급자 현황" sub={fmtKo(date)} icon={<Icon.user />} />
          <div className="space-y-2 p-4">
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(agg.grade).map(([g, n]) => (
                <Badge key={g} tone="gray">
                  {g} {n}
                </Badge>
              ))}
              <Badge tone="blue">남 {agg.alive.filter((r) => r.gender === '남').length}</Badge>
              <Badge tone="violet">여 {agg.alive.filter((r) => r.gender === '여').length}</Badge>
            </div>
            <div className="rounded-xl bg-ink-50 p-3 text-[13px] leading-relaxed text-ink-800">
              <div className="mb-1 font-semibold text-ink-700">외출 · 외박 · 진료</div>
              {agg.out.length ? (
                agg.out.map((r) => (
                  <div key={r.id} className="flex justify-between">
                    <span>
                      {r.name} ({r.room})
                    </span>
                    <span className="text-warn-700">외출중</span>
                  </div>
                ))
              ) : (
                <span className="text-ink-600">없음</span>
              )}
              <div className="mt-2 mb-1 font-semibold text-ink-700">입·퇴소</div>
              <span className="text-ink-600">{agg.admitted.length ? agg.admitted.map((r) => `${r.name} 입소`).join(', ') : '없음'}</span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHead title="금일 식단 · 프로그램" icon={<Icon.check />} right={<Badge tone="gray">4-1 / 5-2 자동</Badge>} />
          <div className="space-y-2 p-4 text-[13px]">
            {(
              [
                ['아침', agg.menu?.breakfast],
                ['점심', agg.menu?.lunch],
                ['저녁', agg.menu?.dinner],
                ['간식', `${agg.menu?.amSnack ?? '-'} / ${agg.menu?.pmSnack ?? '-'}`],
              ] as [string, string | undefined][]
            ).map(([k, v]) => (
              <div key={k} className="flex gap-3 border-b border-ink-100 pb-1.5 last:border-0">
                <span className="w-10 shrink-0 font-semibold text-ink-700">{k}</span>
                <span className="text-ink-700">{v || '식단 미등록'}</span>
              </div>
            ))}
            <div className="pt-1">
              <div className="mb-1 font-semibold text-ink-700">프로그램</div>
              {agg.programs.length ? (
                <div className="space-y-1">
                  {agg.programs.map((p) => (
                    <div key={p.id} className="flex items-center gap-2">
                      <span className="num text-[12.5px] font-bold text-ink-600">{p.time}</span>
                      <span className="text-ink-700">{p.program?.name}</span>
                      <Badge tone="blue">{p.group}</Badge>
                      <span className="text-[12px] text-ink-600">{p.place}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span className="text-ink-600">일정 없음</span>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <CardHead title="근무 현황" icon={<Icon.user />} right={<Badge tone="gray">5-2 자동</Badge>} />
          <div className="p-4">
            {agg.working.length ? (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {agg.working.map((s) => {
                  const sym = state.shifts[s.id]?.[date]
                  return (
                    <div key={s.id} className="flex items-center justify-between rounded-lg border border-ink-100 px-2.5 py-1.5">
                      <span className="text-[13.5px] font-semibold text-ink-700">
                        {s.name} <span className="text-[12px] font-normal text-ink-600">{rolesTextOf(s)}</span>
                      </span>
                      <span className="num text-[13px] font-bold text-brand-700">
                        {sym} {shiftMetaOf(s, sym ?? '―').label} · 인정 {shiftMetaOf(s, sym ?? '―').hours}h
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="text-[13px] text-ink-600">오늘 근무자가 등록되어 있지 않습니다.</div>
            )}
            <div className="mt-3 rounded-xl bg-ink-50 p-3 text-[13px]">
              <div className="mb-1 font-semibold text-ink-800">금일 목욕자</div>
              <div className="text-ink-700">{agg.bath.map((r) => `${r.name}(${r.room})`).join(', ') || '없음'}</div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHead
            title="시설 업무 · 특이사항"
            sub="사람이 쓰는 칸"
            icon={<Icon.doc />}
            right={editing ? <AIBtn label="AI 다듬기" onClick={() => setAi(true)} /> : null}
          />
          <div className="grid gap-3 p-4">
            <FormGate editing={editing} className="grid gap-3">
              <Area value={draft.work} onChange={(v) => setDraft({ ...draft, work: v })} rows={4} placeholder="예) 주말 당직. 오전 체온·혈압 측정, 오후 프로그램실 정리." />
              <Area value={draft.note} onChange={(v) => setDraft({ ...draft, note: v })} rows={2} placeholder="특이사항" />
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] font-semibold text-ink-600">작성자</span>
                <Sel
                  value={draft.author}
                  onChange={(v) => setDraft({ ...draft, author: v })}
                  options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                  className="w-[160px] py-1.5 text-[13px]"
                />
              </div>
            </FormGate>
          </div>
        </Card>
      </div>

      <AIDialog
        open={ai}
        title="시설 업무 다듬기"
        before={draft.work}
        after={polish(draft.work, 'record')}
        onApply={(v) => {
          setDraft({ ...draft, work: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />
    </>
  )
}
