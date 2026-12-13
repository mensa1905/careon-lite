import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Modal } from './ui'
import { cn } from '../lib/cn'
import {
  bindPdf,
  downloadBytes,
  IS_MINIAPP,
  type BoundPart,
  type OverlaySigner,
  type Place,
} from '../lib/pdfBind'
import { renderPdfStream } from '../lib/attachPreview'
import { todayISO } from '../lib/date'

/* ────────────────────────────────────────────────────────────
 * 단일 PDF 편철 보기
 *
 *  · 여러 서류(계획 공문 · 결과 공문 · 첨부 보고서 PDF …)를 pdf-lib 으로
 *    **한 개의 PDF**로 합쳐 화면에 쭉 이어 보여 준다 — 쪽마다 제목 바가 없다.
 *  · 맨 마지막 장 서명란에 담당자·시설장·대표의 전자서명과 날짜를 PDF 안에 직접 넣는다.
 *  · [새 PDF 올리기]로 평가위원이 가져온(또는 사용자가 새로 올린) PDF도 같은 방식으로
 *    합치고, 서명 위치(오른쪽 아래·왼쪽 아래·가운데)를 골라 넣는다.
 * ──────────────────────────────────────────────────────────── */

const PLACES: { key: Place; label: string }[] = [
  { key: 'br', label: '오른쪽 아래' },
  { key: 'bl', label: '왼쪽 아래' },
  { key: 'bc', label: '가운데 아래' },
]

