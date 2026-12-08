import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Card, CardHead, Field, Icon, Inp, Area, Modal, Pick } from './ui'
import { SigImage, deviceSummary } from './Signature'
import { SignCancelButton } from './SignCancel'
import { isSignManager } from '../lib/signCancel'
import { MsdPaper } from './MsdForm'
import { cn } from '../lib/cn'
import { committeeOf } from '../lib/committee'
import { rolesTextOf } from '../lib/permissions'
import { fmtKo } from '../lib/date'
import { parseMsd } from '../lib/msd'
import {
  SIGN_TASK_KIND_LABEL,
  SIGN_TASK_STATE_LABEL,
  approveTask,
  makeSignTask,
  progressText,
  revertTarget,
  signTaskLink,
  signTasksOf,
  taskProgress,
  type NewSignTaskInput,
} from '../lib/signTask'
import type { ScreenKey, SignTask, SignTaskTarget } from '../lib/types'
import { stampKo } from './SignProof'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 열람 및 서명 요청 — 관리자(원장·시설장)가 문서 화면에서 바로 보낸다.
 *
 *  [열람 및 서명 요청] 버튼 → 대상(전체 직원 / 선택 직원 / 운영위원)과
 *  유형(열람 후 서명 · 양식 작성·서명 제출)을 골라 발송.
 *  보낸 요청은 [취합 현황]에서 대상자별 미열람·열람·완료로 모이고,
 *  확인 후 [최종 결재]로 마무리한다.
 * ──────────────────────────────────────────────────────────── */

export interface SignTaskDoc {
  no: string
  title: string
  /** 보낼 문서 내용(공람문·교육자료·회의록 안건 등) */
  body: string
  /** 양식 작성 요청이면 'msd'(근골격계 증상조사표) */
  form?: 'msd'
  screen?: ScreenKey
}

export function SignTaskRequestButton({
  doc,
  label = '열람 및 서명 요청',
  size = 'sm',
  variant = 'ghost',
  defaultGroup = 'all',
  defaultKind,
}: {
  doc: SignTaskDoc
  label?: string
  size?: 'xs' | 'sm' | 'md'
  variant?: 'primary' | 'ghost' | 'danger'
  /** 처음 열 때 고른 대상 — 운영위원 화면은 'committee' */
  defaultGroup?: 'all' | 'pick' | 'committee'
  defaultKind?: SignTask['kind']
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <span data-signtask-open className="inline-flex">
        <Btn size={size} variant={variant} onClick={() => setOpen(true)} title="이 문서를 직원·운영위원에게 보내 열람·서명(또는 양식 작성)을 받습니다">
          <Icon.pen className="h-4 w-4" /> {label}
        </Btn>
      </span>
      <SignTaskRequestModal doc={doc} open={open} onClose={() => setOpen(false)} defaultGroup={defaultGroup} defaultKind={defaultKind} />
    </>
  )
}

