import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../lib/store'
import { Btn, Icon, Inp, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { PaperCover, PaperDoc, PaperSection } from '../components/AuditorPaper'
import { PdfBookModal } from '../components/AuditorPdf'
import {
  AUDITOR_EVENT,
  auditorHash,
  auditorLeft,
  finishAuditor,
  readAuditor,
  readAuditorRaw,
  setAuditorSample,
  type AuditorSession,
} from '../lib/auditor'
import { bundleOf, bundlesOf, personOf, prettyAt } from '../lib/auditorBundle'
import type { OverlaySigner, BoundPart } from '../lib/pdfBind'
import { renderBundlePages, IS_MINIAPP } from '../lib/pdfBind'
import { hashPw } from '../lib/accounts'
import { activeEvalSet } from '../lib/evalStatus'
import { FIXED_EVAL_TERM, termText } from '../lib/evalView'
import { resolveAttach } from '../lib/fileStore'
import { dataUrlBytes } from '../lib/pdfBind'
import { fmtKoFull, todayISO } from '../lib/date'
import type { EvalFile, NurseFile } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 평가자 전용 모드 (Auditor Mode) — 화면
 *
 *  평가위원 앞에 놓는 화면이다. 관리·보강 흔적을 100% 지운다.
 *    · 킥(감점 경고) · 부족/주의/불인정 배지 · 예상 점수·준비율
 *    · [작성]/[수정]/[일괄 보강] 단추 · 내부 메모·평가 기준 문구
 *  남는 것은 **직원이 자기 계정으로 작성·전자서명하고 시설장·대표가 결재한 기록**뿐이다.
 *
 *  ① 표본 3명 묶음 — 수급자 3명을 찍으면 개인 편철(계약·인정서·욕구사정·급여계획·
 *     요양·간호·투약·목욕·결과평가·상담)이 한 화면에 끊김 없이 이어진다.
 *  ② 지표별 제출 서류 — 지표마다 올린 서류를 단일 PDF 한 권으로 합쳐 보여 준다.
 *  종료는 대표(원장)·시설장 비밀번호로만 — 평가위원이 관리자 화면으로 나갈 수 없다.
 * ──────────────────────────────────────────────────────────── */

export function AuditorMode({ onEnd }: { onEnd: () => void }) {
  const { state, setFlash } = useStore()
  const [session, setSession] = useState<AuditorSession | null>(() => readAuditor())
  const [tab, setTab] = useState<'bundle' | 'items'>('bundle')
  const [pickOpen, setPickOpen] = useState(false)
  const [draft, setDraft] = useState<string[]>([])
  const [exitOpen, setExitOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [pdfOpen, setPdfOpen] = useState<'bundle' | number | null>(null)
  const [printNode, setPrintNode] = useState<ReactNode>(null)
  const [left, setLeft] = useState(() => (session ? auditorLeft(session.until) : ''))

  /* 표본을 바꾸면 세션을 다시 읽는다 */
  useEffect(() => {
    const on = () => setSession(readAuditor())
    window.addEventListener(AUDITOR_EVENT, on)
    return () => window.removeEventListener(AUDITOR_EVENT, on)
  }, [])

  /* 주소를 #auditor/<id> 로 고정 — 뒤로가기·주소 입력으로 관리자 화면에 나가지 못한다 */
  useEffect(() => {
    if (!session) return
    const want = auditorHash(session.id)
    const pin = () => {
      if (window.location.hash !== want) window.history.replaceState(null, '', want)
    }
    pin()
    window.addEventListener('hashchange', pin)
    return () => window.removeEventListener('hashchange', pin)
  }, [session?.id])

  useEffect(() => {
    if (!session) return
    const t = window.setInterval(() => setLeft(auditorLeft(session.until)), 30000)
    return () => window.clearInterval(t)
  }, [session?.until])

  /* 18:00이 지나면 저절로 닫는다 */
  useEffect(() => {
    if (!session) return
    const ms = new Date(session.until.replace(' ', 'T')).getTime() - Date.now()
    if (ms <= 0) {
      onEnd()
      return
    }
    const t = window.setTimeout(() => onEnd(), Math.min(ms, 2147483000))
    return () => window.clearTimeout(t)
  }, [session?.until, onEnd])

  const term = FIXED_EVAL_TERM
  const termStr = termText(term)
  const bundles = useMemo(() => (session ? bundlesOf(state, session.sample) : []), [state, session?.sample])
  const orgName = session?.orgName ?? state.orgInfo?.name ?? '아름다운요양원'

  /* 결재선 — 담당자·시설장·대표 (5-1 등록 서명) */
  const overlaySigners: OverlaySigner[] = useMemo(() => {
    const head = (role: '대표' | '시설장') => state.staff.find((s) => !s.locked && (s.roles ?? []).includes(role))
    /* 담당자 — 첫 표본의 담당 요양보호사(없으면 설정상 작성자) */
    const writerId = bundles[0]?.resident.staffId ?? state.settings?.author
    const w = personOf(state, writerId)
    const h = head('시설장')
    const r = head('대표')
    const ev = (id?: string) => (id ? state.signatures?.[`staff:${id}`] : undefined)
    return [
      { label: '담당자', name: w.name, role: w.role, sig: w.sig, date: prettyAt(w.at) },
      { label: '시설장', name: h?.name, role: '시설장', sig: ev(h?.id)?.dataUrl, date: prettyAt(ev(h?.id)?.signedAt) },
      { label: '대표', name: r?.name, role: '대표(원장)', sig: ev(r?.id)?.dataUrl, date: prettyAt(ev(r?.id)?.signedAt) },
    ]
  }, [state, bundles])

  /* 표본 3명 편철 + 개인별 첨부(인정서·표준이용계획) → 한 권 PDF 부품 */
  const bundleParts = async (): Promise<BoundPart[]> => {
    const parts: BoundPart[] = []
    const pages = await renderBundlePages(bundles, {
      org: orgName,
      term: termStr,
      title: '개인 편철 기록 — 표본 수급자',
      date: fmtKoFull(todayISO()),
    })
    parts.push({ name: '표지·편철', kind: 'pages', pages })
    for (const b of bundles) {
      for (const f of [state.certDocs?.[b.resident.id], state.planDocs?.[b.resident.id]] as (NurseFile | undefined)[]) {
        if (!f?.dataUrl) continue
        const dataUrl = await resolveAttach(f).catch(() => null)
        if (!dataUrl) {
          parts.push({ name: f.name, kind: 'skip', reason: '저장소에서 파일을 읽지 못했습니다.' })
          continue
        }
        if (/^data:application\/pdf/i.test(dataUrl) || /\.pdf$/i.test(f.name)) {
          parts.push({ name: f.name, kind: 'pdf', bytes: dataUrlBytes(dataUrl) })
        } else if (/^data:image\//i.test(dataUrl)) {
          parts.push({ name: f.name, kind: 'image', dataUrl })
        } else {
          parts.push({ name: f.name, kind: 'skip', reason: 'PDF·사진만 넣을 수 있습니다.' })
        }
      }
    }
    return parts
  }

  /* 지표별 제출 서류 */
  const set = activeEvalSet(state)
  const itemDocs = useMemo(() => {
    const list: { no: number; title: string; files: EvalFile[] }[] = []
    for (const it of set.items) {
      const files = (state.evalAttach?.[String(it.no)] ?? []).filter((f) => f.slot !== 'photo' && !!f.ref)
      if (files.length) list.push({ no: it.no, title: it.title, files })
    }
    return list
  }, [state.evalAttach, set.items])

  const itemParts = async (no: number): Promise<BoundPart[]> => {
    const files = state.evalAttach?.[String(no)] ?? []
    const parts: BoundPart[] = []
    for (const f of files) {
      if (f.slot === 'photo') continue
      const dataUrl = f.ref ? await resolveAttach({ dataUrl: f.ref, name: f.name, type: f.type ?? '', size: f.size ?? 0, at: f.date }).catch(() => null) : null
      if (!dataUrl) {
        parts.push({ name: f.name, kind: 'skip', reason: '예전 기록이라 파일 내용이 없습니다.' })
        continue
      }
      if (/^data:application\/pdf/i.test(dataUrl) || /\.pdf$/i.test(f.name)) parts.push({ name: f.name, kind: 'pdf', bytes: dataUrlBytes(dataUrl) })
      else if (/^data:image\//i.test(dataUrl)) parts.push({ name: f.name, kind: 'image', dataUrl })
      else parts.push({ name: f.name, kind: 'skip', reason: 'PDF·사진만 한 권으로 합칠 수 있습니다.' })
    }
    /* 증빙 사진도 붙임으로 */
    for (const f of files.filter((x) => x.slot === 'photo')) {
      const dataUrl = f.ref ? await resolveAttach({ dataUrl: f.ref, name: f.name, type: f.type ?? '', size: f.size ?? 0, at: f.date }).catch(() => null) : null
      if (dataUrl && /^data:image\//i.test(dataUrl)) parts.push({ name: f.name, kind: 'image', dataUrl })
    }
    return parts
  }

  const printBundle = () => {
    if (IS_MINIAPP) {
      setFlash('미니앱에서는 인쇄 창을 열 수 없습니다 — [편철 PDF 한 권]으로 내려받아 인쇄해 주세요.')
      return
    }
    setPrintNode(
      <>
        <PaperCover org={orgName} term={termStr} title="개인 편철 기록 — 표본 수급자" date={fmtKoFull(todayISO())} bundles={bundles} />
        {bundles.map((b) => (
          <div key={b.resident.id}>
            <PaperSection bundle={b} />
            {b.docs.map((d) => (
              <PaperDoc key={`${b.resident.id}-${d.key}`} doc={d} org={orgName} term={termStr} />
            ))}
          </div>
        ))}
      </>,
    )
    setFlash('표본 편철을 인쇄 창으로 보냈습니다.')
  }

  /* PDF 뷰어의 [인쇄]도 같은 인쇄층으로 — 쪽 이미지를 그대로 종이 한 장씩 */
  const printPdfImages = (pages: string[]) => {
    setPrintNode(
      <>
        {pages.map((src, i) => (
          <div key={i} className="print-page bg-white">
            <img src={src} alt="" style={{ display: 'block', width: '100%' }} />
          </div>
        ))}
      </>,
    )
  }

  /* 인쇄층은 이 화면 안에 따로 그린다 — 관리 화면(Shell)은 이 모드에서 렌더되지 않는다.
   *  노드를 그린 다음 한 박자 뒤에 인쇄 창을 열어야 종이가 비지 않는다. */
  useEffect(() => {
    if (!printNode) return
    const t = window.setTimeout(() => window.print(), 200)
    return () => window.clearTimeout(t)
  }, [printNode])

  const endNow = () => {
    finishAuditor()
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    onEnd()
  }

  const tryExit = () => {
    const heads = state.staff.filter((s) => !s.locked && s.pwHash && ((s.roles ?? []).includes('대표') || (s.roles ?? []).includes('시설장')))
    const ok = heads.some((h) => hashPw(pw) === h.pwHash)
    if (!ok) {
      setErr('대표(원장)·시설장 비밀번호가 맞지 않습니다.')
      return
    }
    endNow()
  }

  if (!session) return <NoSession onEnd={onEnd} />

  const living = state.residents.filter((r) => r.status !== '퇴소')

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#eceff3]">
      <header className="sticky top-0 z-30 border-b border-[#d6dbe2] bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1060px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#1F3A5F] text-white">
            <Icon.doc className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <b className="text-[15px] font-extrabold tracking-tight text-ink-900">{orgName}</b>
              <span className="rounded-md bg-[#E8EEF6] px-1.5 py-[1px] text-[11.5px] font-extrabold text-[#1F3A5F]">평가자 열람</span>
            </div>
            <div className="text-[12px] font-medium text-ink-700">
              평가 대상 기간 <b className="num">{termStr}</b> · 표본 <b className="num">{bundles.length}</b>명 · {session.basis}
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <span className="hidden items-center gap-1 rounded-lg border border-ink-200 bg-ink-50 px-2 py-1 text-[11.5px] font-semibold text-ink-700 sm:flex">
              <Icon.clock className="h-3.5 w-3.5 text-ink-600" /> {left}
            </span>
            <Btn onClick={printBundle}>
              <Icon.print className="h-4 w-4" /> 인쇄
            </Btn>
            <Btn variant="primary" onClick={() => setPdfOpen('bundle')}>
              <Icon.download className="h-4 w-4" /> 편철 PDF 한 권
            </Btn>
            <Btn
              onClick={() => {
                /* 잠금을 풀어 둔 세션이면 비밀번호 없이 바로 닫는다 */
                if (!session.locked) {
                  endNow()
                  return
                }
                setPw('')
                setErr('')
                setExitOpen(true)
              }}
            >
              <Icon.close className="h-3.5 w-3.5" /> 열람 종료
            </Btn>
          </div>
        </div>
        <div className="border-t border-[#e6e9ee] bg-[#f7f9fb]">
          <div className="mx-auto flex w-full max-w-[1060px] flex-wrap items-center gap-2 px-4 py-1.5 sm:px-6">
            <button
              type="button"
              onClick={() => setTab('bundle')}
              className={cn(
                'rounded-lg px-2.5 py-1 text-[12.5px] font-bold transition',
                tab === 'bundle' ? 'bg-[#1F3A5F] text-white' : 'bg-white text-ink-700 ring-1 ring-ink-200 hover:ring-ink-300',
              )}
            >
              표본 편철
            </button>
            <button
              type="button"
              onClick={() => setTab('items')}
              className={cn(
                'rounded-lg px-2.5 py-1 text-[12.5px] font-bold transition',
                tab === 'items' ? 'bg-[#1F3A5F] text-white' : 'bg-white text-ink-700 ring-1 ring-ink-200 hover:ring-ink-300',
              )}
            >
              지표별 제출 서류
            </button>
            <span className="mx-1 h-4 w-px bg-ink-200" />
            {bundles.map((b) => (
              <span key={b.resident.id} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-[3px] text-[12px] font-semibold text-ink-800 ring-1 ring-ink-200">
                <span className="grid h-4 w-4 place-items-center rounded-full bg-[#1F3A5F] text-[9.5px] font-bold text-white">{b.resident.name.slice(0, 1)}</span>
                {b.resident.name}
                <span className="text-[10.5px] font-medium text-ink-500">{b.resident.grade}</span>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                setDraft(session.sample)
                setPickOpen(true)
              }}
              className="rounded-lg border border-ink-200 bg-white px-2 py-[3px] text-[11.5px] font-bold text-ink-700 hover:border-ink-300"
            >
              표본 다시 고르기
            </button>
            <span className="ml-auto text-[11.5px] font-medium text-ink-600">읽기 전용 — 자료를 고치거나 다른 화면으로 이동할 수 없습니다.</span>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1060px] flex-1 px-3 py-5 sm:px-6">
        {tab === 'bundle' ? (
          bundles.length ? (
            <div className="space-y-4" data-auditor-bundle>
              <PaperCover org={orgName} term={termStr} title="개인 편철 기록 — 표본 수급자" date={fmtKoFull(todayISO())} bundles={bundles} />
              {bundles.map((b) => (
                <div key={b.resident.id} className="space-y-4">
                  <PaperSection bundle={b} />
                  {b.docs.map((d) => (
                    <PaperDoc key={`${b.resident.id}-${d.key}`} doc={d} org={orgName} term={termStr} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="mx-auto max-w-[520px] rounded-2xl bg-white px-6 py-16 text-center ring-1 ring-ink-200">
              <Icon.doc className="mx-auto h-9 w-9 text-ink-500" />
              <div className="mt-3 text-[14px] font-bold text-ink-800">표본 수급자가 없습니다</div>
              <p className="mt-1 text-[13px] text-ink-700">[표본 다시 고르기]에서 수급자를 골라 주세요.</p>
            </div>
          )
        ) : (
          <div className="rounded-2xl bg-white ring-1 ring-ink-200">
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">
              <span className="text-[13.5px] font-bold text-ink-900">지표별 제출 서류</span>
              <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-700">{itemDocs.length}지표</span>
              <span className="ml-auto text-[11.5px] text-ink-600">서류를 누르면 한 개의 PDF로 합쳐 이어서 보여 줍니다.</span>
            </div>
            {itemDocs.length ? (
              <ul className="divide-y divide-ink-100">
                {itemDocs.map((it) => (
                  <li key={it.no} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                    <span className="num grid h-6 min-w-[26px] place-items-center rounded bg-[#1F3A5F] px-1 text-[11.5px] font-bold text-white">{it.no}</span>
                    <span className="min-w-0 flex-1 break-keep text-[13px] font-semibold text-ink-800">{it.title}</span>
                    <span className="text-[11.5px] text-ink-600">서류 {it.files.length}건</span>
                    <Btn variant="soft" onClick={() => setPdfOpen(it.no)}>
                      <Icon.doc className="h-3.5 w-3.5" /> 한 권으로 보기
                    </Btn>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-4 py-12 text-center text-[13px] text-ink-600">제출 서류가 있는 지표가 아직 없습니다.</div>
            )}
          </div>
        )}
      </div>

      <footer className="border-t border-[#d6dbe2] bg-white py-3 text-center text-[11.5px] text-ink-600">
        {orgName} · 평가 대상 기간 {termStr} · 읽기 전용 열람
      </footer>

      {/* 표본 다시 고르기 */}
      <Modal
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        title="표본 수급자 고르기"
        sub={`현원 ${living.length}명 · 평가위원이 보는 표본입니다. 3명을 권장합니다(공생 기준).`}
        size="lg"
        footer={
          <>
            <Btn onClick={() => setPickOpen(false)}>취소</Btn>
            <Btn
              onClick={() => {
                const auto = state.residents
                  .filter((r) => r.status !== '퇴소')
                  .slice()
                  .sort((a, b) => (a.admitDate || '').localeCompare(b.admitDate || ''))
                  .slice(0, 3)
                  .map((r) => r.id)
                setDraft(auto)
              }}
            >
              자동 3명
            </Btn>
            <Btn
              variant="primary"
              disabled={!draft.length}
              onClick={() => {
                setAuditorSample(draft)
                setPickOpen(false)
                window.dispatchEvent(new Event(AUDITOR_EVENT))
              }}
            >
              이 표본으로 보기
            </Btn>
          </>
        }
      >
        <div className="grid gap-1.5 sm:grid-cols-2">
          {living.map((r) => {
            const on = draft.includes(r.id)
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setDraft((p) => (on ? p.filter((x) => x !== r.id) : [...p, r.id]))}
                className={cn(
                  'flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition',
                  on ? 'border-[#1F3A5F] bg-[#EEF3FA]' : 'border-ink-200 bg-white hover:border-ink-300',
                )}
              >
                <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded border', on ? 'border-[#1F3A5F] bg-[#1F3A5F] text-white' : 'border-ink-300 bg-white')}>
                  {on ? <Icon.check className="h-3.5 w-3.5" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold text-ink-900">{r.name}</span>
                  <span className="block text-[11.5px] text-ink-600">
                    {r.grade} · {r.room || '—'} · 입소 {r.admitDate?.replace(/-/g, '.') ?? '—'}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </Modal>

      {/* 열람 종료 — 대표·시설장 비밀번호 */}
      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title="열람 종료"
        sub="평가위원에게 보이던 화면을 닫고 관리자 화면으로 돌아갑니다."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setExitOpen(false)}>취소</Btn>
            <Btn variant="primary" onClick={tryExit} disabled={!pw}>
              종료
            </Btn>
          </>
        }
      >
        <div className="space-y-2.5">
          <div className="rounded-lg bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">
            이 화면은 잠겨 있습니다. 대표(원장) 또는 시설장의 <b>비밀번호</b>를 넣어야 닫힙니다.
          </div>
          <div>
            <div className="mb-1 text-[12.5px] font-semibold text-ink-800">비밀번호</div>
            <Inp type="password" value={pw} onChange={setPw} placeholder="비밀번호" />
            <div className="mt-1 text-[11.5px] text-ink-600">시제품 기본 비밀번호는 0000입니다.</div>
          </div>
          {err ? <div className="rounded-lg bg-danger-50 px-3 py-2 text-[12.5px] font-semibold text-danger-700">{err}</div> : null}
        </div>
      </Modal>

      <PdfBookModal
        open={pdfOpen === 'bundle'}
        onClose={() => setPdfOpen(null)}
        title="표본 편철 — PDF 한 권"
        org={orgName}
        term={termStr}
        filename={`${orgName}_표본편철_${todayISO().replace(/-/g, '')}.pdf`}
        loadParts={bundleParts}
        signers={overlaySigners}
        printPages={printPdfImages}
      />

      {typeof pdfOpen === 'number' ? (
        <PdfBookModal
          open
          onClose={() => setPdfOpen(null)}
          title={`${pdfOpen}번 지표 제출 서류 — PDF 한 권`}
          org={orgName}
          term={termStr}
          filename={`${orgName}_${pdfOpen}번지표_${todayISO().replace(/-/g, '')}.pdf`}
          loadParts={() => itemParts(pdfOpen)}
          signers={overlaySigners}
          printPages={printPdfImages}
        />
      ) : null}

      {/* 인쇄층 — 이 화면에서만 쓰는 종이 */}
      {createPortal(
        <div className="print-layer" aria-hidden="true">
          {printNode}
        </div>,
        document.body,
      )}
    </div>
  )
}

/* 세션이 없는 경우(다른 기기·만료) */
function NoSession({ onEnd }: { onEnd: () => void }) {
  const raw = readAuditorRaw()
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#eceff3] px-4">
      <div className="w-full max-w-[460px] rounded-2xl bg-white p-6 text-center ring-1 ring-ink-200">
        <Icon.alert className="mx-auto h-8 w-8 text-warn-500" />
        <h2 className="mt-2 text-[16px] font-bold text-ink-900">{raw ? '열람 시간이 끝났습니다' : '이 기기에는 열람 세션이 없습니다'}</h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-700">
          {raw
            ? '평가자 열람은 시작한 날 18:00까지입니다. 대표(원장)가 다시 [평가자 모드 시작]을 눌러 주세요.'
            : '평가자 모드는 대표(원장)·시설장이 시작한 브라우저에서만 이어집니다.'}
        </p>
        <Btn variant="primary" className="mt-4" onClick={onEnd}>
          로그인 화면으로
        </Btn>
      </div>
    </div>
  )
}
