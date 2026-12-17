import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../lib/store'
import { access, hasRole, rolesTextOf } from '../lib/permissions'
import { SignModal, deviceSummary, signDocLink } from './Signature'
import { cn } from '../lib/cn'
import { dutyOf } from '../lib/roster'
import { Badge, Btn, Icon } from './ui'
import { SignCancelButton } from './SignCancel'
import { canCancelDocSign } from '../lib/signCancel'
import type { AppState, DocSign, Staff } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 기록 안의 서명 칸 — 결재란(DocApproval)과 별개로, 날짜·주 단위 기록마다
 * 담당자가 실제로 서명한다.
 *   ① 5-1에 내 서명이 등록돼 있으면 서명란을 누르는 한 번으로 바로 날인
 *   ② 없으면 휴대폰 서명 패드(PC는 QR·링크 안내)
 *   ③ 서명 일시·서명자·직책·기기·문서 요약은 docSigns에 남아 10-12에 함께 보인다
 *   ④ multiple — 한 기록을 둘·셋이 함께 제공했을 때처럼 같은 서명란에
 *      1명 이상(2인·3인…)이 차례로 서명한다. 첫 서명은 기존 키 그대로,
 *      덧붙인 서명은 `…|staff#2`, `#3` 키로 남아 10-12에 모두 보인다.
 *   ⑤ 다른 직원을 골라 대신 서명하는 창은 대표(원장)·시설장에게만 뜬다.
 *      일반 직원(요양보호사·간호조무사·조리원…)은 고르는 단계 없이 자기 서명만
 *      들어가고, 남의 서명은 지울 수 없다.
 *   ⑥ 서명은 몇 명이든 한 줄에 한 명씩 위아래(세로)로 쌓아 보여 준다.
 *  · 저장 키: `${docKey}|${scope}|staff` (+ 공동 서명 `#2` …)
 * ──────────────────────────────────────────────────────────── */

export const recordSignBase = (docKey: string, scope: string, cell: 'staff' | 'head' = 'staff') => `${docKey}|${scope}|${cell}`

const seqOf = (key: string) => {
  const m = /#(\d+)$/.exec(key)
  return m ? Number(m[1]) : 1
}

/** 좁은 표 칸에 저장할 서명을 줄인다 — 같은 서명을 수백 칸에 반복해도
 *  브라우저 저장 공간(약 5MB)이 버티도록 가로 maxW px WebP(품질 0.8)로 다시 그린다.
 *  화면·인쇄에서는 어차피 10~30px로만 찍히므로 보이는 차이는 거의 없다.
 *  (WebP를 못 쓰는 브라우저는 PNG로 떨어진다)
 *  · 2-6 체위변경처럼 한 번에 여러 시간대에 날인하는 화면도 같은 축소본을 쓴다(export). */
