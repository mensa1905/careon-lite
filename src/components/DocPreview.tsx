import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Modal } from './ui'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 문서 미리보기 — 계획·결과 기안문과 확인서를 화면에서 먼저 확인하고
 * [인쇄 · PDF 저장]으로 브라우저 인쇄 창을 연다.
 * ──────────────────────────────────────────────────────────── */

export interface PreviewDoc {
  name: string
  node: ReactNode
  /** 문서 한 줄 설명 */
  hint?: string
}

export function DocPreviewModal({
  open,
  onClose,
  docs,
  title = '문서 미리보기',
  sub,
}: {
  open: boolean
  onClose: () => void
  docs: PreviewDoc[]
  title?: string
  sub?: string
}) {
  const { printDoc, setFlash } = useStore()
  const [idx, setIdx] = useState(0)
  const list = docs.filter((d) => d.node)
  /* 좁은 화면(휴대폰)에서는 종이(794px)를 통째로 줄여 보여 준다 — 옆으로 밀지 않아도 한 장이 다 보이게 */
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    if (!open) return
    const fit = () => {
      const w = wrapRef.current?.clientWidth ?? 0
      if (!w) return
      setZoom(Math.min(1, Math.max(0.3, (w - 26) / 794)))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open, idx, list.length])

  useEffect(() => {
    if (open) setIdx(0)
  }, [open])

  const printAll = () => {
    printDoc(<>{list.map((d, i) => <div key={i}>{d.node}</div>)}</>)
    setFlash('인쇄 창에서 [PDF로 저장]을 고르면 PDF 파일로 받을 수 있습니다.')
  }

  const current = list[Math.min(idx, Math.max(0, list.length - 1))]

  return (
    <Modal
      open={open && list.length > 0}
      onClose={onClose}
      title={title}
      sub={sub ?? `${list.length}개 문서 · 화면 확인 후 인쇄하거나 PDF로 저장합니다.`}
      size="xl"
      footer={
        <>
          <span className="mr-auto hidden text-[12.5px] text-ink-600 sm:block">
            브라우저 인쇄 창에서 대상을 <b className="text-ink-800">PDF로 저장</b>으로 바꾸면 파일로 보관할 수 있습니다.
          </span>
          <Btn onClick={onClose}>닫기</Btn>
          <Btn variant="primary" onClick={printAll}>
            <Icon.print className="h-4 w-4" /> 인쇄 · PDF 저장
          </Btn>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap gap-1.5">
        {list.map((d, i) => (
          <button
            key={d.name + i}
            onClick={() => setIdx(i)}
            className={cn(
              'rounded-lg border px-2.5 py-1.5 text-left text-[13px] font-semibold transition',
              i === idx ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300',
            )}
          >
            <span className="mr-1 rounded bg-white/70 px-1 text-[11px] font-bold text-ink-600 ring-1 ring-ink-200">{i + 1}단</span>
            {d.name}
          </button>
        ))}
      </div>
      {current?.hint ? <div className="mb-2 text-[12.5px] text-ink-600">{current.hint}</div> : null}
      {zoom < 0.75 ? (
        <div className="mb-2 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-700">
          화면이 좌아 종이를 줄여 한 장 전체를 보여 줍니다. 글자를 크게 보려면 두 손가락으로 벌리세요 — 인쇄·PDF는 원래 크기로 나갑니다.
        </div>
      ) : null}
      <div className="doc-preview-wrap" ref={wrapRef}>
        <div key={idx} className="doc-preview-paper" style={zoom < 1 ? { zoom } : undefined}>
          {current?.node}
        </div>
      </div>
    </Modal>
  )
}
