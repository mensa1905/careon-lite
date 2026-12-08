import { Icon } from './ui'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * [서명 취소] — 서명 이미지·이름 바로 옆에 붙는 작고 분명한 취소 버튼.
 *  · 결재란(DocApproval)·기록지(RecordSign)·서명 관리 목록이 모두 이 버튼을 쓴다.
 *  · 표 칸이 좁아도 서명 이미지·이름을 밀어내지 않도록 한 줄 버튼으로 둔다.
 *  · 실제 확인(confirm)과 저장소 삭제는 부르는 쪽에서 한다.
 * ──────────────────────────────────────────────────────────── */

export type CancelSize = 'normal' | 'compact' | 'micro'

export function SignCancelButton({
  onCancel,
  size = 'normal',
  label,
  title = '이 서명을 취소합니다',
  kind = 'sign',
  className,
}: {
  onCancel: () => void
  size?: CancelSize
  /** 표시 글자 — 없으면 micro 는 '✕', 그 밖은 '취소' */
  label?: string
  title?: string
  /** 자동 검증용 표시 — data-cancel-sign / data-cancel-staff 등 */
  kind?: 'sign' | 'doc' | 'staff' | 'guardian' | 'task' | 'consent'
  className?: string
}) {
  const text = label ?? (size === 'micro' ? '✕' : '취소')
  return (
    <button
      type="button"
      data-cancel-sign={kind}
      aria-label={title}
      title={title}
      onClick={(e) => {
        e.stopPropagation()
        onCancel()
      }}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center gap-[2px] rounded-[4px] border border-ink-200 bg-white font-bold leading-none text-ink-600 shadow-[0_1px_0_rgba(17,24,39,0.04)] transition after:absolute after:-inset-[2px] after:content-[""] hover:border-danger-300 hover:bg-danger-50 hover:text-danger-600 active:scale-[.96]',
        size === 'micro' ? 'h-[16px] min-w-[16px] px-[3px] text-[10px]' : size === 'compact' ? 'h-[17px] px-[4px] text-[10.5px]' : 'h-[20px] px-[6px] text-[11px]',
        className,
      )}
    >
      <Icon.close className={size === 'micro' ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {text === '✕' ? null : <span>{text}</span>}
    </button>
  )
}
