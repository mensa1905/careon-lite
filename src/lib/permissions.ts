import type { AppState, Staff } from './types'

/* ────────────────────────────────────────────────────────────
 * 직책별 권한 — 문서(화면) × 직책 × [열람/작성/수정/삭제/서명]
 *  · 작성(write)  : 새 문서를 처음 만드는 권한 ([작성하기])
 *  · 수정(edit)   : 이미 저장된 기록을 고치는 권한 ([수정]) — 본인 것/타인 것 분리
 *  · 삭제(del)    : 저장된 기록을 지우는 권한
 *  · 서명(sign)   : 서명란에 자기 서명을 넣는 권한
 * 최초 배정은 최소 권한 원칙이며, 대표(원장)와 권한을 받은 시설장이
 * 5-4 권한 설정에서 문서별·직책별로 켜고 끈다(기관마다 담당이 다르기 때문).
 * ──────────────────────────────────────────────────────────── */

export const ROLES = ['대표', '시설장', '사회복지사', '간호조무사', '물리치료사', '요양보호사', '조리원', '운전원'] as const
export type Role = (typeof ROLES)[number]

/** 화면에 보이는 직책 이름 — 저장값은 '대표'로 두고 표시만 원장을 함께 쓴다 */
export function roleLabel(role: string): string {
  return role === '대표' ? '대표(원장)' : role
}

/* ───────── 복수 직책(겸직) ───────── */

/** 직원이 가진 직책 배열 — 예전 저장본의 단일 role도 [role]로 받아 준다. */
export function rolesOfStaff(s?: Staff | null): string[] {
  if (!s) return ['요양보호사']
  const legacy = (s as unknown as { role?: string }).role
  const raw = Array.isArray(s.roles) && s.roles.length ? s.roles : legacy ? [legacy] : []
  const valid = raw.filter((r) => (ROLES as readonly string[]).includes(r))
  return valid.length ? valid : ['요양보호사']
}

/** 직책 배열을 화면 문구로 — ['대표','간호조무사'] → '대표(원장)·간호조무사' */
export function rolesText(roles: string[]): string {
  return roles.map(roleLabel).join('·')
}

/** 직원 한 명의 직책 문구 */
export function rolesTextOf(s?: Staff | null): string {
  return s ? rolesText(rolesOfStaff(s)) : ''
}

/**
 * 이름 뒤에 붙일 직책 — 이름이 직책으로 시작하면 빈 값.
 * 예: 이상훈 → '대표(원장)·간호조무사', 김미숙 → '요양보호사'
 */
export function rolesSuffixOf(s?: Staff | null): string {
  if (!s) return ''
  const list = rolesOfStaff(s)
  const flat = (v: string) => v.replace(/\s/g, '')
  /* 이름이 첫 직책으로 시작하면 그 직책은 이름에서 이미 읽히므로 뺀다(예: '조리원1') */
  const rest = list.filter((r, i) => !(i === 0 && flat(s.name).startsWith(flat(roleLabel(r)))))
  return rest.length ? rolesText(rest) : ''
}

/**
 * 이름과 직책을 한 줄로 — 예: '이상훈 · 대표(원장)·간호조무사', '한정희 · 조리원'
 */
export function staffLabel(s?: Staff | null): string {
  if (!s) return ''
  const tail = rolesSuffixOf(s)
  return tail ? `${s.name} · ${tail}` : s.name
}

/** 그 직원이 그 직책을 가졌는가(겸직 포함) */
export function hasRole(s: Staff | undefined | null, role: string): boolean {
  return rolesOfStaff(s).includes(role)
}

export interface Perm {
  /** 열람 — 메뉴를 열어 내용을 본다 */
  view: boolean
  /** 작성 — 새 문서를 처음 만든다 */
  write: boolean
  /** 수정 — 본인이 쓴 기록을 고친다 */
  editOwn: boolean
  /** 수정 — 다른 사람이 쓴 기록까지 고친다 */
  editAny: boolean
  /** 삭제 — 저장된 기록을 지운다 (예전 저장본 호환을 위해 선택값) */
  del?: boolean
  /** 서명 — 서명란에 자기 서명을 넣는다 (예전 저장본 호환을 위해 선택값) */
  sign?: boolean
}

