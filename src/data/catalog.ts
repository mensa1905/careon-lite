import type { ScreenKey } from '../lib/types'

/* ───────────────────────── 메뉴 구조 (케어포 번호 그대로) ───────────────────────── */

export interface NavItem {
  key: ScreenKey
  no: string
  label: string
  desc: string
  resident: boolean
  /** 좌측 메뉴에는 감추고 화면·탭으로만 여는 항목(통합된 하위 화면) */
  hidden?: boolean
  /** 당장 쓰지 않아 대분류 맨 아래 '보류 · 보관 서식'으로 내려 둔 항목(삭제 아님) */
  held?: boolean
  /** 일하는 순서 — ① 계획·설정 → ② 실행·기록 → ③ 결과·리포트 → ④ 서명·마무리
   *  'aux'는 핵심 흐름 밖의 부수·전환 관리(대기 수급자·입퇴소) — 맨 아래에 둔다. */
  section?: 'plan' | 'run' | 'report' | 'sign' | 'aux'
}

export interface NavGroup {
  id: string
  label: string
  full: string
  items: NavItem[]
}

/* ────────────────────────────────────────────────────────────
 * 2026-12-02 메뉴 대개편 — 케어포 순서 그대로라 뒤죽박죽이던 것을
 * 「계획 → 실행 → 결과 보고 → 서명」 한 줄기로 다시 세웠다.
 *  · 삭제예정 찌꺼기(2-2 집중배설관찰, 7-7 자원봉사자 활동일지)와 그 리포트(2-8)를 없앴다.
 *  · 1-2 전체 현황 → 1-1-4 기초평가 탭, 5-3·5-4·5-6 → 5-2 프로그램 계획·일정 탭으로 합쳤다.
 *  · 화면 키(ScreenKey)는 그대로라 go(...)·10-11 지표 링크는 끊기지 않는다.
 * ──────────────────────────────────────────────────────────── */

