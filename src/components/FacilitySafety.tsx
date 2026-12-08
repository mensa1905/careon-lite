import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { formOf, type EvalFormDef } from '../data/evalForms'
import { isResultForm } from '../lib/evalForms'
import { ActBtn, ActRow, PanelHead, latestDoc } from './EvalActRow'

/* ────────────────────────────────────────────────────────────
 * 12번 시설안전 — MYBOX `12 시설안전_소방시설` 폴더 체계 그대로 세 칸으로 나눈다.
 *   12-1 소방 자체점검 : 928? 아니고 930 월간 소방설비·소화기 점검표 + 931 연간 작동기능점검 보고서
 *   12-2 전기·가스 설비 월간 자체점검 : 932 (선임 안전관리자 점검은 제외 — 주의 유지)
 *   12-3 법정점검 및 부적합 사항 조치 : 933 (한국전기안전공사·도시가스·소방) + 부적합 조치 기록
 * ──────────────────────────────────────────────────────────── */

export function FacilitySafety({
  itemNo,
  onWrite,
  onIssue,
  onResult,
}: {
  itemNo: number
  onWrite: (form: EvalFormDef) => void
  onIssue: (form: EvalFormDef) => void
  /** 첨부·체크 중심 서식(931·933) — 통합 결과 보기 */
  onResult: (form: EvalFormDef) => void
}) {
  const { state } = useStore()
  const docs = (state.evalFormDocs ?? []).filter((d) => d.itemNo === itemNo)
  const fireMonth = formOf(930)
  const fireYear = formOf(931)
  const elecGas = formOf(932)
  const legal = formOf(933)
  if (!fireMonth || !fireYear || !elecGas || !legal) return null

  const fireM = latestDoc(docs, 930)
  const fireY = latestDoc(docs, 931)
  const eg = latestDoc(docs, 932)
  const legalDocs = docs.filter((d) => d.formNo === 933).sort((a, b) => b.at.localeCompare(a.at))
  const legalLatest = legalDocs[0]
  const defects = legalDocs.filter((d) => (d.values.result ?? '') === '부적합')
  const files = state.evalAttach?.[String(itemNo)] ?? []
  /* 933은 2026-12-05부터 첨부 게시판형 — 입력 칸 대신 결과서·조치 사진을 붙였는지로 본다 */
  const legalFiles = files.filter((f) => f.formNo === 933).length
  const unfixed = defects.length && !legalFiles ? defects : []

  const BtnPair = ({ form, doc }: { form: EvalFormDef; doc?: { at: string } }) => (
    <>
      <ActBtn tone={doc ? 'edit' : 'write'} onClick={() => onWrite(form)}>
        {doc ? '수정' : '작성'}
      </ActBtn>
      {isResultForm(form) ? (
        <ActBtn tone="result" onClick={() => onResult(form)}>
          결과 보기
        </ActBtn>
      ) : (
        <>
          <ActBtn tone="print" onClick={() => onIssue(form)}>
            출력
          </ActBtn>
          {/* 원본 점검표(930·932)는 표 입력을 지키되 [결과 보기]도 함께 준다(2026-12-07) */}
          {form.keepFields ? (
            <ActBtn tone="result" onClick={() => onResult(form)}>
              결과 보기
            </ActBtn>
          ) : null}
        </>
      )}
    </>
  )

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-facility-safety>
      <PanelHead
        title="시설안전 12-1 · 12-2 · 12-3"
        sub="소방 자체점검 / 전기·가스 월간 자체점검 / 법정점검·부적합 조치"
        count={`증빙 첨부 ${files.length}건`}
      />

      <div className="border-b border-ink-100 bg-ink-50/60 px-3 py-1 text-[11.5px] font-extrabold tracking-wide text-ink-700">12-1 소방 자체점검</div>
      <div className="divide-y divide-ink-100">
        <ActRow
          tag="월간"
          title="소방설비·소화기 점검표"
          ok={!!fireM}
          stateText={
            fireM
              ? `${fireM.period || ''} 점검 · ${fireM.values.date || fireM.at.slice(0, 10)} · 점검자 ${fireM.values.checker || '—'} · ${fireM.values.result || '결과 미기재'}`
              : '이번 달 점검표가 없습니다 — 소화기·자동화재탐지·속보설비·유도등을 매월 점검합니다'
          }
          buttons={<BtnPair form={fireMonth} doc={fireM} />}
        />
        <ActRow
          tag="연간"
          title="소방시설 작동기능점검 보고서"
          ok={!!fireY}
          stateText={
            fireY
              ? `${fireY.values.date || fireY.at.slice(0, 10)} · ${fireY.values.agency || '점검기관 미기재'} · ${fireY.values.result || '결과 미기재'}`
              : '연 1회 작동기능점검 보고서가 없습니다 — 점검업체 결과서를 첨부하세요'
          }
          buttons={<BtnPair form={fireYear} doc={fireY} />}
        />
      </div>

      <div className="border-y border-ink-100 bg-ink-50/60 px-3 py-1 text-[11.5px] font-extrabold tracking-wide text-ink-700">12-2 전기·가스 설비 월간 자체점검</div>
      <div className="divide-y divide-ink-100">
        <ActRow
          tag="월간"
          title="전기·가스 설비 자체 점검표"
          ok={!!eg}
          stateText={
            eg
              ? `${eg.period || ''} · 전기 ${eg.values.elecDate || '—'}( ${eg.values.elecChecker || '점검자 미기재'} ) · 가스 ${eg.values.gasDate || '—'}( ${eg.values.gasChecker || '점검자 미기재'} )`
              : '이번 달 자체 점검표가 없습니다 — 일자·점검내용·점검자명을 남깁니다'
          }
          buttons={<BtnPair form={elecGas} doc={eg} />}
        >
          <div className="mt-1 rounded-lg border border-warn-200 bg-warn-50/70 px-2 py-1 text-[11.5px] leading-relaxed text-warn-800">
            주의 — <b>선임 안전관리자 점검은 ③·④ 어느 쪽으로도 인정되지 않습니다.</b> 이 표는 기관이 직접 하는 ④ 자체점검이고, 연 1회 법정점검(③
            한국전기안전공사·도시가스)은 12-3에 따로 붙입니다.
          </div>
        </ActRow>
      </div>

      <div className="border-y border-ink-100 bg-ink-50/60 px-3 py-1 text-[11.5px] font-extrabold tracking-wide text-ink-700">
        12-3 법정점검 및 부적합 사항 조치
      </div>
      <div className="divide-y divide-ink-100">
        <ActRow
          tag="법정"
          title="법정점검 결과서 · 부적합 사항 조치"
          ok={!!legalLatest && (!defects.length || legalFiles > 0)}
          stateText={
            legalLatest
              ? `${legalLatest.values.kind || '법정점검'} · ${legalLatest.values.date || '—'} · ${legalLatest.values.agency || '—'} · ${legalLatest.values.result || '결과 미기재'}${legalLatest.values.grade ? ` (${legalLatest.values.grade})` : ''}`
              : '법정점검 결과서(접수증·진단보고서)가 없습니다 — 한국전기안전공사·도시가스·소방 결과를 붙이세요'
          }
          buttons={<BtnPair form={legal} doc={legalLatest} />}
        >
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]">
            {legalDocs.length ? (
              <span className="text-ink-700">
                기록 {legalDocs.length}건 · 부적합 {defects.length}건 ·{' '}
                <span className={cn('font-bold', unfixed.length ? 'text-danger-600' : 'text-brand-700')}>
                  {unfixed.length ? '조치 결과서·사진을 붙여 주세요' : '첨부 확인'}
                </span>
              </span>
            ) : (
              <span className="text-ink-600">결과서(접수증·진단보고서) 원본을 [작성] 창에서 올리면 됩니다.</span>
            )}
            <span className="ml-auto inline-flex items-center gap-1 font-bold text-amber-700">증빙 사진·PDF 첨부 {files.length}건</span>
          </div>
          {unfixed.length ? (
            <div className="mt-1 space-y-1">
              {unfixed.slice(0, 3).map((d) => (
                <div key={d.id} className="rounded-lg border border-danger-200 bg-danger-50/60 px-2 py-1 text-[11.5px] text-danger-700">
                  <b>{d.values.kind || '법정점검'}</b> — 결과가 <b>부적합</b>인데 조치 결과서·사진이 붙어 있지 않습니다. [수정]에서 첨부해 주세요
                </div>
              ))}
            </div>
          ) : null}
        </ActRow>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-manual-100 bg-manual-50/40 px-3 py-1.5 text-[11.5px] text-ink-700">
        <span>MYBOX `12 시설안전_소방시설` — 12-1 소방 / 12-3 전기가스설비 폴더 서식 준용</span>
        <span className="ml-auto text-ink-600">파일은 [작성] 창 맨 위 파일 첨부로 여러 건 올립니다</span>
      </div>
    </div>
  )
}
