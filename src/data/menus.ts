import type { NavGroup, NavItem } from './catalog'

/* ───────────────────────── 공통 기록 화면 정의(케어포 메뉴 골격) ───────────────────────── */

export interface MenuField {
  key: string
  label: string
  type: 'text' | 'date' | 'time' | 'area' | 'select' | 'number'
  options?: string[]
  placeholder?: string
}

export interface MenuColumn {
  key: string
  label: string
  width?: string
}

export interface MenuSpec {
  /** 표 열 */
  columns: MenuColumn[]
  /** 신규작성·수정 입력 항목 */
  fields: MenuField[]
  /** 조회 전용 화면(케어포 리포트류) */
  readOnly?: boolean
  /** 화면 상단 안내문 */
  note?: string
  /** 필터로 쓸 항목 */
  filters?: string[]
}

const C = (key: string, label: string, width?: string): MenuColumn => ({ key, label, width })
const F = (key: string, label: string, type: MenuField['type'] = 'text', options?: string[]): MenuField => ({ key, label, type, options })

const 작성자: MenuField = F('author', '작성자')

/** 그룹별 기본 골격 — 세부 정의가 없는 메뉴에 쓴다 */
const BY_GROUP: Record<string, MenuSpec> = {
  '1': {
    columns: [C('date', '일자'), C('kind', '구분'), C('content', '내용'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('kind', '구분'), F('content', '내용', 'area'), 작성자],
  },
  '2': {
    columns: [C('date', '일자'), C('service', '서비스'), C('content', '제공 내용'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('service', '서비스'), F('content', '제공 내용', 'area'), 작성자],
  },
  '3': {
    columns: [C('date', '일자'), C('item', '항목'), C('content', '기록'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('item', '항목'), F('content', '기록', 'area'), 작성자],
  },
  '4': {
    columns: [C('date', '일자'), C('method', '치료방법'), C('minutes', '시간(분)'), C('content', '내용'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('method', '치료방법'), F('minutes', '시간(분)', 'number'), F('content', '내용', 'area'), 작성자],
  },
  '5': {
    columns: [C('date', '일자'), C('program', '프로그램'), C('group', '그룹'), C('place', '장소'), C('lead', '진행자')],
    fields: [F('date', '일자', 'date'), F('program', '프로그램'), F('group', '그룹'), F('place', '장소'), F('lead', '진행자')],
  },
  '6': {
    columns: [C('date', '일자'), C('kind', '점검구분'), C('content', '점검내용'), C('result', '결과'), C('author', '점검자')],
    fields: [F('date', '일자', 'date'), F('kind', '점검구분'), F('content', '점검내용', 'area'), F('result', '결과', 'select', ['양호', '보완 필요', '조치 완료']), F('author', '점검자')],
  },
  '7': {
    columns: [C('month', '청구월'), C('claim', '청구액'), C('paid', '입금액'), C('unpaid', '미납액'), C('author', '작성자')],
    fields: [F('month', '청구월'), F('claim', '청구액', 'number'), F('paid', '입금액', 'number'), F('memo', '비고', 'area'), 작성자],
  },
  '8': {
    columns: [C('date', '일자'), C('kind', '구분'), C('content', '내용'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('kind', '구분'), F('content', '내용', 'area'), 작성자],
  },
  '9': {
    columns: [C('kind', '구분'), C('item', '항목'), C('value', '값'), C('date', '적용일'), C('memo', '비고')],
    fields: [F('kind', '구분'), F('item', '항목'), F('value', '값'), F('date', '적용일', 'date'), F('memo', '비고')],
  },
  '10': {
    columns: [C('date', '일자'), C('kind', '구분'), C('target', '대상'), C('content', '내용'), C('result', '결과'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('kind', '구분'), F('target', '대상'), F('content', '내용', 'area'), F('result', '결과'), 작성자],
  },
  '11': {
    columns: [C('staff', '직원'), C('month', '급여월'), C('base', '기본급'), C('allow', '수당'), C('deduct', '공제'), C('net', '실지급액')],
    fields: [F('staff', '직원'), F('month', '급여월'), F('base', '기본급', 'number'), F('allow', '수당', 'number'), F('deduct', '공제', 'number')],
  },
  '12': {
    columns: [C('date', '일자'), C('account', '계정'), C('memo', '적요'), C('amount', '금액'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('account', '계정'), F('memo', '적요', 'area'), F('amount', '금액', 'number'), 작성자],
  },
  kitchen: {
    columns: [C('date', '일자'), C('temp', '조리실 온도'), C('check', '점검 내용'), C('result', '결과'), C('author', '점검자')],
    fields: [F('date', '일자', 'date'), F('temp', '조리실 온도(℃)'), F('check', '점검 내용', 'area'), F('result', '결과', 'select', ['양호', '보완 필요', '조치 완료']), F('author', '점검자')],
  },
}

/** 메뉴별 세부 골격 — 케어포 화면에서 확인한 표 열·입력 항목을 따른다 */
const BY_KEY: Record<string, MenuSpec> = {
  /* 4-4 조리실 관리일지 — 온도·검수·위생·소독을 하루 1건으로 */
  'kitchen-log': {
    columns: [
      C('date', '일자'),
      C('room', '조리실 온도(℃)'),
      C('fridge', '냉장고(℃)'),
      C('freezer', '냉동고(℃)'),
      C('inspect', '식재료 검수'),
      C('hygiene', '조리인 위생'),
      C('clean', '소독·청소'),
      C('memo', '특이사항'),
      C('author', '점검자'),
    ],
    fields: [
      F('date', '일자', 'date'),
      F('room', '조리실 온도(℃)'),
      F('fridge', '냉장고 온도(℃)'),
      F('freezer', '냉동고 온도(℃)'),
      F('inspect', '식재료 검수', 'select', ['적합', '부적합(반품)']),
      F('hygiene', '조리인 위생(복장·손위생)', 'select', ['양호', '보완 필요']),
      F('clean', '소독·청소', 'select', ['실시', '미실시']),
      F('memo', '특이사항', 'area'),
      작성자,
    ],
    note: '조리실 온도·냉장·냉동고 온도와 식재료 검수, 조리인 위생, 소독·청소를 하루 1건으로 남깁니다.',
  },
  'm-1-1-1': {
    columns: [C('name', '대기 수급자'), C('grade', '등급'), C('apply', '신청일'), C('note', '비고'), C('state', '상태')],
    fields: [F('name', '수급자명'), F('grade', '인정등급', 'select', ['1등급', '2등급', '3등급', '4등급', '5등급', '인지지원등급']), F('apply', '신청일', 'date'), F('note', '비고', 'area'), F('state', '상태', 'select', ['대기', '입소 확정', '취소'])],
    note: '입소 대기자를 등록하고 확정되면 1-1 수급자 정보관리로 옮깁니다.',
  },
  'm-1-2': {
    columns: [C('name', '수급자'), C('fall', '낙상위험도'), C('pressure', '욕창위험도'), C('cog', '인지기능'), C('needs', '욕구사정'), C('plan', '급여제공계획'), C('result', '결과평가')],
    fields: [],
    readOnly: true,
    note: '수급자별 평가 회차와 작성 여부를 한 표에서 확인합니다.',
  },
  'm-1-5': {
    columns: [C('kind', '구분'), C('outDate', '외출·외박일'), C('outTime', '외출시간'), C('backDate', '복귀일'), C('backTime', '복귀시간'), C('purpose', '외출목적'), C('place', '행선지'), C('guardian', '동행 보호자(관계, 연락처)'), C('hospital', '병원'), C('author', '작성자')],
    fields: [F('kind', '구분', 'select', ['외출', '외박', '병원 입원', '병원 퇴원']), F('outDate', '외출·외박일', 'date'), F('outTime', '외출시간', 'time'), F('backDate', '복귀일', 'date'), F('backTime', '복귀시간', 'time'), F('purpose', '외출목적'), F('place', '행선지'), F('guardian', '동행 보호자 (관계, 연락처)'), F('hospital', '병원'), 작성자],
    note: '복귀 시간이 비어 있으면 □(복귀 미처리)로 표시됩니다. 외출 중인 수급자는 현황이 「외출중」으로 바뀝니다.',
    filters: ['kind'],
  },
  'm-1-6': {
    columns: [C('month', '발송월'), C('title', '제목'), C('content', '내용'), C('sent', '발송'), C('author', '작성자')],
    fields: [F('month', '발송월'), F('title', '제목'), F('content', '내용', 'area'), F('sent', '발송 여부', 'select', ['미발송', '발송 완료']), 작성자],
    note: '월별 가정통신문 작성·발송 기록입니다. 입소·퇴소·계약갱신·계약종료 처리는 1-3 입·퇴소 및 계약종료 관리에서 합니다.',
  },
  'm-1-7': {
    columns: [C('year', '연도'), C('name', '수급자'), C('checkup', '건강검진'), C('elderRights', '노인인권 교육'), C('staffRights', '직원인권 교육')],
    fields: [F('year', '연도'), F('checkup', '건강검진', 'select', ['실시', '미실시']), F('elderRights', '노인인권 교육', 'select', ['실시', '미실시']), F('staffRights', '직원인권 교육', 'select', ['실시', '미실시'])],
  },
  'm-1-8': {
    columns: [C('kind', '구분'), C('count', '인원'), C('rate', '비율'), C('memo', '비고')],
    fields: [],
    readOnly: true,
    note: '현원·등급·성별·연령 현황을 집계한 리포트입니다.',
  },
  'm-1-9': { columns: [C('name', '수급자'), C('kind', '구분'), C('outDate', '외출일'), C('backDate', '복귀일'), C('place', '행선지')], fields: [], readOnly: true },
  'm-1-10': { columns: [C('month', '월'), C('in', '입소'), C('out', '퇴소'), C('current', '현원'), C('memo', '비고')], fields: [], readOnly: true },
  'm-1-11': {
    columns: [C('date', '평가일'), C('joint', '관절 상태'), C('pressure', '욕창 상태'), C('change', '호전 정도'), C('author', '평가자')],
    fields: [F('date', '평가일', 'date'), F('joint', '관절 상태'), F('pressure', '욕창 상태'), F('change', '호전 정도', 'select', ['호전', '유지', '악화']), F('author', '평가자')],
  },
  'm-1-12': { columns: [C('date', '발송일'), C('name', '수급자'), C('kind', '연계기관'), C('method', '발송방법'), C('result', '결과')], fields: [], readOnly: true },
  'm-2-1-1': {
    columns: [C('date', '일자'), C('form', '식사형태'), C('amount', '식사량'), C('help', '도움 정도'), C('memo', '비고')],
    fields: [F('date', '일자', 'date'), F('form', '식사형태', 'select', ['일반식', '다진식', '미음식', '경관유동식']), F('amount', '식사량', 'select', ['전량', '3/4', '1/2', '1/4', '없음']), F('help', '도움 정도', 'select', ['자립', '부분 도움', '전적 도움']), F('memo', '비고')],
  },
  'm-2-1-2': {
    columns: [C('date', '일자'), C('bp', '혈압'), C('pulse', '맥박'), C('temp', '체온'), C('med', '투약'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('bp', '혈압'), F('pulse', '맥박'), F('temp', '체온'), F('med', '투약'), 작성자],
  },
  'm-2-1-3': {
    columns: [C('date', '일자'), C('kind', '구분'), C('content', '특이사항'), C('action', '조치'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('kind', '구분', 'select', ['신체', '인지', '식사', '배설', '피부', '기타']), F('content', '특이사항', 'area'), F('action', '조치', 'area'), 작성자],
  },
  'm-2-1-4': {
    columns: [C('date', '조사일'), C('food', '식사(간식)'), C('prefer', '선호도'), C('reflect', '식단 반영'), C('author', '조사자')],
    fields: [F('date', '조사일', 'date'), F('food', '식사(간식)'), F('prefer', '선호도', 'select', ['선호', '보통', '비선호']), F('reflect', '식단 반영', 'select', ['반영', '미반영']), F('author', '조사자')],
  },
  'm-2-2': {
    columns: [C('date', '관찰일'), C('time', '시간'), C('urine', '소변'), C('stool', '대변'), C('character', '양상'), C('author', '작성자')],
    fields: [F('date', '관찰일', 'date'), F('time', '시간', 'time'), F('urine', '소변'), F('stool', '대변'), F('character', '양상'), 작성자],
  },
  'm-2-3': {
    columns: [C('day', '목욕 요일'), C('time', '목욕시간'), C('provide', '제공 여부'), C('author', '제공자')],
    fields: [F('day', '목욕 요일', 'select', ['월', '화', '수', '목', '금', '토', '일']), F('time', '목욕시간', 'time'), F('provide', '제공 여부', 'select', ['제공', '미제공', '일정 없음']), F('author', '제공자')],
    note: '수급자별 목욕 요일을 정하면 2-1 요양급여제공 기록의 목욕 칸과 7-5 시설운영일지 목욕자 명단에 반영됩니다.',
  },
  'm-2-4': {
    /* 1-1-3 각종 서약서 및 동의서 안의 '수급자 제재 기록' 원본 서식(일시·제재사유·제재방법·제재자·통지대상자·통지일시(제재일시)·통지방법) */
    columns: [C('at', '일시'), C('reason', '제재사유'), C('method', '제재방법'), C('by', '제재자'), C('notifyTo', '통지대상자'), C('notifyAt', '통지일시(제재일시)'), C('notifyWay', '통지방법')],
    fields: [
      F('at', '일시'),
      F('reason', '제재사유'),
      F('method', '제재방법'),
      F('by', '제재자'),
      F('notifyTo', '통지대상자'),
      F('notifyAt', '통지일시(제재일시)'),
      F('notifyWay', '통지방법', 'select', ['전화', '문자', '방문', '서면', '기타']),
    ],
    note: '좌측 메뉴에서 내린 서식입니다 — 1-1-3 각종 서약서 및 동의서의 [수급자 제재 기록]에서 작성·추가·인쇄합니다.',
  },
  'm-2-5': { columns: [C('date', '일자'), C('care', '요양'), C('meal', '식사 조치사항'), C('toilet', '화장실'), C('author', '작성자')], fields: [], readOnly: true },
  'm-2-6': { columns: [C('date', '일자'), C('name', '수급자'), C('provide', '제공 여부'), C('author', '제공자')], fields: [], readOnly: true },
  'm-2-7': { columns: [C('name', '수급자'), C('score', '욕창위험도'), C('position', '체위변경'), C('tool', '욕창방지 도구')], fields: [], readOnly: true, note: '욕창위험도 18점 이하 수급자가 자동으로 올라옵니다.' },
  'm-2-8': { columns: [C('date', '관찰일'), C('name', '수급자'), C('urine', '소변'), C('stool', '대변')], fields: [], readOnly: true },
  'm-2-9': { columns: [C('kind', '구분'), C('count', '건수'), C('rate', '비율')], fields: [], readOnly: true },
  'm-2-10': { columns: [C('service', '서비스'), C('count', '제공 건수'), C('missing', '누락 건수')], fields: [], readOnly: true },
  'm-3-1-1': { columns: [C('date', '일자'), C('item', '간호 항목'), C('content', '기록'), C('author', '작성자')], fields: [F('date', '일자', 'date'), F('item', '간호 항목'), F('content', '기록', 'area'), 작성자] },
  'm-3-1-2': {
    columns: [C('date', '측정일'), C('weight', '체중(kg)'), C('change', '전월 대비'), C('memo', '비고')],
    fields: [F('date', '측정일', 'date'), F('weight', '체중(kg)', 'number'), F('memo', '비고')],
    note: '월 1회 체중을 기록하고 ±5% 이상 변동자를 표시합니다.',
  },
  'm-3-1-3': {
    columns: [C('date', '점검일'), C('denture', '틀니 여부'), C('item', '점검항목'), C('action', '조치사항'), C('author', '점검자')],
    fields: [F('date', '점검일', 'date'), F('denture', '틀니 여부', 'select', ['유', '무']), F('item', '점검항목', 'select', ['구강건조증', '치아상실', '치주질환', '의치성 구내염']), F('action', '조치사항', 'area'), F('author', '점검자')],
  },
  'm-3-1-4': {
    columns: [C('date', '발생일시'), C('situation', '상황'), C('action', '조치'), C('report', '보고'), C('author', '작성자')],
    fields: [F('date', '발생일시', 'date'), F('situation', '상황', 'area'), F('action', '조치', 'area'), F('report', '보고 대상'), 작성자],
  },
  'm-3-2': {
    columns: [C('date', '일자'), C('score', '욕창위험도'), C('position', '체위변경'), C('tool', '욕창방지 보조도구'), C('author', '제공자')],
    fields: [F('date', '일자', 'date'), F('score', '욕창위험도', 'number'), F('position', '체위변경', 'select', ['실시', '미실시']), F('tool', '욕창방지 보조도구', 'select', ['쿠션', '방석', '욕창예방매트리스', '기타']), F('author', '제공자')],
  },
  'm-3-3': { columns: [C('date', '일자'), C('kind', '구분'), C('content', '내용'), C('author', '작성자')], fields: [], readOnly: true },
  'm-3-4': { columns: [C('name', '수급자'), C('score', '욕창위험도'), C('site', '발생 부위'), C('state', '상태')], fields: [], readOnly: true },
  'm-3-5': { columns: [C('name', '수급자'), C('kind', '관 구분'), C('date', '관리일'), C('content', '내용')], fields: [], readOnly: true },
  'm-3-6': { columns: [C('kind', '구분'), C('count', '건수'), C('memo', '비고')], fields: [], readOnly: true },
  'm-3-7': { columns: [C('date', '일자'), C('name', '수급자'), C('care', '간호 내용'), C('author', '작성자')], fields: [], readOnly: true },
  'm-3-8': {
    columns: [C('date', '진료일'), C('kind', '진료구분'), C('hospital', '병원명'), C('reason', '진료사유'), C('author', '작성자')],
    fields: [F('date', '진료일', 'date'), F('kind', '진료구분', 'select', ['촉탁', '가정간호', '외래', '입원', '퇴원']), F('hospital', '병원명'), F('reason', '진료사유', 'area'), 작성자],
  },
  'm-3-9': { columns: [C('name', '수급자'), C('drug', '약품'), C('period', '투약기간'), C('count', '투약량')], fields: [], readOnly: true },
  'm-4-3': { columns: [C('date', '일자'), C('name', '수급자'), C('method', '치료방법'), C('minutes', '시간(분)')], fields: [], readOnly: true },
  'm-4-4': { columns: [C('date', '일자'), C('name', '수급자'), C('method', '치료방법'), C('time', '시간')], fields: [], readOnly: true },
  'm-5-1-1': {
    columns: [C('name', '성명'), C('kind', '구분'), C('field', '전문분야'), C('contact', '연락처'), C('active', '활동 여부')],
    fields: [F('name', '성명'), F('kind', '구분', 'select', ['외부강사', '자원봉사자']), F('field', '전문분야'), F('contact', '연락처'), F('active', '활동 여부', 'select', ['활동', '중지'])],
  },
  'm-5-1-2': {
    columns: [C('date', '일자'), C('kind', '구분'), C('content', '내용'), C('participant', '참여자'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('kind', '구분', 'select', ['가족 교류', '지역사회 교류']), F('content', '내용', 'area'), F('participant', '참여자'), 작성자],
  },
  'm-5-3': {
    columns: [C('group', '그룹'), C('name', '수급자'), C('date', '설정일'), C('memo', '비고')],
    fields: [F('group', '그룹명'), F('date', '설정일', 'date'), F('memo', '비고')],
  },
  'm-5-4': {
    columns: [C('program', '프로그램'), C('type', '유형'), C('minutes', '소요시간'), C('place', '장소'), C('prep', '준비물')],
    fields: [F('program', '프로그램명'), F('type', '유형', 'select', ['신체', '인지', '정서', '사회', '여가', '맞춤형']), F('minutes', '소요시간(분)', 'number'), F('place', '장소'), F('prep', '준비물')],
  },
  'm-5-6': {
    columns: [C('period', '기간'), C('subject', '주제'), C('content', '내용'), C('author', '작성자')],
    fields: [F('period', '기간'), F('subject', '주제'), F('content', '내용', 'area'), 작성자],
  },
  'm-5-7': { columns: [C('name', '수급자'), C('program', '프로그램'), C('count', '참여 횟수'), C('rate', '참여율')], fields: [], readOnly: true },
  'm-5-8': { columns: [C('date', '일자'), C('program', '프로그램'), C('lead', '진행자'), C('count', '참여인원')], fields: [], readOnly: true },
  'm-5-9': { columns: [C('date', '변경일'), C('group', '그룹'), C('before', '이전'), C('after', '이후')], fields: [], readOnly: true },
  'm-5-10': { columns: [C('date', '일자'), C('name', '수급자'), C('program', '프로그램'), C('time', '시간')], fields: [], readOnly: true },
  'm-6-2': {
    columns: [C('date', '일자'), C('kind', '점검구분'), C('content', '점검내용'), C('result', '결과'), C('author', '점검자')],
    fields: [F('date', '일자', 'date'), F('kind', '점검구분', 'select', ['야간보호', '간호비품', '급식운영', '일일식사평가', '위생점검', '인계사항']), F('content', '점검내용', 'area'), F('result', '결과', 'select', ['양호', '보완 필요', '조치 완료']), F('author', '점검자')],
  },
  'm-6-3': {
    columns: [C('date', '점검일'), C('kind', '점검종류'), C('agency', '점검기관'), C('result', '결과'), C('author', '작성자')],
    fields: [F('date', '점검일', 'date'), F('kind', '점검종류', 'select', ['소방', '전기', '가스', '소독', '수질']), F('agency', '점검기관'), F('result', '결과'), 작성자],
  },
  'm-6-3-1': {
    columns: [C('date', '일자'), C('kind', '구분'), C('content', '내용'), C('action', '조치'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('kind', '구분', 'select', ['예방', '발생', '교육']), F('content', '내용', 'area'), F('action', '조치', 'area'), 작성자],
  },
  'm-7-1': { columns: [C('month', '청구월'), C('amount', '청구액'), C('state', '처리상태'), C('author', '작성자')], fields: [F('month', '청구월'), F('amount', '청구액', 'number'), F('state', '처리상태', 'select', ['청구 전', '청구 완료', '보류']), 작성자] },
  'm-7-2': { columns: [C('month', '귀속월'), C('amount', '입금액'), C('date', '입금일'), C('memo', '비고')], fields: [F('month', '귀속월'), F('amount', '입금액', 'number'), F('date', '입금일', 'date'), F('memo', '비고')] },
  'm-7-2-1': { columns: [C('year', '연도'), C('name', '수급자'), C('amount', '의료비'), C('memo', '비고')], fields: [F('year', '연도'), F('amount', '의료비', 'number'), F('memo', '비고')] },
  'm-7-3': { columns: [C('month', '귀속월'), C('unpaid', '미납액'), C('due', '납부기한'), C('action', '독촉'), C('state', '상태')], fields: [F('month', '귀속월'), F('unpaid', '미납액', 'number'), F('due', '납부기한', 'date'), F('action', '독촉 내용', 'area'), F('state', '상태', 'select', ['미납', '일부 납부', '완납'])] },
  'm-7-4': { columns: [C('bank', '은행'), C('account', '계좌'), C('start', '신청일'), C('state', '상태')], fields: [F('bank', '은행'), F('account', '계좌번호'), F('start', '신청일', 'date'), F('state', '상태', 'select', ['신청', '해지'])] },
  'm-7-5': { columns: [C('date', '결제일'), C('kind', '결제수단'), C('amount', '금액'), C('state', '상태')], fields: [F('date', '결제일', 'date'), F('kind', '결제수단', 'select', ['카드', '간편결제', '계좌이체']), F('amount', '금액', 'number'), F('state', '상태', 'select', ['완료', '취소'])] },
  'm-7-6': { columns: [C('month', '청구월'), C('name', '수급자'), C('amount', '청구액')], fields: [], readOnly: true },
  'm-7-7': { columns: [C('date', '입금일'), C('name', '수급자'), C('amount', '입금액')], fields: [], readOnly: true },
  'm-7-8': { columns: [C('date', '수납일'), C('name', '수급자'), C('amount', '수납액')], fields: [], readOnly: true },
  'm-7-9': { columns: [C('date', '일자'), C('kind', '구분'), C('amount', '금액'), C('memo', '비고')], fields: [F('date', '일자', 'date'), F('kind', '구분', 'select', ['수납', '환불']), F('amount', '금액', 'number'), F('memo', '비고')] },
  'm-7-10': { columns: [C('item', '항목'), C('amount', '금액'), C('memo', '산출 근거')], fields: [F('item', '항목'), F('amount', '금액', 'number'), F('memo', '산출 근거')], note: '본인부담금 20% 기준으로 계산합니다(가상 데이터).' },
  'm-8-3': { columns: [C('date', '일자'), C('kind', '구분'), C('content', '내용'), C('author', '작성자')], fields: [F('date', '일자', 'date'), F('kind', '구분', 'select', ['기관행사', '교육', '점검', '기타']), F('content', '내용', 'area'), 작성자] },
  'm-8-4': { columns: [C('date', '일자'), C('staff', '직원'), C('in', '출근'), C('out', '퇴근'), C('state', '상태')], fields: [F('date', '일자', 'date'), F('staff', '직원'), F('in', '출근', 'time'), F('out', '퇴근', 'time'), F('state', '상태', 'select', ['정상', '지각', '조퇴', '결근'])] },
  'm-8-5': {
    columns: [C('date', '회의일시'), C('kind', '구분'), C('place', '장소'), C('attendee', '참석자'), C('subject', '주제'), C('content', '내용'), C('author', '작성자')],
    fields: [F('date', '회의일시', 'date'), F('kind', '구분', 'select', ['운영위원회', '보호자', '종사자 처우개선', '노인학대 예방']), F('place', '장소'), F('attendee', '참석자'), F('subject', '주제'), F('content', '내용', 'area'), 작성자],
    note: '운영위원회는 분기 1회, 보호자 소통은 반기 1회 이상 작성합니다. 운영위원 5인 이상(위원장 포함) 참석을 확인합니다.',
  },
  'm-8-6-1': { columns: [C('date', '교육일'), C('staff', '직원'), C('course', '과정명'), C('hours', '시간'), C('state', '이수')], fields: [F('date', '교육일', 'date'), F('staff', '직원'), F('course', '과정명'), F('hours', '시간', 'number'), F('state', '이수', 'select', ['이수', '미이수'])] },
  'm-8-7': { columns: [C('date', '활동일'), C('name', '봉사자'), C('content', '활동내용'), C('hours', '시간')], fields: [F('date', '활동일', 'date'), F('name', '봉사자'), F('content', '활동내용', 'area'), F('hours', '시간(시간)', 'number')] },
  'm-8-8': { columns: [C('year', '연도'), C('staff', '직원'), C('checkup', '건강검진'), C('musculo', '근골격계'), C('memo', '비고')], fields: [F('year', '연도'), F('staff', '직원'), F('checkup', '건강검진', 'select', ['실시', '미실시']), F('musculo', '근골격계', 'select', ['이상 없음', '유소견']), F('memo', '비고')] },
  'm-8-9': {
    columns: [C('date', '작성일'), C('kind', '구분'), C('title', '제목'), C('content', '내용'), C('author', '작성자')],
    fields: [F('date', '작성일', 'date'), F('kind', '구분', 'select', ['인권지킴이', '친환경(ESG)', '질향상']), F('title', '제목'), F('content', '내용', 'area'), 작성자],
  },
  'm-8-10': { columns: [C('staff', '직원'), C('role', '직종'), C('join', '입사일'), C('state', '재직 상태')], fields: [], readOnly: true },
  'm-8-11': { columns: [C('staff', '직원'), C('count', '제공 건수'), C('memo', '비고')], fields: [], readOnly: true },
  'm-8-12': { columns: [C('staff', '직원'), C('year', '연도'), C('total', '발생'), C('used', '사용'), C('remain', '잔여')], fields: [F('staff', '직원'), F('year', '연도'), F('total', '발생일수', 'number'), F('used', '사용일수', 'number')] },
  'm-9-1': { columns: [C('item', '항목'), C('value', '값'), C('memo', '비고')], fields: [F('item', '항목'), F('value', '값'), F('memo', '비고')] },
  'm-9-1-1': { columns: [C('kind', '구분'), C('code', '코드'), C('name', '명칭'), C('memo', '비고')], fields: [F('kind', '구분'), F('code', '코드'), F('name', '명칭'), F('memo', '비고')] },
  'm-9-2': { columns: [C('room', '생활실'), C('beds', '정원'), C('use', '사용 여부'), C('memo', '비고')], fields: [F('room', '생활실'), F('beds', '정원', 'number'), F('use', '사용 여부', 'select', ['사용', '미사용']), F('memo', '비고')] },
  'm-9-3': { columns: [C('kind', '구분'), C('item', '수가 항목'), C('price', '금액'), C('date', '적용일')], fields: [F('kind', '구분', 'select', ['급여', '비급여']), F('item', '수가 항목'), F('price', '금액', 'number'), F('date', '적용일', 'date')] },
  'm-9-4': { columns: [C('date', '처리일'), C('kind', '구분'), C('amount', '금액'), C('state', '상태')], fields: [F('date', '처리일', 'date'), F('kind', '구분', 'select', ['결제', '연장']), F('amount', '금액', 'number'), F('state', '상태', 'select', ['완료', '대기'])] },
  'm-9-5': { columns: [C('kind', '구분'), C('item', '대상'), C('content', '내용'), C('date', '일자'), C('author', '작성자')], fields: [F('kind', '구분', 'select', ['CCTV', '차량', '비품', '고충', '특별침실']), F('item', '대상'), F('content', '내용', 'area'), F('date', '일자', 'date'), 작성자] },
  'm-9-6': { columns: [C('year', '연도'), C('month', '월'), C('amount', '부담금'), C('memo', '비고')], fields: [], readOnly: true },
  'm-10-1': {
    columns: [C('date', '발송일'), C('kind', '발송구분'), C('target', '수신자'), C('content', '내용'), C('result', '결과')],
    fields: [F('date', '발송일', 'date'), F('kind', '발송구분', 'select', ['가정통신문', '급여제공계획', '급여제공기록지', '미납내역', '보호자앱 설치안내', '기타']), F('target', '수신자'), F('content', '내용', 'area'), F('result', '결과', 'select', ['발송 완료', '실패'])],
  },
  'm-10-2': { columns: [C('date', '발송일'), C('target', '수신자'), C('period', '대상 기간'), C('result', '결과')], fields: [F('date', '발송일', 'date'), F('target', '수신자'), F('period', '대상 기간'), F('result', '결과', 'select', ['발송 완료', '실패'])] },
  'm-10-2-1': { columns: [C('date', '발송일'), C('target', '수신자'), C('kind', '변경 구분'), C('result', '결과')], fields: [F('date', '발송일', 'date'), F('target', '수신자'), F('kind', '변경 구분'), F('result', '결과', 'select', ['발송 완료', '실패'])] },
  'm-10-3': { columns: [C('date', '열람일시'), C('name', '수급자'), C('guardian', '보호자'), C('menu', '열람 화면')], fields: [], readOnly: true },
  'm-10-4': { columns: [C('date', '등록일'), C('kind', '구분'), C('title', '제목'), C('content', '내용')], fields: [F('date', '등록일', 'date'), F('kind', '구분', 'select', ['공지사항', '자료실']), F('title', '제목'), F('content', '내용', 'area')] },
  'm-10-5': { columns: [C('item', '메뉴'), C('state', '사용 여부'), C('memo', '비고')], fields: [F('item', '메뉴'), F('state', '사용 여부', 'select', ['사용', '미사용']), F('memo', '비고')] },
  'm-10-6': { columns: [C('name', '수급자'), C('guardian', '보호자'), C('phone', '휴대폰'), C('state', '초대 상태')], fields: [F('name', '보호자명'), F('phone', '휴대폰'), F('state', '초대 상태', 'select', ['초대', '가입 완료', '미가입'])] },
  'm-10-7': { columns: [C('date', '예약일'), C('time', '시간'), C('name', '수급자'), C('visitor', '면회자'), C('state', '상태')], fields: [F('date', '예약일', 'date'), F('time', '시간', 'time'), F('visitor', '면회자'), F('state', '상태', 'select', ['예약', '완료', '취소'])] },
  'm-10-8': { columns: [C('tag', '태그'), C('place', '구역'), C('memo', '비고')], fields: [F('tag', '태그'), F('place', '구역'), F('memo', '비고')] },
  'm-10-9': { columns: [C('date', '발송일'), C('kind', '구분'), C('target', '수신자'), C('result', '결과')], fields: [], readOnly: true },
  'm-11-1': {
    columns: [C('staff', '직원'), C('month', '급여월'), C('base', '기본급'), C('allow', '수당'), C('deduct', '공제'), C('net', '실지급액')],
    fields: [F('staff', '직원'), F('month', '급여월'), F('base', '기본급', 'number'), F('allow', '수당', 'number'), F('deduct', '공제', 'number')],
    note: '급여 계산은 참고용입니다. 실제 지급 명세는 회계 담당이 확인합니다.',
  },
  'm-11-2': { columns: [C('staff', '직원'), C('year', '연도'), C('accrued', '적립금'), C('paid', '지급액'), C('memo', '비고')], fields: [F('staff', '직원'), F('year', '연도'), F('accrued', '적립금', 'number'), F('paid', '지급액', 'number'), F('memo', '비고')] },
  'm-11-3': { columns: [C('staff', '직원'), C('start', '계약일'), C('wage', '급여액'), C('kind', '급여형태')], fields: [F('staff', '직원'), F('start', '계약일', 'date'), F('wage', '급여액', 'number'), F('kind', '급여형태', 'select', ['월급', '시급', '일급'])] },
  'm-11-4': { columns: [C('kind', '구분'), C('item', '항목'), C('rate', '금액/요율'), C('memo', '비고')], fields: [F('kind', '구분', 'select', ['수당', '공제']), F('item', '항목'), F('rate', '금액/요율'), F('memo', '비고')] },
  'm-11-5': { columns: [C('year', '연도'), C('month', '월'), C('revenue', '총수입'), C('labor', '인건비'), C('rate', '비율')], fields: [], readOnly: true },
  'm-11-6': { columns: [C('month', '귀속월'), C('staff', '직원'), C('total', '지급액'), C('tax', '소득세')], fields: [], readOnly: true },
  'm-12-2': {
    columns: [C('year', '회계연도'), C('fund', '구분'), C('account', '계정과목'), C('sub', '세목'), C('budget', '편성액'), C('note', '산출근거')],
    fields: [F('year', '회계연도'), F('fund', '구분', 'select', ['세입', '세출']), F('account', '계정과목'), F('sub', '세목'), F('budget', '편성액', 'number'), F('note', '산출근거', 'area')],
    note: '본예산은 회계연도 개시 5일 전까지 시·군·구에 보고합니다. 인건비는 고시 비율에 맞게 편성합니다.',
    filters: ['fund'],
  },
  'm-12-3': {
    columns: [C('year', '회계연도'), C('round', '추경 차수'), C('account', '계정과목'), C('before', '당초 예산'), C('after', '경정 예산'), C('reason', '변경 사유')],
    fields: [F('year', '회계연도'), F('round', '추경 차수', 'select', ['1회 추경', '2회 추경', '3회 추경']), F('account', '계정과목'), F('before', '당초 예산', 'number'), F('after', '경정 예산', 'number'), F('reason', '변경 사유', 'area')],
    note: '추경예산은 편성한 날부터 7일 안에 시·군·구에 보고합니다.',
  },
  'm-12-4': {
    columns: [C('date', '결의일'), C('no', '결의번호'), C('kind', '구분'), C('account', '계정과목'), C('summary', '적요'), C('amount', '금액'), C('evidence', '증빙'), C('state', '결재상태'), C('author', '작성자')],
    fields: [F('date', '결의일', 'date'), F('no', '결의번호'), F('kind', '구분', 'select', ['세입결의서', '세출결의서']), F('account', '계정과목'), F('summary', '적요', 'area'), F('amount', '금액', 'number'), F('evidence', '증빙', 'select', ['세금계산서', '영수증', '계산서', '카드전표', '기타']), F('state', '결재상태', 'select', ['미결', '승인']), 작성자],
    note: '세입은 받은 날의 다음 날까지 통장에 입금하고, 환불은 마이너스 세입결의서로 처리합니다. 승인 전에는 미결전표로 남아 장부에 반영되지 않습니다.',
    filters: ['kind', 'state'],
  },
  'm-12-5': {
    columns: [C('date', '전표일'), C('no', '전표번호'), C('kind', '구분'), C('account', '계정과목'), C('amount', '금액'), C('state', '상태'), C('approver', '승인자')],
    fields: [F('date', '전표일', 'date'), F('no', '전표번호'), F('kind', '구분', 'select', ['수입', '지출']), F('account', '계정과목'), F('amount', '금액', 'number'), F('state', '상태', 'select', ['미결', '승인']), F('approver', '승인자')],
    note: '승인된 전표만 현금출납부·원장·결산에 반영됩니다.',
    filters: ['state'],
  },
  'm-12-6': {
    columns: [C('date', '거래일'), C('summary', '적요'), C('in', '수입'), C('out', '지출'), C('balance', '잔액'), C('evidence', '증빙')],
    fields: [F('date', '거래일', 'date'), F('summary', '적요', 'area'), F('in', '수입', 'number'), F('out', '지출', 'number'), F('balance', '잔액', 'number'), F('evidence', '증빙', 'select', ['통장', '카드', '현금', '기타'])],
    note: '수입원이 현금으로 받은 돈은 다음 날까지 금융기관에 입금합니다.',
  },
  'm-12-7': {
    columns: [C('date', '거래일'), C('account', '계좌·카드'), C('counterpart', '거래처'), C('in', '입금'), C('out', '출금'), C('balance', '잔액'), C('matched', '대사')],
    fields: [F('date', '거래일', 'date'), F('account', '계좌·카드', 'select', ['보통예금', '보조금카드', '후원금계좌']), F('counterpart', '거래처'), F('in', '입금', 'number'), F('out', '출금', 'number'), F('balance', '잔액', 'number'), F('matched', '대사', 'select', ['일치', '확인 필요'])],
    note: '통장·보조금카드 거래와 결의서를 대사합니다. 확인 필요 건은 증빙을 보완합니다.',
    filters: ['account', 'matched'],
  },
  'm-12-8': {
    columns: [C('account', '계정과목'), C('date', '일자'), C('summary', '적요'), C('debit', '차변'), C('credit', '대변'), C('balance', '잔액')],
    fields: [],
    readOnly: true,
    note: '결의서·전표 승인 내역으로 계정별 원장을 조회합니다. 총계정원장으로 출력할 수 있습니다.',
  },
  'm-12-9': {
    columns: [C('date', '입금일'), C('donor', '후원자'), C('kind', '구분'), C('amount', '금액'), C('receipt', '영수증'), C('note', '사용처')],
    fields: [F('date', '입금일', 'date'), F('donor', '후원자'), F('kind', '구분', 'select', ['지정후원', '비지정후원', '물품']), F('amount', '금액', 'number'), F('receipt', '영수증', 'select', ['발행', '미발행']), F('note', '사용처', 'area')],
    note: '후원금은 후원금계좌로 입금받고 영수증을 발행합니다. 물품 후원은 물품대장에 함께 기록합니다.',
    filters: ['kind', 'receipt'],
  },
  'm-12-10': {
    columns: [C('month', '귀속월'), C('staff', '직원'), C('base', '보수월액'), C('pension', '국민연금'), C('health', '건강보험'), C('employ', '고용보험'), C('total', '합계')],
    fields: [F('month', '귀속월'), F('staff', '직원'), F('base', '보수월액', 'number'), F('pension', '국민연금', 'number'), F('health', '건강보험', 'number'), F('employ', '고용보험', 'number'), F('total', '합계', 'number')],
    note: '11 직원 급여관리 급여대장의 보수월액과 연결해 4대보험료를 산출합니다(가상 요율).',
  },
  'm-12-11': {
    columns: [C('date', '전송일'), C('kind', '전송 항목'), C('count', '건수'), C('amount', '금액'), C('state', '상태'), C('ref', '접수번호')],
    fields: [F('date', '전송일', 'date'), F('kind', '전송 항목', 'select', ['본예산서', '추경예산서', '세입세출결산서', '수입결의서', '지출결의서', '임직원보수일람표']), F('count', '건수', 'number'), F('amount', '금액', 'number'), F('state', '상태', 'select', ['전송 대기', '전송 완료', '반려']), F('ref', '접수번호')],
    note: '2025.1.31부터 인사·회계는 희망이음(ssis.go.kr)으로 통합되었습니다. W4C는 기존 자료 조회용입니다. 전송은 실제 시스템 연동 없이 시제품 기록만 남깁니다.',
    filters: ['kind', 'state'],
  },
  'm-12-12': {
    columns: [C('account', '계정과목'), C('budget', '예산액'), C('settled', '결산액'), C('diff', '차액'), C('rate', '집행률')],
    fields: [],
    readOnly: true,
    note: '세입세출 결산서는 다음 해 3월 31일까지 시·군·구에 보고합니다. 예산 대비 결산·집행률을 확인합니다.',
  },
}

export function specOf(group: NavGroup, item: NavItem): MenuSpec {
  const own = BY_KEY[item.key]
  const base = BY_GROUP[group.id] ?? {
    columns: [C('date', '일자'), C('content', '내용'), C('author', '작성자')],
    fields: [F('date', '일자', 'date'), F('content', '내용', 'area'), 작성자],
  }
  if (!own) {
    // 리포트·조회 성격 메뉴는 조회 전용으로
    const ro = /리포트|리스트|조회|현황$/.test(item.label)
    return { ...base, readOnly: ro || base.readOnly }
  }
  return { ...base, ...own }
}
