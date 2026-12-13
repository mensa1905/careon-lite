import type { AppState } from './types'
import { activeOrgOf } from './orgs'

/* ────────────────────────────────────────────────────────────
 * 평가자 전용 모드 (Auditor Mode)
 *
 *  평가위원이 오는 동안 화면을 '완성된 기록'만 보이는 읽기 전용으로 바꾼다.
 *
 *  · 관리·보강 흔적(킥·부족/주의 배지·예상 점수·[작성]/[수정]·일괄 보강)이
 *    화면에서 모두 사라진다 — 이 파일은 그 모드의 세션만 다룬다.
 *  · 세션은 브라우저 저장소(localStorage)의 별도 키에 두고, 주소를 #auditor/<id>로
 *    고정한다. 메뉴·뒤로가기·주소 입력으로 관리자 화면에 나가지 못한다.
 *  · 종료(잠금 해제)는 대표(원장)·시설장 비밀번호로만 한다.
 *  · 인증 세션(state.session)과 분리되어 있어 새로고침해도 이 화면이 그대로 남는다.
 * ──────────────────────────────────────────────────────────── */

const KEY = 'careon-auditor-v1'
export const AUDITOR_EVENT = 'careon-auditor'

export interface AuditorSession {
  /** 세션 번호 — #auditor/<id> */
  id: string
  orgId: string
  orgName: string
  /** 시작한 사람(대표·시설장) */
  startedBy: string
  startedAt: string
  /** 열람 마감 — 'YYYY-MM-DD HH:mm' (그날 18:00), 지나면 저절로 닫힌다 */
  until: string
  /** 표본으로 고른 수급자 id (공생 기준 3명) */
  sample: string[]
  /** 표본 기준 — 현원 10명 미만이면 3명 */
  basis: string
  /** 관리자 화면으로 나가려면 비밀번호가 필요한가 */
  locked: boolean
}

const emit = () => {
  try {
    window.dispatchEvent(new Event(AUDITOR_EVENT))
  } catch {
    /* window 없는 환경은 없다 */
  }
}

const stamp = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(
    d.getHours(),
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** 그날 18:00 — 이미 지났으면 다음 날 18:00 */
export function auditorEndOfDay(now = new Date()): Date {
  const end = new Date(now)
  end.setHours(18, 0, 0, 0)
  if (now.getTime() >= end.getTime()) end.setDate(end.getDate() + 1)
  return end
}

/** 표본 기준 문구 — 현원(입소중) 10명 미만은 3명을 본다(2025 매뉴얼 공생 기준) */
export function sampleBasisText(state: AppState): string {
  const living = state.residents.filter((r) => r.status !== '퇴소').length
  return living < 10 ? `현원 ${living}명 — 표본 3명` : `현원 ${living}명 — 표본 3명(공생 기준)`
}

/** 표본 자동 선택 — 입소중인 분을 입소일 순으로 3명(부족하면 있는 만큼) */
export function defaultSample(state: AppState): string[] {
  return state.residents
    .filter((r) => r.status !== '퇴소')
    .slice()
    .sort((a, b) => (a.admitDate || '').localeCompare(b.admitDate || ''))
    .slice(0, 3)
    .map((r) => r.id)
}

export function readAuditor(now = new Date()): AuditorSession | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as AuditorSession
    if (!s?.id || !s?.until) return null
    if (new Date(s.until.replace(' ', 'T')).getTime() <= now.getTime()) {
      localStorage.removeItem(KEY)
      return null
    }
    return s
  } catch {
    return null
  }
}

/** 만료된 세션까지 포함해 읽는다 — 만료 안내용 */
export function readAuditorRaw(): AuditorSession | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as AuditorSession
    return s?.id ? s : null
  } catch {
    return null
  }
}

export function saveAuditor(s: AuditorSession) {
  localStorage.setItem(KEY, JSON.stringify(s))
  emit()
  return s
}

export function startAuditor(state: AppState, startedBy: string, sample?: string[], locked = true): AuditorSession {
  const now = new Date()
  const ids = sample?.length ? sample : defaultSample(state)
  return saveAuditor({
    id: Math.random().toString(36).slice(2, 10),
    orgId: state.activeOrg ?? '',
    orgName: activeOrgOf(state)?.name ?? '아름다운요양원',
    startedBy,
    startedAt: stamp(now),
    until: stamp(auditorEndOfDay(now)),
    sample: ids,
    basis: sampleBasisText(state),
    locked,
  })
}

export function finishAuditor() {
  localStorage.removeItem(KEY)
  emit()
}

/** 표본을 다시 고른다 */
export function setAuditorSample(ids: string[]) {
  const s = readAuditor()
  if (!s) return null
  return saveAuditor({ ...s, sample: ids })
}

export const auditorHash = (id: string) => `#auditor/${id}`

/* 좌측 사이드바 [평가자 전용 모드] → 평가 서류 화면에서 시작 창 열기 */
const START_KEY = 'careon-auditor-start'

export function requestAuditorStart() {
  try {
    sessionStorage.setItem(START_KEY, '1')
  } catch {
    /* 저장소를 못 쓰면 창은 열리지 않지만 화면 이동은 그대로 */
  }
}

export function takeAuditorStart(): boolean {
  try {
    const v = sessionStorage.getItem(START_KEY)
    if (v) sessionStorage.removeItem(START_KEY)
    return !!v
  } catch {
    return false
  }
}

export function auditorHashOn(): boolean {
  return /^#auditor(\/|$)/.test(window.location.hash)
}

/** 남은 시간 문구 */
export function auditorLeft(until: string, now = new Date()): string {
  const end = new Date(until.replace(' ', 'T')).getTime()
  const mins = Math.max(0, Math.round((end - now.getTime()) / 60000))
  if (mins <= 0) return '열람 시간이 끝났습니다'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h ? `${h}시간 ${m}분 남음` : `${m}분 남음`
}
