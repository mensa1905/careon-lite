import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Inp, Modal } from '../components/ui'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { computeEvalStatus, activeEvalSet, type EvalStatus } from '../lib/evalStatus'
import { todayISO } from '../lib/date'
import { hashPw, DEFAULT_PASSWORD } from '../lib/accounts'
import { hasRole } from '../lib/permissions'
import {
  FIXED_EVAL_TERM,
  evalViewHash,
  finishEvalView,
  inTerm,
  readEvalView,
  readEvalViewRaw,
  remainingText,
  termText,
  type EvalTerm,
  type EvalViewSession,
} from '../lib/evalView'
import { viewerDocOf, viewerListDocOf, viewerSheetOf } from '../lib/evalViewerDocs'
import type { AppState } from '../lib/types'
import type { EvalPrepItem } from '../data/evalPrep'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 공단 평가자 열람 모드
 *  · 대표(원장)가 켜 두면 로그아웃과 무관하게 18:00까지 유지된다.
 *  · 업무 메뉴·계정·수정·삭제·자가 점검·내부 메모가 보이지 않는 제출용 화면이다.
 *  · 종료는 대표(원장) 비밀번호로만 할 수 있다.
 * ──────────────────────────────────────────────────────────── */

const fmtDate = (iso: string) => iso.replace(/-/g, '.')

