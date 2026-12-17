/** 화면 키 — 케어포 메뉴(1-1 ~ 12-7)마다 하나 */
export type ScreenKey = string

/** 케어포 메뉴에서 공통 기록 엔진이 다루는 한 행 */
export interface MenuRecord {
  id: string
  /** 수급자별 화면이면 어1~어9 */
  rid?: string
  values: Record<string, string>
}

export type Status = '입소중' | '외출중' | '퇴소'
export type Posture = '와상' | '준와상' | '활동'

export interface Resident {
  id: string
  name: string
  birth: string
  gender: '남' | '여'
  grade: string
  certNo: string
  certFrom: string
  certTo: string
  admitDate: string
  room: string
  status: Status
  posture: Posture
  foley: boolean
  ltube: boolean
  disease: string
  note: string
  mealForm: string
  dietKind: string
  teeth: string
  bowel: string
  height: number
  weight: number
  bathDay: string
  guardian: { name: string; relation: string; phone: string }
  staffId: string
  /** 본인부담률(%) — 일반 20 · 감경 12/8 · 기초 0. 없으면 계약서 값을 쓴다 */
  copayRate?: number
  docs: { key: string; label: string; state: '제공' | '미작성' | '필요시 안내'; /** 서류 안에서 고른 선택 항목(응급이송 기도삽관 실시/미실시 등) */ choices?: string[] }[]
  /**
   * 1-1 개인 편철 — 서류 보유 「있다 / 없다」(2026-12-11).
   *  · contract(입소 계약서) · cert(장기요양인정서) · stdplan(표준장기요양이용계획서)
   *  · 각종 서약서·동의서는 docs[].state('제공' = 있다)를 그대로 쓴다.
   *  · 값이 없으면(예전 저장본) 계약서·인정서 파일·인정번호로 추정한다(lib/docPresence).
   */
  docFlags?: Record<string, '있다' | '없다'>
}

/**
 * 종사자별 근무형태·근무시간 — 한 사람이 여러 개를 가질 수 있다(주간 09:00~18:00 + 퐁당당 09:00~익일 09:00 등).
 *  · 5-1 직원정보관리에서 등록하고, 5-2 근무일정표가 이 목록을 그대로 불러와 칸마다 고른다.
 *  · 값이 없으면(예전 저장본) 근무형태(workType)·직책으로 기본 근무시간을 만들어 쓴다 — 저장본은 건드리지 않는다.
 */
export interface WorkTime {
  /** 5-2 근무일정표 칸이 가리키는 번호 */
  id: string
  /** 근무형태 이름 — 주간 · 퐁당당 · 오후 · 야간 · 교대 · 격일 · 시간제 */
  type: string
  /** 시작 시각 HH:MM */
  start: string
  /** 종료 시각 HH:MM — overnight 이면 다음 날 */
  end: string
  /** 종료가 다음 날인 근무 */
  overnight: boolean
  /** 휴게시간(시간) — 공단인정시간 = 체류시간 − 휴게 */
  breakHours: number
  /** 근무일정표 기호 — 공단 근무형태 표기(○ 주간 · ● 야간 · ◉ 24시간 · ◐ 전일야간 · △ 반차) */
  symbol: ShiftSymbol
  /** 비고 */
  memo?: string
}

export interface Staff {
  id: string
  name: string
  /** 공용 태블릿 PIN — 숫자 4~6자리(다른 사람에게 알려 주지 않는다). 없으면 「PIN 없음」 */
  pin?: string
  /**
   * 직책 — 한 사람이 여러 직책을 겸직할 수 있다(복수).
   * 권한은 가진 직책의 합집합(OR)으로 계산한다. 예: ['대표','간호조무사']
   * (예전 저장본의 단일 `role` 문자열은 불러올 때 [role]로 자동 변환한다)
   */
  roles: string[]
  /** 근무형태 — 주간 / 퐁당당 / 오후 / 야간 / 교대 / 격일 … (대표 근무형태) */
  workType: string
  /** 종사자별 근무형태·근무시간 목록(복수) — 없으면 workType으로 기본값을 만든다 */
  workTimes?: WorkTime[]
  /** 직책 표시용(예: 원장·사무국장) */
  title?: string
  birth: string
  hireDate: string
  phone: string
  loginId: string
  /** 로그인 비밀번호의 간단 해시 — 시제품용(서버 인증이 없는 정적 앱) */
  pwHash?: string
  /** 계정 잠금 — 퇴사·강제 잠금이면 로그인·전환이 즉시 차단된다 */
  locked?: boolean
  /** 잠금(퇴사) 처리일 */
  lockedAt?: string
  /** 사용할 수 있는 초대 코드(가입 신청 때 쓴 코드) */
  inviteCode?: string
  contract: '근로계약 완료' | '미작성'
  insurance: '4대보험 가입' | '미가입'
  permissions: string[]
  signDone: boolean
  memo: string
}

/* ───────── 직원 초대 · 가입 신청 (대표 어드민) ───────── */

/** 대표가 직책을 지정해 발급하는 초대 코드 — 코드 하나로 한 사람만 가입한다 */
export interface Invite {
  id: string
  /** 초대 코드(링크 #join/코드) */
  code: string
  /** 이 코드로 가입하면 받는 직책(겸직 포함) */
  roles: string[]
  workType: string
  /** 초대 대상 이름(선택 — 현장에서 채워 넣게 두기도 한다) */
  name?: string
  phone?: string
  memo?: string
  createdAt: string
  createdBy: string
  /** 만료일(YYYY-MM-DD) */
  expiresAt: string
  /** 이 코드로 가입 신청을 올린 시각·이름 */
  usedAt?: string
  usedName?: string
  /** 대표가 취소한 코드 */
  revoked?: boolean
}

/** 신규 직원의 가입 신청 — 대표 승인 전에는 계정이 만들어지지 않는다 */
export interface JoinRequest {
  id: string
  code: string
  name: string
  phone: string
  loginId: string
  pwHash: string
  roles: string[]
  workType: string
  birth?: string
  memo?: string
  at: string
  status: '대기' | '승인' | '반려'
  decidedAt?: string
  decidedBy?: string
  /** 반려 사유 */
  reason?: string
  /** 승인으로 만들어진 직원 id */
  staffId?: string
}

/* ───────── 전자서명 · 보호자 서명 요청 증빙 ───────── */

export type SignDocType = 'contract' | 'plan' | 'result' | 'etc'

/* ───────── 1-0 개인 편철 — 보호자 동의란 ───────── */

/** 편철 6단계 가운데 보호자 동의가 필요한 서류 — 1-0-1 계약서 · 1-0-3 서약·동의서 · 1-0-5 급여제공계획 */
export type ConsentDoc = 'contract' | 'pledges' | 'plan'

/** 보호자 동의 상태 */
export type ConsentState = '동의 완료' | '서명 대기' | '미동의'

/** 동의를 받은 방법 — 직접 서명 / 모바일 전자서명 링크 / 유선 확인 */
export type ConsentMethod = '직접 서명' | '모바일 전자서명' | '유선 확인'

/** 보호자 동의란 1건 — 서류·수급자마다 따로 남긴다 */
export interface GuardianConsent {
  /** `${rid}|${doc}` */
  key: string
  rid: string
  /** 서류 키 — contract · plan · pledges:privacy · pledges:cctv … */
  doc: string
  /** 보호자 성명·관계·연락처 */
  name: string
  relation: string
  phone: string
  state: ConsentState
  method: ConsentMethod
  /** 동의(확인) 일시 — YYYY-MM-DD */
  date: string
  note: string
  /** 마지막으로 처리한 직원 */
  by: string
  /** 마지막 처리 시각(ISO) */
  at: string
  /** 처리 이력 — 누가 언제 무엇을 했는지 */
  log: { at: string; action: string; by: string }[]
}

/** 서명 1건의 증빙 백데이터 — 서명 이미지와 서명 환경을 함께 보관한다. */
export interface SignatureEvidence {
  /** 'staff:직3' · 'guardian:어1:contract' 처럼 서명 주체와 문서를 식별 */
  key: string
  kind: 'staff' | 'guardian'
  signerId: string
  signerName: string
  /** 보호자일 때 관계(자·녀·배우자 등) */
  relation?: string
  phone?: string
  /** PNG dataURL */
  dataUrl: string
  signedAt: string
  /** 기기·브라우저 정보 (증빙) */
  device: string
  /** 서명 요청과 연결 (보호자 서명) */
  requestId?: string
  /** 서명 당시 문서 스냅샷(요약 텍스트) */
  snapshot?: string
}

/** 보호자에게 보낸 서명 요청 — 발송·열람·서명·회수 이력을 남긴다. */
export interface SignRequest {
  id: string
  /** 보호자가 입력하는 6자리 회수 코드 */
  code: string
  rid: string
  docType: SignDocType
  /** 같은 docType 안에서 서류별로 서명을 나눌 때 쓰는 저장 슬롯 (예: etc:CCTV) */
  slot?: string
  docTitle: string
  guardianId: string
  guardianName: string
  relation: string
  phone: string
  status: 'sent' | 'signed' | 'canceled'
  /** 발송 방법 — 알림톡·문자·보호자앱·링크 복사 */
  channel?: string
  sentAt: string
  /** 보호자가 링크를 처음 연 시각 */
  openedAt?: string
  signedAt?: string
  expiresAt: string
  /** 요청 당시 원본 서식 스냅샷 */
  snapshot: string
  /** 회수된 서명 PNG dataURL */
  signature?: string
  evidence?: SignatureEvidence
  log: { at: string; action: string; by: string; device?: string }[]
}

/* ───────── 열람 및 서명 요청 ─────────
 * 관리자(원장·시설장)가 교육자료·공람문서·회의록·근골격계 조사표를 직원·운영위원에게
 * 보내 열람·서명(또는 양식 작성·서명 제출)을 받고, 취합해 [최종 결재]로 마무리한다.
 *  · 열람 후 서명(read)  : 문서를 읽고 본인 서명
 *  · 양식 작성·서명 제출(write) : 근골격계 증상조사표처럼 양식을 작성해 서명·제출
 */

