import { useStore } from '../lib/store'
import { Icon } from '../components/ui'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import type { EvalFormDef } from '../data/evalForms'
import { subKey } from '../lib/evalForms'
import { resolveKickList } from '../lib/evalKicks'
import {
  checklistRowsOf,
  manualIdxOf,
  manualItemOf,
  rowChecked,
  type ChecklistRow,
} from '../lib/formChecklist'

/* ────────────────────────────────────────────────────────────
 * 서식 [수정] 창 · [결과 보기]의「확인 사항」·「감점 방지」카드
 *
 *  · 901/902 표준 모델: 3단 첨부 아래에 이 두 카드가 선다(2026-12-07 사용자 지시).
 *  · 확인 사항 = 이 서식의 확인 칸(901·902·915) 또는 그 지표 매뉴얼 원문(①②③).
 *    매뉴얼 줄은 지표 패널의「필수 확인사항」과 같은 칸을 써서 서로 어긋나지 않는다.
 *  · 감점 방지 = 지표 패널과 같은 칸(evalKicks). 자동 판정 줄은 누를 것이 아니라 근거만 보여 준다.
 *  · readOnly — [결과 보기]에서 그대로 읽기만 한다(인쇄에도 같은 줄이 쓰인다).
 * ──────────────────────────────────────────────────────────── */

