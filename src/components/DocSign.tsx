import { useEffect, useState } from 'react'
import type { AppState, DocSign } from '../lib/types'
import { useStore } from '../lib/store'
import { Btn, Icon, Modal } from './ui'
import { SignModal, deviceSummary, isMobileSign, signDocLink } from './Signature'
import { access, roleLabel, rolesTextOf } from '../lib/permissions'
import { cn } from '../lib/cn'
import { stampKo } from './SignProof'
import { SignCancelButton } from './SignCancel'
import { canCancelDocSign, isSignManager } from '../lib/signCancel'
import { clearSignSlot, clearSignTarget, getSignTarget, setSignSlot } from '../lib/signSlot'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 서류 오른쪽 위 결재란 — [담당자 | 원장/시설장] 2칸
 *  · 아름다운운요양원 종이 서식처럼 왼쪽에 세로 '결재', 오른쪽에 두 칸.
 *  · 2026-12-02 — '한 번 등록하면 다시 그리지 않는다'.
 *    ① 5-1에 내 서명이 이미 등록돼 있으면, [서명하기]를 누르는 순간 로그인한 본인 계정의
 *       등록 서명이 그 칸에 바로 날인된다(PC·모바일 공통, 서명 일시·서명자·기기 기록).
 *    ② 아직 등록한 서명이 없으면 휴대폰에서는 손가락 서명 패드가 열리고, 완료하면 그 서명이
 *       결재란에 들어가면서 동시에 '내 최초 서명'으로 저장된다(다음부터는 ①로 동작).
 *       PC에서는 QR로 휴대폰에서 한 번만 등록하도록 안내한다(마우스 대리 서명 방지).
 *    ③ 등록 서명을 새로 쓰고 싶으면 서명 옆 [다시 쓰기]를 누른다.
 *  · 서명 일시·서명자·직책·기기·문서 요약은 docSigns 백데이터로 남는다(10-12 연동).
 * ──────────────────────────────────────────────────────────── */

export type SignCell = 'staff' | 'head'

export const CELL_LABEL: Record<SignCell, string> = { staff: '담당자', head: '원장/시설장' }

export function docSignKey(docKey: string, scope: string, cell: SignCell) {
  return `${docKey}|${scope}|${cell}`
}

/** 그 문서·범위·칸의 서명 1건 — 예전 저장본(칸 없이 직원별로 남긴 것)도 담당자 칸으로 읽는다 */
export function findDocSign(state: AppState, docKey: string, scope: string, cell: SignCell): DocSign | undefined {
  const direct = state.docSigns?.[docSignKey(docKey, scope, cell)]
  if (direct) return direct
  if (cell !== 'staff') return undefined
  const legacy = Object.values(state.docSigns ?? {}).find(
    (s) => s.docKey === docKey && s.scope === scope && (!s.cell || s.cell === 'staff') && !s.key.endsWith('|head'),
  )
  return legacy
}