export const NAV: NavGroup[] = [
  {
    id: '1',
    label: '1.수급자관리',
    full: '수급자관리',
    /* 1-0과 1-1을 하나로 합친 개인 편철(정보관리) 중심 — 항목을 순서대로 쭉 이어서 보여준다 */
    items: [
      /* 통합 메뉴 — 개인 편철 + 수급자 정보관리(기본정보·계약) */
      { key: 'binder', no: '1-1', label: '수급자 개인 편철(정보관리)', desc: '어르신 1인 서류철 — 기본정보·계약 + 6단계 편철·보호자 동의·일괄 출력', resident: true, section: 'plan' },
      /* 1-1 하부 구조 — 사용자가 정한 6단계 순서 그대로. 좌측 메뉴에서 한 칸 들여쓰기로 보인다. */
      /* 2026-12-08 사용자 지시 — 1-1-1~1-1-6은 좌측 메뉴에 세로로 늘어놓지 않고
       *  1-1 개인 편철 화면 안의 '가로 탭'으로 연다(메뉴에는 1-1 하나만).
       *  화면 키와 go('binder-1')~go('binder-6') 호출은 그대로 살려 두고 hidden으로만 감춘다. */
      { key: 'binder-1', no: '1-1-1', label: '입소 계약서', desc: '입소 계약·입소 계약서 확인 + 보호자 동의란', resident: true, section: 'plan', hidden: true },
      { key: 'binder-2', no: '1-1-2', label: '표준장기요양이용계획서·인정서', desc: '① 장기요양인정서 + ② 표준장기요양이용계획서 — 각각 파일·입력', resident: true, section: 'plan', hidden: true },
      { key: 'binder-3', no: '1-1-3', label: '각종 서약서 및 동의서', desc: '개인정보·초상권·응급이송·CCTV·수급자 제재 설명서·동의서 + 제재 기록', resident: true, section: 'plan', hidden: true },
      { key: 'binder-4', no: '1-1-4', label: '종합적 욕구사정', desc: '낙상·욕창·인지·욕구사정 11영역 기초평가 연동', resident: true, section: 'plan', hidden: true },
      { key: 'binder-5', no: '1-1-5', label: '장기요양급여 제공계획 및 변경내역', desc: '급여제공계획·변경내역 + 보호자 동의란', resident: true, section: 'plan', hidden: true },
      { key: 'binder-6', no: '1-1-6', label: '급여제공 결과평가', desc: '반기 결과평가·계획 반영 확인', resident: true, section: 'plan', hidden: true },
      /* 수급자 정보관리 화면은 편철의 '기본정보' 영역으로 흡수 — 키(basic)와 go('basic')는 그대로 살린다 */
      { key: 'basic', no: '1-1', label: '수급자 기본정보·계약(1-1 편철)', desc: '편철 상단 [기본정보 수정]으로 여는 인적사항·입소 계약서·제공문서 편집', resident: true, section: 'plan', hidden: true },
      /* 이어서 — 지금도 쓰는 항목 (대기 → 입·퇴소 순서로 번호를 이어 붙인다) */
      { key: 'm-1-1-1', no: '1-2', label: '대기 수급자 관리', desc: '입소 대기자 등록·입소 확정 전환', resident: false, section: 'aux' },
      { key: 'admit', no: '1-3', label: '입·퇴소 및 계약종료 관리', desc: '입소·퇴소·계약갱신·계약종료 처리와 정산·물품 반환 확인', resident: true, section: 'aux' },
      /* 1-1-4·1-1-5·1-1-6는 편철 1-1-4·1-1-5·1-1-6 안에서 그대로 작성·수정한다.
       *  좌측 메뉴에는 다시 올리지 않고(중복 제거), 화면 키와 go(...) 호출만 살려 편철 단계로 보낸다. */
      { key: 'assess', no: '1-1-4', label: '기초평가 관리(편철 1-1-4)', desc: '1-1-4 종합적 욕구사정 안에서 작성', resident: true, hidden: true },
      { key: 'plan', no: '1-1-5', label: '급여제공계획(편철 1-1-5)', desc: '1-1-5 급여제공계획 및 변경내역 안에서 작성', resident: true, hidden: true },
      { key: 'result', no: '1-1-6', label: '급여제공결과평가(편철 1-1-6)', desc: '1-1-6 급여제공 결과평가 안에서 작성', resident: true, hidden: true },
      /* 보류 · 보관 서식 — 당장 안 쓰지만 지우지 않고 나중에 다시 올릴 수 있게 맨 아래 접어 둔다 */
      { key: 'counsel', no: '1-4', label: '상담일지/면담일지', desc: '상담구분·상담내용·조치내용·급여제공반영', resident: true, section: 'run', held: true },
      { key: 'm-1-5', no: '1-5', label: '외출, 외박 관리', desc: '외출·외박·병원 입퇴원 기록', resident: true, section: 'run', held: true },
      { key: 'm-1-6', no: '1-6', label: '가정통신문', desc: '월별 가정통신문 작성·발송', resident: false, section: 'run', held: true },
      { key: 'm-1-8', no: '1-8', label: '수급자 현황 리포트', desc: '현원·등급·성별·연령 집계', resident: false, section: 'report', held: true },
      { key: 'm-1-9', no: '1-9', label: '수급자 외출, 외박 리포트', desc: '외출·외박 리스트 출력', resident: false, section: 'report', held: true },
      { key: 'm-1-10', no: '1-10', label: '수급자 월별 통계 리포트', desc: '월별 입·퇴소·현원 통계', resident: false, section: 'report', held: true },
      /* 1-2 전체 기초평가 현황은 1-1-4의 [전체 현황] 탭으로 합쳤다(키는 유지) */
      { key: 'm-1-2', no: '1-1-4', label: '전체 기초평가 현황', desc: '1-1-4 기초평가 관리 [전체 현황] 탭', resident: false, hidden: true },
    ],
  },
  {
    id: '2',
    label: '2.요양급여 기록',
    full: '요양급여 기록',
    items: [
      /* 이 대분류에는 요양급여 제공기록만 남긴다(2-2 신체제재 기록은 좌측 메뉴에서 내리고 화면·키만 유지). */
      { key: 'care', no: '2-1', label: '요양급여제공 기록', desc: '별지 제16호서식 주간 표 · 주간/월간 기록지 · [식사 도움][특이사항] 탭 · 주간 특이사항 및 조치사항', resident: true, section: 'run' },
      /* 2026-12-03 사용자 지시 — 뒷면 4개 기록지를 2-2~2-5로 나누어 원본 양식 그대로 */
      { key: 'care-diet', no: '2-2', label: '식이형태 및 섭취량', desc: '요일별 식사종류(①~⑦)·섭취량(1/½이상/½미만/X)·물(ml)·간식·비고', resident: true, section: 'run' },
      { key: 'care-oral', no: '2-3', label: '구강관리', desc: '관리방법(양치·가글·거즈/구강면봉·틀니세척) 복수 선택 · 제공회수 · 비고', resident: true, section: 'run' },
      { key: 'care-excretion', no: '2-4', label: '배설관찰기록', desc: '01~24시 × 요일별 시간(분)·소변(○/△)·대변(○/△/□)·교환(✓)', resident: true, section: 'run' },
      { key: 'care-bath', no: '2-5', label: '목욕기록', desc: '목욕 전/후 상태관찰 7항목 · 목욕 불가 사유 · 제공자 서명', resident: true, section: 'run' },
      /* 2026-12-03 사용자 지시 — 요양기록지 앞면「(월) 체위변경기록」과 야간 안전점검일지 */
      { key: 'care-position', no: '2-6', label: '체위변경기록', desc: '수급자별 체위변경 지침(24시간 시간대별 자세) 자동 채움 · [지침대로 실시 · 내 서명] · 예외 수정(사유) · 월별 기록지(1~15·16~31일) 2장 인쇄 · 간호기록지 변경 확인 연동', resident: true, section: 'run' },
      { key: 'care-night', no: '2-7', label: '야간 순찰 기록', desc: '일일 업무인계 · 야간근무 준비(취약요인 5항목) · 야간 점검 1차(24시)·2차(04시) · 조치사항 · 근무자·시설장 확인', resident: false, section: 'run' },
      /* 하루 마감 — 그날 기록을 어르신별로 확인하고 닫는다(빠진 기록 요청 → 담당자 알림 띠) */
      { key: 'closing', no: '2-8', label: '하루 마감', desc: '어르신별 오늘 필수 기록 확인 · 빈칸은 담당자에게 요청·대리 입력·사유 마감 · 한 달 마감표(✓·빈칸·미마감)', resident: false, section: 'report' },
      /* 통합으로 좌측에서 감춘 화면(키·go 호환) */
      { key: 'm-2-1-1', no: '2-1-1', label: '통합식사도움기록', desc: '2-1 [식사 도움] 탭으로 통합(자동 집계)', resident: true, hidden: true },
      { key: 'm-2-1-2', no: '2-1-2', label: '간호급여 제공기록(바이탈,투약)', desc: '3-1 [활력·투약] 탭으로 통합', resident: true, hidden: true },
      { key: 'm-2-1-3', no: '2-1-3', label: '요양급여 특이사항 관리', desc: '2-1 [특이사항] 탭으로 통합', resident: true, hidden: true },
    ],
  },
  {
    id: '3',
    label: '3.간호급여 기록',
    full: '간호급여 기록',
    /* 2026-12-03 사용자 확정 — 3-1 간호일지 · 3-2 투약 · 3-3 의료서비스 · 3-4 욕창고위험 관찰 ·
     * 3-5 유치도뇨관 · 3-6 욕창발생 관리·처치(T181) · 3-7 감염병 · 3-8 의료서류 · 3-9 통합사정 */
    items: [
      { key: 'nurse', no: '3-1', label: '간호급여제공기록', desc: '간호일지·활력·체중·구강·응급 · 건강관리 기록지 · 담당자·확인자 서명 (투약은 3-2, 욕창은 3-6)', resident: true, section: 'run' },
      { key: 'nurse-med', no: '3-2', label: '투약기록', desc: '[평가지표-28] 투약 및 약품관리 — 처방내역(달마다 새로)·투약기록(잔여 0까지 달을 넘어 이어짐) · 처방전 첨부', resident: true, section: 'run' },
      { key: 'nurse-clinic', no: '3-3', label: '의료서비스제공기록', desc: '[평가지표-34] 간호 및 의료서비스 — 날짜·진료구분(촉탁·가정간호·외래·입원·퇴원)·병원명·진료사유', resident: true, section: 'run' },
      { key: 'nurse-pressure', no: '3-4', label: '욕창발생고위험군 관찰기록', desc: '[평가지표-27] 고위험군 부위별 1일 관찰(T177) · 일자별 확인자 서명', resident: true, section: 'run' },
      { key: 'nurse-foley', no: '3-5', label: '유치도뇨관 관리기록', desc: '최초삽입일·삽입사유·주 1회 점검(청결·꼬임·막힘·교체·위치)', resident: true, section: 'run' },
      { key: 'nurse-wound', no: '3-6', label: '욕창발생 관리 및 처치 기록', desc: '[평가지표-27] 월별 누적 — 날짜·부위·사진(다중)·크기·색깔·깊이·배액·냄새·처치(복수)·비고·작성자 서명', resident: true, section: 'run' },
      { key: 'nurse-contagion', no: '3-7', label: '감염병 건강진단', desc: '결핵·잠복결핵·예방접종·건강진단서 스캔/PDF 첨부 + 직접 입력', resident: true, section: 'run' },
      { key: 'nurse-vaccine', no: '3-7-1', label: '예방접종 관리', desc: '어르신별 독감·코로나19·기타 접종 여부·접종일·증빙 — 36번 백신 접종률로 자동 집계', resident: false, section: 'run' },
      { key: 'nurse-meddocs', no: '3-8', label: '진단서, 혈액검사 결과서 등 각종 의료서류', desc: '서류별 스캔/PDF 첨부·미리보기 + 발급일·발급기관 입력', resident: true, section: 'run' },
      { key: 'nurse-assess', no: '3-9', label: '간호통합사정', desc: '낙상·욕창·인지·수급자간호사정 4종을 한 화면 탭으로', resident: true, section: 'plan' },
      { key: 'nurse-fall', no: '3-9-1', label: '낙상위험도 평가 (Huhn)', desc: 'Huhn의 낙상위험측정도구 — 원본 항목·배점·총점 자동계산', resident: true, section: 'plan' },
      { key: 'nurse-braden', no: '3-9-2', label: '욕창위험도 평가 (Braden)', desc: 'Braden Scale — 원본 6영역·배점·총점 자동계산', resident: true, section: 'plan' },
      { key: 'nurse-cog', no: '3-9-3', label: '인지기능상태검사 (K-MMSE)', desc: '한국판 K-MMSE — 원본 항목·점수·30점 총점', resident: true, section: 'plan' },
      { key: 'nurse-need', no: '3-9-4', label: '수급자간호사정', desc: '기초정보·현 증상 및 주요병력·복용약·세부건강상태', resident: true, section: 'plan' },
      /* 예전 3-1 하부 화면 — 3-1 탭으로 통합(키·go 호환) */
      { key: 'm-3-1-1', no: '3-1-1', label: '통합 간호관리 기록', desc: '3-1 간호일지로 통합', resident: true, hidden: true },
      { key: 'nurse-visit', no: '3-3', label: '의료서비스제공기록(진료기록)', desc: '3-3 의료서비스제공기록으로 통합 — 예전 기록도 그대로 열립니다', resident: true, section: 'run', hidden: true },
      { key: 'm-3-1-2', no: '3-1-2', label: '수급자 체중 관리', desc: '3-1 [체중·구강·응급] 탭으로 통합(자동 집계)', resident: true, hidden: true },
      { key: 'm-3-1-3', no: '3-1-3', label: '구강상태 점검관리', desc: '3-1 [체중·구강·응급] 탭으로 통합', resident: true, hidden: true },
      { key: 'm-3-1-4', no: '3-1-4', label: '응급상황 기록(필요시)', desc: '3-1 [진료·응급] 탭으로 통합', resident: true, hidden: true },
    ],
  },
  {
    /* 2026-12-02 사용자 지시 — 4번을 조리실 관리 기록으로 새로 세우고, 식단·급식·위생 항목을 여기로 모은다 */
    id: 'kitchen',
    label: '4.조리실 관리 기록',
    full: '조리실 관리 기록',
    items: [
      /* 2026-12-03 사용자 지시 — 조리실 관리 기록은 하나만 남긴다(누르면 바로 4-1 위생점검) */
      { key: 'kitchen-daily', no: '4-1', label: '조리실 일일 위생점검', desc: '식당·조리실·식품취급·냉동냉장·소독·창고·조리사 25항목 × 월~일 · 조치사항 · 요일별 서명', resident: false, section: 'run' },
    ],
  },
  {
    id: '5',
    label: '5.직원관리',
    full: '직원관리',
    /* 2026-12-03 사용자 확정 — 6번은 4개만 남긴다.
     *  5-1 직원 정보관리 · 5-2 근무일정표 · 5-3 출퇴근 및 근무관리 · 5-4 직책별 권한 설정
     *  나머지(연간 일정계획·회의록·교육일지·보수교육·연간관리현황·질향상·리포트·연차대장)는
     *  NAV_RETIRED 로 내려 좌측 메뉴에서 감추고, 평가 서류의 바로가기·go() 만 남긴다. */
    items: [
      { key: 'staff', no: '5-1', label: '직원 정보관리', desc: '직원·초대·복수 직책·근무형태·전자서명', resident: false, section: 'plan' },
      { key: 'shift', no: '5-2', label: '근무일정표', desc: '격일당직 패턴 일괄등록·공단인정시간', resident: false, section: 'plan' },
      { key: 'm-8-4', no: '5-3', label: '출퇴근 및 근무관리', desc: '출퇴근 기록·근무 확인', resident: false, section: 'run' },
      { key: 'perms', no: '5-4', label: '직책별 권한 설정(대표)', desc: '문서×직책 조회/작성/본인수정/타인수정 — 직책별 기본 잠금', resident: false, section: 'plan' },
      /* 2026-12-05 사용자 지시 — 일반 직원은 7번 기초설정 대신 본인 건강 문진을 직접 쓴다 */
      { key: 'staff-health', no: '5-5', label: '내 건강·근골격계 자가 문진', desc: '본인 건강진단 결과통보서(결핵 포함) 첨부 · 근골격계 증상조사표(공단서식 49) 작성·서명 → 5번 직원건강관리에 자동 반영', resident: false, section: 'run' },
      /* 2026-12-06 사용자 지시 — 운영위원 명부·서명을 5-6으로 세운다.
       *  여기서 등록한 서명이 3번 운영위원회 회의록(공단서식 8) 참석 위원 서명란에 그대로 찍힌다. */
      { key: 'committee', no: '5-6', label: '운영위원', desc: '운영위원 명부(성명·구분·연락처·위촉일) + 위원별 전자서명 등록 → 3번 운영위원회 회의록(공단서식 8) 서명란 자동 날인', resident: false, section: 'plan' },
      /* 2026-12-06 사용자 지시 — 「열람 및 서명 요청」: 교육자료·공람문서·회의록·근골격계
       *  조사표를 직원·운영위원에게 보내 열람·서명을 받고, 취합해 [최종 결재]한다. */
      { key: 'signreq', no: '5-7', label: '열람 및 서명 요청', desc: '교육자료·공람문서·회의록·근골격계 조사표 — 대상별 열람·서명 취합 → 취합 현황 → 최종 결재', resident: false, section: 'sign' },
    ],
  },
  {
    id: '6',
    label: '6.본인 부담금관리',
    full: '본인 부담금관리',
    /* 2026-12-03 사용자 지시 — 6-1·6-2·6-3·6-6·6-9·6-10·6-11만 살리고 6-1~6-7로 다시 번호를 이어 붙임 */
    items: [
      { key: 'm-7-10', no: '6-1', label: '본인부담금 간편계산기', desc: '본인부담금 미리 계산', resident: false, section: 'plan' },
      { key: 'm-7-1', no: '6-2', label: '본인부담금 청구관리', desc: '월별 청구 내역', resident: true, section: 'run' },
      { key: 'm-7-2', no: '6-3', label: '본인부담금 입금관리', desc: '입금 확인·매칭', resident: true, section: 'run' },
      { key: 'm-7-3', no: '6-4', label: '본인부담금 미납관리', desc: '미납 현황·독촉 (구 6-6)', resident: true, section: 'run' },
      { key: 'm-7-8', no: '6-5', label: '본인부담금 수납대장 리포트', desc: '수납대장 출력 (구 6-9)', resident: false, section: 'report' },
      { key: 'm-7-9', no: '6-6', label: '본인부담금 수납,환불내역', desc: '수납·환불 내역 (구 6-10)', resident: true, section: 'report' },
      { key: 'm-7-2-1', no: '6-7', label: '의료비공제(연말정산)', desc: '의료비 공제 자료 (구 6-11)', resident: true, section: 'report' },
    ],
  },
  {
    id: '7',
    label: '7.기초설정 및 운영관리',
    full: '기초설정 및 운영관리',
    /* 2026-12-10 사용자 지시 — "7-1에 1 살려놓고 7-2와 7-3 바꿔놓고, 7-4·7-5·7-6·7-7은 삭제, 7-8·7-9는 살려라"
     *  · 7-1 시설정보설정(+7-1-1 기초작업 및 기초설정) 유지
     *  · 7-2 ↔ 7-3 순서 교환 — 7-2 요양급여 수가설정 · 7-3 건물 및 생활실 설정
     *  · 구 7-4 이용요금 결제·연장 · 구 7-5 운영관리 · 구 7-6 연간 부담금현황 · 구 7-7 시설운영일지 → 좌측 메뉴에서 내림
     *    (NAV_RETIRED '7-set-ret' 로 옮겨 화면·go()·평가 서류 [메뉴 열기]는 그대로 열린다)
     *  · 구 7-8 기관 공지사항·자료실 → 7-4 · 구 7-9 전자결재 → 7-5 로 번호를 당김 */
    items: [
      { key: 'm-9-1', no: '7-1', label: '시설정보설정', desc: '기관 정보·대표자·시설장·직인', resident: false, section: 'plan' },
      { key: 'm-9-1-1', no: '7-1-1', label: '기초작업 및 기초설정', desc: '기초 코드·항목 설정', resident: false, section: 'plan' },
      { key: 'm-9-3', no: '7-2', label: '요양급여 수가설정', desc: '급여 수가·비급여 항목', resident: false, section: 'plan' },
      { key: 'm-9-2', no: '7-3', label: '건물 및 생활실 설정', desc: '생활실·침실 구성·정원', resident: false, section: 'plan' },
      { key: 'm-10-4', no: '7-4', label: '기관 공지사항·자료실', desc: '기관 게시판 — 비급여비용·식단표·직원배치·프로그램 일정 게시 (구 7-8)', resident: false, section: 'report' },
      /* 전자결재 — 작성 → 검토 → 승인/반려 + 결재선(검토·승인 직책) */
      { key: 'approval', no: '7-5', label: '전자결재(작성→검토→승인)', desc: '결재함(검토·승인) · 내 서류(임시저장·반려) · 결재선 설정 · 반려 사유 · 단계별 이력', resident: false, section: 'sign' },
    ],
  },
  {
    id: '8',
    label: '8.직원 급여관리',
    full: '직원 급여관리',
    items: [
      { key: 'm-11-4', no: '8-1', label: '급여기초 설정(수당/공제)', desc: '수당·공제 항목 설정', resident: false, section: 'plan' },
      { key: 'm-11-1', no: '8-2', label: '월별 급여대장', desc: '월별 급여 산정·대장', resident: false, section: 'run' },
      { key: 'm-11-2', no: '8-3', label: '퇴직적립금 관리', desc: '퇴직적립금 적립·지급', resident: false, section: 'run' },
      { key: 'm-11-5', no: '8-4', label: '인건비 지출비율 참고자료', desc: '인건비 비율 참고자료', resident: false, section: 'report' },
      { key: 'm-11-6', no: '8-5', label: '직원 급여대장 리포트(간이지급명세서)', desc: '간이지급명세서 출력', resident: false, section: 'report' },
    ],
  },
]

