import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Icon } from '../components/ui'
import { SignaturePad, SigImage, QrSvg, deviceSummary, useMobileSign } from '../components/Signature'
import { SignCancelButton } from '../components/SignCancel'
import { MsdEditor, MsdPaper } from '../components/MsdForm'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { parseMsd, withStaffPrefill, type MsdData } from '../lib/msd'
import { SIGN_TASK_KIND_LABEL, SIGN_TASK_STATE_LABEL, markOpened, revertTarget, signTaskOf, submitTarget } from '../lib/signTask'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 외부인(운영위원·보호자 등) 모바일 서명 화면 — #sign/{요청 id}
 *  · 로그인 없이 열린다. 본인 이름을 고르고 → 문서를 읽고 → (양식이면 작성) → 손서명 → 제출.
 *  · 제출 즉시 요청함(취합 현황)에 반영된다.
 *  · 서명은 휴대폰에서만 가능하다(PC는 QR·링크 안내).
 * ──────────────────────────────────────────────────────────── */

export function SignTaskSignPage({ id }: { id: string }) {
  const { state, update, setFlash } = useStore()
  const task = signTaskOf(state, id)
  const mobile = useMobileSign()
  const [key, setKey] = useState<string>('')
  const [data, setData] = useState<MsdData>(() => parseMsd())
  const [sig, setSig] = useState('')
  const [doneKey, setDoneKey] = useState('')

  const target = task?.targets.find((t) => t.key === key)
  const done = target?.state === 'done' || (!!doneKey && doneKey === key && !target)

  /* 본인을 고르면 열람 이력을 남긴다 */
  useEffect(() => {
    if (!task || !key) return
    const t = task.targets.find((x) => x.key === key)
    if (t?.state === 'sent') update((d) => markOpened(d, task.id, key, deviceSummary()))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const pick = (k: string) => {
    setKey(k)
    setSig('')
    const t = task?.targets.find((x) => x.key === k)
    const base = parseMsd(t?.data)
    setData(withStaffPrefill(base, { name: t?.name ?? '' }, t?.role))
  }

  const submit = () => {
    if (!task || !target) return
    if (!sig) {
      setFlash('서명란에 손가락으로 서명해 주세요.')
      return
    }
    const payload = task.kind === 'write' ? JSON.stringify(data) : undefined
    update((d) => {
      submitTarget(d, task.id, target.key, { signature: sig, device: deviceSummary(), data: payload })
    })
    setDoneKey(target.key)
    setFlash('서명을 제출했습니다 — 요양원 결재함으로 바로 전달되었습니다. 감사합니다.')
  }

  /** 제출한 내 서명 취소 — 다시 작성·서명할 수 있게 되돌린다 */
  const cancelMine = async () => {
    if (!task || !target) return
    if (!await askConfirm('제출하신 서명을 취소할까요?\n취소하면 본인 서명을 지우고, 다시 확인해 서명·제출할 수 있습니다.')) return
    update((d) => revertTarget(d, task.id, target.key, target.name, deviceSummary()))
    setDoneKey('')
    setSig('')
    setFlash('서명을 취소했습니다. 내용을 다시 확인하고 서명해 주세요.')
  }

  const Wrap = ({ children }: { children: React.ReactNode }) => (
    <div className="min-h-[100dvh] bg-ink-50 px-3 py-4">
      <div className="mx-auto w-full max-w-[560px]">{children}</div>
    </div>
  )

  if (!task) {
    return (
      <Wrap>
        <div className="rounded-2xl border border-ink-200 bg-white p-6 text-center">
          <Icon.alert className="mx-auto h-8 w-8 text-warn-500" />
          <h1 className="mt-2 text-[17px] font-bold text-ink-900">서명 요청을 찾을 수 없습니다</h1>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-700">링크가 만료되었거나 잘못된 주소입니다. 기관에 다시 요청해 주세요.</p>
          <p className="num mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[13px] text-ink-700">요청 {id}</p>
        </div>
      </Wrap>
    )
  }

  const finished = task.targets.filter((t) => t.state === 'done')

  return (
    <Wrap>
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-brand-500 text-white">
          <Icon.pen className="h-4 w-4" />
        </span>
        <div>
          <div className="text-[14px] font-bold text-ink-900">{state.orgInfo?.name ?? '아름다운요양원'}</div>
          <div className="text-[11.5px] text-ink-600">열람 및 서명 요청 · {SIGN_TASK_KIND_LABEL[task.kind]}</div>
        </div>
        <Badge tone={task.status === 'approved' ? 'brand' : task.status === 'canceled' ? 'gray' : 'warn'} className="ml-auto">
          {task.status === 'approved' ? '결재 완료' : task.status === 'canceled' ? '요청 취소' : '서명 대기'}
        </Badge>
      </div>

      <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-card">
        <div className="border-b border-ink-100 bg-brand-50/50 px-4 py-3">
          <div className="text-[15px] font-bold text-ink-900">{task.title}</div>
          <div className="mt-0.5 text-[13px] text-ink-700">
            {task.no} · {task.createdBy} 요청 · {fmtKo(task.createdAt.slice(0, 10))} · 요청 코드 {task.code}
          </div>
        </div>

        <div className="space-y-3 p-4">
          <div className="rounded-xl border border-ink-200 bg-ink-50/50 p-3">
            <div className="mb-1 text-[12px] font-bold text-ink-700">문서 내용</div>
            <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-700">{task.body || '—'}</p>
          </div>

          {task.status === 'canceled' ? (
            <div className="rounded-xl border border-danger-200 bg-danger-50 p-3 text-[13.5px] text-danger-700">이 요청은 기관에서 취소되었습니다. 새 요청을 받아 주세요.</div>
          ) : !key ? (
            <div className="space-y-2" data-signtask-picker>
              <div className="text-[13px] font-bold text-ink-700">본인을 선택해 주세요</div>
              {task.targets.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => pick(t.key)}
                  disabled={t.state === 'done'}
                  data-signtask-pick={t.key}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition',
                    t.state === 'done' ? 'border-ink-200 bg-ink-50 text-ink-600' : 'border-ink-200 bg-white hover:border-brand-400 hover:bg-brand-50/40',
                  )}
                >
                  <span className="text-[13.5px] font-bold text-ink-900">{t.name}</span>
                  <span className="text-[12px] text-ink-700">{t.role}</span>
                  <span className="ml-auto text-[11.5px] font-semibold">
                    {t.state === 'done' ? '✓ 제출 완료' : '눌러서 열기'}
                  </span>
                </button>
              ))}
              <div className="text-[11.5px] leading-relaxed text-ink-600">
                본인 이름이 없으면 기관(요양원)으로 연락해 주세요. 요청 코드 <b className="num text-ink-800">{task.code}</b>
              </div>
            </div>
          ) : done ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3">
                <div className="mb-1.5 text-[13px] font-bold text-brand-800">서명이 제출되었습니다. 감사합니다.</div>
                <SigImage dataUrl={target?.signature ?? sig} height={52} />
                <div className="mt-1.5 text-[12px] text-ink-800">{target?.name} · {target?.signedAt?.slice(0, 16).replace('T', ' ')} · {target?.device}</div>
              </div>
              {target?.data ? (
                <div className="overflow-hidden rounded-xl border border-ink-200">
                  <div className="scale-[0.62] origin-top-left" style={{ width: '161%' }}>
                    <MsdPaper value={parseMsd(target.data)} signerName={target.name} signUrl={target.signature} />
                  </div>
                </div>
              ) : null}
              <div className="flex justify-end">
                <SignCancelButton kind="task" label="서명 취소" size="normal" onCancel={cancelMine} title="제출한 서명을 취소하고 다시 서명합니다" />
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/40 px-3 py-2 text-[13px] text-ink-700">
                <Icon.user className="h-4 w-4 text-brand-700" />
                <b>{target?.name}</b> <span className="text-[12px] text-ink-700">{target?.role}</span>
                <button type="button" onClick={() => setKey('')} className="ml-auto text-[12px] font-bold text-ink-700 underline">
                  다른 사람
                </button>
              </div>

              {task.kind === 'write' ? (
                <div data-signtask-form>
                  <MsdEditor value={data} onChange={setData} />
                </div>
              ) : null}

              <div className="rounded-xl border border-ink-200 p-3">
                <div className="mb-1.5 text-[12.5px] font-bold text-ink-800">본인 서명</div>
                {mobile ? (
                  <>
                    <SignaturePad onChange={setSig} height={170} hint="손가락으로 여기에 서명해 주세요." />
                    <span data-signtask-submit className="mt-2 block">
                      <Btn variant="primary" className="w-full py-3" onClick={submit} disabled={!sig}>
                        <Icon.check className="h-4 w-4" /> 서명 제출
                      </Btn>
                    </span>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600">제출 시 서명 이미지와 기기(모바일 터치)·일시가 증빙으로 저장됩니다.</p>
                  </>
                ) : (
                  <div data-sign-mode="desktop" className="rounded-xl border-2 border-warn-200 bg-warn-50/50 p-3 text-center">
                    <div className="text-[13px] font-extrabold text-warn-800">서명은 본인 휴대폰에서만 가능합니다</div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-ink-800">
                      PC에서는 서명할 수 없습니다(대신 찍는 것을 막기 위한 잠금입니다). 휴대폰 카메라로 아래 QR을 찍거나, 링크를 복사해 휴대폰에서 열어 주세요.
                    </p>
                    <div className="mt-2 flex justify-center">
                      <QrSvg text={typeof location !== 'undefined' ? location.href : ''} size={150} className="ring-1 ring-ink-200" />
                    </div>
                    <Btn
                      size="sm"
                      className="mt-2"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(location.href)
                          setFlash('서명 링크를 복사했습니다. 휴대폰 브라우저에 붙여 넣어 주세요.')
                        } catch {
                          setFlash(`서명 링크: ${location.href}`)
                        }
                      }}
                    >
                      <Icon.copy className="h-3.5 w-3.5" /> 링크 복사
                    </Btn>
                  </div>
                )}
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-100 pt-2 text-[11.5px] text-ink-600">
            <span>진행 {finished.length}/{task.targets.length}명 완료</span>
            {finished.map((t) => (
              <span key={t.key} className="rounded bg-brand-50 px-1.5 py-[1px] font-semibold text-brand-700">✓ {t.name}</span>
            ))}
            <span className="w-full">{SIGN_TASK_STATE_LABEL[target?.state ?? 'sent']} · 오늘 {fmtKo(todayISO())}</span>
          </div>
        </div>
      </div>

      <button
        type="button"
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
