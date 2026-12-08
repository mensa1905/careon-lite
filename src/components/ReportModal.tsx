import { useState } from 'react'
import { useStore } from '../lib/store'
import { reportChain } from '../lib/ai'
import { Btn, Icon, Modal } from './ui'
import { PrintPage, PrintSection } from './PrintDocs'
import { cn } from '../lib/cn'

export function ReportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, rid, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid)
  const [active, setActive] = useState<'plan' | 'result' | 'letter'>('plan')
  if (!resident) return null
  const docs = reportChain(resident, state.plans[rid], state.results[rid])
  const doc = docs.find((d) => d.key === active) ?? docs[0]

  const printAll = () =>
    printDoc(
      <>
        {docs.map((d) => (
          <PrintPage key={d.key} title={d.title} sub={`${resident.name} · ${resident.grade} · ${resident.room}`}>
            {d.body.map((line, i) =>
              line.includes(':') && !line.startsWith(' ') && line.length < 40 ? (
                <PrintSection key={i} title={line.split(':')[0]}>
                  {line.split(':').slice(1).join(':').trim() || '—'}
                </PrintSection>
              ) : (
                <p key={i} className="mb-1 whitespace-pre-wrap text-[11px] leading-relaxed">
                  {line}
                </p>
              ),
            )}
          </PrintPage>
        ))}
      </>,
    )

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="📄 계획 기안 → 실행 결과 → 결과 보고"
      sub={`${resident.name} 수급자의 1-1-5 급여제공계획과 1-1-6 급여제공결과평가를 그대로 이어받아 문서 3종을 만듭니다.`}
      footer={
        <>
          <span className="mr-auto text-[12.5px] text-ink-600">생성문은 기관에서 필히 최종 확인 후 사용하세요.</span>
          <Btn onClick={onClose}>닫기</Btn>
          <Btn variant="primary" onClick={printAll}>
            <Icon.print className="h-4 w-4" /> 3종 문서 인쇄 / PDF
          </Btn>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap gap-1 rounded-xl bg-ink-50 p-1">
        {docs.map((d, i) => (
          <button
            key={d.key}
            onClick={() => setActive(d.key)}
            className={cn(
              'flex-1 rounded-lg px-3 py-2 text-left text-[13.5px] font-semibold transition',
              active === d.key ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-700 hover:text-ink-800',
            )}
          >
            <span className="mr-1.5 rounded bg-ink-100 px-1.5 py-0.5 text-[11px] font-bold text-ink-700">{i + 1}단계</span>
            {d.key === 'plan' ? '계획 기안문' : d.key === 'result' ? '실행 결과보고서' : '결과 보고 기안문'}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-ink-200 bg-white p-4">
        <div className="mb-2 border-b border-ink-100 pb-2 text-center">
          <div className="text-[11px] tracking-[0.3em] text-ink-600">아름다운요양원</div>
          <div className="mt-1 text-[15px] font-bold text-ink-900">{doc.title}</div>
        </div>
        <div className="space-y-2">
          {doc.body.map((line, i) => (
            <p key={i} className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-700">
              {line}
            </p>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2 text-[12.5px] text-violet-800">
        <Icon.sparkle className="h-4 w-4 shrink-0" />
        계획의 목표·제공내용과 결과평가의 판정을 이어받아 작성됩니다. 미달성 항목은 결과 보고의 조치 사항으로 자동 반영됩니다.
      </div>
    </Modal>
  )
}
