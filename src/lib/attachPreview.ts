import type { EvalFile } from './types'
import { resolveAttach } from './fileStore'

/* ────────────────────────────────────────────────────────────
 * 첨부 파일 브라우저 미리보기 — 평가서식 [결과 보기]의 본문
 *
 *  · PDF   : pdfjs 로 모든 쪽을 차례로 캔버스에 그려 이미지로 만든다
 *            (iframe 인쇄에서 뒤쪽 쪽이 잘리던 문제를 없앤다 — 인쇄도 이 이미지로 나간다)
 *  · 이미지: 원본 그대로 <img> (전체 폭)
 *  · HWPX  : zip 을 풀어 Preview/PrvImage(1쪽 썸네일) + Contents/section*.xml(문단·표)을 읽는다
 *  · HWP   : CFB(OLE) 를 풀어 PrvImage(1쪽 썸네일) 와 PrvText(미리보기 텍스트)를 읽는다.
 *            없으면 BodyText/Section*.xml 레코드에서 글자만 긁어 온다.
 *
 *  한글은 브라우저에서 원본 조판을 100% 재현할 수 없다 — 화면에서도 그 사실을
 *  숨기지 않고 미리보기 위에 안내를 세운다(사용자 지시 2026-12-07).
 * ──────────────────────────────────────────────────────────── */

export type DocBlock =
  | { type: 'p'; text: string }
  | { type: 'table'; rows: string[][] }

export type PreviewBlock =
  | { kind: 'image'; src: string }
  | { kind: 'pdf'; pages: string[]; total: number }
  | { kind: 'hwpx'; thumb?: string; blocks: DocBlock[]; text: string }
  | { kind: 'hwp'; thumb?: string; blocks: DocBlock[]; text: string }
  | { kind: 'html'; text: string }
  | { kind: 'none'; reason: string }

export const HWP_NOTICE =
  '한글 파일은 시제품에서 1쪽 미리보기/텍스트 요약으로 표시됩니다. 원본 양식·다쪽 그대로 보시려면 PDF로 저장해 올려주세요 (정식 서버 전환 시 자동 PDF 변환 지원 예정)'

const cache = new Map<string, PreviewBlock>()

/* pdfjs 5.x 는 Uint8Array.prototype.toHex/fromHex(2025년 TC39 제안)를 쓴다.
 *  아직 그 메서드가 없는 브라우저(Chromium 131 이하 등)에서는 PDF를 열자마자
 *  "toHex is not a function" 으로 실패한다 — 작은 폴리필로 막는다. */
function polyfillHex() {
  const proto = Uint8Array.prototype as unknown as { toHex?: () => string; fromHex?: (s: string) => Uint8Array }
  if (!proto.toHex) {
    proto.toHex = function (this: Uint8Array) {
      let s = ''
      for (let i = 0; i < this.length; i++) s += this[i].toString(16).padStart(2, '0')
      return s
    }
  }
  if (!proto.fromHex) {
    proto.fromHex = (hex: string) => {
      const out = new Uint8Array(Math.floor(hex.length / 2))
      for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
      return out
    }
  }
}
polyfillHex()

export function previewCacheKey(f: EvalFile): string {
  return `${f.ref ?? ''}|${f.name}|${f.size ?? 0}`
}

/** 한 첨부의 미리보기 — 같은 파일은 한 번만 푼다 */
export async function previewOf(f: EvalFile): Promise<PreviewBlock> {
  const key = previewCacheKey(f)
  const hit = cache.get(key)
  if (hit) return hit
  const block = await buildPreview(f)
  cache.set(key, block)
  return block
}

export function cachedPreview(f: EvalFile): PreviewBlock | undefined {
  return cache.get(previewCacheKey(f))
}

