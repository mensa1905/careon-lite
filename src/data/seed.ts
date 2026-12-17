import type {
  AdmissionEvent,
  AnnualHealth,
  AnnualPlan,
  AppState,
  Assessment,
  AttendanceDay,
  CareContract,
  CareDay,
  CareItemPlan,
  CareStatus,
  ChangeRequest,
  CheckSheet,
  CareNightDay,
  DisasterDrill,
  EmergencyContact,
  GuardianConsent,
  MedOrder,
  MeetingMinute,
  MenuCell,
  MenuRecord,
  MedPlanSheet,
  MedMonthSheet,
  MedRxRow,
  MedSlotVal,
  NurseWeek,
  PositionGuide,
  Resident,
  RightsCase,
  ShiftSymbol,
  SignatureEvidence,
  Staff,
} from '../lib/types'
import { EVAL_SCHEDULE } from './evalSchedule'
import { STANDARD_GUIDE, STANDARD_GUIDE_NOTE, guideCodeAt } from '../lib/positionGuide'
import { isHoliday } from './holidays'
import { patternCell } from '../lib/shiftPattern'

import { DOC_SPECS } from './consentDocs'
import { CHECK_SETS } from './checks'
import { feeOfGrade, roomTypeOf } from './fees'
import { sampleSeal } from './seals'
import { DEMO_GUARDIAN_SIGNATURES, DEMO_SIGNATURES, DEMO_SIGN_TEXT } from './signatures'
import { addDays, dowIdx, isoOf, nowStamp, startOfWeek, todayISO, weekDates } from '../lib/date'
import { therapyKindOf } from '../lib/therapy'
import { BRADEN_ITEMS, COG_ITEMS, FALL_ITEMS, PROGRAMS } from '../data/catalog'
import { suggestItems, buildOpinion } from '../lib/planSuggest'
import { defaultMatrix } from '../lib/permissions'
import { fromMin, monthDates, nightHours, planOf, toMin } from '../lib/attendance'
import { seedLetters } from './letters'
import { seedApprovals, seedClosings, seedEditLog, seedMissingReqs } from './office'
import { seedBilling, seedCms } from './billing'
import { DEFAULT_FEE_TABLE, mealDayOf, roomRateOf, roomsFromResidents } from './rateTable'
import { seedBoardPosts, seedRequiredPostings } from './board'
import { seedHq } from './hq'
import { OPERATOR_NOTICES } from './operatorNotices'
import { mergeDemoRecords } from './recordsDemo'
import { DEFAULT_PASSWORD, addDaysISO, hashPw } from '../lib/accounts'
import { seedCommittee } from '../lib/committee'
import type { AssessForm } from '../lib/types'
import {
  DEMO10_CERT,
  DEMO10_CLINIC,
  DEMO10_COUNSEL,
  DEMO10_DOCS,
  DEMO10_FOLEY,
  DEMO10_FORM,
  DEMO10_GUARDIAN_SIGN_ID,
  DEMO10_ID,
  DEMO10_NEEDS,
  DEMO10_OUTINGS,
  DEMO10_PLAN,
  DEMO10_PLAN_ROWS,
  DEMO10_RESIDENT,
  DEMO10_RESULT,
} from './demo10'

const CERT = (i: number) => `L2026000${i}`
const TIMES_POS = ['08', '10', '12', '14', '16', '18', '20', '22']

/* 개인 편철 서류 — 평가 준비 화면이 모두 '완료'로 보이도록 전원 제공 상태의 가상 샘플 */
function docsSeed(_i: number): Resident['docs'] {
  /* 입소 시 제공문서·서약·동의서 — 「2026 개인편철.hwp」 순서 그대로.
   * 아직 받지 않은 서류(서약·안전사고·CCTV·초상권·응급이송·제재·상호협력 등)는 '미작성'으로 두어
   * 1-1-3 화면에서 [작성]·[보호자 전자서명]으로 채우는 흐름을 그대로 보여 준다. */
  const provided = new Set(['privacy', 'guide', 'emergency', 'std', 'proxy', 'rights'])
  return DOC_SPECS.filter((d) => d.key !== 'contract').map((d) => ({
    key: d.key,
    label: d.label,
    state: provided.has(d.key) ? ('제공' as const) : ('미작성' as const),
  }))
}

const R: Omit<Resident, 'docs'>[] = [
  {
    id: '어1',
    name: '김영수',
    birth: '1943-03-12',
    gender: '남',
    grade: '2등급',
    certNo: CERT(1),
    certFrom: '2025-12-01',
    certTo: '2027-11-30',
    admitDate: '2026-01-12',
    room: '201호 1인실',
    status: '입소중',
    posture: '와상',
    foley: true,
    ltube: false,
    disease: '뇌졸중(좌측 편마비), 고혈압, 욕창 3단계(천골부)',
    note: '연하곤란으로 다진식 제공, 2시간 간격 체위변경 필요. 보호자 면회는 매주 일요일.',
    mealForm: '다진식',
    dietKind: '저염식',
    teeth: '상악 부분 틀니',
    bowel: '유치도뇨',
    height: 168,
    weight: 54,
    bathDay: '화',
    guardian: { name: '김상현', relation: '자', phone: '010-1000-0001' },
    staffId: '직3',
  },
  {
    id: '어2',
    name: '박종수',
    birth: '1948-07-07',
    gender: '남',
    grade: '3등급',
    certNo: CERT(2),
    certFrom: '2026-01-15',
    certTo: '2027-01-14',
    admitDate: '2026-02-09',
    room: '202호 2인실',
    status: '입소중',
    posture: '준와상',
    foley: false,
    ltube: false,
    disease: '고혈압, 당뇨(2형), 알츠하이머 치매',
    note: '저녁 시간대 배회 경향, 낙상 고위험(허헌식 9점). 당뇨식 1,800kcal.',
    mealForm: '일반식',
    dietKind: '당뇨식',
    teeth: '자연치',
    bowel: '정상',
    height: 165,
    weight: 61,
    bathDay: '수',
    guardian: { name: '박지훈', relation: '자', phone: '010-1000-0002' },
    staffId: '직5',
  },
  {
    id: '어3',
    name: '이만복',
    birth: '1950-11-02',
    gender: '남',
    grade: '4등급',
    certNo: CERT(3),
    certFrom: '2026-02-01',
    certTo: '2028-01-31',
    admitDate: '2026-03-17',
    room: '201호 2인실',
    status: '입소중',
    posture: '준와상',
    foley: false,
    ltube: true,
    disease: '파킨슨병, 연하곤란, 체중 감소',
    note: '비위관(L-tube) 경관영양 1일 4회, 주입 전 잔여량 확인.',
    mealForm: '경관유동식',
    dietKind: '경관식',
    teeth: '총의치',
    bowel: '정상',
    height: 170,
    weight: 52,
    bathDay: '목',
    guardian: { name: '이덕수', relation: '부', phone: '010-1000-0003' },
    staffId: '직6',
  },
  {
    id: '어4',
    name: '최순자',
    birth: '1945-05-21',
    gender: '여',
    grade: '2등급',
    certNo: CERT(4),
    certFrom: '2025-08-01',
    certTo: '2027-07-31',
    admitDate: '2026-01-09',
    room: '203호 1인실',
    status: '입소중',
    posture: '활동',
    foley: false,
    ltube: false,
    disease: '퇴행성 관절염(양 무릎), 고혈압',
    note: '보행 가능하나 무릎 통증으로 계단 이용 제한. 오전 산책을 선호.',
    mealForm: '일반식',
    dietKind: '일반식',
    teeth: '자연치',
    bowel: '정상',
    height: 152,
    weight: 55,
    bathDay: '월',
    guardian: { name: '최미경', relation: '녀', phone: '010-1000-0004' },
    staffId: '직3',
  },
  {
    id: '어5',
    name: '박영희',
    birth: '1952-02-14',
    gender: '여',
    grade: '3등급',
    certNo: CERT(5),
    certFrom: '2026-03-01',
    certTo: '2027-02-28',
    admitDate: '2026-06-23',
    room: '202호 2인실',
    status: '입소중',
    posture: '준와상',
    foley: true,
    ltube: false,
    disease: '뇌졸중(우측 편마비), 신경인성 방광, 우울증',
    note: '유치도뇨 유지, 2시간 간격 배뇨 유도. 프로그램 참여 시 표정 밝아짐.',
    mealForm: '일반식',
    dietKind: '저염식',
    teeth: '자연치',
    bowel: '유치도뇨',
    height: 158,
    weight: 49,
    bathDay: '금',
    guardian: { name: '김태호', relation: '남편', phone: '010-1000-0005' },
    staffId: '직5',
  },
  {
    id: '어6',
    name: '정재식',
    birth: '1938-09-30',
    gender: '남',
    grade: '5등급',
    certNo: CERT(6),
    certFrom: '2025-10-10',
    certTo: '2027-10-09',
    admitDate: '2026-07-21',
    room: '203호 2인실',
    status: '입소중',
    posture: '활동',
    foley: false,
    ltube: false,
    disease: '알츠하이머 치매, 전립선 비대증',
    note: '야간 배회 및 반복 질문, 야간 안전 확인 필요. 낮 프로그램 참여 적극적.',
    mealForm: '일반식',
    dietKind: '일반식',
    teeth: '자연치',
    bowel: '정상',
    height: 166,
    weight: 63,
    bathDay: '토',
    guardian: { name: '정민수', relation: '자', phone: '010-1000-0006' },
    staffId: '직6',
  },
  {
    id: '어7',
    name: '이정숙',
    birth: '1946-12-08',
    gender: '여',
    grade: '인지지원등급',
    certNo: CERT(7),
    certFrom: '2026-04-01',
    certTo: '2027-03-31',
    admitDate: '2026-04-15',
    room: '204호 1인실',
    status: '입소중',
    posture: '활동',
    foley: false,
    ltube: false,
    disease: '경도 인지장애, 고지혈증',
    note: '스스로 일상생활 가능, 약 복용 확인만 필요. 원예 활동을 좋아함.',
    mealForm: '일반식',
    dietKind: '일반식',
    teeth: '자연치',
    bowel: '정상',
    height: 155,
    weight: 52,
    bathDay: '일',
    guardian: { name: '이선영', relation: '녀', phone: '010-1000-0007' },
    staffId: '직4',
  },
  {
    id: '어8',
    name: '강두식',
    birth: '1949-04-17',
    gender: '남',
    grade: '4등급',
    certNo: CERT(8),
    certFrom: '2026-05-01',
    certTo: '2028-04-30',
    admitDate: '2026-05-12',
    room: '204호 2인실',
    status: '외출중',
    posture: '준와상',
    foley: false,
    ltube: false,
    disease: '만성 폐쇄성 폐질환, 골다공증',
    note: '외출 시 산소포화도 확인. 병원 외래 진료로 금일 외출 중(복귀 예정 17:00).',
    mealForm: '일반식',
    dietKind: '일반식',
    teeth: '부분 틀니',
    bowel: '정상',
    height: 171,
    weight: 58,
    bathDay: '화',
    guardian: { name: '강현우', relation: '자', phone: '010-1000-0008' },
    staffId: '직3',
  },
  {
    id: '어9',
    name: '윤옥순',
    birth: '1941-06-25',
    gender: '여',
    grade: '3등급',
    certNo: CERT(9),
    certFrom: '2025-12-15',
    certTo: '2027-12-14',
    admitDate: '2026-01-20',
    room: '201호 2인실',
    status: '입소중',
    posture: '준와상',
    foley: false,
    ltube: false,
    disease: '대퇴골 골절 후유증, 골다공증, 변비',
    note: '보행보조기 사용, 낙상 주의. 주 3회 보행 훈련 참여.',
    mealForm: '일반식',
    dietKind: '고칼슘식',
    teeth: '상악 부분 틀니',
    bowel: '변비',
    height: 149,
    weight: 47,
    bathDay: '수',
    guardian: { name: '윤성호', relation: '자', phone: '010-1000-0009' },
    staffId: '직5',
  },
  DEMO10_RESIDENT,
]

/* ────────────────────────────────────────────────────────────
 * 직원 명부 — 7명(겸직 포함). 공개 저장소이므로 이름 외 정보는 비식별 샘플이다.
 *  · 직책은 복수(roles) — 이상훈은 대표(원장)와 간호조무사를 겸직한다.
 *  · 근무형태(workType)는 5-1에서 고치고 5-2 근무일정표에 그대로 이어진다.
 * ──────────────────────────────────────────────────────────── */
const STAFF: Staff[] = [
  {
    id: '직1',
    name: '김병조',
    roles: ['시설장'],
    workType: '주간',
    title: '시설장',
    birth: '1978-08-13',
    hireDate: '2019-03-02',
    phone: '010-0000-0001',
    loginId: '김병조',
    pwHash: hashPw(DEFAULT_PASSWORD),
    contract: '근로계약 완료',
    insurance: '4대보험 가입',
    permissions: ['수급자 정보', '기초평가', '상담일지', '급여제공계획', '결과평가', '제공기록', '평가항목', '양식 출력', '직원 정보관리', '근무일정표', '교육일지'],
    signDone: true,
    memo: '시설장 — 주간 09:00~18:00(휴게 1h, 인정 8h). 전 문서 열람·작성·본인/타인 수정·서명. 삭제와 권한 설정은 대표가 부여한다.',
  },
  {
    id: '직2',
    name: '이상훈',
    roles: ['대표', '간호조무사'],
    workType: '주간',
    title: '대표(원장)',
    birth: '1976-11-20',
    hireDate: '2020-01-06',
    phone: '010-0000-0002',
    loginId: '이상훈',
    pwHash: hashPw(DEFAULT_PASSWORD),
    contract: '근로계약 완료',
    insurance: '4대보험 가입',
    permissions: ['수급자 정보', '기초평가', '간호일지', '투약관리', '비위관·도뇨관', '급여제공계획', '결과평가', '제공기록', '평가항목', '양식 출력', '직원 정보관리', '근무일정표', '문자발송', '권한 설정'],
    signDone: true,
    memo: '대표(원장)·간호조무사 겸직 — 주간 09:00~18:00(휴게 1h, 인정 8h). 대표의 전체 권한과 간호기록 작성·서명 권한을 함께 가진다.',
  },
  {
    id: '직3',
    name: '김미숙',
    roles: ['요양보호사'],
    workType: '주간',
    birth: '1968-09-14',
    hireDate: '2022-02-14',
    phone: '010-0000-0003',
    loginId: '김미숙',
    pwHash: hashPw(DEFAULT_PASSWORD),
    contract: '근로계약 완료',
    insurance: '4대보험 가입',
    permissions: ['수급자 정보', '제공기록', '식사·간식 기록', '상담일지', '프로그램 기록'],
    signDone: true,
    memo: '주간 요양보호사 — 09:00~18:00(휴게 1h, 인정 8h) 제공기록·식사·프로그램 기록 담당',
  },
  {
    id: '직4',
    name: '이영자',
    roles: ['요양보호사'],
    workType: '퐁당당',
    birth: '1972-04-03',
    hireDate: '2022-08-01',
    phone: '010-0000-0004',
    loginId: '이영자',
    pwHash: hashPw(DEFAULT_PASSWORD),
    contract: '근로계약 완료',
    insurance: '4대보험 가입',
    permissions: ['수급자 정보', '제공기록', '식사·간식 기록', '상담일지', '프로그램 기록'],
    signDone: true,
    memo: '퐁당당 교대 — 24시간 근무(09:00~익일 09:00) → 휴무 → 휴무(48시간 휴무). 체류 24시간 중 휴게 7시간(주간 6h·야간 1h)을 뺀 17시간 인정.',
  },
  {
    id: '직5',
    name: '박선미',
    roles: ['요양보호사'],
    workType: '퐁당당',
    birth: '1979-12-22',
    hireDate: '2023-05-15',
    phone: '010-0000-0005',
    loginId: '박선미',
    pwHash: hashPw(DEFAULT_PASSWORD),
    contract: '근로계약 완료',
    insurance: '4대보험 가입',
    permissions: ['수급자 정보', '제공기록', '식사·간식 기록', '상담일지', '프로그램 기록'],
    signDone: true,
    memo: '퐁당당 교대 — 24시간 근무(09:00~익일 09:00) → 휴무 → 휴무(48시간 휴무). 체류 24시간 중 휴게 7시간(주간 6h·야간 1h)을 뺀 17시간 인정.',
  },
  {
    id: '직6',
    name: '최은정',
    roles: ['요양보호사'],
    workType: '퐁당당',
    birth: '1981-06-30',
    hireDate: '2023-09-04',
    phone: '010-0000-0006',
    loginId: '최은정',
    pwHash: hashPw(DEFAULT_PASSWORD),
    contract: '근로계약 완료',
    insurance: '4대보험 가입',
    permissions: ['수급자 정보', '제공기록', '식사·간식 기록', '프로그램 기록'],
    signDone: true,
    memo: '퐁당당 교대 — 24시간 근무(09:00~익일 09:00) → 휴무 → 휴무(48시간 휴무). 체류 24시간 중 휴게 7시간(주간 6h·야간 1h)을 뺀 17시간 인정.',
  },
  {
    id: '직7',
    name: '한정희',
    roles: ['조리원'],
    workType: '주간',
    birth: '1965-01-19',
    hireDate: '2020-03-01',
    phone: '010-0000-0007',
    loginId: '한정희',
    pwHash: hashPw(DEFAULT_PASSWORD),
    contract: '근로계약 완료',
    insurance: '4대보험 가입',
    permissions: ['식사·간식 기록', '주간식단', '일일점검'],
    signDone: true,
    memo: '조리원 — 07:00~16:00(휴게 1h, 인정 8h) 식단·조리·위생 점검',
  },
]

/* ── 평가 생성 ── */
function buildAssessment(rid: string, sev: number, year: number, date: string, variant: number): Assessment {
  const fall: Record<string, number> = {}
  FALL_ITEMS.forEach((it, i) => {
    const idx = Math.min(it.options.length - 1, Math.max(0, sev - (i % 2 === 0 ? 0 : 1) + (variant % 2)))
    fall[it.id] = it.options[idx].score
  })
  const pressure: Record<string, number> = {}
  BRADEN_ITEMS.forEach((it, i) => {
    const idx = Math.min(it.options.length - 1, Math.max(0, 4 - sev + ((i + variant) % 2)))
    pressure[it.id] = it.options[idx].score
  })
  const cognition: Record<string, number> = {}
  COG_ITEMS.forEach((it, i) => {
    const maxIdx = it.options.length - 1
    const ratio = Math.max(0.15, 1 - sev * 0.26)
    const idx = Math.round(maxIdx * (ratio + ((i + variant) % 3) * 0.05))
    cognition[it.id] = it.options[Math.min(maxIdx, Math.max(0, idx))].score
  })
  return {
    year,
    date,
    author: '직1',
    reason: year === 2025 ? '신규' : '재사정',
    fall,
    pressure,
    cognition,
    needs: { checks: {}, basis: {} },
    summary: '',
  }
}

const NEEDS_BY_RES: Record<string, string[]> = {
  어1: ['저작곤란', '연하곤란', '식사 도움 필요', '특별식이 필요', '틀니 착용', '구강건조', '고혈압', '뇌졸중', '욕창', '거동 제한', '압력 손상 위험', '낙상 위험', '변비', '실금'],
  어2: ['식사량 감소', '특별식이 필요', '고혈압', '당뇨', '치매', '기억력 저하', '지남력 저하', '낙상 위험', '반복 질문', '배회', '우울 정서', '가족 면회 저조'],
  어3: ['경관영양', '연하곤란', '체중 감소', '틀니 착용', '파킨슨', '거동 제한', '압력 손상 위험', '의사표현 도움 필요', '보행 훈련 필요'].filter(
    (x) => x !== '파킨슨',
  ),
  어4: ['관절염', '고혈압', '통증', '거동 제한', '관절 운동 필요', '외출 욕구', '산책'],
  어5: ['실금', '뇌졸중', '우울 정서', '거동 제한', '낙상 위험', '압력 손상 위험', '프로그램 참여 욕구', '보호자 의견 조율 필요'],
  어6: ['치매', '기억력 저하', '지남력 저하', '판단력 저하', '배회', '반복 질문', '낙상 위험', '변비', '가족 면회 저조', '프로그램 참여 욕구'],
  어7: ['기억력 저하', '프로그램 참여 욕구', '종교 활동', '지역사회 서비스', '고혈압', '틀니 착용'],
  어8: ['만성 폐질환', '거동 제한', '낙상 위험', '병원 동행 필요', '의료기관 연계', '식사량 감소'],
  어9: ['관절염', '통증', '거동 제한', '낙상 위험', '변비', '보행 훈련 필요', '외출 욕구'],
}
const NEEDS_SECTION_KEYS = ['nutrition', 'oral', 'disease', 'body', 'cognition', 'comm', 'family', 'resource', 'rehab', 'wish']

