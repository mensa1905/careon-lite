import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { AppState, MenuRecord, ScreenKey, ShiftSymbol, Staff } from './types'
import { buildSeed, fillPressureHistory, withCareSheets } from '../data/seed'
import { DEMO10_ID } from '../data/demo10'
import { jointRecoveryDemo, mergeDemoRecords } from '../data/recordsDemo'
import { nowStamp, startOfWeek, todayISO, isoOf } from './date'
import { DOCS, defaultMatrix, ensureMatrix } from './permissions'
import { DEFAULT_PASSWORD, hashPw } from './accounts'
import { seedBilling, seedCms } from '../data/billing'
import { seedBoardPosts, seedRequiredPostings } from '../data/board'
import { ensureHqData, normalizeMembers, seedHq, seedService } from '../data/hq'
import { ensureOrgs, orgCodeText, orgTypeShort, switchOrgData } from './orgs'
import { OPERATOR_NOTICES } from '../data/operatorNotices'
import { initHistoryNav, pushScreen, replaceScreen } from './historyNav'
import { ensureDocs } from '../data/consentDocs'
import { attachKeysIn, offloadInlineAttachments, sweepAttachments } from './fileStore'
import { seedApprovals, seedClosings, seedEditLog, seedMissingReqs } from '../data/office'
import { DEMO_SIGNATURES } from '../data/signatures'
import { ensureCommitteeSignatures } from './committee'
import { isLegacyName, personNameOf, withPeopleNames } from './people'
import { feeOfGrade, withExtraTerms } from '../data/fees'
import { ensureFeeTable, ensureRooms } from '../data/rateTable'

const STORAGE_KEY = 'areumdaun-care-v33'
const LEGACY_V32 = 'areumdaun-care-v32'
const LEGACY_V31 = 'areumdaun-care-v31'
const LEGACY_V30 = 'areumdaun-care-v30'
const LEGACY_V29 = 'areumdaun-care-v29'
const LEGACY_V28 = 'areumdaun-care-v28'
const LEGACY_V27 = 'areumdaun-care-v27'
const LEGACY_V26 = 'areumdaun-care-v26'
const LEGACY_V25 = 'areumdaun-care-v25'
const LEGACY_V24 = 'areumdaun-care-v24'
const LEGACY_V23 = 'areumdaun-care-v23'
const LEGACY_V22 = 'areumdaun-care-v22'
const LEGACY_V21 = 'areumdaun-care-v21'
const LEGACY_V20 = 'areumdaun-care-v20'
const LEGACY_V19 = 'areumdaun-care-v19'
const LEGACY_V18 = 'areumdaun-care-v18'
const LEGACY_V17 = 'areumdaun-care-v17'
const LEGACY_V16 = 'areumdaun-care-v16'
const LEGACY_V15 = 'areumdaun-care-v15'
const LEGACY_V14 = 'areumdaun-care-v14'
const LEGACY_V13 = 'areumdaun-care-v13'
const LEGACY_V12 = 'areumdaun-care-v12'
const LEGACY_KEY = 'areumdaun-care-v11'
const LEGACY_V10 = 'areumdaun-care-v10'
const LEGACY_V9 = 'areumdaun-care-v9'
const LEGACY_V8 = 'areumdaun-care-v8'

interface StoreValue {
  state: AppState
  update: (fn: (draft: AppState) => void) => void
  reset: () => void
  lastSaved: string
  flash: string
  setFlash: (msg: string) => void
  screen: ScreenKey
  go: (key: ScreenKey) => void
  tabs: ScreenKey[]
  closeTab: (key: ScreenKey) => void
  rid: string
  setRid: (id: string) => void
  /** 다른 화면에서 특정 어르신·연도·영역으로 이동할 때 남기는 표식 */
  focus: FocusIntent | null
  focusOn: (i: Omit<FocusIntent, 'at'>) => void
  clearFocus: () => void
  railOpen: boolean
  setRailOpen: (v: boolean) => void
  printNode: ReactNode | null
  printDoc: (node: ReactNode) => void
  beginEdit: () => void
  cancelEdit: () => void
  today: string
  search: string
  setSearch: (v: string) => void
  /** 통합 화면의 탭으로 바로 열기 — 'm-2-1-1'처럼 정리된 메뉴를 누르면 그 탭을 연다 */
  tabHint: string | null
  setTabHint: (v: string | null) => void
  /** 기관기호(사업체) 전환 — 수급자·기록·평가지표가 그 사업체 기준으로 바뀐다 */
  switchOrg: (orgId: string) => void
  /** 수정·취소 사유를 묻는 창 — 저장된 기록을 고칠 때 사유(2자 이상)를 받는다 */
  askReason: (opts: ReasonOpts) => void
  /** 지금 떠 있는 사유 창(없으면 null) */
  reason: ReasonOpts | null
  closeReason: () => void
  /** 이번에 화면을 열면서 읽은 저장본 정보 — 첫 방문·이전 버전 이관 안내 */
  loadReport: LoadReport
  /** 다른 버전·백업 저장본 하나를 지금 화면으로 불러오기 */
  restoreStored: (key: string) => boolean
  /** 지금 저장본을 JSON 파일로 내려받기(브라우저 초기화·PC 이동 대비) */
  exportBackup: () => void
}

/** 사유 입력 창의 요청 내용 */
export interface ReasonOpts {
  title: string
  sub?: string
  label?: string
  placeholder?: string
  okText?: string
  /** 최소 글자 수(기본 2자) */
  min?: number
  /** 사유를 받은 뒤 할 일 */
  onOk: (reason: string) => void
}

const Ctx = createContext<StoreValue | null>(null)

/** 통합으로 좌측 메뉴에서 없앤 화면 — 개인 편철(1-1)의 해당 단계로 보낸다.
 *  · go('assess')·go('plan')·go('result')·go('basic') 같은 기존 호출은 그대로 살아 있고,
 *    화면만 편철 안의 단계(또는 기본정보 영역)로 열린다. */
export const SCREEN_ALIAS: Record<string, ScreenKey> = {
  'm-1-11': 'm-1-7',
  assess: 'binder',
  plan: 'binder',
  result: 'binder',
  basic: 'binder',
  /* 2026-12-08 — 1-1-1~1-1-6은 좌측 메뉴에서 내리고 1-1 개인 편철의 가로 탭으로 연다.
   *  화면 키는 그대로 두되 화면은 언제나 1-1(binder) 하나만 연다(탭만 바뀐다). */
  'binder-1': 'binder',
  'binder-2': 'binder',
  'binder-3': 'binder',
  'binder-4': 'binder',
  'binder-5': 'binder',
  'binder-6': 'binder',
  'nurse-visit': 'nurse-clinic',
}

/** 통합 화면으로 들어오면서 열어 줄 가로 탭 — go()가 tabHint로 넘긴다.
 *  · 1-1 개인 편철: 기본정보(basic) + 1-1-1~1-1-6 단계 */
export const SCREEN_TAB_HINT: Record<string, string> = {
  basic: 'basic',
  assess: 'assess',
  plan: 'plan',
  result: 'result',
  'binder-1': 'contract',
  'binder-2': 'cert',
  'binder-3': 'pledges',
  'binder-4': 'assess',
  'binder-5': 'plan',
  'binder-6': 'result',
}

/** 화면 간 이동 요청 — 1-2 현황에서 1-1-4의 특정 어르신·영역으로 넘어갈 때 쓴다 */
export interface FocusIntent {
  screen: ScreenKey
  rid: string
  /** 기초평가 연도(회차) */
  year?: number
  /** 스크롤·강조할 영역 id — 'scale' | 'body' | 'plan' | 'result' … */
  section?: string
  /** 도착하면 바로 수정 모드로 */
  edit?: boolean
  at: number
}

function usable(parsed: AppState | null): parsed is AppState {
  return !!(
    parsed &&
    Array.isArray(parsed.residents) &&
    parsed.records &&
    parsed.care &&
    parsed.careStatus &&
    parsed.nurseWeek
  )
}

/**
 * v8 저장본을 v9로 올린다 — 사용자가 입력한 내용은 그대로 두고
 * 홈(일일 현황)에 필요한 기관공지·면회예약·오늘 상담·주말 프로그램만 보강한다.
 */
export function migrateV8(parsed: AppState): AppState {
  const seed = buildSeed()
  const next: AppState = { ...parsed, v: 9 }
  next.records = { ...(parsed.records ?? {}) }
  for (const [key, rows] of Object.entries(seed.records)) {
    if (!next.records[key]?.length) next.records[key] = rows
  }
  if (!next.programScheds.some((s) => s.id === 'ps12')) next.programScheds = [...next.programScheds, ...seed.programScheds.filter((s) => s.id === 'ps12' || s.id === 'ps13')]
  for (const [key, log] of Object.entries(seed.programLogs)) {
    if (!next.programLogs[key]) next.programLogs[key] = log
  }
  const todayCase = seed.counsel.find((c) => c.id === 'c4')
  if (todayCase && !next.counsel.some((c) => c.date === todayCase.date && c.rid === todayCase.rid)) {
    next.counsel = [...next.counsel, todayCase]
  }
  return next
}

/**
 * v9 저장본을 v10으로 올린다 — 평가 준비(현장 확인 점검·보관함·출력 기록·평가 예정일) 자리만 만든다.
 */
export function migrateV9(parsed: AppState): AppState {
  const old = parsed as AppState &
    Partial<Pick<AppState, 'evalChecks' | 'evalFiles' | 'evalPrints' | 'evalTarget'>>
  return {
    ...parsed,
    v: 10,
    evalChecks: old.evalChecks ?? {},
    evalFiles: old.evalFiles ?? {},
    evalPrints: old.evalPrints ?? [],
    evalTarget: old.evalTarget ?? '2026-12-31',
  }
}

/**
 * v10 저장본을 v11로 올린다 — 전자서명 증빙·보호자 서명 요청 자리만 만든다.
 */
