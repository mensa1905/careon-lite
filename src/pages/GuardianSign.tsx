import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Icon } from '../components/ui'
import { MOBILE_DEVICE, QrSvg, SignaturePad, SigImage, deviceSummary, useMobileSign } from '../components/Signature'
import { SignCancelButton } from '../components/SignCancel'
import { removeGuardianSign } from '../lib/signCancel'
import { PrintPage } from '../components/PrintDocs'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 보호자 서명 화면 — 링크(#sign/코드)로 열리는 모바일 우선 화면
 * 서명·제출하면 원본 서식 서명란에 들어갈 서명 이미지와
 * 발송·열람·서명 증빙(기기·일시·연락처·문서 스냅샷)이 저장된다.
 * ──────────────────────────────────────────────────────────── */

export function GuardianSignPage({ code }: { code: string }) {
  const { state, update, printDoc, setFlash } = useStore()
  const req = useMemo(
    () => state.signRequests.find((r) => r.code === code) ?? state.signRequests.find((r) => r.id === code),
    [state.signRequests, code],
  )
  const resident = req ? state.residents.find((r) => r.id === req.rid) : undefined
  const [agree, setAgree] = useState(false)
  const [sig, setSig] = useState('')
  const [doneLocal, setDoneLocal] = useState(false)
  const mobile = useMobileSign()
  const [copied, setCopied] = useState(false)

  /* 링크를 처음 열면 열람 이력을 남긴다 */
  useEffect(() => {
    if (!req || req.status !== 'sent' || req.openedAt) return
    update((d) => {
      const it = d.signRequests.find((x) => x.id === req.id)
      if (it && !it.openedAt) {
        it.openedAt = new Date().toISOString()
        it.log.push({ at: it.openedAt, action: '보호자 열람', by: it.guardianName, device: deviceSummary() })
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req?.id])

  if (!req) {
    return (
      <Wrap>
        <div className="rounded-2xl border border-ink-200 bg-white p-6 text-center">
          <Icon.alert className="mx-auto h-8 w-8 text-warn-500" />
          <h1 className="mt-2 text-[17px] font-bold text-ink-900">서명 요청을 찾을 수 없습니다</h1>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-700">
            링크가 만료되었거나 잘못된 코드입니다. 기관에 다시 서명 요청을 부탁해 주세요.
          </p>
          <p className="num mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[13px] text-ink-700">코드 {code}</p>
        </div>
      </Wrap>
    )
  }

  const signed = req.status === 'signed' || doneLocal || Boolean(req.signature)

  const submit = () => {
    if (!agree) {
      setFlash('문서 내용을 확인하고 동의에 체크해 주세요.')
      return
    }
    if (!sig) {
      setFlash('서명란에 서명해 주세요.')
      return
    }
    const now = new Date().toISOString()
    const evidence = {
      key: `guardian:${req.rid}:${req.slot ?? req.docType}`,
      kind: 'guardian' as const,
      signerId: req.guardianName,
      signerName: req.guardianName,
      relation: req.relation,
      phone: req.phone,
      dataUrl: sig,
      signedAt: now,
      device: MOBILE_DEVICE(),
      requestId: req.id,
      snapshot: req.snapshot,
    }
    update((d) => {
      const it = d.signRequests.find((x) => x.id === req.id)
      if (it) {
        it.status = 'signed'
        it.signedAt = now
        it.signature = sig
        it.evidence = evidence
        it.log.push({ at: now, action: '보호자 서명 완료', by: it.guardianName, device: evidence.device })
      }
      d.signatures[`guardian:${req.rid}:${req.slot ?? req.docType}`] = evidence
      const r = d.residents.find((x) => x.id === req.rid)
      if (r && req.docType === 'contract') {
        const doc = r.docs.find((x) => x.key === 'std')
        if (doc) doc.state = '제공'
      }
    })
    setDoneLocal(true)
  }

  /** 서명을 잘못 올렸을 때 — 보호자 본인이 서명을 취소하고 다시 서명할 수 있다 */
  const cancelSigned = async () => {
    if (
      !await askConfirm(
        '제출하신 서명을 취소할까요?\n취소하면 이 화면으로 다시 돌아오며, 내용을 확인한 뒤 다시 서명할 수 있습니다.',
      )
    )
      return
    update((d) => {
      removeGuardianSign(d, req.rid, req.slot ?? req.docType, req.guardianName, deviceSummary())
    })
    setDoneLocal(false)
    setAgree(false)
    setSig('')
    setFlash('서명을 취소했습니다. 내용을 다시 확인한 후 서명해 주세요.')
  }

  const printEvidence = () => {    const ev = req.evidence
    printDoc(
      <PrintPage title="전자서명 확인서" sub={`${req.docTitle} · ${resident?.name ?? req.rid}`}>
        <table className="w-full border-collapse text-[10.5px]">
          <tbody>
            {[
              ['문서명', req.docTitle],
              ['수급자', `${resident?.name ?? req.rid} (${resident?.grade ?? ''})`],
              ['서명자', `${req.guardianName} (${req.relation})`],
              ['연락처', req.phone],
              ['요청 발송', req.sentAt.replace('T', ' ').slice(0, 19)],
              ['보호자 열람', req.openedAt ? req.openedAt.replace('T', ' ').slice(0, 19) : '—'],
              ['서명 완료', (req.signedAt ?? '').replace('T', ' ').slice(0, 19)],
              ['서명 기기', ev?.device ?? '—'],
              ['요청 코드', req.code],
            ].map(([k, v]) => (
              <tr key={k}>
                <th className="w-[100px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">{k}</th>
                <td className="border border-neutral-500 px-2 py-1">{v}</td>
              </tr>
            ))}
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">원본 서식 스냅샷</th>
              <td className="whitespace-pre-wrap border border-neutral-500 px-2 py-1 leading-relaxed">{req.snapshot}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">서명</th>
              <td className="border border-neutral-500 px-2 py-1">
                {req.signature ? <img src={req.signature} alt="서명" style={{ height: 56 }} /> : '—'}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-[8.5px] leading-relaxed text-neutral-600">
          본 확인서는 아름다운요양원 전자서명 시제품이 자동 생성한 증빙입니다. 발송·열람·서명 일시와 서명 기기 정보를 함께 보관합니다.
        </p>
      </PrintPage>,
    )
  }

  return (
    <Wrap>
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-brand-500 text-white">
          <Icon.home className="h-4 w-4" />
        </span>
        <div>
          <div className="text-[14px] font-bold text-ink-900">아름다운요양원</div>
          <div className="text-[11.5px] text-ink-600">보호자 전자서명</div>
        </div>
        <Badge tone={signed ? 'brand' : 'warn'} className="ml-auto">
          {signed ? '서명 완료' : req.status === 'canceled' ? '요청 취소됨' : '서명 대기'}
        </Badge>
      </div>

      <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-card">
        <div className="border-b border-ink-100 bg-brand-50/50 px-4 py-3">
          <div className="text-[15px] font-bold text-ink-900">{req.docTitle}</div>
          <div className="mt-0.5 text-[13px] text-ink-700">
            {resident?.name ?? req.rid} 어르신 · 보호자 {req.guardianName}({req.relation}) · {req.phone}
          </div>
        </div>

        <div className="space-y-3 p-4">
          <div className="rounded-xl border border-ink-200 bg-ink-50/50 p-3">
            <div className="mb-1 text-[12px] font-bold text-ink-700">문서 내용</div>
            <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-700">{req.snapshot || '—'}</p>
          </div>

          {req.status === 'canceled' ? (
            <div className="rounded-xl border border-danger-200 bg-danger-50 p-3 text-[13.5px] text-danger-700">
              이 서명 요청은 기관에서 취소되었습니다. 새 요청을 받아 주세요.
            </div>
          ) : signed ? (
            <>
              <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3">
                <div className="mb-1.5 text-[13px] font-bold text-brand-800">서명이 완료되었습니다.</div>
                <SigImage dataUrl={req.signature} height={56} />
                <div className="mt-2 text-[12.5px] text-ink-800">
                  {(req.signedAt ?? '').replace('T', ' ').slice(0, 19)} · {req.evidence?.device ?? ''}
                </div>
              </div>
              <Btn variant="primary" onClick={printEvidence}>
                <Icon.print className="h-4 w-4" /> 서명 확인서 PDF
              </Btn>
              <div className="flex justify-end">
                <SignCancelButton kind="guardian" label="서명 취소" size="normal" onCancel={cancelSigned} title="제출한 서명을 취소하고 다시 서명합니다" />
              </div>
            </>
          ) : (
            <>
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-ink-200 p-3 text-[13px] leading-relaxed text-ink-800">
                <input
                  type="checkbox"
                  checked={agree}
                  onChange={(e) => setAgree(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#03C75A]"
                />
                위 문서의 내용을 확인하였으며, 이에 동의하고 서명합니다.
              </label>
              {mobile ? (
                <>
                  <div>
                    <div className="mb-1 text-[12.5px] font-bold text-ink-700">보호자 서명 — 휴대폰 화면에 손가락으로</div>
                    <SignaturePad onChange={setSig} hint="손가락으로 여기에 서명해 주세요." />
                  </div>
                  <Btn variant="primary" className="w-full py-3" onClick={submit} disabled={!agree || !sig}>
                    <Icon.check className="h-4 w-4" /> 서명 제출
                  </Btn>
                  <p className="text-[11.5px] leading-relaxed text-ink-600">
                    제출 시 서명 이미지와 함께 기기(모바일 터치)·브라우저 정보, 발송·열람·서명 일시가 증빙으로 저장됩니다.
                  </p>
                </>
              ) : (
                <div data-sign-mode="desktop" className="rounded-xl border-2 border-warn-200 bg-warn-50/50 p-3 text-center">
                  <div className="text-[13px] font-extrabold text-warn-800">보호자 서명은 본인 휴대폰에서만 가능합니다</div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-800">
                    PC에서는 서명할 수 없습니다(대신 찍는 것을 막기 위한 잠금입니다). 휴대폰 카메라로 아래 QR을 찍거나, 링크를 복사해 휴대폰에서 열어 주세요.
                  </p>
                  <div className="mt-2 flex justify-center">
                    <QrSvg text={typeof location !== 'undefined' ? location.href : ''} size={156} className="ring-1 ring-ink-200" />
                  </div>
                  <Btn
                    size="sm"
                    className="mt-2"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(location.href)
                        setCopied(true)
                        setFlash('서명 링크를 복사했습니다. 휴대폰 브라우저에 붙여 넣어 주세요.')
                      } catch {
                        setFlash(`서명 링크: ${location.href}`)
                      }
                    }}
                  >
                    <Icon.copy className="h-3.5 w-3.5" /> {copied ? '복사됨' : '링크 복사'}
                  </Btn>
                </div>
              )}
            </>
          )}

          <div className="border-t border-ink-100 pt-2 text-[11.5px] leading-relaxed text-ink-600">
            요청 코드 <b className="num text-ink-800">{req.code}</b> · 발송 {req.sentAt.replace('T', ' ').slice(0, 16)}
            {req.openedAt ? ` · 열람 ${req.openedAt.replace('T', ' ').slice(0, 16)}` : ''}
          </div>
        </div>
      </div>

      <button
        onClick={() => {
          location.hash = ''
          location.reload()
        }}
        className="mt-3 w-full rounded-xl border border-ink-200 bg-white py-2 text-[13px] font-semibold text-ink-700"
      >
        기관 화면으로 돌아가기
      </button>
    </Wrap>
  )
}

function Wrap({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-ink-50 px-3 py-4">
      <div className="mx-auto w-full max-w-[520px]">{children}</div>
    </div>
  )
}