/** 사용자 지시로 좌측 메뉴에서 내린 대분류 — 화면·go 호환을 위해 목록만 따로 보관한다.
 *  메뉴에는 그리지 않지만, 예전 링크(go('m-3-3') 등)와 평가 서류의 [메뉴 열기]가 오면 그 화면은 그대로 열린다.
 *  번호는 옮기기 전 번호를 그대로 둔다(인쇄 양식·평가 서류·스크린샷과 맞추기 위해). */
export const NAV_RETIRED: NavGroup[] = [
  {
    /* 2026-12-10 사용자 지시 — 7번 기초설정·운영관리에서 내린 4개 화면(삭제 아님, 보관).
     *  좌측 메뉴에는 그리지 않고, 평가 서류·홈 [내 업무]·시설운영일지 링크가 와도 그대로 열린다.
     *  번호는 옮기기 전 번호를 그대로 둔다(이미 만든 기안문·인쇄물과 맞추기 위해). */
    id: '7-set-ret',
    label: '기초설정 및 운영관리',
    full: '기초설정 및 운영관리',
    items: [
      { key: 'm-9-4', no: '7-4', label: '이용요금 결제 및 연장', desc: '이용요금·연장 (구 7-4 · 메뉴에서 내림)', resident: false, section: 'run', hidden: true },
      { key: 'm-9-5', no: '7-5', label: '운영관리 (CCTV/차량/비품/고충/특별침실)', desc: 'CCTV·차량·비품·고충 (구 7-5 · 메뉴에서 내림)', resident: false, section: 'run', hidden: true },
      { key: 'm-9-6', no: '7-6', label: '연간 부담금현황', desc: '연간 부담금 현황 (구 7-6 · 메뉴에서 내림)', resident: false, section: 'report', hidden: true },
      { key: 'facility', no: '7-7', label: '시설운영일지(집계·결과)', desc: '식단·프로그램·근무·목욕 자동 집계 (구 7-7 · 메뉴에서 내림)', resident: false, section: 'report', hidden: true },
    ],
  },
  {
    id: '5-ret',
    label: '프로그램(보관)',
    full: '프로그램',
    items: [
      { key: 'progPlan', no: '5-1', label: '프로그램 계획·일정', desc: '주·월 일정 + [프로그램 계획][프로그램·그룹][강사·교류] 탭 통합', resident: false, hidden: true, section: 'plan' },
      { key: 'progRec', no: '5-2', label: '프로그램 제공기록', desc: '회차별 일지·참여 수급자(요양기록지와 연동)', resident: false, hidden: true, section: 'run' },
      { key: 'm-5-1-1', no: '5-2-1', label: '외부강사/자원봉사자 관리', desc: '강사·봉사자 등록·활동', resident: false, hidden: true, section: 'run' },
      { key: 'm-5-1-2', no: '5-2-2', label: '가족 및 지역사회 교류', desc: '가족·지역사회 교류 기록', resident: false, hidden: true, section: 'run' },
      { key: 'm-5-7', no: '5-3', label: '수급자 참여프로그램 리포트', desc: '수급자별 참여 리포트', resident: false, hidden: true, section: 'report' },
      { key: 'm-5-8', no: '5-4', label: '프로그램 제공기록 리포트(운영기록지)', desc: '운영기록지 출력', resident: false, hidden: true, section: 'report' },
      { key: 'm-5-9', no: '5-5', label: '프로그램 수급자 그룹 설정 이력 리포트', desc: '그룹 설정 이력', resident: false, hidden: true, section: 'report' },
      { key: 'm-5-10', no: '5-6', label: '수급자 프로그램 일정 리포트', desc: '수급자별 일정 리포트', resident: false, hidden: true, section: 'report' },
      { key: 'm-5-6', no: '5-1', label: '프로그램 계획', desc: '5-1 [프로그램 계획] 탭', resident: false, hidden: true },
      { key: 'm-5-3', no: '5-1', label: '수급자별 프로그램 그룹 설정', desc: '5-1 [프로그램·그룹] 탭', resident: false, hidden: true },
      { key: 'm-5-4', no: '5-1', label: '프로그램 정보관리', desc: '5-1 [프로그램·그룹] 탭', resident: false, hidden: true },
    ],
  },
  {
    id: '1-ret',
    label: '수급자관리',
    full: '수급자관리',
    items: [
      /* 연간 현황(건강검진·호전현황)과 연계기록지 리포트 — 간호·평가 기록에서 확인하므로 메뉴에서 내림 */
      { key: 'm-1-7', no: '1-7', label: '수급자 연간 현황(건강검진·호전현황)', desc: '건강검진·예방접종·인권 교육 + 관절·욕창 호전현황 탭', resident: false, section: 'run', hidden: true },
      { key: 'm-1-11', no: '1-11', label: '수급자 호전현황(관절, 욕창)', desc: '1-7 연간 현황 탭으로 통합', resident: true, section: 'report', hidden: true },
      { key: 'm-1-12', no: '1-12', label: '연계기록지 제공(발송) 리포트', desc: '연계기록지 제공·발송 내역', resident: false, section: 'report', hidden: true },
    ],
  },
  {
    /* 2026-12-03 사용자 지시 — 본인부담금 자동이체·간편결제와 청구·입금대장 리포트를 좌측 메뉴에서 내림 */
    id: '7-ret',
    label: '본인 부담금관리',
    full: '본인 부담금관리',
    items: [
      { key: 'm-7-4', no: '7-4', label: '본인부담금 자동이체 (CMS)', desc: 'CMS 신청·해지', resident: true, section: 'run', hidden: true },
      { key: 'm-7-5', no: '7-5', label: '본인부담금 간편결제', desc: '간편결제 내역', resident: true, section: 'run', hidden: true },
      { key: 'm-7-6', no: '7-7', label: '본인부담금 청구대장 리포트', desc: '청구대장 출력', resident: false, section: 'report', hidden: true },
      { key: 'm-7-7', no: '7-8', label: '본인부담금 입금대장 리포트', desc: '입금대장 출력', resident: false, section: 'report', hidden: true },
    ],
  },
  {
    id: '4',
    label: '물리(작업)치료 기록',
    full: '물리(작업)치료 기록',
    items: [
      /* 공동생활가정에는 물리(작업)치료사 배치·메뉴가 없다 — 화면과 키만 보관 */
      { key: 'therEval', no: '5-1', label: '물리(작업)치료 일정(계획)', desc: '평가 → 치료방법 → 주간 일정 수립', resident: true, section: 'plan', hidden: true },
      { key: 'therRec', no: '5-2', label: '물리(작업)치료 제공기록', desc: '일정별 제공 여부·시간·내용', resident: true, section: 'run', hidden: true },
      { key: 'm-4-3', no: '5-3', label: '물리(작업)치료 제공 리포트', desc: '제공 리포트', resident: false, section: 'report', hidden: true },
      { key: 'm-4-4', no: '5-4', label: '물리(작업)치료 일정 리포트', desc: '일정 리포트', resident: false, section: 'report', hidden: true },
    ],
  },
  {
    /* 2026-12-03 사용자 지시 — 4. 조리실 관리 기록은 「4-1 조리실 일일 위생점검」 하나만 남기고
     * 기존 주간식단표·일일점검·선호도조사·조리실 관리일지는 좌측 메뉴에서 내린다(화면·키는 그대로 열린다). */
    id: '4-ret',
    label: '조리실 관리 기록',
    full: '조리실 관리 기록',
    items: [
      { key: 'menu', no: '4-1', label: '주간식단표', desc: '일~토 × 아침·점심·저녁·간식 (보관 서식)', resident: false, section: 'plan', hidden: true },
      { key: 'm-6-2', no: '4-2', label: '일일점검(급식운영·위생·야간보호)', desc: '급식운영·위생점검·야간보호·간호비품 (보관 서식)', resident: false, section: 'run', hidden: true },
      { key: 'm-2-1-4', no: '4-3', label: '식사(간식) 선호도 조사 및 반영', desc: '선호도 조사 → 다음 주 식단에 반영 (보관 서식)', resident: true, section: 'plan', hidden: true },
      { key: 'kitchen-log', no: '4-4', label: '조리실 관리일지', desc: '조리실 온도·냉장·냉동고 온도·식재료 검수·조리인 위생·소독 기록 (보관 서식)', resident: false, section: 'run', hidden: true },
    ],
  },
  {
    id: '6',
    label: '안전·시설·운영 점검',
    full: '안전·시설·운영 점검',
    items: [
      /* 평가 서류(지표 11·12·15·20)과 겹치는 점검 서식 — 메뉴에서 내리고 평가 서류에서 연다 */
      { key: 'm-6-3', no: '7-1', label: '정기점검', desc: '소방·전기·가스·소독 정기점검', resident: false, section: 'run', hidden: true },
      { key: 'm-6-3-1', no: '7-2', label: '감염병 관리', desc: '감염병 예방·관리 기록', resident: false, section: 'run', hidden: true },
      { key: 'm-6-5', no: '7-3', label: '고충처리·노인인권·학대예방', desc: '고충 접수·조사·조치, 인권침해·학대의심 신고', resident: false, section: 'run', hidden: true },
      { key: 'm-6-6', no: '7-4', label: '재해재난·비상연락망', desc: '화재·정전·폭설 등 훈련·발생·점검과 비상연락망', resident: false, section: 'run', hidden: true },
    ],
  },
  {
    /* 2026-12-03 사용자 지시 — 2-2 신체제재 기록을 좌측 메뉴에서 내림(화면·go·평가 서류 링크는 그대로 동작) */
    id: '2-ret',
    label: '요양급여 기록',
    full: '요양급여 기록',
    items: [
      { key: 'm-2-4', no: '2-2', label: '신체제재 기록', desc: '억제대 사용 사유·시간·보호자 동의 (구 12-2)', resident: true, section: 'run', hidden: true },
    ],
  },
  {
    id: '12-etc',
    label: '기타',
    full: '기타',
    items: [
      /* 2-1·3-1 기록지 안에 이미 들어 있는 중복 리포트 — 화면과 키만 보관 */
      { key: 'm-2-3', no: '12-1', label: '목욕일정 및 제공현황', desc: '수급자별 목욕 요일(계획)과 제공 기록 → 2-1 목욕 기록', resident: true, section: 'plan', hidden: true },
      { key: 'm-2-5', no: '12-3', label: '요양/식사(조치사항)/화장실 리포트', desc: '→ 2-1 요양급여 기록', resident: false, section: 'report', hidden: true },
      { key: 'm-2-6', no: '12-4', label: '목욕도움 리포트', desc: '→ 2-1 목욕 제공 기록', resident: false, section: 'report', hidden: true },
      { key: 'm-2-7', no: '12-5', label: '체위변경 대상자 관리 리포트', desc: '→ 3-6 욕창고위험군 관찰', resident: false, section: 'report', hidden: true },
      { key: 'm-2-9', no: '12-6', label: '급여제공 리포트', desc: '→ 2-1 요양급여 기록', resident: false, section: 'report', hidden: true },
      { key: 'm-2-10', no: '12-7', label: '급여제공 서비스 집계', desc: '→ 2-1 요양급여 기록', resident: false, section: 'report', hidden: true },
      { key: 'm-3-2', no: '12-8', label: '욕창예방 관리(체위변경)', desc: '체위변경·욕창방지 도구·제공자 (구 3-2)', resident: true, section: 'run', hidden: true },
      { key: 'm-3-3', no: '12-9', label: '욕창예방, 욕창간호 기록조회', desc: '욕창 예방·간호 기록 조회 (구 3-3)', resident: false, section: 'report', hidden: true },
      { key: 'm-3-4', no: '12-10', label: '욕창발생 위험 수급자 평가현황', desc: '욕창 위험 수급자 현황 (구 3-4)', resident: false, section: 'report', hidden: true },
      { key: 'm-3-5', no: '12-11', label: '배설관리/비위관/도뇨관 관리 리포트', desc: '관 관리 리포트 (구 3-5)', resident: false, section: 'report', hidden: true },
      { key: 'm-3-6', no: '12-12', label: '통합 간호제공 리포트', desc: '간호 제공 통합 리포트 (구 3-6)', resident: false, section: 'report', hidden: true },
      { key: 'm-3-7', no: '12-13', label: '욕창간호 제공 리포트', desc: '욕창 간호 제공 리포트 (구 3-7)', resident: false, section: 'report', hidden: true },
      { key: 'm-3-8', no: '12-14', label: '병의원/계약의사 진료내역 리포트', desc: '진료 내역 리포트 (구 3-8)', resident: false, section: 'report', hidden: true },
      { key: 'm-3-9', no: '12-15', label: '투약관리(투약제공 리포트)', desc: '기관 전체 처방·체크·이행률·대장 (구 3-9)', resident: false, section: 'report', hidden: true },
    ],
  },
  {
    /* 2026-12-03 사용자 확정 — 6.직원관리에서 내린 화면(평가 서류 바로가기·go() 호환용).
     *  번호는 옮기기 전 번호를 그대로 두고, 좌측 메뉴에는 그리지 않는다. */
    id: '6-ret',
    label: '직원관리',
    full: '직원관리',
    items: [
      { key: 'm-8-3', no: '5-3', label: '연간 일정계획', desc: '연간 일정 계획 + 평가 점검 일정(구글 캘린더)', resident: false, section: 'plan', hidden: true },
      { key: 'm-8-5', no: '5-5', label: '회의록(운영위원회,보호자)', desc: '운영위원회·보호자 회의록', resident: false, section: 'run', hidden: true },
      { key: 'edu', no: '5-6', label: '교육일지(인권,재난,구강,직무,임종)', desc: '5종 교육 주기·서명', resident: false, section: 'run', hidden: true },
      { key: 'm-8-6-1', no: '5-6-1', label: '요양보호사 보수교육', desc: '보수교육 이수 관리', resident: false, section: 'run', hidden: true },
      { key: 'm-8-8', no: '5-8', label: '연간관리현황(건강검진,근골격계)', desc: '직원 건강검진·근골격계', resident: false, section: 'run', hidden: true },
      { key: 'm-8-9', no: '5-9', label: '질향상노력', desc: '질향상·인권지킴이 점검', resident: false, section: 'run', hidden: true },
      { key: 'm-8-10', no: '5-10', label: '직원 현황 리포트', desc: '직원 현황 출력', resident: false, section: 'report', hidden: true },
      { key: 'm-8-11', no: '5-12', label: '급여제공 리포트', desc: '직원별 급여제공 리포트', resident: false, section: 'report', hidden: true },
      { key: 'm-8-12', no: '5-13', label: '연차,유급휴일 대장', desc: '연차·유급휴일 대장', resident: false, section: 'report', hidden: true },
    ],
  },
  {
    id: '11-ret',
    label: '직원 급여관리',
    full: '직원 급여관리',
    items: [
      { key: 'm-11-3', no: '11-3', label: '직원 급여계약 설정', desc: '급여 계약 정보 → 8-1 급여기초 설정에서 [급여계약]으로 연다', resident: false, section: 'plan', hidden: true },
    ],
  },
  {
    id: '12',
    label: '12.실버케어존 재무회계',
    full: '실버케어존 재무회계',
    items: [
      /* 2026-12-02 사용자 지시 — 재무회계 항목은 좌측 메뉴에서 내림(키·go 호환만 유지) */
      { key: 'm-12-1', no: '12-1', label: '재무회계 대시보드', desc: '예산·집행·전표·전송 현황', resident: false, hidden: true },
      { key: 'm-12-2', no: '12-2', label: '예산편성(본예산)', desc: '세입·세출 계정별 본예산 편성', resident: false, hidden: true },
      { key: 'm-12-3', no: '12-3', label: '추경예산', desc: '추가경정 예산 편성·사유', resident: false, hidden: true },
      { key: 'm-12-4', no: '12-4', label: '세입·세출 결의서', desc: '수입·지출 결의서 작성·승인', resident: false, hidden: true },
      { key: 'm-12-5', no: '12-5', label: '전표·승인 관리', desc: '미결전표·승인 상태', resident: false, hidden: true },
      { key: 'm-12-6', no: '12-6', label: '현금출납부', desc: '일자별 수입·지출·잔액', resident: false, hidden: true },
      { key: 'm-12-7', no: '12-7', label: '통장·카드 대사', desc: '통장·보조금카드 거래 대사', resident: false, hidden: true },
      { key: 'm-12-8', no: '12-8', label: '계정과목별 원장', desc: '총계정원장·계정별 잔액', resident: false, hidden: true },
      { key: 'm-12-9', no: '12-9', label: '후원금 관리', desc: '후원금 수입·지출·영수증', resident: false, hidden: true },
      { key: 'm-12-10', no: '12-10', label: '4대보험·급여 연계', desc: '보수월액·보험료·급여대장 연계', resident: false, hidden: true },
      { key: 'm-12-11', no: '12-11', label: '희망이음·W4C 전송', desc: '예산·결산·결의서 전송 관리', resident: false, hidden: true },
      { key: 'm-12-12', no: '12-12', label: '세입세출 결산·장부', desc: '결산서·장부 출력', resident: false, hidden: true },
    ],
  },
  {
    id: '10',
    label: '10.부가서비스',
    full: '부가서비스',
    items: [
      /* 10-5 홈페이지 서비스 — 사용자 지시로 메뉴에서 내림(키는 go 호출 호환을 위해 남겨 둔다) */
      { key: 'm-10-5', no: '10-5', label: '홈페이지 서비스', desc: '기관 홈페이지 연동 설정', resident: false, section: 'plan', hidden: true },
      { key: 'm-10-6', no: '10-6', label: '보호자 앱 관리', desc: '보호자 앱 초대·권한 설정', resident: false, section: 'plan', hidden: true },
      { key: 'm-10-8', no: '10-8', label: '야간점검 태그 관리', desc: '야간점검 태그 설정', resident: false, section: 'plan', hidden: true },
      { key: 'm-10-1', no: '10-1', label: '문자메시지 발송', desc: '문자·알림톡 발송', resident: false, section: 'run', hidden: true },
      { key: 'm-10-2', no: '10-2', label: '급여제공내역 안내 발송', desc: '급여제공내역 안내', resident: false, section: 'run', hidden: true },
      { key: 'm-10-2-1', no: '10-2-1', label: '수가변경안내 발송', desc: '수가 변경 안내', resident: false, section: 'run', hidden: true },
      { key: 'm-10-7', no: '10-7', label: '면회예약 관리', desc: '면회 예약·현황', resident: false, section: 'run', hidden: true },
      { key: 'm-10-3', no: '10-3', label: '보호자 급여기록 열람내역', desc: '보호자 열람 기록', resident: false, section: 'report', hidden: true },
      { key: 'm-10-9', no: '10-9', label: '안내발송내역(문자, 이메일)', desc: '발송 내역', resident: false, section: 'report', hidden: true },
      { key: 'evalItems', no: '10-10', label: '평가항목 및 사전 준비자료 출력', desc: '평가번호·확인내용·작성메뉴·출력', resident: false, section: 'report', hidden: true },
      /* 상단·좌측 '평가 서류' 버튼과 겹쳐 좌측 목록에서는 감춘다(키·링크는 유지) */
      { key: 'evalPrep', no: '10-11', label: '평가 서류 (기관 유형별)', desc: '40·45·36·26·25·19지표 기준·배점·증빙 + 실시간 판정', resident: false, hidden: true },
      { key: 'sign', no: '10-12', label: '전자서명 · 보호자 서명', desc: '직원 서명·보호자 발송/회수·증빙', resident: false, section: 'sign', hidden: true },
    ],
  },
]

