import { useEffect, useState } from 'react'
import { cn } from '../lib/cn'
import { Badge, Icon } from './ui'
import { fmtKo } from '../lib/date'
import {
  MSD_ACTIONS,
  MSD_BURDEN,
  MSD_DISEASES,
  MSD_FREQS,
  MSD_HOBBIES,
  MSD_HOUSEWORK,
  MSD_INJURY_PARTS,
  MSD_LASTWEEK,
  MSD_LEVEL_HINT,
  MSD_LEVELS,
  MSD_PARTS,
  MSD_PERIODS,
  MSD_SIDES,
  MSD_SIDES_PARTS,
  emptyPart,
  msdPainText,
  toggleIn,
  type MsdData,
  type MsdPart,
} from '../lib/msd'
import { SigImage } from './Signature'

/* ────────────────────────────────────────────────────────────
 * 근골격계 증상조사표 (공단서식 49) — 클릭식 체크박스 화면 + 인쇄 양식
 *  · 1쪽 인적·작업 기본 표와 문항 1~5, 2쪽 6개 부위 × 6개 질문 표를 원본 그대로.
 *  · 입력은 어디서나 네모 칸(□)을 눌러 찍는다 — 다시 누르면 풀린다.
 *  · 두 곳(5-5 내 건강 문진 · 평가 준비 공단서식 49)이 이 한 벌을 함께 쓴다.
 * ──────────────────────────────────────────────────────────── */

/** 좁은 화면(휴대폰)인가 — 표 대신 부위별 카드로 펼친다 */
function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 900)
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 900)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return narrow
}

/* ───────── 체크 네모 한 칸 ───────── */
function Box({
  on,
  label,
  onClick,
  disabled,
  title,
  ...rest
}: { on: boolean; label: string; onClick: () => void; disabled?: boolean; title?: string } & Record<string, unknown>) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      aria-label={label}
      title={title}
      {...rest}
      className={cn(
        'group flex items-start gap-1 rounded px-0.5 py-[1px] text-left transition',
        disabled ? 'opacity-40' : 'hover:bg-brand-50/60',
      )}
    >
      <span
        className={cn(
          'mt-[1px] grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[3px] border text-[12px] font-black leading-none',
          on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent',
        )}
      >
        ✓
      </span>
      <span className={cn('break-keep text-[12.5px] leading-[1.35]', on ? 'font-bold text-ink-900' : 'text-ink-700')}>{label}</span>
    </button>
  )
}

function Line({ v, w = 64, label }: { v?: string; w?: number; label?: string }) {
  return (
    <span className="inline-flex items-end gap-1">
      <span className="inline-block border-b border-ink-400 text-center font-bold text-ink-900" style={{ minWidth: w, minHeight: 15 }}>
        {v || '\u00a0'}
      </span>
      {label ? <span className="text-[12px] text-ink-800">{label}</span> : null}
    </span>
  )
}

