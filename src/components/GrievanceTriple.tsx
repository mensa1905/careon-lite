import { useStore } from '../lib/store'
import { Icon } from './ui'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { formOf } from '../data/evalForms'
import { isResultForm } from '../lib/evalForms'
import type { EvalFormDef } from '../data/evalForms'

/* ────────────────────────────────────────────────────────────
 * 6번 직원권익향상 — 고충처리 3요소를 한 카드에 나눠 둔다.
 *   ① 고충처리지침: 내용을 적는 칸(서식 925) + 파일 첨부 — [작성]·[수정]·[출력]
 *   ② 고충처리대장: 접수·처리 기록(공단서식 52) — [작성]·[수정]·[출력]
 *   ③ 고충처리함: 서류가 아니라 현장에 있어야 하는 것 — 현장 확인 체크(확인 ↔ 해제)
 * ──────────────────────────────────────────────────────────── */

const BOX_KICK = 'k6-5'

export function GrievanceTriple({
  itemNo,
  onWrite,
  onIssue,
  onResult,
  onLedger,
}: {
  itemNo: number
  onWrite: (form: EvalFormDef) => void
  onIssue: (form: EvalFormDef) => void
  onResult: (form: EvalFormDef) => void
  onLedger?: () => void
}) {
  const { state, update, setFlash } = useStore()
  const guide = formOf(925)
  const ledger = formOf(52)
  if (!guide || !ledger) return null

  const docs = (state.evalFormDocs ?? []).filter((d) => d.itemNo === itemNo)
  const guideDoc = docs.filter((d) => d.formNo === guide.no).sort((a, b) => b.at.localeCompare(a.at))[0]
  const ledgerDoc = docs.filter((d) => d.formNo === ledger.no).sort((a, b) => b.at.localeCompare(a.at))[0]
  const box = state.evalKicks?.[BOX_KICK]

  const toggleBox = () => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO())
    update((d) => {
      d.evalKicks = d.evalKicks ?? {}
      if (d.evalKicks[BOX_KICK]?.state === '확인') delete d.evalKicks[BOX_KICK]
      else d.evalKicks[BOX_KICK] = { state: '확인', at, by }
    })
    setFlash(box?.state === '확인' ? '고충처리함 현장 확인을 해제했습니다.' : '고충처리함 현장 확인을 남겼습니다.')
  }

  const Row = ({
    tag,
    title,
    stateText,
    tone,
    buttons,
  }: {
    tag: string
    title: string
    stateText: string
    tone: 'ok' | 'none'
    buttons: React.ReactNode
  }) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2" data-grievance={tag}>
      <span className="grid h-6 w-9 shrink-0 place-items-center rounded-md bg-manual-50 text-[11px] font-extrabold text-manual-700 ring-1 ring-manual-200">
        {tag}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-bold text-ink-900">{title}</span>
        <span className={cn('block truncate text-[11.5px]', tone === 'ok' ? 'text-brand-700' : 'text-ink-600')}>{stateText}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">{buttons}</span>
    </div>
  )

  const Mini = ({ tone, onClick, children, title }: { tone: 'write' | 'edit' | 'print' | 'box' | 'result'; onClick: () => void; children: React.ReactNode; title?: string }) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-bold transition',
        tone === 'write' && 'bg-brand-600 text-white hover:bg-brand-700',
        tone === 'edit' && 'bg-blue-600 text-white hover:bg-blue-700',
        tone === 'print' && 'bg-hq-800 text-white hover:bg-hq-900',
        tone === 'result' && 'bg-teal-700 text-white hover:bg-teal-800',
        tone === 'box' && 'border border-ink-300 bg-white text-ink-800 hover:border-brand-400',
      )}
    >
      {children}
    </button>
  )

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-grievance-card>
      <div className="flex flex-wrap items-center gap-2 border-b border-manual-100 bg-manual-50/70 px-3 py-2">
        <span className="grid h-5 w-5 place-items-center rounded-md bg-manual-600 text-white">
          <Icon.check className="h-3 w-3" />
        </span>
        <span className="text-[13.5px] font-extrabold text-ink-800">고충처리 3요소</span>
        <span className="hidden text-[11.5px] text-ink-700 sm:inline">지침은 내용을 적고, 대장은 접수·처리를 기록하고, 고충처리함은 현장에서 확인합니다</span>
      </div>
      <div className="divide-y divide-ink-100">
        <Row
          tag="지침"
          title="고충처리지침"
          tone={guideDoc ? 'ok' : 'none'}
          stateText={
            guideDoc
              ? `작성됨 · ${guideDoc.at.slice(0, 10).replace(/-/g, '.')}${guideDoc.period ? ` · ${guideDoc.period}` : ''}`
              : '아직 없음 — 접수 방법(익명 보장)·처리 절차·기한을 적어 두세요'
          }
          buttons={
            <>
              {guideDoc ? (
                <Mini tone="edit" onClick={() => onWrite(guide)}>
                  <Icon.pen className="h-3 w-3" /> 수정
                </Mini>
              ) : (
                <Mini tone="write" onClick={() => onWrite(guide)}>
                  <Icon.plus className="h-3 w-3" /> 작성
                </Mini>
              )}
              {isResultForm(guide) ? (
                <Mini tone="result" onClick={() => onResult(guide)}>
                  <Icon.doc className="h-3 w-3" /> 결과 보기
                </Mini>
              ) : (
                <Mini tone="print" onClick={() => onIssue(guide)}>
                  <Icon.print className="h-3 w-3" /> 출력
                </Mini>
              )}
            </>
          }
        />
        <Row
          tag="대장"
          title="고충처리대장"
          tone={ledgerDoc ? 'ok' : 'none'}
          stateText={
            ledgerDoc
              ? `기록 있음 · ${ledgerDoc.at.slice(0, 10).replace(/-/g, '.')}${ledgerDoc.status === '승인요청' ? ' · 저장됨' : ''}`
              : '아직 없음 — 접수일·고충 내용·처리 내용·처리일·담당자를 남기세요'
          }
          buttons={
            <>
              {ledgerDoc ? (
                <Mini tone="edit" onClick={() => onWrite(ledger)}>
                  <Icon.pen className="h-3 w-3" /> 수정
                </Mini>
              ) : (
                <Mini tone="write" onClick={() => onWrite(ledger)}>
                  <Icon.plus className="h-3 w-3" /> 작성
                </Mini>
              )}
              {isResultForm(ledger) ? (
                <Mini tone="result" onClick={() => onResult(ledger)}>
                  <Icon.doc className="h-3 w-3" /> 결과 보기
                </Mini>
              ) : (
                <Mini tone="print" onClick={() => onIssue(ledger)}>
                  <Icon.print className="h-3 w-3" /> 출력
                </Mini>
              )}
            </>
          }
        />
        <Row
          tag="함"
          title="고충처리함 설치"
          tone={box?.state === '확인' ? 'ok' : 'none'}
          stateText={box?.state === '확인' ? `현장 확인 완료 · ${box.at.slice(0, 10).replace(/-/g, '.')} (${box.by})` : '현장 확인 — 익명 접수함이 직원·보호자가 보이는 곳에 있는지'}
          buttons={
            <Mini tone="box" onClick={toggleBox} title="현장에서 눈으로 확인했으면 누르세요 — 다시 누르면 해제">
              <span
                className={cn(
                  'grid h-[15px] w-[15px] place-items-center rounded-[4px] border text-[11px] font-bold',
                  box?.state === '확인' ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent',
                )}
              >
                ✓
              </span>
              현장 확인
            </Mini>
          }
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-manual-100 bg-manual-50/40 px-3 py-1.5 text-[11.5px] text-ink-700">
        <span>지침 원문·첨부 파일은 [작성] 창 맨 위 파일 첨부로 함께 보관합니다</span>
        {onLedger ? (
          <button type="button" onClick={onLedger} className="ml-auto inline-flex items-center gap-1 font-semibold text-ink-700 hover:text-brand-700">
            <Icon.history className="h-3.5 w-3.5" /> 고충·인권 기록 <Icon.chevron className="h-3 w-3" />
          </button>
        ) : null}
      </div>
    </div>
  )
}
