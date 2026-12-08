import { useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, Empty, Field, Icon, Inp, Modal, Sel, Stat, Area } from '../components/ui'
import { cn } from '../lib/cn'
import { nowStamp } from '../lib/date'
import {
  approveQueue,
  canApprove,
  canReview,
  lineOf,
  logEdit,
  managersOf,
  rejectedMine,
  residentName,
  reviewQueue,
  staffName,
  approvalStateTone,
  submitStateOf,
} from '../lib/office'
import { ROLES, rolesText, rolesTextOf } from '../lib/permissions'
import type { ApprovalDoc, ApprovalState } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 7-9 전자결재 — 기안(작성) → 검토 → 승인 / 반려
 *  · 각 화면의 내부결재 3단(계획 기안문·실행 결과·결과 보고)에서 [결재 요청]한 문서가
 *    이 결재함에 그대로 올라온다. [원문 열기]로 그 화면의 기안으로 돌아간다.
 *  · 작성자가 [검토 요청]을 누르면 결재선의 검토 직책 사람에게 간다.
 *  · 검토가 끝나야 승인할 수 있고, 반려하면 사유와 함께 작성자에게 돌아간다.
 *  · 자기 서류는 자기가 검토·승인하지 못한다(관리자가 한 명뿐이면 자기 승인으로 표시).
 *  · 결재선(검토·승인 직책)은 대표·시설장이 [결재선] 탭에서 정한다.
 * ──────────────────────────────────────────────────────────── */

type Tab = 'inbox' | 'mine' | 'line'

const STATE_LABEL: Record<ApprovalState, string> = {
  작성: '작성',
  검토요청: '검토 대기',
  검토완료: '승인 대기',
  승인: '승인',
  반려: '반려',
}

