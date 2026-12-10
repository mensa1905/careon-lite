import type { AppState, ScreenKey, Staff } from './types'
import { rolesOfStaff } from './permissions'
import { closingOf, missingOf, requiredItems } from './office'
import { isoOf } from './date'
import { KITCHEN_GROUPS } from '../pages/KitchenDaily'

/* ────────────────────────────────────────────────────────────
 * 2-8 하루 마감 — 직원별 보기 (2026-12-10 사용자 지시)
 *
 *  「전체 직원이 다 뜨는 직원별 하루 마감」을 만들고, 각 직원에게는
 *  그 직책에 맞는 항목만 보여 준다.
 *    · 요양보호사        → 담당 어르신의 요양 기록(2-1·2-2·2-3·2-4·2-5·2-6)
 *    · 간호조무사(간호사) → 전체 어르신의 간호 기록(3-1·활력·투약)
 *    · 조리원            → 조리실 위생점검(4-1)·오늘 식단
 *    · 물리치료사        → 오늘 치료 제공기록(5-2)
 *    · 대표·시설장·사회복지사 → 전체 운영 확인(하루 마감률·빈칸·요청 처리)
 *
 *  겸직자는 가진 직책의 항목을 모두 본다(권한과 같은 합집합 규칙).
 *  어르신별 마감(closings)은 기존 2-8 그대로이고, 이 파일은 «직원이 자기 몫을
 *  다 했는가»를 세는 계산만 맡는다 — 저장값은 새로 만들지 않는다.
 * ──────────────────────────────────────────────────────────── */

export type StaffBucket = 'care' | 'nurse' | 'kitchen' | 'therapy' | 'manage'

export interface StaffCloseItem {
  key: string
  label: string
  /** 한 줄 설명 — '3/5명' 처럼 몇 개 중 몇 개인지 */
  detail: string
  done: boolean
  /** 누르면 그 화면으로 */
  screen?: ScreenKey
  /** 그 어르신으로 열기(첫 번째 빈칸) */
  rid?: string
}

export interface StaffCloseRow {
  id: string
  name: string
  roles: string[]
  buckets: StaffBucket[]
  items: StaffCloseItem[]
  done: boolean
  doneCount: number
  total: number
}

/** 이 직원이 하루 마감에서 볼 항목 묶음 — 직책의 합집합 */
export function bucketsOf(staff: Staff): StaffBucket[] {
  const roles = rolesOfStaff(staff)
  const out: StaffBucket[] = []
  if (roles.includes('요양보호사')) out.push('care')
  if (roles.includes('간호조무사')) out.push('nurse')
  if (roles.includes('조리원')) out.push('kitchen')
  if (roles.includes('물리치료사')) out.push('therapy')
  if (roles.some((r) => r === '대표' || r === '시설장' || r === '사회복지사')) out.push('manage')
  /* 어느 묶음에도 안 걸리는 직책(운전원 등)은 운영 확인만 본다 */
  return out.length ? out : ['manage']
}

const BUCKET_LABEL: Record<StaffBucket, string> = {
  care: '요양 기록',
  nurse: '간호 기록',
  kitchen: '조리실',
  therapy: '치료 기록',
  manage: '운영 확인',
}

export const bucketLabel = (b: StaffBucket) => BUCKET_LABEL[b]

/** 그 달력 요일(0=월 … 6=일) */
const dowOf = (date: string) => (new Date(`${date}T00:00:00`).getDay() + 6) % 7

/** 그 날짜가 속한 주의 월요일 — 4-1 조리실·식단표 주간 키 */
export const weekKeyOf = (date: string) => {
  const d = new Date(`${date}T00:00:00`)
  return isoOf(d.getFullYear(), d.getMonth() + 1, d.getDate() - dowOf(date))
}

/** 요양 기록 — 담당(1-1 담당자) 어르신들의 오늘 기록을 항목별로 모아 센다 */
function careItems(state: AppState, staff: Staff, date: string, nowHM?: string): StaffCloseItem[] {
  const mine = state.residents.filter((r) => r.status !== '퇴소' && r.staffId === staff.id)
  if (!mine.length) {
    return [
      {
        key: 'care-none',
        label: '담당 어르신',
        detail: '1-1 수급자 정보관리에서 담당자가 지정되지 않았습니다',
        done: false,
        screen: 'binder',
      },
    ]
  }
  const KEYS = ['care', 'diet', 'excretion', 'oral', 'bath', 'position']
  const out: StaffCloseItem[] = []
  KEYS.forEach((k) => {
    const rows = mine.map((r) => ({ r, it: requiredItems(state, r.id, date, nowHM).find((x) => x.key === k) })).filter((x) => x.it)
    if (!rows.length) return
    const doneRows = rows.filter((x) => x.it!.done)
    const first = rows.find((x) => !x.it!.done)
    out.push({
      key: `care-${k}`,
      label: rows[0].it!.label,
      detail: `${doneRows.length}/${rows.length}명${first ? ` · ${first.r.name} 비어 있음` : ''}`,
      done: doneRows.length === rows.length,
      screen: rows[0].it!.screen,
      rid: first?.r.id,
    })
  })
  if (!out.length) {
    out.push({ key: 'care-none-items', label: '요양 기록', detail: '오늘 담당 어르신의 요양 기록이 모두 작성됐습니다', done: true, screen: 'care' })
  }
  return out
}

