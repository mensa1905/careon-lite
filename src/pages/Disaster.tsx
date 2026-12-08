import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, MultiChips, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { polish } from '../lib/ai'
import {  access, rolesTextOf } from '../lib/permissions'
import { staffName } from '../lib/office'
import { todayISO } from '../lib/date'
import type { DisasterDrill, EmergencyContact } from '../lib/types'
import { cn } from '../lib/cn'
import { TierDocsCard } from '../components/TierDocs'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 7-4 재해재난 · 비상연락망
 *  · 화재·지진·태풍·폭설·정전·단수·가스·감염병의 훈련/발생/점검 기록
 *  · 내부 역할별·외부 기관별 비상연락망을 관리하고 A4 한 장으로 출력
 * ──────────────────────────────────────────────────────────── */

const KINDS = ['화재', '지진', '태풍·호우', '폭설·한파', '정전', '단수', '가스누출', '감염병', '기타']
const TYPES: DisasterDrill['type'][] = ['훈련', '발생', '점검']

const blankLog = (author: string): DisasterDrill => ({
  id: `ds${Date.now()}`,
  date: todayISO(),
  kind: '화재',
  type: '점검',
  content: '',
  action: '',
  report: '',
  participants: [],
  minutes: '30',
  author,
})

const blankContact = (): EmergencyContact => ({ id: `ec${Date.now()}`, kind: '내부', role: '', name: '', phone: '', alt: '', note: '' })

