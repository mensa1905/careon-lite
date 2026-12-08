import type { ReactNode } from 'react'
import { Btn, Icon } from './ui'

/* ────────────────────────────────────────────────────────────
 * 기록 화면 공통 버튼 — [작성] · [수정] · [저장] 세 개가 기본
 *
 *  · 저장본이 없을 때      →  [작성]
 *  · 저장본이 있을 때      →  [수정]
 *  · 입력(작성·수정) 중    →  [저장] + [취소]
 *
 *  그 밖의 버튼(출력·삭제·이전 기록 불러오기 등)은 extra로 옆에 둔다.
 *  검토/승인/반려·확인하고 마감처럼 뜻이 다른 버튼은 그 화면에서 그대로 쓴다.
 * ──────────────────────────────────────────────────────────── */

export function RecActions({
  editing,
  hasData,
  canWrite = true,
  canEdit = true,
  onWrite,
  onEdit,
  onSave,
  onCancel,
  saveLabel = '저장',
  writeLabel = '작성',
  editLabel = '수정',
  extra,
  lockReason,
  size = 'sm',
}: {
  editing: boolean
  /** 이미 저장된 기록이 있는가 — 있으면 [수정], 없으면 [작성] */
  hasData: boolean
  canWrite?: boolean
  canEdit?: boolean
  onWrite?: () => void
  onEdit?: () => void
  onSave?: () => void
  onCancel?: () => void
  saveLabel?: string
  writeLabel?: string
  editLabel?: string
  extra?: ReactNode
  lockReason?: string
  size?: 'sm' | 'md'
}) {
  const allow = hasData ? canEdit : canWrite
  if (editing) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {extra}
        <Btn size={size} onClick={onCancel}>
          취소
        </Btn>
        <Btn size={size} variant="primary" onClick={onSave}>
          <Icon.save className="h-3.5 w-3.5" /> {saveLabel}
        </Btn>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {extra}
      {hasData ? (
        <Btn
          size={size}
          variant="primary"
          onClick={onEdit}
          disabled={!allow}
          title={!allow ? lockReason ?? '이 기록을 수정할 권한이 없습니다.' : undefined}
        >
          <Icon.pen className="h-3.5 w-3.5" /> {editLabel}
        </Btn>
      ) : (
        <Btn
          size={size}
          variant="primary"
          onClick={onWrite}
          disabled={!allow}
          title={!allow ? lockReason ?? '새 기록을 작성할 권한이 없습니다.' : undefined}
        >
          <Icon.plus className="h-3.5 w-3.5" /> {writeLabel}
        </Btn>
      )}
    </div>
  )
}

/** 조회/입력 상태를 한 눈에 — 툴바 왼쪽에 두는 작은 표시 */
export function ModeBadge({ editing, hasData }: { editing: boolean; hasData: boolean }) {
  return (
    <span
      className={
        editing
          ? 'inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-2 py-1 text-[12.5px] font-bold text-white'
          : hasData
            ? 'inline-flex items-center gap-1.5 rounded-lg bg-ink-100 px-2 py-1 text-[12.5px] font-bold text-ink-800'
            : 'inline-flex items-center gap-1.5 rounded-lg bg-warn-50 px-2 py-1 text-[12.5px] font-bold text-warn-700'
      }
    >
      <Icon.doc className="h-3.5 w-3.5" />
      {editing ? (hasData ? '수정 중' : '작성 중') : hasData ? '저장됨' : '미작성'}
    </span>
  )
}
