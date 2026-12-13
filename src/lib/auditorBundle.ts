import type { AppState, CareDay, EvalFile, NurseFile, Resident, Staff } from './types'
import { rolesTextOf } from './permissions'
import { NURSE_ROWS } from '../data/catalog'
import { addDays, fmtKo, todayISO, weekDates, startOfWeek } from './date'

/* ────────────────────────────────────────────────────────────
 * 평가자 전용 모드 — 표본 수급자 한 분의 '완성된 기록' 편철
 *
 *  평가위원이 보는 것은 관리 화면이 아니라 **이미 서명·결재가 끝난 기록지**다.
 *  그래서 이 파일은 화면에 그릴 것만 만든다.
 *    · 작성자 실명·직책·전자서명(5-1 등록 서명), 결재선(담당자·시설장·대표)
 *    · 킥·부족 배지·예상 점수·수정 단추는 만들지 않는다(만들 데이터 자체가 없다)
 *  · 값이 없는 기록은 아예 목록에 넣지 않는다 — 빈 종이를 넘기지 않게.
 * ──────────────────────────────────────────────────────────── */

export interface Signer {
  cell: '작성' | '시설장' | '대표'
  name?: string
  role?: string
  /** 전자서명 PNG/SVG data URL */
  sig?: string
  /** 서명 일시 'YYYY-MM-DD HH:mm' */
  at?: string
}

export type Block =
  | { kind: 'meta'; rows: [string, string][] }
  | { kind: 'table'; head: string[]; rows: string[][]; widths?: number[] }
  | { kind: 'text'; label?: string; text: string }
  | { kind: 'files'; label: string; files: { name: string; at?: string; size?: number }[] }
  | { kind: 'signs'; rows: { label: string; name: string; sig?: string; at?: string; by?: string }[] }

export interface BundleDoc {
  key: string
  /** 서식 번호 — '1-1-1' · '2-1' … (종이 머리에 찍는 문서 번호) */
  no: string
  title: string
  sub?: string
  date?: string
  /** 이 기록을 작성한 사람 */
  writerId?: string
  blocks: Block[]
  signs: Signer[]
  /** 원본 파일(PDF·스캔) — 단일 PDF 편철에서 그대로 이어 붙인다 */
  files?: (EvalFile | NurseFile)[]
}

export interface ResidentBundle {
  resident: Resident
  docs: BundleDoc[]
  /** 표지에 찍는 요약 */
  summary: [string, string][]
}

const clean = (v?: string) => (v ?? '').trim()
const d = (iso?: string) => (iso ? iso.replace(/-/g, '.') : '')
/** 'YYYY-MM-DDTHH:mm' · 'YYYY-MM-DD HH:mm' → 'YYYY.MM.DD HH:mm' */
export const prettyAt = (iso?: string) => {
  if (!iso) return ''
  const s = iso.replace('T', ' ')
  return s.length >= 16 ? `${s.slice(0, 10).replace(/-/g, '.')} ${s.slice(11, 16)}` : s.slice(0, 10).replace(/-/g, '.')
}

export function staffOf(state: AppState, id?: string): Staff | undefined {
  return state.staff.find((s) => s.id === id)
}

/** 직원 id 또는 이름 → { 이름, 직책, 서명 dataURL, 서명 등록일 } */
export function personOf(state: AppState, idOrName?: string) {
  const raw = clean(idOrName)
  if (!raw) return {}
  const s =
    state.staff.find((x) => x.id === raw) ??
    state.staff.find((x) => x.name === raw) ??
    state.staff.find((x) => raw.includes(x.name))
  if (!s) return { name: raw }
  const ev = state.signatures?.[`staff:${s.id}`]
  return { id: s.id, name: s.name, role: rolesTextOf(s), sig: ev?.dataUrl, at: ev?.signedAt }
}

