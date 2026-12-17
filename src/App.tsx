import { useMemo, useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { StoreProvider, useStore } from './lib/store'
import { navOf } from './data/catalog'
import { cn } from './lib/cn'
import { Icon, Toast } from './components/ui'
import { ResidentRail } from './components/ResidentRail'
import { Sidebar } from './components/Sidebar'
import { CareOnTile } from './components/CareOnLogo'
import { fmtKoFull, nowStamp } from './lib/date'
import { PAGES } from './pages'
import { RecordsPage } from './pages/RecordsPage'
import { GuardianSignPage } from './pages/GuardianSign'
import { SignTaskSignPage } from './pages/SignTaskSign'
import { signTaskOf } from './lib/signTask'
import { ALL_ITEMS } from './data/catalog'
import { computeEvalStatus, summarize, activeEvalItems } from './lib/evalStatus'
import { access, DOC_MAP, rolesOf, rolesTextOf, rolesSuffixOf, staffLabel } from './lib/permissions'
import { LoginPage } from './pages/Login'
import { JoinPage } from './pages/Join'
import { ApplyPage } from './pages/Apply'
import { HqShell } from './pages/Hq'
import { OrgSwitcher } from './components/OrgSwitcher'
import { activeOrgOf } from './lib/orgs'
import { featureOn, groupOn } from './lib/service'
import { IS_LITE_MODE, menuOn, featureMenuOn } from './config/appMode'
import { useBackClose } from './lib/historyNav'
import { getSignTarget, parseSignTarget, setSignTarget } from './lib/signSlot'
import type { ScreenKey } from './lib/types'
import { EvalViewer } from './pages/EvalViewer'
import { AuditorMode } from './pages/AuditorMode'
import { UserManualButton } from './components/UserManual'
import { PeriodPrintButton } from './components/PeriodPrint'
import { EVAL_VIEW_EVENT, evalViewHashOn, readEvalView } from './lib/evalView'
import { AUDITOR_EVENT, auditorHashOn, readAuditor } from './lib/auditor'
import { TabletBand, TabletButton, TabletLock } from './components/Tablet'
import { MissingRequestBand } from './components/OfficeBand'
import { ReasonDialog } from './components/ReasonDialog'
import { StorageDialog } from './components/StorageTools'
import { StaffPickerButton } from './components/StaffPicker'
import { BRAND_EN, BRAND_LITE_EN, brandKo } from './lib/brand'

const VISIBLE_COUNT = ALL_ITEMS.filter((i) => !i.hidden && menuOn(i.key)).length

/* ───────── 상단 얇은 헤더: 로고·시설명·현황·계정 ───────── */
function Header({ onOpenMenu, onOpenRail }: { onOpenMenu: () => void; onOpenRail: () => void }) {
  const { state, railOpen, setRailOpen, today, go, screen } = useStore()
  const [storageOpen, setStorageOpen] = useState(false)
  const out = state.residents.filter((r) => r.status === '외출중').length
  const prep = useMemo(() => summarize(computeEvalStatus(state), activeEvalItems(state)), [state])
  const org = activeOrgOf(state)
  const evalMenuOn = featureOn(state, 'evalPrep') && featureMenuOn('evalPrep')
  return (
    /* 상단 헤더 띠 — 아래 가장자리에 지금 대분류의 포인트 색을 3px로 깐다(2026-12-17).
     * 사이드바·탭·화면 머리와 같은 색이라 메뉴를 옮기면 띠도 함께 따라간다. */
    <header className="relative z-30 flex h-[46px] shrink-0 items-center gap-1 border-b border-hq-900 bg-hq-900 px-2 text-white sm:gap-2 sm:px-4">
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] mp-line" />
      <button
        onClick={onOpenMenu}
        title="메뉴 열기"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/10 text-hq-100 transition hover:bg-white/20 hover:text-white lg:hidden"
      >
        <Icon.menu className="h-4 w-4" />
      </button>

      {/* 기관명(로고) 영역 — 누르면 언제든 첫 화면(일일 현황)으로 */}
      <button
        onClick={() => go('home')}
        title={`${org?.name ?? brandKo(IS_LITE_MODE)} · 첫 화면(일일 현황)으로`}
        aria-label={`${org?.name ?? brandKo(IS_LITE_MODE)} 홈으로`}
        className="group flex shrink-0 cursor-pointer items-center gap-2.5 rounded-lg py-1 pl-0.5 pr-2 text-left transition hover:bg-white/10 active:translate-y-[0.5px]"
      >
        <CareOnTile size={32} className="transition group-hover:shadow-md group-hover:brightness-105" />
        <span className="hidden leading-tight xl:block">
          <span className="flex items-center gap-1.5 whitespace-nowrap text-[13.5px] font-bold tracking-tight text-white transition group-hover:text-brand-200">
            <span className="hidden max-w-[86px] truncate sm:inline sm:max-w-none">{org?.name ?? '아름다운요양원'}</span>
            <span className="hidden rounded-md bg-brand-400 px-1.5 py-[1px] text-[11.5px] font-extrabold tracking-wide text-hq-900 transition group-hover:bg-brand-300 sm:inline-block">
              {IS_LITE_MODE ? BRAND_LITE_EN : BRAND_EN}
            </span>
          </span>
          <span className="hidden whitespace-nowrap text-[11.5px] font-medium text-hq-300 transition group-hover:text-hq-200 2xl:block">
            {IS_LITE_MODE ? `${brandKo(true)} · 실무 간략판` : `기록·평가 통합 플랫폼 · ${brandKo()}`}
          </span>
        </span>
      </button>

      {/* 지금 기관기호(사업체) — 2개 이상이면 눌러서 전환한다 */}
      <OrgSwitcher />

      <span className="mx-1 hidden h-6 w-px bg-white/15 min-[1400px]:block" />

      {/* 날짜만 남긴다 — 입소·외출 인원은 일일 현황판과 우측 수급자 패널이 이미 보여 준다(헤더 중복 제거) */}
      <div className="hidden shrink-0 items-center gap-2 text-[13px] text-hq-300 min-[1400px]:flex">
        <span className="whitespace-nowrap font-semibold text-hq-100">{fmtKoFull(today)}</span>
        {out ? (
          <span className="chip shrink-0 whitespace-nowrap border-warn-400/50 bg-warn-400/20 text-warn-100">외출 {out}</span>
        ) : null}
      </div>

      <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-1.5">
        {/* 휴대폰(360·390px)에서는 헤더가 좁아 [사용 매뉴얼]은 메뉴 서랍 맨 아래로 옮긴다(기능은 그대로) */}
        <span className="hidden shrink-0 sm:block">
          <UserManualButton />
        </span>
        <PeriodPrintButton />
        {evalMenuOn ? (
        <button
          onClick={() => go('evalPrep')}
          title={`평가 서류 — ${prep.total}지표 중 충족 ${prep.done} · 부족 ${prep.short} · 주의 ${prep.warn}`}
          className={cn(
            'hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[13px] font-bold transition sm:flex',
            screen === 'evalPrep'
              ? 'border-manual-300/70 bg-manual-700 text-white shadow-sm'
              : 'border-white/15 bg-white/5 text-hq-100 hover:border-white/30 hover:bg-white/10 hover:text-white',
          )}
        >
          <Icon.doc className="h-3.5 w-3.5 text-manual-200" />
          <span className="hidden lg:inline">평가 서류</span>
          <span className="num rounded bg-brand-400 px-1 py-[1px] text-[11.5px] font-extrabold text-hq-900">
            {prep.pct}%
          </span>
          {prep.short ? (
            <span className="num hidden rounded bg-warn-300 px-1 py-[1px] text-[11px] font-extrabold text-manual-900 sm:inline">
              {prep.short}
            </span>
          ) : null}
        </button>
        ) : null}
        {/* 1600px 이상에서 '자동 저장' 배지가 헤더를 넘쳐 우측 직원 칸·로그아웃이 잘렸다 → 배지는 [저장본 관리] 창에만 둔다 */}
        <button
          onClick={onOpenRail}
          title="수급자 패널"          className={cn(
            'flex h-8 items-center gap-1.5 rounded-lg border px-1.5 text-[13px] font-semibold transition sm:px-2.5',
            railOpen ? 'border-brand-400 bg-brand-400/20 text-white' : 'border-white/15 bg-transparent text-hq-100 hover:bg-white/10 hover:text-white',
          )}
        >
          <Icon.user className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">수급자</span>
        </button>
        <TabletButton />
        <button
          onClick={() => setStorageOpen(true)}
          title="저장본 관리 — 이 브라우저 저장본·이전 판 불러오기·JSON 내려받기·초기화"
          className="hidden h-8 w-8 place-items-center rounded-lg border border-white/15 bg-transparent text-hq-300 transition hover:bg-white/10 hover:text-white lg:grid"
        >
          <Icon.reset className="h-4 w-4" />
        </button>
        {state.hq?.remote ? (
          <span className="flex items-center gap-1.5 rounded-lg border border-brand-400/50 bg-white/10 px-2.5 py-1 text-[12.5px] font-bold text-hq-100">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
            본사 운영자 · 원격 지원
          </span>
        ) : (
          <UserSwitcher />
        )}
      </div>
      <StorageDialog open={storageOpen} onClose={() => setStorageOpen(false)} />
    </header>
  )
}

