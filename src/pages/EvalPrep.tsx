import { Fragment, useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Card, CardHead, Icon, Inp, Modal } from '../components/ui'
import { menuText } from '../data/catalog'
import { type EvalPrepItem } from '../data/evalPrep'
import { EVAL_SETS, SET_ORDER, EVAL_SOURCE_NOTE, setSummary } from '../data/evalSets'
import { computeEvalStatus, summarize, activeEvalSet, orgFacilityTypes, type EvalStatus, type Verdict } from '../lib/evalStatus'
import { fmtKo, fmtKoFull, nowStamp, todayISO } from '../lib/date'
import { PrintPage, PrintSection, PrintTable } from '../components/PrintDocs'
import { cn } from '../lib/cn'
import { PageHead } from '../components/PageHead'
import { EVAL_VIEW_EVENT, evalTermOf, evalViewHash, evalViewUntilLabel, startEvalView, takeEvalViewStart, termText } from '../lib/evalView'
import { defaultSample, sampleBasisText, startAuditor, takeAuditorStart } from '../lib/auditor'
import { hasRole, meOf } from '../lib/permissions'
import { manualFallback, manualOf, type ManualItem } from '../data/evalManual'
import { formOf, selfFormOf, type EvalFormDef } from '../data/evalForms'
import { EvalItemPanel } from '../components/EvalItemPanel'
import { EvalFormWriteModal, type WriteTarget } from '../components/EvalFormWrite'
import { SignTaskRequestModal, type SignTaskDoc } from '../components/SignTask'
import { EvalFormIssueModal } from '../components/EvalFormIssue'
import { EvalResultViewModal } from '../components/EvalResultView'
import { subChecksOf } from '../lib/evalForms'
import { kickBoard, takeEvalOpen } from '../lib/evalKicks'
import { scoreBoard } from '../lib/evalScore'
import type { EvalKick } from '../data/evalKicks'
import { staffName } from '../lib/office'

/* ────────────────────────────────────────────────────────────
 * 10-11 평가 서류 — 실버케어투데이 '평가 준비'와 같은 양식지 구조
 *   목록(부족 우선) → 그 줄 아래 펼침 패널 → 클릭·클릭·클릭으로 확인·작성·출력
 *   · 지표 정의·하위 점검·서류는 data/evalManual.ts(공동생활가정 40지표)
 *   · 서식(42종 + 자체 서식)은 data/evalForms.ts
 * ──────────────────────────────────────────────────────────── */

type Filter = 'short' | 'field' | 'all' | 'going'

const STATUS_STYLE: Record<Verdict, string> = {
  충족: 'bg-brand-50 text-brand-700 ring-brand-200',
  부족: 'bg-danger-50 text-danger-700 ring-danger-200',
  주의: 'bg-warn-50 text-warn-700 ring-warn-200',
  '진행 중': 'bg-ink-100 text-ink-800 ring-ink-200',
  '현장 확인': 'bg-manual-50 text-manual-700 ring-manual-200',
}

function StatusPill({ st }: { st: EvalStatus }) {
  if (st.verdict === '충족')
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-[2px] text-[11.5px] font-bold text-brand-700 ring-1 ring-brand-200">
        <Icon.check className="h-3 w-3" /> 충족
      </span>
    )
  if (st.verdict === '부족')
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-danger-50 px-2 py-[2px] text-[11.5px] font-bold text-danger-700 ring-1 ring-danger-200">
        <span className="h-1.5 w-1.5 rounded-full bg-danger-500" /> 부족 {st.count || 1}
      </span>
    )
  if (st.verdict === '주의')
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-warn-50 px-2 py-[2px] text-[11.5px] font-bold text-warn-700 ring-1 ring-warn-200">
        <span className="h-1.5 w-1.5 rounded-full bg-warn-500" /> 주의 {st.count || 1}
      </span>
    )
  if (st.verdict === '현장 확인')
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-manual-50 px-2 py-[2px] text-[11.5px] font-bold text-manual-700 ring-1 ring-manual-200">
        {st.checked ? '점검 완료' : '현장 확인'}
      </span>
    )
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-2 py-[2px] text-[11.5px] font-bold text-ink-800 ring-1 ring-ink-200">진행 중</span>
  )
}

const manualOfItem = (item: EvalPrepItem): ManualItem =>
  manualOf(item.no) ?? manualFallback({ no: item.no, title: item.title, cycle: item.cycle, docs: item.docs, check: item.check, basis: item.basis })