/** 대표·시설장 — 결재선의 윗칸 */
function headOf(state: AppState, role: '대표' | '시설장'): Staff | undefined {
  return state.staff.find((s) => !s.locked && (s.roles ?? []).includes(role))
}

/** 그 문서·범위에 실제로 찍힌 서명(담당자/시설장 칸) */
function stamped(state: AppState, docKey: string, scope: string, cell: 'staff' | 'head') {
  const list = Object.values(state.docSigns ?? {}).filter(
    (s) => s.docKey === docKey && s.scope === scope && ((s.cell ?? 'staff') === cell),
  )
  return list.sort((a, b) => (a.signedAt ?? '').localeCompare(b.signedAt ?? ''))
}

/** 작성자 + 결재선 — 실제 찍힌 서명이 있으면 그것을, 없으면 5-1 등록 서명을 쓴다 */
function signsFor(state: AppState, writerId: string | undefined, docKey?: string, scope?: string): Signer[] {
  const out: Signer[] = []
  const w = personOf(state, writerId) as ReturnType<typeof personOf>
  const st = docKey && scope ? stamped(state, docKey, scope, 'staff') : []
  const useStaff = st.find((s) => !writerId || s.staffId === writerId) ?? st[0]
  out.push({
    cell: '작성',
    name: useStaff?.name ?? w.name,
    role: useStaff?.role ?? w.role,
    sig: useStaff?.dataUrl ?? w.sig,
    at: prettyAt(useStaff?.signedAt ?? w.at),
  })
  const head = docKey && scope ? stamped(state, docKey, scope, 'head')[0] : undefined
  const facility = headOf(state, '시설장')
  const rep = headOf(state, '대표')
  const facilitySig = facility ? state.signatures?.[`staff:${facility.id}`] : undefined
  const repSig = rep ? state.signatures?.[`staff:${rep.id}`] : undefined
  out.push({
    cell: '시설장',
    name: head && headOf(state, '시설장')?.id === head.staffId ? head.name : facility?.name,
    role: '시설장',
    sig: head ? head.dataUrl : facilitySig?.dataUrl,
    at: prettyAt(head?.signedAt ?? facilitySig?.signedAt),
  })
  out.push({
    cell: '대표',
    name: rep?.name,
    role: '대표(원장)',
    sig: repSig?.dataUrl,
    at: prettyAt(repSig?.signedAt),
  })
  return out
}

