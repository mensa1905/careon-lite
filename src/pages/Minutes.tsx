import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { ApprovalRequest } from '../components/ApprovalRequest'
import { SignTaskRequestButton } from '../components/SignTask'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, MultiChips, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { PrintPage } from '../components/PrintDocs'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { SealImg } from '../components/Seal'
import { PrintSignProof, SignProof, StaffSignButton, stampKo } from '../components/SignProof'
import { polish } from '../lib/ai'
import { access, rolesTextOf} from '../lib/permissions'
import { fmtKoFull, nowStamp, todayISO } from '../lib/date'
import type { MeetingMinute } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 5-5 회의록 — 운영위원회·보호자 간담회
 *  · 기승전결(起承轉結) 4단 텍스트로 작성 → 세로 A4 회의록 출력
 *  · 입력 내용만으로 「소집 통보 → 회의록 → 결과 보고」 내부결재 3단(기안문) 자동 생성
 * ──────────────────────────────────────────────────────────── */

const KINDS = ['운영위원회', '보호자 간담회', '종사자 처우개선', '노인학대 예방']
const FIELDS: { key: keyof MeetingMinute; label: string; hint: string; rows: number }[] = [
  { key: 'intro', label: '기(起) — 개최 배경·경과', hint: '왜 이 회의를 열었는지, 근거 법령과 성원(참석 인원)을 적습니다.', rows: 3 },
  { key: 'report', label: '승(承) — 보고사항', hint: '운영 현황·점검 결과·교육 이수 등 보고 내용을 번호로 정리합니다.', rows: 4 },
  { key: 'review', label: '전(轉) — 심의·논의', hint: '위원들이 제기한 안건과 논의 과정을 적습니다.', rows: 4 },
  { key: 'decision', label: '결(結) — 의결·향후 계획', hint: '가결·보류 결과와 담당·기한, 차기 회의 일정을 적습니다.', rows: 4 },
]

const blankMinute = (author: string): MeetingMinute => ({
  id: `mt${Date.now()}`,
  kind: '운영위원회',
  round: `${todayISO().slice(0, 4)}년 제${new Date().getMonth() + 1}분기`,
  date: todayISO(),
  time: '14:00',
  place: '아름다운요양원 2층 회의실',
  attendees: [],
  absent: '',
  agenda: '',
  intro: '',
  report: '',
  review: '',
  decision: '',
  nextDate: '',
  chair: '직1',
  author,
})