/* ───────── 원격 지원 중 띠 — 회원사 화면 위에 본사 운영자가 들어와 있음을 알린다 ───────── */
function RemoteBanner() {
  const { state, update, setFlash } = useStore()
  const remote = state.hq?.remote
  if (!remote) return null
  const member = state.hq?.members.find((m) => m.id === remote.memberId)
  const started = new Date(remote.startedAt.replace(' ', 'T')).getTime()
  const mins = Math.max(0, Math.round((Date.now() - started) / 60000))

  const back = () => {
    update((d) => {
      const prev = d.hq.remote?.prevSession
      d.hq.audit.unshift({
        id: `au${Date.now()}`,
        at: nowStamp(),
        actor: d.hq.session?.name ?? '본사 운영자',
        memberId: remote.memberId,
        memberName: member?.name,
        action: '원격 종료',
        detail: `${member?.name ?? '회원사'} 원격 지원을 종료했습니다. (${mins}분)`,
      })
      d.session = prev?.at ? prev : { userId: d.session?.userId ?? '직1' }
      d.hq.remote = null
    })
    setFlash('원격 지원을 종료하고 본사 어드민으로 복귀했습니다.')
  }

  return (
    <div className="z-40 flex flex-wrap items-center gap-x-2 gap-y-1 bg-hq-900 px-3 py-1.5 text-[12.5px] text-white sm:px-4">
      <span className="flex items-center gap-1.5 font-bold">
        <span aria-hidden="true">🛠️</span>
        원격 지원 중: {member?.name ?? remote.memberId}
        {member && !member.primary ? <span className="rounded bg-white/15 px-1.5 py-[1px] text-[10.5px] font-semibold text-hq-100">가상 회원사 · 데모 데이터</span> : null}
      </span>
      <span className="hidden text-[11.5px] text-hq-300 sm:inline">본사 운영자 · 감사로그 기록됨 · {mins}분 경과</span>
      <button
        onClick={back}
        className="ml-auto shrink-0 rounded-md border border-brand-300 bg-brand-400 px-2 py-1 text-[12px] font-extrabold text-hq-900 transition hover:bg-brand-300"
      >
        본사 어드민으로 복귀
      </button>
    </div>
  )
}

