import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { polish } from '../lib/ai'
import { access, rolesTextOf} from '../lib/permissions'
import { todayISO } from '../lib/date'
import type { RightsCase } from '../lib/types'
import { cn } from '../lib/cn'
import { TierDocsCard } from '../components/TierDocs'

/* ────────────────────────────────────────────────────────────
 * 7-3 고충처리 · 노인인권 · 학대예방
 *  · 고충 / 인권침해 / 학대의심 / 인권교육 / 예방점검을 한 대장에서
 *  · 접수 → 조사 → 조치 → 통보·종결 단계와 외부 보고를 남긴다
 *  · 7-3 저장 결과가 평가 서류의 종사자 고충·노인인권 지표에 바로 반영
 * ──────────────────────────────────────────────────────────── */

const KINDS = ['고충', '인권침해', '학대의심', '인권교육', '예방점검']
const CHANNELS = ['방문', '전화', '보호자앱', '의견함', '직원 보고', '자체 점검']
const STATES: RightsCase['state'][] = ['접수', '조사 중', '조치 완료', '종결']
const REPORTS = ['없음', '지자체', '건강보험공단', '경찰', '의료기관']

const blank = (author: string): RightsCase => ({
  id: `rc${Date.now()}`,
  rid: '',
  kind: '고충',
  date: todayISO(),
  reporter: '',
  channel: '방문',
  content: '',
  investigation: '',
  action: '',
  state: '접수',
  reportTo: '없음',
  noticeDate: '',
  secret: false,
  author,
})

