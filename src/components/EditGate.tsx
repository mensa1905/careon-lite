import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { Btn, Icon } from './ui'

/* ────────────────────────────────────────────────────────────
 * 현장 입력 양식의 [조회] ↔ [수정] 공통 게이트
 * - 기본은 조회 모드: 저장된 값만 보이고 입력칸은 잠긴다.
 * - [수정](미작성 시 [작성])을 눌러야 체크·선택·입력이 열린다.
 * - [저장]은 그대로 반영, [취소]는 수정에 들어가기 전 저장본으로 되돌린다.
 * ──────────────────────────────────────────────────────────── */

export function useEditGate() {
  const { beginEdit, cancelEdit } = useStore()
  const [editing, setEditing] = useState(false)

  const begin = () => {
    beginEdit()
    setEditing(true)
  }
  const cancel = () => {
    cancelEdit()
    setEditing(false)
  }
  const save = () => setEditing(false)

  return { editing, begin, cancel, save }
}

/** 다른 어르신·직원·날짜로 이동하면 수정 중이던 상태를 버린다 */
export function useResetEditOn(key: string, editing: boolean, cancel: () => void) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (editing) cancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

/* ── 화면에 하나뿐인 문서 툴바의 [수정] 동작을 조회 모드 양식이 그대로 부른다 ──
 * 화면마다 권한 판정·잠금 사유 안내가 툴바 안에 있으므로, 양식을 눌렀을 때도
 * 같은 함수를 부르면 권한이 있을 때는 바로 수정 모드, 없을 때는 같은 사유가 뜬다. */
let docEditRequest: (() => void) | null = null
export function registerDocEdit(fn: (() => void) | null) {
  docEditRequest = fn
}
function requestDocEdit() {
  if (!docEditRequest) return false
  docEditRequest()
  return true
}

/**
 * 조회 모드 양식은 `disabled` fieldset이라 칸을 눌러도 아무 일도 일어나지 않는다
 * (크롬은 비활성 입력칸의 클릭 이벤트를 통째로 삼킨다 — 대상이 <html>로 바뀐다).
 * 그래서 문서 수준에서 클릭을 받아, 그 자리가 조회 모드 양식 안이면
 * 곧바로 수정 모드로 넘긴다. 손가락으로 끌어 스크롤할 때는 click이 생기지 않아
 * 스크롤 중에 잘못 열리지 않는다.
 */
/* ── 표의 '기록판으로 이동' 칸 ──
 * 화면마다 다른 이동 함수를 문서 수준 클릭 처리에서 부를 수 있게 한자리에 둔다.
 * (같은 화면에 FormGate가 둘 이상 있어도 이동만 하고 수정 모드로 들어가지 않는다) */
let jumpRequest: ((key: string) => boolean) | null = null
export function useStampJump(fn: (key: string) => boolean) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    jumpRequest = (k: string) => ref.current(k)
    return () => {
      jumpRequest = null
    }
  }, [])
}

/**
 * 조회 모드 양식은 `disabled` fieldset이라 칸을 눌러도 아무 일도 일어나지 않는다
 * (크롬은 비활성 입력칸의 클릭 이벤트를 통째로 삼킨다 — 대상이 <html>로 바뀐다).
 * 그래서 문서 수준에서 클릭을 받아, 그 자리가 조회 모드 양식 안이면
 * 곧바로 수정 모드로 넘긴다. 손가락으로 끌어 스크롤할 때는 click이 생기지 않아
 * 스크롤 중에 잘못 열리지 않는다.
 */