export const ALL_ITEMS: NavItem[] = [...NAV, ...NAV_RETIRED].flatMap((g) => g.items)

/** 평가 서류 등에 보일 메뉴 이름 — 보관(숨김) 화면은 옛 번호 대신 이름만 보인다 */
export function menuText(key: ScreenKey | undefined, fallback: string): string {
  if (!key) return fallback
  for (const g of NAV) {
    const item = g.items.find((i) => i.key === key)
    if (item) return item.hidden ? item.label : fallback
  }
  for (const g of NAV_RETIRED) {
    const item = g.items.find((i) => i.key === key)
    if (item) return item.label
  }
  return fallback
}

export function navOf(key: ScreenKey): { group: NavGroup; item: NavItem } {
  for (const g of [...NAV, ...NAV_RETIRED]) {
    const item = g.items.find((i) => i.key === key)
    if (item) return { group: g, item }
  }
  return { group: NAV[0], item: NAV[0].items[0] }
}

/* ───────────────────────── 기초평가 항목 ───────────────────────── */

export interface ScaleOption {
  label: string
  score: number
}
export interface ScaleItem {
  id: string
  label: string
  options: ScaleOption[]
}

export const FALL_ITEMS: ScaleItem[] = [
  {
    id: 'age',
    label: '연령',
    options: [
      { label: '65세 미만', score: 0 },
      { label: '65~74세', score: 1 },
      { label: '75~84세', score: 2 },
      { label: '85세 이상', score: 3 },
    ],
  },
  {
    id: 'mental',
    label: '정신상태',
    options: [
      { label: '명료', score: 0 },
      { label: '경도 혼동', score: 1 },
      { label: '혼동·섬망', score: 2 },
    ],
  },
  {
    id: 'bowel',
    label: '배변상태',
    options: [
      { label: '정상', score: 0 },
      { label: '가끔 실금', score: 1 },
      { label: '자주 실금·도뇨', score: 2 },
    ],
  },
  {
    id: 'history',
    label: '낙상경험',
    options: [
      { label: '없음', score: 0 },
      { label: '1회', score: 1 },
      { label: '2회 이상', score: 2 },
    ],
  },
  {
    id: 'activity',
    label: '활동상태',
    options: [
      { label: '보행 가능', score: 0 },
      { label: '부축 필요', score: 1 },
      { label: '와상·휠체어', score: 2 },
    ],
  },
  {
    id: 'gait',
    label: '걸음걸이',
    options: [
      { label: '정상', score: 0 },
      { label: '불안정', score: 1 },
      { label: '매우 불안정', score: 2 },
    ],
  },
  {
    id: 'drug',
    label: '약물복용',
    options: [
      { label: '없음', score: 0 },
      { label: '1~2종', score: 1 },
      { label: '3종 이상', score: 2 },
    ],
  },
]