export function PdfBookModal({
  open,
  onClose,
  title,
  org,
  term,
  filename,
  loadParts,
  signers: initialSigners,
  allowUpload = true,
  printPages,
}: {
  open: boolean
  onClose: () => void
  title: string
  org: string
  term?: string
  filename: string
  loadParts: () => Promise<BoundPart[]>
  signers: OverlaySigner[]
  allowUpload?: boolean
  /** 인쇄 — 평가자 모드는 자체 인쇄층을 쓴다(관리 화면의 인쇄층은 없다) */
  printPages?: (pages: string[]) => void
}) {
  const { printDoc, setFlash } = useStore()
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState('')
  const [pages, setPages] = useState<string[]>([])
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([])
  const [err, setErr] = useState('')
  const [place, setPlace] = useState<Place>('br')
  const [date, setDate] = useState(todayISO().replace(/-/g, '.'))
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [extra, setExtra] = useState<BoundPart[]>([])
  const baseParts = useRef<BoundPart[] | null>(null)
  const viewerRef = useRef<HTMLDivElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const seq = useRef(0)

  /* 열릴 때 한 번 — 원본 서류를 모아 둔다 */
  useEffect(() => {
    if (!open) return
    setPages([])
    setBytes(null)
    setSkipped([])
    setErr('')
    setExtra([])
    setPlace('br')
    setDate(todayISO().replace(/-/g, '.'))
    setPicked(Object.fromEntries(initialSigners.map((s) => [s.label, true])))
    baseParts.current = null
    void run(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const signers = useMemo(
    () => initialSigners.filter((s) => picked[s.label] !== false),
    [initialSigners, picked],
  )

  const run = async (reload: boolean) => {
    const my = ++seq.current
    setBusy(true)
    setErr('')
    setStage('서류를 모으는 중')
    try {
      if (reload || !baseParts.current) baseParts.current = await loadParts()
      if (my !== seq.current) return
      const parts = [...(baseParts.current ?? []), ...extra]
      setStage('한 개의 PDF로 합치는 중')
      const res = await bindPdf(parts, {
        title,
        org,
        signers: initialSigners.filter((s) => picked[s.label] !== false),
        date,
        place,
      })
      if (my !== seq.current) return
      setBytes(res.bytes)
      setSkipped(res.skipped)
      setStage('쪽을 그리는 중')
      setPages([])
      await renderPdfStream(
        res.bytes,
        (src, i, total) => {
          if (my !== seq.current) return
          setPages((prev) => [...prev, src])
          setStage(`쪽을 그리는 중 ${i}/${total}`)
        },
        860,
        400,
      )
    } catch (e) {
      setErr((e as Error)?.message ?? 'PDF를 만들지 못했습니다.')
    } finally {
      if (my === seq.current) {
        setBusy(false)
        setStage('')
      }
    }
  }

  /* 서명 대상·위치·날짜가 바뀌면 다시 합친다(원본은 이미 받아 둔 것 재사용) */
  const rebuild = () => void run(false)

  /* 위치·날짜·서명 대상을 고르면 그 자리에서 다시 합친다 — [다시 합치기]를 누르게 하지 않는다.
   *  · 고른 값을 바로 쓰도록 '지금 것'을 가리키는 ref 로 부른다(늦게 도는 예약이 옛 값을 쓰지 않게) */
  const runRef = useRef(run)
  runRef.current = run
  const timer = useRef<number | undefined>(undefined)
  const schedule = () => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (baseParts.current) void runRef.current(false)
    }, 240)
  }
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current) }, [])

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const add: BoundPart[] = []
    for (const f of Array.from(files)) {
      try {
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          add.push({ name: f.name, kind: 'pdf', bytes: new Uint8Array(await f.arrayBuffer()) })
        } else if (f.type.startsWith('image/')) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const r = new FileReader()
            r.onload = () => resolve(String(r.result))
            r.onerror = () => reject(new Error('read'))
            r.readAsDataURL(f)
          })
          add.push({ name: f.name, kind: 'image', dataUrl })
        } else {
          add.push({ name: f.name, kind: 'skip', reason: 'PDF·사진만 한 권으로 합칠 수 있습니다(한글 파일은 PDF로 저장해 올려 주세요).' })
        }
      } catch {
        add.push({ name: f.name, kind: 'skip', reason: '파일을 읽지 못했습니다.' })
      }
    }
    setExtra((prev) => [...prev, ...add])
    setFlash(`${add.length}건을 편철에 더했습니다.`)
  }

  /* extra 가 바뀌면 자동 재생성 */
  useEffect(() => {
    if (!open) return
    if (!extra.length) return
    void run(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extra])

  const print = () => {
    if (!pages.length) return
    if (IS_MINIAPP) {
      setFlash('미니앱에서는 인쇄 창을 열 수 없습니다 — [PDF 내려받기]로 받아 인쇄해 주세요.')
      return
    }
    if (printPages) {
      printPages(pages)
      return
    }
    printDoc(
      <>
        {pages.map((src, i) => (
          <div key={i} className="print-page bg-white">
            <img src={src} alt="" style={{ display: 'block', width: '100%' }} />
          </div>
        ))}
      </>,
    )
  }

  const partNames = [...(baseParts.current ?? []), ...extra]

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <Icon.doc className="h-4 w-4 text-[#1F3A5F]" />
          {title}
        </span>
      }
      sub={
        <span className="text-[12.5px] text-ink-700">
          문서 한 권으로 합쳤습니다 — {busy ? stage : `모두 ${pages.length}쪽`}
        </span>
      }
      footer={
        <>
          <span className="mr-auto hidden items-center gap-1 text-[12px] text-ink-600 sm:flex">
            <Icon.alert className="h-3.5 w-3.5" />
            첨부 PDF는 원본 그대로, 표지·기록 요약 쪽은 서식 이미지로 들어갑니다.
          </span>
          <Btn onClick={onClose}>닫기</Btn>
          <Btn onClick={print} disabled={!pages.length}>
            <Icon.print className="h-4 w-4" /> 인쇄
          </Btn>
          <Btn
            variant="primary"
            disabled={!bytes}
            onClick={() => {
              if (!bytes) return
              downloadBytes(bytes, filename)
              setFlash('PDF 한 권을 내려받았습니다.')
            }}
          >
            <Icon.download className="h-4 w-4" /> PDF 내려받기
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        {/* 서명 · 위치 */}
        <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] font-bold text-ink-800">마지막 장 서명</span>
            {initialSigners.map((s) => (
              <label
                key={s.label}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px] font-semibold',
                  picked[s.label] !== false ? 'border-brand-300 bg-white text-ink-800' : 'border-ink-200 bg-white/60 text-ink-600',
                )}
              >
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5"
                  checked={picked[s.label] !== false}
                  onChange={(e) => {
                    setPicked((p) => ({ ...p, [s.label]: e.target.checked }))
                    schedule()
                  }}
                  disabled={!s.sig}
                />
                {s.label} {s.name ?? ''}
                {s.sig ? null : <span className="text-[10.5px] font-medium text-ink-500">(등록 서명 없음)</span>}
              </label>
            ))}
            <span className="ml-auto flex items-center gap-1.5">
              <span className="text-[12px] font-semibold text-ink-700">위치</span>
              {PLACES.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setPlace(p.key)
                    schedule()
                  }}
                  className={cn(
                    'rounded-lg border px-2 py-1 text-[12px] font-bold transition',
                    place === p.key ? 'border-[#1F3A5F] bg-[#1F3A5F] text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300',
                  )}
                >
                  {p.label}
                </button>
              ))}
              <input
                value={date}
                onChange={(e) => {
                  setDate(e.target.value)
                  schedule()
                }}
                className="num w-[104px] rounded-lg border border-ink-200 bg-white px-2 py-1 text-[12px]"
                aria-label="서명 날짜"
              />
            </span>
            <Btn variant="soft" onClick={rebuild} disabled={busy}>
              <Icon.reset className="h-3.5 w-3.5" /> 다시 합치기
            </Btn>
            <Btn
              onClick={() => {
                /* 마지막 장의 서명란까지 한 번에 — 이미지의 실제 위치로 계산한다 */
                const box = viewerRef.current
                if (!box) return
                const imgs = box.querySelectorAll('img[data-pdf-page]')
                const last = imgs[imgs.length - 1] as HTMLElement | undefined
                if (!last) return
                box.scrollTo({ top: Math.max(0, last.offsetTop + last.offsetHeight - box.clientHeight + 18), behavior: 'smooth' })
              }}
              disabled={!pages.length}
              title="맨 마지막 장 서명란을 봅니다"
            >
              <Icon.chevronDown className="h-3.5 w-3.5" /> 맨 뒷장 서명
            </Btn>
            {allowUpload ? (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void addFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
                <Btn onClick={() => fileRef.current?.click()} disabled={busy}>
                  <Icon.plus className="h-3.5 w-3.5" /> 새 PDF 올리기
                </Btn>
              </>
            ) : null}
          </div>
          {partNames.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {partNames.map((p, i) => (
                <span
                  key={`${p.name}-${i}`}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md border px-1.5 py-[2px] text-[11px] font-semibold',
                    p.kind === 'skip' ? 'border-danger-200 bg-danger-50 text-danger-700' : 'border-ink-200 bg-white text-ink-700',
                  )}
                >
                  <span className="num text-[10px] text-ink-500">{i + 1}</span>
                  {p.name}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {skipped.length ? (
          <div className="rounded-xl border border-warn-200 bg-warn-50 px-3 py-2 text-[12.5px] text-warn-800">
            <b>합치지 못한 서류 {skipped.length}건</b> — {skipped.map((s) => `${s.name}(${s.reason})`).join(', ')}
          </div>
        ) : null}
        {err ? <div className="rounded-xl border border-danger-200 bg-danger-50 px-3 py-2 text-[12.5px] font-semibold text-danger-700">{err}</div> : null}

        {/* PDF 뷰어 — 쪽마다 이어서, 제목 바 없이 */}
        <div ref={viewerRef} className="max-h-[54vh] overflow-y-auto rounded-xl border border-ink-200 bg-[#e9ecf1] p-3">
          {busy && !pages.length ? (
            <div className="grid h-[280px] place-items-center text-[13px] font-semibold text-ink-700">
              {stage || 'PDF를 만드는 중'}…
            </div>
          ) : pages.length ? (
            <div className="space-y-2.5">
              {pages.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`${i + 1}쪽`}
                  className="mx-auto block w-full max-w-[720px] bg-white shadow-[0_2px_10px_rgba(16,24,40,.18)]"
                  data-pdf-page={i + 1}
                />
              ))}
            </div>
          ) : (
            <div className="grid h-[220px] place-items-center text-[13px] text-ink-600">편철할 서류가 없습니다.</div>
          )}
        </div>
        {busy && pages.length ? (
          <div className="text-[12px] font-semibold text-ink-600">{stage}…</div>
        ) : null}
      </div>
    </Modal>
  )
}
