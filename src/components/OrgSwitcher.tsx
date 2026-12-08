import { useState } from 'react'
import { useStore } from '../lib/store'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import { activeOrgOf, orgCodeText, orgTypeShort } from '../lib/orgs'
import { evalSetOf, facilityText } from '../data/hq'

/* ────────────────────────────────────────────────────────────
 * 상단 기관기호 전환 — [기관명 · 유형 · 기관기호 ▾]
 *  · 회원사가 기관기호(사업체)를 2개 이상 운영하면 드롭다운이 열린다.
 *  · 하나면 지금 기관기호를 그대로 보여만 준다(누를 것이 없다).
 *  · 사업체를 바꾸면 수급자·기록·평가지표(10-11)와 일일 현황판이 그 사업체 기준으로 바뀐다.
 * ──────────────────────────────────────────────────────────── */

export function OrgSwitcher() {
  const { state, switchOrg } = useStore()
  const [open, setOpen] = useState(false)
  const org = activeOrgOf(state)
  /* 본사 원격 지원으로 들어와 있으면 그 회원사의 기관기호를 보여 준다(전환은 회원사 로그인에서) */
  const remote = state.hq?.remote
  const remoteMember = remote ? state.hq?.members.find((m) => m.id === remote.memberId) : undefined
  if (remoteMember) {
    const main = remoteMember.orgs?.find((o) => o.main) ?? remoteMember.orgs?.[0]
    return (
      <div className="flex max-w-[180px] shrink-0 items-center gap-1.5 rounded-lg border border-brand-400/50 bg-white/10 px-2 py-1" title="원격 지원 중 — 그 회원사의 사업체를 보고 있습니다">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-brand-400 text-[10px] font-extrabold text-hq-900">원</span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[12.5px] font-bold text-white">{remoteMember.name}</span>
          <span className="block truncate text-[10.5px] text-hq-300">
            {main ? `${orgTypeShort(main.type)} · ${orgCodeText(main.code)}` : facilityText(remoteMember.facilityTypes)}
          </span>
        </span>
      </div>
    )
  }
  if (!org) return null
  const multi = (state.orgs?.length ?? 0) > 1
  const setText = evalSetOf([org.type])

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => (multi ? setOpen((v) => !v) : undefined)}
        title={
          multi
            ? '기관기호(사업체) 전환 — 수급자·기록·평가지표가 그 사업체 기준으로 바뀝니다'
            : '지금 운영 중인 기관기호입니다'
        }
        aria-haspopup={multi ? 'listbox' : undefined}
        aria-expanded={multi ? open : undefined}
        data-org-switch="1"
        className={cn(
          'flex max-w-[188px] items-center gap-1.5 rounded-lg border px-1.5 py-1 text-left transition xl:max-w-[300px] xl:px-2',
          multi ? 'border-white/15 bg-white/5 hover:border-brand-400/70 hover:bg-white/10' : 'border-white/10 bg-white/5',
        )}
      >
        <span className="hidden h-5 w-5 place-items-center rounded-md bg-white/10 text-brand-300 sm:grid">
          <Icon.home className="h-3 w-3" />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="flex items-center gap-1">
            <span className="max-w-[96px] shrink-0 truncate text-[12.5px] font-bold text-white xl:max-w-[150px]">{org.name}</span>
            <span className="hidden rounded bg-white/10 px-1 py-[1px] text-[10.5px] font-bold text-hq-200 xl:inline">{orgTypeShort(org.type)}</span>
            <span className="num hidden text-[11px] font-semibold text-hq-300 xl:inline">{orgCodeText(org.code)}</span>
            {multi ? <Icon.chevronDown className={cn('h-3 w-3 text-hq-300 transition', open ? 'rotate-0' : '-rotate-90')} /> : null}
          </span>
          <span className="hidden text-[10.5px] text-hq-300 sm:block">{setText}</span>
        </span>
      </button>

      {open && multi ? (
        <>
          <button
            type="button"
            aria-label="기관기호 목록 닫기"
            className="fixed inset-0 z-40 cursor-default bg-transparent"
            onClick={() => setOpen(false)}
            tabIndex={-1}
          />
          <div
            role="listbox"
            aria-label="기관기호(사업체) 선택"
            className="fixed left-2 right-2 top-[54px] z-50 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-lift sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-1 sm:w-[298px]"
          >
            <div className="border-b border-ink-100 bg-ink-50/60 px-3 py-1.5 text-[11.5px] font-bold text-ink-700">
              운영 사업체 {state.orgs.length}개 · 기관기호를 눌러 전환
            </div>
            <div className="max-h-[320px] overflow-y-auto p-1">
              {state.orgs.map((o) => {
                const on = o.id === state.activeOrg
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    data-org-option={o.id}
                    onClick={() => {
                      setOpen(false)
                      if (!on) switchOrg(o.id)
                    }}
                    className={cn(
                      'mb-0.5 flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition',
                      on ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-ink-50',
                    )}
                  >
                    <span className={cn('mt-[3px] grid h-4 w-4 shrink-0 place-items-center rounded-full border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white')}>
                      {on ? <Icon.check className="h-2.5 w-2.5" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1">
                        <span className={cn('text-[13.5px] font-bold', on ? 'text-brand-900' : 'text-ink-900')}>{o.name}</span>
                        {o.main ? <span className="rounded bg-ink-100 px-1 py-[1px] text-[10px] font-bold text-ink-700">대표</span> : null}
                        {o.note ? <span className="rounded bg-warn-100 px-1 py-[1px] text-[10px] font-bold text-warn-800">{o.note}</span> : null}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] text-ink-700">
                        {orgTypeShort(o.type)} · <span className="num">{orgCodeText(o.code)}</span>
                      </span>
                      <span className="block text-[11px] text-ink-600">{evalSetOf([o.type])}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="border-t border-ink-100 bg-ink-50/60 px-3 py-1.5 text-[10.5px] leading-relaxed text-ink-700">
              수급자·기록·평가증빙은 기관기호별로 분리되고, 직원·계정·권한은 회원사 공통입니다.
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}