/** 요청 만들기 창 — 다른 화면(평가 준비 등)이 자기 버튼으로 열 수 있게 따로 둔다 */
export function SignTaskRequestModal({
  doc,
  open,
  onClose,
  defaultGroup = 'all',
  defaultKind,
}: {
  doc: SignTaskDoc
  open: boolean
  onClose: () => void
  defaultGroup?: 'all' | 'pick' | 'committee'
  defaultKind?: SignTask['kind']
}) {
  const { state, update, setFlash } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const committee = useMemo(() => committeeOf(state), [state])
  const [group, setGroup] = useState<'all' | 'pick' | 'committee'>(defaultGroup)
  const [kind, setKind] = useState<SignTask['kind']>(defaultKind ?? (doc.form === 'msd' ? 'write' : 'read'))
  const [picked, setPicked] = useState<string[]>([])
  const [title, setTitle] = useState(doc.title)
  const [body, setBody] = useState(doc.body)

  /* 창을 열 때마다 문서에 맞춰 다시 채운다 */
  useEffect(() => {
    if (!open) return
    setGroup(defaultGroup)
    setKind(defaultKind ?? (doc.form === 'msd' ? 'write' : 'read'))
    setPicked([])
    setTitle(doc.title)
    setBody(doc.body)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, doc.title])

  const staffList = state.staff.filter((s) => !s.locked)
  const targets: NewSignTaskInput['targets'] =
    group === 'all'
      ? staffList.map((s) => ({ key: `staff:${s.id}`, name: s.name, role: rolesTextOf(s), phone: s.phone }))
      : group === 'pick'
        ? staffList.filter((s) => picked.includes(s.id)).map((s) => ({ key: `staff:${s.id}`, name: s.name, role: rolesTextOf(s), phone: s.phone }))
        : committee
            .filter((m) => picked.includes(m.id))
            .map((m) => ({ key: `위원:${m.id}`, name: m.name, role: m.role, phone: m.phone }))

  const send = () => {
    if (!targets.length) {
      setFlash(group === 'committee' ? '운영위원을 한 명 이상 고르세요.' : '대상 직원을 한 명 이상 고르세요.')
      return
    }
    const task = makeSignTask({
      no: doc.no,
      title: title.trim() || doc.title,
      kind,
      form: kind === 'write' ? (doc.form ?? 'msd') : undefined,
      body,
      targets,
      by: me?.name ?? '관리자',
      screen: doc.screen,
    })
    update((d) => {
      d.signTasks = [task, ...(d.signTasks ?? [])]
    })
    onClose()
    setPicked([])
    setFlash(`[열람 및 서명 요청] ${task.title} — ${targets.length}명에게 보냈습니다. 요청 코드 ${task.code}. 취합은 「5-7 열람 및 서명 요청」에서 봅니다.`)
  }

  return (
      <Modal
        open={open}
        onClose={onClose}
        size="lg"
        title="열람 및 서명 요청"
        sub={`${doc.no} ${doc.title} — 대상과 유형을 골라 보냅니다.`}
        footer={
          <>
            <span className="mr-auto text-[12.5px] text-ink-700">
              대상 <b className="text-ink-800">{targets.length}명</b> · {SIGN_TASK_KIND_LABEL[kind]}
            </span>
            <Btn onClick={onClose}>취소</Btn>
            <span data-signtask-send className="inline-flex">
              <Btn variant="primary" onClick={send} disabled={!targets.length}>
                <Icon.check className="h-4 w-4" /> 요청 발송
              </Btn>
            </span>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="요청 제목">
            <span data-signtask-title className="block">
              <Inp value={title} onChange={setTitle} ariaLabel="요청 제목" />
            </span>
          </Field>

          <Field label="유형">
            <div className="flex flex-wrap gap-1.5">
              {(['read', 'write'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  aria-pressed={kind === k}
                  data-signtask-kind={k}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left transition',
                    kind === k ? 'border-brand-500 bg-brand-50' : 'border-ink-200 bg-white hover:border-brand-300',
                  )}
                >
                  <span className="block text-[13.5px] font-bold text-ink-900">{SIGN_TASK_KIND_LABEL[k]}</span>
                  <span className="mt-0.5 block text-[11.5px] text-ink-700">
                    {k === 'read' ? '문서를 읽고 본인 서명만 남깁니다 (교육자료·공람·회의록)' : '근골격계 증상조사표 같은 양식을 작성해 서명·제출합니다'}
                  </span>
                </button>
              ))}
            </div>
          </Field>

          <Field label="대상">
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', `전체 직원 ${staffList.length}명`],
                ['pick', '선택 직원'],
                ['committee', `운영위원 ${committee.length}명`],
              ] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setGroup(k)
                    setPicked([])
                  }}
                  aria-pressed={group === k}
                  data-signtask-group={k}
                  className={cn(
                    'h-9 rounded-xl border px-3 text-[13px] font-bold transition',
                    group === k ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-800',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>

          {group === 'all' ? (
            <div className="rounded-lg border border-ink-200 bg-ink-50/60 px-2.5 py-2 text-[12.5px] leading-relaxed text-ink-800">
              재직 직원 {staffList.length}명 전원에게 보냅니다 — {staffList.map((s) => s.name).join(', ')}
            </div>
          ) : null}

          {group === 'pick' ? (
            <div className="flex flex-wrap gap-1.5" data-signtask-pick>
              {staffList.map((s) => {
                const on = picked.includes(s.id)
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setPicked((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                    aria-pressed={on}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-[12.5px] font-semibold transition',
                      on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-800',
                    )}
                  >
                    {on ? '✓ ' : ''}
                    {s.name} <span className="text-[11px] font-normal text-ink-600">{rolesTextOf(s)}</span>
                  </button>
                )
              })}
            </div>
          ) : null}

          {group === 'committee' ? (
            <div className="flex flex-wrap gap-1.5" data-signtask-pick>
              {committee.map((m) => {
                const on = picked.includes(m.id)
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPicked((p) => (on ? p.filter((x) => x !== m.id) : [...p, m.id]))}
                    aria-pressed={on}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-[12.5px] font-semibold transition',
                      on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-800',
                    )}
                  >
                    {on ? '✓ ' : ''}
                    {m.name} <span className="text-[11px] font-normal text-ink-600">{m.role}</span>
                  </button>
                )
              })}
              <div className="w-full text-[11.5px] leading-relaxed text-ink-600">
                운영위원은 로그인 없이 <b>서명 링크(#sign/…)</b>로 열어 본인 이름을 고르고 서명합니다. 발송 뒤 「취합 현황」에서 [서명 링크 복사]로
                카톡·문자로 보내면 됩니다.
              </div>
            </div>
          ) : null}

          <Field label="문서 내용 (대상자가 열어서 읽는 내용)" hint="발송 시점의 내용이 그대로 보관됩니다.">
            <Area value={body} onChange={setBody} rows={6} />
          </Field>
        </div>
      </Modal>
  )
}

