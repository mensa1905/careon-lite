import { PDFDocument } from 'pdf-lib'
import type { BundleDoc, ResidentBundle, Signer } from './auditorBundle'

/* ────────────────────────────────────────────────────────────
 * 단일 PDF 편철 — 프로그램 제목 바 없이 '문서 한 권'으로
 *
 *  · 지표별 서류(계획 공문 + 결과 공문 + 첨부 보고서)나 표본 3명의 편철을
 *    pdf-lib 으로 **하나의 PDF 파일**로 병합한다. 쪽 사이에 프로그램 UI가 없다.
 *  · 맨 마지막 장 서명란 자리에 담당자·시설장·대표의 전자서명 이미지와
 *    날짜를 PDF 내부에 직접 그려 넣는다(오버레이).
 *  · 프로그램이 만든 표지·기록 요약 쪽은 A4 캔버스에 그려 이미지로 넣고,
 *    첨부한 PDF는 원본 벡터 그대로 이어 붙인다(글자 선택·확대 가능).
 * ──────────────────────────────────────────────────────────── */

export const A4 = { w: 595.28, h: 841.89 }

/** 피클 미니앱 안인가 — 미니앱에는 인쇄 창(window.print)이 없다 */
export const IS_MINIAPP = typeof window !== 'undefined' && !!(window as unknown as { __CAREON_MINIAPP__?: boolean }).__CAREON_MINIAPP__

/** 캔버스 A4 — 150dpi (인쇄에서 글자가 또렷한 크기) */
export const A4PX = { w: 1240, h: 1754 }

const FONT = '"Pretendard", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
const INK = '#111318'
const SOFT = '#eef1f5'
const MUTED = '#5c6470'

export type Place = 'br' | 'bl' | 'bc'

export interface OverlaySigner {
  label: string
  name?: string
  role?: string
  sig?: string
  date?: string
}

export interface BoundPart {
  name: string
  kind: 'pdf' | 'image' | 'pages' | 'skip'
  bytes?: Uint8Array
  dataUrl?: string
  pages?: HTMLCanvasElement[]
  reason?: string
}

export interface BindResult {
  bytes: Uint8Array
  /** 병합하지 못한 파일 — 화면에 그대로 알린다 */
  skipped: { name: string; reason: string }[]
  pageCount: number
}

/* ───────── 작은 도구들 ───────── */

export function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export function canvasPng(canvas: HTMLCanvasElement): Uint8Array {
  const dataUrl = canvas.toDataURL('image/png')
  return dataUrlBytes(dataUrl)
}

export function dataUrlBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',')
  const head = dataUrl.slice(0, comma)
  const body = dataUrl.slice(comma + 1)
  if (/;base64/i.test(head)) {
    const bin = atob(body)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  }
  return new TextEncoder().encode(decodeURIComponent(body))
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>()

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  const hit = imageCache.get(src)
  if (hit) return hit
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    try {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = src
    } catch {
      resolve(null)
    }
  })
  imageCache.set(src, p)
  return p
}

/** 이미지(서명 포함)를 캔버스에 그린다 — SVG 서명도 여기서 PNG가 된다 */
export async function rasterize(dataUrl: string): Promise<HTMLCanvasElement | null> {
  const img = await loadImage(dataUrl)
  if (!img || !img.width || !img.height) return null
  const c = canvasOf(img.width, img.height)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(img, 0, 0)
  return c
}

/** 서명 이미지를 종이 위 서명 크기로 그린다 */
async function drawSig(ctx: CanvasRenderingContext2D, dataUrl: string | undefined, x: number, y: number, w: number, h: number) {
  if (!dataUrl) return false
  const img = await loadImage(dataUrl)
  if (!img || !img.width || !img.height) return false
  const ratio = Math.min(w / img.width, h / img.height)
  const dw = img.width * ratio
  const dh = img.height * ratio
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  return true
}

/* ───────── 서명란 오버레이 ───────── */