export function EvalViewer({ onEnd }: { onEnd: () => void }) {
  const { state } = useStore()
  const [tick, setTick] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [proof, setProof] = useState<PreviewDoc[] | null>(null)
  /* 기간 일괄 보기 — 평가 대상 기간(기본 2026-01-01~2027-12-31) 안에서 시작·종료를 지정한다 */
  const [range, setRange] = useState<{ from: string; to: string }>({ from: FIXED_EVAL_TERM.from, to: FIXED_EVAL_TERM.to })
  const [exitOpen, setExitOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const session = readEvalView()

  /* 열람 화면은 주소·뒤로가기로 빠져나가지 못하게 고정한다 */
  useEffect(() => {
    if (!session) return
    const want = evalViewHash(session.id)
    const pin = () => {
      if (window.location.hash !== want) window.history.replaceState(null, '', want)
    }
    pin()
    window.addEventListener('hashchange', pin)
    return () => window.removeEventListener('hashchange', pin)
  }, [session?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  /* 남은 시간 표시 갱신 */
  useEffect(() => {
    const t = window.setInterval(() => setTick((v) => v + 1), 30000)
    return () => window.clearInterval(t)
  }, [])
  void tick

  /* 18:00이 지나면 저절로 닫는다 */
  useEffect(() => {
    if (!session) return
    const left = new Date(session.until.replace(' ', 'T')).getTime() - Date.now()
    if (left <= 0) {
      onEnd()
      return
    }
    const t = window.setTimeout(() => onEnd(), Math.min(left, 2147483000))
    return () => window.clearTimeout(t)
  }, [session, onEnd])

  const set = activeEvalSet(state)
  const items = set.items
  const status = useMemo(() => computeEvalStatus(state, todayISO(), items), [state, items])

  const confirmed = useMemo(() => items.filter((i) => isConfirmed(status[i.no], state, i, session ? { from: session.from, to: session.to } : null)), [items, status, state, session])
  const active = confirmed.find((i) => i.no === selected) ?? confirmed[0]

  const areas = useMemo(() => {
    const list: { area: string; items: EvalPrepItem[] }[] = []
    for (const it of confirmed) {
      const g = list.find((x) => x.area === it.area)
      if (g) g.items.push(it)
      else list.push({ area: it.area, items: [it] })
    }
    return list
  }, [confirmed])

  const points = confirmed.reduce((a, b) => a + b.point, 0)

  const endNow = () => {
    finishEvalView()
    const clean = window.location.pathname + window.location.search
    window.history.replaceState(null, '', clean)
    onEnd()
  }

  /* 이 기기에 열람 세션이 없는 경우 */
  if (!session) return <NoSession onEnd={onEnd} />

  /* 평가 열람도 기간은 고정 — 예전에 시작한 열람 세션이 남아 있어도 2026-01-01 ~ 2027-12-31 로 본다 */
  const term: EvalTerm = FIXED_EVAL_TERM
  const viewTerm: EvalTerm = { from: range.from || term.from, to: range.to || term.to }
  const left = remainingText(session.until)

  const tryExit = () => {
    const heads = state.staff.filter((s) => hasRole(s, '대표') && !s.locked && s.pwHash)
    const ok = heads.some((h) => hashPw(pw) === h.pwHash)
    if (!ok) {
      setErr('대표(원장) 비밀번호가 맞지 않습니다.')
      return
    }
    endNow()
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F5F6F8]">
      {/* 머리 — 기관·기간·남은 시간·종료. 업무 메뉴·계정 전환은 없다 */}
      <header className="sticky top-0 z-20 border-b border-ink-200 bg-white">
        <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#1F3A5F] text-white">
            <Icon.doc className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <b className="text-[15px] font-extrabold tracking-tight text-ink-900">{session.orgName}</b>
              <span className="rounded-md bg-[#E8EEF6] px-1.5 py-[1px] text-[11.5px] font-extrabold text-[#1F3A5F]">
                공단 평가자 열람
              </span>
            </div>
            <div className="text-[12px] font-medium text-ink-700">
              장기요양기관 평가 자료 · 대상 기간 <b className="num text-ink-700">{termText(term)}</b>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-700">
              <span className="font-semibold">일괄 보기 기간</span>
              <input
                type="date"
                value={range.from}
                min={term.from}
                max={term.to}
                onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                className="num rounded border border-ink-200 px-1.5 py-0.5 text-[11.5px]"
              />
              <span>~</span>
              <input
                type="date"
                value={range.to}
                min={term.from}
                max={term.to}
                onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                className="num rounded border border-ink-200 px-1.5 py-0.5 text-[11.5px]"
              />
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-1.5 text-[12.5px] font-semibold text-ink-800 sm:flex">
              <Icon.clock className="h-3.5 w-3.5 text-ink-600" />
              열람 가능 ~ {session.until.slice(11)} · {left}
            </span>
            <Btn onClick={() => { setPw(''); setErr(''); setExitOpen(true) }}>
              <Icon.close className="h-3.5 w-3.5" /> 열람 모드 종료
            </Btn>
          </div>
        </div>
        <div className="border-t border-ink-100 bg-[#F8FAFC] px-4 py-1.5 text-[12px] text-ink-700 sm:px-6">
          이 화면은 평가 대상 기간 안에 <b className="text-ink-700">확정·완료된 지표</b>와 그 증빙만 보여 줍니다. 자료를 수정하거나 다른 메뉴로 이동할 수 없습니다.
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-4 sm:px-6">
        {/* 요약 */}
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <SummaryCard className="col-span-2 sm:col-span-1" label="평가 대상 기간" value={termText(term)} sub={`${Math.round((new Date(term.to).getTime() - new Date(term.from).getTime()) / 86400000 / 365)}년 단위`} />
          <SummaryCard label="확정 지표" value={`${confirmed.length}지표`} sub={`전체 ${items.length}지표 중 확정`} />
          <SummaryCard label="확정 배점" value={`${points}점`} sub={`전체 ${items.reduce((a, b) => a + b.point, 0)}점 중`} />
        </div>

        {confirmed.length === 0 ? (
          <div className="rounded-2xl border border-ink-200 bg-white px-6 py-16 text-center">
            <Icon.doc className="mx-auto h-9 w-9 text-ink-500" />
            <div className="mt-3 text-[14px] font-bold text-ink-700">이 기간에 확정된 지표가 없습니다.</div>
            <p className="mt-1 text-[13px] text-ink-700">평가 대상 기간({termText(term)}) 안에 확정된 지표만 표시됩니다.</p>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-[308px_minmax(0,1fr)]">
            {/* 지표 목록 */}
            <aside className="max-h-[46vh] overflow-y-auto rounded-2xl border border-ink-200 bg-white lg:sticky lg:top-[108px] lg:max-h-[calc(100dvh-128px)]">
              <div className="flex items-center justify-between border-b border-ink-100 px-3.5 py-2.5">
                <span className="text-[13px] font-bold text-ink-800">확정 지표 목록</span>
                <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-800">{confirmed.length}</span>
              </div>
              {areas.map((g) => (
                <div key={g.area} className="border-b border-ink-100 last:border-b-0">
                  <div className="flex items-center justify-between bg-[#F8FAFC] px-3.5 py-1.5">
                    <span className="text-[12px] font-bold text-[#1F3A5F]">{g.area}</span>
                    <span className="num text-[11px] font-semibold text-ink-600">{g.items.length}지표</span>
                  </div>
                  <ul className="divide-y divide-ink-100">
                    {g.items.map((it) => {
                      const on = active?.no === it.no
                      return (
                        <li key={it.no}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(it.no)
                              if (window.innerWidth < 1024) {
                                window.setTimeout(() => {
                                  const el = document.getElementById('eval-detail')
                                  if (!el) return
                                  const top = el.getBoundingClientRect().top + window.scrollY - 104
                                  window.scrollTo({ top, behavior: 'smooth' })
                                }, 60)
                              }
                            }}
                            className={cn(
                              'flex w-full items-start gap-2 px-3 py-2 text-left transition',
                              on ? 'bg-[#EEF3FA]' : 'hover:bg-ink-50',
                            )}
                          >
                            <span
                              className={cn(
                                'num mt-[1px] grid h-5 min-w-[22px] shrink-0 place-items-center rounded px-1 text-[11.5px] font-extrabold',
                                on ? 'bg-[#1F3A5F] text-white' : 'bg-ink-100 text-ink-800',
                              )}
                            >
                              {it.no}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={cn('block text-[13px] leading-snug', on ? 'font-bold text-ink-900' : 'font-semibold text-ink-700')}>{it.title}</span>
                              <span className="block text-[11.5px] text-ink-600">{it.point}점 · {it.cycle}</span>
                            </span>
                            {on ? <Icon.chevron className="mt-1 h-3.5 w-3.5 shrink-0 text-[#1F3A5F]" /> : null}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </aside>

            {/* 지표 상세 */}
            <main id="eval-detail" className="min-w-0 rounded-2xl border border-ink-200 bg-white">
              {active ? (
                <>
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 border-b border-ink-100 px-4 py-3 sm:px-5">
                    <span className="num grid h-8 min-w-[34px] place-items-center rounded-lg bg-[#1F3A5F] px-1.5 text-[13px] font-extrabold text-white">{active.no}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-extrabold text-ink-900">{active.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-700">
                        <span>{active.area}</span>
                        <span className="text-ink-500">·</span>
                        <span>{active.sub}</span>
                        <span className="text-ink-500">·</span>
                        <span className="num font-bold text-ink-700">{active.point}점</span>
                        <span className="text-ink-500">·</span>
                        <span>{active.cycle}</span>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F5EE] px-2 py-[3px] text-[12px] font-bold text-[#157347]">
                      <Icon.check className="h-3.5 w-3.5" /> 확정
                    </span>
                  </div>

                  <div className="grid min-w-0 gap-2.5 px-4 py-3 sm:grid-cols-2 sm:px-5">
                    <div className="min-w-0 rounded-xl border border-ink-200 bg-[#FBFCFD] px-3 py-2.5 sm:col-span-2">
                      <div className="text-[11.5px] font-bold text-[#1F3A5F]">평가 기준</div>
                      <div className="mt-1 text-[13.5px] leading-relaxed text-ink-800">{active.check}</div>
                    </div>
                    <div className="min-w-0 rounded-xl border border-ink-200 bg-[#FBFCFD] px-3 py-2.5">
                      <div className="text-[11.5px] font-bold text-[#1F3A5F]">확인 방법 · 배점</div>
                      <div className="mt-1 text-[13px] leading-relaxed text-ink-800">
                        {active.how} · <b className="num">{active.point}점</b> · {active.cycle}
                      </div>
                    </div>
                    <div className="min-w-0 rounded-xl border border-ink-200 bg-[#FBFCFD] px-3 py-2.5">
                      <div className="text-[11.5px] font-bold text-[#1F3A5F]">필수 증빙 서류</div>
                      <div className="mt-1 text-[13px] leading-relaxed text-ink-800">{active.docs}</div>
                    </div>

                    <div className="min-w-0 overflow-hidden rounded-xl border border-ink-200 sm:col-span-2">
                      <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2">
                        <span className="text-[12.5px] font-bold text-ink-800">확정된 기록</span>
                        <span className="text-[11.5px] text-ink-600">{active.how} · {active.cycle}</span>
                      </div>
                      <div className="px-3 pt-2 text-[11.5px] text-ink-600 lg:hidden">표를 옆으로 넘기면 나머지 항목을 볼 수 있습니다.</div>
                      <div className="overflow-x-auto">
                        <RecordTable item={active} />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 px-4 py-3 sm:px-5">
                    <Btn variant="primary" onClick={() => setProof([viewerDocOf(state, active, term)])}>
                      <Icon.print className="h-4 w-4" /> 이 지표 미리보기 · 출력
                    </Btn>
                    <Btn onClick={() => setProof([viewerListDocOf(state, confirmed, term)])}>
                      <Icon.doc className="h-4 w-4" /> 확정 지표 목록 출력
                    </Btn>
                    <Btn
                      variant="soft"
                      onClick={() => setProof(confirmed.map((it) => viewerDocOf(state, it, viewTerm)))}
                      title="지정한 시작일~종료일 기간의 확정 자료 전체를 한 번에 엽니다"
                    >
                      <Icon.doc className="h-4 w-4" /> 기간 일괄 보기 ({confirmed.length}지표)
                    </Btn>
                    <span className="ml-auto text-[11.5px] text-ink-600">
                      평가 대상 기간 {termText(term)} · {fmtDate(term.from)} 이후 확정 자료
                    </span>
                  </div>
                </>
              ) : null}
            </main>
          </div>
        )}
      </div>

      <DocPreviewModal
        open={proof !== null}
        onClose={() => setProof(null)}
        docs={proof ?? []}
        title="평가 자료 미리보기"
        sub="확정된 자료를 화면에서 확인하고 인쇄하거나 PDF로 저장합니다."
      />

      {/* 열람 모드 종료 — 대표(원장) 비밀번호 확인 */}
      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title="열람 모드 종료"
        sub="평가자에게 보여 주던 화면을 닫습니다. 대표(원장)만 종료할 수 있습니다."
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
            종료하면 열람 화면이 바로 닫힙니다. 대표(원장) 계정의 <b className="text-ink-800">비밀번호</b>를 입력해 주세요.
          </div>
          <div>
            <div className="mb-1 text-[12.5px] font-semibold text-ink-800">대표(원장) 비밀번호</div>
            <Inp type="password" value={pw} onChange={setPw} placeholder="비밀번호" />
            <div className="mt-1 text-[11.5px] text-ink-600">시제품 기본 비밀번호는 0000입니다.</div>
          </div>
          {err ? <div className="rounded-lg bg-danger-50 px-3 py-2 text-[12.5px] font-semibold text-danger-700">{err}</div> : null}
        </div>
      </Modal>
    </div>
  )
}

/* ───────── 확정 판정 — 기간 안에 끝난 지표만 ───────── */
function isConfirmed(st: EvalStatus | undefined, state: AppState, item: EvalPrepItem, term: EvalTerm | null) {
  if (!st) return false
  const done = st.verdict === '충족' || (st.verdict === '현장 확인' && !!st.checked)
  if (!done) return false
  if (!term) return true
  const check = state.evalChecks[String(item.no)]
  const when = st.last ?? check?.date
  if (!when) return true
  return inTerm(when, term)
}

/* ───────── 확정 기록 표 — 판정 사유·메모 없이 기록만 ───────── */
function RecordTable({ item }: { item: EvalPrepItem }) {
  const { state } = useStore()
  const sheet = useMemo(() => viewerSheetOf(state, item), [state, item])
  return (
    <table className="w-full min-w-[520px] border-collapse text-left">
      <thead>
        <tr className="border-b border-ink-200 bg-[#F8FAFC] text-[11.5px] text-ink-700">
          {sheet.head.map((h) => (
            <th key={h} className="px-2.5 py-1.5 font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sheet.rows.length ? (
          sheet.rows.map((r, i) => (
            <tr key={i} className="border-b border-ink-100 text-[12.5px] text-ink-700">
              {r.map((c, j) => (
                <td key={j} className="px-2.5 py-1.5">
                  {c}
                </td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={sheet.head.length} className="px-2.5 py-6 text-center text-[12.5px] text-ink-600">
              기록 없음
            </td>
          </tr>
        )}
      </tbody>
    </table>
  )
}

/* ───────── 세션이 없는 경우(다른 기기·만료) ───────── */
function NoSession({ onEnd }: { onEnd: () => void }) {
  const raw = readEvalViewRaw()
  const expired = !!raw
  const back = () => {
    finishEvalView()
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    onEnd()
  }
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#F5F6F8] px-4">
      <div className="w-full max-w-[460px] rounded-2xl border border-ink-200 bg-white p-6 text-center">
        <Icon.alert className="mx-auto h-8 w-8 text-warn-500" />
        <h2 className="mt-2 text-[16px] font-bold text-ink-900">
          {expired ? '열람 시간이 끝났습니다' : '이 기기에는 열람 세션이 없습니다'}
        </h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-700">
          {expired
            ? '평가자 열람은 시작한 날 18:00까지입니다. 대표(원장)가 다시 [평가 열람 모드 시작]을 눌러 주세요.'
            : '열람 모드는 대표(원장)가 시작한 브라우저에서만 이어집니다. 이 기기(브라우저)에는 저장된 평가 자료도 함께 있어야 합니다.'}
        </p>
        <Btn variant="primary" className="mt-4" onClick={back}>
          로그인 화면으로
        </Btn>
      </div>
    </div>
  )
}

function SummaryCard({ label, value, sub, className }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div className={cn('rounded-xl border border-ink-200 bg-white px-3.5 py-2.5', className)}>
      <div className="text-[11.5px] font-bold text-ink-600">{label}</div>
      <div className="num mt-0.5 text-[16px] font-extrabold text-ink-900">{value}</div>
      {sub ? <div className="text-[11.5px] text-ink-600">{sub}</div> : null}
    </div>
  )
}
