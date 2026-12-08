import { useStore } from '../lib/store'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { formOf } from '../data/evalForms'
import { defaultPeriod, initialValues, orgFormTitle } from '../lib/evalForms'

/* ────────────────────────────────────────────────────────────
 * 서식의 체크 칸을 지표 패널 안에서 하나씩 눌러 확인한다.
 *  · 1번 운영규정의 11개 항목처럼, 뭉뚱그린 한 칸이 아니라 항목마다 따로 체크.
 *  · 누른 결과는 그 서식(서류함)에 그대로 저장된다 — 두 번 누르면 해제.
 * ──────────────────────────────────────────────────────────── */

export function EvalCheckList({
  itemNo,
  formNo,
  title,
  hint,
}: {
  itemNo: number
  formNo: number
  /** 묶음 이름 — 예: '급여제공지침 13개 항목 비치' */
  title: string
  hint?: string
}) {
  const { state, update, setFlash } = useStore()
  const form = formOf(formNo)
  if (!form) return null
  const checks = form.fields.filter((f) => f.kind === 'check')
  const docs = (state.evalFormDocs ?? [])
    .filter((d) => d.formNo === formNo && d.itemNo === itemNo)
    .sort((a, b) => b.at.localeCompare(a.at))
  const doc = docs[0]
  const on = (key: string) => !!doc?.values?.[key]
  const done = checks.filter((f) => on(f.key)).length

  const toggle = (key: string) => {
    const author = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO()) + ' ' + new Date().toTimeString().slice(0, 5)
    const period = doc?.period ?? defaultPeriod(form)
    const base = doc
      ? { ...doc.values }
      : initialValues({ state, form, period }, undefined)
    const next = { ...base, [key]: base[key] ? '' : '확인' }
    update((d) => {
      d.evalFormDocs = d.evalFormDocs ?? []
      if (doc) {
        d.evalFormDocs = d.evalFormDocs.map((x) => (x.id === doc.id ? { ...x, values: next, at, rev: (x.rev ?? 0) + 1 } : x))
      } else {
        d.evalFormDocs = [
          {
            id: `efd${Date.now()}`,
            formNo,
            itemNo,
            title: orgFormTitle(form, state),
            status: '임시저장' as const,
            period,
            values: next,
            author,
            at,
            rev: 1,
          },
          ...d.evalFormDocs,
        ]
      }
    })
    if (done === checks.length - 1 && !base[key]) setFlash(`${title} — ${checks.length}개 항목을 모두 확인했습니다.`)
  }

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-ink-300 bg-white shadow-card" data-checklist={formNo}>
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 bg-ink-50/80 px-3 py-2">
        <span className="grid h-5 w-5 place-items-center rounded-md bg-brand-50 text-brand-700">
          <Icon.check className="h-3.5 w-3.5" />
        </span>
        <span className="text-[13.5px] font-extrabold text-ink-800">{title}</span>
        <span className="rounded bg-white px-1.5 py-[1px] text-[11.5px] font-bold text-ink-800 ring-1 ring-ink-200">
          {done}/{checks.length}
        </span>
        <span className="hidden text-[11.5px] text-ink-700 sm:inline">{hint ?? '항목마다 따로 눌러 확인 — 누른 결과는 서식에 저장됩니다'}</span>
        <span className="ml-auto rounded bg-ink-100 px-1.5 py-[1px] text-[11px] font-bold text-ink-700">
          {form.self ? '자체서식' : `공단서식 ${form.no}`}
        </span>
      </div>
      <div className="grid gap-x-3 divide-y divide-ink-100 sm:grid-cols-2 sm:divide-y-0">
        {checks.map((f) => {
          const marked = on(f.key)
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => toggle(f.key)}
              title="누르면 확인(녹색) · 다시 누르면 해제"
              className={cn(
                'flex w-full items-start gap-2 px-3 py-[7px] text-left transition hover:bg-brand-50/40',
                marked && 'bg-brand-50/30',
              )}
            >
              <span
                className={cn(
                  'mt-[1px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border text-[12px] font-bold transition',
                  marked ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent',
                )}
              >
                ✓
              </span>
              <span className={cn('min-w-0 flex-1 break-keep text-[13px] leading-relaxed', marked ? 'font-semibold text-ink-900' : 'text-ink-800')}>
                {f.label}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
