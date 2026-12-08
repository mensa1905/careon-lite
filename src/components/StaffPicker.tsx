import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../lib/store'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import { rolesOf, rolesSuffixOf, rolesTextOf, staffLabel } from '../lib/permissions'
import { useBackClose } from '../lib/historyNav'

/* ────────────────────────────────────────────────────────────
 * 모바일 직원 전환 — 상단 바의 [직] 배지를 눌러 직원 목록(바텀시트)을 연다.
 *  · 데스크톱은 상단 바의 <select>로 전환한다(UserSwitcher).
 *  · 휴대폰에서는 그 select가 숨겨져 있어 전환이 안 됐다 → 어르신(수급자) 선택과
 *    같은 결로, 직원 배지를 눌러 이름·직책 목록에서 한 번에 고른다.
 *  · 고르면 같은 휴대폰 로그인으로 다시 들어간다(d.session 갱신) — 권한은 그 직책 기준.
 * ──────────────────────────────────────────────────────────── */

export function StaffPickerButton() {
  const { state, update, setFlash } = useStore()
  const [open, setOpen] = useState(false)
  const me = state.staff.find((s) => s.id === state.session?.userId) ?? state.staff[0]
  const roles = rolesOf(state)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-staff-picker="1"
        title="직원 전환 — 직원 목록에서 골라 접속 계정을 바꿉니다"
        aria-label={`직원 전환 — 지금 접속 ${staffLabel(me)}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/5 pl-1 pr-1.5 text-left transition hover:border-brand-400/70 hover:bg-white/10 active:translate-y-[0.5px] md:hidden"
      >
        <span
          className={cn(
            'grid h-6 w-6 shrink-0 place-items-center rounded-md text-[12px] font-bold',
            roles.includes('대표') ? 'bg-brand-400 text-hq-900' : 'bg-white/15 text-hq-100',
          )}
        >
          {roles.includes('대표') ? '대' : '직'}
        </span>
        <span className="hidden max-w-[64px] truncate text-[12.5px] font-semibold text-white sm:block">{me?.name}</span>
        <Icon.chevronDown className="h-2.5 w-2.5 shrink-0 text-hq-300" />
      </button>

      {open ? (
        <StaffSheet
          onClose={() => setOpen(false)}
          currentId={me?.id ?? ''}
          onPick={(id) => {
            const s = state.staff.find((x) => x.id === id)
            if (!s || s.locked) {
              setFlash(`${s?.name ?? '그'} 계정은 퇴사 또는 잠금 처리된 계정입니다.`)
              return
            }
            if (s.id === me?.id) {
              setOpen(false)
              return
            }
            update((d) => {
              d.session = { userId: s.id, at: new Date().toISOString(), phone: s.phone }
            })
            setOpen(false)
            setFlash(`${staffLabel(s)} 계정으로 전환했습니다. 이 직책의 권한으로 화면이 열립니다.`)
          }}
        />
      ) : null}
    </>
  )
}

function StaffSheet({ onClose, currentId, onPick }: { onClose: () => void; currentId: string; onPick: (id: string) => void }) {
  const { state } = useStore()
  const [q, setQ] = useState('')
  const me = state.staff.find((s) => s.id === currentId)
  const many = state.staff.length > 7
  const list = useMemo(() => {
    const k = q.trim().replace(/\s/g, '')
    if (!k) return state.staff
    return state.staff.filter((s) => `${s.name}${rolesTextOf(s)}`.replace(/\s/g, '').includes(k))
  }, [q, state.staff])

  useBackClose(true, onClose)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label="직원 전환">
      <div className="absolute inset-0 bg-ink-900/45" onClick={onClose} />
      <div className="animate-pop absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-2xl bg-white shadow-lift">
        <div className="relative flex items-start gap-2 border-b border-ink-100 px-4 pb-2.5 pt-4">
          <span aria-hidden="true" className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-ink-300" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[15.5px] font-bold text-ink-900">직원 전환</span>
              <span className="rounded bg-ink-100 px-1.5 py-[1px] text-[11px] font-bold text-ink-700">전체 {state.staff.length}명</span>
            </div>
            <div className="mt-0.5 truncate text-[12.5px] text-ink-700">
              지금 접속 <b className="font-semibold text-ink-800">{staffLabel(me)}</b>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="-mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-600 transition hover:bg-ink-50 hover:text-ink-700"
          >
            <Icon.close className="h-4 w-4" />
          </button>
        </div>

        {many ? (
          <div className="border-b border-ink-100 px-3 py-2">
            <label className="flex items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50/70 px-2.5 py-1.5 focus-within:border-brand-500 focus-within:bg-white">
              <Icon.search className="h-3.5 w-3.5 shrink-0 text-ink-600" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="이름·직책으로 찾기"
                aria-label="직원 찾기"
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink-900 outline-none placeholder:text-ink-500"
              />
              {q ? (
                <button type="button" onClick={() => setQ('')} aria-label="찾기 지우기" className="rounded p-0.5 text-ink-600 hover:bg-ink-100">
                  <Icon.close className="h-3 w-3" />
                </button>
              ) : null}
            </label>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {list.length === 0 ? (
            <div className="px-3 py-8 text-center text-[13px] text-ink-700">찾는 직원이 없습니다.</div>
          ) : (
            list.map((s) => {
              const on = s.id === currentId
              const suffix = rolesSuffixOf(s)
              return (
                <button
                  key={s.id}
                  type="button"
                  data-staff-option={s.id}
                  aria-current={on ? 'true' : undefined}
                  disabled={!!s.locked}
                  onClick={() => onPick(s.id)}
                  className={cn(
                    'mb-1 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition',
                    on ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-ink-50 active:bg-ink-100',
                    s.locked ? 'cursor-not-allowed opacity-55' : '',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-9 w-9 shrink-0 place-items-center rounded-full text-[13.5px] font-bold',
                      on ? 'bg-brand-600 text-white' : 'bg-hq-800 text-white',
                    )}
                  >
                    {s.name.slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1">
                      <span className={cn('truncate text-[13.5px] font-bold', on ? 'text-brand-900' : 'text-ink-900')}>{s.name}</span>
                      {on ? <span className="rounded bg-brand-600 px-1 py-[1px] text-[10.5px] font-bold text-white">접속 중</span> : null}
                      {s.locked ? <span className="rounded bg-danger-100 px-1 py-[1px] text-[10.5px] font-bold text-danger-800">계정 잠금</span> : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[12.5px] text-ink-700">
                      {suffix || rolesTextOf(s) || '직책 없음'}
                    </span>
                  </span>
                  {on ? (
                    <Icon.check className="h-4 w-4 shrink-0 text-brand-600" />
                  ) : s.locked ? null : (
                    <span className="shrink-0 rounded-md border border-ink-200 px-1.5 py-0.5 text-[11.5px] font-bold text-ink-700">전환</span>
                  )}
                </button>
              )
            })
          )}
        </div>

        <div className="border-t border-ink-100 bg-ink-50/70 px-4 py-2 text-[11.5px] leading-relaxed text-ink-700">
          같은 휴대폰 로그인으로 다시 들어갑니다 · 화면·서명 권한은 그 직책 기준으로 바뀝니다.
        </div>
      </div>
    </div>,
    document.body,
  )
}