export function MinutesPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const author = state.session?.userId ?? '직7'
  const [kind, setKind] = useState('전체')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [form, setForm] = useState<MeetingMinute | null>(null)
  const [view, setView] = useState<MeetingMinute | null>(null)
  const [editing, setEditing] = useState(false)
  const [ai, setAi] = useState<keyof MeetingMinute | null>(null)
  const [preview, setPreview] = useState<PreviewDoc[] | null>(null)

  const list = useMemo(
    () =>
      state.minutes
        .filter((m) => (kind === '전체' ? true : m.kind === kind))
        .filter((m) => (year === '전체' ? true : m.date.startsWith(year)))
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.minutes, kind, year],
  )

  /* 5-5 회의록 — 위원·직원에게 회의록 열람 및 서명 요청 */
  const minuteDoc = {
    no: '5-5',
    title: `회의록 열람 및 서명 (${list[0]?.round ?? '운영위원회'})`,
    screen: 'm-8-5' as const,
    body: list[0]
      ? `${list[0].kind} 회의록을 읽고 참석 확인 서명을 해 주세요.

· 회의 : ${list[0].round} (${list[0].date} ${list[0].time})
· 장소 : ${list[0].place}
· 안건 : ${list[0].agenda || '—'}
· 주재 : ${state.staff.find((s) => s.id === list[0].chair)?.name ?? list[0].chair}

[기(起) — 개최 배경·경과]
${list[0].intro || '—'}

[승(承) — 보고사항]
${list[0].report || '—'}

[전(轉) — 심의·논의]
${list[0].review || '—'}

[결(結) — 의결·향후 계획]
${list[0].decision || '—'}

위 회의에 참석하여 내용을 확인하였음을 서명으로 확인합니다.`
      : '회의록을 읽고 참석 확인 서명을 해 주세요.',
  }

  const attendeeName = (id: string) => {
    const s = state.staff.find((x) => x.id === id)
    return s ? `${s.name}(${rolesTextOf(s)})` : id
  }

  const save = () => {
    if (!form) return
    if (!form.attendees.length) {
      setFlash('참석자를 한 명 이상 선택해 주세요.')
      return
    }
    update((d) => {
      const i = d.minutes.findIndex((m) => m.id === form.id)
      if (i >= 0) d.minutes[i] = form
      else d.minutes.unshift(form)
    })
    setForm(null)
    setFlash(editing ? '회의록을 수정했습니다.' : '회의록을 저장했습니다. 내부결재 3단으로 출력할 수 있습니다.')
  }

  const openDocs = (m: MeetingMinute) =>
    setPreview([
      { name: '① 계획 기안문(소집 통보)', hint: '개최일·장소·안건·참석 요청을 담은 통보문입니다.', node: <MinuteDocs m={m} part="notice" /> },
      { name: '② 결과보고서(회의록)', hint: '기승전결 4단과 위원 서명란을 포함합니다.', node: <MinuteDocs m={m} part="minutes" /> },
      { name: '③ 결과 보고 기안문', hint: '기안일·기안자·제목·본문을 갖춘 결과 보고 기안입니다.', node: <MinuteDocs m={m} part="report" /> },
    ])

  const canEdit = (m: MeetingMinute) => access(state, 'm-8-5', m.author).canEdit

  const roundOf = (m: MeetingMinute) => (/^\d{4}년/.test(m.round) ? m.round : `${m.date.slice(0, 4)}년 ${m.round}`)

  return (
    <>
      <PageHead
        no="5-5"
        title="회의록(운영위원회, 보호자)"
        desc="운영위원회·보호자 간담회를 기승전결로 기록하고, 계획 기안문·회의록·결과 보고 기안문 3단을 바로 출력합니다."
        actions={
          <>
            <SignTaskRequestButton doc={minuteDoc} defaultGroup="committee" />
            <Btn onClick={() => list[0] && openDocs(list[0])} disabled={!list.length}>
              <Icon.print className="h-4 w-4" /> 3단 내부결재 출력
            </Btn>
            <Btn
              variant="primary"
              onClick={() => {
                setEditing(false)
                setForm(blankMinute(author))
              }}
            >
              <Icon.plus className="h-4 w-4" /> 회의록 작성
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="올해 회의" value={state.minutes.filter((m) => m.date.startsWith(String(new Date().getFullYear()))).length} unit="회" />
        <Stat label="운영위원회" value={state.minutes.filter((m) => m.kind === '운영위원회').length} unit="회" tone="brand" />
        <Stat label="최근 참석" value={state.minutes[0]?.attendees.length ?? 0} unit="명" tone="blue" />
        <Stat label="차기 회의" value={state.minutes[0]?.nextDate ? state.minutes[0].nextDate.slice(5).replace('-', '.') : '미정'} />
      </div>

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
          <Pick
            value={kind}
            onPick={setKind}
            ariaLabel="회의 구분"
            size="sm"
            options={['전체', ...KINDS].map((v) => ({ value: v, label: v === '전체' ? '회의 구분 전체' : v }))}
          />
          <Pick
            value={year}
            onPick={setYear}
            ariaLabel="연도"
            size="sm"
            options={['전체', '2026', '2027'].map((v) => ({ value: v, label: v === '전체' ? '연도 전체' : `${v}년` }))}
          />
          <Badge tone="gray">운영위원 5인 이상 참석 확인</Badge>
          <span className="ml-auto text-[12.5px] text-ink-600">{list.length}건</span>
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        {list.map((m) => (
          <Card key={m.id}>
            <CardHead
              title={`${roundOf(m)} ${m.kind}`}
              sub={`${m.date} ${m.time} · ${m.place}`}
              icon={<Icon.doc />}
              right={
                <>
                  <Badge tone={m.attendees.length >= 5 ? 'brand' : 'warn'}>참석 {m.attendees.length}명</Badge>
                  <Badge tone="blue">{m.kind}</Badge>
                </>
              }
            />
            <div className="space-y-2 p-4">
              <div className="line-clamp-2 text-[13px] leading-relaxed text-ink-800">
                <b className="text-ink-700">안건</b> {m.agenda || '—'}
              </div>
              <div className="rounded-lg bg-ink-50 px-2.5 py-2 text-[12.5px] leading-relaxed text-ink-700">
                <span className="font-bold text-ink-800">결정</span> {m.decision ? m.decision.slice(0, 90) + (m.decision.length > 90 ? '…' : '') : '—'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Btn size="sm" onClick={() => { setView(m); setEditing(false) }}>
                  조회
                </Btn>
                <Btn size="sm" onClick={() => openDocs(m)}>
                  <Icon.print className="h-3.5 w-3.5" /> 3단 내부결재
                </Btn>
                <Btn
                  size="sm"
                  onClick={() => {
                    setEditing(true)
                    setForm(m)
                  }}
                  disabled={!canEdit(m)}
                  title={!canEdit(m) ? `작성자 ${attendeeName(m.author)}만 수정할 수 있습니다.` : undefined}
                >
                  수정
                </Btn>
                <span className="ml-auto text-[11.5px] text-ink-600">
                  위원장 {attendeeName(m.chair)} · 작성 {attendeeName(m.author)}
                </span>
              </div>
            </div>
          </Card>
        ))}
        {!list.length ? (
          <Card className="lg:col-span-2">
            <div className="px-4 py-12 text-center text-[13.5px] text-ink-600">
              조건에 맞는 회의록이 없습니다. [회의록 작성]으로 운영위원회 기록을 남겨 주세요.
            </div>
          </Card>
        ) : null}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Banner tone="blue">
          운영위원회는 <b>분기 1회 이상</b>, 보호자 소통은 <b>반기 1회 이상</b> 개최하고 회의록과 참석자 서명을 남깁니다. 내부결재 3단은 계획 기안문 → 회의록(실행) →
          결과 보고 기안문 순서로 출력됩니다.
        </Banner>
        <Banner tone="gray">
          기안문·회의록 인쇄에는 7-1에서 등록한 <b>기관 직인·대표자 도장</b>이 자동으로 찍힙니다. 등록 전이면 날인 자리만 비워 둡니다.
        </Banner>
      </div>

      {/* 작성·수정 */}
      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? '회의록 수정' : '회의록 작성'}
        sub="기승전결 4단으로 입력하면 회의록·기안문 본문이 그대로 만들어집니다."
        size="xl"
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
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
              <span className="text-[12.5px] font-semibold text-ink-700">이전 기록 불러오기</span>
              {state.minutes
                .filter((x) => x.kind === form.kind && x.id !== form.id)
                .slice(0, 2)
                .map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        attendees: x.attendees,
                        absent: x.absent,
                        agenda: x.agenda,
                        intro: x.intro,
                        report: x.report,
                        review: x.review,
                        decision: x.decision,
                        place: x.place,
                      })
                    }
                    className="rounded-md border border-ink-200 bg-white px-2 py-[3px] text-[12px] font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
                  >
                    {x.date.slice(5)} {x.round}
                  </button>
                ))}
              {!state.minutes.filter((x) => x.kind === form.kind && x.id !== form.id).length ? (
                <span className="text-[12px] text-ink-600">같은 구분의 이전 회의록이 없습니다.</span>
              ) : null}
              <span className="ml-auto text-[11.5px] text-ink-600">참석자·안건·기승전결을 그대로 불러오고 날짜만 새로 적습니다.</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="회의 구분">
                <Pick value={form.kind} ariaLabel="회의 구분" onPick={(v) => setForm({ ...form, kind: v })} options={KINDS.map((k) => ({ value: k, label: k }))} />
              </Field>
              <Field label="차수">
                <Inp value={form.round} onChange={(v) => setForm({ ...form, round: v })} placeholder="2026년 제4차" />
              </Field>
              <Field label="위원장">
                <Sel
                  value={form.chair}
                  onChange={(v) => setForm({ ...form, chair: v })}
                  options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                />
              </Field>
              <Field label="회의일">
                <Inp type="date" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
              </Field>
              <Field label="시각">
                <Inp type="time" value={form.time} onChange={(v) => setForm({ ...form, time: v })} />
              </Field>
              <Field label="장소">
                <Inp value={form.place} onChange={(v) => setForm({ ...form, place: v })} />
              </Field>
            </div>

            <Field
              label={`참석자 (${form.attendees.length}명)`}
              hint="직원과 보호자(외부 위원)를 함께 선택합니다. 운영위원회는 위원 5인 이상 참석해야 성원이 됩니다."
              right={form.attendees.length < 5 ? <Badge tone="warn">5인 미만</Badge> : <Badge tone="brand">성원 충족</Badge>}
            >
              <MultiChips
                options={[...state.staff.map((s) => s.id), ...state.residents.map((r) => `외부 위원 ${r.guardian.name}`)]}
                values={form.attendees}
                onToggle={(v) => setForm({ ...form, attendees: form.attendees.includes(v) ? form.attendees.filter((x) => x !== v) : [...form.attendees, v] })}
                size="sm"
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="불참·사전 통보">
                <Inp value={form.absent} onChange={(v) => setForm({ ...form, absent: v })} placeholder="위원 1명 사전 불참 통보" />
              </Field>
              <Field label="차기 회의일">
                <Inp type="date" value={form.nextDate} onChange={(v) => setForm({ ...form, nextDate: v })} />
              </Field>
            </div>

            <Field label="안건">
              <Area value={form.agenda} onChange={(v) => setForm({ ...form, agenda: v })} rows={2} placeholder="1) 운영 현황 보고 2) 2027년 사업계획(안) 심의 3) 건의사항" />
            </Field>

            {FIELDS.map((f) => (
              <Field
                key={f.key}
                label={f.label}
                hint={f.hint}
                right={
                  <AIBtn
                    label="AI 다듬기"
                    onClick={() => setAi(f.key)}
                  />
                }
              >
                <Area value={String(form[f.key] ?? '')} onChange={(v) => setForm({ ...form, [f.key]: v })} rows={f.rows} />
              </Field>
            ))}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="작성자">
                <Sel
                  value={form.author}
                  onChange={(v) => setForm({ ...form, author: v })}
                  options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                />
              </Field>
              <div className="rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
                저장 후 [3단 내부결재]를 누르면 계획 기안문·회의록·결과 보고 기안문이 각각 A4 한 장으로 출력됩니다.
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 조회 */}
      <Modal
        open={view !== null}
        onClose={() => setView(null)}
        title={view ? `${roundOf(view)} ${view.kind}` : '회의록'}
        sub={view ? `${fmtKoFull(view.date)} ${view.time} · ${view.place}` : ''}
        size="xl"
        footer={
          <>
            <Btn onClick={() => setView(null)}>닫기</Btn>
            <Btn onClick={() => view && openDocs(view)}>
              <Icon.print className="h-4 w-4" /> 3단 내부결재
            </Btn>
            {view ? (
              <ApprovalRequest
                docKey={`minutes-${view.id}`}
                screen="m-8-5"
                kind="결과 보고 기안문"
                no="5-5"
                title={`${view.round} ${view.kind} 회의 결과 보고`}
                summary={`${view.date} ${view.time} · ${view.place} · 참석 ${view.attendees.length}명 — ${view.decision || view.agenda || '심의 결과 미작성'}`}
              />
            ) : null}
            <Btn
              variant="primary"
              disabled={!view || !canEdit(view)}
              onClick={() => {
                if (!view) return
                setEditing(true)
                setForm(view)
                setView(null)
              }}
            >
              수정
            </Btn>
          </>
        }
      >
        {view ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="blue">{view.kind}</Badge>
              <Badge tone={view.attendees.length >= 5 ? 'brand' : 'warn'}>참석 {view.attendees.length}명</Badge>
              <span className="text-[12.5px] text-ink-600">위원장 {attendeeName(view.chair)} · 작성 {attendeeName(view.author)}</span>
            </div>
            <div className="rounded-xl border border-ink-200 p-3 text-[13px] leading-relaxed">
              <b className="text-ink-700">참석</b> {view.attendees.map(attendeeName).join(', ')}
              {view.absent ? <span className="ml-2 text-ink-600">/ {view.absent}</span> : null}
            </div>
            <div className="rounded-xl border border-ink-200 p-3 text-[13px] leading-relaxed">
              <b className="text-ink-700">안건</b> {view.agenda || '—'}
            </div>
            <div className="rounded-xl border border-ink-200 p-3">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <b className="text-[13.5px] text-ink-800">참석자 서명</b>
                <Badge tone={view.attendees.filter((id) => state.signatures[`staff:${id}`]).length >= view.attendees.length ? 'brand' : 'warn'}>
                  전자서명 {view.attendees.filter((id) => state.signatures[`staff:${id}`]).length}/{view.attendees.length}
                </Badge>
                <span className="text-[12px] text-ink-600">10-12 전자서명과 같은 서명이 회의록 출력물에 그대로 들어갑니다.</span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {view.attendees.map((id) => {
                  const ev = state.signatures[`staff:${id}`]
                  const isStaff = state.staff.some((s) => s.id === id)
                  return (
                    <div key={id} className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 px-2 py-1.5">
                      <span className="text-[13px] font-semibold text-ink-700">
                        {attendeeName(id)}
                        {id === view.chair ? <span className="ml-1 text-[11.5px] font-normal text-brand-700">위원장</span> : null}
                      </span>
                      {ev ? (
                        <SignProof ev={ev} />
                      ) : isStaff ? (
                        <StaffSignButton staffId={id} label="서명 등록" />
                      ) : (
                        <Badge tone="gray">서면 서명</Badge>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
            {FIELDS.map((f) => (
              <div key={f.key}>
                <div className="mb-1 text-[13px] font-bold text-brand-700">{f.label}</div>
                <p className="whitespace-pre-line rounded-xl bg-ink-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-800">{String(view[f.key] ?? '') || '—'}</p>
              </div>
            ))}
            {view.nextDate ? <div className="text-[12.5px] text-ink-700">차기 회의: {view.nextDate}</div> : null}
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai !== null}
        title="회의록 문구 다듬기"
        before={ai ? String(form?.[ai] ?? '') : ''}
        after={polish(ai ? String(form?.[ai] ?? '') : '', 'record')}
        onApply={(v) => {
          if (form && ai) setForm({ ...form, [ai]: v })
          setAi(null)
        }}
        onClose={() => setAi(null)}
      />

      <DocPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        docs={preview ?? []}
        title="회의 3단 내부결재 미리보기"
        sub="계획 기안문 → 회의록 → 결과 보고 기안문을 확인하고 인쇄하거나 PDF로 저장하세요."
      />
    </>
  )
}

/* ── 내부결재 3단: 계획 기안문 → 회의록(실행) → 결과 보고 기안문 ── */
function MinuteDocs({ m, part = 'all' }: { m: MeetingMinute; part?: 'all' | 'notice' | 'minutes' | 'report' }) {
  const { state } = useStore()
  const staffName = (id: string) => state.staff.find((s) => s.id === id)?.name ?? id
  const attendeeLine = m.attendees.map((a) => (state.staff.find((s) => s.id === a)?.name ?? a)).join(', ')
  const chairName = staffName(m.chair)
  const chairEv = state.signatures[`staff:${m.chair}`]
  const chairSig = chairEv?.dataUrl
  const dateKo = `${m.date.slice(0, 4)}. ${Number(m.date.slice(5, 7))}. ${Number(m.date.slice(8))}.`
  const round = /^\d{4}년/.test(m.round) ? m.round : `${m.date.slice(0, 4)}년 ${m.round}`

  return (
    <>
      {/* ① 소집 통보 */}
      {part === 'all' || part === 'notice' ? <PrintPage title="회의 계획 기안문" sub={`${round} ${m.kind}`} seal={['org', 'rep']}>
        <div className="text-[10.5px] leading-relaxed">
          <div className="flex justify-between">
            <div>
              <div>기안: {staffName(m.author)} (시설장 결재)</div>
              <div>공람: {m.kind === '운영위원회' ? '운영위원회 위원' : '보호자'}</div>
              <div className="mt-1">제목: {round} {m.kind} 계획 기안문(소집 통보)</div>
            </div>
            <div className="text-right text-[8.5px] text-neutral-600">
              <div>아름다운요양원</div>
              <div>기관번호 {state.orgInfo.orgNo}</div>
              <div>{state.orgInfo.address}</div>
            </div>
          </div>
          <div className="mt-2 border-t border-neutral-400 pt-2">
            1. {m.kind === '운영위원회' ? '노인복지법 제10조 및 시설 운영규정' : '급여제공 및 보호자 소통 지침'}에 따라 아래와 같이 {round} {m.kind}를 소집합니다.
          </div>
          <table className="mt-2 w-full border-collapse text-[10px]">
            <tbody>
              <tr>
                <th className="w-[90px] border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">일시</th>
                <td className="border border-neutral-400 px-2 py-1">{fmtKoFull(m.date)} {m.time}</td>
              </tr>
              <tr>
                <th className="border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">장소</th>
                <td className="border border-neutral-400 px-2 py-1">{m.place}</td>
              </tr>
              <tr>
                <th className="border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">안건</th>
                <td className="border border-neutral-400 px-2 py-1 whitespace-pre-line">{m.agenda || '—'}</td>
              </tr>
              <tr>
                <th className="border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">참석 대상</th>
                <td className="border border-neutral-400 px-2 py-1">{attendeeLine || '—'}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2">2. 위 회의에 참석하여 주시기 바라며, 참석이 어려운 경우 사전에 알려 주시기 바랍니다. 끝.</p>
          <div className="mt-8 text-center">
            <div>{dateKo}</div>
            <div className="mt-1 text-[12px] font-bold">{state.orgInfo.name}장</div>
            <div className="mt-1 flex justify-center"><SealImg kind="org" size={44} /></div>
          </div>
        </div>
      </PrintPage> : null}

      {/* ② 회의록 */}
      {part === 'all' || part === 'minutes' ? <PrintPage title={`${round} ${m.kind} 결과보고서(회의록)`} sub={`${fmtKoFull(m.date)} ${m.time} · ${m.place}`} seal={false}>
        <table className="w-full border-collapse text-[10px]">
          <tbody>
            <tr>
              <th className="w-[72px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">회의명</th>
              <td className="border border-neutral-500 px-1.5 py-1">{round} {m.kind}</td>
              <th className="w-[54px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">일시</th>
              <td className="border border-neutral-500 px-1.5 py-1">{m.date} {m.time}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">장소</th>
              <td className="border border-neutral-500 px-1.5 py-1">{m.place}</td>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">위원장</th>
              <td className="border border-neutral-500 px-1.5 py-1">{chairName}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">참석</th>
              <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>
                {attendeeLine} {m.absent ? `(불참: ${m.absent})` : ''}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">안건</th>
              <td className="border border-neutral-500 px-1.5 py-1 whitespace-pre-line" colSpan={3}>{m.agenda || '—'}</td>
            </tr>
          </tbody>
        </table>

        <div className="mt-2 space-y-2 border border-neutral-400 px-3 py-2 text-[9.2px] leading-[1.65]">
          <div>
            <b>1. 기(起) — 개최 배경</b>
            <p className="mt-0.5 whitespace-pre-line">{m.intro || '—'}</p>
          </div>
          <div>
            <b>2. 승(承) — 보고사항</b>
            <p className="mt-0.5 whitespace-pre-line">{m.report || '—'}</p>
          </div>
          <div>
            <b>3. 전(轉) — 심의·논의</b>
            <p className="mt-0.5 whitespace-pre-line">{m.review || '—'}</p>
          </div>
          <div>
            <b>4. 결(結) — 의결 및 향후 계획</b>
            <p className="mt-0.5 whitespace-pre-line">{m.decision || '—'}</p>
            {m.nextDate ? <p className="mt-1">차기 회의: {fmtKoFull(m.nextDate)}</p> : null}
          </div>
        </div>

        <div className="mt-2 border border-neutral-400">
          <div className="border-b border-neutral-400 bg-neutral-100 px-2 py-0.5 text-[8.5px] font-bold">참석자 서명</div>
          <table className="w-full border-collapse text-[8px]">
            <tbody>
              <tr>
                {m.attendees.map((id) => (
                  <td key={id} className="border-r border-neutral-300 px-1 py-1 text-center align-bottom last:border-r-0">
                    <div className="text-[7.5px] text-neutral-600">{staffName(id)}</div>
                    <PrintSignProof ev={state.signatures[`staff:${id}`]} size={18} />
                  </td>
                ))}
                {!m.attendees.length ? <td className="px-2 py-2 text-center text-neutral-500">참석자 없음</td> : null}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-end justify-between text-[10px]">
          <span>{dateKo} 작성자 {staffName(m.author)}</span>
          <div className="flex items-end gap-6">
            <div className="text-center">
              <div className="mb-0.5">위원장 {chairName}</div>
              {chairSig ? <img src={chairSig} alt="위원장 서명" style={{ height: 26 }} /> : <div className="h-[26px] w-[90px] border-b border-neutral-400" />}
              <div className="text-[7px] text-neutral-600">{chairEv ? `전자서명 ${stampKo(chairEv.signedAt)}` : '서명 미등록'}</div>
            </div>
            <div className="text-center">
              <div className="mb-0.5">직인</div>
              <SealImg kind="org" size={38} />
            </div>
          </div>
        </div>
      </PrintPage> : null}

      {/* ③ 결과 보고 */}
      {part === 'all' || part === 'report' ? <PrintPage title="회의 결과 보고 기안문" sub={`${round} ${m.kind}`} seal={['org', 'rep']}>
        <div className="text-[10.5px] leading-relaxed">
          <div className="flex justify-between">
            <div>
              <div>수신: 내부결재(대표자)</div>
              <div>참조: 시설장</div>
              <div className="mt-1">제목: {round} {m.kind} 결과 보고 기안문</div>
            </div>
            <div className="text-right text-[8.5px] text-neutral-600">
              <div>{state.orgInfo.name}</div>
              <div>기관번호 {state.orgInfo.orgNo}</div>
            </div>
          </div>
          <div className="mt-2 border-t border-neutral-400 pt-2">
            1. 관련: {m.kind === '운영위원회' ? '노인복지법 제10조 및 시설 운영규정' : '급여제공 및 보호자 소통 지침'}
            <br />
            2. 위 호와 관련하여 {fmtKoFull(m.date)} 개최한 {round} {m.kind} 결과를 아래와 같이 보고합니다.
          </div>
          <table className="mt-2 w-full border-collapse text-[10px]">
            <tbody>
              <tr>
                <th className="w-[92px] border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">참석</th>
                <td className="border border-neutral-400 px-2 py-1">{attendeeLine || '—'}</td>
              </tr>
              <tr>
                <th className="border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">심의 결과</th>
                <td className="border border-neutral-400 px-2 py-1 whitespace-pre-line">{m.decision || '—'}</td>
              </tr>
              <tr>
                <th className="border border-neutral-400 bg-neutral-100 px-2 py-1 text-left">조치 사항</th>
                <td className="border border-neutral-400 px-2 py-1">
                  결정사항을 업무별 담당자에게 통보하고, 이행 결과를 차기 회의에 보고합니다.
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2">3. 붙임: 1) 회의 소집 통보 1부 2) {round} {m.kind} 회의록 1부. 끝.</p>
          <table className="mt-3 w-full border-collapse text-[8.5px]">
            <tbody>
              <tr>
                <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left">담당</th>
                <th className="w-[86px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left">시설장</th>
                <th className="w-[86px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left">대표자</th>
                <td className="border border-neutral-500 px-1 py-0.5 text-left" rowSpan={2}>
                  위 {round} {m.kind} 결과를 보고합니다.
                </td>
              </tr>
              <tr>
                {[m.author, '직2', '직1'].map((id) => {
                  const ev = state.signatures[`staff:${id}`]
                  return (
                    <td key={id} className="border border-neutral-500 px-1 py-1 align-bottom">
                      <div className="text-[8px]">{staffName(id)}</div>
                      {ev ? <img src={ev.dataUrl} alt="서명" style={{ height: 22 }} /> : <div className="text-[7px] text-neutral-500">(서명)</div>}
                    </td>
                  )
                })}
              </tr>
            </tbody>
          </table>
          <div className="mt-6 text-center">
            <div>{dateKo}</div>
            <div className="mt-1 text-[12px] font-bold">{state.orgInfo.name}장</div>
            <div className="mt-1 flex justify-center gap-3">
              <SealImg kind="org" size={42} />
              <SealImg kind="rep" size={42} />
            </div>
          </div>
        </div>
      </PrintPage> : null}
    </>
  )
}
