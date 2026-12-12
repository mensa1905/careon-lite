import type { AppState } from './types'
import { addDays, fmtKo, nowTime, startOfWeek, todayISO, weekDates } from './date'
import { positionSheetGaps } from './positionCheck'

/* ────────────────────────────────────────────────────────────
 * 서식 교차점검 — 서로 다른 서식에 같은 날 같은 어르신으로 적힌 값이
 * 어긋나거나 한쪽만 비어 있는 경우를 찾아낸다(순수 함수, 화면 없음).
 *
 *  ① 욕창        : 3-1 간호기록지 <욕창 여부>      ↔ 12-8 욕창예방 관리 <단계·부위>
 *  ② 체위변경    : 3-1 <체위변경 관리>             ↔ 2-1 요양급여 <체위변경 (2시간마다)>
 *  ③ 체위변경 회차: 3-2 시각별 체위변경 체크        ↔ 2-1 <체위변경> 제공 표시
 *
 * 같은 사실을 다른 서식에 반대로 적으면 평가(기록의 일관성)에서 바로 문제가 되고,
 * 실제로도 "간호기록에는 체위변경을 했다는데 요양기록에는 제공 표시가 없다" 같은 일이 생긴다.
 * 그래서 규칙은 '모순(high)'과 '한쪽만 기록(low)'으로 나눠 알린다.
 * ──────────────────────────────────────────────────────────── */

export type CrossLevel = 'high' | 'low'

export type CrossKind =
  | 'pressure-stage' // 3-1 욕창 유 · 12-8 단계 미등록
  | 'pressure-conflict' // 12-8 단계 있음 · 3-1 욕창 무
  | 'position-conflict' // 제공 ↔ 해당 없음(또는 예전 ● 표시 ↔ 변경 확인)
  | 'position-missing' // 한쪽만 기록
  | 'pos32-conflict' // 12-8 체위변경 체크 ↔ 2-1 제공 표시 없음(예전 ●)
  | 'position-sheet' // 3-1 변경 확인 ↔ 2-6 체위변경기록 미작성·미달

export interface CrossIssue {
  /** 같은 불일치를 화면마다 같은 키로 알아보기 위한 id */
  id: string
  kind: CrossKind
  level: CrossLevel
  rid: string
  /** 수급자 표시 이름(어1 …) */
  name: string
  /** 어긋난 날짜(YYYY-MM-DD) */
  date: string
  /** 어긋난 항목 — '욕창' | '체위변경' */
  item: string
  /** 무엇이 어떻게 어긋났는지 한 문장 */
  detail: string
  /** 이 자리에서 어떻게 바로잡는지 */
  fix: string
  /** 고치러 갈 화면 */
  screen: string
  /** 함께 봐야 하는 다른 화면(있으면) */
  alt?: { screen: string; label: string }
}

export interface CrossRange {
  from: string
  to: string
}

/** 12-8 체위변경 시각(08~22시 2시간 간격) */
const POS_TIMES = ['08', '10', '12', '14', '16', '18', '20', '22']

/** '없음'과 빈 값은 '욕창 관리 기록 없음'으로 본다 */
export function stageEmpty(stage?: string) {
  const v = (stage ?? '').trim()
  return !v || v === '없음'
}

export function pressureStageText(stage?: string) {
  if (stageEmpty(stage)) return '없음'
  return (stage ?? '').trim()
}

/** 그 날짜가 속한 주(월~일)의 3-1 기록 */
export function nurseWeekOf(state: AppState, rid: string, date: string) {
  return state.nurseWeek?.[`${rid}|${startOfWeek(date)}`]
}

/** 그 날짜가 속한 주의 3-2 욕창 관리 상태 */
export function pressureOf(state: AppState, rid: string, date: string) {
  const week = nurseWeekOf(state, rid, date)
  const p = week?.pressure
  return {
    week,
    site: (p?.site ?? '').trim(),
    stage: (p?.stage ?? '').trim(),
    tool: (p?.tool ?? '').trim(),
    note: (p?.note ?? '').trim(),
    /** 실제 발생 단계가 적혀 있는가 */
    hasStage: !stageEmpty(p?.stage),
  }
}

/** 그 날짜의 12-8 체위변경 체크 횟수 */
export function posChecksOn(state: AppState, rid: string, date: string) {
  const week = nurseWeekOf(state, rid, date)
  if (!week) return 0
  return POS_TIMES.filter((t) => (week.cells?.[date]?.[`pos_${t}`] ?? '').trim()).length
}

/** 그 날짜의 2-1 요양급여 기록 */
function careDay(state: AppState, rid: string, date: string) {
  return state.care?.[`${rid}|${date}`]
}

