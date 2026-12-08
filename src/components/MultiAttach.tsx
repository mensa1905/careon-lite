import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Icon } from './ui'
import { downloadAttach, isIdbRef, openAttach, putAttach, resolveAttach } from '../lib/fileStore'
import type { NurseFile } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 사진·파일 여러 장 첨부 — 앱 공통 규칙
 *  · 한 칸에 1장만 덮어쓰던 것을 목록으로 쌓는다. [+ 추가]로 계속 올리고
 *    항목마다 미리보기·열람·내려받기·삭제할 수 있다(multiple 선택).
 *  · 저장은 attachLists[키] = NurseFile[] (브라우저 저장소).
 *  · 바이너리는 IndexedDB(`careon_files`)에 두고, 상태에는 파일명·크기·등록일·
 *    메모와 `idb:<key>` 참조만 남긴다 — 10년 보관·다중 첨부에도 localStorage
 *    5MB 한계에 걸리지 않게.
 *  · 예전 한 건짜리 저장값(nurseFiles[키] 등)과 예전 data: 문자열은 그대로 읽는다.
 * ──────────────────────────────────────────────────────────── */

/** 이미지면 줄여서, PDF 는 정해진 크기까지 — 첨부 공통 처리 */
export async function readAttachFile(f: File, opts?: { maxPdfBytes?: number }): Promise<NurseFile | null> {
  const okType = /^(application\/pdf|image\/(png|jpe?g|webp))$/.test(f.type)
  if (!okType) return null
  const at = new Date().toISOString().slice(0, 16).replace('T', ' ')
  const maxPdf = opts?.maxPdfBytes ?? 800 * 1024
  if (f.type === 'application/pdf') {
    if (f.size > maxPdf) return null
    const url = await new Promise<string>((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result))
      fr.onerror = rej
      fr.readAsDataURL(f)
    })
    return { name: f.name, type: f.type, size: f.size, dataUrl: url, at }
  }
  const bmp = await createImageBitmap(f)
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height)
  const url = c.toDataURL('image/jpeg', 0.75)
  return { name: f.name, type: 'image/jpeg', size: Math.round((url.length * 3) / 4), dataUrl: url, at }
}

export { openAttach, downloadAttach }

/** 그 키의 첨부 목록 — 새 목록(attachLists) + 예전 단일 저장값(nurseFiles) */
export function attachListOf(state: { attachLists?: Record<string, NurseFile[]>; nurseFiles?: Record<string, NurseFile> }, key: string): NurseFile[] {
  const list = state.attachLists?.[key]
  if (list?.length) return list
  const legacy = state.nurseFiles?.[key]
  return legacy?.dataUrl ? [legacy] : []
}

/* ── 미리보기 — `idb:` 참조는 IndexedDB 에서 읽어 온다(한 번 읽은 것은 기억) ── */
const srcCache = new Map<string, string>()