const NEED_ITEMS_ALL: Record<string, string[]> = {
  nutrition: ['저작곤란', '연하곤란', '식사량 감소', '편식', '체중 감소', '식사 도움 필요', '경관영양', '특별식이 필요'],
  oral: ['틀니 착용', '치아 상실', '구강건조', '칫솔질 도움 필요', '구강 통증', '잇몸 출혈'],
  disease: ['고혈압', '당뇨', '치매', '뇌졸중', '관절염', '욕창', '신부전', '만성 폐질환'],
  body: ['거동 제한', '낙상 위험', '압력 손상 위험', '통증', '부종', '실금', '변비'],
  cognition: ['기억력 저하', '지남력 저하', '판단력 저하', '반복 질문', '배회', '우울 정서'],
  comm: ['청력 저하', '시력 저하', '표현 어려움', '발음 곤란', '의사표현 도움 필요'],
  family: ['가족 면회 저조', '보호자 의견 조율 필요', '퇴소 희망', '생활실 적응 어려움'],
  resource: ['의료기관 연계', '지역사회 서비스', '복지용구 사용', '병원 동행 필요'],
  rehab: ['관절 운동 필요', '보행 훈련 필요', '일상동작 훈련 필요', '작업치료 필요'],
  wish: ['외출 욕구', '프로그램 참여 욕구', '종교 활동', '가족 만남 욕구'],
}

function needsFor(rid: string, variant: number): Record<string, string[]> {
  const pool = NEEDS_BY_RES[rid] ?? []
  const out: Record<string, string[]> = {}
  for (const key of NEEDS_SECTION_KEYS) {
    out[key] = (NEED_ITEMS_ALL[key] ?? []).filter((item) => pool.includes(item))
  }
  if (variant > 0) {
    // 이전 회차에는 한 항목씩 차이를 만들어 비교가 보이게 한다
    out.cognition = [...out.cognition, '기억력 저하'].filter((v, i, a) => a.indexOf(v) === i)
    out.body = out.body.filter((x) => x !== '변비')
  }
  return out
}

/* ── 욕구사정 기록지(1-1-4) 상세 입력값 초기 데이터 ── */
function buildAssessForm(r: Resident, sev: number, variant: number): AssessForm {
  const vals: Record<string, string> = {}
  const lists: Record<string, string[]> = {}
  const basis: Record<string, string> = {}

  const bed = r.posture === '와상'
  const semi = r.posture === '준와상'
  const c = r.disease
  const adl = (id: string, level: '자립' | '부분 도움' | '완전 도움') => (vals[`adl_${id}`] = level)
  const level = (a: string, b: string, cc: string) => (bed ? cc : semi ? b : a)

  vals.bodyState = bed ? '와상' : semi ? '준와상' : '자립'
  vals.height = String(r.height)
  vals.weight = String(r.weight)
  vals.bp = c.includes('고혈압') ? '138/82' : '118/74'
  vals.temp = '36.5'

  adl('meal', (r.ltube ? '완전 도움' : level('자립', '부분 도움', '완전 도움')) as '자립')
  adl('wash', level('자립', '부분 도움', '완전 도움') as '자립')
  adl('bath', level('자립', '완전 도움', '완전 도움') as '자립')
  adl('teeth', level('자립', '부분 도움', '완전 도움') as '자립')
  adl('clothes', level('자립', '부분 도움', '완전 도움') as '자립')
  adl('sitUp', level('자립', '부분 도움', '완전 도움') as '자립')
  adl('transfer', level('자립', '부분 도움', '완전 도움') as '자립')
  adl('move', level('자립', '부분 도움', '완전 도움') as '자립')
  adl('toilet', bed || r.foley ? '완전 도움' : semi ? '부분 도움' : '자립')
  adl('urine', r.foley || r.bowel.includes('유치') ? '완전 도움' : semi ? '부분 도움' : '자립')
  adl('stool', r.bowel.includes('정상') ? level('자립', '부분 도움', '완전 도움') as '자립' : '부분 도움')
  adl('position', bed ? '완전 도움' : '자립')
  adl('groom', level('자립', '부분 도움', '완전 도움') as '자립')

  /* 2. 재활상태 */
  if (c.includes('편마비')) {
    lists.motorDeficit = [c.includes('좌측') ? '좌측 상지' : '우측 상지', c.includes('좌측') ? '좌측 하지' : '우측 하지']
  } else lists.motorDeficit = ['없음']
  const contractures = ['좌 어깨', '우 어깨', '좌 팔꿈치', '우 팔꿈치', '좌 고관절', '우 고관절', '좌 무릎', '우 무릎', '좌 발목', '우 발목']
  lists.contract = c.includes('관절염') ? (r.gender === '여' ? ['좌 무릎', '우 무릎'] : ['우 무릎']) : bed ? [contractures[sev % 4], contractures[(sev % 4) + 4]] : ['없음']
  vals.fallFreq = sev >= 3 ? '월 1회 이상' : sev === 2 ? '가끔' : '없음'
  vals.gaitBalance = bed ? '매우 불안정' : semi ? '불안정' : '안정적'
  vals.walkHelp = bed ? '와상' : semi ? '부축 필요' : '자립 보행'

  /* 3. 질병상태 */
  vals.pastDx = c.includes('뇌졸중') ? '2019년 뇌경색 진단, 2020년 재활치료' : c.includes('당뇨') ? '2015년 제2형 당뇨 진단' : '특이 과거력 없음'
  vals.nowDx = r.disease
  lists.chronic = [...(c.includes('당뇨') ? ['당뇨'] : []), ...(c.includes('고혈압') ? ['고혈압'] : []), ...(c.includes('폐') ? ['만성호흡기질환'] : [])]
  lists.circulatory = c.includes('뇌졸중') ? [c.includes('출혈') ? '뇌출혈' : '뇌경색'] : c.includes('고혈압') ? [] : []
  lists.neuro = [
    ...(c.includes('알츠하이머') ? ['중등도치매'] : c.includes('치매') ? ['경도인지장애'] : []),
    ...(c.includes('파킨슨') ? ['파킨슨병'] : []),
  ]
  lists.muscular = c.includes('관절염') ? ['관절염'] : []
  lists.psych = c.includes('우울') ? ['우울증'] : []
  lists.respiratory = c.includes('연하') ? ['흡인'] : c.includes('폐') ? ['호흡곤란'] : []
  lists.kidney = []
  lists.otherDx = []
  vals.pressureStage = c.includes('욕창') ? (c.includes('3단계') ? '3단계' : '2단계') : '없음'
  lists.pressureSite = c.includes('욕창') ? ['천골부'] : []
  lists.antiTool = bed ? ['에어매트'] : []

  /* 4. 인지상태 */
  const cog = c.includes('알츠하이머') || c.includes('치매') ? 2 : c.includes('뇌졸중') ? 2 : c.includes('파킨슨') ? 1 : 0
  const cogVal = (i: number) => (['양호', '가끔 혼란', '항상 혼란'] as const)[Math.min(2, cog - (i % 2 === 0 ? 0 : 1) < 0 ? 0 : cog - (i % 2 === 0 ? 0 : 1))]
  ;['cogTime', 'cogPlace', 'cogPerson', 'cogFamily', 'cogLife', 'cogPastMem', 'cogRecentMem', 'cogAttention', 'cogCalc', 'cogJudge', 'cogLang'].forEach((k, i) => {
    vals[k] = cogVal(i)
  })
  vals.emoDepress = c.includes('우울') ? '가끔 있음' : '없음'
  vals.emoAnxiety = cog >= 2 ? '가끔 있음' : '없음'
  vals.emoFear = '없음'
  vals.beDelusion = cog >= 2 ? '가끔 있음' : '없음'
  vals.beWander = c.includes('알츠하이머') ? '자주 있음' : cog >= 2 ? '가끔 있음' : '없음'
  vals.beCling = '없음'
  vals.beRepeat = cog >= 1 ? '가끔 있음' : '없음'
  vals.beInappropriate = '없음'
  vals.beAbuse = '없음'
  vals.beAggressive = cog >= 2 ? '가끔 있음' : '없음'
  vals.dementiaDx = c.includes('알츠하이머')
    ? '중등도 치매'
    : c.includes('치매')
      ? '경도인지장애'
      : c.includes('뇌졸중')
        ? '경도인지장애'
        : '없음'
  vals.dementiaDrug = vals.dementiaDx === '없음' ? '미복용' : '복용 중'

  /* 5. 의사소통 */
  vals.commVision = sev >= 2 ? '양쪽 시력 저하' : '안경 사용'
  vals.commHearing = sev >= 3 ? '양쪽 청력 저하' : sev === 2 ? '한쪽 청력 저하' : '정상'
  vals.commExpress = bed ? '부분 표현 가능' : semi ? '어눌함' : '정상'
  vals.commPronounce = c.includes('뇌졸중') ? '어눌함' : '정상'
  lists.commMethod = ['구어', sev >= 3 ? '몸짓' : '구어'].filter((v, i, a) => a.indexOf(v) === i)

  /* 6. 구강 */
  vals.oralTeeth = r.teeth.includes('부분') ? '틀니(부분)' : r.teeth.includes('총') ? '틀니(전체)' : r.teeth.includes('자연') ? '양호' : '기타'
  vals.oralGum = '양호'
  lists.oralCare = r.teeth.includes('틀니') ? ['칫솔질 도움 필요', '틀니 세척 도움 필요'] : bed ? ['칫솔질 도움 필요'] : ['스스로 가능']

  /* 7. 영양 */
  vals.nutritionState = r.weight < 55 ? '부족' : '양호'
  lists.mealForm = [
    r.mealForm.includes('경관') ? '유동식(경관식)' : r.mealForm.includes('다진') ? '다진식' : r.mealForm.includes('죽') ? '죽식' : '일반식',
    ...(r.dietKind.includes('당뇨') ? ['치료식이(당뇨식)'] : r.dietKind.includes('저염') ? ['치료식이(저염식)'] : []),
  ]
  vals.intake = r.weight < 55 ? '1/2 이상' : '1'
  lists.mealIssue = r.ltube ? ['경관영양'] : c.includes('연하') ? ['연하곤란', '가끔 사레걸림'] : c.includes('파킨슨') ? ['저작곤란'] : ['양호']
  vals.avoidFood = '없음'
  vals.avoidNote = ''
  vals.urineState = r.foley ? '유치도뇨관' : sev >= 2 ? '요실금' : '양호'
  vals.stoolState = r.bowel.includes('정상') ? '양호' : r.bowel.includes('변비') ? '변비' : '양호'
  vals.diaper = r.foley || bed ? '착용' : '미착용'

  /* 8. 가족·환경 */
  vals.liveWith = r.guardian.relation === '자' ? '자녀' : r.guardian.relation === '배' ? '배우자' : '기타'
  vals.sons = r.guardian.relation === '자' ? '1' : '0'
  vals.daughters = r.guardian.relation === '녀' ? '1' : '2'
  vals.caregiver = '유'
  vals.caregiverRel = r.guardian.relation
  vals.visitFreq = variant === 0 ? '월 1~2회' : '주 1회 이상'
  vals.economy = sev >= 3 ? '기초생활수급' : '연금생활'
  vals.burden = sev >= 3 ? '심함' : '보통'

  /* 9. 자원이용 */
  vals.hospital = '한빛요양병원'
  vals.dept = c.includes('당뇨') ? '내분비내과' : c.includes('뇌졸중') ? '신경과' : '내과'
  vals.regularVisit = '유'
  vals.hospitalPhone = '031-980-0000'
  vals.religion = r.id === '어7' ? '기독교' : r.gender === '여' ? '불교' : '무교'
  lists.communityRes = ['지역사회 서비스']

  /* 10. 주관적 욕구 · 11. 총평 */
  vals.wishText = `${r.name} 어르신은 ${r.posture === '활동' ? '오전 산책과 프로그램 참여를 즐기시며' : '조용한 생활실에서 안정을 찾으시며'}, 보호자는 ${
    c.includes('욕창') ? '욕창 호전과 감염 예방을' : '낙상 예방과 규칙적인 건강관리를'
  } 가장 걱정하십니다.`
  vals.summaryText = `${r.name}(${r.gender}, ${r.grade}) 어르신은 ${r.disease}로 ${r.posture} 상태이며, ${
    bed ? '일상생활동작 전반에 전적인 도움' : semi ? '일상생활동작 전반에 부분적인 도움' : '남은 기능을 활용한 자립 생활'
  }이 필요함. ${
    vals.dementiaDx === '없음' ? '인지기능은 일상 대화가 가능한 수준으로 유지' : `${vals.dementiaDx} 소견으로 지남력·기억력 저하`
  }가 관찰되고, ${
    r.ltube ? '경관영양으로 영양을 공급' : `${r.mealForm} 식사와 ${r.dietKind}을 적용`
  } 중이며 ${
    r.foley ? '유치도뇨관을 유지' : vals.stoolState === '변비' ? '변비 관리가 필요' : '배설 상태는 양호'
  }함. 위 11개 영역의 사정 결과와 낙상·욕창·인지 검사 결과를 근거로 유지·악화 예방을 위한 개인별 급여제공계획을 수립한다.`

  /* 판단근거 */
  basis.body = `${r.name} 어르신은 ${r.posture} 상태로, ADL 전반에 ${bed ? '완전 도움' : semi ? '부분 도움' : '자립에 가까운 도움'}이 필요합니다. ${
    r.foley ? '유치도뇨관을 유지 중이며, ' : ''
  }체위변경과 이동 시 부축이 필요한 상태로 판단됩니다.`
  basis.rehab = `${c.includes('편마비') ? '뇌졸중 후 좌측 편마비' : '하지 근력 저하'}로 보행이 ${bed ? '불가능' : '제한적'}하며, ${
    c.includes('관절염') ? '양측 무릎 관절 통증과 구축 진행이 관찰되어' : '관절 가동범위 유지를 위한 운동이 필요하여'
  } 재활·기본동작 훈련이 필요합니다.`
  basis.disease = `${r.disease} 진단을 받고 ${c.includes('당뇨') ? '인슐린 및 경구혈당강하제' : '혈압강하제'}를 복용 중입니다. ${
    c.includes('욕창') ? '천골부 욕창은 3단계로 육아조직이 형성되어 있으며 ' : ''
  }정기 진료와 투약 관리가 필요합니다.`
  basis.cognition = `시간·장소 지남력이 ${vals.cogTime === '양호' ? '유지되나' : '저하되어'} 반복 질문과 ${
    vals.beWander === '없음' ? '야간 뒤척임이' : '배회가'
  } 관찰됩니다. 판단력 저하로 낙상·화상 위험이 있어 보호적 환경과 반복 안내가 필요합니다.`
  basis.comm = `청력 ${vals.commHearing === '정상' ? '은 정상이나' : '저하로 큰 소리와 정면 대화가 필요하며,'} 발음은 ${
    vals.commPronounce === '정상' ? '정상이어서' : vals.commPronounce === '어눌함' ? '어눌하여' : vals.commPronounce === '발음 곤란' ? '곤란하여' : '어려워'
  } 천천히 또박또박 말씀드리고 확인합니다.`
  basis.oral = `${r.teeth} 상태로 ${lists.oralCare.includes('스스로 가능') ? '스스로 양치가 가능하나 점검이 필요합니다.' : '구강관리 시 도움이 필요합니다.'} 구강건조 소견이 있어 수분 섭취를 격려합니다.`
  basis.nutrition = `${r.mealForm} 식사와 ${r.dietKind}을 적용 중이며, ${c.includes('연하') ? '연하곤란과 사레걸림이 관찰되어 상체 거상과 식사 관찰이 필요합니다.' : '식사량은 양호하나 규칙적인 체중 측정이 필요합니다.'}`
  basis.family = `보호자(${r.guardian.name}, ${r.guardian.relation})는 ${vals.burden === '심함' ? '수발 부담이 크나' : '적극적으로 돌보고 있으며'}, 면회는 ${vals.visitFreq}입니다. 가족 지지와 정기적인 상담이 필요합니다.`
  basis.resource = `정기 진료는 ${vals.hospital}(${vals.dept})에서 받고 있으며, 지역사회 서비스 연계가 가능합니다. 종교 활동은 ${vals.religion}입니다.`

  return { vals, lists, basis }
}

/* ── 주간 요양급여 기록 (별지 제16호서식 항목) ── */
function seedCare(rid: string, posture: string, bathDay: string, days: string[], foley: boolean): Record<string, CareDay> {
  const out: Record<string, CareDay> = {}
  const today = todayISO()
  const complete = ['어7', '어9'].includes(rid)
  days.forEach((date, di) => {
    if (date > today) return
    const isToday = date === today
    const marks: Record<string, string> = {}
    const texts: Record<string, string> = {}

    marks.body = '✓'
    marks.bath = dowIdx(date) === ['월', '화', '수', '목', '금', '토', '일'].indexOf(bathDay) ? '✓' : ''
    marks.position = posture === '활동' ? '' : '✓'
    marks.move = '✓'
    marks.walk = posture === '활동' ? '산책' : di % 4 === 0 ? '외출' : ''
    marks.cog = '✓'
    marks.talk = '✓'
    marks.healthMin = '✓'
    marks.nurseMin = posture === '활동' ? '' : '✓'
    marks.emergency = ''
    marks.adl = '✓'
    marks.cogTrain = di % 3 === 0 ? '' : '✓'
    marks.therapy = posture === '활동' ? '' : '✓'

    texts.toilet = String(foley ? 0 : 2 + (di % 3))
    texts.bp = di % 3 === 0 ? '118/74' : di % 3 === 1 ? '122/78' : '116/72'
    texts.temp = di % 2 === 0 ? '36.5' : '36.7'
    texts.healthMin = '20'
    texts.nurseMin = posture === '활동' ? '' : '10'
    texts.program = di % 2 === 0 ? '실버체조' : '인지 자극 회상요법'
    texts.mealKind = posture === '와상' && rid === '어3' ? '3 유동식(튜브양공급식)' : '1 일반식'
    texts.intake = di % 5 === 2 ? '1/2 이상' : di % 6 === 4 ? '1/2 미만' : '1'
    texts.bathReason = marks.bath === '✓' ? '' : '주 1회(화) 실시'
    /* 목욕 제공 기록(원본 TABLE 3 r41~44) — 목욕한 날 상태관찰 샘플 */
    if (marks.bath === '✓') {
      texts.bathPreBp = di % 2 ? '118/76' : '122/80'
      texts.bathPreTemp = '36.4'
      texts.bathPreFace = '정상'
      texts.bathPreLip = '정상'
      texts.bathPreNail = '정상'
      texts.bathPreSkin = '없음'
      texts.bathPreMind = '양호'
      texts.bathPostBp = '116/74'
      texts.bathPostTemp = '36.6'
      texts.bathPostFace = '양호'
      texts.bathPostLip = '정상'
      texts.bathPostNail = '정상'
      texts.bathPostSkin = '없음'
      texts.bathPostMind = '양호'
      if (rid === '어2' && di === 1) texts.bathNote = '목욕 중 어지럼 호소 — 30분 휴식 후 안정'
    }

    if ((di * 3) % 17 === 0) marks.move = '●'
    if ((di * 5) % 19 === 0) marks.cog = '●'
    if (isToday && !complete) {
      marks.healthMin = ''
      marks.cogTrain = ''
      texts.bp = ''
    }

    out[`${rid}|${date}`] = {
      marks,
      texts,
      notes:
        di === 1 && rid === '어2'
          ? { body: '오후 산책 중 어지럼 호소, 30분 휴식 후 안정됨.' }
          : di === 3 && rid === '어1'
            ? { health: '체위변경 시 천골부 발적 없음, 피부 상태 양호.' }
            : {},
    }
  })
  return out
}

/* ── 2-2 식이형태 및 섭취량 · 2-3 구강관리 · 2-4 배설관찰기록 — 시연용 기본값 ──
 *  · 가상 수급자(어1~어9)의 이번 주 기록을 화면이 비어 보이지 않게 채운다.
 *  · 저장 형식은 화면과 같다(빈 값은 남기지 않는다).
 */
function seedCareSheets(
  r: Omit<Resident, 'docs'>,
  days: string[],
  out: { diet: Record<string, Record<string, string>>; oral: Record<string, Record<string, string>>; ex: Record<string, Record<string, string>> },
  weekStart: string,
) {
  const today = todayISO()
  const tube = r.mealForm.includes('경관')
  const dietKindKey = r.dietKind.includes('죽') ? 'k2' : r.dietKind.includes('경관') ? 'k3' : 'k1'
  const bathIdx = ['월', '화', '수', '목', '금', '토', '일'].indexOf(r.bathDay)
  days.forEach((date, di) => {
    if (date > today) return
    const k = `${r.id}|${date}`

    /* 2-2 — 끼니별 섭취량·물, 식사종류 */
    const diet: Record<string, string> = {}
    diet[dietKindKey] = '✓'
    if (dietKindKey === 'k3') diet.tube = '200'
    const meals = ['am', 'no', 'ev'] as const
    meals.forEach((m, mi) => {
      const low = (di + mi) % 5 === 4
      diet[`${m}.i`] = low ? '½미만' : mi === 2 && di % 6 === 5 ? '½이상' : '1'
      diet[`${m}.w`] = tube ? '' : String(120 + mi * 30 + (di % 3) * 10)
    })
    diet['sn.i'] = di % 4 === 2 ? '½이상' : '1'
    if ((di + 2) % 7 === 0) diet.note = '저녁 식사량 감소 — 죽으로 변경 제공'
    out.diet[k] = diet

    /* 2-3 — 구강관리 */
    const oral: Record<string, string> = { m1: '✓', m2: '✓', count: '3' }
    if (r.teeth.includes('틀니')) oral.m4 = '✓'
    else if (di % 2 === 0) oral.m3 = '✓'
    out.oral[k] = oral

    /* 2-4 — 시간대별 배설(소변 위주, 대변은 이틀에 한 번) */
    const ex: Record<string, string> = {}
    const hours: [string, string, string][] = [
      ['06', '20', '○'],
      ['09', '10', '○'],
      ['12', tube ? '' : '35', tube ? '' : '△'],
      ['15', '05', '○'],
      ['18', '40', '○'],
      ['21', '15', '△'],
      ['24', '50', '○'],
    ]
    hours.forEach(([h, min, u], hi) => {
      const stool = (di + hi) % 9 === 0 ? '○' : ''
      const change = hi === 1 || hi === 4 ? '✓' : ''
      const parts = [min, u, stool, change]
      if (parts.some(Boolean)) ex[h] = parts.join('|')
    })
    out.ex[k] = ex
  })
  const wk = `${r.id}|W|${weekStart}`
  out.ex[wk] = { method: r.foley ? '유치도뇨관삽입' : r.posture === '활동' ? '스스로' : '기저귀' }
  /* 목욕한 날은 작성자 서명을 기본 지정해 두지 않는다(전자서명은 직접 한다) */
  void bathIdx
}