export type PermMatrix = Record<string, Record<string, Perm>>

export interface DocDef {
  key: string
  no: string
  label: string
  group: string
}

/** 권한을 나눠 관리하는 서류(화면) 목록 — 5-4 권한 설정의 행 */
export const DOCS: DocDef[] = [
  { key: 'binder', no: '1-1', label: '수급자 개인 편철(정보관리)', group: '수급자' },
  { key: 'basic', no: '1-1', label: '수급자 기본정보·계약(편철)', group: '수급자' },
  { key: 'm-1-2', no: '1-1-4', label: '기초평가 전체 현황', group: '수급자' },
  { key: 'assess', no: '1-1-4', label: '기초평가·욕구사정', group: '수급자' },
  { key: 'plan', no: '1-1-5', label: '급여제공계획', group: '수급자' },
  { key: 'result', no: '1-1-6', label: '급여제공결과평가', group: '수급자' },
  { key: 'counsel', no: '1-4', label: '상담일지', group: '수급자' },
  { key: 'm-1-5', no: '1-5', label: '외출·외박 관리', group: '수급자' },
  { key: 'm-1-6', no: '1-6', label: '가정통신문', group: '수급자' },
  { key: 'm-1-7', no: '1-7', label: '연간 건강현황(보관)', group: '수급자' },
  { key: 'admit', no: '1-3', label: '입·퇴소·계약종료', group: '수급자' },
  { key: 'care', no: '2-1', label: '요양급여제공 기록', group: '요양급여' },
  { key: 'care-diet', no: '2-2', label: '식이형태 및 섭취량', group: '요양급여' },
  { key: 'care-oral', no: '2-3', label: '구강관리', group: '요양급여' },
  { key: 'care-excretion', no: '2-4', label: '배설관찰기록', group: '요양급여' },
  { key: 'care-bath', no: '2-5', label: '목욕기록', group: '요양급여' },
  { key: 'care-position', no: '2-6', label: '체위변경기록', group: '요양급여' },
  { key: 'care-night', no: '2-7', label: '야간 순찰 기록', group: '요양급여' },
  { key: 'closing', no: '2-8', label: '하루 마감', group: '요양급여' },
  { key: 'm-2-4', no: '1-1-3', label: '수급자 제재 기록(서약서·동의서)', group: '수급자' },
  { key: 'm-2-1-2', no: '2-1-2', label: '바이탈·체중 기록', group: '요양급여' },
  { key: 'm-2-3', no: '12-1', label: '목욕일정·제공현황', group: '요양급여' },
  { key: 'nurse', no: '3-1', label: '간호급여제공기록(간호일지)', group: '간호' },
  { key: 'nurse-med', no: '3-2', label: '투약기록', group: '간호' },
  { key: 'nurse-clinic', no: '3-3', label: '의료서비스제공기록', group: '간호' },
  { key: 'nurse-visit', no: '3-3', label: '의료서비스제공기록(예전 키)', group: '간호' },
  { key: 'nurse-pressure', no: '3-4', label: '욕창발생고위험군 관찰기록', group: '간호' },
  { key: 'nurse-foley', no: '3-5', label: '유치도뇨관 관리기록', group: '간호' },
  { key: 'nurse-wound', no: '3-6', label: '욕창발생 관리 및 처치 기록', group: '간호' },
  { key: 'nurse-contagion', no: '3-7', label: '감염병 건강진단', group: '간호' },
  { key: 'nurse-vaccine', no: '3-7-1', label: '예방접종 관리', group: '간호' },
  { key: 'nurse-meddocs', no: '3-8', label: '진단서·혈액검사 등 의료서류', group: '간호' },
  { key: 'nurse-assess', no: '3-9', label: '간호통합사정', group: '간호' },
  { key: 'nurse-fall', no: '3-9-1', label: '낙상위험도 평가(Huhn)', group: '간호' },
  { key: 'nurse-braden', no: '3-9-2', label: '욕창위험도 평가(Braden)', group: '간호' },
  { key: 'nurse-cog', no: '3-9-3', label: '인지기능상태검사(K-MMSE)', group: '간호' },
  { key: 'nurse-need', no: '3-9-4', label: '수급자간호사정', group: '간호' },
  { key: 'm-3-2', no: '12-8', label: '욕창예방 관리(체위변경)', group: '기타' },
  { key: 'm-3-3', no: '12-9', label: '욕창발생 위험 평가', group: '기타' },
  { key: 'm-3-9', no: '12-15', label: '투약관리', group: '기타' },
  { key: 'progRec', no: '5-2', label: '프로그램 제공기록', group: '프로그램' },
  { key: 'progPlan', no: '5-1', label: '프로그램 일정관리', group: '프로그램' },
  { key: 'menu', no: '4-1', label: '주간식단표(보관)', group: '조리실' },
  { key: 'kitchen-daily', no: '4-1', label: '조리실 일일 위생점검', group: '조리실' },
  { key: 'm-6-2', no: '4-2', label: '일일점검(야간보호·위생)', group: '안전·시설' },
  { key: 'm-2-1-4', no: '4-3', label: '식사(간식) 선호도 조사', group: '조리실' },
  { key: 'kitchen-log', no: '4-4', label: '조리실 관리일지', group: '조리실' },
  { key: 'm-6-3', no: '7-1', label: '정기점검', group: '안전·시설' },
  { key: 'm-6-3-1', no: '7-2', label: '감염병 관리', group: '안전·시설' },
  { key: 'facility', no: '7-7', label: '시설운영일지', group: '안전·시설' },
  { key: 'm-6-5', no: '7-3', label: '고충·인권·학대예방', group: '안전·시설' },
  { key: 'm-6-6', no: '7-4', label: '재해재난·비상연락망', group: '안전·시설' },
  { key: 'staff', no: '5-1', label: '직원 정보·전자서명', group: '직원' },
  { key: 'shift', no: '5-2', label: '근무일정표', group: '직원' },
  { key: 'm-8-3', no: '5-3', label: '연간 일정계획', group: '직원' },
  { key: 'm-8-4', no: '5-4', label: '출퇴근 관리', group: '직원' },
  { key: 'edu', no: '5-6', label: '교육일지', group: '직원' },
  { key: 'm-8-5', no: '5-5', label: '회의록(운영위원회)', group: '직원' },
  { key: 'm-8-8', no: '5-8', label: '건강검진·근골격계', group: '직원' },
  { key: 'staff-health', no: '5-5', label: '내 건강·근골격계 자가 문진', group: '직원' },
  { key: 'committee', no: '5-6', label: '운영위원 명부·서명', group: '직원' },
  { key: 'signreq', no: '5-7', label: '열람 및 서명 요청(내 서명·제출함)', group: '직원' },
  { key: 'payroll', no: '8-2', label: '직원 급여관리(급여대장·요율)', group: '급여' },
  { key: 'payslip', no: '8-5', label: '급여명세서·간이지급명세서', group: '급여' },
  { key: 'm-7-10', no: '7-1', label: '본인부담금 계산', group: '본인부담금' },
  { key: 'm-9-1', no: '7-1', label: '기관정보·직인', group: '기관' },
  { key: 'm-12-1', no: '12-1', label: '재무회계 대시보드', group: '재무회계' },
  { key: 'm-12-4', no: '12-4', label: '세입·세출 결의서', group: '재무회계' },
  { key: 'm-12-11', no: '12-11', label: '희망이음·W4C 전송', group: '재무회계' },
  { key: 'm-10-4', no: '7-4', label: '공지사항·자료실', group: '부가서비스' },
  { key: 'm-10-7', no: '10-7', label: '면회예약', group: '부가서비스' },
  { key: 'evalItems', no: '10-10', label: '평가항목·증빙 출력', group: '평가' },
  { key: 'evalPrep', no: '10-11', label: '평가 서류(40지표)', group: '평가' },
  { key: 'sign', no: '10-12', label: '전자서명·보호자 서명', group: '전자서명' },
  { key: 'perms', no: '5-4', label: '직책별 권한 설정', group: '권한' },
  { key: 'approval', no: '7-5', label: '전자결재·결재선', group: '전자결재' },
]