export const BRADEN_ITEMS: ScaleItem[] = [
  {
    id: 'sense',
    label: '감각 인지',
    options: [
      { label: '완전 손상', score: 1 },
      { label: '매우 제한', score: 2 },
      { label: '약간 제한', score: 3 },
      { label: '손상 없음', score: 4 },
    ],
  },
  {
    id: 'moist',
    label: '습기',
    options: [
      { label: '항상 축축', score: 1 },
      { label: '자주 축축', score: 2 },
      { label: '가끔 축축', score: 3 },
      { label: '거의 없음', score: 4 },
    ],
  },
  {
    id: 'activ',
    label: '활동',
    options: [
      { label: '와상', score: 1 },
      { label: '의자 생활', score: 2 },
      { label: '가끔 보행', score: 3 },
      { label: '자주 보행', score: 4 },
    ],
  },
  {
    id: 'move',
    label: '움직임',
    options: [
      { label: '전혀 없음', score: 1 },
      { label: '매우 제한', score: 2 },
      { label: '약간 제한', score: 3 },
      { label: '완전 자유', score: 4 },
    ],
  },
  {
    id: 'nutri',
    label: '영양',
    options: [
      { label: '매우 부족', score: 1 },
      { label: '불충분', score: 2 },
      { label: '적절', score: 3 },
      { label: '우수', score: 4 },
    ],
  },
  {
    id: 'friction',
    label: '마찰·전단',
    options: [
      { label: '문제 있음', score: 1 },
      { label: '잠재적 문제', score: 2 },
      { label: '문제 없음', score: 3 },
    ],
  },
]