export function MsdEditor({ value, onChange, header = true }: { value: MsdData; onChange: (v: MsdData) => void; header?: boolean }) {
  const narrow = useNarrow()
  const set = (patch: Partial<MsdData>) => onChange({ ...value, ...patch })
  const setPart = (key: string, patch: Partial<MsdPart>) => onChange({ ...value, parts: { ...value.parts, [key]: { ...(value.parts[key] ?? emptyPart()), ...patch } } })
  const part = (key: string) => value.parts[key] ?? emptyPart()
  const painText = msdPainText(value)

  return (
    <div className="space-y-3" data-msd>
      {/* ── 1쪽 머리: 작성일 ── */}
      <div className="flex flex-wrap items-end justify-center gap-2">
        <span className="text-[13px] font-bold text-ink-700">작성일</span>
        <input
          type="date"
          value={value.date}
          onChange={(e) => set({ date: e.target.value })}
          aria-label="작성일"
          data-msd-field="date"
          className="h-8 rounded-lg border border-ink-200 px-2 text-[13px]"
        />
        <span className="text-[12px] text-ink-600">{value.date ? fmtKo(value.date) : ''}</span>
      </div>

      {header ? (
        <>
          <div className="rounded-xl border border-ink-200 bg-white">
            <div className="flex items-center gap-1.5 border-b border-ink-100 bg-ink-50/70 px-3 py-1.5">
              <span className="text-[13px] font-extrabold text-ink-800">I. 아래 사항을 직접 기입해 주시기 바랍니다.</span>
              <Badge tone="gray">인적·작업 기본</Badge>
            </div>
            <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
              <Lab t="성명">
                <input value={value.name} onChange={(e) => set({ name: e.target.value })} placeholder="성명" data-msd-field="name" className="msd-in" />
              </Lab>
              <Lab t="연령 (만)">
                <span className="flex items-center gap-1">
                  <input value={value.age} onChange={(e) => set({ age: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })} placeholder="만" data-msd-field="age" className="msd-in w-[64px]" />
                  <span className="text-[12.5px] text-ink-800">세</span>
                </span>
              </Lab>
              <Lab t="성별">
                <div className="flex gap-1.5">
                  {['남', '여'].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => set({ sex: value.sex === v ? '' : v })}
                      aria-pressed={value.sex === v}
                      data-msd-field="sex"
                      data-msd-opt={v}
                      className={cn('h-7 min-w-[52px] rounded-lg border-2 text-[12.5px] font-bold', value.sex === v ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 text-ink-800')}
                    >
                      {value.sex === v ? '☑' : '☐'} {v}
                    </button>
                  ))}
                </div>
              </Lab>
              <Lab t="현 직장경력">
                <span className="flex items-center gap-1">
                  <input value={value.careerY} onChange={(e) => set({ careerY: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[52px]" aria-label="직장경력 년" />
                  <span className="text-[12px]">년</span>
                  <input value={value.careerM} onChange={(e) => set({ careerM: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[52px]" aria-label="직장경력 개월" />
                  <span className="text-[12px]">개월째 근무 중</span>
                </span>
              </Lab>
              <Lab t="작업부서">
                <span className="flex flex-wrap items-center gap-1">
                  <input value={value.dept} onChange={(e) => set({ dept: e.target.value })} placeholder="부" className="msd-in w-[80px]" aria-label="작업부서 부" />
                  <input value={value.deptLine} onChange={(e) => set({ deptLine: e.target.value })} placeholder="라인" className="msd-in w-[80px]" aria-label="작업부서 라인" />
                  <input value={value.deptJob} onChange={(e) => set({ deptJob: e.target.value })} placeholder="직업(수행직업)" className="msd-in min-w-[110px] flex-1" aria-label="직업" />
                </span>
              </Lab>
              <Lab t="결혼여부">
                <div className="flex gap-1.5">
                  {['기혼', '미혼'].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => set({ married: value.married === v ? '' : v })}
                      aria-pressed={value.married === v}
                      data-msd-field="married"
                      data-msd-opt={v}
                      className={cn('h-7 min-w-[60px] rounded-lg border-2 text-[12.5px] font-bold', value.married === v ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 text-ink-800')}
                    >
                      {value.married === v ? '☑' : '☐'} {v}
                    </button>
                  ))}
                </div>
              </Lab>
              <Lab t="현재하고 있는 작업" wide>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[12px] text-ink-700">직업 내용</span>
                  <input value={value.nowJob} onChange={(e) => set({ nowJob: e.target.value })} className="msd-in min-w-[150px] flex-1" aria-label="현재 작업 내용" />
                  <span className="text-[12px] text-ink-700">직업 기간</span>
                  <input value={value.nowY} onChange={(e) => set({ nowY: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[46px]" aria-label="현재 작업 년" />
                  <span className="text-[12px]">년</span>
                  <input value={value.nowM} onChange={(e) => set({ nowM: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[46px]" aria-label="현재 작업 개월" />
                  <span className="text-[12px]">개월째 하고 있음</span>
                </span>
              </Lab>
              <Lab t="1일 근무시간" wide>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <input value={value.workHour} onChange={(e) => set({ workHour: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[52px]" aria-label="1일 근무시간" />
                  <span className="text-[12px]">시간</span>
                  <span className="text-[12px] text-ink-700">근무 중 휴식시간(식사시간 제외)</span>
                  <input value={value.restMin} onChange={(e) => set({ restMin: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })} className="msd-in w-[52px]" aria-label="휴식시간 분" />
                  <span className="text-[12px]">분씩</span>
                  <input value={value.restTimes} onChange={(e) => set({ restTimes: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[46px]" aria-label="휴식 횟수" />
                  <span className="text-[12px]">회 휴식</span>
                </span>
              </Lab>
              <Lab t="현 작업 전에 했던 작업" wide>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[12px] text-ink-700">직업 내용</span>
                  <input value={value.prevJob} onChange={(e) => set({ prevJob: e.target.value })} className="msd-in min-w-[150px] flex-1" aria-label="이전 작업 내용" />
                  <span className="text-[12px] text-ink-700">직업 기간</span>
                  <input value={value.prevY} onChange={(e) => set({ prevY: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[46px]" aria-label="이전 작업 년" />
                  <span className="text-[12px]">년</span>
                  <input value={value.prevM} onChange={(e) => set({ prevM: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} className="msd-in w-[46px]" aria-label="이전 작업 개월" />
                  <span className="text-[12px]">개월 동안 했음</span>
                </span>
              </Lab>
            </div>
          </div>

          {/* ── 1쪽 문항 1~5 ── */}
          <Q no="1" title="규칙적인(한번에 30분 이상, 1주일에 적어도 2-3회 이상) 여가 및 취미활동을 하고 계시는 곳에 표시(√)하여 주십시오.">
            <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
              {MSD_HOBBIES.map((v) => (
                <Box
                  key={v}
                  on={value.hobby.includes(v)}
                  label={v}
                  onClick={() => set({ hobby: toggleIn(value.hobby, v, '해당사항 없음') })}
                />
              ))}
            </div>
            <Attr q="hobby" />
          </Q>

          <Q no="2" title="귀하의 하루 평균 가사노동시간(밥하기, 빨래하기, 청소하기, 2살 미만의 아이 돌보기 등)은 얼마나 됩니까?">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {MSD_HOUSEWORK.map((v) => (
                <Box key={v} on={value.housework === v} label={v} onClick={() => set({ housework: value.housework === v ? '' : v })} />
              ))}
            </div>
            <Attr q="housework" />
          </Q>

          <Q no="3" title="귀하는 의사로부터 다음과 같은 질병에 대해 진단을 받은 적이 있습니까? (해당 질병에 체크)">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {MSD_DISEASES.map((v) => (
                <Box key={v} on={value.disease.includes(v)} label={v} onClick={() => set({ disease: toggleIn(value.disease, v) })} />
              ))}
            </div>
            <Attr q="disease" />
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-dashed border-ink-200 pt-1.5">
              <Box
                on={value.diseaseNo}
                label="아니오"
                onClick={() => set({ diseaseNo: !value.diseaseNo, diseaseYes: false, diseaseState: value.diseaseNo ? value.diseaseState : '' })}
              />
              <Box on={value.diseaseYes} label="예" onClick={() => set({ diseaseYes: !value.diseaseYes, diseaseNo: false })} />
              <Attr q="diseaseY" />
              {value.diseaseYes ? (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-[12px] font-bold text-ink-800">('예'인 경우 현재상태는?</span>
                  {['완치', '치료나 관찰 중'].map((v) => (
                    <Box key={v} on={value.diseaseState === v} label={v} onClick={() => set({ diseaseState: value.diseaseState === v ? '' : v })} />
                  ))}
                  <Attr q="diseaseState" />
                  <span className="text-[12px] font-bold text-ink-800">)</span>
                </span>
              ) : null}
            </div>
          </Q>

          <Q no="4" title="과거에 운동 중 혹은 사고로(교통사고, 넘어짐, 추락 등) 인해 손/손가락/손목, 팔/팔꿈치, 어깨, 목, 허리, 다리/발 부위를 다친 적이 있습니까?">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Box on={value.injuryNo} label="아니오" onClick={() => set({ injuryNo: !value.injuryNo, injuryYes: false, injuryParts: value.injuryNo ? value.injuryParts : [] })} />
              <Box on={value.injuryYes} label="예" onClick={() => set({ injuryYes: !value.injuryYes, injuryNo: false })} />
              <Attr q="injury" />
              {value.injuryYes ? (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-[12px] font-bold text-ink-800">(예인 경우 상해 부위는?</span>
                  {MSD_INJURY_PARTS.map((v) => (
                    <Box key={v} on={value.injuryParts.includes(v)} label={v} onClick={() => set({ injuryParts: toggleIn(value.injuryParts, v) })} />
                  ))}
                  <Attr q="injuryParts" />
                  <span className="text-[12px] font-bold text-ink-800">)</span>
                </span>
              ) : null}
            </div>
          </Q>

          <Q no="5" title="현재 하고 계시는 일의 육체적 부담 정도는 어느 정도라고 생각합니까?">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {MSD_BURDEN.map((v) => (
                <Box key={v} on={value.burden === v} label={v} onClick={() => set({ burden: value.burden === v ? '' : v })} />
              ))}
            </div>
            <Attr q="burden" />
          </Q>
        </>
      ) : null}

      {/* ── 2쪽 II ── */}
      <div className="rounded-xl border border-ink-200 bg-white">
        <div className="border-b border-ink-100 bg-ink-50/70 px-3 py-2">
          <div className="text-[13px] font-extrabold leading-relaxed text-ink-800">
            II. 지난 1년 동안 손/손가락/손목, 팔/팔꿈치, 어깨, 허리, 다리/발 중 어느 한 부위에서라도 귀하의 작업과 관련하여 통증이나 불편함(통증, 쑤시는 느낌, 뻣뻣함, 화끈거리는 느낌, 무감각 혹은 찌릿찌릿함 등)을 느끼신 적이 있습니까?
          </div>
        </div>
        <div className="space-y-2 p-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Box
              on={value.anyPain === 'no'}
              data-msd-any="no"
              label="아니오 (수고하셨습니다. 설문을 다 마치셨습니다.)"
              onClick={() =>
                onChange({
                  ...value,
                  anyPain: value.anyPain === 'no' ? '' : 'no',
                  parts: Object.fromEntries(MSD_PARTS.map((p) => [p.key, { ...emptyPart(), checked: false }])),
                })
              }
            />
            <Attr q="anyPainNo" />
            <Box
              on={value.anyPain === 'yes'}
              data-msd-any="yes"
              label='예 ("예"라고 답하신 분은 아래 표의 통증부위에 체크(√)하고, 해당 통증부위의 세로줄로 내려가며 해당사항에 체크(√)해 주십시오)'
              onClick={() => set({ anyPain: value.anyPain === 'yes' ? '' : 'yes' })}
            />
            <Attr q="anyPainYes" />
          </div>

          {value.anyPain === 'yes' ? (
            <div className="animate-in">
              {painText ? (
                <div className="mb-2 rounded-lg border border-warn-200 bg-warn-50/60 px-2.5 py-1.5 text-[12.5px] font-semibold text-warn-800">
                  통증 부위 — {painText}
                </div>
              ) : (
                <div className="mb-2 rounded-lg bg-ink-50 px-2.5 py-1.5 text-[12.5px] text-ink-700">
                  아래 표에서 통증이 있는 부위의 첫 칸을 눌러 체크하세요 — 그 줄을 따라 6개 질문에 답합니다.
                </div>
              )}

              {narrow ? (
                <div className="space-y-2">
                  {MSD_PARTS.map((p) => (
                    <PartCard key={p.key} partKey={p.key} label={p.label} st={part(p.key)} onChange={(patch) => setPart(p.key, patch)} />
                  ))}
                </div>
              ) : (
                <PartTable part={part} setPart={setPart} />
              )}

              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-ink-50/70 px-2.5 py-1.5 text-[12.5px] text-ink-800">
                <Icon.check className="h-3.5 w-3.5 text-brand-600" />
                통증 부위 <b className="text-ink-900">{MSD_PARTS.filter((p) => part(p.key).checked).length}곳</b>
                {msdPainText(value) ? <span>· {msdPainText(value)}</span> : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** 자료 전달용 표시(자동 점검·검증 스크립트가 값의 자리를 읽는다) */
function Attr({ q }: { q: string }) {
  return <span data-msd-q={q} className="hidden" aria-hidden />
}

function Lab({ t, wide, children }: { t: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={cn('block rounded-lg border border-ink-100 bg-ink-50/40 px-2 py-1.5', wide && 'sm:col-span-2 xl:col-span-3')}>
      <span className="mb-1 block text-[11.5px] font-bold text-ink-700">{t}</span>
      {children}
    </label>
  )
}

function Q({ no, title, children }: { no: string; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-ink-200 bg-white px-3 py-2" data-msd-question={no}>
      <div className="mb-1.5 flex items-start gap-1.5">
        <span className="num mt-[1px] grid h-4 w-4 shrink-0 place-items-center rounded bg-ink-100 text-[11.5px] font-extrabold text-ink-700">{no}</span>
        <span className="break-keep text-[12.5px] font-semibold leading-relaxed text-ink-700">{title}</span>
      </div>
      {children}
    </div>
  )
}

/* ───────── 2쪽 — 부위별 카드(휴대폰) ───────── */
function PartCard({ partKey, label, st, onChange }: { partKey: string; label: string; st: MsdPart; onChange: (p: Partial<MsdPart>) => void }) {
  return (
    <div className={cn('rounded-xl border', st.checked ? 'border-warn-300 bg-warn-50/30' : 'border-ink-200 bg-white')} data-msd-part={partKey}>
      <button type="button" onClick={() => onChange({ checked: !st.checked })} className="flex w-full items-center gap-2 border-b border-ink-100 px-2.5 py-2 text-left" data-msd-part-toggle={partKey}>
        <span className={cn('grid h-[17px] w-[17px] place-items-center rounded-[3px] border text-[13px] font-black', st.checked ? 'border-warn-600 bg-warn-600 text-white' : 'border-ink-300 text-transparent')}>✓</span>
        <span className="text-[13px] font-extrabold text-ink-900">{label}</span>
        <span className="ml-auto text-[11.5px] font-semibold text-ink-600">{st.checked ? '통증 있음' : '눌러 체크'}</span>
      </button>
      <div className={cn('space-y-1.5 px-2.5 py-2', !st.checked && 'opacity-45')}>
        {MSD_SIDES_PARTS.includes(partKey) ? (
          <Row t="1. 통증의 구체적 부위">
            {MSD_SIDES.map((v) => (
              <Box key={v} on={st.side.includes(v)} label={v} onClick={() => onChange({ checked: true, side: toggleIn(st.side, v) })} {...attr(partKey, 'side', v)} />
            ))}
          </Row>
        ) : (
          <Row t="1. 통증의 구체적 부위">
            <span className="text-[12px] text-ink-600">좌우를 나누지 않습니다</span>
          </Row>
        )}
        <Row t="2. 지속 기간">
          {MSD_PERIODS.map((v) => (
            <Box key={v} on={st.period === v} label={v} onClick={() => onChange({ checked: true, period: st.period === v ? '' : v })} {...attr(partKey, 'period', v)} />
          ))}
        </Row>
        <Row t="3. 아픈 정도">
          {MSD_LEVELS.map((v) => (
            <Box key={v} on={st.level === v} label={v} onClick={() => onChange({ checked: true, level: st.level === v ? '' : v })} title={MSD_LEVEL_HINT.find((h) => h.label === v)?.text} {...attr(partKey, 'level', v)} />
          ))}
        </Row>
        <Row t="4. 지난 1년 빈도">
          {MSD_FREQS.map((v) => (
            <Box key={v} on={st.freq === v} label={v} onClick={() => onChange({ checked: true, freq: st.freq === v ? '' : v })} {...attr(partKey, 'freq', v)} />
          ))}
        </Row>
        <Row t="5. 지난 1주일 증상">
          {MSD_LASTWEEK.map((v) => (
            <Box key={v} on={st.lastWeek === v} label={v} onClick={() => onChange({ checked: true, lastWeek: st.lastWeek === v ? '' : v })} {...attr(partKey, 'lastWeek', v)} />
          ))}
        </Row>
        <Row t="6. 통증으로 인한 일">
          {MSD_ACTIONS.map((v) => (
            <Box
              key={v}
              on={st.action.includes(v)}
              label={v}
              onClick={() => onChange({ checked: true, action: toggleIn(st.action, v, '해당사항 없음') })}
              {...attr(partKey, 'action', v)}
            />
          ))}
          {st.action.includes('기타') || st.etc ? (
            <input value={st.etc} onChange={(e) => onChange({ etc: e.target.value })} placeholder="기타 내용" className="msd-in min-w-[120px]" aria-label={`${label} 기타`} />
          ) : null}
        </Row>
      </div>
    </div>
  )
}

function Row({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-0.5 text-[11.5px] font-bold text-ink-700">{t}</div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5">{children}</div>
    </div>
  )
}

const attr = (partKey: string, field: string, opt: string) => ({ 'data-msd-part': partKey, 'data-msd-field': field, 'data-msd-opt': opt }) as Record<string, string>

/* ───────── 2쪽 — 6개 부위 × 6개 질문 표(PC) ───────── */
function PartTable({ part, setPart }: { part: (k: string) => MsdPart; setPart: (k: string, p: Partial<MsdPart>) => void }) {
  const cell = 'border border-ink-200 align-top px-1 py-1'
  return (
    <div className="overflow-x-auto rounded-lg border border-ink-200">
      <table className="w-full min-w-[860px] border-collapse text-[12px]">
        <colgroup>
          <col style={{ width: 158 }} />
          {MSD_PARTS.map((p) => (
            <col key={p.key} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-ink-100">
            <th className="border border-ink-300 px-1 py-1 text-[12px] font-extrabold text-ink-800">통증 부위</th>
            {MSD_PARTS.map((p) => (
              <th key={p.key} className="border border-ink-300 px-1 py-1">
                <button
                  type="button"
                  onClick={() => setPart(p.key, { checked: !part(p.key).checked })}
                  aria-pressed={part(p.key).checked}
                  data-msd-part-toggle={p.key}
                  className={cn(
                    'flex w-full items-center justify-center gap-1 rounded px-1 py-[1px] text-[12.5px] font-extrabold transition',
                    part(p.key).checked ? 'bg-warn-100 text-warn-900' : 'text-ink-700 hover:bg-white',
                  )}
                >
                  <span className={cn('grid h-[14px] w-[14px] place-items-center rounded-[3px] border text-[11px] font-black', part(p.key).checked ? 'border-warn-600 bg-warn-600 text-white' : 'border-ink-400 text-transparent')}>✓</span>
                  {p.label}( )
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {/* 1. 구체적 부위 */}
          <tr>
            <th className="border border-ink-300 bg-ink-50 px-1.5 py-1 text-left text-[11.5px] font-bold leading-snug text-ink-700">
              1. 통증의 구체적 부위?
            </th>
            {MSD_PARTS.map((p) => (
              <td key={p.key} className={cn(cell, !part(p.key).checked && 'opacity-45')}>
                {MSD_SIDES_PARTS.includes(p.key) ? (
                  <div className="space-y-0.5">
                    {MSD_SIDES.map((v) => (
                      <Box
                        key={v}
                        on={part(p.key).side.includes(v)}
                        label={v}
                        onClick={() => setPart(p.key, { checked: true, side: toggleIn(part(p.key).side, v) })}
                        {...attr(p.key, 'side', v)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="h-8 w-full bg-[linear-gradient(to_top_right,transparent_49.4%,#9ca3af_49.4%,#9ca3af_50.6%,transparent_50.6%)]" />
                )}
              </td>
            ))}
          </tr>

          {/* 2. 지속 기간 */}
          <tr>
            <th className="border border-ink-300 bg-ink-50 px-1.5 py-1 text-left text-[11.5px] font-bold leading-snug text-ink-700">
              2. 한번 아프기 시작하면 통증 기간은 <u>얼마 동안</u> 지속됩니까?
            </th>
            {MSD_PARTS.map((p) => (
              <td key={p.key} className={cn(cell, !part(p.key).checked && 'opacity-45')}>
                <div className="space-y-0.5">
                  {MSD_PERIODS.map((v) => (
                    <Box key={v} on={part(p.key).period === v} label={v} onClick={() => setPart(p.key, { checked: true, period: part(p.key).period === v ? '' : v })} {...attr(p.key, 'period', v)} />
                  ))}
                </div>
              </td>
            ))}
          </tr>

          {/* 3. 아픈 정도 */}
          <tr>
            <th className="border border-ink-300 bg-ink-50 px-1.5 py-1 text-left text-[11.5px] font-bold leading-snug text-ink-700">
              3. 그때의 아픈 정도는 <u>어느 정도</u> 입니까? (보기 참조)
            </th>
            {MSD_PARTS.map((p) => (
              <td key={p.key} className={cn(cell, !part(p.key).checked && 'opacity-45')}>
                <div className="space-y-0.5">
                  {MSD_LEVELS.map((v) => (
                    <Box key={v} on={part(p.key).level === v} label={v} onClick={() => setPart(p.key, { checked: true, level: part(p.key).level === v ? '' : v })} {...attr(p.key, 'level', v)} />
                  ))}
                </div>
              </td>
            ))}
          </tr>

          {/* 보기 */}
          <tr>
            <td className="border border-ink-300 bg-ink-50 px-1.5 py-1 text-center align-middle text-[11.5px] font-bold text-ink-700">&lt;보기&gt;</td>
            <td colSpan={MSD_PARTS.length} className="border border-ink-300 px-1.5 py-1">
              <div className="grid gap-x-3 gap-y-0.5 sm:grid-cols-2">
                {MSD_LEVEL_HINT.map((h) => (
                  <div key={h.label} className="text-[11px] leading-snug text-ink-700">
                    <b className="text-ink-900">{h.label}</b> : {h.text}
                  </div>
                ))}
              </div>
            </td>
          </tr>

          {/* 4. 빈도 */}
          <tr>
            <th className="border border-ink-300 bg-ink-50 px-1.5 py-1 text-left text-[11.5px] font-bold leading-snug text-ink-700">
              4. 지난 1년 <u>동안 이러한 증상을 얼마나 자주</u> 경험하셨습니까?
            </th>
            {MSD_PARTS.map((p) => (
              <td key={p.key} className={cn(cell, !part(p.key).checked && 'opacity-45')}>
                <div className="space-y-0.5">
                  {MSD_FREQS.map((v) => (
                    <Box key={v} on={part(p.key).freq === v} label={v} onClick={() => setPart(p.key, { checked: true, freq: part(p.key).freq === v ? '' : v })} {...attr(p.key, 'freq', v)} />
                  ))}
                </div>
              </td>
            ))}
          </tr>

          {/* 5. 지난 1주일 */}
          <tr>
            <th className="border border-ink-300 bg-ink-50 px-1.5 py-1 text-left text-[11.5px] font-bold leading-snug text-ink-700">
              5. <u>지난 1주일 동안에도</u> 이러한 증상이 있었습니까?
            </th>
            {MSD_PARTS.map((p) => (
              <td key={p.key} className={cn(cell, !part(p.key).checked && 'opacity-45')}>
                <div className="space-y-0.5">
                  {MSD_LASTWEEK.map((v) => (
                    <Box key={v} on={part(p.key).lastWeek === v} label={v} onClick={() => setPart(p.key, { checked: true, lastWeek: part(p.key).lastWeek === v ? '' : v })} {...attr(p.key, 'lastWeek', v)} />
                  ))}
                </div>
              </td>
            ))}
          </tr>

          {/* 6. 통증으로 인한 일 */}
          <tr>
            <th className="border border-ink-300 bg-ink-50 px-1.5 py-1 text-left text-[11.5px] font-bold leading-snug text-ink-700">
              6. 지난 1년 동안 이러한 통증으로 인해 어떤 일이 있었습니까?
            </th>
            {MSD_PARTS.map((p) => (
              <td key={p.key} className={cn(cell, !part(p.key).checked && 'opacity-45')}>
                <div className="space-y-0.5">
                  {MSD_ACTIONS.map((v) => (
                    <Box
                      key={v}
                      on={part(p.key).action.includes(v)}
                      label={v}
                      onClick={() => setPart(p.key, { checked: true, action: toggleIn(part(p.key).action, v, '해당사항 없음') })}
                      {...attr(p.key, 'action', v)}
                    />
                  ))}
                  <input
                    value={part(p.key).etc}
                    onChange={(e) => setPart(p.key, { etc: e.target.value })}
                    placeholder="기타 ( )"
                    aria-label={`${MSD_PARTS.find((x) => x.key === p.key)?.label ?? p.key} 기타`}
                    className="mt-0.5 w-full rounded border border-ink-200 px-1 py-[1px] text-[11.5px]"
                  />
                </div>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/* ────────────────────────────────────────────────────────────
 * 인쇄 양식 — 원본 PDF 2쪽을 그대로 (A4 두 장)
 *  · 평가 준비 공단서식 49 미리보기·발급과 5-5 인쇄가 같은 종이를 쓴다.
 * ──────────────────────────────────────────────────────────── */
function PBox({ on, children }: { on: boolean; children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-start gap-[3px] whitespace-nowrap align-top">
      <span className="mt-[1.5px] inline-block h-[7.5px] w-[7.5px] shrink-0 border border-black text-center text-[6.5px] leading-[7px]">{on ? '√' : ''}</span>
      <span className="leading-[1.25]">{children}</span>
    </span>
  )
}

export function MsdPaper({ value, orgName, signerName, signUrl, approverLine }: { value: MsdData; orgName?: string; signerName?: string; signUrl?: string; approverLine?: string }) {
  const v = value
  const cell = 'border border-neutral-500 px-[3px] py-[2px] align-top'
  const th = 'border border-neutral-500 bg-neutral-50 px-1 py-[2px] text-center font-bold align-middle'
  const painParts = MSD_PARTS.filter((p) => v.parts[p.key]?.checked)
  return (
    <div className="space-y-4">
      {/* ───────── 1쪽 ───────── */}
      <div className="print-page bg-white px-4 py-3 text-[11px] leading-[1.4] text-black" style={{ width: 794 }} data-msd-page="1">
        <div className="text-right text-[8.5px] text-neutral-600">공단서식 49 · 근골격계질환 예방을 위한 증상조사표{orgName ? ` · ${orgName}` : ''}</div>
        <h1 className="mt-1 text-center text-[22px] font-extrabold tracking-[2px]">근골격계 증상 조사표</h1>
        <div className="mt-3 flex items-end justify-between">
          <b className="text-[13px]">I. 아래 사항을 직접 기입해 주시기 바랍니다.</b>
          <span className="text-[12px]">
            작성일 : <span className="inline-block border-b border-black px-1 text-center" style={{ minWidth: 44 }}>{v.date ? v.date.slice(0, 4) : ''}</span>년{' '}
            <span className="inline-block border-b border-black px-1 text-center" style={{ minWidth: 26 }}>{v.date ? String(Number(v.date.slice(5, 7))) : ''}</span>월{' '}
            <span className="inline-block border-b border-black px-1 text-center" style={{ minWidth: 26 }}>{v.date ? String(Number(v.date.slice(8, 10))) : ''}</span>일
          </span>
        </div>

        <table className="mt-1.5 w-full border-collapse text-[11px]">
          <colgroup>
            <col style={{ width: 92 }} />
            <col />
            <col style={{ width: 92 }} />
            <col style={{ width: 190 }} />
          </colgroup>
          <tbody>
            <tr>
              <td className={th}>성 명</td>
              <td className={cell}>{v.name}</td>
              <td className={th}>연 령</td>
              <td className={cell}>만 {v.age}세</td>
            </tr>
            <tr>
              <td className={th}>성 별</td>
              <td className={cell}>
                <span className="inline-flex gap-5">
                  <PBox on={v.sex === '남'}>남</PBox>
                  <PBox on={v.sex === '여'}>여</PBox>
                </span>
              </td>
              <td className={th}>현 직장경력</td>
              <td className={cell}>
                {v.careerY}년 {v.careerM}개월째 근무 중
              </td>
            </tr>
            <tr>
              <td className={th}>작업부서</td>
              <td className={cell} colSpan={1}>
                {v.dept || v.deptLine ? (
                  <>
                    {v.dept}부 {v.deptLine}라인
                    <br />
                  </>
                ) : null}
                {v.deptJob ? `${v.deptJob} 직업(수행직업)` : ''}
              </td>
              <td className={th}>결혼여부</td>
              <td className={cell}>
                <span className="inline-flex gap-5">
                  <PBox on={v.married === '기혼'}>기혼</PBox>
                  <PBox on={v.married === '미혼'}>미혼</PBox>
                </span>
              </td>
            </tr>
            <tr>
              <td className={th}>
                현재하고 있는
                <br />
                작업(구체적으로)
              </td>
              <td className={cell} colSpan={3}>
                <div className="grid grid-cols-[74px_1fr] gap-x-2 gap-y-[2px]">
                  <span className="font-bold text-neutral-600">직 업 내 용</span>
                  <span>: {v.nowJob}</span>
                  <span className="font-bold text-neutral-600">직 업 기 간</span>
                  <span>
                    : {v.nowY}년 {v.nowM}개월째 하고 있음
                  </span>
                </div>
              </td>
            </tr>
            <tr>
              <td className={th}>1일 근무시간</td>
              <td className={cell} colSpan={3}>
                <span className="mr-6">{v.workHour}시간</span>
                근무 중 휴식시간(식사시간 제외) {v.restMin}분씩 {v.restTimes}회 휴식
              </td>
            </tr>
            <tr>
              <td className={th}>
                현작업을 하기
                <br />
                전에 했던 작업
              </td>
              <td className={cell} colSpan={3}>
                <div className="grid grid-cols-[74px_1fr] gap-x-2 gap-y-[2px]">
                  <span className="font-bold text-neutral-600">직 업 내 용</span>
                  <span>: {v.prevJob}</span>
                  <span className="font-bold text-neutral-600">직 업 기 간</span>
                  <span>
                    : {v.prevY}년 {v.prevM}개월 동안 했음
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="mt-4 space-y-2.5">
          <div>
            <p className="break-keep">
              1. 규칙적인(한번에 30분 이상, 1주일에 적어도 2-3회 이상) 여가 및 취미활동을 하고 계시는 곳에 표시(√)하여 주십시오.
            </p>
            <div className="mt-1 grid grid-cols-3 gap-y-[3px]">
              {MSD_HOBBIES.map((h) => (
                <PBox key={h} on={v.hobby.includes(h)}>
                  {h}
                </PBox>
              ))}
            </div>
          </div>
          <div>
            <p className="break-keep">2. 귀하의 하루 평균 가사노동시간(밥하기, 빨래하기, 청소하기, 2살 미만의 아이 돌보기 등)은 얼마나 됩니까 ?</p>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-[3px]">
              {MSD_HOUSEWORK.map((h) => (
                <PBox key={h} on={v.housework === h}>
                  {h}
                </PBox>
              ))}
            </div>
          </div>
          <div>
            <p className="break-keep">3. 귀하는 의사로부터 다음과 같은 질병에 대해 진단을 받은 적이 있습니까 ?(해당 질병에 체크)</p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-[3px]">
              <span>(보기 :</span>
              {MSD_DISEASES.map((h) => (
                <PBox key={h} on={v.disease.includes(h)}>
                  {h}
                </PBox>
              ))}
              <span>)</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-[3px]">
              <PBox on={v.diseaseNo}>아니오</PBox>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-[3px]">
                <PBox on={v.diseaseYes}>예</PBox>
                {v.diseaseYes ? (
                  <span className="inline-flex flex-wrap items-center gap-x-2">
                    <span>('예'인 경우 현재상태는 ?</span>
                    <PBox on={v.diseaseState === '완치'}>완치</PBox>
                    <PBox on={v.diseaseState === '치료나 관찰 중'}>치료나 관찰 중</PBox>
                    <span>)</span>
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <div>
            <p className="break-keep">
              4. 과거에 운동 중 혹은 사고로(교통사고, 넘어짐, 추락 등) 인해 손/손가락/손목, 팔/팔꿈치, 어깨, 목, 허리, 다리/발 부위를 다친 적이 있습니까 ?
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-[3px]">
              <PBox on={v.injuryNo}>아니오</PBox>
              <PBox on={v.injuryYes}>예</PBox>
            </div>
            {v.injuryYes ? (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-[3px]">
                <span>(예인 경우 상해 부위는 ?</span>
                {MSD_INJURY_PARTS.map((h) => (
                  <PBox key={h} on={v.injuryParts.includes(h)}>
                    {h}
                  </PBox>
                ))}
                <span>)</span>
              </div>
            ) : null}
          </div>
          <div>
            <p className="break-keep">5. 현재 하고 계시는 일의 육체적 부담 정도는 어느 정도라고 생각합니까 ?</p>
            <div className="mt-1 flex flex-wrap gap-x-6 gap-y-[3px]">
              {MSD_BURDEN.map((h) => (
                <PBox key={h} on={v.burden === h}>
                  {h}
                </PBox>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-3 text-right text-[8.5px] text-neutral-500">1 / 2</div>
      </div>

      {/* ───────── 2쪽 ───────── */}
      <div className="print-page bg-white px-3 py-3 text-[11px] leading-[1.4] text-black" style={{ width: 794 }} data-msd-page="2">
        <div className="flex items-start justify-between text-[8.5px] text-neutral-600">
          <span>공단서식 49 · 근골격계 증상조사표{orgName ? ` · ${orgName}` : ''}</span>
          <span>{signerName ? `작성자 ${signerName}` : ''}</span>
        </div>
        <div className="mt-1 text-[13px] font-extrabold leading-relaxed">
          II. 지난 1년 동안 손/손가락/손목, 팔/팔꿈치, 어깨, 허리, 다리/발 중 어느 한 부위에서라도 귀하의 작업과 관련하여 통증이나 불편함(통증, 쑤시는 느낌, 뻣뻣함, 화끈거리는 느낌, 무감각 혹은 찌릿찌릿함 등)을 느끼신 적이 있습니까?
        </div>
        <div className="mt-3 space-y-1 pl-3">
          <div>
            <PBox on={v.anyPain === 'no'}>아니오(수고하셨습니다. 설문을 다 마치셨습니다.)</PBox>
          </div>
          <div className="break-keep">
            <PBox on={v.anyPain === 'yes'}>
              예("예"라고 답하신 분은 아래 표의 <b>통증부위</b>에 체크(√)하고, 해당 통증부위의 <b>세로줄</b>로 내려가며 해당사항에 체크(√)해 주십시오)
            </PBox>
          </div>
        </div>

        <table className="mt-3 w-full table-fixed border-collapse text-[7.6px] leading-[1.2]">
          <colgroup>
            <col style={{ width: 82 }} />
            {MSD_PARTS.map((p) => (
              <col key={p.key} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-0.5 py-1 text-[7.8px] font-bold">통증 부위</th>
              {MSD_PARTS.map((p) => (
                <th key={p.key} className="border border-neutral-500 bg-neutral-100 px-0.5 py-1 text-[7.8px] font-bold">
                  {p.label}({v.parts[p.key]?.checked ? '√' : ' '})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={cn(cell, 'bg-neutral-50 text-[8px] font-bold leading-snug')}>1. 통증의 구체적 부위?</td>
              {MSD_PARTS.map((p) => (
                <td key={p.key} className={cell}>
                  {MSD_SIDES_PARTS.includes(p.key) ? (
                    <div className="space-y-[1px]">
                      {MSD_SIDES.map((s) => (
                        <div key={s}>
                          <PBox on={v.parts[p.key].side.includes(s)}>{s}</PBox>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="h-7 w-full bg-[linear-gradient(to_top_right,transparent_49.3%,#9ca3af_49.3%,#9ca3af_50.7%,transparent_50.7%)]" />
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <td className={cn(cell, 'bg-neutral-50 text-[8px] font-bold leading-snug')}>2. 한번 아프기 시작하면 통증 기간은 얼마 동안 지속됩니까?</td>
              {MSD_PARTS.map((p) => (
                <td key={p.key} className={cell}>
                  <div className="space-y-[1px]">
                    {MSD_PERIODS.map((s) => (
                      <div key={s}>
                        <PBox on={v.parts[p.key].period === s}>{s}</PBox>
                      </div>
                    ))}
                  </div>
                </td>
              ))}
            </tr>
            <tr>
              <td className={cn(cell, 'bg-neutral-50 text-[8px] font-bold leading-snug')}>3. 그때의 아픈 정도는 어느 정도 입니까? (보기 참조)</td>
              {MSD_PARTS.map((p) => (
                <td key={p.key} className={cell}>
                  <div className="space-y-[1px]">
                    {MSD_LEVELS.map((s) => (
                      <div key={s}>
                        <PBox on={v.parts[p.key].level === s}>{s}</PBox>
                      </div>
                    ))}
                  </div>
                </td>
              ))}
            </tr>
            <tr>
              <td className={cn(cell, 'bg-neutral-50 px-1 text-center text-[8px] font-bold')}>&lt;보기&gt;</td>
              <td colSpan={MSD_PARTS.length} className={cell}>
                <div className="grid grid-cols-2 gap-x-3">
                  {MSD_LEVEL_HINT.map((h) => (
                    <div key={h.label}>
                      <b>{h.label} :</b> {h.text}
                    </div>
                  ))}
                </div>
              </td>
            </tr>
            <tr>
              <td className={cn(cell, 'bg-neutral-50 text-[8px] font-bold leading-snug')}>4. 지난 1년 동안 이러한 증상을 얼마나 자주 경험하셨습니까?</td>
              {MSD_PARTS.map((p) => (
                <td key={p.key} className={cell}>
                  <div className="space-y-[1px]">
                    {MSD_FREQS.map((s) => (
                      <div key={s}>
                        <PBox on={v.parts[p.key].freq === s}>{s}</PBox>
                      </div>
                    ))}
                  </div>
                </td>
              ))}
            </tr>
            <tr>
              <td className={cn(cell, 'bg-neutral-50 text-[8px] font-bold leading-snug')}>5. 지난 1주일 동안에도 이러한 증상이 있었습니까?</td>
              {MSD_PARTS.map((p) => (
                <td key={p.key} className={cell}>
                  <div className="space-y-[1px]">
                    {MSD_LASTWEEK.map((s) => (
                      <div key={s}>
                        <PBox on={v.parts[p.key].lastWeek === s}>{s}</PBox>
                      </div>
                    ))}
                  </div>
                </td>
              ))}
            </tr>
            <tr>
              <td className={cn(cell, 'bg-neutral-50 text-[8px] font-bold leading-snug')}>6. 지난 1년 동안 이러한 통증으로 인해 어떤 일이 있었습니까?</td>
              {MSD_PARTS.map((p) => (
                <td key={p.key} className={cell}>
                  <div className="space-y-[1px]">
                    {MSD_ACTIONS.map((s) => (
                      <div key={s}>
                        <PBox on={v.parts[p.key].action.includes(s)}>{s}</PBox>
                      </div>
                    ))}
                    <div className="pt-[1px]">기타 ({v.parts[p.key].etc})</div>
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        <div className="mt-3 flex items-end justify-between border-t border-neutral-400 pt-2 text-[10.5px]">
          <span>
            통증 부위 {painParts.length ? painParts.map((p) => p.label).join(', ') : '없음'} · {fmtKo(v.date)}
            {approverLine ? ` · ${approverLine}` : ''}
          </span>
          <span className="text-right">
            작성자 {signerName || v.name || ''} (서명)
            <span className="ml-2 inline-block align-middle">
              <SigImage dataUrl={signUrl} height={32} label="서명" />
            </span>
          </span>
        </div>
        <div className="mt-1 text-right text-[8.5px] text-neutral-500">2 / 2</div>
      </div>
    </div>
  )
}
