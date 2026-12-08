import { useState } from 'react'
import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { formOf, type EvalFormDef } from '../data/evalForms'
import { isResultForm } from '../lib/evalForms'
import { ActBtn, ActRow, PanelHead, latestDoc } from './EvalActRow'
import { MultiAttach, attachListOf } from './MultiAttach'
import { Icon } from './ui'

/* ────────────────────────────────────────────────────────────
 * 34번 간호 및 의료서비스 — (2026-12-05 사용자 확정)
 *   ① 계약의사·협약의료기관 의사 진찰 기록
 *      · 협약서(10) · 진료기록부(65)는 의사·병원이 작성·서명하는 서류 →
 *        앱에서 [작성]·[출력]을 두지 않고 「종이/파일 보관 확인 + 첨부」만.
 *      · 병원입원기록지(78) · 입퇴원·진료·검진 상황 관리부(85)는 이 지표에서 뺐다.
 *   ② 의료적 조치 기록 — 3-3 의료서비스제공기록(진료기록)과 3-2 투약
 *   ③ 전원/퇴소 연계기록지(94) — 우리 요양원 양식 그대로 [작성]·[수정]·[출력]
 *      (작성일자·수급자명·등급·심신기능 상태·제공한 급여·퇴소 후 이용계획
 *       + 연계기록지 제공대장[제공일자·수급자명·제공방법·제공자명·수령자명])
 * ──────────────────────────────────────────────────────────── */

const KEEP_KEY = '34|doctor-docs'