export function ApprovalPage() {
  const { state, update, setFlash, askReason, go, setRid } = useStore()
  const me = state.session?.userId ?? ''
  const [tab, setTab] = useState<Tab>('inbox')
  const [openId, setOpenId] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [form, setForm] = useState({ title: '', kind: '계획 기안문', rid: '', summary: '' })

  const docs = state.approvals ?? []
  const review = reviewQueue(state, me)
  const approve = approveQueue(state, me)
  const mine = docs.filter((d) => d.author === me).sort((a, b) => b.at.localeCompare(a.at))
  const rejected = rejectedMine(state, me)
  const open = openId ? docs.find((d) => d.id === openId) ?? null : null
  const line = lineOf(state)
  const canLine = (state.staff.find((s) => s.id === me)?.roles ?? []).some((r) => ['대표', '시설장'].includes(r))

  const nextNo = () => {
    const max = docs.reduce((a, d) => Math.max(a, Number(d.no.replace(/\D/g, '').slice(-4)) || 0), 0)
    return `2026-결재-${String(max + 1).padStart(4, '0')}`
  }

  const push = (doc: ApprovalDoc, patch: Partial<ApprovalDoc>, action: string, note?: string, reason?: string) => {
    update((d) => {
      const t = (d.approvals ?? []).find((x) => x.id === doc.id)
      if (!t) return
      Object.assign(t, patch)
      t.history = [...t.history, { at: nowStamp(), by: me, action, note }]
      if (reason) {
        logEdit(d, {
          by: me,
          target: `7-9 전자결재 · ${doc.no} ${doc.title}`,
          rid: doc.rid,
          action: '반려',
          reason,
        })
      }
    })
  }

  const submit = (doc: ApprovalDoc) => {
    const next = submitStateOf(state, me)
    push(doc, { state: next.state }, '검토 요청', next.note)
    setFlash(
      next.state === '검토요청'
        ? '검토 요청을 보냈습니다. 검토가 끝나면 승인자에게 넘어갑니다.'
        : '검토할 사람이 작성자뿐이라 검토를 건너뛰고 승인 대기로 올렸습니다.',
    )
  }

  const doReview = (doc: ApprovalDoc) => {
    push(doc, { state: '검토완료', reviewer: me }, '검토 완료', '승인 요청')
    setFlash('검토를 마쳤습니다. 승인자에게 넘겼습니다.')
  }

  const doApprove = (doc: ApprovalDoc) => {
    const self = doc.author === me
    push(doc, { state: '승인', approver: me, selfApproved: self }, '승인', self ? '관리자가 한 명뿐이라 자기 승인으로 처리' : undefined)
    setFlash(self ? '자기 승인으로 처리했습니다(관리자 1명).' : '승인했습니다.')
  }

  /** 기안 회수 — 아직 검토가 끝나지 않은 내 기안을 내린다(결재 취소) */
  const doRecall = async (doc: ApprovalDoc) => {
    if (doc.author !== me) return
    if (!await askConfirm(`${doc.no} ${doc.title} — 결재 요청을 회수할까요?\n검토·승인 대기에서 내려가고, 고쳐서 다시 올릴 수 있습니다.`)) return
    push(doc, { state: '작성' }, '기안 회수', '작성자가 결재 요청을 회수')
    setFlash('결재 요청을 회수했습니다. 고쳐서 다시 올릴 수 있습니다.')
  }

  const doReject = (doc: ApprovalDoc) => {
    askReason({
      title: `${doc.no} — 반려`,
      sub: '반려 사유는 작성자에게 그대로 보이고, 서류의 「반려」 목록에 남습니다.',
      label: '반려 사유',
      placeholder: '예) 제12조 개정 사유와 시행일을 보완해 다시 올려 주세요.',
      okText: '반려하고 돌려보내기',
      onOk: (reason) => {
        push(doc, { state: '반려', rejectReason: reason }, '반려', reason, reason)
        setFlash('반려했습니다. 작성자의 「반려된 서류」에 뜹니다.')
      },
    })
  }

  const saveLine = (patch: Partial<typeof line>) => {
    update((d) => {
      d.approvalLine = { ...lineOf(d), ...patch }
    })
  }

  const steps = (doc: ApprovalDoc) => {
    const done = new Set<string>(['작성'])
    doc.history.forEach((h) => {
      if (h.action === '검토 완료') done.add('검토')
      if (h.action === '승인') done.add('승인')
    })
    if (doc.state === '검토완료' || doc.state === '승인') done.add('검토')
    if (doc.state === '승인') done.add('승인')
    return done
  }

  const rowActions = (doc: ApprovalDoc) => (
    <div className="flex flex-wrap justify-end gap-1">
      {doc.state === '작성' && doc.author === me ? (
        <Btn size="xs" variant="primary" onClick={() => submit(doc)}>
          검토 요청
        </Btn>
      ) : null}
      {doc.state === '검토요청' && doc.author === me ? (
        <Btn size="xs" onClick={() => doRecall(doc)} title="내 기안을 결재선에서 내립니다(아직 검토 전)">
          회수(취소)
        </Btn>
      ) : null}
      {canReview(state, doc, me) ? (
        <Btn size="xs" variant="primary" onClick={() => doReview(doc)}>
          <Icon.check className="h-3 w-3" /> 검토 완료
        </Btn>
      ) : null}
      {canApprove(state, doc, me) ? (
        <Btn size="xs" variant="primary" onClick={() => doApprove(doc)}>
          <Icon.check className="h-3 w-3" /> 승인
        </Btn>
      ) : null}
      {canReview(state, doc, me) || canApprove(state, doc, me) ? (
        <Btn size="xs" onClick={() => doReject(doc)}>
          반려
        </Btn>
      ) : null}
      {doc.state === '반려' && doc.author === me ? (
        <Btn size="xs" variant="primary" onClick={() => submit(doc)}>
          고쳐서 다시 올리기
        </Btn>
      ) : null}
      {doc.screen ? (
        <Btn size="xs" variant="soft" onClick={() => go(doc.screen as never)} title="이 기안이 올라온 화면의 계획·결과 문서로 돌아갑니다">
          원문
        </Btn>
      ) : null}
      <Btn size="xs" onClick={() => setOpenId(doc.id)}>
        보기
      </Btn>
    </div>
  )

  const list = (rows: ApprovalDoc[], empty: string) =>
    rows.length ? (
      <>
        {/* 휴대폰 — 가로로 밀리지 않게 카드로 쭉 읽는다 */}
        <div className="space-y-1.5 md:hidden">
          {rows.map((d) => (
            <div
              key={d.id}
              data-approval-row={d.id}
              className={cn('rounded-xl border border-ink-200 bg-white px-3 py-2', d.state === '반려' && 'border-danger-200 bg-danger-50/30')}
            >
              <div className="flex items-center gap-1.5">
                <Badge tone={approvalStateTone(d.state)}>{STATE_LABEL[d.state]}</Badge>
                <span className="num text-[11.5px] text-ink-600">{d.no}</span>
                <span className="ml-auto text-[11.5px] text-ink-600">
                  {staffName(state, d.author)} · {d.at.slice(5, 10).replace('-', '.')}
                </span>
              </div>
              <button onClick={() => setOpenId(d.id)} className="mt-1 block w-full text-left text-[13px] font-bold leading-snug text-ink-900">
                {d.title}
              </button>
              <div className="mt-0.5 text-[12px] text-ink-700">
                {d.kind}
                {d.rid ? ` · ${residentName(state, d.rid)}` : ''}
              </div>
              {d.state === '반려' && d.rejectReason ? <div className="mt-0.5 text-[12px] text-danger-700">반려 사유 — {d.rejectReason}</div> : null}
              <div className="mt-1.5 flex flex-wrap items-center gap-1">{rowActions(d)}</div>
            </div>
          ))}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[840px] border-collapse text-[13.5px]">
          <thead>
            <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
              <th className="w-[132px] px-3 py-2 font-semibold">문서번호</th>
              <th className="px-2 py-2 font-semibold">제목</th>
              <th className="w-[96px] px-2 py-2 font-semibold">종류</th>
              <th className="w-[64px] px-2 py-2 font-semibold">어르신</th>
              <th className="w-[84px] px-2 py-2 font-semibold">작성자</th>
              <th className="w-[92px] px-2 py-2 font-semibold">작성일</th>
              <th className="w-[86px] px-2 py-2 font-semibold">상태</th>
              <th className="w-[210px] px-2 py-2 text-right font-semibold">처리</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id} data-approval-row={d.id} className={cn('border-b border-ink-100 align-middle', d.state === '반려' && 'bg-danger-50/30')}>
                <td className="num px-3 py-2 text-[12.5px] text-ink-800">{d.no}</td>
                <td className="px-2 py-2">
                  <button onClick={() => setOpenId(d.id)} className="text-left font-semibold text-ink-900 hover:text-brand-700">
                    {d.title}
                  </button>
                  {d.state === '반려' && d.rejectReason ? <div className="mt-0.5 text-[12px] text-danger-700">반려 사유 — {d.rejectReason}</div> : null}
                </td>
                <td className="px-2 py-2 text-[12.5px] text-ink-800">{d.kind}</td>
                <td className="px-2 py-2 text-[12.5px] text-ink-700">{d.rid ? residentName(state, d.rid) : '—'}</td>
                <td className="px-2 py-2 text-[12.5px] text-ink-700">{staffName(state, d.author)}</td>
                <td className="num px-2 py-2 text-[12px] text-ink-700">{d.at.slice(5, 10)}</td>
                <td className="px-2 py-2">
                  <Badge tone={approvalStateTone(d.state)}>{STATE_LABEL[d.state]}</Badge>
                </td>
                <td className="px-2 py-2">{rowActions(d)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </>
    ) : (
      <Empty text={empty} />
    )

  return (
    <div className="animate-in space-y-3">
      <PageHead
        no="7-9"
        title="전자결재"
        desc="기안문을 작성해 결재를 올리면, 결재선의 검토자가 확인한 뒤 대표가 승인하거나 반려합니다. 반려 사유는 작성자에게 그대로 전달되고, 각 화면의 계획·결과 기안도 이곳으로 모입니다."
        actions={
          <>
            <Btn size="sm" onClick={() => setTab('line')}>
              <Icon.grid className="h-3.5 w-3.5" /> 결재선
            </Btn>
            <Btn size="sm" variant="primary" onClick={() => setNewOpen(true)}>
              <Icon.plus className="h-3.5 w-3.5" /> 새 기안 작성
            </Btn>
          </>
        }
      />

      <div className="grid gap-2 sm:grid-cols-4">
        <Stat label="검토할 서류" value={review.length} unit="건" tone={review.length ? 'warn' : 'gray'} />
        <Stat label="승인할 서류" value={approve.length} unit="건" tone={approve.length ? 'blue' : 'gray'} />
        <Stat label="반려된 내 서류" value={rejected.length} unit="건" tone={rejected.length ? 'danger' : 'gray'} />
        <Stat label="내가 쓴 서류" value={mine.length} unit="건" tone="brand" />
      </div>

      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-white p-1.5">
        {(
          [
            ['inbox', `결재함 (${review.length + approve.length})`],
            ['mine', `내 서류 (${mine.length})`],
            ['line', '결재선'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} data-approval-tab={k} onClick={() => setTab(k)} className={cn('tab', tab === k && 'tab-active')}>
            {label}
          </button>
        ))}
        <span className="ml-auto pr-1 text-[12.5px] text-ink-600">
          결재선 — 검토 {line.reviewRoles.length ? rolesText(line.reviewRoles) : '없음(바로 승인)'} → 승인 {rolesText(line.approveRoles)}
        </span>
      </div>

      {tab === 'inbox' ? (
        <Card>
          <div className="border-b border-ink-100 px-4 py-2.5">
            <b className="text-[13.5px] font-bold text-ink-900">내가 검토·승인할 서류</b>
            <span className="ml-2 text-[12.5px] text-ink-700">
              검토 {review.length}건 · 승인 {approve.length}건 — 작성자는 자기 서류를 검토·승인할 수 없습니다.
            </span>
          </div>
          {list([...review, ...approve.filter((a) => !review.some((r) => r.id === a.id))], '지금 내가 처리할 서류가 없습니다.')}
        </Card>
      ) : null}

      {tab === 'mine' ? (
        <Card>
          <div className="border-b border-ink-100 px-4 py-2.5">
            <b className="text-[13.5px] font-bold text-ink-900">내가 쓴 서류</b>
            <span className="ml-2 text-[12.5px] text-ink-700">임시저장·검토 대기·승인·반려를 한 목록에서 봅니다.</span>
          </div>
          {list(mine, '내가 쓴 서류가 없습니다. [새 기안 작성]으로 올려 보세요.')}
        </Card>
      ) : null}

      {tab === 'line' ? (
        <Card>
          <div className="border-b border-ink-100 px-4 py-2.5">
            <b className="text-[13.5px] font-bold text-ink-900">결재선</b>
            <span className="ml-2 text-[12.5px] text-ink-700">검토 직책을 비우면 검토 단계 없이 바로 승인으로 갑니다.</span>
          </div>
          <div className="space-y-4 p-4">
            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <b className="text-[13.5px] font-bold text-ink-800">1. 검토 직책</b>
                <span className="text-[12px] text-ink-600">작성자를 뺀 그 직책 사람이 검토합니다.</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ROLES.map((r) => {
                  const on = line.reviewRoles.includes(r)
                  return (
                    <button
                      key={r}
                      disabled={!canLine}
                      onClick={() => saveLine({ reviewRoles: on ? line.reviewRoles.filter((x) => x !== r) : [...line.reviewRoles, r] })}
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-[13px] font-semibold transition disabled:opacity-50',
                        on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:bg-ink-50',
                      )}
                    >
                      {on ? '✓ ' : ''}
                      {rolesText([r])}
                    </button>
                  )
                })}
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <b className="text-[13.5px] font-bold text-ink-800">2. 승인 직책</b>
                <span className="text-[12px] text-ink-600">검토가 끝난 서류를 승인·반려합니다.</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ROLES.map((r) => {
                  const on = line.approveRoles.includes(r)
                  return (
                    <button
                      key={r}
                      disabled={!canLine}
                      onClick={() => saveLine({ approveRoles: on ? line.approveRoles.filter((x) => x !== r) : [...line.approveRoles, r] })}
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-[13px] font-semibold transition disabled:opacity-50',
                        on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:bg-ink-50',
                      )}
                    >
                      {on ? '✓ ' : ''}
                      {rolesText([r])}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="rounded-xl border border-ink-200 bg-ink-50 px-3 py-2.5 text-[13px] leading-relaxed text-ink-800">
              지금 결재선 — <b className="text-ink-800">작성 → {line.reviewRoles.length ? `${rolesText(line.reviewRoles)} 검토 → ` : ''}{rolesText(line.approveRoles)} 승인</b>
              <br />
              승인 직책 사람: {managersOf(state).map((s) => `${s.name}(${rolesTextOf(s)})`).join(' · ') || '없음 — 7-9에서 승인 직책을 골라 주세요.'}
              {managersOf(state).length === 1 ? ' · 관리자가 한 명뿐이라 자기 승인을 허용하고 「자기 승인」으로 표시합니다.' : ''}
            </div>
            {!canLine ? <p className="text-[12.5px] text-ink-600">결재선은 대표(원장)·시설장만 바꿀 수 있습니다.</p> : null}
          </div>
        </Card>
      ) : null}

      {/* 문서 상세 — 단계·이력 */}
      <Modal
        open={!!open}
        onClose={() => setOpenId(null)}
        size="lg"
        title={open ? `${open.no} ${open.title}` : ''}
        sub={open ? `${open.kind} · 작성 ${staffName(state, open.author)} · ${open.at}` : ''}
        footer={
          open ? (
            <>
              {open.screen ? (
                <Btn
                  onClick={() => {
                    go(open.screen as never)
                    setOpenId(null)
                  }}
                >
                  원문 화면 열기
                </Btn>
              ) : null}
              {open.rid ? (
                <Btn
                  onClick={() => {
                    setRid(open.rid!)
                    setOpenId(null)
                    go('binder')
                  }}
                >
                  어르신 편철 열기
                </Btn>
              ) : null}
              <Btn onClick={() => setOpenId(null)}>닫기</Btn>
              {open.state === '작성' && open.author === me ? (
                <Btn variant="primary" onClick={() => { submit(open); setOpenId(null) }}>
                  검토 요청
                </Btn>
              ) : null}
              {canReview(state, open, me) ? (
                <Btn variant="primary" onClick={() => { doReview(open); setOpenId(null) }}>
                  검토 완료
                </Btn>
              ) : null}
              {canApprove(state, open, me) ? (
                <Btn variant="primary" onClick={() => { doApprove(open); setOpenId(null) }}>
                  승인
                </Btn>
              ) : null}
            </>
          ) : (
            <Btn onClick={() => setOpenId(null)}>닫기</Btn>
          )
        }
      >
        {open ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1">
              {['작성', '검토', '승인'].map((label, i) => {
                const done = steps(open)
                const reached = done.has(label)
                return (
                  <span key={label} className="flex items-center gap-1">
                    <span
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-[12.5px] font-bold',
                        reached ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-700',
                      )}
                    >
                      {i + 1}. {label}
                      {reached ? ' ✓' : ''}
                    </span>
                    {i < 2 ? <span className="text-ink-500">→</span> : null}
                  </span>
                )
              })}
              {open.state === '반려' ? <span className="rounded-lg bg-danger-600 px-2.5 py-1 text-[12.5px] font-bold text-white">반려 ✕</span> : null}
              <Badge tone={approvalStateTone(open.state)} className="ml-2">
                {STATE_LABEL[open.state]}
              </Badge>
            </div>

            <div className="rounded-xl border border-ink-200 bg-ink-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-700">{open.summary}</div>
            {open.state === '반려' && open.rejectReason ? (
              <div className="rounded-xl border border-danger-200 bg-danger-50 px-3 py-2.5 text-[13.5px] text-danger-800">
                <b>반려 사유</b> — {open.rejectReason}
              </div>
            ) : null}

            <div>
              <b className="text-[13px] font-bold text-ink-700">결재 이력</b>
              <ul className="mt-1.5 space-y-1">
                {open.history.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-lg bg-white px-2 py-1.5 ring-1 ring-ink-100">
                    <span className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                    <span className="min-w-0 flex-1 text-[13px] text-ink-700">
                      <b className="text-ink-900">{h.action}</b> · {staffName(state, h.by)}
                      {h.note ? <span className="text-ink-700"> — {h.note}</span> : null}
                    </span>
                    <span className="num shrink-0 text-[11.5px] text-ink-600">{h.at.slice(5, 16).replace('T', ' ')}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 새 결재 문서 */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="새 기안 작성"
        sub="기안을 저장한 뒤 [검토 요청]을 누르면 결재선의 검토자에게 넘어갑니다. 저장만 해 두면 임시저장으로 남습니다."
        footer={
          <>
            <Btn onClick={() => setNewOpen(false)}>취소</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                if (!form.title.trim()) {
                  setFlash('문서 제목을 적어 주세요.')
                  return
                }
                const doc: ApprovalDoc = {
                  id: `ap${Date.now()}`,
                  no: nextNo(),
                  title: form.title.trim(),
                  kind: form.kind,
                  rid: form.rid || undefined,
                  author: me,
                  at: nowStamp(),
                  state: '작성',
                  summary: form.summary.trim(),
                  history: [{ at: nowStamp(), by: me, action: '작성' }],
                }
                update((d) => {
                  d.approvals = [doc, ...(d.approvals ?? [])]
                })
                setNewOpen(false)
                setForm({ title: '', kind: '계획 기안문', rid: '', summary: '' })
                setTab('mine')
                setFlash('기안을 저장했습니다. [검토 요청]을 누르면 결재선으로 넘어갑니다.')
              }}
            >
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="제목" className="sm:col-span-2">
            <Inp value={form.title} onChange={(v) => setForm({ ...form, title: v })} placeholder="예) 박종수 1월 급여제공계획 변경(안)" />
          </Field>
          <Field label="서류 종류">
            <Sel
              value={form.kind}
              onChange={(v) => setForm({ ...form, kind: v })}
              options={['계획 기안문', '실행 결과보고서', '결과 보고 기안문', '급여제공계획서', '상담일지', '욕구사정', '결과평가', '운영규정', '회의록', '기타'].map((x) => ({ value: x, label: x }))}
            />
          </Field>
          <Field label="어르신(선택)">
            <Sel
              value={form.rid}
              onChange={(v) => setForm({ ...form, rid: v })}
              options={[{ value: '', label: '해당 없음' }, ...state.residents.filter((r) => r.status !== '퇴소').map((r) => ({ value: r.id, label: `${r.id} ${r.name}` }))]}
            />
          </Field>
          <Field label="요약" className="sm:col-span-2">
            <Area value={form.summary} onChange={(v) => setForm({ ...form, summary: v })} rows={3} placeholder="검토·승인자가 확인할 핵심 내용을 적어 주세요." />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
