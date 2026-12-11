/* ────────────────────────────────────────────────────────────
 * 1-1 개인 편철 — 서류 「있다 / 없다」
 *  · 사용자 지시(2026-12-11): 입소 계약서 · 표준장기요양이용계획서 · 장기요양인정서 ·
 *    각종 서약서·동의서는 본문을 다 입력하지 않고 「있다 / 없다」만 골라도 기록이 끝나게 한다.
 *  · 저장은 두 곳에 나눠 한다.
 *      - 입소 계약서·인정서·표준이용계획서 → Resident.docFlags (이 파일)
 *      - 각종 서약서·동의서 → 예전부터 쓰던 Resident.docs[].state ('제공' = 있다, '미작성' = 없다)
 *        평가 지표(10-10 제공문서)·보호자 동의 계산이 이 값을 그대로 읽기 때문에 한 곳으로 모은다.
 *  · 예전 저장본에는 docFlags 가 없다. 그때는 이미 있는 자료(계약서·인정서 파일·인정번호)로
 *    「있다 / 없다」를 추정해 화면이 갑자기 '없다'로 바뀌지 않게 한다.
 * ──────────────────────────────────────────────────────────── */

import type { AppState, Resident } from './types'
import { BINDER_DOC_ORDER, DOC_SPECS } from '../data/consentDocs'

export type Presence = '있다' | '없다'
/** 1-1 안에서 따로 보관하는 서류 — 서약서·동의서는 Resident.docs 로 다룬다 */
export type PresenceSlot = 'contract' | 'cert' | 'stdplan'

export const PRESENCE_SLOTS: { slot: PresenceSlot; no: string; title: string; sub: string }[] = [
  { slot: 'contract', no: '1-1-1', title: '입소 계약서', sub: '장기요양급여 이용계약서 원본·사본' },
  { slot: 'cert', no: '1-1-2 ①', title: '장기요양인정서', sub: '공단이 발행한 인정서(등급·인정번호·인정기간)' },
  { slot: 'stdplan', no: '1-1-2 ②', title: '표준장기요양이용계획서', sub: '공단이 발행한 표준이용계획서' },
]

/** 첨부 목록에 올라온 장수 — attachLists 가 우선, 예전 한 건짜리 저장값도 센다 */
function attachCount(state: AppState, key: string): number {
  const list = state.attachLists?.[key]
  if (list?.length) return list.length
  const legacy = state.nurseFiles?.[key]
  return legacy?.dataUrl ? 1 : 0
}

/** 저장된 선택값이 없을 때 예전 자료로 「있다 / 없다」를 추정한다 */
export function legacyPresence(state: AppState, r: Resident, slot: PresenceSlot): Presence {
  if (slot === 'contract') return state.contracts?.[r.id] ? '있다' : '없다'
  if (slot === 'cert') {
    const file = attachCount(state, `cert|${r.id}|cert`) > 0 || !!state.certDocs?.[r.id]?.dataUrl
    /* 인정번호가 적혀 있으면 공단 인정서를 받은 것으로 본다(인정기간을 아직 안 적었어도 있다) */
    const typed = !!r.certNo
    return file || typed ? '있다' : '없다'
  }
  const planFile = attachCount(state, `cert|${r.id}|plan`) > 0 || !!state.planDocs?.[r.id]?.dataUrl
  const summary = !!state.certDocs?.[r.id]?.summary
  return planFile || summary ? '있다' : '없다'
}

/** 서류 보유 여부 — 화면·완비율·평가 연계가 모두 이 함수 하나를 쓴다 */
export function presenceOf(state: AppState, r: Resident, slot: PresenceSlot): Presence {
  const picked = r.docFlags?.[slot]
  if (picked === '있다' || picked === '없다') return picked
  return legacyPresence(state, r, slot)
}

/** [있다]·[없다]를 눌렀을 때 — 저장본(draft)에 바로 적는다(한 번 누르면 끝, 따로 [저장] 없음) */
export function setPresence(d: AppState, rid: string, slot: PresenceSlot, v: Presence): boolean {
  const res = d.residents.find((x) => x.id === rid)
  if (!res) return false
  res.docFlags = { ...(res.docFlags ?? {}), [slot]: v }
  return true
}

/* ── 각종 서약서·동의서 한 건 ── */

export interface DocItem {
  key: string
  label: string
  /** 그 서류가 보호자 동의·서명을 받는 서류인가 */
  consent: boolean
  presence: Presence
  /** 예전 저장본에만 있던 값(「필요시 안내」) — 화면에 작게 남겨 둔다 */
  legacy?: string
}

/** 서류 한 건의 보유 여부 — r.docs 의 '제공'이 곧 「있다」 */
export function docItemPresence(r: Resident, key: string): Presence {
  const it = (r.docs ?? []).find((d) => d.key === key)
  return it?.state === '제공' ? '있다' : '없다'
}

/** 1-1-3 서약서·동의서 목록 — 표준 서식 순서(BINDER_DOC_ORDER) 그대로 */
export function docItemsOf(r: Resident): DocItem[] {
  return BINDER_DOC_ORDER.filter((k) => k !== 'contract')
    .map((k) => DOC_SPECS.find((s) => s.key === k))
    .filter((s): s is (typeof DOC_SPECS)[number] => !!s)
    .map((s) => {
      const it = (r.docs ?? []).find((d) => d.key === s.key)
      return {
        key: s.key,
        label: s.label,
        consent: s.consent,
        presence: it?.state === '제공' ? ('있다' as const) : ('없다' as const),
        legacy: it?.state === '필요시 안내' ? '예전 기록: 필요시 안내' : undefined,
      }
    })
}

/** 서류 한 건의 [있다]·[없다] — r.docs 상태를 '제공'·'미작성'으로 맞춰 둔다(평가·동의 연계가 그대로 읽는다) */
export function setDocItemPresence(d: AppState, rid: string, key: string, v: Presence): boolean {
  const res = d.residents.find((x) => x.id === rid)
  if (!res) return false
  const spec = DOC_SPECS.find((s) => s.key === key)
  res.docs = res.docs ?? []
  let it = res.docs.find((x) => x.key === key)
  if (!it) {
    it = { key, label: spec?.label ?? key, state: v === '있다' ? '제공' : '미작성' }
    res.docs.push(it)
  } else {
    it.state = v === '있다' ? '제공' : '미작성'
  }
  return true
}

/** 보유 현황 요약 — 기본정보 탭·탭 상태 점·안내 문구가 같이 쓴다 */
export function presenceSummary(state: AppState, r: Resident) {
  const docs = docItemsOf(r)
  const present = docs.filter((d) => d.presence === '있다').length
  return {
    contract: presenceOf(state, r, 'contract'),
    cert: presenceOf(state, r, 'cert'),
    stdplan: presenceOf(state, r, 'stdplan'),
    docsPresent: present,
    docsTotal: docs.length,
    docs,
  }
}