function useViewTapToEdit(active: boolean, onTap: () => void) {
  /* 콜백이 매번 새로 만들어져도 문서 감시를 다시 걸지 않도록 ref로 받아 둔다 */
  const tapRef = useRef(onTap)
  tapRef.current = onTap
  useEffect(() => {
    if (!active) return
    const gateAt = (x: number, y: number) =>
      Array.from(document.querySelectorAll('fieldset[data-ro="1"]')).some((g) => {
        const r = g.getBoundingClientRect()
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
      })
    const inGate = (e: Event) =>
      (e.composedPath?.() ?? []).some((n) => n instanceof HTMLElement && n.matches?.('fieldset[data-ro="1"]'))
    /* 비활성 입력칸은 click 이벤트가 아예 오지 않는다(pointerdown까지만 온다).
     * 그래서 누른 자리와 떼는 자리가 같은 경우(=끌어서 스크롤이 아닌 탭)만 입력 열기로 본다. */
    let down: { x: number; y: number; t: number } | null = null
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, t: Date.now() }
    }
    /** 조회 모드에서 가로 선택 버튼을 눌렀을 때: 수정 모드로 바꾼 뒤 같은 버튼을 대신 눌러 준다.
     *  (비활성 fieldset 안의 버튼은 click이 오지 않으므로, 수정 모드가 열린 다음 눌러야 값이 찍힌다.)
     *  권한이 없으면 수정 모드가 열리지 않아 버튼이 잠긴 채로 남고, 값은 바뀌지 않는다. */
    const tapPick = (btn: HTMLElement) => {
      const group = btn.closest('[data-pickgrp]')?.getAttribute('data-pickgrp') ?? ''
      const val = btn.getAttribute('data-pickv') ?? ''
      if (!group) return
      let tries = 0
      const press = () => {
        const g = Array.from(document.querySelectorAll<HTMLElement>('[data-pickgrp]')).find(
          (x) => x.getAttribute('data-pickgrp') === group,
        )
        const target = g
          ? Array.from(g.querySelectorAll<HTMLElement>('[data-pickv]')).find((b) => (b.getAttribute('data-pickv') ?? '') === val)
          : undefined
        if (target && !target.matches(':disabled')) {
          target.click()
          return
        }
        if (tries++ < 12) requestAnimationFrame(press)
      }
      requestAnimationFrame(press)
    }
    const onUp = (e: PointerEvent) => {
      const d = down
      down = null
      if (!d) return
      if (Date.now() - d.t > 900) return
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return
      if (!inGate(e) && !gateAt(e.clientX, e.clientY)) return
      /* 기록 서명란(RecordSign)은 조회 모드에서도 그 자리에서 바로 서명한다 —
       * 서명은 기록 수정이 아니므로 수정 모드로 바꾸지 않는다. */
      const signHit = (e.composedPath?.() ?? []).some(
        (n) => n instanceof HTMLElement && !!n.closest?.('[data-rec-sign]'),
      )
      if (signHit) return
      /* 표의 '기록판으로 이동' 칸 — 조회 모드에서도 수정 모드로 들어가지 않고
       * 그 날짜·항목을 위 기록판에서 열어 준다(버튼 클릭은 disabled fieldset이 삼킨다). */
      if (jumpRequest) {
        const hit = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
        const j = hit?.closest?.('[data-jump]') as HTMLElement | null
        if (j?.dataset.jump && jumpRequest(j.dataset.jump)) return
      }
      const pickBtn = (e.composedPath?.() ?? []).find(
        (n) => n instanceof HTMLElement && n.hasAttribute('data-pickv'),
      ) as HTMLElement | undefined
      tapRef.current()
      if (pickBtn) tapPick(pickBtn)
    }
    const cancel = () => { down = null }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('pointerup', onUp, true)
    document.addEventListener('pointercancel', cancel, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('pointerup', onUp, true)
      document.removeEventListener('pointercancel', cancel, true)
    }
  }, [active])
}

/** 조회 모드에서는 안쪽 입력·버튼을 모두 잠근다(값은 그대로 보인다). */
export function FormGate({
  editing,
  children,
  className,
  hint = true,
}: {
  editing: boolean
  children: ReactNode
  className?: string
  /** 조회 모드에 "눌러서 입력" 안내 띠를 붙일지 */
  hint?: boolean
}) {
  const { setFlash } = useStore()
  const tapped = useRef(false)
  useViewTapToEdit(!editing, () => {
    tapped.current = true
    if (!requestDocEdit()) setFlash('조회 모드입니다. 위쪽 [수정]을 누르면 입력할 수 있습니다.')
  })
  /* 실제로 수정 모드가 열렸을 때만 "바뀌었다"고 알린다(권한이 없으면 툴바가 사유를 띄운다) */
  useEffect(() => {
    if (editing && tapped.current) {
      tapped.current = false
      setFlash('수정 모드로 바뀌었습니다. 칸을 눌러 입력하고, 끝나면 [저장]을 누르세요.')
    }
  }, [editing, setFlash])

  return (
    <div className="relative">
      {!editing && hint ? (
        <div className="mb-1 flex items-center gap-1 px-4 pt-2 text-[11.5px] font-semibold text-brand-700">
          <Icon.pen className="h-3 w-3" /> 조회 중 — 칸을 그냥 누르면 바로 입력할 수 있습니다
        </div>
      ) : null}
      <fieldset disabled={!editing} data-ro={editing ? undefined : '1'} className="m-0 min-w-0 border-0 p-0">
        {/* fieldset 안쪽은 익명 상자로 배치되어 grid가 먹지 않는다 — 안에 div를 두어 전달한 레이아웃을 그대로 쓴다 */}
        <div className={className}>{children}</div>
      </fieldset>
    </div>
  )
}

/** 긴 표 화면에서 수정 중 저장/취소를 항상 손 닿는 곳에 둔다 */
export function EditFooterBar({
  editing,
  onSave,
  onCancel,
  summary,
}: {
  editing: boolean
  onSave: () => void
  onCancel: () => void
  summary?: ReactNode
}) {
  if (!editing) return null
  return (
    <div className="sticky bottom-2 z-20 mt-2 flex items-center justify-between gap-3 rounded-lg border border-brand-400 bg-white/95 px-3 py-2 shadow-lift backdrop-blur">
      <span className="text-[13px] font-semibold text-ink-800">
        수정 중{summary ? <> · {summary}</> : null}
      </span>
      <div className="flex gap-1.5">
        <Btn size="sm" onClick={onCancel}>
          취소
        </Btn>
        <Btn variant="primary" size="sm" onClick={onSave}>
          <Icon.save className="h-3.5 w-3.5" /> 저장
        </Btn>
      </div>
    </div>
  )
}