export type SignTaskKind = 'read' | 'write'

/** 대상자 한 명의 진행 상태 — 미열람(sent) / 열람(opened) / 서명·제출 완료(done) */
export type SignTaskTargetState = 'sent' | 'opened' | 'done'

export interface SignTaskTarget {
  /** 'staff:직3' 또는 '위원:위3' */
  key: string
  name: string
  /** 직책·구분 — 요양보호사 / 외부위원 등 */
  role: string
  phone?: string
  state: SignTaskTargetState
  openedAt?: string
  signedAt?: string
  /** 제출된 서명 PNG dataURL */
  signature?: string
  device?: string
  /** 양식 작성 제출 값 — 근골격계 증상조사표 JSON */
  data?: string
  /** 대상자 메모(전달 사항) */
  memo?: string
}

export interface SignTask {
  id: string
  /** 외부인 서명 링크 주소(#sign/코드)에 쓰는 코드 */
  code: string
  /** 붙은 문서 번호 — '3', '4', '5', '5-5' 등 */
  no: string
  title: string
  kind: SignTaskKind
  /** 양식 종류 — 근골격계 증상조사표(공단서식 49) */
  form?: 'msd'
  /** 요청 시점 문서 내용(스냅샷) */
  body: string
  targets: SignTaskTarget[]
  status: 'open' | 'approved' | 'canceled'
  createdAt: string
  createdBy: string
  approvedAt?: string
  approvedBy?: string
  /** 원래 화면 — 취합 현황에서 [문서 열기] */
  screen?: ScreenKey
  log: { at: string; action: string; by: string; device?: string }[]
}

/** 서류 상단 결재란 [서명하기] 1건 — 서명 이미지·일시·서명자·직책·기기를 함께 남긴다 */
export interface DocSign {
  key: string
  docKey: string
  docNo: string
  docTitle: string
  /** 문서 안에서의 범위(수급자·주간 등) */
  scope: string
  /** 결재란 칸 — staff(담당자) | head(원장·시설장). 없으면 예전 저장본(담당자) */
  cell?: 'staff' | 'head'
  staffId: string
  name: string
  role: string
  phone: string
  /** 5-1에 등록된 서명을 그대로 기입한 이미지 */
  dataUrl: string
  signedAt: string
  device: string
  /** 서명 방식 — touch(휴대폰 손가락 직접 서명) · 없으면 예전 저장본 */
  source?: 'touch' | 'registered'
  /** 서명 시점 문서 요약 */
  snapshot?: string
  /** 같은 서명란에 덧붙인 순번 — 1(또는 없음)이 첫 서명, 2·3… 이 공동 제공자 서명 */
  seq?: number
  /** 다른 제공자의 등록 서명을 대신 날인했을 때 — 날인한 로그인 계정 이름 */
  addedBy?: string
}

export interface Assessment {
  year: number
  date: string
  author: string
  reason: '신규' | '재사정' | '상태변화'
  fall: Record<string, number>
  pressure: Record<string, number>
  cognition: Record<string, number>
  needs: {
    checks: Record<string, string[]>
    basis: Record<string, string>
  }
  summary: string
  /** 욕구사정 공단 양식(1~11 영역) 상세 입력값 — 필드 id → 값 */
  form?: AssessForm
}

/**
 * 욕구사정 기록지 상세 입력값
 * `vals`: 단일선택·서술형 필드 id → 값
 * `lists`: 복수선택 필드 id → 선택값 배열
 * `basis`: 영역 id → 판단근거(작성자 의견)
 */
export interface AssessForm {
  vals: Record<string, string>
  lists: Record<string, string[]>
  basis: Record<string, string>
}

export interface Counsel {
  id: string
  rid: string
  date: string
  start: string
  end: string
  unavailable: boolean
  kind: string
  staffId: string
  target: string
  relation: string
  method: string
  content: string
  action: string
  reflected: boolean
}

export interface CareItemPlan {
  key: string
  /** 필요영역 — 신체활동지원(1)·(2), 인지관리지원, 정서지원, 건강관리, 간호처치, 기능회복훈련, 응급지원, 생활 및 환경관리 */
  area: string
  /** 장기요양 세부목표 */
  goal: string
  /** 급여항목(필요내용 그룹) — 옷갈아입기, 세면하기 … */
  group: string
  /** 장기요양 필요내용(세부항목) */
  need: string
  /** 세부제공내용 */
  detail: string
  /** 주기 — 일/주/월/필요시 */
  cycle: string
  /** 횟수 */
  count: string
  /** 시간(분) */
  minutes: string
  /** 작성자명 (직n) */
  author: string
  /* ── 예전 표(4줄 요약)와의 호환 ── */
  content: string
  freq: string
  owner: string
}

export interface CarePlan {
  rid: string
  /** 적용기간 */
  from: string
  to: string
  /** 작성일 */
  date: string
  /** 작성자명 */
  author: string
  /** 급여제공 변경 사유 — 급여제공 결과평가 / 상담관리 / 사례관리 / 기타 */
  changeReason: string
  /** 신체기능상태 (수급자 정보에서 자동) */
  posture: string
  /** 목표 */
  goal: string
  /** 종합의견 */
  opinion: string
  /** 총괄확인자 */
  supervisor: string
  noticeDate: string
  agreeDate: string
  agreeBy: string
  agreeRel: string
  agreePhone: string
  /** 기관장(대표자) */
  director: string
  summary: string
  items: CareItemPlan[]
  note: string
  /** 급여제공 변경 기록 */
  changes?: PlanChange[]
}

/** 급여제공 변경 — 이전 계획 대비 바뀐 항목 */
export interface PlanChange {
  id: string
  date: string
  reason: string
  target: string
  before: string
  after: string
  author: string
}

export interface CareResultRow {
  key: string
  area: string
  plan: string
  result: string
  verdict: '달성' | '부분달성' | '미달성' | '미평가'
}

export interface CareResult {
  rid: string
  /** 평가일 */
  date: string
  author: string
  /** 평가 대상 기간 */
  from: string
  to: string
  /** 계획 수립일 */
  planDate: string
  /** 결과평가 체크사항 */
  checks: {
    /** 1. 기능상태에 맞는 급여 서비스 (영역 단위 선택) */
    services: string[]
    /** 2. 욕구 반영 여부 */
    needReflected: string
    /** 3. 상태 변화 여부 */
    stateChange: string
    /** 4. 계획서 재작성 필요 여부 */
    rewrite: string
  }
  rows: CareResultRow[]
  /** 총평 */
  opinion: string
  /** 계획 반영 여부 */
  reflected: boolean
  reflectedDate: string
  confirmed: boolean
}

export type CareMark = '✓' | '●' | ''

/** 첨부 서류 1건 — PDF 또는 스캔 이미지. 바이너리는 IndexedDB(`careon_files`)에 두고
 *  `dataUrl` 에는 `idb:<key>` 참조(또는 예전 저장본의 data: 문자열)만 담는다. */
export interface NurseFile {
  name: string
  type: string
  size: number
  /** `idb:<key>` 참조 또는 예전 data: URL */
  dataUrl: string
  at: string
  /** 첨부 메모 — 발급일·원본 보관 위치 등 */
  memo?: string
}

/**
 * 요양급여 제공기록지(별지 제16호서식) 하루 기록 — 수급자·일자별
 * `marks`: 행 key → ✓/● (또는 선택 라벨) / `texts`: 행 key → 회수·분·혈압 등 / `notes`: 영역 key → 특이사항
 */
export interface CareDay {
  marks: Record<string, string>
  texts: Record<string, string>
  notes: Record<string, string>
  /** 자동 연계로 채운 칸 — 어떤 화면(3-1·3-4·3-9)에서 왔는지 남긴다 */
  links?: Record<string, { at: string; from: string }>
}

/**
 * 2-2 식이형태 및 섭취량 · 2-3 구강관리 · 2-4 배설관찰기록의 하루 기록.
 * 2-1의 CareDay와 같은 방식으로 `항목 키 → 값`만 담는다(빈 값은 저장하지 않는다).
 * 키는 `${rid}|${date}`, 값은 아래 화면별 항목 키.
 *   2-2  k1~k7(식사종류 ✓) · am/no/ev/sn 의 i(섭취량)·w(물 ml) · note
 *   2-3  m1~m4(관리방법 ✓) · count(제공회수) · note
 *   2-4  '01'~'24' → '분|소변|대변|교환' · method · etc
 */
export type CareSheet = Record<string, string>

/**
 * 2-6 체위변경 **지침** — 수급자마다 24시간 시간대별로 "원래 이 시간엔 이 자세"를 등록해 둔다.
 *  · 기록(carePosition)과 분리해 둔다: 지침은 사람별 기준값이고, 기록은 그날 실제 실시한 것.
 *  · `slots` 키는 시간대 시작 시각('06'·'07'·'09'…'24'·'01'…'05'), 값은 체위 코드('1'~'5').
 *  · 지침을 고쳐도 이미 서명된 과거 기록은 바뀌지 않는다(기록에는 그날 지침값을 `gHH`로 함께 남긴다).
 */
export interface PositionGuide {
  slots: Record<string, string>
  /** 지침 비고 — 예: '2021년 전반기 급여계획 및 수급자 상태 반영' */
  note?: string
  /** 등록·수정 시각(nowStamp) */
  updatedAt?: string
  /** 등록·수정한 직원 id */
  updatedBy?: string
  /** 표준 지침(첨부 실물 지침표)을 그대로 불러와 등록했는지 */
  standard?: boolean
}

/**
 * 2-7 야간 순찰 기록 — 기관 공통 하루 기록(수급자별 아님).
 *  원본 『일일 업무인계 및 야간 안전점검일지』의 칸을 그대로 담는다.
 *   · 주간/야간 인계, 야간근무 준비(시간·현원/정원·취약요인 5항목)
 *   · 야간근무 점검 1차(당일 24시)·2차(익일 04시) — 항목별 √
 *   · 특이사항·조치사항·점검자 서명
 *   · 야간근무수칙 근무자 서명 · 시설장 확인 4항목
 */