export function migrateV10(parsed: AppState): AppState {
  const old = parsed as AppState & Partial<Pick<AppState, 'signatures' | 'signRequests'>>
  return {
    ...parsed,
    v: 11,
    signatures: old.signatures ?? {},
    signRequests: old.signRequests ?? [],
  }
}

/**
 * v11 저장본을 v12로 올린다 — 로그인 직원(직책 테스트)과 권한 매트릭스를 붙인다.
 */
export function migrateV11(parsed: AppState): AppState {
  const old = parsed as AppState & Partial<Pick<AppState, 'session' | 'permMatrix'>>
  /* 직책 구조 개편(대표·시설장·물리치료사) 전 저장본도 새 직책으로 맞춘다 */
  const ROLE_BY_ID: Record<string, string> = {
    직1: '대표',
    직2: '시설장',
    직3: '간호조무사',
    직4: '요양보호사',
    직5: '요양보호사',
    직6: '요양보호사',
    직7: '사회복지사',
    직8: '조리원',
    직9: '물리치료사',
  }
  const staff = parsed.staff.map((s) => ({ ...s, roles: ROLE_BY_ID[s.id] ? [ROLE_BY_ID[s.id]] : legacyRoles(s) }))
  return {
    ...parsed,
    v: 12,
    staff,
    session: old.session ?? { userId: '직1' },
    permMatrix: old.permMatrix && Object.keys(old.permMatrix).length ? old.permMatrix : defaultMatrix(),
  }
}

/** 예전 단일 role 문자열을 직책 배열로 — 저장본 호환용 */
function legacyRoles(s: Staff): string[] {
  const legacy = (s as unknown as { role?: string }).role
  if (Array.isArray(s.roles) && s.roles.length) return s.roles
  return legacy ? [legacy] : ['요양보호사']
}

/** 직원 저장본을 새 구조(복수 직책 roles · 근무형태 workType)로 맞춘다 — 값은 건드리지 않는다. */
export function normalizeStaff(parsed: AppState): AppState {
  const staff = (parsed.staff ?? []).map((s) => ({
    ...s,
    roles: legacyRoles(s),
    workType: s.workType || '주간',
  }))
  return { ...parsed, staff }
}

/** 저장본의 직책 구조를 최신(복수 직책)으로 맞춘다 — 반복 실행해도 안전. */
export function alignStaffRoles(input: AppState): AppState {
  /* 저장본 버전은 건드리지 않는다 — 마이그레이션 단계 판단에 쓴다 */
  const version = input.v ?? 15
  /* v14에서 새로 생긴 자리가 없는 예전 저장본도 안전하게 열리도록 보탠다 */
  input = migrateV13({ ...input, v: 13 } as AppState)
  const parsed: AppState = normalizeStaff(JSON.parse(JSON.stringify(input)))
  const seed = buildSeed()
  return {
    ...parsed,
    v: version,
    staff: parsed.staff,
    shifts: parsed.shifts ?? seed.shifts,
    session: parsed.session ?? { userId: '직1' },
    permMatrix: ensureMatrix(parsed.permMatrix),
    ...(() => {
      /* 기본 저장본은 한 번만 만들어 쓴다(4차에서 새로 생긴 자리까지 함께 채움) */
      return {
        records: addNewMenuSamples(parsed.records, seed.records),
        letters: parsed.letters ?? seed.letters,
        attendance: parsed.attendance ?? seed.attendance,
        annuals: parsed.annuals ?? seed.annuals,
      }
    })(),
  }
}

/**
 * v17 저장본을 v18로 올린다 — 직원 명부를 7명(겸직 포함)으로 재세팅하고
 * 근무형태(workType)·복수 직책(roles)을 붙인다.
 *  · 예전 명부에만 있던 직8·직9가 남긴 기록 참조는 살아 있는 직원(직7·직1)으로 옮긴다.
 *  · 5-2 근무일정표도 새 명부(김미숙 주간, 이영자·박선미·최은정 퐁당당 교대)로 다시 깐다.
 */
export function migrateV17(parsed: AppState): AppState {
  const seed = buildSeed()
  const raw = JSON.stringify(parsed).replace(/직9/g, '직1').replace(/직8/g, '직7')
  const p = normalizeStaff(JSON.parse(raw) as AppState)
  const staff: Staff[] = seed.staff.map((s) => ({ ...s, roles: [...s.roles] }))
  const shifts: AppState['shifts'] = {}
  for (const s of staff) shifts[s.id] = { ...(seed.shifts[s.id] ?? {}) }
  const prev = p.session
  const sessionId = prev?.userId ?? '직1'
  /* 로그인 시각(at)·번호는 그대로 둔다 — 재세팅 때문에 다시 로그인하게 만들지 않는다 */
  return {
    ...p,
    v: 18,
    staff,
    shifts,
    session: {
      userId: staff.some((x) => x.id === sessionId) ? sessionId : '직1',
      at: prev?.at,
      phone: staff.find((x) => x.id === sessionId)?.phone ?? prev?.phone,
    },
  }
}

/**
 * v13 저장본을 v14로 올린다 — 입·퇴소(1-3)·고충·인권(7-3)·재난·비상연락망(7-4)·연간계획(5-3) 자리를 만든다.
 */
export function migrateV13(parsed: AppState): AppState {
  const seed = buildSeed()
  const old = parsed as AppState & Partial<Pick<AppState, 'admissions' | 'rightsCases' | 'disasters' | 'emergencyContacts' | 'annualPlan'>>
  return {
    ...parsed,
    v: 14,
    admissions: old.admissions ?? seed.admissions,
    rightsCases: old.rightsCases ?? seed.rightsCases,
    disasters: old.disasters ?? seed.disasters,
    emergencyContacts: old.emergencyContacts ?? seed.emergencyContacts,
    annualPlan: old.annualPlan ?? seed.annualPlan,
    records: addNewMenuSamples(parsed.records, seed.records),
  }
}

/**
 * v12 저장본을 v13으로 올린다 — 입소 계약서·급여변경 사유서·회의록·월간 점검표·
 * 투약 처방·기관정보·직인 자리를 만든다(사용자가 고친 나머지 값은 그대로 둔다).
 */
export function migrateV12(parsed: AppState): AppState {
  const seed = buildSeed()
  return {
    ...parsed,
    v: 13,
    contracts: parsed.contracts && Object.keys(parsed.contracts).length ? parsed.contracts : seed.contracts,
    changeReqs: parsed.changeReqs ?? seed.changeReqs,
    minutes: parsed.minutes ?? seed.minutes,
    checklists: parsed.checklists ?? seed.checklists,
    meds: parsed.meds ?? seed.meds,
    medChecks: parsed.medChecks ?? seed.medChecks,
    orgInfo: parsed.orgInfo ?? seed.orgInfo,
    seals: parsed.seals ?? seed.seals,
    records: addNewMenuSamples(parsed.records, seed.records),
  }
}

/**
 * v14 저장본을 v15로 올린다 — 사용자가 입력한 값은 그대로 두고,
 * 평가 준비가 100%로 보이도록 비어 있는 데모 샘플(보관함·자가 점검·회의록·
 * 건강검진·소독·투약·체중·상담·교육)만 보탠다.
 */
export function migrateV14(parsed: AppState): AppState {
  const seed = buildSeed()
  const next: AppState = { ...parsed, v: 15 }
  const records: AppState['records'] = { ...(parsed.records ?? {}) }
  for (const [key, rows] of Object.entries(seed.records)) {
    const cur = records[key]
    if (!cur?.length) {
      records[key] = rows
      continue
    }
    /* 같은 id가 없을 때만 데모 행을 보탠다 — 사용자가 고친 행은 건드리지 않는다 */
    const ids = new Set(cur.map((r) => r.id))
    const add = rows.filter((r) => r.id && !ids.has(r.id))
    if (add.length) records[key] = [...cur, ...add]
  }
  next.records = records
  next.evalFiles = { ...seed.evalFiles, ...(parsed.evalFiles ?? {}) }
  next.evalChecks = { ...seed.evalChecks, ...(parsed.evalChecks ?? {}) }

  /* 배열형 데모 기록은 id 기준으로 중복 없이 보탠다 */
  const mergeById = <T extends { id: string }>(cur: T[] | undefined, add: T[]): T[] => {
    const list = cur ?? []
    const ids = new Set(list.map((x) => x.id))
    return [...list, ...add.filter((x) => !ids.has(x.id))]
  }
  next.counsel = mergeById(parsed.counsel, seed.counsel)
  next.educations = mergeById(parsed.educations, seed.educations)
  next.disasters = parsed.disasters ?? seed.disasters

  /* 체중 기록(3-1 간호일지)이 비어 있는 어르신만 보탠다 */
  const nurse = { ...(parsed.nurse ?? {}) }
  const weightKeys = new Set(
    Object.entries(nurse)
      .filter(([, day]) => day.vitals?.some((v) => !!v.weight))
      .map(([k]) => k.split('|')[0]),
  )
  for (const [key, day] of Object.entries(seed.nurse)) {
    if (!weightKeys.has(day.rid) && !nurse[key]) nurse[key] = day
  }
  next.nurse = nurse
  return next
}

/**
 * v15 저장본을 v16으로 올린다 — 비어 있던 메뉴(리포트·설정·급여 등)에
 * 기본 샘플을 보태고, 사용자가 이미 입력한 기록은 그대로 둔다.
 */