async function buildPreview(f: EvalFile): Promise<PreviewBlock> {
  const ref = f.ref ?? ''
  if (!ref) return { kind: 'none', reason: '이 첨부는 예전 기록이라 파일 내용이 없습니다(이름만 남음).' }
  let dataUrl: string | null = null
  try {
    dataUrl = await resolveAttach({ dataUrl: ref, name: f.name, type: f.type ?? '', size: f.size ?? 0, at: f.date })
  } catch {
    dataUrl = null
  }
  if (!dataUrl) return { kind: 'none', reason: '파일을 저장소에서 읽지 못했습니다. 새로고침한 뒤 다시 열어 주세요.' }

  const ext = extOf(f.name)
  const mime = mimeOf(f.type, dataUrl)

  /* 이미지 — 그대로 */
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || ext === 'gif' || ext === 'bmp' || mime.startsWith('image/')) {
    return { kind: 'image', src: dataUrl }
  }

  if (ext === 'pdf' || mime === 'application/pdf') {
    try {
      const bytes = dataUrlBytes(dataUrl)
      const { pages, total } = await renderPdf(bytes)
      if (!pages.length) return { kind: 'none', reason: 'PDF 쪽을 그리지 못했습니다.' }
      return { kind: 'pdf', pages, total }
    } catch {
      return { kind: 'none', reason: 'PDF를 읽지 못했습니다 — 파일이 손상되었거나 암호가 걸려 있을 수 있습니다.' }
    }
  }

  if (ext === 'hwpx') {
    try {
      return await parseHwpx(dataUrlBytes(dataUrl), dataUrl)
    } catch {
      return { kind: 'none', reason: 'HWPX를 읽지 못했습니다 — 파일이 손상되었을 수 있습니다.' }
    }
  }

  if (ext === 'hwp') {
    try {
      return await parseHwp(dataUrlBytes(dataUrl))
    } catch {
      return { kind: 'none', reason: '한글 파일을 읽지 못했습니다 — 파일이 손상되었을 수 있습니다.' }
    }
  }

  /* 그 밖의 형식(엑셀·워드 등) — 내려받아 확인 */
  return { kind: 'none', reason: `${ext ? ext.toUpperCase() : '이'} 형식은 브라우저 미리보기를 지원하지 않습니다 — [원본 내려받기]로 확인해 주세요.` }
}

/* ───────── 형식 판별 ───────── */

export function extOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toLowerCase() : ''
}