/* ───────── 1-1-1 입소 계약서 ───────── */
function contractDoc(state: AppState, r: Resident): BundleDoc | null {
  const c = state.contracts?.[r.id]
  if (!c) return null
  const rows: [string, string][] = [
    ['계약번호', clean(c.no)],
    ['계약일', d(c.date)],
    ['계약기간', `${d(c.from)} ~ ${d(c.to)}`],
    ['급여종류', clean(c.serviceType)],
    ['인정등급', clean(c.grade) || r.grade],
    ['일일 수가', clean(c.dailyFee) ? `${Number(c.dailyFee).toLocaleString('ko-KR')}원` : ''],
    ['월 급여일수', clean(c.daysPerMonth) ? `${c.daysPerMonth}일` : ''],
    ['본인부담률', clean(c.copayRate) ? `${c.copayRate}%` : ''],
  ]
  const fee: [string, string][] = [
    ['상급침실', [clean(c.roomType), c.roomFee ? `${Number(c.roomFee).toLocaleString('ko-KR')}원(${c.roomUnit ?? '월'})` : ''].filter(Boolean).join(' · ')],
    ['식사재료비', c.mealFee ? `${Number(c.mealFee).toLocaleString('ko-KR')}원(${c.mealUnit ?? '월'})` : ''],
    ['간식비', c.snackFee ? `${Number(c.snackFee).toLocaleString('ko-KR')}원(${c.snackUnit ?? '월'})` : ''],
    ['이·미용비', c.beautyFee ? `${Number(c.beautyFee).toLocaleString('ko-KR')}원` : ''],
    ['기타 비급여', [c.extraNote, c.otherExtraFee ? `${Number(c.otherExtraFee).toLocaleString('ko-KR')}원` : ''].filter(Boolean).join(' · ')],
    ['월 비급여 계', c.extraFee ? `${Number(c.extraFee).toLocaleString('ko-KR')}원` : ''],
  ].filter((x) => x[1]) as [string, string][]

  return {
    key: 'contract',
    no: '1-1-1',
    title: '장기요양급여 이용계약서',
    sub: '입소 계약',
    date: c.date,
    writerId: c.staffId,
    blocks: [
      { kind: 'meta', rows: rows.filter((x) => x[1]) },
      ...(fee.length ? [{ kind: 'table' as const, head: ['비급여 항목', '금액'], rows: fee.map(([a, b]) => [a, b]), widths: [0.42, 0.58] }] : []),
      ...(clean(c.scheduleDays) || clean(c.scheduleNote)
        ? [{ kind: 'text' as const, label: '급여제공일정', text: [clean(c.scheduleDays) && `주 ${c.scheduleDays}일`, clean(c.scheduleTimes), clean(c.scheduleNote)].filter(Boolean).join(' · ') }]
        : []),
      ...(clean(c.special) ? [{ kind: 'text' as const, label: '특약사항', text: c.special }] : []),
      ...(clean(c.payMethod) ? [{ kind: 'text' as const, label: '납부', text: [clean(c.payDay), clean(c.payMethod)].filter(Boolean).join(' · ') }] : []),
    ],
    signs: [
      { cell: '작성', name: r.name, role: '수급자', sig: state.signatures?.[`guardian:${r.id}:contract`]?.dataUrl, at: state.signatures?.[`guardian:${r.id}:contract`]?.signedAt },
      { cell: '시설장', name: personOf(state, c.staffId).name, role: '담당자', sig: personOf(state, c.staffId).sig, at: personOf(state, c.staffId).at },
      { cell: '대표', name: clean(c.repName) || headOf(state, '대표')?.name, role: '기관장', sig: state.signatures?.[`staff:${headOf(state, '대표')?.id}`]?.dataUrl, at: state.signatures?.[`staff:${headOf(state, '대표')?.id}`]?.signedAt },
    ],
  }
}

/* ───────── 1-1-2 인정서·표준이용계획 ───────── */
function certDoc(state: AppState, r: Resident): BundleDoc | null {
  const rec = state.certDocs?.[r.id]
  const plan = state.planDocs?.[r.id]
  if (!clean(r.certNo) && !rec && !plan) return null
  const meta: [string, string][] = [
    ['인정번호', clean(r.certNo)],
    ['인정등급', clean(r.grade)],
    ['인정기간', r.certFrom || r.certTo ? `${d(r.certFrom)} ~ ${d(r.certTo)}` : ''],
    ['급여종류', clean(rec?.serviceType)],
  ].filter((x) => x[1]) as [string, string][]
  const files = [rec, plan].filter(Boolean) as NurseFile[]
  return {
    key: 'cert',
    no: '1-1-2',
    title: '장기요양인정서 · 표준장기요양이용계획서',
    sub: '공단 발급',
    date: rec?.at ?? plan?.at,
    blocks: [
      ...(meta.length ? [{ kind: 'meta' as const, rows: meta }] : []),
      ...(clean(rec?.summary) ? [{ kind: 'text' as const, label: '표준이용계획 핵심 내용', text: rec!.summary! }] : []),
      ...(files.length
        ? [{ kind: 'files' as const, label: '첨부 원본', files: files.map((f) => ({ name: f.name, at: f.at, size: f.size })) }]
        : []),
    ],
    signs: signsFor(state, r.staffId),
    files,
  }
}