/** 마지막 장에 얹을 서명란 — 흰 바탕 · 테두리 있는 작은 표(2배 크기로 그려 선명하게) */
export async function signBlockCanvas(
  signers: OverlaySigner[],
  opts: { title?: string; width?: number; dateLabel?: string } = {},
): Promise<HTMLCanvasElement | null> {
  const list = signers.filter((s) => s.name || s.sig)
  if (!list.length) return null
  const scale = 2
  const w = (opts.width ?? 330) * scale
  const headH = 34 * scale
  const rowH = 58 * scale
  const h = headH + rowH * list.length + 6 * scale
  const c = canvasOf(w, h)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.scale(scale, scale)
  const W = w / scale
  const H = h / scale
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = '#2b3038'
  ctx.lineWidth = 1.4
  ctx.strokeRect(0.7, 0.7, W - 1.4, H - 1.4)

  const label = opts.title ?? '서 명 · 확 인'
  ctx.fillStyle = '#eef1f5'
  ctx.fillRect(1.4, 1.4, W - 2.8, 34 - 1.4)
  ctx.fillStyle = INK
  ctx.font = `700 14px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 11, 18)
  if (opts.dateLabel) {
    ctx.font = `500 11px ${FONT}`
    ctx.fillStyle = MUTED
    ctx.fillText(opts.dateLabel, W - 11 - ctx.measureText(opts.dateLabel).width, 18)
  }
  ctx.textBaseline = 'top'

  const colName = 104
  const colDate = 104
  for (let i = 0; i < list.length; i++) {
    const s = list[i]
    const top = 34 + i * 58
    ctx.strokeStyle = '#c3c9d1'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(1, top)
    ctx.lineTo(W - 1, top)
    ctx.stroke()

    ctx.fillStyle = INK
    ctx.font = `700 11px ${FONT}`
    ctx.fillText(s.label, 11, top + 7)
    ctx.font = `600 12px ${FONT}`
    ctx.fillText(s.name ?? '', 11, top + 22)
    if (s.role) {
      ctx.font = `500 9.5px ${FONT}`
      ctx.fillStyle = MUTED
      ctx.fillText(s.role, 11, top + 40)
    }

    const sigX = 11 + colName
    const sigW = W - 22 - colName - colDate
    await drawSig(ctx, s.sig, sigX, top + 6, sigW, 46)

    ctx.strokeStyle = '#c3c9d1'
    ctx.beginPath()
    ctx.moveTo(W - colDate, top)
    ctx.lineTo(W - colDate, top + 58)
    ctx.moveTo(sigX - 6, top + 6)
    ctx.lineTo(sigX - 6, top + 52)
    ctx.stroke()

    ctx.font = `500 9.5px ${FONT}`
    ctx.fillStyle = MUTED
    ctx.textAlign = 'center'
    ctx.fillText(s.date ?? '', W - colDate / 2, top + 26)
    ctx.textAlign = 'left'
  }
  return c
}

/** 마지막 장에 서명란을 얹는다 */
async function overlayLastPage(pdf: PDFDocument, signers: OverlaySigner[], place: Place, dateLabel: string): Promise<boolean> {
  const pages = pdf.getPages()
  const last = pages[pages.length - 1]
  if (!last) return false
  const { width, height } = last.getSize()
  const blockW = Math.min(330, Math.max(230, width * 0.54))
  const block = await signBlockCanvas(signers, { width: blockW, dateLabel })
  if (!block) return false
  const img = await pdf.embedPng(canvasPng(block))
  const bw = blockW
  const bh = (block.height / block.width) * bw
  const margin = 64
  let x = width - margin - bw
  let y = margin
  if (place === 'bl') x = margin
  if (place === 'bc') x = (width - bw) / 2
  if (y + bh > height) y = Math.max(12, height - bh - margin)
  last.drawImage(img, { x, y, width: bw, height: bh })
  return true
}

/* ───────── 병합 ───────── */

export async function bindPdf(
  parts: BoundPart[],
  opts: { title: string; org: string; signers?: OverlaySigner[]; date?: string; place?: Place },
): Promise<BindResult> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${opts.org} ${opts.title}`)
  pdf.setProducer(opts.org)
  pdf.setCreator(opts.org)
  const skipped: { name: string; reason: string }[] = []

  for (const part of parts) {
    if (part.kind === 'skip') {
      skipped.push({ name: part.name, reason: part.reason ?? '이 서류를 넣지 못했습니다.' })
      continue
    }
    try {
      if (part.kind === 'pdf' && part.bytes) {
        const src = await PDFDocument.load(part.bytes, { ignoreEncryption: true, updateMetadata: false })
        const copied = await pdf.copyPages(src, src.getPageIndices())
        for (const p of copied) pdf.addPage(p)
      } else if (part.kind === 'image' && part.dataUrl) {
        const page = pdf.addPage([A4.w, A4.h])
        const raster = await rasterize(part.dataUrl)
        if (!raster) throw new Error('이미지를 읽지 못했습니다.')
        const embedded = await pdf.embedPng(canvasPng(raster))
        const scale = Math.min((A4.w - 48) / embedded.width, (A4.h - 48) / embedded.height, 1)
        page.drawImage(embedded, {
          x: (A4.w - embedded.width * scale) / 2,
          y: (A4.h - embedded.height * scale) / 2,
          width: embedded.width * scale,
          height: embedded.height * scale,
        })
      } else if (part.kind === 'pages' && part.pages?.length) {
        for (const c of part.pages) {
          const page = pdf.addPage([A4.w, A4.h])
          const png = await pdf.embedPng(canvasPng(c))
          page.drawImage(png, { x: 0, y: 0, width: A4.w, height: A4.h })
        }
      } else {
        skipped.push({ name: part.name, reason: '내용이 없습니다.' })
      }
    } catch (e) {
      skipped.push({ name: part.name, reason: (e as Error)?.message?.slice(0, 90) ?? '파일을 읽지 못했습니다.' })
    }
  }

  if (!pdf.getPageCount()) {
    await addNotePage(pdf, opts.org, '편철할 서류가 없습니다', ['첨부된 PDF가 없거나 읽지 못했습니다.'])
  }

  const signers = opts.signers ?? []
  if (signers.some((s) => s.sig)) {
    try {
      await overlayLastPage(pdf, signers, opts.place ?? 'br', opts.date ?? '')
    } catch {
      /* 서명란을 못 얹어도 문서는 돌려준다 */
    }
  }

  const bytes = await pdf.save()
  return { bytes: Uint8Array.from(bytes), skipped, pageCount: pdf.getPageCount() }
}

