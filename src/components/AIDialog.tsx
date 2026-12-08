import { useEffect, useState } from 'react'
import { Btn, Icon, Modal } from './ui'

export function AIDialog({
  open,
  title,
  before,
  after,
  onApply,
  onClose,
  label = 'AI 생성 결과',
}: {
  open: boolean
  title: string
  before: string
  after: string
  onApply: (v: string) => void
  onClose: () => void
  label?: string
}) {
  const [value, setValue] = useState(after)
  useEffect(() => {
    if (open) setValue(after)
  }, [open, after])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Icon.sparkle className="h-4 w-4 text-violet-600" />
          {title}
        </span>
      }
      sub="생성내용과 기존내용을 비교한 뒤 적용하세요. 기관에서 필히 최종 확인해야 합니다."
      footer={
        <>
          <Btn onClick={onClose}>취소</Btn>
          <Btn variant="primary" onClick={() => onApply(value.trim())}>
            <Icon.check className="h-4 w-4" /> 이 내용으로 적용
          </Btn>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-ink-700">
            <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[11.5px]">기존 내용</span>
          </div>
          <div className="min-h-[180px] whitespace-pre-wrap rounded-xl border border-ink-200 bg-ink-50/60 p-3 text-[13.5px] leading-relaxed text-ink-800">
            {before.trim() || <span className="text-ink-600">입력된 내용이 없습니다.</span>}
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-violet-700">
            <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[11.5px]">{label}</span>
            <span className="text-[12px] font-medium text-ink-600">수정 가능</span>
          </div>
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="min-h-[180px] w-full resize-y rounded-xl border border-violet-200 bg-violet-50/40 p-3 text-[13.5px] leading-relaxed text-ink-800 focus:border-violet-400 focus:outline-none focus:ring-4 focus:ring-violet-100"
          />
        </div>
      </div>
    </Modal>
  )
}