export function RightsPage() {
  const { state, setRid, update, setFlash } = useStore()
  const author = state.session?.userId ?? '직7'
  const all = state.rightsCases ?? []
  const [kind, setKind] = useState('전체')
  const [st, setSt] = useState('전체')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [q, setQ] = useState('')
  const [form, setForm] = useState<RightsCase | null>(null)
  const [editing, setEditing] = useState(false)
  const [ai, setAi] = useState<'content' | 'action' | null>(null)
  const [preview, setPreview] = useState<PreviewDoc[] | null>(null)
  const [detail, setDetail] = useState<RightsCase | null>(null)

  const nameOf = (id?: string) => state.residents.find((r) => r.id === id)?.name ?? id ?? '기관'
  const yearList = useMemo(() => {
    const ys = new Set<string>([String(new Date().getFullYear())])
    all.forEach((c) => c.date && ys.add(c.date.slice(0, 4)))
    return [...ys].sort().reverse()
  }, [all])

  const list = useMemo(
    () =>
      all
        .filter((c) => (kind === '전체' ? true : c.kind === kind))
        .filter((c) => (st === '전체' ? true : c.state === st))
        .filter((c) => (year === '전체' ? true : c.date.startsWith(year)))
        .filter((c) => (q.trim() ? `${nameOf(c.rid)} ${c.reporter} ${c.content} ${c.action}`.includes(q.trim()) : true))
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, kind, st, year, q],
  )

  const open = all.filter((c) => c.state === '접수' || c.state === '조사 중')
  const thisYear = all.filter((c) => c.date.startsWith(String(new Date().getFullYear())))
  const abuse = thisYear.filter((c) => c.kind === '학대의심').length
  const lastCheck = all.filter((c) => c.kind === '예방점검').map((c) => c.date).sort().at(-1)

  const save = () => {
    if (!form) return
    if (!form.content.trim()) {
      setFlash('사안 내용을 적어 주세요.')
      return
    }
    update((d) => {
      d.rightsCases = d.rightsCases ?? []
      const i = d.rightsCases.findIndex((c) => c.id === form.id)
      if (i >= 0) d.rightsCases[i] = form
      else d.rightsCases.unshift(form)
    })
    setForm(null)
    setFlash(editing ? '고충·인권 기록을 수정했습니다.' : '고충·인권 기록을 저장했습니다. 평가 서류에 반영됩니다.')
  }

  const prev = (kindValue: string) => all.filter((c) => c.kind === kindValue).sort((a, b) => b.date.localeCompare(a.date))[0]

  const docs = (): PreviewDoc[] => {
    const rows = list.slice().sort((a, b) => a.date.localeCompare(b.date))
    const out: PreviewDoc[] = [
      {
        name: '고충·인권 처리 대장',
        hint: '접수부터 조치·통보까지 한 장에 정리합니다. 비공개 사안은 내용을 줄여 적습니다.',
        node: (
          <PrintPage title="고충처리 및 노인인권 보호 대장" sub={`${year === '전체' ? '전체' : `${year}년`} · ${state.orgInfo.name}`} seal={['org']} wide>
            <PrintTable
              head={['연번', '접수일', '구분', '대상', '접수 경로', '사안 내용', '조사·조치', '상태', '외부 보고']}
              widths={['5%', '9%', '8%', '7%', '8%', '28%', '22%', '7%', '6%']}
              rows={
                rows.length
                  ? rows.map((c, i) => [
                      i + 1,
                      c.date,
                      c.kind,
                      nameOf(c.rid),
                      c.channel,
                      c.secret ? '(비공개 사안)' : c.content,
                      [c.investigation, c.action].filter(Boolean).join(' / ') || '-',
                      c.state,
                      c.reportTo,
                    ])
                  : [['', '', '기록 없음', '', '', '', '', '', '']]
              }
            />
            <div className="mt-2 text-[10px] leading-relaxed">
              고충은 접수일부터 14일 이내에 조사·처리하고 결과를 본인·보호자에게 알립니다. 학대의심 사안은 즉시 분리·보호 후 지자체와 건강보험공단에 보고합니다.
            </div>
          </PrintPage>
        ),
      },
    ]
    const check = prev('예방점검')
    out.push({
      name: '노인인권·학대예방 점검표',
      hint: check ? `최근 자체 점검 ${check.date} 기록을 서식으로 출력합니다.` : '예방점검 기록이 없어 빈 점검표로 출력합니다.',
      node: (
        <PrintPage title="노인인권 및 학대예방 자체점검표" sub={`${check?.date ?? todayISO()} · ${state.orgInfo.name}`} seal={['org']}>
          <PrintTable
            head={['영역', '점검 항목', '결과', '조치']}
            widths={['16%', '48%', '10%', '26%']}
            rows={[
              ['신체적 학대', '폭행·상해·신체 억제의 부당한 사용이 없는가', check ? '확인' : '', check ? '이상 없음' : ''],
              ['정서적 학대', '모욕·위협·무시하는 언어 사용이 없는가', check ? '확인' : '', check ? '이상 없음' : ''],
              ['방임', '식사·투약·위생·배설 지원이 적시에 이루어지는가', check ? '확인' : '', check ? '이상 없음' : ''],
              ['재산 관리', '현금·귀중품 보관과 사용 내역이 기록되는가', check ? '확인' : '', check ? '이상 없음' : ''],
              ['자기결정', '급여·외출·면회 결정에 본인 의사를 반영하는가', check ? '확인' : '', check ? '이상 없음' : ''],
              ['고충 접근성', '고충 의견함·보호자 앱 안내가 게시되어 있는가', check ? '확인' : '', check ? '이상 없음' : ''],
              ['인권교육', '종사자 인권교육을 분기 1회 실시했는가', check ? '확인' : '', check ? '이상 없음' : ''],
              ['신고 절차', '학대 신고 절차와 연락처를 종사자가 알고 있는가', check ? '확인' : '', check ? '이상 없음' : ''],
            ]}
          />
          <div className="mt-2 text-[10px] leading-relaxed">
            점검일 {check?.date ?? '—'} · 점검자 {check?.author ?? '—'} · 종합의견: {check ? `${check.investigation || check.content}` : '기록 없음'}
          </div>
          <div className="mt-6 flex justify-end gap-8 pr-4 text-[10.5px]">
            <div>점검자 ______________</div>
            <div>시설장 ______________</div>
          </div>
        </PrintPage>
      ),
    })
    return out
  }

  const canEdit = (c: RightsCase) => access(state, 'm-6-5', c.author).canEdit

  return (
    <>
      <PageHead
        no="7-3"
        title="고충처리·노인인권·학대예방"
        desc="고충·인권침해·학대의심 사안을 접수부터 조사·조치·통보까지 기록하고, 인권교육·예방점검 실적을 남깁니다. 저장 결과는 평가 서류의 고충·인권 지표에 바로 반영됩니다."
        actions={
          <>
            <Btn onClick={() => setPreview(docs())}>
              <Icon.doc className="h-4 w-4" /> 대장·점검표
            </Btn>
            <Btn
              variant="primary"
              onClick={() => {
                setEditing(false)
                setForm(blank(author))
              }}
            >
              <Icon.plus className="h-4 w-4" /> 고충·인권 기록
            </Btn>
          </>
        }
      />

      <TierDocsCard
        docKey="rights"
        no="7-3"
        title="고충·인권 운영"
        periodLabel={`${year === '전체' ? new Date().getFullYear() : year}년`}
        seed={{
          recipient: '아름다운요양원 전 직원',
          planTitle: `${year === '전체' ? new Date().getFullYear() : year}년 노인인권 보호 및 고충처리 계획`,
          planBody: `1. 목적\n어르신과 종사자의 인권을 보호하고 고충을 신속히 처리합니다.\n\n2. 추진 내용\n· 노인인권·학대예방 교육 분기 1회\n· 고충접수함·운영위원회를 통한 상시 접수\n· 학대의심 사안 즉시 분리·보호 및 지자체 보고\n\n3. 기록\n접수 → 사실 확인·조사 → 조치 → 본인·보호자 통보 → 종결 순으로 남깁니다.`,
          reportTitle: `${year === '전체' ? new Date().getFullYear() : year}년 노인인권·고충처리 결과보고서`,
          reportBody: `1. 실시 개요\n인권교육·예방점검과 고충 접수·처리 실적을 정리하였습니다.\n\n2. 주요 실적\n${state.rightsCases.filter((c) => c.date.startsWith(String(year === '전체' ? new Date().getFullYear() : year))).map((c) => `· ${c.date} ${c.kind} — ${c.state}`).join('\n') || '· 기록 없음'}\n\n3. 향후 계획\n처리 중 사안은 기한 내 종결하고, 예방점검을 정례화합니다.`,
          resultTitle: `${year === '전체' ? new Date().getFullYear() : year}년 노인인권·고충처리 결과 보고`,
          resultBody: `1. 노인인권 보호 및 고충처리 결과를 붙임과 같이 보고합니다.\n2. 학대의심 ${abuse}건, 처리 중 ${open.length}건\n3. 처리 중 사안은 조사 후 본인·보호자에게 통보하고 종결하겠습니다.\n\n붙임 1. 고충·인권 기록대장 1부. 끝.`,
        }}
        resultRows={state.rightsCases.slice(0, 20).map((c) => [c.kind, c.date, nameOf(c.rid), c.content, c.state, c.action])}
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="처리 중" value={open.length} unit="건" tone={open.length ? 'warn' : 'brand'} />
        <Stat label="올해 접수" value={thisYear.filter((c) => c.kind !== '예방점검' && c.kind !== '인권교육').length} unit="건" />
        <Stat label="학대의심" value={abuse} unit="건" tone={abuse ? 'danger' : 'gray'} />
        <Stat label="최근 예방점검" value={lastCheck?.slice(5).replace('-', '.') ?? '—'} tone={lastCheck ? 'brand' : 'warn'} />
      </div>

      {open.length ? (
        <Banner tone="warn">
          <b>처리 중 {open.length}건</b> — {open.slice(0, 3).map((c) => `${nameOf(c.rid)} ${c.kind}(${c.state})`).join(' · ')}.
          학대의심은 즉시 본인을 분리·보호하고 지자체에 보고한 뒤 이 화면에 기록해 주세요.
        </Banner>
      ) : null}

      <Card className="my-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
          <Pick value={year} onPick={setYear} ariaLabel="연도" size="sm" options={['전체', ...yearList].map((v) => ({ value: v, label: v === '전체' ? '연도 전체' : `${v}년` }))} />
          <Pick value={kind} onPick={setKind} ariaLabel="구분" size="sm" options={['전체', ...KINDS].map((v) => ({ value: v, label: v === '전체' ? '구분 전체' : v }))} />
          <Pick value={st} onPick={setSt} ariaLabel="처리 상태" size="sm" options={['전체', ...STATES].map((v) => ({ value: v, label: v === '전체' ? '상태 전체' : v }))} />
          <div className="relative">
            <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="대상·내용"
              className="w-[160px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
            />
          </div>
          <span className="ml-auto text-[12.5px] text-ink-600">{list.length}건</span>
        </div>
      </Card>

      <Card>
        <CardHead title="고충·인권 기록" sub="행을 누르면 조사·조치 내용을 봅니다" icon={<Icon.doc />} right={<Badge tone="gray">{list.length}건</Badge>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                <th className="w-[92px] px-2 py-2 font-semibold">접수일</th>
                <th className="w-[92px] px-2 py-2 font-semibold">구분</th>
                <th className="w-[86px] px-2 py-2 font-semibold">대상</th>
                <th className="w-[92px] px-2 py-2 font-semibold">경로</th>
                <th className="px-2 py-2 font-semibold">사안 내용</th>
                <th className="w-[96px] px-2 py-2 font-semibold">상태</th>
                <th className="w-[92px] px-2 py-2 font-semibold">외부 보고</th>
                <th className="w-[72px] px-2 py-2 text-center font-semibold">조회</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} className="row-hover border-b border-ink-100">
                  <td className="num px-2 py-1.5 text-[13px] text-ink-700">{c.date}</td>
                  <td className="px-2 py-1.5">
                    <Badge tone={c.kind === '학대의심' || c.kind === '인권침해' ? 'danger' : c.kind === '고충' ? 'warn' : 'blue'}>{c.kind}</Badge>
                  </td>
                  <td className="px-2 py-1.5 text-[13px] font-semibold text-ink-700">
                    {c.rid ? (
                      <button onClick={() => { setRid(c.rid!); setDetail(c) }} className="hover:text-brand-700">
                        {nameOf(c.rid)}
                      </button>
                    ) : (
                      <span className="text-ink-600">기관</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-800">{c.channel}</td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-700">
                    <span className="line-clamp-1">{c.secret ? '🔒 비공개 사안' : c.content}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <Badge tone={c.state === '종결' ? 'brand' : c.state === '조치 완료' ? 'blue' : 'warn'}>{c.state}</Badge>
                  </td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-800">{c.reportTo}</td>
                  <td className="px-2 py-1.5 text-center">
                    <button onClick={() => setDetail(c)} className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50">
                      조회
                    </button>
                  </td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-[13px] text-ink-600">
                    조건에 맞는 기록이 없습니다. [고충·인권 기록]으로 접수 내용을 남겨 주세요.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Banner tone="blue">
          <b>고충처리 절차</b> 접수 → 사실 확인·조사 → 조치 → 본인·보호자 통보 → 종결. 접수일부터 14일 이내 처리를 원칙으로 하고, 처리 결과를 7-3에 남깁니다.
        </Banner>
        <Banner tone="gray">
          <b>학대의심</b>은 즉시 피해자 분리·보호, 의료기관 확인, 지자체·공단 신고 후 기록합니다. 신고자 신분은 비공개로 관리합니다.
        </Banner>
      </div>

      {/* 상세 */}
      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.kind} 기록` : ''}
        sub={detail ? `${nameOf(detail.rid)} · ${detail.date} · ${detail.state}` : ''}
        size="lg"
        footer={
          detail ? (
            <>
              <Btn onClick={() => setPreview(docs())}>대장 미리보기</Btn>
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
                ['구분', detail.kind],
                ['대상', nameOf(detail.rid)],
                ['접수일', detail.date],
                ['접수·신고자', detail.reporter || '—'],
                ['접수 경로', detail.channel],
                ['상태', detail.state],
                ['외부 보고', detail.reportTo],
                ['통보일', detail.noticeDate || '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-3 rounded-lg border border-ink-100 px-3 py-2">
                  <span className="shrink-0 text-[12.5px] font-semibold text-ink-600">{k}</span>
                  <span className="text-right font-semibold text-ink-800">{v}</span>
                </div>
              ))}
            </div>
            {[
              ['사안 내용', detail.content],
              ['확인·조사', detail.investigation],
              ['조치 내용', detail.action],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-ink-100 px-3 py-2">
                <div className="mb-1 text-[12.5px] font-semibold text-ink-600">{k}</div>
                <p className="whitespace-pre-line leading-relaxed text-ink-700">{v || '—'}</p>
              </div>
            ))}
          </div>
        ) : null}
      </Modal>

      {/* 작성·수정 */}
      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? '고충·인권 기록 수정' : '고충·인권 기록'}
        sub="접수 → 조사 → 조치 → 통보 순서로 적으면 대장과 점검표에 그대로 정리됩니다."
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
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="구분">
              <Pick value={form.kind} ariaLabel="구분" onPick={(v) => setForm({ ...form, kind: v })} options={KINDS.map((k) => ({ value: k, label: k }))} />
            </Field>
            <Field label="대상 어르신" hint="기관 전체 사안이면 비워 둡니다.">
              <Sel
                value={form.rid ?? ''}
                onChange={(v) => setForm({ ...form, rid: v })}
                options={[{ value: '', label: '기관 전체' }, ...state.residents.map((r) => ({ value: r.id, label: `${r.name} · ${r.room}` }))]}
              />
            </Field>
            <Field label="접수일">
              <Inp type="date" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
            </Field>
            <Field label="접수·신고자" hint="보호자 이름 · 직원 이름 · 본인">
              <Inp value={form.reporter} onChange={(v) => setForm({ ...form, reporter: v })} placeholder="예) 보호자(자) · 김미숙 · 본인" />
            </Field>
            <Field label="접수 경로">
              <Pick value={form.channel} ariaLabel="접수 경로" onPick={(v) => setForm({ ...form, channel: v })} options={CHANNELS.map((c) => ({ value: c, label: c }))} />
            </Field>
            <Field label="처리 상태">
              <Pick value={form.state} ariaLabel="처리 상태" onPick={(v) => setForm({ ...form, state: v as RightsCase['state'] })} options={STATES.map((s) => ({ value: s, label: s }))} />
            </Field>
            <Field label="외부 보고">
              <Pick value={form.reportTo} ariaLabel="외부 보고" onPick={(v) => setForm({ ...form, reportTo: v })} options={REPORTS.map((r) => ({ value: r, label: r, tone: r === '없음' ? ('clear' as const) : undefined }))} />
            </Field>
            <Field label="본인·보호자 통보일">
              <Inp type="date" value={form.noticeDate} onChange={(v) => setForm({ ...form, noticeDate: v })} />
            </Field>
            <Field
              label="사안 내용"
              className="sm:col-span-2"
              required
              right={<AIBtn label="AI 다듬기" onClick={() => setAi('content')} />}
            >
              <Area value={form.content} onChange={(v) => setForm({ ...form, content: v })} rows={3} placeholder="접수된 내용을 사실 위주로 적습니다. (가상 사례)" />
            </Field>
            <Field label="확인·조사 내용" className="sm:col-span-2">
              <Area value={form.investigation} onChange={(v) => setForm({ ...form, investigation: v })} rows={2} placeholder="당사자 면담, 현장 확인, 관련 기록 확인" />
            </Field>
            <Field
              label="조치 내용"
              className="sm:col-span-2"
              right={<AIBtn label="AI 다듬기" onClick={() => setAi('action')} />}
            >
              <Area value={form.action} onChange={(v) => setForm({ ...form, action: v })} rows={3} placeholder="조치·개선 내용과 보호자 안내" />
            </Field>
            <Field label="작성자">
              <Sel value={form.author} onChange={(v) => setForm({ ...form, author: v })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
            </Field>
            <Field label="비공개">
              <button
                type="button"
                onClick={() => setForm({ ...form, secret: !form.secret })}
                className={cn('flex w-full items-center justify-between rounded-lg border px-3 py-2 text-[13.5px] font-semibold', form.secret ? 'border-danger-300 bg-danger-50 text-danger-700' : 'border-ink-200 bg-white text-ink-700')}
              >
                {form.secret ? '🔒 비공개 사안으로 관리' : '공개 가능'}
                <span className={cn('h-4 w-7 rounded-full transition', form.secret ? 'bg-danger-500' : 'bg-ink-200')}>
                  <span className={cn('block h-4 w-4 rounded-full bg-white shadow transition', form.secret && 'translate-x-3')} />
                </span>
              </button>
            </Field>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
              <span className="text-[12.5px] font-semibold text-ink-700">이전 기록 불러오기</span>
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    const p = prev(k)
                    if (!p) return
                    setForm({ ...form, kind: k, content: p.content, investigation: p.investigation, action: p.action, reportTo: p.reportTo })
                  }}
                  className="rounded-md border border-ink-200 bg-white px-2 py-[3px] text-[12px] font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai !== null}
        title="문구 다듬기"
        before={ai === 'content' ? form?.content ?? '' : form?.action ?? ''}
        after={polish(ai === 'content' ? form?.content ?? '' : form?.action ?? '', 'record')}
        onApply={(v) => {
          if (form) setForm({ ...form, ...(ai === 'content' ? { content: v } : { action: v }) })
          setAi(null)
        }}
        onClose={() => setAi(null)}
      />

      <DocPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        docs={preview ?? []}
        title="고충·인권 문서 미리보기"
        sub="대장과 자체점검표를 확인한 뒤 인쇄하거나 PDF로 저장하세요."
      />
    </>
  )
}