export interface CareNightDay {
  /** 일일 업무인계 — 주간 */
  dayHandover: string
  /** 일일 업무인계 — 야간 */
  nightHandover: string
  /** 야간근무 준비 시간(24시간제 'HH:MM') */
  prepTime: string
  /** 현원 / 정원 */
  present: string
  capacity: string
  /** 야간 안전취약요인 확인 5항목 → √ */
  prep: Record<string, boolean>
  /** 야간근무 점검 — '1' 1차(당일 24시) · '2' 2차(익일 04시) → 항목 key → √ */
  checks: Record<string, Record<string, boolean>>
  /** 1회차·2회차 순찰 시각 — 24시간제 'HH:MM' (예전 저장본은 '00'·'04' 조각) */
  checkAt: Record<string, string>
  /** 1회차·2회차 순찰 날짜 구분 — '당일' | '익일' */
  checkDay?: Record<string, string>
  /** 특이사항 — 예전 공통 칸(1회차와 같은 값으로 남긴다) */
  special: string
  /** 조치사항 — 예전 공통 칸(1회차와 같은 값으로 남긴다) */
  action: string
  /** 회차별 특이사항 — 없으면 special 을 1회차로 읽는다 */
  specials?: Record<string, string>
  /** 회차별 조치사항 — 없으면 action 을 1회차로 읽는다 */
  actions?: Record<string, string>
  /** 시설장 확인 4항목 */
  chief: Record<string, boolean>
  /** 작성자(근무자) 직원 id */
  author: string
}

/**
 * 3-2 투약기록 — 수급자별 「상세 투약정보」와 월별 투약기록.
 *  · 상세 투약정보에 시간대별 기본 개수·시간을 한 번 등록하면,
 *    재원일(입소일~오늘)의 투약기록이 자동으로 채워지고 개수가 자동 합산된다.
 *  · 특별한 사안이 있는 날만 그 칸을 고치면(0=미복용 등) 그날만 예외값으로 계산된다.
 *  · 자동 카운팅은 화면에서 끄거나(중지) 특정 날부터 멈출 수 있다.
 */
export interface MedSlotVal {
  /** 개수 (''이면 자동값) */
  c?: string
  /** 투약시간 HH:MM (''이면 자동값) */
  t?: string
  /** 제공자 직원 id (''이면 자동값) */
  by?: string
}

export type MedGroupKey = 'am' | 'pm' | 'ev' | 'bed' | 'prn'

/** 처방과 한 줄 — 시작일의 잔여 개수에서 하루 1개씩 자동 차감 */
export interface MedRxRow {
  id: string
  /** 아침·점심·저녁·취침·필요시 */
  group: MedGroupKey
  /** 식사 전/후 (취침·필요시는 빈 값) */
  timing: '전' | '후' | ''
  dept: string
  /** 자동 차감 시작일(YYYY-MM-DD) */
  startDate: string
  /** 시작일의 잔여 개수 */
  startCount: number
  /** 이 처방내역을 적은 달(YYYY-MM) — 그 달 <처방내역>에만 보이고, <투약기록>은 잔여가 0이 될 때까지 이어진다. 예전 저장본은 비어 있다 */
  ym?: string
  /** 예전 저장본의 '매일 같은 개수' — 차감하지 않는다 */
  fixed?: boolean
  /** 손으로 적은 날짜(그날부터 다시 이 숫자에서 차감) */
  anchors?: Record<string, number>
}

/** 자동 차감 중지 기간 — 병원입원 등 */
export interface MedStop {
  id: string
  from: string
  to?: string
  reason: string
}

export interface MedPlanSheet {
  /** 처방과 줄 — 비어 있으면 예전 slots 를 읽어 만든다 */
  rows?: MedRxRow[]
  /** 자동 차감 중지 기간 */
  stops?: MedStop[]
  /** 필요 시 구간 이름 — 예) '필요 시 / 아침 식전' */
  prnLabel?: string
  /** 시간대별 전/후 투약시간 프리셋 — 비어 있으면 기본값(아침 08:00/09:00 …) */
  timePresets?: Partial<Record<MedGroupKey, { pre?: string; post?: string }>>
  /** 예전 저장본 호환 — 시간대별 기본 개수 */
  slots?: Record<string, { count: string; dept?: string; time?: string }>
  /** 상세 투약정보 메모(약품명·용량·개수) */
  memo: string
  /** 처방전 첨부(PDF·스캔) */
  rx?: NurseFile
  /** 자동 카운팅 중지(수동 입력 모드) */
  autoOff?: boolean
  /** 이 날부터 자동 카운팅 중지(YYYY-MM-DD) */
  autoStopFrom?: string
  /** 중지 사유(특이사항) */
  autoReason?: string
  updatedAt?: string
}

export interface MedMonthSheet {
  /** 'DD'(두 자리) → 시간대 키 → 그날만의 값 */
  days: Record<string, Record<string, MedSlotVal>>
  /** [비고] 의약품 폐기 정보 및 투약 시 특이사항 */
  note: string
}

/** 기록지 머리말의 수급자 상태(와상·질환·욕창 등) */
export interface CareStatus {
  conditions: string[]
  pressureSite: string
  antiTool: string
}

/** 3-1 수급자 건강관리 기록지 — 주 단위 */
export interface NurseWeek {
  /** date → 행 key → 값 */
  cells: Record<string, Record<string, string>>
  special: string
  author: string
  /** 욕창·체위변경 관리(3-2) — 주 단위 상태 */
  pressure?: {
    /** 욕창 발생 부위 */
    site: string
    /** 단계 — 없음/1~4단계/심부조직손상 */
    stage: string
    /** 사용 도구 */
    tool: string
    note: string
  }
}

export interface Vitals {
  time: string
  bp: string
  pulse: string
  temp: string
  breath: string
  sugar: string
  weight: string
}

export interface NurseDay {
  rid: string
  date: string
  vitals: Vitals[]
  health: string[]
  pain: string
  nurseMin: string
  careMin: string
  special: string
  detail: string
  author: string
  mealCount: string
}

export interface TubeRecord {
  id: string
  rid: string
  kind: '비위관' | '도뇨관'
  date: string
  insertedAt: string
  changeDue: string
  amount: string
  fluid: string
  character: string
  times: string
  training: string
  observation: string
  author: string
}

export interface TherapyEval {
  rid: string
  date: string
  disorder: string
  periodFrom: string
  periodTo: string
  strength: string
  basicMotion: string
  physical: string[]
  adl: string
  occupational: string[]
  author: string
  memo: string
  /** 처방 주기 — 주 N회 (4-1 일정 기본값) */
  freq?: string
  /** 1회 치료시간(분) — 4-1 기록 기본값 */
  minutes?: string
  /** 담당 치료사(직원 id) — 일정의 기본 담당 */
  therapist?: string
}

export interface TherapySched {
  id: string
  rid: string
  dowIdx: number
  time: string
  method: string
  staffId: string
}

export interface TherapyRecord {
  /** 2026-12-10 — 「미제공」은 없앴다(제공을 찍거나 빈칸으로 둔다) */
  present: '제공' | ''
  minutes: string
  content: string
  author: string
  /** 실시한 치료 구분 — 온열·전기·운동·작업 (4-2의 치료방법에서 자동으로 채운다) */
  kind?: string
  /** 특이사항 — 통증·거부·컨디션 등 */
  special?: string
  /** 담당 치료사(직원 id) — 일정 담당과 다르면 여기 남긴다 */
  staffId?: string
}

export interface Program {
  id: string
  name: string
  type: string
  minutes: number
  place: string
  lead: string
  prep: string
}

export interface ProgramSched {
  id: string
  dowIdx: number
  time: string
  programId: string
  group: string
  place: string
  lead: string
}

export interface ProgramLog {
  content: string
  participants: string[]
  special: string
  author: string
  done: boolean
}

export interface MenuCell {
  breakfast: string
  lunch: string
  dinner: string
  amSnack: string
  pmSnack: string
}

export interface FacilityLog {
  date: string
  work: string
  note: string
  author: string
}

/* ───────── 입소 계약서(장기요양급여 이용계약서) ───────── */

/** 1-1 입소 계약서 탭 — 수급자별 장기요양급여 이용계약서 */
export interface CareContract {
  rid: string
  /** 계약번호 (예: 2026-003) */
  no: string
  /** 계약일 */
  date: string
  /** 계약기간 */
  from: string
  to: string
  /** 급여종류 — 시설급여(노인요양시설) */
  serviceType: string
  /** 계약 당시 인정등급 */
  grade: string
  /** 일일 수가(원) */
  dailyFee: string
  /** 월 급여일수 */
  daysPerMonth: string
  /** 본인부담률(%) */
  copayRate: string
  /** ⑧ 비급여 계(월) — 아래 세부 항목의 합계를 자동으로 담는다 */
  extraFee: string
  /** 상급침실 구분 — 다인실 · 2인실 · 1인실 · 직접입력 */
  roomType?: string
  /** ⑤ 상급침실 이용에 따른 추가비용 */
  roomFee?: string
  /** 상급침실료 단위 — 일 단가면 월 급여일수를 곱한다 */
  roomUnit?: '월' | '일'
  /** ④ 식사재료비(식대) */
  mealFee?: string
  mealUnit?: '월' | '일'
  /** ⑦ 간식비 */
  snackFee?: string
  snackUnit?: '월' | '일'
  /** ⑥ 이·미용비 */
  beautyFee?: string
  /** ⑦ 기타 비급여 */
  otherExtraFee?: string
  /** 기타 비급여 항목명 — 예) 기저귀·위생소모품 */
  extraNote?: string
  /**
   * 수가 적용 기준 (2026-12-11).
   *  · 'table' — 7-2 요양급여 수가설정의 기관 표준 수가를 그대로 쓴다(기본).
   *    수급자의 생활실(1-1)과 등급만 바뀌면 청구액이 자동으로 따라온다.
   *  · 'custom' — 이 어르신만의 개별 단가(아래 dailyFee·roomFee·mealFee…)를 쓴다.
   *  · 값이 없으면 'table'로 본다(예전 저장본도 표준 수가로 계산).
   */
  feeMode?: 'table' | 'custom'
  /** 납부일 */
  payDay: string
  /** 납부방법 */
  payMethod: string
  /** 급여제공일정 — 주당 일수 */
  scheduleDays: string
  /** 급여제공일정 — 제공 시간대 */
  scheduleTimes: string
  /** 급여제공일정 — 특이사항(목욕일·프로그램 등) */
  scheduleNote: string
  /** 특약사항 */
  special: string
  /** 기관 대표자 */
  repName: string
  /** 담당자(직원) */
  staffId: string
  residentSigned: boolean
  guardianSigned: boolean
  note: string
}

