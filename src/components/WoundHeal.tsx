import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { healSummary, woundCases } from '../lib/careStats'
import { formOf, type EvalFormDef } from '../data/evalForms'
import { ActBtn, PanelHead } from './EvalActRow'
import { PrintPage } from './PrintDocs'

/* ────────────────────────────────────────────────────────────
 * 37번 욕창 회복관리 — (2026-12-05 사용자 확정)
 *  · 3-6 욕창발생 관리·처치 기록(발생일자·부위/단계·조치내용·치유(마감)일자)을 그대로 읽어
 *    치유율(%) = (치유 건수 ÷ 전체 발생 건수) × 100 을 자동 산출한다.
 *  · 「욕창 치유율 산출표」(수급자명·발생일·부위/단계·치유(마감)일·소요일수·치유여부 + 합계·치유율)를
 *    자동 채움으로 [출력]하고, 확인한 사실을 [확인]으로 남긴다.
 * ──────────────────────────────────────────────────────────── */

export function WoundHeal({
  itemNo,
  onWrite,
}: {
  itemNo: number
  onWrite: (form: EvalFormDef) => void
}) {
  const { state, update, go, setFlash, printDoc } = useStore()
  const cases = woundCases(state)
  const sum = healSummary(cases)
  const year = todayISO().slice(0, 4)
  const checked = state.evalKicks?.['heal.rate.check']?.state === '확인'
  const sheet = formOf(912)

  const mark = () => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO())
    update((d) => {
      d.evalKicks = d.evalKicks ?? {}
      if (checked) delete d.evalKicks['heal.rate.check']
      else d.evalKicks['heal.rate.check'] = { state: '확인', at, by }
    })
    setFlash(checked ? '치유율 확인을 해제했습니다.' : '욕창 치유율 산출표를 확인했습니다.')
  }

  const print = () =>
    printDoc(
      <PrintPage
        title={`${year}년 욕창 치유율 산출표`}
        sub={`${state.orgInfo?.name ?? '아름다운요양원'} · [평가지표-37] 욕창 회복관리 · 3-6 욕창발생 관리·처치 기록에서 자동 산출`}
        wide
        approval="none"
      >
        <table className="w-full border-collapse text-[8.5px]">
          <thead>
            <tr>
              {[
                ['수급자명', '11%'],
                ['발생일', '12%'],
                ['부위/단계', '26%'],
                ['치유(마감)일', '12%'],
                ['소요일수', '9%'],
                ['치유 여부', '10%'],
                ['조치내용', '20%'],
              ].map(([h, w]) => (
                <th key={h} style={{ width: w }} className="border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-center font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cases.map((c, i) => (
              <tr key={`${c.rid}-${c.site}`}>
                <td className="border border-neutral-500 px-1 py-[3px] text-center">{c.name}</td>
                <td className="num border border-neutral-500 px-1 py-[3px] text-center">{c.onset.replace(/-/g, '.')}</td>
                <td className="border border-neutral-500 px-1 py-[3px]">
                  {c.site}
                  {c.stage ? ` · ${c.stage}` : ''}
                </td>
                <td className="num border border-neutral-500 px-1 py-[3px] text-center">{c.healedDate ? c.healedDate.replace(/-/g, '.') : '치료 중'}</td>
                <td className="num border border-neutral-500 px-1 py-[3px] text-center">{c.days !== null ? `${c.days}일` : '—'}</td>
                <td className="border border-neutral-500 px-1 py-[3px] text-center">{c.healed ? '치유' : '치료 중'}</td>
                <td className="border border-neutral-500 px-1 py-[3px] text-[7.5px] leading-tight">{c.care || '—'}</td>
              </tr>
            ))}
            {Array.from({ length: Math.max(0, 5 - cases.length) }, (_, i) => (
              <tr key={`blank-${i}`} className="h-[18px]">
                {Array.from({ length: 7 }, (_, j) => (
                  <td key={j} className="border border-neutral-500 px-1" />
                ))}
              </tr>
            ))}
            <tr>
              <th colSpan={4} className="border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left">
                합계 — 전체 발생 {sum.total}건 · 치유 {sum.healed}건{sum.avgDays !== null ? ` · 평균 소요 ${sum.avgDays}일` : ''}
              </th>
              <td colSpan={3} className="border border-neutral-500 px-1 py-[3px] text-center text-[11px] font-bold">
                욕창 치유율 {sum.pct}%
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8px] leading-relaxed">
          ※ 치유율(%) = (치유 건수 ÷ 전체 발생 건수) × 100 — 입소 중 기관에서 발생한 욕창을 부위별 1건으로 세고, 3-6 기록의
          치유(마감)일이 있으면 치유로 봅니다. 치료 중인 욕창 {sum.ongoing.length}건은 분모에 남습니다.
        </div>
        <div className="mt-1 flex justify-between text-[7.5px] text-neutral-500">
          <span>■ 3-6 욕창발생 관리 및 처치 기록 자동 집계 · 가상 데이터</span>
          <span>
            작성일 {todayISO().replace(/-/g, '.')} · {state.orgInfo?.name ?? ''}
          </span>
        </div>
      </PrintPage>,
    )

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-wound-heal>
      <PanelHead
        title="욕창 회복관리 37"
        sub="3-6 욕창기록 자동 집계 · 치유 건수 ÷ 전체 발생 건수"
        count={`치유율 ${sum.pct}%`}
      />

      {/* 집계 머리 — 숫자 세 칸 */}
      <div className="grid grid-cols-2 gap-2 border-b border-ink-100 bg-ink-50/40 px-3 py-2 sm:grid-cols-4">
        <Stat label="전체 발생" value={`${sum.total}`} unit="건" tone="ink" />
        <Stat label="치유" value={`${sum.healed}`} unit="건" tone="brand" />
        <Stat label="치유율" value={`${sum.pct}`} unit="%" tone={sum.pct >= 50 ? 'brand' : 'warn'} />
        <Stat label="평균 소요" value={sum.avgDays !== null ? `${sum.avgDays}` : '—'} unit="일" tone="ink" />
      </div>

      {/* 산출표 — 자동 채움 */}
      <div className="overflow-x-auto border-b border-ink-100">
        <table className="w-full min-w-[760px] border-collapse text-[12px]">
          <thead>
            <tr className="bg-ink-50 text-[11.5px] text-ink-700">
              {['수급자명', '발생일', '부위/단계', '치유(마감)일', '소요일수', '치유 여부', '조치내용'].map((h) => (
                <th key={h} className="border border-ink-200 px-1.5 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cases.length ? (
              cases.map((c) => (
                <tr key={`${c.rid}-${c.site}`} className={c.healed ? undefined : 'bg-warn-50/30'}>
                  <td className="border border-ink-200 px-1.5 py-1 font-bold text-ink-800">{c.name}</td>
                  <td className="num border border-ink-200 px-1.5 py-1 text-ink-700">{c.onset.replace(/-/g, '.')}</td>
                  <td className="border border-ink-200 px-1.5 py-1 text-ink-700">
                    {c.site}
                    {c.stage ? <span className="text-ink-700"> · {c.stage}</span> : null}
                  </td>
                  <td className="num border border-ink-200 px-1.5 py-1 text-ink-700">{c.healedDate ? c.healedDate.replace(/-/g, '.') : '—'}</td>
                  <td className="num border border-ink-200 px-1.5 py-1 text-ink-800">{c.days !== null ? `${c.days}일` : '—'}</td>
                  <td className="border border-ink-200 px-1.5 py-1">
                    <span className={cn('rounded px-1.5 py-[1px] text-[11px] font-bold', c.healed ? 'bg-brand-50 text-brand-700' : 'bg-warn-100 text-warn-800')}>
                      {c.healed ? '치유' : '치료 중'}
                    </span>
                  </td>
                  <td className="border border-ink-200 px-1.5 py-1 text-[11px] leading-snug text-ink-800">{c.care || '—'}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className="border border-ink-200 px-2 py-6 text-center text-[12.5px] text-ink-600">
                  3-6 욕창발생 관리·처치 기록이 없습니다 — 욕창이 발생하면 3-6에 발생일·부위·단계·치유일을 남기면 이 표가 자동으로 채워집니다.
                </td>
              </tr>
            )}
            <tr>
              <th colSpan={4} className="border border-ink-200 bg-ink-100 px-1.5 py-1 text-left text-[12px]">
                합계 — 전체 발생 {sum.total}건 · 치유 {sum.healed}건{sum.avgDays !== null ? ` · 평균 소요 ${sum.avgDays}일` : ''}
              </th>
              <td colSpan={3} className="num border border-ink-200 bg-brand-50 px-1.5 py-1 text-center text-[13px] font-extrabold text-brand-800">
                욕창 치유율 {sum.pct}%
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <ActBtn tone="edit" onClick={() => go('nurse-wound')} title="3-6 욕창발생 관리 및 처치 기록으로 이동">
          3-6 욕창기록 열기
        </ActBtn>
        <ActBtn tone="print" onClick={print} title="자동 채움된 욕창 치유율 산출표를 인쇄합니다">
          출력
        </ActBtn>
        {sheet ? (
          <ActBtn tone="write" onClick={() => onWrite(sheet)} title="산출표 양식지를 직접 작성·수정합니다">
            양식지 작성
          </ActBtn>
        ) : null}
        <ActBtn tone="check" onClick={mark} title="산출 내용을 확인했으면 누르세요 — 다시 누르면 해제">
          {checked ? '✓ 확인됨' : '확인'}
        </ActBtn>
        {sum.ongoing.length ? (
          <span className="ml-auto text-[11.5px] font-semibold text-warn-700">
            치료 중 {sum.ongoing.length}건 — {sum.ongoing.map((c) => `${c.name} ${c.site}`).slice(0, 3).join(', ')}
            {sum.ongoing.length > 3 ? ` 외 ${sum.ongoing.length - 3}건` : ''}
          </span>
        ) : (
          <span className="ml-auto text-[11.5px] text-ink-600">치유일은 3-6 기록의 「치유(마감)일」에서 가져옵니다</span>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, unit, tone }: { label: string; value: string; unit: string; tone: 'ink' | 'brand' | 'warn' }) {
  return (
    <div className="rounded-lg border border-ink-200 bg-white px-2 py-1.5">
      <div className="text-[11px] font-bold text-ink-700">{label}</div>
      <div className="flex items-baseline gap-1">
        <span className={cn('num text-[17px] font-extrabold', tone === 'brand' ? 'text-brand-700' : tone === 'warn' ? 'text-warn-700' : 'text-ink-900')}>{value}</span>
        <span className="text-[11px] font-bold text-ink-600">{unit}</span>
      </div>
    </div>
  )
}
