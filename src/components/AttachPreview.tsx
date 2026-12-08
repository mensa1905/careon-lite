import { useEffect, useState } from 'react'
import type { EvalFile } from '../lib/types'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import { HWP_NOTICE, cachedPreview, extOf, previewOf, type PreviewBlock } from '../lib/attachPreview'
import { downloadAttach } from '../lib/fileStore'

/* ────────────────────────────────────────────────────────────
 * 첨부 미리보기 — [결과 보기] 안에서 계획·결과·보고서 파일을 그대로 보여 준다
 *  · PDF: 모든 쪽을 세로로, 원본 비율 그대로(이미지로 그려 인쇄에서도 잘리지 않는다)
 *  · 이미지: 전체 폭
 *  · 한글: 1쪽 썸네일 + 텍스트 요약, 그 위에 "PDF로 저장해 올려 주세요" 안내
 * ──────────────────────────────────────────────────────────── */

export function usePreview(file: EvalFile): PreviewBlock | undefined {
  const [block, setBlock] = useState<PreviewBlock | undefined>(() => cachedPreview(file))
  useEffect(() => {
    let alive = true
    const hit = cachedPreview(file)
    if (hit) {
      setBlock(hit)
      return
    }
    setBlock(undefined)
    void previewOf(file).then((b) => {
      if (alive) setBlock(b)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.ref, file.name, file.date])
  return block
}

export function fileKindLabel(f: EvalFile): string {
  const ext = extOf(f.name)
  if (ext) return ext.slice(0, 4).toUpperCase()
  if (f.type?.startsWith('image/')) return 'IMG'
  return '파일'
}

export function fileSizeLabel(n?: number): string {
  const v = n ?? 0
  if (v >= 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)}MB`
  if (v >= 1024) return `${Math.round(v / 1024)}KB`
  return `${v}B`
}

/** 파일 한 건 — 머리(형식·이름·내려받기) + 미리보기 상자 */
export function AttachPaper({
  file,
  block,
  tone = 'ink',
  print = false,
}: {
  file: EvalFile
  block?: PreviewBlock
  tone?: 'emerald' | 'blue' | 'amber' | 'ink'
  print?: boolean
}) {
  const badge =
    tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : tone === 'blue'
        ? 'bg-blue-50 text-blue-700 ring-blue-200'
        : tone === 'amber'
          ? 'bg-amber-50 text-amber-800 ring-amber-200'
          : 'bg-ink-100 text-ink-800 ring-ink-200'

  return (
    <figure className={cn('m-0 overflow-hidden rounded-xl border border-ink-200 bg-white', print && 'rounded-none border-neutral-400')} data-attach-paper={file.name}>
      <figcaption className={cn('flex items-center gap-1.5 border-b border-ink-100 bg-ink-50/70 px-2.5 py-1.5', print && 'bg-neutral-100')}>
        <span className={cn('num grid h-5 min-w-[34px] shrink-0 place-items-center rounded px-1 text-[10px] font-extrabold ring-1', badge)}>{fileKindLabel(file)}</span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold text-ink-800" title={file.name}>
          {file.name}
        </span>
        <span className="num shrink-0 text-[10.5px] font-semibold text-ink-600">{fileSizeLabel(file.size)}</span>
        {!print && file.ref ? (
          <button
            type="button"
            onClick={() => void downloadAttach({ name: file.name, type: file.type ?? '', size: file.size ?? 0, dataUrl: file.ref ?? '', at: file.date })}
            title="원본 내려받기"
            className="no-print inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-[1px] text-[10.5px] font-bold text-ink-700 hover:bg-ink-100 hover:text-ink-800"
          >
            <Icon.download className="h-3 w-3" /> 내려받기
          </button>
        ) : null}
      </figcaption>
      <PreviewBody block={block} print={print} />
    </figure>
  )
}

/** 미리보기 본문 — 형식별 */
export function PreviewBody({ block, print = false }: { block?: PreviewBlock; print?: boolean }) {
  if (!block) {
    return (
      <div className="flex items-center justify-center gap-2 bg-ink-50/60 py-10 text-[12.5px] font-semibold text-ink-600">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-ink-300 border-t-brand-600" />
        미리보기를 만드는 중…
      </div>
    )
  }

  if (block.kind === 'image') {
    return (
      <div className={cn('bg-neutral-200/60 p-2', print && 'bg-white p-0')}>
        <img src={block.src} alt="" className="mx-auto block h-auto w-full max-w-full object-contain" />
      </div>
    )
  }

  if (block.kind === 'pdf') {
    return (
      <div className={cn('space-y-2 bg-neutral-200/60 p-2', print && 'space-y-0 bg-white p-0')} data-pdf-pages={block.pages.length}>
        {block.pages.map((src, i) => (
          <img
            key={i}
            src={src}
            alt={`${i + 1}쪽`}
            className={cn('block h-auto w-full bg-white shadow-sm', print && 'pdf-print-page break-after-page shadow-none')}
            data-pdf-page={i + 1}
          />
        ))}
        {block.total > block.pages.length ? (
          <div className="rounded bg-white px-2 py-1 text-center text-[11.5px] font-semibold text-ink-700">
            전체 {block.total}쪽 중 {block.pages.length}쪽까지 표시 — 나머지는 [원본 내려받기]로 확인해 주세요
          </div>
        ) : null}
      </div>
    )
  }

  if (block.kind === 'hwpx' || block.kind === 'hwp') {
    return (
      <div className={cn('bg-amber-50/40 p-2', print && 'bg-white p-0')}>
        <div className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold leading-relaxed text-amber-900">
          <Icon.alert className="mt-[1px] h-3 w-3 shrink-0" />
          <span className="break-keep">{HWP_NOTICE}</span>
        </div>
        <div className="mt-2 space-y-2">
          {block.thumb ? (
            <div className="border border-ink-200 bg-white p-1">
              <img src={block.thumb} alt="한글 1쪽 미리보기" className="mx-auto block h-auto w-full object-contain" data-hwp-thumb />
              <div className="mt-0.5 text-center text-[10px] font-semibold text-ink-600">한글에 저장된 1쪽 미리보기 그림</div>
            </div>
          ) : null}
          {block.blocks.length ? (
            <div className="border border-ink-200 bg-white px-3 py-2.5" data-hwp-text>
              <div className="mb-1.5 flex items-center gap-1 border-b border-ink-100 pb-1 text-[10.5px] font-bold text-ink-600">
                <Icon.doc className="h-3 w-3" /> 본문 텍스트 미리보기
              </div>
              <div className="space-y-[3px]">
                {block.blocks.slice(0, print ? 200 : 120).map((b, i) =>
                  b.type === 'p' ? (
                    <p key={i} className="break-keep text-[12px] leading-relaxed text-ink-800">
                      {b.text}
                    </p>
                  ) : (
                    <table key={i} className="my-1 w-full table-fixed border-collapse">
                      <tbody>
                        {b.rows.map((r, ri) => (
                          <tr key={ri}>
                            {r.map((c, ci) => (
                              <td key={ci} className="border border-ink-200 px-1 py-[2px] text-[10.5px] leading-snug text-ink-700">
                                {c}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ),
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    )
  }

  if (block.kind === 'html') {
    return <div className={cn('bg-white p-3 text-[12px] leading-relaxed text-ink-800', print && 'p-0')}>{block.text}</div>
  }

  return (
    <div className="flex flex-col items-center justify-center gap-1 bg-ink-50/60 px-3 py-8 text-center">
      <Icon.doc className="h-6 w-6 text-ink-500" />
      <span className="break-keep text-[12px] font-semibold text-ink-700">{block.reason}</span>
    </div>
  )
}