/* ───────── 1-1-4 욕구사정 ───────── */
function assessDoc(state: AppState, r: Resident): BundleDoc | null {
  const list = state.assessments?.[r.id] ?? []
  const a = [...list].sort((x, y) => (y.date ?? '').localeCompare(x.date ?? ''))[0]
  if (!a) return null
  const basisRows: string[][] = Object.entries(a.form?.basis ?? {})
    .filter(([, v]) => clean(v))
    .map(([k, v]) => [k, v])
  const summaryRows: string[][] = [
    ['낙상', String(Object.values(a.fall ?? {}).reduce((s, n) => s + (n || 0), 0))],
    ['욕창', String(Object.values(a.pressure ?? {}).reduce((s, n) => s + (n || 0), 0))],
    ['인지', String(Object.values(a.cognition ?? {}).reduce((s, n) => s + (n || 0), 0))],
  ]
  return {
    key: 'assess',
    no: '1-1-4',
    title: '종합적 욕구사정 기록지',
    sub: `사정 사유 · ${a.reason}`,
    date: a.date,
    writerId: a.author,
    blocks: [
      { kind: 'meta', rows: [['사정 연도', `${a.year}년`], ['사정일', d(a.date)], ['사유', a.reason]] },
      { kind: 'table', head: ['영역', '점수 합계'], rows: summaryRows, widths: [0.5, 0.5] },
      ...(basisRows.length ? [{ kind: 'table' as const, head: ['영역', '판단 근거'], rows: basisRows, widths: [0.28, 0.72] }] : []),
      ...(clean(a.summary) ? [{ kind: 'text' as const, label: '종합 의견', text: a.summary }] : []),
    ],
    signs: signsFor(state, a.author),
  }
}

/* ───────── 1-1-5 급여제공계획 ───────── */
function planDoc(state: AppState, r: Resident): BundleDoc | null {
  const p = state.plans?.[r.id]
  if (!p) return null
  const items = (p.items ?? []).filter((it) => clean(it.need) || clean(it.detail) || clean(it.content))
  return {
    key: 'plan',
    no: '1-1-5',
    title: '장기요양급여 제공계획서',
    sub: '개인별 급여제공계획',
    date: p.date,
    writerId: p.author,
    blocks: [
      {
        kind: 'meta',
        rows: [
          ['적용기간', `${d(p.from)} ~ ${d(p.to)}`],
          ['작성일', d(p.date)],
          ['신체기능', clean(p.posture)],
          ['변경 사유', clean(p.changeReason)],
        ].filter((x) => x[1]) as [string, string][],
      },
      ...(clean(p.goal) ? [{ kind: 'text' as const, label: '장기요양 목표', text: p.goal }] : []),
      ...(items.length
        ? [
            {
              kind: 'table' as const,
              head: ['필요영역', '급여항목', '세부 제공내용', '주기', '횟수', '시간'],
              rows: items.map((it) => [clean(it.area), clean(it.group || it.need), clean(it.detail || it.content), clean(it.cycle || it.freq), clean(it.count), it.minutes ? `${it.minutes}분` : '']),
              widths: [0.16, 0.2, 0.38, 0.1, 0.08, 0.08],
            },
          ]
        : []),
      ...(clean(p.opinion) ? [{ kind: 'text' as const, label: '종합 의견', text: p.opinion }] : []),
      ...(clean(p.agreeBy)
        ? [{ kind: 'text' as const, label: '보호자 확인', text: `${p.agreeBy}${p.agreeRel ? `(${p.agreeRel})` : ''} · ${d(p.agreeDate)}` }]
        : []),
      ...(clean(p.supervisor) ? [{ kind: 'text' as const, label: '총괄 확인자', text: p.supervisor }] : []),
    ],
    signs: signsFor(state, p.author, `plan-${r.id}-${p.from}`, `${r.id}|plan`),
  }
}

