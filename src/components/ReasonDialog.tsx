import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Modal } from './ui'

/* ────────────────────────────────────────────────────────────
 * 기록 수정·취소 사유 창 — 저장된 기록을 고치거나 지울 때, 마감을 풀 때 쓴다.
 *  · 사유는 2자 이상(현장 매뉴얼과 같은 기준)이고, 남긴 사유는 「변경 이력」에 그대로 쌓인다.
 *  · store.askReason({ title, onOk })로 어느 화면에서나 부를 수 있다.
 * ──────────────────────────────────────────────────────────── */

export function ReasonDialog() {
  const { reason, closeReason } = useStore()
  const [text, setText] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    setText('')
    setErr('')
  }, [reason])

  if (!reason) return null
  const min = reason.min ?? 2
  const ok = () => {
    const v = text.trim()
    if (v.length < min) {
      setErr(`사유를 ${min}자 이상 적어 주세요. (예: ${reason.placeholder ?? '반 이상이 아니라 전량'})`)
      return
    }
    reason.onOk(v)
    closeReason()
  }

  return (
    <Modal
      open
      onClose={closeReason}
      size="sm"
      title={reason.title}
      sub={reason.sub ?? '남긴 사유는 변경 이력에 작성자·시각과 함께 그대로 남습니다.'}
      footer={
        <>
          <Btn onClick={closeReason}>취소</Btn>
          <Btn variant="primary" onClick={ok}>
            <Icon.check className="h-4 w-4" /> {reason.okText ?? '사유 남기고 저장'}
          </Btn>
        </>
      }
    >
      <label className="block">
        <span className="mb-1 block text-[13.5px] font-bold text-ink-700">{reason.label ?? '수정·취소 사유'}</span>
        <textarea
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setErr('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ok()
          }}
          rows={3}
          placeholder={reason.placeholder ?? '예) 반 이상이 아니라 전량 드셔서 섭취량을 고쳤습니다.'}
          className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2 text-[13px] leading-relaxed text-ink-900 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
        />
      </label>
      <p className={err ? 'mt-1.5 text-[12.5px] font-semibold text-danger-600' : 'mt-1.5 text-[12.5px] text-ink-600'}>
        {err || '두 글자 이상 적으면 저장할 수 있습니다.'}
      </p>
    </Modal>
  )
}