export function migrateV15(parsed: AppState): AppState {
  const next: AppState = { ...parsed, v: 16 }
  next.records = mergeDemoRecords(parsed.records ?? {}, next)

  /* 7-5 시설운영일지 — 오늘 일지가 비어 있으면 샘플을 보태 둔다 */
  const today = todayISO()
  if (!next.facility?.[today]) {
    next.facility = {
      ...(next.facility ?? {}),
      [today]: {
        date: today,
        work: '주간 인수인계 후 오전 활력징후 측정, 오후 프로그램 진행 지원, 저녁 식사 후 야간 인계.',
        note: '특이사항 없음. 어르신 컨디션 양호.',
        author: '직1',
      },
    }
  }

  /* 1-6 가정통신문 — 어르신별 맞춤 기록 자리가 없던 저장본에 샘플을 보탠다 */
  const demoLetters = buildSeed().letters ?? []
  next.letters = (next.letters ?? []).map((l) => {
    if (l.personal && Object.keys(l.personal).length) return l
    const d = demoLetters.find((x) => x.id === l.id)
    return d?.personal ? { ...l, personal: d.personal } : { ...l, personal: {} }
  })
  return next
}

/**
 * v16 저장본을 v17로 올린다 — 휴대폰 로그인·서류별 서명 기록(docSigns)과
 * 권한 6칸(열람·작성·본인수정·타인수정·삭제·서명) 자리를 만든다.
 */
export function migrateV16(parsed: AppState): AppState {
  const old = parsed as AppState & Partial<Pick<AppState, 'docSigns' | 'session'>>
  return {
    ...parsed,
    v: 17,
    docSigns: old.docSigns ?? {},
    session: old.session ?? { userId: '직1' },
    permMatrix: ensureMatrix(parsed.permMatrix),
  }
}

/** 새로 생긴 메뉴(1-5·5-8)의 예시 기록이 비어 있으면 저장본에 보태 준다. */
function addNewMenuSamples(cur: AppState['records'], seed: AppState['records']): AppState['records'] {
  const out = { ...(cur ?? {}) }
  ;['m-1-5', 'm-8-8'].forEach((k) => {
    if (!out[k]?.length && seed[k]?.length) out[k] = seed[k]
  })
  return out
}

/**
 * v18 저장본을 v19로 올린다 — 5-2 퐁당당 순환을 '24시간 근무(◉) → 휴무(―) → 휴무(―)'로 바로잡는다.
 *  · 사용자가 직접 고친 적이 없는 기본 더미(예전 ● → ◐ → ― 패턴 그대로)만 새 패턴으로 다시 깐다.
 *  · 한 칸이라도 다른 값이 있으면 그 직원의 근무표는 그대로 둔다(현장 편집을 덮어쓰지 않는다).
 */
export function migrateV18(parsed: AppState): AppState {
  const seed = buildSeed()
  const PONG = ['직4', '직5', '직6']
  const today = todayISO()
  const months: [number, number][] = [
    [2026, 11],
    [Number(today.slice(0, 4)), Number(today.slice(5, 7))],
  ]
  /** 예전 기본 더미 값 — 달마다 1일부터 3일 주기로 ● → ◐ → ― */
  const legacyValue = (idx: number, day: number): ShiftSymbol => {
    const phase = (day - 1) % 3
    return phase === idx ? '●' : phase === (idx + 2) % 3 ? '◐' : '―'
  }
  const shifts: AppState['shifts'] = { ...(parsed.shifts ?? {}) }
  PONG.forEach((id) => {
    const idx = PONG.indexOf(id)
    const cur = shifts[id]
    if (!cur || !Object.keys(cur).length) {
      shifts[id] = { ...(seed.shifts[id] ?? {}) }
      return
    }
    let seen = 0
    const untouched = months.every(([y, m]) => {
      const last = new Date(y, m, 0).getDate()
      for (let d = 1; d <= last; d++) {
        const date = isoOf(y, m, d)
        if (!(date in cur)) continue
        seen++
        if ((cur[date] ?? '―') !== legacyValue(idx, d)) return false
      }
      return true
    })
    if (untouched && seen) shifts[id] = { ...(seed.shifts[id] ?? {}) }
  })
  /* 예전 문구 그대로인 직원 메모만 새 순환 설명으로 바꾼다(직접 적은 메모는 그대로 둔다) */
  const OLD_MEMO = '퐁당당 교대 — 야간·전일야간 순환'
  const staff = (parsed.staff ?? []).map((s) =>
    PONG.includes(s.id) && s.memo === OLD_MEMO
      ? { ...s, memo: seed.staff.find((x) => x.id === s.id)?.memo ?? s.memo }
      : s,
  )
  return { ...parsed, v: 19, shifts, staff }
}

/**
 * v19 저장본을 v20으로 올린다 — 근무·휴게시간 기준(2026-12-01 확정)을 직원 메모에 반영한다.
 *  · 주간 09:00~18:00 · 휴게 1h / 조리원 07:00~16:00 · 휴게 1h / 퐁당당 09:00~익일 09:00 · 휴게 7h · 인정 17h
 *  · 인정시간 계산은 화면이 기준값(lib/workhours.ts)으로 다시 계산하므로 저장본 값은 건드리지 않는다.
 *  · 기본 더미 문구 그대로인 메모만 새 문구로 바꾸고, 직접 적은 메모는 그대로 둔다.
 */
export function migrateV19(parsed: AppState): AppState {
  const seed = buildSeed()
  /* v19 기본 더미의 메모 문구 — 이 문장 그대로인 직원만 새 문구로 바꾼다 */
  const OLD_MEMOS: Record<string, string> = {
    직1: '시설장 — 전 문서 열람·작성·본인/타인 수정·서명. 삭제와 권한 설정은 대표가 부여한다.',
    직2: '대표(원장)·간호조무사 겸직 — 대표의 전체 권한과 간호기록 작성·서명 권한을 함께 가진다.',
    직3: '주간 요양보호사 — 제공기록·식사·프로그램 기록 담당',
    직4: '퐁당당 교대 — 24시간 근무 → 휴무 → 휴무(48시간 휴무)',
    직5: '퐁당당 교대 — 24시간 근무 → 휴무 → 휴무(48시간 휴무)',
    직6: '퐁당당 교대 — 24시간 근무 → 휴무 → 휴무(48시간 휴무)',
    직7: '조리원 — 식단·조리·위생 점검',
  }
  const staff = (parsed.staff ?? []).map((s) => {
    const seeded = seed.staff.find((x) => x.id === s.id)
    if (!seeded || s.memo !== OLD_MEMOS[s.id]) return s
    return { ...s, memo: seeded.memo }
  })
  return { ...parsed, v: 20, staff }
}

/**
 * v20 저장본을 v21로 올린다 — 대표 어드민(초대 코드·가입 신청)과 계정 잠금 자리를 만든다.
 *  · 예전 직원에게는 시제품 기본 비밀번호(0000)의 해시를 붙여 아이디 로그인을 열어 준다.
 *  · 잠금은 기본 '해제' — 이미 쓰던 직원을 갑자기 막지 않는다.
 */
export function migrateV20(parsed: AppState): AppState {
  const old = parsed as AppState & Partial<Pick<AppState, 'invites' | 'joinReqs'>>
  return {
    ...parsed,
    v: 21,
    invites: old.invites ?? [],
    joinReqs: old.joinReqs ?? [],
    staff: (parsed.staff ?? []).map((s) => ({
      ...s,
      pwHash: s.pwHash ?? hashPw(DEFAULT_PASSWORD),
      locked: s.locked === true,
    })),
  }
}

/**
 * v21 저장본을 v22로 올린다 — 11 직원 급여관리(급여계약·요율·조정·퇴직적립금)와
 * 1-7 입소 전 건강검진·인권보호지침 자리를 만든다. 기존 입력값은 그대로 둔다.
 */
export function migrateV21(parsed: AppState): AppState {
  const seed = buildSeed()
  return {
    ...parsed,
    v: 22,
    payroll: parsed.payroll ?? seed.payroll,
    preadm: parsed.preadm ?? seed.preadm,
  }
}

/*
 * v22 저장본을 v23으로 올린다 — 7 본인부담금 월별 청구·수납 원장과 CMS 신청 자리를 만든다.
 * 기존 입력값(청구액·수납 상태)은 그대로 두고, 비어 있을 때만 기본 원장을 채운다.
 */
export function migrateV22(parsed: AppState): AppState {
  /* 7-4 기관 공지·자료실 게시 4종이 비어 있던 저장본에는 기본 게시물만 보탠다(직접 쓴 공지는 그대로) */
  const records = { ...(parsed.records ?? {}) }
  /* 5-3 그룹 편성이 예전 4명 샘플 그대로면 5-1 일지의 A·B·C 그룹과 맞춰 다시 깐다 */
  const oldGroups = records['m-5-3'] ?? []
  if (oldGroups.some((r) => r.id === 'dm-53-4' && r.values?.name === '어7')) {
    const alive = (parsed.residents ?? []).filter((r) => r.status !== '퇴소')
    records['m-5-3'] = alive.map((r, i) => ({
      id: `dm-53-${i + 1}`,
      values: {
        group: i < 3 ? 'A그룹' : i < 6 ? 'B그룹' : 'C그룹',
        name: r.name,
        date: todayISO(),
        memo: i < 3 ? '인지기능 유지 대상' : i < 6 ? '일상생활동작 훈련 대상' : '와상·기능회복 대상',
      },
    }))
  }
  const posts = records['m-10-4'] ?? []
  const ids = new Set(posts.map((r) => r.id))
  const add = seedRequiredPostings(todayISO(), '직1').filter((r) => !ids.has(r.id))
  records['m-10-4'] = [...add, ...posts]
  return {
    ...parsed,
    v: 23,
    records,
    billing: parsed.billing ?? seedBilling(parsed.residents ?? [], parsed.contracts ?? {}),
    cms: parsed.cms ?? seedCms(parsed.residents ?? [], parsed.contracts ?? {}),
  }
}

/*
 * v23 저장본을 v24로 올린다 — 운영사(본사) 슈퍼어드민(회원사·원격 지원·배포·문의·감사로그)과
 * 본사가 배포하는 알림 목록을 붙인다. 기존 알림은 코드 기본값으로 채운다.
 */
