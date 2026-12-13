import { useState } from 'react'
import { useStore } from '../lib/store'
import { Icon, Modal, Btn } from '../components/ui'
import { PrintPage, PrintSection } from '../components/PrintDocs'
import type { ManualItem } from '../data/evalManual'
import { evalInfographicUrl } from '../data/evalRubric'

/* ────────────────────────────────────────────────────────────
 * 인포그래픽 카드 — 지표를 펼치면 그 지표의 2025년 매뉴얼 그림(1장)이 함께 온다
 *   ① 작게 미리 보기  ② [확대] — 화면 가득, 원본 크기로도 볼 수 있다
 *   ③ [인쇄] — A4 한 장으로 (미니앱에는 인쇄가 없다 → 버튼을 숨긴다)
 *  · 파일은 public/eval/NN_이름.png (40장) — 미니앱은 같은 폴더에 펼쳐 담는다
 * ──────────────────────────────────────────────────────────── */

const isMini = () => typeof window !== 'undefined' && !!(window as unknown as { __CAREON_MINIAPP__?: boolean }).__CAREON_MINIAPP__

export function EvalInfographic({ manual }: { manual: ManualItem }) {
  const { printDoc, setFlash } = useStore()
  const [open, setOpen] = useState(false)
  const [natural, setNatural] = useState(false)
  const url = evalInfographicUrl(manual.no)
  if (!url || !manual.infographic) return null

  const print = () => {
    /* 그림 파일을 먼저 받아 둔 뒤 인쇄한다 — 인쇄 창이 뜨는 순간 빈 종이가 나오지 않게 */
    const img = new Image()
    img.onload = () => {
      printDoc(
        <PrintPage
          title={`${manual.no}. ${manual.title}`}
          sub={`2025년 노인요양공동생활가정 평가 — 만점 컷라인·체크리스트 (${manual.score ?? ''}점)`}
        >
          <PrintSection title="평가 지표 인포그래픽">
            <img src={url} alt={`${manual.no} ${manual.title} 인포그래픽`} style={{ width: '100%', display: 'block' }} />
          </PrintSection>
        </PrintPage>,
      )
    }
    img.onerror = () => setFlash('인포그래픽 파일을 불러오지 못했습니다 — 화면을 새로 고친 뒤 다시 시도해 주세요.')
    img.src = url
  }

  return (
    <>
      <div className="mt-2 overflow-hidden rounded-xl border border-ink-200 bg-white" data-infographic={manual.no}>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-3 py-1.5">
          <span className="grid h-5 w-5 place-items-center rounded-md bg-hq-800 text-white">
            <Icon.camera className="h-3 w-3" />
          </span>
          <span className="text-[13px] font-extrabold text-ink-900">인포그래픽</span>
          <span className="text-[11.5px] font-semibold text-ink-700">2025년 매뉴얼 원문 — 배점·체크리스트·감점 함정</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-hq-800 px-2.5 text-[12px] font-bold text-white shadow-sm transition hover:bg-hq-900"
            >
              <Icon.search className="h-3.5 w-3.5" /> 확대
            </button>
            {!isMini() ? (
              <button
                type="button"
                onClick={print}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 text-[12px] font-bold text-ink-800 transition hover:bg-ink-50"
              >
                <Icon.print className="h-3.5 w-3.5" /> 인쇄
              </button>
            ) : null}
          </div>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="block w-full bg-ink-50" title="눌러서 크게 보기">
          <img
            src={url}
            alt={`${manual.no}. ${manual.title} 인포그래픽`}
            loading="lazy"
            className="max-h-[260px] w-full object-cover object-top"
          />
        </button>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`${manual.no}. ${manual.title} — 인포그래픽`}
        sub="2025년 노인요양공동생활가정 평가매뉴얼 원문 기준"
        size="xl"
        footer={
          <>
            <Btn onClick={() => setNatural((v) => !v)}>{natural ? '화면에 맞추기' : '원본 크기'}</Btn>
            {!isMini() ? (
              <Btn variant="primary" onClick={print}>
                <Icon.print className="h-4 w-4" /> 인쇄
              </Btn>
            ) : null}
            <Btn onClick={() => setOpen(false)}>닫기</Btn>
          </>
        }
      >
        <div className={natural ? 'overflow-auto' : ''}>
          <img
            src={url}
            alt={`${manual.no}. ${manual.title} 인포그래픽`}
            className={natural ? 'block h-auto max-w-none' : 'block h-auto w-full'}
            style={natural ? { width: '1400px' } : undefined}
          />
        </div>
      </Modal>
    </>
  )
}