async function addNotePage(pdf: PDFDocument, org: string, title: string, lines: string[]) {
  const page = pdf.addPage([A4.w, A4.h])
  const c = canvasOf(A4PX.w, A4PX.h)
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = INK
  ctx.font = `700 40px ${FONT}`
  ctx.fillText(title, 96, 240)
  ctx.font = `400 24px ${FONT}`
  ctx.fillStyle = MUTED
  lines.forEach((t, i) => ctx.fillText(t, 96, 310 + i * 44))
  ctx.font = `600 22px ${FONT}`
  ctx.fillStyle = '#1c2330'
  ctx.fillText(org, 96, c.height - 130)
  const png = await pdf.embedPng(canvasPng(c))
  page.drawImage(png, { x: 0, y: 0, width: A4.w, height: A4.h })
}

/* ───────── 기록지 쪽 그리기 (A4 캔버스) ───────── */

export interface PageStyle {
  org: string
  term?: string
}

interface Sheet {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  y: number
  page: number
}

const M = 86
const CONTENT_W = A4PX.w - M * 2
const BOTTOM = A4PX.h - 130

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []
  for (const para of String(text ?? '').split('\n')) {
    if (!para) {
      out.push('')
      continue
    }
    let line = ''
    for (const ch of Array.from(para)) {
      const next = line + ch
      if (ctx.measureText(next).width > maxW && line) {
        out.push(line)
        line = ch
      } else line = next
    }
    if (line) out.push(line)
  }
  return out.length ? out : ['']
}

function pageHead(s: Sheet, style: PageStyle, doc: BundleDoc, cont = false) {
  const { ctx } = s
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, A4PX.w, A4PX.h)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = MUTED
  ctx.font = `500 21px ${FONT}`
  ctx.fillText(style.org, M, M - 16)
  if (style.term) {
    ctx.textAlign = 'right'
    ctx.fillText(`평가 대상 기간 ${style.term}`, A4PX.w - M, M - 16)
    ctx.textAlign = 'left'
  }
  ctx.fillStyle = INK
  ctx.font = `700 40px ${FONT}`
  ctx.fillText(`${doc.title}${cont ? ' (계속)' : ''}`, M, M + 42)
  ctx.font = `600 21px ${FONT}`
  ctx.fillStyle = MUTED
  ctx.textAlign = 'right'
  ctx.fillText(doc.no, A4PX.w - M, M + 42)
  ctx.textAlign = 'left'
  if (doc.sub) {
    ctx.font = `500 20px ${FONT}`
    ctx.fillStyle = MUTED
    ctx.fillText(doc.sub, M, M + 76)
  }
  ctx.strokeStyle = '#2b3038'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(M, M + 94)
  ctx.lineTo(A4PX.w - M, M + 94)
  ctx.stroke()
  s.y = M + 132
}

