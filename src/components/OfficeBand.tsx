import { useState } from 'react'
import { useStore } from '../lib/store'
import { myOpenRequests, staffName } from '../lib/office'
import { Badge, Btn, Icon, Modal } from './ui'

/* ────────────────────────────────────────────────────────────
 * 화면 위 띠 — 「빠진 기록 요청 N건」
 *  · 하루 마감(2-8)에서 담당자에게 보낸 요청이, 그 직원으로 로그인했을 때 뜬다.
 *  · 누르면 그 어르신의 그 화면(2-1·2-2·2-4 …)으로 바로 간다.
 *  · 기록을 남긴 뒤 [요청 처리]를 누르면 띠에서 사라진다.
 * ──────────────────────────────────────────────────────────── */
export function MissingRequestBand() {
  const { state, update, go, setRid, setFlash } = useStore()
  const me = state.session?.userId ?? ''
  const list = myOpenRequests(state, me)
  const [open, setOpen] = useState(false)
  if (!list.length) return null
  const first = list[0]
  const firstItems = first.items.join(' · ')
  const resName = (id: string) => state.residents.find((r) => r.id === id)?.name ?? id

  const done = (id: string) => {
    update((d) => {
      const r = (d.missingReqs ?? []).find((x) => x.id === id)
      if (r) {
        r.state = '완료'
        r.doneAt = new Date().toISOString()
        r.doneBy = me
      }
    })
    setFlash('빠진 기록 요청을 처리했습니다.')
  }

  return (
    <div
      data-missing-band
      className="z-40 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-warn-300 bg-warn-50 px-3 py-1.5 text-[12.5px] text-warn-900 sm:px-4"
    >
      <span className="flex shrink-0 items-center gap-1.5 font-extrabold">
        <Icon.alert className="h-3.5 w-3.5 text-warn-700" />
        빠진 기록 요청 <span className="num rounded bg-warn-600 px-1.5 py-[1px] text-white">{list.length}건</span>
      </span>
      <span className="min-w-0 flex-1 truncate">
        <b>{resName(first.rid)}</b> · {first.date.slice(5).replace('-', '.')} · {firstItems}
        {first.memo ? <span className="text-warn-800"> — {first.memo}</span> : null}
        <span className="ml-1.5 text-warn-700">({staffName(state, first.fromId)} 요청)</span>
      </span>
      {list.length > 1 ? (
        <button
          onClick={() => setOpen(true)}
          className="shrink-0 rounded-md border border-warn-300 bg-white px-1.5 py-[2px] font-bold text-warn-800 hover:bg-warn-100"
        >
          외 {list.length - 1}건
        </button>
      ) : null}
      <button
        onClick={() => {
          setRid(first.rid)
          go(first.screen)
        }}
        className="shrink-0 rounded-md border border-warn-400 bg-warn-600 px-2 py-[3px] font-extrabold text-white hover:bg-warn-700"
      >
        기록하러 가기
      </button>
      <button
        onClick={() => done(first.id)}
        className="shrink-0 rounded-md border border-warn-300 bg-white px-2 py-[3px] font-bold text-warn-800 hover:bg-warn-100"
      >
        요청 처리
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title={`빠진 기록 요청 ${list.length}건`}
        sub="요청한 직원의 메모와 함께 그날 빠진 기록을 보여 줍니다. 누르면 그 화면으로 이동합니다."
        footer={<Btn onClick={() => setOpen(false)}>닫기</Btn>}
      >
        <ul className="divide-y divide-ink-100">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2.5">
              <Badge tone="warn">{resName(r.rid)}</Badge>
              <span className="num text-[13px] font-semibold text-ink-700">{r.date}</span>
              <span className="min-w-0 flex-1 text-[13px] text-ink-700">
                {r.items.join(' · ')}
                {r.memo ? <span className="block text-[12px] text-ink-600">{r.memo}</span> : null}
                <span className="block text-[11.5px] text-ink-600">{staffName(state, r.fromId)} 요청 · {r.at.slice(5, 16).replace('T', ' ')}</span>
              </span>
              <Btn
                size="sm"
                variant="primary"
                onClick={() => {
                  setOpen(false)
                  setRid(r.rid)
                  go(r.screen)
                }}
              >
                기록하러 가기
              </Btn>
              <Btn size="sm" onClick={() => done(r.id)}>
                요청 처리
              </Btn>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  )
}
