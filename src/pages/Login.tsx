import { useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Banner, Modal } from '../components/ui'
import { hasRole, rolesSuffixOf, rolesTextOf } from '../lib/permissions'
import { cn } from '../lib/cn'
import { CareOnTile } from '../components/CareOnLogo'
import { deviceSummary } from '../components/Signature'
import { DEFAULT_PASSWORD, digitsOf, nameKey, signIn, signInPhone } from '../lib/accounts'
import { JoinForm } from './Join'
import { HqLoginModal, HqLoginPage } from '../components/HqLogin'
import { IS_LITE_MODE } from '../config/appMode'
import { BRAND_EN, BRAND_LITE_EN, brandKo } from '../lib/brand'

/* ────────────────────────────────────────────────────────────
 * 로그인 — 운영 흐름 그대로
 *  · 아이디·비밀번호 로그인 / 휴대폰 번호 로그인 (5-1 명부 기준)
 *  · 퇴사·잠금 계정, 승인 대기·반려 신청은 사유와 함께 즉시 차단
 *  · 초대 코드로 직원 가입 신청([가입 신청]) — 대표가 승인해야 계정이 만들어진다
 *  · 시제품 편의를 위해 하단 '직원 목록에서 선택'은 남겨 둔다(퇴사·잠금 계정은 목록에서도 막힘)
 * ──────────────────────────────────────────────────────────── */