export const DOC_MAP: Record<string, DocDef> = Object.fromEntries(DOCS.map((d) => [d.key, d]))

const NONE: Perm = { view: false, write: false, editOwn: false, editAny: false, del: false, sign: false }
const RO: Perm = { view: true, write: false, editOwn: false, editAny: false, del: false, sign: false }
/** 본인 작성 + 본인 수정 + 자기 서명 — 일반 직원의 기본값 */
const RW: Perm = { view: true, write: true, editOwn: true, editAny: false, del: false, sign: true }
/** 작성만 — 저장하면 그 뒤로는 고칠 수 없다(수정은 시설장·대표가 승인) */
const WO: Perm = { view: true, write: true, editOwn: false, editAny: false, del: false, sign: true }
/** 조회 + 서명만 */
const ROS: Perm = { view: true, write: false, editOwn: false, editAny: false, del: false, sign: true }
const ALL: Perm = { view: true, write: true, editOwn: true, editAny: true, del: true, sign: true }

/** 재무·권한처럼 직책을 가리는 문서 — 일반 직원에게는 열지 않는다 */
const RESTRICTED = ['perms', 'm-12-1', 'm-12-4', 'm-12-11', 'm-9-1', 'payroll', 'closing', 'approval']

/** 모든 문서를 조회만 할 수 있는 바탕값(타 직책 문서 = 조회만) */
function baseView(): Record<string, Perm> {
  const m: Record<string, Perm> = {}
  for (const d of DOCS) m[d.key] = RESTRICTED.includes(d.key) ? NONE : { ...RO }
  return m
}