export const COG_ITEMS: ScaleItem[] = [
  {
    id: 'time',
    label: '시간 지남력',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
    ],
  },
  {
    id: 'place',
    label: '장소 지남력',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
    ],
  },
  {
    id: 'reg',
    label: '기억 등록',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
    ],
  },
  {
    id: 'recall',
    label: '기억 회상',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
    ],
  },
  {
    id: 'attention',
    label: '주의 집중',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
      { label: '4점', score: 4 },
      { label: '5점', score: 5 },
    ],
  },
  {
    id: 'language',
    label: '언어 기능',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
      { label: '4점', score: 4 },
      { label: '5점', score: 5 },
      { label: '6점', score: 6 },
    ],
  },
  {
    id: 'space',
    label: '시공간 구성',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
      { label: '4점', score: 4 },
    ],
  },
  {
    id: 'judge',
    label: '판단력',
    options: [
      { label: '0점', score: 0 },
      { label: '1점', score: 1 },
      { label: '2점', score: 2 },
      { label: '3점', score: 3 },
    ],
  },
]

/* ───────────────────────── 욕구사정 11개 영역 ───────────────────────── */

export interface NeedSection {
  id: string
  label: string
  hint: string
  items: string[]
}

export const NEED_SECTIONS: NeedSection[] = [
  {
    id: 'nutrition',
    label: '영양상태',
    hint: '식사형태·저작·연하·식사량·체중 변화',
    items: ['저작곤란', '연하곤란', '식사량 감소', '편식', '체중 감소', '식사 도움 필요', '경관영양', '특별식이 필요'],
  },
  {
    id: 'oral',
    label: '구강상태',
    hint: '틀니·치아·구강건조·구강 위생',
    items: ['틀니 착용', '치아 상실', '구강건조', '칫솔질 도움 필요', '구강 통증', '잇몸 출혈'],
  },
  {
    id: 'disease',
    label: '질병상태',
    hint: '주요 질환·투약·최근 진료',
    items: ['고혈압', '당뇨', '치매', '뇌졸중', '관절염', '욕창', '신부전', '만성 폐질환'],
  },
  {
    id: 'body',
    label: '신체상태',
    hint: '거동·낙상·압력손상·통증·배설',
    items: ['거동 제한', '낙상 위험', '압력 손상 위험', '통증', '부종', '실금', '변비'],
  },
  {
    id: 'cognition',
    label: '인지상태',
    hint: '기억·지남력·판단력·정서',
    items: ['기억력 저하', '지남력 저하', '판단력 저하', '반복 질문', '배회', '우울 정서'],
  },
  {
    id: 'comm',
    label: '의사소통',
    hint: '청력·시력·표현·발음',
    items: ['청력 저하', '시력 저하', '표현 어려움', '발음 곤란', '의사표현 도움 필요'],
  },
  {
    id: 'family',
    label: '가족 및 환경',
    hint: '보호자·면회·생활실 적응',
    items: ['가족 면회 저조', '보호자 의견 조율 필요', '퇴소 희망', '생활실 적응 어려움'],
  },
  {
    id: 'resource',
    label: '자원이용',
    hint: '의료 연계·지역사회 서비스·복지용구',
    items: ['의료기관 연계', '지역사회 서비스', '복지용구 사용', '병원 동행 필요'],
  },
  {
    id: 'rehab',
    label: '재활상태',
    hint: '관절운동·보행·ADL',
    items: ['관절 운동 필요', '보행 훈련 필요', '일상동작 훈련 필요', '작업치료 필요'],
  },
  {
    id: 'wish',
    label: '주관적 욕구',
    hint: '본인·보호자가 말한 바람',
    items: ['외출 욕구', '프로그램 참여 욕구', '종교 활동', '가족 만남 욕구'],
  },
  {
    id: 'summary',
    label: '총평',
    hint: '종합 소견과 급여 방향',
    items: [],
  },
]

/* ───────────────────────── 요양급여 제공기록지 행(별지 제16호서식) ───────────────────────── */

export type CareSection = '신체활동 지원' | '인지관리 및 의사소통' | '건강 및 간호관리' | '기능회복훈련'

export const CARE_SECTIONS: { key: string; label: CareSection; note: string }[] = [
  { key: 'body', label: '신체활동 지원', note: '세면·구강청결·머리감기·몸단장·옷 갈아입기 도움 · 목욕 · 식사 · 체위변경 · 화장실이용 · 이동 · 산책' },
  { key: 'cog', label: '인지관리 및 의사소통', note: '인지관리지원 · 의사소통도움(말벗·격려)' },
  { key: 'health', label: '건강 및 간호관리', note: '혈압·체온 · 건강관리 · 간호관리 · 응급서비스' },
  { key: 'func', label: '기능회복훈련', note: '신체·인지기능향상 프로그램 · 일상생활동작훈련 · 인지·정신기능훈련 · 물리(작업)치료' },
]

export interface CareRow {
  key: string
  label: string
  section: CareSection
  /** mark: ✓/● 토글 · text: 자유 입력 · count: 회수 · special: 전용 편집기 */
  kind: 'mark' | 'text' | 'count' | 'special'
  unit?: string
  placeholder?: string
}

export const CARE_ROWS: CareRow[] = [
  { key: 'body', label: '세면, 구강청결, 머리감기, 몸단장, 옷 갈아입기 도움 등', section: '신체활동 지원', kind: 'mark' },
  { key: 'bath', label: '목   욕', section: '신체활동 지원', kind: 'mark' },
  /* 2026-12-09 — 한 줄에 묶여 있던 「식사 종류 / 섭취량」을 두 줄로 나눴다.
   *  저장 키는 그대로 texts.mealKind · texts.intake라 예전 저장본·2-2·2-8과 계속 맞는다. */
  { key: 'mealKind', label: '식사 종류', section: '신체활동 지원', kind: 'special' },
  { key: 'intake', label: '섭취량', section: '신체활동 지원', kind: 'special' },
  { key: 'position', label: '체위변경 (2시간마다)', section: '신체활동 지원', kind: 'mark' },
  { key: 'toilet', label: '화장실이용하기 (기저귀 교환)', section: '신체활동 지원', kind: 'count', unit: '회' },
  { key: 'move', label: '이동도움 및 신체기능유지·증진', section: '신체활동 지원', kind: 'mark' },
  { key: 'walk', label: '산책(외출) 동행', section: '신체활동 지원', kind: 'special' },
  { key: 'cog', label: '인지관리지원', section: '인지관리 및 의사소통', kind: 'mark' },
  { key: 'talk', label: '의사소통도움 등 말벗, 격려', section: '인지관리 및 의사소통', kind: 'mark' },
  { key: 'vitals', label: '혈압 / 체온', section: '건강 및 간호관리', kind: 'special' },
  { key: 'healthMin', label: '건강관리', section: '건강 및 간호관리', kind: 'count', unit: '분' },
  { key: 'nurseMin', label: '간호관리', section: '건강 및 간호관리', kind: 'count', unit: '분' },
  { key: 'emergency', label: '기타 (응급서비스)', section: '건강 및 간호관리', kind: 'mark' },
  { key: 'program', label: '신체·인지기능향상 프로그램', section: '기능회복훈련', kind: 'text', placeholder: '프로그램명' },
  { key: 'adl', label: '신체기능, 기본동작, 일상생활동작훈련', section: '기능회복훈련', kind: 'mark' },
  { key: 'cogTrain', label: '인지·정신기능훈련', section: '기능회복훈련', kind: 'mark' },
  { key: 'therapy', label: '물리(작업)치료', section: '기능회복훈련', kind: 'mark' },
]