function formatPhone(v: string) {
  const d = digitsOf(v).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`
}

export function LoginPage({ hqMode }: { hqMode?: boolean }) {
  const { state, update, setFlash } = useStore()
  const [mode, setMode] = useState<'id' | 'phone'>('id')
  const [loginId, setLoginId] = useState('')
  const [pw, setPw] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [showList, setShowList] = useState(false)
  const [joinOpen, setJoinOpen] = useState(false)
  const [hqOpen, setHqOpen] = useState(!!hqMode)

  const enter = (staffId: string, via: 'id' | 'phone' | 'list') => {
    const s = state.staff.find((x) => x.id === staffId)
    if (!s) return
    update((d) => {
      d.session = { userId: s.id, at: new Date().toISOString(), phone: s.phone }
      d.settings.lastSaved = new Date().toISOString()
    })
    setFlash(
      s.locked
        ? `${s.name} 계정은 퇴사 또는 잠금 처리된 계정입니다.`
        : via === 'phone'
          ? `${s.name} ${rolesTextOf(s)} — 등록된 휴대폰 번호로 로그인했습니다. 직책 권한이 적용됩니다.`
          : `${s.name} ${rolesTextOf(s)}로 접속했습니다.`,
    )
  }

  const submit = () => {
    const r = mode === 'id' ? signIn(state, loginId, pw) : signInPhone(state, phone)
    if (!r.ok) {
      setError(r.reason)
      return
    }
    setError('')
    enter(r.staff.id, mode === 'id' ? 'id' : 'phone')
  }

  /* #hq 전용 입구 — 요양원 로그인 폼 없이 본사 로그인만 보여 준다 */
  if (hqMode) return <HqLoginPage />

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-ink-50 px-4 py-8">
      <div className="w-full max-w-[430px]">
        <div className="mb-4 flex items-center justify-center gap-2.5">
          <CareOnTile size={44} />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[17px] font-extrabold tracking-tight text-ink-900">{brandKo(IS_LITE_MODE)}</span>
              <span className="rounded-md bg-brand-50 px-1.5 py-[1px] text-[11.5px] font-extrabold tracking-wide text-brand-700">{IS_LITE_MODE ? BRAND_LITE_EN : BRAND_EN}</span>
            </div>
            <div className="text-[12px] font-semibold text-brand-700">아름다운요양원 · 장기요양 통합 기록·평가 플랫폼</div>
          </div>
        </div>

        <div className="mb-2 flex items-center justify-center gap-1.5 text-[11.5px] text-ink-600">
          {hqMode ? (
            <span className="rounded bg-hq-800 px-1.5 py-[1px] font-bold text-white">본사 운영자 전용 입구</span>
          ) : (
            <>
              <span className="rounded bg-brand-50 px-1.5 py-[1px] font-bold text-brand-700">케어온 프로 제1호 회원사</span>
              <span>아름다운요양원 · 노인요양공동생활가정</span>
            </>
          )}
        </div>
        {hqMode ? (
          <p className="mb-2 text-center text-[12px] leading-relaxed text-ink-700">
            가입한 요양원 전체를 관리하는 본사 계정으로 들어갑니다. 요양원 직원 계정과는 완전히 분리되어 있고,
            요양원 화면에는 본사로 가는 버튼이 없습니다.
          </p>
        ) : null}

        <div className="rounded-2xl border border-ink-200 bg-white p-5 shadow-card">
          <div className="mb-3 flex items-center gap-1 rounded-xl bg-ink-100 p-1">
            <button onClick={() => { setMode('id'); setError('') }} className={cn('tab flex-1 text-center', mode === 'id' && 'tab-active')}>
              아이디 로그인
            </button>
            <button onClick={() => { setMode('phone'); setError('') }} className={cn('tab flex-1 text-center', mode === 'phone' && 'tab-active')}>
              휴대폰 번호
            </button>
          </div>

          {mode === 'id' ? (
            <div className="grid gap-2.5">
              <label className="block">
                <span className="mb-1 block text-[13.5px] font-bold text-ink-700">아이디 (본인이 만든 아이디)</span>
                <input
                  value={loginId}
                  onChange={(e) => {
                    /* 한글 조합 중에는 건드리지 않는다 — 빈칸 지우기·자르기는 로그인할 때 한다 */
                    setLoginId(e.target.value)
                    setError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submit()
                  }}
                  autoComplete="username"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="예) 김미숙"
                  aria-label="아이디"
                  className="field text-[17px] py-2.5"
                />
                <span className="mt-1 block text-[12.5px] leading-relaxed text-ink-700">
                  본인이 만든 아이디를 넣으세요 — 한글·영문·숫자 2자 이상. 아이디를 잊었으면 휴대폰 번호로 들어올 수 있습니다.
                </span>
              </label>
              <label className="block">
                <span className="mb-1 block text-[13.5px] font-bold text-ink-700">비밀번호</span>
                <div className="flex gap-1.5">
                  <div className="relative min-w-0 flex-1">
                    <input
                      value={pw}
                      type={showPw ? 'text' : 'password'}
                      onChange={(e) => {
                        setPw(e.target.value)
                        setError('')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submit()
                      }}
                      autoComplete="current-password"
                      placeholder="비밀번호"
                      aria-label="비밀번호"
                      className="field pr-[52px] text-[17px] py-2.5"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      aria-pressed={showPw}
                      aria-label={showPw ? '비밀번호 가리기' : '비밀번호 보기'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[13.5px] font-bold text-ink-700 hover:bg-ink-100 hover:text-ink-800"
                    >
                      {showPw ? '가리기' : '보기'}
                    </button>
                  </div>
                  <Btn variant="primary" onClick={submit} className="shrink-0 px-4 text-[14px]">
                    로그인
                  </Btn>
                </div>
              </label>
              <p className="text-[12.5px] leading-relaxed text-ink-700">
                시제품 기본 아이디 — <b className="text-ink-800">김병조·이상훈·김미숙·이영자·박선미·최은정·한정희</b>(처음에는 성함을 아이디로 씀), 비밀번호{' '}
                <b className="text-ink-800">{DEFAULT_PASSWORD}</b> (대표는 이상훈). 아이디는 5-1 직원 정보에서 본인 마음대로 바꿀 수 있습니다.
              </p>
            </div>
          ) : (
            <div>
              <h1 className="t-h2">휴대폰 번호로 로그인</h1>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-700">5-1 직원 정보에 등록된 번호를 넣으면 이름·직책을 확인해 그 직책의 권한으로 접속합니다.</p>
              <label className="mt-3 block">
                <span className="mb-1 block text-[12.5px] font-bold text-ink-800">휴대폰 번호</span>
                <div className="flex gap-1.5">
                  <input
                    value={phone}
                    onChange={(e) => {
                      setPhone(formatPhone(e.target.value))
                      setError('')
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submit()
                    }}
                    inputMode="numeric"
                    autoComplete="tel"
                    placeholder="010-0000-0001"
                    aria-label="휴대폰 번호"
                    className="num field w-full"
                  />
                  <Btn variant="primary" onClick={submit} className="shrink-0 px-4">
                    로그인
                  </Btn>
                </div>
              </label>
            </div>
          )}

          {error ? (
            <div className="mt-3">
              <Banner tone="warn">{error}</Banner>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Btn size="sm" onClick={() => setJoinOpen(true)}>
              <Icon.plus className="h-3.5 w-3.5" /> 초대 코드로 가입 신청
            </Btn>
            <span className="text-[11.5px] text-ink-600">대표가 보낸 초대 코드가 있어야 신청할 수 있습니다</span>
          </div>

          <button
            onClick={() => setShowList((v) => !v)}
            className="mt-3 flex w-full items-center justify-between rounded-lg bg-ink-50 px-3 py-2 text-[12.5px] font-bold text-ink-800 hover:bg-ink-100"
          >
            <span className="flex items-center gap-1.5">
              <Icon.user className="h-3.5 w-3.5" /> 직원 목록에서 선택 (시제품용)
            </span>
            <Icon.chevronDown className={cn('h-3.5 w-3.5 transition', showList ? 'rotate-0' : '-rotate-90')} />
          </button>

          {showList ? (
            <div className="mt-2 max-h-[268px] overflow-y-auto rounded-lg border border-ink-100">
              {state.staff.map((s) => (
                <button
                  key={s.id}
                  onClick={() => (s.locked ? setError(`${s.name} 계정은 퇴사 또는 잠금 처리된 계정입니다.`) : enter(s.id, 'list'))}
                  className={cn(
                    'flex w-full items-center gap-2.5 border-b border-ink-100 px-3 py-2 text-left last:border-b-0',
                    s.locked ? 'cursor-not-allowed bg-ink-50/60 opacity-70' : 'hover:bg-brand-50/60',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold',
                      hasRole(s, '대표') ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-800',
                    )}
                  >
                    {s.name.slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-bold text-ink-900">
                      {s.name}
                      <span className="ml-1.5 text-[12px] font-semibold text-ink-700">{rolesSuffixOf(s)}</span>
                      {nameKey(s.loginId) !== nameKey(s.name) ? (
                        <span className="ml-1.5 text-[11.5px] font-normal text-ink-600">(아이디 {s.loginId})</span>
                      ) : null}
                    </span>
                    <span className="num block text-[11.5px] text-ink-600">{s.phone}</span>
                  </span>
                  {s.locked ? (
                    <span className="rounded bg-danger-50 px-1.5 py-[1px] text-[10.5px] font-bold text-danger-700">잠금</span>
                  ) : hasRole(s, '대표') ? (
                    <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[10.5px] font-bold text-brand-700">전체 권한</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

          <p className="mt-3 text-[11.5px] leading-relaxed text-ink-600">
            시제품이므로 실제 개인 번호가 아닌 비식별 샘플 번호(010-0000-0001~0007)만 등록되어 있습니다. 로그인한 직원·시각은 저장되며,
            서류 오른쪽 위 결재란의 [서명하기](등록 서명 자동 날인)와 권한 판정에 함께 쓰입니다.
          </p>
        </div>

        {IS_LITE_MODE ? null : (
        <>
        {/* 운영사(본사)와 새 회원사 — 요양원 직원 로그인과 다른 입구 */}
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            onClick={() => setHqOpen(true)}
            className="flex items-center justify-center gap-2 rounded-xl border border-hq-300 bg-hq-800 px-3 py-2.5 text-[13.5px] font-bold text-white transition hover:bg-hq-700"
          >
            <Icon.monitor className="h-4 w-4 text-brand-300" />
            본사 운영자 로그인
          </button>
          <button
            onClick={() => {
              window.location.hash = '#apply'
            }}
            className="flex items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-[13.5px] font-bold text-ink-700 transition hover:border-brand-300 hover:text-brand-700"
          >
            <Icon.home className="h-4 w-4 text-ink-600" />
            우리 요양원 가입 신청
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] leading-relaxed text-ink-600">
          본사 운영자는 가입한 요양원 전부를 관리하고, 요양원 직원·권한은 각 기관의 5-1 직원 정보 · 5-4 권한 설정에서 관리합니다.
        </p>
        </>
        )}

        <p className="mt-3 text-center text-[11.5px] text-ink-600">
          접속 기기 {deviceSummary()} · 데이터는 이 브라우저에만 저장됩니다
        </p>
      </div>

      <HqLoginModal open={hqOpen} onClose={() => setHqOpen(false)} />

      <Modal
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        title="초대 코드로 가입 신청"
        sub="대표(원장)가 발급한 코드를 넣고 신청하면, 승인 후 같은 아이디로 로그인할 수 있습니다."
        size="md"
      >
        <JoinForm
          onDone={() => {
            setJoinOpen(false)
            setShowList(false)
          }}
        />
      </Modal>
    </div>
  )
}
