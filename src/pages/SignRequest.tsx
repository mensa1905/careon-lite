import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Stat } from '../components/ui'
import { SignModal, SignaturePad, SigImage, signDocLink, deviceSummary, useMobileSign, QrSvg } from '../components/Signature'
import { SignCancelButton } from '../components/SignCancel'
import { MsdEditor, MsdPaper } from '../components/MsdForm'
import { SignTaskBoard } from '../components/SignTask'
import { cn } from '../lib/cn'
import { rolesTextOf, hasRole } from '../lib/permissions'
import { fmtKo, todayISO } from '../lib/date'
import { parseMsd, withStaffPrefill, type MsdData } from '../lib/msd'
import {
  SIGN_TASK_KIND_LABEL,
  markOpened,
  myOpenTaskCount,
  mySignTasks,
  revertTarget,
  signTaskOf,
  submitTarget,
} from '../lib/signTask'
import type { SignTask, SignTaskTarget } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 5-7 열람 및 서명 요청
 *  · 직원 화면 : 「내 서명·제출함」 — 나에게 온 요청을 열어 읽고, 근골격계
 *    조사표 같은 양식을 작성한 뒤 본인 서명 한 번으로 시설 결재함에 제출한다.
 *  · 관리자(원장·시설장) : 「취합 현황·결재」 — 대상자별 상태와 제출물을 모아 보고
 *    [최종 결재]로 닫는다. 결재된 조사표는 5번 직원건강관리에 자동 반영된다.
 * ──────────────────────────────────────────────────────────── */

export function SignRequestPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const mobile = useMobileSign()
  const isAdmin = hasRole(me, '대표') || hasRole(me, '시설장')
  const [tab, setTab] = useState<'my' | 'board'>(isAdmin ? 'board' : 'my')

  const mine = useMemo(() => mySignTasks(state, me?.id ?? ''), [state, me?.id])
  const openCount = myOpenTaskCount(state, me?.id ?? '')
  const tasks = state.signTasks ?? []

  return (
    <>
      <PageHead
        no="5-7"
        title="열람 및 서명 요청"
        desc="직원·운영위원에게 교육자료·공람문서·회의록·근골격계 조사표를 보내 열람·서명(또는 양식 작성)을 받고, 대상자별로 취합해 최종 결재합니다."
        actions={
          <>
            <Badge tone={openCount ? 'warn' : 'brand'}>내가 서명할 {openCount}건</Badge>
            {isAdmin ? (
              <Badge tone="gray">
                진행 {tasks.filter((t) => t.status === 'open').length}건 · 결재 {tasks.filter((t) => t.status === 'approved').length}건
              </Badge>
            ) : null}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Stat label="내가 서명할 요청" value={openCount} unit="건" tone={openCount ? 'warn' : 'brand'} />
        <Stat label="내가 제출 완료" value={mine.filter((r) => r.target.state === 'done').length} unit="건" tone="brand" />
        <Stat label="보낸 요청(진행)" value={tasks.filter((t) => t.status === 'open').length} unit="건" />
        <Stat label="최종 결재" value={tasks.filter((t) => t.status === 'approved').length} unit="건" />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl bg-ink-100 p-1">
          {([
            ['my', `내 서명·제출함 ${mine.filter((r) => r.target.state !== 'done' && r.task.status === 'open').length}`],
            ...(isAdmin ? ([['board', '취합 현황·결재']] as const) : []),
          ] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={cn('tab', tab === k && 'tab-active')} data-signtab={k}>
              {label}
            </button>
          ))}
        </div>
        <span className="text-[12.5px] text-ink-700">
          {me?.name} · {rolesTextOf(me)}
        </span>
      </div>

      {tab === 'board' && isAdmin ? <SignTaskBoard /> : <MyInbox mobile={mobile} />}

      {mobile ? null : (
        <div className="mt-3">
          <Banner tone="warn" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
            서명은 <b>본인 휴대폰</b>에서만 합니다(PC에서 남의 서명을 대신 찍는 일을 막기 위한 잠금). PC에서는 요청을 읽고 양식을 작성해 둔 뒤,
            휴대폰으로 이어서 서명·제출하세요. 이미 서명을 등록한 사람은 등록 서명으로 바로 제출됩니다.
          </Banner>
        </div>
      )}
    </>
  )
}

