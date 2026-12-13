/**
 * 2025년 노인요양공동생활가정 평가 40지표 — 배점·채점기준(만점 컷라인) 원문 데이터
 *  · 근거 : 2025년 평가매뉴얼 209쪽 전수 대조 → 지표별 인포그래픽 40장(documents/ltc-evaluation/infographics)
 *           의 「만점 컷라인 및 채점 기준」·「적용기간」·「케어온 연동」을 그대로 옮겼다.
 *  · 쓰는 곳 : 10-11 평가 서류 → 지표를 펼치면 뜨는 「만점 컷라인」 카드, 상단 「현재 예상 점수」,
 *              그리고 tests/evalRubric.test.ts (배점 합계 100점 자동 검증).
 *  · 점수는 '지표 배점'의 합이 정확히 100점이어야 하고, 각 지표의 기준(rubric) 배점 합도 그 지표 배점과 같아야 한다.
 *    (빌드·테스트에서 어긋나면 바로 실패한다 — evalRubricCheck)
 *
 *  채점 규칙(rule)
 *    fixed  — 기준을 충족하면 배점 전부, 아니면 0. 부분점수는 note에 적은 구간을 따른다.
 *    ratio1 — 수행비율 100% / 75% / 50% / 미만 → 100% / 75% / 50% / 0 (Ⅰ)
 *    ratio2 — 누락 0회 / 1회 / 2회 / 3회 이상 → 100% / 50% / 25% / 0 (Ⅱ)
 *    sample — 수급자 표본의 100% / 75% / 50% 충족 → 100% / 75% / 50% / 0
 *    grade  — 구간별 정해진 점수(접종률 100/90/80%, 치유율 20%, 청구비율 50/30%, 유선 평균)
 *    none   — 공단이 직접 조사·산정해 기관이 만들 서류가 없는 기준
 */

export type RubricRule = 'fixed' | 'ratio1' | 'ratio2' | 'sample' | 'grade' | 'none'

export interface RubricLine {
  /** ① ② ③ … (표본·산식 기준은 '표본'·'산출'처럼 글자로) */
  m: string
  /** 기준 문구 — 매뉴얼 원문을 짧게 줄인 말 */
  t: string
  /** 이 기준의 배점 */
  point: number
  rule: RubricRule
  /** 부분점수·불인정 조건 (매뉴얼 원문의 수치를 숨기지 않고 적는다) */
  note?: string
}

export interface EvalRubric {
  no: number
  /** 지표 배점 */
  score: number
  /** 지표적용기간 — 매뉴얼 표기 그대로 */
  applyFrom: string
  /** 특례 배지 — 전산연계 · 표본 · 산식 · 해당없음 환산 */
  special?: '전산연계' | '표본' | '산식' | '해당없음 환산' | '유선조사'
  lines: RubricLine[]
}

