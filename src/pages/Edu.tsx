import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { SignTaskRequestButton } from '../components/SignTask'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, MultiChips, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { polish } from '../lib/ai'
import { EDU_TYPES } from '../data/catalog'
import { fmtKo, todayISO } from '../lib/date'
import type { EduLog } from '../lib/types'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { PrintSignProof, StaffSignButton, stampKo } from '../components/SignProof'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { TierDocsCard } from '../components/TierDocs'

const blank = (): EduLog => ({
  id: `e${Date.now()}`,
  kind: EDU_TYPES[0].kind,
  date: todayISO(),
  instructor: '직1',
  method: '자체',
  attendees: [],
  content: '',
  author: '직2',
  signed: 0,
})

export function EduPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const [form, setForm] = useState<EduLog | null>(null)
  const [ai, setAi] = useState(false)
  const [preview, setPreview] = useState<PreviewDoc[] | null>(null)

  const rows = useMemo(
    () =>
      EDU_TYPES.map((t) => {
        const logs = state.educations.filter((e) => e.kind === t.kind)
        const need = t.cycle === '분기' ? 4 : t.cycle === '반기' ? 2 : 1
        const signed = logs.reduce((a, l) => a + Math.max(l.signed, l.attendees.filter((id) => state.signatures[`staff:${id}`]).length), 0)
        const people = logs.reduce((a, l) => a + l.attendees.length, 0)
        return { ...t, logs, need, signed, people, done: logs.length >= need }
      }),
    [state.educations, state.signatures],
  )

  const doneCount = rows.filter((r) => r.done).length
  /* 4번 직원교육 — 교육자료 열람 및 서명 요청(문서 내용은 최근 교육일지) */
  const latestEdu = [...state.educations].sort((a, b) => b.date.localeCompare(a.date))[0]
  const eduDoc = {
    no: '4',
    title: `직원교육 열람 및 서명 (${(latestEdu?.kind ?? '직무교육')})`,
    screen: 'edu' as const,
    body: `직원교육 자료를 읽고 이수 확인 서명을 해 주세요.

· 교육 구분 : ${latestEdu?.kind ?? '직무교육'}
· 교육일 : ${latestEdu?.date ? fmtKo(latestEdu.date) : fmtKo(todayISO())}
· 강사·방법 : ${latestEdu ? `${state.staff.find((s) => s.id === latestEdu.instructor)?.name ?? latestEdu.instructor} · ${latestEdu.method}` : '자체'}
· 교육 내용
${latestEdu?.content || '  (교육일지에 적힌 교육 내용을 읽고 이수해 주세요)'}

위 내용을 확인하였으며, 교육을 이수하였음을 서명으로 확인합니다.`,
  }
  /* 전자서명이 등록된 참석자는 서면 서명 인원과 별개로 자동 집계한다 */
  const sigCount = (e: EduLog) => e.attendees.filter((id) => state.signatures[`staff:${id}`]).length
  const signedOf = (e: EduLog) => Math.max(e.signed, sigCount(e))

  const save = () => {
    if (!form) return
    update((d) => {
      const i = d.educations.findIndex((e) => e.id === form.id)
      if (i >= 0) d.educations[i] = form
      else d.educations.unshift(form)
    })
    setForm(null)
    setFlash('교육일지를 저장했습니다.')
  }

  const docs = (): PreviewDoc[] => [
    {
      name: '교육 이수 현황',
      hint: '10종 교육의 기준 대비 실시 횟수·참석·서명을 한 장에 정리합니다.',
      node: (
        <PrintPage title="교육 기록지 · 이수 현황" sub={`${new Date().getFullYear()}년 ${state.orgInfo.name}`} seal={['org']}>
          <PrintSection title="교육 이수 현황">
            <PrintTable
              head={['교육', '기준', '실시', '참석 인원', '서명', '상태']}
              rows={rows.map((r) => [r.kind, r.freq, `${r.logs.length}/${r.need}`, r.people, r.signed, r.done ? '완료' : '부족'])}
            />
          </PrintSection>
          <PrintSection title="교육일지">
            <PrintTable
              head={['교육일시', '교육명', '강사', '방법', '참석자', '서명']}
              rows={state.educations.map((e) => [e.date, e.kind, e.instructor, e.method, e.attendees.join(', '), `${signedOf(e)}/${e.attendees.length}`])}
            />
          </PrintSection>
        </PrintPage>
      ),
    },
    {
      name: '참석자 서명목록',
      hint: '교육별로 참석자와 5-1에 등록된 전자서명을 나란히 붙입니다.',
      node: (
        <PrintPage title="교육 참석자 서명목록" sub={`${new Date().getFullYear()}년 ${state.orgInfo.name}`} seal={['org']}>
          {state.educations.slice(0, 12).map((e) => (
            <div key={e.id} className="mb-3">
              <div className="mb-1 flex items-center justify-between border-b border-neutral-400 pb-0.5 text-[10.5px] font-bold">
                <span>{e.kind}</span>
                <span className="font-normal text-neutral-600">
                  {e.date} · {e.instructor} · {e.method}
                </span>
              </div>
              <table className="w-full border-collapse text-[10px]">
                <tbody>
                  <tr>
                    {e.attendees.map((id) => {
                      const s = state.staff.find((x) => x.id === id)
                      const sig = state.signatures[`staff:${id}`]?.dataUrl
                      return (
                        <td key={id} className="border border-neutral-400 px-1 py-1 text-center align-bottom" style={{ width: `${100 / Math.max(1, e.attendees.length)}%` }}>
                          <div className="text-[8.5px] text-neutral-600">{s?.name ?? id}</div>
                          {sig ? <img src={sig} alt="서명" className="mx-auto h-7 object-contain" /> : <div className="h-7 border-b border-neutral-300" />}
                          <div className="text-[7.5px] text-neutral-400">
                            {sig ? stampKo(state.signatures[`staff:${id}`]?.signedAt).slice(0, 10) : '미등록'}
                          </div>
                        </td>
                      )
                    })}
                    {!e.attendees.length ? (
                      <td className="border border-neutral-400 px-1 py-2 text-center text-neutral-500">참석자 없음</td>
                    ) : null}
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
          {!state.educations.length ? <div className="py-6 text-center text-[11px] text-neutral-500">교육일지가 없습니다.</div> : null}
          <div className="mt-2 text-[8.5px] leading-relaxed text-neutral-600">
            전자서명이 등록되지 않은 직원은 출력 후 자필 서명을 받아 보관합니다. 서명은 10-12 전자서명에서 등록할 수 있습니다.
          </div>
        </PrintPage>
      ),
    },
  ]

  return (
    <>
      <PageHead
        no="5-6"
        title="교육일지"
        desc="인권·재난·구강·직무·임종 교육과 개인정보·성희롱·아동학대·장애인학대·감염병 법정 의무교육의 주기별 이행과 참석자 서명을 관리합니다."
        actions={
          <>
            <SignTaskRequestButton doc={eduDoc} />
            <Btn onClick={() => setPreview(docs())}>
              <Icon.print className="h-4 w-4" /> 기록지·서명목록
            </Btn>
            <Btn variant="primary" onClick={() => setForm(blank())}>
              <Icon.plus className="h-4 w-4" /> 교육일지 작성
            </Btn>
          </>
        }
      />

      <TierDocsCard
        docKey="edu"
        no="5-6"
        title="직원 교육"
        periodLabel={`${new Date().getFullYear()}년`}
        seed={{
          recipient: '아름다운요양원 전 직원',
          planTitle: `${new Date().getFullYear()}년 직원 교육 계획`,
          planBody: `1. 목적\n법정 의무교육과 직무교육을 주기별로 실시하여 돌봄의 질과 인권 보호를 높입니다.\n\n2. 교육 과정\n${rows.map((r) => `· ${r.kind} — ${r.freq}`).join('\n')}\n\n3. 실시 방법\n집합교육·온라인교육·현장훈련을 병행하고, 참석자 서명을 남깁니다.`,
          reportTitle: `${new Date().getFullYear()}년 직원 교육 실시 결과보고서`,
          reportBody: `1. 실시 개요\n${state.educations.length}회의 교육을 실시하였습니다.\n\n2. 이행 현황\n${rows.filter((r) => r.done).length}/${rows.length}종 이수 기준 충족\n\n3. 미흡 사항\n${rows.filter((r) => !r.done).map((r) => `${r.kind}(${r.logs.length}/${r.need})`).join(', ') || '없음'}\n\n4. 향후 계획\n미실시 교육은 다음 분기에 실시하고 참석자 서명을 보관합니다.`,
          resultTitle: `${new Date().getFullYear()}년 직원 교육 결과 보고`,
          resultBody: `1. ${new Date().getFullYear()}년 직원 교육 실시 결과를 붙임과 같이 보고합니다.\n2. 총 ${state.educations.length}회 실시, 이수 기준 ${rows.filter((r) => r.done).length}/${rows.length}종 충족\n3. 미실시 교육은 추가 일정을 편성하여 실시하겠습니다.\n\n붙임 1. 교육일지 및 참석자 서명목록 1부. 끝.`,
        }}
        resultRows={state.educations.map((e) => [e.kind, e.date, `${e.attendees.length}명`, e.content || e.method, `${signedOf(e)}/${e.attendees.length}`, e.instructor])}
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="교육 종류" value={`${doneCount}/${rows.length}`} tone={doneCount === rows.length ? 'brand' : 'warn'} />
        <Stat label="총 실시" value={state.educations.length} unit="회" />
        <Stat label="총 서명" value={state.educations.reduce((a, e) => a + e.signed, 0)} unit="명" tone="blue" />
        <Stat label="직원" value={state.staff.length} unit="명" />
      </div>

      <Card>
        <CardHead title="주기별 이행 현황" sub="2026년" icon={<Icon.check />} />
        <div className="divide-y divide-ink-100">
          {rows.map((r) => (
            <div key={r.kind} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <div className="min-w-[180px] flex-1">
                <div className="text-[13px] font-bold text-ink-800">{r.kind}</div>
                <div className="text-[12px] text-ink-600">{r.freq}</div>
              </div>
              <div className="flex items-center gap-1">
                {Array.from({ length: r.need }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2 w-6 rounded-full ${i < r.logs.length ? 'bg-brand-500' : 'bg-ink-200'}`}
                    title={i < r.logs.length ? '실시' : '미실시'}
                  />
                ))}
                <span className="num ml-1 text-[12.5px] font-semibold text-ink-700">
                  {r.logs.length}/{r.need}
                </span>
              </div>
              <span className="text-[12.5px] text-ink-700">서명 {r.signed}명</span>
              <Badge tone={r.done ? 'brand' : 'warn'}>{r.done ? '완료' : '부족'}</Badge>
              <Btn size="xs" onClick={() => setForm({ ...blank(), kind: r.kind })}>
                작성
              </Btn>
            </div>
          ))}
        </div>
      </Card>

      <Card className="mt-3">
        <CardHead title="교육일지 목록" sub={`${state.educations.length}건`} icon={<Icon.doc />} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr className="border-b border-ink-200 text-left text-[12.5px] text-ink-700">
                <th className="w-[96px] px-3 py-2 font-semibold">교육일</th>
                <th className="px-2 py-2 font-semibold">교육명</th>
                <th className="w-[100px] px-2 py-2 font-semibold">강사</th>
                <th className="w-[90px] px-2 py-2 font-semibold">방법</th>
                <th className="w-[90px] px-2 py-2 font-semibold">참석</th>
                <th className="w-[100px] px-2 py-2 font-semibold">서명</th>
                <th className="w-[64px] px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {state.educations.map((e) => (
                <tr key={e.id} className="border-b border-ink-100 hover:bg-ink-50/40">
                  <td className="num px-3 py-2 text-[13.5px] font-semibold text-ink-800">{e.date}</td>
                  <td className="px-2 py-2 text-[13.5px] text-ink-700">{e.kind}</td>
                  <td className="px-2 py-2 text-[13px] text-ink-800">{e.instructor}</td>
                  <td className="px-2 py-2 text-[13px] text-ink-800">{e.method}</td>
                  <td className="px-2 py-2 text-[13px] text-ink-800">{e.attendees.length}명</td>
                  <td className="px-2 py-2">
                    <Badge tone={signedOf(e) >= e.attendees.length ? 'brand' : 'warn'}>
                      서명 {signedOf(e)}/{e.attendees.length}
                    </Badge>
                  </td>
                  <td className="px-2 py-2">
                    <Btn size="xs" onClick={() => setForm(e)}>
                      조회
                    </Btn>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        size="lg"
        title="교육일지"
        sub={`${form?.kind ?? ''} · ${form ? fmtKo(form.date) : ''}`}
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="교육명" className="sm:col-span-2">
              <Sel value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={EDU_TYPES.map((t) => ({ value: t.kind, label: t.kind }))} />
            </Field>
            <Field label="교육일시">
              <Inp type="date" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
            </Field>
            <Field label="강사">
              <Inp value={form.instructor} onChange={(v) => setForm({ ...form, instructor: v })} />
            </Field>
            <Field label="교육방법">
              <Pick
                value={form.method}
                ariaLabel="교육방법"
                onPick={(v) => setForm({ ...form, method: v })}
                options={['자체', '외부강사', '온라인', '기타'].map((m) => ({ value: m, label: m }))}
              />
            </Field>
            <Field label="작성자">
              <Sel value={form.author} onChange={(v) => setForm({ ...form, author: v })} options={state.staff.map((s) => ({ value: s.id, label: s.name }))} />
            </Field>
            <Field label={`참석자 (${form.attendees.length}명)`} className="sm:col-span-2">
              <MultiChips
                options={state.staff.map((s) => s.id)}
                values={form.attendees}
                onToggle={(v) =>
                  setForm({ ...form, attendees: form.attendees.includes(v) ? form.attendees.filter((x) => x !== v) : [...form.attendees, v] })
                }
              />
            </Field>
            <Field label={`참석자 서명 (${form.signed}/${form.attendees.length})`} className="sm:col-span-2" hint="5-1·10-12에 전자서명이 등록된 직원은 서명목록 출력물에 서명 이미지가 들어갑니다.">
              <div className="flex flex-wrap gap-1.5 pb-1.5">
                {form.attendees.map((id) => {
                  const ev = state.signatures[`staff:${id}`]
                  return (
                    <span
                      key={id}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-[2px] text-[11.5px] font-semibold ${ev ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-warn-200 bg-warn-50 text-warn-800'}`}
                    >
                      {state.staff.find((s) => s.id === id)?.name ?? id}
                      {ev ? <span className="text-[10.5px] font-normal text-ink-700">{stampKo(ev.signedAt).slice(0, 10)} 서명</span> : <StaffSignButton staffId={id} label="서명 등록" />}
                    </span>
                  )
                })}
                {!form.attendees.length ? <span className="text-[12px] text-ink-600">참석자를 먼저 선택하세요.</span> : null}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={sigCount(form) ? 'brand' : 'gray'}>전자서명 {sigCount(form)}명 자동 집계</Badge>
                <span className="text-[12px] text-ink-600">아래는 종이에 받은 서면 서명 인원입니다.</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={form.attendees.length}
                  value={form.signed}
                  onChange={(e) => setForm({ ...form, signed: Number(e.target.value) })}
                  className="h-1.5 flex-1 accent-brand-600"
                />
                <span className="num text-[13.5px] font-bold text-ink-700">{form.signed}명</span>
              </div>
            </Field>
            <Field label="교육내용" className="sm:col-span-2" right={<AIBtn label="AI 다듬기" onClick={() => setAi(true)} />}>
              <Area value={form.content} onChange={(v) => setForm({ ...form, content: v })} rows={4 as number} />
            </Field>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
              <span className="text-[12.5px] font-semibold text-ink-700">이전 교육 불러오기</span>
              {state.educations
                .filter((e) => e.kind === form.kind && e.id !== form.id)
                .slice(0, 2)
                .map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => setForm({ ...form, content: e.content, instructor: e.instructor, method: e.method, attendees: e.attendees, signed: e.signed })}
                    className="rounded-md border border-ink-200 bg-white px-2 py-[3px] text-[12px] font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
                  >
                    {e.date.slice(5)} {e.kind}
                  </button>
                ))}
              {!state.educations.filter((e) => e.kind === form.kind && e.id !== form.id).length ? (
                <span className="text-[12px] text-ink-600">같은 교육의 이전 기록이 없습니다.</span>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <Banner tone="blue">
                평가 기준 안내: 노인인권 및 학대예방은 분기 1회 이상, 참석자 서명이 있어야 이수로 인정됩니다. 법정 의무교육(개인정보·성희롱·아동학대·장애인학대·감염병)은 연 1회 이상 실시합니다.
              </Banner>
            </div>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai}
        title="교육내용 다듬기"
        before={form?.content ?? ''}
        after={polish(form?.content ?? '', 'record')}
        onApply={(v) => {
          if (form) setForm({ ...form, content: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />

      <DocPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        docs={preview ?? []}
        title="교육 기록·서명목록 미리보기"
        sub="이수 현황과 참석자 서명목록을 확인하고 인쇄하거나 PDF로 저장하세요."
      />
    </>
  )
}
