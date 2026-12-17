import type { AppState } from './types'
import { addDays, startOfWeek, weekDates } from './date'

/* ────────────────────────────────────────────────────────────
 * 2-6 월별 체위변경기록 · 간호기록지 「체위변경 관리: 변경 확인」 연동
 *
 *  ① 3-1 간호기록지에서 그날 「체위변경 관리 = 변경 확인」이 찍히면
 *     그 수급자는 그날부터 2-6 체위변경기록 작성 대상자가 된다.
 *  ② 대상자는 2시간 간격(08·10·12·14·16·18·20·22시)으로 체위를 바꾸고
 *     그때마다 2-6에 체위(①~⑥)를 남겨야 한다.
 *  ③ 지금 시각까지 돌아온 회차 중 2-6에 빠진 칸이 있으면 즉시 알람
 *     (일일 현황판 「오늘의 누락·미작성」 · 서식 교차점검 · 2-6 상단 배너).
 *  ④ 2-6에 그 회차를 기록하면 알람이 그 자리에서 사라진다.
 * ──────────────────────────────────────────────────────────── */

/** 2시간 간격 체위변경 회차 — 12-8 욕창예방 관리·평가 서류과 같은 시각 */
export const POS_HOURS = ['08', '10', '12', '14', '16', '18', '20', '22']

/* 자세 범례 — 2026-12-17 실물 지침서(『체위변경 매뉴얼』 ③④측위)에 맞춰
 *  ③ = 왼쪽 측위 · ④ = 오른쪽 측위 · ⑤ = (반)좌위로 바로잡았다.
 *  (12-10에는 ③우측위·④좌측위로 적혀 있었으나 첨부 지침표가 ③(왼쪽)·④(오른쪽)이다.) */
export const POS_CODES: { code: string; label: string; short: string }[] = [
  { code: '1', label: '앙와위', short: '①' },
  { code: '2', label: '복위', short: '②' },
  { code: '3', label: '좌측위', short: '③' },
  { code: '4', label: '우측위', short: '④' },
  { code: '5', label: '(반)좌위', short: '⑤' },
  { code: '6', label: '기타', short: '⑥' },
]

export const posShort = (code?: string) => POS_CODES.find((p) => p.code === (code ?? ''))?.short ?? ''
export const posLabel = (code?: string) => POS_CODES.find((p) => p.code === (code ?? ''))?.label ?? ''

/** 지금 시각('HH:MM')까지 돌아온 회차 */
export function dueHours(nowHM: string, hours: string[] = POS_HOURS): string[] {
  return hours.filter((h) => `${h}:00` <= nowHM)
}

/** 그 수급자가 「변경 확인」을 받은 첫날 — 없으면 null */
export function positionSince(state: AppState, rid: string): { since: string; source: string } | null {
  const days: { date: string; source: string }[] = []
  Object.entries(state.nurseWeek ?? {}).forEach(([key, week]) => {
    if (!key.startsWith(`${rid}|`)) return
    Object.entries(week.cells ?? {}).forEach(([date, row]) => {
      if ((row?.position ?? '').trim() === '변경 확인') days.push({ date, source: '간호기록지' })
    })
  })
  Object.entries(state.care ?? {}).forEach(([key, day]) => {
    if (!key.startsWith(`${rid}|`)) return
    if ((day.marks?.position ?? '').trim() === '✓') days.push({ date: key.split('|')[1], source: '2-1 요양급여' })
  })
  if (!days.length) {
    /* 간호기록지에 아직 「변경 확인」이 없어도, 2-6에 **체위변경 지침**을 등록해 둔 어르신은
     * 그 지침을 받은 날부터 체위변경 대상자다(지침이 곧 '이 시간엔 이 자세로 바꾼다'는 처방). */
    const guide = state.positionGuides?.[rid]
    if (guide && Object.keys(guide.slots ?? {}).length) {
      const from = (guide.updatedAt ?? '').slice(0, 10)
      return { since: from, source: '체위변경 지침' }
    }
    return null
  }
  days.sort((a, b) => a.date.localeCompare(b.date))
  return { since: days[0].date, source: days[0].source }
}

/** 그날 2-6에 기록된 회차 수 */
export function recordedCount(state: AppState, rid: string, date: string, hours: string[] = POS_HOURS): number {
  const sheet = state.carePosition?.[`${rid}|${date}`] ?? {}
  return hours.filter((h) => (sheet[`h${h}`] ?? '').trim()).length
}

export interface PositionTarget {
  rid: string
  name: string
  /** 변경 확인을 받은 첫날 */
  since: string
  source: string
  /** 오늘 지금까지 돌아온 회차 */
  due: string[]
  /** 그중 기록한 회차 */
  done: string[]
  /** 그중 빠진 회차 */
  missing: string[]
  /** 0=오늘 대상 아님 · 1=미작성 · 2=일부 미달 · 3=완료 */
  level: 0 | 1 | 2 | 3
}