function mimeOf(type: string | undefined, dataUrl: string): string {
  if (type) return type
  const m = /^data:([^;,]+)/.exec(dataUrl)
  return m?.[1] ?? ''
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

/* ───────── PDF — 모든 쪽을 이미지로 ───────── */

const PDF_MAX_PAGES = 40

/** PDF 모든 쪽을 이미지로 — 단일 PDF 편철 뷰어도 이 함수를 쓴다(쪽 수 상한을 넘길 수 있다) */
export async function renderPdfPages(bytes: Uint8Array, target = 900, maxPages = PDF_MAX_PAGES): Promise<{ pages: string[]; total: number }> {
  return renderPdf(bytes, target, maxPages)
}

/** 쪽마다 그리자마자 알려 준다 — 편철 PDF 창이 첫 쪽부터 바로 보이게 */
export async function renderPdfStream(
  bytes: Uint8Array,
  onPage: (src: string, index: number, total: number) => void,
  target = 900,
  maxPages = 200,
): Promise<number> {
  const res = await renderPdf(bytes, target, maxPages, onPage)
  return res.total
}

async function renderPdf(
  bytes: Uint8Array,
  target = 900,
  maxPages = PDF_MAX_PAGES,
  onPage?: (src: string, index: number, total: number) => void,
): Promise<{ pages: string[]; total: number }> {
  /* legacy 빌드 — 최신 pdfjs 가 쓰는 Uint8Array.toHex 같은 새 메서드가 없는 브라우저에서도
   *  (워커 안까지) 폴리필이 함께 실린다. GitHub Pages 하위 경로에서도 워커는 ?worker 로 묶어
   *  base('/careon/') 를 따르게 한다. */
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker')
  const WorkerCtor = (workerMod as unknown as { default: new () => Worker }).default
  if (!pdfjs.GlobalWorkerOptions.workerPort) pdfjs.GlobalWorkerOptions.workerPort = new WorkerCtor()

  let doc
  try {
    /* 글꼴을 넣지 않은 한글 PDF(도움·바탕 등)도 그릴 수 있게 cMap·기본 글꼴 자료를 함께 준다.
     *  · 웹(GitHub Pages·Vercel)은 public/pdfjs/ 아래 파일을 그대로 내려받는다.
     *  · 미니앱은 폴더를 담지 않으므로(외부 요청도 막혀 있다) 이 옵션을 넣지 않는다. */
    const mini = typeof window !== 'undefined' && !!(window as unknown as { __CAREON_MINIAPP__?: boolean }).__CAREON_MINIAPP__
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
    doc = await pdfjs.getDocument({
      data: bytes.slice(),
      ...(mini ? {} : { cMapUrl: `${base}pdfjs/cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}pdfjs/standard_fonts/` }),
    }).promise
  } catch (e) {
    console.warn('[pdf-preview]', (e as Error)?.message ?? e)
    throw e
  }
  const total = doc.numPages
  const upto = Math.min(total, maxPages)
  const pages: string[] = []
  for (let i = 1; i <= upto; i++) {
    const page = await doc.getPage(i)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.max(0.3, Math.min(3, target / base.width))
    const vp = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(vp.width))
    canvas.height = Math.max(1, Math.floor(vp.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) continue
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    try {
      await page.render({ canvasContext: ctx, viewport: vp } as Parameters<typeof page.render>[0]).promise
    } catch (e) {
      console.warn('[pdf-preview]', (e as Error)?.message ?? e)
      throw e
    }
    pages.push(canvas.toDataURL('image/jpeg', 0.9))
    onPage?.(pages[pages.length - 1], i, total)
    page.cleanup()
  }
  await doc.destroy()
  return { pages, total }
}

/* ───────── HWPX — zip(OWPML) ───────── */

async function parseHwpx(bytes: Uint8Array, dataUrl: string): Promise<PreviewBlock> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(bytes)

  /* 1쪽 썸네일 — 한컴이 저장해 둔 미리보기 그림 */
  let thumb: string | undefined
  for (const name of ['Preview/PrvImage.png', 'Preview/PrvImage.bmp', 'Preview/PrvImage.gif', 'Preview/prvimage.png']) {
    const file = zip.file(name)
    if (file) {
      const b = await file.async('uint8array')
      thumb = `data:${name.toLowerCase().endsWith('.png') ? 'image/png' : name.toLowerCase().endsWith('.gif') ? 'image/gif' : 'image/bmp'};base64,${bytesToBase64(b)}`
      break
    }
  }

  /* 본문 — Contents/section0.xml, section1.xml … */
  const sections = Object.keys(zip.files)
    .filter((n) => /^Contents\/section\d+\.xml$/i.test(n))
    .sort((a, b) => numOf(a) - numOf(b))
  const blocks: DocBlock[] = []
  for (const name of sections) {
    const xml = await zip.file(name)!.async('string')
    blocks.push(...blocksFromXml(xml))
  }

  let text = ''
  const prv = zip.file('Preview/PrvText.txt')
  if (prv) {
    const raw = await prv.async('uint8array')
    text = decodeTextFile(raw)
  }
  if (!text.trim()) text = blocks.map((b) => (b.type === 'p' ? b.text : b.rows.map((r) => r.join(' ')).join('\n'))).join('\n')
  if (!blocks.length && !thumb && !text.trim()) {
    return { kind: 'none', reason: `HWPX 본문을 읽지 못했습니다${dataUrl ? '' : ''} — [원본 내려받기]로 확인해 주세요.` }
  }
  return { kind: 'hwpx', thumb, blocks, text }
}

function numOf(name: string): number {
  return Number(/(\d+)/.exec(name.slice(name.lastIndexOf('/') + 1))?.[1] ?? 0)
}

/** OWPML section XML → 문단·표 */
function blocksFromXml(xml: string): DocBlock[] {
  const out: DocBlock[] = []
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(xml, 'application/xml')
  } catch {
    return out
  }
  if (doc.getElementsByTagName('parsererror').length) return out
  const root = doc.documentElement
  walkOwpml(root, out)
  return out
}