/* ───────── 내 서명·제출함 ───────── */

function MyInbox({ mobile }: { mobile: boolean }) {
  const { state, update, setFlash, printDoc } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const rows = useMemo(() => mySignTasks(state, me?.id ?? ''), [state, me?.id])
  const regSig = me ? state.signatures[`staff:${me.id}`] : undefined
  const [expand, setExpand] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, MsdData>>({})
  const [pads, setPads] = useState<Record<string, string>>({})
  const [sigOpen, setSigOpen] = useState(false)

  const draftOf = (t: SignTask): MsdData => {
    if (drafts[t.id]) return drafts[t.id]
    const target = t.targets.find((x) => x.key === `staff:${me?.id ?? ''}`)
    const base = parseMsd(target?.data)
    return withStaffPrefill(base, me ?? {}, rolesTextOf(me))
  }

  /* 펼치면 열람 이력을 남긴다 */
  useEffect(() => {
    if (!expand) return
    const t = signTaskOf(state, expand)
    if (!t || !me) return
    const key = `staff:${me.id}`
    const target = t.targets.find((x) => x.key === key)
    if (target?.state === 'sent') {
      update((d) => markOpened(d, t.id, key, deviceSummary()))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expand])

  /** 내가 제출한 서명 취소 — 다시 열람·서명할 수 있게 되돌린다 */
  const cancelMine = async (t: SignTask, target: SignTaskTarget) => {
    if (!await askConfirm(`[${t.title}] 제출한 서명을 취소할까요?\n취소하면 '서명 전'으로 돌아가고, 다시 열어 서명·제출할 수 있습니다.`)) return
    update((d) => revertTarget(d, t.id, target.key, me?.name ?? '본인', deviceSummary()))
    setFlash(`[${t.title}] 서명·제출을 취소했습니다. 다시 서명해 제출할 수 있습니다.`)
  }

  const submit = (t: SignTask) => {    if (!me) return
    const key = `staff:${me.id}`
    const sig = regSig?.dataUrl ?? pads[t.id] ?? ''
    if (!sig) {
      setFlash('본인 서명이 없습니다 — [서명 등록]에서 휴대폰으로 한 번 등록해 주세요.')
      return
    }
    const data = t.kind === 'write' && t.form === 'msd' ? JSON.stringify(draftOf(t)) : undefined
    update((d) => {
      submitTarget(d, t.id, key, { signature: sig, device: deviceSummary(), data })
      /* 손으로 그린 서명은 이 사람의 등록 서명으로도 남긴다 — 다음 제출부터 바로 쓴다 */
      if (!regSig && sig) {
        d.signatures[key] = {
          key,
          kind: 'staff',
          signerId: me.id,
          signerName: me.name,
          dataUrl: sig,
          signedAt: new Date().toISOString(),
          device: deviceSummary(),
        }
      }
    })
    setPads((p) => ({ ...p, [t.id]: '' }))
    setFlash(`[${t.title}] 서명·제출 완료 — 시설 결재함(취합)으로 보냈습니다.`)
    setExpand(null)
  }

  if (!rows.length) {
    return (
      <Card>
        <CardHead title="내 서명·제출함" sub="나에게 온 열람·서명 요청이 여기에 모입니다." icon={<Icon.pen />} right={<Badge tone="brand">요청 없음</Badge>} />
        <div className="px-4 py-10 text-center text-[13.5px] text-ink-700">
          지금은 서명할 요청이 없습니다.
          <div className="mt-1 text-[12px] text-ink-600">시설장이 교육자료·공람문서·근골격계 조사표를 보내면 이 화면과 홈 배너에 표시됩니다.</div>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-2" data-mysign-inbox>
      {rows.map(({ task, target }) => {
        const open = expand === task.id
        const done = target.state === 'done'
        const draft = task.kind === 'write' ? draftOf(task) : null
        return (
          <Card key={task.id} className={cn(done ? 'border-brand-200' : 'border-warn-200')} >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5" data-mysign-task={task.id}>
              <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-extrabold text-ink-800">{task.no}</span>
              <span className="text-[13px] font-extrabold text-ink-900">{task.title}</span>
              <Badge tone={task.kind === 'write' ? 'violet' : 'blue'}>{SIGN_TASK_KIND_LABEL[task.kind]}</Badge>
              <Badge tone={done ? 'brand' : target.state === 'opened' ? 'blue' : 'warn'}>
                {done ? `제출 완료 ${target.signedAt?.slice(5, 16).replace('T', ' ')}` : target.state === 'opened' ? '열람함 · 서명 전' : '미열람'}
              </Badge>
              <span className="num text-[11.5px] text-ink-600">{task.createdBy} · {fmtKo(task.createdAt.slice(0, 10))}</span>
              <span className="ml-auto flex items-center gap-1">
                {done ? (
                  <>
                    {target.signature ? <SigImage dataUrl={target.signature} height={22} /> : null}
                    <Btn size="xs" onClick={() => setExpand(open ? null : task.id)}>
                      {open ? '접기' : '제출 내용'}
                    </Btn>
                    <SignCancelButton kind="task" label="서명 취소" size="compact" onCancel={() => cancelMine(task, target)} title="제출한 내 서명을 취소하고 다시 서명합니다" />
                  </>
                ) : (
                  <span data-mysign-open={task.id} className="inline-flex">
                    <Btn size="xs" variant="primary" onClick={() => setExpand(open ? null : task.id)}>
                      {open ? '접기' : task.kind === 'write' ? '조사표 작성·서명' : '열어 보고 서명'}
                    </Btn>
                  </span>
                )}
              </span>
            </div>

            {open ? (
              <div className="space-y-3 border-t border-ink-100 px-3 py-3">
                {/* 문서 내용 */}
                <div className="rounded-xl border border-ink-200 bg-ink-50/50 px-3 py-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[12px] font-bold text-ink-700">
                    <Icon.doc className="h-3.5 w-3.5" /> 문서 내용
                  </div>
                  <div className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-700">{task.body || '—'}</div>
                </div>

                {done ? (
                  <div className="space-y-2">
                    {target.data ? (
                      <div className="overflow-x-auto rounded-xl border border-ink-200">
                        <div className="min-w-[820px] scale-[0.92] origin-top-left" style={{ width: '108%' }}>
                          <MsdPaper value={parseMsd(target.data)} signerName={target.name} signUrl={target.signature} />
                        </div>
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/50 px-3 py-2 text-[13px] text-brand-900">
                      <Icon.check className="h-4 w-4" />
                      <b>{target.signedAt?.slice(0, 16).replace('T', ' ')}</b> 서명·제출 완료 · {target.device}
                      {target.data ? (
                        <Btn
                          size="xs"
                          className="ml-auto"
                          onClick={() => printDoc(<MsdPaper value={parseMsd(target.data)} signerName={target.name} signUrl={target.signature} />)}
                        >
                          <Icon.print className="h-3 w-3" /> 조사표 인쇄
                        </Btn>
                      ) : null}
                      <SignCancelButton kind="task" label="서명 취소" size="compact" onCancel={() => cancelMine(task, target)} title="제출한 내 서명을 취소하고 다시 서명합니다" />
                    </div>
                  </div>
                ) : (
                  <>
                    {task.kind === 'write' && draft ? (
                      <div data-mysign-form>
                        <div className="mb-1.5 text-[13px] font-bold text-ink-700">근골격계 증상조사표 (공단서식 49) — 본인 작성</div>
                        <MsdEditor value={draft} onChange={(v) => setDrafts((p) => ({ ...p, [task.id]: v }))} />
                      </div>
                    ) : null}

                    {/* 서명 */}
                    <div className="rounded-xl border border-ink-200 bg-white px-3 py-2.5" data-mysign-sign>
                      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[12.5px] font-bold text-ink-800">
                        본인 서명
                        {regSig ? <Badge tone="brand">등록 서명 사용</Badge> : <Badge tone="warn">아직 등록 서명 없음</Badge>}
                      </div>
                      {regSig ? (
                        <div className="flex items-center gap-2">
                          <SigImage dataUrl={regSig.dataUrl} height={40} />
                          <span className="text-[12px] text-ink-700">등록된 내 서명으로 날인합니다 · {regSig.signedAt.slice(0, 10)}</span>
                        </div>
                      ) : mobile ? (
                        <>
                          <SignaturePad onChange={(v) => setPads((p) => ({ ...p, [task.id]: v }))} height={170} hint="손가락으로 여기에 서명해 주세요." />
                          <div className="mt-1 text-[11.5px] text-ink-600">제출하면 이 서명이 내 등록 서명으로도 저장되어 다음부터는 한 번에 제출됩니다.</div>
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warn-200 bg-warn-50/60 px-2.5 py-2">
                          <span className="text-[12.5px] text-warn-900">
                            PC에서는 서명할 수 없습니다 — 휴대폰 카메라로 QR을 찍거나 [서명 등록]으로 본인 휴대폰에서 한 번 등록하세요.
                          </span>
                          <span className="ml-auto inline-flex items-center gap-1.5">
                            <QrSvg text={typeof location !== 'undefined' ? location.href : ''} size={92} className="ring-1 ring-ink-200" />
                            <Btn size="xs" onClick={() => setSigOpen(true)}>
                              <Icon.pen className="h-3 w-3" /> 서명 등록
                            </Btn>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] text-ink-700">
                        {me?.name} · {rolesTextOf(me)} · {fmtKo(todayISO())}
                      </span>
                      <span className="ml-auto flex items-center gap-1.5">
                        <Btn size="sm" onClick={() => setExpand(null)}>
                          닫기
                        </Btn>
                        <span data-mysign-submit={task.id} className="inline-flex">
                          <Btn size="sm" variant="primary" onClick={() => submit(task)} disabled={!regSig && !pads[task.id]}>
                            <Icon.pen className="h-3.5 w-3.5" /> 본인 서명 후 제출
                          </Btn>
                        </span>
                      </span>
                    </div>
                  </>
                )}
              </div>
            ) : null}
          </Card>
        )
      })}

      <SignModal
        open={sigOpen}
        onClose={() => setSigOpen(false)}
        title="본인 전자서명"
        sub={`${me?.name ?? ''} · ${rolesTextOf(me)}`}
        link={signDocLink('signreq', 'signreq', `signreq/${me?.id ?? ''}`)}
        signerName={me?.name ?? ''}
        signerRole={rolesTextOf(me)}
        doneLabel="서명 등록"
        onComplete={(dataUrl, meta) => {
          if (!dataUrl || !me) return
          update((d) => {
            d.signatures[`staff:${me.id}`] = {
              key: `staff:${me.id}`,
              kind: 'staff',
              signerId: me.id,
              signerName: me.name,
              dataUrl,
              signedAt: meta.signedAt,
              device: meta.device,
            }
            const it = d.staff.find((x) => x.id === me.id)
            if (it) it.signDone = true
          })
          setSigOpen(false)
          setFlash('본인 서명을 등록했습니다 — 이제 [본인 서명 후 제출]을 누르세요.')
        }}
      />
    </div>
  )
}