function rangeWeeks(range: CrossRange): string[] {
  const out: string[] = []
  let ws = startOfWeek(range.from)
  const last = startOfWeek(range.to)
  while (ws <= last) {
    out.push(ws)
    ws = addDays(ws, 7)
  }
  return out
}

const dstr = (dates: string[]) => dates.map((d) => fmtKo(d).replace(/\(.\)$/, '')).join('·')

/**
 * 수급자 1명 · 기간 1구간의 불일치.
 * 3-1 주간 기록이 아예 없는 주는 '교차'할 값이 없으므로 건너뛴다(미작성은 다른 점검이 맡는다).
 */
export function crossCheckResident(state: AppState, rid: string, range: CrossRange): CrossIssue[] {
  const resident = state.residents.find((r) => r.id === rid)
  if (!resident) return []
  const name = resident.name || rid
  const out: CrossIssue[] = []

  for (const ws of rangeWeeks(range)) {
    const week = state.nurseWeek?.[`${rid}|${ws}`]
    if (!week) continue
    const days = weekDates(ws).filter((d) => d >= range.from && d <= range.to)
    if (!days.length) continue

    /* ── ① 욕창: 3-1 <욕창 여부> ↔ 3-2 <단계·부위> ── */
    const cellOf = (d: string, k: string) => (week.cells?.[d]?.[k] ?? '').trim()
    const yoo = days.filter((d) => cellOf(d, 'pressure') === '유')
    const mu = days.filter((d) => cellOf(d, 'pressure') === '무')
    const stage = (week.pressure?.stage ?? '').trim()
    const site = (week.pressure?.site ?? '').trim()
    const hasStage = !stageEmpty(stage)

    if (yoo.length && !hasStage) {
      const date = yoo[yoo.length - 1]
      out.push({
        id: `pressure-stage|${rid}|${ws}`,
        kind: 'pressure-stage',
        level: 'high',
        rid,
        name,
        date,
        item: '욕창',
        detail: `3-1 간호기록지에 욕창 '유'(${dstr(yoo)})로 적혀 있는데 12-8 욕창예방 관리에는 발생 부위·단계가 비어 있습니다.`,
        fix: '12-8 욕창예방 관리에서 부위와 단계를 등록하면 3-1·2-1에 최신 단계가 함께 표시됩니다.',
        screen: 'm-3-2',
        alt: { screen: 'nurse', label: '3-1 간호기록지에서 보기' },
      })
    }
    if (mu.length && !yoo.length && hasStage) {
      const date = mu[mu.length - 1]
      out.push({
        id: `pressure-conflict|${rid}|${ws}`,
        kind: 'pressure-conflict',
        level: 'high',
        rid,
        name,
        date,
        item: '욕창',
        detail: `12-8 욕창예방 관리 단계가 '${pressureStageText(stage)}'${site ? ` (${site})` : ''}인데 3-1 간호기록지 욕창 여부는 '무'(${dstr(mu)})로 적혀 있습니다.`,
        fix: '3-1 욕창 여부를 유로 고치거나, 12-8 단계를 실제 상태로 바로잡아 주세요.',
        screen: 'nurse',
        alt: { screen: 'm-3-2', label: '12-8 욕창예방 관리에서 보기' },
      })
    }

    /* ── ②·③ 체위변경: 날짜별 비교 ── */
    for (const date of days) {
      const c31 = cellOf(date, 'position')
      const day = careDay(state, rid, date)
      /* 2-1을 아예 쓰지 않은 날은 '누락' 점검 몫이라 여기서는 다루지 않는다 */
      if (!day) continue
      const c21 = (day.marks?.position ?? '').trim()
      const checks = posChecksOn(state, rid, date)

      if (c21 === '✓' && c31 === '해당 없음') {
        out.push({
          id: `position-conflict|${rid}|${date}`,
          kind: 'position-conflict',
          level: 'high',
          rid,
          name,
          date,
          item: '체위변경',
          detail: `2-1 요양급여에는 체위변경 '제공(✓)'으로 적혀 있는데 3-1 간호기록지는 '해당 없음'입니다.`,
          fix: '3-1 체위변경 관리를 변경 확인으로 고치거나, 2-1 체위변경 제공(✓) 표시를 지워 주세요.',
          screen: 'nurse',
          alt: { screen: 'care', label: '2-1에서 보기' },
        })
      } else if (c21 === '●' && c31 === '변경 확인') {
        out.push({
          id: `position-conflict|${rid}|${date}`,
          kind: 'position-conflict',
          level: 'high',
          rid,
          name,
          date,
          item: '체위변경',
          detail: `3-1 간호기록지는 체위변경 '변경 확인'인데 2-1 요양급여는 제공(✓) 표시가 없습니다(예전 기록의 ●).`,
          fix: '두 서식 중 실제와 다른 쪽을 바로잡아 주세요. 12-8 욕창예방 관리에 시각별 체크가 있으면 그 기록이 기준입니다.',
          screen: 'care',
          alt: { screen: 'nurse', label: '3-1에서 보기' },
        })
      } else if (c21 === '✓' && c31 === '') {
        out.push({
          id: `position-missing|${rid}|${date}`,
          kind: 'position-missing',
          level: 'low',
          rid,
          name,
          date,
          item: '체위변경',
          detail: `2-1 요양급여에는 체위변경을 제공한 것으로 적혀 있는데 3-1 간호기록지 그날 칸이 비어 있습니다.`,
          fix: '3-1 체위변경 관리 칸을 채워 두 서식을 맞춰 주세요(2-1 [간호기록 불러오기]로도 채울 수 있습니다).',
          screen: 'nurse',
        })
      } else if (c21 === '' && c31 === '변경 확인') {
        out.push({
          id: `position-missing|${rid}|${date}`,
          kind: 'position-missing',
          level: 'low',
          rid,
          name,
          date,
          item: '체위변경',
          detail: `3-1 간호기록지에는 체위변경 '변경 확인'인데 2-1 요양급여 체위변경 칸은 미기록입니다.`,
          fix: '2-1 체위변경 칸에 제공(✓)을 찍어 주세요.',
          screen: 'care',
        })
      }

      if (hasStage && c21 === '●' && checks >= 1) {
        out.push({
          id: `pos32-conflict|${rid}|${date}`,
          kind: 'pos32-conflict',
          level: 'high',
          rid,
          name,
          date,
          item: '체위변경',
          detail: `12-8 욕창예방 관리에 그날 체위변경 체크가 ${checks}회 있는데 2-1 요양급여는 제공(✓) 표시가 없습니다(예전 기록의 ●).`,
          fix: '2-1 체위변경에 제공(✓)을 찍거나, 12-8 욕창예방 관리의 체크가 잘못 찍혔으면 지워 주세요.',
          screen: 'care',
          alt: { screen: 'm-3-2', label: '12-8 욕창예방 관리에서 보기' },
        })
      }
    }
  }

  /* ── ④ 체위변경기록(2-6): 3-1이 '변경 확인'인데 2-6이 비어 있는 날 ── */
  positionSheetGaps(state, rid, range.from, range.to, todayISO(), nowTime()).forEach((g) => {
    out.push({
      id: `position-sheet|${rid}|${g.date}`,
      kind: 'position-sheet',
      level: g.level,
      rid,
      name,
      date: g.date,
      item: '체위변경',
      detail: g.detail,
      fix: '2-6 체위변경기록에서 그 시각의 체위(①~⑥)를 찍으면 이 알람이 그 자리에서 풀립니다.',
      screen: 'care-position',
      alt: { screen: 'nurse', label: '3-1에서 보기' },
    })
  })

  return out.sort((a, b) => (a.level === b.level ? b.date.localeCompare(a.date) : a.level === 'high' ? -1 : 1))
}