/** 수급자 1명의 오늘 체위변경기록 상태 */
export function positionStatus(state: AppState, rid: string, today: string, nowHM: string): PositionTarget | null {
  const base = positionSince(state, rid)
  if (!base) return null
  const r = state.residents.find((x) => x.id === rid)
  if (!r || r.status === '퇴소') return null
  /* 대상이 된 날 이전이면 아직 작성 대상이 아니다 */
  if (today < base.since) {
    return { rid, name: r.name, since: base.since, source: base.source, due: [], done: [], missing: [], level: 0 }
  }
  const due = dueHours(nowHM)
  const recorded = due.filter((h) => (state.carePosition?.[`${rid}|${today}`]?.[`h${h}`] ?? '').trim())
  const missing = due.filter((h) => !recorded.includes(h))
  const level: PositionTarget['level'] = missing.length === 0 ? 3 : recorded.length === 0 ? 1 : 2
  return { rid, name: r.name, since: base.since, source: base.source, due, done: recorded, missing, level }
}

/** 오늘 알람이 필요한 대상자 — 미작성·미달만 */
export function positionAlerts(state: AppState, today: string, nowHM: string): PositionTarget[] {
  return (state.residents ?? [])
    .filter((r) => r.status !== '퇴소')
    .map((r) => positionStatus(state, r.id, today, nowHM))
    .filter((x): x is PositionTarget => !!x && (x.level === 1 || x.level === 2))
}

/** 화면에 그대로 쓰는 한 줄 안내 */
export function positionAlertText(t: PositionTarget): string {
  const label = t.level === 1 ? '미작성' : `미달 ${t.missing.length}회`
  const what = t.source === '체위변경 지침' ? '체위변경 지침' : '간호기록지 「체위변경 관리: 변경 확인」'
  return `${what} 대상 — ${t.since || '지침 등록일'}부터 체위변경기록 작성 필요 (현재 오늘 ${label} · ${t.done.length}/${t.due.length}회)`
}

/* ── 서식 교차점검에 넘길 누락 ──
 * 3-1에 「변경 확인」이 찍힌 날인데 2-6 기록이 없으면 그 자체가 서식 간 불일치다.
 * (오늘은 아직 남은 회차가 있을 수 있으므로 '일부 미달'은 오늘 화면 배너가 맡고,
 *  교차점검은 날짜가 지난 미작성과 오늘 전혀 없는 경우를 잡는다.) */
export function positionSheetGaps(
  state: AppState,
  rid: string,
  from: string,
  to: string,
  today: string,
  nowHM: string,
): { date: string; level: 'high' | 'low'; detail: string; missing: number }[] {
  const out: { date: string; level: 'high' | 'low'; detail: string; missing: number }[] = []
  const base = positionSince(state, rid)
  if (!base) return out
  let ws = startOfWeek(from)
  const last = startOfWeek(to)
  while (ws <= last) {
    const week = state.nurseWeek?.[`${rid}|${ws}`]
    if (week) {
      weekDates(ws)
        .filter((d) => d >= from && d <= to && d >= base.since && d <= today)
        .forEach((d) => {
          if ((week.cells?.[d]?.position ?? '').trim() !== '변경 확인') return
          const n = recordedCount(state, rid, d)
          if (d === today) {
            const due = dueHours(nowHM).length
            /* 아직 첫 회차(08:00) 전이면 '빈 기록'이 아니라 '아직 차례가 오지 않음'이다 —
             * 이때 알람을 띄우면 새벽·이른 아침에 모든 와상 어르신에게 거짓 모순이 생긴다. */
            if (due === 0) return
            if (n === 0) {
              out.push({ date: d, level: 'high', missing: due, detail: `3-1 간호기록지가 체위변경 '변경 확인'인데 2-6 체위변경기록이 오늘 아직 비어 있습니다(지금까지 ${due}회 중 0회).` })
            }
            return
          }
          if (n === 0) {
            out.push({ date: d, level: 'high', missing: POS_HOURS.length, detail: `3-1 간호기록지가 체위변경 '변경 확인'인데 2-6 체위변경기록이 그날 비어 있습니다(2시간 간격 ${POS_HOURS.length}회 기준).` })
          } else if (n < POS_HOURS.length) {
            out.push({ date: d, level: 'low', missing: POS_HOURS.length - n, detail: `2-6 체위변경기록이 그날 ${n}/${POS_HOURS.length}회만 적혀 있습니다(2시간 간격 기준 ${POS_HOURS.length - n}회 부족).` })
          }
        })
    }
    ws = addDays(ws, 7)
  }
  return out
}

/** 지난 7일 미작성·미달 일수 — 2-6 화면 요약용 */
export function positionRecent(state: AppState, rid: string, today: string): { date: string; n: number }[] {
  const out: { date: string; n: number }[] = []
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, -i)
    out.push({ date: d, n: recordedCount(state, rid, d) })
  }
  return out
}