/* ───────── 2-1 요양급여 제공기록 (최근 1주) ───────── */
function careDoc(state: AppState, r: Resident): BundleDoc | null {
  const days: { date: string; day: CareDay }[] = []
  for (let i = 6; i >= 0; i--) {
    const date = addDays(todayISO(), -i)
    const day = state.care?.[`${r.id}|${date}`]
    if (!day) continue
    const n = Object.keys(day.marks ?? {}).length + Object.keys(day.texts ?? {}).length + Object.keys(day.notes ?? {}).length
    if (!n) continue
    days.push({ date, day })
  }
  if (!days.length) return null
  const rows = days.map(({ date, day }) => {
    const marks = Object.entries(day.marks ?? {})
      .filter(([, v]) => clean(v))
      .map(([k, v]) => `${k}${v === '✓' ? '✓' : ''}`)
    const notes = Object.values(day.notes ?? {}).filter((v) => clean(v))
    const sig = stamped(state, 'care', `${r.id}|${date}`, 'staff')[0]
    return [d(date), `${marks.length}항목`, notes.length ? notes.join(' / ').slice(0, 60) : marks.slice(0, 6).join(' · '), sig?.name ?? '']
  })
  return {
    key: 'care',
    no: '2-1',
    title: '요양급여 제공 기록지',
    sub: '최근 7일',
    date: days[days.length - 1].date,
    writerId: r.staffId,
    blocks: [
      { kind: 'meta', rows: [['수급자', r.name], ['기간', `${d(days[0].date)} ~ ${d(days[days.length - 1].date)}`], ['담당', personOf(state, r.staffId).name ?? '']].filter((x) => x[1]) as [string, string][] },
      { kind: 'table', head: ['날짜', '제공', '주요 기록', '서명'], rows, widths: [0.15, 0.13, 0.58, 0.14] },
    ],
    signs: signsFor(state, r.staffId, 'care', `${r.id}|${days[days.length - 1].date}`),
  }
}

/* ───────── 3-1 간호급여 제공기록 (최근 1주) ───────── */
function nurseDoc(state: AppState, r: Resident): BundleDoc | null {
  const ws = startOfWeek(todayISO())
  const keys = Object.keys(state.nurseWeek ?? {})
    .filter((k) => k.startsWith(`${r.id}|`))
    .sort()
  const key = keys.includes(`${r.id}|${ws}`) ? `${r.id}|${ws}` : keys[keys.length - 1]
  const week = key ? state.nurseWeek?.[key] : undefined
  if (!week) return null
  const dates = weekDates(key.split('|')[1] ?? ws)
  const rows: string[][] = []
  for (const date of dates) {
    const cells = week.cells?.[date] ?? {}
    const filled = NURSE_ROWS.filter((row) => clean(cells[row.key])).map((row) => `${row.label} ${cells[row.key]}`)
    if (!filled.length) continue
    const sig = stamped(state, 'nurse', `${r.id}|day|${date}`, 'staff')[0]
    rows.push([d(date), filled.slice(0, 5).join(' · '), sig?.name ?? ''])
  }
  if (!rows.length && !clean(week.special)) return null
  return {
    key: 'nurse',
    no: '3-1',
    title: '간호급여 제공 기록지',
    sub: '주간 기록',
    date: dates[dates.length - 1],
    writerId: week.author,
    blocks: [
      { kind: 'meta', rows: [['수급자', r.name], ['주간', `${d(dates[0])} ~ ${d(dates[dates.length - 1])}`]].filter((x) => x[1]) as [string, string][] },
      ...(rows.length ? [{ kind: 'table' as const, head: ['날짜', '건강관리 기록', '서명'], rows, widths: [0.14, 0.72, 0.14] }] : []),
      ...(clean(week.special) ? [{ kind: 'text' as const, label: '특이사항', text: week.special }] : []),
      ...(week.pressure && (clean(week.pressure.site) || clean(week.pressure.note))
        ? [{ kind: 'text' as const, label: '욕창·체위변경 관리', text: [clean(week.pressure.site), clean(week.pressure.stage), clean(week.pressure.tool), clean(week.pressure.note)].filter(Boolean).join(' · ') }]
        : []),
    ],
    signs: signsFor(state, week.author, 'nurse', `${r.id}|day|${dates[dates.length - 1]}`),
  }
}

