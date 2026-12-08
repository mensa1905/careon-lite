import { useEffect, useRef, useState } from 'react'
import type { EvalFile } from '../lib/types'
import { putAttach, resolveAttach, isIdbRef } from '../lib/fileStore'
import { readAttachFile } from './MultiAttach'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import { todayISO } from '../lib/date'

/* ────────────────────────────────────────────────────────────
 * 증빙 사진 — 현장 사진이 있어야 인정되는 서식의 전용 칸
 *  · 재난 훈련 일지(929·30), 법정점검 부적합 조치(933), 인권 지킴이·ESG(926·927),
 *    프로그램 운영기록지(86), 교육관리일지(50)처럼 "훈련사진·조치 전후 사진"이
 *    요건인 서식은 글자 칸이 아니라 사진 칸으로 받는다(2026-12-05 사용자 지시).
 *  · 사진은 IndexedDB(`careon_files`)에 두고 목록에는 `idb:` 참조만 남긴다.
 *  · 같은 지표에 서식이 여럿이면 formNo로, 한 서식 안에서 칸이 여럿이면 field로 나눈다.
 * ──────────────────────────────────────────────────────────── */

const srcCache = new Map<string, string>()

/** 사진 1장의 화면 표시용 주소 — `idb:` 참조는 IndexedDB에서 읽어 온다 */
export function usePhotoSrc(file?: EvalFile): string | undefined {
  const ref = file?.ref ?? ''
  const direct = ref && !isIdbRef(ref) ? ref : undefined
  const [src, setSrc] = useState<string | undefined>(direct)
  useEffect(() => {
    if (!ref) {
      setSrc(undefined)
      return
    }
    if (!isIdbRef(ref)) {
      setSrc(ref)
      return
    }
    const hit = srcCache.get(ref)
    if (hit) {
      setSrc(hit)
      return
    }
    let alive = true
    void resolveAttach({ dataUrl: ref, name: file?.name ?? '', type: file?.type ?? '', size: file?.size ?? 0, at: file?.date ?? '' }).then((data) => {
      if (!data) return
      srcCache.set(ref, data)
      if (alive) setSrc(data)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref])
  return src
}

/** 인쇄·미리보기에 넣을 사진을 미리 data URL로 풀어 둔다(인쇄 창이 뜨기 전에 끝나야 한다) */
export async function loadPhotoSrcs(files: EvalFile[]): Promise<{ name: string; src: string; field?: string }[]> {
  const out: { name: string; src: string; field?: string }[] = []
  for (const f of files) {
    if (f.type && !/^image\//.test(f.type)) continue
    const ref = f.ref ?? ''
    let src = ref && !isIdbRef(ref) ? ref : srcCache.get(ref)
    if (!src && ref) {
      src = (await resolveAttach({ dataUrl: ref, name: f.name, type: f.type ?? '', size: f.size ?? 0, at: f.date })) ?? undefined
      if (src) srcCache.set(ref, src)
    }
    if (src) out.push({ name: f.name, src, field: f.field })
  }
  return out
}

/** 고른 사진 파일 → EvalFile(사진 칸). 이미지는 줄여서 IndexedDB에 넣는다 */
export async function toPhotoFiles(list: FileList | null, formNo: number, field?: string): Promise<{ rows: EvalFile[]; skipped: number }> {
  const rows: EvalFile[] = []
  let skipped = 0
  for (const f of Array.from(list ?? []).slice(0, 20)) {
    if (!/^image\//.test(f.type)) {
      skipped++
      continue
    }
    const read = await readAttachFile(f)
    if (!read) {
      skipped++
      continue
    }
    const saved = await putAttach(read)
    rows.push({
      name: saved.name || f.name,
      date: todayISO(),
      size: saved.size ?? f.size,
      type: saved.type ?? 'image/jpeg',
      ref: isIdbRef(saved.dataUrl) ? saved.dataUrl : undefined,
      slot: 'photo',
      field,
      formNo,
    })
  }
  return { rows, skipped }
}

/** 사진 칸 — 썸네일 격자 + [사진 추가] (칸마다 따로 쌓인다) */
export function EvalPhotoField({
  files,
  onAdd,
  onRemove,
  label = '증빙 사진',
  hint,
  compact,
}: {
  files: EvalFile[]
  onAdd: (list: FileList | null) => void
  onRemove?: (file: EvalFile) => void
  label?: string
  hint?: string
  /** 서식 표 안에서 쓸 때 — 머리 줄을 줄인다 */
  compact?: boolean
}) {
  const input = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div data-photo-field={label} className={cn('rounded-xl border border-ink-200 bg-white', compact ? 'p-1.5' : 'p-2')}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Icon.camera className="h-3.5 w-3.5 shrink-0 text-brand-600" />
        <span className="text-[12.5px] font-bold text-ink-800">{label}</span>
        <span className="num rounded bg-ink-100 px-1 text-[11px] font-bold text-ink-700">{files.length}장</span>
        {hint ? <span className="hidden min-w-0 flex-1 truncate text-[11px] text-ink-600 sm:block">{hint}</span> : null}
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          title="휴대폰·PC에서 사진을 고릅니다(여러 장 한 번에)"
          className="ml-auto inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-brand-300 bg-brand-50 px-2 py-[3px] text-[12px] font-bold text-brand-700 transition hover:bg-brand-100 disabled:opacity-60"
        >
          <Icon.plus className="h-3 w-3" /> 사진 {busy ? '올리는 중…' : '추가'}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          data-photo-input={label}
          onChange={(e) => {
            setBusy(true)
            onAdd(e.target.files)
            e.target.value = ''
            window.setTimeout(() => setBusy(false), 400)
          }}
        />
      </div>
      {files.length ? (
        <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {files.map((f, i) => (
            <PhotoCell key={`${f.name}-${f.date}-${i}`} file={f} onRemove={onRemove} />
          ))}
        </div>
      ) : (
        <div className="mt-1.5 rounded-lg border border-dashed border-ink-200 bg-ink-50/50 py-2 text-center text-[11.5px] text-ink-600">
          아직 사진이 없습니다 — [사진 추가]로 여러 장을 한 번에 올릴 수 있어요
        </div>
      )}
    </div>
  )
}

function PhotoCell({ file, onRemove }: { file: EvalFile; onRemove?: (f: EvalFile) => void }) {
  const src = usePhotoSrc(file)
  return (
    <div className="group relative overflow-hidden rounded-lg border border-ink-200 bg-ink-50" data-photo-cell={file.name}>
      <div className="grid h-[66px] place-items-center">
        {src ? (
          <img src={src} alt={file.name} className="h-full w-full object-cover" />
        ) : (
          <Icon.doc className="h-5 w-5 text-ink-500" />
        )}
      </div>
      <div className="truncate bg-white/90 px-1 py-[1px] text-[10px] font-semibold text-ink-800" title={file.name}>
        {file.name}
      </div>
      {onRemove ? (
        <button
          type="button"
          onClick={() => onRemove(file)}
          title="이 사진 빼기"
          aria-label={`${file.name} 빼기`}
          className="absolute right-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-black/55 text-[10px] font-bold text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100"
        >
          ✕
        </button>
      ) : null}
    </div>
  )
}