/**
 * 그 직책의 기본 업무 칸만 열고 나머지는 전부 잠군다.
 *  · 현장 직책(요양보호사·간호조무사·조리원)은 자기 대분류 외에는 메뉴에서도 감춘다.
 *  · 대표가 5-4 권한 설정에서 필요하면 하나씩 열어 준다.
 */
function only(keys: string[], perm: Perm = RW): Record<string, Perm> {
  const m: Record<string, Perm> = {}
  for (const d of DOCS) m[d.key] = keys.includes(d.key) ? { ...perm } : { ...NONE }
  return m
}

/** 2. 요양급여 기록 — 요양보호사 기본 */
export const CARE_SUB_KEYS = ['care-diet', 'care-oral', 'care-excretion', 'care-bath', 'care-position', 'care-night']
/** 2-1 요양급여제공기록 + 2-2~2-5 원본 기록지 */
export const CARE_ONLY_KEYS = ['care', ...CARE_SUB_KEYS]
/** 3. 간호급여 기록 — 간호조무사 기본 */
export const NURSE_ONLY_KEYS = [
  'nurse',
  'nurse-med',
  'nurse-clinic',
  'nurse-contagion',
  'nurse-vaccine',
  'nurse-meddocs',
  'nurse-assess',
  'nurse-fall',
  'nurse-braden',
  'nurse-cog',
  'nurse-need',
  'nurse-visit',
  'nurse-pressure',
  'nurse-foley',
  'nurse-wound',
]
/** 4. 조리실 관리 기록 — 조리원 기본(작성·서명까지) */
export const KITCHEN_ONLY_KEYS = ['kitchen-daily']