/** 식사 종류·섭취량 (기록지 상단 식이형태 및 섭취량)
 *  2026-12-09 사용자 지시 — 법정 서식의 네 번째 칸 X(미섭취) 대신 「기타」를 둔다.
 *  거부·금식처럼 못 먹은 사유는 같은 영역 「특이사항」 칸에 적는다. */
export const MEAL_KINDS = ['1 일반식', '2 죽', '3 유동식(튜브양공급식)', '4 보충식']
export const INTAKE_LEVELS = ['1', '1/2 이상', '1/2 미만', '기타']
/** 산책(외출) 동행 구분 */
export const WALK_KINDS = ['산책', '외출']

/* ───────────────────────── 간호기록지(수급자 건강관리 기록) 행 ───────────────────────── */

export type NurseGroup = '건강관리' | '피부' | '배설' | '호흡' | '통증' | '안전'

export interface NurseRow {
  key: string
  label: string
  group: NurseGroup
  kind: 'text' | 'cycle'
  options?: string[]
  unit?: string
  placeholder?: string
}

export const NURSE_GROUPS: NurseGroup[] = ['건강관리', '피부', '배설', '호흡', '통증', '안전']

export const NURSE_ROWS: NurseRow[] = [
  { key: 'bp', label: '혈압', group: '건강관리', kind: 'text', unit: 'mmHg', placeholder: '120/80' },
  { key: 'pulse', label: '맥박', group: '건강관리', kind: 'text', unit: '회/분' },
  { key: 'temp', label: '체온', group: '건강관리', kind: 'text', unit: '℃' },
  { key: 'breath', label: '호흡', group: '건강관리', kind: 'text', unit: '회/분' },
  { key: 'weight', label: '체중', group: '건강관리', kind: 'text', unit: 'kg' },
  { key: 'sugarPre', label: '당뇨(식전)', group: '건강관리', kind: 'text', unit: 'mg/dl' },
  { key: 'sugarPost', label: '당뇨(식후)', group: '건강관리', kind: 'text', unit: 'mg/dl' },
  { key: 'position', label: '체위변경 관리', group: '피부', kind: 'cycle', options: ['변경 확인', '해당 없음'] },
  { key: 'antiTool', label: '욕창방지 도구', group: '피부', kind: 'cycle', options: ['에어매트', '쿠션', '에어매트·쿠션', '기타'] },
  { key: 'pressure', label: '욕창 여부', group: '피부', kind: 'cycle', options: ['유', '무'] },
  { key: 'woundSite', label: '외상 처치 부위', group: '피부', kind: 'text', placeholder: '부위' },
  { key: 'woundCare', label: '외상 처치 방법', group: '피부', kind: 'cycle', options: ['소독', '연고 도포', '멸균거즈 처치', '습윤밴드 처치', '기타'] },
  { key: 'foleyUse', label: '유치도뇨관 유무', group: '배설', kind: 'cycle', options: ['유', '무'] },
  { key: 'foleyCare', label: '유치도뇨관 관리', group: '배설', kind: 'cycle', options: ['소독', '교체'] },
  { key: 'urine', label: '소   변', group: '배설', kind: 'text', unit: '회' },
  { key: 'stool', label: '대   변', group: '배설', kind: 'text', unit: '회' },
  { key: 'bowel', label: '배변양상', group: '배설', kind: 'cycle', options: ['양호', '변비', '설사/묽은 변', '기타'] },
  { key: 'suction', label: '흡인 실시', group: '호흡', kind: 'text', unit: '회' },
  { key: 'oxygen', label: '산소공급', group: '호흡', kind: 'cycle', options: ['유', '무'] },
  { key: 'oxygenL', label: '산소량', group: '호흡', kind: 'text', unit: 'L' },
  { key: 'painSite', label: '통증 부위', group: '통증', kind: 'text', placeholder: '부위' },
  { key: 'painCare', label: '통증 처치방법', group: '통증', kind: 'cycle', options: ['온찜질', '냉찜질', '파스부착·도포', '기타'] },
  { key: 'restraint', label: '억제대 사용', group: '안전', kind: 'cycle', options: ['유', '무'] },
  { key: 'otherRestraint', label: '기타 신체제재', group: '안전', kind: 'text', placeholder: '내용' },
]

/** 기록지 머리말 수급자 상태 항목 */
export const CARE_CONDITIONS = [
  '와상',
  '준와상',
  '자립',
  '치매',
  '중풍',
  '고혈압',
  '당뇨',
  '관절염',
  '기관지절개관',
  '틀니(부분/전체)',
  '비위관(L-tube)',
  '고정소변배출관(유치도뇨관)',
  '방광루',
  '요루',
  '장루',
  '기저귀',
  '욕창',
]

/* ───────────────────────── 직원 권한 ───────────────────────── */

export const PERM_TREE: { group: string; items: string[] }[] = [
  { group: '수급자관리', items: ['수급자 정보', '기초평가', '상담일지', '급여제공계획', '결과평가'] },
  { group: '요양급여', items: ['제공기록', '식사·간식 기록'] },
  { group: '간호급여', items: ['간호일지', '투약관리', '비위관·도뇨관'] },
  { group: '프로그램', items: ['프로그램 기록'] },
  { group: '직원·근무', items: ['직원 정보관리', '근무일정표', '교육일지'] },
  { group: '평가·출력', items: ['평가항목', '양식 출력'] },
  { group: '부가서비스', items: ['문자발송', '보호자 앱'] },
]

export const ALL_PERMS = PERM_TREE.flatMap((g) => g.items)

export const ROLE_PRESETS: { role: string; perms: string[] }[] = [
  {
    role: '시설장',
    perms: [...ALL_PERMS],
  },
  {
    role: '시설장',
    perms: ALL_PERMS.filter((p) => p !== '직원 정보관리' || true),
  },
  {
    role: '간호조무사',
    perms: ['수급자 정보', '기초평가', '간호일지', '투약관리', '비위관·도뇨관', '제공기록', '평가항목', '양식 출력'],
  },
  {
    role: '요양보호사',
    perms: ['수급자 정보', '제공기록', '식사·간식 기록', '상담일지', '프로그램 기록'],
  },
  {
    role: '사회복지사',
    perms: ['수급자 정보', '기초평가', '상담일지', '급여제공계획', '결과평가', '프로그램 기록', '평가항목'],
  },
  {
    role: '물리치료사',
    perms: ['수급자 정보', '양식 출력'],
  },
  {
    role: '조리원',
    perms: ['식사·간식 기록'],
  },
  {
    role: '운전원',
    perms: ['수급자 정보'],
  },
]

export const STAFF_ROLES = ['대표', '시설장', '사회복지사', '간호조무사', '물리치료사', '요양보호사', '조리원', '운전원']

/* ───────────────────────── 교육 ───────────────────────── */

export const EDU_TYPES = [
  { kind: '노인인권 및 학대예방', freq: '분기 1회', cycle: '분기' },
  { kind: '재난상황 대응훈련', freq: '연 1회', cycle: '연' },
  { kind: '구강건강 교육', freq: '반기 1회', cycle: '반기' },
  { kind: '직무스트레스 해소', freq: '연 1회', cycle: '연' },
  { kind: '임종돌봄 교육', freq: '연 1회', cycle: '연' },
  /* 법정 의무교육 — 미실시면 평가·행정점검에서 감점 */
  { kind: '개인정보보호 교육', freq: '연 1회', cycle: '연' },
  { kind: '성희롱 예방교육', freq: '연 1회', cycle: '연' },
  { kind: '아동학대 신고의무자 교육', freq: '연 1회', cycle: '연' },
  { kind: '장애인학대 신고의무자 교육', freq: '연 1회', cycle: '연' },
  { kind: '감염병 예방교육', freq: '연 1회', cycle: '연' },
]

/* ───────────────────────── 프로그램 ───────────────────────── */