/* ── 2-6 체위변경기록 · 2-7 야간 순찰 · 4-1 조리실 위생점검 · 3-2 투약기록 기본값 ──
 * 새 화면이 처음 열릴 때 빈 화면이 아니라 원본 양식에 맞는 시연 기록으로 채운다.
 * (사용자가 직접 적은 값은 건드리지 않는다 — 비어 있는 저장본에만 보탠다.) */
const POS_SEED_HOURS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24']

export function seedCarePosition(residents: Resident[], today: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  const y = Number(today.slice(0, 4))
  const m = Number(today.slice(5, 7))
  /* 이번 달 + 지난달 말(최근 45일)까지 채운다 — 월초 주가 지난달에 걸쳐도 빈 날이 생기지 않게 */
  const days = monthDates(y, m).filter((d) => d <= today)
  for (let i = 1; i <= 45; i++) {
    const d = addDays(`${y}-${String(m).padStart(2, '0')}-01`, -i)
    if (!days.includes(d)) days.unshift(d)
  }
  const yesterday = addDays(today, -1)
  residents.forEach((r) => {
    if (r.posture === '활동') return
    days.forEach((d) => {
      /* 오늘은 비워 둔다 — 지침표가 「서명 대기」로 깔린 아침 화면을 보여 주고,
       * 종사자가 [✓ 지침대로 실시 · 내 서명]을 눌러 채우는 흐름을 그대로 보이게 한다. */
      if (d >= today) return
      const cells: Record<string, string> = {}
      POS_SEED_HOURS.forEach((h) => {
        /* 지침(표준 24시간표)과 같은 자세로 적는다 — 같은 시간대는 매일 같은 자세 */
        const g = guideCodeAt({ slots: STANDARD_GUIDE }, h)
        /* 어제 10시 한 칸은 예외(외진) 사례 — 화면·인쇄에서 「예외 수정」 표시를 보여 준다 */
        if (d === yesterday && h === '10' && r.id === '어1') {
          cells[`h${h}`] = '1'
          cells[`g${h}`] = g
          cells[`x${h}`] = '외진 다녀온 뒤 앙와위 유지'
          cells[`w${h}`] = '직4'
          return
        }
        cells[`h${h}`] = g
        cells[`g${h}`] = g
        cells[`w${h}`] = '직4'
      })
      out[`${r.id}|${d}`] = cells
    })
  })
  return out
}

/* ── 2-6 체위변경 지침 — 시연용 어르신(와상·준와상)에게 표준 지침을 등록해 둔다 ──
 *  · 실물 지침표(06~07 (반)좌위 → 07~09 앙와위 → 09~10 좌측위 …)를 그대로 쓴다.
 *  · 활동(자립) 어르신은 체위변경 대상이 아니므로 넣지 않는다.
 *  · 실제 기관(전용 사이트)은 이 기본값을 쓰지 않는다 — cleanState에서 빈 값으로 시작하고,
 *    [📋 수급자별 지침 설정]에서 그 어르신의 지침을 등록해야 한다. */
export function seedPositionGuides(residents: Resident[], today: string): Record<string, PositionGuide> {
  const out: Record<string, PositionGuide> = {}
  const at = `${addDays(today, -41)} 09:20`
  residents.forEach((r) => {
    if (r.posture === '활동') return
    out[r.id] = {
      slots: { ...STANDARD_GUIDE },
      note: STANDARD_GUIDE_NOTE,
      updatedAt: at,
      updatedBy: '직2',
      standard: true,
    }
  })
  return out
}

export function seedCareNight(today: string): Record<string, CareNightDay> {
  const out: Record<string, CareNightDay> = {}
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, -i)
    const checks1: Record<string, boolean> = {}
    const checks2: Record<string, boolean> = {}
    ;['status', 'rail', 'wander', 'door', 'window', 'fire', 'light', 'contact', 'path', 'etc'].forEach((k) => {
      if (k === 'etc') return
      checks1[k] = true
      checks2[k] = true
    })
    out[d] = {
      dayHandover: i === 0 ? '주간 특이사항 없음. 박종수 저녁 식사 1/2 섭취, 박영희 오후 프로그램 참여.' : '주간 특이사항 없음.',
      nightHandover: i === 0 ? '야간 순찰 2회 실시. 24:30 박영희 배회 1회 — 생활실 안내 후 안정. 02:10 화재경보기 오작동 확인 후 조치.' : '야간 순찰 2회 실시, 특이사항 없음.',
      prepTime: '21:30',
      present: '10',
      capacity: '10',
      prep: { ext: true, exit: true, clear: true, contact: true, kit: true },
      checks: { '1': checks1, '2': checks2 },
      checkAt: { '1': '24:00', '2': '04:00' },
      checkDay: { '1': '당일', '2': '익일' },
      special: i === 0 ? '24:30 박영희 생활실 밖 배회 / 02:10 화재경보기 오작동' : '',
      action: i === 0 ? '배회 원인 확인 후 낮 프로그램 참여 독려, 시설장 06:30 보고. 경보기 점검 요청.' : '',
      specials: i === 0 ? { '1': '24:30 박영희 생활실 밖 배회', '2': '02:10 화재경보기 오작동' } : {},
      actions:
        i === 0
          ? { '1': '생활실 안내 후 24:45 입실 확인, 안정됨', '2': '경보기 점검 요청, 시설장에게 06:30 보고' }
          : {},
      chief: { hand: true, order: true, time: true, action: true },
      author: '직4',
    }
  }
  return out
}

export function seedKitchenDaily(today: string): Record<string, Record<string, string>> {
  const ws = startOfWeek(today)
  const cells: Record<string, string> = {}
  const items = ['floor', 'table', 'serve', 'water', 'kfloor', 'tools', 'dish', 'board', 'sink', 'trash', 'prep', 'keep', 'servekeep', 'expire', 'order', 'ffloor', 'frozen', 'chill', 'utensil', 'towel', 'facility', 'arrange', 'pest', 'vent', 'clean']
  items.forEach((k, ii) => {
    for (let dow = 0; dow < 7; dow++) {
      const d = addDays(ws, dow)
      if (d > today) continue
      cells[`${k}|${dow}`] = (ii + dow) % 17 === 5 ? '△' : (ii + dow) % 29 === 7 ? '×' : '○'
    }
  })
  cells['action|2'] = '배수구 냄새 — 세척·소독 실시'
  return { [ws]: cells }
}

export function seedMedPlan(residents: Resident[], today: string): Record<string, MedPlanSheet> {
  const ym = today.slice(0, 7)
  const out: Record<string, MedPlanSheet> = {}
  residents.forEach((r, i) => {
    const base = 0
    const rows: MedRxRow[] = [
      { id: `rx-${r.id}-am1`, group: 'am', timing: '전', dept: '신경과', startDate: `${ym}-01`, startCount: 41 - base },
      { id: `rx-${r.id}-am2`, group: 'am', timing: '전', dept: '감염내과', startDate: `${ym}-10`, startCount: 6 },
      /* 아침 식후 약 — 전/후 투약시간이 함께 자동으로 채워지는 예 */
      { id: `rx-${r.id}-am3`, group: 'am', timing: '후', dept: '내과', startDate: `${ym}-01`, startCount: 30 },
      { id: `rx-${r.id}-pm1`, group: 'pm', timing: '전', dept: '정형외과', startDate: `${ym}-10`, startCount: 6 },
      { id: `rx-${r.id}-ev1`, group: 'ev', timing: '전', dept: '신경과', startDate: `${ym}-01`, startCount: 35 - base },
      { id: `rx-${r.id}-bed1`, group: 'bed', timing: '전', dept: '감염내과', startDate: `${ym}-12`, startCount: 5 },
      { id: `rx-${r.id}-prn1`, group: 'prn', timing: '', dept: '감염내과', startDate: `${ym}-01`, startCount: 39 - base },
    ]
    out[r.id] = {
      rows,
      stops: r.id === '어2' ? [{ id: `st-${r.id}-1`, from: `${ym}-05`, to: `${ym}-09`, reason: '병원입원' }] : [],
      prnLabel: '필요 시 / 아침 식전',
      memo:
        i === 0
          ? '아침 신경과 2정·감염내과 1정 / 점심 정형외과 1정 / 저녁 신경과 1정 / 취침 감염내과 1정 / 아침 식전 감염내과 1정 (가상 처방) · 12/05~09 병원입원으로 자동 차감 중지'
          : '기본 처방(가상)',
      updatedAt: new Date().toISOString(),
    }
  })
  return out
}

/** 이번 달 투약시간·제공자 예시(어2) — 실제 시각은 매일 달라 직접 적는다 */
export function seedMedMonths(today: string): Record<string, MedMonthSheet> {
  const ym = today.slice(0, 7)
  const days: Record<string, Record<string, MedSlotVal>> = {}
  const times: Record<string, string[]> = {
    am: ['8:25', '8:29', '8:31'],
    pm: ['12:30', '12:28', '12:26'],
    ev: ['17:24', '17:21', '17:27'],
    bed: ['20:40', '20:45', '20:38'],
    prn: ['7:45', '7:43', '7:41'],
  }
  for (let i = 1; i <= 3; i++) {
    const dd = String(i).padStart(2, '0')
    if (dd > today.slice(8)) break
    const row: Record<string, MedSlotVal> = {}
    ;(['am', 'pm', 'ev', 'bed', 'prn'] as const).forEach((g) => {
      row[`t:${g}`] = { t: times[g][i - 1] }
      row[`by:${g}`] = { by: i === 2 ? '직3' : '직2' }
    })
    days[dd] = row
  }
  return {
    [`어2|${ym}`]: {
      days,
      note: '12/02 어지럼으로 아침 투약 1회 보류(의사 확인). 12/03부터 정상 투약. 유효기간 경과 약품 3정 폐기 — 폐기대장 기록.',
    },
  }
}


/** 2-2 ~ 2-4 · 2-6 · 2-7 · 4-1 · 3-2 기본값을 저장본에 보탠다.
 *  · 이미 값이 있는 저장본(직접 적은 기록)은 건드리지 않는다. */
export function withCareSheets(state: AppState): AppState {
  let next = state
  const today = todayISO()
  if (!(next.careDiet || next.careOral || next.careExcretion)) {
    const days = weekDates(today)
    const weekStart = startOfWeek(today)
    const diet: Record<string, Record<string, string>> = {}
    const oral: Record<string, Record<string, string>> = {}
    const ex: Record<string, Record<string, string>> = {}
    ;(next.residents ?? []).forEach((r) => seedCareSheets(r, days, { diet, oral, ex }, weekStart))
    next = { ...next, careDiet: diet, careOral: oral, careExcretion: ex }
  }
  if (!next.carePosition) next = { ...next, carePosition: seedCarePosition(next.residents ?? [], today) }
  /* 2-6 체위변경 지침 — 저장본에 아예 없을 때만(예전 시연 저장본) 표준 지침을 보탠다.
   * 전용 사이트는 cleanState가 positionGuides:{} 로 시작하므로 이 줄이 값을 넣지 않는다. */
  if (!next.positionGuides) next = { ...next, positionGuides: seedPositionGuides(next.residents ?? [], today) }
  if (!next.careNight) next = { ...next, careNight: seedCareNight(today) }
  if (!next.kitchenDaily) next = { ...next, kitchenDaily: seedKitchenDaily(today) }
  if (!next.medPlans) next = { ...next, medPlans: seedMedPlan(next.residents ?? [], today) }
  return next
}

/** 기록지 머리말 수급자 상태 — 가상 데이터 기준 */
function seedCareStatus(r: Omit<Resident, 'docs'>): CareStatus {
  const conditions: string[] = []
  if (r.posture === '와상') conditions.push('와상')
  else if (r.posture === '준와상') conditions.push('준와상')
  else conditions.push('자립')
  ;['치매', '중풍', '고혈압', '당뇨', '관절염', '욕창'].forEach((d) => {
    if (r.disease.includes(d) || (d === '중풍' && r.disease.includes('뇌졸중'))) conditions.push(d)
  })
  if (r.teeth.includes('틀니')) conditions.push('틀니(부분/전체)')
  if (r.ltube) conditions.push('비위관(L-tube)')
  if (r.foley) conditions.push('고정소변배출관(유치도뇨관)')
  if (r.bowel.includes('기저귀') || !r.foley) conditions.push('기저귀')
  return {
    conditions,
    pressureSite: r.disease.includes('욕창') ? '천골부' : '',
    antiTool: r.posture === '활동' ? '' : '에어매트',
  }
}

/* ── 수급자 건강관리 기록지(3-1) 주 단위 초기값 ── */
function seedNurseWeek(rid: string, days: string[], foley: boolean, posture: string): NurseWeek {  const cells: Record<string, Record<string, string>> = {}
  const today = todayISO()
  days.forEach((date, di) => {
    if (date > today) return
    cells[date] = {
      bp: di % 2 === 0 ? '118/74' : '120/76',
      pulse: String(70 + (di % 4) * 2),
      temp: di % 2 === 0 ? '36.5' : '36.6',
      breath: '18',
      weight: di === 0 ? '54.0' : '',
      sugarPre: '',
      sugarPost: '',
      position: posture === '활동' ? '해당 없음' : '변경 확인',
      antiTool: posture === '활동' ? '' : '에어매트',
      pressure: '무',
      woundSite: '',
      woundCare: '',
      foleyUse: foley ? '유' : '무',
      foleyCare: foley && di === 2 ? '소독' : '',
      urine: foley ? '4' : '5',
      stool: di % 2 === 0 ? '1' : '',
      bowel: di % 5 === 3 ? '변비' : '양호',
      suction: '',
      oxygen: '무',
      oxygenL: '',
      painSite: '',
      painCare: '',
      restraint: '무',
      otherRestraint: '',
    }
  })
  return { cells, special: '', author: '직2' }
}

/**
 * 욕창 추이(12-9) 기본 8주 기록 — 위험도(Braden 합계)에 따라 8주 전부터 단계가
 * 바뀌는 흐름과 체위변경 체크를 채운다(가상 샘플).
 * · 시드 생성과 저장본 올리기(v28)가 같은 규칙을 쓰도록 한 곳에 둔다.
 */
export function fillPressureHistory(
  nurseWeek: Record<string, NurseWeek>,
  residents: Resident[],
  assessments: AppState['assessments'],
  weekStart: string,
  today: string,
  /** true면 이미 기록이 있는 주는 건드리지 않고 빈 주만 채운다(저장본 보완용) */
  onlyMissing = false,
) {
  residents.forEach((r, ri) => {
    const risk = Object.values(assessments[r.id]?.[0]?.pressure ?? {}).reduce((a, b) => a + b, 0)
    const high = risk <= 13
    const mid = risk > 13 && risk <= 18
    for (let w = 7; w >= 0; w--) {
      const wk = addDays(weekStart, -7 * w)
      const key = `${r.id}|${wk}`
      if (onlyMissing && nurseWeek[key]?.pressure) continue
      const base = nurseWeek[key] ?? { cells: {}, special: '', author: '직2' }
      const step = 7 - w
      const stage = high
        ? step < 2
          ? '3단계(전층결손)'
          : step < 4
            ? '2단계(부분결손)'
            : step < 6
              ? '1단계(발적)'
              : '없음'
        : mid
          ? step < 2
            ? '2단계(부분결손)'
            : step < 4
              ? '1단계(발적)'
              : '없음'
          : '없음'
      const cells: Record<string, Record<string, string>> = { ...base.cells }
      weekDates(wk).forEach((d, di) => {
        if (d > today) return
        const c = { ...(cells[d] ?? {}) }
        ;['08', '10', '12', '14', '16', '18', '20', '22'].forEach((t, ti) => {
          if ((di + ti * 2 + ri + step) % 11 !== 0) c[`pos_${t}`] = '✓'
        })
        c.position = r.posture === '활동' ? '해당 없음' : '변경 확인'
        c.antiTool = r.posture === '활동' ? '' : '에어매트'
        c.pressure = stage === '없음' ? '무' : '유'
        c.woundSite = stage === '없음' ? '' : '천골부'
        cells[d] = c
      })
      nurseWeek[key] = {
        ...base,
        cells,
        pressure: {
          site: stage === '없음' ? '' : '천골부',
          stage,
          tool: risk <= 18 ? '에어매트' : '욕창예방매트리스',
          note: stage === '없음' ? '' : '2시간마다 체위변경, 피부 상태 관찰 중',
        },
      }
    }
  })
}

/* ───────── 1-7 수급자 연간 현황(건강검진·예방접종·노인인권 교육) ───────── */

function seedAnnuals(residents: Resident[], year: number): Record<string, AnnualHealth> {
  const out: Record<string, AnnualHealth> = {}
  residents.forEach((r, i) => {
    const checked = true
    out[`${year}|${r.id}`] = {
      checkupDate: checked ? `${year}-0${i % 2 ? 4 : 3}-${String(10 + i).padStart(2, '0')}` : '',
      checkupPlace: checked ? '한빛요양병원' : '',
      checkupResult: checked ? (i === 2 ? '유소견' : '정상') : '미실시',
      fluDate: i === 6 ? '' : `${year}-10-${String(14 + (i % 10)).padStart(2, '0')}`,
      /* 36 백신 접종률 — 3-7-1 예방접종 관리가 읽는 접종 여부(가상: 어7 독감 미접종) */
      fluState: i === 6 ? '미접종' : '접종',
      covidState: i % 2 === 0 ? '접종' : i === 3 ? '미접종' : '',
      etcName: i % 4 === 0 ? '폐렴구균' : '',
      etcState: i % 4 === 0 ? '접종' : '',
      etcDate: i % 4 === 0 ? `${year}-10-20` : '',
      pneumoDate: i % 3 === 0 ? `${year}-10-20` : '',
      covidDate: i % 2 === 0 ? `${year}-11-05` : '',
      rightsDate: `${year}-0${i % 2 ? 5 : 6}-${String(12 + i).padStart(2, '0')}`,
      rightsMethod: i % 3 === 0 ? '집합교육' : i % 3 === 1 ? '사이버교육' : '개별교육',
      memo: i === 2 ? '빈혈 소견 — 철분제 복용 중(계약의사 처방)' : '',
    }
  })
  return out
}

/* ───────── 입소 계약서(장기요양급여 이용계약서) ───────── */

function seedContracts(residents: Resident[]): Record<string, CareContract> {
  const out: Record<string, CareContract> = {}
  const table = DEFAULT_FEE_TABLE
  const days = table.daysPerMonth
  const mealDay = mealDayOf(table)
  const snackDay = table.meal.snack
  residents.forEach((r, i) => {
    const fee = feeOfGrade(r.grade)
    /* 비급여 — 명세서 [별지 제24호서식] 항목 순서대로 넣어 둔다.
     * ④ 식사재료비(1일 단가) · ⑤ 상급침실료(월) · ⑥ 이·미용비(월) · ⑦ 간식비(1일)·기타(월)
     * 2026-12-11부터는 7-2 표준 수가표(feeMode 'table')를 그대로 따르고,
     * 아래 값은 계약서에 그대로 인쇄할 때 쓰는 시작값이다. */
    const roomType = roomTypeOf(r.room)
    const roomFee = roomRateOf(table, roomType) * days
    const extraFee = roomFee + mealDay * days + snackDay * days
    out[r.id] = {
      rid: r.id,
      no: `2026-${String(i + 1).padStart(3, '0')}`,
      date: r.admitDate,
      from: r.admitDate,
      to: addDays(r.admitDate, 365 * 2 - 1),
      serviceType: '시설급여(노인요양시설)',
      grade: r.grade,
      dailyFee: String(fee.daily),
      daysPerMonth: String(fee.days),
      copayRate: String(r.copayRate ?? 20),
      extraFee: String(extraFee),
      roomType,
      roomFee: String(roomFee),
      roomUnit: '월',
      mealFee: String(mealDay),
      mealUnit: '일',
      snackFee: String(snackDay),
      snackUnit: '일',
      beautyFee: '0',
      otherExtraFee: '0',
      extraNote: '',
      feeMode: 'table',
      payDay: '매월 5일',
      payMethod: i % 2 === 0 ? '자동이체' : '카드',
      scheduleDays: '주 7일(연중)',
      scheduleTimes: '09:00 ~ 18:00 (야간 당직 상시)',
      scheduleNote: `목욕 ${r.bathDay}요일 · 프로그램 주 5회 · 물리(작업)치료 주 3회`,
      special: roomFee
        ? `${r.room} 사용에 따른 상급침실료 1일 ${roomRateOf(table, roomType).toLocaleString('ko-KR')}원(월 ${roomFee.toLocaleString('ko-KR')}원)은 급여비용과 별도로 부과하며, 퇴소 시 일할 계산한다.`
        : '없음',
      repName: '직2',
      staffId: r.staffId,
      residentSigned: !(i === 7),
      guardianSigned: !(i === 7),
      note: i === 7 ? '보호자 서명 요청 후 회수 대기 중입니다.' : '',
    }
  })
  return out
}