function footer(s: Sheet, style: PageStyle, docTitle: string) {
  const { ctx } = s
  ctx.strokeStyle = '#c3c9d1'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(M, A4PX.h - 96)
  ctx.lineTo(A4PX.w - M, A4PX.h - 96)
  ctx.stroke()
  ctx.font = `500 17px ${FONT}`
  ctx.fillStyle = MUTED
  ctx.textAlign = 'left'
  ctx.fillText(`${style.org} · ${docTitle}`, M, A4PX.h - 64)
  ctx.textAlign = 'right'
  ctx.fillText(`${s.page}`, A4PX.w - M, A4PX.h - 64)
  ctx.textAlign = 'left'
}

/* ───────── 기록지 한 종 → A4 쪽들 ───────── */

export async function renderDocPages(doc: BundleDoc, style: PageStyle): Promise<HTMLCanvasElement[]> {
  const pages: HTMLCanvasElement[] = []
  const start = () => {
    const canvas = canvasOf(A4PX.w, A4PX.h)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const s: Sheet = { canvas, ctx, y: M, page: pages.length + 1 }
    pageHead(s, style, doc, pages.length > 0)
    return s
  }
  let s = start()
  if (!s) return []

  const brk = (need: number) => {
    if (s!.y + need <= BOTTOM) return
    footer(s!, style, doc.title)
    pages.push(s!.canvas)
    const next = start()
    if (next) s = next
  }

  /* 머리말 표 */
  const meta = (rows: [string, string][]) => {
    for (const [k, v] of rows) {
      const ctx = s!.ctx
      ctx.font = `500 19px ${FONT}`
      const lines = wrapText(ctx, v, CONTENT_W - 268)
      const rowH = Math.max(46, lines.length * 27 + 18)
      brk(rowH)
      const c2 = s!.ctx
      c2.fillStyle = SOFT
      c2.fillRect(M, s!.y, 254, rowH - 6)
      c2.strokeStyle = '#c3c9d1'
      c2.lineWidth = 1
      c2.strokeRect(M, s!.y, 254, rowH - 6)
      c2.strokeRect(M + 254, s!.y, CONTENT_W - 254, rowH - 6)
      c2.fillStyle = MUTED
      c2.font = `600 18px ${FONT}`
      c2.fillText(k, M + 14, s!.y + 28)
      c2.fillStyle = INK
      c2.font = `500 19px ${FONT}`
      lines.forEach((ln, i) => c2.fillText(ln, M + 268, s!.y + 28 + i * 27))
      s!.y += rowH
    }
    s!.y += 10
  }

  const table = (head: string[], rows: string[][], widths?: number[]) => {
    const ctx0 = s!.ctx
    const ws = (widths && widths.length === head.length ? widths : head.map(() => 1 / head.length)).map((x) => Math.max(0.07, x))
    const sum = ws.reduce((a, b) => a + b, 0)
    const colW = ws.map((x) => (x / sum) * CONTENT_W)
    const pad = 11

    const headDraw = () => {
      const ctx = s!.ctx
      const headH = 46
      ctx.fillStyle = '#e7ebf1'
      ctx.fillRect(M, s!.y, CONTENT_W, headH)
      ctx.strokeStyle = '#2b3038'
      ctx.lineWidth = 1.6
      ctx.strokeRect(M, s!.y, CONTENT_W, headH)
      ctx.fillStyle = INK
      ctx.font = `700 18px ${FONT}`
      let x = M
      head.forEach((h, i) => {
        if (i) {
          ctx.beginPath()
          ctx.moveTo(x, s!.y)
          ctx.lineTo(x, s!.y + headH)
          ctx.stroke()
        }
        ctx.fillText(h, x + pad, s!.y + 30)
        x += colW[i]
      })
      s!.y += headH
    }

    brk(46 + 20)
    headDraw()
    for (const cells of rows) {
      ctx0.font = `500 18px ${FONT}`
      const hLines = cells.map((c, i) => wrapText(ctx0, c, colW[i] - pad * 2))
      const h = Math.max(...hLines.map((l) => l.length)) * 26 + 18
      const before = s!.y
      brk(h + 6)
      if (s!.y < before) headDraw()
      const ctx = s!.ctx
      ctx.strokeStyle = '#c3c9d1'
      ctx.lineWidth = 1
      ctx.strokeRect(M, s!.y, CONTENT_W, h)
      let x = M
      cells.forEach((_, i) => {
        if (i) {
          ctx.beginPath()
          ctx.moveTo(x, s!.y)
          ctx.lineTo(x, s!.y + h)
          ctx.stroke()
        }
        ctx.fillStyle = INK
        ctx.font = i === 0 ? `600 18px ${FONT}` : `500 18px ${FONT}`
        hLines[i].forEach((ln, li) => ctx.fillText(ln, x + pad, s!.y + 28 + li * 26))
        x += colW[i]
      })
      s!.y += h
    }
    s!.y += 12
  }

  const text = (label: string | undefined, body: string) => {
    const ctx0 = s!.ctx
    ctx0.font = `500 19px ${FONT}`
    const lines = wrapText(ctx0, body, CONTENT_W - 8)
    if (label) {
      brk(34)
      s!.ctx.fillStyle = MUTED
      s!.ctx.font = `700 17px ${FONT}`
      s!.ctx.fillText(label, M, s!.y + 8)
      s!.y += 32
    }
    for (const ln of lines) {
      brk(30)
      s!.ctx.fillStyle = INK
      s!.ctx.font = `500 19px ${FONT}`
      s!.ctx.fillText(ln, M + 4, s!.y + 21)
      s!.y += 28
    }
    s!.y += 10
  }

  for (const b of doc.blocks) {
    if (b.kind === 'meta') meta(b.rows)
    else if (b.kind === 'table') table(b.head, b.rows, b.widths)
    else if (b.kind === 'text') text(b.label, b.text)
    else if (b.kind === 'files')
      table(
        ['첨부 파일', '등록일'],
        b.files.map((f) => [f.name, f.at ? f.at.slice(0, 10).replace(/-/g, '.') : '']),
        [0.72, 0.28],
      )
    else if (b.kind === 'signs')
      table(
        ['구분', '성명', '서명일'],
        b.rows.map((r) => [r.label, r.name, r.at ? r.at.slice(0, 16).replace(/-/g, '.') : '']),
        [0.3, 0.3, 0.4],
      )
  }

  /* 결재란 — 종이 서식의 서명란과 같은 모양 */
  const signs = doc.signs.filter((x) => x.name || x.sig)
  if (signs.length) {
    const h = 138
    brk(h + 30)
    const top = s!.y + 12
    const colW = CONTENT_W / signs.length
    const ctx = s!.ctx
    ctx.strokeStyle = '#2b3038'
    ctx.lineWidth = 2
    ctx.strokeRect(M, top, CONTENT_W, h)
    for (let i = 0; i < signs.length; i++) {
      const sg = signs[i]
      const x = M + i * colW
      if (i) {
        ctx.beginPath()
        ctx.moveTo(x, top)
        ctx.lineTo(x, top + h)
        ctx.stroke()
      }
      ctx.fillStyle = SOFT
      ctx.fillRect(x + 1, top + 1, colW - 2, 34)
      ctx.fillStyle = INK
      ctx.font = `700 18px ${FONT}`
      ctx.fillText(sg.cell, x + 14, top + 24)
      await drawSig(ctx, sg.sig, x + 10, top + 40, colW - 20, 56)
      ctx.fillStyle = '#1c2330'
      ctx.font = `600 17px ${FONT}`
      ctx.fillText(`${sg.name ?? ''}`, x + 14, top + 114)
      ctx.fillStyle = MUTED
      ctx.font = `500 14px ${FONT}`
      const role = sg.role ?? ''
      const at = sg.at ? sg.at.slice(0, 16).replace(/-/g, '.') : ''
      ctx.fillText([role, at].filter(Boolean).join(' · ').slice(0, 26), x + 14, top + 132)
    }
    s!.y = top + h + 24
  }

  footer(s!, style, doc.title)
  pages.push(s!.canvas)
  return pages
}

