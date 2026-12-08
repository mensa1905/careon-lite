import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Area, MultiChips, Pick, Sel } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import {  access, rolesTextOf, staffLabel } from '../lib/permissions'
import { fmtKo, todayISO } from '../lib/date'
import { useBackClose } from '../lib/historyNav'
import { PHYSICAL_METHODS, OCCUPATIONAL_METHODS } from '../lib/therapy'
import { PrintPage } from '../components/PrintDocs'
import type { TherapyEval, TherapySched } from '../lib/types'
import { staffName } from '../lib/office'

const PHYSICAL = PHYSICAL_METHODS
const OCCUPATIONAL = OCCUPATIONAL_METHODS
const DOW = ['월', '화', '수', '목', '금', '토', '일']

const blankEval = (rid: string): TherapyEval => ({
  rid,
  date: todayISO(),
  disorder: '',
  periodFrom: todayISO(),
  periodTo: '',
  strength: '',
  basicMotion: '',
  physical: [],
  adl: '',
  occupational: [],
  author: '직3',
  memo: '',
  freq: '3',
  minutes: '30',
  therapist: '직4',
})

export function TherapyEvalPage() {
  const { state, rid, update, setFlash, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const source = state.therapyEvals[rid] ?? blankEval(rid)
  const [draft, setDraft] = useState<TherapyEval>(source)
  const [newSched, setNewSched] = useState<TherapySched | null>(null)
  /* 뒤로가기 한 번 = 이 일정 창 닫기 */
  useBackClose(newSched !== null, () => setNewSched(null))
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(rid, editing, gate.cancel)

  useEffect(() => {
    setDraft(state.therapyEvals[rid] ?? blankEval(rid))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rid])

  const scheds = state.therapyScheds.filter((s) => s.rid === rid)
  const savedEval = state.therapyEvals[rid]

  const saveEval = () => {
    update((d) => {
      d.therapyEvals[rid] = draft
    })
    gate.save()
    setFlash('물리(작업)치료 평가를 저장했습니다.')
  }

  const cancelEval = () => {
    gate.cancel()
    setDraft(state.therapyEvals[rid] ?? blankEval(rid))
  }

  const saveSched = () => {
    if (!newSched) return
    update((d) => {
      const i = d.therapyScheds.findIndex((s) => s.id === newSched.id)
      if (i >= 0) d.therapyScheds[i] = newSched
      else d.therapyScheds.push(newSched)
    })
    setNewSched(null)
    setFlash('치료 일정을 저장했습니다.')
  }

  const nameOf = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? (id || '—')

  /* 공단 서식 — 평가 내용 + 주간 일정 + 결재란 */
  const print = () =>
    printDoc(
      <PrintPage title="물리(작업)치료 평가서 및 실시계획" sub={`${state.orgInfo.name} · ${resident.name} (${resident.grade})`} seal={['org']}>
        <table className="w-full border-collapse text-[10.5px] leading-snug">
          <tbody>
            {[
              ['평가일', draft.date],
              ['치료기간', `${draft.periodFrom} ~ ${draft.periodTo || '—'}`],
              ['운동장애', draft.disorder],
              ['근력평가', draft.strength],
              ['기본동작평가', draft.basicMotion],
              ['ADL 수행능력', draft.adl],
              ['물리치료 방법', draft.physical.join(' · ')],
              ['작업치료 방법', draft.occupational.join(' · ')],
              ['치료주기', `주 ${draft.freq || '—'}회 · 1회 ${draft.minutes || '—'}분`],
              ['담당 치료사', nameOf(draft.therapist || draft.author)],
              ['비고', draft.memo],
            ].map(([label, value]) => (
              <tr key={label}>
                <th className="w-[92px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">{label}</th>
                <td className="border border-neutral-500 px-2 py-1">{value || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mb-1 mt-2 border-l-[3px] border-black pl-1.5 text-[11.5px] font-bold">주간 치료 일정</div>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              {['요일', '시간', '치료방법', '담당'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scheds.map((x) => (
              <tr key={x.id}>
                <td className="border border-neutral-500 px-1.5 py-1">{DOW[x.dowIdx]}요일</td>
                <td className="num border border-neutral-500 px-1.5 py-1">{x.time}</td>
                <td className="border border-neutral-500 px-1.5 py-1">{x.method}</td>
                <td className="border border-neutral-500 px-1.5 py-1">{nameOf(x.staffId)}</td>
              </tr>
            ))}
            {!scheds.length ? (
              <tr>
                <td className="border border-neutral-500 px-1.5 py-2 text-center" colSpan={4}>
                  등록된 일정이 없습니다.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.4px] leading-relaxed">
          · 주간 일정에 따라 5-2 물리(작업)치료 제공기록에 일자별 기록을 남깁니다.
          <br />· 이 평가서는 시제품 화면에서 출력한 예시이며 실제 평가·청구 제출용이 아닙니다.
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="5-1"
        title="평가·일정"
        desc="평가를 작성해 치료방법을 정하고, 그 방법으로 주간 일정을 만듭니다. 5-2 제공기록은 이 일정에서 생성됩니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 평가·일정 출력
            </Btn>
            <Badge tone={savedEval ? 'brand' : 'warn'}>{savedEval ? `평가일 ${savedEval.date}` : '평가 미작성'}</Badge>
          </>
        }
      />

      <DocToolbar
        editing={editing}
        hasData={Boolean(savedEval)}
        onEdit={() => gate.begin()}
        onSave={saveEval}
        onCancel={cancelEval}
        editLabel={savedEval ? '수정' : '작성'}
        editable={savedEval ? access(state, 'therEval', draft.author).canEdit : access(state, 'therEval').canWrite}
        lockReason={`본인 작성 문서만 수정할 수 있습니다 — 작성자 ${staffName(state, draft.author)} (현재 ${access(state, 'therEval').me?.name}).`}
        meta={<span>{resident.name} · {resident.grade}</span>}
        extra={
          editing ? (
            <Btn size="sm" onClick={() => setNewSched({ id: `th${Date.now()}`, rid, dowIdx: 1, time: '11:00', method: draft.physical[0] ?? '보행훈련', staffId: draft.therapist || resident.staffId })}>
              <Icon.plus className="h-3.5 w-3.5" /> 일정 추가
            </Btn>
          ) : null
        }
      />

      {!savedEval ? (
        <div className="mb-3">
          <Banner tone="warn">
            {resident.name}의 물리(작업)치료 평가가 아직 없습니다. 케어포는 이 상태에서 일정 저장을 거부했지만, 여기서는 평가 없이도
            일정을 만들 수 있고 일정에 '평가 미작성' 배지가 표시됩니다.
          </Banner>
        </div>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHead
            title="물리(작업)치료 평가"
            sub={`${resident.name} · ${resident.grade}`}
            icon={<Icon.doc />}
            right={savedEval ? <Badge tone="brand">평가일 {savedEval.date}</Badge> : <Badge tone="warn">미작성</Badge>}
          />
          <FormGate editing={editing} className="grid gap-3 p-5 sm:grid-cols-2">
            <Field label="운동장애" className="sm:col-span-2">
              <Area value={draft.disorder} onChange={(v) => setDraft({ ...draft, disorder: v })} rows={2} placeholder="예) 보행 장애(균형 저하), 좌측 편마비" />
            </Field>
            <Field label="평가일">
              {editing ? <Inp type="date" value={draft.date} onChange={(v) => setDraft({ ...draft, date: v })} /> : <span className="num text-[13px] font-semibold text-ink-800">{draft.date}</span>}
            </Field>
            <Field label="치료기간">
              {editing ? (
                <div className="flex items-center gap-1.5">
                  <Inp type="date" value={draft.periodFrom} onChange={(v) => setDraft({ ...draft, periodFrom: v })} />
                  <span className="text-ink-600">~</span>
                  <Inp type="date" value={draft.periodTo} onChange={(v) => setDraft({ ...draft, periodTo: v })} />
                </div>
              ) : (
                <span className="num text-[13px] font-semibold text-ink-800">{draft.periodFrom} ~ {draft.periodTo || '—'}</span>
              )}
            </Field>
            <Field label="근력평가">
              <Inp value={draft.strength} onChange={(v) => setDraft({ ...draft, strength: v })} placeholder="MMT 4-/5" />
            </Field>
            <Field label="ADL 수행능력">
              <Inp value={draft.adl} onChange={(v) => setDraft({ ...draft, adl: v })} placeholder="식사 독립, 이동 부분 도움" />
            </Field>
            <Field label="기본동작평가" className="sm:col-span-2">
              <Area value={draft.basicMotion} onChange={(v) => setDraft({ ...draft, basicMotion: v })} rows={2} />
            </Field>
            <Field label="치료 주기">
              <div className="flex items-center gap-1.5">
                <Pick
                  value={draft.freq ?? ''}
                  ariaLabel="주당 치료 횟수"
                  size="sm"
                  options={['1', '2', '3', '4', '5'].map((n) => ({ value: n, label: `${n}회` }))}
                  onPick={(v) => setDraft({ ...draft, freq: v })}
                />
              </div>
            </Field>
            <Field label="1회 치료시간">
              <Pick
                value={draft.minutes ?? ''}
                ariaLabel="1회 치료시간"
                size="sm"
                options={['20', '30', '40', '50'].map((n) => ({ value: n, label: `${n}분` }))}
                onPick={(v) => setDraft({ ...draft, minutes: v })}
              />
            </Field>
            <Field label="물리치료 방법">
              <MultiChips
                options={PHYSICAL}
                values={draft.physical}
                onToggle={(v) =>
                  setDraft({ ...draft, physical: draft.physical.includes(v) ? draft.physical.filter((x) => x !== v) : [...draft.physical, v] })
                }
              />
            </Field>
            <Field label="작업치료 방법">
              <MultiChips
                options={OCCUPATIONAL}
                values={draft.occupational}
                onToggle={(v) =>
                  setDraft({
                    ...draft,
                    occupational: draft.occupational.includes(v) ? draft.occupational.filter((x) => x !== v) : [...draft.occupational, v],
                  })
                }
              />
            </Field>
            <Field label="작성자">
              <Sel value={draft.author} onChange={(v) => setDraft({ ...draft, author: v })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
            </Field>
            <Field label="담당 치료사">
              <Sel
                value={draft.therapist ?? draft.author}
                onChange={(v) => setDraft({ ...draft, therapist: v })}
                options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
              />
            </Field>
            <Field label="비고">
              <Inp value={draft.memo} onChange={(v) => setDraft({ ...draft, memo: v })} placeholder="주 3회, 회당 30분" />
            </Field>
          </FormGate>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHead
              title="치료 일정"
              sub={`${scheds.length}건 · 주간 반복`}
              icon={<Icon.history />}
              right={
                editing ? (
                  <Btn
                    size="sm"
                    onClick={() => setNewSched({ id: `th${Date.now()}`, rid, dowIdx: 1, time: '11:00', method: draft.physical[0] ?? '보행훈련', staffId: draft.therapist || resident.staffId })}
                  >
                    <Icon.plus className="h-3.5 w-3.5" /> 추가
                  </Btn>
                ) : (
                  <Badge tone="gray">수정에서 변경</Badge>
                )
              }
            />
            <div className="space-y-1.5 p-3">
              {scheds.length ? (
                scheds.map((s) => (
                  <div key={s.id} className="flex items-center gap-2 rounded-xl border border-ink-100 px-2.5 py-2">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-50 text-[12.5px] font-bold text-brand-700">
                      {DOW[s.dowIdx]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-bold text-ink-800">
                        {s.method} <span className="num font-medium text-ink-600">{s.time}</span>
                      </div>
                      <div className="text-[12px] text-ink-600">담당 {staffLabel(state.staff.find((x) => x.id === s.staffId))}</div>
                    </div>
                    {!savedEval ? <Badge tone="warn">평가 미작성</Badge> : null}
                    <button disabled={!editing} onClick={() => setNewSched(s)} className="rounded p-1 text-ink-600 hover:bg-ink-50 hover:text-ink-700 disabled:opacity-0">
                      <Icon.chevron className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              ) : (
                <div className="px-2 py-6 text-center text-[13px] text-ink-600">등록된 일정이 없습니다.</div>
              )}
            </div>
          </Card>

          <Card>
            <CardHead title="선행 사슬" icon={<Icon.alert />} />
            <div className="space-y-1.5 p-4 text-[12.5px] leading-relaxed text-ink-700">
              {['치료방법 등록', '평가 신규작성', '일정 신규작성', '5-2 제공기록'].map((t, i) => (
                <div key={t} className="flex items-center gap-2">
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-ink-100 text-[11px] font-bold text-ink-700">{i + 1}</span>
                  <span className={i === 3 ? 'text-ink-600' : 'font-semibold text-ink-700'}>{t}</span>
                </div>
              ))}
              <p className="pt-1">케어포에서 일정 저장이 거부되던 지점을 배지 안내로 바꿨습니다.</p>
            </div>
          </Card>
        </div>
      </div>

      {newSched ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-900/35 p-4 backdrop-blur-[2px] sm:p-8">
          <div className="animate-pop my-auto w-full max-w-lg rounded-2xl bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <h3 className="text-[16px] font-bold text-ink-900">치료 일정</h3>
              <button onClick={() => setNewSched(null)} className="rounded-lg p-1.5 text-ink-600 hover:bg-ink-50">
                <Icon.close />
              </button>
            </div>
            <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
              <Field label="요일">
                <Pick
                  value={String(newSched.dowIdx)}
                  ariaLabel="요일"
                  size="sm"
                  onPick={(v) => setNewSched({ ...newSched, dowIdx: Number(v) })}
                  options={DOW.map((d, i) => ({ value: String(i), label: d }))}
                />
              </Field>
              <Field label="시간">
                <Inp value={newSched.time} onChange={(v) => setNewSched({ ...newSched, time: v })} />
              </Field>
              <Field label="치료방법">
                <Sel
                  value={newSched.method}
                  onChange={(v) => setNewSched({ ...newSched, method: v })}
                  options={[...draft.physical, ...draft.occupational].map((m) => ({ value: m, label: m }))}
                />
              </Field>
              <Field label="담당">
                <Sel
                  value={newSched.staffId}
                  onChange={(v) => setNewSched({ ...newSched, staffId: v })}
                  options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                />
              </Field>
            </div>
            <div className="flex items-center justify-between border-t border-ink-100 bg-ink-50/60 px-5 py-3">
              {state.therapyScheds.some((s) => s.id === newSched.id) ? (
                <Btn
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    update((d) => {
                      d.therapyScheds = d.therapyScheds.filter((s) => s.id !== newSched.id)
                    })
                    setNewSched(null)
                    setFlash('일정을 삭제했습니다.')
                  }}
                >
                  삭제
                </Btn>
              ) : (
                <span className="text-[12.5px] text-ink-600">{fmtKo(todayISO())} 이후 매주 반복됩니다.</span>
              )}
              <div className="flex gap-1.5">
                <Btn onClick={() => setNewSched(null)}>취소</Btn>
                <Btn variant="primary" onClick={saveSched}>
                  저장
                </Btn>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
