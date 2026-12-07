import type { ScreenKey } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 케어온 실행 모드 — 본진(careon)과 간략판(careon-lite)이 같은 코드를 쓰게 하는 단일 스위치
 *
 *  · 기본값은 'full' — 이 파일이 있어도 본진 케어온 화면·동작은 하나도 바뀌지 않는다.
 *  · 간략판은 빌드할 때 환경변수 VITE_APP_MODE=lite 만 주면 된다:
 *        npm run build -- --mode lite      (careon-lite 저장소의 .env.lite)
 *  · 메뉴를 켜고 끄는 곳은 오직 이 파일이다. 앞으로 "이거 빼줘 / 이거 넣어줘" 지시가 오면
 *    LITE_ENABLED_GROUPS(대분류) · LITE_ENABLED_MENUS(화면) · LITE_ENABLED_FEATURES(기능)만 고친다.
 *    대분류 id는 src/data/catalog.ts 의 NAV id 그대로 — '1' '2' '3' 'kitchen'(4.조리실) '5' '6' '7' '8'.
 *    코드베이스·데이터 구조(localStorage 저장본)는 본진과 100% 같으므로 나중에 본진과 그대로 합칠 수 있다.
 *
 *  · LITE_ENABLED_MENUS 에는 좌측 메뉴에 안 보이는 화면(예: 편철 하위 단계, basic)도 넣는다.
 *    그 화면은 메뉴에 그려지지 않지만 go('…')·편철 안의 버튼으로 열리므로, 빼면 그 버튼이 막힌다.
 * ──────────────────────────────────────────────────────────── */

export type AppMode = 'full' | 'lite'

/** 빌드 환경변수 VITE_APP_MODE — 없거나 'full'이면 본진 그대로 */
const envMode = String((import.meta.env?.VITE_APP_MODE as string | undefined) ?? '')
  .trim()
  .toLowerCase()

export const APP_MODE: AppMode = envMode === 'lite' ? 'lite' : 'full'
export const IS_LITE_MODE = APP_MODE === 'lite'

/** 간략판에서 여는 좌측 대분류 — 1 수급자 · 2 요양급여 · 3 간호급여 · 5 직원/근무 */
export const LITE_ENABLED_GROUPS: string[] = ['1', '2', '3', '5']

/** 간략판에서 여는 화면(메뉴 번호는 본진과 같다) */
export const LITE_ENABLED_MENUS: ScreenKey[] = [
  /* ── 1. 수급자 — 어르신 기본정보 + 개인 편철(1-1 · 1-1-1~1-1-6) ── */
  'binder',
  'binder-1',
  'binder-2',
  'binder-3',
  'binder-4',
  'binder-5',
  'binder-6',
  'basic', // 1-1 편철의 [기본정보 수정]
  'm-1-2', // 1-1-4 기초평가 전체 현황 탭
  'assess', // 편철 1-1-4 안에서 여는 기초평가
  'plan', // 편철 1-1-5 안에서 여는 급여제공계획
  'result', // 편철 1-1-6 안에서 여는 결과평가
  'm-1-1-1', // 1-2 대기 수급자
  'admit', // 1-3 입·퇴소 및 계약종료

  /* ── 2. 요양급여 기록 — 2-1~2-8 실무 기록 일체 ── */
  'care', // 2-1 요양급여제공 기록
  'care-diet', // 2-2 식이형태 및 섭취량
  'care-oral', // 2-3 구강관리
  'care-excretion', // 2-4 배설관찰기록
  'care-bath', // 2-5 목욕기록
  'care-position', // 2-6 체위변경기록
  'care-night', // 2-7 야간 순찰 기록
  'closing', // 2-8 하루 마감
  'm-2-1-1', // (옛 통합식사도움 → 2-1 탭)
  'm-2-1-2', // (옛 바이탈·투약 → 3-1 탭)
  'm-2-1-3', // (옛 특이사항 → 2-1 탭)
  'm-2-3', // 12-1 목욕일정 및 제공현황(홈 [목욕일정]에서 열린다)

  /* ── 3. 간호급여 기록 — 3-1~3-5 및 간호 원본 서식 ── */
  'nurse', // 3-1 간호급여제공기록
  'nurse-med', // 3-2 투약기록
  'nurse-clinic', // 3-3 의료서비스제공기록
  'nurse-visit', // 3-3 진료기록(옛 화면)
  'nurse-pressure', // 3-4 욕창발생고위험군 관찰기록
  'nurse-foley', // 3-5 유치도뇨관 관리기록
  'nurse-wound', // 3-6 욕창발생 관리·처치
  'nurse-contagion', // 3-7 감염병 건강진단
  'nurse-vaccine', // 3-7-1 예방접종 관리
  'nurse-meddocs', // 3-8 각종 의료서류
  'nurse-assess', // 3-9 간호통합사정
  'nurse-fall', // 3-9-1 낙상위험도(Huhn)
  'nurse-braden', // 3-9-2 욕창위험도(Braden)
  'nurse-cog', // 3-9-3 인지기능(K-MMSE)
  'nurse-need', // 3-9-4 수급자간호사정
  'm-3-1-1', // (옛 통합 간호관리 → 3-1 탭)
  'm-3-1-2', // (옛 체중 관리 → 3-1 탭)
  'm-3-1-3', // (옛 구강 점검 → 3-1 탭)
  'm-3-1-4', // (옛 응급상황 → 3-1 탭)
  'm-3-2', // (옛 욕창 관찰)
  'm-3-9', // (옛 투약 점검)

  /* ── 5. 직원/근무일정표 — 5-1 정보관리(가입·계정·서명) · 5-2 근무 · 5-3 출퇴근 · 5-4 권한 · 5-5 자가문진 ── */
  'staff', // 5-1 직원 정보관리(초대·복수 직책·전자서명)
  'shift', // 5-2 근무일정표
  'm-8-4', // 5-3 출퇴근 및 근무관리
  'perms', // 5-4 직책별 권한 설정
  'staff-health', // 5-5 내 건강·근골격계 자가 문진

  /* ── 직원·보호자 전자서명(메뉴 10-12, 좌측에는 안 보이는 화면) ── */
  'sign',
]

/** 간략판에서 켜 두는 기능 스위치 — 'evalPrep'(평가 서류)은 간략판에서 끈다 */
export const LITE_ENABLED_FEATURES: string[] = ['sign']

const LITE_MENU_SET = new Set<string>(LITE_ENABLED_MENUS)

/** 이 화면이 지금 모드에서 열리는가 — 본진(full)에서는 언제나 true */
export function menuOn(key: ScreenKey | string): boolean {
  if (!IS_LITE_MODE) return true
  return LITE_MENU_SET.has(key)
}

/** 이 좌측 대분류가 지금 모드에서 보이는가 */
export function groupMenuOn(groupId: string): boolean {
  if (!IS_LITE_MODE) return true
  return LITE_ENABLED_GROUPS.includes(groupId)
}

/** 이 기능 스위치(본사 서비스 제어의 features)가 지금 모드에서 열리는가 */
export function featureMenuOn(key: string): boolean {
  if (!IS_LITE_MODE) return true
  return LITE_ENABLED_FEATURES.includes(key)
}
