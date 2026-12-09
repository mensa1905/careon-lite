import type { AppState, Resident } from './types'
import { copayLabel } from '../data/fees'
import { copayRateOf } from '../data/billing'

/* ────────────────────────────────────────────────────────────
 * 1-1-3 안내문 두 종 — 계약서·보호자 정보에서 그대로 채운다.
 *  · 급여제공 안내문: 급여종류·내용·일정·본인부담률·납부·상담 창구
 *  · 응급연락 안내문: 119 / 보호자 / 기관 / 시설장 / 단골 병원 연락 순서
 *  화면 본문과 인쇄 본문이 같은 함수를 쓰므로 두 곳의 내용이 어긋나지 않는다.
 * ──────────────────────────────────────────────────────────── */

export function guideRows(state: AppState | undefined, r: Resident): [string, string][] {
  const c = state?.contracts?.[r.id]
  return [
    ['급여종류', c?.serviceType ?? '시설급여(노인요양공동생활가정)'],
    ['제공 내용', '신체활동 지원(식사·배설·목욕·이동·체위변경), 간호·건강관리(활력·투약·욕창), 인지·신체기능 향상 훈련, 프로그램·상담'],
    ['제공 일정', c ? `${c.scheduleDays} · ${c.scheduleTimes}${c.scheduleNote ? ` · ${c.scheduleNote}` : ''}` : '1-1-1 입소 계약서에서 입력'],
    ['납부일·방법', c ? `${c.payDay} · ${c.payMethod}` : '—'],
    ['본인부담률', c ? copayLabel(state ? copayRateOf(state, r.id) : Number(c.copayRate) || 20) : '—'],
    ['상담·불만 접수', '담당 사회복지사·시설장 상담(상담일지 기록), 접수 즉시 처리 결과를 보호자에게 알림'],
    ['보호자 연락처', r.guardian ? `${r.guardian.name}(${r.guardian.relation}) · ${r.guardian.phone}` : '—'],
  ]
}

export function emergencyRows(state: AppState | undefined, r: Resident): [string, string, string][] {
  const lastHospital = (state?.records?.['nurse-clinic'] ?? [])
    .filter((x) => x.rid === r.id)
    .map((x) => String(x.values.hospital ?? ''))
    .filter(Boolean)
    .slice(-1)[0]
  return [
    ['119 구급', '119', '생명이 위급한 응급상황 — 신고 후 기관에 즉시 알림'],
    ['보호자(1순위)', r.guardian ? `${r.guardian.name}(${r.guardian.relation}) · ${r.guardian.phone}` : '—', '야간·휴일 포함 가장 먼저 연락, 상태·조치·이송 병원을 안내'],
    ['기관 대표', state ? `${state.orgInfo.ceo} · ${state.orgInfo.phone}` : '—', '응급조치 총괄·이송 동행 결정'],
    ['시설장', state ? state.orgInfo.director : '—', '현장 조치·가족 안내·기록(3-1 간호일지 응급)'],
    ['단골 병원', lastHospital || '3-3 의료서비스제공기록에서 확인', '진료·이송 병원 — 평소 처방·주치의 기록 열람'],
  ]
}