/* ───────── 급여변경 사유서 ───────── */

function seedChangeReqs(today: string): ChangeRequest[] {
  return [
    {
      id: 'ch1',
      rid: '어2',
      date: addDays(today, -14),
      kind: '급여일정 변경',
      before: '물리(작업)치료 주 2회(화·금)',
      after: '물리(작업)치료 주 3회(월·수·금)',
      reason: '상태 변화에 따라 재활 횟수를 조정하고 보호자에게 안내함.',
      noticeDate: addDays(today, -16),
      agreed: true,
      author: '직1',
    },
    {
      id: 'ch2',
      rid: '어5',
      date: addDays(today, -5),
      kind: '수가 변경',
      before: '3등급 시설급여 일당 80,520원',
      after: '2등급 시설급여 일당 88,860원',
      reason: '인정등급 변경에 따라 급여비용을 변경하고 보호자에게 안내함.',
      noticeDate: addDays(today, -7),
      agreed: true,
      author: '직1',
    },
    {
      id: 'ch3',
      rid: '어8',
      date: addDays(today, -2),
      kind: '담당자 변경',
      before: '담당 요양보호사 박선미',
      after: '담당 요양보호사 최은정',
      reason: '근무표 개편으로 담당자를 변경하고 보호자에게 안내함. 동의 회수 전.',
      noticeDate: addDays(today, -3),
      agreed: false,
      author: '직2',
    },
  ]
}

/* ───────── 운영위원회·보호자 회의록 ───────── */

function seedMinutes(today: string): MeetingMinute[] {
  return [
    {
      id: 'mt1',
      kind: '운영위원회',
      round: '2026년 제4차',
      date: addDays(today, -9),
      time: '14:00',
      place: '아름다운요양원 2층 회의실',
      attendees: ['김병조', '이상훈', '한정희', '외부 위원 김태호', '외부 위원 윤성호'],
      absent: '위원 1명(이덕수) 사전 불참 통보',
      agenda: '1) 2026년 4분기 운영 현황 보고 2) 2027년 사업계획(안) 심의 3) 급식 위생 개선 건의',
      intro: '운영위원회를 분기 1회 개최하였으며, 위원 5명 중 4명이 참석하여 성원을 갖추었다. (샘플 안건)',
      report: '1. 분기 운영 현황을 보고하였다. 2. 시설 점검 결과 보완 사항 1건을 조치하였다. 3. 종사자 교육 이수 현황을 보고하였다.',
      review: '1. 프로그램 다양화 요청이 있었다. 2. 급식 만족도 개선 건의가 있었다. 3. 방문객 관리 기준 강화 의견이 있었다.',
      decision: '1. 사업계획(안)을 원안 가결하였다. 2. 안내문 게시를 결정하였다. 3. 차기 회의는 2월에 개최한다.',
      nextDate: '2027-02-12',
      chair: '직1',
      author: '직1',
    },
    {
      id: 'mt2',
      kind: '보호자 간담회',
      round: '2026년 하반기',
      date: addDays(today, -4),
      time: '11:00',
      place: '프로그램실',
      attendees: ['이상훈', '한정희', '김상현', '박지훈', '최미경', '김태호', '이선영'],
      absent: '이덕수·정민수·강현우 사전 연락 후 불참',
      agenda: '1) 하반기 급여제공 결과 안내 2) 겨울철 건강관리 3) 건의사항 청취',
      intro: '보호자와의 정기 소통을 위해 반기 1회 간담회를 개최하였다. (샘플 안건)',
      report: '1. 급여제공 결과를 개별 안내하였다. 2. 계절 건강관리와 면회 예약 방법을 설명하였다.',
      review: '1. 면회 시간 확대 건의가 있었다. 2. 식단 반영 요청이 있었다. 3. 앱 알림 개선 의견이 있었다.',
      decision: '1. 주말 예약을 2건까지 허용한다. 2. 선호도 조사 결과를 다음 식단에 반영한다. 3. 발송 내역을 매주 점검한다.',
      nextDate: '2027-05-14',
      chair: '직2',
      author: '직1',
    },
  ]
}

/* ───────── 입·퇴소 및 계약종료 (1-3) ───────── */

function seedAdmissions(today: string): AdmissionEvent[] {
  return [
    {
      id: 'ad1',
      rid: '어1',
      kind: '입소',
      date: '2026-01-12',
      from: '2026-01-12',
      to: '2028-01-11',
      grade: '2등급',
      room: '201호 1인실',
      reason: '',
      settle: '0',
      settleState: '완납',
      returned: [],
      noticeDate: '2026-01-09',
      handover: '입소 계약서·개인정보 동의서·급여제공 안내문·응급연락 안내문 제공 완료',
      note: '입소 시 건강검진 결과와 복약 정보를 확인함. (가상 기록)',
      author: '직1',
    },
    {
      id: 'ad2',
      rid: '어2',
      kind: '입소',
      date: '2026-02-09',
      from: '2026-02-09',
      to: '2028-02-08',
      grade: '3등급',
      room: '202호 1인실',
      reason: '',
      settle: '0',
      settleState: '완납',
      returned: [],
      noticeDate: '2026-02-05',
      handover: '입소 계약서·개인정보 동의서·급여제공 안내문 제공 완료',
      note: '가족 면회 일정을 1-4 상담일지에 함께 기록함.',
      author: '직1',
    },
    {
      id: 'ad3',
      rid: '어5',
      kind: '계약갱신',
      date: addDays(today, -20),
      from: addDays(today, -20),
      to: addDays(today, 345),
      grade: '2등급',
      room: '203호 2인실',
      reason: '계약기간 만료 전 재계약',
      settle: '0',
      settleState: '완납',
      returned: [],
      noticeDate: addDays(today, -25),
      handover: '급여제공계획 변경 사유서와 함께 보호자에게 안내함',
      note: '보호자 요청으로 납부일을 매월 10일에서 15일로 변경함.',
      author: '직1',
    },
    {
      id: 'ad4',
      rid: '어9',
      kind: '계약종료',
      date: addDays(today, 30),
      from: '2026-01-20',
      to: addDays(today, 30),
      grade: '4등급',
      room: '204호 2인실',
      reason: '계약기간 만료 예정 — 재계약 상담 중',
      settle: '0',
      settleState: '미납',
      returned: [],
      noticeDate: addDays(today, 5),
      handover: '재계약 의사 확인 후 1-1 입소 계약서 갱신 예정',
      note: '예정 기록입니다. 처리 후 상태를 바꿔 주세요.',
      author: '직1',
    },
    /* 어10 김상우 — 2019년 입소, 2026년 인정기간 갱신에 따른 계약갱신 */
    {
      id: 'ad10-1',
      rid: DEMO10_ID,
      kind: '입소',
      date: '2019-05-20',
      from: '2019-05-20',
      to: '2021-05-19',
      grade: '2등급',
      room: '205호 1인실',
      reason: '',
      settle: '0',
      settleState: '완납',
      returned: [],
      noticeDate: '2019-05-15',
      handover: '입소 계약서·개인정보 동의서·각종 서약·동의서 13종·급여제공 안내문·응급연락 안내문 제공 완료',
      note: '입소 시 건강검진 결과와 복약(인슐린·치매약) 정보를 확인함.',
      author: '직1',
    },
    {
      id: 'ad10-2',
      rid: DEMO10_ID,
      kind: '계약갱신',
      date: '2026-01-16',
      from: '2026-01-16',
      to: '2027-01-31',
      grade: '2등급',
      room: '205호 1인실',
      reason: '장기요양 인정기간 갱신에 따른 이용계약 갱신',
      settle: '0',
      settleState: '완납',
      returned: [],
      noticeDate: '2026-01-12',
      handover: '2026년 급여제공계획과 함께 보호자(김상우 보호자)에게 안내하고 서명을 받음',
      note: '2026년 전반기 급여제공계획을 설명하고 보호자 동의를 받음.',
      author: '직1',
    },
  ]
}

/* ───────── 고충처리·노인인권·학대예방 (7-3) ───────── */

function seedRights(today: string): RightsCase[] {
  return [
    {
      id: 'rc1',
      rid: '어3',
      kind: '고충',
      date: addDays(today, -12),
      reporter: '이덕수',
      channel: '보호자앱',
      content: '저녁 식사 온도가 식어서 제공된다는 의견이 접수되었다. (샘플)',
      investigation: '배식 시간과 보온 용기를 확인한 결과, 배식 후 이동 시간이 길어지는 구간이 있었다.',
      action: '보온 카트 배치를 조정하고 배식 담당자를 지정하였다. 보호자에게 조치 결과를 안내하였다.',
      state: '조치 완료',
      reportTo: '없음',
      noticeDate: addDays(today, -10),
      secret: false,
      author: '직1',
    },
    {
      id: 'rc2',
      rid: '어6',
      kind: '고충',
      date: addDays(today, -2),
      reporter: '정민수',
      channel: '전화',
      content: '면회 가능 시간대를 조금 넓혀 달라는 요청이 있었다. (샘플)',
      investigation: '주말 면회 예약 현황과 근무 인력을 확인 중이다.',
      action: '',
      state: '조사 중',
      reportTo: '없음',
      noticeDate: '',
      secret: false,
      author: '직1',
    },
    {
      id: 'rc3',
      rid: undefined,
      kind: '예방점검',
      date: addDays(today, -40),
      reporter: '김병조',
      channel: '자체 점검',
      content: '노인인권·학대예방 자체 점검표(10항목)를 실시하였다. (샘플)',
      investigation: '신체적·정서적 학대, 방임, 재산 관리 4개 영역을 점검하였다.',
      action: '종사자 인권교육을 분기 1회 실시하고, 보호자 안내문을 게시하였다.',
      state: '종결',
      reportTo: '없음',
      noticeDate: '',
      secret: false,
      author: '직2',
    },
  ]
}

/* ───────── 재해재난·비상연락망 (7-4) ───────── */

function seedDisasters(today: string): DisasterDrill[] {
  return [
    {
      id: 'ds1',
      date: addDays(today, -35),
      kind: '화재',
      type: '훈련',
      content: '화재 대피 훈련 — 2층 조리실 발화 상황을 가정하여 대피로와 대피 장소를 확인하였다. (샘플)',
      action: '거동 가능 어르신은 보행 유도, 와상 어르신은 휠체어·이동 보조로 대피하였다. 소화기 사용법을 교육하였다.',
      report: '훈련 결과를 자체 기록으로 보관',
      participants: ['직1', '직2', '직3', '직4', '직5', '직6'],
      minutes: '40',
      author: '직2',
    },
    {
      id: 'ds2',
      date: addDays(today, -18),
      kind: '정전',
      type: '점검',
      content: '정전 대비 비상조명·비상전원·의료기기 작동 상태를 점검하였다.',
      action: '비상조명 3개소 배터리 교체, 휴대용 산소 공급기 위치를 확인하였다.',
      report: '없음',
      participants: ['직2', '직3'],
      minutes: '30',
      author: '직2',
    },
    {
      id: 'ds3',
      date: addDays(today, -5),
      kind: '폭설·한파',
      type: '점검',
      content: '동절기 대비 출입구 결빙, 난방 상태, 비상 식수를 점검하였다.',
      action: '출입구 미끄럼 방지 매트를 설치하고, 비상 식수 3일분을 비치하였다.',
      report: '없음',
      participants: ['직2', '직7'],
      minutes: '25',
      author: '직2',
    },
  ]
}

function seedContacts(): EmergencyContact[] {
  return [
    { id: 'ec1', kind: '내부', role: '총괄 책임', name: '김병조', phone: '010-2000-0001', alt: '031-000-0000', note: '상황 판단·외부 보고' },
    { id: 'ec2', kind: '내부', role: '현장 지휘', name: '이상훈', phone: '010-0000-0002', alt: '', note: '대피 유도·인원 확인' },
    { id: 'ec3', kind: '내부', role: '간호·응급', name: '김미숙', phone: '010-0000-0003', alt: '', note: '부상자 처치·의료기관 연계' },
    { id: 'ec4', kind: '내부', role: '대피 유도', name: '이영자', phone: '010-0000-0004', alt: '', note: '1층 생활실 담당' },
    { id: 'ec5', kind: '내부', role: '대피 유도', name: '박선미', phone: '010-0000-0005', alt: '', note: '2층 생활실 담당' },
    { id: 'ec6', kind: '내부', role: '기록·연락', name: '한정희', phone: '010-0000-0007', alt: '', note: '보호자 연락·기록' },
    { id: 'ec7', kind: '외부', role: '소방·구급', name: '119', phone: '119', alt: '', note: '화재·응급 환자 이송' },
    { id: 'ec8', kind: '외부', role: '지방자치단체', name: '관할 시·군·구', phone: '000-000-0000', alt: '', note: '재난 상황 보고' },
    { id: 'ec9', kind: '외부', role: '한국전력', name: '전기 공급사', phone: '123', alt: '', note: '정전 신고' },
    { id: 'ec10', kind: '외부', role: '도시가스', name: '가스 공급사', phone: '1544-0000', alt: '', note: '가스 누출 신고' },
    { id: 'ec11', kind: '외부', role: '협력 병원', name: '한빛요양병원', phone: '031-000-1000', alt: '', note: '응급 이송·진료 연계' },
    { id: 'ec12', kind: '외부', role: '건강보험공단', name: '지사', phone: '1577-1000', alt: '', note: '재난 피해·급여 보고' },
  ]
}

function seedAnnualPlan(today: string): AnnualPlan {
  const y = today.slice(0, 4)
  return {
    months: {
      '1': '\u2022 \uc5f0\uac04 \uc0ac\uc5c5\uacc4\ud68d \uc218\ub9bd\u00b7\ubcf4\uace0 \u2022 \uc885\uc0ac\uc790 \uac74\uac15\uac80\uc9c4 \uacc4\ud68d \u2022 \ub3d9\uc808\uae30 \uc548\uc804\uc810\uac80',
      '2': '\u2022 1\ubd84\uae30 \uc6b4\uc601\uc704\uc6d0\ud68c \u2022 \uc0c1\ubc18\uae30 \uae09\uc5ec\uc81c\uacf5\uacc4\ud68d \u2022 \uc2dd\ub2e8 \uc120\ud638\ub3c4 \uc870\uc0ac',
      '3': '\u2022 \ub178\uc778\uc778\uad8c\u00b7\ud559\ub300\uc608\ubc29 \uad50\uc721 \u2022 \uc18c\ubc29\uc2dc\uc124 \uc791\ub3d9\uc810\uac80 \u2022 \ubd04\ucca0 \ud658\uacbd\uc815\ube44',
      '4': '\u2022 \uc0c1\ubc18\uae30 \uae09\uc5ec\uc81c\uacf5\uacb0\uacfc\ud3c9\uac00 \u2022 \uc7a5\uae30\uc694\uc591 \uc218\uac00 \ubcc0\uacbd \ud655\uc778 \u2022 \uccb4\uc704\ubcc0\uacbd \uad50\uc721',
    },
    goal: `${y}년에는 기록의 적시성과 개별 급여의 질을 높이고, 안전·인권 중심 운영을 유지한다. (가상 계획)`,
    author: '직2',
    /* 5-3 초기 일정 — 사용자의 구글 캘린더에서 옮긴 평가 점검·교육·안전점검 27건 */
    events: EVAL_SCHEDULE.map((e) => ({ ...e })),
  }
}

/* ───────── 월간 점검표 ───────── */

function seedChecklists(today: string): Record<string, CheckSheet> {
  const out: Record<string, CheckSheet> = {}
  const [y, m] = today.split('-').map(Number)
  const monthKey = `${y}-${String(m).padStart(2, '0')}`
  const dayMax = Number(today.slice(8)) - 1
  const plan: { screen: string; every: number; author: string; memo: string }[] = [
    { screen: 'm-6-2', every: 1, author: '직2', memo: '야간 점검 결과 특이사항 없음. (샘플)' },
    { screen: 'm-6-3', every: 7, author: '직2', memo: '정기점검 실시, 보완 사항 1건 조치 완료. (샘플)' },
    { screen: 'm-6-3-1', every: 3, author: '직2', memo: '환기·소독 점검 실시. (샘플)' },
  ]
  plan.forEach((p, pi) => {
    const set = CHECK_SETS[p.screen]
    if (!set) return
    const cells: Record<string, string> = {}
    const items = set.groups.flatMap((g) => g.items)
    for (let d = 1; d <= Math.max(1, dayMax); d += p.every) {
      items.forEach((it, ii) => {
        const seed = (d * 7 + ii * 3 + pi) % 23
        cells[`${it.key}|${d}`] = seed === 0 ? '×' : seed === 5 ? '△' : '○'
      })
    }
    out[`${p.screen}|${monthKey}`] = { cells, memo: p.memo, author: p.author }
  })
  return out
}

/* ───────── 투약 처방·체크 ───────── */

function seedMeds(residents: Resident[]): { meds: MedOrder[]; medChecks: Record<string, string[]> } {
  const meds: MedOrder[] = []
  const medChecks: Record<string, string[]> = {}
  const catalog: { drug: string; dose: string; route: string; times: string[]; note: string }[] = [
    { drug: '혈압강하제(가상품)', dose: '1정', route: '경구', times: ['08:00', '20:00'], note: '혈압 측정 후 투약' },
    { drug: '위장보호제(가상품)', dose: '1정', route: '경구', times: ['08:00'], note: '식후 30분' },
    { drug: '진통소염제(가상품)', dose: '1정', route: '경구', times: ['12:00'], note: '통증 호소 시' },
    { drug: '인슐린(가상품)', dose: '6단위', route: '주사', times: ['08:00', '17:00'], note: '혈당 확인 후 투여' },
    { drug: '연하보조 시럽(가상품)', dose: '5ml', route: '경구', times: ['08:00', '12:00', '17:00'], note: '식사 전' },
    { drug: '완하제(가상품)', dose: '1포', route: '경구', times: ['20:00'], note: '배변 상태 확인' },
    { drug: '피부외용제(가상품)', dose: '적당량', route: '외용', times: ['10:00', '16:00'], note: '욕창 부위 도포' },
    { drug: '흡입제(가상품)', dose: '1회', route: '흡입', times: ['08:00', '20:00'], note: '구강 세정 후 사용' },
    { drug: '철분제(가상품)', dose: '1정', route: '경구', times: ['12:00'], note: '비타민C와 함께' },
  ]
  residents.forEach((r, i) => {
    const n = 2 + (i % 2)
    const doses = [catalog[i % catalog.length], catalog[(i + 2) % catalog.length], catalog[(i + 4) % catalog.length]]
    doses.slice(0, n).forEach((d, j) => {
      meds.push({
        id: `md${i + 1}-${j + 1}`,
        rid: r.id,
        drug: d.drug,
        dose: d.dose,
        route: d.route,
        times: d.times,
        from: addDays(todayISO(), -30),
        to: addDays(todayISO(), 60),
        hospital: '한빛요양병원',
        note: d.note,
        author: '직2',
      })
    })
  })
  /* 오늘 오전분은 일부 체크된 상태로 둔다 */
  meds.slice(0, 6).forEach((m) => {
    const times = m.times.filter((t) => t <= '12:00')
    if (times.length) medChecks[`${m.id}|${todayISO()}`] = times
  })
  return { meds, medChecks }
}

/* ────────────────────────────────────────────────────────────────
 * 평가 준비 데모 채우기 — 40지표가 모두 '완료'로 보이도록 표준 항목명·날짜 흐름만
 * 흉내 낸 가상 샘플을 채운다. 실제 인물·기관·서류 문구는 쓰지 않는다.
 * (어르신 어1~어9 · 직원 직1~직9 · 기관기호 00000000000 만 사용)
 * ──────────────────────────────────────────────────────────────── */
