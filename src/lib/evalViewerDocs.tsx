import type { AppState } from './types'
import type { EvalPrepItem } from '../data/evalPrep'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { evidenceSheetOf, type EvidenceSheet } from './evidenceDocs'
import { termText, type EvalTerm } from './evalView'
import type { PreviewDoc } from '../components/DocPreview'

/* ────────────────────────────────────────────────────────────
 * 공단 평가자 열람 모드의 출력물
 *  · 확정된 지표의 '기준 + 연동 기록 + 확정 서류'만 담는다.
 *  · 자가 점검 메모·판정 사유·작성 타임스탬프 같은 내부 흔적은 넣지 않는다.
 * ──────────────────────────────────────────────────────────── */

/**
 * 열람 모드용 기록 표
 *  · 내부 화면 번호('7-1 판정 화면' 같은)를 쓰지 않는다.
 *  · 활동·문서 지표는 eval-activity 기록을 그대로 표로 만든다.
 *  · 표로 만들 기록이 없으면 확정 서류 이름 한 줄만 남긴다.
 */
export function viewerSheetOf(state: AppState, item: EvalPrepItem): EvidenceSheet {
  if (item.basis === 'activity') {
    const kind = item.evidenceKind ?? item.title
    const rows = (state.records['eval-activity'] ?? []).filter((r) => r.values.kind === kind)
    return {
      head: ['실시·개정일', '제목', '내용'],
      rows: rows.slice(0, 20).map((r) => [r.values.date ?? '', r.values.title ?? '', r.values.content ?? '']),
      note: rows.length ? `${kind} 기록 ${rows.length}건` : '',
    }
  }
  const sheet = evidenceSheetOf(state, item)
  if (sheet.head[0] === '확인 항목') {
    const file = state.evalFiles[String(item.no)]
    return {
      head: ['확정 서류'],
      rows: [[file ? `${file.name} (등록 ${file.date})` : item.docs]],
    }
  }
  return sheet
}

export function viewerDocOf(state: AppState, item: EvalPrepItem, term: EvalTerm): PreviewDoc {
  const sheet = viewerSheetOf(state, item)
  const file = state.evalFiles[String(item.no)]

  const page = (
    <PrintPage
      title={`평가 자료 — ${item.no}. ${item.title}`}
      sub={`${item.area} · ${item.sub} · ${item.point}점 · 평가 대상 기간 ${termText(term)}`}
      footer={`평가 대상 기간 ${termText(term)}의 확정 자료입니다.`}
      seal={['org']}
      sign={false}
    >
      <table className="w-full border-collapse text-[10.5px]">
        <tbody>
          <tr>
            <th className="w-[74px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">지표 번호</th>
            <td className="border border-neutral-500 px-1.5 py-1">{item.no}</td>
            <th className="w-[74px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">배점 · 주기</th>
            <td className="border border-neutral-500 px-1.5 py-1">
              {item.point}점 · {item.cycle}
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">확인 방법</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>
              {item.how}
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">평가 기준</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>
              {item.check}
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">필수 증빙</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>
              {item.docs}
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">확정 서류</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>
              {file ? `${file.name} (등록 ${file.date})` : '연동 기록으로 확정'}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-3 text-[11px] font-bold">{item.title} — 연동 기록</div>
      <div className="mt-1">
        <PrintTable head={sheet.head} rows={sheet.rows.length ? sheet.rows : [['기록 없음']]} />
      </div>

      <div className="mt-5 flex justify-between text-[8.5px]">
        <span>평가 대상 기간 {termText(term)}</span>
        <span>아름다운요양원</span>
      </div>
    </PrintPage>
  )

  return {
    name: `${item.no}. ${item.title}`,
    hint: `${item.area} · ${item.point}점 · ${item.cycle}`,
    node: page,
  }
}

/** 확정 지표 목록 — 평가자가 전체 목록을 종이로 받아 볼 때 */
export function viewerListDocOf(
  state: AppState,
  items: EvalPrepItem[],
  term: EvalTerm,
): PreviewDoc {
  const rows = items.map((i) => [String(i.no), i.title, i.area, `${i.point}`, i.cycle, i.how])
  const page = (
    <PrintPage
      title="평가 대상 지표 목록"
      sub={`평가 대상 기간 ${termText(term)} · 확정 ${items.length}지표 · ${items.reduce((a, b) => a + b.point, 0)}점`}
      footer={`평가 대상 기간 ${termText(term)}의 확정 자료 목록입니다.`}
      seal={['org']}
      sign={false}
    >
      <PrintTable head={['번호', '지표', '영역', '배점', '주기', '확인방법']} rows={rows} />
      <div className="mt-4 text-[8.5px] text-neutral-600">
        위 지표는 평가 대상 기간 안에 기록이 확정된 지표입니다. 지표별 자료는 해당 번호의 증빙 확인서로 출력합니다.
      </div>
    </PrintPage>
  )
  return {
    name: '확정 지표 목록',
    hint: `${items.length}지표 · ${items.reduce((a, b) => a + b.point, 0)}점`,
    node: page,
  }
}
