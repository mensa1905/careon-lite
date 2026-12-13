import { useStore } from '../lib/store'
import { Icon } from '../components/ui'
import { cn } from '../lib/cn'
import type { ManualItem } from '../data/evalManual'
import { subsSorted } from '../data/evalManual'
import { rubricOf, type RubricRule } from '../data/evalRubric'
import type { ItemScore } from '../lib/evalScore'

/* ────────────────────────────────────────────────────────────
 * 「만점 컷라인」 카드 — 2025년 매뉴얼의 채점 구조를 지표 안에서 그대로 보여 준다
 *   ① 기준별 배점(①3점 ②1점 …)과 부분점수·표본·구간 규칙
 *   ② 지표적용기간 · 전산연계·표본·산식 특례 배지
 *   ③ 지금 이 지표가 몇 점인지 (킥이 막으면 0점이라고 그 이유까지)
 *  · 매뉴얼 원문 문구를 줄이되 수치(0.75/85%/100·90·80%)는 숨기지 않는다.
 * ──────────────────────────────────────────────────────────── */

const RULE_LABEL: Record<RubricRule, string> = {
  fixed: '',
  ratio1: '부분점수 Ⅰ',
  ratio2: '부분점수 Ⅱ',
  sample: '표본',
  grade: '구간 점수',
  none: '공단 산정',
}

const SPECIAL_STYLE: Record<string, string> = {
  '전산연계': 'bg-sky-50 text-sky-800 ring-sky-200',
  '표본': 'bg-violet-50 text-violet-800 ring-violet-200',
  '산식': 'bg-amber-50 text-amber-800 ring-amber-200',
  '해당없음 환산': 'bg-slate-50 text-slate-800 ring-slate-200',
  '유선조사': 'bg-teal-50 text-teal-800 ring-teal-200',
}

const STATE_DOT: Record<string, string> = {
  '확인': 'bg-emerald-500',
  '해당 없음': 'bg-slate-400',
  '미확인': 'bg-ink-200',
}

