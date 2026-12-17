import { useEffect, useMemo, useRef, useState } from 'react'
import { NAV, navOf, ALL_ITEMS, type NavGroup } from '../data/catalog'

/** 좌측 대분류 번호 — 내부 id 대신 표시 번호(라벨 앞 숫자)를 쓴다 */
const groupNo = (g: NavGroup) => g.label.split('.')[0]
import { useStore } from '../lib/store'
import { computeEvalStatus, summarize, activeEvalItems } from '../lib/evalStatus'
import { cn } from '../lib/cn'
import { Icon, Modal, Btn } from './ui'
import { access, hasRole, isCeoLogin, meOf, roleLabel } from '../lib/permissions'
import { activeOrgOf, orgCodeText, orgTypeShort } from '../lib/orgs'
import { featureOn, groupOn } from '../lib/service'
import { UserManualButton } from './UserManual'
import { menuOn, groupMenuOn, featureMenuOn } from '../config/appMode'
import { requestEvalViewStart } from '../lib/evalView'
import { requestAuditorStart } from '../lib/auditor'
import { SupportPanel } from './Accounts'
import { BRAND_EN, BRAND_LITE_EN, BRAND_KO, brandKo } from '../lib/brand'
import { IS_LITE_MODE } from '../config/appMode'

/* ───────── 좌측 대분류·하위 메뉴 사이드바 (케어포 메뉴 번호 그대로) ───────── */
export function Sidebar({
  onNavigate,
  onClose,
  className,
}: {
  onNavigate?: () => void
  onClose?: () => void
  className?: string
}) {
  const { screen, go, state } = useStore()
  const isHome = screen === 'home'
  const current = isHome ? null : navOf(screen)
  const [openIds, setOpenIds] = useState<string[]>(current ? [current.group.id] : [])
  const [q, setQ] = useState('')
  const [heldOpen, setHeldOpen] = useState<string[]>([])
  const [helpOpen, setHelpOpen] = useState(false)
  const navRef = useRef<HTMLElement | null>(null)
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({})
  /* 휴대폰 가로 모드처럼 세로가 짧은 화면(높이 560px 이하)에서는 드로어 머리를 한 줄로 접는다.
   * 예전에는 로고·[일일 현황]·[평가 서류]·검색창·아래 안내가 370px 중 180px을 차지해
   * 대분류를 눌러도 하위 메뉴가 두 줄밖에 안 보여 "펼쳐지지 않는다"고 느껴졌다. */
  const [short, setShort] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-height: 560px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-height: 560px)')
    const on = () => setShort(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const org = activeOrgOf(state)
  /* 간략판(careon-lite)에서는 평가 서류를 아예 그리지 않는다 — src/config/appMode.ts */
  const evalMenuOn = featureOn(state, 'evalPrep') && featureMenuOn('evalPrep')
  const query = q.trim()

  /* 화면이 바뀌면 그 대분류는 항상 펼쳐 둔다 */
  const currentGroupId = current?.group.id
  useEffect(() => {
    if (!currentGroupId) return
    setOpenIds((prev) => (prev.includes(currentGroupId) ? prev : [...prev, currentGroupId]))
  }, [currentGroupId])

  /* 활성 항목이 사이드바 밖으로 나가 있으면 보이게 스크롤 */
  useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('[data-active="1"]')
    el?.scrollIntoView({ block: 'nearest' })
  }, [screen])

  /* 직책 권한: 열람 권한이 없는 메뉴는 목록에서 감춘다(지금 화면은 예외) */
  const allowed = (key: string) => screen === key || access(state, key).canView
  /* 2026-12-05 사용자 지시 — 7번 기초설정 및 운영관리는 관리자(대표·시설장)만 본다.
   *  일반 직원(요양보호사·간호조무사·조리원 등)은 5-5 「내 건강·근골격계 자가 문진」을 쓴다. */
  const manager = hasRole(meOf(state), '대표') || hasRole(meOf(state), '시설장') || isCeoLogin(state)
  const groups = useMemo(() => {
    /* 볼 수 있는 항목이 하나도 없는 대분류는 머리줄만 남기지 않고 통째로 감춘다
     *  — 직책 전용 메뉴가 '0개'로 비어 보이지 않게. */
    const base = NAV.map((g) => ({ ...g, items: g.items.filter((it) => !it.hidden && allowed(it.key)) }))
      .filter((g) => g.items.length > 0)
      .filter((g) => manager || g.id !== '7')
      /* 간략판 — 켜 둔 대분류·화면만 남긴다(본진 full 모드에서는 그대로 통과) */
      .filter((g) => groupMenuOn(g.id))
      .map((g) => ({ ...g, items: g.items.filter((it) => menuOn(it.key)) }))
      .filter((g) => g.items.length > 0)
      /* 본사가 서비스 제어에서 끈 대분류는 회원사 화면에서 통째로 감춘다 */
      .filter((g) => groupOn(state, g.id))
    if (!query) return base
    return base
      .map((g) => ({ ...g, items: g.items.filter((it) => `${it.no} ${it.label} ${it.desc} ${g.full}`.includes(query)) }))
      .filter((g) => g.items.length > 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, state.permMatrix, state.session, screen])

  const searching = query.length > 0
  /* 대분류를 펼치면 그 하위 메뉴가 드로어 안에 보이도록 스크롤을 맞춘다.
   * 창이 작을 때(가로 모드)는 펼친 목록이 화면 밖으로 밀려 "아무 일도 안 일어난" 것처럼 보였다. */
  const revealGroup = (id: string) => {
    requestAnimationFrame(() => {
      const g = groupRefs.current[id]
      const nav = navRef.current
      if (!g || !nav) return
      const gr = g.getBoundingClientRect()
      const nr = nav.getBoundingClientRect()
      const over = gr.bottom - nr.bottom
      if (over <= 0) return
      /* 펼친 목록 끝을 보이게 하되, 대분류 머리줄이 위로 사라지지는 않게 */
      const limit = Math.max(0, gr.top - nr.top - 2)
      nav.scrollTo({ top: nav.scrollTop + Math.min(over, limit), behavior: 'smooth' })
    })
  }
  const toggle = (id: string) => {
    const opening = !openIds.includes(id)
    setOpenIds((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]))
    if (opening) revealGroup(id)
  }
  const toggleHeld = (id: string) =>
    setHeldOpen((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]))

  const select = (key: Parameters<typeof go>[0]) => {
    go(key)
    onNavigate?.()
  }

  /* 고객지원 버튼 — 세로가 짧은 화면에서는 안내줄과 함께 한 줄로 접힌다 */
  const helpBtn = (
    <button
      onClick={() => setHelpOpen(true)}
      className={cn(
        'flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2 font-bold text-hq-100 transition hover:border-brand-400/70 hover:bg-white/10 hover:text-white',
        short ? 'py-1 text-[11.5px]' : 'mb-2 py-1.5 text-[12.5px]',
      )}
      title="고객지원 — 본사 원격 지원 동의·문의"
    >
      <Icon.bell className="h-3.5 w-3.5" /> 고객지원 · 본사 문의
    </button>
  )

  const total = ALL_ITEMS.filter((i) => !i.hidden && menuOn(i.key)).length
  const prep = useMemo(() => summarize(computeEvalStatus(state), activeEvalItems(state)), [state])
  /* 공단 평가자 열람 모드 — 대표(원장)만 시작할 수 있다. 사이드바 하단 고객지원 바로 위에 고정(2026-12-07 지시). */
  const canStartView = evalMenuOn && hasRole(meOf(state), '대표')
  /* 평가자 전용 모드 — 대표(원장)·시설장이 연다(2026-12-13) */
  const canAuditor = evalMenuOn && (hasRole(meOf(state), '대표') || hasRole(meOf(state), '시설장'))
  const startAuditorNow = () => {
    requestAuditorStart()
    go('evalPrep')
    onNavigate?.()
  }
  const startEvalView = () => {
    requestEvalViewStart()
    go('evalPrep')
    onNavigate?.()
  }

  return (
    <aside className={cn('flex h-full w-[232px] shrink-0 flex-col border-r border-hq-800 bg-hq-800 text-hq-100', className)}>
      {short ? (
        /* ── 세로가 짧은 화면(가로 모드) : 머리줄 한 줄 ── 메뉴가 펼쳐질 자리를 남긴다 */
        <div className="flex items-center gap-1 px-2 pb-1 pt-1.5">
          <span className="shrink-0 text-[12px] font-extrabold tracking-tight text-white">{brandKo(IS_LITE_MODE)}</span>
          <button
            onClick={() => {
              go('home')
              onNavigate?.()
            }}
            title="일일 현황(홈)"
            className={cn(
              'flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-[3px] text-[11.5px] font-bold transition',
              isHome ? 'border-brand-400 bg-white/10 text-white' : 'border-white/10 bg-white/[0.03] text-hq-100 hover:bg-white/10',
            )}
          >
            <Icon.monitor className="h-3 w-3" /> 홈
          </button>
          {evalMenuOn ? (
            <button
              onClick={() => {
                go('evalPrep')
                onNavigate?.()
              }}
              title="평가 서류"
              className={cn(
                'flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-[3px] text-[11.5px] font-bold transition',
                screen === 'evalPrep' ? 'border-manual-300/70 bg-manual-700 text-white' : 'border-white/10 bg-white/[0.03] text-hq-100 hover:bg-white/10',
              )}
            >
              <Icon.doc className="h-3 w-3" /> 평가
              <span className="num rounded bg-brand-400 px-1 text-[10.5px] text-hq-900">{prep.pct}%</span>
            </button>
          ) : null}
          <span className="ml-auto min-w-0 max-w-[74px] truncate text-[10px] font-medium text-hq-300" title={org?.name}>
            {org?.name ?? '아름다운요양원'}
          </span>
          {onClose ? (
            <button
              onClick={onClose}
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-hq-300 hover:bg-white/10 hover:text-white"
              title="메뉴 닫기"
            >
              <Icon.close className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ) : (
      <div className="px-2 pb-1 pt-2">
        <div className="mb-1 flex items-center gap-1.5 px-1">
          <span className="text-[13px] font-extrabold tracking-tight text-white">{brandKo(IS_LITE_MODE)}</span>
          <span className="rounded bg-brand-400 px-1 py-[1px] text-[10px] font-extrabold tracking-wide text-hq-900">
            {IS_LITE_MODE ? BRAND_LITE_EN : BRAND_EN}
          </span>
        </div>
        <div className="mb-1.5 flex items-center gap-1.5 px-1">
          <span className="min-w-0 truncate text-[10.5px] font-medium text-hq-300" title={org ? `${org.name} · ${orgTypeShort(org.type)} · ${orgCodeText(org.code)}` : undefined}>
            {org?.name ?? '아름다운요양원'}
          </span>
        </div>
        <button
          onClick={() => {
            go('home')
            onNavigate?.()
          }}
          title="일일 현황(홈)"
          className={cn(
            'flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[13px] font-bold transition',
            isHome
              ? 'border-brand-400 bg-white/10 text-white shadow-[inset_0_0_0_1px_rgba(47,203,116,0.25)]'
              : 'border-white/10 bg-white/[0.03] text-hq-100 hover:border-white/25 hover:bg-white/10 hover:text-white',
          )}
        >
          <Icon.monitor className={cn('h-4 w-4', isHome ? 'text-brand-300' : 'text-hq-400')} />
          일일 현황판
          {isHome ? <Icon.check className="ml-auto h-3.5 w-3.5 text-brand-300" /> : null}
        </button>

        {evalMenuOn ? (
        <button
          onClick={() => {
            go('evalPrep')
            onNavigate?.()
          }}
          title="평가 서류 — 기관 유형별 지표 기준·배점·증빙"
          className={cn(
            'mt-1.5 flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[13px] font-bold transition',
            screen === 'evalPrep'
              ? 'border-manual-300/70 bg-manual-700 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
              : 'border-white/10 bg-white/[0.03] text-hq-100 hover:border-white/25 hover:bg-white/10 hover:text-white',
          )}
        >
          <Icon.doc className={cn('h-4 w-4', screen === 'evalPrep' ? 'text-manual-100' : 'text-manual-300')} />
          평가 서류
          <span className="num ml-auto rounded bg-brand-400 px-1.5 py-[1px] text-[11.5px] font-extrabold text-hq-900">
            {prep.pct}%
          </span>
        </button>
        ) : null}
      </div>
      )}

      <div className={cn('flex items-center justify-between', short ? 'gap-1.5 px-2 pb-1' : 'px-3 pb-1 pt-1')}>
        <div className="flex shrink-0 items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-hq-300">
          <Icon.grid className={short ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
          {short ? null : '업무 메뉴'}
          <span className="num rounded-md bg-white/10 px-1.5 py-[1px] text-[11px] font-bold text-hq-300">{total}</span>
        </div>
        {short ? null : (
          onClose ? (
            <button
              onClick={onClose}
              className="grid h-6 w-6 place-items-center rounded-md text-hq-300 hover:bg-white/10 hover:text-white lg:hidden"
              title="메뉴 닫기"
            >
              <Icon.close className="h-3.5 w-3.5" />
            </button>
          ) : null
        )}
      </div>

      <div className={cn(short ? 'px-2 pb-1' : 'px-2.5 pb-2 pt-1')}>
        <div className="relative">
          <Icon.search className={cn('pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-hq-400', short ? 'h-3 w-3' : 'h-3.5 w-3.5')} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="메뉴 검색 (1-1-4, 상담, 근무…)"
            className={cn(
              'w-full rounded-lg border border-white/15 bg-white/5 pl-7 pr-6 font-medium text-white placeholder:text-hq-300 focus:border-brand-400 focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-brand-400/30',
              short ? 'py-[3px] text-[12px]' : 'py-1 text-[12.5px]',
            )}
          />
          {q ? (
            <button
              onClick={() => setQ('')}
              className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-hq-300 hover:bg-white/10 hover:text-white"
              title="지우기"
            >
              <Icon.close className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      </div>

      <nav ref={navRef} className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-2 pb-3">
        {groups.map((g) => {
          const expanded = searching || openIds.includes(g.id)
          const isCurrent = g.id === currentGroupId
          /* 보류 · 보관 서식 — 당장 안 쓰는 항목은 맨 아래 접어 둔다(삭제 아님) */
          const rows = searching ? g.items : g.items.filter((it) => !it.held)
          const heldRows = searching ? [] : g.items.filter((it) => it.held)
          const heldOn = heldOpen.includes(g.id) || (!!current && g.items.some((it) => it.held && it.key === screen))

          const rowOf = (it: NavGroup['items'][number], i: number) => {
            const on = it.key === screen
            /* 3단 하부 메뉴(1-1-1 …)는 한 칸 밀고 세로 가이드선 + └ 로 상위 메뉴의 하부임을 눈으로 보이게 한다 */
            /* 상위 메뉴가 같은 묶음 안에 앞서 있을 때만 하부로 들여쓴다 */
            const parentNo = it.no.split('-').slice(0, -1).join('-')
            const sub =
              it.no.split('-').length >= 3 && rows.slice(0, i).some((x) => x.no === parentNo)
            const kids = g.items.filter((x) => x.no.startsWith(`${it.no}-`)).length
            const btn = (
              <button
                key={it.key}
                data-active={on ? '1' : undefined}
                onClick={() => select(it.key)}
                title={`${it.no} ${it.label} — ${it.desc}`}
                className={cn(
                  'relative flex w-full items-start gap-1.5 rounded-lg py-[4px] pr-1.5 text-left transition',
                  sub ? 'pl-1' : 'pl-2',
                  it.key === 'evalPrep'
                    ? on
                      ? 'bg-manual-700 font-bold text-white'
                      : 'font-semibold text-manual-200 hover:bg-white/10 hover:text-white'
                    : on
                      ? 'bg-white/10 font-bold text-white'
                      : cn('text-hq-200 hover:bg-white/10 hover:text-white', kids > 0 && 'font-bold text-hq-100', it.held && 'text-hq-400'),
                )}
              >
                {on ? (
                  <span
                    className={cn(
                      'absolute top-[6px] bottom-[6px] w-[3px] rounded-full',
                      sub ? '-left-[5px]' : '-left-[10px]',
                      it.key === 'evalPrep' ? 'bg-manual-300' : 'mp-rail',
                    )}
                  />
                ) : null}
                {sub ? <span className="mt-[2px] shrink-0 text-[11px] leading-none text-hq-500">└</span> : null}
                <span
                  className={cn(
                    'num shrink-0 font-bold',
                    sub ? 'w-[33px] pt-[1px] text-[10px]' : 'w-[29px] text-[11px]',
                    on ? (it.key === 'evalPrep' ? 'text-manual-100' : 'mp-navtxt') : it.key === 'evalPrep' ? 'text-manual-300' : 'text-hq-300',
                  )}
                >
                  {it.no}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 whitespace-normal break-keep leading-[1.35]',
                    sub ? 'text-[11.5px]' : 'pt-[1px] text-[13px]',
                    on ? 'font-bold' : sub ? 'font-medium' : 'font-semibold',
                  )}
                >
                  {it.label}
                </span>
                {on ? <Icon.check className={cn('h-3 w-3 shrink-0', it.key === 'evalPrep' ? 'text-manual-100' : 'mp-navtxt')} /> : null}
              </button>
            )
            return sub ? <div key={it.key} className="ml-3 border-l border-white/10 pl-[3px]">{btn}</div> : btn
          }

          return (
            <div key={g.id} ref={(el) => { groupRefs.current[g.id] = el }} className="mb-[3px]">
              <button
                onClick={() => (searching ? undefined : toggle(g.id))}
                className={cn(
                  'flex w-full items-center gap-2 rounded-xl px-2 py-[5px] text-left transition',
                  isCurrent && !expanded ? 'bg-white/10' : 'hover:bg-white/5',
                )}
                title={g.label}
              >
                <span
                  className={cn(
                    'num grid h-[20px] w-[20px] shrink-0 place-items-center rounded-[6px] text-[11.5px] font-extrabold',
                    isCurrent ? 'mp-navnum' : 'bg-white/10 text-hq-300',
                  )}
                >
                  {groupNo(g)}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate text-[13px] font-bold',
                    isCurrent ? 'text-white' : 'text-hq-100',
                  )}
                >
                  {g.full}
                </span>
                <span className={cn('num text-[11px] font-bold', isCurrent ? 'mp-navtxt' : 'text-hq-300')}>
                  {g.items.length}
                </span>
                {searching ? null : (
                  <Icon.chevronDown
                    className={cn(
                      'h-3.5 w-3.5 shrink-0 transition-transform',
                      isCurrent ? 'mp-navtxt' : 'text-hq-400',
                      expanded ? 'rotate-0' : '-rotate-90',
                    )}
                  />
                )}
              </button>

              {expanded ? (
                <div className="ml-[18px] mt-[1px] space-y-[1px] border-l border-white/10 pl-[9px]">
                  {rows.map((it, i) => rowOf(it, i))}

                  {heldRows.length ? (
                    <div className="mt-[3px] border-t border-dashed border-white/15 pt-[3px]">
                      <button
                        onClick={() => toggleHeld(g.id)}
                        title="지금은 쓰지 않는 서식 — 지우지 않고 여기에 모아 둡니다"
                        className="flex w-full items-center gap-1.5 rounded-lg px-2 py-[4px] text-left text-[11.5px] font-bold text-hq-400 transition hover:bg-white/5 hover:text-hq-100"
                      >
                        <Icon.grid className="h-3 w-3" />
                        보류 · 보관 서식
                        <span className="num rounded bg-white/10 px-1 text-[10.5px] font-bold text-hq-200">{heldRows.length}</span>
                        <Icon.chevronDown className={cn('ml-auto h-3 w-3 transition-transform', heldOn ? 'rotate-0' : '-rotate-90')} />
                      </button>
                      {heldOn ? <div className="mt-[1px] space-y-[1px] opacity-90">{heldRows.map((it, i) => rowOf(it, i))}</div> : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )
        })}

        {!groups.length ? (
          <div className="px-3 py-8 text-center text-[13px] text-hq-400">일치하는 메뉴가 없습니다.</div>
        ) : null}
      </nav>

      <div className={cn('shrink-0 border-t border-white/10', short ? 'px-2 py-1' : 'px-3 py-2.5')}>
        {canAuditor ? (
          <button
            onClick={startAuditorNow}
            data-sidebar-auditor
            title="평가자 전용 모드 — 관리 흔적을 모두 지우고 완성된 기록만 보여 줍니다"
            className={cn(
              'flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-300/60 bg-brand-600 px-2 font-bold text-white transition hover:bg-brand-500',
              short ? 'mb-1 py-1 text-[11.5px]' : 'mb-2 py-1.5 text-[12.5px]',
            )}
          >
            <Icon.user className="h-3.5 w-3.5" /> 평가자 전용 모드
          </button>
        ) : null}
        {canStartView ? (
          <button
            onClick={startEvalView}
            data-sidebar-eval-view
            title="공단 평가자 열람 모드 — 지표별 제출 서류를 평가자에게 그대로 보여 줍니다"
            className={cn(
              'flex w-full items-center justify-center gap-1.5 rounded-lg border border-manual-300/50 bg-manual-700/80 px-2 font-bold text-white transition hover:border-manual-200 hover:bg-manual-600',
              short ? 'mb-1 py-1 text-[11.5px]' : 'mb-2 py-1.5 text-[12.5px]',
            )}
          >
            <Icon.user className="h-3.5 w-3.5" /> 공단 평가자 열람 모드
          </button>
        ) : null}
        {/* 휴대폰에서는 상단 헤더가 좁아 [사용 매뉴얼]을 이 자리(서랍 맨 아래)에 둔다 */}
        <div className="mb-1.5 sm:hidden">
          <UserManualButton full />
        </div>
        {helpBtn}
        {short ? null : (
          <div className="text-center text-[11.5px] leading-relaxed text-hq-300">
            <span className="font-semibold text-hq-100">{org?.name ?? '아름다운요양원'} · {BRAND_KO}</span>
            <br />
            {access(state, screen).roleText} 로그인{org ? ` · ${orgTypeShort(org.type)}` : ''}
          </div>
        )}
      </div>

      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="고객지원 · 본사 문의"
        sub={`운영사 ${BRAND_KO}에 원격 지원을 요청하거나 문의를 남깁니다. 원격 지원은 이 기관이 허용한 경우에만 열립니다.`}
        size="lg"
        footer={<Btn onClick={() => setHelpOpen(false)}>닫기</Btn>}
      >
        <SupportPanel />
      </Modal>
    </aside>
  )
}
