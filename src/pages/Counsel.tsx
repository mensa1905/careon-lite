import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { DocToolbar } from '../components/DocMode'
import { FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import {  access, rolesTextOf } from '../lib/permissions'
import { polish } from '../lib/ai'
import { fmtKo } from '../lib/date'
import type { Counsel } from '../lib/types'
import { staffName } from '../lib/office'
import { askConfirm } from '../lib/askConfirm'

const KINDS = ['생활(요양)', '간호', '물리(작업)', '프로그램', '영양(식사)', '행정', '기타']
const METHODS = ['대면', '전화', '문자', '기타']

const empty = (rid: string): Counsel => ({
  id: `c${Date.now()}`,
  rid,
  date: new Date().toISOString().slice(0, 10),
  start: '10:00',
  end: '10:30',
  unavailable: false,
  kind: '생활(요양)',
  staffId: '직4',
  target: '보1',
  relation: '자',
  method: '대면',
  content: '',
  action: '',
  reflected: false,
})

export function CounselPage() {
  const { state, rid, update, setFlash, today } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const list = useMemo(() => state.counsel.filter((c) => c.rid === rid).sort((a, b) => b.date.localeCompare(a.date)), [state.counsel, rid])
  const [draft, setDraft] = useState<Counsel>(() => list[0] ?? empty(rid))
  const [ai, setAi] = useState<null | 'content' | 'action'>(null)
  const isNew = !state.counsel.some((c) => c.id === draft.id)
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(rid, editing, gate.cancel)

  useEffect(() => {
    setDraft(list[0] ?? empty(rid))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rid])

  const half = (c: Counsel) => (Number(c.date.slice(5, 7)) <= 6 ? '상반기' : '하반기')
  const h1 = list.filter((c) => half(c) === '상반기').length
  const h2 = list.filter((c) => half(c) === '하반기').length
  const reflected = list.filter((c) => c.reflected).length

  const save = () => {
    if (!draft.content.trim()) {
      setFlash('상담내용을 입력해 주세요.')
      return
    }
    update((d) => {
      const i = d.counsel.findIndex((c) => c.id === draft.id)
      if (i >= 0) d.counsel[i] = draft
      else d.counsel.unshift({ ...draft, rid })
    })
    gate.save()
    setFlash(isNew ? '상담일지를 등록했습니다.' : '상담일지를 수정했습니다.')
  }

  const cancel = () => {
    gate.cancel()
    setDraft(state.counsel.find((c) => c.id === draft.id) ?? list[0] ?? empty(rid))
  }

  const startNew = () => {
    setDraft(empty(rid))
    gate.begin()
  }

  const remove = async () => {
    if (!await askConfirm('이 상담일지를 삭제할까요?')) return
    update((d) => {
      d.counsel = d.counsel.filter((c) => c.id !== draft.id)
    })
    setDraft(empty(rid))
    setFlash('삭제했습니다.')
  }

  const loadPrev = () => {
    const prev = list.find((c) => c.id !== draft.id)
    if (!prev) {
      setFlash('이전 상담일지가 없습니다.')
      return
    }
    setDraft({ ...draft, content: prev.content, action: prev.action, kind: prev.kind, method: prev.method })
    setFlash(`${prev.date} 상담일지를 불러왔습니다.`)
  }

  return (
    <>
      <PageHead
        no="1-4"
        title="상담일지 · 면담일지"
        signScope={`${rid}|${draft.id}`}
        desc="모든 수급자(보호자)는 반기 1회 이상 상담하고, 연 1건 이상 급여제공에 반영해야 합니다."
        actions={
          <>
            <Btn onClick={startNew}>
              <Icon.plus className="h-4 w-4" /> 작성
            </Btn>
          </>
        }
      />

      <TierDocsForScreen screen="counsel" />

      <DocToolbar
        editing={editing}
        hasData={!isNew}
        onEdit={() => gate.begin()}
        onSave={save}
        onCancel={cancel}
        editLabel={isNew ? '작성' : '수정'}
        editable={isNew ? access(state, 'counsel').canWrite : access(state, 'counsel', draft.staffId).canEdit}
        lockReason={`본인 작성 문서만 수정할 수 있습니다 — 작성자 ${staffName(state, draft.staffId)} (현재 ${access(state, 'counsel').me?.name}).`}
        meta={<span>{resident.name} · {draft.date}</span>}
        extra={
          editing ? (
            <>
              <Btn size="sm" onClick={loadPrev}>
                <Icon.history className="h-3.5 w-3.5" /> 이전 상담일지
              </Btn>
              {!isNew ? (
                <Btn size="sm" variant="danger" onClick={remove}>
                  삭제
                </Btn>
              ) : null}
            </>
          ) : null
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="상반기 상담" value={h1} unit="건" tone={h1 ? 'brand' : 'warn'} />
        <Stat label="하반기 상담" value={h2} unit="건" tone={h2 ? 'brand' : 'warn'} />
        <Stat label="급여제공 반영" value={reflected} unit="건" tone={reflected ? 'brand' : 'warn'} />
        <Stat label="대상자" value={resident.name} />
      </div>

      <div className="grid gap-3 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-3">
          <Banner tone={h1 > 0 && h2 > 0 ? 'brand' : 'warn'}>
            {resident.name} · 상반기 {h1}건 · 하반기 {h2}건 — 반기 1회 이상 상담{h1 > 0 && h2 > 0 ? ' 충족' : ' 필요'}. SNS 공지만 하는 일방향 소통은 상담으로 인정되지 않습니다.
          </Banner>
          <Card>
            <CardHead title="상담 이력" sub={`${list.length}건`} icon={<Icon.doc />} />
            <div className="max-h-[560px] overflow-y-auto p-2">
              {list.length ? (
                list.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setDraft(c)}
                    className={`mb-1 w-full rounded-xl border px-3 py-2.5 text-left transition ${
                      c.id === draft.id ? 'border-brand-300 bg-brand-50/60' : 'border-transparent hover:border-ink-200 hover:bg-ink-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[13.5px] font-bold text-ink-900">{fmtKo(c.date)}</span>
                      <Badge tone={c.reflected ? 'brand' : 'gray'}>{c.reflected ? '급여 반영' : '미반영'}</Badge>
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-ink-700">
                      {c.kind} · {c.target}({c.relation}) · {c.method}
                    </div>
                    <div className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-ink-700">{c.content || '내용 없음'}</div>
                  </button>
                ))
              ) : (
                <div className="px-3 py-8 text-center text-[13px] text-ink-600">등록된 상담일지가 없습니다.</div>
              )}
            </div>
          </Card>
        </div>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-ink-300 bg-ink-50 px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="whitespace-nowrap text-[14.5px] font-bold text-ink-900">{isNew ? '상담일지 신규 작성' : '상담일지'}</span>
                <span className="num whitespace-nowrap rounded border border-ink-200 bg-white px-1.5 py-[1px] text-[12px] font-bold text-ink-700">{draft.date}</span>
                <span className="num whitespace-nowrap text-[12.5px] text-ink-600">{draft.start} ~ {draft.end}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 truncate whitespace-nowrap text-[12.5px] text-ink-700">
                <b className="text-ink-700">{resident.name}</b>
                <span>· {resident.grade}</span>
                <span>· {draft.kind}</span>
                <span>· {draft.target}({draft.relation})</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {editing ? <Badge tone="brand">수정 중</Badge> : <Badge tone={isNew ? 'warn' : 'gray'}>{isNew ? '미작성' : '조회 중'}</Badge>}
            </div>
          </div>
          <FormGate editing={editing} className="">
            <div className="grid gap-3 p-5 sm:grid-cols-2">
            <Field label="상담일시" required className="sm:col-span-2">
              <div className="flex items-center gap-2">
                {editing ? <Inp type="date" value={draft.date} onChange={(v) => setDraft({ ...draft, date: v })} className="w-[132px]" /> : <span className="num px-1 text-[13px] font-semibold text-ink-800">{draft.date}</span>}
                <Inp value={draft.start} onChange={(v) => setDraft({ ...draft, start: v })} className="w-[68px]" />
                <span className="text-ink-600">~</span>
                <Inp value={draft.end} onChange={(v) => setDraft({ ...draft, end: v })} className="w-[68px]" />
              </div>
            </Field>
            <Field label="상담 불가">
              <button
                onClick={() => setDraft({ ...draft, unavailable: !draft.unavailable })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[13.5px] font-semibold transition ${
                  draft.unavailable ? 'border-warn-300 bg-warn-50 text-warn-700' : 'border-ink-200 bg-white text-ink-600'
                }`}
              >
                <span className={`grid h-3.5 w-3.5 place-items-center rounded border ${draft.unavailable ? 'border-warn-500 bg-warn-500 text-white' : 'border-ink-300'}`}>
                  {draft.unavailable ? '✓' : ''}
                </span>
                <span className="whitespace-nowrap">상담불가 사유 있음</span>
              </button>
            </Field>
            <Field label="급여제공 반영">
              <button
                onClick={() => setDraft({ ...draft, reflected: !draft.reflected })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[13.5px] font-semibold transition ${
                  draft.reflected ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600'
                }`}
              >
                <span className={`grid h-3.5 w-3.5 place-items-center rounded border ${draft.reflected ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-300'}`}>
                  {draft.reflected ? '✓' : ''}
                </span>
                <span className="whitespace-nowrap">계획에 반영함</span>
              </button>
            </Field>

            <Field label="상담구분" required>
              <Pick value={draft.kind} ariaLabel="상담구분" onPick={(v) => setDraft({ ...draft, kind: v })} options={KINDS.map((k) => ({ value: k, label: k }))} />
            </Field>
            <Field label="상담직원" required>
              <Sel
                value={draft.staffId}
                onChange={(v) => setDraft({ ...draft, staffId: v })}
                options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
              />
            </Field>
            <Field label="상담대상자" required>
              <div className="grid gap-1.5">
                <Pick
                  value={draft.target}
                  ariaLabel="상담대상자"
                  size="sm"
                  onPick={(v) => setDraft({ ...draft, target: v })}
                  options={Array.from({ length: 9 }, (_, i) => ({ value: `보${i + 1}`, label: `보${i + 1}` }))}
                />
                <Inp value={draft.relation} onChange={(v) => setDraft({ ...draft, relation: v })} placeholder="관계 (예: 자녀)" />
              </div>
            </Field>
            <Field label="상담방법" required>
              <Pick value={draft.method} ariaLabel="상담방법" onPick={(v) => setDraft({ ...draft, method: v })} options={METHODS.map((m) => ({ value: m, label: m }))} />
            </Field>

            <Field
              label="상담내용"
              required
              className="sm:col-span-2"
              right={editing ? <AIBtn label="AI 다듬기" onClick={() => setAi('content')} /> : null}
            >
              <Area
                value={draft.content}
                onChange={(v) => setDraft({ ...draft, content: v })}
                rows={5}
                placeholder="예) 욕창 부위 상태 문의, 주말 면회 시 직접 확인 희망. 체위변경 기록지 제공 요청."
              />
            </Field>

            <Field
              label="조치내용"
              className="sm:col-span-2"
              right={editing ? <AIBtn label="AI 다듬기" onClick={() => setAi('action')} /> : null}
            >
              <Area
                value={draft.action}
                onChange={(v) => setDraft({ ...draft, action: v })}
                rows={3}
                placeholder="예) 면회 일정 조정, 기록지 면회 시 제공"
              />
            </Field>
                      </div>
          </FormGate>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 bg-ink-50/50 px-5 py-3">
            <span className="text-[12.5px] text-ink-600">
              저장 후 '급여제공 반영'을 체크하면 1-1-5 급여제공계획의 근거로 표시됩니다. 오늘 {fmtKo(today)}
            </span>
            {editing ? (
              <div className="flex gap-1.5">
                <Btn onClick={cancel}>취소</Btn>
                <Btn variant="primary" onClick={save}>
                  <Icon.save className="h-4 w-4" /> 저장
                </Btn>
              </div>
            ) : (
              <span className="text-[12.5px] font-semibold text-ink-700">조회 중 — 값을 바꾸려면 위 [수정]을 누르세요.</span>
            )}
          </div>
        </Card>
      </div>

      <AIDialog
        open={ai !== null}
        title={ai === 'content' ? '상담내용 다듬기' : '조치내용 다듬기'}
        before={ai === 'content' ? draft.content : draft.action}
        after={polish(ai === 'content' ? draft.content : draft.action, 'record')}
        onApply={(v) => {
          if (ai === 'content') setDraft({ ...draft, content: v })
          else setDraft({ ...draft, action: v })
          setAi(null)
        }}
        onClose={() => setAi(null)}
      />
    </>
  )
}