export function EvalCutline({ manual, score, dirty }: { manual: ManualItem; score?: ItemScore; dirty?: boolean }) {
  const { setFlash } = useStore()
  const r = rubricOf(manual.no)
  if (!r) return null
  const pct = score && r.score > 0 ? Math.round((score.earned / r.score) * 100) : 0
  const done = score?.lines.filter((l) => l.state !== '미확인').length ?? 0
  const lost = r.score - (score?.earned ?? 0)

  return (
    <div className="overflow-hidden rounded-xl border-2 border-indigo-200 bg-white shadow-card" data-cutline={manual.no}>
      <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1 border-b-2 border-indigo-200 bg-indigo-50 px-3 py-2 pl-4">
        <span className="absolute inset-y-0 left-0 w-1.5 bg-indigo-500" aria-hidden="true" />
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white shadow-sm">
          <Icon.sparkle className="h-3.5 w-3.5" />
        </span>
        <span className="text-[14px] font-extrabold tracking-tight text-indigo-950">만점 컷라인</span>
        <span className="num rounded-full bg-indigo-600 px-2 py-[2px] text-[12.5px] font-extrabold text-white shadow-sm ring-2 ring-indigo-200">
          {r.score}점
        </span>
        <span className="rounded bg-white px-1.5 py-[2px] text-[11.5px] font-bold text-indigo-800 ring-1 ring-indigo-200" title="지표적용기간 — 매뉴얼 원문">
          적용 {r.applyFrom}
        </span>
        {r.special ? (
          <span className={cn('rounded px-1.5 py-[2px] text-[11px] font-extrabold ring-1', SPECIAL_STYLE[r.special] ?? 'bg-ink-50 text-ink-800 ring-ink-200')} title="서류 없이도 인정되는 특례">
            {r.special}
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-1.5">
          <span className="text-[11.5px] font-semibold text-indigo-900/80">지금</span>
          <span className={cn('num rounded px-1.5 py-[1px] text-[13px] font-extrabold', score?.blocked ? 'bg-danger-50 text-danger-700 ring-1 ring-danger-200' : 'bg-white text-indigo-900 ring-1 ring-indigo-200')}>
            {score ? score.earned : 0}
          </span>
          <span className="num text-[12px] font-bold text-indigo-900/70">/ {r.score}점</span>
          {dirty ? (
            <span className="rounded bg-warn-100 px-1.5 py-[1px] text-[10.5px] font-extrabold text-warn-800 ring-1 ring-warn-200" title="필수 확인사항에서 누른 것은 [저장]을 눌러야 판정·점수에 반영됩니다">
              저장 후 반영
            </span>
          ) : null}
        </div>
      </div>

      <div className="divide-y divide-ink-100">
        {r.lines.map((l) => {
          const line = score?.lines.find((x) => x.m === l.m)
          return (
            <div key={l.m} className="flex items-start gap-2 px-3 py-1.5" data-rubric-line={l.m}>
              <span className={cn('mt-[6px] h-2 w-2 shrink-0 rounded-full', STATE_DOT[line?.state ?? '미확인'])} />
              <span className="num mt-[1px] w-8 shrink-0 text-[12.5px] font-extrabold text-indigo-800">{l.m}</span>
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[12.5px] font-semibold leading-relaxed text-ink-900">{l.t}</span>
                {l.note ? <span className="mt-[1px] block break-keep text-[11px] leading-snug text-ink-600">{l.note}</span> : null}
              </span>
              {RULE_LABEL[l.rule] ? (
                <span className="mt-[2px] shrink-0 rounded bg-indigo-50 px-1 py-[1px] text-[10.5px] font-bold text-indigo-700 ring-1 ring-indigo-100">
                  {RULE_LABEL[l.rule]}
                </span>
              ) : null}
              <span className="num mt-[1px] w-[42px] shrink-0 text-right text-[12.5px] font-extrabold text-ink-900">{l.point}점</span>
              <span className={cn('mt-[1px] w-[34px] shrink-0 text-right text-[11px] font-bold', line?.state === '확인' ? 'text-emerald-700' : line?.state === '해당 없음' ? 'text-slate-600' : 'text-ink-500')}>
                {line?.state === '확인' ? '확인' : line?.state === '해당 없음' ? '해당없음' : '미확인'}
              </span>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-indigo-100 bg-indigo-50/40 px-3 py-1.5 text-[11.5px]">
        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-white ring-1 ring-indigo-200">
          <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        </span>
        <span className="font-bold text-indigo-900">
          기준 {done}/{r.lines.length} 확인 · 잃은 점수 <b className="num">{Math.round(lost * 10) / 10}점</b>
        </span>
        {score?.blocked ? (
          <span className="rounded bg-danger-600 px-1.5 py-[1px] text-[11px] font-extrabold text-white">
            감점 방지 킥이 막고 있어 아직 0점
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => setFlash('채점 기준은 2025년 평가매뉴얼 원문입니다 — 인포그래픽 카드에서 같은 내용을 그림으로 볼 수 있습니다.')}
          className="ml-auto text-[11px] font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:decoration-indigo-500"
        >
          매뉴얼 원문 기준
        </button>
      </div>
    </div>
  )
}

/* 신설 지표(2025년 새로 생긴 9개) — 기관에 원본 서식이 없어 첫해에 빠지기 쉽다 */
export const NEW_ITEMS = [7, 19, 25, 26, 29, 32, 35, 36, 38] as const

export function EvalFirstYear({ manual, state }: { manual: ManualItem; state: ReturnType<typeof useStore>['state'] }) {
  if (!(NEW_ITEMS as readonly number[]).includes(manual.no)) return null
  const docs = (state.evalFormDocs ?? []).filter((d) => d.itemNo === manual.no)
  const first = [...docs].sort((a, b) => a.at.localeCompare(b.at))[0]
  const last = [...docs].sort((a, b) => b.at.localeCompare(a.at))[0]
  const forms = manual.forms.length
  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-teal-200 bg-teal-50/50" data-firstyear={manual.no}>
      <div className="flex flex-wrap items-center gap-2 border-b border-teal-200 px-3 py-1.5">
        <span className="grid h-5 w-5 place-items-center rounded-md bg-teal-600 text-white">
          <Icon.plus className="h-3 w-3" />
        </span>
        <span className="text-[13px] font-extrabold text-teal-950">신설 지표 — 첫해 체크리스트</span>
        <span className="text-[11.5px] font-semibold text-teal-800/80">2025년에 새로 생겨 기관에 원본 서식이 없습니다</span>
        <span className="ml-auto num rounded bg-white px-1.5 py-[1px] text-[11px] font-bold text-teal-800 ring-1 ring-teal-200">
          서식 {docs.length}건 기록
        </span>
      </div>
      <div className="grid gap-1 px-3 py-2 text-[11.5px] text-ink-800 sm:grid-cols-3">
        <div>
          <b className="block text-teal-900">① 서식 신설</b>
          {forms ? `공단서식 ${manual.forms.join('·')} — 앱 서식 ${docs.length ? '있음' : '아직 없음'}` : '자체 서식 — 앱 기록으로 남깁니다'}
        </div>
        <div>
          <b className="block text-teal-900">② 첫 기록일</b>
          {first ? `${first.at.slice(0, 10).replace(/-/g, '.')} · ${first.title}` : '아직 기록 없음 — 올해 안에 첫 기록을 남기세요'}
        </div>
        <div>
          <b className="block text-teal-900">③ 주기 도래</b>
          {manual.period} · {last ? `최근 ${last.at.slice(0, 10).replace(/-/g, '.')}` : '기록을 남기면 다음 기한을 계산합니다'}
        </div>
      </div>
    </div>
  )
}

/** 매뉴얼 기호 순으로 정렬한 하위 점검 — 패널·서식 확인 사항이 같은 순서를 쓴다 */
export const subsInOrder = (manual: ManualItem) => subsSorted(manual)