/** 직책별 최소 기본 권한 */
const ROLE_DEFAULTS: Record<Role, Record<string, Perm>> = {
  /* 대표(원장) — 전체 시스템·전 문서 작성·수정·삭제·서명·권한 설정 */
  대표: Object.fromEntries(DOCS.map((d) => [d.key, { ...ALL }])),
  /* 시설장 — 수정 권한까지 통과(대표가 주거나 뺄 수 있음). 삭제는 대표가 부여 */
  시설장: Object.fromEntries(
    DOCS.map((d) => [
      d.key,
      d.key === 'perms'
        ? { view: true, write: true, editOwn: true, editAny: true, del: false, sign: false }
        : /* 급여대장·급여계약은 대표가 관리하고 시설장은 열람만 한다 */
          d.key === 'payroll'
          ? { view: true, write: false, editOwn: false, editAny: false, del: false, sign: false }
          : { view: true, write: true, editOwn: true, editAny: true, del: false, sign: true },
    ]),
  ),
  사회복지사: {
    ...baseView(),
    basic: RW,
    closing: RW,
    approval: RW,
    'm-1-2': RW,
    assess: RW,
    plan: RW,
    result: RW,
    counsel: RW,
    'm-1-5': RW,
    'm-1-6': RW,
    'm-1-7': RW,
    admit: RW,
    'm-6-5': RW,
    'm-6-6': RW,
    'm-8-5': RW,
    committee: RW,
    'm-7-10': RW,
    progRec: RW,
    progPlan: RW,
    sign: RW,
    facility: RW,
  },
  /* 간호조무사 — 3번 간호기록·2-2~2-5 기록지. 2-1은 「건강 및 간호관리」 작성자 서명만 하므로 열람·서명만 연다. */
  간호조무사: { ...only([...NURSE_ONLY_KEYS, ...CARE_SUB_KEYS]), care: { ...ROS } },
  물리치료사: {
    /* 공동생활가정에는 물리(작업)치료 메뉴가 없다 — 기록 열람과 서명만 */
    ...baseView(),
    care: RO,
    nurse: RO,
    sign: RW,
  },
  요양보호사: (() => {
    const m = only(CARE_ONLY_KEYS)
    /* 투약기록은 야간·당직 근무자가 투약 제공을 확인하고 서명할 수 있게 열람·서명만 연다 */
    if (m['nurse-med']) m['nurse-med'] = { ...ROS }
    /* 전자결재는 자기 서류의 진행 상태·반려 사유를 볼 수 있게 열람만 연다 */
    m.approval = { ...ROS }
    return m
  })(),
  조리원: only(KITCHEN_ONLY_KEYS, RW),
  운전원: {
    ...baseView(),
    'm-1-5': RW,
    sign: ROS,
  },
}

/* 내 건강·근골격계 자가 문진은 전 직원이 자기 것을 직접 쓴다 — 직책과 상관없이 작성·서명 */
for (const role of ROLES) ROLE_DEFAULTS[role]['staff-health'] = { ...RW }

/** 최초 권한 매트릭스(모든 문서 × 모든 직책) */
/* 5-7 열람 및 서명 요청 — 대상이 되는 전 직원이 자기 제출함을 열 수 있어야 한다.
 *  · 관리자(대표·시설장)는 요청 발송·취합·최종 결재까지,
 *  · 그 밖의 직책은 자기 요청을 열어 읽고 서명·제출만 한다. */
for (const role of ROLES) {
  ROLE_DEFAULTS[role] = {
    ...ROLE_DEFAULTS[role],
    signreq:
      role === '대표' || role === '시설장'
        ? { view: true, write: true, editOwn: true, editAny: true, del: false, sign: true }
        : { view: true, write: false, editOwn: false, editAny: false, del: false, sign: true },
  }
}

export function defaultMatrix(): PermMatrix {
  const m: PermMatrix = {}
  for (const d of DOCS) {
    m[d.key] = {}
    for (const role of ROLES) {
      m[d.key][role] = { ...(ROLE_DEFAULTS[role]?.[d.key] ?? NONE) }
    }
  }
  return m
}

/** 저장본에 없는 문서·직책·권한 칸을 최소 권한 기본값으로 채운다(새 화면·새 권한 추가 시). */
export function ensureMatrix(m: PermMatrix | undefined): PermMatrix {
  const base = defaultMatrix()
  const out: PermMatrix = {}
  for (const d of DOCS) {
    const row: Record<string, Perm> = {}
    for (const role of ROLES) {
      const cur = m?.[d.key]?.[role]
      row[role] = cur ? { ...base[d.key][role], ...cur } : { ...base[d.key][role] }
    }
    out[d.key] = row
  }
  return out
}