export function migrateV23(parsed: AppState): AppState {
  return {
    ...parsed,
    v: 24,
    notices: parsed.notices?.length ? parsed.notices : OPERATOR_NOTICES.map((n) => ({ ...n, readBy: [] })),
    hq: parsed.hq ? { ...parsed.hq, members: normalizeMembers(parsed.hq.members) } : seedHq(),
  }
}

/*
 * v24 저장본을 v25로 올린다 — 10-11 평가 서류이 기관 유형별 세트로 바뀌면서
 * 문서·활동 기록(운영규정·사업계획·생애말기돌봄·만족도조사 등) 자리를 보탠다.
 * 사용자가 고친 값은 그대로 두고, 비어 있는 경우에만 샘플을 채운다.
 */
export function migrateV24(parsed: AppState): AppState {
  const seed = buildSeed()
  const records: AppState['records'] = { ...(parsed.records ?? {}) }
  if (!records['eval-activity']?.length) records['eval-activity'] = seed.records['eval-activity'] ?? []
  return { ...parsed, v: 25, records }
}

/*
 * v25 저장본을 v26으로 올린다 — 기관기호(사업체) 전환과 본사 서비스 제어 자리를 만든다.
 *  · 지금 기록은 지금 사업체(activeOrg)의 몫으로 저장하고, 나머지 사업체는 시연용 기록을 만든다.
 *  · 회원사 가입 정보의 사업체 목록(orgs)이 비어 있으면 시드 값으로 채운다.
 */
export function migrateV25(parsed: AppState): AppState {
  const withService: AppState = {
    ...parsed,
    v: 26,
    hq: { ...parsed.hq, service: parsed.hq?.service ?? seedService() },
  }
  return ensureOrgs(withService)
}

/*
 * v26 저장본을 v27로 올린다 — 3번 간호 원본 서식(3-2~3-7)·4번 조리실·첨부 저장 자리를 만들고,
 * 현장 직책(요양보호사·간호조무사·조리원)의 기본 권한을 「자기 대분류만」으로 다시 잠근다.
 *  · 대표·시설장·그 밖의 직책이 5-4에서 조정해 둔 값은 건드리지 않는다.
 */
export function migrateV26(parsed: AppState): AppState {
  const seed = buildSeed()
  const base = defaultMatrix()
  const m = ensureMatrix(parsed.permMatrix)
  for (const role of ['요양보호사', '간호조무사', '조리원']) {
    for (const d of DOCS) m[d.key][role] = { ...base[d.key][role] }
  }
  const plan = parsed.annualPlan ?? seed.annualPlan
  return {
    ...parsed,
    v: 27,
    permMatrix: m,
    nurseFiles: parsed.nurseFiles ?? {},
    planDocs: parsed.planDocs ?? {},
    annualPlan: { ...plan, events: plan.events?.length ? plan.events : seed.annualPlan.events },
  }
}

/*
 * v27 저장본을 v28로 올린다 — 12-9 욕창 추이·7-4 게시판이 빈 화면으로 보이지 않도록
 * 기본 기록을 보탠다. 직접 입력한 값과 게시물은 그대로 두고, 비어 있는 자리만 채운다.
 */
export function migrateV27(parsed: AppState): AppState {
  const today = todayISO()
  const records = { ...(parsed.records ?? {}) }

  /* 게시판 — 평가 게시 4종 + 기본 공지·자료실(같은 id는 건드리지 않는다) */
  const posts = records['m-10-4'] ?? []
  const postIds = new Set(posts.map((r) => r.id))
  const addPosts = [...seedRequiredPostings(today, '직1'), ...seedBoardPosts(today, '직1')].filter((r) => !postIds.has(r.id))
  records['m-10-4'] = [...addPosts, ...posts]

  /* 1-7 호전현황 — 예전에 수급자별로 복제됐던 샘플(dm-111-Na-어N)은 걷어내고
   * 수급자가 제대로 붙은 기본 샘플을 다시 둔다. 사용자가 추가한 기록(j-…)은 그대로 둔다. */
  const recs = (records['m-1-11'] ?? []).filter((r) => !/^dm-111-\d+a(-어\d+)?$/.test(r.id))
  const recIds = new Set(recs.map((r) => r.id))
  records['m-1-11'] = [...recs, ...jointRecoveryDemo(today).filter((r) => !recIds.has(r.id))]

  /* 12-9 욕창 추이 — 기록이 4주 미만인 수급자에게 최근 8주 기록을 보탠다
   * (이미 있는 주의 단계·체위변경은 덮어쓰지 않는다) */
  const nurseWeek = { ...(parsed.nurseWeek ?? {}) }
  const residents = parsed.residents ?? []
  const thin = residents.filter((r) => Object.keys(nurseWeek).filter((k) => k.startsWith(`${r.id}|`)).length < 4)
  if (thin.length) fillPressureHistory(nurseWeek, thin, parsed.assessments ?? {}, startOfWeek(today), today, true)

  return { ...parsed, v: 28, records, nurseWeek }
}

/*
 * v28 저장본을 v29로 올린다 — 2-8 하루 마감 · 빠진 기록 요청 · 전자결재 · 결재선 ·
 * 수정 사유 이력 · 공용 태블릿 PIN 자리를 만든다. 비어 있을 때만 시연 자료를 채운다.
 */
export function migrateV28(parsed: AppState): AppState {
  const today = todayISO()
  return {
    ...parsed,
    v: 29,
    closings: parsed.closings ?? seedClosings(today),
    missingReqs: parsed.missingReqs ?? seedMissingReqs(today),
    approvals: parsed.approvals ?? seedApprovals(today),
    approvalLine: parsed.approvalLine ?? { reviewRoles: ['시설장'], approveRoles: ['대표'] },
    editLog: parsed.editLog ?? seedEditLog(today),
    tablet: parsed.tablet ?? { on: false },
    staff: (parsed.staff ?? []).map((s) => ({ ...s, pin: s.pin ?? (s.id === '직7' ? undefined : '1234') })),
  }
}

/*
 * v29 저장본을 v30으로 올린다 — 지표 22(수급자 건강관리)가 실제 서식과 연결되도록
 * 1-7 연간 건강검진과 3-2 감염병 건강진단의 빈 시연 기록을 채운다(가상 데이터).
 *  · 이미 적힌 값은 그대로 둔다. 시연 수급자(어1~어9)에만 적용한다.
 */
export function migrateV29(parsed: AppState): AppState {
  const today = todayISO()
  const y = today.slice(0, 4)
  const annuals: AppState['annuals'] = { ...(parsed.annuals ?? {}) }
  const checkups: MenuRecord[] = [ ...((parsed.records?.['nurse-checkup'] ?? []) as MenuRecord[]) ]
  for (const r of parsed.residents ?? []) {
    if (!/^어[1-9]$/.test(r.id)) continue
    const key = `${y}|${r.id}`
    const cur = annuals[key]
    if (!cur || !cur.checkupDate || cur.checkupResult === '미실시') {
      annuals[key] = {
        ...(cur ?? { fluDate: '', pneumoDate: '', covidDate: '', rightsDate: '', rightsMethod: '', memo: '' }),
        checkupDate: cur?.checkupDate || `${y}-03-15`,
        checkupPlace: cur?.checkupPlace || '한빛요양병원',
        checkupResult: cur?.checkupResult && cur.checkupResult !== '미실시' ? cur.checkupResult : '정상',
      }
    }
    if (!checkups.some((c) => c.rid === r.id)) {
      checkups.push({
        id: `nurse-checkup-${r.id}-${r.admitDate}`,
        rid: r.id,
        values: {
          date: r.admitDate,
          agency: '한빛요양병원',
          tb: '음성',
          latent: '음성',
          vaccines: '인플루엔자,폐렴구균',
          memo: '',
          author: '직3',
          at: r.admitDate,
        },
      })
    }
  }
  return { ...parsed, v: 30, annuals, records: { ...(parsed.records ?? {}), 'nurse-checkup': checkups } }
}

/*
 * v30 저장본을 v31로 올린다 — 입소 계약서의 비급여를 [별지 제24호서식] 항목
 * (④ 식사재료비 · ⑤ 상급침실료 · ⑥ 이·미용비 · ⑦ 간식비·기타)으로 나눈다.
 *  · 예전 계약은 비급여 합계(extraFee)를 상급침실료로 옮기고 나머지는 0으로 둔다 —
 *    청구 금액이 바뀌지 않게 하는 안전한 이관이다(필요하면 계약서에서 칸을 채운다).
 */
export function migrateV30(parsed: AppState): AppState {
  const roomOf = new Map((parsed.residents ?? []).map((r) => [r.id, r.room]))
  const contracts: typeof parsed.contracts = {}
  Object.entries(parsed.contracts ?? {}).forEach(([rid, c]) => {
    contracts[rid] = withExtraTerms(c, roomOf.get(rid))
  })
  return { ...parsed, v: 31, contracts }
}

/** 기록·편철 가운데 사람 이름이 글자로 적히는 칸 — 여기만 예전 표시(어2·보1(자))를 가상 이름으로 바꾼다.
 *  id 칸(rid·staffId·author·scope·key 등)은 참조가 끊기지 않도록 건드리지 않는다. */
const NAME_TEXT_KEYS = new Set([
  'name',
  'attendees',
  'attendee',
  'absent',
  'participant',
  'note',
  'memo',
  'work',
  'title',
  'body',
  'visitor',
  'guardian',
  'reporter',
  'notifyTo',
  'target',
  'content',
  'reason',
  'before',
  'after',
  'summary',
  'agenda',
  'intro',
  'report',
  'review',
  'decision',
  'snapshot',
  'special',
  'detail',
])

function renamePeopleText(v: unknown, key: string): unknown {
  if (typeof v === 'string') return NAME_TEXT_KEYS.has(key) ? withPeopleNames(v) : v
  if (Array.isArray(v)) return v.map((x) => renamePeopleText(x, key))
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, renamePeopleText(x, k)]))
  }
  return v
}

