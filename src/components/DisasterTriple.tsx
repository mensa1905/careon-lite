import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { formOf, type EvalFormDef } from '../data/evalForms'
import { isResultForm } from '../lib/evalForms'
import { ActBtn, ActRow, PanelHead, latestDoc } from './EvalActRow'

/* ────────────────────────────────────────────────────────────
 * 11번 재난상황대응 — 세 가지를 확실히 나눈다(2026-12-05 사용자 지시).
 *   ① 재난상황 대응 매뉴얼 비치 · 안전관리 책임자 지정   (928, 파일 첨부 포함)
 *   ② 재난대응 훈련 계획 및 실시 일지                     (929 — 계획/실시, 훈련사진 첨부)
 *   ③ 현장 시연 — 소화기 사용 · 비상벨/대피 유도          (현장 확인 체크)
 *  · 실버케어투데이 재난대응 훈련 양식(공단서식 30)과 MYBOX `11 재난상황대응` 실서식을 참고했다.
 * ──────────────────────────────────────────────────────────── */

const DEMO_ITEMS: { id: string; label: string; hint: string }[] = [
  { id: 'disaster.demo.extinguisher', label: '소화기 사용 시연', hint: '직원이 실제로 소화기 안전핀을 뽑고 분사 자세를 시연' },
  { id: 'disaster.demo.bell', label: '비상벨·호출벨 작동', hint: '침실·화장실 비상벨을 눌러 표시등·수신기 작동 확인' },
  { id: 'disaster.demo.exit', label: '비상구 개방·대피 유도', hint: '비상구 잠금 해제·피난 유도등 확인, 대피 경로 안내 시연' },
  { id: 'disaster.demo.assembly', label: '대피 후 인원 점검', hint: '대피장소에서 수급자·직원 인원 확인 절차 시연' },
]