function fillEvalDemo(s: AppState, today: string): AppState {
  const y = today.slice(0, 4)
  const rec = (k: string) => s.records[k] ?? []
  const push = (k: string, rows: MenuRecord[]) => {
    s.records[k] = [...rec(k), ...rows]
  }
  const admitted = s.residents.filter((r) => r.status !== '퇴소')

  /* 보관함 증빙 — 운영규정(필수 11개 항목) · 사업계획 · 생애말기돌봄 지침 */
  s.evalFiles = {
    ...s.evalFiles,
    '1': { name: `${y}년 운영규정(필수 11개 항목 포함) 표준안.hwp`, date: addDays(today, -40) },
    '2': { name: `${y}년 사업계획서(샘플).hwp`, date: addDays(today, -45) },
    '19': { name: `${y}년 생애말기돌봄 지침·임종돌봄 절차(샘플).hwp`, date: addDays(today, -50) },
  }

  /* 현장 확인 지표 자가 점검 — 모두 '잘 됨'으로 남긴 샘플 */
  const checkNo = [8, 32, 36, 37, 38, 40]
  checkNo.forEach((no, i) => {
    s.evalChecks[String(no)] = {
      date: addDays(today, -(3 + i)),
      verdict: '잘 됨',
      memo: '현장 확인 지표 자체 점검 실시, 보완 사항 없음. (샘플)',
      author: '직2',
      savedAt: nowStamp(),
    }
  })

  /* 야간보호 — 최근 7일 매일 순회 점검(22·02시) */
  push(
    'm-6-2',
    [1, 2, 3, 4, 5, 6, 7].map((d) => ({
      id: `dem-nt${d}`,
      values: {
        date: addDays(today, -d),
        kind: '야간보호',
        content: '22:00·02:00 야간 순회 — 욕창·낙상·배설·호흡 상태 확인, 특이사항 없음. (샘플)',
        result: '이상 없음',
        author: '직5',
      },
    })),
  )

  /* 34 간호 및 의료서비스 — 이번 달 계약의사 진료(월 2회) */
  push('m-3-8', [
    { id: 'dem-md3', values: { date: `${y}-${today.slice(5, 7)}-01`, kind: '촉탁', hospital: '한빛요양병원', reason: '계약의사 정기 방문진찰(샘플)', author: '직2' } },
    { id: 'dem-md4', values: { date: today, kind: '가정간호', hospital: '한빛요양병원', reason: '욕창 드레싱 및 간호 지도(샘플)', author: '직3' } },
  ])

  /* 26 목욕 — 이번 주 전원 목욕 제공 */
  const bathDate = addDays(today, -2)
  admitted.forEach((r) => {
    const key = `${r.id}|${bathDate}`
    const day = s.care[key] ?? { marks: {}, texts: {}, notes: {} }
    s.care[key] = { ...day, marks: { ...day.marks, bath: '✓' } }
  })

  /* 30 인지기능 프로그램 — 이번 주 3회 이상 */
  const cogSched = s.programScheds.find((ps) => {
    const prog = s.programs.find((p) => p.id === ps.programId)
    return prog?.type?.includes('인지')
  })
  if (cogSched) {
    const key = `${cogSched.id}|${today}`
    if (!s.programLogs[key]) {
      s.programLogs[key] = {
        content: '인지훈련(회상·계산) 프로그램을 실시함. 참여 수급자 모두 끝까지 참여함. (샘플)',
        participants: admitted.map((r) => r.id),
        special: '',
        author: cogSched.lead,
        done: true,
      }
    }
  }

  /* 시간준수 — 이번 달 1일 출퇴근은 계획 근무가 있는 직원만 (휴무일에 출퇴근을 만들지 않는다) */
  const monthStart = `${y}-${today.slice(5, 7)}-01`
  s.attendance = { ...s.attendance }
  s.shifts = { ...(s.shifts ?? {}) }
  s.staff.forEach((st) => {
    const key = `${st.id}|${monthStart}`
    if (s.attendance[key]) return
    const plan = planOf(st, s.shifts[st.id]?.[monthStart] ?? '―')
    if (!plan) return
    s.attendance[key] = { in: plan.in, out: plan.out, state: '정상', night: plan.night, memo: '계획 근무(샘플)' }
  })

  /* 보수교육 — 요양보호사 전원 이수 */
  push(
    'm-8-6-1',
    s.staff
      .filter((st) => st.roles.some((r) => r.includes('요양보호사')))
      .map((st, i) => ({ id: `dem-rtr${i + 1}`, values: { date: addDays(today, -25), staff: st.id, course: '요양보호사 보수교육(집합)', hours: '8', state: '이수 완료' } })),
  )

  /* 3 운영위원회 — 분기 1회, 올해 4회(표준 안건만) */
  const quarters = ['4분기', '3분기', '2분기', '1분기']
  push(
    'm-8-5',
    quarters.map((q, i) => ({
      id: `dem-oc${i + 1}`,
      values: {
        date: addDays(today, -(5 + i * 90)),
        kind: '운영위원회',
        place: '2층 회의실',
        attendee: '김병조, 이상훈, 한정희, 김태호, 윤성호 (위원 5인)',
        subject: `${y}년 ${q} 정기 운영위원회(샘플 안건)`,
        content:
          '1) 분기 운영 현황 보고 2) 급여제공 운영 점검 결과 공유 3) 종사자 교육 이수 현황 보고 4) 건의사항 청취 — 모두 가상의 샘플 안건입니다.',
        author: '직1',
      },
    })),
  )

  /* 5 직원건강관리 — 전 직원 일반건강검진 실시 */
  s.records['m-8-8'] = s.staff.map((st, i) => ({
    id: `dem-hc${i + 1}`,
    values: { year: y, staff: st.id, checkup: '실시', musculo: '이상 없음', memo: '일반건강검진 실시(샘플)' },
  }))

  /* 36 백신 접종률(직원) — 5-5 내 건강 문진에서 남기는 직원 접종 기록(가상).
   *  · 독감은 전원, 코로나19는 짝수 직원, 기타는 1명만 — 미접종자가 보이도록 일부러 비운다. */  /* 35 체중관리 — 1개월·6개월 비교가 보이도록 과거 체중을 몇 주 남긴다(가상).
   *  · 어7은 한 달 만에 6% 넘게 줄어 급감(1개월 5%↑) 사례로 보인다. */
  const baseWeight = [58, 54, 49, 66, 52, 47, 61, 60, 45]
  ;[30, 8, 4, 2, 1, 0].forEach((wk) => {
    const ws = startOfWeek(addDays(today, -wk * 7))
    admitted.forEach((r, i) => {
      const bw = baseWeight[i % baseWeight.length]
      const kg = wk <= 1 && r.id === '어7' ? bw - 4 : bw
      const key = `${r.id}|${ws}`
      const sheet = s.nurseWeek[key] ?? { cells: {}, special: '', author: '직2' }
      sheet.cells = { ...sheet.cells, [ws]: { ...(sheet.cells[ws] ?? {}), weight: String(kg) } }
      s.nurseWeek[key] = sheet
    })
  })

  push(
    'staff-vaccine',
    s.staff.map((st, i) => ({
      id: `dem-svac${i + 1}`,
      values: {
        year: y,
        staff: st.id,
        flu: '접종',
        fluDate: `${y}-10-${String(14 + (i % 10)).padStart(2, '0')}`,
        covid: i % 2 === 0 ? '접종' : i === 3 ? '미접종' : '',
        covidDate: i % 2 === 0 ? `${y}-11-0${(i % 5) + 1}` : '',
        etc: i === 2 ? '접종' : '',
        etcName: i === 2 ? '폐렴구균' : '',
        etcDate: i === 2 ? `${y}-10-22` : '',
        memo: i === 3 ? '코로나19 — 개인 사정으로 다음 주 접종 예정' : '',
        at: addDays(today, -20),
        author: '직2',
      },
    })),
  )

  /* 12·21 시설안전·감염관리 — 이번 달 소방·전기·가스·소독, 최근 감염병 관리 */
  push('m-6-3', [
    { id: 'dem-fc1', values: { date: addDays(today, -26), kind: '소독', agency: '외부 소독업체(가상)', result: '실시 완료', author: '직2' } },
    { id: 'dem-fc2', values: { date: addDays(today, -19), kind: '소독', agency: '외부 소독업체(가상)', result: '실시 완료', author: '직2' } },
    { id: 'dem-fc3', values: { date: addDays(today, -12), kind: '소독', agency: '외부 소독업체(가상)', result: '실시 완료', author: '직2' } },
    { id: 'dem-fc4', values: { date: addDays(today, -5), kind: '소독', agency: '외부 소독업체(가상)', result: '실시 완료', author: '직2' } },
    { id: 'dem-fc5', values: { date: addDays(today, -8), kind: '소방', agency: '자체 점검', result: '양호', author: '직2' } },
    { id: 'dem-fc6', values: { date: addDays(today, -10), kind: '전기', agency: '자체 점검', result: '양호', author: '직2' } },
    { id: 'dem-fc7', values: { date: addDays(today, -12), kind: '가스', agency: '자체 점검', result: '양호', author: '직2' } },
  ])
  push('m-6-3-1', [
    { id: 'dem-if1', values: { date: addDays(today, -4), kind: '예방', content: '환기·손위생·침상 주변 소독 점검(샘플)', action: '이상 없음', author: '직2' } },
    { id: 'dem-if2', values: { date: addDays(today, -11), kind: '교육', content: '감염관리 표준 지침 공람 교육(샘플)', action: '전 직원 이수', author: '직2' } },
  ])

  /* 28 투약 — 최근 7일, 어르신별 투약 기록 */
  admitted.forEach((r, i) => {
    push('m-2-1-2', [
      {
        id: `dem-med${i + 1}`,
        rid: r.id,
        values: {
          date: addDays(today, -1),
          bp: '126/78',
          pulse: '76',
          temp: '36.5',
          med: '처방전과 일치하게 투약 완료(샘플)',
          author: '직2',
        },
      },
    ])
  })

  /* 34 간호 및 의료서비스 — 이번 달 계약의사 진료 */
  push('m-3-8', [
    { id: 'dem-md1', values: { date: addDays(today, -6), kind: '촉탁', hospital: '한빛요양병원', reason: '계약의사 정기 방문진찰(샘플)', author: '직2' } },
    { id: 'dem-md2', values: { date: addDays(today, -13), kind: '가정간호', hospital: '한빛요양병원', reason: '욕창 드레싱 및 간호 지도(샘플)', author: '직2' } },
  ])

  /* 14 가족·지역사회 교류 — 이번 분기 */
  push('m-5-1-2', [
    { id: 'dem-fm1', values: { date: addDays(today, -8), kind: '가족 교류', content: '보호자 면회 및 가족 사진 함께 보기(샘플)', participant: '김상현, 박지훈', author: '직1' } },
    { id: 'dem-fm2', values: { date: addDays(today, -20), kind: '지역사회 교류', content: '지역 자원봉사자와 원예 활동(샘플)', participant: '최순자, 박영희, 정재식', author: '직1' } },
  ])

  /* 17 정보제공 — 게시판 4종(비급여비용·식단표·직원배치·프로그램 일정) */
  push('m-10-4', [
    {
      id: 'dem-nt1',
      values: {
        date: addDays(today, -2),
        kind: '공지사항',
        title: '비급여 비용·식단표·직원배치·프로그램 일정 게시(샘플)',
        content: '1층 게시판에 비급여 비용표, 주간 식단표, 직원 배치표, 프로그램 일정표를 게시하고 안내문을 배부했습니다. (샘플)',
      },
    },
  ])

  /* 13 상담 — 남은 어르신(어4·어6·어7·어8·어9) 보호자 상담 */
  const counselLeft = ['어4', '어6', '어7', '어8', '어9']
  counselLeft.forEach((rid, i) => {
    const r = s.residents.find((x) => x.id === rid)
    if (!r) return
    s.counsel = [
      ...s.counsel,
      {
        id: `dem-cs${i + 1}`,
        rid,
        date: addDays(today, -(9 + i * 5)),
        start: '14:00',
        end: '14:30',
        unavailable: false,
        kind: '생활(요양)',
        staffId: '직1',
        target: r.guardian.name,
        relation: r.guardian.relation,
        method: i % 2 === 0 ? '대면' : '전화',
        content: '최근 생활 모습과 식사·수면 상태를 안내하고 건의사항을 청취함. (샘플)',
        action: '안내문을 교부하고 다음 상담 일정을 정함. (샘플)',
        reflected: true,
      },
    ]
  })

  /* 35 체중관리 — 최근 30일 안에 전원 체중 측정 */
  admitted.forEach((r) => {
    const date = addDays(today, -12)
    const key = `${r.id}|${date}`
    if (s.nurse[key]) return
    s.nurse[key] = {
      rid: r.id,
      date,
      vitals: [
        {
          time: '09:00',
          bp: '124/76',
          pulse: '74',
          temp: '36.5',
          breath: '18',
          sugar: '',
          weight: String(r.weight),
        },
        { time: '', bp: '', pulse: '', temp: '', breath: '', sugar: '', weight: '' },
        { time: '', bp: '', pulse: '', temp: '', breath: '', sugar: '', weight: '' },
      ],
      health: [],
      pain: '없음',
      nurseMin: '10',
      careMin: '20',
      special: '',
      detail: '월 1회 정기 체중 측정, 전월 대비 변화 없음. (샘플)',
      author: '직2',
      mealCount: '3회 전량',
    }
  })

  /* 4 직원교육 — 급여제공지침 13개 항목(전 직원) */
  s.educations = [
    ...s.educations,
    {
      id: 'dem-ed1',
      kind: '급여제공지침 교육',
      date: addDays(today, -45),
      instructor: '직2',
      method: '자체',
      attendees: s.staff.map((x) => x.id),
      content: '급여제공지침 13개 항목과 운영규정 공람 교육. (샘플)',
      author: '직2',
      signed: s.staff.length,
    },
  ]

  /* ── 3 운영위원회 — 서식 8 회의록 4분기분. 3분기만 종사자 대표 발언이 비어 있다(감점 시연) ──
     · 건의사항은 분기마다 실제 문장으로 두고, 다음 분기 회의록이 '전 분기 건의사항에 대한 조치'로 불러온다. */
  const qDoc = (q: number, date: string, missingSpeech: boolean, extra: Record<string, string> = {}) => ({
    id: `dem-f8q${q}`,
    formNo: 8,
    itemNo: 3,
    title: '아름다운요양원 운영위원회 정기(수시) 회의록',
    status: '승인요청' as const,
    period: `${y}-${String(q * 3).padStart(2, '0')}`,
    author: '직1',
    at: `${date} 16:00`,
    rev: 1,
    values: {
      kind: '정기',
      quarter: `${q}분기`,
      date,
      time: '14:00',
      place: '2층 회의실',
      attendStats: '재적위원 5인 · 4인 출석',
      attendees: '김병조(위원장), 김미숙(종사자 대표), 박정숙(보호자 대표), 최영수(외부위원)',
      absent: '이상훈(위원) 사전 불참',
      agenda: '1) 분기 운영 결과보고 2) 분기 운영 예정사항 3) 어르신 현황 4) 노인인권에 관한 사항 5) 건의사항',
      result: '원안 가결. (샘플)',
      staffRep: '예',
      guardRep: '예',
      body: '1) 분기 운영 결과를 보고하고 다음 분기 계획을 논의함. 2) 어르신 건강·식사량 변화를 확인함. 3) 노인인권 교육 결과를 공유함. (샘플)',
      speechStaff: missingSpeech ? '' : '야간 순찰 인력을 1명 더 두었으면 합니다. (샘플)',
      speechGuard: '면회 시간을 주말 오후로 늘려 주세요. (샘플)',
      improve: '야간 순찰 인력 보강 요청 — 다음 분기 근무표에 반영. (샘플)',
      improveDone: '반영',
      rightsEdu: `${date} 노인인권보호·학대예방 교육 결과 보고(샘플)`,
      request: '',
      prevAction: '',
      ...extra,
    },
  })
  s.evalFormDocs = [
    ...(s.evalFormDocs ?? []),
    qDoc(1, `${y}-03-13`, false, {
      request: '1) 겨울철 난방 시간을 늘려 주세요. 2) 면회 시간을 주말 오후까지 연장해 주세요. (샘플)',
    }),
    qDoc(2, `${y}-06-12`, false, {
      prevAction:
        '1분기 건의사항 ① 난방 시간 연장 → 오전·오후 2회로 늘려 시행(2분기). ② 주말 면회 연장 → 토·일 14:00~17:00로 시행. (샘플)',
      request: '1) 주말 면회 예약을 2건까지 허용해 주세요. 2) 저녁 식사 시간을 30분 늦춰 주세요. (샘플)',
    }),
    qDoc(3, `${y}-09-11`, true, {
      prevAction:
        '2분기 건의사항 ① 주말 면회 2건 허용 → 예약제로 시행 중. ② 저녁 식사 시간 30분 연장 → 18:00로 조정. (샘플)',
      request: '1) 겨울철 실내 온도 유지 — 난방 시간을 오전·오후 2회로 늘려 주세요. 2) 욕실 미끄럼 방지 매트를 교체해 주세요. (샘플)',
    }),
    qDoc(4, addDays(today, -10), false, {
      prevAction:
        '3분기 건의사항 ① 난방 시간 연장 → 10월부터 오전·오후 2회로 시행. ② 욕실 매트 교체 → 11/20 전량 교체 완료. (샘플)',
      request: '1) 겨울철 외출 시 보온용 담요를 비치해 주세요. (샘플)',
    }),
    /* 1 운영규정 — 필수 11항목 중 (5)특별보호 · (8)배상책임이 비어 있다(감점 시연) */
    {
      id: 'dem-f901',
      formNo: 901,
      itemNo: 1,
      title: '운영규정 비치·개정 기록',
      status: '승인요청' as const,
      period: 'none',
      author: '직1',
      at: `${today} 09:30`,
      rev: 1,
      values: {
        chk1: '확인', chk2: '확인', chk3: '확인', chk4: '확인', chk5: '', chk6: '확인',
        chk7: '확인', chk8: '', chk9: '확인', chk10: '확인', chk11: '확인',
        procMeet: '확인',
        procMeetMemo: `${y}-01-15 제1차 운영위원회 심의 의결 (관련 근거: 회의록 제${y}-1호) — 샘플`,
      },
    },
    /* 2 사업계획 — 매뉴얼 지표 2의 확인 기준 7개를 모두 확인한 상태(체크박스 서식 시연).
     *  사업계획서·예산안 원본은 계획 칸에 올리는 것이 원칙이다. */
    {
      id: 'dem-f902',
      formNo: 902,
      itemNo: 2,
      title: '사업계획서·사업평가서',
      status: '승인요청' as const,
      period: y,
      author: '직1',
      at: `${today} 09:40`,
      rev: 1,
      values: {
        chkField1: '확인', chkField2: '확인', chkField3: '확인',
        chkElements: '확인', chkBudget: '확인', chkEval: '확인', chkOpRule: '확인',
      },
    },
  ]

  /* 18 노인인권보호 — 입소 시 1-1-3 노인학대 예방 안내(수급자 권리 안내) 보호자 서명. 어7만 비어 있다 */
  s.guardianConsents = { ...(s.guardianConsents ?? {}) }
  admitted.forEach((r) => {
    if (r.id === '어7') return
    const key = `${r.id}|pledges:rights`
    if (s.guardianConsents![key]) return
    s.guardianConsents![key] = {
      key,
      rid: r.id,
      doc: 'pledges:rights',
      name: r.guardian.name,
      relation: r.guardian.relation,
      phone: r.guardian.phone,
      state: '동의 완료',
      method: '직접 서명',
      date: r.admitDate,
      note: '입소 시 노인인권보호지침(수급자 권리 안내)을 설명하고 보호자 서명을 받음. (샘플)',
      by: '직1',
      at: `${r.admitDate} 10:00`,
      log: [],
    }
  })

  /* 8 질향상노력 — 자체 평가·개선 활동 */
  push('m-8-9', [
    {
      id: 'dem-qi1',
      values: {
        date: addDays(today, -30),
        kind: '질향상',
        title: `${y}년 자체 평가 및 서비스 개선 활동(샘플)`,
        content: '지표별 기록 점검 결과를 정리하고, 개선이 필요한 1건을 정해 다음 달에 다시 확인하기로 함. (샘플)',
        author: '직2',
      },
    },
  ])

  return s
}


/* ────────────────────────────────────────────────────────────
 * 시제품 기본 전자서명 — 5-1에서 휴대폰으로 한 번 등록한 서명을 흉내 낸다.
 *  · 이 서명이 있으면 결재란 [서명하기]를 누를 때 로그인 계정의 서명이 바로 날인된다.
 *  · 실제 인물의 필체가 아니라 글자로 만든 가상 서명(SVG)이다.
 * ──────────────────────────────────────────────────────────── */
function demoSignature(staffId: string, name: string, signedAt: string): SignatureEvidence {
  const svg = DEMO_SIGNATURES[staffId]
  return {
    key: `staff:${staffId}`,
    kind: 'staff',
    signerId: staffId,
    signerName: name,
    dataUrl: svg ?? fallbackSignature(name),
    signedAt,
    device: '모바일 터치 · Android · 시제품 기본 서명',
  }
}