export function EvalPrepPage() {
  const { state, update, go, setRid, printDoc, setFlash } = useStore()
  /* 처음 열면 전체 40지표가 빠짐없이 보인다 — 좁혀 볼 때만 부족·진행 중·현장 확인 */
  const [filter, setFilter] = useState<Filter>('all')
  const [openNo, setOpenNo] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [detailOpen, setDetailOpen] = useState(false)
  const [pastOpen, setPastOpen] = useState(false)
  const [fieldOpen, setFieldOpen] = useState(false)
  const [printMenu, setPrintMenu] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [targetOpen, setTargetOpen] = useState(false)
  const [targetDraft, setTargetDraft] = useState(state.evalTarget)
  const [setOpen, setSetOpen] = useState(false)

  /* 홈 대시보드의 '감점 위험'을 누르고 들어오면 그 지표를 바로 펼친다 */
  useEffect(() => {
    const no = takeEvalOpen()
    if (no) {
      setFilter('all')
      setOpenNo(no)
    }
  }, [])

  /* 좌측 사이드바 [공단 평가자 열람 모드]로 들어오면 시작 창을 바로 연다(2026-12-07 지시) */
  useEffect(() => {
    if (takeEvalViewStart()) setStartOpen(true)
  }, [])

  /* 서류 쓰기 · 공단서식 양식 출력 */
  const [writeTarget, setWriteTarget] = useState<WriteTarget | null>(null)
  const [issueTarget, setIssueTarget] = useState<{ form: EvalFormDef; itemNo: number } | null>(null)
  const [issueInitial, setIssueInitial] = useState<{ period: string; rid?: string; values: Record<string, string> } | undefined>(undefined)
  const [issueSeq, setIssueSeq] = useState(0)
  /* [결과 보기] — 첨부·체크 중심 서식의 통합 미리보기(계획 → 결과 → 보고서 → 확인 사항) */
  const [resultTarget, setResultTarget] = useState<{ form: EvalFormDef; itemNo: number; title: string; verdict: string } | null>(null)
  /* 열람 및 서명 요청 — 평가 서류(49 근골격계·50 교육·8 운영위원회)에서 바로 */
  const [reqTask, setReqTask] = useState<SignTaskDoc | null>(null)

  /* 자가 점검 */
  const [checkNo, setCheckNo] = useState<number | null>(null)
  const [checkDate, setCheckDate] = useState(todayISO())
  const [checkVerdict, setCheckVerdict] = useState<'잘 됨' | '고칠 것 있음'>('잘 됨')
  const [checkMemo, setCheckMemo] = useState('')

  /* 평가자 열람 모드 */
  const term = evalTermOf(state)
  const me = meOf(state)
  const isRep = hasRole(me, '대표')
  /* 평가자 전용 모드 — 대표(원장)·시설장이 연다 */
  const canAuditor = isRep || hasRole(me, '시설장')
  const [auditorOpen, setAuditorOpen] = useState(false)
  const [auditorSample, setAuditorSample] = useState<string[]>([])
  const [auditorLocked, setAuditorLocked] = useState(true)
  const [startOpen, setStartOpen] = useState(false)
  const [autoLogout, setAutoLogout] = useState(true)

  const today = todayISO()
  const set = activeEvalSet(state)
  const items = set.items
  const orgTypes = orgFacilityTypes(state)
  const isOrgSet = orgTypes.includes(set.key)
  const status = useMemo(() => computeEvalStatus(state, today, items), [state, today, items])
  const sum = useMemo(() => summarize(status, items), [status, items])
  const kicks = useMemo(() => kickBoard(state, today, items), [state, today, items])
  /* 지금 예상 점수 / 100점 — 만점 컷라인 기준으로 기준별 배점을 더한다 (2026-12-13 A안) */
  const board = useMemo(() => scoreBoard(state, today, items, status), [state, today, items, status])

  const dday = Math.round((new Date(state.evalTarget).getTime() - new Date(today).getTime()) / 86400000)

  const lists = useMemo(() => {
    const short = items.filter((i) => status[i.no].verdict === '부족')
    const warn = items.filter((i) => status[i.no].verdict === '주의')
    const going = items.filter((i) => status[i.no].verdict === '진행 중')
    const field = items.filter((i) => status[i.no].verdict === '현장 확인')
    return { short, warn, going, field, all: items }
  }, [status, items])

  const activeFilter: Filter = filter

  /* 목록 — 부족은 기한 지난 순, 전체는 번호 순 */
  const shown = useMemo(() => {
    const rank = (i: EvalPrepItem) => {
      const v = status[i.no].verdict
      return v === '부족' ? 0 : v === '주의' ? 1 : v === '진행 중' ? 2 : 3
    }
    const base = (activeFilter === 'short' ? lists.short : activeFilter === 'field' ? lists.field : activeFilter === 'going' ? lists.going : lists.all).filter((i) =>
      q.trim() ? `${i.no} ${i.title} ${i.cycle} ${i.docs} ${manualOfItem(i).subs.map((s) => s.t).join(' ')}`.includes(q.trim()) : true,
    )
    if (activeFilter === 'all') return [...base].sort((a, b) => a.no - b.no)
    return [...base].sort((a, b) => {
      const d = rank(a) - rank(b)
      if (d) return d
      return (status[a.no].due ?? '9999').localeCompare(status[b.no].due ?? '9999') || a.no - b.no
    })
  }, [activeFilter, lists, q, status])

  const proofRows = (kind: '확인표만' | '증빙 묶음') => {
    update((d) => {
      d.evalPrints = [{ id: `p${Date.now()}`, at: nowStamp(), kind, by: d.settings.author }, ...d.evalPrints].slice(0, 30)
    })
    const rows = items.map((i) => {
      const st = status[i.no]
      const m = manualOfItem(i)
      return [
        String(i.no),
        i.title,
        m.period,
        i.how,
        String(i.point),
        st.verdict + (st.count && (st.verdict === '부족' || st.verdict === '주의') ? ` ${st.count}` : ''),
        st.note,
        kind === '증빙 묶음' ? `${m.docs} · ${m.ledger}` : menuText(i.menuKey, i.menu),
      ]
    })
    printDoc(
      <PrintPage
        title="평가 서류 확인표"
        sub={`아름다운요양원(${set.label}) · ${items.length}지표 ${sum.pointTotal}점 · 출력일 ${fmtKoFull(today)} · ${kind === '증빙 묶음' ? '증빙 목록 포함' : '확인표'}`}
      >
        <PrintSection title="준비 현황">
          전체 {sum.total}지표 중 충족 {sum.done} · 부족 {sum.short} · 주의 {sum.warn} · 진행 중 {sum.going} · 현장 확인 {sum.field} · 준비율{' '}
          {sum.pct}% ({sum.pointDone}/{sum.pointTotal}점) · 지금 예상 {board.earned}/{board.total}점
        </PrintSection>
        <PrintSection title="지표별 확인 결과">
          <PrintTable
            head={['번호', '지표', '주기', '확인방법', '배점', '판정', '근거·사유', kind === '증빙 묶음' ? '증빙' : '화면']}
            rows={rows}
          />
        </PrintSection>
        <PrintSection title="확인 필요">
          <PrintTable
            head={['번호', '지표', '판정', '사유']}
            rows={items
              .filter((i) => ['부족', '주의'].includes(status[i.no].verdict))
              .map((i) => [String(i.no), i.title, status[i.no].verdict, status[i.no].note])}
          />
        </PrintSection>
      </PrintPage>,
    )
    setPrintMenu(false)
    setFlash(kind === '증빙 묶음' ? '확인표와 증빙 목록을 출력하고 출력 기록에 남겼습니다.' : '확인표를 출력하고 출력 기록에 남겼습니다.')
  }

  const openAuditor = () => {
    setAuditorSample(defaultSample(state))
    setAuditorLocked(true)
    setAuditorOpen(true)
  }

  const beginAuditor = () => {
    startAuditor(state, me?.name ?? '대표', auditorSample.length ? auditorSample : defaultSample(state), auditorLocked)
    setAuditorOpen(false)
  }

  /* 왼쪽 사이드바 [평가자 전용 모드]로 들어오면 시작 창을 바로 연다 */
  useEffect(() => {
    if (takeAuditorStart()) {
      setAuditorSample(defaultSample(state))
      setAuditorLocked(true)
      setAuditorOpen(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const beginView = () => {
    const s = startEvalView(state, me?.name ?? '대표', autoLogout)
    if (autoLogout) {
      update((d) => {
        d.session = { userId: d.session?.userId ?? '' }
      })
    }
    setStartOpen(false)
    window.history.replaceState(null, '', evalViewHash(s.id))
    window.dispatchEvent(new Event(EVAL_VIEW_EVENT))
  }

  const saveCheck = () => {
    if (checkNo === null) return
    update((d) => {
      d.evalChecks[String(checkNo)] = { date: checkDate, verdict: checkVerdict, memo: checkMemo, author: d.settings.author, savedAt: nowStamp() }
    })
    setCheckNo(null)
    setCheckMemo('')
    setFlash('현장 확인 자가 점검을 남겼습니다.')
  }

  const openCheck = (no: number) => {
    const saved = state.evalChecks[String(no)]
    setCheckNo(no)
    setCheckDate(saved?.date ?? todayISO())
    setCheckVerdict(saved?.verdict ?? '잘 됨')
    setCheckMemo(saved?.memo ?? '')
  }

  const jump = (item: EvalPrepItem, rid?: string) => {
    if (rid) setRid(rid)
    if (item.menuKey) go(item.menuKey)
    else setFlash('이 지표는 연결된 기록 화면이 없어, 아래 서류 양식지로 남깁니다.')
  }

  const openWrite = (item: EvalPrepItem, form: EvalFormDef) => {
    const m = manualOfItem(item)
    const siblings = [
      ...m.forms.map(formOf).filter((f): f is EvalFormDef => !!f),
      ...[selfFormOf(item.no)].filter((f): f is EvalFormDef => !!f),
    ].filter((f, idx, arr) => arr.findIndex((x) => x.no === f.no) === idx)
    setWriteTarget({ form, itemNo: item.no, siblings })
  }

  /** 킥의 '칸으로' — 서식이 있으면 그 쓰기 창, 없으면 연결 화면 */
  const kickGo = (item: EvalPrepItem, kick: EvalKick) => {
    if (kick.go.form) {
      const form = formOf(kick.go.form)
      if (form) {
        openWrite(item, form)
        return
      }
    }
    if (kick.go.menu && kick.go.menu !== 'evalPrep') {
      go(kick.go.menu)
      return
    }
    setFlash(`이 킥은 ${manualOfItem(item).ledger}에서 직접 확인합니다.`)
  }

  const openIssue = (itemNo: number, form: EvalFormDef, initial?: { period: string; rid?: string; values: Record<string, string> }) => {
    setIssueSeq((n) => n + 1)
    setIssueInitial(initial)
    setIssueTarget({ form, itemNo })
  }

  const checkItem = checkNo !== null ? items.find((i) => i.no === checkNo) : undefined

  const fieldDone = lists.field.filter((i) => status[i.no].checked).length

  return (
    <>
      <PageHead
        no="10-11"
        title="평가 서류"
        desc={
          <>
            {set.source} <b className="num text-ink-700">{items.length}지표·{sum.pointTotal}점</b>
          </>
        }
        actions={
          <>
            <button
              onClick={() => {
                setTargetDraft(state.evalTarget)
                setTargetOpen(true)
              }}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2.5 text-[13px] font-semibold text-ink-800 transition hover:bg-ink-50"
            >
              <Icon.clock className="h-3.5 w-3.5 text-ink-600" /> 평가 예정일 {fmtKo(state.evalTarget)}
              <span className={cn('num rounded px-1 text-[12px] font-bold', dday < 0 ? 'bg-danger-50 text-danger-600' : 'bg-brand-50 text-brand-700')}>
                {dday < 0 ? `D+${-dday}` : dday === 0 ? 'D-day' : `D-${dday}`}
              </span>
            </button>
            <div className="relative">
              <Btn variant="primary" onClick={() => setPrintMenu((v) => !v)}>
                <Icon.print className="h-4 w-4" /> 출력 <Icon.chevronDown className="h-3.5 w-3.5" />
              </Btn>
              {printMenu ? (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setPrintMenu(false)} />
                  <div className="absolute right-0 z-40 mt-1 w-[232px] overflow-hidden rounded-xl border border-ink-200 bg-white py-1 shadow-lift">
                    <button onClick={() => proofRows('확인표만')} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13.5px] font-semibold text-ink-700 hover:bg-ink-50">
                      <Icon.doc className="h-4 w-4 text-ink-600" /> 평가 준비 확인표 출력
                    </button>
                    <button onClick={() => proofRows('증빙 묶음')} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13.5px] font-semibold text-ink-700 hover:bg-ink-50">
                      <Icon.print className="h-4 w-4 text-ink-600" /> 증빙 함께 묶어 출력
                    </button>
                    <button onClick={() => { setPrintMenu(false); setDetailOpen(true) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13.5px] font-semibold text-ink-700 hover:bg-ink-50">
                      <Icon.grid className="h-4 w-4 text-ink-600" /> 자세히 (표 한 장)
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </>
        }
      />

      {/* 요약 — 케어온 카드형 현황 */}
      <Card className="mb-3">
        <CardHead
          icon={<Icon.grid className="h-4 w-4" />}
          title={<>{set.label} 정기평가 <b className="num">{items.length}</b>지표</>}
          sub={`${sum.pointTotal}점 만점 · 지금 예상 ${board.earned}점 · 앱 기록은 자동, 나머지는 현장·면담·외부 서류로 확인`}
        />
        <div className="grid grid-cols-2 gap-2 px-3 py-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatTile tone="brand" label="예상 점수" value={board.earned} unit={`/${board.total}점`} bar={board.total ? (board.earned / board.total) * 100 : 0} />
          <StatTile tone="ok" label="준비율" value={`${sum.pct}%`} unit={`${sum.done}/${sum.total}지표`} bar={sum.pct} />
          <StatTile tone="ok" label="충족" value={sum.done} unit={`/${sum.total}지표`} />
          <StatTile tone="danger" label="부족" value={sum.short} unit="지표" hint="눌러서 모아 보기" onClick={() => setFilter('short')} />
          <StatTile tone="warn" label="주의" value={sum.warn} unit="지표" hint="기한이 가까운 지표" />
          <StatTile tone="block" label="충족 차단 킥" value={kicks.blockedKicks} unit="건" hint={`미확인 ${kicks.openKicks}건`} />
        </div>
        <div className="space-y-1 border-t border-ink-100 px-3 py-2">
          {kicks.top.length ? (
            kicks.top.slice(0, 2).map((k) => (
              <button
                key={k.item}
                onClick={() => {
                  setFilter('all')
                  setOpenNo(k.item)
                }}
                className="flex w-full items-center gap-2 rounded-lg border border-danger-200 bg-danger-50/70 px-2.5 py-1.5 text-left transition hover:bg-danger-50"
              >
                <span className="num grid h-5 w-5 shrink-0 place-items-center rounded bg-danger-600 text-[11.5px] font-extrabold text-white">{k.item}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold text-danger-800">
                  {k.title} <span className="font-semibold text-danger-600">({k.point}점)</span> — {k.reason}
                </span>
                <Icon.chevron className="h-3.5 w-3.5 shrink-0 text-danger-400" />
              </button>
            ))
          ) : (
            <div className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[12.5px] font-semibold text-brand-800">
              충족을 막는 킥이 없습니다. 남은 미확인 {kicks.openKicks}건만 확인하면 됩니다.
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink-100 bg-ink-50/60 px-3 py-1.5 text-[11.5px] text-ink-700">
          <span>
            진행 중 <b className="num text-ink-700">{sum.going}</b>
          </span>
          <span className="text-ink-500">·</span>
          <span>
            현장 확인 <b className="num text-ink-700">{sum.field}</b> (자가 점검 {fieldDone}건 완료)
          </span>
          <span className="text-ink-500">·</span>
          <span>
            ‘진행 중’은 이번 기간이 남은 지표, 끝나기 7일 전부터 <b className="text-warn-600">주의</b>
          </span>
          <span className="ml-auto rounded bg-white px-1.5 py-[1px] font-bold text-ink-700 ring-1 ring-ink-200">2025년 평가 기준</span>
        </div>
      </Card>

      {/* 필터 · 검색 */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-ink-200 bg-ink-100/70 p-1">
          {(
            [
              ['all', '전체', items.length],
              ['short', '부족', lists.short.length],
              ['going', '진행 중', lists.going.length],
              ['field', '현장 확인', lists.field.length],
            ] as const
          ).map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={activeFilter === key}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-bold transition',
                activeFilter === key ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-800 hover:bg-white hover:text-ink-900',
              )}
            >
              {label}
              <span className={cn('num text-[11.5px]', activeFilter === key ? 'text-white/80' : 'text-ink-600')}>{n}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="지표·서류 검색"
              className="h-8 w-[180px] rounded-lg border border-ink-200 bg-white pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
            />
          </div>
          <button
            onClick={() => setDetailOpen(true)}
            className="flex h-8 items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 text-[12.5px] font-semibold text-ink-800 hover:bg-ink-50"
          >
            <Icon.grid className="h-3.5 w-3.5 text-ink-600" /> 자세히
          </button>
          <button
            onClick={() => setPastOpen(true)}
            className="flex h-8 items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 text-[12.5px] font-semibold text-ink-800 hover:bg-ink-50"
          >
            <Icon.history className="h-3.5 w-3.5 text-ink-600" /> 지난 기간 빠진 것
          </button>
        </div>
      </div>

      {/* 현장 확인 자가 점검 */}
      {lists.field.length ? (
        <Card className="mb-3">
          <button onClick={() => setFieldOpen((v) => !v)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left">
            <span className="text-[13.5px] font-bold text-ink-800">현장 확인 자가 점검</span>
            <span className="rounded-md bg-ink-100 px-1.5 py-[1px] text-[11.5px] font-bold text-ink-700">
              {fieldDone}/{lists.field.length}
            </span>
            <span className="hidden text-[12px] text-ink-600 sm:inline">앱 기록으로 볼 수 없는 지표를 우리 기관이 직접 점검하고 남깁니다.</span>
            <Icon.chevronDown className={cn('ml-auto h-4 w-4 text-ink-600 transition', fieldOpen && 'rotate-180')} />
          </button>
          {fieldOpen ? (
            <div className="grid gap-1 border-t border-ink-100 px-3 py-2 sm:grid-cols-2">
              {lists.field.map((item) => {
                const saved = state.evalChecks[String(item.no)]
                const st = status[item.no]
                const sub = subChecksOf(state, manualOfItem(item))
                return (
                  <div key={item.no} className="flex items-center gap-2 rounded-lg border border-ink-100 px-2 py-1.5">
                    <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-md bg-ink-100 text-[12px] font-bold text-ink-800">{item.no}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-ink-800">{item.title}</span>
                      <span className="block truncate text-[11.5px] text-ink-600">
                        {saved ? `최근 점검 ${fmtKo(saved.date)} · ${saved.verdict}` : '점검 기록 없음'} · 필수 확인사항 {sub.done + sub.na}/{sub.total}
                      </span>
                    </span>
                    <span className={cn('shrink-0 rounded px-1.5 py-[1px] text-[11px] font-bold', st.checked ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-700')}>
                      {st.checked ? '완료' : '전'}
                    </span>
                    <button onClick={() => openCheck(item.no)} className="shrink-0 rounded border border-ink-200 bg-white px-1.5 py-[2px] text-[11.5px] font-bold text-ink-800 hover:bg-ink-50">
                      점검
                    </button>
                  </div>
                )
              })}
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* 지표 목록 — 행을 누르면 그 줄 아래에서 펼쳐진다 */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 border-b border-ink-200 bg-ink-50 px-3 py-2 text-[12px] font-bold text-ink-700 sm:px-4">
          <span className="w-7 shrink-0 text-center">번호</span>
          <span className="min-w-0 flex-1">지표 · 주기 · 서류</span>
          <span className="hidden w-[46px] shrink-0 text-right sm:block">배점</span>
          <span className="w-[76px] shrink-0 text-right">상태</span>
          <span className="w-4 shrink-0" />
        </div>

        {shown.length === 0 ? (
          <div className="px-4 py-10 text-center text-[13.5px] text-ink-600">
            {activeFilter === 'short' ? (
              <>
                부족한 지표가 없습니다. <b className="text-brand-700">전체 {items.length}지표가 충족</b>입니다.
              </>
            ) : (
              '해당하는 지표가 없습니다.'
            )}
          </div>
        ) : null}

        <div className="divide-y divide-ink-100">
          {shown.map((item) => {
            const st = status[item.no]
            const m = manualOfItem(item)
            const open = openNo === item.no
            const sub = subChecksOf(state, m)
            return (
              <Fragment key={item.no}>
                <button
                  type="button"
                  onClick={() => setOpenNo(open ? null : item.no)}
                  aria-expanded={open}
                  className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left transition sm:px-4', open ? 'bg-brand-50/50' : 'hover:bg-ink-50/70')}
                >
                  <span className={cn('num grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[12.5px] font-extrabold ring-1', STATUS_STYLE[st.verdict])}>
                    {item.no}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <b className="text-[13px] font-bold text-ink-900">{item.title}</b>
                      <span className="hidden rounded bg-white px-1.5 py-[1px] text-[11px] font-semibold text-ink-700 ring-1 ring-ink-200 sm:inline">{item.area}</span>
                      <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[11px] font-semibold text-ink-700">{m.period}</span>
                      {st.last ? <span className="hidden text-[11px] text-ink-600 sm:inline">최근 {fmtKo(st.last)}</span> : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-ink-700">
                      <b className="font-bold text-emerald-700">필수 확인사항 {sub.done + sub.na}/{sub.total}</b> · {m.docs}
                    </span>
                    {st.kick && st.kick.reasons.length ? (
                      <span className="mt-[3px] flex w-full items-start gap-1">
                        <span
                          className={cn(
                            'shrink-0 rounded px-1 text-[10px] font-extrabold ring-1',
                            st.kick.worst === '주의' ? 'bg-warn-50 text-warn-700 ring-warn-200' : 'bg-danger-50 text-danger-700 ring-danger-200',
                          )}
                        >
                          {st.kick.worst === '불인정' ? '불인정' : st.kick.worst === '위험' ? '감점 위험' : '주의'}
                        </span>
                        <span className={cn('min-w-0 flex-1 break-keep text-[11.5px] font-semibold', st.kick.worst === '주의' ? 'text-warn-700' : 'text-danger-700')}>
                          {st.kick.reasons[0]}
                        </span>
                        {st.kick.blocked > 1 ? <span className="num shrink-0 text-[10.5px] font-bold text-danger-500">+{st.kick.blocked - 1}</span> : null}
                      </span>
                    ) : null}
                  </span>
                  <span className="hidden w-[46px] shrink-0 text-right text-[12px] font-bold text-ink-700 sm:block">{item.point}점</span>
                  <span className="flex w-[76px] shrink-0 justify-end">
                    <StatusPill st={st} />
                  </span>
                  <Icon.chevronDown className={cn('h-4 w-4 shrink-0 text-ink-500 transition', open && 'rotate-180')} />
                </button>
                {open ? (
                  <EvalItemPanel
                    item={item}
                    st={st}
                    manual={m}
                    onWrite={(form) => openWrite(item, form)}
                    onIssue={(form) => openIssue(item.no, form)}
                    onResult={(form) => setResultTarget({ form, itemNo: item.no, title: item.title, verdict: st.verdict })}
                    onJump={(rid) => jump(item, rid)}
                    onLedger={() => (item.menuKey ? go(item.menuKey) : setFlash('서류는 위 [작성]으로 남기고, 보관함에 파일을 올릴 수 있습니다.'))}
                    onKickGo={(k) => kickGo(item, k)}
                    onRequest={(form) => setReqTask(reqDocOf(form, item.no))}
                  />
                ) : null}
              </Fragment>
            )
          })}
        </div>

        {/* 기관 유형 세트 — 필요할 때만 펼친다 */}
        <div className="border-t border-ink-100">
          <button onClick={() => setSetOpen((v) => !v)} className="flex w-full items-center gap-2 px-4 py-2 text-left">
            <span className="text-[12.5px] font-bold text-ink-800">기관 유형별 평가지표</span>
            <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[11.5px] font-bold text-brand-700">{set.group} · {set.note}</span>
            <span className="hidden text-[11.5px] text-ink-600 sm:inline">병설 기관은 두 세트를 함께 봅니다</span>
            <Icon.chevronDown className={cn('ml-auto h-3.5 w-3.5 text-ink-600 transition', setOpen && 'rotate-180')} />
          </button>
          {setOpen ? (
            <div className="border-t border-ink-100 px-3 py-2.5">
              <div className="flex flex-wrap gap-1.5">
                {SET_ORDER.map((k) => {
                  const s = EVAL_SETS[k]
                  const on = s.key === set.key
                  const mine = orgTypes.includes(k)
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        update((d) => {
                          d.evalSet = k
                        })
                        setOpenNo(null)
                      }}
                      title={`${s.label} ${setSummary(s)} — ${s.source}`}
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px] font-semibold transition',
                        on ? 'border-brand-600 bg-brand-600 text-white shadow-sm' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300 hover:text-brand-700',
                      )}
                    >
                      <span>{s.label}</span>
                      <span className={cn('num text-[11px] font-bold', on ? 'text-white/80' : 'text-ink-600')}>{setSummary(s)}</span>
                      {mine ? <span className={cn('rounded px-1 py-[1px] text-[10.5px] font-extrabold', on ? 'bg-white/20 text-white' : 'bg-brand-50 text-brand-700')}>이 기관</span> : null}
                    </button>
                  )
                })}
              </div>
              {!isOrgSet ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-warn-200 bg-warn-50 px-3 py-1.5 text-[12px] text-warn-800">
                  <Icon.alert className="h-3.5 w-3.5" />
                  <span>
                    지금은 <b>{set.label}</b> 세트를 미리 보는 중입니다. 이 기관의 유형은 <b>{orgTypes.length ? orgTypes.join('·') : '미정'}</b>입니다.
                  </span>
                  <button
                    onClick={() => {
                      update((d) => {
                        d.evalSet = undefined
                      })
                    }}
                    className="ml-auto rounded border border-warn-300 bg-white px-2 py-[1px] text-[11.5px] font-bold"
                  >
                    이 기관 세트로
                  </button>
                </div>
              ) : null}
              <div className="mt-1.5 text-[11px] text-ink-600">{EVAL_SOURCE_NOTE} · 지표별 판정은 이 기관의 기록을 그대로 읽어 계산합니다.</div>
            </div>
          ) : null}
        </div>

        {/* 평가 대상 기간 · 평가자 열람 모드 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-ink-100 bg-ink-50/40 px-4 py-2">
          <span className="text-[12px] font-bold text-ink-700">평가 대상 기간</span>
          <span className="num rounded bg-white px-1.5 py-[2px] text-[11.5px] font-bold text-ink-700 ring-1 ring-ink-200">{termText(term)}</span>
          <span className="text-[11.5px] text-ink-600">고정 기간 · 2026-01-01 ~ 2027-12-31 · 확정된 지표만 열람 화면에 나옵니다</span>
          {/* 공단 평가자 열람 모드는 좌측 사이드바 하단(고객지원 바로 위)으로 옮겼다 — 2026-12-07 지시.
           *  여기서는 대표가 아닌 계정에만 짧은 안내를 남긴다.
           *  2026-12-13 — 평가위원 앞에 놓는 '평가자 전용 모드'를 이 줄에서 바로 연다. */}
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {isRep ? (
              <span className="rounded bg-manual-50 px-2 py-[3px] text-[11.5px] font-semibold text-manual-700 ring-1 ring-manual-200">
                열람 모드 — 왼쪽 아래「공단 평가자 열람 모드」
              </span>
            ) : null}
            {canAuditor ? (
              <span data-auditor-start>
                <Btn variant="primary" onClick={openAuditor}>
                  <Icon.user className="h-4 w-4" /> 평가자 전용 모드
                </Btn>
              </span>
            ) : (
              <span className="text-[11px] text-ink-600">평가자 모드는 대표(원장)·시설장이 엽니다</span>
            )}
          </div>
        </div>

        {/* 출력 기록 */}
        <div className="border-t border-ink-100">
          <button onClick={() => setLogOpen((v) => !v)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left">
            <span className="text-[13px] font-bold text-ink-700">출력 · 발급 기록</span>
            <span className="text-[12px] text-ink-600">평가 준비 확인표·증빙 묶음, 공단서식 발급 — 누가·언제</span>
            <Icon.chevronDown className={cn('ml-auto h-4 w-4 text-ink-600 transition', logOpen && 'rotate-180')} />
          </button>
          {logOpen ? (
            <div className="border-t border-ink-100 px-4 py-2">
              {(state.evalPrints.length === 0 && !(state.evalIssues ?? []).length) ? (
                <div className="py-3 text-center text-[12.5px] text-ink-600">아직 출력·발급 기록이 없습니다.</div>
              ) : (
                <ul className="divide-y divide-ink-100">
                  {(state.evalIssues ?? []).slice(0, 8).map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center gap-2 py-1.5 text-[12.5px]">
                      <span className="num text-ink-600">{x.at}</span>
                      <Badge tone="brand">공단서식 {x.formNo}</Badge>
                      <span className="min-w-0 flex-1 truncate text-ink-800">{x.title}</span>
                      <span className="text-ink-600">{x.period}</span>
                      <span className="text-ink-700">{staffName(state, x.by)}</span>
                    </li>
                  ))}
                  {state.evalPrints.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 py-1.5 text-[12.5px]">
                      <span className="num text-ink-600">{p.at}</span>
                      <Badge tone={p.kind === '증빙 묶음' ? 'brand' : 'gray'}>{p.kind}</Badge>
                      <span className="text-ink-700">{staffName(state, p.by)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      </Card>

      {/* 서류 쓰기 */}
      {reqTask ? <SignTaskRequestModal doc={reqTask} open onClose={() => setReqTask(null)} defaultGroup={reqTask.screen === 'committee' ? 'committee' : 'all'} /> : null}

      <EvalFormWriteModal
        open={writeTarget !== null}
        target={writeTarget}
        onClose={() => setWriteTarget(null)}
        onIssue={(form, values, period, rid) => {
          const itemNo = writeTarget?.itemNo ?? 0
          setWriteTarget(null)
          /* 창이 닫히며 히스토리를 한 칸 되돌린 뒤에 다음 창을 연다 —
           * 곧바로 열면 되돌리기가 새 창까지 닫아 버린다. */
          window.setTimeout(() => openIssue(itemNo, form, { period, rid, values }), 180)
        }}
      />

      {/* 공단서식 양식 출력 */}
      <EvalFormIssueModal
        key={`${issueTarget?.form.no ?? 0}-${issueSeq}`}
        open={issueTarget !== null}
        form={issueTarget?.form ?? null}
        itemNo={issueTarget?.itemNo ?? 0}
        initial={issueInitial}
        onClose={() => setIssueTarget(null)}
        onWrite={(form) => {
          const itemNo = issueTarget?.itemNo ?? 0
          setIssueTarget(null)
          window.setTimeout(() => {
            const item = items.find((i) => i.no === itemNo)
            if (item) openWrite(item, form)
          }, 180)
        }}
      />

      {/* 결과 보기 — 첨부·체크 중심 서식의 통합 미리보기 + 인쇄 */}
      <EvalResultViewModal
        open={resultTarget !== null}
        form={resultTarget?.form ?? null}
        itemNo={resultTarget?.itemNo ?? 0}
        itemTitle={resultTarget?.title ?? ''}
        verdict={resultTarget?.verdict}
        onClose={() => setResultTarget(null)}
      />

      {/* 자세히 — 번호·지표·주기·상태 표 한 장 */}
      <Modal open={detailOpen} onClose={() => setDetailOpen(false)} title="자세히 — 지표 한눈에" sub={`${items.length}지표 · 주기 · 다음 기한 · 상태`} size="xl" footer={<Btn onClick={() => setDetailOpen(false)}>닫기</Btn>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink-200 text-[12px] text-ink-700">
                <th className="w-[44px] px-2 py-2 font-semibold">번호</th>
                <th className="px-2 py-2 font-semibold">지표</th>
                <th className="px-2 py-2 font-semibold">주기 · 다음 기한</th>
                <th className="w-[92px] px-2 py-2 text-right font-semibold">상태</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const st = status[i.no]
                const m = manualOfItem(i)
                const sub = subChecksOf(state, m)
                return (
                  <tr
                    key={i.no}
                    className="cursor-pointer border-b border-ink-100 hover:bg-ink-50/70"
                    onClick={() => {
                      setDetailOpen(false)
                      setFilter('all')
                      setOpenNo(i.no)
                      setQ('')
                    }}
                  >
                    <td className="num px-2 py-1.5 text-[12.5px] font-bold text-ink-800">{i.no}</td>
                    <td className="px-2 py-1.5">
                      <span className="text-[13px] font-semibold text-ink-800">{i.title}</span>
                      <span className="ml-1.5 text-[11px] text-ink-600">
                        {sub.done + sub.na}/{sub.total} 확인
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-[12px] text-ink-700">
                      {m.period}
                      {st.due && st.verdict !== '충족' ? <span className="num text-ink-600"> · {fmtKo(st.due)}</span> : null}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <StatusPill st={st} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Modal>

      {/* 지난 기간 빠진 것 */}
      <Modal
        open={pastOpen}
        onClose={() => setPastOpen(false)}
        title="지난 기간 빠진 것 (최근 3년)"
        sub="끝난 기간마다 주기 기록이 있었는지 세어 봐요. 빠진 지표만 모았습니다 — 줄을 누르면 그 기록을 남기는 곳으로 가요."
        size="xl"
        footer={<Btn onClick={() => setPastOpen(false)}>닫기</Btn>}
      >
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {[todayISO().slice(0, 4), String(Number(todayISO().slice(0, 4)) - 1), String(Number(todayISO().slice(0, 4)) - 2)].map((y, i) => (
            <span key={y} className={cn('rounded-lg border px-2 py-[2px] text-[12px] font-bold', i === 0 ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700')}>
              {i === 0 ? '올해' : i === 1 ? '작년' : '재작년'} {y}
            </span>
          ))}
          <span className="rounded-lg bg-danger-50 px-2 py-[2px] text-[12px] font-bold text-danger-600">빠진 지표 {lists.short.length}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink-200 text-[12.5px] text-ink-700">
                <th className="px-2 py-2 font-semibold">번호</th>
                <th className="px-2 py-2 font-semibold">지표</th>
                <th className="px-2 py-2 font-semibold">주기</th>
                <th className="px-2 py-2 font-semibold">최근 작성</th>
                <th className="px-2 py-2 font-semibold">기한</th>
                <th className="px-2 py-2 font-semibold">사유</th>
              </tr>
            </thead>
            <tbody>
              {items.filter((i) => status[i.no].verdict === '부족').map((i) => (
                <tr
                  key={i.no}
                  className="cursor-pointer border-b border-ink-100 hover:bg-danger-50/40"
                  onClick={() => {
                    setPastOpen(false)
                    setFilter('all')
                    setQ('')
                    setOpenNo(i.no)
                  }}
                >
                  <td className="num px-2 py-1.5 text-[13px] font-bold text-ink-700">{i.no}</td>
                  <td className="px-2 py-1.5 text-[13px] font-semibold text-ink-800">{i.title}</td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-700">{manualOfItem(i).period}</td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-800">{status[i.no].last ? fmtKo(status[i.no].last!) : '없음'}</td>
                  <td className={cn('px-2 py-1.5 text-[12.5px]', status[i.no].due ? 'text-danger-600' : 'text-ink-600')}>
                    {status[i.no].due ? fmtKo(status[i.no].due!) : '기한 지남'}
                  </td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-800">{status[i.no].note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>

      {/* 자가 점검 모달 */}
      <Modal
        open={checkNo !== null}
        onClose={() => setCheckNo(null)}
        title={checkItem ? `${checkItem.no} ${checkItem.title} 자가 점검` : '자가 점검'}
        sub={checkItem ? `${checkItem.how} · ${manualOfItem(checkItem).period}` : undefined}
        size="sm"
        footer={
          <>
            <Btn onClick={() => setCheckNo(null)}>닫기</Btn>
            <Btn variant="primary" onClick={saveCheck}>
              저장
            </Btn>
          </>
        }
      >
        {checkItem ? (
          <div className="space-y-3">
            <div className="rounded-lg bg-ink-50 px-3 py-2">
              <div className="text-[11.5px] font-bold text-ink-600">평가자가 확인하는 것</div>
              <div className="mt-0.5 text-[13px] leading-relaxed text-ink-700">
                {manualOfItem(checkItem).subs.map((s) => (
                  <span key={s.m}>
                    <b className="text-brand-700">{s.m}</b> {s.t}{' '}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 text-[12.5px] font-semibold text-ink-800">점검한 날</div>
              <Inp value={checkDate} onChange={setCheckDate} type="date" />
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-ink-100 p-1">
              {(['잘 됨', '고칠 것 있음'] as const).map((v) => (
                <button key={v} onClick={() => setCheckVerdict(v)} className={cn('tab flex-1 justify-center', checkVerdict === v && 'tab-active')}>
                  {v}
                </button>
              ))}
            </div>
            <textarea
              value={checkMemo}
              onChange={(e) => setCheckMemo(e.target.value.slice(0, 500))}
              placeholder="메모 (본 것 · 물어본 것)"
              className="h-24 w-full resize-none rounded-lg border border-ink-200 px-3 py-2 text-[13.5px] placeholder:text-ink-500 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            <p className="text-[12px] leading-relaxed text-ink-600">평가자의 현장 확인을 대신하지 않습니다. 우리 기관이 스스로 본 기록으로만 남아요.</p>
          </div>
        ) : null}
      </Modal>

      {/* 평가자 열람 모드 시작 */}
      <Modal
        open={startOpen}
        onClose={() => setStartOpen(false)}
        title="공단 평가자 열람 모드"
        sub="평가자가 지표를 하나씩 눌러 보는 제출용 화면을 엽니다."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setStartOpen(false)}>취소</Btn>
            <Btn variant="primary" onClick={beginView}>
              <Icon.user className="h-4 w-4" /> 열람 모드 시작
            </Btn>
          </>
        }
      >
        <div className="space-y-2.5">
          <div className="rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-[13px] leading-relaxed text-ink-700">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-ink-700">기관</span>
              <b>{state.orgs?.find((o) => o.id === state.activeOrg)?.name ?? '아름다운요양원'}</b>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-ink-700">평가 대상 기간</span>
              <b className="num">{termText(term)}</b>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-ink-700">열람 가능</span>
              <b>지금 ~ {evalViewUntilLabel()}</b>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-ink-200 px-3 py-2">
            <input type="checkbox" checked={autoLogout} onChange={(e) => setAutoLogout(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span className="text-[12.5px] leading-relaxed text-ink-800">
              <b className="text-ink-800">시작과 함께 로그아웃</b> — 평가자에게 화면을 넘길 때 권장합니다. 로그아웃해도 열람 화면은 18:00까지 그대로 유지됩니다.
            </span>
          </label>
          <ul className="space-y-1 rounded-lg bg-white px-3 py-2 text-[12px] leading-relaxed text-ink-700 ring-1 ring-ink-100">
            <li>· 업무 메뉴·계정 전환·수정/삭제·자가 점검·내부 메모는 보이지 않습니다.</li>
            <li>· 이 기간에 확정·완료된 지표와 최종 서류 미리보기·출력만 제공합니다.</li>
            <li>· 종료는 대표(원장) 비밀번호로만 할 수 있습니다.</li>
          </ul>
        </div>
      </Modal>

      {/* 평가자 전용 모드 — 시작 창 */}
      <Modal
        open={auditorOpen}
        onClose={() => setAuditorOpen(false)}
        title="평가자 전용 모드"
        sub="평가위원 앞에 놓는 읽기 전용 화면입니다. 관리·보강 흔적이 모두 사라집니다."
        size="md"
        footer={
          <>
            <Btn onClick={() => setAuditorOpen(false)}>취소</Btn>
            <span data-auditor-begin>
              <Btn variant="primary" onClick={beginAuditor}>
                <Icon.user className="h-4 w-4" /> 모드 시작
              </Btn>
            </span>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
            <div className="flex items-center justify-between">
              <span className="font-semibold">기관</span>
              <b>{state.orgs?.find((o) => o.id === state.activeOrg)?.name ?? '아름다운요양원'}</b>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="font-semibold">평가 대상 기간</span>
              <b className="num">{termText(term)}</b>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="font-semibold">표본</span>
              <b>{sampleBasisText(state)}</b>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="font-semibold">열람 가능</span>
              <b>지금 ~ 18:00</b>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[12.5px] font-bold text-ink-800">표본 수급자</span>
              <span className="text-[11.5px] text-ink-600">평가위원이 볼 {auditorSample.length}명</span>
              <button
                type="button"
                onClick={() => setAuditorSample(defaultSample(state))}
                className="ml-auto rounded border border-ink-200 bg-white px-2 py-[2px]
                 text-[11.5px] font-bold text-ink-700"
              >
                자동 3명
              </button>
            </div>
            <div className="grid max-h-[240px] gap-1 overflow-y-auto sm:grid-cols-2">
              {state.residents
                .filter((r) => r.status !== '퇴소')
                .map((r) => {
                  const on = auditorSample.includes(r.id)
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setAuditorSample((p) => (on ? p.filter((x) => x !== r.id) : [...p, r.id]))}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition',
                        on ? 'border-brand-500 bg-brand-50' : 'border-ink-200 bg-white hover:border-ink-300',
                      )}
                    >
                      <span className={cn('grid h-4 w-4 place-items-center rounded border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300')}>
                        {on ? <Icon.check className="h-3 w-3" /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-bold text-ink-900">{r.name}</span>
                        <span className="block text-[11px] text-ink-600">{r.grade} · {r.room || '—'}</span>
                      </span>
                    </button>
                  )
                })}
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-ink-200 px-3 py-2">
            <input type="checkbox" checked={auditorLocked} onChange={(e) => setAuditorLocked(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span className="text-[12.5px] leading-relaxed text-ink-800">
              <b>잠금</b> — 평가위원이 화면에서 관리자 메뉴·다른 화면으로 나가지 못합니다. 종료는 대표(원장)·시설장 비밀번호로만 합니다.
            </span>
          </label>

          <ul className="space-y-1 rounded-lg bg-white px-3 py-2 text-[12px] leading-relaxed text-ink-700 ring-1 ring-ink-100">
            <li>· 킥(감정 경고)·부족/주의 배지·예상 점수·[작성]/[수정] 단추가 모두 사라집니다.</li>
            <li>· 표본 3명의 개인 편철과 작성자 실명·직책·전자서명·결재선만 보입니다.</li>
            <li>· 서류는 단일 PDF 한 권으로 합쳐 보거나 종이로 인쇄할 수 있습니다.</li>
          </ul>
        </div>
      </Modal>

      {/* 평가 예정일 */}
      <Modal
        open={targetOpen}
        onClose={() => setTargetOpen(false)}
        title="평가 예정일"
        sub="예정일이 지나면 준비 현황에 남은 날을 표시합니다."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setTargetOpen(false)}>닫기</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                update((d) => {
                  d.evalTarget = targetDraft
                })
                setTargetOpen(false)
                setFlash('평가 예정일을 저장했습니다.')
              }}
            >
              저장
            </Btn>
          </>
        }
      >
        <Inp value={targetDraft} onChange={setTargetDraft} type="date" />
      </Modal>
    </>
  )
}


/* 안내: 지표 패널 안에서도 같은 서식 선택 함수(primaryFormOf)를 쓴다 */

/* 요약 카드의 숫자 타일 — 케어온 홈의 현황 타일과 같은 결 */
function StatTile({
  tone,
  label,
  value,
  unit,
  hint,
  bar,
  onClick,
}: {
  tone: 'brand' | 'ok' | 'danger' | 'warn' | 'block'
  label: string
  value: string | number
  unit?: string
  hint?: string
  bar?: number
  onClick?: () => void
}) {
  const skin = {
    brand: { box: 'border-brand-300 bg-brand-50/70', num: 'text-brand-700', sub: 'text-brand-700/70' },
    ok: { box: 'border-brand-200 bg-white', num: 'text-brand-700', sub: 'text-ink-700' },
    danger: { box: 'border-danger-200 bg-white', num: 'text-danger-600', sub: 'text-ink-700' },
    warn: { box: 'border-warn-200 bg-white', num: 'text-warn-600', sub: 'text-ink-700' },
    block: { box: 'border-danger-300 bg-danger-50/60', num: 'text-danger-700', sub: 'text-danger-600' },
  }[tone]
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={onClick ? hint : undefined}
      className={cn('rounded-xl border px-3 py-2 text-left', skin.box, onClick && 'transition hover:shadow-sm')}
    >
      <div className="text-[12px] font-bold text-ink-700">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-1">
        <span className={cn('num text-[24px] font-extrabold leading-none tracking-tight', skin.num)}>{value}</span>
        {unit ? <span className={cn('text-[11.5px] font-semibold', skin.sub)}>{unit}</span> : null}
      </div>
      {typeof bar === 'number' ? (
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-brand-200">
          <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(0, Math.min(100, Math.round(bar)))}%` }} />
        </div>
      ) : hint ? (
        <div className={cn('mt-0.5 text-[11px]', skin.sub)}>{hint}</div>
      ) : null}
    </Tag>
  )
}


/* ───────── 열람 및 서명 요청 문서 — 평가 서류에서 바로 보낸다 ─────────
 *  49 근골격계 증상조사표 → 전 직원 양식 작성·서명
 *  50 교육 이수 확인 → 전 직원 열람 후 서명
 *  8  운영위원회 회의록 → 운영위원 열람 후 서명
 */
function reqDocOf(form: EvalFormDef, itemNo: number): SignTaskDoc {
  if (form.no === 49) {
    return {
      no: '5',
      title: `근골격계 증상조사표 작성 요청 (${new Date().getFullYear()}년)`,
      form: 'msd',
      screen: 'm-8-8',
      body: `근골격계질환 예방을 위한 증상조사표(공단서식 49)를 본인이 작성해 주세요.

· 대상 : 전 직원 (연 1회)
· 작성 : 이 요청을 열면 조사표 1쪽(인적·작업 기본, 문항 1~5)과 2쪽(통증 부위 6곳 × 6개 질문)이 그대로 나옵니다 — 네모 칸을 눌러 찍습니다.
· 제출 : 본인 서명 후 [본인 서명 후 제출]을 누르면 시설 결재함으로 전달됩니다.
· 확인 : 시설장 확인 후 최종 결재되면 5번 직원건강관리(연간관리현황)에 자동 반영됩니다.
· 통증이 있는 부위는 업무 조정·보건관리 상담으로 이어집니다.`,
    }
  }
  if (form.no === 50) {
    return {
      no: '4',
      title: '직원교육 이수 확인 열람 및 서명',
      screen: 'edu',
      body: `직원교육 자료를 읽고 이수 확인 서명을 해 주세요.

· 교육 : 급여제공지침 등 13개 항목 비치 교육 · 운영규정·급여제공지침 교육 · 신규 직원 7일 이내 전체 교육
· 내용 : 공단서식 50 「직원교육 확인 사항」의 교육 내용을 확인합니다.
· 서명 : 위 교육을 이수하였음을 서명으로 확인합니다.`,
    }
  }
  return {
    no: '3',
    title: '운영위원회 회의록 열람 및 서명',
    screen: 'committee',
    body: `운영위원회 회의록을 읽고 참석 확인 서명을 해 주세요.

· 회의 : ${new Date().getFullYear()}년 운영위원회 (${itemNo}번 지표 · 공단서식 8)
· 확인 : 회의 안건·심의·의결 내용을 확인하고 서명합니다.`,
  }
}
