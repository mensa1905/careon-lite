/* 서비스 이름 — 케어온 프로(CareOn Pro).
 * 2026-12-17 사용자 지시: "도메인 확정되는 순간 우리 디자인 다 케어온 프로로 바꿔 줘."
 * 도메인 careonpro.com 이 확정되어 화면에 보이는 표기를 모두 이 파일에서 가져다 쓴다.
 *
 *  · 시설 이름(아름다운요양원), GitHub·Vercel 주소, Supabase 테이블·키,
 *    브라우저 저장 키(careon_files 등) 같은 내부 식별자는 이 파일과 무관하게 그대로 둔다. */
export const BRAND_KO = '케어온 프로'
export const BRAND_EN = 'CareOn Pro'
/** 간략판(careon-lite) 표기 */
export const BRAND_LITE_KO = '케어온 프로 라이트'
export const BRAND_LITE_EN = 'CareOn Pro Lite'
export const BRAND_TAG = '장기요양 통합 기록·평가 플랫폼'
/** 확정 도메인 — 화면에는 안내 문구로만 쓴다 */
export const BRAND_DOMAIN = 'careonpro.com'

/** 화면에 붙일 이름 — 간략판이면 라이트 이름 */
export const brandKo = (lite?: boolean) => (lite ? BRAND_LITE_KO : BRAND_KO)
export const brandEn = (lite?: boolean) => (lite ? BRAND_LITE_EN : BRAND_EN)