/* ───────── 본사 공지 띠 — HQ-6 서비스 제어에서 켜면 회원사 첫 화면 위에 뜬다 ───────── */
function ServiceBanner() {
  const { state } = useStore()
  const [closed, setClosed] = useState(false)
  const b = state.hq?.service?.banner
  if (!b?.on || !b.text.trim() || closed) return null
  return (
    <div className="z-40 flex items-center gap-2 border-b border-hq-200 bg-hq-50 px-3 py-1.5 text-[12.5px] text-hq-900 sm:px-4">
      <span className="rounded bg-hq-800 px-1.5 py-[1px] text-[10.5px] font-extrabold text-white">본사 공지</span>
      <span className="min-w-0 flex-1 truncate font-semibold">{b.text}</span>
      <button onClick={() => setClosed(true)} className="shrink-0 rounded px-1.5 py-0.5 text-[11.5px] font-bold text-hq-700 hover:bg-hq-100">
        닫기
      </button>
    </div>
  )
}

/* ───────── 본사가 끈 메뉴 — 회원사 화면에서는 열리지 않고 안내만 보인다 ───────── */
function ServiceOff({ label, feature }: { label: string; feature?: boolean }) {
  const { go } = useStore()
  return (
    <div className="mx-auto mt-10 max-w-[520px] rounded-xl border border-ink-200 bg-white p-6 text-center shadow-card">
      <Icon.alert className="mx-auto h-8 w-8 text-ink-500" />
      <h2 className="mt-2 t-h2">{feature ? '지금 사용하지 않는 기능입니다' : '지금 사용하지 않는 메뉴입니다'}</h2>
      <p className="mt-1 t-desc">
        운영사 케어온 프로가 이 회원사 요금제에서 <b className="text-ink-800">{label}</b> 메뉴를 잠시 닫았습니다. 필요하시면 아래
        <b className="text-ink-800"> 7-1 시설정보 → 본사 지원·문의</b>로 요청해 주세요. 본사에서 켜면 이 화면이 바로 열립니다.
      </p>
      <button onClick={() => go('home')} className="mt-3 rounded-lg border border-ink-200 px-3 py-1.5 text-[13px] font-semibold text-ink-800 hover:bg-ink-50">
        일일 현황으로
      </button>
    </div>
  )
}

/* ───────── 간략판(careon-lite)이 켜 두지 않은 화면 ───────── */
function LiteOff({ label, no }: { label?: string; no?: string }) {
  const { go } = useStore()
  return (
    <div className="mx-auto mt-10 max-w-[520px] rounded-xl border border-ink-200 bg-white p-6 text-center shadow-card">
      <Icon.alert className="mx-auto h-8 w-8 text-ink-500" />
      <h2 className="mt-2 t-h2">간략판에서는 열지 않는 화면입니다</h2>
      <p className="mt-1 t-desc">
        지금 보고 계신 곳은 실무 간략판(careon-lite)입니다.{' '}
        {label ? (
          <>
            <b className="text-ink-800">{no ? `${no} ` : ''}{label}</b> 화면은 본진 케어온 프로(careon)에 있습니다.
          </>
        ) : null}
        {' '}여기에는 수급자·요양급여·간호급여·직원/근무일정 기록만 올려 두었습니다.
      </p>
      <button onClick={() => go('home')} className="mt-3 rounded-lg border border-ink-200 px-3 py-1.5 text-[13px] font-semibold text-ink-800 hover:bg-ink-50">
        일일 현황으로
      </button>
    </div>
  )
}