/* ───────── 7-2 요양급여 수가설정 — 기관 표준 수가표 (2026-12-11) ─────────
 *  7-2에서 한 번 정해 두면 1-1 생활실·6번 본인부담금이 이 표를 따라 계산한다.
 *  · 기본 수가(등급별 1일) · 식대(조·중·석·간식) · 상급침실료(인실 유형별 1일 차액) · 기타 비용
 * ──────────────────────────────────────────────────────────── */

/** 상급침실료 — 인실 유형(다인실·2인실·1인실…)별 1일 차액 */
export interface RoomTypeRate {
  /** 인실 유형 이름 — 7-3 생활실의 `type`과 같은 이름으로 연결된다 */
  name: string
  /** 1일 상급침실 차액(원) — 다인실은 0 */
  daily: number
  /** 참고 — '3·4인실 공용' 등 */
  note?: string
}

/** 기타 비급여 항목 — 이·미용비(⑥) · 위생용품 등(⑦) */
export interface ExtraFeeItem {
  id: string
  name: string
  /** 명세서 항목 — 'beauty' ⑥ 이·미용비 / 'etc' ⑦ 기타 비급여 */
  group: 'beauty' | 'etc'
  /** 단가(원) */
  amount: number
  /** 단가 기준 — 일 단가면 월 급여일수를 곱한다 */
  unit: '월' | '일'
  /** 이 항목을 청구에 넣는가 — 끄면 0원으로 계산한다 */
  on: boolean
  note?: string
}

/** 식대 — 1일 단가. 조·중·석 합계가 ④ 식사재료비, 간식이 ⑦ 간식비가 된다 */
export interface MealRates {
  breakfast: number
  lunch: number
  dinner: number
  snack: number
}

/** 7-2 요양급여 수가설정 — 기관 표준 수가표 */
export interface FeeTable {
  /** 수가 기준 연도 — 2026(현행 고시) · 2027(의결값) */
  year?: number
  /** 기관 유형 — home 노인요양공동생활가정 · facility 노인요양시설 */
  kind?: 'home' | 'facility'
  /** 등급 → 1일 급여수가(원) */
  grades: Record<string, number>
  /** 월 급여일수 기본값 */
  daysPerMonth: number
  meal: MealRates
  roomTypes: RoomTypeRate[]
  extras: ExtraFeeItem[]
  /** 적용일 */
  from: string
  /** 마지막 저장 시각 */
  updatedAt?: string
}

/** 비급여 기타 실비 — 어르신·월별로 항목명 + 금액(약값 · 병원비 · 의류 구입비 등) */
export interface ExtraCostItem {
  id: string
  /** 항목명 — 예) 약값 · 병원비 · 의류 구입비 */
  name: string
  /** 금액(원) */
  amount: number
  /** 날짜·메모 */
  note?: string
}

/** 7-3 건물 및 생활실 설정 — 생활실 한 칸 */
export interface LivingRoom {
  id: string
  /** 생활실 이름 — '201호', '201호 1인실' 처럼 수급자 room과 같은 이름 */
  name: string
  /** 인실 구분 — 7-2 상급침실료 유형 이름과 연결 */
  type: string
  /** 정원 */
  beds: number
  /** 사용 / 미사용 */
  use: string
  memo?: string
}

/** 1-1 급여변경 사유서 — 계약 내용이 바뀐 사유와 보호자 동의 */
export interface ChangeRequest {
  id: string
  rid: string
  date: string
  /** 변경 구분 — 급여종류 / 수가 / 급여일정 / 등급 / 담당자 / 기타 */
  kind: string
  before: string
  after: string
  reason: string
  /** 보호자 통보일 */
  noticeDate: string
  agreed: boolean
  author: string
}

/* ───────── 운영위원회·보호자 회의록 (5-5) ───────── */

/** 기승전결 4단 구성 — 사용자 선호 텍스트 양식 */
export interface MeetingMinute {
  id: string
  /** 회의 구분 — 운영위원회 / 보호자 간담회 / 종사자 처우개선 / 노인학대 예방 */
  kind: string
  /** 차수 (예: 2026년 제4차) */
  round: string
  date: string
  time: string
  place: string
  attendees: string[]
  absent: string
  agenda: string
  /** 기(起) — 개최 배경·경과 */
  intro: string
  /** 승(承) — 보고사항 */
  report: string
  /** 전(轉) — 심의·논의 */
  review: string
  /** 결(結) — 의결·향후 계획 */
  decision: string
  nextDate: string
  chair: string
  author: string
}

/* ───────── 월간 점검표 (4-2 일일점검 · 7-1 정기점검 · 7-2 감염병) ───────── */

/** `${screen}|${YYYY-MM}` → 점검표 */
export interface CheckSheet {
  /** `${itemKey}|${day}` → ○ / △ / × */
  cells: Record<string, string>
  memo: string
  author: string
}

/* ───────── 투약 관리 (2-1-2) ───────── */

export interface MedOrder {
  id: string
  rid: string
  /** 약품명 */
  drug: string
  /** 1회 투약량 */
  dose: string
  /** 투약 경로 — 경구/주사/외용/흡입 */
  route: string
  /** 투약 시각 (08:00, 12:00 …) */
  times: string[]
  from: string
  to: string
  /** 처방 의료기관 */
  hospital: string
  note: string
  author: string
}

/* ───────── 입·퇴소 및 계약종료 (1-3) ───────── */

export interface AdmissionEvent {
  id: string
  rid: string
  /** 입소 / 퇴소 / 계약갱신 / 계약종료 */
  kind: '입소' | '퇴소' | '계약갱신' | '계약종료'
  /** 처리일 */
  date: string
  /** 계약(급여제공) 기간 */
  from: string
  to: string
  grade: string
  room: string
  /** 퇴소 사유 */
  reason: string
  /** 본인부담금 정산 — 미납·환불 금액(원) */
  settle: string
  /** 정산 상태 — 완납/일부/미납/환불 완료 */
  settleState: string
  /** 반환·회수 확인 물품·서류 */
  returned: string[]
  /** 보호자 통보일 */
  noticeDate: string
  /** 제공문서·사물함·개인물품 인계 확인 */
  handover: string
  note: string
  author: string
}

/* ───────── 고충처리·노인인권·학대예방 (7-3) ───────── */

export interface RightsCase {
  id: string
  /** 대상 어르신 (기관 전체 사안이면 빈 값) */
  rid?: string
  /** 고충 / 인권침해 / 학대의심 / 인권교육 / 예방점검 */
  kind: string
  date: string
  /** 접수·신고자 — 보호자·직원 표시 이름 또는 본인 */
  reporter: string
  /** 접수 경로 — 방문/전화/보호자앱/의견함/직원 보고/자체 점검 */
  channel: string
  /** 사안 내용 */
  content: string
  /** 확인·조사 내용 */
  investigation: string
  /** 조치 내용 */
  action: string
  /** 처리 상태 */
  state: '접수' | '조사 중' | '조치 완료' | '종결'
  /** 외부 보고 — 없음/지자체/공단/경찰/의료기관 */
  reportTo: string
  /** 보호자·본인 통보일 */
  noticeDate: string
  /** 비공개(민감정보) */
  secret: boolean
  author: string
}

/* ───────── 재해재난 일지·비상연락망 (7-4) ───────── */

export interface DisasterDrill {
  id: string
  date: string
  /** 화재 / 지진 / 태풍·호우 / 폭설·한파 / 정전 / 단수 / 가스누출 / 감염병 / 기타 */
  kind: string
  /** 훈련 / 발생 / 점검 */
  type: '훈련' | '발생' | '점검'
  /** 상황·점검 내용 */
  content: string
  /** 대응·조치 */
  action: string
  /** 보고·연락 — 119, 지자체, 공단 등 */
  report: string
  /** 참여·대상 직원 */
  participants: string[]
  /** 소요 시간(분) */
  minutes: string
  author: string
}

export interface EmergencyContact {
  id: string
  /** 내부 / 외부 */
  kind: '내부' | '외부'
  /** 역할 또는 기관명 */
  role: string
  /** 담당자(직1~직7) 또는 기관 */
  name: string
  phone: string
  /** 대체 연락처 */
  alt: string
  /** 비고 */
  note: string
}

/* ───────── 연간 일정계획 (5-3) ───────── */

export interface AnnualPlan {
  /** 월(1~12) → 이달의 중점 계획 */
  months: Record<string, string>
  /** 연간 운영 목표 */
  goal: string
  author: string
  /** 평가 점검 일정 — 5-3에 탑재한 구글 캘린더 일정(월간·분기·반기·연간 점검·교육·안전점검) */
  events?: PlanEvent[]
}

/** 연간 일정계획에 담는 일정 1건 */
export interface PlanEvent {
  id: string
  /** YYYY-MM-DD */
  date: string
  /** 시작~종료 시각 'HH:mm' (없으면 종일) */
  start?: string
  end?: string
  /** 구분 — 월간·분기·반기·연간 점검 / 교육 / 안전점검 등 */
  kind: string
  title: string
  /** 본문(지표별 확인 내용) */
  detail?: string
}

/* ───────── 기관 정보·직인·도장 (7-1) ───────── */