/** 여러 수급자 · 기간 */
export function crossCheck(state: AppState, rids: string[], range: CrossRange): CrossIssue[] {
  const out: CrossIssue[] = []
  rids.forEach((rid) => out.push(...crossCheckResident(state, rid, range)))
  /* 심각한 것 먼저, 같은 급이면 최근 날짜 먼저 */
  return out.sort((a, b) => (a.level === b.level ? b.date.localeCompare(a.date) : a.level === 'high' ? -1 : 1))
}

/** 지금 보고 있는 수급자 · 그 주(월~일) */
export function crossCheckWeek(state: AppState, rid: string, weekStart: string): CrossIssue[] {
  const days = weekDates(weekStart)
  return crossCheckResident(state, rid, { from: days[0], to: days[6] })
}

/** 첫 화면(일일현황판) — 전체 수급자 · 이번 주 / 오늘 */
export function crossCheckSummary(state: AppState, today: string) {
  const ws = startOfWeek(today)
  const days = weekDates(ws)
  const live = state.residents.filter((r) => r.status !== '퇴소').map((r) => r.id)
  const week = crossCheck(state, live, { from: days[0], to: days[6] })
  const todayIssues = week.filter((i) => i.date === today)
  return {
    weekStart: ws,
    week,
    today: todayIssues,
    high: week.filter((i) => i.level === 'high').length,
  }
}