export function DisasterTriple({
  itemNo,
  onWrite,
  onIssue,
  onResult,
}: {
  itemNo: number
  onWrite: (form: EvalFormDef) => void
  onIssue: (form: EvalFormDef) => void
  onResult: (form: EvalFormDef) => void
}) {
  const { state, update, setFlash } = useStore()
  const manualForm = formOf(928)
  const drillForm = formOf(929)
  if (!manualForm || !drillForm) return null

  const docs = (state.evalFormDocs ?? []).filter((d) => d.itemNo === itemNo)
  const manualDoc = latestDoc(docs, 928)
  const drills = docs.filter((d) => d.formNo === 929).sort((a, b) => b.at.localeCompare(a.at))
  const plan = drills.find((d) => (d.values.kind ?? '') === '계획')
  const done = drills.find((d) => (d.values.kind ?? '') === '실시')
  const photos = state.evalAttach?.[String(itemNo)] ?? []
  const manualCheck = state.evalKicks?.['disaster.manual.check']?.state === '확인'

  const mark = (id: string, label: string) => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO())
    update((d) => {
      d.evalKicks = d.evalKicks ?? {}
      if (d.evalKicks[id]?.state === '확인') delete d.evalKicks[id]
      else d.evalKicks[id] = { state: '확인', at, by }
    })
    setFlash(`${label} — ${state.evalKicks?.[id]?.state === '확인' ? '확인을 해제했습니다.' : '현장 확인을 남겼습니다.'}`)
  }

  const demoDone = DEMO_ITEMS.filter((x) => state.evalKicks?.[x.id]?.state === '확인')

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-disaster-triple>
      <PanelHead
        title="재난상황대응 3요소"
        sub="① 매뉴얼·안전관리 책임자 ② 훈련 계획·실시 일지 ③ 현장 시연"
        count={`${(manualDoc ? 1 : 0) + (done ? 1 : 0) + (demoDone.length === DEMO_ITEMS.length ? 1 : 0)}/3`}
      />
      <div className="divide-y divide-ink-100">
        {/* ① 매뉴얼 비치 · 안전관리 책임자 지정 */}
        <ActRow
          tag="①"
          title="재난상황 대응 매뉴얼 비치 · 안전관리 책임자 지정"
          ok={!!manualDoc || manualCheck}
          stateText={
            manualDoc
              ? `${manualDoc.values.manualName || '대응 매뉴얼'} ${manualDoc.values.ver ? `(${manualDoc.values.ver})` : ''} · 책임자 ${manualDoc.values.chiefName || '—'} ${manualDoc.values.chiefRole ? `(${manualDoc.values.chiefRole})` : ''} · ${manualDoc.at.slice(0, 10)}`
              : '아직 없음 — 매뉴얼 명칭·판본·비치일·안전관리 책임자(성명·직책)를 남기고 매뉴얼 파일을 첨부하세요'
          }
          buttons={
            <>
              {manualDoc ? (
                <ActBtn tone="edit" onClick={() => onWrite(manualForm)}>
                  수정
                </ActBtn>
              ) : (
                <ActBtn tone="write" onClick={() => onWrite(manualForm)}>
                  작성
                </ActBtn>
              )}
              {isResultForm(manualForm) ? (
                <ActBtn tone="result" onClick={() => onResult(manualForm)}>
                  결과 보기
                </ActBtn>
              ) : (
                <ActBtn tone="print" onClick={() => onIssue(manualForm)}>
                  출력
                </ActBtn>
              )}
              <ActBtn
                tone="check"
                onClick={() => mark('disaster.manual.check', '매뉴얼 비치·안전관리 책임자 지정')}
                title="매뉴얼이 실제로 비치되어 있고 책임자가 지정되어 있으면 누르세요 — 다시 누르면 해제"
              >
                {manualCheck ? '✓ 확인됨' : '비치 확인'}
              </ActBtn>
            </>
          }
        />

        {/* ② 훈련 계획 · 실시 일지 */}
        <ActRow
          tag="②"
          title="재난대응 훈련 계획 및 실시 일지"
          ok={!!done}
          stateText={
            done
              ? `실시 ${done.values.date || '—'} · ${done.values.drillType || '훈련'} · 참가 ${(done.values.attendees || '').slice(0, 24) || '—'}${photos.length ? ` · 훈련사진 ${photos.length}건` : ' · 훈련사진 첨부 필요'}`
              : plan
                ? `계획 ${plan.values.date || plan.at.slice(0, 10)} 있음 — 실시 일지가 아직 없습니다`
                : '아직 없음 — 연간 계획을 세우고 실시 일지(일자·시간·장소·참가자·훈련내용·사진)를 남기세요'
          }
          buttons={
            <>
              {done || plan ? (
                <ActBtn tone="edit" onClick={() => onWrite(drillForm)}>
                  수정
                </ActBtn>
              ) : (
                <ActBtn tone="write" onClick={() => onWrite(drillForm)}>
                  작성
                </ActBtn>
              )}
              {isResultForm(drillForm) ? (
                <ActBtn tone="result" onClick={() => onResult(drillForm)}>
                  결과 보기
                </ActBtn>
              ) : (
                <ActBtn tone="print" onClick={() => onIssue(drillForm)}>
                  출력
                </ActBtn>
              )}
            </>
          }
        >
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-1 text-[11.5px] text-ink-700">
            <span className="rounded bg-ink-100 px-1.5 py-[1px] font-bold text-ink-800">구분: 계획 / 실시</span>
            <span>일자·시간·장소·참가자명·훈련내용·훈련사진이 한 장에 들어가야 인정됩니다.</span>
            <span className="ml-auto inline-flex items-center gap-1 font-bold text-amber-700">
              훈련사진 첨부 {photos.length}건 — [작성] 창 맨 위 파일 첨부
            </span>
          </div>
        </ActRow>

        {/* ③ 현장 시연 */}
        <ActRow
          tag="③"
          title="현장 시연 — 소화기 사용 · 비상벨/대피 유도"
          ok={demoDone.length === DEMO_ITEMS.length}
          stateText={
            demoDone.length === DEMO_ITEMS.length
              ? `현장 시연 ${demoDone.length}/${DEMO_ITEMS.length}항목 확인 완료`
              : `현장에서 눈으로 확인한 항목만 체크 (${demoDone.length}/${DEMO_ITEMS.length})`
          }
          buttons={
            <span className="rounded bg-white px-1.5 py-[2px] text-[11.5px] font-bold text-ink-700 ring-1 ring-ink-200">
              아래 체크
            </span>
          }
        >
          <div className="mt-1.5 grid gap-1 pl-1 sm:grid-cols-2">
            {DEMO_ITEMS.map((x) => {
              const on = state.evalKicks?.[x.id]?.state === '확인'
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => mark(x.id, x.label)}
                  title={x.hint}
                  aria-pressed={on}
                  className={cn(
                    'flex items-start gap-2 rounded-lg border px-2 py-1.5 text-left transition',
                    on ? 'border-manual-300 bg-manual-50/70' : 'border-ink-200 bg-white hover:border-manual-200',
                  )}
                >
                  <span
                    className={cn(
                      'mt-[1px] grid h-[16px] w-[16px] shrink-0 place-items-center rounded-[4px] border text-[11px] font-bold',
                      on ? 'border-manual-600 bg-manual-600 text-white' : 'border-ink-300 bg-white text-transparent',
                    )}
                  >
                    ✓
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-bold text-ink-800">{x.label}</span>
                    <span className="block text-[11px] leading-snug text-ink-600">{x.hint}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </ActRow>
      </div>
    </div>
  )
}