/** 기본 사인 이미지가 없는 직원(새로 등록한 계정) — 이름을 필기체 글꼴로 임시 표시 */
function fallbackSignature(name: string): string {
  const label = DEMO_SIGN_TEXT[name] ?? name
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="72" viewBox="0 0 200 72">` +
    `<text x="14" y="48" font-family="'Segoe Script','Brush Script MT','Nanum Brush Script',cursive" font-size="34" ` +
    `fill="#1d2433" transform="rotate(-4 14 48)">${label}</text>` +
    `<path d="M12 58 C 48 52, 84 64, 120 56 S 168 50, 190 58" stroke="#1d2433" stroke-width="2.2" fill="none" stroke-linecap="round"/>` +
    `</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function buildSeed(): AppState {
  const today = todayISO()
  const nowIso = new Date().toISOString()
  const weekStart = startOfWeek(today)
  const days = weekDates(today)

  const RATES = [20, 12, 20, 8, 20, 12, 0, 20, 20, 20]
  const residents: Resident[] = R.map((r, i) => ({
    ...r,
    copayRate: RATES[i] ?? 20,
    docs: r.id === DEMO10_ID ? DEMO10_DOCS : docsSeed(Number(r.id.slice(1))),
  }))
  const sevMap: Record<string, number> = { 어1: 3, 어2: 3, 어3: 3, 어4: 1, 어5: 2, 어6: 3, 어7: 1, 어8: 2, 어9: 2, 어10: 3 }

  const assessments: Record<string, Assessment[]> = {}
  residents.forEach((r, i) => {
    /* 어10 김상우 — 원자료(욕구사정 시트)를 그대로 옮긴 2026·2025 두 회차 */
    if (r.id === DEMO10_ID) {
      const cur: Assessment = {
        year: 2026,
        date: '2026-01-05',
        author: '직2',
        reason: '재사정',
        /* 낙상(허헌식 계열) 만점 · Braden 12점(고위험) · 인지 5점(중증 저하) */
        fall: Object.fromEntries(FALL_ITEMS.map((it) => [it.id, it.options[it.options.length - 1].score])),
        pressure: { sense: 2, moist: 2, activ: 1, move: 2, nutri: 2, friction: 3 },
        cognition: { time: 0, place: 0, reg: 1, recall: 0, attention: 1, language: 2, space: 0, body: 1 },
        needs: { checks: DEMO10_NEEDS, basis: {} },
        summary: DEMO10_FORM.vals.summaryText ?? '',
        form: DEMO10_FORM,
      }
      const prev: Assessment = {
        ...cur,
        year: 2025,
        date: '2025-01-03',
        reason: '재사정',
        needs: { checks: { ...DEMO10_NEEDS, cognition: ['기억력 저하', '지남력 저하'] }, basis: {} },
      }
      assessments[r.id] = [cur, prev]
      return
    }
    const sev = sevMap[r.id] ?? 2
    /* 입소일을 기본 작성일로 — 입소 전(당일 포함) 사정은 정상 범위이므로
     * 시드 기본값에서도 입소일 역전 경고가 생기지 않는다. */
    const cur = buildAssessment(r.id, sev, 2026, r.admitDate, i % 2)
    cur.needs.checks = needsFor(r.id, 0)
    cur.needs.basis.summary = ''
    cur.form = buildAssessForm(r, sev, 0)
    cur.form.basis.summary = ''
    const prev = buildAssessment(r.id, Math.max(1, sev - 1), 2025, addDays(r.admitDate, -365), i % 2)
    prev.needs.checks = needsFor(r.id, 1)
    prev.form = buildAssessForm(r, Math.max(1, sev - 1), 1)
    assessments[r.id] = [cur, prev]
  })

  const care: Record<string, CareDay> = {}
  const careStatus: Record<string, CareStatus> = {}
  const nurseWeek: Record<string, NurseWeek> = {}
  const careDiet: Record<string, Record<string, string>> = {}
  const careOral: Record<string, Record<string, string>> = {}
  const careExcretion: Record<string, Record<string, string>> = {}
  residents.forEach((r) => {
    Object.assign(care, seedCare(r.id, r.posture, r.bathDay, days, r.foley))
    careStatus[r.id] = seedCareStatus(r)
    nurseWeek[`${r.id}|${weekStart}`] = seedNurseWeek(r.id, days, r.foley, r.posture)
    seedCareSheets(r, days, { diet: careDiet, oral: careOral, ex: careExcretion }, weekStart)
  })

  /* 3-3 욕창 추이 — 최근 8주치 체위변경·욕창 단계를 위험도에 따라 채운다 */
  fillPressureHistory(nurseWeek, residents, assessments, weekStart, today)

  /* 3-2 욕창·체위변경 — 고위험 어르신 예시 */
  const pWeek = nurseWeek[`어1|${weekStart}`]
  if (pWeek) {
    days.forEach((d, di) => {
      if (d > today) return
      TIMES_POS.forEach((t, ti) => {
        if ((di + ti) % 7 === 3) return
        pWeek.cells[d] = { ...(pWeek.cells[d] ?? {}), [`pos_${t}`]: '✓' }
      })
    })
    pWeek.pressure = {
      site: '천골부',
      stage: '2단계(부분결손)',
      tool: '에어매트',
      note: '욕창 부위 드레싱 교체, 발적 없이 유지 중. (샘플)',
    }
  }

  /* 근무표 — 김미숙은 주간, 이영자·박선미·최은정은 퐁당당(24시간 근무 → 휴무 → 휴무) 3일 순환 */
  const shifts: Record<string, Record<string, ShiftSymbol>> = {}
  /* 지난달(11월)과 이번 달을 함께 깐다 — 오늘 화면에서 바로 근무표가 보이도록 */
  const thisY = Number(today.slice(0, 4))
  const thisM = Number(today.slice(5, 7))
  const shiftMonths: [number, number][] = [
    [2026, 11],
    [thisY, thisM],
  ]
  STAFF.forEach((s) => {
    const map: Record<string, ShiftSymbol> = {}
    shiftMonths.forEach(([y, m]) => {
      const last = new Date(y, m, 0).getDate()
      const monthDays = Array.from({ length: last }, (_, i) => isoOf(y, m, i + 1))
      monthDays.forEach((date, di) => {
        const wd = dowIdx(date)
        if (['직4', '직5', '직6'].includes(s.id)) {
          /* 퐁당당 — 24시간 근무(◉) 1일 → 휴무(―) 2일(48시간 휴무)
             세 명이 하루씩 어긋나게 돌아 매일 한 명이 24시간 근무를 선다.
             달이 바뀌어도 3일 순환이 끊기지 않도록 날짜의 절대 일수로 순환 위상을 잡는다
             (5-2 일괄등록과 같은 함수 — lib/shiftPattern.ts). */
          const idx = ['직4', '직5', '직6'].indexOf(s.id)
          map[date] = patternCell('pong3', date, { offset: idx })
        } else {
          /* 시설장·대표·김미숙·조리원 — 주중 주간(○), 주말·법정공휴일은 휴무(―) */
          if (wd >= 5 || isHoliday(date)) map[date] = '―'
          else map[date] = di % 19 === 5 ? 'Ⅹ' : '○'
        }
      })
    })
    shifts[s.id] = map
  })

  /* 5-4 출퇴근 — 지난 날짜는 계획 근무(5-2) 기준으로 실제 출·퇴근을 채워 둔다
     (오늘·이후는 미체크로 남겨 [출근 체크]로 기록하는 흐름을 보여 준다)
     · 휴무(―)·휴가(Ⅹ)인 날에는 기록을 만들지 않는다 — 계획이 없는 날에 출퇴근이 찍히면
       8 급여대장의 인정시간이 실제와 어긋난다.
     · 지난달·이번 달을 함께 채워 8-2 급여대장이 이번 달 기준으로도 바로 보이게 한다. */
  const attendance: Record<string, AttendanceDay> = {}
  {
    const months: [number, number][] = [
      [thisM === 1 ? thisY - 1 : thisY, thisM === 1 ? 12 : thisM - 1],
      [thisY, thisM],
    ]
    months.forEach(([y, m]) => {
      const md = monthDates(y, m)
      STAFF.forEach((s, si) => {
        md.forEach((d, di) => {
          if (d >= today) return
          const plan = planOf(s, shifts[s.id]?.[d] ?? '―')
          if (!plan) return
          const late = (di + si * 3) % 17 === 4
          const early = (di + si * 5) % 29 === 11
          const absent = (di + si * 7) % 31 === 9
          const inT = fromMin(toMin(plan.in) + (late ? 12 : ((di * 7 + si * 3) % 5) - 2))
          /* 퇴근이 다음 날인 근무(●·◉·◐)는 시각만 저장하므로 퇴근 시각을 계획 그대로 둔다
             — 5-4는 퇴근이 출근보다 이르면 다음 날로 계산한다(◉ 09:00→09:00 = 체류 24시간). */
          const outT =
            plan.out <= plan.in ? plan.out : fromMin(toMin(plan.out) + (early ? -65 : ((di * 5 + si) % 7) - 3))
          attendance[`${s.id}|${d}`] = {
            in: inT,
            out: outT,
            state: absent ? '결근' : late ? '지각' : early ? '조퇴' : '정상',
            night: plan.night || nightHours(inT, outT, plan.overnight) > 0,
            memo: absent ? '개인 사정(사전 통보)' : early ? '병원 진료 동행' : '',
          }
        })
      })
    })
  }

  /* 프로그램 일정 */
  const programScheds = [
    { id: 'ps1', dowIdx: 0, time: '10:00', programId: 'p2', group: 'A그룹', place: '중앙홀', lead: '직4' },
    { id: 'ps2', dowIdx: 0, time: '14:00', programId: 'p1', group: 'B그룹', place: '프로그램실', lead: '직7' },
    { id: 'ps3', dowIdx: 1, time: '10:30', programId: 'p3', group: 'A그룹', place: '프로그램실', lead: '직5' },
    { id: 'ps4', dowIdx: 1, time: '15:00', programId: 'p7', group: 'C그룹', place: '복도', lead: '직6' },
    { id: 'ps5', dowIdx: 2, time: '10:00', programId: 'p5', group: 'B그룹', place: '프로그램실', lead: '직7' },
    { id: 'ps6', dowIdx: 2, time: '14:00', programId: 'p4', group: 'A그룹', place: '프로그램실', lead: '직6' },
    { id: 'ps7', dowIdx: 3, time: '10:00', programId: 'p2', group: 'C그룹', place: '중앙홀', lead: '직4' },
    { id: 'ps8', dowIdx: 3, time: '14:00', programId: 'p1', group: 'A그룹', place: '프로그램실', lead: '직7' },
    { id: 'ps9', dowIdx: 4, time: '10:30', programId: 'p8', group: 'B그룹', place: '야외정원', lead: '직4' },
    { id: 'ps10', dowIdx: 4, time: '15:00', programId: 'p6', group: '전체', place: '중앙홀', lead: '직2' },
    { id: 'ps11', dowIdx: 5, time: '10:00', programId: 'p3', group: '전체', place: '프로그램실', lead: '직5' },
    { id: 'ps12', dowIdx: 6, time: '10:00', programId: 'p2', group: '전체', place: '중앙홀', lead: '직4' },
    { id: 'ps13', dowIdx: 6, time: '14:00', programId: 'p3', group: 'C그룹', place: '프로그램실', lead: '직5' },
  ]

  const programLogs: AppState['programLogs'] = {}
  const groups: Record<string, string[]> = {
    A그룹: ['어1', '어2', '어3'],
    B그룹: ['어4', '어5', '어6'],
    C그룹: ['어7', '어8', '어9'],
    전체: residents.map((r) => r.id),
  }
  programScheds.forEach((ps) => {
    days.forEach((date) => {
      if (date > today) return
      if (dowIdx(date) !== ps.dowIdx) return
      const key = `${ps.id}|${date}`
      programLogs[key] = {
        content: `${PROGRAMS.find((p) => p.id === ps.programId)?.name} 프로그램을 ${ps.place}에서 실시함. 참여 수급자 모두 끝까지 참여하였으며 활동 후 정서가 안정됨.`,
        participants: groups[ps.group] ?? [],
        special: date === addDays(today, -2) ? '박종수 참여 중 졸음 호소하여 10분 휴식 후 재참여함.' : '',
        author: ps.lead,
        done: true,
      }
    })
  })

  /* 식단 */
  const mealSets: MenuCell[] = [
    {
      breakfast: '흰죽·삶은달걀·배추김치',
      lunch: '잡곡밥·된장국·고등어구이·시금치나물',
      dinner: '잡곡밥·미역국·닭가슴살조림·애호박볶음',
      amSnack: '바나나·두유',
      pmSnack: '고구마·우유',
    },
    {
      breakfast: '쇠고기죽·계란찜·깍두기',
      lunch: '잡곡밥·콩나물국·돈육불고기·오이무침',
      dinner: '잡곡밥·북엇국·두부조림·브로콜리',
      amSnack: '요구르트·쿠키',
      pmSnack: '황도·두유',
    },
    {
      breakfast: '야채죽·두부조림·김',
      lunch: '잡곡밥·감자탕·멸치볶음·상추겉절이',
      dinner: '잡곡밥·계란국·조기구이·가지나물',
      amSnack: '사과·우유',
      pmSnack: '떡·식혜',
    },
    {
      breakfast: '계란죽·어묵볶음·배추김치',
      lunch: '잡곡밥·시래기국·닭갈비·도라지무침',
      dinner: '잡곡밥·호박죽·완자전·숙주나물',
      amSnack: '귤·두유',
      pmSnack: '호떡·우유',
    },
    {
      breakfast: '잣죽·감자조림·깍두기',
      lunch: '잡곡밥·육개장·갈치구이·콩자반',
      dinner: '잡곡밥·무국·탕수육·청경채',
      amSnack: '포도·요구르트',
      pmSnack: '찐빵·두유',
    },
    {
      breakfast: '전복죽·계란말이·김',
      lunch: '잡곡밥·부대찌개·삼치구이·오이소박이',
      dinner: '잡곡밥·된장국·두부김치·시금치',
      amSnack: '바나나·우유',
      pmSnack: '호두과자·식혜',
    },
    {
      breakfast: '닭죽·두부부침·배추김치',
      lunch: '잡곡밥·갈비탕·잡채·상추무침',
      dinner: '잡곡밥·콩국·생선전·브로콜리무침',
      amSnack: '키위·두유',
      pmSnack: '붕어빵·우유',
    },
  ]
  const mkMenu = (start: string) => weekDates(start).map((date, i) => ({ date, cell: mealSets[i] }))
  const menus = {
    [addDays(weekStart, -7)]: mkMenu(addDays(weekStart, -7)),
    [weekStart]: mkMenu(weekStart),
    [addDays(weekStart, 7)]: mkMenu(addDays(weekStart, 7)),
  }

  /* 간호일지 */
  const nurse: AppState['nurse'] = {}
  ;['어1', '어2', '어5', '어7'].forEach((rid, idx) => {
    days.forEach((date, di) => {
      if (date > today) return
      nurse[`${rid}|${date}`] = {
        rid,
        date,
        vitals: [
          {
            time: '09:00',
            bp: rid === '어1' ? '138/82' : rid === '어5' ? '126/78' : '118/72',
            pulse: rid === '어2' ? '82' : '74',
            temp: di % 4 === 0 ? '36.8' : '36.5',
            breath: '18',
            sugar: rid === '어2' ? (di % 3 === 0 ? '148' : '126') : '',
            weight: rid === '어3' ? '52.1' : '',
          },
          { time: '', bp: '', pulse: '', temp: '', breath: '', sugar: '', weight: '' },
          { time: '', bp: '', pulse: '', temp: '', breath: '', sugar: '', weight: '' },
        ],
        health: rid === '어1' ? ['욕창'] : rid === '어2' ? ['낙상'] : rid === '어5' ? ['실금'] : [],
        pain: rid === '어1' ? '약' : '없음',
        nurseMin: '10',
        careMin: '20',
        special: '',
        detail: idx === 0 && di === 1 ? '천골부 욕창 드레싱 교체, 삼출물 소量.' : '',
        author: '직2',
        mealCount: '3회 전량',
      }
    })
  })

  /* 관 관리 */
  const tubes: AppState['tubes'] = [
    {
      id: 't1',
      rid: '어1',
      kind: '도뇨관',
      date: today,
      insertedAt: '2025-09-14',
      changeDue: '2026-12-14',
      amount: '1,200',
      fluid: '-',
      character: '담황색·맑음',
      times: '4회',
      training: '2시간 간격 배뇨 유도',
      observation: '삽입 부위 발적 없음, 소변 누출 없음.',
      author: '직2',
    },
    {
      id: 't2',
      rid: '어3',
      kind: '비위관',
      date: today,
      insertedAt: '2026-10-02',
      changeDue: '2026-12-02',
      amount: '150',
      fluid: '경관유동식 250ml',
      character: '-',
      times: '4회(08·12·16·20시)',
      training: '-',
      observation: '주입 전 잔여량 30ml 확인, 복부 팽만 없음.',
      author: '직2',
    },
    {
      id: 't3',
      rid: '어5',
      kind: '도뇨관',
      date: today,
      insertedAt: '2026-08-20',
      changeDue: '2026-12-05',
      amount: '900',
      fluid: '-',
      character: '혼탁·침전물',
      times: '5회',
      training: '방광 훈련(3시간 간격)',
      observation: '소변 혼탁 소견 있어 수분 섭취 격려 중.',
      author: '직2',
    },
  ]

  /* 치료 */
  const therapyEvals: AppState['therapyEvals'] = {
    어2: {
      rid: '어2',
      date: '2026-02-11',
      disorder: '보행 장애(균형 저하), 인지 저하로 인한 일상동작 지연',
      periodFrom: '2026-02-11',
      periodTo: '2027-02-10',
      strength: '하지 근력 MMT 4-/5, 상지 4+/5',
      basicMotion: '기립·보행 시 균형 불안정, 계단 이용 어려움',
      physical: ['보행훈련', '균형훈련', '관절운동'],
      adl: '식사 독립, 세면 부분 도움, 이동 부분 도움',
      occupational: ['인지활동', '일상동작훈련'],
      author: '직2',
      memo: '주 3회, 회당 30분 실시',
      freq: '3',
      minutes: '30',
      therapist: '직4',
    },
    어9: {
      rid: '어9',
      date: '2026-03-05',
      disorder: '대퇴골 골절 후유증으로 인한 보행 제한',
      periodFrom: '2026-03-05',
      periodTo: '2027-03-04',
      strength: '하지 근력 MMT 3+/5, 상지 4/5',
      basicMotion: '보행보조기 사용 시 10m 보행 가능',
      physical: ['보행훈련', '관절운동'],
      adl: '식사 독립, 이동 부분 도움',
      occupational: ['일상동작훈련'],
      author: '직2',
      memo: '주 3회, 회당 30분 실시',
      freq: '3',
      minutes: '30',
      therapist: '직5',
    },
  }
  const therapyScheds = [
    { id: 'th1', rid: '어2', dowIdx: 1, time: '11:00', method: '보행훈련', staffId: '직4' },
    { id: 'th2', rid: '어2', dowIdx: 3, time: '11:00', method: '균형훈련', staffId: '직4' },
    { id: 'th3', rid: '어2', dowIdx: 5, time: '11:00', method: '관절운동', staffId: '직5' },
    { id: 'th4', rid: '어9', dowIdx: 1, time: '15:30', method: '보행훈련', staffId: '직5' },
    { id: 'th5', rid: '어9', dowIdx: 3, time: '15:30', method: '관절운동', staffId: '직6' },
    { id: 'th6', rid: '어9', dowIdx: 5, time: '15:30', method: '일상동작훈련', staffId: '직6' },
  ]
  const therapyRecords: AppState['therapyRecords'] = {}
  therapyScheds.forEach((s) => {
    days.forEach((date) => {
      if (dowIdx(date) !== s.dowIdx || date > today) return
      therapyRecords[`${s.id}|${date}`] = {
        present: '제공',
        minutes: '30',
        content: `${s.method} 30분 실시, 통증 호소 없이 수행함.`,
        author: s.staffId,
        staffId: s.staffId,
        kind: therapyKindOf(s.method),
        special: '',
      }
    })
  })

  /* 급여제공계획·결과 — 공단 양식(필요영역·세부목표·필요내용·세부제공내용·주기·횟수·시간) */
  const plans: AppState['plans'] = {}
  const results: AppState['results'] = {}
  residents.forEach((r, i) => {
    /* 어10 김상우 — 원자료 「급여계획(전)」의 57개 제공내역과 「급여평가(전)」를 그대로 쓴다 */
    if (r.id === DEMO10_ID) {
      const items: CareItemPlan[] = DEMO10_PLAN_ROWS.map((it, idx) => ({
        ...it,
        key: `${r.id}-p${idx}`,
        author: DEMO10_PLAN.author,
        content: it.detail,
        freq: it.cycle,
        owner: '직5',
      }))
      plans[r.id] = {
        rid: r.id,
        from: DEMO10_PLAN.from,
        to: DEMO10_PLAN.to,
        date: DEMO10_PLAN.date,
        author: DEMO10_PLAN.author,
        changeReason: DEMO10_PLAN.changeReason,
        posture: r.posture,
        goal: DEMO10_PLAN.goal,
        opinion: DEMO10_PLAN.opinion,
        supervisor: DEMO10_PLAN.supervisor,
        noticeDate: DEMO10_PLAN.noticeDate,
        agreeDate: DEMO10_PLAN.agreeDate,
        agreeBy: r.guardian.name,
        agreeRel: r.guardian.relation,
        agreePhone: r.guardian.phone,
        director: '직1',
        summary: DEMO10_PLAN.summary,
        items,
        note: DEMO10_PLAN.note,
        changes: [],
      }
      results[r.id] = {
        rid: r.id,
        date: DEMO10_RESULT.date,
        author: '직2',
        from: DEMO10_RESULT.from,
        to: DEMO10_RESULT.to,
        planDate: DEMO10_RESULT.planDate,
        checks: {
          services: DEMO10_RESULT.checks.services,
          needReflected: DEMO10_RESULT.checks.needReflected,
          stateChange: DEMO10_RESULT.checks.stateChange,
          rewrite: DEMO10_RESULT.checks.rewrite,
        },
        rows: DEMO10_RESULT.rows,
        opinion: DEMO10_RESULT.opinion,
        reflected: DEMO10_RESULT.reflected,
        reflectedDate: DEMO10_RESULT.reflectedDate,
        confirmed: DEMO10_RESULT.confirmed,
      }
      return
    }
    const a = assessments[r.id]?.[0]
    const items = suggestItems(a, r).map((it, idx) => ({ ...it, key: `${r.id}-p${idx}`, author: it.author || r.staffId }))
    plans[r.id] = {
      rid: r.id,
      from: '2026-01-01',
      to: '2027-12-31',
      date: '2026-01-22',
      author: '직1',
      changeReason: i === 0 ? '상담관리' : '',
      posture: r.posture,
      goal: `${r.name} 어르신이 현재의 신체·인지 기능을 유지하고, ${r.posture === '와상' ? '욕창·낙상 없이' : '낙상 없이'} 안전하게 생활할 수 있도록 한다.`,
      opinion: buildOpinion(a, r),
      supervisor: '직1',
      noticeDate: '2026-01-26',
      agreeDate: '2026-01-28',
      agreeBy: r.guardian.name,
      agreeRel: r.guardian.relation,
      agreePhone: r.guardian.phone,
      director: '직1',
      summary: `${r.grade} / ${r.disease}. ${r.posture} 상태로 ${r.mealForm} 식사, ${r.dietKind} 적용.`,
      items,
      note: i === 0 ? '보호자 요청으로 면회 일정을 일요일 오후로 고정함.' : '',
      changes: [],
    }
    const planRows = items.slice(0, 6).map((it, idx) => {
      const verdict: '달성' | '부분달성' | '미달성' = idx === 1 && (r.weight < 55 || r.ltube) ? '부분달성' : idx === 5 ? '부분달성' : '달성'
      return {
        key: it.key,
        area: it.area,
        plan: `${it.group}: ${it.need}`,
        result:
          verdict === '달성'
            ? '계획대로 제공되었으며 상태 유지됨'
            : verdict === '부분달성'
              ? '제공되었으나 대상자 거부·컨디션 저하로 일부 미실시'
              : '제공되지 못함',
        verdict,
      }
    })
    results[r.id] = {
      rid: r.id,
      date: '2026-07-15',
      author: '직1',
      from: '2026-01-01',
      to: '2026-06-30',
      planDate: '2026-01-22',
      checks: {
        services: ['신체활동지원', '인지관리지원,정서지원', '건강관리·간호처치'],
        needReflected: '반영',
        stateChange: i % 3 === 0 ? '상태변화' : '기능유지',
        rewrite: i % 3 === 0 ? '30일 이내 재작성' : '필요없음 (급여계획 유지)',
      },
      rows: planRows,
      opinion:
        i % 3 === 0
          ? `${r.name} 어르신은 기간 중 체중 감소와 활동량 저하가 관찰되어 영양 관리와 낙상 예방을 강화한 계획 재작성이 필요합니다.`
          : '현재 제공 중인 신체활동, 정서지원, 건강관리, 기능회복훈련 급여는 어르신의 상태에 알맞게 제공되고 있으며, 전반적인 기능 또한 안정적으로 유지되고 있습니다. 따라서 급여제공계획서를 새로 작성할 필요는 없으며, 기존 계획을 토대로 정서적 안정을 돕고 기능 유지를 중점으로 한 돌봄을 지속할 예정입니다.',
      reflected: i % 3 !== 0,
      reflectedDate: i % 3 !== 0 ? '2026-07-15' : '',
      confirmed: i % 3 !== 2,
    }
  })

  /* 상담일지 */
  const counsel: AppState['counsel'] = [
    ...DEMO10_COUNSEL,
    {
      id: 'c1',
      rid: '어1',
      date: '2026-10-14',
      start: '14:00',
      end: '14:30',
      unavailable: false,
      kind: '생활(요양)',
      staffId: '직4',
      target: '김상현',
      relation: '자',
      method: '대면',
      content: '욕창 부위 상태와 체위변경 이행 여부를 안내함. 보호자는 주말 면회 시 직접 확인을 원함.',
      action: '면회 일정을 일요일 오후로 조정하고, 체위변경 기록지를 면회 시 제공하기로 함.',
      reflected: true,
    },
    {
      id: 'c2',
      rid: '어2',
      date: '2026-11-05',
      start: '10:30',
      end: '11:00',
      unavailable: false,
      kind: '간호',
      staffId: '직2',
      target: '박지훈',
      relation: '자',
      method: '전화',
      content: '혈당 조절 상태와 야간 배회로 인한 낙상 위험을 안내함. 보호자는 야간 안전 관리 강화를 요청함.',
      action: '야간 순회를 2시간 간격으로 조정하고 침상 난간을 적용함.',
      reflected: true,
    },
    {
      id: 'c4',
      rid: '어3',
      date: today,
      start: '10:00',
      end: '10:30',
      unavailable: false,
      kind: '생활(요양)',
      staffId: '직1',
      target: '이덕수',
      relation: '부',
      method: '대면',
      content: '경관영양 주입량과 체중 변화를 안내하고, 보호자가 요청한 주말 면회 일정을 함께 조정함.',
      action: '면회 일정을 일요일 오후로 안내하고, 체중 기록지를 면회 시 제공하기로 함.',
      reflected: true,
    },
    {
      id: 'c3',
      rid: '어5',
      date: '2026-11-12',
      start: '15:00',
      end: '15:20',
      unavailable: false,
      kind: '프로그램',
      staffId: '직1',
      target: '김태호',
      relation: '남편',
      method: '대면',
      content: '프로그램 참여 후 표정이 밝아졌으며 식사량도 늘었음을 안내함.',
      action: '프로그램 참여를 주 3회로 확대하기로 함.',
      reflected: false,
    },
  ]

  /* 시설운영일지 */
  const facility: AppState['facility'] = {
    [today]: {
      date: today,
      work: '주간 인수인계 후 오전 활력징후 측정, 오후 프로그램(실버체조·인지자극 회상요법) 진행 지원, 저녁 식사 후 야간 인계.',
      note: '강두식 보호자 면회(14:00~15:00). 박종수 혈당 148mg/dL로 간식 보충, 이상 없음.',
      author: '직1',
    },
    [addDays(today, -1)]: {
      date: addDays(today, -1),
      work: '주말 당직 근무. 오전 체온·혈압 측정, 오후 프로그램실 정리 및 비품 점검 실시.',
      note: '강두식 병원 외래 진료 동행(09:30~12:00), 복귀 후 컨디션 양호.',
      author: '직1',
    },
    [addDays(today, -2)]: {
      date: addDays(today, -2),
      work: '주간 근무 인수인계, 식단표 게시, 욕창 드레싱 교체(김영수).',
      note: '특이사항 없음.',
      author: '직2',
    },
  }

  /* 교육 */
  const educations: AppState['educations'] = [
    {
      id: 'e1',
      kind: '노인인권 및 학대예방',
      date: '2026-03-12',
      instructor: '직1',
      method: '자체',
      attendees: ['직1', '직2', '직3', '직4', '직5', '직6', '직7'],
      content: '노인 학대 유형과 신고 절차, 인권 감수성 사례 교육.',
      author: '직2',
      signed: 7,
    },
    {
      id: 'e2',
      kind: '노인인권 및 학대예방',
      date: '2026-06-11',
      instructor: '외부강사',
      method: '외부강사',
      attendees: ['직1', '직2', '직3', '직4', '직5', '직6', '직7'],
      content: '학대 예방 체크리스트와 종사자 신고 의무 교육.',
      author: '직2',
      signed: 7,
    },
    {
      id: 'e3',
      kind: '구강건강 교육',
      date: '2026-04-15',
      instructor: '직2',
      method: '자체',
      attendees: ['직3', '직4', '직5', '직6', '직7'],
      content: '틀니 관리와 구강 위생, 연하곤란 대상자 구강 관리.',
      author: '직2',
      signed: 5,
    },
    {
      id: 'e4',
      kind: '재난상황 대응훈련',
      date: '2026-05-20',
      instructor: '직1',
      method: '자체',
      attendees: ['직1', '직2', '직3', '직4', '직5', '직6', '직7'],
      content: '화재 대피 훈련 및 소화기 사용법, 수급자 대피 순서.',
      author: '직1',
      signed: 7,
    },
    {
      id: 'e5',
      kind: '직무스트레스 해소',
      date: '2026-07-08',
      instructor: '외부강사',
      method: '온라인',
      attendees: ['직2', '직3', '직4', '직5', '직6', '직7'],
      content: '돌봄 종사자 스트레스 관리와 소진 예방.',
      author: '직2',
      signed: 6,
    },
  ]

  const contracts = seedContracts(residents)
  /* 어10 김상우 — 2026년 인정기간 갱신에 맞춘 이용계약서(보호자 서명 완료) */
  if (contracts[DEMO10_ID]) {
    Object.assign(contracts[DEMO10_ID], {
      date: DEMO10_PLAN.date,
      from: DEMO10_PLAN.from,
      to: DEMO10_PLAN.to,
      serviceType: '시설급여(노인요양공동생활가정)',
      residentSigned: true,
      guardianSigned: true,
      note: '2026년 인정기간 갱신에 따른 이용계약서. 수급자·보호자 서명을 받아 보관 중입니다.',
    })
  }
  const { meds, medChecks } = seedMeds(residents)

  /* ── 11 직원 급여관리 기본값 — 5-1 직원명부·5-2 근무형태에 맞춘 가상 계약 ── */
  const payroll: AppState['payroll'] = {
    contracts: {
      직1: { staffId: '직1', kind: '월급', wage: 3600000, duty: 200000, meal: 200000, other: 0, payDay: '25', start: '2019-03-02', inclusive: false, memo: '시설장 — 월급제 · 관리직' },
      직2: { staffId: '직2', kind: '월급', wage: 4200000, duty: 0, meal: 200000, other: 0, payDay: '25', start: '2020-01-06', inclusive: false, memo: '대표(원장)·간호조무사 — 월급제' },
      직3: { staffId: '직3', kind: '월급', wage: 2350000, duty: 0, meal: 200000, other: 0, payDay: '25', start: '2022-02-14', inclusive: false, memo: '주간 요양보호사 — 월급제' },
      직4: { staffId: '직4', kind: '월급', wage: 3100000, duty: 0, meal: 200000, other: 0, payDay: '25', start: '2022-08-01', inclusive: true, memo: '퐁당당(24시간) — 포괄임금 · 휴게 7h 반영' },
      직5: { staffId: '직5', kind: '월급', wage: 3100000, duty: 0, meal: 200000, other: 0, payDay: '25', start: '2023-05-15', inclusive: true, memo: '퐁당당(24시간) — 포괄임금 · 휴게 7h 반영' },
      직6: { staffId: '직6', kind: '월급', wage: 3100000, duty: 0, meal: 200000, other: 0, payDay: '25', start: '2023-09-04', inclusive: true, memo: '퐁당당(24시간) — 포괄임금 · 휴게 7h 반영' },
      직7: { staffId: '직7', kind: '월급', wage: 2250000, duty: 0, meal: 200000, other: 0, payDay: '25', start: '2020-03-01', inclusive: false, memo: '조리원 — 월급제 · 07:00~16:00' },
    },
    rates: { night: 0.5, overtime: 1.5, holiday: 1.5, pension: 4.5, health: 3.545, ltc: 0.459, employ: 0.9, localTax: 10, accident: 0.7 },
    adjusts: {},
    retire: {
      직1: { opening: 0, paid: 0, memo: '' },
      직2: { opening: 0, paid: 0, memo: '' },
      직3: { opening: 0, paid: 0, memo: '' },
      직4: { opening: 0, paid: 0, memo: '' },
      직5: { opening: 0, paid: 0, memo: '' },
      직6: { opening: 0, paid: 0, memo: '' },
      직7: { opening: 0, paid: 0, memo: '' },
    },
  }

  /* ── 1-7 입소 전 건강검진·인권보호지침 — 입소일 기준 가상 기록 ── */
  const preadm: AppState['preadm'] = {}
  residents.forEach((r) => {
    preadm[r.id] = {
      rid: r.id,
      examDate: addDays(r.admitDate, -10),
      examOrg: '한빛요양병원',
      tbDate: addDays(r.admitDate, -10),
      tbResult: '정상',
      result: '정상',
      rightsDate: r.admitDate,
      rightsBy: '직1',
      rightsSigned: true,
      guardianName: r.guardian.name,
      memo: r.id === '어1' ? '결핵검진 흉부 X선 정상, 입소 시 인권보호지침 교부 후 보호자 확인.' : '',
    }
  })

  const state: AppState = {
    /* 저장 구조 판 — 저장 키(areumdaun-care-v33)와 같은 33으로 적는다.
     * 31로 적혀 있으면 새로고침 때 저장본을 못 읽어 늘 시연 자료로 되돌아간다. */
    v: 33,
    residents,
    /* 공용 태블릿 PIN — 시연용으로 1234를 넣어 두고, 조리원1(직7)은 'PIN 없음' 상태로 둔다 */
    staff: STAFF.map((s) => ({ ...s, pin: s.id === '직7' ? undefined : '1234' })),
    assessments,
    counsel,
    plans,
    results,
    care,
    careStatus,
    careWriters: {},
    careDiet,
    careOral,
    careExcretion,
    carePosition: seedCarePosition(residents, today),
    positionGuides: seedPositionGuides(residents, today),
    careNight: seedCareNight(today),
    kitchenDaily: seedKitchenDaily(today),
    medPlans: seedMedPlan(residents, today),
    medMonths: seedMedMonths(today),
    nurse,
    nurseWeek,
    records: {
      'm-1-5': [
        {
          id: 'o1',
          rid: '어8',
          values: {
            kind: '외출',
            outDate: today,
            outTime: '10:00',
            backDate: '',
            backTime: '',
            purpose: '보호자 동반 외출(가족 방문)',
            place: '보호자 자택',
            guardian: '강현우(자) 010-1000-0008',
            hospital: '',
            author: '직4',
          },
        },
        {
          id: 'o2',
          rid: '어4',
          values: {
            kind: '외박',
            outDate: addDays(today, -3),
            outTime: '14:00',
            backDate: addDays(today, -2),
            backTime: '18:30',
            purpose: '가족 행사 참석, 1박 후 복귀',
            place: '친척 자택',
            guardian: '최미경(자) 010-1000-0004',
            hospital: '',
            author: '직5',
          },
        },
        {
          id: 'o3',
          rid: '어6',
          values: {
            kind: '병원 입원',
            outDate: addDays(today, -8),
            outTime: '09:30',
            backDate: addDays(today, -5),
            backTime: '15:00',
            purpose: '입원 치료',
            place: '',
            guardian: '정민수(자) 010-1000-0006',
            hospital: '한빛요양병원',
            author: '직2',
          },
        },
        {
          id: 'o4',
          rid: '어2',
          values: {
            kind: '외출',
            outDate: addDays(today, -1),
            outTime: '13:00',
            backDate: addDays(today, -1),
            backTime: '16:20',
            purpose: '외래 진료 후 복귀',
            place: '외래 진료기관',
            guardian: '',
            hospital: '',
            author: '직4',
          },
        },
        ...DEMO10_OUTINGS,
      ],
      /* 3-3 의료서비스 제공기록 · 3-5 유치도뇨관 관리기록 — 어10 김상우의 입·퇴원·가정간호 */
      'nurse-clinic': [...DEMO10_CLINIC],
      'nurse-foley': [DEMO10_FOLEY],
      'm-12-2': [
        { id: 'b1', values: { year: '2026', fund: '세입', account: '장기요양급여수입', sub: '공단급여비용', budget: '140000000', note: '월평균 1,167만원 × 12개월' } },
        { id: 'b2', values: { year: '2026', fund: '세입', account: '본인부담금수입', sub: '시설급여 본인부담', budget: '46000000', note: '월 383만원 × 12개월' } },
        { id: 'b3', values: { year: '2026', fund: '세입', account: '후원금수입', sub: '비지정후원', budget: '6000000', note: '후원금계좌 입금 기준' } },
        { id: 'b4', values: { year: '2026', fund: '세입', account: '이자수입', sub: '보통예금 이자', budget: '300000', note: '전년 실적 기준' } },
        { id: 'b10', values: { year: '2026', fund: '세입', account: '잡수입', sub: '기타 수입', budget: '700000', note: '전년 실적 기준' } },
        { id: 'b5', values: { year: '2026', fund: '세출', account: '인건비', sub: '직접인건비', budget: '132000000', note: '종사자 7명 · 고시 인건비 비율' } },
        { id: 'b6', values: { year: '2026', fund: '세출', account: '급식비', sub: '식재료비', budget: '18000000', note: '1일 3식 × 현원 10명' } },
        { id: 'b7', values: { year: '2026', fund: '세출', account: '관리운영비', sub: '공공요금·수리비', budget: '32000000', note: '전년 결산 + 물가 상승 반영' } },
        { id: 'b8', values: { year: '2026', fund: '세출', account: '사업비', sub: '프로그램·재활', budget: '8000000', note: '프로그램 운영 8종' } },
        { id: 'b9', values: { year: '2026', fund: '세출', account: '예비비', sub: '예비비', budget: '3000000', note: '예산 총액의 1% 범위' } },
      ],
      'm-12-3': [
        { id: 'c1', values: { year: '2026', round: '1회 추경', account: '관리운영비', before: '30000000', after: '32000000', reason: '동절기 난방비·수리비 증가분 반영' } },
      ],
      'm-12-4': [
        { id: 'j1', values: { date: addDays(today, -1), no: '2026-세출-0342', kind: '세출결의서', account: '급식비', summary: '12월 1주 식재료 구입', amount: '1280000', evidence: '세금계산서', state: '승인', author: '직1' } },
        { id: 'j2', values: { date: addDays(today, -2), no: '2026-세입-0118', kind: '세입결의서', account: '장기요양급여수입', summary: '11월분 공단 급여비용 입금', amount: '15840000', evidence: '계산서', state: '승인', author: '직2' } },
        { id: 'j3', values: { date: addDays(today, -4), no: '2026-세출-0341', kind: '세출결의서', account: '관리운영비', summary: '전기요금 납부', amount: '860000', evidence: '카드전표', state: '승인', author: '직2' } },
        { id: 'j4', values: { date: addDays(today, -5), no: '2026-세출-0340', kind: '세출결의서', account: '사업비', summary: '프로그램 재료비(클레이·도안)', amount: '240000', evidence: '영수증', state: '미결', author: '직1' } },
        { id: 'j5', values: { date: addDays(today, -7), no: '2026-세입-0117', kind: '세입결의서', account: '본인부담금수입', summary: '11월 본인부담금 수납', amount: '4020000', evidence: '계산서', state: '승인', author: '직2' } },
      ],
      'm-12-5': [
        { id: 'p1', values: { date: addDays(today, -1), no: '2026-12-001', kind: '지출', account: '급식비', amount: '1280000', state: '승인', approver: '직1' } },
        { id: 'p2', values: { date: addDays(today, -4), no: '2026-12-002', kind: '지출', account: '관리운영비', amount: '860000', state: '승인', approver: '직1' } },
        { id: 'p3', values: { date: addDays(today, -5), no: '2026-12-003', kind: '지출', account: '사업비', amount: '240000', state: '미결', approver: '' } },
      ],
      'm-12-6': [
        { id: 'k1', values: { date: addDays(today, -2), summary: '공단 11월분 급여비용 입금', in: '15840000', out: '', balance: '24180000', evidence: '통장' } },
        { id: 'k2', values: { date: addDays(today, -1), summary: '12월 1주 식재료비 지출', in: '', out: '1280000', balance: '22900000', evidence: '통장' } },
        { id: 'k3', values: { date: addDays(today, -1), summary: '전기요금 카드 결제', in: '', out: '860000', balance: '22040000', evidence: '카드' } },
        { id: 'k4', values: { date: today, summary: '현금 수납 본인부담금 입금', in: '320000', out: '', balance: '22360000', evidence: '현금' } },
      ],
      'm-12-7': [
        { id: 't1', values: { date: addDays(today, -2), account: '보통예금', counterpart: '국민건강보험공단', in: '15840000', out: '', balance: '24180000', matched: '일치' } },
        { id: 't2', values: { date: addDays(today, -1), account: '보조금카드', counterpart: '한빛유통(가상)', in: '', out: '1280000', balance: '', matched: '일치' } },
        { id: 't3', values: { date: today, account: '보통예금', counterpart: '현금 수납', in: '320000', out: '', balance: '22360000', matched: '확인 필요' } },
      ],
      'm-12-9': [
        { id: 'd1', values: { date: addDays(today, -12), donor: '후원1', kind: '비지정후원', amount: '300000', receipt: '발행', note: '프로그램 재료비로 사용' } },
        { id: 'd2', values: { date: addDays(today, -6), donor: '후원2', kind: '지정후원', amount: '500000', receipt: '발행', note: '생신 간식비로 지정 사용' } },
        { id: 'd3', values: { date: addDays(today, -3), donor: '후원3', kind: '물품', amount: '0', receipt: '미발행', note: '기저귀 10박스 물품 후원' } },
      ],
      'm-12-10': [
        { id: 'i1', values: { month: '2026-11', staff: '직2', base: '3200000', pension: '144000', health: '113600', employ: '28800', total: '286400' } },
        { id: 'i2', values: { month: '2026-11', staff: '직3', base: '2800000', pension: '126000', health: '99400', employ: '25200', total: '250600' } },
        { id: 'i3', values: { month: '2026-11', staff: '직4', base: '2450000', pension: '110250', health: '86975', employ: '22050', total: '219275' } },
      ],
      'm-12-11': [
        { id: 's1', values: { date: addDays(today, -20), kind: '11월 지출결의서', count: '32', amount: '18460000', state: '전송 완료', ref: 'SSIS-2026-11-0032' } },
        { id: 's2', values: { date: addDays(today, -2), kind: '12월 지출결의서', count: '4', amount: '2380000', state: '전송 대기', ref: '' } },
        { id: 's3', values: { date: addDays(today, -60), kind: '세입세출결산서', count: '1', amount: '0', state: '전송 완료', ref: 'SSIS-2026-결산-0007' } },
      ],
      'm-12-12': [
        { id: 'z1', values: { account: '장기요양급여수입', budget: '140000000', settled: '138600000', diff: '1400000', rate: '99.0' } },
        { id: 'z2', values: { account: '인건비', budget: '132000000', settled: '130850000', diff: '1150000', rate: '99.1' } },
        { id: 'z3', values: { account: '관리운영비', budget: '32000000', settled: '31240000', diff: '760000', rate: '97.6' } },
        { id: 'z4', values: { account: '급식비', budget: '18000000', settled: '16120000', diff: '1880000', rate: '89.6' } },
        { id: 'z5', values: { account: '사업비', budget: '8000000', settled: '6240000', diff: '1760000', rate: '78.0' } },
        { id: 'z6', values: { account: '예비비', budget: '3000000', settled: '0', diff: '3000000', rate: '0' } },
      ],
      /* 3-2 감염병 건강진단 — 입소 시 결핵(흉부X선)·잠복결핵 검사와 예방접종 확인(가상) */
      'nurse-checkup': residents.map((r) => ({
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
      })),
      'nurse-wound': [
        {
          id: 'wound-어2-1',
          rid: '어2',
          values: {
            date: `${today.slice(0, 7)}-01`,
            site: '천골부',
            size: '2.5×1.8cm',
            color: '적색',
            depth: '③ 피하조직노출',
            exudate: '① 장액혈액상',
            odor: '② 보통(mild)',
            care: '③ S/D - Soaking dressing (젖은 드레싱),④ G/D - Gauze dressing (거즈 드레싱)',
            careEtc: '',
            memo: '2일 간격 드레싱. 주변 발적 감소, 삼출물 줄어듦. 체위변경 2시간마다 유지.',
            healed: '',
            author: '직2',
            at: `${today.slice(0, 7)}-01`,
          },
        },
        {
          id: 'wound-어2-2',
          rid: '어2',
          values: {
            date: addDays(today, -24),
            site: '오른쪽 발꿈치',
            size: '1.2×0.8cm',
            color: '담홍색',
            depth: '① 피부색변화',
            exudate: '① 장액혈액상',
            odor: '① 없음',
            care: '⑤ M - Massage (맛사지),⑥ I - Irrigation (상처부위세척)',
            careEtc: '',
            memo: '압력 분산 쿠션 적용. 압력이 없어진 뒤 색이 회복되어 치유 마감.',
            healed: addDays(today, -3),
            author: '직2',
            at: `${today.slice(0, 7)}-01`,
          },
        },
        {
          id: 'wound-어4-1',
          rid: '어4',
          values: {
            date: addDays(today, -6),
            site: '왼쪽 둔부',
            size: '1.0×1.0cm',
            color: '검붉은색',
            depth: '② 물집/표피파괴',
            exudate: '② 화농성',
            odor: '③ 심함(foul)',
            care: '① D - Debridement (괴사조직제거/잘라냄),⑦ P - Packing (괴사조직제거후 부위를 매움)',
            careEtc: '항생제 연고 도포',
            memo: '촉탁의 진료 후 괴사조직 제거. 발열 없음. 감염 여부 관찰 중.',
            healed: '',
            author: '직2',
            at: addDays(today, -6),
          },
        },
        /* 치유 마감 사례 — 37번 치유율 산출표가 자동으로 세는 값(가상) */
        {
          id: 'wound-어5-1',
          rid: '어5',
          values: {
            date: addDays(today, -44),
            site: '천골부',
            size: '1.8×1.2cm',
            color: '담홍색',
            depth: '① 피부색변화',
            exudate: '① 장액혈액상',
            odor: '① 없음',
            care: '④ G/D - Gauze dressing (거즈 드레싱)',
            careEtc: '',
            memo: '체위변경 2시간 유지·압력 분산 쿠션 적용 후 피부색 회복.',
            healed: addDays(today, -16),
            author: '직2',
            at: addDays(today, -16),
          },
        },
        {
          id: 'wound-어6-1',
          rid: '어6',
          values: {
            date: addDays(today, -62),
            site: '오른 발꿈치',
            size: '0.9×0.7cm',
            color: '적색',
            depth: '② 물집/표피파괴',
            exudate: '① 장액혈액상',
            odor: '① 없음',
            care: '③ S/D - Soaking dressing (젖은 드레싱),⑥ I - Irrigation (상처부위세척)',
            careEtc: '',
            memo: '드레싱 후 표피 재생, 마감.',
            healed: addDays(today, -24),
            author: '직2',
            at: addDays(today, -24),
          },
        },
      ],
      'eval-activity': [
        { id: 'ev-a1', values: { date: addDays(today, -120), kind: '운영규정', title: '2026년 운영규정 개정·공람(샘플)', content: '필수 11개 항목을 정비하고 전 직원 공람·서명을 받았습니다. (샘플)', author: '직1' } },
        { id: 'ev-a2', values: { date: addDays(today, -60), kind: '사업계획', title: '2026년 사업계획 수립(샘플)', content: '전년도 사업평가 결과를 반영해 연간 사업계획을 수립하고 운영위원회에 보고했습니다. (샘플)', author: '직1' } },
        { id: 'ev-a3', values: { date: addDays(today, -45), kind: '생애말기돌봄', title: '연명의료 의향 확인 상담(샘플)', content: '대상 어르신·보호자와 임종 돌봄 계획을 상담하고 사전연명의료의향서 보관 여부를 확인했습니다. (샘플)', author: '직3' } },
            { id: 'ev-a5', values: { date: addDays(today, -25), kind: '사례관리', title: '3분기 사례관리 회의(샘플)', content: '욕구가 복합한 어르신 2명을 선정해 개입 계획과 재평가 일정을 정했습니다. (샘플)', author: '직7' } },
        { id: 'ev-a6', values: { date: addDays(today, -50), kind: '직원상담', title: '하반기 직원 상담(샘플)', content: '전 직원 1:1 상담으로 근무 부담·건강 상태를 확인하고 조정 사항을 반영했습니다. (샘플)', author: '직2' } },
        { id: 'ev-a7', values: { date: addDays(today, -40), kind: '인력배치', title: '인력배치 기준 점검(샘플)', content: '법정 기준과 실제 배치 인원을 대조하고 주간 추가 배치 1명을 유지했습니다. (샘플)', author: '직2' } },
        { id: 'ev-a8', values: { date: addDays(today, -35), kind: '이동서비스수칙', title: '이동서비스 수칙 개정·안내(샘플)', content: '차량 승하차·이동 보조 수칙을 개정해 보호자에게 안내문을 교부했습니다. (샘플)', author: '직2' } },
        { id: 'ev-a9', values: { date: `${today.slice(0, 7)}-01`, kind: '목욕장비', title: '이동목욕 장비 점검(샘플)', content: '이동욕조·리프트·온수 온도와 소독 상태를 점검했습니다. (샘플)', author: '직2' } },
        { id: 'ev-a10', values: { date: `${today.slice(0, 7)}-01`, kind: '비품구비', title: '방문간호 비품 점검(샘플)', content: '드레싱·주사·활력측정 비품의 구비 수량과 유효기간을 확인했습니다. (샘플)', author: '직3' } },
        { id: 'ev-a11', values: { date: addDays(today, -70), kind: '성폭력예방', title: '성폭력 예방 교육(샘플)', content: '성폭력 유형·예방·신고 절차를 교육하고 전 직원 이수 서명을 받았습니다. (샘플)', author: '직2' } },
        { id: 'ev-a12', values: { date: addDays(today, -40), kind: '직원변경', title: '담당 직원 변경 인수인계(샘플)', content: '담당 요양보호사 변경 시 급여제공 인수인계서를 작성해 동일 수준을 유지했습니다. (샘플)', author: '직2' } },
        { id: 'ev-a13', values: { date: addDays(today, -90), kind: '제도안내', title: '자기결정권·제도 안내(샘플)', content: '수급자·보호자에게 급여 이용과 자기 선택권 안내문을 교부했습니다. (샘플)', author: '직1' } },
        { id: 'ev-a14', values: { date: addDays(today, -20), kind: '건강관리안내', title: '맞춤형 건강관리 안내(샘플)', content: '혈압·당뇨 관리와 낙상 예방을 위한 가정 내 건강관리 방법을 안내했습니다. (샘플)', author: '직3' } },
      ],
      'm-10-4': [
        ...seedRequiredPostings(today, '직1'),
        ...seedBoardPosts(today, '직1'),
        {
          id: 'n1',
          values: {
            date: addDays(today, -1),
            kind: '공지사항',
            title: '2027년 장기요양기관 평가 사전 준비 일정 안내',
            content:
              '2027년 정기평가 대비 사전 준비자료 점검 일정을 안내합니다. 12월 1주 차까지 40개 지표별 기록 유무를 확인하고, 미비 서류는 12월 15일까지 보완해 주세요.',
          },
        },
        {
          id: 'n2',
          values: {
            date: addDays(today, -4),
            kind: '공지사항',
            title: '11월 운영위원회 회의록 마감 안내',
            content: '11월 운영위원회 회의록과 위원 서명본을 이번 주 금요일까지 5-5 회의록 메뉴에 등록해 주세요.',
          },
        },
        {
          id: 'n3',
          values: {
            date: addDays(today, -9),
            kind: '자료실',
            title: '2026년 평가 대비 서식 모음(11월 갱신)',
            content: '욕구사정·급여제공계획·결과평가 서식과 작성 예시를 11월 기준으로 갱신했습니다. 필요 시 출력해 사용하세요.',
          },
        },
      ],
      'm-10-7': [
        { id: 'v1', values: { date: today, time: '14:00', name: '김영수', visitor: '김상현(자)', state: '예약' } },
        { id: 'v2', values: { date: addDays(today, 1), time: '11:00', name: '박영희', visitor: '김태호(남편)', state: '예약' } },
      ],
    },
    tubes,
    therapyEvals,
    therapyScheds,
    therapyRecords,
    programs: PROGRAMS,
    programScheds,
    programLogs,
    menus,
    dietNotes: {
      [weekStart]: {
        당뇨: '당뇨식 1,800kcal · 흰쌀밥 2/3, 국물 건더기 위주',
        저염: '저염식(나트륨 2,000mg 이하) · 국·찌개 간장 1/2',
        경관: '경관유동식 250ml × 4회(08·12·16·20시)',
        고단백: '고단백식 · 계란·두부·생선 1일 2회',
        원산지: '쌀(국내산) 배추(국내산) 고등어(국내산) 닭고기(국내산)',
      },
    },
    facility,
    shifts,
    letters: seedLetters(residents),
    attendance,
    annuals: seedAnnuals(residents, 2026),
    educations,
    contracts,
    billing: seedBilling(residents, contracts, today, DEFAULT_FEE_TABLE, roomsFromResidents(residents)),
    /* 7-2 요양급여 수가설정 · 7-3 건물 및 생활실 설정 — 1-1·6번이 이 두 값을 기준으로 계산한다 */
    feeTable: DEFAULT_FEE_TABLE,
    rooms: roomsFromResidents(residents),
    cms: seedCms(residents, contracts),
    changeReqs: seedChangeReqs(today),
    minutes: seedMinutes(today),
    admissions: seedAdmissions(today),
    rightsCases: seedRights(today),
    disasters: seedDisasters(today),
    emergencyContacts: seedContacts(),
    annualPlan: seedAnnualPlan(today),
    checklists: seedChecklists(today),
    meds,
    medChecks,
    orgInfo: {
      name: '아름다운요양원',
      orgNo: '00000000000',
      bizNo: '000-00-00000',
      ceo: '이상훈',
      director: '김병조',
      address: '경기도 000시 000로 00 (가상 주소)',
      phone: '031-000-0000',
      fax: '031-000-0001',
      homepage: 'https://example.kr/areumdaun',
      openDate: '2018-03-02',
      capacity: '정원 10명(1인실 4·2인실 3) · 종사자 7명',
      memo: "2027년 정기평가 대비 기록·서식 관리 기관. 모든 자료는 가상 데이터입니다.",
    },
    seals: { org: sampleSeal('org'), rep: sampleSeal('rep') },
    evalChecks: {},
    evalFiles: {},
    evalPrints: [],
    evalTarget: '2026-12-31',
    signatures: Object.fromEntries(
      /* 전 직원이 한 번 등록한 서명을 갖고 시작한다 — [서명하기]·서명란을 누르면 바로 날인된다.
       * 요양보호사·조리원은 이름을 그대로 쓴 필기체 사인(시제품)이다. */
      STAFF.map((s) => [`staff:${s.id}`, demoSignature(s.id, s.name, nowIso)]),
    ),
    /* 운영위원 명부 — 내부 위원은 직원 전자서명을 그대로 쓰고, 보호자 대표·외부위원은 패드로 등록한다 */
    committee: seedCommittee(STAFF),
    docSigns: {},
    signRequests: [],
    /* 2-8 하루 마감 · 빠진 기록 요청 · 전자결재 · 수정 사유 이력 · 공용 태블릿 */
    closings: seedClosings(today),
    missingReqs: seedMissingReqs(today),
    approvals: seedApprovals(today),
    approvalLine: { reviewRoles: ['시설장'], approveRoles: ['대표'] },
    editLog: seedEditLog(today),
    tablet: { on: false },
    /* 처음에는 로그인 화면을 보여 준다 — 휴대폰 번호로 접속하면 at이 찍힌다 */
    session: { userId: '직1' },
    /* 대표 어드민 — 초대 코드 1건(미사용)과 승인 대기 신청 1건을 샘플로 둔다 */
    invites: [
      {
        id: 'inv1',
        code: 'CARE24',
        roles: ['요양보호사'],
        workType: '주간',
        name: '신규 요양보호사',
        memo: '대표가 발급한 초대 코드 예시 — 가입 신청 → 승인 흐름을 바로 확인할 수 있습니다.',
        createdAt: nowStamp(),
        createdBy: '직2',
        expiresAt: addDaysISO(todayISO(), 14),
        usedAt: nowStamp(),
        usedName: '최지영',
      },
      {
        id: 'inv2',
        code: 'NEW001',
        roles: ['요양보호사'],
        workType: '주간',
        memo: '아직 쓰지 않은 초대 코드 — #join/NEW001 링크로 가입 신청을 시험할 수 있습니다.',
        createdAt: nowStamp(),
        createdBy: '직2',
        expiresAt: addDaysISO(todayISO(), 14),
      },
    ],
    joinReqs: [
      {
        id: 'jr1',
        code: 'CARE24',
        name: '최지영',
        phone: '010-0000-0011',
        loginId: '최지영',
        pwHash: hashPw(DEFAULT_PASSWORD),
        roles: ['요양보호사'],
        workType: '주간',
        birth: '1985-04-21',
        memo: '이전 요양보호사 경력 3년',
        at: nowStamp(),
        status: '대기',
      },
    ],
    permMatrix: defaultMatrix(),
    payroll,
    preadm,
    notices: OPERATOR_NOTICES.map((n) => ({ ...n, readBy: [] })),
    hq: seedHq(today),
    /* 기관기호(사업체) 정보는 저장 단계에서 채운다 — lib/orgs.ensureOrgs 참고 */
    orgs: [],
    activeOrg: '',
    orgData: {},
    settings: { lastSaved: '', author: '직1', evalYear: 2026 },
  }
  const filled = fillEvalDemo(state, today)
  /* 빈 메뉴(리포트·설정·급여 등)가 "기록 없음"으로만 보이지 않도록 기본 샘플을 채운다 */
  filled.records = mergeDemoRecords(filled.records, filled)
  return seedDemo10(filled)
}

/* ────────────────────────────────────────────────────────────
 * 어10 김상우 — 보호자 동의·서명과 인정서 핵심 내용을 채운다.
 *  · 개인편철 1-1-1·1-1-3·1-1-5의 보호자 동의란과 서류 서명란이 모두 채워진 상태로 시작한다.
 *  · 서명은 tools/gen-signatures.py가 만든 가상 필기체(김상우)다.
 * ──────────────────────────────────────────────────────────── */
export function seedDemo10(s: AppState): AppState {
  const r = s.residents.find((x) => x.id === DEMO10_ID)
  if (!r) return s
  const consentDate = DEMO10_PLAN.agreeDate
  const at = `${consentDate} 10:00`
  const consents: Record<string, GuardianConsent> = { ...(s.guardianConsents ?? {}) }
  const put = (doc: string, note: string, date = consentDate) => {
    const key = `${DEMO10_ID}|${doc}`
    if (consents[key]) return
    consents[key] = {
      key,
      rid: DEMO10_ID,
      doc,
      name: r.guardian.name,
      relation: r.guardian.relation,
      phone: r.guardian.phone,
      state: '동의 완료',
      method: '직접 서명',
      date,
      note,
      by: '직1',
      at,
      log: [{ at, action: `보호자 동의 처리(직접 서명) — ${note}`, by: '직1' }],
    }
  }
  put('contract', '입소 계약서를 설명하고 보호자 서명을 받음', DEMO10_PLAN.date)
  put('plan', '2026년 급여제공계획을 설명하고 보호자 동의를 받음')
  for (const d of DOC_SPECS.filter((x) => x.consent && x.key !== 'contract')) {
    put(`pledges:${d.key}`, `${d.label} — 입소 시 설명 후 보호자 서명 완료`, r.admitDate)
  }

  /* 보호자 서명 증빙 — 서류별 슬롯(contract·plan·result·etc:pledges:키) */
  const svg = DEMO_GUARDIAN_SIGNATURES[DEMO10_GUARDIAN_SIGN_ID]
  const signatures: Record<string, SignatureEvidence> = { ...(s.signatures ?? {}) }
  const sign = (slot: string, signedAt: string, docTitle: string) => {
    const key = `guardian:${DEMO10_ID}:${slot}`
    if (signatures[key] || !svg) return
    signatures[key] = {
      key,
      kind: 'guardian',
      signerId: DEMO10_GUARDIAN_SIGN_ID,
      signerName: r.guardian.name,
      relation: r.guardian.relation,
      phone: r.guardian.phone,
      dataUrl: svg,
      signedAt: `${signedAt}T10:00:00.000Z`,
      device: '모바일 터치 · 시제품 기본 서명',
      snapshot: docTitle,
    }
  }
  sign('contract', DEMO10_PLAN.date, '입소 계약서(장기요양급여 이용계약서)')
  sign('plan', consentDate, '2026년 장기요양급여 제공계획서')
  sign('result', DEMO10_RESULT.reflectedDate, '2026년 전반기 급여제공 결과평가서')
  for (const d of DOC_SPECS.filter((x) => x.consent && x.key !== 'contract')) {
    sign(`etc:pledges:${d.key}`, r.admitDate, d.label)
  }

  const certDocs = {
    ...(s.certDocs ?? {}),
    [DEMO10_ID]: { serviceType: DEMO10_CERT.serviceType, summary: DEMO10_CERT.summary, at: DEMO10_PLAN.date },
  }

  /* 1-7 건강검진·입소 전 건강진단 병원을 원자료와 맞춘다(김포우리병원) */
  const annuals = { ...(s.annuals ?? {}) }
  const ak = `2026|${DEMO10_ID}`
  if (annuals[ak]) {
    annuals[ak] = {
      ...annuals[ak],
      checkupPlace: '김포우리병원',
      memo: '중증 치매·당뇨(인슐린)·유치도뇨관 관리 중. 혈당·요검사 정기 확인(김포우리병원).',
    }
  }
  const preadm = { ...(s.preadm ?? {}) }
  if (preadm[DEMO10_ID]) {
    preadm[DEMO10_ID] = {
      ...preadm[DEMO10_ID],
      examOrg: '김포우리병원',
      memo: '입소 전 결핵검진·건강진단 정상, 인권보호지침 교부 후 보호자 확인.',
    }
  }

  /* 3-2 투약 — 원자료의 투약 맥락(치매약·고혈압·당뇨·인슐린·피부 연고)으로 처방과를 맞춘다 */
  const ym = DEMO10_PLAN.date.slice(0, 7)
  const medPlans = { ...(s.medPlans ?? {}) }
  medPlans[DEMO10_ID] = {
    rows: [
      { id: `rx-${DEMO10_ID}-am1`, group: 'am', timing: '후', dept: '신경과', startDate: `${ym}-01`, startCount: 30 },
      { id: `rx-${DEMO10_ID}-am2`, group: 'am', timing: '후', dept: '내과', startDate: `${ym}-01`, startCount: 30 },
      { id: `rx-${DEMO10_ID}-am3`, group: 'am', timing: '전', dept: '내과', startDate: `${ym}-01`, startCount: 30 },
      { id: `rx-${DEMO10_ID}-ev1`, group: 'ev', timing: '후', dept: '신경과', startDate: `${ym}-01`, startCount: 30 },
      { id: `rx-${DEMO10_ID}-prn1`, group: 'prn', timing: '', dept: '피부과', startDate: `${ym}-01`, startCount: 1 },
    ],
    stops: [],
    prnLabel: '필요 시 / 피부 연고',
    memo:
      '아침·저녁 신경과 치매약, 아침 내과 고혈압·당뇨약, 아침 식전 인슐린(피하주사), 피부 가려움증 시 피부과 연고 도포. ' +
      '원자료의 투약 관리 맥락만 반영한 가상 처방입니다.',
    updatedAt: new Date().toISOString(),
  }

  return { ...s, guardianConsents: consents, signatures, certDocs, annuals, preadm, medPlans }
}
