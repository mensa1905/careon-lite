import { useStore } from '../lib/store'
import { Badge, Icon } from './ui'
import { cn } from '../lib/cn'
import { consentOf, CONSENT_STATE_TONE, methodLabelOf } from '../lib/guardian'
import { ActBtn, PanelHead } from './EvalActRow'

/* ────────────────────────────────────────────────────────────
 * 7번 직원인권보호 ③ — 수급자(보호자) 안내 기록
 *  · 1-1-3 「직원 인권보호 안내 및 서약서」에서 작성·서명하면 그 자리에서
 *    이 지표의 '안내 기록'으로 올라간다(완료는 자동 충족, 미완료는 이름으로 표시).
 *  · 서류는 개인 편철에서 만들어야 서명·안내방법이 함께 남는다 — [작성]은 1-1-3으로 보낸다.
 * ──────────────────────────────────────────────────────────── */

const DOC = 'pledges:staffNotice'

export function StaffRightsNotice({ itemNo }: { itemNo: number }) {
  const { state, go, setRid } = useStore()
  const admitted = state.residents.filter((r) => r.status !== '퇴소')
  const rows = admitted.map((r) => ({ r, c: consentOf(state, r.id, DOC) }))
  const done = rows.filter((x) => x.c.state === '동의 완료').length
  const miss = rows.filter((x) => x.c.state !== '동의 완료')

  const open = (rid?: string) => {
    if (rid) setRid(rid)
    go('binder-3')
  }

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-staff-notice-card>
      <PanelHead
        title="③ 수급자(보호자) 직원 인권보호 안내 기록"
        sub="장기요양요원의 인권침해 금지 안내 — 안내방법·보호자 서명까지 1-1-3에서 남깁니다"
        count={`${done}/${admitted.length}명 완료`}
      />
      <div className="divide-y divide-ink-100">
        {rows.map(({ r, c }) => {
          const ok = c.state === '동의 완료'
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5" data-notice-resident={r.id}>
              <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded text-[11px] font-extrabold', ok ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-700')}>
                {ok ? '✓' : '·'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink-900">
                  {r.name}
                  <span className="ml-1 text-[11.5px] font-normal text-ink-600">
                    보호자 {c.name || r.guardian?.name || '—'}({c.relation || r.guardian?.relation || '—'})
                  </span>
                </span>
                <span className={cn('block truncate text-[11.5px]', ok ? 'text-brand-700' : 'text-ink-600')}>
                  {ok
                    ? `${c.date || '—'} · 안내방법 ${methodLabelOf(DOC, c.method)}${c.note ? ` · ${c.note}` : ''}`
                    : c.state === '서명 대기'
                      ? '서명 대기 — 보호자 전자서명 링크를 보냈고 아직 회수되지 않았습니다'
                      : '아직 안내 기록 없음 — 안내문을 설명하고 보호자 서명을 받으세요'}
                </span>
              </span>
              <Badge tone={CONSENT_STATE_TONE[c.state]}>{c.state}</Badge>
              <ActBtn tone={ok ? 'edit' : 'write'} onClick={() => open(r.id)} title={`${r.name} 개인 편철 1-1-3에서 안내·서명`}>
                {ok ? '수정' : '안내·서명'}
              </ActBtn>
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-manual-100 bg-manual-50/40 px-3 py-1.5 text-[11.5px] text-ink-700">
        {miss.length ? (
          <span className="font-bold text-danger-600">미안내 {miss.length}명 — {miss.slice(0, 3).map((m) => m.r.name).join('·')}{miss.length > 3 ? ` 외 ${miss.length - 3}명` : ''}</span>
        ) : (
          <span className="font-bold text-brand-700">대상 수급자 모두 안내·서명 완료 — 지표 7 ③ 자동 충족</span>
        )}
        <button
          type="button"
          onClick={() => open()}
          className="ml-auto inline-flex items-center gap-1 font-semibold text-ink-700 hover:text-brand-700"
        >
          <Icon.history className="h-3.5 w-3.5" /> 1-1-3 각종 서약서 및 동의서 <Icon.chevron className="h-3 w-3" />
        </button>
      </div>
      <div className="border-t border-ink-100 px-3 py-1.5 text-[11px] text-ink-600">
        {itemNo}번 지표 ③ — 작성일·수급자명·보호자명(관계)·안내방법이 남아야 인정됩니다. 1-1-3의 문서 카드에서 본문 보기 → [작성] → 보호자 전자서명·
        동의 완료 순서로 남기면 됩니다.
      </div>
    </div>
  )
}
