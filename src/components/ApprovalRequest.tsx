import { useStore } from '../lib/store'
import { Badge, Btn, Icon } from './ui'
import { nowStamp } from '../lib/date'
import { staffName, submitStateOf } from '../lib/office'
import type { ApprovalDoc } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 문서 화면의 [결재 요청] — 계획·결과 문서를 7-9 전자결재에 그대로 올린다.
 *  · 급여제공계획(1-1-5)·결과평가(1-1-6)·기초평가(1-1-4)처럼 3단 카드 없이
 *    한 장으로 완결되는 문서에 붙인다.
 *  · 올린 뒤에는 같은 자리에서 검토 대기·승인·반려 상태를 보여 주고,
 *    [7-9 결재함]으로 바로 넘어간다. 반려되면 사유와 함께 다시 올릴 수 있다.
 * ──────────────────────────────────────────────────────────── */

const ST_LABEL: Record<ApprovalDoc['state'], string> = {
  작성: '기안 저장',
  검토요청: '검토 대기',
  검토완료: '승인 대기',
  승인: '승인 완료',
  반려: '반려',
}
const ST_TONE: Record<ApprovalDoc['state'], 'gray' | 'warn' | 'blue' | 'brand' | 'danger'> = {
  작성: 'gray',
  검토요청: 'warn',
  검토완료: 'blue',
  승인: 'brand',
  반려: 'danger',
}

export function ApprovalRequest({
  docKey,
  screen,
  kind,
  no,
  title,
  summary,
  rid,
  size = 'sm',
  disabled,
  lockReason,
}: {
  /** 같은 문서를 알아보는 키 — 수급자·회차별로 다르게 준다 */
  docKey: string
  screen: string
  /** 계획 기안문 · 결과 보고 기안문 · 실행 결과보고서 … */
  kind: string
  no: string
  title: string
  summary: string
  rid?: string
  size?: 'sm' | 'xs'
  disabled?: boolean
  lockReason?: string
}) {
  const { state, update, go, setFlash } = useStore()
  const me = state.session?.userId ?? state.staff[0]?.id ?? ''
  const last = (state.approvals ?? [])
    .filter((a) => a.docKey === docKey && a.screen === screen)
    .slice()
    .sort((a, b) => b.at.localeCompare(a.at))[0]

  const request = () => {
    if (!me) {
      setFlash('로그인한 직원만 결재를 요청할 수 있습니다.')
      return
    }
    const at = nowStamp()
    const next = submitStateOf(state, me)
    const doc: ApprovalDoc = {
      id: `ap${Date.now()}${Math.floor(Math.random() * 100)}`,
      no,
      title,
      kind,
      rid,
      author: me,
      at,
      state: next.state,
      summary: summary.replace(/\s+/g, ' ').slice(0, 240),
      history: [
        { at, by: me, action: '기안', note: `${no} ${title}` },
        { at, by: me, action: '검토 요청', note: next.note },
      ],
      screen,
      docNo: no,
      docKey,
    }
    update((d) => {
      d.approvals = [doc, ...(d.approvals ?? [])]
    })
    setFlash(
      next.state === '검토요청'
        ? '7-5 전자결재에 올렸습니다. 검토자가 확인하면 승인으로 넘어갑니다.'
        : '기안을 올렸습니다. 검토할 사람이 작성자뿐이라 바로 승인 대기입니다.',
    )
  }

  const pending = !!last && (last.state === '검토요청' || last.state === '검토완료')
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {last ? (
        <Badge tone={ST_TONE[last.state]}>
          {ST_LABEL[last.state]}
          {last.approver || last.reviewer ? ` · ${staffName(state, last.approver ?? last.reviewer)}` : ''}
        </Badge>
      ) : null}
      <Btn size={size} variant="soft" onClick={() => go('approval')} title="7-5 전자결재 결재함">
        <Icon.doc className="h-3.5 w-3.5" /> 7-5 결재함
      </Btn>
      {!pending && last?.state !== '승인' ? (
        <Btn
          size={size}
          variant="primary"
          onClick={request}
          disabled={disabled}
          title={disabled ? lockReason : last?.state === '반려' ? '반려된 문서를 고쳐 다시 결재에 올립니다' : '이 문서를 결재선(검토 → 승인)에 올립니다'}
        >
          <Icon.check className="h-3.5 w-3.5" /> {last?.state === '반려' ? '다시 결재 요청' : '결재 요청'}
        </Btn>
      ) : null}
    </div>
  )
}