/* ───────── 3-2 투약기록 ───────── */
function medDoc(state: AppState, r: Resident): BundleDoc | null {
  const plan = state.medPlans?.[r.id]
  const month = todayISO().slice(0, 7)
  const sheet = state.medMonths?.[`${r.id}|${month}`]
  const rows = (plan?.rows ?? []).filter((x) => clean(x.dept))
  if (!rows.length && !clean(plan?.memo) && !sheet) return null
  const groupLabel: Record<string, string> = { am: '아침', pm: '점심', ev: '저녁', bed: '취침', prn: '필요시' }
  const days = sheet ? Object.values(sheet.days ?? {}).filter((day) => Object.keys(day ?? {}).length) : []
  return {
    key: 'med',
    no: '3-2',
    title: '투약 기록지',
    sub: `${month.replace('-', '.')}월`,
    date: `${month}-01`,
    writerId: r.staffId,
    blocks: [
      ...(rows.length
        ? [
            {
              kind: 'table' as const,
              head: ['시간대', '처방과', '전/후', '시작일', '시작 개수'],
              rows: rows.slice(0, 24).map((x) => [
                groupLabel[x.group] ?? x.group,
                clean(x.dept),
                clean(x.timing),
                d(x.startDate),
                x.startCount ? `${x.startCount}개` : '',
              ]),
              widths: [0.18, 0.36, 0.14, 0.18, 0.14],
            },
          ]
        : []),
      ...(clean(plan?.memo) ? [{ kind: 'text' as const, label: '상세 투약정보', text: plan!.memo }] : []),
      { kind: 'meta', rows: [['투약일수', `${days.length}일`], ['비고', clean(sheet?.note)]].filter((x) => x[1]) as [string, string][] },
    ],
    signs: signsFor(state, r.staffId),
  }
}

/* ───────── 2-5 목욕 기록 ───────── */
function bathDoc(state: AppState, r: Resident): BundleDoc | null {
  const rows: string[][] = []
  for (let i = 27; i >= 0; i--) {
    const date = addDays(todayISO(), -i)
    const day = state.care?.[`${r.id}|${date}`]
    if (!day) continue
    const mark = clean(day.marks?.bath)
    const note = clean(day.texts?.bathNote)
    if (!mark && !note) continue
    const sig = stamped(state, 'care-bath', `${r.id}|${date}`, 'staff')[0]
    rows.push([d(date), mark === '✓' ? '제공' : mark === '●' ? '부분' : '—', note.slice(0, 40), sig?.name ?? ''])
  }
  if (!rows.length) return null
  return {
    key: 'bath',
    no: '2-5',
    title: '목욕 제공 기록',
    sub: `목욕 요일 · ${clean(r.bathDay) || '—'}`,
    date: todayISO(),
    writerId: r.staffId,
    blocks: [
      { kind: 'meta', rows: [['수급자', r.name], ['최근 4주', `${rows.length}회 기록`]] },
      { kind: 'table', head: ['날짜', '제공', '관찰', '서명'], rows, widths: [0.16, 0.12, 0.56, 0.16] },
    ],
    signs: signsFor(state, r.staffId, 'care-bath', `${r.id}|${rows[rows.length - 1]?.[0]?.replace(/\./g, '-')}`),
  }
}

