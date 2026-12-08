import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Field, Icon, Inp, Pick } from './ui'
import { cn } from '../lib/cn'
import { GuardianSignButton, SigImage } from './Signature'
import { docSnapshot } from '../lib/signDoc'
import {
  CONSENT_DOC_LABEL,
  CONSENT_METHODS,
  CONSENT_STATES,
  CONSENT_STATE_TONE,
  approveConsent,
  consentKey,
  consentLabel,
  consentOf,
  methodLabelOf,
  signSlotOf,
  signTypeOf,
} from '../lib/guardian'
import type { ConsentMethod, ConsentState, GuardianConsent } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 보호자 동의란 · 서류 본문 카드 (1-1 개인 편철)
 *  · 서류 카드를 누르면 본문(전문)이 바로 펼쳐지고, 그 아래에서
 *    [작성/수정] · [보호자 전자서명] · [동의 완료 처리]를 한자리에서 한다.
 *  · 서류마다 동의 기록을 따로 남긴다(개인정보·초상권·응급이송·CCTV …).
 * ──────────────────────────────────────────────────────────── */

export function GuardianConsentPanel({
  rid,
  doc,
  title,
  className,
  bare = false,
}: {
  rid: string
  doc: string
  /** 서류 이름(모르는 문서 키일 때 표시) */
  title?: string
  className?: string
  /** 카드 안에서 쓸 때 — 위쪽 서명·동의 버튼 줄을 숨긴다(중복 방지) */
  bare?: boolean
}) {
  const { state, update, setFlash } = useStore()
  const label = consentLabel(doc, title)
  const saved = consentOf(state, rid, doc, title)
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const myName = me?.name ?? '관리자'
  const sig = state.signatures?.[`guardian:${rid}:${signSlotOf(doc)}`]
  const [form, setForm] = useState<GuardianConsent>(saved)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    setForm(consentOf(state, rid, doc, title))
    setDirty(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rid, doc, saved.state, saved.date, saved.method, saved.at])

  const put = (next: GuardianConsent) => {
    update((d) => {
      d.guardianConsents = d.guardianConsents ?? {}
      d.guardianConsents[consentKey(rid, doc)] = next
    })
  }

  const patch = (p: Partial<GuardianConsent>) => {
    setForm((f) => ({ ...f, ...p }))
    setDirty(true)
  }

  const save = () => {
    const now = new Date().toISOString()
    const next: GuardianConsent = {
      ...form,
      key: consentKey(rid, doc),
      rid,
      doc,
      by: myName,
      at: now,
      log: [...(form.log ?? []), { at: now, action: `보호자 동의란 저장(${form.state})`, by: myName }],
    }
    put(next)
    setForm(next)
    setDirty(false)
    setFlash(`${label} — 보호자 동의란을 저장했습니다. (${next.state})`)
  }

  const approve = () => {
    const next = approveConsent(state, rid, doc, myName, form.method)
    put(next)
    setForm(next)
    setDirty(false)
    setFlash(`${label} — 보호자 ${next.name || '보호자'}(${next.relation || '—'}) 동의 완료로 처리했습니다. (${next.date} · ${next.method})`)
  }

  const tone = CONSENT_STATE_TONE[form.state]

  return (
    <div className={cn('rounded-xl border border-ink-200 bg-ink-50/40', className)}>
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 bg-white/70 px-3 py-2">
        <span className="flex items-center gap-1.5 text-[13.5px] font-extrabold text-ink-800">
          <Icon.check className="h-3.5 w-3.5 text-brand-600" /> 보호자 동의란
        </span>
        <Badge tone={tone}>{form.state}</Badge>
        {sig ? <Badge tone="blue">전자서명 회수</Badge> : null}
        <span className={cn('ml-auto flex flex-wrap items-center gap-1.5', bare && 'hidden')}>
          <GuardianSignButton
            rid={rid}
            docType={signTypeOf(doc)}
            slot={signSlotOf(doc)}
            docTitle={`${label} 보호자 동의`}
            snapshot={docSnapshot(state, rid, signTypeOf(doc))}
            size="xs"
          />
          <Btn size="xs" variant="primary" onClick={approve}>
            <Icon.check className="h-3.5 w-3.5" /> 보호자 동의 처리
          </Btn>
        </span>
      </div>

      <div className="grid gap-2 px-3 py-2.5 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="보호자 성명">
          <Inp value={form.name} onChange={(v) => patch({ name: v })} placeholder="보호자 이름" />
        </Field>
        <Field label="관계">
          <Inp value={form.relation} onChange={(v) => patch({ relation: v })} placeholder="자·녀·배우자" />
        </Field>
        <Field label="연락처">
          <Inp value={form.phone} onChange={(v) => patch({ phone: v })} placeholder="010-0000-0000" />
        </Field>
        <Field label="동의 상태">
          <Pick
            value={form.state}
            ariaLabel="보호자 동의 상태"
            size="sm"
            onPick={(v) => patch({ state: v as ConsentState })}
            options={CONSENT_STATES.map((s) => ({ value: s, label: s }))}
          />
        </Field>
        <Field label="동의 일시">
          <Inp type="date" value={form.date} onChange={(v) => patch({ date: v })} />
        </Field>
        <Field label="동의 방법">
          <Pick
            value={form.method}
            ariaLabel="보호자 동의 방법"
            size="sm"
            onPick={(v) => patch({ method: v as ConsentMethod })}
            options={CONSENT_METHODS.map((m) => ({
              value: m,
              label: methodLabelOf(doc, m),
            }))}
          />
        </Field>
        <Field label="비고" className="sm:col-span-2">
          <Inp value={form.note} onChange={(v) => patch({ note: v })} placeholder="설명·확인 사항" />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-ink-200 px-3 py-2">
        <span className="text-[12px] font-bold text-ink-700">보호자 서명</span>
        <SigImage dataUrl={sig?.dataUrl} height={34} label="보호자 서명" />
        {sig ? (
          <span className="text-[12px] text-ink-700">
            {sig.signerName}({sig.relation}) · {sig.signedAt.replace('T', ' ').slice(0, 16)} · 전자서명
          </span>
        ) : (
          <span className="text-[12px] text-ink-600">아직 회수된 전자서명이 없습니다 — 직접 서명이면 인쇄물 서명란에 받습니다.</span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {form.at ? (
            <span className="text-[11.5px] text-ink-600">
              마지막 처리 {form.by || '—'} · {form.at.replace('T', ' ').slice(0, 16)}
            </span>
          ) : null}
          <Btn size="xs" onClick={save} disabled={!dirty}>
            <Icon.save className="h-3.5 w-3.5" /> {dirty ? '동의란 저장' : '저장됨'}
          </Btn>
        </span>
      </div>
    </div>
  )
}

/* ───────── 서류 카드 — 누르면 본문이 펼쳐지고 그 자리에서 작성·수정·전자서명 ───────── */

export function DocConsentCard({
  rid,
  doc,
  title,
  subtitle,
  body,
  editor,
  defaultOpen = false,
  className,
}: {
  rid: string
  /** 동의 문서 키 — contract · plan · pledges:privacy … */
  doc: string
  title: string
  subtitle?: string
  /** 서류 본문(전문) */
  body: ReactNode
  /** [작성]/[수정]을 누르면 그 아래에 펼칠 편집기 (없으면 서류 수령 확인만) */
  editor?: ReactNode
  defaultOpen?: boolean
  className?: string
}) {
  const { state, update, setFlash } = useStore()
  const c = consentOf(state, rid, doc, title)
  const sig = state.signatures?.[`guardian:${rid}:${signSlotOf(doc)}`]
  const me = state.staff.find((x) => x.id === state.session?.userId)
  const [open, setOpen] = useState(defaultOpen)
  const [edit, setEdit] = useState(false)
  const tone = CONSENT_STATE_TONE[c.state]
  const done = c.state === '동의 완료'
  const docKey = doc.startsWith('pledges:') ? doc.slice('pledges:'.length) : doc
  const resident = state.residents.find((x) => x.id === rid)
  const provided =
    doc === 'contract'
      ? !!state.contracts?.[rid]
      : doc === 'plan'
        ? !!(state.plans?.[rid]?.items ?? []).length
        : resident?.docs?.find((d) => d.key === docKey)?.state === '제공'

  const markProvided = () => {
    /* 서류를 작성·확인했다면 제공문서 상태도 함께 '제공'으로 */
    const key = doc.startsWith('pledges:') ? doc.slice('pledges:'.length) : doc
    update((d) => {
      const r = d.residents.find((x) => x.id === rid)
      if (!r) return
      const it = r.docs?.find((x) => x.key === key)
      if (it) it.state = '제공'
    })
    setFlash(`${title} — 서류를 작성·확인한 것으로 표시했습니다. 보호자 서명을 받아 주세요.`)
  }

  const approve = () => {
    const next = approveConsent(state, rid, doc, me?.name ?? '관리자', c.method, c.note)
    update((d) => {
      d.guardianConsents = d.guardianConsents ?? {}
      d.guardianConsents[consentKey(rid, doc)] = next
    })
    if (!doc.startsWith('pledges:') || true) {
      const key = doc.startsWith('pledges:') ? doc.slice('pledges:'.length) : doc
      update((d) => {
        const r = d.residents.find((x) => x.id === rid)
        const it = r?.docs?.find((x) => x.key === key)
        if (it) it.state = '제공'
      })
    }
    setOpen(true)
    setFlash(`${title} — 보호자 동의 완료로 처리했습니다. (${next.date} · ${next.method})`)
  }

  return (
    <div className={cn('overflow-hidden rounded-xl border border-ink-200 bg-white', className)}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={cn('flex w-full items-center gap-2 px-3 py-2.5 text-left transition', open ? 'bg-brand-50/60' : 'hover:bg-ink-50')}
        title={`${title} — 눌러서 본문 보기`}
      >
        <Icon.doc className={cn('h-4 w-4 shrink-0', done ? 'text-brand-600' : 'text-ink-600')} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-bold text-ink-900">{title}</span>
          {subtitle ? <span className="block truncate text-[12px] text-ink-600">{subtitle}</span> : null}
        </span>
        <Badge tone={tone}>{c.state}</Badge>
        {sig ? <Badge tone="blue">서명</Badge> : null}
        <span className="shrink-0 text-[12px] font-bold text-brand-700">{open ? '본문 접기' : '본문 보기'}</span>
        <Icon.chevronDown className={cn('h-3.5 w-3.5 shrink-0 text-ink-600 transition-transform', open && 'rotate-180')} />
      </button>

      {open ? (
        <div className="border-t border-ink-100">
          {/* 본문(전문) */}
          <div className="bg-white px-3 py-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11.5px] font-bold tracking-wide text-ink-600">문서 본문</span>
              <span className="text-[11.5px] text-ink-600">아름다운요양원</span>
            </div>
            <div className="rounded-lg border border-ink-200 bg-white px-4 py-3 text-[12.5px] leading-relaxed text-ink-700">{body}</div>
            {sig?.dataUrl ? (
              <div className="mt-2 flex items-center gap-2 text-[12px] text-ink-700">
                <span className="font-bold">보호자 서명</span>
                <img src={sig.dataUrl} alt="보호자 서명" style={{ height: 30 }} className="rounded border border-ink-100 bg-white object-contain px-1" />
                {sig.signerName}({sig.relation}) · {sig.signedAt.slice(0, 10)}
              </div>
            ) : null}
          </div>

          {/* 그 자리에서 작성·수정·전자서명 */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-100 bg-ink-50/60 px-3 py-2">
            <Btn
              size="xs"
              variant={edit ? 'soft' : 'primary'}
              onClick={() => {
                setOpen(true)
                if (editor) setEdit((v) => !v)
                else if (!provided) markProvided()
                else document.getElementById(`consent-${rid}-${doc}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }}
            >
              <Icon.pen className="h-3.5 w-3.5" /> {editor ? (edit ? '수정 접기' : provided ? '수정' : '작성') : provided ? '수정' : '작성'}
            </Btn>
            <GuardianSignButton
              rid={rid}
              docType={signTypeOf(doc)}
              slot={signSlotOf(doc)}
              docTitle={`${title} 보호자 동의`}
              snapshot={docSnapshot(state, rid, signTypeOf(doc))}
              size="xs"
            />
            <Btn size="xs" variant="ai" onClick={approve} title="보호자가 직접 확인한 경우 한 번에 동의 완료로 남깁니다">
              <Icon.check className="h-3.5 w-3.5" /> 동의 완료 처리
            </Btn>
            <span className="ml-auto text-[11.5px] text-ink-600">
              {done ? `${c.date || '—'} · ${c.method}` : '아직 보호자 동의가 없습니다'}
            </span>
          </div>

          {edit && editor ? (
            <div className="border-t border-ink-100 px-3 py-3">
              <div className="mb-2 text-[12px] font-bold text-brand-700">이 자리에서 작성·수정 — 저장하면 바로 반영됩니다.</div>
              {editor}
            </div>
          ) : null}

          <div id={`consent-${rid}-${doc}`} className="border-t border-ink-100 px-3 py-3">
            <GuardianConsentPanel rid={rid} doc={doc} title={title} bare />
          </div>
        </div>
      ) : null}
    </div>
  )
}

/* ───────── 인쇄물 — 보호자 동의란(성명·관계·방법·일시·서명/인) ───────── */

export function PrintConsentBlock({
  rid,
  doc,
  title,
  className,
}: {
  rid: string
  doc: string
  title?: string
  className?: string
}) {
  const { state } = useStore()
  const label = consentLabel(doc, title)
  const c = consentOf(state, rid, doc, title)
  const sig = state.signatures?.[`guardian:${rid}:${signSlotOf(doc)}`]
  const st: ConsentState = c.state
  return (
    <div className={cn('mb-2 border border-neutral-500', className)}>
      <div className="border-b border-neutral-500 bg-neutral-100 px-1.5 py-1 text-[11px] font-bold">보호자 동의 — {label}</div>
      <table className="w-full border-collapse text-[10.5px]">
        <tbody>
          <tr>
            <th className="w-[13%] border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">보호자 성명</th>
            <td className="w-[20%] border border-neutral-400 px-1 py-0.5">{c.name || '—'}</td>
            <th className="w-[10%] border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">관계</th>
            <td className="w-[13%] border border-neutral-400 px-1 py-0.5">{c.relation || '—'}</td>
            <th className="w-[12%] border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">동의 상태</th>
            <td className="border border-neutral-400 px-1 py-0.5 font-bold">{st}</td>
          </tr>
          <tr>
            <th className="border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">동의 방법</th>
            <td className="border border-neutral-400 px-1 py-0.5">{st === '미동의' ? '—' : c.method}</td>
            <th className="border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">동의 일시</th>
            <td className="border border-neutral-400 px-1 py-0.5">{c.date || '—'}</td>
            <th className="border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">연락처</th>
            <td className="border border-neutral-400 px-1 py-0.5">{c.phone || '—'}</td>
          </tr>
          <tr>
            <th className="border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">확인 내용</th>
            <td colSpan={3} className="border border-neutral-400 px-1 py-0.5 leading-snug">
              위 {label}의 내용을 설명받고 이에 동의합니다.
              {c.note ? ` (${c.note})` : ''}
            </td>
            <th className="border border-neutral-400 bg-neutral-50 px-1 py-0.5 text-left font-bold">서명(인)</th>
            <td className="h-[46px] border border-neutral-400 px-1 py-0.5 text-center align-middle">
              {sig?.dataUrl ? (
                <img src={sig.dataUrl} alt="보호자 서명" style={{ height: 38 }} className="mx-auto object-contain" />
              ) : st === '동의 완료' ? (
                <span className="text-[8.5px] text-neutral-600">서명(인)</span>
              ) : (
                <span className="text-[8.5px] text-neutral-400">미서명</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

export { CONSENT_DOC_LABEL }
