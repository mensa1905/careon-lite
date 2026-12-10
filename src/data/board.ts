import type { MenuRecord } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 7-4 기관 게시 4종 — 평가(17번 정보제공)에서 현장 확인하는 게시물
 *  · 비급여 비용표 · 주간 식단표 · 직원 배치표 · 프로그램 일정표
 *  · 원본 화면(1-1·5-1·5-1·5-2)의 값을 요약해 게시한다.
 * ──────────────────────────────────────────────────────────── */

export interface RequiredPosting {
  key: string
  label: string
  hint: string
  source: string
  sourceKey: string
  template: string
}

export const REQUIRED_POSTINGS: RequiredPosting[] = [
  {
    key: '비급여',
    label: '비급여 비용표',
    hint: '상급침실료 등 비급여 금액',
    source: '1-1 입소 계약서',
    sourceKey: 'basic',
    template:
      '상급침실료 — 1인실 월 300,000원, 2인실 월 150,000원. 급여비용과 별도로 부과하며 퇴소 시 일할 계산합니다. 그 밖의 비급여 항목은 이용계약서와 같습니다.',
  },
  {
    key: '식단표',
    label: '주간 식단표',
    hint: '이번 주 식단·기능별 식이',
    source: '4-1 주간식단표',
    sourceKey: 'menu',
    template: '이번 주 주간 식단표를 게시합니다. 기능별 식이(당뇨·저염·경관·고단백) 대상자는 조리원실에서 확인할 수 있습니다.',
  },
  {
    key: '배치',
    label: '직원 배치표',
    hint: '직종별 배치·근무 형태',
    source: '5-1 직원정보·5-2 근무표',
    sourceKey: 'staff',
    template:
      '직종별 배치와 근무 형태를 게시합니다. 시설장·사회복지사·간호조무사·물리치료사·요양보호사·조리원의 담당 업무는 5-1 직원 정보와 같습니다.',
  },
  {
    key: '프로그램',
    label: '프로그램 일정표',
    hint: '주간·월간 프로그램',
    source: '5-1 프로그램 일정',
    sourceKey: 'progPlan',
    template:
      '주간 프로그램 일정을 게시합니다. 프로그램별 시간·장소·대상 그룹은 5-1 일정관리와 같으며, 변경 시 이 게시물을 갱신합니다.',
  },
]

/** 기본 저장본에 넣는 게시물 — 평가 4종이 처음부터 게시된 상태로 보이게 한다 */
export function seedRequiredPostings(today: string, author = '직1'): MenuRecord[] {
  return REQUIRED_POSTINGS.map((r) => ({
    id: `n-post-${r.key}`,
    values: {
      date: today,
      kind: '공지사항',
      title: `${r.label} — ${today.replace(/-/g, '.')} 기준`,
      content: r.template,
      target: '전체',
      pinned: '고정',
      until: '',
      author,
    },
  }))
}

/**
 * 게시판을 비어 보이지 않게 하는 기본 게시물 — 공지 4건 + 자료실 3건.
 * · 실제 기관·인물·연락처를 쓰지 않고, 평가에서 보는 게시 항목과 날짜 흐름만 흉내 낸 가상 샘플이다.
 * · id가 고정이라 저장본을 올릴 때 같은 글이 두 번 생기지 않는다(있으면 건너뛴다).
 */
export function seedBoardPosts(today: string, author = '직1'): MenuRecord[] {
  const d = (n: number) => {
    const t = new Date(`${today}T00:00:00`)
    t.setDate(t.getDate() + n)
    return t.toISOString().slice(0, 10)
  }
  const notice = (id: string, date: string, title: string, content: string, extra: Partial<MenuRecord['values']> = {}): MenuRecord => ({
    id,
    values: { date, kind: '공지사항', title, content, target: '전체', pinned: '', until: '', author, ...extra },
  })
  const file = (id: string, date: string, title: string, content: string, fileName: string, version: string): MenuRecord => ({
    id,
    values: { date, kind: '자료실', title, content, target: '직원', pinned: '', until: '', file: fileName, version, author },
  })
  return [
    notice(
      'n-bd1',
      d(-3),
      '겨울철 면회·외출 안내',
      '12월부터 면회는 10:00~17:00, 외출·외박은 3일 전까지 신청을 받습니다. 독감 유행 기간에는 방문 전 발열 확인과 손소독을 부탁드립니다.',
      { target: '보호자', pinned: '고정' },
    ),
    notice(
      'n-bd2',
      d(-6),
      '12월 프로그램 일정 및 보호자 참여 안내',
      '12월 프로그램: 노래·음악 활동(매주 화), 인지 자극 활동(매주 목), 생신 축하 행사(12월 18일). 보호자 참여를 원하시면 사무실로 알려 주세요.',
      { target: '보호자' },
    ),
    notice(
      'n-bd3',
      d(-11),
      '동절기 감염병 예방 및 종사자 건강관리',
      '호흡기 감염병 예방을 위해 종사자 일일 발열 확인, 손 위생, 환기 점검을 실시합니다. 증상이 있는 직원은 근무 전에 시설장에게 알려 주세요.',
      { target: '직원' },
    ),
    notice(
      'n-bd4',
      d(-18),
      '11월 운영위원회 결과 안내',
      '11월 운영위원회 결과: 급여제공 점검 결과 보고, 12월 식단 편성(안), 동절기 안전 점검 계획 심의. 회의록은 사무실에서 열람할 수 있습니다.',
      { target: '전체' },
    ),
    file('n-bf1', d(-9), '개인정보 수집·이용 동의서(서식)', '입소 상담과 서비스 제공에 쓰는 동의서 서식입니다. 서식 번호와 작성 예시를 함께 두었습니다.', '개인정보동의서_서식_2026.hwp', 'v3'),
    file('n-bf2', d(-16), '고충 처리 절차 안내문(보호자 배부용)', '고충 접수 → 확인 → 처리 → 결과 안내의 절차와 담당자 연락 방법을 담은 안내문입니다.', '고충처리안내문_보호자.hwp', 'v2'),
    file('n-bf3', d(-24), '2027년 평가 대비 기록 점검표', '평가 지표별 기록 점검표입니다. 12월 점검 회차에 배부한 파일명을 그대로 남겨 둡니다.', '평가지표_점검표_2027.xlsx', 'v1'),
  ]
}