export function shrinkDataUrl(url: string, maxW: number): Promise<string> {
  return new Promise((resolve) => {
    if (!url.startsWith('data:image')) return resolve(url)
    try {
      const img = new Image()
      img.onload = () => {
        try {
          if (!img.width || img.width <= maxW) return resolve(url)
          const c = document.createElement('canvas')
          c.width = maxW
          c.height = Math.max(1, Math.round((img.height * maxW) / img.width))
          const ctx = c.getContext('2d')
          if (!ctx) return resolve(url)
          ctx.fillStyle = '#fff'
          ctx.fillRect(0, 0, c.width, c.height)
          ctx.drawImage(img, 0, 0, c.width, c.height)
          const webp = c.toDataURL('image/webp', 0.8)
          resolve(webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png'))
        } catch {
          resolve(url)
        }
      }
      img.onerror = () => resolve(url)
      img.src = url
    } catch {
      resolve(url)
    }
  })
}

/** 한 기록 서명란의 모든 서명 — 첫 서명(기존 키·예전 저장본) + 덧붙인 공동 서명 */
export function recordSigners(state: AppState, docKey: string, scope: string, cell: 'staff' | 'head' = 'staff'): DocSign[] {
  const base = recordSignBase(docKey, scope, cell)
  const out: DocSign[] = []
  const first = state.docSigns?.[base]
  if (first) out.push(first)
  else if (cell === 'staff') {
    /* 예전 저장본 — 칸 구분 없이 직원별로 남긴 서명을 첫 서명으로 읽는다 */
    const legacy = Object.values(state.docSigns ?? {}).find(
      (s) => s.docKey === docKey && s.scope === scope && (!s.cell || s.cell === 'staff') && !s.key.includes('#') && !s.key.endsWith('|head'),
    )
    if (legacy) out.push(legacy)
  }
  Object.values(state.docSigns ?? {})
    .filter((s) => s.key.startsWith(`${base}#`))
    .sort((a, b) => seqOf(a.key) - seqOf(b.key))
    .forEach((s) => out.push(s))
  return out
}

/** 인쇄 서식용 — 서명된 제공자들의 서명을 한 줄에 한 명씩 위아래로 찍는다 */
export function SignerMarks({
  signers,
  height = 16,
  showName = true,
  className,
}: {
  signers: DocSign[]
  height?: number
  showName?: boolean
  className?: string
}) {
  if (!signers.length) return <span className="text-[7px] text-neutral-400">(서명)</span>
  /* 세로로 쌓아 가로가 넉넉해졌으니 서명·이름을 한 단계 키운다(인쇄 가독성) */
  const h = Math.max(11, Math.round(height * 1.2))
  return (
    <span className={cn('inline-flex flex-col items-center justify-center gap-y-[1px] align-middle', className)}>
      {signers.map((s) => (
        <span key={s.key} className="inline-flex flex-col items-center leading-none">
          <img
            src={s.dataUrl}
            alt={`${s.name} 서명`}
            style={{ height: h, maxWidth: `min(${Math.round(h * 3.6)}px, 100%)` }}
            className="w-auto max-w-full object-contain"
          />
          {showName ? (
            <span className="text-[6.5px] leading-tight text-neutral-600">
              {s.name}
              {signers.length > 1 ? ` ${seqOf(s.key)}` : ''}
            </span>
          ) : null}
        </span>
      ))}
    </span>
  )
}

export function RecordSign({
  screen,
  docKey,
  docNo,
  docTitle,
  scope,
  snapshot,
  compact = false,
  micro = false,
  /** 아주 좁은 표 칸(체위변경기록 시간 칸 등) — 서명 이미지와 작은 [취소]만,
   *  이름·날짜는 적지 않는다(서명 칸이지 '누가 했는지' 적는 칸이 아니다). */
  narrow = false,
  className,
  multiple = false,
  label,
  date,
  rolesOnly,
  rolesOnlyLabel,
  shrink,
  onSigned,
}: {
  /** 권한 판단에 쓰는 화면 키 (예: care, nurse) */
  screen: string
  docKey: string
  docNo: string
  docTitle: string
  /** 기록 하나의 범위 — 예: `어1|2026-12-02` */
  scope: string
  /** 서명 시점 문서 요약 */
  snapshot?: string
  /** 표 안에 들어가는 작은 크기 */
  compact?: boolean
  /** 좁은 표 칸용 — 서명 이미지만 작게, 추가는 [＋] 동그라미 */
  micro?: boolean
  narrow?: boolean
  className?: string
  /** 한 기록에 여러 제공자가 함께 서명한다 */
  multiple?: boolean
  /** 빈 칸 버튼 글자(기본 '서명하기') */
  label?: string
  /** 이 서명란이 적는 날짜(YYYY-MM-DD) — 5-2 근무일정표에서 그날 근무자가 아니면
   *  일반 직원의 서명 버튼을 숨긴다(대표·시설장은 대신 서명할 수 있어 그대로 둔다). */
  date?: string
  /** 이 칸에 서명할 수 있는 직책 — 예: 건강 및 간호관리 = ['간호조무사','대표','시설장'].
   *  직책이 맞지 않는 직원에게는 [내 서명] 버튼을 띄우지 않고 조용한 라벨만 남긴다. */
  rolesOnly?: string[]
  /** 서명 버튼 자리에 대신 적는 조용한 라벨(예: '간호조무사 서명') */
  rolesOnlyLabel?: string
  /** 이 칸에 저장할 서명 이미지의 최대 가로(px) — 시간·회차 칸처럼 같은 서명을
   *  수백 번 찍는 표에서 저장 공간(약 5MB)을 아끼려 쓴다(기본은 원본 그대로). */
  shrink?: number
  /** 서명이 저장된 뒤 — 3-2처럼 그날 제공자 칸을 함께 채울 때 */
  onSigned?: (sign: DocSign, all: DocSign[]) => void
}) {
  const { state, update, setFlash } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const base = recordSignBase(docKey, scope)
  const signers = recordSigners(state, docKey, scope)
  const mine = me ? state.signatures?.[`staff:${me.id}`] : undefined
  const ac = access(state, screen)
  const [open, setOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const canSign = ac.canSign && !!me
  const signedByMe = !!me && signers.some((s) => s.staffId === me.id)
  /* 대표(원장)·시설장만 다른 직원을 골라 대신 서명할 수 있다.
   * 일반 직원은 고르는 단계 없이 자기 서명만 넣고, 남의 서명은 지우지 못한다. */
  const isManager = !!me && (hasRole(me, '대표') || hasRole(me, '시설장'))
  /* 5-2 근무일정표 연동 — 그날 근무(○●◉◐△)가 아닌 일반 직원에게는 서명 버튼 자체를 띄우지 않는다.
   *  · 이미 찍힌 서명은 그대로 보여 준다(조회).
   *  · 그 달 근무일정표가 아예 짜이지 않았으면(duty === null) 막지 않는다 — 기록을 못 남기는 쪽이 더 큰 문제다. */
  const duty = me && date ? dutyOf(state, me.id, date) : null
  const offDuty = !isManager && duty === false
  /* 직책 제한 — 건강 및 간호관리처럼 정해진 직책만 서명하는 칸.
   *  · 버튼 없는 조회만: 이미 찍힌 서명은 그대로 보이고, 빈 칸에는 '간호조무사 서명'만 조용히 적힌다.
   *  · 대표·시설장이 목록에 들어 있으면 관리자는 그대로 쓸 수 있다. */
  const roleBlocked = !!me && !!rolesOnly?.length && !rolesOnly.some((r) => hasRole(me, r))
  const roleAllowed = (s: Staff) => !rolesOnly?.length || rolesOnly.some((r) => hasRole(s, r))
  const othersSigned = signers.some((s) => s.staffId !== me?.id)
  /* 서명 취소 — 본인이 넣은 서명은 본인이 언제든, 남의 서명은 대표·시설장만(관리자 권한).
   *  화면 서명 권한이 나중에 바뀌어도 본인 서명은 취소할 수 있게 canSign 으로 막지 않는다. */
  const canRemoveSigner = (s: DocSign) => canCancelDocSign(me, s)
  const nextIdx = signers.reduce((n, s) => Math.max(n, seqOf(s.key)), 0) + 1
  const keyFor = () => (multiple && signers.length > 0 ? `${base}#${nextIdx}` : base)

  const put = (
    p: { staffId: string; name: string; role: string; phone: string; dataUrl: string; signedAt: string; device: string; source: 'registered' | 'touch'; addedBy?: string },
  ) => {
    const key = keyFor()
    const seq = seqOf(key)
    const sign: DocSign = {
      key,
      docKey,
      docNo,
      docTitle,
      scope,
      cell: 'staff',
      staffId: p.staffId,
      name: p.name,
      role: p.role,
      phone: p.phone,
      dataUrl: p.dataUrl,
      signedAt: p.signedAt,
      device: p.device,
      source: p.source,
      snapshot,
      seq,
      addedBy: p.addedBy,
    }
    update((d) => {
      d.docSigns[key] = sign
    })
    onSigned?.(sign, [...signers.filter((s) => s.key !== key), sign])
    return sign
  }

  const stamp = () => {
    if (!me || !mine?.dataUrl) return
    const p = {
      staffId: me.id,
      name: me.name,
      role: rolesTextOf(me),
      phone: me.phone ?? '',
      signedAt: new Date().toISOString(),
      device: `등록 서명 자동 날인 · ${deviceSummary()}`,
      source: 'registered' as const,
    }
    if (shrink) void shrinkDataUrl(mine.dataUrl, shrink).then((u) => put({ ...p, dataUrl: u }))
    else put({ ...p, dataUrl: mine.dataUrl })
    setFlash(`${docNo} ${docTitle} — ${me.name} 님의 등록 서명을 바로 날인했습니다.`)
  }

  /** 다른 제공자의 5-1 등록 서명을 이 기록에 날인한다(공동 제공) — 대표·시설장만 */
  const stampOther = (id: string) => {
    if (!isManager) {
      setFlash('다른 직원의 서명은 대표(원장)·시설장만 대신 넣을 수 있습니다.')
      setAddOpen(false)
      return
    }
    const who = state.staff.find((s) => s.id === id)
    const sg = state.signatures?.[`staff:${id}`]
    if (!who || !sg?.dataUrl) return
    const p = {
      staffId: who.id,
      name: who.name,
      role: rolesTextOf(who),
      phone: who.phone ?? '',
      signedAt: new Date().toISOString(),
      device: `등록 서명 자동 날인 · ${deviceSummary()}`,
      source: 'registered' as const,
      addedBy: me?.name,
    }
    if (shrink) void shrinkDataUrl(sg.dataUrl, shrink).then((u) => put({ ...p, dataUrl: u }))
    else put({ ...p, dataUrl: sg.dataUrl })
    setAddOpen(false)
    setFlash(`${docNo} ${docTitle} — ${who.name} 님의 등록 서명을 함께 날인했습니다. (${me?.name ?? ''} 님이 대신 눌렀습니다)`)
  }

  /** 내 등록 서명이 있으면 한 번에 날인, 없으면 본인 서명 패드(휴대폰) */
  const stampOrPad = () => {
    if (roleBlocked) {
      setFlash(`이 칸은 ${rolesOnly?.filter((r) => r !== '대표' && r !== '시설장').join('·') ?? ''}만 서명합니다 — 다른 직책은 넣을 수 없습니다.`)
      return
    }
    if (mine?.dataUrl) stamp()
    else setOpen(true)
  }

  const start = () => {
    if (roleBlocked) {
      setFlash(`이 칸은 ${rolesOnly?.filter((r) => r !== '대표' && r !== '시설장').join('·') ?? ''}만 서명합니다 — 다른 직책은 넣을 수 없습니다.`)
      return
    }
    if (!canSign) {
      setFlash('이 화면의 서명 권한이 없습니다. 5-4 권한 설정에서 대표가 조정합니다.')
      return
    }
    /* 대표·시설장만 누가 서명할지 고르는 창을 연다 — 일반 직원은 바로 본인 서명 */
    if (isManager) {
      setAddOpen(true)
      return
    }
    stampOrPad()
  }

  const complete = (dataUrl: string, meta: { signedAt: string; device: string }) => {
    const first = !mine && !!me
    const p = {
      staffId: me?.id ?? '',
      name: me?.name ?? '',
      role: rolesTextOf(me),
      phone: me?.phone ?? '',
      signedAt: meta.signedAt,
      device: meta.device,
      source: 'touch' as const,
    }
    /* 5-1 등록 서명은 원본 그대로, 좁은 표 칸에 찍히는 기록은 줄인 사본을 남긴다 */
    if (shrink) void shrinkDataUrl(dataUrl, shrink).then((u) => put({ ...p, dataUrl: u }))
    else put({ ...p, dataUrl })
    if (first && me) {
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
    }
    setOpen(false)
    setFlash(
      `${docNo} ${docTitle} — ${me?.name ?? ''} 님의 서명을 기입했습니다. (${first ? '최초 서명 등록 · ' : ''}${meta.device})`,
    )
  }

  const remove = async (s: DocSign) => {
    /* 자기 서명은 본인이, 다른 직원의 서명은 대표·시설장만 지운다 */
    if (!canRemoveSigner(s)) {
      setFlash(`${s.name} 님의 서명은 본인 또는 대표(원장)·시설장만 취소할 수 있습니다.`)
      return
    }
    if (!await askConfirm(`${s.name} 님의 서명을 이 기록에서 취소할까요?\n취소하면 서명란·인쇄물·10-12 서명 증빙에서 함께 빠집니다.`)) return
    update((d) => {
      delete d.docSigns[s.key]
    })
    setFlash(`${docNo} ${docTitle} — ${s.name} 님의 서명을 지웠습니다.`)
  }

  const others = state.staff.filter(
    (s) =>
      !s.locked &&
      s.id !== me?.id &&
      !!state.signatures?.[`staff:${s.id}`]?.dataUrl &&
      !signers.some((x) => x.staffId === s.id) &&
      /* 직책 제한이 있는 칸에서는 그 직책(과 대표·시설장)만 목록에 올린다 */
      roleAllowed(s),
  )
  const padBtn = compact ? 'text-[10.5px]' : 'text-[11.5px]'
  /* 서명은 한 줄에 한 명씩 위아래로 쌓는다(가로 나열하지 않는다).
   * 세로로 쌓이면 가로 폭에 여유가 생기므로 서명 이미지·이름을 한 단계 크게 쓴다. */
  const signH = narrow ? 14 : micro ? 29 : compact ? 36 : 48
  /* 칸이 좁으면 칸 폭 안에서만 줄어든다 — 서명이 잘리지 않게(min(설계폭, 100%)) */
  const signW = narrow ? 46 : micro ? 96 : compact ? 132 : 172
  const signName = micro ? 'text-[8.5px]' : compact ? 'text-[11px]' : 'text-[12px]'
  /* 좁은 칸의 빈 서명 — 초록 버튼 대신 옅은 점선 글자로 둔다(표가 딱지처럼 덮이지 않게) */
  const narrowIdle =
    'cursor-pointer rounded-[3px] border-b border-dotted border-ink-200 bg-transparent px-[2px] py-[1px] text-[7.5px] font-semibold leading-none text-ink-500 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700'

  /** 서명이 있는 칸에서 지금 눌러야 할 동작 (그날 휴무인 일반 직원·직책이 맞지 않는 직원은 아무것도 띄우지 않는다) */
  const action = offDuty || roleBlocked ? null : signers.length ? (
    canSign ? (
      isManager ? (
        multiple ? (
          <span
            role="button"
            tabIndex={0}
            onClick={() => setAddOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setAddOpen(true)
            }}
            data-add-sign
            title="이 기록을 함께 제공한 직원을 골라 서명합니다(2인·3인 공동 제공)"
            className={cn(
              narrow ? narrowIdle : 'cursor-pointer rounded-[5px] border border-dashed border-brand-400/70 bg-white text-center font-bold leading-none text-brand-700 transition hover:bg-brand-50',
              !narrow && (micro ? 'px-1.5 py-[3px] text-[10px]' : cn('px-1.5 py-[3px]', padBtn)),
            )}
          >
            {micro || narrow ? '+' : '+ 서명 추가'}
          </span>
        ) : (
          <span
            role="button"
            tabIndex={0}
            onClick={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setOpen(true)
            }}
            className="cursor-pointer text-[10px] font-semibold leading-none text-ink-600 underline decoration-dotted hover:text-brand-700"
            title="이 서명 칸을 다시 씁니다"
          >
            다시 쓰기
          </span>
        )
      ) : signedByMe ? (
        multiple ? null : (
          <span
            role="button"
            tabIndex={0}
            onClick={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setOpen(true)
            }}
            className="cursor-pointer text-[10px] font-semibold leading-none text-ink-600 underline decoration-dotted hover:text-brand-700"
            title="내 서명을 다시 씁니다"
          >
            다시 쓰기
          </span>
        )
      ) : multiple || !othersSigned ? (
        /* 일반 직원 — 고르는 단계 없이 내 서명을 바로 넣는다 */
        <span
          role="button"
          tabIndex={0}
          data-sign-now
          onClick={stampOrPad}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') stampOrPad()
          }}
          title={mine?.dataUrl ? `${me?.name ?? ''} 님의 등록 서명으로 바로 날인합니다` : '처음 한 번은 본인 휴대폰에서 서명을 등록합니다'}
          className={cn(
            narrow ? narrowIdle : 'cursor-pointer rounded-[5px] border border-brand-400/70 bg-white text-center font-bold leading-none text-brand-700 shadow-[0_1px_0_rgba(3,199,90,0.15)] transition hover:bg-brand-50',
            !narrow && (micro ? 'px-1.5 py-[3px] text-[8.5px]' : compact ? 'px-2 py-[4px] text-[11px]' : 'px-2.5 py-[6px] text-[12px]'),
          )}
        >
          서명
        </span>
      ) : null
    ) : null
  ) : canSign ? (
    <span
      role="button"
      tabIndex={0}
      data-sign-now
      onClick={start}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') start()
      }}
      title={
        isManager
          ? '서명할 사람을 고릅니다 — 본인 또는 다른 직원'
          : mine?.dataUrl
            ? `${me?.name ?? ''} 님의 등록 서명으로 바로 날인합니다`
            : '처음 한 번은 본인 휴대폰에서 서명을 등록합니다'
      }
      className={cn(
        narrow ? narrowIdle : 'cursor-pointer rounded-[5px] border border-brand-400/70 bg-white text-center font-bold leading-none text-brand-700 shadow-[0_1px_0_rgba(3,199,90,0.15)] transition hover:bg-brand-50',
        !narrow && (micro ? 'px-1.5 py-[3px] text-[8.5px]' : compact ? 'px-2 py-[5px] text-[11px]' : 'px-2.5 py-[7px] text-[12px]'),
      )}
    >
      {label ?? '서명하기'}
    </span>
  ) : (
    <span className="text-[10px] text-ink-500">서명 전</span>
  )

  return (
    <>
      <div
        data-rec-sign={base}
        data-signers={signers.length}
        className={cn('flex flex-col items-center justify-center', narrow ? 'relative gap-y-[1px]' : 'gap-y-[3px]', className)}
      >
        {signers.map((s) => (
          <span key={s.key} className={cn('group flex w-full flex-col items-center leading-none', narrow && 'relative')}>
            <img
              src={s.dataUrl}
              alt={`${s.name} 서명`}
              title={`${s.name} ${s.role} · ${s.signedAt.slice(0, 16).replace('T', ' ')} · ${s.addedBy ? `${s.addedBy} 님이 대신 날인` : s.device}`}
              style={{ height: signH, maxWidth: `min(${signW}px, 100%)` }}
              className="w-auto max-w-full object-contain"
            />
            {narrow ? (
              /* 좁은 칸 — 이름·날짜 없이 서명만, 취소는 모서리의 작은 ✕ */
              canRemoveSigner(s) ? (
                <span className="absolute -right-[3px] -top-[5px] leading-none opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                  <SignCancelButton
                    size="micro"
                    kind="sign"
                    onCancel={() => remove(s)}
                    title={`${s.name} 님의 서명 취소${s.staffId === me?.id ? '' : ' (관리자 권한)'}`}
                  />
                </span>
              ) : null
            ) : (
              <span className={cn('mt-[1px] flex max-w-full items-center gap-[3px] leading-none', signName)}>
              <span className="num truncate text-ink-700">
                {s.name}
                {micro ? '' : ` ${s.signedAt.slice(5, 10).replace('-', '.')}`}
                {s.addedBy ? '*' : ''}
              </span>
              {canRemoveSigner(s) ? (
                <SignCancelButton
                  size={micro ? 'micro' : compact ? 'compact' : 'normal'}
                  kind="sign"
                  onCancel={() => remove(s)}
                  title={`${s.name} 님의 서명 취소${s.staffId === me?.id ? '' : ' (관리자 권한)'}`}
                />
              ) : null}
            </span>
            )}
          </span>
        ))}

        {action}
        {/* 직책이 맞지 않아 서명할 수 없는 칸 — 버튼 대신 조용한 라벨만 남긴다(이미 찍힌 서명은 위에 그대로 보인다) */}
        {roleBlocked && rolesOnlyLabel ? (
          <span className="text-[8.5px] leading-none text-ink-500">{rolesOnlyLabel}</span>
        ) : null}
      </div>

      {/* 공동 제공자 서명 — 5-1에 등록된 다른 직원의 서명을 함께 날인하거나, 내 휴대폰으로 서명
          (표 안·조회 모드에서도 바로 열리도록 히스토리를 쓰지 않는 자체 창으로 띄운다) */}
      {addOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-ink-900/35 p-4 backdrop-blur-[2px] sm:p-8"
              onClick={() => setAddOpen(false)}
            >
              <div
                className="my-auto w-full max-w-md rounded-2xl bg-white shadow-lift"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-5 py-4">
                  <div>
                    <h3 className="text-[16px] font-bold text-ink-900">
                      {docNo} {docTitle} — {signers.length ? '제공자 서명 추가' : '서명할 사람 선택'}
                    </h3>
                    <p className="mt-0.5 text-[13.5px] text-ink-700">
                      대표(원장)·시설장만 다른 직원을 골라 대신 서명할 수 있습니다. 이 기록을 둘·셋이 함께 제공했다면 제공자마다
                      서명을 남기고, 서명란에는 한 줄에 한 명씩 위아래로 찍힙니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddOpen(false)}
                    aria-label="닫기"
                    className="rounded-lg p-1.5 text-ink-600 transition hover:bg-ink-50 hover:text-ink-700"
                  >
                    <Icon.close />
                  </button>
                </div>
                <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
        <div className="space-y-2">
          {!signedByMe ? (
            <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-2.5">
              <div className="flex items-center gap-1.5">
                <Badge tone="brand">나</Badge>
                <b className="text-[13px] text-ink-800">{me?.name ?? ''}</b>
                <span className="text-[11.5px] text-ink-600">{rolesTextOf(me)}</span>
              </div>
              {mine?.dataUrl ? (
                <button
                  type="button"
                  onClick={() => {
                    stamp()
                    setAddOpen(false)
                  }}
                  className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-400 bg-white px-2 py-1.5 text-[12.5px] font-bold text-brand-700 hover:bg-brand-50"
                >
                  <Icon.pen className="h-3.5 w-3.5" /> 내 등록 서명으로 서명
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAddOpen(false)
                    setOpen(true)
                  }}
                  className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-400 bg-white px-2 py-1.5 text-[12.5px] font-bold text-brand-700 hover:bg-brand-50"
                >
                  <Icon.pen className="h-3.5 w-3.5" /> 내 휴대폰으로 서명
                </button>
              )}
            </div>
          ) : null}

          <div className="text-[12px] font-bold text-ink-700">함께 제공한 직원의 등록 서명</div>
          {others.length ? (
            <div className="grid gap-1.5">
              {others.map((s) => {
                const sg = state.signatures[`staff:${s.id}`]!
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-add-staff={s.id}
                    onClick={() => stampOther(s.id)}
                    className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-left transition hover:border-brand-300 hover:bg-brand-50/50"
                  >
                    <img src={sg.dataUrl} alt={`${s.name} 서명`} className="h-7 w-auto max-w-[76px] object-contain" />
                    <span className="min-w-0 flex-1">
                      <b className="block text-[13px] text-ink-800">{s.name}</b>
                      <span className="block text-[11px] text-ink-600">{rolesTextOf(s)}</span>
                    </span>
                    <span className="rounded-md bg-brand-50 px-1.5 py-[2px] text-[11px] font-bold text-brand-700">날인</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="rounded-lg bg-ink-50 px-2.5 py-2 text-[12px] leading-relaxed text-ink-700">
              함께 제공한 직원이 아직 5-1에 서명을 등록하지 않았습니다. 그 직원 휴대폰에서 10-12 [직원 서명]에 한 번 등록하면 여기서 바로 날인할 수 있습니다.
            </div>
          )}
          <p className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-ink-600">
            다른 직원의 서명은 그 사람이 등록해 둔 서명을 그대로 날인하며, 누가 대신 눌렀는지(내 이름)가 증빙에 함께 남습니다.
          </p>
        </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3">
                  <Btn onClick={() => setAddOpen(false)}>닫기</Btn>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      <SignModal
        open={open}
        onClose={() => setOpen(false)}
        title={`${docNo} ${docTitle} — 담당자 서명`}
        sub={`${me?.name ?? ''} ${rolesTextOf(me)} · ${snapshot ?? scope}`}
        link={signDocLink(screen, docKey, `staff/${scope}`)}
        signerName={me?.name ?? ''}
        signerRole={rolesTextOf(me)}
        onComplete={complete}
      />
    </>
  )
}
