import type { FormCheckTable } from '../data/evalForms'
import { cn } from '../lib/cn'
import { Icon } from './ui'

/* ────────────────────────────────────────────────────────────
 * 원본 양식지 그대로의 점검표 — MYBOX `12 시설안전_소방시설`의
 *  「소방설비(자체, 월간)」·「가스+전기점검(자체, 월간)」 표를 옮겼다.
 *   · 줄마다 네모 칸(양호·불량·해당 없음)을 눌러 고른다(2026-12-05 사용자 지시).
 *   · 값은 `chk{표}-{줄}` / 비고는 `memo{표}-{줄}` 로 서식 값에 함께 저장된다.
 * ──────────────────────────────────────────────────────────── */

export const checkKey = (ti: number, ri: number) => `chk${ti}-${ri}`
export const memoKey = (ti: number, ri: number) => `memo${ti}-${ri}`

export function checkCount(tables: FormCheckTable[], values: Record<string, string>) {
  let total = 0
  let done = 0
  tables.forEach((t, ti) =>
    t.rows.forEach((_, ri) => {
      total++
      if (values[checkKey(ti, ri)]) done++
    }),
  )
  return { total, done }
}

/** 작성 창 — 눌러서 고르는 점검표 */
export function CheckTableGrid({
  tables,
  values,
  onChange,
  onMemo,
}: {
  tables: FormCheckTable[]
  values: Record<string, string>
  onChange: (key: string, value: string) => void
  onMemo?: (key: string, value: string) => void
}) {
  return (
    <div className="space-y-2">
      {tables.map((t, ti) => {
        const { total } = checkCount([t], values)
        const done = t.rows.filter((_, ri) => values[checkKey(ti, ri)]).length
        return (
          <div key={ti} className="overflow-hidden rounded-xl border border-ink-200 bg-white" data-check-table={ti}>
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 bg-ink-50/70 px-3 py-1.5">
              <span className="text-[13px] font-bold text-ink-800">{t.title ?? '점검표'}</span>
              <span className="num rounded bg-white px-1.5 py-[1px] text-[11px] font-bold text-ink-800 ring-1 ring-ink-200">
                {done}/{total}
              </span>
              <span className="hidden text-[11px] text-ink-600 sm:inline">줄마다 네모 칸을 눌러 고릅니다 — 다시 누르면 해제</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] table-fixed border-collapse text-left">
                <colgroup>
                  {t.groupHead ? <col className="w-[86px]" /> : null}
                  <col />
                  <col className="w-[236px]" />
                  {t.memo ? <col className="w-[132px]" /> : null}
                </colgroup>
                <thead>
                  <tr className="border-b border-ink-200 bg-white text-[11.5px] font-bold text-ink-700">
                    {t.groupHead ? <th className="px-2 py-1.5">{t.groupHead}</th> : null}
                    <th className="px-2 py-1.5">{t.itemHead}</th>
                    <th className="px-2 py-1.5">{t.resultHead ?? '점검 결과'}</th>
                    {t.memo ? <th className="px-2 py-1.5">비고</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r, ri) => {
                    const opts = r.options ?? t.options ?? ['양호', '불량']
                    const cur = values[checkKey(ti, ri)] ?? ''
                    const prev = ti === 0 ? undefined : undefined
                    void prev
                    const sameGroup = ri > 0 && t.rows[ri - 1].group === r.group
                    return (
                      <tr key={ri} className="border-b border-ink-100 last:border-b-0">
                        {t.groupHead ? (
                          <td className="px-2 py-1.5 align-top text-[12px] font-bold text-ink-700">
                            {sameGroup ? '' : r.group ?? ''}
                          </td>
                        ) : null}
                        <td className="px-2 py-1.5 align-top text-[12.5px] leading-snug text-ink-800">
                          <span className="num mr-1 text-[11px] font-bold text-ink-500">{ri + 1}</span>
                          {r.item}
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <div className="flex flex-wrap gap-1">
                            {opts.map((o) => {
                              const on = cur === o
                              return (
                                <button
                                  key={o}
                                  type="button"
                                  onClick={() => onChange(checkKey(ti, ri), on ? '' : o)}
                                  title={`${r.item} — ${o}`}
                                  className={cn(
                                    'inline-flex shrink-0 items-center gap-px whitespace-nowrap rounded-md border px-1 py-[3px] text-[10.5px] font-bold leading-tight transition',
                                    on
                                      ? o === '불량' || o === '미흡' || o === 'X'
                                        ? 'border-danger-500 bg-danger-500 text-white'
                                        : 'border-brand-600 bg-brand-600 text-white'
                                      : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                                  )}
                                >
                                  <span className={cn('grid h-2.5 w-2.5 place-items-center rounded-[2px] border text-[7px] leading-none', on ? 'border-white bg-white text-brand-700' : 'border-ink-300')}>
                                    {on ? '✓' : ''}
                                  </span>
                                  {o}
                                </button>
                              )
                            })}
                          </div>
                        </td>
                        {t.memo ? (
                          <td className="px-2 py-1.5 align-top">
                            <input
                              value={values[memoKey(ti, ri)] ?? ''}
                              onChange={(e) => onMemo?.(memoKey(ti, ri), e.target.value)}
                              placeholder="조치·비고"
                              className="h-7 w-full rounded-md border border-ink-200 px-1.5 text-[12px] focus:border-brand-400 focus:outline-none"
                            />
                          </td>
                        ) : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** 인쇄 — 원본처럼 네모 칸을 두고 고른 칸만 채운다 */
export function CheckTablePaper({ tables, values }: { tables: FormCheckTable[]; values: Record<string, string> }) {
  return (
    <div className="mt-3 space-y-2">
      {tables.map((t, ti) => (
        <div key={ti} style={{ breakInside: 'avoid' }}>
          {t.title ? <div className="mb-1 text-[11px] font-bold">{t.title}</div> : null}
          <table className="w-full table-fixed border-collapse text-[10.5px]">
            <thead>
              <tr>
                {t.groupHead ? <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-center font-semibold">{t.groupHead}</th> : null}
                <th className="border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-center font-semibold">{t.itemHead}</th>
                <th className="w-[150px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-center font-semibold">{t.resultHead ?? '점검 결과'}</th>
                {t.memo ? <th className="w-[96px] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-center font-semibold">비고</th> : null}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, ri) => {
                const opts = r.options ?? t.options ?? ['양호', '불량']
                const cur = values[checkKey(ti, ri)] ?? ''
                const sameGroup = ri > 0 && t.rows[ri - 1].group === r.group
                return (
                  <tr key={ri}>
                    {t.groupHead ? (
                      <td className="border border-neutral-400 px-1 py-[3px] text-center align-top font-semibold">{sameGroup ? '' : r.group ?? ''}</td>
                    ) : null}
                    <td className="border border-neutral-400 px-1 py-[3px] align-top">
                      <span className="mr-1 text-neutral-500">{ri + 1}.</span>
                      {r.item}
                    </td>
                    <td className="border border-neutral-400 px-1 py-[3px] align-top">
                      {opts.map((o) => (
                        <span key={o} className="mr-1.5 whitespace-nowrap">
                          {cur === o ? '☑' : '□'} {o}
                        </span>
                      ))}
                    </td>
                    {t.memo ? (
                      <td className="border border-neutral-400 px-1 py-[3px] align-top whitespace-pre-wrap">{values[memoKey(ti, ri)] ?? ''}</td>
                    ) : null}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}

/** 점검표 진행률 한 줄 — 작성 창 머리에 쓴다 */
export function CheckTableHead({ tables, values }: { tables: FormCheckTable[]; values: Record<string, string> }) {
  const { total, done } = checkCount(tables, values)
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50/60 px-2.5 py-1.5 text-[12.5px] text-brand-900">
      <Icon.check className="h-3.5 w-3.5 shrink-0" />
      <span>
        점검표 <b className="num">{done}/{total}</b>줄 선택 — 원본 양식지 그대로, 줄마다 [양호]·[불량]을 눌러 고릅니다
      </span>
    </div>
  )
}