export function useAttachSrc(f?: NurseFile): string | undefined {
  const ref = f?.dataUrl ?? ''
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
    void resolveAttach(f).then((data) => {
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

/** 첨부 썸네일 — 사진은 실제 그림, PDF 는 문서 아이콘 */
export function AttachThumb({ file, size = 'sm' }: { file: NurseFile; size?: 'sm' | 'lg' }) {
  const src = useAttachSrc(file)
  const box = size === 'lg' ? 'h-[120px] w-full' : 'h-[46px] w-[54px]'
  if (file.type === 'application/pdf') {
    return (
      <span className={`${box} grid place-items-center overflow-hidden rounded-md border border-ink-200 bg-ink-50`}>
        <Icon.doc className={size === 'lg' ? 'h-7 w-7 text-ink-600' : 'h-5 w-5 text-ink-600'} />
      </span>
    )
  }
  return (
    <span className={`${box} grid place-items-center overflow-hidden rounded-md border border-ink-200 bg-ink-50`}>
      {src ? (
        <img src={src} alt={file.name} className={size === 'lg' ? 'h-full w-full object-contain' : 'h-full w-full object-cover'} />
      ) : (
        <Icon.doc className={size === 'lg' ? 'h-7 w-7 text-ink-500' : 'h-5 w-5 text-ink-500'} />
      )}
    </span>
  )
}

/** 저장소 한 줄 안내 — IndexedDB 보관임을 알린다 */
const HINT = '사진 여러 장 · PDF 800KB까지 (계속 추가 — 브라우저 IndexedDB에 보관)'

export function MultiAttach({
  storeKey,
  files,
  onChange,
  editing = true,
  title,
  hint,
  emptyLabel = '사진·파일 올리기',
  compact = false,
}: {
  /** 저장 키 — attachLists[storeKey] */
  storeKey: string
  files: NurseFile[]
  onChange: (next: NurseFile[]) => void
  editing?: boolean
  title?: string
  hint?: string
  emptyLabel?: string
  compact?: boolean
}) {
  const { setFlash } = useStore()
  const ref = useRef<HTMLInputElement | null>(null)
  const [memoAt, setMemoAt] = useState<number | null>(null)
  const add = async (list: FileList | null) => {
    if (!list?.length) return
    const added: NurseFile[] = []
    for (const f of Array.from(list)) {
      const nf = await readAttachFile(f)
      if (nf) added.push(await putAttach(nf))
      else setFlash(`${f.name} — PDF(800KB까지)·JPG·PNG 파일만 올릴 수 있습니다.`)
    }
    if (added.length) {
      onChange([...files, ...added])
      setFlash(`${added.length}장을 추가했습니다. (모두 ${files.length + added.length}장 · 저장소에 보관)`)
    }
  }
  const patch = (i: number, next: Partial<NurseFile>) => {
    onChange(files.map((f, x) => (x === i ? { ...f, ...next } : f)))
  }
  return (
    <div data-attach={storeKey}>
      {title ? (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Icon.doc className="h-4 w-4 text-brand-600" />
          <span className="text-[13.5px] font-bold text-ink-800">{title}</span>
          <Badge tone={files.length ? 'brand' : 'warn'}>{files.length ? `${files.length}장 첨부` : '첨부 없음'}</Badge>
          <input
            ref={ref}
            type="file"
            multiple
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            data-attach-input={storeKey}
            onChange={(e) => {
              void add(e.target.files)
              e.target.value = ''
            }}
          />
          {editing ? (
            <Btn size="sm" className="ml-auto" onClick={() => ref.current?.click()}>
              <Icon.plus className="h-3.5 w-3.5" /> 추가
            </Btn>
          ) : null}
        </div>
      ) : (
        <input
          ref={ref}
          type="file"
          multiple
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="hidden"
          data-attach-input={storeKey}
          onChange={(e) => {
            void add(e.target.files)
            e.target.value = ''
          }}
        />
      )}
      {files.length ? (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.at}-${i}`} className="rounded-lg border border-ink-200 bg-white p-1.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openAttach(f)}
                  title="눌러서 원본 크기로 열기·인쇄"
                  className="shrink-0"
                >
                  <AttachThumb file={f} />
                </button>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[12px] font-bold text-ink-800">{f.name}</span>
                  <span className="block text-[10.5px] text-ink-600">
                    {f.type === 'application/pdf' ? 'PDF' : '사진'} · {Math.max(1, Math.round(f.size / 1024))}KB · {f.at}
                  </span>
                  {f.memo ? <span className="mt-0.5 block truncate text-[10.5px] text-ink-800">메모 · {f.memo}</span> : null}
                </span>
                <button
                  type="button"
                  onClick={() => void openAttach(f)}
                  title="원본 보기·인쇄"
                  aria-label={`${f.name} 열기`}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded text-ink-600 hover:bg-ink-100 hover:text-ink-700"
                >
                  <Icon.print className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void downloadAttach(f)}
                  title="이 첨부 내려받기"
                  aria-label={`${f.name} 내려받기`}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded text-ink-600 hover:bg-ink-100 hover:text-ink-700"
                >
                  <Icon.download className="h-3.5 w-3.5" />
                </button>
                {editing ? (
                  <button
                    type="button"
                    onClick={() => setMemoAt(memoAt === i ? null : i)}
                    title="메모 달기"
                    aria-label={`${f.name} 메모`}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded text-ink-600 hover:bg-ink-100 hover:text-ink-700"
                  >
                    <Icon.pen className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                {editing ? (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(files.filter((_, x) => x !== i))
                      setMemoAt(null)
                      setFlash('첨부를 지웠습니다. (파일은 정리 작업에서 함께 비워집니다)')
                    }}
                    title="이 첨부 삭제"
                    aria-label={`${f.name} 삭제`}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded text-ink-600 hover:bg-danger-50 hover:text-danger-600"
                  >
                    <Icon.close className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              {editing && memoAt === i ? (
                <input
                  value={f.memo ?? ''}
                  onChange={(e) => patch(i, { memo: e.target.value.slice(0, 60) })}
                  onBlur={() => setMemoAt(null)}
                  autoFocus
                  placeholder="메모 — 예) 2026.12.03 발급, 원본 보관"
                  aria-label={`${f.name} 메모 입력`}
                  className="mt-1 h-[26px] w-full rounded-md border border-ink-200 px-1.5 text-[11.5px] focus:border-brand-400 focus:outline-none"
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : !title ? (
        <button
          disabled={!editing}
          onClick={() => ref.current?.click()}
          className="flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-ink-200 bg-ink-50/60 px-3 py-5 text-ink-700 enabled:hover:border-brand-300 enabled:hover:bg-brand-50/40 disabled:opacity-70"
        >
          <Icon.plus className="h-5 w-5" />
          <span className="text-[13px] font-bold">{emptyLabel}</span>
          <span className="text-center text-[11.5px]">{hint ?? HINT}</span>
        </button>
      ) : (
        <button
          disabled={!editing}
          onClick={() => ref.current?.click()}
          className="flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-ink-200 bg-ink-50/60 px-3 py-3 text-ink-700 enabled:hover:border-brand-300 enabled:hover:bg-brand-50/40 disabled:opacity-70"
        >
          <Icon.plus className="h-4 w-4" />
          <span className="text-[12.5px] font-bold">{emptyLabel}</span>
          <span className="text-center text-[11px]">{hint ?? HINT}</span>
        </button>
      )}
      {files.length ? (
        <div className="mt-1.5 flex items-center gap-2">
          {editing ? (
            <Btn size="sm" onClick={() => ref.current?.click()}>
              <Icon.plus className="h-3.5 w-3.5" /> 사진·파일 추가
            </Btn>
          ) : null}
          <span className={compact ? 'text-[10.5px] text-ink-600' : 'text-[11.5px] text-ink-600'}>
            {files.length}장 · 항목을 눌러 크게 보거나, ✎로 메모, ↓로 내려받기, ✕로 지웁니다.
          </span>
        </div>
      ) : null}
    </div>
  )
}