/** 자기 대분류만 쓰는 현장 직책 — 목록에 없는 화면은 기본적으로 잠근다 */
const LIMITED_ROLES = ['요양보호사', '간호조무사', '조리원']

export function permFor(matrix: PermMatrix | undefined, docKey: string, role: string): Perm {
  const p = matrix?.[docKey]?.[role]
  if (p) return { ...NONE, ...p }
  /* 현장 직책은 권한표에 없는 화면도 열지 않는다 — 「자기 대분류만」 기본값 */
  if (LIMITED_ROLES.includes(role)) return { ...NONE }
  // 그 밖의 직책은 정의되지 않은 화면을 과거처럼 열어 둔다(시제품의 나머지 공통 메뉴)
  return { view: true, write: true, editOwn: true, editAny: false, del: false, sign: true }
}

/**
 * 복수 직책의 권한 합집합(OR) — 한 사람이 여러 직책을 겸직하면
 * 가진 직책 중 하나라도 가진 권한을 그대로 갖는다.
 * 예: 대표 + 간호조무사 → 대표의 전체 권한과 간호기록 작성·서명 권한을 모두 가진다.
 */
export function permForRoles(matrix: PermMatrix | undefined, docKey: string, roles: string[]): Perm {
  let out: Perm = { ...NONE }
  for (const r of roles) {
    const p = permFor(matrix, docKey, r)
    out = {
      view: out.view || p.view,
      write: out.write || p.write,
      editOwn: out.editOwn || p.editOwn,
      editAny: out.editAny || p.editAny,
      del: out.del === true || p.del === true,
      sign: out.sign === true || p.sign === true,
    }
  }
  return out
}

export function rolesOf(state: AppState, userId?: string): string[] {
  const u = state.staff.find((s) => s.id === (userId ?? state.session?.userId))
  return rolesOfStaff(u)
}

/** 접속 직원의 직책 문구 */
export function myRolesText(state: AppState): string {
  return rolesText(rolesOf(state))
}

export function meOf(state: AppState): Staff | undefined {
  return state.staff.find((s) => s.id === state.session?.userId) ?? state.staff[0]
}

/* 화면 키 → 권한 문서 키 (없으면 자기 자신) */
const SCREEN_ALIAS: Record<string, string> = {
  home: '',
  /* 개인 편철 1-1-1~1-1-6은 1-1 편철 화면의 가로 탭 — 권한은 1-1(binder) 문서 하나로 본다 */
  'binder-1': 'binder',
  'binder-2': 'binder',
  'binder-3': 'binder',
  'binder-4': 'binder',
  'binder-5': 'binder',
  'binder-6': 'binder',
  'm-1-3': 'assess',
  'm-1-4': 'counsel',
  'm-1-6': 'm-1-6',
  'm-1-7': 'm-1-7',
  'm-2-1-1': 'care',
  'm-2-1-3': 'care',
  'm-2-1-4': 'menu',
  'm-3-1-1': 'nurse',
  'm-3-1-2': 'm-2-1-2',
  'm-3-1-3': 'nurse',
  'm-3-1-4': 'nurse',
  'm-3-2': 'm-3-2',
  'm-3-3': 'm-3-3',
  'm-3-9': 'm-3-9',
  'm-6-4': 'facility',
  'm-8-1': 'staff',
  'm-8-2': 'shift',
  'm-8-3': 'm-8-3',
  'm-8-4': 'm-8-4',
  'm-8-6': 'edu',
  'm-8-8': 'm-8-8',
  'm-11-1': 'payroll',
  'm-11-2': 'payroll',
  'm-11-3': 'payroll',
  'm-11-4': 'payroll',
  'm-11-5': 'payroll',
  'm-11-6': 'payslip',
}

export function docKeyOfScreen(screen: string): string {
  if (screen in SCREEN_ALIAS) return SCREEN_ALIAS[screen]
  return screen
}