export interface OrgInfo {
  /** 기관명 */
  name: string
  /** 장기요양기관번호(가상) */
  orgNo: string
  /** 사업자등록번호(가상) */
  bizNo: string
  /** 대표자 */
  ceo: string
  /** 시설장 */
  director: string
  address: string
  phone: string
  fax: string
  homepage: string
  openDate: string
  /** 신고 인원·정원 */
  capacity: string
  memo: string
}

/** 이미지로 등록한 직인·도장 (dataURL) */
export interface SealImage {
  /** PNG/SVG dataURL */
  dataUrl: string
  /** 표시 이름 — 예: 아름다운요양원 직인 */
  name: string
  /** 등록·교체 일시 */
  updatedAt: string
  /** 등록 경로 — 업로드 / 샘플 / 글자로 자동 생성 */
  source: 'upload' | 'sample' | 'generated'
}

export interface Seals {
  /** 기관 직인 */
  org?: SealImage
  /** 대표자 도장 */
  rep?: SealImage
  /** 시설장 도장 */
  director?: SealImage
}

export interface EduLog {
  id: string
  kind: string
  date: string
  instructor: string
  method: string
  attendees: string[]
  content: string
  author: string
  signed: number
}

/** 평가 준비 — 지표별 현장 확인 자가 점검 */
export interface EvalCheck {
  /** 점검한 날 */
  date: string
  verdict: '잘 됨' | '고칠 것 있음'
  memo: string
  author: string
  savedAt: string
}

/** 평가 준비 — 보관함에 올린 증빙 파일(시제품은 파일명만 기록) */
export interface EvalFile {
  name: string
  date: string
  /** 파일 크기(바이트) — 파일을 고를 때 함께 남긴다 */
  size?: number
  /** 파일 형식(MIME) — 한글·엑셀·PDF·사진 무엇이든 */
  type?: string
  /** IndexedDB(`careon_files`) 참조 `idb:<key>` — 예전 저장본에는 없다 */
  ref?: string
  /** 첨부 칸 — 계획 공문 / 결과 공문 / 본 문서(보고서) / 증빙 사진. 예전 첨부는 비어 있다(보고서로 본다) */
  slot?: 'plan' | 'result' | 'report' | 'photo'
  /** 사진 첨부가 붙은 칸(서식 필드 key) — 없으면 그 서식의 증빙 사진 묶음 */
  field?: string
  /** 어느 서식(공단서식 번호)의 사진인지 — 같은 지표에 서식이 여럿일 때 구분한다 */
  formNo?: number
}

/** 평가 준비 — 출력 기록 */
export interface EvalPrint {
  id: string
  at: string
  kind: '확인표만' | '증빙 묶음'
  by: string
}

/** 평가 준비 — 지표 하위 점검(①②③) 하나의 확인 상태 */
export interface EvalSubCheck {
  mark: '확인' | '해당 없음'
  at: string
  by: string
}

/** 운영위원 — 한 사람마다 서명을 한 번 등록해 두고 회의록(공단서식 8)마다 다시 쓴다 */
export interface CommitteeMember {
  id: string
  name: string
  /** 시설장 · 종사자 대표 · 보호자 대표 · 외부위원 등 */
  role: string
  /** 내부 직원이면 직원 id — 등록된 전자서명(signatures['staff:id'])을 그대로 쓴다 */
  staffId?: string
  phone?: string
  /** 소속·비고 — 예: '○○주민센터 사회복지팀', '어10 김상우 보호자' */
  note?: string
  /** 위촉일(YYYY-MM-DD) */
  since?: string
  /** 손서명 패드로 등록한 서명 (내부 직원 서명보다 우선) */
  sig?: {
    dataUrl: string
    at: string
    device?: string
    /** 시연용 기본 서명(가상 위원) — 실제 본인 서명으로 다시 등록해야 한다 */
    demo?: boolean
  }
  at: string
}

/** 평가 준비 — 킥(감점 방지) 사람 확인 기록 */
export interface EvalKickMark {
  /** 확인 = 이 함정은 밟지 않았다 · 위험 = 아직 보강이 필요하다 */
  state: '확인' | '위험'
  at: string
  by: string
  memo?: string
}

/** 평가 준비 — 서류함에 쓴 서류 (양식지 작성 결과) */
export interface EvalFormDoc {
  id: string
  formNo: number
  itemNo: number
  title: string
  status: '임시저장' | '승인요청' | '승인'
  period: string
  rid?: string
  values: Record<string, string>
  author: string
  at: string
  /** 같은 서식의 이전 판 — 고칠 때마다 한 줄씩 쌓인다 */
  rev?: number
}

/** 평가 준비 — 공단서식 발급 기록 */
export interface EvalIssue {
  id: string
  formNo: number
  title: string
  itemNo: number
  period: string
  rid?: string
  by: string
  at: string
}

/**
 * 5-2 근무일정표 기호
 *  · ○ 주간(8h) · ● 야간(16h) · ◉ 24시간 근무·당직(24h) · ◐ 전일야간(8h)
 *  · △ 반차(4h) · Ⅹ 휴가 · ― 휴무
 */
export type ShiftSymbol = '○' | '●' | '◉' | '◐' | '△' | 'Ⅹ' | '―'

/* ───────── 1-6 가정통신문 ───────── */

/** 통신문 수신 확인 — 어르신 1명(보호자) 단위 */
export interface LetterReceipt {
  rid: string
  /** 보호자에게 전달됨(발송) */
  delivered: boolean
  /** 보호자가 받았다고 확인한 시각 — 빈 값이면 미확인 */
  confirmedAt: string
  /** 전달 방법·메모 */
  memo: string
}

export interface Newsletter {
  id: string
  /** 발송월 `YYYY-MM` */
  month: string
  title: string
  body: string
  /** 전체 발송 / 개별 발송 */
  scope: '전체' | '개별'
  /** 개별 발송일 때 대상 어르신 */
  rids: string[]
  channel: '가정통신문 인쇄' | '문자' | '카카오톡' | '보호자 앱'
  /** 발송 일시 — 빈 값이면 미발송 */
  sentAt: string
  receipts: LetterReceipt[]
  /** 어르신별 맞춤 기록 — 공통 문안에 이어 붙여 1인 1장으로 만든다 (rid → 코멘트) */
  personal?: Record<string, string>
  author: string
}

/* ───────── 5-4 출퇴근·근무관리 ───────── */

export type AttState = '정상' | '지각' | '조퇴' | '결근' | '휴무'

/** `${year}|${rid}` — 1-7 수급자 연간 현황(건강검진·예방접종·인권교육) */
export interface AnnualHealth {
  /** 건강검진 실시일 */
  checkupDate: string
  /** 검진 기관 */
  checkupPlace: string
  /** 정상 / 유소견 / 미실시 */
  checkupResult: string
  /** 인플루엔자 접종일 */
  fluDate: string
  /** 폐렴구균 접종일 */
  pneumoDate: string
  /** 코로나19 접종일 */
  covidDate: string
  /** 접종 여부 — '접종' / '미접종'. 비어 있으면 접종일 유무로 판단한다(3-7-1 예방접종 관리) */
  fluState?: string
  covidState?: string
  /** 기타 예방접종 — 이름(예: 폐렴구균·대상포진)·상태·접종일 */
  etcName?: string
  etcState?: string
  etcDate?: string
  /** 접종 증빙 메모(영수증·접종확인서 등) */
  vaccineNote?: string
  /** 노인인권 교육일 */
  rightsDate: string
  /** 교육 방법 — 집합/사이버/개별 */
  rightsMethod: string
  memo: string
}

/** `${staffId}|${YYYY-MM-DD}` */
export interface AttendanceDay {
  /** 출근 시각 HH:MM */
  in: string
  /** 퇴근 시각 HH:MM */
  out: string
  state: AttState
  /** 야간근무 여부(22:00~06:00 포함) */
  night: boolean
  memo: string
}

/* ───────── 11 직원 급여관리 ───────── */

/** 직원 1명의 급여계약 (11-3) */
export interface PayContract {
  staffId: string
  /** 급여형태 — 월급·시급·일급 */
  kind: '월급' | '시급' | '일급'
  /** 월급액 / 시급 / 일급 */
  wage: number
  /** 직책수당(월) */
  duty: number
  /** 식대(월, 비과세 20만 한도) */
  meal: number
  /** 기타 고정수당(월) */
  other: number
  /** 급여 지급일 (예: '25') */
  payDay: string
  /** 적용 시작일 */
  start: string
  /** 포괄임금 — 월급액에 야간·연장 가산이 포함되어 따로 더하지 않는다 */
  inclusive?: boolean
  memo: string
}

/** 한 달치 지급 조정 — 계산값을 덮지 않고 더한다 */
export interface PayAdjust {
  /** 지급 조정액(+/-) */
  pay?: number
  /** 공제 조정액(+/-) */
  deduct?: number
  memo?: string
  /** 지급 완료 */
  paid?: boolean
  paidAt?: string
}

/** 퇴직적립금 (8-3) */
export interface RetireFund {
  /** 이전 누적 적립액 */
  opening: number
  /** 중간정산·지급액 */
  paid: number
  memo: string
}

export interface Payroll {
  /** staffId → 급여계약 */
  contracts: Record<string, PayContract>
  /** 수당·공제 요율 — 8-1에서 고친다 */
  rates: Record<string, number>
  /** `${staffId}|${YYYY-MM}` → 지급 조정 */
  adjusts: Record<string, PayAdjust>
  /** staffId → 퇴직적립금 */
  retire: Record<string, RetireFund>
}

/* ───────── 7 본인부담금 — 월별 청구·수납 원장 ───────── */

/**
 * 수급자 1명의 한 달 본인부담금 청구·수납 1건.
 * `6-2` 청구·`6-3` 입금·`6-4` 미납·`6-6` 수납·환불대장이 모두 이 한 장을 본다.
 * 금액은 저장 시점의 계약(입소 계약서)으로 계산해 넣고, 이후 계약이 바뀌어도
 * 그 달의 청구액은 그대로 남긴다(회계 증빙).
 */