/* ───────── 로그인 직원(직책) 전환 — 권한 테스트용 ───────── */
function UserSwitcher() {
  const { state, update, setFlash } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId) ?? state.staff[0]
  const roles = rolesOf(state)

  const logout = () => {
    update((d) => {
      d.session = { userId: d.session?.userId ?? '직1' }
    })
    setFlash('로그아웃했습니다. 휴대폰 번호로 다시 로그인하세요.')
  }
  return (
    <>
    {/* 휴대폰: [직] 배지를 눌러 직원 목록(바텀시트)에서 고른다 — 어르신 선택과 같은 결 */}
    <StaffPickerButton />
    <label
      className="ml-0 hidden shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 py-1 pl-0.5 pr-1.5 transition hover:border-brand-400/70 hover:bg-white/10 md:ml-1 md:flex md:gap-2 md:pl-1 md:pr-2"
      title="접속 직원·직책을 바꿔 권한을 테스트합니다"
    >
      <span className={cn('grid h-6 w-6 place-items-center rounded-md text-[12px] font-bold', roles.includes('대표') ? 'bg-brand-400 text-hq-900' : 'bg-white/15 text-hq-100')}>
        {roles.includes('대표') ? '대' : '직'}
      </span>
      <select
        value={me?.id ?? ''}
        onChange={(e) => {
          const s = state.staff.find((x) => x.id === e.target.value)
          if (!s || s.locked) {
            setFlash(`${s?.name ?? '그'} 계정은 퇴사 또는 잠금 처리된 계정입니다.`)
            return
          }
          update((d) => {
            d.session = { userId: e.target.value, at: new Date().toISOString(), phone: s.phone }
          })
        }}
        /* 이름 + 직책이 오른쪽에서 잘리지 않게 — 칸 폭은 글자 길이에 맞춰 늘리고(max-w는 넉넉히), 글자는 12px */
        className="block w-auto max-w-[176px] cursor-pointer bg-transparent pr-0.5 text-[12px] font-semibold text-white outline-none lg:max-w-[210px] xl:max-w-[240px]"
        aria-label="접속 직원·직책 전환"
        title="접속 직원·직책 전환 (같은 휴대폰 로그인으로 다시 들어갑니다)"
      >
        {state.staff.map((s) => {
          /* 헤더가 좁아도 잘리지 않게 이름 + 첫 직책만 — 전체 직책은 옵션을 펼쳤을 때 보인다 */
          const first = rolesSuffixOf(s).split('·')[0]
          return (
            <option key={s.id} value={s.id} disabled={!!s.locked} className="bg-white text-ink-900">
              {s.name}
              {first ? ` · ${first}` : ''}
              {s.locked ? ' (잠금)' : ''}
            </option>
          )
        })}
      </select>
      {/* 복수 직책(겸직)은 select에 첫 직책만 보이고, 전체 직책은 마우스를 올리면 보인다 */}
    </label>
    <button
      onClick={logout}
      title="로그아웃 — 휴대폰 번호로 다시 로그인"
      aria-label="로그아웃"
      className="ml-0.5 shrink-0 rounded-lg border border-white/15 bg-white/5 px-1 py-1 text-[11.5px] font-bold text-hq-100 transition hover:border-white/30 hover:bg-white/10 hover:text-white sm:ml-1 sm:px-2 sm:text-[12px]"
    >
      로그아웃
    </button>
    </>
  )
}

/* ───────── 권한 없는 화면 ───────── */
function NoAccess() {
  const { state, screen, go } = useStore()
  const doc = DOC_MAP[screen]
  const roleText = staffLabel(state.staff.find((s) => s.id === state.session?.userId))
  return (
    <div className="mx-auto mt-10 max-w-[520px] rounded-xl border border-ink-200 bg-white p-6 text-center shadow-card">
      <Icon.alert className="mx-auto h-8 w-8 text-warn-500" />
      <h2 className="mt-2 t-h2">접근 권한이 없습니다</h2>
      <p className="mt-1 t-desc">
        현재 직책 <b className="text-ink-800">{roleText}</b>에는 {doc ? `[${doc.no} ${doc.label}]` : '이 화면'} 조회 권한이 없습니다.
        권한은 대표(원장)와 시설장이 5-4 권한 설정에서 부여합니다. 지금 로그인: {state.staff.find((s) => s.id === state.session?.userId)?.name}
      </p>
      <button onClick={() => go('home')} className="mt-3 rounded-lg border border-ink-200 px-3 py-1.5 text-[13px] font-semibold text-ink-800 hover:bg-ink-50">
        일일 현황으로
      </button>
    </div>
  )
}

