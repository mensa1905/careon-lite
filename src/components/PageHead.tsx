import { useStore } from '../lib/store'
import { navOf } from '../data/catalog'
import { Icon } from './ui'
import type { ReactNode } from 'react'
import { DocSignButton } from './DocSign'
import { docKeyOfScreen } from '../lib/permissions'

/* ────────────────────────────────────────────────────────────
 * 서류(문서형) 화면 — 오른쪽 위에 [담당자 | 원장/시설장] 2칸 결재란을
 * 기본으로 붙인다. 현황·설정·계산기 화면은 아래 목록에 없어 결재란이 없다.
 * ──────────────────────────────────────────────────────────── */
const DOC_PAGES = new Set([
  'basic', // 1-1 수급자 정보·계약서
  'assess', // 1-1-4 기초평가·욕구사정
  'plan', // 1-1-5 급여제공계획
  'result', // 1-1-6 급여제공결과평가
  'counsel', // 1-4 상담일지
  'm-1-5', // 1-5 외출·외박
  'm-1-6', // 1-6 가정통신문
  'm-1-7', // 1-7 연간 건강현황
  'admit', // 1-3 입·퇴소·계약종료
  'care', // 2-1 요양급여제공 기록
  'm-2-1-2', // 2-1-2 바이탈·체중
  'm-2-3', // 2-3 목욕일정·제공현황
  'nurse', // 3-1 간호급여 기록
  'm-3-2', // 12-8 욕창·체위변경
  'm-3-3', // 12-9 욕창발생 위험 평가
  'm-3-9', // 12-15 투약관리
  'therRec', // 5-2 물리(작업)치료 제공기록
  'therEval', // 5-1 물리(작업)치료 평가·일정
  'progRec', // 5-2 프로그램 제공기록
  'progPlan', // 5-1 프로그램 일정관리
  'menu', // 4-1 주간식단표
  'm-6-2', // 4-2 일일점검
  'm-6-3', // 7-1 정기점검
  'm-6-3-1', // 7-2 감염병 관리
  'facility', // 7-5 시설운영일지
  'm-6-5', // 7-3 고충·인권·학대예방
  'm-6-6', // 7-4 재해재난·비상연락망
  'shift', // 5-2 근무일정표
  'm-8-3', // 5-3 연간 일정계획
  'edu', // 5-6 교육일지
  'm-8-5', // 5-5 회의록(운영위원회)
  'm-8-8', // 5-8 건강검진·근골격계
  'm-12-4', // 12-4 세입·세출 결의서
])

/** 서식 원본의 결재란 자리 — 행정·계획·회의·공문은 상단 우측, 계약·동의서는 하단,
 *  별지 제16호·간호기록지처럼 자체 작성자/담당자 서명란이 있는 기록지는 결재란을 더하지 않는다. */
const SIGN_POS: Record<string, 'top' | 'bottom' | 'none'> = {
  care: 'none',
  nurse: 'none',
  'm-2-1-2': 'none',
  'm-2-3': 'none',
  'm-1-5': 'none',
  'm-1-6': 'none',
  'm-1-7': 'none',
  counsel: 'none',
  assess: 'none',
  plan: 'none',
  result: 'none',
  therRec: 'none',
  therEval: 'none',
  progRec: 'none',
  progPlan: 'none',
  menu: 'none',
  'm-6-2': 'none',
  'kitchen-log': 'none',
  'm-2-1-4': 'none',
  'm-8-4': 'none',
  'm-8-8': 'none',
  'm-3-2': 'none',
  'm-3-3': 'none',
  'm-3-9': 'none',
  /* 개인편철 서류는 원본처럼 하단 수급자·보호자·기관 서명란이 이미 인쇄물에 있다 */
  binder: 'none',
  'binder-1': 'none',
  'binder-2': 'none',
  'binder-3': 'none',
  'binder-4': 'none',
  'binder-5': 'none',
  'binder-6': 'none',
  basic: 'none',
  admit: 'none',
  'm-8-5': 'top',
  'm-8-3': 'top',
  edu: 'top',
  'm-6-3': 'top',
  'm-6-3-1': 'top',
  'm-6-5': 'top',
  'm-6-6': 'top',
  facility: 'top',
  payroll: 'top',
  payslip: 'top',
  sign: 'top',
  evalItems: 'top',
  evalPrep: 'top',
}

export function PageHead({
  no,
  title,
  desc,
  actions,
  children,
  signScope,
  sign,
}: {
  no: string
  title: string
  desc?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  /** 결재란 범위(수급자·주간·회차 등) — 기본은 지금 보고 있는 수급자 */
  signScope?: string
  /** 결재란을 붙이지 않는다(현황·설정 화면) */
  sign?: boolean
}) {
  const { go, screen, rid } = useStore()
  const { group } = navOf(screen)
  const docKey = docKeyOfScreen(screen)
  const showSign = sign !== false && DOC_PAGES.has(docKey)
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-ink-600">
            <button onClick={() => go(group.items[0].key)} className="hover:text-ink-700">
              {group.label}
            </button>
            <Icon.chevron className="h-3 w-3" />
            <span className="font-semibold text-ink-800">
              {no} {title}
            </span>
          </div>
          <h1 className="text-[21px] font-extrabold tracking-tight text-ink-900">{title}</h1>
          {desc ? <div className="mt-1 max-w-3xl text-[13.5px] leading-relaxed text-ink-700">{desc}</div> : null}
        </div>
        <div className="flex w-full shrink-0 flex-col items-end gap-2 sm:w-auto">
          {showSign ? (
            <DocSignButton
              docKey={docKey}
              docNo={no}
              docTitle={title}
              scope={signScope ?? rid}
              position={SIGN_POS[docKey] ?? 'top'}
            />
          ) : null}
          {actions ? <div className="flex max-w-[300px] flex-wrap items-center justify-end gap-1.5">{actions}</div> : null}
        </div>
      </div>
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  )
}