export interface BillRow {
  rid: string
  /** 귀속월 `YYYY-MM` */
  month: string
  /** 이달 청구액 — 본인부담금 + 비급여(상급침실 등) */
  amount: number
  /** 수납 누계 */
  paid: number
  state: '청구 전' | '청구 완료' | '일부 납부' | '수납 완료' | '면제'
  /** 청구서 발행일 */
  billedAt?: string
  /** 마지막 수납일 */
  paidAt?: string
  /** 수납 방법 — 자동이체·카드·현금·계좌이체 */
  method?: string
  /** 독촉 단계 — 1차 안내 / 2차 안내 / 내용증명 / 방문 */
  dunning?: string
  memo?: string
  /** 청구 당시 계약 근거 — 일일수가 × 일수 × 부담률 + 비급여 */
  basis?: string
}

/** 7-4 CMS(자동이체) 신청 1건 — 수급자별 계좌 */
export interface CmsAccount {
  rid: string
  bank: string
  account: string
  holder: string
  /** 신청일 */
  start: string
  state: '신청' | '이체 중' | '해지'
  memo: string
}

/* ───────── 1-7 입소 전 건강검진·인권보호지침 ───────── */

/** 수급자 1명의 입소 전 건강검진과 입소 시 인권보호지침 교부 확인 */
export interface PreAdmission {
  rid: string
  /** 입소 전 건강검진일 */
  examDate: string
  /** 검진기관 */
  examOrg: string
  /** 결핵검진일 */
  tbDate: string
  /** 결핵검진 결과 — 정상/유소견/미실시 */
  tbResult: string
  /** 종합 결과 — 정상/유소견/미실시 */
  result: string
  /** 인권보호지침 교부일 */
  rightsDate: string
  /** 교부자(직원 id) */
  rightsBy: string
  /** 수급자·보호자 확인(서명) 여부 */
  rightsSigned: boolean
  /** 확인자(보호자) */
  guardianName: string
  memo: string
}

/* ───────── 운영사(본사) 슈퍼어드민 ───────── */

export type MemberStatus = '활성' | '승인대기' | '이용정지' | '해지'
export type MemberPlan = '스탠다드' | '베이직' | '체험'
/**
 * 기관 유형 — 시설급여(공동생활가정·노인요양시설)와 재가급여(주야간보호·방문요양·방문목욕·방문간호).
 * 병설 기관은 여러 유형을 함께 가진다(예: 노인요양시설 + 주야간보호).
 * 유형에 따라 적용되는 평가지표 세트가 다르다.
 */
export type FacilityType =
  | '노인요양공동생활가정'
  | '노인요양시설'
  | '주야간보호'
  | '방문요양'
  | '방문목욕'
  | '방문간호'

/**
 * 운영 사업체(기관기호) 1개 — 한 회원사가 여러 기관기호를 가질 수 있다.
 * 예: 노인요양공동생활가정 기호 + 주야간보호 기호를 함께 운영.
 * 상단 전환 버튼으로 이 기관기호를 바꾸면 수급자·기록·평가지표가 그 사업체 기준으로 바뀐다.
 */
export interface OrgUnit {
  id: string
  /** 기관명 — 예: 아름다운요양원 / 아름다운주간보호 */
  name: string
  /** 기관 유형 — 평가지표 세트를 정한다 */
  type: FacilityType
  /** 장기요양기관기호 11자리 */
  code: string
  /** 회원사의 주(대표) 사업체 */
  main?: boolean
  /** 화면에 함께 보여 줄 메모(예: 시제품 예시) */
  note?: string
  address?: string
}

/** 플랫폼에 가입한 요양원(회원사) 1곳 */
export interface MemberOrg {
  id: string
  /** 회원 번호 — 케어온 가입 순번(1 = 제1호 회원사) */
  memberNo: number
  /** 기관명 */
  name: string
  /** 기관 유형 — 병설이면 여러 개. 다음 단계에서 평가지표 세트를 이 값으로 전환한다 */
  facilityTypes: FacilityType[]
  /** 운영 사업체(기관기호) 목록 — 가입 신청에서 사업체별로 등록한다 */
  orgs?: OrgUnit[]
  /** 가입 신청 때 정한 관리자 로그인 아이디(비밀번호는 해시로만 보관) */
  adminId?: string
  adminPwHash?: string
  /** 적용 평가 세트 — 유형에서 계산해 표시한다 */
  evalSet?: string
  bizNo: string
  ceo: string
  /** 실무 담당자 */
  contact: string
  phone: string
  email: string
  address: string
  plan: MemberPlan
  status: MemberStatus
  /** 지금 화면의 기관(아름다운요양원)인가 — 원격 지원의 실제 데이터 */
  primary?: boolean
  /** 가입 신청일 */
  appliedAt: string
  /** 승인일 */
  joinedAt?: string
  /** 무료체험 종료일 */
  trialEndsAt?: string
  /** 표시용 규모 — primary는 실제 데이터로 덮어쓴다 */
  residents: number
  staffCount: number
  lastAccess: string
  /** 평가 서류 달성률 — primary는 실시간 계산 */
  evalPct: number
  /** 본사 원격 지원 동의 — 회원사가 정한다 */
  remoteConsent: '허용' | '요청 시 허용' | '중지'
  memo: string
  /** 본사 운영 모니터링 — 데이터 격리·백업·저장용량·접속 (HQ-2 상세) */
  ops?: MemberOps
}

/** 회원사별 데이터 격리·저장용량·접속 상태 — 본사(HQ)만 본다 */
export interface MemberOps {
  /** 테넌트 분리 방식 — 회원사끼리 자료가 섞이지 않는 구조 */
  isolation: '전용 스키마' | '공용 스키마(행 분리)' | '준비 중'
  /** 격리·이전을 마친 날 */
  isolatedAt?: string
  /** 최근 백업 상태 */
  backup: '정상' | '지연' | '실패'
  backupAt: string
  /** 첨부파일 저장용량(MB) — 사진·스캔·PDF */
  storageUsedMb: number
  storageLimitMb: number
  /** 최근 7일 활성 직원 수 */
  activeStaff7d: number
  /** 오늘 기록 건수(요양·간호·프로그램) */
  recordsToday: number
  /** API·트래픽 상태 */
  traffic: '정상' | '주의' | '지연'
  /** 이번 달 트래픽 사용률(%) */
  trafficPct: number
  /** 평균 응답(ms) */
  apiLatencyMs: number
}

/** 본사 정산 — 회원사별 월 구독 청구·수납·세금계산서 1건 */
export interface HqBilling {
  id: string
  memberId: string
  /** 청구 월 YYYY-MM */
  month: string
  plan: MemberPlan
  /** 월 구독료(원, VAT 별도) — 청구 실행 시점의 요금제 기준 */
  fee: number
  method: '카드 자동결제' | '계좌이체'
  state: '결제 완료' | '결제 예정' | '연체'
  paidAt?: string
  invoice: '발행 완료' | '발행 대기' | '해당 없음'
  invoiceNo?: string
  issuedAt?: string
  memo?: string
}

/** 회원사가 요청했거나 본사가 신청한 원격 지원 1건 */
export interface RemoteRequest {
  id: string
  memberId: string
  at: string
  /** 요청한 쪽 — '본사' | '회원사' */
  by: '본사' | '회원사'
  reason: string
  status: '대기' | '승인' | '거절'
  decidedAt?: string
  memo?: string
  /** 승인된 요청을 실제 접속에 쓴 시각 — 한 번 승인은 한 번 접속에만 쓴다 */
  usedAt?: string
}

export type HqAuditAction =
  | '원격 접속'
  | '원격 수정'
  | '원격 종료'
  | '원격 요청'
  | '회원 승인'
  | '이용 정지'
  | '이용 해제'
  | '요금제 변경'
  | '공지 배포'
  | '문의 답변'
  | '가입 신청'
  | '서비스 제어'
  | '정산 · 청구'
  | '세금계산서'
  | '일괄 조치'

/** 본사 어드민 감사로그 1건 */
export interface HqAudit {
  id: string
  at: string
  actor: string
  memberId?: string
  memberName?: string
  action: HqAuditAction
  detail: string
  /** 원격 수정일 때 그 화면 */
  screen?: string
}

/** 본사가 회원사 전체에 배포하는 공지·평가 서류 개정판·공단 서식 */
export interface HqRelease {
  id: string
  kind: '공지' | '매뉴얼' | '서식'
  title: string
  /** 매뉴얼·서식 판 번호 (예: 2026-12 개정) */
  version: string
  body: string
  /** 배포 대상 회원사 id — 빈 배열이면 전체 */
  targets: string[]
  status: '작성 중' | '배포됨'
  createdAt: string
  distributedAt?: string
  author: string
}

/** 회원사 문의(CS 티켓)의 답변 1건 */
export interface CsReply {
  at: string
  by: string
  text: string
  /** 답변과 함께 원격 지원을 했는지 */
  remote?: boolean
}

/** 회원사가 남긴 문의 1건 */
export interface CsTicket {
  id: string
  memberId: string
  writerName: string
  title: string
  body: string
  /** 관련 화면 번호 (예: 2-1) */
  screen: string
  urgency: '보통' | '급함'
  status: '접수' | '처리 중' | '답변 완료'
  createdAt: string
  replies: CsReply[]
  assignee?: string
}

/* ───────── 본사 서비스 제어 (전 회원사 일괄 On/Off) ───────── */

/** 메뉴 대분류·기능 1개의 스위치 — 어느 요금제 회원사에 적용할지 함께 둔다 */
export interface ServiceSwitch {
  /** 켜기(true) / 끄기(false) */
  on: boolean
  /** 이 스위치를 적용할 요금제 — 빈 배열이면 전체 요금제 */
  plans: MemberPlan[]
}

/** 본사가 전 회원사 화면을 일괄 제어하는 값 */
export interface ServiceControl {
  /** 좌측 메뉴 대분류('1'~'12') 스위치 */
  groups: Record<string, ServiceSwitch>
  /** 메뉴 단위 기능 스위치 — 'evalPrep'(평가 서류) · 'sign'(전자서명) */
  features: Record<string, ServiceSwitch>
  /** 회원사 첫 화면 위 공지 띠 */
  banner: { on: boolean; text: string }
}