export interface Access {
  /** 가진 직책(복수) */
  roles: Role[]
  /** 화면 문구 — '대표(원장)·간호조무사' */
  roleText: string
  me?: Staff
  perm: Perm
  canView: boolean
  /** 새 문서 작성 */
  canWrite: boolean
  /** 저장된 문서 수정 */
  canEdit: boolean
  canDelete: boolean
  canSign: boolean
  /** 내가 쓴(담당) 문서인가 */
  mine: boolean
}

/**
 * 현재 로그인 직원이 그 문서를 열람/작성/수정/삭제/서명할 수 있는지.
 * 직책이 여러 개면 가진 직책의 권한을 합쳐서(OR) 판단한다.
 * authorId 는 그 문서의 작성자·담당자 id.
 */
export function access(state: AppState, screen: string, authorId?: string): Access {
  const key = docKeyOfScreen(screen)
  const roles = rolesOf(state)
  const perm = key ? permForRoles(state.permMatrix, key, roles) : ALL
  const me = meOf(state)
  const mine = !authorId || authorId === me?.id
  return {
    roles: roles as Role[],
    roleText: rolesText(roles),
    me,
    perm,
    canView: perm.view,
    canWrite: perm.view && perm.write,
    canEdit: perm.view && (perm.editAny || (perm.editOwn && mine)),
    /* 삭제는 삭제 권한 + (타인 것까지면 타인수정 권한, 아니면 본인 것만) */
    canDelete: perm.view && perm.del === true && (perm.editAny || mine),
    canSign: perm.view && perm.sign === true,
    mine,
  }
}

/**
 * 문서 하나에 지금 눌러야 할 동작([작성하기] vs [수정])을 정한다.
 * 저장된 내용이 없으면 작성, 있으면 수정 — 작성만 허용된 직책은 저장 뒤 잠긴다.
 */
export function docAction(state: AppState, screen: string, hasData: boolean, authorId?: string) {
  const a = access(state, screen, authorId)
  const canWrite = hasData ? false : a.canWrite
  const canEdit = hasData ? a.canEdit : false
  const writeOnlyLocked = hasData && !a.canEdit && a.perm.write
  return {
    ...a,
    hasData,
    canWrite,
    canEdit,
    canAct: canWrite || canEdit,
    writeOnlyLocked,
    /** 화면에 그대로 보여줄 잠금 사유 */
    lockReason: writeOnlyLocked
      ? `${a.roleText}은(는) 이 문서를 새로 작성할 수 있지만, 저장한 기록의 수정은 허용되지 않습니다. 수정은 시설장·대표가 합니다.`
      : !a.perm.view
        ? `${a.roleText}은(는) 이 문서를 열람할 권한이 없습니다.`
        : `${a.roleText}은(는) 이 문서를 ${hasData ? '수정' : '작성'}할 권한이 없습니다. 5-4 권한 설정에서 대표가 조정합니다.`,
  }
}

/** 권한 설정(5-4)을 만질 수 있는 사람 — 대표와, 대표가 권한을 준 시설장 */
/** 지금 로그인한 사람 — 직책 판정용 */
export function currentStaff(state: AppState): Staff | undefined {
  return state.staff.find((s) => s.id === state.session?.userId)
}

/**
 * 로그인한 계정이 대표(원장) 직책인가.
 * 대표는 요양원의 관리 책임자이므로, 권한 매트릭스를 잘못 건드려도 직원·권한 관리 기능은 열려 있어야 한다.
 */
export function isCeoLogin(state: AppState): boolean {
  return hasRole(currentStaff(state), '대표')
}

export function canManagePerms(state: AppState): boolean {
  /* 대표(원장)는 5-1 초대·승인·잠금과 5-4 권한 매트릭스를 항상 쓸 수 있다 */
  if (isCeoLogin(state)) return true
  const a = access(state, 'perms')
  return a.perm.write && !!(a.perm.editOwn || a.perm.editAny)
}

/** 다른 사람의 권한까지 바꿀 수 있는가 (대표 또는 타인수정 권한을 받은 관리자) */
export function canEditAnyPerms(state: AppState): boolean {
  if (isCeoLogin(state)) return true
  const a = access(state, 'perms')
  return a.perm.editAny
}