export function FormCheckCard({
  form,
  itemNo,
  values,
  onField,
  readOnly,
}: {
  form: EvalFormDef
  itemNo: number
  values: Record<string, string>
  /** 서식 칸(901·902·915)을 고칠 때 — 지표 줄은 이 함수 없이 store에 바로 남는다 */
  onField?: (key: string, value: string) => void
  readOnly?: boolean
}) {
  const { state, update } = useStore()
  const rows = checklistRowsOf(form, itemNo)
  const manual = manualItemOf(itemNo)
  const done = rows.filter((r) => rowChecked(state, r, itemNo, values)).length
  const total = rows.length
  const all = total > 0 && done === total
  const pct = total ? Math.round((done / total) * 100) : 0

  const toggleManual = (row: ChecklistRow) => {
    const idx = manualIdxOf(row)
    const on = rowChecked(state, row, itemNo, values)
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    update((d) => {
      d.evalSubChecks = d.evalSubChecks ?? {}
      const k = subKey(itemNo, idx)
      if (on) delete d.evalSubChecks[k]
      else d.evalSubChecks[k] = { mark: '확인', at: fmtKo(todayISO()), by }
    })
  }

  if (!total) return null

  return (
    <section className="overflow-hidden rounded-xl border border-ink-200 bg-white shadow-card" data-form-check-card={form.no}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b-2 border-ink-200 bg-ink-50/90 px-3 py-2">
        <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-lg text-white shadow-sm', all ? 'bg-emerald-600' : 'bg-ink-700')}>
          <Icon.check className="h-3.5 w-3.5" />
        </span>
        <span className="text-[13px] font-extrabold tracking-tight text-ink-900">확인 사항</span>
        <span className="rounded bg-white px-1.5 py-[1px] text-[11px] font-bold text-ink-700 ring-1 ring-ink-200">
          {itemNo}번 지표 매뉴얼 기준
        </span>
        {!readOnly ? <span className="hidden text-[11.5px] font-semibold text-ink-700 sm:inline">누르면 확인 · 다시 누르면 해제</span> : null}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-ink-200 sm:block">
            <span className={cn('block h-full rounded-full transition-all', all ? 'bg-emerald-500' : 'bg-brand-500')} style={{ width: `${pct}%` }} />
          </span>
          <span
            className={cn(
              'num rounded-full px-2 py-[2px] text-[11.5px] font-extrabold ring-1 transition',
              all ? 'bg-emerald-100 text-emerald-800 ring-emerald-300' : 'bg-white text-ink-800 ring-ink-300',
            )}
            data-form-check-count
          >
            {done} / {total} 확인
          </span>
        </div>
      </div>

      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[34px]" />
          <col />
          <col className="w-[88px]" />
        </colgroup>
        <tbody>
          {rows.map((row) => {
            const on = rowChecked(state, row, itemNo, values)
            const button = readOnly ? (
              <span
                className={cn(
                  'inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg border text-[12px] font-extrabold',
                  on ? 'border-emerald-700 bg-emerald-600 text-white' : 'border-ink-200 bg-ink-50 text-ink-600',
                )}
              >
                {on ? '확인' : '미확인'}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => (row.source === 'manual' ? toggleManual(row) : onField?.(row.key, on ? '' : '확인'))}
                aria-pressed={on}
                data-form-check-btn={row.key}
                className={cn(
                  'inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border text-[12.5px] font-extrabold transition',
                  on
                    ? 'border-emerald-700 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                    : 'border-ink-300 bg-white text-ink-800 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-700',
                )}
              >
                <span
                  className={cn(
                    'grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[4px] border text-[11px] font-bold leading-none',
                    on ? 'border-white/70 bg-white text-emerald-700' : 'border-ink-400 bg-white text-transparent',
                  )}
                >
                  ✓
                </span>
                확인
              </button>
            )
            return (
              <tr
                key={row.key}
                data-check-row={row.key}
                data-checked={on ? 'true' : 'false'}
                className={cn('border-t border-ink-100 transition-colors first:border-t-0', on ? 'bg-emerald-50' : 'bg-white hover:bg-ink-50/70')}
              >
                <td className="relative py-2 pl-2.5 pr-0 align-middle">
                  <span className={cn('absolute inset-y-0 left-0 w-[3px]', on ? 'bg-emerald-500' : 'bg-transparent')} aria-hidden="true" />
                  <span className={cn('num relative block text-center text-[15px] font-extrabold leading-none', on ? 'text-emerald-700' : 'text-ink-600')}>
                    {row.no || (on ? '✓' : '·')}
                  </span>
                </td>
                <th scope="row" className="px-1.5 py-2 text-left align-middle font-normal">
                  <span className={cn('block break-keep text-[13px] font-bold leading-snug', on ? 'text-ink-900' : 'text-ink-700')}>{row.label}</span>
                  {row.hint ? <span className="mt-0.5 block break-keep text-[11px] font-medium leading-snug text-ink-600">{row.hint}</span> : null}
                </th>
                <td className="px-2 py-2 text-right align-middle">{button}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {manual ? (
        <div className="border-t border-ink-100 bg-ink-50/50 px-3 py-1.5 text-[11.5px] leading-relaxed text-ink-700">
          <b className="font-bold text-ink-800">매뉴얼</b> · {manual.period} · 서류 {manual.docs}
          {manual.tip ? <span className="mt-0.5 block text-ink-600">{manual.tip}</span> : null}
        </div>
      ) : null}
    </section>
  )
}

export function FormKickCard({ itemNo, readOnly }: { itemNo: number; readOnly?: boolean }) {
  const { state, update } = useStore()
  const list = resolveKickList(state, todayISO(), itemNo)
  if (!list.length) return null
  const rows = list.filter((x) => x.state !== '통과')
  if (!rows.length) return null
  const blocked = rows.filter((x) => x.state === '위험' || x.state === '불인정' || x.state === '주의').length

  const toggle = (id: string) => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    update((d) => {
      d.evalKicks = d.evalKicks ?? {}
      if (d.evalKicks[id]?.state === '확인') delete d.evalKicks[id]
      else d.evalKicks[id] = { state: '확인', at: fmtKo(todayISO()), by }
    })
  }

  return (
    <section className="overflow-hidden rounded-xl border-2 border-amber-200 bg-white shadow-card" data-form-kick-card={itemNo}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-amber-200 bg-amber-50 px-3 py-2">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-amber-500 text-white">
          <Icon.alert className="h-3 w-3" />
        </span>
        <span className="text-[13px] font-extrabold tracking-tight text-amber-900">감점 방지</span>
        <span className="text-[11.5px] font-semibold text-amber-800/80">평가위원이 지적하는 함정 — 첨부·확인과 함께 봅니다</span>
        {blocked ? <span className="rounded bg-danger-600 px-1.5 py-[1px] text-[11px] font-extrabold text-white">막는 항목 {blocked}</span> : null}
        <span className="num ml-auto text-[11.5px] font-bold text-amber-800">{rows.length}항</span>
      </div>
      <div className="divide-y divide-amber-100">
        {rows.map(({ kick, state: ks, reason }) => {
          const auto = kick.kind === 'auto'
          const done = ks === '통과'
          const bad = ks === '위험' || ks === '불인정' || ks === '주의'
          return (
            <div key={kick.id} className="flex items-start gap-2 px-3 py-2" data-form-kick-row={kick.id}>
              <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', done ? 'bg-emerald-500' : bad ? 'bg-danger-500' : 'bg-ink-300')} />
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[12.5px] font-bold leading-snug text-ink-900">{kick.label}</span>
                {reason ? (
                  <span className={cn('mt-[1px] block break-keep text-[11.5px] font-semibold leading-snug', bad ? 'text-danger-700' : 'text-ink-700')}>{reason}</span>
                ) : null}
                {kick.basis ? (
                  <span className="mt-[2px] block break-keep text-[11px] font-medium leading-snug text-amber-800/80">
                    <b className="font-extrabold text-amber-900">감점 포인트</b> · {kick.basis}
                  </span>
                ) : null}
              </span>
              {auto ? (
                <span className={cn('shrink-0 rounded px-1.5 py-[1px] text-[10.5px] font-extrabold', done ? 'bg-emerald-100 text-emerald-700' : bad ? 'bg-danger-50 text-danger-700' : 'bg-ink-100 text-ink-700')}>
                  자동
                </span>
              ) : readOnly ? (
                <span className={cn('shrink-0 rounded px-1.5 py-[1px] text-[10.5px] font-extrabold', done ? 'bg-emerald-600 text-white' : 'bg-ink-100 text-ink-600')}>
                  {done ? '확인' : '미확인'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => toggle(kick.id)}
                  aria-pressed={done}
                  data-form-kick-btn={kick.id}
                  className={cn(
                    'grid h-6 w-6 shrink-0 place-items-center rounded-[6px] border text-[12px] font-bold transition',
                    done ? 'border-emerald-700 bg-emerald-600 text-white' : 'border-amber-400 bg-white text-transparent hover:border-emerald-500 hover:text-emerald-500',
                  )}
                  title={kick.basis ?? '현장에서 확인했으면 눌러 주세요'}
                >
                  ✓
                </button>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
