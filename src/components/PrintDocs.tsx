import type { ReactNode } from 'react'
import { SealImg, type SealKind } from './Seal'
import { todayISO } from '../lib/date'
import { useStore } from '../lib/store'
import { findDocSign, PrintApproval } from './DocSign'
import { signSlotFor } from '../lib/signSlot'

export function PrintPage({
  title,
  sub,
  children,
  footer,
  wide = false,
  seal,
  sign,
  approval,
  approvalNode,
}: {
  title: string
  sub?: string
  children: ReactNode
  footer?: string
  /** 주간 기록지처럼 가로가 넓은 서식은 A4 가로로 인쇄한다 */
  wide?: boolean
  /** 날인할 직인·도장 — 기본은 기관 직인(세로 서식만), false면 찍지 않는다 */
  seal?: SealKind[] | false
  /** 결재란을 찍지 않는다(안내문·현황 출력 등) */
  sign?: boolean
  /** 결재란 자리 — 지정하지 않으면 화면이 남긴 문서 위치(top·bottom·none)를 따른다 */
  approval?: 'top' | 'bottom' | 'none'
  /** 결재란을 직접 그려 넣는다(화면에 결재 버튼이 없는 문서 — 내부결재 3단 등) */
  approvalNode?: ReactNode
}) {
  const seals: SealKind[] = seal === false ? [] : (seal ?? (wide ? [] : ['org']))
  /* 화면 위 결재란과 같은 문서·범위의 서명을 종이 양식 오른쪽 위에 그대로 찍는다 */
  const { state, screen } = useStore()
  const slot = sign === false ? null : signSlotFor(screen)
  const printPlace = approval ?? slot?.position ?? 'top'
  const autoApproval =
    slot && printPlace !== 'none' ? (
      <PrintApproval
        staffSign={findDocSign(state, slot.docKey, slot.scope, 'staff')}
        headSign={findDocSign(state, slot.docKey, slot.scope, 'head')}
      />
    ) : null
  const approvalBox = approvalNode ?? autoApproval
  const approvalTop = printPlace === 'top' ? approvalBox : null
  return (
    <div className={wide ? 'print-page print-wide bg-white px-2 py-1 text-[12px] text-black' : 'print-page bg-white px-2 py-1 text-[12px] text-black'}>
      {/* 결재란은 서식 원본처럼 제목 줄 맨 오른쪽에 '자리를 잡고' 놓는다.
          absolute로 띄우면 긴 제목과 겹치거나 허공에 뜨므로, 흐름 안에서 오른쪽 칸을 차지하게 둔다. */}
      <div className="mb-3 flex items-start gap-3 border-b-2 border-black pb-2">
        <div className="min-w-0 flex-1 text-center">
          <div className="text-[10px] tracking-[0.3em] text-neutral-500">아름다운요양원</div>
          <h1 className="mt-1 text-[16px] font-bold leading-snug">{title}</h1>
          {sub ? <div className="mt-0.5 text-[11px] text-neutral-600">{sub}</div> : null}
        </div>
        {approvalTop ? <div className="shrink-0">{approvalTop}</div> : null}
      </div>
      {children}
      {printPlace === 'bottom' && approvalBox ? <div className="mt-3 flex justify-end">{approvalBox}</div> : null}
      {seals.length ? (
        <div className="mb-1.5 mt-2 flex items-center justify-end gap-5">
          {seals.map((k) => (
            <div key={k} className="flex flex-col items-center gap-0.5">
              <SealImg kind={k} size={52} />
              <span className="text-[7.5px] tracking-wide text-neutral-500">{k === 'org' ? '아름다운요양원장' : k === 'rep' ? '대표자' : '시설장'}</span>
            </div>
          ))}
        </div>
      ) : null}
      <div
        className={
          wide
            ? 'mt-1 flex justify-between border-t border-neutral-300 pt-1 text-[7.5px] text-neutral-500'
            : 'mt-4 flex justify-between border-t border-neutral-300 pt-1.5 text-[8.5px] text-neutral-500'
        }
      >
        <span>{footer ?? `케어온 프로 출력 · ${'본 자료는 시제품 화면에서 출력한 예시이며 실제 평가 제출용이 아닙니다.'}`}</span>
        <span>아름다운요양원 · {todayISO().replace(/-/g, '.')}</span>
      </div>
    </div>
  )
}

export function PrintTable({
  head,
  rows,
  widths,
  center,
}: {
  head: string[]
  rows: ReactNode[][]
  widths?: string[]
  /** 셀을 가운데 정렬한다(대장·기록 표처럼 번호·일시를 나란히 볼 때) */
  center?: boolean
}) {
  return (
    <table className="w-full border-collapse text-[11px]">
      <thead>
        <tr>
          {head.map((h, i) => (
            <th
              key={h + i}
              style={widths ? { width: widths[i] } : undefined}
              className={`border border-neutral-400 bg-neutral-100 px-1.5 py-1 font-bold ${center ? 'text-center' : 'text-left'}`}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td
                key={j}
                className={`border border-neutral-400 px-1.5 py-1 align-top leading-snug ${center ? 'text-center' : ''}`}
              >
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function PrintSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="print-section mb-2.5">
      <div className="mb-1 border-l-[3px] border-black pl-1.5 text-[12px] font-bold">{title}</div>
      <div className="pl-1 text-[11px] leading-relaxed">{children}</div>
    </div>
  )
}