function walkOwpml(el: Element, out: DocBlock[]) {
  for (const ch of Array.from(el.children)) {
    const ln = ch.localName
    if (ln === 'tbl') {
      out.push({ type: 'table', rows: tableRowsOf(ch) })
      continue
    }
    if (ln === 'p') {
      const text = textOf(ch, true).replace(/\s+/g, ' ').trim()
      if (text) out.push({ type: 'p', text })
      /* 문단 안에 표가 들어 있으면 문단 뒤에 표로 세운다 */
      const tables = Array.from(ch.getElementsByTagName('hp:tbl'))
      for (const t of tables) out.push({ type: 'table', rows: tableRowsOf(t) })
      continue
    }
    if (ln === 'sec' || ln === 'body' || ln === 'run' || ln === 'linesegarray') {
      walkOwpml(ch, out)
      continue
    }
    if (ch.children.length) walkOwpml(ch, out)
  }
}

function textOf(el: Element, skipTables: boolean): string {
  let s = ''
  for (const ch of Array.from(el.children)) {
    const ln = ch.localName
    if (skipTables && ln === 'tbl') continue
    if (ln === 't') s += ch.textContent ?? ''
    else if (ln === 'br' || ln === 'lineBreak') s += '\n'
    else if (ln === 'tab') s += '\t'
    else if (ch.children.length) s += textOf(ch, skipTables)
  }
  return s
}

function tableRowsOf(tbl: Element): string[][] {
  const rows: string[][] = []
  const trs = tbl.getElementsByTagName('hp:tr')
  const list = trs.length ? Array.from(trs) : Array.from(tbl.getElementsByTagName('tr'))
  for (const tr of list) {
    const cells: string[] = []
    for (const tc of Array.from(tr.getElementsByTagName('hp:tc')).length
      ? Array.from(tr.getElementsByTagName('hp:tc'))
      : Array.from(tr.getElementsByTagName('tc'))) {
      cells.push(textOf(tc, false).replace(/\s+/g, ' ').trim())
    }
    if (cells.length) rows.push(cells)
  }
  return rows
}

/* ───────── HWP 5.0 — CFB(OLE) ───────── */

interface CfbEntry {
  name: string
  type: number
  start: number
  size: number
}

