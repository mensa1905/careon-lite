import { rolesTextOf } from '../lib/permissions'
import { useEffect, useState } from 'react'
import type { SignatureEvidence } from '../lib/types'
import { useStore } from '../lib/store'
import { Badge, Btn } from './ui'
import { SigImage, SignModal, isMobileSign, signDocLink } from './Signature'
import { cn } from '../lib/cn'
import { clearSignTarget, getSignTarget } from '../lib/signSlot'

/* ───────────────────────────────────────────────────────────
 * 서명 증빙 표시 · 직원 서명 등록 (10-12 전자서명 연동)
 *  · 모든 문서(1-1 계약서·2-1 기록지·5-5 회의록·5-6 교육일지)가
 *    같은 증빙(서명일시·서명자·관계·기기)을 그대로 보여 준다.
 * ──────────────────────────────────────────────────────────── */

export const stampKo = (iso?: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ')
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}. ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function proofLine(ev?: SignatureEvidence) {
  if (!ev) return ''
  const who = ev.relation ? `${ev.signerName}(${ev.relation})` : ev.signerName
  return `${who} · ${stampKo(ev.signedAt)}`
}

/** 화면용 증빙 한 줄 */
export function SignProof({ ev, className, showDevice = false }: { ev?: SignatureEvidence; className?: string; showDevice?: boolean }) {
  if (!ev) {
    return <span className={cn('text-[12px] text-ink-500', className)}>서명 전</span>
  }
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-ink-700', className)}>
      <Badge tone="brand">서명</Badge>
      <b className="font-semibold text-ink-700">{ev.signerName}</b>
      {ev.relation ? <span className="text-ink-600">({ev.relation})</span> : null}
      <span className="num">{stampKo(ev.signedAt)}</span>
      {showDevice ? <span className="text-ink-600">{ev.device}</span> : null}
    </span>
  )
}

/** 인쇄 서식용 — 서명 이미지 아래 작은 글씨 */
export function PrintSignProof({ ev, size = 18, note }: { ev?: SignatureEvidence; size?: number; note?: string }) {
  return (
    <div className="text-center leading-tight">
      {ev ? <img src={ev.dataUrl} alt="서명" style={{ height: size, margin: '0 auto' }} /> : null}
      <div className="text-[7px] text-neutral-600">{ev ? `${ev.signerName}${ev.relation ? `(${ev.relation})` : ''} ${stampKo(ev.signedAt)}` : note ?? '서명 없음'}</div>
    </div>
  )
}

/** 직원 전자서명 등록 — 10-12와 같은 저장본(signatures['staff:직N'])을 쓴다 */
export function StaffSignButton({
  staffId,
  size = 'xs',
  label,
  onSaved,
}: {
  staffId: string
  size?: 'xs' | 'sm' | 'md'
  label?: string
  onSaved?: () => void
}) {
  const { state, update, setFlash } = useStore()
  const staff = state.staff.find((s) => s.id === staffId)
  const ev = state.signatures[`staff:${staffId}`]
  const [open, setOpen] = useState(false)
  const scope = `staff:${staffId}`

  /* PC QR(#doc/…)로 이 직원의 서명 화면에 들어오면 바로 서명 창을 연다 */
  useEffect(() => {
    const t = getSignTarget()
    if (!t || t.docKey !== 'staff-reg' || t.scope !== scope) return
    if (!isMobileSign()) return
    setOpen(true)
    clearSignTarget()
  }, [scope])

  const save = (dataUrl: string, meta: { signedAt: string; device: string }) => {
    update((d) => {
      d.signatures[`staff:${staffId}`] = {
        key: `staff:${staffId}`,
        kind: 'staff',
        signerId: staffId,
        signerName: staff?.name ?? staffId,
        dataUrl,
        signedAt: meta.signedAt,
        device: meta.device,
      }
      const it = d.staff.find((s) => s.id === staffId)
      if (it) it.signDone = true
    })
    setOpen(false)
    setFlash(`${staff?.name ?? staffId} 전자서명을 휴대폰에서 등록했습니다. 문서·출력 서식에 바로 반영됩니다.`)
    onSaved?.()
  }

  return (
    <>
      <Btn size={size} onClick={() => setOpen(true)} title={ev ? `서명 완료 ${stampKo(ev.signedAt)}` : '전자서명 등록'}>
        {label ?? (ev ? '서명 확인' : '서명 등록')}
      </Btn>
      <SignModal
        open={open}
        onClose={() => setOpen(false)}
        title={`${staff?.name ?? staffId} 전자서명`}
        sub={`${rolesTextOf(staff)} · 서명 1건마다 서명일시·서명자·기기(모바일 터치)가 10-12 전자서명 증빙에 남습니다.`}
        link={signDocLink('staff', 'staff-reg', `staff/${scope}`)}
        signerName={staff?.name ?? staffId}
        signerRole={rolesTextOf(staff)}
        doneLabel="서명 등록"
        onComplete={save}
      />
    </>
  )
}
