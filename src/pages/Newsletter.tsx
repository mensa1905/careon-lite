import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Pick, Stat } from '../components/ui'
import { DocToolbar, Ro } from '../components/DocMode'
import { AIDialog } from '../components/AIDialog'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { PrintPage } from '../components/PrintDocs'
import { SealImg } from '../components/Seal'
import { LETTER_TEMPLATES, targetsOf, templateBody, type LetterTemplate } from '../data/letters'
import { access } from '../lib/permissions'
import { polish } from '../lib/ai'
import { nowStamp } from '../lib/date'
import type { LetterReceipt, Newsletter, Resident } from '../lib/types'
import { cn } from '../lib/cn'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 1-6 가정통신문 — 작성 · 템플릿 · 발송 이력 · 보호자 전달/수신 확인
 *  · 기본은 조회 모드, [작성]/[수정] → [저장]/[취소]로만 값이 바뀐다.
 *  · 전체/개별 발송을 나눠 이력을 남기고, 수신자별 전달·확인을 기록한다.
 *  · A4 미리보기(수신자별 1장) 후 인쇄·PDF 저장. 입·퇴소·계약 안내는 1-3.
 * ──────────────────────────────────────────────────────────── */

const CHANNELS: Newsletter['channel'][] = ['가정통신문 인쇄', '문자', '카카오톡', '보호자 앱']

