import { useEffect, useMemo, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import type { SignDocType, SignRequest } from '../lib/types'
import { useStore } from '../lib/store'
import { Badge, Banner, Btn, Field, Icon, Modal, Inp, Pick } from './ui'
import { cn } from '../lib/cn'
import { SignCancelButton } from './SignCancel'
import { canCancelGuardianSign, removeGuardianSign } from '../lib/signCancel'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 전자서명 — 서명 패드 · 서명 이미지 · 보호자 서명 요청/회수
 * 서명 1건마다 서명자·관계·연락처·일시·기기·문서 스냅샷을 증빙으로 남긴다.
 *
 * 2026-12-01 — 전자서명은 '본인 휴대폰에서 손가락으로 직접' 만 한다.
 *   · 휴대폰(가로 768px 미만): 손가락·펜으로 그리는 서명 패드 + [지우기] + [서명 완료]
 *   · PC(768px 이상)      : 패드를 열지 않고 '전자서명은 본인 휴대폰에서만 가능합니다'
 *                          안내 + 그 문서로 바로 가는 QR코드(로컬 SVG)·링크 복사만 보여 준다.
 *                          → PC 마우스로 남의 서명을 대신 찍는 일을 막는다.
 * 2026-12-02 — 이 창은 '아직 내 서명이 등록되지 않았을 때'만 열린다.
 *   한 번 등록하면 결재란 [서명하기]가 로그인 계정의 등록 서명을 바로 날인한다(DocSign).
 * ──────────────────────────────────────────────────────────── */

/** 휴대폰(서명 가능) 화면인가 — 768px 미만. 창 크기가 바뀌면 따라 바뀐다. */
export function isMobileSign() {
  return typeof window !== 'undefined' && window.innerWidth < 768
}

export function useMobileSign() {
  const [mobile, setMobile] = useState(isMobileSign)
  useEffect(() => {
    const onResize = () => setMobile(isMobileSign())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return mobile
}

export function deviceSummary() {
  const ua = navigator.userAgent
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone/i.test(ua)
      ? 'iPhone'
      : /iPad/i.test(ua)
        ? 'iPad'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Mac OS X/i.test(ua)
            ? 'macOS'
            : '기타'
  const br = /Whale/i.test(ua)
    ? 'Whale'
    : /SamsungBrowser/i.test(ua)
      ? 'Samsung Internet'
      : /Edg\//i.test(ua)
        ? 'Edge'
        : /Chrome\//i.test(ua)
          ? 'Chrome'
          : /Safari\//i.test(ua)
            ? 'Safari'
            : /Firefox\//i.test(ua)
              ? 'Firefox'
              : '브라우저'
  const size = typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : ''
  return `${os} · ${br}${size ? ` · ${size}` : ''}`
}

/** 서명 증빙의 기기 문구 — 모바일 직접 서명임을 남긴다 */
export const MOBILE_DEVICE = () => `모바일 터치 · ${deviceSummary()}`

export function makeCode() {
  return String(Math.floor(100000 + Math.random() * 900000))
}

export function signLink(code: string) {
  return `${location.origin}${location.pathname}#sign/${code}`
}

/* ───────── 이 문서의 서명 화면 링크(PC QR → 휴대폰) ───────── */
export function signDocLink(screen: string, docKey: string, scope: string) {
  return `${location.origin}${location.pathname}#doc/${screen}/${docKey}/${encodeURIComponent(scope)}`
}

/** QR코드 — 외부 API 없이 브라우저 안에서 SVG로 그린다(qrcode-generator) */
export function QrSvg({ text, size = 168, className }: { text: string; size?: number; className?: string }) {
  const qr = useMemo(() => {
    try {
      const q = qrcode(0, 'M')
      q.addData(text)
      q.make()
      const n = q.getModuleCount()
      let path = ''
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (q.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`
        }
      }
      return { n, path }
    } catch {
      return { n: 0, path: '' }
    }
  }, [text])
  if (!qr.n) return null
  return (
    <svg
      viewBox={`-2 -2 ${qr.n + 4} ${qr.n + 4}`}
      width={size}
      height={size}
      className={cn('rounded-lg bg-white', className)}
      role="img"
      aria-label="휴대폰으로 열 서명 화면 QR코드"
      shapeRendering="crispEdges"
    >
      <rect x={-2} y={-2} width={qr.n + 4} height={qr.n + 4} fill="#ffffff" />
      <path d={qr.path} fill="#101114" />
    </svg>
  )
}

/* ───────── 서명 패드 (터치·펜) ───────── */
export function SignaturePad({
  height = 170,
  onChange,
  hint = '손가락으로 서명해 주세요.',
  hideClear = false,
}: {
  height?: number
  onChange?: (dataUrl: string) => void
  hint?: string
  /** 창 아래에 [지우기]가 따로 있으면 패드 안의 버튼은 숨긴다 */
  hideClear?: boolean
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [empty, setEmpty] = useState(true)

  const setup = () => {
    const cv = canvasRef.current
    const wrap = wrapRef.current
    if (!cv || !wrap) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = wrap.clientWidth
    cv.width = Math.round(w * dpr)
    cv.height = Math.round(height * dpr)
    cv.style.width = `${w}px`
    cv.style.height = `${height}px`
    const ctx = cv.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, height)
    ctx.strokeStyle = '#e6eaee'
    ctx.beginPath()
    ctx.moveTo(24, height - 34)
    ctx.lineTo(w - 24, height - 34)
    ctx.stroke()
    ctx.strokeStyle = '#212428'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
  }

  useEffect(() => {
    setup()
    const onResize = () => {
      setup()
      setEmpty(true)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height])

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current
    if (!cv) return { x: 0, y: 0 }
    const r = cv.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const cv = canvasRef.current
    if (!cv) return
    cv.setPointerCapture(e.pointerId)
    drawing.current = true
    last.current = point(e)
  }

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const cv = canvasRef.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx || !last.current) return
    const p = point(e)
    ctx.beginPath()
    ctx.moveTo(last.current.x, last.current.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    last.current = p
    if (empty) setEmpty(false)
  }

  const end = () => {
    if (!drawing.current) return
    drawing.current = false
    last.current = null
    const cv = canvasRef.current
    if (cv) onChange?.(cv.toDataURL('image/png'))
  }

  const clear = () => {
    setup()
    setEmpty(true)
    onChange?.('')
  }

  return (
    <div>
      <div ref={wrapRef} className="relative overflow-hidden rounded-xl border-2 border-dashed border-ink-300 bg-white">
        <canvas
          ref={canvasRef}
          data-sign-pad
          className="block w-full cursor-crosshair touch-none"
          style={{ touchAction: 'none' }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          onPointerCancel={end}
        />
        {empty ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="rounded-lg bg-white/80 px-2.5 py-1 text-[13px] font-semibold text-ink-500">{hint}</span>
          </div>
        ) : null}
      </div>
      <div className="mt-1.5 flex items-center justify-between">
        <span className="text-[12px] text-ink-600">서명은 PNG 이미지와 기기 정보로 함께 보관됩니다.</span>
        {hideClear ? null : (
          <Btn size="xs" onClick={clear}>
            <Icon.reset className="h-3.5 w-3.5" /> 지우기
          </Btn>
        )}
      </div>
    </div>
  )
}

/* ───────── 전자서명 창 — 휴대폰이면 손가락 서명, PC면 모바일 전용 안내 + QR ───────── */
export function SignModal({
  open,
  onClose,
  title,
  sub,
  link,
  signerName,
  signerRole,
  onComplete,
  doneLabel = '서명 완료',
}: {
  open: boolean
  onClose: () => void
  title: string
  sub?: string
  /** 이 문서의 서명 화면 주소 — PC에서 QR로 보여 준다 */
  link: string
  signerName: string
  signerRole?: string
  onComplete: (dataUrl: string, meta: { signedAt: string; device: string }) => void
  doneLabel?: string
}) {
  const mobile = useMobileSign()
  const { setFlash } = useStore()
  const [sig, setSig] = useState('')
  const [padKey, setPadKey] = useState(0)

  useEffect(() => {
    if (!open) return
    setSig('')
    setPadKey((k) => k + 1)
  }, [open])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setFlash('서명 화면 링크를 복사했습니다. 휴대폰 브라우저에 붙여 넣어 주세요.')
    } catch {
      setFlash(`서명 화면 주소: ${link}`)
    }
  }

  const submit = () => {
    if (!sig) {
      setFlash('서명란에 손가락으로 서명해 주세요.')
      return
    }
    onComplete(sig, { signedAt: new Date().toISOString(), device: MOBILE_DEVICE() })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={mobile ? 'md' : 'sm'}
      title={title}
      sub={sub}
      footer={
        mobile ? (
          <>
            <Btn onClick={() => { setSig(''); setPadKey((k) => k + 1) }}>
              <Icon.reset className="h-4 w-4" /> 지우기
            </Btn>
            <Btn variant="primary" onClick={submit} disabled={!sig}>
              <Icon.pen className="h-4 w-4" /> {doneLabel}
            </Btn>
          </>
        ) : (
          <Btn onClick={onClose}>닫기</Btn>
        )
      }
    >
      {mobile ? (
        <div className="space-y-3" data-sign-mode="mobile">
          <Banner tone="brand" icon={<Icon.user className="mt-0.5 h-4 w-4" />}>
            <b>{signerName}</b>
            {signerRole ? ` ${signerRole}` : ''} 님이 <b>본인 휴대폰</b>에서 손가락으로 직접 서명합니다. 서명 일시·서명자·기기(모바일 터치)가
            증빙으로 함께 저장됩니다.
          </Banner>
          <SignaturePad key={padKey} onChange={setSig} height={190} hideClear hint="손가락으로 여기에 서명해 주세요." />
          <p className="text-[12px] leading-relaxed text-ink-600">
            서명을 마치면 <b className="text-ink-800">[서명 완료]</b>를 누르세요. 누른 시각과 기기가 함께 기록되고, 이 창은 닫힙니다.
          </p>
        </div>
      ) : (
        <div className="space-y-3" data-sign-mode="desktop">
          <Banner tone="warn" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
            <b>최초 서명 등록은 본인 휴대폰(모바일)에서만 가능합니다.</b>
            <div className="mt-1">
              PC 마우스·트랙패드로는 서명을 그릴 수 없게 잠갔습니다(다른 사람 서명을 대신 찍는 일 방지). 휴대폰으로 한 번만
              등록하면, 그다음부터는 PC에서도 결재란 <b>[서명하기]</b>를 누르는 즉시 내 서명이 날인됩니다.
            </div>
          </Banner>
          <div className="rounded-xl border border-ink-200 bg-white p-3 text-center">
            <div className="text-[13px] font-bold text-ink-700">휴대폰 카메라로 이 QR을 찍으세요</div>
            <div className="mt-2 flex justify-center">
              <QrSvg text={link} size={172} className="ring-1 ring-ink-200" />
            </div>
            <div className="mt-2 break-all rounded-lg bg-ink-50 px-2 py-1.5 text-left text-[11.5px] leading-snug text-ink-700">{link}</div>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              <Btn size="sm" onClick={copy}>
                <Icon.copy className="h-3.5 w-3.5" /> 링크 복사
              </Btn>
              <Btn size="sm" onClick={() => window.open(link, '_blank')}>
                <Icon.chevron className="h-3.5 w-3.5" /> 이 브라우저에서 열기
              </Btn>
            </div>
          </div>
          <ul className="space-y-1 text-[12.5px] leading-relaxed text-ink-700">
            <li>· 휴대폰에서 링크를 열면 이 문서의 서명 화면이 바로 뜹니다(로그인 후).</li>
            <li>· 서명은 그 사람의 손가락 입력으로만 기록되고, 서명 일시·서명자·기기(모바일 터치)가 증빙에 남습니다.</li>
            <li>· 기관 직인·대표자 도장(7-1)은 이미 등록된 도장을 찍는 기능이라 이 제한과 별개로 그대로 씁니다.</li>
          </ul>
          <div className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11.5px] text-ink-600">
            지금 화면 폭 {typeof window !== 'undefined' ? window.innerWidth : 0}px — 768px 미만(휴대폰)에서 서명 창이 열립니다.
          </div>
        </div>
      )}
    </Modal>
  )
}

/* ───────── 서명 이미지 표시 ───────── */
export function SigImage({
  dataUrl,
  label = '서명',
  height = 46,
  className,
}: {
  dataUrl?: string
  label?: string
  height?: number
  className?: string
}) {
  if (!dataUrl) {
    return (
      <span className={cn('inline-flex h-[46px] min-w-[120px] items-center justify-center rounded-lg border border-dashed border-ink-200 px-2 text-[12px] text-ink-500', className)}>
        {label} 미등록
      </span>
    )
  }
  return (
    <img
      src={dataUrl}
      alt={label}
      style={{ height }}
      className={cn('max-w-[220px] rounded-md border border-ink-100 bg-white object-contain px-1', className)}
    />
  )
}

/* ───────── 보호자 서명 요청 버튼 + 현황/증빙 ───────── */
export function GuardianSignButton({
  rid,
  docType,
  docTitle,
  snapshot,
  size = 'sm',
  className,
  slot,
}: {
  rid: string
  docType: SignDocType
  docTitle: string
  /** 요청 시점의 원본 서식 요약 — 증빙에 함께 보관한다 */
  snapshot: string
  size?: 'xs' | 'sm' | 'md'
  className?: string
  /** 같은 docType 안에서 서류별로 서명을 나누는 저장 슬롯(없으면 docType) */
  slot?: string
}) {
  const sigSlot = slot ?? docType
  const { state, update, setFlash, screen } = useStore()
  const resident = state.residents.find((r) => r.id === rid)
  const list = state.signRequests
    .filter((r) => r.rid === rid && r.docType === docType && (slot ? (r.slot ?? docType) === slot : true))
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
  const latest = list[0]
  const signed = state.signatures[`guardian:${rid}:${sigSlot}`]
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    name: resident?.guardian.name ?? '',
    relation: resident?.guardian.relation ?? '',
    phone: resident?.guardian.phone ?? '',
    channel: '알림톡',
  })

  const create = () => {
    const now = new Date()
    const code = makeCode()
    const req: SignRequest = {
      id: `sr${Date.now()}`,
      code,
      rid,
      docType,
      slot,
      docTitle,
      guardianId: form.name,
      guardianName: form.name,
      relation: form.relation,
      phone: form.phone,
      status: 'sent',
      channel: form.channel,
      sentAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 7 * 86400000).toISOString(),
      snapshot,
      log: [{ at: now.toISOString(), action: `요청 발송(${form.channel})`, by: '관리자', device: deviceSummary() }],
    }
    update((d) => {
      d.signRequests.unshift(req)
    })
    setFlash(`보호자 서명 요청을 만들었습니다. 코드 ${code}`)
  }

  const cancel = async (r: SignRequest) => {
    if (!await askConfirm('이 서명 요청을 취소할까요?')) return
    update((d) => {
      const it = d.signRequests.find((x) => x.id === r.id)
      if (it && it.status === 'sent') {
        it.status = 'canceled'
        it.log.push({ at: new Date().toISOString(), action: '요청 취소', by: '관리자', device: deviceSummary() })
      }
    })
    setFlash('서명 요청을 취소했습니다.')
  }

  /** 보호자 전자서명 취소 — 관리자 또는 이 서류를 다루는(서명 권한 있는) 직원 */
  const cancelSigned = async () => {
    const me = state.staff.find((s) => s.id === state.session?.userId)
    if (!canCancelGuardianSign(state, me, screen)) {
      setFlash('보호자 서명 취소는 대표(원장)·시설장 또는 이 서류의 서명 권한이 있는 직원만 할 수 있습니다.')
      return
    }
    if (
      !await askConfirm(
        `보호자 ${signed?.signerName ?? ''} 님의 전자서명을 취소할까요?\n서류의 서명란·인쇄물·10-12 증빙에서 함께 빠지고, 같은 링크로 다시 서명을 받을 수 있습니다.`,
      )
    )
      return
    update((d) => {
      removeGuardianSign(d, rid, sigSlot, me?.name ?? '관리자', deviceSummary())
    })
    setFlash(`${docTitle} — 보호자 전자서명을 취소했습니다. 서명 대기로 되돌렸으니 같은 링크로 다시 받을 수 있습니다.`)
  }

  const resend = (r: SignRequest) => {
    update((d) => {
      const it = d.signRequests.find((x) => x.id === r.id)
      if (it) it.log.push({ at: new Date().toISOString(), action: '재발송', by: '관리자', device: deviceSummary() })
    })
    setFlash('같은 링크·코드로 다시 발송했습니다.')
  }

  const copyLink = async (code: string) => {
    try {
      await navigator.clipboard.writeText(signLink(code))
      setFlash('보호자 서명 링크를 복사했습니다.')
    } catch {
      setFlash(`보호자 서명 링크: ${signLink(code)}`)
    }
  }

  const badge = signed ? (
    <Badge tone="brand">서명 완료</Badge>
  ) : latest?.status === 'sent' ? (
    <Badge tone="warn">서명 대기</Badge>
  ) : (
    <Badge tone="gray">요청 전</Badge>
  )

  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {badge}
      <Btn size={size} onClick={() => setOpen(true)}>
        <Icon.doc className="h-3.5 w-3.5" />
        {signed ? '보호자 서명·증빙' : latest?.status === 'sent' ? '서명 요청 관리' : '보호자 서명 요청'}
      </Btn>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title={`보호자 서명 — ${docTitle}`}
        sub={`${resident?.name ?? ''} · ${docTitle}`}
        footer={<Btn onClick={() => setOpen(false)}>닫기</Btn>}
      >
        <div className="space-y-3">
          {!latest ? (
            <>
              {signed ? (
                <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3">
                  <div className="mb-1.5 flex items-center gap-2">
                    <Badge tone="brand">서명 완료</Badge>
                    <span className="text-[13px] text-ink-800">
                      {signed.signerName}({signed.relation}) · {signed.signedAt.replace('T', ' ').slice(0, 16)}
                    </span>
                    {canCancelGuardianSign(state, state.staff.find((s) => s.id === state.session?.userId), screen) ? (
                      <span className="ml-auto">
                        <SignCancelButton kind="guardian" label="서명 취소" size="compact" onCancel={cancelSigned} title="보호자 전자서명을 취소합니다" />
                      </span>
                    ) : null}
                  </div>
                  <SigImage dataUrl={signed.dataUrl} height={54} />
                </div>
              ) : null}
              <div className="rounded-xl bg-ink-50 p-3 text-[13px] leading-relaxed text-ink-800">
                보호자의 휴대폰으로 서명 링크와 6자리 코드를 보냅니다. 보호자가 문서를 확인하고 서명하면 원본 서식의 서명란에
                서명 이미지가 들어가고, 발송·열람·서명 이력이 증빙으로 남습니다.
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Field label="보호자">
                  <Inp value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
                </Field>
                <Field label="관계">
                  <Inp value={form.relation} onChange={(v) => setForm({ ...form, relation: v })} />
                </Field>
                <Field label="휴대폰">
                  <Inp value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} />
                </Field>
                <Field label="발송 방법">
                  <Pick
                    value={form.channel}
                    ariaLabel="발송 방법"
                    size="sm"
                    onPick={(v) => setForm({ ...form, channel: v })}
                    options={['알림톡', '문자', '보호자앱', '링크 복사'].map((c) => ({ value: c, label: c }))}
                  />
                </Field>
              </div>
              <div className="rounded-xl border border-ink-200 p-3">
                <div className="mb-1 text-[12.5px] font-bold text-ink-700">요청할 문서 내용(스냅샷)</div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink-700">{snapshot || '—'}</p>
              </div>
              <Btn variant="primary" onClick={create}>
                <Icon.doc className="h-4 w-4" /> 서명 요청 보내기
              </Btn>
            </>
          ) : latest.status === 'sent' ? (
            <>
              <div className="rounded-xl border border-warn-200 bg-warn-50/60 p-3">
                <div className="text-[13px] font-bold text-warn-800">보호자 서명을 기다리고 있습니다.</div>
                <div className="mt-1 text-[13.5px] text-ink-700">
                  보호자 {latest.guardianName}({latest.relation}) · {latest.phone}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-[12.5px] font-semibold text-ink-700">서명 코드</span>
                  <span className="num rounded-lg bg-white px-2.5 py-1 text-[17px] font-extrabold tracking-[0.2em] text-brand-700">
                    {latest.code}
                  </span>
                  <Btn size="xs" onClick={() => copyLink(latest.code)}>
                    <Icon.copy className="h-3.5 w-3.5" /> 링크 복사
                  </Btn>
                  <Btn size="xs" onClick={() => window.open(signLink(latest.code), '_blank')}>
                    <Icon.chevron className="h-3.5 w-3.5" /> 서명 화면
                  </Btn>
                </div>
              </div>
              <div className="rounded-xl border border-ink-200 p-3 text-[12.5px] leading-relaxed text-ink-800">
                <b>원본 서식 스냅샷</b>
                <p className="mt-1 whitespace-pre-wrap">{latest.snapshot}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn onClick={() => resend(latest)}>
                  <Icon.doc className="h-4 w-4" /> 재발송
                </Btn>
                <Btn variant="danger" onClick={() => cancel(latest)}>
                  요청 취소
                </Btn>
              </div>
            </>
          ) : (
            <>
              {signed ? (
                <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3">
                  <div className="mb-1.5 flex items-center gap-2">
                    <Badge tone="brand">서명 완료</Badge>
                    <span className="text-[13px] text-ink-800">
                      {signed.signerName}({signed.relation}) · {signed.signedAt.replace('T', ' ').slice(0, 16)}
                    </span>
                    {canCancelGuardianSign(state, state.staff.find((s) => s.id === state.session?.userId), screen) ? (
                      <span className="ml-auto">
                        <SignCancelButton kind="guardian" label="서명 취소" size="compact" onCancel={cancelSigned} title="보호자 전자서명을 취소하고 다시 받습니다" />
                      </span>
                    ) : null}
                  </div>
                  <SigImage dataUrl={signed.dataUrl} height={54} />
                </div>
              ) : null}
              {latest ? <EvidenceList req={latest} /> : null}
            </>
          )}
          {list.length > 1 ? (
            <div className="text-[12px] text-ink-600">이 문서의 서명 요청 이력 {list.length}건 — 최근 요청 기준으로 표시합니다.</div>
          ) : null}
        </div>
      </Modal>
    </div>
  )
}

/* ───────── 증빙 상세(요청 1건) ───────── */
export function EvidenceList({ req }: { req: SignRequest }) {
  const rows: [string, string][] = [
    ['문서', req.docTitle],
    ['수급자', req.rid],
    ['서명자', `${req.guardianName} (${req.relation})`],
    ['연락처', req.phone],
    ['발송일시', req.sentAt.replace('T', ' ').slice(0, 19)],
    ['열람일시', req.openedAt ? req.openedAt.replace('T', ' ').slice(0, 19) : '—'],
    ['서명완료', req.signedAt ? req.signedAt.replace('T', ' ').slice(0, 19) : '—'],
    ['기기', req.evidence?.device ?? '—'],
    ['요청코드', req.code],
    ['문서 해시(요약)', req.snapshot.slice(0, 40) + (req.snapshot.length > 40 ? '…' : '')],
  ]
  return (
    <div className="rounded-xl border border-ink-200">
      <div className="border-b border-ink-100 bg-ink-50 px-3 py-2 text-[12.5px] font-bold text-ink-800">전자서명 증빙 백데이터</div>
      <table className="grid-table">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th className="w-[104px] bg-ink-50 text-left text-[12px] font-bold text-ink-700">{k}</th>
              <td className="text-[12.5px] text-ink-700">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-ink-100 px-3 py-2 text-[12px] text-ink-700">
        이력: {req.log.map((l) => `${l.action} ${l.at.replace('T', ' ').slice(0, 16)}`).join(' → ')}
      </div>
    </div>
  )
}