export const PROGRAMS: { id: string; name: string; type: string; minutes: number; place: string; lead: string; prep: string }[] = [
  { id: 'p1', name: '인지 자극 회상요법', type: '인지', minutes: 40, place: '프로그램실', lead: '직7', prep: '회상 사진카드' },
  { id: 'p2', name: '실버 체조', type: '신체', minutes: 30, place: '중앙홀', lead: '직4', prep: '의자·체조밴드' },
  { id: 'p3', name: '음악 활동(노래교실)', type: '정서', minutes: 40, place: '프로그램실', lead: '직5', prep: '가사판' },
  { id: 'p4', name: '미술 활동(색칠공부)', type: '정서', minutes: 40, place: '프로그램실', lead: '직6', prep: '도안·색연필' },
  { id: 'p5', name: '공예 활동(클레이)', type: '인지', minutes: 50, place: '프로그램실', lead: '직7', prep: '클레이' },
  { id: 'p6', name: '가족 교류 프로그램', type: '사회', minutes: 60, place: '중앙홀', lead: '직2', prep: '다과' },
  { id: 'p7', name: '기능회복훈련(보행)', type: '기능회복', minutes: 30, place: '복도', lead: '직6', prep: '보행보조기' },
  { id: 'p8', name: '원예 활동', type: '정서', minutes: 40, place: '야외정원', lead: '직4', prep: '화분·모종' },
]

/* ───────────────────────── 평가항목 (10-10) ───────────────────────── */

export type EvalSource =
  | 'needs'
  | 'plan'
  | 'result'
  | 'counsel'
  | 'program'
  | 'programPlan'
  | 'edu'
  | 'eduHealth'
  | 'insurance'
  | 'pressure'
  | 'tube'
  | 'nurse'
  | 'meal'
  | 'bath'
  | 'basic'
  | 'menu'
  | 'thera'
  | 'none'

export interface EvalRow {
  tab: '수급자' | '직원' | '기관운영'
  no: string
  title: string
  check: string
  period: string
  menu: string
  menuKey?: ScreenKey
  output: string
  source: EvalSource
}

export const EVAL_ROWS: EvalRow[] = [
  // 수급자
  {
    tab: '수급자',
    no: '13',
    title: '참여 강화',
    check: '수급자별 프로그램 참여 기록과 그룹 편성 확인',
    period: '분기 1회',
    menu: '5-2',
    menuKey: 'progRec',
    output: '참여프로그램 리포트',
    source: 'program',
  },
  {
    tab: '수급자',
    no: '14',
    title: '가족·지역사회 교류',
    check: '가족 면회·교류 프로그램 운영 기록',
    period: '분기 1회',
    menu: '5-2',
    menuKey: 'progRec',
    output: '프로그램 운영기록지',
    source: 'program',
  },
  {
    tab: '수급자',
    no: '23',
    title: '통합적 사정',
    check: '욕구사정 11개 영역과 판단근거 작성',
    period: '연 1회',
    menu: '1-1-4',
    menuKey: 'assess',
    output: '욕구사정 기록지',
    source: 'needs',
  },
  {
    tab: '수급자',
    no: '24',
    title: '급여제공계획',
    check: '사정 후 30일 내 계획 수립·통보·동의',
    period: '연 1회',
    menu: '1-1-5',
    menuKey: 'plan',
    output: '급여제공계획서',
    source: 'plan',
  },
  {
    tab: '수급자',
    no: '27',
    title: '욕창 관리',
    check: '욕창 위험도 평가·예방·간호 기록',
    period: '월 1회',
    menu: '3-1',
    menuKey: 'nurse',
    output: '체위변경·욕창예방 기록지',
    source: 'pressure',
  },
  {
    tab: '수급자',
    no: '28',
    title: '투약 관리',
    check: '투약 관리대장·확인 서명',
    period: '월 1회',
    menu: '3-1',
    menuKey: 'nurse',
    output: '투약제공 리포트',
    source: 'nurse',
  },
  {
    tab: '수급자',
    no: '33',
    title: '급여제공 결과평가',
    check: '반기 1회 평가와 계획 반영',
    period: '반기 1회',
    menu: '1-1-6',
    menuKey: 'result',
    output: '결과평가서',
    source: 'result',
  },
  {
    tab: '수급자',
    no: '39',
    title: '식사(간식) 제공',
    check: '식사량·식사형태·선호도 반영 기록',
    period: '월 1회',
    menu: '2-2',
    menuKey: 'care-diet',
    output: '식이형태 및 섭취량',
    source: 'meal',
  },
  // 직원
  {
    tab: '직원',
    no: '4',
    title: '직원 교육',
    check: '인권·재난·구강·직무·임종 교육일지와 서명목록',
    period: '분기 1회',
    menu: '5-6',
    menuKey: 'edu',
    output: '교육 기록지·서명목록',
    source: 'edu',
  },
  {
    tab: '직원',
    no: '5',
    title: '직원 건강관리',
    check: '건강검진·근골격계 유소견자 관리',
    period: '연 1회',
    menu: '5-6',
    menuKey: 'edu',
    output: '근골격계 증상조사표',
    source: 'eduHealth',
  },
  {
    tab: '직원',
    no: '6',
    title: '직원 권익 향상',
    check: '근로계약·4대보험 가입 증명',
    period: '연 1회',
    menu: '5-1',
    menuKey: 'staff',
    output: '4대보험 가입증명원',
    source: 'insurance',
  },
  // 기관운영
  {
    tab: '기관운영',
    no: '1',
    title: '운영규정',
    check: '운영규정·개정 이력·게시',
    period: '연 1회',
    menu: '7-1',
    output: '운영규정집',
    source: 'none',
  },
  {
    tab: '기관운영',
    no: '2',
    title: '사업계획',
    check: '연간 사업계획 수립·운영위원회 보고',
    period: '연 1회',
    menu: '5-3',
    output: '사업계획서',
    source: 'none',
  },
  {
    tab: '기관운영',
    no: '3',
    title: '운영위원회',
    check: '분기 1회 회의록과 위원 서명',
    period: '분기 1회',
    menu: '5-5',
    output: '회의록(서명 포함)',
    source: 'none',
  },
  {
    tab: '기관운영',
    no: '9',
    title: '환경 위생',
    check: '일상소독·위생점검 일지',
    period: '반기 1회',
    menu: '5-2',
    output: '위생점검일지',
    source: 'none',
  },
  {
    tab: '기관운영',
    no: '10',
    title: '낙상 환경 점검',
    check: '조명·미끄럼·손잡이 등 환경 점검',
    period: '반기 1회',
    menu: '5-2',
    output: '낙상환경 점검표',
    source: 'none',
  },
  {
    tab: '기관운영',
    no: '11',
    title: '재난 대응',
    check: '재난 대응훈련 실시·평가',
    period: '연 1회',
    menu: '5-6',
    menuKey: 'edu',
    output: '재난훈련 기록지',
    source: 'edu',
  },
  {
    tab: '기관운영',
    no: '17',
    title: '노인인권 보호',
    check: '인권 교육·학대 예방 점검',
    period: '분기 1회',
    menu: '5-6',
    menuKey: 'edu',
    output: '인권교육 기록지',
    source: 'edu',
  },
  {
    tab: '기관운영',
    no: '20',
    title: '응급상황 대응',
    check: '응급 발생 시 기록·이송 절차',
    period: '필요시',
    menu: '3-1',
    menuKey: 'nurse',
    output: '응급상황 기록지',
    source: 'nurse',
  },
  {
    tab: '기관운영',
    no: '25',
    title: '구강 관리',
    check: '월 1회 구강 상태 점검',
    period: '반기 1회',
    menu: '3-1',
    menuKey: 'nurse',
    output: '구강점검 기록지',
    source: 'nurse',
  },
  {
    tab: '기관운영',
    no: '26',
    title: '목욕 제공',
    check: '목욕 일정·제공 기록',
    period: '월 1회',
    menu: '2-5',
    menuKey: 'care-bath',
    output: '목욕도움 리포트',
    source: 'bath',
  },
  {
    tab: '기관운영',
    no: '30',
    title: '프로그램 계획',
    check: '월간 프로그램 계획 수립',
    period: '월 1회',
    menu: '5-1',
    menuKey: 'progPlan',
    output: '프로그램 운영일정',
    source: 'programPlan',
  },
  {
    tab: '기관운영',
    no: '31',
    title: '프로그램 제공',
    check: '계획 대비 제공 기록·일지',
    period: '월 1회',
    menu: '5-2',
    menuKey: 'progRec',
    output: '프로그램 운영기록지',
    source: 'program',
  },
  {
    tab: '기관운영',
    no: '34',
    title: '간호·의료 제공',
    check: '간호일지·진료·투약 연계',
    period: '월 1회',
    menu: '3-1',
    menuKey: 'nurse',
    output: '간호 기록지(월별)',
    source: 'nurse',
  },
  {
    tab: '기관운영',
    no: '35',
    title: '체중 관리',
    check: '월 1회 체중 측정과 5% 변동 관리',
    period: '월 1회',
    menu: '3-1',
    menuKey: 'nurse',
    output: '체중관리 기록지',
    source: 'nurse',
  },
  {
    tab: '기관운영',
    no: '39',
    title: '식사 제공',
    check: '식단표·식사 제공 결과',
    period: '월 1회',
    menu: '4-1',
    menuKey: 'menu',
    output: '주간·월간 식단표',
    source: 'menu',
  },
  {
    tab: '기관운영',
    no: '40',
    title: '만족도 조사',
    check: '수급자·보호자 만족도 조사와 반영',
    period: '연 1회',
    menu: '1-4',
    menuKey: 'counsel',
    output: '만족도 조사 결과',
    source: 'counsel',
  },
]