/* ───────── 표본 3명 편철 → 한 권 ───────── */

export async function renderBundlePages(
  bundles: ResidentBundle[],
  opts: { org: string; term: string; title: string; date: string },
): Promise<HTMLCanvasElement[]> {
  const pages: HTMLCanvasElement[] = []
  const cover = canvasOf(A4PX.w, A4PX.h)
  const c = cover.getContext('2d')
  if (c) {
    c.fillStyle = '#fff'
    c.fillRect(0, 0, A4PX.w, A4PX.h)
    c.strokeStyle = '#2b3038'
    c.lineWidth = 3
    c.strokeRect(56, 56, A4PX.w - 112, A4PX.h - 112)
    c.fillStyle = INK
    c.textAlign = 'center'
    c.font = `700 60px ${FONT}`
    c.fillText(opts.title, A4PX.w / 2, 430)
    c.font = `500 28px ${FONT}`
    c.fillStyle = MUTED
    c.fillText(opts.org, A4PX.w / 2, 496)
    c.strokeStyle = '#9aa3ad'
    c.lineWidth = 1.5
    c.beginPath()
    c.moveTo(380, 552)
    c.lineTo(A4PX.w - 380, 552)
    c.stroke()
    c.font = `600 26px ${FONT}`
    c.fillStyle = INK
    c.fillText(`평가 대상 기간  ${opts.term}`, A4PX.w / 2, 612)
    c.font = `700 28px ${FONT}`
    c.fillText('표본 수급자', A4PX.w / 2, 712)
    c.font = `500 28px ${FONT}`
    bundles.forEach((b, i) => {
      c.fillText(`${i + 1}. ${b.resident.name}   (${b.resident.grade} · ${b.resident.room || '—'})`, A4PX.w / 2, 772 + i * 50)
    })
    c.font = `500 22px ${FONT}`
    c.fillStyle = MUTED
    c.fillText('본 편철은 직원이 자기 계정으로 직접 작성·전자서명하고', A4PX.w / 2, 1010)
    c.fillText('시설장·대표의 결재를 거친 기록입니다.', A4PX.w / 2, 1044)
    c.fillText(`작성 기준일  ${opts.date}`, A4PX.w / 2, A4PX.h - 210)
    c.textAlign = 'left'
  }
  pages.push(cover)

  for (const b of bundles) {
    const sep = canvasOf(A4PX.w, A4PX.h)
    const s = sep.getContext('2d')
    if (s) {
      s.fillStyle = '#fff'
      s.fillRect(0, 0, A4PX.w, A4PX.h)
      s.fillStyle = INK
      s.font = `700 52px ${FONT}`
      s.fillText(b.resident.name, M, 300)
      s.font = `500 25px ${FONT}`
      s.fillStyle = MUTED
      s.fillText('개인 편철 기록', M + 4, 348)
      s.strokeStyle = '#2b3038'
      s.lineWidth = 2.4
      s.beginPath()
      s.moveTo(M, 388)
      s.lineTo(A4PX.w - M, 388)
      s.stroke()
      let y = 460
      b.summary.forEach(([k, v]) => {
        s.font = `600 22px ${FONT}`
        s.fillStyle = MUTED
        s.fillText(k, M, y)
        s.font = `500 22px ${FONT}`
        s.fillStyle = INK
        s.fillText(v, M + 250, y)
        y += 44
      })
      s.font = `600 21px ${FONT}`
      s.fillStyle = INK
      s.fillText(`수록 서류  ${b.docs.map((x) => x.no).join(' · ')}`, M, A4PX.h - 300)
      s.font = `500 19px ${FONT}`
      s.fillStyle = MUTED
      wrapText(s, b.docs.map((x) => `${x.no} ${x.title}`).join('  ·  '), A4PX.w - M * 2).forEach((ln, i) =>
        s.fillText(ln, M, A4PX.h - 264 + i * 28),
      )
    }
    pages.push(sep)

    for (const doc of b.docs) pages.push(...(await renderDocPages(doc, { org: opts.org, term: opts.term })))
  }
  return pages
}

/* ───────── 내려받기 · 열기 ───────── */

export function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  window.setTimeout(() => {
    a.remove()
    URL.revokeObjectURL(url)
  }, 6000)
  return url
}

/** 서명 종류별 문구 */
export const signDateText = (iso?: string) => (iso ? iso.slice(0, 16).replace(/-/g, '.') : '')

export const signerOf = (s: Signer): OverlaySigner => ({
  label: s.cell,
  name: s.name,
  role: s.role,
  sig: s.sig,
  date: signDateText(s.at),
})