/* ───────── 열린 화면 탭 ───────── */
function TabBar() {
  const { tabs, screen, go, closeTab } = useStore()
  const barRef = useRef<HTMLDivElement | null>(null)
  /* 모바일에서 탭이 여러 개면 지금 화면 탭이 가로 스크롤 밖으로 밀리지 않게 따라간다 */
  useEffect(() => {
    const el = barRef.current?.querySelector<HTMLElement>('[data-active="1"]')
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [screen, tabs.length])
  return (
    <div ref={barRef} className="flex h-[34px] shrink-0 items-center gap-1 overflow-x-auto border-b border-ink-200 bg-ink-50 px-2 sm:px-4">
      {tabs.map((t) => {
        const { item } = t === 'home' ? { item: { no: '홈', label: '일일 현황' } } : navOf(t)
        const on = t === screen
        return (
          <div
            key={t}
            data-active={on ? '1' : undefined}
            className={cn(
              'group flex shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 px-2.5 py-1.5 text-[13px] transition',
              on ? 'border-ink-300 bg-white font-bold text-[color:var(--m-700)] shadow-[inset_0_2px_0_0_var(--m-600)]' : 'border-transparent text-ink-700 hover:bg-white/70 hover:text-ink-800',
            )}
          >
            <button onClick={() => go(t)} className="flex items-center gap-1.5" title={`${item.no} ${item.label}`}>
              <span className={cn('num text-[11.5px] font-bold', on ? 'rounded px-1 mp-soft' : 'text-ink-600')}>{item.no}</span>
              <span className="max-w-[220px] truncate">{item.label}</span>
            </button>
            {tabs.length > 1 ? (
              <button
                onClick={() => closeTab(t)}
                className="rounded p-0.5 text-ink-500 transition hover:bg-ink-100 hover:text-ink-700"
                title="탭 닫기"
              >
                <Icon.close className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        )
      })}
      <div className="ml-auto hidden shrink-0 items-center gap-1 pr-1 text-[12px] text-ink-600 2xl:flex">
        <span className="kbd">전체 {VISIBLE_COUNT}개 화면</span>
        <span>좌측 메뉴에서 대분류를 펼쳐 화면을 엽니다</span>
      </div>
    </div>
  )
}

/* 2026-12-01 문서 통합 — 정리한 옛 메뉴로 들어오면 통합 화면의 해당 탭으로 보낸다 */
const MERGED_TAB: Record<string, { to: ScreenKey; tab: string }> = {
  'm-2-1-1': { to: 'care', tab: 'meal' }, // 2-1-1 통합식사도움기록 → 2-1 [식사 도움]
  'm-2-1-3': { to: 'care', tab: 'special' }, // 2-1-3 요양급여 특이사항 → 2-1 [특이사항]
  /* 2026-12-12 사용자 지시 — 3-1의 「3-1-2 활력」·「3-1-4 체중·구강·응급」 탭을 없앴다.
   *  옛 메뉴로 들어와도 빈 화면이 되지 않게 모두 3-1 간호일지(활력 칸 포함)로 보낸다. */
  'm-2-1-2': { to: 'nurse', tab: 'log' }, // 2-1-2 바이탈·투약 → 3-1 간호일지
  'm-3-1-1': { to: 'nurse', tab: 'log' }, // 3-1-1 통합 간호관리 → 3-1 간호일지
  'm-3-1-2': { to: 'nurse', tab: 'log' }, // 3-1-2 체중 관리 → 3-1 간호일지(체중 칸)
  'm-3-1-3': { to: 'nurse', tab: 'log' }, // 3-1-3 구강 점검 → 3-1 간호일지(구강 칸)
  'm-3-1-4': { to: 'nurse', tab: 'log' }, // 3-1-4 응급상황 → 3-1 간호일지
}

/* ───────── 일지 표 「틀 고정」 — 표 머리가 화면 위에 닿으면 그 상자를 세로 스크롤 상자로 ─────────
 * 표를 옆으로 밀기 위해 바깥 상자에 overflow-x가 걸려 있으면 그 상자가 세로 스크롤 기준이 되어
 * 화면을 내려도 날짜·요일 머리행이 따라오지 않는다(index.css .freeze-tbl 참고).
 * 표 머리가 화면(탭 줄 바로 아래)에 닿은 뒤부터만 상자 안에서 스크롤되고, 그전에는 화면이 그대로 내려간다. */
function useFreezeTables(key: string) {
  useEffect(() => {
    const main = document.querySelector('main')
    if (!main) return
    let raf = 0
    const update = () => {
      raf = 0
      const mtop = main.getBoundingClientRect().top
      /* 화면 아래 끝까지 채우는 높이 — 표가 화면 위로 지나가면 아래 빈자리가 생기지 않게 */
      const room = Math.max(240, Math.round(window.innerHeight - mtop))
      main.querySelectorAll<HTMLElement>('.freeze-tbl').forEach((el) => {
        const r = el.getBoundingClientRect()
        const pinned = el.dataset.pinned === '1'
        /* 머리행이 화면 위에 닿으면 고정하고, 다시 화면 안으로 들어오면 푼다
         * (붙는 순간과 풀리는 순간에 간격을 두어 깜박임을 막는다) */
        const on = pinned ? r.top <= mtop + 24 : r.top <= mtop + 2
        if (!on) {
          if (pinned) {
            delete el.dataset.pinned
            el.style.maxHeight = ''
            el.style.removeProperty('--ft-top')
          }
          return
        }
        /* 가로로 밀기만 필요한 표(화면보다 짧은 표)는 세로 스크롤 상자로 만들지 않는다 */
        if (!pinned && el.scrollHeight <= room + 8) return
        el.dataset.pinned = '1'
        el.style.maxHeight = `${room}px`
        /* 화면을 더 내려 표가 탭 줄 위로 조금 지나갔으면, 머리행은 그만큼 내려 붙여
         * 어느 자리에서든 탭 줄 바로 밑에 걸리게 한다 */
        el.style.setProperty('--ft-top', `${Math.max(0, Math.round(mtop - r.top))}px`)
      })
    }
    const req = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    main.addEventListener('scroll', req, { passive: true })
    window.addEventListener('resize', req)
    /* 주(週)·수급자를 바꾸면 표가 새로 그려진다 — 새 표도 같은 규칙으로 */
    const mo = new MutationObserver(req)
    mo.observe(main, { childList: true, subtree: true })
    req()
    const t = window.setTimeout(update, 400)
    return () => {
      main.removeEventListener('scroll', req)
      window.removeEventListener('resize', req)
      mo.disconnect()
      window.clearTimeout(t)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [key])
}

function Shell() {
  const { railOpen, setRailOpen, printNode, flash, screen, state, go, setRid, setTabHint } = useStore()
  useFreezeTables(screen)
  /* 메뉴별 포인트 색 — 지금 화면이 속한 대분류 번호를 <html data-menu>에 달아 둔다
   * (2-1·2-2·2-5 … 모두 2번 하늘색, 3번 화면은 보라색 — index.css 의 ① 항목) */
  useEffect(() => {
    const id = screen === 'home' ? '1' : navOf(screen).group.id
    document.documentElement.dataset.menu = (id.match(/^\d+/) ?? ['1'])[0]
  }, [screen])
  const allowed = screen === 'home' || access(state, screen).canView
  /* 본사 서비스 제어 — 이 화면이 속한 대분류(또는 기능)가 꺼져 있으면 열지 않는다 */
  const nav = screen === 'home' ? null : navOf(screen)
  const blockedGroup = nav && !groupOn(state, nav.group.id) ? nav.group.full : undefined
  const blockedFeature = screen === 'evalPrep' && !featureOn(state, 'evalPrep')
  /* 간략판(careon-lite) — 켜 두지 않은 화면은 홈 링크·옛 탭으로 들어와도 열지 않는다 */
  const liteOff = IS_LITE_MODE && screen !== 'home' && !menuOn(screen)

  /* PC 결재란의 QR(#doc/…)로 휴대폰에서 들어온 경우 — 그 문서가 있는 화면·어르신으로 이동 */
  useEffect(() => {
    const t = getSignTarget()
    if (!t) return
    if (t.rid) setRid(t.rid)
    go(t.screen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /* 통합으로 정리한 옛 메뉴 — 그 화면이 열리면 통합 화면의 탭으로 즉시 옮긴다 */
  useEffect(() => {
    const m = MERGED_TAB[screen]
    if (!m) return
    setTabHint(m.tab)
    go(m.to)
  }, [screen, go, setTabHint])

  const [drawer, setDrawer] = useState(false)
  const [menuDrawer, setMenuDrawer] = useState(false)
  /* 모바일 서랍도 뒤로가기 한 번으로 닫힌다 */
  useBackClose(menuDrawer, () => setMenuDrawer(false))
  useBackClose(drawer, () => setDrawer(false))
  const Page = PAGES[screen]

  const openRail = () => {
    if (window.innerWidth < 1440) setDrawer(true)
    else setRailOpen(!railOpen)
  }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-ink-50">
      {/* 네이버처럼 좌우 여백을 두고 가운데로 모은 작업 영역 — 큰 화면에서도 본문이 끝없이 퍼지지 않는다
          · 1400px: 1440·1280 화면에서 양쪽 여백이 남고, 1600px 이상에서는 1520px까지 넓혀 표를 살린다 */}
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1400px] flex-col overflow-hidden bg-ink-50 min-[1600px]:max-w-[1520px] lg:border-x lg:border-ink-200">
      {state.hq?.remote ? <RemoteBanner /> : null}
      <TabletBand />
      <MissingRequestBand />
      <Header onOpenMenu={() => setMenuDrawer(true)} onOpenRail={openRail} />
      <ServiceBanner />

      <div className="flex min-h-0 flex-1">
        <div className="hidden lg:block">
          <Sidebar />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <TabBar />
          <div className="flex min-h-0 flex-1">
            <main className="min-w-0 flex-1 overflow-y-auto">
              <div className="mx-auto w-full px-4 py-4 sm:px-5">
                {liteOff ? (
                  <LiteOff label={nav?.item.label} no={nav?.item.no} />
                ) : blockedGroup ? (
                  <ServiceOff label={blockedGroup} />
                ) : blockedFeature ? (
                  <ServiceOff label="10-11 평가 서류" feature />
                ) : !allowed ? (
                  <NoAccess />
                ) : Page ? (
                  <Page />
                ) : (
                  <RecordsPage screen={screen} />
                )}
              </div>
            </main>
            {railOpen && screen !== 'm-1-2' && !screen.startsWith('m-11-') ? (
              <aside className="hidden w-[224px] shrink-0 border-l border-ink-200 bg-white min-[1440px]:block">
                <ResidentRail />
              </aside>
            ) : null}
          </div>
        </div>
      </div>
      </div>

      {menuDrawer ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/40" onClick={() => setMenuDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[252px] max-w-[86vw] flex-col bg-hq-800 shadow-lift">
            <Sidebar className="w-full" onNavigate={() => setMenuDrawer(false)} onClose={() => setMenuDrawer(false)} />
          </div>
        </div>
      ) : null}

      {drawer ? (
        <div className="fixed inset-0 z-50 min-[1440px]:hidden">
          <div className="absolute inset-0 bg-ink-900/40" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[286px] max-w-[86vw] flex-col bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2">
              <span className="text-[13.5px] font-bold text-ink-800">수급자 선택</span>
              <button onClick={() => setDrawer(false)} className="rounded-lg p-1 text-ink-600 hover:bg-ink-50">
                <Icon.close className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <ResidentRail />
            </div>
          </div>
        </div>
      ) : null}
      <Toast msg={flash} />
      <ReasonDialog />
      {state.tablet?.on && !state.tablet?.staffId ? <TabletLock /> : null}
      {createPortal(
        <div className="print-layer" aria-hidden="true">
          {printNode}
        </div>,
        document.body,
      )}
    </div>
  )
}

export default function App() {
  const [signCode, setSignCode] = useState(() => readSignCode())
  const [joinCode, setJoinCode] = useState(() => readJoinCode())
  const [applyOpen, setApplyOpen] = useState(() => readApply())
  const [hqEntry, setHqEntry] = useState(() => readHqEntry())
  /* 평가자 열람 모드 — 인증 세션과 별개로 열려 있다(로그아웃해도 유지) */
  const [evalOpen, setEvalOpen] = useState(() => !!readEvalView() || evalViewHashOn())
  /* 평가자 전용 모드 — 인증 세션과 별개로 열려 있고, 종료는 대표·시설장 비밀번호로만 */
  const [auditorOn, setAuditorOn] = useState(() => !!readAuditor() || auditorHashOn())
  useEffect(() => {
    const onHash = () => {
      setSignCode(readSignCode())
      setJoinCode(readJoinCode())
      setApplyOpen(readApply())
      setHqEntry(readHqEntry())
      setSignTarget(parseSignTarget(window.location.hash))
      setEvalOpen(!!readEvalView() || evalViewHashOn())
      setAuditorOn(!!readAuditor() || auditorHashOn())
    }
    const onView = () => setEvalOpen(!!readEvalView() || evalViewHashOn())
    const onAuditor = () => setAuditorOn(!!readAuditor() || auditorHashOn())
    onHash()
    window.addEventListener('hashchange', onHash)
    window.addEventListener(EVAL_VIEW_EVENT, onView)
    window.addEventListener(AUDITOR_EVENT, onAuditor)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener(EVAL_VIEW_EVENT, onView)
      window.removeEventListener(AUDITOR_EVENT, onAuditor)
    }
  }, [])

  return (
    <StoreProvider>
      {signCode ? (
        <SignEntry code={signCode} />
      ) : joinCode ? (
        <JoinPage code={joinCode} />
      ) : applyOpen ? (
        <ApplyPage />
      ) : (
        <Root hqEntry={hqEntry} evalOpen={evalOpen} onEvalEnd={() => setEvalOpen(false)} auditorOn={auditorOn} onAuditorEnd={() => setAuditorOn(false)} />
      )}
    </StoreProvider>
  )
}

/* #sign/… — 열람 및 서명 요청(직원·운영위원)이면 그 전용 화면, 보호자 서명 요청이면 기존 화면 */
function SignEntry({ code }: { code: string }) {
  const { state } = useStore()
  const task = signTaskOf(state, code)
  return task ? <SignTaskSignPage id={code} /> : <GuardianSignPage code={code} />
}

function readApply() {
  return window.location.hash === '#apply' || window.location.hash === '#join-org'
}

/** 본사 운영자 전용 입구 — #hq 로 들어오면 요양원 로그인과 섞이지 않게 본사 로그인만 연다.
 *  간략판(careon-lite)에는 본사(슈퍼어드민)를 두지 않는다. */
function readHqEntry() {
  if (IS_LITE_MODE) return false
  return window.location.hash === '#hq'
}

/* 로그인 전에는 로그인 화면만, 잠긴 계정은 즉시 차단한다.
 * 본사 운영자 로그인(hq.session)은 요양원 로그인과 별개로 먼저 판단한다. */
function Root({
  hqEntry,
  evalOpen,
  onEvalEnd,
  auditorOn,
  onAuditorEnd,
}: {
  hqEntry?: boolean
  evalOpen?: boolean
  onEvalEnd?: () => void
  auditorOn?: boolean
  onAuditorEnd?: () => void
}) {
  const { state } = useStore()
  /* 평가자 전용 모드 — 로그인·본사 화면보다 먼저. 간략판(careon-lite)에는 두지 않는다. */
  if (auditorOn && !IS_LITE_MODE) return <AuditorMode onEnd={onAuditorEnd ?? (() => undefined)} />
  /* 열람 모드는 로그인·본사 화면보다 먼저 — 로그아웃 상태에서도 이 화면만 남는다.
   * 간략판(careon-lite)에는 공단 평가자 열람 모드를 두지 않는다. */
  if (evalOpen && !IS_LITE_MODE) return <EvalViewer onEnd={onEvalEnd ?? (() => undefined)} />
  const me = state.staff.find((s) => s.id === state.session?.userId)
  /* 간략판은 같은 주소(깃허브 페이지) 아래라 브라우저 저장본을 본진과 함께 쓴다 —
   * 본진에서 남은 본사 로그인·원격 지원 상태가 간략판 화면을 가로막지 않게 여기서 무시한다. */
  const hqSession = IS_LITE_MODE ? undefined : state.hq?.session
  const remote = IS_LITE_MODE ? undefined : state.hq?.remote
  /* #hq — 본사 운영자 전용 입구(요양원 직원 로그인과 완전히 분리) */
  if (hqEntry && !hqSession) return <LoginPage hqMode />
  if (hqSession && !remote) return <HqShell />
  if (remote) {
    if (!state.session?.at || !me) return <HqShell />
    /* 원격 지원 중에는 회원사 대표 계정으로 요양원 화면을 그대로 연다 */
    return <Shell />
  }
  if (me && me.locked) return <LockedAccount name={me.name} />
  if (!state.session?.at || !me) return <LoginPage />
  return <Shell />
}

/* 퇴사·잠금 계정 — 어떤 화면도 열어 주지 않고 로그인으로 돌려보낸다 */
function LockedAccount({ name }: { name: string }) {
  const { update, setFlash } = useStore()
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-ink-50 px-4">
      <div className="w-full max-w-[420px] rounded-2xl border border-danger-200 bg-white p-6 text-center shadow-card">
        <Icon.alert className="mx-auto h-9 w-9 text-danger-500" />
        <h2 className="mt-2 t-h2">퇴사 또는 잠금 처리된 계정입니다</h2>
        <p className="mt-1 t-desc">
          <b className="text-ink-800">{name}</b> 계정은 대표(원장)가 잠금 처리했습니다. 기록 열람·작성이 모두 막힙니다.
          재직 확인이 필요하면 대표에게 잠금 해제를 요청하세요.
        </p>
        <button
          onClick={() => {
            update((d) => {
              d.session = { userId: d.session?.userId ?? '' }
            })
            setFlash('로그인 화면으로 돌아왔습니다.')
          }}
          className="mt-3 rounded-lg bg-brand-500 px-3.5 py-2 text-[13.5px] font-bold text-white hover:bg-brand-600"
        >
          로그인 화면으로
        </button>
      </div>
    </div>
  )
}

function readSignCode() {
  const m = window.location.hash.match(/^#sign\/(.+)$/)
  return m ? decodeURIComponent(m[1]) : ''
}

/** 직원 초대 링크(#join/코드) — 그 화면에서 바로 가입 신청을 쓴다 */
function readJoinCode() {
  const m = window.location.hash.match(/^#join\/([A-Za-z0-9-]+)$/)
  return m ? decodeURIComponent(m[1]) : ''
}