/*
 * v31 저장본을 v32로 올린다 — 공개 시연용 인명을 가상 이름으로 바꾼다.
 *  · 수급자(어1~어9)·보호자(보1~보9)·직원(요양보호사1~4·조리원1)의 표시 이름만 바꾸고 id는 그대로 둔다.
 *    id를 바꾸면 지난 기록·편철·서명 참조가 끊긴다.
 *  · 기록에 글자로 적혀 있던 예전 표시(어2, 보1(자), 담당 요양보호사 직5 …)도 함께 바꾼다.
 *  · 사용자가 직접 고쳐 둔 이름(실명 등)은 건드리지 않는다 — 예전 표시 모양일 때만 바꾼다.
 *  · 시제품 기본 서명(요양1… 글자 사인)도 새 이름 사인으로 갈아 끼운다.
 */
export function migrateV31(parsed: AppState): AppState {
  const renamed = renamePeopleText(parsed, '') as AppState
  const residents = (renamed.residents ?? []).map((r) => ({
    ...r,
    name: isLegacyName(r.name) ? personNameOf(r.id) : r.name,
    guardian: r.guardian
      ? { ...r.guardian, name: isLegacyName(r.guardian.name) ? personNameOf(r.guardian.name) : r.guardian.name }
      : r.guardian,
  }))
  const staff = (renamed.staff ?? []).map((s) => ({
    ...s,
    name: isLegacyName(s.name) ? personNameOf(s.id) : s.name,
  }))
  const staffNameOf = (id: string) => staff.find((s) => s.id === id)?.name

  /* 시제품 기본 서명 — 본인이 그린 서명(device에 '시제품 기본 서명' 없음)은 그대로 둔다 */
  const signatures: typeof renamed.signatures = {}
  Object.entries(renamed.signatures ?? {}).forEach(([key, ev]) => {
    const staffId = key.startsWith('staff:') ? key.slice(6) : ''
    const demo = staffId && (ev.device ?? '').includes('시제품 기본 서명') && DEMO_SIGNATURES[staffId]
    signatures[key] = demo
      ? { ...ev, dataUrl: DEMO_SIGNATURES[staffId], signerName: staffNameOf(staffId) ?? ev.signerName }
      : { ...ev, signerName: isLegacyName(ev.signerName) ? personNameOf(ev.signerName) : ev.signerName }
  })

  /* 2-4 신체제재 기록의 '제재자'는 id가 아니라 손으로 적는 이름 칸이다 */
  const records = { ...(renamed.records ?? {}) }
  if (Array.isArray(records['m-2-4'])) {
    records['m-2-4'] = records['m-2-4'].map((r) => ({
      ...r,
      values: r.values && isLegacyName(r.values.by) ? { ...r.values, by: personNameOf(r.values.by) } : r.values,
    }))
  }

  const committee = renamed.committee?.map((m) => ({
    ...m,
    name: m.staffId && staffNameOf(m.staffId) ? staffNameOf(m.staffId)! : isLegacyName(m.name) ? personNameOf(m.name) : m.name,
  }))

  return { ...renamed, v: 32, residents, staff, signatures, committee, records }
}

/** 수급자 정보(1-1)의 등급·본인부담률을 계약서(1-1-1)에 맞춘다 — 한 곳에서 읽고 한 곳에서 고친다 */
function syncResidentTerms(s: AppState): AppState {
  if (!s.contracts) return s
  let touched = false
  const contracts: typeof s.contracts = { ...s.contracts }
  ;(s.residents ?? []).forEach((r) => {
    const c = contracts[r.id]
    if (!c) return
    const rate = String(r.copayRate ?? 20)
    const gradeChanged = c.grade !== r.grade
    if (!gradeChanged && String(c.copayRate) === rate) return
    contracts[r.id] = {
      ...c,
      copayRate: rate,
      grade: r.grade,
      ...(gradeChanged ? { dailyFee: String(feeOfGrade(r.grade).daily), daysPerMonth: String(feeOfGrade(r.grade).days) } : {}),
    }
    touched = true
  })
  return touched ? { ...s, contracts } : s
}

/**
 * 직원 전자서명이 비어 있으면 시제품 기본 사인(필기체)으로 채운다.
 *  · 이미 있는 서명(본인이 휴대폰에서 직접 그린 서명 포함)은 절대 덮어쓰지 않는다.
 *  · 저장본을 가진 브라우저도 새로고침만 하면 전 직원 서명으로 바로 시험할 수 있다.
 */
export function ensureStaffSignatures(s: AppState): AppState {
  const base = s.signatures ?? {}
  const signatures: typeof base = { ...base }
  const staff: Staff[] = []
  let touchedStaff = false
  for (const st of s.staff ?? []) {
    const key = `staff:${st.id}`
    const url = DEMO_SIGNATURES[st.id]
    if (!base[key]?.dataUrl && url) {
      signatures[key] = {
        key,
        kind: 'staff',
        signerId: st.id,
        signerName: st.name,
        dataUrl: url,
        signedAt: new Date().toISOString(),
        device: '모바일 터치 · 시제품 기본 서명',
      }
      if (!st.signDone) {
        staff.push({ ...st, signDone: true })
        touchedStaff = true
        continue
      }
    }
    staff.push(st)
  }
  if (Object.keys(signatures).length === Object.keys(base).length && !touchedStaff) return s
  return { ...s, signatures, staff }
}

/* 저장본을 최신 구조로 올리는 공통 경로 — 첫 화면 불러오기와 [저장본 관리]의 불러오기가 함께 쓴다 */
/*
 * v32 저장본을 v33로 올린다 — 시연 수급자 「어10 김상우」(김상규 어르신 원자료 비식별 이식)를 더한다.
 *  · 이미 어10이 있는 저장본(새로 시작한 브라우저)은 건드리지 않는다.
 *  · 기존 어르신·기록은 그대로 두고, 어10의 칸만 seed에서 복사해 넣는다(키가 어10을 가리키는 것만).
 */
export function migrateV32(parsed: AppState): AppState {
  const ID = DEMO10_ID
  if ((parsed.residents ?? []).some((r) => r.id === ID)) return { ...parsed, v: 33 }
  const seed = buildSeed()
  const r10 = seed.residents.find((r) => r.id === ID)
  if (!r10) return { ...parsed, v: 33 }

  /** 키가 어10을 가리키는가 — '어10' · '어10|x' · 'x|어10' · 'guardian:어10:…' */
  const refs = (k: string) => k === ID || k.split('|').includes(ID) || k.includes(`:${ID}:`)
  const mergeMap = <T,>(cur: Record<string, T> | undefined, add: Record<string, T> | undefined) => {
    const out = { ...(cur ?? {}) }
    for (const [k, v] of Object.entries(add ?? {})) if (refs(k) && !(k in out)) out[k] = v
    return out
  }

  /* 메뉴 기록 — 어10의 줄만 id 중복 없이 덧붙인다 */
  const records = { ...(parsed.records ?? {}) }
  for (const [k, rows] of Object.entries(seed.records ?? {})) {
    const add = (rows ?? []).filter((r) => r.rid === ID || String(r.id).includes(ID) || String(r.values?.rid ?? '') === ID)
    if (!add.length) continue
    const cur = records[k] ?? []
    const ids = new Set(cur.map((x) => x.id))
    const more = add.filter((x) => !ids.has(x.id))
    if (more.length) records[k] = [...cur, ...more]
  }

  /* 상담일지 — 어10 상담만 덧붙인다 */
  const counsel = [...(parsed.counsel ?? [])]
  for (const c of seed.counsel ?? []) {
    if (c.rid === ID && !counsel.some((x) => x.id === c.id)) counsel.push(c)
  }

  /* 가정통신문 수신 확인 명단 — 새 어르신 줄을 더한다 */
  const letters = (parsed.letters ?? []).map((l) => {
    const receipts = l.receipts ?? []
    if (receipts.some((x) => x.rid === ID)) return l
    const fromSeed = (seed.letters ?? []).find((x) => x.id === l.id)?.receipts?.find((x) => x.rid === ID)
    return fromSeed ? { ...l, receipts: [...receipts, fromSeed] } : l
  })

  /* 입·퇴소·계약갱신 대장 — 어10의 입소·계약갱신 기록만 덧붙인다 */
  const admissions = [...(parsed.admissions ?? [])]
  for (const a of seed.admissions ?? []) {
    if (a.rid === ID && !admissions.some((x) => x.id === a.id)) admissions.push(a)
  }

  return {
    ...parsed,
    v: 33,
    residents: [...(parsed.residents ?? []), r10],
    assessments: mergeMap(parsed.assessments, seed.assessments),
    plans: mergeMap(parsed.plans, seed.plans),
    results: mergeMap(parsed.results, seed.results),
    care: mergeMap(parsed.care, seed.care),
    careStatus: mergeMap(parsed.careStatus, seed.careStatus),
    careWriters: mergeMap(parsed.careWriters, seed.careWriters),
    careDiet: mergeMap(parsed.careDiet, seed.careDiet),
    careOral: mergeMap(parsed.careOral, seed.careOral),
    careExcretion: mergeMap(parsed.careExcretion, seed.careExcretion),
    carePosition: mergeMap(parsed.carePosition, seed.carePosition),
    positionGuides: mergeMap(parsed.positionGuides, seed.positionGuides),
    medPlans: mergeMap(parsed.medPlans, seed.medPlans),
    medMonths: mergeMap(parsed.medMonths, seed.medMonths),
    nurse: mergeMap(parsed.nurse, seed.nurse),
    nurseWeek: mergeMap(parsed.nurseWeek, seed.nurseWeek),
    annuals: mergeMap(parsed.annuals, seed.annuals),
    preadm: mergeMap(parsed.preadm, seed.preadm),
    contracts: mergeMap(parsed.contracts, seed.contracts),
    billing: mergeMap(parsed.billing, seed.billing),
    cms: mergeMap(parsed.cms, seed.cms),
    certDocs: mergeMap(parsed.certDocs, seed.certDocs),
    guardianConsents: mergeMap(parsed.guardianConsents, seed.guardianConsents),
    signatures: mergeMap(parsed.signatures, seed.signatures),
    docSigns: mergeMap(parsed.docSigns, seed.docSigns),
    closings: mergeMap(parsed.closings, seed.closings),
    evalFormFills: mergeMap(parsed.evalFormFills, seed.evalFormFills),
    records,
    counsel,
    letters,
    admissions,
  }
}

