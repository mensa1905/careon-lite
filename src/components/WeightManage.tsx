import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { weightLoss, weightSeries } from '../lib/careStats'
import { ActBtn, ActRow, PanelHead } from './EvalActRow'

/* ────────────────────────────────────────────────────────────
 * 35번 체중관리 — (2026-12-05 사용자 확정) 나열식 서류 버튼을 걷어내고 세 줄로 줄인다.
 *   ① 3-1 간호기록지 확인 (바로가기 + 최근 체중 요약)
 *   ② 체중 급감 수급자 조치 확인 (1개월 5%↑ · 6개월 10%↑)
 *   ③ 특수 체중계 현장 확인 (체크)
 *  · 체중은 3-1 간호일지의 체중칸과 활력 측정값에서 자동으로 모은다.
 * ──────────────────────────────────────────────────────────── */

export function WeightManage() {
  const { state, update, go, setFlash } = useStore()
  const admitted = state.residents.filter((r) => r.status !== '퇴소')

  const rows = admitted.map((r) => ({ r, w: weightLoss(state, r.id), series: weightSeries(state, r.id) }))
  const measured7 = rows.filter((x) => x.series.some((p) => p.date >= addDaysISO(-7))).length
  const measured30 = rows.filter((x) => x.series.some((p) => p.date >= addDaysISO(-30))).length
  const losers = rows.filter((x) => x.w.warn30 || x.w.warn180)

  const mark = (id: string, label: string) => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO())
    const on = state.evalKicks?.[id]?.state === '확인'
    update((d) => {
      d.evalKicks = d.evalKicks ?? {}
      if (on) delete d.evalKicks[id]
      else d.evalKicks[id] = { state: '확인', at, by }
    })
    setFlash(on ? `${label} — 확인을 해제했습니다.` : `${label} — 조치 확인을 남겼습니다.`)
  }
  const scaleCheck = state.evalKicks?.['weight.scale.check']?.state === '확인'

  const pct = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`)

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-weight-manage>
      <PanelHead
        title="체중관리 35"
        sub="3-1 간호기록지 자동 집계 · 급감 1개월 5% / 6개월 10% · 특수 체중계"
        count={`최근 30일 ${measured30}/${admitted.length}명 측정`}
      />
      <div className="divide-y divide-ink-100">
        {/* ① 3-1 간호기록지 확인 */}
        <ActRow
          tag="①"
          title="3-1 간호기록지 확인 — 최근 체중"
          ok={measured30 > 0}
          stateText={
            measured30
              ? `최근 30일 체중 측정 ${measured30}/${admitted.length}명 · 최근 7일 ${measured7}/${admitted.length}명 — 값은 3-1 간호일지에서 자동으로 모읍니다`
              : '최근 30일 체중 기록이 없습니다 — 3-1 간호일지의 체중칸(또는 활력 측정)에 체중을 남기세요'
          }
          buttons={
            <ActBtn tone="edit" onClick={() => go('nurse')}>
              3-1 간호기록지 열기
            </ActBtn>
          }
        >
          <div className="mt-1.5 overflow-x-auto max-md:hidden">
            <table className="w-full min-w-[640px] border-collapse text-[12px]">
              <thead>
                <tr className="bg-ink-50 text-[11.5px] text-ink-700">
                  {['수급자', '최근 체중', '측정일', '1개월 전', '1개월 변화', '6개월 전', '6개월 변화', '판정'].map((h) => (
                    <th key={h} className="border border-ink-200 px-1.5 py-1 text-left font-bold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ r, w }) => {
                  const warn = w.warn30 || w.warn180
                  return (
                    <tr key={r.id} className={warn ? 'bg-danger-50/40' : undefined}>
                      <td className="border border-ink-200 px-1.5 py-1 font-bold text-ink-800">{r.name}</td>
                      <td className="num border border-ink-200 px-1.5 py-1 font-bold text-ink-900">{w.last ? `${w.last.kg}kg` : '—'}</td>
                      <td className="num border border-ink-200 px-1.5 py-1 text-ink-800">{w.last ? w.last.date.replace(/-/g, '.') : '—'}</td>
                      <td className="num border border-ink-200 px-1.5 py-1 text-ink-800">{w.prev30 ? `${w.prev30.kg}kg` : '—'}</td>
                      <td className={cn('num border border-ink-200 px-1.5 py-1 font-semibold', w.warn30 ? 'text-danger-700' : 'text-ink-800')}>{pct(w.pct30)}</td>
                      <td className="num border border-ink-200 px-1.5 py-1 text-ink-800">{w.prev180 ? `${w.prev180.kg}kg` : '—'}</td>
                      <td className={cn('num border border-ink-200 px-1.5 py-1 font-semibold', w.warn180 ? 'text-danger-700' : 'text-ink-800')}>{pct(w.pct180)}</td>
                      <td className="border border-ink-200 px-1.5 py-1">
                        {warn ? (
                          <span className="rounded bg-danger-100 px-1.5 py-[1px] text-[11px] font-bold text-danger-700">급감 — 조치 필요</span>
                        ) : w.last ? (
                          <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[11px] font-bold text-brand-700">정상 범위</span>
                        ) : (
                          <span className="text-[11px] text-ink-600">측정 전</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {/* 모바일 — 한 사람을 카드 한 장으로 (가로 잘림 없이) */}
          <div className="mt-1.5 divide-y divide-ink-100 overflow-hidden rounded-lg border border-ink-200 md:hidden">
            {rows.map(({ r, w }) => {
              const warn = w.warn30 || w.warn180
              return (
                <div key={r.id} className={cn('px-2 py-1.5', warn && 'bg-danger-50/40')}>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-bold text-ink-900">{r.name}</span>
                    <span className="num text-[13px] font-bold text-ink-800">{w.last ? `${w.last.kg}kg` : '—'}</span>
                    <span className="num text-[11px] text-ink-600">{w.last ? w.last.date.replace(/-/g, '.') : ''}</span>
                    <span className="ml-auto">
                      {warn ? (
                        <span className="rounded bg-danger-100 px-1.5 py-[1px] text-[11px] font-bold text-danger-700">급감 — 조치 필요</span>
                      ) : w.last ? (
                        <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[11px] font-bold text-brand-700">정상 범위</span>
                      ) : (
                        <span className="text-[11px] text-ink-600">측정 전</span>
                      )}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-ink-800">
                    <span>1개월 {w.prev30 ? `${w.prev30.kg}kg → ` : ''}{pct(w.pct30)}</span>
                    <span>6개월 {w.prev180 ? `${w.prev180.kg}kg → ` : ''}{pct(w.pct180)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </ActRow>

        {/* ② 체중 급감 수급자 조치 */}
        <ActRow
          tag="②"
          title="체중 급감 수급자 조치 확인 (1개월 5%↑ · 6개월 10%↑)"
          ok={losers.length === 0 || losers.every((x) => state.evalKicks?.[`weight.action.${x.r.id}`]?.state === '확인')}
          stateText={losers.length ? `급감 ${losers.length}명 — 영양·부종·투약 확인과 조치를 남기세요` : '1개월 5% · 6개월 10% 기준을 넘은 수급자가 없습니다'}
          buttons={
            <span className="rounded bg-white px-1.5 py-[2px] text-[11.5px] font-bold text-ink-700 ring-1 ring-ink-200">
              {losers.filter((x) => state.evalKicks?.[`weight.action.${x.r.id}`]?.state === '확인').length}/{losers.length} 확인
            </span>
          }
        >
          {losers.length ? (
            <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
              {losers.map(({ r, w }) => {
                const id = `weight.action.${r.id}`
                const on = state.evalKicks?.[id]?.state === '확인'
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => mark(id, `${r.name} 체중 급감 조치`)}
                    aria-pressed={on}
                    title="영양 보충식·진료 의뢰 등 조치를 실제로 했으면 누르세요 — 다시 누르면 해제"
                    className={cn(
                      'flex items-start gap-2 rounded-lg border px-2 py-1.5 text-left transition',
                      on ? 'border-brand-300 bg-brand-50/70' : 'border-danger-200 bg-danger-50/40 hover:border-brand-200',
                    )}
                  >
                    <span className={cn('mt-[1px] grid h-[16px] w-[16px] shrink-0 place-items-center rounded-[4px] border text-[11px] font-bold', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent')}>
                      ✓
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-bold text-ink-800">
                        {r.name} · {w.warn30 ? `1개월 ${pct(w.pct30)}` : ''}
                        {w.warn30 && w.warn180 ? ' · ' : ''}
                        {w.warn180 ? `6개월 ${pct(w.pct180)}` : ''}
                      </span>
                      <span className="block text-[11px] leading-snug text-ink-700">
                        {on ? '조치 확인됨 — 영양·진료 연계 기록' : '눌러서 조치 확인 (영양 보충식·진료 의뢰 등)'}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="mt-1 pl-1 text-[11.5px] text-ink-600">3-1에 체중을 월 1회 이상 남기면 1개월·6개월 변화가 자동으로 계산됩니다.</div>
          )}
        </ActRow>

        {/* ③ 특수 체중계 현장 확인 */}
        <ActRow
          tag="③"
          title="특수 체중계 현장 확인"
          ok={scaleCheck}
          stateText={scaleCheck ? '특수 체중계(와상·휠체어 계량) 현장 확인 완료' : '와상·휠체어 어르신을 재는 특수 체중계가 현장에 있고 작동하는지 확인하세요'}
          buttons={
            <ActBtn tone="check" onClick={() => mark('weight.scale.check', '특수 체중계 현장 확인')}>
              {scaleCheck ? '✓ 확인됨' : '현장 확인'}
            </ActBtn>
          }
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-manual-100 bg-manual-50/40 px-3 py-1.5 text-[11.5px] text-ink-700">
        <span>체중 서류를 나열하지 않고 3-1 간호일지 하나로 봅니다</span>
        <span className="ml-auto text-ink-600">체중 = 3-1 간호일지 · 급감 조치 = 이 화면</span>
      </div>
    </div>
  )
}

/* 30일 전 날짜 — 로컬 유틸(date.ts addDays)을 쓰지 않고 여기서만 계산한다 */
function addDaysISO(n: number): string {
  const d = new Date(`${todayISO()}T00:00:00`)
  d.setDate(d.getDate() + n)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}