function readCfb(bytes: Uint8Array): { entries: CfbEntry[]; read: (e: CfbEntry) => Uint8Array } | null {
  if (bytes.length < 512) return null
  if (u32(bytes, 0) !== 0xe011cfd0 || u32(bytes, 4) !== 0xe11ab1a1) return null
  const secSize = 1 << u16(bytes, 0x1e)
  const miniSize = 1 << u16(bytes, 0x20)
  const dirStart = u32(bytes, 0x30)
  const miniCutoff = u32(bytes, 0x38)
  const miniFatStart = u32(bytes, 0x3c)
  const difatStart = u32(bytes, 0x44)
  const numDifat = u32(bytes, 0x48)

  const sector = (id: number) => bytes.subarray((id + 1) * secSize, (id + 2) * secSize)
  const sectorCount = Math.max(0, Math.floor(bytes.length / secSize) - 1)

  const fatSectors: number[] = []
  for (let i = 0; i < 109; i++) {
    const v = u32(bytes, 0x4c + i * 4)
    if (v < 0xfffffffa) fatSectors.push(v)
  }
  let d = difatStart
  for (let n = 0; n < numDifat && d < 0xfffffffa; n++) {
    if (d >= sectorCount) break
    const s = sector(d)
    for (let i = 0; i < secSize / 4 - 1; i++) {
      const v = u32(s, i * 4)
      if (v < 0xfffffffa) fatSectors.push(v)
    }
    d = u32(s, secSize - 4)
  }
  const fat: number[] = []
  for (const fs of fatSectors) {
    if (fs >= sectorCount) continue
    const s = sector(fs)
    for (let i = 0; i < secSize / 4; i++) fat.push(u32(s, i * 4))
  }

  const chain = (start: number, table: number[], limit = 100000): number[] => {
    const out: number[] = []
    let cur = start
    let guard = 0
    while (cur < 0xfffffffa && cur < sectorCount && guard++ < limit) {
      out.push(cur)
      cur = table[cur] ?? 0xfffffffe
    }
    return out
  }
  const collect = (ids: number[]) => {
    const total = ids.length * secSize
    const out = new Uint8Array(total)
    ids.forEach((id, i) => {
      const s = sector(id)
      out.set(s.subarray(0, Math.min(secSize, s.length)), i * secSize)
    })
    return out
  }

  const dirBytes = collect(chain(dirStart, fat))
  const entries: CfbEntry[] = []
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const type = dirBytes[off + 66]
    if (type === 0) break
    const nameLen = u16(dirBytes, off + 64)
    let name = ''
    for (let i = 0; i + 1 < Math.max(2, nameLen - 2); i += 2) name += String.fromCharCode(u16(dirBytes, off + i))
    entries.push({
      name: name.replace(/\0+$/, ''),
      type,
      start: u32(dirBytes, off + 116),
      size: u32(dirBytes, off + 120),
    })
  }
  const root = entries[0]
  const miniFat: number[] = []
  for (const ms of chain(miniFatStart, fat)) {
    const s = sector(ms)
    for (let i = 0; i < secSize / 4; i++) miniFat.push(u32(s, i * 4))
  }
  const miniStream = root ? collect(chain(root.start, fat).slice(0, Math.ceil(root.size / secSize) || undefined)) : new Uint8Array()

  const read = (e: CfbEntry): Uint8Array => {
    if (!e || e.size === 0) return new Uint8Array()
    if (e.size < miniCutoff) {
      const out = new Uint8Array(e.size)
      let cur = e.start
      let pos = 0
      let guard = 0
      while (cur < 0xfffffffa && pos < e.size && guard++ < 200000) {
        const off = cur * miniSize
        const chunk = miniStream.subarray(off, Math.min(off + miniSize, miniStream.length))
        if (!chunk.length) break
        const take = Math.min(chunk.length, e.size - pos)
        out.set(chunk.subarray(0, take), pos)
        pos += take
        cur = miniFat[cur] ?? 0xfffffffe
      }
      return out
    }
    const ids = chain(e.start, fat)
    const buf = collect(ids)
    return buf.subarray(0, Math.min(e.size, buf.length))
  }

  return { entries, read }
}

async function parseHwp(bytes: Uint8Array): Promise<PreviewBlock> {
  const cfb = readCfb(bytes)
  if (!cfb) return { kind: 'none', reason: '한글 파일 구조(CFB)를 읽지 못했습니다 — [원본 내려받기]로 확인해 주세요.' }

  const find = (pred: (n: string) => boolean) => cfb.entries.find((e) => pred(e.name))

  /* FileHeader — 압축 여부(bit 0) */
  const fileHeader = find((n) => n === 'FileHeader' || n === '/FileHeader')
  let compressed = true
  if (fileHeader) {
    const h = cfb.read(fileHeader)
    if (h.length > 40) compressed = (u32(h, 36) & 1) === 1
  }

  /* 1쪽 썸네일 */
  let thumb: string | undefined
  const prvImage = find((n) => /PrvImage$/i.test(n))
  if (prvImage) {
    const img = cfb.read(prvImage)
    thumb = bmpOrGifDataUrl(img)
  }

  /* 미리보기 텍스트 */
  let text = ''
  const prvText = find((n) => /PrvText$/i.test(n))
  if (prvText) {
    const raw = cfb.read(prvText)
    text = utf16le(raw).replace(/\r/g, '').trim()
  }

  /* 본문 레코드 — PrvText 가 없을 때만 */
  if (!text) {
    const sections = cfb.entries.filter((e) => /BodyText\/Section\d+$/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name))
    const chunks: string[] = []
    for (const s of sections) {
      const raw = cfb.read(s)
      const data = compressed ? await inflateRaw(raw) : raw
      chunks.push(textFromHwpBody(data))
    }
    text = chunks.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  }

  if (!thumb && !text) return { kind: 'none', reason: '한글 파일에서 미리보기를 찾지 못했습니다 — [원본 내려받기]로 확인해 주세요.' }
  const blocks: DocBlock[] = text
    ? text
        .split('\n')
        .map((l) => l.trimEnd())
        .filter((l) => l.trim())
        .slice(0, 400)
        .map((l) => ({ type: 'p' as const, text: l }))
    : []
  return { kind: 'hwp', thumb, blocks, text }
}