/*
 * v33 저장보을 v34로 올린다 — 2-1 요양급여제공기록의 「건강 및 간호관리」 작성자 서명을
 *  건호조무사(및 대표·시설장)만 하도록 바꾸면서, 건호조무사가 2-1을 열어 서명할 수 있게
 *  그 직책의 care 칸에 열람(view)·서명(sign)만 보탠다.
 *  · 이미 준 쓰기·수정 등 다른 칸은 건드리지 않는다(대표가 5-4에서 조정한 값을 지킨다).
 */
export function migrateV33(parsed: AppState): AppState {
  const m = ensureMatrix(parsed.permMatrix)
  const cur = m.care?.['간호조무사']
  m.care = {
    ...(m.care ?? {}),
    간호조무사: {
      view: true,
      write: cur?.write ?? false,
      editOwn: cur?.editOwn ?? false,
      editAny: cur?.editAny ?? false,
      del: cur?.del ?? false,
      sign: true,
    },
  }
  return { ...parsed, v: 34, permMatrix: m }
}

/**
 * v34 → v35 — 시제품 기본 직원의 아이디를 성함 그대로 바꿄다.
 *  · 예전 저장본의 staff01~07은 외우기 어려워, 현장(50~70대)에서 그대로 쓰기 힘들다.
 *  · 손대지 않은 **기본값**이면서 그 성함의 본인일 때만 바꾸고, 이미 바꿔 둔 아이디는 건드리지 않는다.
 *  · 예전 아이디(staff01…)도 로그인에서 성함으로 이어 준다(lib/accounts.legacyStaffOf).
 */
const LEGACY_STAFF_ID: Record<string, string> = {
  staff01: '김병조',
  staff02: '이상훈',
  staff03: '김미숙',
  staff04: '이영자',
  staff05: '박선미',
  staff06: '최은정',
  staff07: '한정희',
}

export function migrateV34(parsed: AppState): AppState {
  const key = (v?: string) => (v ?? '').replace(/\s+/g, '').toLowerCase()
  const all = parsed.staff ?? []
  const staff = all.map((s) => {
    const to = LEGACY_STAFF_ID[key(s.loginId)]
    if (!to) return s
    if (key(s.name) !== key(to)) return s
    /* 이미 그 성함을 아이디로 쓰는 직원이 있으면 겹치지 않게 그대로 둔다 */
    if (all.some((o) => o.id !== s.id && key(o.loginId) === key(to))) return s
    return { ...s, loginId: to }
  })
  const joinReqs = (parsed.joinReqs ?? []).map((r) =>
    key(r.loginId) === 'staff11' && key(r.name) === key('최지영') ? { ...r, loginId: '최지영' } : r,
  )
  return { ...parsed, v: 35, staff, joinReqs }
}

export function finalizeState(p: AppState): AppState {
  let next = alignStaffRoles(p)
  if ((next.v ?? 0) < 35) next = migrateV34(next)
  if ((next.v ?? 0) < 16) next = migrateV15(next)
  if ((next.v ?? 0) < 17) next = migrateV16(next)
  if ((next.v ?? 0) < 18) next = migrateV17(next)
  if ((next.v ?? 0) < 19) next = migrateV18(next)
  if ((next.v ?? 0) < 20) next = migrateV19(next)
  if ((next.v ?? 0) < 21) next = migrateV20(next)
  if ((next.v ?? 0) < 22) next = migrateV21(next)
  if ((next.v ?? 0) < 23) next = migrateV22(next)
  if ((next.v ?? 0) < 24) next = migrateV23(next)
  if ((next.v ?? 0) < 25) next = migrateV24(next)
  if ((next.v ?? 0) < 26) next = migrateV25(next)
  if ((next.v ?? 0) < 27) next = migrateV26(next)
  if ((next.v ?? 0) < 28) next = migrateV27(next)
  if ((next.v ?? 0) < 29) next = migrateV28(next)
  if ((next.v ?? 0) < 30) next = migrateV29(next)
  if ((next.v ?? 0) < 31) next = migrateV30(next)
  if ((next.v ?? 0) < 32) next = migrateV31(next)
  if ((next.v ?? 0) < 33) next = migrateV32(next)
  if ((next.v ?? 0) < 34) next = migrateV33(next)
  /* 본인부담률·등급은 수급자 정보(1-1)가 기준 — 계약서(1-1-1)·본인부담금(6번)이 다른 숫자를
   * 보이지 않도록 저장본을 읽을 때마다 한 번 맞춰 둔다. */
  next = syncResidentTerms(next)
  /* 비급여 세부 항목(식사재료비·상급침실료·이·미용비·간식비·기타)을 읽고 ⑧ 비급여 계를 다시 맞춘다 */
  next = {
    ...next,
    contracts: Object.fromEntries(
      Object.entries(next.contracts ?? {}).map(([rid, c]) => [rid, withExtraTerms(c, next.residents.find((r) => r.id === rid)?.room)]),
    ),
  }
  /* 회원 번호·기관 유형·사업체(기관기호)는 저장본이 오래되어도 읽을 때마다 맞춘다 */
  if (next.hq?.members) next = { ...next, hq: ensureHqData({ ...next.hq, members: normalizeMembers(next.hq.members), service: next.hq.service ?? seedService() }) }
  next = ensureOrgs(next)
  /* 7-2 요양급여 수가설정·7-3 건물 및 생활실 설정 — 없으면 기본값으로 채운다.
   * 1-1 기본정보(호실)·6번 본인부담금이 이 두 값을 읽어 비급여를 자동 산정한다. */
  next = {
    ...next,
    feeTable: ensureFeeTable(next.feeTable),
    rooms: ensureRooms(next.rooms, next.records?.['m-9-2'], next.residents),
  }
  /* 입소 시 제공문서·서약·동의서 표준 목록(초상권·응급이송·CCTV 포함)에 저장본을 맞춘다 */
  next = {
    ...next,
    residents: (next.residents ?? []).map(ensureDocs),
    orgData: Object.fromEntries(
      Object.entries(next.orgData ?? {}).map(([k, v]) => [k, { ...v, residents: (v.residents ?? []).map(ensureDocs) }]),
    ),
  }
  return ensureCommitteeSignatures(ensureStaffSignatures(withCareSheets(normalizeStaff(next))))
}

/** 이번에 화면을 열면서 어떤 저장본을 읽었는지 — [저장본 관리]와 첫 화면 안내가 쓴다 */
export interface LoadReport {
  /** 이 브라우저에 저장본이 없어 시연용 기본 자료로 시작했는가 */
  fresh: boolean
  /** 예전 버전 저장본을 옮겨 왔다면 그 저장 키 */
  from?: string
  /** 읽은 저장본의 버전 */
  version: number
  /** 기록 저장 시각(settings.lastSaved) */
  savedAt?: string
  residents: number
  records: number
}

let LOAD_REPORT: LoadReport = { fresh: true, version: 0, residents: 0, records: 0 }

export const lastLoadReport = (): LoadReport => LOAD_REPORT

/** 저장본 한 개의 요약 — 목록에 저장 시각·자료 수를 보여 준다(깨진 값은 건너뛴다) */
function summarize(key: string, parsed: AppState): LoadReport {
  return {
    fresh: false,
    from: key,
    version: parsed.v ?? 0,
    savedAt: parsed.settings?.lastSaved,
    residents: parsed.residents?.length ?? 0,
    records: Object.values(parsed.records ?? {}).reduce((a, rows) => a + (rows?.length ?? 0), 0),
  }
}

/** localStorage에 남아 있는 케어온 저장본 목록 — [저장본 관리] 창 */
export function storedSnapshots(): { key: string; bytes: number; report: LoadReport }[] {
  const out: { key: string; bytes: number; report: LoadReport }[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith('areumdaun-care-')) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      try {
        const parsed = JSON.parse(raw) as AppState
        if (!usable(parsed)) continue
        out.push({ key, bytes: raw.length, report: summarize(key, parsed) })
      } catch {
        /* 깨진 저장본은 목록에 넣지 않는다 */
      }
    }
  } catch {
    /* localStorage를 못 쓰는 환경 */
  }
  return out.sort((a, b) => (b.report.savedAt ?? '').localeCompare(a.report.savedAt ?? ''))
}

/** 원하는 저장본 하나를 지금 화면으로 불러온다(같은 이관 경로를 태운다) */
export function readStoredState(key: string): AppState | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AppState
    if (!usable(parsed)) return null
    return finalizeState(parsed)
  } catch {
    return null
  }
}