/** 본사 슈퍼어드민 상태 */
export interface HqState {
  /** 본사 운영자 로그인 — null이면 로그아웃 */
  session: { at: string; name: string } | null
  /** 원격 지원 중인 회원사 — null이면 본사 화면 */
  remote: { memberId: string; startedAt: string; prevSession?: { userId: string; at?: string; phone?: string } } | null
  /** 본사 화면으로 돌아왔을 때 복원할 요양원 로그인 */
  prevSession?: { userId: string; at?: string; phone?: string }
  members: MemberOrg[]
  requests: RemoteRequest[]
  releases: HqRelease[]
  tickets: CsTicket[]
  audit: HqAudit[]
  /** 전 회원사 서비스 제어 — 본사가 켜고 끄면 회원사 화면에 즉시 반영된다 */
  service: ServiceControl
  /** 정산·세금계산서 — 회원사·월별 청구 1건씩 (HQ-7) */
  billing: HqBilling[]
  /** 1,000개 회원사 규모 시뮬레이션 — 가상 회원사는 저장하지 않고 화면에서만 합친다 */
  bench?: HqBench
}

/**
 * 본사 1,000개 회원사 시뮬레이션 상태.
 *  · 가상 회원사 1,000곳은 저장본에 넣지 않고(index 기반으로 매번 같은 값 생성) 화면에서만 합친다.
 *  · 시뮬레이션에서 바꾼 상태·청구 처리만 이 작은 기록으로 남겨 목록에 반영한다.
 */
export interface HqBench {
  /** 켜면 회원사 목록·정산·대시보드에 가상 1,000곳이 함께 보인다 */
  on: boolean
  /** 가상 회원사 상태 변경 — 회원사 id → 상태 */
  status: Record<string, MemberStatus>
  /** 월별 청구·수납·세금계산서 처리 — 'YYYY-MM' → 회원사 id → 처리 시각 */
  billing: Record<string, Record<string, { c?: string; p?: string; i?: string }>>
}

/**
 * 기관기호별로 분리하는 기록 묶음 — 사업체를 바꾸면 이 묶음이 통째로 바뀐다.
 * 직원·계정·권한·기관정보(hq)는 회원사 공통으로 두고, 수급자·기록·평가증빙만 나눈다.
 */
export type OrgSnapshot = Pick<
  AppState,
  | 'residents'
  | 'assessments'
  | 'counsel'
  | 'plans'
  | 'results'
  | 'care'
  | 'careStatus'
  | 'careWriters'
  | 'careDiet'
  | 'careOral'
  | 'careExcretion'
  | 'carePosition'
  | 'positionGuides'
  | 'careNight'
  | 'kitchenDaily'
  | 'medPlans'
  | 'medMonths'
  | 'nurse'
  | 'nurseWeek'
  | 'tubes'
  | 'therapyEvals'
  | 'therapyScheds'
  | 'therapyRecords'
  | 'programs'
  | 'programScheds'
  | 'programLogs'
  | 'menus'
  | 'dietNotes'
  | 'facility'
  | 'letters'
  | 'annuals'
  | 'contracts'
  | 'changeReqs'
  | 'minutes'
  | 'admissions'
  | 'rightsCases'
  | 'disasters'
  | 'emergencyContacts'
  | 'checklists'
  | 'meds'
  | 'medChecks'
  | 'evalChecks'
  | 'evalFiles'
  | 'evalPrints'
  | 'evalTarget'
  | 'billing'
  | 'cms'
  | 'preadm'
  | 'records'
  | 'nurseFiles'
  | 'attachLists'
>;

/** 기관기호별 기록 묶음의 필드 이름 — 저장·복원할 때 그대로 쓴다 */
export const ORG_KEYS = [
  'residents', 'assessments', 'counsel', 'plans', 'results', 'care', 'careStatus', 'careWriters',
  'careDiet', 'careOral', 'careExcretion', 'carePosition', 'positionGuides', 'careNight', 'kitchenDaily', 'medPlans', 'medMonths',
  'nurse', 'nurseWeek', 'tubes', 'therapyEvals', 'therapyScheds', 'therapyRecords',
  'programs', 'programScheds', 'programLogs', 'menus', 'dietNotes', 'facility', 'letters', 'annuals',
  'contracts', 'changeReqs', 'minutes', 'admissions', 'rightsCases', 'disasters', 'emergencyContacts',
  'checklists', 'meds', 'medChecks', 'evalChecks', 'evalFiles', 'evalPrints', 'evalTarget',
  'billing', 'cms', 'preadm', 'records', 'nurseFiles', 'attachLists',
] as const satisfies readonly (keyof AppState)[];

/* ───────── 하루 마감 · 빠진 기록 요청 (2-8) ─────────
 * 하루 마감 = 현장에서 입력한 그날 기록을 쭉 확인한 뒤 닫는 일(관리자·사회복지사).
 *  · 어르신 × 날짜로 한 건씩 남긴다(`${rid}|${date}`).
 *  · 빈칸이 있으면 담당 직원에게 「빠진 기록 요청」을 보내거나, 사유를 남기고 마감한다.
 * ──────────────────────────────────────────────────────────── */
export interface ClosingEntry {
  rid: string
  date: string
  state: '마감'
  /** 마감한 직원 */
  by: string
  /** 마감 시각(nowStamp) */
  at: string
  /** 빈칸을 남기고 마감한 사유(외박·입원 등) */
  reason?: string
  /** 대리 입력한 기록이 섞여 있는 마감 */
  substitute?: boolean
}

/** 빠진 기록 요청 — 받은 직원의 화면 위 띠에 뜨고, 누르면 그 어르신 기록으로 간다 */
export interface MissingRequest {
  id: string
  rid: string
  date: string
  /** 빠진 기록 이름들(예: '요양급여제공 기록') */
  items: string[]
  /** 이동할 화면 키 */
  screen: string
  /** 받는 직원 */
  toId: string
  /** 보낸 직원 */
  fromId: string
  memo?: string
  at: string
  state: '요청' | '완료' | '취소'
  doneAt?: string
  doneBy?: string
}

/* ───────── 전자결재 — 작성 → 검토 → 승인 / 반려 ───────── */
export type ApprovalState = '작성' | '검토요청' | '검토완료' | '승인' | '반려'

export interface ApprovalStep {
  at: string
  by: string
  action: string
  note?: string
}

export interface ApprovalDoc {
  id: string
  /** 문서 번호 — 결재함 목록에 그대로 보인다 */
  no: string
  title: string
  /** 서류 종류 — 급여제공계획서 · 상담일지 … */
  kind: string
  rid?: string
  author: string
  at: string
  state: ApprovalState
  summary: string
  reviewer?: string
  approver?: string
  rejectReason?: string
  /** 관리자가 한 명뿐이라 자기가 승인한 경우 */
  selfApproved?: boolean
  /** 이 기안이 어느 화면의 계획·결과 문서인지 — 7-5에서 [원문 열기]로 돌아간다 */
  screen?: string
  /** 3단 내부결재의 몇 번째 장인지 — plan(계획 기안문) · report(실행 결과) · result(결과 보고 기안문) */
  tier?: 'plan' | 'report' | 'result'
  /** 원문 문서번호(예: 7-1-2026-01) */
  docNo?: string
  /** 문서 키 — 같은 문서의 계획·결과를 이어 보기 위한 값 */
  docKey?: string
  history: ApprovalStep[]
}

/** 8-2 결재선 — 검토 직책(비우면 검토 단계 없음)과 승인 직책 */
export interface ApprovalLine {
  reviewRoles: string[]
  approveRoles: string[]
}

/* ───────── 기록 수정·취소 사유 이력 ───────── */
export interface EditLogEntry {
  id: string
  at: string
  by: string
  /** 무엇을 — 예: '2-1 요양급여제공기록 · 박종수 · 2026-12-03 저녁 식사' */
  target: string
  rid?: string
  date?: string
  action: '수정' | '취소' | '마감해제' | '대리입력' | '반려'
  reason: string
  before?: string
  after?: string
}

/* ───────── 공용 태블릿(PIN 전환) ───────── */
export interface TabletState {
  /** 공용 태블릿 모드가 켜져 있는가 */
  on: boolean
  /** 지금 기록 중인 직원 — 없으면 잠긴 화면 */
  staffId?: string
  /** 마지막으로 연 시각(ISO) */
  unlockedAt?: string
}

