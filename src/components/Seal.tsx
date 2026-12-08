import { useStore } from '../lib/store'
import { cn } from '../lib/cn'

export type SealKind = 'org' | 'rep' | 'director'

export const SEAL_LABEL: Record<SealKind, string> = {
  org: '기관 직인',
  rep: '대표자 도장',
  director: '시설장 도장',
}

/** 등록된 직인·도장 이미지. 등록 전이면 아무것도 그리지 않는다. */
export function SealImg({ kind, size = 56, className, title }: { kind: SealKind; size?: number; className?: string; title?: string }) {
  const { state } = useStore()
  const seal = state.seals?.[kind]
  if (!seal) return null
  return (
    <img
      src={seal.dataUrl}
      alt={seal.name || SEAL_LABEL[kind]}
      title={title ?? `${seal.name || SEAL_LABEL[kind]}${seal.updatedAt ? ` · ${seal.updatedAt}` : ''}`}
      style={{ height: size, width: size, objectFit: 'contain' }}
      className={cn('inline-block shrink-0 select-none', className)}
      draggable={false}
    />
  )
}

/** 서명·날인 자리 — 직인을 점선框 안에 겹쳐 보여 준다 */
export function SealSlot({ kind, size = 58, label }: { kind: SealKind; size?: number; label?: string }) {
  const { state } = useStore()
  const seal = state.seals?.[kind]
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={cn(
          'relative grid place-items-center rounded-md border border-dashed',
          seal ? 'border-transparent' : 'border-ink-300 bg-ink-50/60',
        )}
        style={{ width: size + 14, height: size + 14 }}
      >
        {seal ? <SealImg kind={kind} size={size} /> : <span className="text-[11px] text-ink-600">직인 미등록</span>}
      </div>
      <span className="text-[11.5px] font-semibold text-ink-700">{label ?? SEAL_LABEL[kind]}</span>
    </div>
  )
}