/* ───────── 최종 결재 도장 — 민원 서류의 결재인처럼 ───────── */
export function ApprovalStamp({ by, at, size = 'sm' }: { by: string; at: string; size?: 'sm' | 'md' }) {
  return (
    <span
      data-signtask-stamp
      title={`최종 결재 — ${by} · ${stampKo(at)}`}
      className={cn(
        'inline-flex shrink-0 -rotate-[7deg] select-none flex-col items-center justify-center rounded-full border-2 border-danger-500/75 bg-danger-50/40 text-danger-700',
        size === 'md' ? 'h-[62px] w-[62px]' : 'h-[46px] w-[46px]',
      )}
    >
      <span className={cn('font-extrabold leading-none tracking-[1px]', size === 'md' ? 'text-[13px]' : 'text-[10.5px]')}>결 재</span>
      <span className={cn('mt-[2px] font-bold leading-none', size === 'md' ? 'text-[11px]' : 'text-[8px]')}>{by.slice(0, 3)}</span>
      <span className={cn('num mt-[2px] leading-none opacity-80', size === 'md' ? 'text-[8.5px]' : 'text-[7px]')}>
        {at.slice(2, 10).replace(/-/g, '.')}
      </span>
    </span>
  )
}

/* ───────── 대상자 한 줄 — 상태 칩 ───────── */
export function TargetChip({ t, onClick }: { t: SignTaskTarget; onClick?: () => void }) {
  const tone = t.state === 'done' ? 'brand' : t.state === 'opened' ? 'blue' : 'warn'
  const Tag = onClick ? 'button' : 'span'
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border px-1.5 py-[2px] text-[12px] font-semibold',
        t.state === 'done' ? 'border-brand-200 bg-brand-50 text-brand-800' : t.state === 'opened' ? 'border-accent-200 bg-accent-50 text-accent-800' : 'border-warn-200 bg-warn-50 text-warn-800',
        onClick && 'hover:brightness-[.98]',
      )}
      data-signtask-target={t.key}
      data-signtask-state={t.state}
      title={`${t.name} · ${t.role} · ${SIGN_TASK_STATE_LABEL[t.state]}${t.signedAt ? ` ${t.signedAt.slice(0, 16).replace('T', ' ')}` : ''}`}
    >
      {t.state === 'done' ? '✓' : t.state === 'opened' ? '◐' : '○'} {t.name}
      <span className="text-[10.5px] font-normal opacity-70">{t.role}</span>
      <Badge tone={tone} className="!px-1 !py-0 !text-[10px]">
        {SIGN_TASK_STATE_LABEL[t.state]}
      </Badge>
    </Tag>
  )
}