/** BMP/GIF/PNG 매직을 찾아 data URL 로 — HWP PrvImage 는 앞에 머리말이 붙기도 한다 */
function bmpOrGifDataUrl(b: Uint8Array): string | undefined {
  const scan = Math.min(b.length, 64)
  for (let i = 0; i < scan; i++) {
    if (b[i] === 0x89 && b[i + 1] === 0x50 && b[i + 2] === 0x4e && b[i + 3] === 0x47) {
      return `data:image/png;base64,${bytesToBase64(b.subarray(i))}`
    }
    if (b[i] === 0x47 && b[i + 1] === 0x49 && b[i + 2] === 0x46 && b[i + 3] === 0x38) {
      return `data:image/gif;base64,${bytesToBase64(b.subarray(i))}`
    }
    if (b[i] === 0x42 && b[i + 1] === 0x4d) {
      return `data:image/bmp;base64,${bytesToBase64(b.subarray(i))}`
    }
    if (b[i] === 0xff && b[i + 1] === 0xd8 && b[i + 2] === 0xff) {
      return `data:image/jpeg;base64,${bytesToBase64(b.subarray(i))}`
    }
  }
  return undefined
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  try {
    const ds = new DecompressionStream('deflate-raw')
    const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(ds)
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    return data
  }
}

/** HWP 본문 레코드에서 PARA_TEXT(0x43) 만 모아 글자로 */
function textFromHwpBody(data: Uint8Array): string {
  let pos = 0
  let out = ''
  let guard = 0
  while (pos + 4 <= data.length && guard++ < 400000) {
    const head = u32(data, pos)
    pos += 4
    const tag = head & 0x3ff
    let size = (head >>> 20) & 0xfff
    if (size === 0xfff) {
      if (pos + 4 > data.length) break
      size = u32(data, pos)
      pos += 4
    }
    if (pos + size > data.length) break
    if (tag === 0x43) out += hwpParaText(data.subarray(pos, pos + size)) + '\n'
    pos += size
  }
  return out
}

function hwpParaText(p: Uint8Array): string {
  let s = ''
  for (let i = 0; i + 1 < p.length; i += 2) {
    const c = p[i] | (p[i + 1] << 8)
    if (c === 13) s += '\n'
    else if (c === 9) s += '\t'
    else if (c < 32) continue
    else s += String.fromCharCode(c)
  }
  return s
}

/* ───────── 바이트 도우미 ───────── */

function u16(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8)
}

function u32(b: Uint8Array, o: number): number {
  return ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0
}

export function bytesToBase64(b: Uint8Array): string {
  let s = ''
  const step = 0x8000
  for (let i = 0; i < b.length; i += step) {
    s += String.fromCharCode(...b.subarray(i, i + step))
  }
  return btoa(s)
}

function utf16le(b: Uint8Array): string {
  /* BOM 이 있으면 건너뛴다 */
  const start = b[0] === 0xff && b[1] === 0xfe ? 2 : 0
  let s = ''
  for (let i = start; i + 1 < b.length; i += 2) s += String.fromCharCode(b[i] | (b[i + 1] << 8))
  return s
}

function decodeTextFile(b: Uint8Array): string {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b.subarray(3))
  if (b[0] === 0xff && b[1] === 0xfe) return utf16le(b)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2))
  const asUtf8 = new TextDecoder('utf-8').decode(b)
  /* 한글 미리보기 텍스트는 UTF-16LE 인 경우가 많다 — 깨진 글자가 많으면 UTF-16 로 다시 읽는다 */
  const bad = (asUtf8.match(/\uFFFD/g) ?? []).length
  if (bad > asUtf8.length * 0.02) return utf16le(b)
  return asUtf8
}