/** 간호 기록 — 전체 어르신의 3-1·활력·투약 */
function nurseItems(state: AppState, date: string, nowHM?: string): StaffCloseItem[] {
  const residents = state.residents.filter((r) => r.status !== '퇴소')
  const KEYS = ['nurse', 'vital', 'med']
  const out: StaffCloseItem[] = []
  KEYS.forEach((k) => {
    const rows = residents.map((r) => ({ r, it: requiredItems(state, r.id, date, nowHM).find((x) => x.key === k) })).filter((x) => x.it)
    if (!rows.length) return
    const doneRows = rows.filter((x) => x.it!.done)
    const first = rows.find((x) => !x.it!.done)
    out.push({
      key: `nurse-${k}`,
      label: rows[0].it!.label,
      detail: `${doneRows.length}/${rows.length}명${first ? ` · ${first.r.name} 비어 있음` : ''}`,
      done: doneRows.length === rows.length,
      screen: rows[0].it!.screen,
      rid: first?.r.id,
    })
  })
  if (!out.length) {
    out.push({ key: 'nurse-none', label: '간호 기록', detail: '오늘 간호 대상자가 없습니다', done: true, screen: 'nurse' })
  }
  return out
}

/** 조리실 — 4-1 위생점검(25칸)과 오늘 식단 */
function kitchenItems(state: AppState, date: string): StaffCloseItem[] {
  const ws = weekKeyOf(date)
  const dow = dowOf(date)
  const sheet = state.kitchenDaily?.[ws] ?? {}
  const total = KITCHEN_GROUPS.reduce((a, g) => a + g.items.length, 0)
  const checked = KITCHEN_GROUPS.reduce(
    (a, g) => a + g.items.filter((i) => (sheet[`${i.key}|${dow}`] ?? '').trim() !== '').length,
    0,
  )
  const menu = (state.menus?.[ws] ?? []).find((m) => m.date === date)
  const menuDone = !!menu && [menu.cell.breakfast, menu.cell.lunch, menu.cell.dinner].some((v) => (v ?? '').trim() !== '')
  return [
    {
      key: 'kitchen-daily',
      label: '조리실위생점검(4-1)',
      detail: checked ? `점검 ${checked}/${total}칸` : '오늘 점검 결과가 비어 있습니다',
      done: total > 0 && checked >= total,
      screen: 'kitchen-daily',
    },
    {
      key: 'kitchen-menu',
      label: '오늘 식단표',
      detail: menuDone ? '아침·점심·저녁 식단이 등록됨' : '오늘 식단이 비어 있습니다',
      done: menuDone,
      screen: 'menu',
    },
  ]
}

/** 물리(작업)치료 — 오늘 그 직원의 치료 제공기록(5-2) */
function therapyItems(state: AppState, staff: Staff, date: string): StaffCloseItem[] {
  const dow = dowOf(date)
  const rows = (state.therapyScheds ?? []).filter((s) => s.staffId === staff.id && s.dowIdx === dow)
  if (!rows.length) {
    return [{ key: 'therapy-none', label: '치료 제공기록(5-2)', detail: '오늘 치료 일정이 없습니다', done: true, screen: 'therRec' }]
  }
  const done = rows.filter((s) => (state.therapyRecords?.[`${s.id}|${date}`]?.present ?? '') === '제공').length
  return [
    {
      key: 'therapy-rec',
      label: '치료 제공기록(5-2)',
      detail: `${done}/${rows.length}건 제공 기록`,
      done: done === rows.length,
      screen: 'therRec',
    },
  ]
}

/** 운영 확인 — 대표·시설장·사회복지사가 하루를 닫기 전에 보는 전체 상태 */
function manageItems(state: AppState, date: string, nowHM?: string): StaffCloseItem[] {
  const residents = state.residents.filter((r) => r.status !== '퇴소')
  const closed = residents.filter((r) => !!closingOf(state, r.id, date)).length
  const openReq = (state.missingReqs ?? []).filter((r) => r.date === date && r.state === '요청').length
  const missingRes = residents.filter((r) => !closingOf(state, r.id, date) && missingOf(state, r.id, date, nowHM).length > 0)
  return [
    {
      key: 'manage-close',
      label: '어르신 하루 마감',
      detail: `${closed}/${residents.length}명 마감`,
      done: residents.length > 0 && closed === residents.length,
      screen: 'closing',
    },
    {
      key: 'manage-blank',
      label: '빈칸 없는 하루',
      detail: missingRes.length ? `빈칸 있는 어르신 ${missingRes.length}명` : '빈칸 없음',
      done: missingRes.length === 0,
      screen: 'closing',
      rid: missingRes[0]?.id,
    },
    {
      key: 'manage-req',
      label: '빠진 기록 요청 처리',
      detail: openReq ? `처리 전 ${openReq}건` : '요청 없음',
      done: openReq === 0,
      screen: 'closing',
    },
  ]
}

/** 재직 직원 전체의 오늘 하루 마감 — 직책별 항목만 */
export function staffClosingRows(state: AppState, date: string, nowHM?: string): StaffCloseRow[] {
  return state.staff
    .filter((s) => !s.locked)
    .map((s) => {
      const buckets = bucketsOf(s)
      const items: StaffCloseItem[] = []
      buckets.forEach((b) => {
        if (b === 'care') items.push(...careItems(state, s, date, nowHM))
        else if (b === 'nurse') items.push(...nurseItems(state, date, nowHM))
        else if (b === 'kitchen') items.push(...kitchenItems(state, date))
        else if (b === 'therapy') items.push(...therapyItems(state, s, date))
        else items.push(...manageItems(state, date, nowHM))
      })
      const doneCount = items.filter((i) => i.done).length
      return {
        id: s.id,
        name: s.name,
        roles: rolesOfStaff(s),
        buckets,
        items,
        done: items.length > 0 && doneCount === items.length,
        doneCount,
        total: items.length,
      }
    })
}