export function NewsletterPage() {
  const { state, update, setFlash, printDoc, go, today } = useStore()
  const letters = state.letters ?? []
  const residents = state.residents
  const [selId, setSelId] = useState<string | null>(letters[0]?.id ?? null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Newsletter | null>(null)
  const [ai, setAi] = useState(false)
  const [preview, setPreview] = useState(false)
  const [monthFilter, setMonthFilter] = useState('전체')
  /** 오른쪽 어르신별 맞춤 기록에서 보고 있는 어르신 */
  const [perRid, setPerRid] = useState('')

  const canWrite = access(state, 'm-1-6').canWrite
  const myId = state.session?.userId ?? '직7'
  const sel = letters.find((l) => l.id === selId) ?? null
  const doc = editing && draft ? draft : sel

  const months = useMemo(() => Array.from(new Set(letters.map((l) => l.month))).sort().reverse(), [letters])
  const list = useMemo(
    () => letters.filter((l) => monthFilter === '전체' || l.month === monthFilter).slice().sort((a, b) => b.month.localeCompare(a.month)),
    [letters, monthFilter],
  )

  const thisMonth = today.slice(0, 7)
  const monthLetters = letters.filter((l) => l.month === thisMonth)
  const sentCount = monthLetters.filter((l) => l.sentAt).length
  const pendingCount = monthLetters.length - sentCount
  const confirmRate = (() => {
    let total = 0
    let done = 0
    letters.forEach((l) => {
      targetsOf(l, residents).forEach((r) => {
        total += 1
        if (l.receipts.find((x) => x.rid === r.id)?.confirmedAt) done += 1
      })
    })
    return total ? Math.round((done / total) * 100) : 0
  })()

  const blank = (): Newsletter => ({
    id: `nl${Date.now()}`,
    month: thisMonth,
    title: '',
    body: '',
    scope: '전체',
    rids: [],
    channel: '가정통신문 인쇄',
    sentAt: '',
    receipts: [],
    personal: {},
    author: myId,
  })

  const beginNew = () => {
    if (!canWrite) return
    setSelId(null)
    setDraft(blank())
    setEditing(true)
  }

  const beginEdit = () => {
    if (!doc) return
    setDraft(JSON.parse(JSON.stringify(doc)))
    setEditing(true)
  }

  const patch = (p: Partial<Newsletter>) => setDraft((d) => (d ? { ...d, ...p } : d))

  /** 어르신별 맞춤 기록 수정 */
  const patchPersonal = (rid: string, v: string) =>
    setDraft((d) => (d ? { ...d, personal: { ...(d.personal ?? {}), [rid]: v } } : d))

  const save = () => {
    if (!draft) return
    const next = { ...draft }
    if (!next.title.trim()) {
      setFlash('제목을 입력해 주세요.')
      return
    }
    next.personal = next.personal ?? {}
    /* 수신자 명단에 맞춰 확인 기록 자리를 만든다 */
    const targets = targetsOf(next, residents)
    const old = new Map((draft.receipts ?? []).map((r) => [r.rid, r]))
    next.receipts = targets.map<LetterReceipt>((r) => old.get(r.id) ?? { rid: r.id, delivered: !!next.sentAt, confirmedAt: '', memo: '' })
    update((d) => {
      const i = d.letters.findIndex((l) => l.id === next.id)
      if (i >= 0) d.letters[i] = next
      else d.letters.unshift(next)
    })
    setSelId(next.id)
    setEditing(false)
    setFlash('가정통신문을 저장했습니다.')
  }

  const cancel = () => {
    setEditing(false)
    setDraft(null)
    if (!selId && letters.length) setSelId(letters[0].id)
  }

  const applyTemplate = (t: LetterTemplate) => {
    if (!draft) return
    const body = templateBody(t, state.orgInfo.name)
    setDraft({
      ...draft,
      title: t.title,
      body,
      month: draft.month || `${today.slice(0, 4)}-${String(t.month).padStart(2, '0')}`,
    })
    setFlash(`「${t.title}」 템플릿을 넣었습니다. 우리 기관 상황에 맞게 고쳐 쓰세요.`)
  }

  const markSent = () => {
    if (!draft) return
    const at = nowStamp()
    const targets = targetsOf(draft, residents)
    const old = new Map((draft.receipts ?? []).map((r) => [r.rid, r]))
    setDraft({
      ...draft,
      sentAt: at,
      receipts: targets.map((r) => {
        const prev = old.get(r.id)
        return { rid: r.id, delivered: true, confirmedAt: prev?.confirmedAt ?? '', memo: prev?.memo ?? '' }
      }),
    })
    setFlash('발송 완료로 기록했습니다. [저장]을 눌러 반영하세요.')
  }

  const toggleReceipt = (rid: string, key: 'delivered' | 'confirmed') => {
    if (!draft) return
    const targets = targetsOf(draft, residents)
    const list = targets.map((r) => draft.receipts.find((x) => x.rid === r.id) ?? { rid: r.id, delivered: false, confirmedAt: '', memo: '' })
    setDraft({
      ...draft,
      receipts: list.map((r) => {
        if (r.rid !== rid) return r
        if (key === 'delivered') return { ...r, delivered: !r.delivered }
        return { ...r, confirmedAt: r.confirmedAt ? '' : nowStamp() }
      }),
    })
  }

  const targets = doc ? targetsOf(doc, residents) : []
  const activePer = targets.find((r) => r.id === perRid) ?? targets[0]
  const personalCount = targets.filter((r) => !!(doc?.personal?.[r.id] ?? '').trim()).length
  const receipts = doc?.receipts ?? []
  const confirmed = targets.filter((r) => receipts.find((x) => x.rid === r.id)?.confirmedAt).length
  const delivered = targets.filter((r) => receipts.find((x) => x.rid === r.id)?.delivered).length

  const letterDoc = (resident?: Resident) =>
    doc ? <LetterDoc letter={doc} resident={resident} orgName={state.orgInfo.name} today={today} /> : null

  const previewDocs: PreviewDoc[] = targets.slice(0, 9).map((r, i) => ({
    name: `${r.name} 보호자`,
    hint: `${doc?.month ?? ''} · 수신자별 1장 (${i + 1}/${Math.min(9, targets.length)})`,
    node: letterDoc(r),
  }))

  return (
    <>
      <PageHead
        no="1-6"
        title="가정통신문"
        signScope={selId ?? 'all'}
        desc="월별 안내문을 작성해 전체·개별로 발송하고, 보호자 전달·수신 확인까지 기록합니다. 작성한 통신문은 A4 한 장으로 출력됩니다."
        actions={
          <>
            <Btn onClick={() => go('admit')} title="입소·퇴소·계약갱신·계약종료 안내는 1-3에서 처리합니다.">
              <Icon.chevron className="h-4 w-4 rotate-180" /> 입·퇴소·계약 안내(1-3)
            </Btn>
            <Btn variant="primary" onClick={beginNew} disabled={!canWrite}>
              <Icon.plus className="h-4 w-4" /> 작성
            </Btn>
          </>
        }
      />

      <TierDocsForScreen screen="m-1-6" />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="이번 달 발송" value={sentCount} unit="건" tone="brand" />
        <Stat label="미발송" value={pendingCount} unit="건" tone={pendingCount ? 'warn' : 'gray'} />
        <Stat label="전체 이력" value={letters.length} unit="건" />
        <Stat label="수신 확인률" value={confirmRate} unit="%" />
      </div>

      <div className="grid gap-3 xl:grid-cols-[264px_minmax(0,1fr)]">
        {/* ── 발송 이력 목록 ── */}
        <Card className="h-fit">
          <CardHead title="발송 이력" sub="월별 가정통신문" icon={<Icon.history />} right={<Badge tone="gray">{list.length}건</Badge>} />
          <div className="flex flex-wrap gap-1 border-b border-ink-100 px-2.5 py-2">
            {['전체', ...months].map((m) => (
              <button
                key={m}
                onClick={() => setMonthFilter(m)}
                className={cn(
                  'rounded-md border px-1.5 py-[2px] text-[12px] font-semibold transition',
                  monthFilter === m ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                )}
              >
                {m === '전체' ? '전체' : m.replace('-', '.')}
              </button>
            ))}
          </div>
          <div className="max-h-[560px] overflow-y-auto p-2">
            {list.map((l) => {
              const t = targetsOf(l, residents)
              const c = t.filter((r) => l.receipts.find((x) => x.rid === r.id)?.confirmedAt).length
              return (
                <button
                  key={l.id}
                  onClick={async () => {
                    if (editing && !await askConfirm('수정 중인 내용을 버리고 다른 통신문을 열까요?')) return
                    setEditing(false)
                    setDraft(null)
                    setSelId(l.id)
                  }}
                  className={cn(
                    'mb-1 w-full rounded-lg border px-2.5 py-2 text-left transition',
                    l.id === selId && !editing ? 'border-brand-300 bg-brand-50/70' : 'border-transparent hover:bg-ink-50',
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="num text-[11.5px] font-bold text-ink-600">{l.month.replace('-', '.')}</span>
                    <Badge tone={l.sentAt ? 'brand' : 'warn'}>{l.sentAt ? '발송' : '미발송'}</Badge>
                    <span className="ml-auto text-[11px] text-ink-600">{l.scope}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[13.5px] font-bold text-ink-800">{l.title || '(제목 없음)'}</div>
                  <div className="mt-0.5 text-[11.5px] text-ink-600">
                    대상 {t.length}명 · 확인 {c}/{t.length} · {l.channel}
                  </div>
                </button>
              )
            })}
            {!list.length ? <div className="px-2 py-8 text-center text-[13px] text-ink-600">통신문 이력이 없습니다. 「작성」으로 시작하세요.</div> : null}
          </div>
        </Card>

        {/* ── 상세/작성 ── */}
        <div className="space-y-3">
          <DocToolbar
            editing={editing}
            hasData={!!doc?.title}
            onEdit={beginEdit}
            onSave={save}
            onCancel={cancel}
            onPrint={doc && targets.length ? () => printDoc(<>{targets.map((r) => <div key={r.id}>{letterDoc(r)}</div>)}</>) : undefined}
            editLabel={doc ? '수정' : '작성'}
            editable={canWrite}
            lockReason="가정통신문 작성 권한이 없습니다."
            meta={
              doc ? (
                <>
                  <span className="num">{doc.month}</span>
                  <span>발송 {doc.sentAt || '전'}</span>
                  <span>
                    확인 <b className="num text-ink-800">{confirmed}</b>/{targets.length}
                  </span>
                </>
              ) : (
                <span>왼쪽에서 통신문을 고르거나 새로 작성하세요.</span>
              )
            }
            extra={
              doc && targets.length ? (
                <Btn size="sm" onClick={() => setPreview(true)}>
                  <Icon.doc className="h-3.5 w-3.5" /> A4 미리보기
                </Btn>
              ) : undefined
            }
          />

          {!doc ? (
            <Card>
              <div className="grid place-items-center gap-2 px-6 py-16 text-center">
                <Icon.doc className="h-8 w-8 text-ink-500" />
                <div className="text-[13px] font-bold text-ink-800">작성 중인 통신문이 없습니다</div>
                <p className="max-w-[420px] text-[13px] leading-relaxed text-ink-600">
                  오른쪽 위 「작성」을 누르면 이번 달({thisMonth.replace('-', '.')}) 통신문이 열리고, 월별 템플릿으로 문안을 바로 채울 수 있습니다.
                </p>
              </div>
            </Card>
          ) : (
            <>
              <Card>
                <CardHead
                  title={doc.title || '(제목 없음)'}
                  sub={`${doc.month.replace('-', '년 ')}월 · ${doc.scope === '전체' ? '전체 발송' : `개별 발송 ${doc.rids.length}명`} · ${doc.channel}`}
                  icon={<Icon.doc />}
                  right={<Badge tone={doc.sentAt ? 'brand' : 'warn'}>{doc.sentAt ? `발송 ${doc.sentAt}` : '미발송'}</Badge>}
                />
                <div className="grid gap-3 p-4 2xl:grid-cols-[minmax(0,1fr)_320px]">
                  <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="발송월">
                    {editing ? (
                      <Inp type="month" value={draft?.month ?? ''} onChange={(v) => patch({ month: v })} />
                    ) : (
                      <Ro value={doc.month} className="num" />
                    )}
                  </Field>
                  <Field label="발송 대상">
                    {editing ? (
                      <Pick
                        value={draft?.scope ?? '전체'}
                        ariaLabel="발송 대상"
                        onPick={(v) => patch({ scope: v as Newsletter['scope'] })}
                        options={[
                          { value: '전체', label: '전체 (입소 중 전원)' },
                          { value: '개별', label: '개별 선택' },
                        ]}
                      />
                    ) : (
                      <Ro value={doc.scope === '전체' ? `전체 ${targets.length}명` : `개별 ${targets.length}명`} />
                    )}
                  </Field>
                  <Field label="발송 방법">
                    {editing ? (
                      <Pick value={draft?.channel ?? CHANNELS[0]} ariaLabel="발송 방법" onPick={(v) => patch({ channel: v as Newsletter['channel'] })} options={CHANNELS.map((c) => ({ value: c, label: c }))} />
                    ) : (
                      <Ro value={doc.channel} />
                    )}
                  </Field>
                  <Field label="제목" className="sm:col-span-3">
                    {editing ? (
                      <Inp value={draft?.title ?? ''} onChange={(v) => patch({ title: v })} placeholder="예: 동절기 난방·화재예방 안내" />
                    ) : (
                      <Ro value={doc.title} className="text-[14px]" />
                    )}
                  </Field>
                  {editing && draft?.scope === '개별' ? (
                    <Field label="개별 대상" className="sm:col-span-3" hint="발송할 어르신을 고릅니다.">
                      <div className="flex flex-wrap gap-1">
                        {residents
                          .filter((r) => r.status !== '퇴소')
                          .map((r) => {
                            const on = draft.rids.includes(r.id)
                            return (
                              <button
                                key={r.id}
                                onClick={() => patch({ rids: on ? draft.rids.filter((x) => x !== r.id) : [...draft.rids, r.id] })}
                                className={cn(
                                  'rounded-md border px-2 py-[3px] text-[12.5px] font-semibold transition',
                                  on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                                )}
                              >
                                {r.name}
                              </button>
                            )
                          })}
                      </div>
                    </Field>
                  ) : null}
                  <Field
                    label="공통 기본 문안 (전체 공통)"
                    className="sm:col-span-3"
                    right={editing ? <AIBtn label="AI 문구 다듬기" onClick={() => setAi(true)} /> : null}
                  >
                    {editing ? (
                      <Area value={draft?.body ?? ''} onChange={(v) => patch({ body: v })} rows={12} placeholder="보호자님께 전하는 안내 문안을 작성합니다." />
                    ) : (
                      <div className="whitespace-pre-line rounded-lg border border-ink-200 bg-white px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-800">
                        {doc.body || '—'}
                      </div>
                    )}
                  </Field>
                  </div>

                  {/* 오른쪽 — 어르신별 맞춤 기록 */}
                  <div className="rounded-xl border border-ink-200 bg-ink-50/50">
                    <div className="border-b border-ink-200 px-3 py-2">
                      <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-ink-800">
                        어르신별 맞춤 기록
                        <Badge tone={personalCount ? 'brand' : 'gray'}>{personalCount}/{targets.length}</Badge>
                      </div>
                      <div className="mt-0.5 text-[11.5px] leading-relaxed text-ink-600">
                        공통 문안 뒤에 이어 붙어 1인 1장 가정통신문이 됩니다.
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1 px-2.5 py-2">
                      {targets.map((r) => {
                        const has = !!(doc?.personal?.[r.id] ?? '').trim()
                        const on = activePer?.id === r.id
                        return (
                          <button
                            key={r.id}
                            onClick={() => setPerRid(r.id)}
                            className={cn(
                              'flex items-center justify-center gap-0.5 rounded-md border px-1 py-[3px] text-[12px] font-semibold transition',
                              on
                                ? 'border-brand-500 bg-brand-600 text-white'
                                : has
                                  ? 'border-brand-200 bg-brand-50 text-brand-800'
                                  : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                            )}
                          >
                            {r.name}
                            {has ? <span className={on ? 'text-white' : 'text-brand-600'}>✓</span> : null}
                          </button>
                        )
                      })}
                      {!targets.length ? <span className="col-span-3 py-3 text-center text-[12px] text-ink-600">발송 대상을 먼저 정해 주세요.</span> : null}
                    </div>
                    {activePer ? (
                      <div className="border-t border-ink-200 px-2.5 py-2">
                        <div className="mb-1 text-[12px] font-bold text-ink-800">
                          {activePer.name} 어르신 · {activePer.guardian.name}({activePer.guardian.relation}) 보호자
                        </div>
                        {editing ? (
                          <Area
                            value={draft?.personal?.[activePer.id] ?? ''}
                            onChange={(v) => patchPersonal(activePer.id, v)}
                            rows={6}
                            placeholder="예: 이번 달 식사량·수면·투약 변화, 욕창·낙상 예방 조치 등 이 어르신에게만 필요한 안내"
                          />
                        ) : (
                          <p className="min-h-[76px] whitespace-pre-line rounded-lg border border-ink-200 bg-white px-2.5 py-2 text-[12.5px] leading-relaxed text-ink-700">
                            {doc?.personal?.[activePer.id] || <span className="text-ink-500">맞춤 기록 없음 — 공통 문안만 발송됩니다.</span>}
                          </p>
                        )}
                        <div className="mt-1 flex items-center justify-between gap-1">
                          <span className="text-[11px] text-ink-600">공통 문안 + 이 기록 = {activePer.name} 1장</span>
                          {targets.length ? (
                            <button
                              onClick={() => setPreview(true)}
                              className="rounded-md border border-ink-200 bg-white px-1.5 py-[2px] text-[11.5px] font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
                            >
                              A4 보기
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                {editing ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 px-4 py-2.5">
                    <Btn size="sm" onClick={markSent}>
                      <Icon.check className="h-3.5 w-3.5" /> 발송 완료로 기록
                    </Btn>
                    <span className="text-[12px] text-ink-600">발송 완료로 기록하면 수신자 전달이 모두 체크됩니다. 실제 발송(문자·앱)은 연동 후 자동 기록됩니다.</span>
                  </div>
                ) : null}
              </Card>

              <Card>
                <CardHead
                  title="월별 안내문 템플릿"
                  sub={editing ? '누르면 제목·본문이 채워집니다' : '수정 모드에서 사용할 수 있습니다'}
                  icon={<Icon.sparkle />}
                />
                <div className="grid gap-1.5 p-3 sm:grid-cols-2 lg:grid-cols-3">
                  {LETTER_TEMPLATES.map((t) => (
                    <button
                      key={t.key}
                      disabled={!editing}
                      onClick={() => applyTemplate(t)}
                      className={cn(
                        'flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition',
                        editing ? 'border-ink-200 bg-white hover:border-brand-300 hover:bg-brand-50/40' : 'border-ink-100 bg-ink-50/60 opacity-70',
                      )}
                    >
                      <span className="num mt-0.5 rounded bg-ink-100 px-1 py-[1px] text-[11px] font-bold text-ink-700">{t.month}월</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-bold text-ink-800">{t.title}</span>
                        <span className="mt-0.5 line-clamp-1 block text-[11.5px] text-ink-600">{t.body.split('\n')[0]}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </Card>

              <Card>
                <CardHead
                  title="보호자 전달 · 수신 확인"
                  sub={`대상 ${targets.length}명 · 전달 ${delivered}명 · 확인 ${confirmed}명`}
                  icon={<Icon.check />}
                  right={
                    editing ? (
                      <Btn
                        size="xs"
                        onClick={() => {
                          setDraft({
                            ...draft!,
                            receipts: targets.map((r) => ({ rid: r.id, delivered: true, confirmedAt: draft!.receipts.find((x) => x.rid === r.id)?.confirmedAt ?? '', memo: '' })),
                          })
                          setFlash('대상 전원을 전달 완료로 표시했습니다. [저장]을 누르세요.')
                        }}
                      >
                        전원 전달 체크
                      </Btn>
                    ) : (
                      <Badge tone={confirmed === targets.length && targets.length ? 'brand' : 'warn'}>
                        {targets.length ? Math.round((confirmed / targets.length) * 100) : 0}% 확인
                      </Badge>
                    )
                  }
                />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
                    <thead>
                      <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                        <th className="w-[44px] px-2 py-2 text-center font-semibold">연번</th>
                        <th className="w-[78px] px-2 py-2 font-semibold">수급자</th>
                        <th className="px-2 py-2 font-semibold">보호자</th>
                        <th className="w-[96px] px-2 py-2 font-semibold">전달</th>
                        <th className="w-[150px] px-2 py-2 font-semibold">수신 확인</th>
                      </tr>
                    </thead>
                    <tbody>
                      {targets.map((r, i) => {
                        const rec = receipts.find((x) => x.rid === r.id)
                        return (
                          <tr key={r.id} className="border-b border-ink-100">
                            <td className="num px-2 py-1.5 text-center text-[12.5px] text-ink-600">{i + 1}</td>
                            <td className="px-2 py-1.5 font-semibold text-ink-800">{r.name}</td>
                            <td className="px-2 py-1.5 text-[13px] text-ink-800">
                              {r.guardian.name} ({r.guardian.relation}) · {r.guardian.phone}
                            </td>
                            <td className="px-2 py-1.5">
                              {editing ? (
                                <button
                                  onClick={() => toggleReceipt(r.id, 'delivered')}
                                  className={cn(
                                    'rounded-md border px-2 py-[2px] text-[12px] font-semibold',
                                    rec?.delivered ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600',
                                  )}
                                >
                                  {rec?.delivered ? '전달됨' : '미전달'}
                                </button>
                              ) : (
                                <Badge tone={rec?.delivered ? 'brand' : 'gray'}>{rec?.delivered ? '전달' : '미전달'}</Badge>
                              )}
                            </td>
                            <td className="px-2 py-1.5">
                              {editing ? (
                                <button
                                  onClick={() => toggleReceipt(r.id, 'confirmed')}
                                  className={cn(
                                    'rounded-md border px-2 py-[2px] text-[12px] font-semibold',
                                    rec?.confirmedAt ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600',
                                  )}
                                >
                                  {rec?.confirmedAt ? rec.confirmedAt.slice(5) : '확인 전'}
                                </button>
                              ) : (
                                <span className="num text-[12.5px] text-ink-700">{rec?.confirmedAt || <span className="text-ink-500">확인 전</span>}</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                      {!targets.length ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-8 text-center text-[13px] text-ink-600">
                            발송 대상이 없습니다. 대상(전체/개별)을 먼저 정해 주세요.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
                  입소·퇴소·계약갱신·계약종료에 따른 개별 안내는{' '}
                  <button onClick={() => go('admit')} className="font-semibold text-brand-700 hover:underline">
                    1-3 입·퇴소 및 계약종료 관리
                  </button>
                  에서 처리하고, 이 화면은 월별 안내문 발송 이력으로 남깁니다.
                </div>
              </Card>
            </>
          )}

          <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
            발송 기록과 수신 확인은 이 브라우저에 저장되는 시제품 기준입니다. 실제 문자·카카오톡 발송 연동 전까지는 [발송 완료로 기록]과 A4 출력으로
            이력을 남깁니다. 보호자 이름·연락처는 모두 가상(김상현 등 9명)입니다.
          </Banner>
        </div>
      </div>

      <AIDialog
        open={ai}
        title="가정통신문 문구 다듬기"
        before={draft?.body ?? ''}
        after={polish(draft?.body ?? '', 'record')}
        onApply={(v) => {
          patch({ body: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />

      <DocPreviewModal
        open={preview}
        onClose={() => setPreview(false)}
        docs={previewDocs}
        title="가정통신문 A4 미리보기"
        sub={`${doc?.month ?? ''} · 수신자 ${Math.min(9, targets.length)}명분 (1인 1장)`}
      />
    </>
  )
}

/* ── A4 통신문 1장 ── */
function LetterDoc({ letter, resident, orgName, today }: { letter: Newsletter; resident?: Resident; orgName: string; today: string }) {
  const d = letter.sentAt || letter.month + '-01'
  return (
    <PrintPage title={letter.title || '가정통신문'} sub={`${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 · ${orgName}`} seal={false}>
      <div className="text-[11px] leading-[1.75]">
        <div className="mb-2 flex items-end justify-between border-b border-neutral-400 pb-1">
          <div className="text-[11.5px] font-bold">{resident ? `${resident.guardian.name} 보호자님 (${resident.name} 어르신 보호자)` : '보호자님'}</div>
          <div className="num text-[10px] text-neutral-600">발송 {letter.sentAt || '작성 중'}</div>
        </div>
        <p className="mb-2">안녕하십니까. 어르신을 모시는 {orgName}입니다.</p>
        <div className="whitespace-pre-line text-[11px] leading-[1.8]">{letter.body || '본문을 작성해 주세요.'}</div>
        {resident && (letter.personal?.[resident.id] ?? '').trim() ? (
          <div className="mt-2 rounded border border-neutral-400 px-2 py-1.5">
            <div className="mb-1 text-[10.5px] font-bold">
              {resident.name} 어르신 맞춤 안내
            </div>
            <div className="whitespace-pre-line text-[10.5px] leading-[1.75]">{letter.personal?.[resident.id]}</div>
          </div>
        ) : null}
        <p className="mt-3">궁금하신 점은 언제든 기관으로 연락 주시기 바랍니다.</p>
        <div className="mt-4 flex items-end justify-between">
          <div className="text-[10px] text-neutral-600">
            문의 {orgName} · {today.slice(0, 4)}년 {Number(today.slice(5, 7))}월 {Number(today.slice(8))}일
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10.5px]">{orgName}장</span>
            <SealImg kind="org" size={44} />
          </div>
        </div>
      </div>
    </PrintPage>
  )
}