export const EVAL_RUBRIC: EvalRubric[] = [
  {
    no: 1, score: 1, applyFrom: '평가일 기준', special: '전산연계',
    lines: [
      { m: '①', t: '운영규정 11개 항목 모두 마련 + 직원 열람 가능 장소 비치', point: 1, rule: 'fixed', note: '9~10개 충족 0.75점 · 8개 이하 0점' },
    ],
  },
  {
    no: 2, score: 2, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '연도별 사업계획서 — 3분야·6요소·예산(총수입·총지출)', point: 2, rule: 'fixed', note: '3분야·6요소·예산 중 일부 누락 시 부분점수' },
    ],
  },
  {
    no: 3, score: 2, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '종사자 대표 연 1회 이상 참여 + 처우개선 의견 수렴(발언 기록)', point: 0.5, rule: 'fixed' },
      { m: '②', t: '수렴한 의견을 연 1회 이상 반영(영수증·사진·서명부)', point: 0.5, rule: 'fixed' },
      { m: '③', t: '수급자·보호자 대표 반기 1회 이상 참여 + 인권보호교육 보고', point: 1, rule: 'ratio2', note: '서면회의만 인정 불가 — 대면·영상회의' },
    ],
  },
  {
    no: 4, score: 2, applyFrom: '2022.1~평가일', special: '전산연계',
    lines: [
      { m: '①', t: '급여제공지침 등 13개 항목 마련·현장 비치', point: 1, rule: 'fixed', note: '11~12개 0.75점 · 노인인권보호지침·「직원」 인권침해 대응지침은 충족 필수' },
      { m: '②', t: '운영규정 전 직원 연 1회 이상 교육·숙지(면담)', point: 0.5, rule: 'fixed', note: '신규 직원은 급여개시일부터 7일 이내' },
      { m: '③', t: '급여제공지침 전 직원 연 1회 이상 교육·숙지(면담)', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 5, score: 5, applyFrom: '2022.1~평가일', special: '전산연계',
    lines: [
      { m: '①', t: '전 직원 결핵검진 포함 건강검진(5영역) 매년 — EDI 확인', point: 2, rule: 'grade', note: '검진율 85% 이상 1.5점' },
      { m: '②', t: '직무스트레스 해소 프로그램 연 1회 이상', point: 1, rule: 'fixed', note: '회식만 한 경우 불인정' },
      { m: '③', t: '근골격계 질환 검사 연 1회 이상(일자·자료·대상자명)', point: 0.5, rule: 'fixed' },
      { m: '④', t: '근골격계 증상자 조치 기록', point: 0.5, rule: 'fixed' },
      { m: '⑤', t: '전동침대 구비(현장)', point: 0.5, rule: 'fixed' },
      { m: '⑥', t: '목욕(또는 이동) 리프트 구비(현장)', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 6, score: 4, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '5대 보험 가입 + 사업개시월~평가일 체납 없음', point: 1, rule: 'fixed', note: '미납 1건만 있어도 0점' },
      { m: '②', t: '직전 정기평가 가산금 50% 이상 처우개선 사용', point: 1, rule: 'fixed' },
      { m: '③', t: '직원 복지제도 운영(면담)', point: 1, rule: 'fixed' },
      { m: '④', t: '고충처리절차를 알고 적절한 조치를 받음(면담)', point: 1, rule: 'fixed' },
    ],
  },
  {
    no: 7, score: 2, applyFrom: '공고월 다음 달~평가일',
    lines: [
      { m: '①', t: '폭언·폭행·성희롱 예방 포스터(스티커) 게시', point: 0.5, rule: 'fixed', note: '다층 건물은 각 층 게시' },
      { m: '②', t: '직원·수급자 상호존중 포스터 게시', point: 0.5, rule: 'fixed' },
      { m: '③', t: '모든 수급자(보호자)에게 급여개시일까지 예방·상호존중 안내', point: 0.5, rule: 'fixed' },
      { m: '④', t: '「직원」 인권침해대응지침 숙지(면담)', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 8, score: 1, applyFrom: '항목별 상이(①~⑥)', special: '전산연계',
    lines: [
      { m: '①', t: '연간 인건비 지출비율 준수(전산)', point: 0.2, rule: 'fixed' },
      { m: '②', t: '치매전담실 운영(전산) — 공동생활가정 미운영 시 0점', point: 0.2, rule: 'fixed' },
      { m: '③', t: '경영실태조사 참여·자료 제출', point: 0.2, rule: 'fixed', note: '2021.12~2024.12 실적' },
      { m: '④', t: '인권 지킴이 사업 참여(지자체 신청·방문)', point: 0.2, rule: 'fixed', note: '교육 수강만은 불인정' },
      { m: '⑤', t: '친환경(ESG) 경영 노력', point: 0.1, rule: 'fixed' },
      { m: '⑥', t: '요양보호사 보수교육 참여 지원', point: 0.1, rule: 'fixed', note: '2024.4~평가종료월' },
    ],
  },
  {
    no: 9, score: 3, applyFrom: '평가일 기준',
    lines: [
      { m: '①', t: '안전한 실내환경 — 출입구·주방 잠금, 유리문 충돌방지', point: 1, rule: 'fixed', note: '잠금장치 1곳만 없어도 0점' },
      { m: '②', t: '환기수칙에 따른 환기 + 실내환기 일일 점검표', point: 1, rule: 'fixed' },
      { m: '③', t: '쾌적한 환경 — 온도·습도·냄새·청결', point: 0.5, rule: 'fixed' },
      { m: '④', t: '안내표지판·층별 위치도·피난안내도', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 10, score: 3, applyFrom: '평가일 기준',
    lines: [
      { m: '①', t: '복도·목욕실·세면대·변기 주위 안전손잡이', point: 0.6, rule: 'fixed' },
      { m: '②', t: '미끄럼방지 + 낙상주의·고위험자 안내표지', point: 0.6, rule: 'fixed' },
      { m: '③', t: '턱·적재물 제거(침실·거실·프로그램실·목욕실·화장실·식당)', point: 0.6, rule: 'fixed' },
      { m: '④', t: '휠체어 이동공간 확보', point: 0.6, rule: 'fixed' },
      { m: '⑤', t: '직원이 침대↔휠체어·바닥↔휠체어 이동방법 시연', point: 0.6, rule: 'fixed' },
    ],
  },
  {
    no: 11, score: 2, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '매뉴얼 + 훈련실시 자료(일자·시간·장소·참가자·내용·사진) 연 1회 이상', point: 1, rule: 'ratio2', note: '교육·소화기 시연만으로는 불인정' },
      { m: '②', t: '직원이 대응방법·담당역할·대피경로 숙지 + 소화기 시연', point: 1, rule: 'fixed', note: '표본 평균 0.75점 미만이면 불인정' },
    ],
  },
  {
    no: 12, score: 3, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '소화·경보설비 갖추고 매월 점검(일자·내용·점검자)', point: 0.8, rule: 'ratio1' },
      { m: '②', t: '소방시설 작동기능점검 연 1회 이상', point: 0.7, rule: 'ratio2' },
      { m: '③', t: '전기·가스설비 안전점검 연 1회(전기안전공사·가스공사·법적 대행업체)', point: 0.7, rule: 'ratio2', note: '선임 안전관리자 점검은 불인정' },
      { m: '④', t: '전기·가스설비 매월 점검(일자·내용·점검자)', point: 0.8, rule: 'ratio1' },
    ],
  },
  {
    no: 13, score: 3, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '모든 수급자(보호자) 반기 1회 + 신규는 4주간 주 1회 상담', point: 1, rule: 'ratio1', note: '상담 6요소(일자·직원·방법·대상자·관계·내용) 누락은 감점' },
      { m: '②', t: '상담 의견을 연 1회 이상 급여에 반영', point: 1, rule: 'fixed', note: '부분점수 적용' },
      { m: '③', t: '반기 1회 이상 보호자 소통(소식지·SNS·정기회의)', point: 0.5, rule: 'ratio2' },
      { m: '④', t: '수급자가 요구사항을 부담 없이 표현(면담)', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 14, score: 3, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '가족·지역주민이 내방해 참여하는 프로그램 반기 1회 이상', point: 1.5, rule: 'ratio2' },
      { m: '②', t: '수급자의 지역사회 행사 연 1회 이상 참여', point: 1.5, rule: 'ratio2', note: '참여 인원 제한 없음' },
    ],
  },
  {
    no: 15, score: 3, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '침상마다 커튼·개인물건 보관함·남실/여실 구분', point: 0.5, rule: 'fixed', note: '커튼 1개만 없어도 0점' },
      { m: '②', t: '개인정보 자료 적정 관리(보관함 잠금 등)', point: 0.5, rule: 'fixed' },
      { m: '③', t: 'CCTV 내부관리계획 + 영상정보 열람대장', point: 1, rule: 'fixed' },
      { m: '④', t: 'CCTV 내부관리계획 전 직원 연 1회 이상 교육', point: 1, rule: 'fixed' },
    ],
  },
  {
    no: 16, score: 1, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '야간점검일지 매일 2회 이상(일자·시간·상태·안전점검·점검자·특이사항)', point: 1, rule: 'ratio1', note: '75% 0.75점 · 50% 0.5점 · 특이사항 공란은 작성 누락' },
    ],
  },
  {
    no: 17, score: 1, applyFrom: '평가일 기준',
    lines: [
      { m: '①', t: '급여이용 정보 8종을 공개된 장소에 게시', point: 0.5, rule: 'fixed' },
      { m: '②', t: '공단 홈페이지 게시 항목 등록·변경 시 수정', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 18, score: 3, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '입소 시 인권보호지침 제공 + 학대신고·예방 정보 게시·수록', point: 0.5, rule: 'fixed' },
      { m: '②', t: '노인 인권·학대예방 활동(포스터·현수막·영상)', point: 0.5, rule: 'fixed' },
      { m: '③', t: '전 직원 노인 인권·학대예방 교육 분기 1회 이상', point: 1, rule: 'ratio2', note: '교육일시·강사·내용·방법·참석 서명' },
      { m: '④', t: '신체제한 시 가족 통지 + 8요소 기록', point: 1, rule: 'fixed', note: '일괄 동의서는 통지로 불인정' },
    ],
  },
  {
    no: 19, score: 2, applyFrom: '공고월 다음 달~평가일',
    lines: [
      { m: '①', t: '시설장이 모든 급여제공직원에게 임종돌봄 교육 연 1회 이상 대면', point: 1, rule: 'fixed', note: '교육일시·장소·교육자·내용·참석자명 모두 필요' },
      { m: '②', t: '보호자(수급자)에게 연명의료결정 제도 안내', point: 0.5, rule: 'fixed' },
      { m: '③', t: '임종·감염병 상황을 위한 별도 공간 마련(특별침실 활용 인정)', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 20, score: 2, applyFrom: '평가일 기준',
    lines: [
      { m: '①', t: '응급의료기기 구비·적정 관리(산소·흡인기·기도확보장치 등)', point: 0.5, rule: 'fixed' },
      { m: '②', t: '응급 알림장치 침실·화장실(칸마다)·목욕실 각 1개 이상 정상 작동', point: 0.5, rule: 'fixed', note: '목걸이형은 위치확인 불가로 불인정' },
      { m: '③', t: '직원이 응급상황 대응방법 숙지·적절한 대처(면담)', point: 1, rule: 'fixed', note: '표본 평균 0.75점 미만이면 불인정' },
    ],
  },
  {
    no: 21, score: 2, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '간호비품 소독·청결 관리 + 일회용 비품 대장', point: 0.6, rule: 'fixed' },
      { m: '②', t: '분기 1회 이상 실내·외 전문소독(계약서·증명서·지출내역)', point: 0.7, rule: 'ratio2' },
      { m: '③', t: '감염병 대응체계 수립 + 발생 시 적절한 조치', point: 0.7, rule: 'fixed' },
    ],
  },
  {
    no: 22, score: 2, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '모든 수급자 결핵검진 포함 건강진단 연 1회 이상', point: 1, rule: 'fixed', note: '1명 누락만으로도 0점' },
      { m: '②', t: '신규 수급자는 급여개시 전 건강진단(입소일 포함 30일 이내)', point: 1, rule: 'fixed' },
    ],
  },
  {
    no: 23, score: 2, applyFrom: '2022.1~평가일', special: '표본',
    lines: [
      { m: '표본', t: '수급자 표본 모두 욕구사정·낙상·욕창·인지 위험도 연 1회 이상', point: 2, rule: 'sample', note: '표본 75% 1.5점 · 50% 1점 · 50% 미만 0점' },
    ],
  },
  {
    no: 24, score: 2, applyFrom: '2022.1~평가일', special: '표본',
    lines: [
      { m: '표본', t: '수급자 표본 모두 계획·통보·제공·변경 기록 확인', point: 2, rule: 'sample', note: '표본 75% 1.5점 · 50% 1점' },
    ],
  },
  {
    no: 25, score: 2, applyFrom: '공고월 다음 달~평가일',
    lines: [
      { m: '①', t: '급여제공직원 구강건강 교육 반기 1회 이상', point: 0.5, rule: 'ratio2' },
      { m: '②', t: '개별 구강관리 도구 위생 관리(현장)', point: 0.5, rule: 'fixed' },
      { m: '③', t: '구강상태 문제 수급자 조치 기록', point: 1, rule: 'fixed' },
    ],
  },
  {
    no: 26, score: 4, applyFrom: '공고월 다음 달~평가일',
    lines: [
      { m: '①', t: '모든 수급자 월 4회 목욕 + 전·후 상태 관찰·기록(주 1회 이상 전제)', point: 3, rule: 'fixed', note: '월 3회면 ① 0점 — 입·퇴소·외박은 관련자료로 예외 인정' },
      { m: '②', t: '모든 수급자 월 5회 이상 목욕 + 전·후 상태 관찰·기록', point: 1, rule: 'fixed', note: '2월·명절 포함 월은 ① 충족 시 ② 예외 인정' },
    ],
  },
  {
    no: 27, score: 4, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '욕창 위험 수급자 위험도 분기 1회 이상 파악(Braden 18점 이하)', point: 0.5, rule: 'fixed' },
      { m: '②', t: '욕창 있거나 위험한 수급자에게 예방 보조도구 제공(현장)', point: 0.5, rule: 'fixed' },
      { m: '③', t: '위험·고위험 수급자를 알고 예방방법 숙지(면담)', point: 0.5, rule: 'fixed' },
      { m: '④', t: '고위험(Braden 12점 이하) 욕창발생 1일 1회 이상 관찰·기록', point: 0.5, rule: 'ratio1' },
      { m: '⑤', t: '욕창 있거나 위험한 수급자 최소 2시간(수면 포함)마다 체위변경·기록', point: 1, rule: 'ratio1', note: '횟수만 기록하면 불인정 — 시간·제공자 필요' },
      { m: '⑥', t: '욕창 있는 수급자 주 1회 이상 관리·기록(부위·크기·조치)', point: 1, rule: 'fixed' },
    ],
  },
  {
    no: 28, score: 3, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '약품보관함 잠금(냉장보관 약품 포함)', point: 0.3, rule: 'fixed' },
      { m: '②', t: '일반의약품 사용기한·보관상태 반기 1회 이상 점검', point: 0.7, rule: 'ratio2', note: '기관 직원 작성분만 인정' },
      { m: '③', t: '수급자별 적정 투약(면담)', point: 0.3, rule: 'fixed' },
      { m: '④', t: '전문의약품 투약기록(수급자·일자·시간·약품명·량·잔량·제공자)', point: 1, rule: 'fixed' },
      { m: '⑤', t: '퇴소 수급자 의약품 보호자 전달 또는 폐기', point: 0.7, rule: 'fixed' },
    ],
  },
  {
    no: 29, score: 4, applyFrom: '공고월 다음 달~평가일',
    lines: [
      { m: '①', t: '신체기능 프로그램 계획 연 1회 이상(프로그램명·목표·대상자·내용·횟수·작성일)', point: 2, rule: 'fixed' },
      { m: '②', t: '계획에 따라 주 2회 이상 실시(일자·시간·진행자·참석자·내용)', point: 2, rule: 'ratio1', note: '주 2회 미달 시 ② 0점' },
    ],
  },
  {
    no: 30, score: 4, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '인지기능 프로그램 계획 연 1회 이상', point: 2, rule: 'fixed' },
      { m: '②', t: '계획에 따라 주 3회 이상 실시', point: 2, rule: 'ratio1', note: '주 3회 미달 시 ② 0점' },
    ],
  },
  {
    no: 31, score: 4, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '여가활동 프로그램 계획 연 1회 이상', point: 2, rule: 'fixed' },
      { m: '②', t: '계획에 따라 주 2회 이상 실시', point: 2, rule: 'ratio1', note: '생일잔치·종교활동은 프로그램으로 불인정' },
    ],
  },
  {
    no: 32, score: 1, applyFrom: '공고월 다음 달~평가일', special: '해당없음 환산',
    lines: [
      { m: '표본', t: '표본 모두 최근 2번 욕구사정 재활영역이 유지 또는 호전', point: 1, rule: 'sample', note: '75% 0.75점 · 50% 0.5점 · 대상자 없으면 제외 후 총점을 100점으로 환산(예: 80×100/99=80.8)' },
    ],
  },
  {
    no: 33, score: 2, applyFrom: '2022.1~평가일', special: '표본',
    lines: [
      { m: '표본', t: '표본 모두 반기 평가 + 30일 이내 계획 재작성', point: 2, rule: 'sample', note: '75% 1.5점 · 50% 1점 · 50% 미만 0점' },
    ],
  },
  {
    no: 34, score: 2, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '계약의사가 기관 방문해 모든 수급자 월 2회 이상 진찰·기록', point: 1, rule: 'ratio1', note: '1개월만 1회여도 0점' },
      { m: '②', t: '의료적 조치가 필요한 수급자 적절한 조치', point: 0.5, rule: 'fixed' },
      { m: '③', t: '전원·퇴소 시 종료 상담 + 연계기록지 작성·제공 + 제공대장', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 35, score: 2, applyFrom: '공고월 다음 달~평가일', special: '표본',
    lines: [
      { m: '①', t: '표본 모두 월 1회 이상 체중 측정·기록', point: 1, rule: 'sample', note: '표본 75% 0.75점 · 50% 0.5점 · 50% 미만 0점' },
      { m: '②', t: '체중 과감소 수급자 적절한 조치(1개월 5%↑·6개월 10%↑)', point: 0.5, rule: 'fixed' },
      { m: '③', t: '기능상태에 맞는 특수 체중계(와상용 등) 구비(현장)', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 36, score: 1, applyFrom: '2025년 평가종료월 다음 해~', special: '산식',
    lines: [
      { m: '①', t: '인플루엔자 접종률 — 100% 0.5점', point: 0.5, rule: 'grade', note: '90%↑ 0.38점 · 80%↑ 0.25점 · 80% 미만 0점' },
      { m: '②', t: 'COVID19 접종률 — 100% 0.5점', point: 0.5, rule: 'grade', note: '①과 같은 구간' },
    ],
  },
  {
    no: 37, score: 2, applyFrom: '2022.1~2024.12', special: '산식',
    lines: [
      { m: '①', t: '욕창 치유율 20% 이상', point: 2, rule: 'grade', note: '치유율 = 치유 건수 ÷ 발생 건수 × 100 · 20% 미만 0점' },
    ],
  },
  {
    no: 38, score: 1, applyFrom: '공고월 다음 달~평가종료월', special: '산식',
    lines: [
      { m: '①', t: '장기근속 장려금 청구비율 50% 이상', point: 1, rule: 'grade', note: '30%↑ 0.9점 · 30% 미만 0.8점 · 청구 이력 없으면 0점' },
    ],
  },
  {
    no: 39, score: 5, applyFrom: '2022.1~평가일',
    lines: [
      { m: '①', t: '기피식품 파악(기호도·선호도 조사) + 대체식품 제공', point: 2, rule: 'fixed' },
      { m: '②', t: '수급자 욕구 반영 식사(간식) 월 1회 이상', point: 2, rule: 'ratio1' },
      { m: '③', t: '식사(간식) 만족도 향상 노력(면담)', point: 0.5, rule: 'fixed' },
      { m: '④', t: '영양사 작성 1식 4찬 이상 식단표 게시', point: 0.5, rule: 'fixed' },
    ],
  },
  {
    no: 40, score: 3, applyFrom: '평가기간 중', special: '유선조사',
    lines: [
      { m: '조사', t: '공단 유선조사 평균 9점 이상 ~ 10점', point: 3, rule: 'grade', note: '9~7점 2.25점 · 7~6점 1.5점 · 6점 미만 0점 · 기관 서류 없음' },
    ],
  },
]

/** 지표 번호 → 채점 기준 */
export const rubricOf = (no: number): EvalRubric | undefined => EVAL_RUBRIC.find((r) => r.no === no)

/** 40지표 배점 합 — 100점이어야 한다 */
export const RUBRIC_TOTAL = EVAL_RUBRIC.reduce((a, r) => a + r.score, 0)

/** 지표의 기준 배점 합 */
export const rubricSum = (r: EvalRubric) => Math.round(r.lines.reduce((a, l) => a + l.point, 0) * 100) / 100

/**
 * 배점 검증 — 빌드·테스트에서 부른다.
 *  ① 지표 40건의 배점 합이 100점인가
 *  ② 각 지표의 기준 배점 합이 그 지표 배점과 같은가
 *  ③ 지표 번호가 1~40으로 빠짐없이 있는가
 */
export function evalRubricCheck(): string[] {
  const bad: string[] = []
  const nos = EVAL_RUBRIC.map((r) => r.no).sort((a, b) => a - b)
  const want = Array.from({ length: 40 }, (_, i) => i + 1)
  if (nos.join(',') !== want.join(',')) bad.push(`지표 번호 누락 — ${want.filter((n) => !nos.includes(n)).join(', ') || '없음'}`)
  if (Math.round(RUBRIC_TOTAL * 100) / 100 !== 100) bad.push(`배점 합계 ${RUBRIC_TOTAL}점 — 100점이어야 함`)
  for (const r of EVAL_RUBRIC) {
    const s = rubricSum(r)
    if (s !== r.score) bad.push(`지표 ${r.no} — 배점 ${r.score}점인데 기준 합이 ${s}점`)
  }
  return bad
}

/** 지표 번호 → 인포그래픽 파일 이름 (public/eval 아래) */
export const EVAL_INFOGRAPHIC: Record<number, string> = {
  1: '01_운영규정.png',
  2: '02_사업계획.png',
  3: '03_운영위원회.png',
  4: '04_직원교육.png',
  5: '05_직원건강관리.png',
  6: '06_직원권익향상.png',
  7: '07_직원인권보호.png',
  8: '08_질향상노력.png',
  9: '09_안전하고쾌적한환경조성.png',
  10: '10_낙상예방환경조성.png',
  11: '11_재난상황대응.png',
  12: '12_시설안전.png',
  13: '13_수급자보호자참여강화.png',
  14: '14_가족및지역사회교류.png',
  15: '15_수급자의권리.png',
  16: '16_야간보호.png',
  17: '17_정보제공.png',
  18: '18_노인인권보호.png',
  19: '19_생애말기돌봄.png',
  20: '20_응급상황대응체계.png',
  21: '21_감염관리.png',
  22: '22_수급자건강관리.png',
  23: '23_통합적사정.png',
  24: '24_급여제공계획수립및제공.png',
  25: '25_구강관리.png',
  26: '26_목욕서비스.png',
  27: '27_욕창예방및관리.png',
  28: '28_투약및약품관리.png',
  29: '29_신체기능프로그램.png',
  30: '30_인지기능프로그램.png',
  31: '31_여가활동프로그램.png',
  32: '32_관절구축예방.png',
  33: '33_급여제공결과평가.png',
  34: '34_간호및의료서비스.png',
  35: '35_체중관리.png',
  36: '36_백신접종률.png',
  37: '37_욕창회복관리.png',
  38: '38_장기근속현황.png',
  39: '39_식사간식제공결과.png',
  40: '40_서비스만족도조사.png',
}

/** 인포그래픽 주소 — 웹은 `public/eval/`, 미니앱은 같은 폴더에 펼쳐 둔 파일을 쓴다 */
export function evalInfographicUrl(no: number): string {
  const file = EVAL_INFOGRAPHIC[no]
  if (!file) return ''
  const mini = typeof window !== 'undefined' && (window as unknown as { __CAREON_MINIAPP__?: boolean }).__CAREON_MINIAPP__
  /* 미니앱은 하위 폴더를 담지 않으므로 build/prepare 단계에서 파일을 최상위로 펼친다 */
  return mini ? `./${file}` : `${import.meta.env.BASE_URL}eval/${file}`
}