export interface AppState {
  v: number
  residents: Resident[]
  staff: Staff[]
  /** rid -> 회차 배열 (최신 먼저) */
  assessments: Record<string, Assessment[]>
  counsel: Counsel[]
  plans: Record<string, CarePlan>
  results: Record<string, CareResult>
  /** `${rid}|${date}` */
  /** 1-1-2 ① 공단 인정서 파일(PDF·스캔)·급여종류·표준이용계획 핵심 내용 — rid 별 1건 */
  certDocs?: Record<
    string,
    {
      name?: string
      type?: string
      size?: number
      dataUrl?: string
      at?: string
      serviceType?: string
      summary?: string
    }
  >
  /** 1-1-2 ② 표준장기요양이용계획서 파일 — 인정서와 따로 붙인다(rid 별 1건) */
  planDocs?: Record<string, NurseFile>
  /** 3-2·3-3 첨부 서류(PDF·스캔) — `${rid}|${key}` (예전 한 건짜리 저장값) */
  nurseFiles?: Record<string, NurseFile>
  /** 사진·파일 여러 장 첨부 — 키별 목록(앱 공통). 있으면 nurseFiles의 한 건보다 우선한다 */
  attachLists?: Record<string, NurseFile[]>
  care: Record<string, CareDay>
  /** rid -> 기록지 머리말 수급자 상태 */
  careStatus: Record<string, CareStatus>
  /** 영역별 주간 작성자 — `${rid}|${area}` */
  careWriters: Record<string, string>
  /** 2-2 식이형태 및 섭취량 — `${rid}|${date}` → CareSheet */
  careDiet?: Record<string, CareSheet>
  /** 2-3 구강관리 — `${rid}|${date}` → CareSheet */
  careOral?: Record<string, CareSheet>
  /** 2-4 배설관찰기록 — `${rid}|${date}` → CareSheet (시간대별 '분|소변|대변|교환') */
  careExcretion?: Record<string, CareSheet>
  /** 2-6 월별 체위변경기록 — `${rid}|${date}` → CareSheet
   *  (`h08`→①~⑥ 실시 자세, `w08`→작성자 직원 id, `g08`→그날 지침값, `x08`→예외 사유) */
  carePosition?: Record<string, CareSheet>
  /** 2-6 수급자별 체위변경 지침 — rid → 24시간 시간대별 기본 자세 */
  positionGuides?: Record<string, PositionGuide>
  /** 2-7 야간 순찰 기록 — `YYYY-MM-DD` → CareNightDay (기관 공통) */
  careNight?: Record<string, CareNightDay>
  /** 4-1 조리실 일일 위생점검 — 주 시작일(월) → CareSheet (`항목키|요일`→○△×, action) */
  kitchenDaily?: Record<string, CareSheet>
  /** 3-2 투약기록 — 수급자별 상세 투약정보(기본 개수·시간) */
  medPlans?: Record<string, MedPlanSheet>
  /** 3-2 투약기록 — `${rid}|${YYYY-MM}` → 월별 투약기록 */
  medMonths?: Record<string, MedMonthSheet>
  nurse: Record<string, NurseDay>
  /** `${rid}|${weekStart}` — 수급자 건강관리 기록지 */
  nurseWeek: Record<string, NurseWeek>
  /** 메뉴 키 → 기록 행 (케어포 메뉴 공통 기록 엔진) */
  records: Record<string, MenuRecord[]>
  tubes: TubeRecord[]
  therapyEvals: Record<string, TherapyEval>
  therapyScheds: TherapySched[]
  /** `${schedId}|${date}` */
  therapyRecords: Record<string, TherapyRecord>
  programs: Program[]
  programScheds: ProgramSched[]
  /** `${schedId}|${date}` */
  programLogs: Record<string, ProgramLog>
  /** `YYYY-MM-DD` (주 시작일) -> 7일 식단 */
  menus: Record<string, { date: string; cell: MenuCell }[]>
  /** 주 시작일 -> 기능별 식이·원산지 메모 */
  dietNotes: Record<string, Record<string, string>>
  facility: Record<string, FacilityLog>
  /** staffId -> { 'YYYY-MM-DD': symbol } */
  shifts: Record<string, Record<string, ShiftSymbol>>
  /** staffId -> { 'YYYY-MM-DD': 근무시간 id } — 5-1에 등록한 여러 근무시간 중 그 날 고른 것(없으면 기호의 기본값) */
  shiftTimes?: Record<string, Record<string, string>>
  /** 1-6 가정통신문 발송 이력 */
  letters: Newsletter[]
  /** 5-4 출퇴근 — `${staffId}|${YYYY-MM-DD}` */
  attendance: Record<string, AttendanceDay>
  /** 1-7 연간 현황 — `${year}|${rid}` */
  annuals: Record<string, AnnualHealth>
  educations: EduLog[]
  /** 수급자별 입소 계약서(장기요양급여 이용계약서) */
  contracts: Record<string, CareContract>
  /** 급여변경 사유서 */
  changeReqs: ChangeRequest[]
  /** 운영위원회·보호자 회의록(5-5) */
  minutes: MeetingMinute[]
  /** 입·퇴소·계약갱신·계약종료 (1-3) */
  admissions: AdmissionEvent[]
  /** 고충·인권·학대예방 기록 (7-3) */
  rightsCases: RightsCase[]
  /** 재해재난 훈련·발생·점검 (7-4) */
  disasters: DisasterDrill[]
  /** 비상연락망 (7-4) */
  emergencyContacts: EmergencyContact[]
  /** 연간 일정계획 (5-3) */
  annualPlan: AnnualPlan
  /** 월간 점검표 — `${screen}|${YYYY-MM}` */
  checklists: Record<string, CheckSheet>
  /** 투약 처방 */
  meds: MedOrder[]
  /** 투약 체크 — `${orderId}|${date}` → 체크한 시각 배열 */
  medChecks: Record<string, string[]>
  /** 기관 기본정보 (7-1) */
  orgInfo: OrgInfo
  /** 등록된 직인·도장 */
  seals: Seals
  /** 평가 준비 — 지표번호 → 현장 확인 자가 점검 */
  evalChecks: Record<string, EvalCheck>
  /** 평가 준비 — 지표번호 → 보관함에 올린 증빙 */
  evalFiles: Record<string, EvalFile>
  /** 평가 준비 — 지표별 보관함 파일 여러 개 */
  evalAttach?: Record<string, EvalFile[]>
  /** 평가 준비 — 하위 점검 `${지표}:${항목}` 확인 상태 */
  evalSubChecks?: Record<string, EvalSubCheck>
  /** 평가 준비 — '킥(감점 방지)' 사람 확인 기록 `kickId` → 확인/위험 */
  evalKicks?: Record<string, EvalKickMark>
  /** 평가 준비 — 서류함에 쓴 서류 */
  evalFormDocs?: EvalFormDoc[]
  /** 평가 준비 — 공단서식 빈칸 채우기 값 `${서식}|${기간}|${rid}` */
  evalFormFills?: Record<string, Record<string, string>>
  /** 평가 준비 — 공단서식 발급 기록 */
  evalIssues?: EvalIssue[]
  /** 평가 준비 — 출력 기록 */
  evalPrints: EvalPrint[]
  /** 평가 예정일 */
  evalTarget: string
  /** 평가 대상 기간(3년) — 10-11 상단에서 정하고, 평가자 열람 모드가 이 기간의 확정 자료만 보여 준다 */
  evalTerm?: { from: string; to: string }
  /** 10-11에서 보고 있는 기관 유형(평가 세트) — 없으면 기관 유형에서 자동 */
  evalSet?: FacilityType
  /** 11 직원 급여관리 — 급여계약·요율·조정·퇴직적립금 */
  payroll: Payroll
  /** 1-7 입소 전 건강검진·인권보호지침 — rid → 기록 */
  preadm: Record<string, PreAdmission>
  /** 7 본인부담금 월별 청구·수납 — `${YYYY-MM}|${rid}` */
  billing: Record<string, BillRow>
  /** 7-2 요양급여 수가설정 — 기관 표준 수가표(없으면 기본값) */
  /** 7-2 요양급여 수가설정 */
  feeTable?: FeeTable
  /** 비급여 기타 실비 — `${YYYY-MM}|${rid}` → 항목 목록(6-1 간편계산기·6 본인부담금 공통) */
  extraCosts?: Record<string, ExtraCostItem[]>
  /** 7-3 건물 및 생활실 설정 — 생활실 목록 */
  rooms?: LivingRoom[]
  /** 7-4 CMS 자동이체 신청 — rid → 계좌 */
  cms: Record<string, CmsAccount>
  /** 운영사(본사)가 고객 기관에 보내는 알림 — 배포하면 첫 화면 알림센터에 바로 뜬다 */
  notices: import('../data/operatorNotices').OperatorNotice[]
  /** 운영사(본사) 슈퍼어드민 — 회원사·원격 지원·배포·문의·감사로그 */
  hq: HqState
  /** 운영 사업체(기관기호) 목록 — 회원사가 등록한 사업체 */
  orgs: OrgUnit[]
  /** 지금 화면이 보고 있는 기관기호(org id) */
  activeOrg: string
  /** 기관기호별 기록 묶음 — activeOrg의 기록은 본문(state)에 그대로 있다 */
  orgData: Record<string, OrgSnapshot>
  /** 전자서명 증빙 — 'staff:직3' · 'guardian:어1:contract' */
  signatures: Record<string, SignatureEvidence>
  /** 운영위원 명부 — 사람마다 등록한 서명을 회의록(공단서식 8) 서명란에 다시 찍는다 */
  committee?: CommitteeMember[]
  /** 회의록 참석 위원 — 기간(YYYY-MM) → 위원 id[] */
  committeeAttend?: Record<string, string[]>
  /** 서류 결재란 [서명하기] 기록 — '문서키|범위|칸' (예: 'care|어2|2026-11-30|staff') */
  docSigns: Record<string, DocSign>
  /** 보호자 서명 요청·회수 이력 */
  signRequests: SignRequest[]
  /** 열람 및 서명 요청 — 직원·운영위원 취합·최종 결재 */
  signTasks?: SignTask[]
  /** 1-0 개인 편철 — 보호자 동의란(`${rid}|${doc}`) */
  guardianConsents?: Record<string, GuardianConsent>
  /** 2-8 하루 마감 — `${rid}|${date}` */
  closings?: Record<string, ClosingEntry>
  /** 빠진 기록 요청 — 받은 직원의 화면 위 띠에 뜬다 */
  missingReqs?: MissingRequest[]
  /** 전자결재 문서 — 작성 → 검토 → 승인/반려 */
  approvals?: ApprovalDoc[]
  /** 8-2 결재선(검토·승인 직책) */
  approvalLine?: ApprovalLine
  /** 기록 수정·취소 사유 이력 — 누가·언제·무엇을·사유 */
  editLog?: EditLogEntry[]
  /** 공용 태블릿 모드(PIN으로 직원 전환·자동 잠금) */
  tablet?: TabletState
  /** 현재 로그인 직원 — 휴대폰 번호로 로그인한 시각(at)과 번호 */
  session: { userId: string; at?: string; phone?: string }
  /** 대표님이 발급한 직원 초대 코드 */
  invites: Invite[]
  /** 직원 가입 신청(대기·승인·반려) */
  joinReqs: JoinRequest[]
  /** 문서 × 직책 × 열람/작성/본인수정/타인수정/삭제/서명 — 대표·시설장이 5-4에서 변경 */
  permMatrix: Record<
    string,
    Record<
      string,
      { view: boolean; write: boolean; editOwn: boolean; editAny: boolean; del?: boolean; sign?: boolean }
    >
  >
  settings: {
    lastSaved: string
    author: string
    evalYear: number
  }
}