export function DocApproval({
  docKey,
  docNo,
  docTitle,
  scope,
  snapshot,
  className,
  position,
  permDocKey,
  registerSlot = true,
}: {
  docKey: string
  docNo: string
  /** 문서 이름 (예: 요양급여제공 기록) */
  docTitle: string
  /** 문서 안의 범위 — 수급자·주간·회차 등 (같은 문서의 다른 범위는 따로 결재) */
  scope: string
  /** 서명 시점 문서 요약 */
  snapshot?: string
  className?: string
  /** 인쇄물에서 결재란이 놓일 자리 */
  position?: 'top' | 'bottom' | 'none'
  /** 권한(열람·서명)을 판단할 화면 키 — 문서 키가 화면과 다를 때(예: 내부결재 3단의 한 장) */
  permDocKey?: string
  /** 인쇄 서식이 쓸 결재란 등록 여부 — 창 안에서만 띄울 때는 false(화면의 결재란을 덮지 않는다) */
  registerSlot?: boolean
}) {
  const { state, update, setFlash, screen } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const ac = access(state, permDocKey ?? docKey)
  const staffSign = findDocSign(state, docKey, scope, 'staff')
  const headSign = findDocSign(state, docKey, scope, 'head')
  const canStaff = ac.canSign
  const isMgr = isSignManager(me)
  const canHead = ac.canSign && isMgr
  /* 5-1에 등록된 내 서명 — 있으면 [서명하기]가 바로 날인한다 */
  const mine = me ? state.signatures?.[`staff:${me.id}`] : undefined
  const hasRegistered = !!mine?.dataUrl
  const [padOpen, setPadOpen] = useState(false)
  const [padCell, setPadCell] = useState<SignCell>('staff')

  /* 인쇄 서식이 같은 결재란을 찍을 수 있게 지금 문서를 알려 둔다 */
  useEffect(() => {
    if (!registerSlot) return
    setSignSlot({ screen, docKey, docNo, docTitle, scope, position })
    return () => clearSignSlot(docKey, scope)
  }, [screen, docKey, docNo, docTitle, scope, position, registerSlot])

  /* PC에서 QR을 찍고 휴대폰으로 들어온 경우 — 그 문서·그 칸의 서명 창을 바로 연다 */
  useEffect(() => {
    const t = getSignTarget()
    if (!t || t.docKey !== docKey || t.scope !== scope) return
    if (!isMobileSign()) return
    const cell: SignCell = t.cell === 'head' ? 'head' : 'staff'
    if (cell === 'staff' ? canStaff : canHead) {
      setPadCell(cell)
      setPadOpen(true)
    }
    clearSignTarget()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, scope])

  /** 5-1에 등록된 본인 서명을 결재란에 바로 날인한다 */
  const stampRegistered = (cell: SignCell) => {
    if (!me || !mine?.dataUrl) return
    const at = new Date().toISOString()
    const key = docSignKey(docKey, scope, cell)
    update((d) => {
      d.docSigns[key] = {
        key,
        docKey,
        docNo,
        docTitle,
        scope,
        cell,
        staffId: me.id,
        name: me.name,
        role: rolesTextOf(me),
        phone: me.phone ?? '',
        dataUrl: mine.dataUrl,
        signedAt: at,
        device: `등록 서명 자동 날인 · ${deviceSummary()}`,
        source: 'registered',
        snapshot,
      }
    })
    setFlash(`${docNo} ${docTitle} — ${CELL_LABEL[cell]} 칸에 ${me.name} 님의 등록 서명을 바로 기입했습니다. (${stampKo(at)} · 5-1 등록 서명)`)
  }

  const doSign = (cell: SignCell, force = false) => {
    if (!me) {
      setFlash('먼저 휴대폰 번호로 로그인해 주세요.')
      return
    }
    const allowed = cell === 'staff' ? canStaff : canHead
    if (!allowed) {
      setFlash(
        cell === 'head'
          ? `${rolesTextOf(me)}은(는) 원장/시설장 칸에 서명할 수 없습니다. 대표(원장) 또는 시설장만 결재합니다.`
          : `${rolesTextOf(me)}은(는) ${docNo} ${docTitle}에 서명할 권한이 없습니다. 5-4 권한 설정에서 대표가 조정합니다.`,
      )
      return
    }
    /* 등록된 서명이 있으면 바로 날인 — 없을 때만 서명 창(모바일 패드·PC QR)을 연다 */
    if (hasRegistered && !force) {
      stampRegistered(cell)
      return
    }
    setPadCell(cell)
    setPadOpen(true)
  }

  const saveSign = (dataUrl: string, meta: { signedAt: string; device: string }) => {
    const key = docSignKey(docKey, scope, padCell)
    const first = !hasRegistered && !!me
    update((d) => {
      d.docSigns[key] = {
        key,
        docKey,
        docNo,
        docTitle,
        scope,
        cell: padCell,
        staffId: me?.id ?? '',
        name: me?.name ?? '',
        role: rolesTextOf(me),
        phone: me?.phone ?? '',
        dataUrl,
        signedAt: meta.signedAt,
        device: meta.device,
        source: 'touch',
        snapshot,
      }
      /* 최초 등록 — 이 서명을 '내 서명'으로 저장해 다음부터는 바로 날인한다 */
      if (first && me) {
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
      }
    })
    setPadOpen(false)
    setFlash(
      first
        ? `${docNo} ${docTitle} — ${CELL_LABEL[padCell]} 칸에 서명하고, 이 서명을 ${me?.name ?? ''} 님의 최초 서명으로 등록했습니다. 다음부터는 [서명하기]를 누르면 바로 날인됩니다.`
        : `${docNo} ${docTitle} — ${CELL_LABEL[padCell]} 칸에 ${me?.name ?? ''} 님의 휴대폰 서명을 기입했습니다. (${stampKo(meta.signedAt)} · 모바일 터치)`,
    )
  }

  const signed = (staffSign ? 1 : 0) + (headSign ? 1 : 0)

  /** 결재란 서명 취소 — 본인 서명은 본인이, 남의 서명은 대표·시설장만 */
  const cancelSign = async (cell: SignCell) => {
    const s = cell === 'staff' ? staffSign : headSign
    if (!s) return
    if (!canCancelDocSign(me, s)) {
      setFlash(`${s.name} 님의 서명은 본인 또는 대표(원장)·시설장만 취소할 수 있습니다.`)
      return
    }
    if (
      !await askConfirm(
        `${s.name} 님의 ${CELL_LABEL[cell]} 서명을 취소할까요?\n취소하면 ${docNo} ${docTitle}의 결재란·인쇄물·10-12 서명 기록에서 함께 빠집니다.`,
      )
    )
      return
    update((d) => {
      delete d.docSigns[s.key]
    })
    setFlash(`${docNo} ${docTitle} — ${CELL_LABEL[cell]} 칸 ${s.name} 님의 서명을 취소했습니다.`)
  }

  return (
    <>
      <div data-doc-approval data-sign-scope={scope} className={cn('w-[222px] max-w-full select-none', className)}>
        <div className="overflow-hidden rounded-[4px] border-[1.5px] border-ink-500 bg-white shadow-[0_1px_3px_rgba(17,24,39,0.08)]">
          <div className="flex">
            {/* 왼쪽 세로 '결재' */}
            <div className="flex w-[32px] shrink-0 items-center justify-center border-r-[1.5px] border-ink-500 bg-ink-100/70">
              <span className="[writing-mode:vertical-rl] py-1.5 text-[11.5px] font-extrabold leading-none tracking-[0.26em] text-ink-700">결재</span>
            </div>
            <div className="grid min-w-0 flex-1 grid-cols-2">
              {(['staff', 'head'] as SignCell[]).map((c, i) => {
                const sign = c === 'staff' ? staffSign : headSign
                const allowed = c === 'staff' ? canStaff : canHead
                return (
                  <div key={c} className={cn('flex flex-col', i === 0 ? 'border-r border-ink-300' : '')}>
                    {/* 칸 이름 */}
                    <div className="border-b border-ink-300 bg-ink-50/80 py-[3.5px] text-center text-[10.5px] font-bold leading-none tracking-[0.01em] text-ink-700">
                      {CELL_LABEL[c]}
                    </div>
                    {/* 서명 자리 */}
                    <div className="flex h-[64px] flex-col items-center justify-center px-1">
                      {sign ? (
                        <div
                          title={`${sign.name} ${roleLabel(sign.role)} · ${stampKo(sign.signedAt)} · ${sign.device}`}
                          className="flex w-full flex-col items-center rounded-[3px] py-0.5"
                        >
                          <img src={sign.dataUrl} alt={`${CELL_LABEL[c]} 서명`} className="h-[30px] w-[78px] object-contain" />
                          <span className="num mt-0.5 max-w-[84px] truncate text-[8.5px] leading-none text-ink-700">
                            {sign.name} {stampKo(sign.signedAt).slice(5, 10)}
                          </span>
                          <span className="mt-[1.5px] flex items-center justify-center gap-[3px]">
                            {allowed ? (
                              <button
                                type="button"
                                data-rewrite={c}
                                onClick={() => doSign(c, true)}
                                className="text-[7.5px] font-semibold leading-none text-ink-600 underline decoration-dotted hover:text-brand-700"
                                title={hasRegistered ? '등록된 서명 대신 이 문서만 새로 서명합니다' : '서명을 다시 그립니다'}
                              >
                                다시 쓰기
                              </button>
                            ) : null}
                            {canCancelDocSign(me, sign) ? (
                              <SignCancelButton
                                size="micro"
                                kind="doc"
                                label="취소"
                                onCancel={() => cancelSign(c)}
                                title={`${sign.name} 님의 ${CELL_LABEL[c]} 서명 취소`}
                              />
                            ) : null}
                          </span>
                        </div>
                      ) : allowed ? (
                        <button
                          type="button"
                          data-sign-now={c}
                          onClick={() => doSign(c)}
                          title={hasRegistered ? `${me?.name ?? ''} 님의 등록 서명으로 바로 날인합니다` : '처음 한 번은 본인 휴대폰에서 서명을 등록합니다'}
                          className="rounded-[3px] border border-brand-400/70 bg-white px-2 py-[3.5px] text-[10.5px] font-bold leading-none text-brand-700 shadow-[0_1px_0_rgba(3,199,90,0.15)] transition hover:bg-brand-50"
                        >
                          서명하기
                        </button>
                      ) : (
                        <span className="text-[10px] leading-none text-ink-500">서명 전</span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="flex items-center justify-between gap-1 border-t border-ink-200 bg-ink-50/50 px-1.5 py-[2.5px]">
            <span className="truncate text-[8px] leading-none text-ink-600">{docNo} · {hasRegistered ? '등록 서명' : '휴대폰 서명'}</span>
            <span className="num shrink-0 text-[8px] font-bold leading-none text-ink-600">{signed}/2</span>
          </div>
        </div>
      </div>

      <SignModal
        open={padOpen}
        onClose={() => setPadOpen(false)}
        title={`${docNo} ${docTitle} — ${CELL_LABEL[padCell]} 칸 서명`}
        sub={`${me?.name ?? ''} ${rolesTextOf(me)} · ${docTitle}(${scope.replace('|', ' · ')})`}
        link={signDocLink(screen, docKey, `${padCell}/${scope}`)}
        signerName={me?.name ?? ''}
        signerRole={rolesTextOf(me)}
        onComplete={saveSign}
      />
    </>
  )
}

/** 화면에 결재란 상자를 띄우지 않고, 인쇄물이 쓸 문서 정보만 등록한다 */
export function useSignSlot(info: {
  screen: string
  docKey: string
  docNo: string
  docTitle: string
  scope: string
  position?: 'top' | 'bottom' | 'none'
}) {
  const { screen, docKey, docNo, docTitle, scope, position } = info
  useEffect(() => {
    setSignSlot({ screen, docKey, docNo, docTitle, scope, position })
    return () => clearSignSlot(docKey, scope)
  }, [screen, docKey, docNo, docTitle, scope, position])
}

/** 문서 안에서 여는 결재·서명 — 웹 화면에 결재란을 붙이지 않고 버튼으로만 연다.
 *  (결재란 자체는 출력·미리보기 결과 문서 안, 서식 원본 위치에 인쇄된다) */
export function DocSignButton({
  docKey,
  docNo,
  docTitle,
  scope,
  position,
}: {
  docKey: string
  docNo: string
  docTitle: string
  scope: string
  position?: 'top' | 'bottom' | 'none'
}) {
  const { state, screen } = useStore()
  const [open, setOpen] = useState(false)
  /* 화면에 상자를 띄우지 않아도, 인쇄물이 이 문서의 결재란을 찾을 수 있게 등록한다 */
  useSignSlot({ screen, docKey, docNo, docTitle, scope, position })
  /* 결재 창을 닫으면 그 안의 결재란이 등록을 지우므로, 닫힌 뒤 다시 등록한다 */
  useEffect(() => {
    if (open) return
    setSignSlot({ screen, docKey, docNo, docTitle, scope, position })
  }, [open, screen, docKey, docNo, docTitle, scope, position])
  const staffSign = findDocSign(state, docKey, scope, 'staff')
  const headSign = findDocSign(state, docKey, scope, 'head')
  const done = (staffSign ? 1 : 0) + (headSign ? 1 : 0)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="결재·서명 — 출력물의 결재란에 그대로 인쇄됩니다"
        className={cn(
          'flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-semibold transition',
          done ? 'border-brand-300 bg-brand-50 text-brand-800 hover:bg-brand-100' : 'border-ink-200 bg-white text-ink-800 hover:bg-ink-50',
        )}
      >
        <Icon.pen className="h-3.5 w-3.5" />
        결재·서명
        <span className={cn('num rounded px-1 text-[11.5px] font-extrabold', done ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-700')}>{done}/2</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title={`${docNo} ${docTitle} 결재`} sub="서명하면 이 문서의 출력·미리보기 결재란에 그대로 들어갑니다.">
        <div className="flex justify-center py-2">
          <DocApproval docKey={docKey} docNo={docNo} docTitle={docTitle} scope={scope} position={position} />
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-ink-700">
          웹 화면에는 결재란을 띄우지 않습니다. 서식 원본(회의록·공문은 상단 우측, 기록지는 하단 작성자·담당자 서명란) 위치에 인쇄됩니다.
        </p>
      </Modal>
    </>
  )
}

/* ───────── 인쇄 서식용 — 같은 결재란을 종이 양식처럼 ───────── */
export function PrintApproval({ staffSign, headSign }: { staffSign?: DocSign; headSign?: DocSign }) {
  return (
    <div className="border border-neutral-800 text-center text-[6.5px] leading-none text-neutral-800">
      <div className="flex">
        <div className="flex w-[12px] items-center justify-center border-r border-neutral-800 bg-neutral-100">
          <span className="[writing-mode:vertical-rl] py-1 text-[7px] font-bold tracking-[0.12em]">결재</span>
        </div>
        <div>
          <div className="flex border-b border-neutral-800 bg-neutral-100">
            <div className="w-[56px] border-r border-neutral-800 py-[2px] font-bold">담당자</div>
            <div className="w-[56px] py-[2px] font-bold">원장/시설장</div>
          </div>
          <div className="flex">
            {[staffSign, headSign].map((s, i) => (
              <div
                key={i}
                className={cn('flex h-[26px] w-[56px] flex-col items-center justify-center', i === 0 ? 'border-r border-neutral-800' : '')}
              >
                {s ? (
                  <>
                    <img src={s.dataUrl} alt="서명" style={{ height: 13 }} />
                    <span className="text-[5.5px] text-neutral-700">
                      {s.name} {stampKo(s.signedAt).slice(0, 10)}
                    </span>
                  </>
                ) : (
                  <span className="text-[5.5px] text-neutral-400">서명</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