export function DisasterPage() {
  const { state, update, setFlash } = useStore()
  const author = state.session?.userId ?? '직2'
  const logs = state.disasters ?? []
  const contacts = state.emergencyContacts ?? []
  const [tab, setTab] = useState<'log' | 'contact'>('log')
  const [kind, setKind] = useState('전체')
  const [type, setType] = useState('전체')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<DisasterDrill | null>(null)
  const [editing, setEditing] = useState(false)
  const [detail, setDetail] = useState<DisasterDrill | null>(null)
  const [ai, setAi] = useState(false)
  const [preview, setPreview] = useState<PreviewDoc[] | null>(null)
  const [cForm, setCForm] = useState<EmergencyContact | null>(null)

  const year = todayISO().slice(0, 4)
  const thisYear = logs.filter((d) => d.date.startsWith(year))
  const drills = thisYear.filter((d) => d.type === '훈련')
  const month = todayISO().slice(0, 7)
  const thisMonth = logs.filter((d) => d.date.startsWith(month))

  const list = useMemo(
    () =>
      logs
        .filter((d) => (kind === '전체' ? true : d.kind === kind))
        .filter((d) => (type === '전체' ? true : d.type === type))
        .filter((d) => (q.trim() ? `${d.kind} ${d.content} ${d.action}`.includes(q.trim()) : true))
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    [logs, kind, type, q],
  )

  const saveLog = () => {
    if (!form) return
    if (!form.content.trim()) {
      setFlash('상황·점검 내용을 적어 주세요.')
      return
    }
    update((d) => {
      d.disasters = d.disasters ?? []
      const i = d.disasters.findIndex((x) => x.id === form.id)
      if (i >= 0) d.disasters[i] = form
      else d.disasters.unshift(form)
    })
    setForm(null)
    setFlash(editing ? '재해재난 기록을 수정했습니다.' : '재해재난 기록을 저장했습니다. 평가 서류의 재난 대응 지표에 반영됩니다.')
  }

  const saveContact = () => {
    if (!cForm) return
    if (!cForm.role.trim() || !cForm.phone.trim()) {
      setFlash('역할과 연락처를 적어 주세요.')
      return
    }
    update((d) => {
      d.emergencyContacts = d.emergencyContacts ?? []
      const i = d.emergencyContacts.findIndex((c) => c.id === cForm.id)
      if (i >= 0) d.emergencyContacts[i] = cForm
      else d.emergencyContacts.push(cForm)
    })
    setCForm(null)
    setFlash('비상연락망을 저장했습니다.')
  }

  const removeContact = async (c: EmergencyContact) => {
    if (!await askConfirm(`${c.role} 연락처를 삭제할까요?`)) return
    update((d) => {
      d.emergencyContacts = (d.emergencyContacts ?? []).filter((x) => x.id !== c.id)
    })
    setFlash('비상연락처를 삭제했습니다.')
  }

  const docs = (): PreviewDoc[] => [
    {
      name: '재해재난 대응 기록',
      hint: '훈련·발생·점검 기록을 연도 기준으로 정리합니다.',
      node: (
        <PrintPage title="재해재난 대응 기록부" sub={`${year}년 · ${state.orgInfo.name}`} seal={['org']} wide>
          <PrintTable
            head={['연번', '일자', '구분', '유형', '상황·점검 내용', '대응·조치', '참여', '보고']}
            widths={['5%', '9%', '6%', '8%', '32%', '24%', '9%', '7%']}
            rows={
              thisYear.length
                ? thisYear
                    .slice()
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map((d, i) => [i + 1, d.date, d.type, d.kind, d.content, d.action || '-', `${d.participants.length}명`, d.report || '-'])
                : [['', '', '기록 없음', '', '', '', '', '']]
            }
          />
          <div className="mt-2 text-[10px] leading-relaxed">
            재난 대응 훈련은 연 1회 이상 실시하고, 발생 시 119 신고·대피·인원 확인·보호자 통보 순서로 대응합니다. 점검 결과 보완 사항은 담당·기한을 정해 조치합니다.
          </div>
        </PrintPage>
      ),
    },
    {
      name: '비상연락망',
      hint: '내부 역할별 연락처와 외부 신고·협력 기관을 한 장에 출력합니다.',
      node: (
        <PrintPage title="재난 대비 비상연락망" sub={`${state.orgInfo.name} · ${todayISO()} 기준`} seal={['org']}>
          <div className="mb-1 text-[11px] font-bold">1. 내부 연락 체계</div>
          <PrintTable
            head={['역할', '담당', '휴대폰', '대체 연락처', '비고']}
            rows={contacts.filter((c) => c.kind === '내부').map((c) => [c.role, c.name, c.phone, c.alt || '-', c.note || '-'])}
          />
          <div className="mb-1 mt-3 text-[11px] font-bold">2. 외부 신고·협력 기관</div>
          <PrintTable
            head={['기관', '연락처', '용도', '비고']}
            rows={contacts.filter((c) => c.kind === '외부').map((c) => [c.role ? `${c.role} (${c.name})` : c.name, c.phone, c.name === '119' ? '화재·응급 이송' : '신고·연계', c.note || '-'])}
          />
          <div className="mt-2 rounded border border-neutral-400 px-2 py-1.5 text-[10px] leading-relaxed">
            <b>대응 순서</b> ① 상황 발견·전파 ② 119 신고 및 대피 유도 ③ 인원 확인·부상자 처치 ④ 보호자 통보 ⑤ 지자체·공단 보고 ⑥ 기록·복구
          </div>
        </PrintPage>
      ),
    },
  ]

  const canEdit = (d: DisasterDrill) => access(state, 'm-6-6', d.author).canEdit

  return (
    <>
      <PageHead
        no="7-4"
        title="재해재난·비상연락망"
        desc="화재·지진·태풍·폭설·정전·단수·가스·감염병 대비 훈련과 점검을 기록하고, 내부·외부 비상연락망을 관리합니다."
        actions={
          <>
            <Btn onClick={() => setPreview(docs())}>
              <Icon.doc className="h-4 w-4" /> 기록부·연락망
            </Btn>
            {tab === 'log' ? (
              <Btn
                variant="primary"
                onClick={() => {
                  setEditing(false)
                  setForm(blankLog(author))
                }}
              >
                <Icon.plus className="h-4 w-4" /> 재난 기록
              </Btn>
            ) : (
              <Btn variant="primary" onClick={() => setCForm(blankContact())}>
                <Icon.plus className="h-4 w-4" /> 연락처 추가
              </Btn>
            )}
          </>
        }
        children={
          <div className="flex gap-1.5">
            {[
              ['log', '재해재난 일지'],
              ['contact', '비상연락망'],
            ].map(([k, label]) => (
              <button key={k} onClick={() => setTab(k as 'log' | 'contact')} className={cn('tab', tab === k && 'tab-active')}>
                {label}
              </button>
            ))}
          </div>
        }
      />

      <TierDocsCard
        docKey="disaster"
        no="7-4"
        title="재해재난 대응"
        periodLabel={`${year}년`}
        seed={{
          recipient: '아름다운요양원 전 직원',
          planTitle: `${year}년 재해재난 대응 계획`,
          planBody: `1. 목적\n화재·지진·태풍·폭설·정전·단수·가스·감염병 등 재난 상황에서 어르신과 직원의 안전을 확보합니다.\n\n2. 추진 내용\n· 분기별 재난 대응훈련(화재·지진 중심)\n· 비상연락망·대피로·소화기 점검\n· 취약 어르신(와상·인지저하) 우선 대피 계획\n\n3. 기록\n훈련·발생·점검을 일지로 남기고 결과를 운영위원회에 보고합니다.`,
          reportTitle: `${year}년 재해재난 대응 결과보고서`,
          reportBody: `1. 실시 개요\n${year}년 재난 대응훈련·점검을 실시하였습니다.\n\n2. 실적\n${state.disasters.filter((d) => d.date.startsWith(String(year))).map((d) => `· ${d.date} ${d.type} ${d.kind} — ${d.content}`).join('\n') || '· 기록 없음'}\n\n3. 개선 사항\n훈련 결과 발견된 문제점을 보완하고 다음 훈련에 반영합니다.`,
          resultTitle: `${year}년 재해재난 대응 결과 보고`,
          resultBody: `1. ${year}년 재해재난 대응훈련·점검 결과를 붙임과 같이 보고합니다.\n2. 훈련 ${drills.length}회 실시, 비상연락처 ${contacts.length}개 관리\n3. 미흡 사항은 보완하여 재훈련하겠습니다.\n\n붙임 1. 재해재난 일지 1부.\n붙임 2. 비상연락망 1부. 끝.`,
        }}
        resultRows={state.disasters.slice(0, 20).map((d) => [d.type, d.date, d.kind, d.content, '', staffName(state, d.author)])}
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={`${year}년 훈련`} value={drills.length} unit="회" tone={drills.length ? 'brand' : 'warn'} />
        <Stat label="최근 훈련" value={drills.map((d) => d.date).sort().at(-1)?.slice(5).replace('-', '.') ?? '—'} />
        <Stat label="이번 달 점검" value={thisMonth.filter((d) => d.type === '점검').length} unit="건" />
        <Stat label="비상연락처" value={contacts.length} unit="개" tone="blue" />
      </div>

      {tab === 'log' ? (
        <>
          <Card className="mb-3">
            <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
              <Pick value={kind} onPick={setKind} ariaLabel="재난 유형" size="sm" options={['전체', ...KINDS].map((v) => ({ value: v, label: v === '전체' ? '유형 전체' : v }))} />
              <Pick value={type} onPick={setType} ariaLabel="구분" size="sm" options={['전체', ...TYPES].map((v) => ({ value: v, label: v === '전체' ? '구분 전체' : v }))} />
              <div className="relative">
                <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="내용 검색"
                  className="w-[160px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
                />
              </div>
              <span className="ml-auto text-[12.5px] text-ink-600">{list.length}건</span>
            </div>
          </Card>

          <Card>
            <CardHead title="재해재난 기록" sub="행을 누르면 수정" icon={<Icon.alert />} right={<Badge tone="gray">{list.length}건</Badge>} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                    <th className="w-[92px] px-2 py-2 font-semibold">일자</th>
                    <th className="w-[62px] px-2 py-2 font-semibold">구분</th>
                    <th className="w-[92px] px-2 py-2 font-semibold">유형</th>
                    <th className="px-2 py-2 font-semibold">상황·점검 내용</th>
                    <th className="w-[160px] px-2 py-2 font-semibold">대응·조치</th>
                    <th className="w-[72px] px-2 py-2 font-semibold">참여</th>
                    <th className="w-[64px] px-2 py-2 text-center font-semibold">조회</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((d) => (
                    <tr key={d.id} className="row-hover border-b border-ink-100">
                      <td className="num px-2 py-1.5 text-[13px] text-ink-700">{d.date}</td>
                      <td className="px-2 py-1.5">
                        <Badge tone={d.type === '발생' ? 'danger' : d.type === '훈련' ? 'brand' : 'blue'}>{d.type}</Badge>
                      </td>
                      <td className="px-2 py-1.5 text-[13px] font-semibold text-ink-700">{d.kind}</td>
                      <td className="px-2 py-1.5 text-[12.5px] text-ink-700">
                        <span className="line-clamp-1">{d.content}</span>
                      </td>
                      <td className="px-2 py-1.5 text-[12.5px] text-ink-700">
                        <span className="line-clamp-1">{d.action || '-'}</span>
                      </td>
                      <td className="num px-2 py-1.5 text-[12.5px] text-ink-800">{d.participants.length}명</td>
                      <td className="px-2 py-1.5 text-center">
                        <button onClick={() => setDetail(d)} className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50">
                          조회
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!list.length ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-10 text-center text-[13px] text-ink-600">
                        조건에 맞는 기록이 없습니다. [재난 기록]으로 훈련·점검 결과를 남겨 주세요.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <Card>
          <CardHead title="비상연락망" sub="내부 역할별·외부 기관별" icon={<Icon.bell />} right={<Badge tone="gray">{contacts.length}개</Badge>} />
          <div className="grid gap-3 p-3 lg:grid-cols-2">
            {(['내부', '외부'] as const).map((k) => (
              <div key={k}>
                <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-ink-700">
                  <Badge tone={k === '내부' ? 'brand' : 'blue'}>{k}</Badge>
                  {k === '내부' ? '역할별 담당' : '신고·협력 기관'}
                </div>
                <div className="overflow-hidden rounded-xl border border-ink-200">
                  {contacts
                    .filter((c) => c.kind === k)
                    .map((c) => (
                      <div key={c.id} className="flex items-start gap-2 border-b border-ink-100 px-3 py-2 last:border-b-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <b className="text-[13.5px] text-ink-800">{c.role || c.name}</b>
                            {c.kind === '내부' ? <span className="text-[12.5px] text-ink-700">{c.name}</span> : null}
                          </div>
                          <div className="num mt-0.5 text-[12.5px] text-ink-800">
                            {c.phone}
                            {c.alt ? <span className="text-ink-600"> · 대체 {c.alt}</span> : null}
                          </div>
                          {c.note ? <div className="text-[11.5px] text-ink-600">{c.note}</div> : null}
                        </div>
                        <button onClick={() => setCForm(c)} className="rounded border border-ink-200 px-1.5 py-0.5 text-[11.5px] font-semibold text-ink-700 hover:bg-ink-50">
                          수정
                        </button>
                        <button onClick={() => removeContact(c)} className="rounded border border-danger-200 px-1.5 py-0.5 text-[11.5px] font-semibold text-danger-600 hover:bg-danger-50">
                          삭제
                        </button>
                      </div>
                    ))}
                  {!contacts.filter((c) => c.kind === k).length ? <div className="px-3 py-5 text-center text-[12.5px] text-ink-600">등록된 연락처가 없습니다.</div> : null}
                </div>
              </div>
            ))}
          </div>
          <div className="px-3 pb-3">
            <Banner tone="gray">
              비상연락망은 <b>분기 1회</b> 이상 실제 연락처와 대체 연락처를 확인합니다. 개인 휴대전화는 시제품에서 가상 번호(010-2000-000n)만 씁니다.
            </Banner>
          </div>
        </Card>
      )}

      {/* 재난 기록 상세 */}
      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.type} · ${detail.kind}` : ''}
        sub={detail ? `${detail.date} · ${staffName(state, detail.author)}` : ''}
        size="lg"
        footer={
          detail ? (
            <>
              <Btn onClick={() => setPreview(docs())}>기록부 미리보기</Btn>
              <Btn
                variant="primary"
                disabled={!canEdit(detail)}
                title={!canEdit(detail) ? '본인이 작성한 기록만 수정할 수 있습니다.' : undefined}
                onClick={() => {
                  setEditing(true)
                  setForm(detail)
                  setDetail(null)
                }}
              >
                수정
              </Btn>
            </>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-2.5 text-[13.5px]">
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ['일자', detail.date],
                ['구분', detail.type],
                ['유형', detail.kind],
                ['참여', `${detail.participants.length}명`],
                ['소요 시간', detail.minutes ? `${detail.minutes}분` : '—'],
                ['보고·연락', detail.report || '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-3 rounded-lg border border-ink-100 px-3 py-2">
                  <span className="shrink-0 text-[12.5px] font-semibold text-ink-600">{k}</span>
                  <span className="text-right font-semibold text-ink-800">{v}</span>
                </div>
              ))}
            </div>
            {[
              ['상황·점검 내용', detail.content],
              ['대응·조치', detail.action],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-ink-100 px-3 py-2">
                <div className="mb-1 text-[12.5px] font-semibold text-ink-600">{k}</div>
                <p className="whitespace-pre-line leading-relaxed text-ink-700">{v || '—'}</p>
              </div>
            ))}
          </div>
        ) : null}
      </Modal>

      {/* 재난 기록 작성 */}
      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? '재해재난 기록 수정' : '재해재난 기록'}
        sub="훈련·발생·점검 결과와 조치 내용을 남기면 연간 기록부로 출력됩니다."
        size="lg"
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveLog}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="일자">
              <Inp type="date" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
            </Field>
            <Field label="구분">
              <Pick value={form.type} ariaLabel="구분" onPick={(v) => setForm({ ...form, type: v as DisasterDrill['type'] })} options={TYPES.map((t) => ({ value: t, label: t }))} />
            </Field>
            <Field label="유형">
              <Pick value={form.kind} ariaLabel="유형" onPick={(v) => setForm({ ...form, kind: v })} options={KINDS.map((k) => ({ value: k, label: k }))} />
            </Field>
            <Field label="소요 시간(분)">
              <Inp value={form.minutes} onChange={(v) => setForm({ ...form, minutes: v.replace(/[^0-9]/g, '') })} />
            </Field>
            <Field
              label="상황·점검 내용"
              className="sm:col-span-2"
              right={<AIBtn label="AI 다듬기" onClick={() => setAi(true)} />}
            >
              <Area value={form.content} onChange={(v) => setForm({ ...form, content: v })} rows={3} placeholder="예) 조리실 발화 상황을 가정해 대피로·대피 장소를 확인하였다. (가상 훈련)" />
            </Field>
            <Field label="대응·조치" className="sm:col-span-2">
              <Area value={form.action} onChange={(v) => setForm({ ...form, action: v })} rows={3} placeholder="대피 유도, 부상자 처치, 보완 사항과 담당·기한" />
            </Field>
            <Field label="보고·연락">
              <Inp value={form.report} onChange={(v) => setForm({ ...form, report: v })} placeholder="119 신고 · 지자체 보고 · 자체 기록" />
            </Field>
            <Field label="작성자">
              <Sel value={form.author} onChange={(v) => setForm({ ...form, author: v })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
            </Field>
            <Field label={`참여·대상 직원 (${form.participants.length}명)`} className="sm:col-span-2">
              <MultiChips
                options={state.staff.map((s) => s.id)}
                values={form.participants}
                onToggle={(v) => setForm({ ...form, participants: form.participants.includes(v) ? form.participants.filter((x) => x !== v) : [...form.participants, v] })}
                size="sm"
              />
            </Field>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
              <span className="text-[12.5px] font-semibold text-ink-700">이전 {form.type} 기록 불러오기</span>
              {logs
                .filter((d) => d.type === form.type && d.id !== form.id)
                .slice(0, 3)
                .map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setForm({ ...form, content: d.content, action: d.action, participants: d.participants })}
                    className="rounded-md border border-ink-200 bg-white px-2 py-[3px] text-[12px] font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
                  >
                    {d.date.slice(5)} {d.kind}
                  </button>
                ))}
              {!logs.filter((d) => d.type === form.type && d.id !== form.id).length ? <span className="text-[12px] text-ink-600">이전 기록이 없습니다.</span> : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 연락처 작성 */}
      <Modal
        open={cForm !== null}
        onClose={() => setCForm(null)}
        title="비상연락처"
        sub="내부는 역할·담당자, 외부는 기관·연락처를 적습니다."
        size="md"
        footer={
          <>
            <Btn onClick={() => setCForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={saveContact}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {cForm ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="구분">
              <Pick value={cForm.kind} ariaLabel="구분" onPick={(v) => setCForm({ ...cForm, kind: v as '내부' | '외부' })} options={[{ value: '내부', label: '내부' }, { value: '외부', label: '외부' }]} />
            </Field>
            <Field label="역할·기관명" required>
              <Inp value={cForm.role} onChange={(v) => setCForm({ ...cForm, role: v })} placeholder="현장 지휘 · 119" />
            </Field>
            <Field label="담당자·기관" hint="내부 직원은 이름으로 적습니다">
              <Inp value={cForm.name} onChange={(v) => setCForm({ ...cForm, name: v })} placeholder="이상훈 · 소방서" />
            </Field>
            <Field label="연락처" required>
              <Inp value={cForm.phone} onChange={(v) => setCForm({ ...cForm, phone: v })} placeholder="010-2000-0002 · 119" />
            </Field>
            <Field label="대체 연락처">
              <Inp value={cForm.alt} onChange={(v) => setCForm({ ...cForm, alt: v })} />
            </Field>
            <Field label="비고">
              <Inp value={cForm.note} onChange={(v) => setCForm({ ...cForm, note: v })} placeholder="대피 유도·인원 확인" />
            </Field>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai}
        title="상황·점검 내용 다듬기"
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
        title="재해재난 문서 미리보기"
        sub="기록부와 비상연락망을 확인한 뒤 인쇄하거나 PDF로 저장하세요."
      />
    </>
  )
}
