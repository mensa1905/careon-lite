import { useStore } from '../lib/store'
import { Icon } from './ui'
import { positionAlertText, type PositionTarget } from '../lib/positionCheck'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 간호기록지 「체위변경 관리: 변경 확인」 ↔ 2-6 체위변경기록 연동 배너
 *  · 3-1 간호기록지 화면과 2-6 체위변경기록 화면 위에 같은 문구로 뜬다.
 *  · 누르면 그 어르신의 2-6 화면으로 바로 이동해 그 자리에서 기록한다.
 * ──────────────────────────────────────────────────────────── */

export function PositionLinkBanner({ target, className }: { target: PositionTarget; className?: string }) {
  const { setRid, go } = useStore()
  const missing = target.missing.length
  return (
    <button
      type="button"
      data-position-alert="1"
      data-position-level={target.level}
      onClick={() => {
        setRid(target.rid)
        go('care-position')
      }}
      className={cn(
        'flex w-full items-start gap-2 rounded-xl border px-3.5 py-2.5 text-left text-[13px] leading-relaxed transition',
        target.level === 1
          ? 'border-danger-200 bg-danger-50/80 text-danger-800 hover:bg-danger-50'
          : 'border-warn-200 bg-warn-50/80 text-warn-800 hover:bg-warn-50',
        className,
      )}
    >
      <Icon.alert className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
      <span className="min-w-0 flex-1">
        <b className="font-bold">{target.name}</b> · {positionAlertText(target)}
        <span className="block text-[12px] opacity-80">
          {target.due.length ? `오늘 회차 ${target.due.map((h) => `${h}시`).join('·')} 중 ${target.done.length}회 기록` : '오늘 아직 돌아온 회차가 없습니다'}
          {missing ? ` — 빠진 회차 ${target.missing.map((h) => `${h}시`).join(', ')}` : ''}. 눌러서 2-6 체위변경기록으로 이동하세요.
        </span>
      </span>
      <span className="mt-0.5 shrink-0 rounded-md border border-current/30 bg-white/70 px-1.5 py-[2px] text-[11.5px] font-bold">2-6 열기 →</span>
    </button>
  )
}

/** 3-1 화면 위 한 줄 — 이 어르신이 체위변경 대상자인지, 오늘 몇 회 남았는지 */
export function PositionLinkLine({ rid, status }: { rid: string; status: PositionTarget | null }) {
  const { go, setRid } = useStore()
  if (!status) return null
  const done = status.done.length
  const due = status.due.length
  const bad = status.level === 1 || status.level === 2
  return (
    <div
      data-position-line="1"
      className={cn(
        'mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-3.5 py-2 text-[13px]',
        bad ? 'border-danger-200 bg-danger-50/70 text-danger-800' : 'border-brand-200/70 bg-brand-50/50 text-brand-800',
      )}
    >
      <Icon.check className="h-3.5 w-3.5 shrink-0" />
      <b className="font-bold">체위변경 관리</b>
      <span className="text-[12.5px] opacity-90">
        {status.since}부터 변경 확인 대상 · 오늘 {done}/{due}회 기록
        {bad ? ` · ${status.level === 1 ? '미작성' : `미달 ${status.missing.length}회`}` : ' · 완료'}
      </span>
      <button
        type="button"
        onClick={() => {
          setRid(rid)
          go('care-position')
        }}
        className="ml-auto rounded-md border border-brand-300 bg-white px-2 py-[3px] text-[11.5px] font-bold text-brand-700 hover:bg-brand-50"
      >
        2-6 체위변경기록 →
      </button>
    </div>
  )
}