function load(): AppState {
  /* 저장본을 읽을 때마다 '어떤 저장본을 읽었는지'를 남긴다 — [저장본 관리]와 첫 화면 안내 */
  const take = (key: string, state: AppState): AppState => {
    const next = finalizeState(state)
    LOAD_REPORT = { ...summarize(key, state), fresh: false, version: next.v ?? 0 }
    return next
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      /* 저장 키는 v33이지만, 시연용 새 저장본(buildSeed)은 v31로 적힌다 — v31 이상이면 읽어
       * finalizeState가 v33까지 올린다. (예전에는 v33이 아니면 통째로 버려 새로고침마다
       * 5-6에서 등록한 운영위원·서명 같은 기록이 사라졌다.) */
      if (parsed && (parsed.v ?? 0) >= 31 && usable(parsed)) return take(STORAGE_KEY, parsed)
    }
    const v32 = localStorage.getItem(LEGACY_V32)
    if (v32) {
      const parsed = JSON.parse(v32) as AppState
      if (parsed && parsed.v === 32 && usable(parsed)) return take(LEGACY_V32, migrateV32(parsed))
    }
    const v31 = localStorage.getItem(LEGACY_V31)
    if (v31) {
      const parsed = JSON.parse(v31) as AppState
      if (parsed && parsed.v === 31 && usable(parsed)) return take(LEGACY_V31, migrateV31(parsed))
    }
    const v30 = localStorage.getItem(LEGACY_V30)
    if (v30) {
      const parsed = JSON.parse(v30) as AppState
      if (parsed && parsed.v === 30 && usable(parsed)) return take(LEGACY_V30, migrateV30(parsed))
    }
    const v29 = localStorage.getItem(LEGACY_V29)
    if (v29) {
      const parsed = JSON.parse(v29) as AppState
      if (parsed && parsed.v === 29 && usable(parsed)) return take(LEGACY_V29, migrateV29(parsed))
    }
    const v28 = localStorage.getItem(LEGACY_V28)
    if (v28) {
      const parsed = JSON.parse(v28) as AppState
      if (parsed && parsed.v === 28 && usable(parsed)) return take(LEGACY_V28, migrateV28(parsed))
    }
    const v27 = localStorage.getItem(LEGACY_V27)
    if (v27) {
      const parsed = JSON.parse(v27) as AppState
      if (parsed && parsed.v === 27 && usable(parsed)) return take(LEGACY_V27, migrateV27(parsed))
    }
    const v26 = localStorage.getItem(LEGACY_V26)
    if (v26) {
      const parsed = JSON.parse(v26) as AppState
      if (parsed && parsed.v === 26 && usable(parsed)) return take(LEGACY_V26, migrateV26(parsed))
    }
    const v25 = localStorage.getItem(LEGACY_V25)
    if (v25) {
      const parsed = JSON.parse(v25) as AppState
      if (parsed && parsed.v === 25 && usable(parsed)) return take(LEGACY_V25, migrateV25(parsed))
    }
    const v24 = localStorage.getItem(LEGACY_V24)
    if (v24) {
      const parsed = JSON.parse(v24) as AppState
      if (parsed && parsed.v === 24 && usable(parsed)) return take(LEGACY_V24, migrateV24(parsed))
    }
    const v23 = localStorage.getItem(LEGACY_V23)
    if (v23) {
      const parsed = JSON.parse(v23) as AppState
      if (parsed && parsed.v === 23 && usable(parsed)) return take(LEGACY_V23, migrateV23(parsed))
    }
    const v22 = localStorage.getItem(LEGACY_V22)
    if (v22) {
      const parsed = JSON.parse(v22) as AppState
      if (parsed && parsed.v === 22 && usable(parsed)) return take(LEGACY_V22, migrateV22(parsed))
    }
    const v21 = localStorage.getItem(LEGACY_V21)
    if (v21) {
      const parsed = JSON.parse(v21) as AppState
      if (parsed && parsed.v === 21 && usable(parsed)) return take(LEGACY_V21, migrateV21(parsed))
    }
    const v20 = localStorage.getItem(LEGACY_V20)
    if (v20) {
      const parsed = JSON.parse(v20) as AppState
      if (parsed && parsed.v === 20 && usable(parsed)) return take(LEGACY_V20, migrateV20(parsed))
    }
    const v19 = localStorage.getItem(LEGACY_V19)
    if (v19) {
      const parsed = JSON.parse(v19) as AppState
      if (parsed && parsed.v === 19 && usable(parsed)) return take(LEGACY_V19, parsed)
    }
    const v18 = localStorage.getItem(LEGACY_V18)
    if (v18) {
      const parsed = JSON.parse(v18) as AppState
      if (parsed && parsed.v === 18 && usable(parsed)) return take(LEGACY_V18, parsed)
    }
    const v17 = localStorage.getItem(LEGACY_V17)
    if (v17) {
      const parsed = JSON.parse(v17) as AppState
      if (parsed && parsed.v === 17 && usable(parsed)) return take(LEGACY_V17, parsed)
    }
    const v16 = localStorage.getItem(LEGACY_V16)
    if (v16) {
      const parsed = JSON.parse(v16) as AppState
      if (parsed && parsed.v === 16 && usable(parsed)) return take(LEGACY_V16, migrateV16(parsed))
    }
    const v15 = localStorage.getItem(LEGACY_V15)
    if (v15) {
      const parsed = JSON.parse(v15) as AppState
      if (parsed && parsed.v === 15 && usable(parsed)) return take(LEGACY_V15, migrateV15(parsed))
    }
    const v14 = localStorage.getItem(LEGACY_V14)
    if (v14) {
      const parsed = JSON.parse(v14) as AppState
      if (parsed && parsed.v === 14 && usable(parsed)) return take(LEGACY_V14, migrateV14(alignStaffRoles(parsed)))
    }
    const v13 = localStorage.getItem(LEGACY_V13)
    if (v13) {
      const parsed = JSON.parse(v13) as AppState
      if (parsed && parsed.v === 13 && usable(parsed)) return take(LEGACY_V13, finalizeState(alignStaffRoles(migrateV13(parsed))))
    }
    const v12 = localStorage.getItem(LEGACY_V12)
    if (v12) {
      const parsed = JSON.parse(v12) as AppState
      if (parsed && parsed.v === 12 && usable(parsed)) return take(LEGACY_V12, finalizeState(alignStaffRoles(migrateV12(parsed))))
    }
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      const parsed = JSON.parse(legacy) as AppState
      if (parsed && parsed.v === 11 && usable(parsed)) return take(LEGACY_KEY, finalizeState(alignStaffRoles(migrateV12(migrateV11(parsed)))))
    }
    const v10 = localStorage.getItem(LEGACY_V10)
    if (v10) {
      const parsed = JSON.parse(v10) as AppState
      if (parsed && parsed.v === 10 && usable(parsed)) return take(LEGACY_V10, finalizeState(alignStaffRoles(migrateV12(migrateV11(migrateV10(parsed))))))
    }
    const v9 = localStorage.getItem(LEGACY_V9)
    if (v9) {
      const parsed = JSON.parse(v9) as AppState
      if (parsed && parsed.v === 9 && usable(parsed)) return take(LEGACY_V9, finalizeState(alignStaffRoles(migrateV12(migrateV11(migrateV10(migrateV9(parsed)))))))
    }
    const v8 = localStorage.getItem(LEGACY_V8)
    if (v8) {
      const parsed = JSON.parse(v8) as AppState
      if (parsed && parsed.v === 8 && usable(parsed)) return take(LEGACY_V8, finalizeState(alignStaffRoles(migrateV12(migrateV11(migrateV10(migrateV9(migrateV8(parsed))))))))
    }
  } catch {
    /* 손상된 저장값은 새로 만든다 */
  }
  const fresh = ensureOrgs(buildSeed())
  LOAD_REPORT = {
    fresh: true,
    version: fresh.v ?? 0,
    residents: fresh.residents?.length ?? 0,
    records: Object.values(fresh.records ?? {}).reduce((a, rows) => a + (rows?.length ?? 0), 0),
  }
  return fresh
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => load())
  const [screen, setScreen] = useState<ScreenKey>('home')
  const [tabs, setTabs] = useState<ScreenKey[]>(['home'])
  const [rid, setRid] = useState('어2')
  const [focus, setFocus] = useState<FocusIntent | null>(null)
  const [railOpen, setRailOpen] = useState(true)
  const [lastSaved, setLastSaved] = useState('')
  /* 화면을 열 때 읽은 저장본 정보 — 첫 방문인지, 예전 버전을 이관했는지 */
  const [loadReport] = useState<LoadReport>(() => lastLoadReport())
  const [flash, setFlash] = useState('')
  const [printNode, setPrintNode] = useState<ReactNode | null>(null)
  const [search, setSearch] = useState('')
  const [tabHint, setTabHint] = useState<string | null>(null)
  const [reason, setReason] = useState<ReasonOpts | null>(null)
  const askReason = useCallback((opts: ReasonOpts) => setReason(opts), [])
  const closeReason = useCallback(() => setReason(null), [])
  const timer = useRef<number | null>(null)
  const snapshot = useRef<string | null>(null)
  const stateRef = useRef(state)
  const sweepTimer = useRef<number | null>(null)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  const today = useMemo(() => todayISO(), [])

  /* ── 브라우저 뒤로가기 연동 ────────────────────────────────
   * 화면 이동은 history에 쌓고, popstate 복원은 '적용만' 한다(다시 쌓지 않음).
   * ──────────────────────────────────────────────────────── */
  const screenRef = useRef<ScreenKey>(screen)
  useEffect(() => {
    screenRef.current = screen
  }, [screen])
  const restoreScreen = useCallback((key: ScreenKey) => {
    if (key === screenRef.current) return
    screenRef.current = key
    setScreen(key)
    setTabs((prev) => (prev.includes(key) ? prev : [...prev, key]))
  }, [])
  useEffect(() => {
    initHistoryNav({ getScreen: () => screenRef.current, applyScreen: restoreScreen })
  }, [restoreScreen])

  useEffect(() => {
    let alive = true
    const write = async () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
        if (alive) setLastSaved(nowStamp())
      } catch {
        /* localStorage(약 5MB)가 가득 찼다 — 남은 data: 첨부를 IndexedDB 로 옮겨
         * 가벼운 참조만 남긴 뒤 다시 저장한다. 그래도 안 되면 사진·PDF 를 줄이라고 알린다. */
        const res = await offloadInlineAttachments(state)
        if (!alive) return
        if (res.moved) {
          setState((prev) => (prev === state ? res.state : prev))
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(res.state))
            if (alive) setLastSaved(nowStamp())
            setFlash(`${res.moved}개의 첨부를 IndexedDB 저장소로 옮겨 저장했습니다.`)
          } catch {
            setFlash('브라우저 저장 공간이 부족해 일부 기록이 저장되지 않았습니다. 사진·PDF 첨부를 줄여 주세요.')
          }
        } else {
          setFlash('브라우저 저장 공간이 부족해 저장하지 못했습니다. 사진·PDF 첨부를 줄여 주세요.')
        }
      }
      /* 참조가 사라진 첨부 파일은 조용히 정리한다(방금 올린 파일은 1시간 유예) */
      if (sweepTimer.current) window.clearTimeout(sweepTimer.current)
      sweepTimer.current = window.setTimeout(() => {
        void sweepAttachments(attachKeysIn(stateRef.current))
      }, 20000)
    }
    void write()
    return () => {
      alive = false
    }
  }, [state, setFlash])

  /* 예전 저장본의 data: 첨부(사진·PDF)를 처음 한 번 IndexedDB 로 옮긴다
   * — 상태에는 `idb:<key>` 참조만 남아 localStorage 5MB 한계에서 자유로워진다. */
  useEffect(() => {
    let alive = true
    void (async () => {
      const cur = stateRef.current
      const res = await offloadInlineAttachments(cur)
      if (!alive || !res.moved) return
      setState((prev) => (prev === cur ? res.state : prev))
      setFlash(`${res.moved}개의 예전 첨부를 IndexedDB 저장소로 옮겼습니다.`)
      void sweepAttachments(attachKeysIn(res.state))
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* 로그인한 사람이 바뀌면 첫 화면(일일 현황)으로 — 앞사람이 보던 화면·탭이 남지 않게 */
  const sessionUser = state.session?.userId ?? ''
  const prevUser = useRef(sessionUser)
  useEffect(() => {
    if (prevUser.current === sessionUser) return
    prevUser.current = sessionUser
    screenRef.current = 'home'
    setScreen('home')
    setTabs(['home'])
    replaceScreen('home')
  }, [sessionUser])

  useEffect(() => {
    if (!flash) return
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setFlash(''), 2800)
  }, [flash])

  const update = useCallback((fn: (draft: AppState) => void) => {
    setState((prev) => {
      const draft: AppState = JSON.parse(JSON.stringify(prev))
      fn(draft)
      draft.settings.lastSaved = nowStamp()
      /* 원격 지원 중의 저장·수정은 감사로그에 남긴다 — 같은 화면은 1분에 한 줄로 묶는다 */
      const remote = draft.hq?.remote
      if (remote) {
        const started = new Date(remote.startedAt.replace(' ', 'T')).getTime()
        /* 첫 화면(홈)은 기록 화면이 아니므로 수정 기록을 남기지 않는다 */
        if (Date.now() - started > 3000 && screenRef.current !== 'home') {
          const screen = screenRef.current
          const last = draft.hq?.audit?.[draft.hq.audit.length - 1]
          const same = last && last.action === '원격 수정' && last.screen === screen && Date.now() - new Date(last.at.replace(' ', 'T')).getTime() < 60000
          if (!same) {
            const member = draft.hq?.members.find((m) => m.id === remote.memberId)
            draft.hq?.audit.push({
              id: `au${Date.now()}`,
              at: nowStamp(),
              actor: draft.hq?.session?.name ?? '본사 운영자',
              memberId: remote.memberId,
              memberName: member?.name,
              action: '원격 수정',
              detail: `${screen} 화면에서 기록을 저장·수정했습니다.`,
              screen,
            })
            if (draft.hq && draft.hq.audit.length > 500) draft.hq.audit = draft.hq.audit.slice(-500)
          }
        }
      }
      return draft
    })
  }, [])

  /** 수정 모드 진입 시점의 저장본을 떠 둔다 — [취소]는 이 시점으로 되돌린다. */
  const beginEdit = useCallback(() => {
    setState((prev) => {
      snapshot.current = JSON.stringify(prev)
      return prev
    })
  }, [])

  const cancelEdit = useCallback(() => {
    const raw = snapshot.current
    snapshot.current = null
    if (!raw) return
    try {
      const snap = JSON.parse(raw) as AppState
      /* 서명은 기록 수정과 별개인 증빙이다 — [취소]로도 지워지지 않게 지금 서명 기록을 그대로 살린다 */
      setState((prev) => ({ ...snap, docSigns: prev.docSigns ?? snap.docSigns, signatures: prev.signatures ?? snap.signatures }))
    } catch {
      /* 손상된 스냅샷은 무시한다 */
    }
  }, [])

  /** 기관기호 전환 — 지금 기록은 지금 사업체에 저장하고 옮겨 갈 사업체 기록을 연다 */
  const switchOrg = useCallback(
    (orgId: string) => {
      const target = state.orgs?.find((o) => o.id === orgId)
      if (!target) return
      const snap = state.orgData?.[orgId]
      const first = (snap?.residents ?? state.residents).find((r) => r.status !== '퇴소')?.id
      setState((prev) => {
        const draft: AppState = JSON.parse(JSON.stringify(prev))
        if (!switchOrgData(draft, orgId)) return prev
        draft.settings.lastSaved = nowStamp()
        return draft
      })
      if (first) setRid(first)
      setFlash(`${target.name} · ${orgTypeShort(target.type)} · ${orgCodeText(target.code)} 기관기호로 전환했습니다. 수급자·기록·평가지표가 이 사업체 기준으로 열립니다.`)
    },
    [state],
  )

  const reset = useCallback(() => {
    const fresh = ensureOrgs(buildSeed())
    setState(fresh)
    setRid('어2')
    screenRef.current = 'home'
    setScreen('home')
    setTabs(['home'])
    replaceScreen('home')
    setFlash('초기 더미 데이터로 되돌렸습니다.')
    try {
      sessionStorage.removeItem('areumdaun-firstrun-dismissed')
    } catch {
      /* 저장소를 못 쓰는 환경 */
    }
  }, [])

  /* 다른 버전·백업 저장본 불러오기 — 같은 이관 경로(finalizeState)를 태운다 */
  const restoreStored = useCallback((key: string) => {
    const next = readStoredState(key)
    if (!next) {
      setFlash('그 저장본을 읽지 못했습니다. 파일이 손상됐거나 형식이 다릅니다.')
      return false
    }
    setState(next)
    const first = next.residents?.find((r) => r.id === rid)?.id ?? next.residents?.[0]?.id
    if (first) setRid(first)
    screenRef.current = 'home'
    setScreen('home')
    setTabs(['home'])
    replaceScreen('home')
    setFlash(`저장본을 불러왔습니다 — ${next.residents?.length ?? 0}명 · 기록 ${Object.values(next.records ?? {}).reduce((a, rows) => a + (rows?.length ?? 0), 0)}건.`)
    return true
  }, [rid])

  /* 지금 상태를 JSON 파일로 내려받기 — 다른 PC로 옮길 때".json을 보관한다 */
  const exportBackup = useCallback(() => {
    try {
      const blob = new Blob([JSON.stringify(stateRef.current, null, 1)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `careon-backup-${todayISO()}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      setFlash('지금 저장본을 careon-backup 파일로 내려받았습니다.')
    } catch {
      setFlash('저장본 파일을 만들지 못했습니다. 브라우저 저장공간을 확인해 주세요.')
    }
  }, [])

  const go = useCallback((key: ScreenKey) => {
    /* 통합 화면으로 들어오면 그 화면의 가로 탭을 연다 — go('binder-3') → 1-1 편철의 1-1-3 탭 */
    const hint = SCREEN_TAB_HINT[key]
    if (hint) setTabHint(hint)
    /* 메뉴에서 없앤 화면은 개인 편철의 해당 단계로 — 탭이 두 개로 갈라지지 않게 여기서 바꾼다 */
    key = SCREEN_ALIAS[key] ?? key
    if (key !== screenRef.current) {
      screenRef.current = key
      setScreen(key)
      setTabs((prev) => (prev.includes(key) ? prev : [...prev, key]))
      pushScreen(key)
    } else {
      setScreen(key)
      setTabs((prev) => (prev.includes(key) ? prev : [...prev, key]))
    }
  }, [])

  const closeTab = useCallback((key: ScreenKey) => {    setTabs((prev) => {
      if (prev.length <= 1) return prev
      const next = prev.filter((t) => t !== key)
      if (key === screenRef.current) {
        const to = next[next.length - 1] ?? 'home'
        screenRef.current = to
        setScreen(to)
        /* 탭을 닫아 옮겨간 화면은 '되돌아갈 곳'이 아니라 현재 위치다 */
        replaceScreen(to)
      }
      return next
    })
  }, [])

  const printDoc = useCallback((node: ReactNode) => {
    setPrintNode(node)
    window.setTimeout(() => window.print(), 120)
  }, [])

  const focusOn = useCallback(
    (i: Omit<FocusIntent, 'at'>) => {
      setRid(i.rid)
      setFocus({ ...i, at: Date.now() })
      go(i.screen)
    },
    [go],
  )
  const clearFocus = useCallback(() => setFocus(null), [])

  const value: StoreValue = {
    state,
    update,
    reset,
    lastSaved,
    flash,
    setFlash,
    screen,
    go,
    tabs,
    closeTab,
    rid,
    setRid,
    focus,
    focusOn,
    clearFocus,
    railOpen,
    setRailOpen,
    printNode,
    printDoc,
    beginEdit,
    cancelEdit,
    today,
    search,
    setSearch,
    tabHint,
    setTabHint,
    switchOrg,
    askReason,
    reason,
    closeReason,
    loadReport,
    restoreStored,
    exportBackup,
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): StoreValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('StoreProvider missing')
  return ctx
}

export function useResident() {
  const { state, rid } = useStore()
  return state.residents.find((r) => r.id === rid) ?? state.residents[0]
}

export function useAssessment(residentId: string, year = 2026) {
  const { state } = useStore()
  const rounds = state.assessments[residentId] ?? []
  return rounds.find((a) => a.year === year) ?? rounds[0]
}
