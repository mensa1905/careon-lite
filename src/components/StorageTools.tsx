import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { storedSnapshots } from '../lib/store'
import { Badge, Btn, Icon, Modal } from './ui'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 저장본 관리 — 새 PC·다른 브라우저에서 열었을 때의 혼선을 줄인다.
 *  · 지금 화면의 저장본(버전·저장 시각·자료 수)을 보여 준다.
 *  · 이 브라우저에 남아 있는 다른 버전 저장본을 찾아 [불러오기]할 수 있다.
 *  · 지금 저장본을 JSON 파일로 내려받아 다른 PC로 옮긴다.
 *  · 초기 더미로 되돌리기는 확인을 한 번 더 받는다(기존 입력은 지워진다).
 * ──────────────────────────────────────────────────────────── */

const fmtBytes = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`)

const fmtSaved = (v?: string) => (v ? v.replace('T', ' ').slice(0, 16) : '기록 없음')

const versionLabel = (key: string, v: number) => {
  if (key === 'areumdaun-care-v31') return `지금 판(v${v})`
  return `예전 판(v${v})`
}

export function StorageDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, lastSaved, loadReport, restoreStored, exportBackup, reset, setFlash } = useStore()
  const [confirmReset, setConfirmReset] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const snaps = useMemo(() => storedSnapshots(), [open, reloadKey, state.settings.lastSaved])

  const records = Object.values(state.records ?? {}).reduce((a, rows) => a + (rows?.length ?? 0), 0)
  const other = snaps.filter((s) => !(s.key === 'areumdaun-care-v31'))

  return (
    <Modal
      open={open}
      onClose={() => {
        setConfirmReset(false)
        onClose()
      }}
      size="lg"
      title="저장본 관리 — 이 브라우저에 저장된 기록"
      sub="케어온 프로는 서버 없이 브라우저에 기록을 저장합니다. PC·브라우저가 바뀌면 기록이 자동으로 넘어오지 않습니다."
      footer={
        <>
          <span className="mr-auto text-[12px] text-ink-600">기록은 이 브라우저에만 있습니다 — 중요한 자료는 [JSON 내려받기]로 보관하세요.</span>
          <Btn onClick={onClose}>닫기</Btn>
        </>
      }
    >
      <div className="space-y-3">
        {loadReport.fresh ? (
          <div className="rounded-xl border border-warn-200 bg-warn-50 px-3 py-2 text-[13px] leading-relaxed text-warn-900">
            <b>이 브라우저에는 저장된 기록이 없어</b> 시연용 기본 자료로 시작했습니다. 다른 PC에서 쓰던 기록은 아래 예전 판 저장본에서
            찾거나, 그 PC에서 [JSON 내려받기]로 받은 파일로 옮겨야 합니다.
          </div>
        ) : loadReport.from && loadReport.from !== 'areumdaun-care-v31' ? (
          <div className="rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-[13px] leading-relaxed text-brand-900">
            이전에 쓰시던 기록을 <b>새 버전으로 그대로 옮겼습니다.</b> 어르신·직원·기록은 모두 그대로이니 화면 그대로 이어서 쓰시면
            됩니다.
          </div>
        ) : null}

        <div className="rounded-xl border border-ink-200 bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-3 py-2">
            <span className="text-[13.5px] font-bold text-ink-800">지금 화면의 저장본</span>
            <Badge tone="brand">v{state.v}</Badge>
            <span className="ml-auto text-[12px] text-ink-600">자동 저장 {lastSaved ? lastSaved.slice(11) : '—'}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 px-3 py-2 text-[13px] sm:grid-cols-4">
            <span className="text-ink-700">
              수급자 <b className="num text-ink-900">{state.residents.filter((r) => r.status !== '퇴소').length}</b>명
            </span>
            <span className="text-ink-700">
              직원 <b className="num text-ink-900">{state.staff.length}</b>명
            </span>
            <span className="text-ink-700">
              기록 <b className="num text-ink-900">{records}</b>건
            </span>
            <span className="text-ink-700">
              첨부 서명 <b className="num text-ink-900">{Object.keys(state.signatures ?? {}).length}</b>건
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 border-t border-ink-100 px-3 py-2">
            <Btn size="sm" onClick={exportBackup}>
              <Icon.save className="h-3.5 w-3.5" /> JSON 내려받기
            </Btn>
            <Btn size="sm" onClick={() => { setReloadKey((v) => v + 1); setFlash('저장본 목록을 다시 읽었습니다.') }}>
              <Icon.reset className="h-3.5 w-3.5" /> 목록 새로고침
            </Btn>
          </div>
        </div>

        <div className="rounded-xl border border-ink-200 bg-white">
          <div className="flex items-center gap-2 border-b border-ink-100 px-3 py-2">
            <span className="text-[13.5px] font-bold text-ink-800">이 브라우저의 다른 저장본</span>
            <Badge tone={other.length ? 'blue' : 'gray'}>{other.length}개</Badge>
            <span className="ml-auto text-[12px] text-ink-600">예전 판을 한 번 연 브라우저에는 그 저장본이 남아 있습니다</span>
          </div>
          {other.length ? (
            <div className="divide-y divide-ink-100">
              {other.map((s) => (
                <div key={s.key} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink-800">
                      {versionLabel(s.key, s.report.version)}
                    </span>
                    <span className="block text-[12px] text-ink-700">
                      저장 {fmtSaved(s.report.savedAt)} · 수급자 {s.report.residents}명 · 기록 {s.report.records}건 · {fmtBytes(s.bytes)}
                    </span>
                  </span>
                  <Btn
                    size="xs"
                    onClick={() => {
                      if (restoreStored(s.key)) onClose()
                    }}
                  >
                    불러오기
                  </Btn>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-3 py-3 text-[12.5px] text-ink-600">
              다른 저장본이 없습니다. 이 PC에서만 기록을 썼다면 정상입니다.
            </div>
          )}
        </div>

        <div
          className={cn(
            'rounded-xl border px-3 py-2',
            confirmReset ? 'border-danger-300 bg-danger-50' : 'border-ink-200 bg-ink-50',
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-ink-800">
              <b className="text-ink-800">초기 더미로 되돌리기</b> — 지금 화면의 입력·기록을 모두 지우고 시연용 기본 자료로 다시 시작합니다.
              되돌린 저장본은 복구할 수 없으니 먼저 [JSON 내려받기]로 보관하세요.
            </span>
            {confirmReset ? (
              <>
                <Btn
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    reset()
                    setConfirmReset(false)
                    onClose()
                  }}
                >
                  정말 초기화
                </Btn>
                <Btn size="sm" onClick={() => setConfirmReset(false)}>
                  취소
                </Btn>
              </>
            ) : (
              <Btn size="sm" onClick={() => setConfirmReset(true)}>
                <Icon.reset className="h-3.5 w-3.5" /> 초기화
              </Btn>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}