/* ───────── 1-1-6 급여제공 결과평가 ───────── */
function resultDoc(state: AppState, r: Resident): BundleDoc | null {
  const res = state.results?.[r.id]
  if (!res) return null
  const rows = (res.rows ?? []).filter((x) => clean(x.plan) || clean(x.result))
  return {
    key: 'result',
    no: '1-1-6',
    title: '급여제공 결과평가서',
    sub: '반기 평가',
    date: res.date,
    writerId: res.author,
    blocks: [
      {
        kind: 'meta',
        rows: [
          ['평가 대상 기간', `${d(res.from)} ~ ${d(res.to)}`],
          ['계획 수립일', d(res.planDate)],
          ['평가일', d(res.date)],
          ['급여 반영', res.reflected ? `반영 (${d(res.reflectedDate)})` : ''],
        ].filter((x) => x[1]) as [string, string][],
      },
      ...(rows.length
        ? [{ kind: 'table' as const, head: ['영역', '계획', '평가 결과', '판정'], rows: rows.map((x) => [clean(x.area), clean(x.plan), clean(x.result), clean(x.verdict)]), widths: [0.16, 0.34, 0.34, 0.16] }]
        : []),
      ...(clean(res.opinion) ? [{ kind: 'text' as const, label: '총평', text: res.opinion }] : []),
      { kind: 'text', label: '확인 사항', text: [res.checks?.needReflected && `욕구 반영 ${res.checks.needReflected}`, res.checks?.stateChange && `상태 변화 ${res.checks.stateChange}`, res.checks?.rewrite && `계획 재작성 ${res.checks.rewrite}`].filter(Boolean).join(' · ') },
    ],
    signs: signsFor(state, res.author, `result-${r.id}-${res.date}`, `${r.id}|result`),
  }
}

/* ───────── 상담일지 (최근 3건) ───────── */
function counselDoc(state: AppState, r: Resident): BundleDoc | null {
  const list = (state.counsel ?? []).filter((c) => c.rid === r.id).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 3)
  if (!list.length) return null
  return {
    key: 'counsel',
    no: '',
    title: '상담 기록지',
    sub: '최근 3건',
    date: list[0].date,
    writerId: list[0].staffId,
    blocks: list.map((c) => ({
      kind: 'text' as const,
      label: `${d(c.date)} ${c.start ? `${c.start}` : ''} · ${clean(c.kind)} · ${clean(c.target) || r.name}`,
      text: [clean(c.content), clean(c.action) && `조치 · ${c.action}`].filter(Boolean).join('\n'),
    })),
    signs: signsFor(state, list[0].staffId),
  }
}

/** 한 분의 편철 — 순서는 종이 서류철과 같다 */
export function bundleOf(state: AppState, r: Resident): ResidentBundle {
  const docs = [
    contractDoc(state, r),
    certDoc(state, r),
    assessDoc(state, r),
    planDoc(state, r),
    careDoc(state, r),
    nurseDoc(state, r),
    medDoc(state, r),
    bathDoc(state, r),
    resultDoc(state, r),
    counselDoc(state, r),
  ].filter(Boolean) as BundleDoc[]

  const signed = docs.filter((x) => x.signs.some((s) => !!s.sig)).length
  const summary: [string, string][] = [
    ['수급자', `${r.name} (${r.gender === '남' ? '남' : '여'}, ${clean(r.birth) ? `${r.birth.slice(0, 4)}년생` : ''})`],
    ['인정등급', clean(r.grade)],
    ['인정번호', clean(r.certNo)],
    ['인정기간', r.certFrom || r.certTo ? `${d(r.certFrom)} ~ ${d(r.certTo)}` : ''],
    ['입소일', d(r.admitDate)],
    ['생활실', clean(r.room)],
    ['담당', personOf(state, r.staffId).name ?? ''],
    ['편철', `${docs.length}종 · 전자서명 ${signed}종`],
  ].filter((x) => x[1]) as [string, string][]

  return { resident: r, docs, summary }
}

/** 표본 3명의 편철을 한 번에 */
export function bundlesOf(state: AppState, ids: string[]): ResidentBundle[] {
  return ids
    .map((id) => state.residents.find((r) => r.id === id))
    .filter(Boolean)
    .map((r) => bundleOf(state, r as Resident))
}

export const bundleTitle = (b: ResidentBundle) => `${b.resident.name} 님 개인 편철`

/** 표지 문구용 오늘 */
export const bundleToday = () => fmtKo(todayISO())