export function MedicalService({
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
  const { state, update, go, setFlash } = useStore()
  const [attachOpen, setAttachOpen] = useState(false)
  const keepForm = formOf(94)
  if (!keepForm) return null

  const docs = (state.evalFormDocs ?? []).filter((d) => d.itemNo === itemNo)
  const latest = latestDoc(docs, 94)
  const ledgerDocs = docs.filter((d) => d.formNo === 94).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4)
  const files = attachListOf(state, KEEP_KEY)
  const keepCheck = state.evalKicks?.['medical.keep.check']?.state === '확인'

  /* 이번 달 진료·간호처치 — 3-3 의료서비스제공기록 + 예전 진료기록 */
  const month = todayISO().slice(0, 7)
  const visits = [...(state.records?.['nurse-clinic'] ?? []), ...(state.records?.['nurse-visit'] ?? []), ...(state.records?.['m-3-8'] ?? [])]
    .filter((r) => (r.values.date ?? '').startsWith(month))
    .filter((r, i, arr) => arr.findIndex((x) => x.id === r.id) === i)
  const lastVisit = [...visits].sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))[0]

  const mark = (id: string, label: string) => {
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    const at = fmtKo(todayISO())
    const on = state.evalKicks?.[id]?.state === '확인'
    update((d) => {
      d.evalKicks = d.evalKicks ?? {}
      if (on) delete d.evalKicks[id]
      else d.evalKicks[id] = { state: '확인', at, by }
    })
    setFlash(on ? `${label} — 확인을 해제했습니다.` : `${label} — 보관 확인을 남겼습니다.`)
  }

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-medical-service>
      <PanelHead
        title="간호 및 의료서비스 34"
        sub="① 계약의사 진찰 ② 의료적 조치 ③ 전원/퇴소 연계기록지"
        count={`보관 문서 ${files.length}건`}
      />
      <div className="divide-y divide-ink-100">
        {/* ① 계약의사·협약의료기관 의사 진찰 기록 — 의사가 쓰는 서류는 보관만 */}
        <ActRow
          tag="①"
          title="계약의사·협약의료기관 의사 진찰 기록"
          ok={keepCheck || files.length > 0}
          stateText={
            files.length || keepCheck
              ? `협약서·진료기록부 종이/파일 보관 확인${files.length ? ` · 첨부 ${files.length}건` : ''}${keepCheck ? ' · 보관 확인됨' : ''}`
              : '의사·병원이 작성·서명하는 서류입니다 — 앱에서 작성·출력하지 않고, 받은 원본을 종이/파일로 보관·확인합니다'
          }
          buttons={
            <>
              <ActBtn tone="check" onClick={() => mark('medical.keep.check', '협약서·진료기록부 보관')} title="협약서·진료기록부 원본을 종이/파일로 보관하고 있으면 누르세요 — 다시 누르면 해제">
                {keepCheck ? '✓ 보관 확인' : '보관 확인'}
              </ActBtn>
              <button
                type="button"
                onClick={() => setAttachOpen((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-amber-600 px-2 text-[12px] font-bold text-white hover:bg-amber-700"
                title="협약서·진료기록부 스캔본·PDF를 보관함에 올립니다"
              >
                <Icon.doc className="h-3 w-3" /> 파일 첨부 {files.length}
              </button>
            </>
          }
        >
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-ink-200 bg-ink-50/70 px-2 py-1 text-[11.5px] leading-relaxed text-ink-800">
            <span className="rounded bg-white px-1.5 py-[1px] font-bold text-ink-800 ring-1 ring-ink-200">공단서식 10 협약서 · 65 진료기록부</span>
            <span>작성·출력 버튼이 없는 이유 — 두 서류 모두 계약의사·병원이 작성해 기관에 주는 문서입니다. 기관은 받은 원본의 <b>보관</b>만 확인합니다.</span>
          </div>
          {attachOpen ? (
            <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-2">
              <MultiAttach
                storeKey={KEEP_KEY}
                files={files}
                editing
                compact
                title="협약서 · 진료기록부 (종이 원본 스캔·PDF)"
                hint="스캔·사진·PDF 800KB까지 — 계속 추가"
                emptyLabel="보관 문서 올리기"
                onChange={(next) => update((d) => {
                  d.attachLists = d.attachLists ?? {}
                  d.attachLists[KEEP_KEY] = next
                })}
              />
            </div>
          ) : null}
        </ActRow>

        {/* ② 의료적 조치 기록 — 3-3 진료기록·3-2 투약 */}
        <ActRow
          tag="②"
          title="의료적 조치 기록"
          ok={visits.length > 0}
          stateText={
            visits.length
              ? `이번 달 진료·간호처치 ${visits.length}건${lastVisit ? ` · 최근 ${lastVisit.values.date ?? ''} ${lastVisit.values.kind ?? ''} ${lastVisit.values.hospital ?? ''}`.trimEnd() : ''}`
              : '이번 달 진료·간호처치 기록이 없습니다 — 3-3 의료서비스제공기록에 진료·처치를 남기세요'
          }
          buttons={
            <>
              <ActBtn tone="edit" onClick={() => go('nurse-clinic')}>
                3-3 진료기록 열기
              </ActBtn>
              <ActBtn tone="edit" onClick={() => go('nurse-med')}>
                3-2 투약
              </ActBtn>
            </>
          }
        >
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-1 text-[11.5px] text-ink-700">
            <span className="rounded bg-ink-100 px-1.5 py-[1px] font-bold text-ink-800">월 2회 이상</span>
            <span>계약의사(촉탁의) 방문진찰·투약·상처처치를 3-3·3-2 기록에 남기면 이 지표가 그대로 읽습니다.</span>
          </div>
        </ActRow>

        {/* ③ 전원/퇴소 연계기록지 */}
        <ActRow
          tag="③"
          title="전원/퇴소 연계기록지 · 연계기록지 제공대장"
          ok={!!latest}
          stateText={
            latest
              ? `${latest.values.date || latest.at.slice(0, 10)} · ${latest.rid ?? ''} · 등급 ${latest.values.grade || '—'} · 제공방법 ${latest.values.method || '—'} · 수령자 ${latest.values.receiver || '—'}`
              : '전원·퇴소 시 우리 양식으로 작성합니다 — 작성일자·수급자명·등급·심신기능 상태·제공한 급여·퇴소 후 이용계획 + 제공대장'
          }
          buttons={
            <>
              {latest ? (
                <ActBtn tone="edit" onClick={() => onWrite(keepForm)}>
                  수정
                </ActBtn>
              ) : (
                <ActBtn tone="write" onClick={() => onWrite(keepForm)}>
                  작성
                </ActBtn>
              )}
              {isResultForm(keepForm) ? (
                <ActBtn tone="result" onClick={() => onResult(keepForm)}>
                  결과 보기
                </ActBtn>
              ) : (
                <ActBtn tone="print" onClick={() => onIssue(keepForm)}>
                  출력
                </ActBtn>
              )}
            </>
          }
        >
          {ledgerDocs.length ? (
            <div className="mt-1 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-[11.5px]">
                <thead>
                  <tr className="bg-ink-50 text-[11px] text-ink-700">
                    {['제공일자', '수급자(등급)', '제공방법', '제공자명', '수령자명'].map((h) => (
                      <th key={h} className="border border-ink-200 px-1.5 py-1 text-left font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ledgerDocs.map((d) => (
                    <tr key={d.id}>
                      <td className="num border border-ink-200 px-1.5 py-1 text-ink-700">{d.values.date || d.at.slice(0, 10)}</td>
                      <td className="border border-ink-200 px-1.5 py-1 text-ink-700">
                        {d.rid ?? '—'}
                        {d.values.grade ? ` (${d.values.grade})` : ''}
                      </td>
                      <td className="border border-ink-200 px-1.5 py-1 text-ink-800">{d.values.method || '직접 전달'}</td>
                      <td className="border border-ink-200 px-1.5 py-1 text-ink-800">{d.values.provider || d.author || '—'}</td>
                      <td className="border border-ink-200 px-1.5 py-1 text-ink-800">{d.values.receiver || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-1 text-[11.5px] text-ink-700">
              <span className="rounded bg-ink-100 px-1.5 py-[1px] font-bold text-ink-800">공단서식 94</span>
              <span>제공대장은 같은 장 아래에 이어서 적습니다 — 받은 사람(수령자명)까지 있어야 인정됩니다.</span>
            </div>
          )}
        </ActRow>
      </div>
      <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-manual-100 bg-manual-50/40 px-3 py-1.5 text-[11.5px] text-ink-700')}>
        <span>34번 서류 목록 — 10·65(보관 확인) · 94(작성·출력) · 3-3 진료기록</span>
        <span className="ml-auto text-ink-600">파일은 각 줄의 [파일 첨부]·[작성] 창에서 올립니다</span>
      </div>
    </div>
  )
}