/* ───────── 취합 현황 · 최종 결재 ───────── */
export function SignTaskBoard({ compact = false }: { compact?: boolean }) {
  const { state, update, setFlash, go } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const tasks = useMemo(() => [...signTasksOf(state)].sort((a, b) => Number(a.status !== 'open') - Number(b.status !== 'open') || b.createdAt.localeCompare(a.createdAt)), [state.signTasks])
  const [openId, setOpenId] = useState<string | null>(null)
  const [docId, setDocId] = useState<string | null>(null)
  const [copyId, setCopyId] = useState('')

  const openTask = tasks.find((t) => t.id === openId)
  const docTask = tasks.find((t) => t.id === docId)

  const copyLink = async (t: SignTask) => {
    const url = signTaskLink(t.id)
    try {
      await navigator.clipboard.writeText(url)
      setCopyId(t.id)
      setFlash(`서명 링크를 복사했습니다 — ${url}`)
    } catch {
      setFlash(`서명 링크: ${url}`)
    }
  }

  const approve = (t: SignTask) => {
    let written = 0
    update((d) => {
      const res = approveTask(d, t.id, me?.name ?? '관리자')
      written = res.written
    })
    setFlash(`최종 결재 완료 — ${t.title}${written ? ` · 제출된 근골격계 조사표 ${written}명을 5번 직원건강관리에 반영했습니다.` : ''}`)
  }

  const cancel = (t: SignTask) => {
    update((d) => {
      const it = (d.signTasks ?? []).find((x) => x.id === t.id)
      if (!it || it.status !== 'open') return
      it.status = 'canceled'
      it.log.push({ at: new Date().toISOString(), action: '요청 취소', by: me?.name ?? '관리자' })
    })
    setFlash('요청을 취소했습니다.')
  }

  /** 서명·제출 취소 — 본인 제출은 본인이, 남의 제출은 대표·시설장이 되돌린다 */
  const canCancelTarget = (x: SignTaskTarget) => !!me && (isSignManager(me) || x.key === `staff:${me.id}`)
  const cancelTarget = async (t: SignTask, x: SignTaskTarget) => {
    if (!canCancelTarget(x)) {
      setFlash('다른 직원의 서명·제출 취소는 대표(원장)·시설장만 할 수 있습니다.')
      return
    }
    if (!await askConfirm(`${x.name} 님의 서명·제출을 취소할까요?\n대상자는 '열람함 · 서명 전'으로 돌아가고 다시 서명·제출할 수 있습니다.`)) return
    update((d) => revertTarget(d, t.id, x.key, me?.name ?? '관리자', deviceSummary()))
    setFlash(`${x.name} 님의 서명·제출을 취소했습니다.`)
  }

  return (
    <div data-signtask-board>
    <Card>
      <CardHead
        title="열람 및 서명 요청 — 취합 현황·결재"
        sub="보낸 요청마다 대상자별 미열람·열람·서명 제출을 모아 보여 줍니다. 확인을 마치면 [최종 결재]로 닫고, 제출된 근골격계 조사표는 5번 직원건강관리에 자동 반영됩니다."
        icon={<Icon.pen />}
        right={
          <Badge tone={tasks.some((t) => t.status === 'open') ? 'warn' : 'gray'}>
            {tasks.filter((t) => t.status === 'open').length}건 진행
          </Badge>
        }
      />
      {!tasks.length ? (
        <div className="px-4 py-8 text-center text-[13px] text-ink-600">
          아직 보낸 요청이 없습니다. 3번 운영위원회·4번 직원교육·5번 직원건강관리·회의록 화면의 <b className="text-ink-800">[열람 및 서명 요청]</b> 버튼으로 보냅니다.
        </div>
      ) : (
        <div className="divide-y divide-ink-100">
          {tasks.slice(0, compact ? 4 : 20).map((t) => {
            const p = taskProgress(t)
            const pct = p.total ? Math.round((p.done / p.total) * 100) : 0
            const expanded = openId === t.id
            return (
              <div key={t.id} className="px-3 py-2.5" data-signtask={t.id} data-signtask-status={t.status}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-extrabold text-ink-800">{t.no}</span>
                  <button type="button" onClick={() => setDocId(t.id)} className="text-left text-[13.5px] font-bold text-ink-900 hover:text-brand-700" title="요청한 문서 내용 보기">
                    {t.title}
                  </button>
                  <Badge tone={t.kind === 'write' ? 'violet' : 'blue'}>{SIGN_TASK_KIND_LABEL[t.kind]}</Badge>
                  {t.status === 'approved' ? (
                    <Badge tone="brand">결재 완료</Badge>
                  ) : t.status === 'canceled' ? (
                    <Badge tone="gray">취소</Badge>
                  ) : (
                    <Badge tone={p.done >= p.total ? 'brand' : 'warn'}>{progressText(t)}</Badge>
                  )}
                  <span className="num text-[11.5px] text-ink-600">{t.createdAt.slice(0, 16).replace('T', ' ')} · {t.createdBy}</span>

                  <span className="ml-auto flex flex-wrap items-center gap-1">
                    <Btn size="xs" onClick={() => void copyLink(t)} title="로그인 없이 열리는 운영위원·외부인 서명 링크">
                      <Icon.copy className="-ml-0.5 h-3 w-3" /> {copyId === t.id ? '복사됨' : '서명 링크 복사'}
                    </Btn>
                    <span data-signtask-toggle={t.id} className="inline-flex">
                      <Btn size="xs" onClick={() => setOpenId(expanded ? null : t.id)}>
                        {expanded ? '접기' : `대상 ${p.total}명`}
                      </Btn>
                    </span>
                    {t.status === 'open' ? (
                      <>
                        <Btn size="xs" variant="danger" onClick={() => cancel(t)}>
                          취소
                        </Btn>
                        <span data-signtask-approve={t.id} className="inline-flex">
                          <Btn size="xs" variant="primary" onClick={() => approve(t)}>
                            <Icon.check className="h-3 w-3" /> 최종 결재
                          </Btn>
                        </span>
                      </>
                    ) : null}
                  </span>
                </div>

                {/* 진행 막대 + 대상자 칩(한 줄씩 — 칸이 겹치지 않게) */}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="h-1.5 w-[150px] shrink-0 overflow-hidden rounded-full bg-ink-100">
                    <span className={cn('block h-full rounded-full', p.done >= p.total ? 'bg-brand-600' : 'bg-warn-500')} style={{ width: `${pct}%` }} />
                  </span>
                  <span className="num shrink-0 whitespace-nowrap text-[12px] font-bold text-ink-700">
                    {p.done}/{p.total}명 완료
                  </span>
                  {t.status === 'approved' ? <ApprovalStamp by={t.approvedBy ?? ''} at={t.approvedAt ?? ''} /> : null}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {t.targets.map((x) => (
                    <TargetChip key={x.key} t={x} onClick={() => setOpenId(t.id)} />
                  ))}
                </div>

                {expanded ? (
                  <div className="mt-2 overflow-hidden rounded-lg border border-ink-200">
                    <table className="w-full border-collapse text-[12.5px]">
                      <thead>
                        <tr className="bg-ink-50 text-[11.5px] text-ink-700">
                          <th className="border border-ink-200 px-2 py-1 text-left font-bold">대상</th>
                          <th className="border border-ink-200 px-2 py-1 text-left font-bold">구분</th>
                          <th className="border border-ink-200 px-2 py-1 text-left font-bold">상태</th>
                          <th className="border border-ink-200 px-2 py-1 text-left font-bold">열람</th>
                          <th className="border border-ink-200 px-2 py-1 text-left font-bold">서명·제출</th>
                          <th className="border border-ink-200 px-2 py-1 text-left font-bold">서명</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.targets.map((x) => (
                          <tr key={x.key} data-signtask-row={x.key}>
                            <td className="border border-ink-200 px-2 py-1 font-bold text-ink-800">{x.name}</td>
                            <td className="border border-ink-200 px-2 py-1 text-ink-800">{x.role}</td>
                            <td className="border border-ink-200 px-2 py-1">
                              <Badge tone={x.state === 'done' ? 'brand' : x.state === 'opened' ? 'blue' : 'warn'}>{SIGN_TASK_STATE_LABEL[x.state]}</Badge>
                            </td>
                            <td className="num border border-ink-200 px-2 py-1 text-[11.5px] text-ink-700">{x.openedAt ? x.openedAt.slice(5, 16).replace('T', ' ') : '—'}</td>
                            <td className="num border border-ink-200 px-2 py-1 text-[11.5px] text-ink-700">{x.signedAt ? x.signedAt.slice(5, 16).replace('T', ' ') : '—'}</td>
                            <td className="border border-ink-200 px-2 py-1">
                              {x.signature ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <SigImage dataUrl={x.signature} height={22} />
                                  {x.data ? (
                                    <button type="button" onClick={() => setDocId(t.id)} className="text-[11.5px] font-bold text-brand-700 underline">
                                      조사표 보기
                                    </button>
                                  ) : null}
                                  {x.state === 'done' && canCancelTarget(x) ? (
                                    <SignCancelButton kind="task" label="서명 취소" size="compact" onCancel={() => cancelTarget(t, x)} title={`${x.name} 님의 서명·제출 취소`} />
                                  ) : null}
                                </span>
                              ) : (
                                <span className="text-[11.5px] text-ink-500">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
      <div className="border-t border-ink-100 bg-ink-50/50 px-4 py-2 text-[12px] text-ink-700">
        흐름 — 요청 발송 → 직원은 홈 「열람 및 서명 요청」에서 서명·제출, 운영위원은 <b className="text-ink-700">#sign 링크</b>로 서명 → 여기서 취합 확인 → <b className="text-ink-700">[최종 결재]</b>
        {tasks.length ? (
          <button type="button" onClick={() => go('signreq')} className="ml-1 font-bold text-brand-700 underline">
            내 서명·제출함 열기
          </button>
        ) : null}
      </div>

      {/* 문서 내용 보기 / 제출된 조사표 보기 */}
      <Modal
        open={!!docTask}
        onClose={() => {
          setDocId(null)
        }}
        size="xl"
        title={docTask ? `${docTask.no} ${docTask.title}` : '요청 문서'}
        sub={docTask ? `${SIGN_TASK_KIND_LABEL[docTask.kind]} · ${docTask.targets.length}명 · ${fmtKo(docTask.createdAt.slice(0, 10))}` : ''}
        footer={<Btn onClick={() => setDocId(null)}>닫기</Btn>}
      >
        {docTask ? (
          <div className="space-y-3">
            <div className="max-h-[340px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-ink-200 bg-ink-50/50 px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-700">
              {docTask.body}
            </div>
            {docTask.kind === 'write' && docTask.form === 'msd' ? (
              <div className="space-y-2">
                <div className="text-[12.5px] font-bold text-ink-800">제출된 근골격계 증상조사표</div>
                {docTask.targets.filter((x) => x.data && x.state === 'done').length ? (
                  <div className="space-y-3">
                    {docTask.targets
                      .filter((x) => x.data && x.state === 'done')
                      .map((x) => (
                        <div key={x.key} className="overflow-hidden rounded-xl border border-ink-200">
                          <div className="flex items-center gap-2 bg-ink-50 px-2.5 py-1.5 text-[12.5px] font-bold text-ink-700">
                            <Icon.user className="h-3.5 w-3.5" /> {x.name} · {x.role}
                            <span className="num ml-auto text-[11.5px] font-normal text-ink-600">{x.signedAt?.slice(0, 16).replace('T', ' ')}</span>
                          </div>
                          <div className="scale-[0.72] origin-top-left" style={{ width: '139%' }}>
                            <MsdPaper value={parseMsd(x.data)} signerName={x.name} signUrl={x.signature} />
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="rounded-lg bg-ink-50 px-2.5 py-2 text-[12.5px] text-ink-700">아직 제출된 조사표가 없습니다.</div>
                )}
              </div>
            ) : null}
            <div className="text-[11.5px] text-ink-600">
              요청 코드 {docTask.code} · 서명 링크 {signTaskLink(docTask.id)}
            </div>
          </div>
        ) : null}
      </Modal>
    </Card>
    </div>
  )
}
