import { useStore } from '../lib/store'
import { cn } from '../lib/cn'
import { todayISO } from '../lib/date'
import { VAC_KEYS, VAC_NAME, VAC_SHORT, vaccineTally, type VacKey, type VacTally } from '../lib/careStats'
import { formOf, type EvalFormDef } from '../data/evalForms'
import { ActBtn, PanelHead } from './EvalActRow'

/* ────────────────────────────────────────────────────────────
 * 36번 백신 접종률 — (2026-12-05 사용자 확정)
 *  · 서류 작성 창 대신, 펼치면 바로 자동 집계 카드가 뜬다.
 *      어르신 접종률(독감·코로나19·기타) ← 3-7-1 예방접종 관리(1-7 연간 현황)
 *      직원 접종률(독감·코로나19·기타)   ← 5-5 내 건강·근골격계 자가 문진
 *  · 미접종자 이름(미접종: 어N · 직M)과 바로가기 버튼을 함께 보여 준다.
 * ──────────────────────────────────────────────────────────── */

export function VaccineSummary({
  onWrite,
}: {
  onWrite: (form: EvalFormDef) => void
}) {
  const { state, go } = useStore()
  const tally = vaccineTally(state, todayISO().slice(0, 4))
  const ledger = formOf(911)

  const missingResidents = VAC_KEYS.flatMap((k) => tally.residents[k].missing)
  const missingStaff = VAC_KEYS.flatMap((k) => tally.staff[k].missing)
  const uniq = <T extends { id: string }>(list: T[]) => {
    const seen = new Set<string>()
    return list.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
  }
  const missR = uniq(missingResidents)
  const missS = uniq(missingStaff)
  const noRec = tally.residentNoRecord

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-vaccine-summary>
      <PanelHead
        title={`백신 접종률 36 · ${tally.year}년`}
        sub="어르신·직원 독감/코로나19/기타 — 기록에서 자동 계산"
        count={`어르신 ${tally.residentCount}명 · 직원 ${tally.staffCount}명`}
      />

      {/* 어르신 접종률 */}
      <div className="border-b border-ink-100">
        <GroupHead
          title="어르신 접종률"
          sub={`입소 어르신 ${tally.residentCount}명 · 3-7-1 예방접종 관리에서 입력`}
          onGo={() => go('nurse-vaccine')}
          goLabel="어르신 접종 입력"
        />
        <div className="grid gap-1.5 px-3 py-2 sm:grid-cols-3">
          {VAC_KEYS.map((k) => (
            <TallyTile key={k} k={k} t={tally.residents[k]} />
          ))}
        </div>
      </div>

      {/* 직원 접종률 */}
      <div className="border-b border-ink-100">
        <GroupHead
          title="직원 접종률"
          sub={`직원 ${tally.staffCount}명 · 5-5 내 건강·근골격계 자가 문진에서 입력`}
          onGo={() => go('staff-health')}
          goLabel="직원 접종 입력"
        />
        <div className="grid gap-1.5 px-3 py-2 sm:grid-cols-3">
          {VAC_KEYS.map((k) => (
            <TallyTile key={k} k={k} t={tally.staff[k]} />
          ))}
        </div>
      </div>

      {/* 미접종자 */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-ink-100 px-3 py-2 text-[12.5px]">
        <span className="rounded bg-danger-50 px-1.5 py-[2px] text-[11.5px] font-extrabold text-danger-700 ring-1 ring-danger-200">미접종</span>
        {missR.length ? (
          <span className="font-bold text-ink-800">
            어르신 {missR.map((x) => x.name).join(', ')}
          </span>
        ) : (
          <span className="text-ink-700">어르신 없음</span>
        )}
        <span className="text-ink-500">·</span>
        {missS.length ? (
          <span className="font-bold text-ink-800">직원 {missS.map((x) => x.name).join(', ')}</span>
        ) : (
          <span className="text-ink-700">직원 없음</span>
        )}
        {noRec.length ? (
          <span className="ml-1 rounded bg-ink-100 px-1.5 py-[2px] text-[11.5px] font-semibold text-ink-800">
            기록 없음 {noRec.length}명 — {noRec.map((x) => x.name).join(', ')}
          </span>
        ) : null}
        <span className="ml-auto text-[11.5px] text-ink-600">미접종 사유·증빙(영수증)은 입력 화면에서 남깁니다</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <ActBtn tone="edit" onClick={() => go('nurse-vaccine')}>
          3-7-1 예방접종 관리
        </ActBtn>
        <ActBtn tone="edit" onClick={() => go('staff-health')}>
          5-5 내 건강 문진
        </ActBtn>
        {ledger ? (
          <ActBtn tone="write" onClick={() => onWrite(ledger)} title="예방접종 대장(자체 서식)을 작성합니다">
            예방접종 대장
          </ActBtn>
        ) : null}
        <span className="ml-auto text-[11.5px] text-ink-700">
          접종률 = 접종 인원 ÷ 대상 인원 · 기타는 접종일이 적힌 어르신·직원을 셉니다
        </span>
      </div>
    </div>
  )
}

function GroupHead({ title, sub, onGo, goLabel }: { title: string; sub: string; onGo: () => void; goLabel: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 bg-ink-50/60 px-3 py-1.5">
      <span className="text-[13px] font-extrabold text-ink-800">{title}</span>
      <span className="hidden text-[11.5px] text-ink-700 sm:inline">{sub}</span>
      <button type="button" onClick={onGo} className="ml-auto text-[11.5px] font-bold text-brand-700 hover:underline">
        {goLabel} →
      </button>
    </div>
  )
}

function TallyTile({ k, t }: { k: VacKey; t: VacTally }) {
  const tone = t.pct >= 90 ? 'brand' : t.pct >= 60 ? 'warn' : 'danger'
  const bar = t.pct >= 90 ? 'bg-brand-500' : t.pct >= 60 ? 'bg-warn-500' : 'bg-danger-500'
  return (
    <div className="rounded-lg border border-ink-200 bg-white px-2.5 py-2" data-vac={k}>
      <div className="flex items-baseline gap-1">
        <span className="text-[12px] font-bold text-ink-700">{VAC_NAME[k]}</span>
        <span className={cn('num ml-auto text-[16px] font-extrabold', tone === 'brand' ? 'text-brand-700' : tone === 'warn' ? 'text-warn-700' : 'text-danger-600')}>
          {t.pct}%
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
        <div className={cn('h-full rounded-full', bar)} style={{ width: `${Math.min(100, t.pct)}%` }} />
      </div>
      <div className="mt-1 flex items-center gap-1 text-[11px] text-ink-700">
        <span className="num font-bold text-ink-700">
          {t.done}/{t.total}명
        </span>
        <span className="ml-auto">{VAC_SHORT[k]}</span>
      </div>
    </div>
  )
}
