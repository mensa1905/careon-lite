import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Area, Badge, Btn, Card, Field, Icon, Inp, Modal, Pick } from '../components/ui'
import { PrintPage } from '../components/PrintDocs'
import { RecordSign } from '../components/RecordSign'
import { AttachThumb, MultiAttach, attachListOf } from '../components/MultiAttach'
import { docAction } from '../lib/permissions'
import { cn } from '../lib/cn'
import { PeriodJump } from '../components/PeriodBar'
import { DOW_ALL, parseISO, todayISO } from '../lib/date'
import { WOUND_CARE, WOUND_DEPTH, WOUND_EXUDATE, WOUND_ODOR } from '../data/nurseForms'
import type { MenuRecord } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 3-6 욕창발생 관리 및 처치 기록 — T181 원본 양식 그대로
 *  · ▣ [평가지표-27] 욕창 예방 및 관리 — ( 월) 욕창발생 관리 및 처치 기록
 *  · 월별(YYYY-MM) 누적 저장(10년 보관), 날짜별 회차를 추가·수정·삭제
 *  · 날짜·부위(인체 전신도)·크기·색깔·깊이·배액·냄새·처치(복수)·비고를
 *    종이 양식 그대로 한 장씩 카드로 보여 준다(화면·인쇄 같은 부품을 쓴다).
 *  · 작성자 서명(RecordSign) — 2026-12-12 사용자 지시로 확인자 서명은 화면·인쇄 모두 없앴다
 *  · A4 세로 인쇄 — 한 장에 양식 2개(홀수면 오른쪽 빈 양식, 0건이면 빈 양식 2개)
 * ──────────────────────────────────────────────────────────── */

const KEY = 'nurse-wound'
const MATRIX_MONTH = () => todayISO().slice(0, 7)
/** 인체 전신도 — 저장소 public/ 에 두고 base 경로를 붙여 본진·간략판·미니앱 어디서든 뜨게 한다 */
const BODY_IMG = `${import.meta.env.BASE_URL}body_diagram.png`

type WoundRow = MenuRecord
type Pct = { x: number; y: number }

function careListOf(v?: string) {
  return (v ?? '').split(',').map((x) => x.trim()).filter(Boolean)
}

/** `x,y`(인체도 위 백분율) → 좌표. 없거나 깨졌으면 null */
function pctOf(v?: string): Pct | null {
  const m = /^\s*([\d.]+)\s*,\s*([\d.]+)\s*$/.exec(v ?? '')
  if (!m) return null
  const x = Number(m[1])
  const y = Number(m[2])
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)) }
}

/** 자주 쓰는 부위 — 누르면 이름과 인체도 위 위치가 함께 찍힌다(전신도 3면 기준 백분율) */
const SITE_PRESETS: { label: string; x: number; y: number }[] = [
  { label: '후두부', x: 14.5, y: 13 },
  { label: '견갑부', x: 14, y: 24.5 },
  { label: '팔꿈치', x: 4.8, y: 36 },
  { label: '늑골·측면', x: 43, y: 23 },
  { label: '천골부(미골)', x: 14.5, y: 42.5 },
  { label: '대전자부', x: 43.5, y: 36 },
  { label: '좌골결절', x: 43, y: 47.5 },
  { label: '무릎', x: 74.5, y: 63.5 },
  { label: '발목', x: 9, y: 82 },
  { label: '발꿈치', x: 16, y: 85.5 },
]

function dateKo(iso?: string) {
  if (!iso) return ''
  const d = parseISO(iso)
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW_ALL[d.getDay()]}요일)`
}

/* ── 인체 전신도 — 누르면 그 자리에 빨간 점 ── */
function BodyDiagram({
  pt,
  onPick,
  width,
}: {
  pt?: Pct | null
  onPick?: (p: Pct) => void
  width?: string
}) {
  return (
    <div
      className={cn('relative mx-auto select-none', onPick && 'cursor-crosshair rounded-md outline-offset-2 hover:outline hover:outline-2 hover:outline-dashed hover:outline-brand-400')}
      style={{ width: width ?? 'min(100%, 300px)' }}
      onClick={
        onPick
          ? (e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const x = ((e.clientX - r.left) / r.width) * 100
              const y = ((e.clientY - r.top) / r.height) * 100
              onPick({
                x: Math.round(Math.min(99, Math.max(1, x)) * 10) / 10,
                y: Math.round(Math.min(99, Math.max(1, y)) * 10) / 10,
              })
            }
          : undefined
      }
      role={onPick ? 'button' : undefined}
      tabIndex={onPick ? 0 : undefined}
      aria-label={onPick ? '인체 전신도 — 욕창 부위를 눌러 표시' : undefined}
      title={onPick ? '누른 자리에 빨간 점이 찍힙니다' : undefined}
    >
      <img src={BODY_IMG} alt="욕창 발생 부위 인체 전신도" className="block w-full" draggable={false} />
      {pt ? (
        <span
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
        >
          <span className="block h-[14px] w-[14px] rounded-full border-2 border-white bg-danger-600 shadow-[0_0_0_1.5px_rgba(0,0,0,0.65)] print:h-[9px] print:w-[9px] print:border-[1.5px]" />
        </span>
      ) : null}
    </div>
  )
}

/* ── 양식 한 장 — 화면과 인쇄가 같은 부품을 쓴다 ── */
const TH =
  'w-[54px] border border-ink-400 bg-ink-50 px-1 py-[3px] text-left align-middle text-[11.5px] font-bold leading-tight text-ink-800 ' +
  'print:w-[15mm] print:border-black print:bg-neutral-200 print:px-[1.5mm] print:py-[0.6mm] print:text-[7pt]'
const TD =
  'border border-ink-400 px-1.5 py-[3px] align-middle text-[12px] leading-snug text-ink-900 ' +
  'print:border-black print:px-[1.5mm] print:py-[0.6mm] print:text-[7pt]'

function OptPill({ label, on }: { label: string; on: boolean }) {
  return (
    <span
      className={cn(
        'inline-block rounded-full px-1.5 py-[1px] leading-snug print:px-[1.5mm]',
        on
          ? 'border-2 border-brand-700 bg-brand-50 font-bold text-brand-900 print:border-black print:bg-white print:font-extrabold print:text-black'
          : 'border border-transparent text-ink-700 print:text-black',
      )}
    >
      {label}
    </span>
  )
}

/** 처치 ①~⑦ 한 줄 — 고른 줄은 굵게 + ✓ */
function CareLine({ label, on }: { label: string; on: boolean }) {
  return (
    <div
      className={cn(
        'flex items-start gap-1 rounded px-1 leading-snug print:px-0',
        on ? 'bg-brand-50 font-bold text-brand-900 print:bg-transparent print:font-extrabold print:text-black' : 'text-ink-700 print:text-black',
      )}
    >
      <span className="w-[10px] shrink-0 text-[11px] leading-snug print:w-[2.5mm] print:text-[7pt]">{on ? '✓' : ''}</span>
      <span className="min-w-0 break-words">{label}</span>
    </div>
  )
}

function Sheet({ row, print, blankYear }: { row?: WoundRow; print?: boolean; blankYear: string }) {
  const v = row?.values ?? {}
  const pt = pctOf(v.sitePt)
  const care = careListOf(v.care)
  const etc = v.careEtc ?? ''
  const careItems = WOUND_CARE.filter((c) => !c.startsWith('⑧'))
  const unknown = (all: string[], val?: string) => (val && !all.includes(val) ? val : '')

  return (
    <table className={cn('w-full table-fixed border-collapse', print ? 'text-[7pt]' : 'text-[12px]')}>
      <tbody>
        <tr>
          <th className={TH}>날짜</th>
          <td className={cn(TD, 'font-semibold')}>
            {row ? (
              dateKo(v.date) || <span className="text-ink-500">날짜 미입력</span>
            ) : (
              <span className="num">
                {blankYear}년&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;월&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;일 ( &nbsp;&nbsp;&nbsp;&nbsp; 요일)
              </span>
            )}
          </td>
        </tr>
        <tr>
          <th className={TH}>부위</th>
          <td className={cn(TD, 'px-1 pb-1.5 pt-1 text-center print:px-[1mm] print:py-[1mm]')}>
            <div className="mb-1 min-h-[18px] text-[12.5px] font-bold leading-snug text-ink-900 print:mb-[0.5mm] print:min-h-0 print:text-[7pt]">
              {v.site ?? ''}
            </div>
            <BodyDiagram pt={pt} width={print ? '62mm' : 'min(100%, 300px)'} />
          </td>
        </tr>
        <tr>
          <th className={TH}>크기</th>
          <td className={TD}>{v.size ?? ''}</td>
        </tr>
        <tr>
          <th className={TH}>색깔</th>
          <td className={TD}>{v.color ?? ''}</td>
        </tr>
        <tr>
          <th className={TH}>
            깊이
            <br />
            (정도)
          </th>
          <td className={cn(TD, 'py-1')}>
            <div className="grid grid-cols-2 gap-x-1 gap-y-[2px] print:gap-y-0">
              {WOUND_DEPTH.map((o) => (
                <OptPill key={o} label={o} on={v.depth === o} />
              ))}
            </div>
            {unknown(WOUND_DEPTH, v.depth) ? (
              <div className="mt-0.5 text-[11px] font-bold text-ink-900 print:text-[6.5pt]">기록: {v.depth}</div>
            ) : null}
          </td>
        </tr>
        <tr>
          <th className={TH}>배액</th>
          <td className={cn(TD, 'py-1')}>
            <div className="flex flex-wrap gap-x-2 gap-y-[2px] print:gap-y-0">
              {WOUND_EXUDATE.map((o) => (
                <OptPill key={o} label={o} on={v.exudate === o} />
              ))}
            </div>
            {unknown(WOUND_EXUDATE, v.exudate) ? (
              <div className="mt-0.5 text-[11px] font-bold text-ink-900 print:text-[6.5pt]">기록: {v.exudate}</div>
            ) : null}
          </td>
        </tr>
        <tr>
          <th className={TH}>냄새</th>
          <td className={cn(TD, 'py-1')}>
            <div className="flex flex-wrap gap-x-2 gap-y-[2px] print:gap-y-0">
              {WOUND_ODOR.map((o) => (
                <OptPill key={o} label={o} on={v.odor === o} />
              ))}
            </div>
            {unknown(WOUND_ODOR, v.odor) ? (
              <div className="mt-0.5 text-[11px] font-bold text-ink-900 print:text-[6.5pt]">기록: {v.odor}</div>
            ) : null}
          </td>
        </tr>
        <tr>
          <th className={TH}>처치</th>
          <td className={cn(TD, 'py-1')}>
            <div className="flex flex-col gap-[1px]">
              {careItems.map((c) => (
                <CareLine key={c} label={c} on={care.includes(c)} />
              ))}
              <div
                className={cn(
                  'flex items-start gap-1 rounded px-1 leading-snug print:px-0',
                  etc || care.includes('⑧ 기타') ? 'bg-brand-50 font-bold text-brand-900 print:bg-transparent print:font-extrabold print:text-black' : 'text-ink-700 print:text-black',
                )}
              >
                <span className="w-[10px] shrink-0 text-[11px] leading-snug print:w-[2.5mm] print:text-[7pt]">
                  {etc || care.includes('⑧ 기타') ? '✓' : ''}
                </span>
                <span className="min-w-0 break-words">
                  ⑧ 기타( <span className="border-b border-ink-400 px-1 print:border-black">{etc}</span> )
                </span>
              </div>
              {unknown(WOUND_CARE, care.find((c) => !WOUND_CARE.includes(c))) ? (
                <div className="mt-0.5 text-[11px] font-bold text-ink-900 print:text-[6.5pt]">
                  기록: {care.find((c) => !WOUND_CARE.includes(c))}
                </div>
              ) : null}
            </div>
          </td>
        </tr>
        <tr>
          <th className={cn(TH, 'align-top')}>비고</th>
          <td className={cn(TD, 'align-top')}>
            <div className="min-h-[52px] whitespace-pre-wrap break-words print:min-h-[24mm]">{v.memo ?? ''}</div>
          </td>
        </tr>
      </tbody>
    </table>
  )
}

export function WoundCarePage() {
  const { state, rid, update, setFlash, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [ym, setYm] = useState(MATRIX_MONTH)
  const [form, setForm] = useState<WoundRow | null>(null)

  const rows = useMemo(
    () =>
      (state.records?.[KEY] ?? [])
        .filter((x) => x.rid === resident.id && (x.values.date ?? '').startsWith(ym))
        .slice()
        .sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? '') || b.id.localeCompare(a.id)),
    [state.records, resident.id, ym],
  )
  const acc = docAction(state, KEY, rows.length > 0, rows[0]?.values.author)
  const photosOf = (id: string) => attachListOf(state, `${KEY}|${id}`)
  const authorName = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? ''
  const yearOf = (iso: string) => iso.slice(0, 4)

  const blank = (): WoundRow => ({
    id: `wound-${resident.id}-${Date.now()}`,
    rid: resident.id,
    values: {
      date: todayISO(),
      site: '',
      /* 인체 전신도 위 위치 — 'x,y' 백분율. 없으면 글자만 보여 준다 */
      sitePt: '',
      size: '',
      color: '',
      depth: '',
      exudate: '',
      odor: '',
      care: '',
      careEtc: '',
      /* 치유(마감)일 — 값이 있으면 37번 욕창 치유율의 「치유」로 센다 */
      healed: '',
      memo: '',
      author: state.session?.userId ?? '',
    },
  })

  const save = () => {
    if (!form) return
    if (!form.values.date) {
      setFlash('날짜를 먼저 적어 주세요.')
      return
    }
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records[KEY] ?? []
      const i = list.findIndex((x) => x.id === form.id)
      const next: WoundRow = { ...form, values: { ...form.values, at: todayISO() } }
      if (i >= 0) list[i] = next
      else list.unshift(next)
      d.records[KEY] = list
    })
    setForm(null)
    setFlash('욕창발생 관리·처치 기록을 저장했습니다.')
  }

  /** 사진만 올리고 저장하지 않고 닫으면 그 첨부 목록을 지운다 */
  const closeForm = () => {
    const f = form
    setForm(null)
    if (!f) return
    const exists = (state.records?.[KEY] ?? []).some((x) => x.id === f.id)
    if (exists) return
    update((d) => {
      if (d.attachLists?.[`${KEY}|${f.id}`]) delete d.attachLists[`${KEY}|${f.id}`]
    })
  }

  const remove = async (row: WoundRow) => {
    if (!acc.canDelete) {
      setFlash('삭제 권한이 없습니다. 5-4 권한 설정에서 대표가 조정합니다.')
      return
    }
    if (!await askConfirm(`${dateKo(row.values.date)} ${row.values.site || ''} 기록을 지울까요?`)) return
    update((d) => {
      d.records = d.records ?? {}
      d.records[KEY] = (d.records[KEY] ?? []).filter((x) => x.id !== row.id)
      if (d.attachLists?.[`${KEY}|${row.id}`]) delete d.attachLists[`${KEY}|${row.id}`]
    })
    setFlash('욕창 기록을 지웠습니다.')
  }

  const print = () => {
    const monthLabel = `${ym.slice(0, 4)}-${ym.slice(5, 7)}`
    /* 종이 양식처럼 날짜 순(오래된 것부터)으로, 한 장에 2개씩 */
    const asc = rows.slice().sort((a, b) => (a.values.date ?? '').localeCompare(b.values.date ?? '') || a.id.localeCompare(b.id))
    const pairs: (WoundRow | undefined)[][] = []
    for (let i = 0; i < Math.max(asc.length, 2); i += 2) pairs.push([asc[i], asc[i + 1]])
    printDoc(
      <PrintPage
        title={`(${Number(ym.slice(5, 7))}월) 욕창발생 관리 및 처치 기록`}
        sub="▣ [평가지표-27] 욕창 예방 및 관리"
        approval="none"
        footer={`■ 아름다운요양원 간호기록지 「욕창발생 관리 및 처치 기록」 양식 준용 · ${monthLabel} · ${rows.length}건 · 작성자 ${authorName(state.session?.userId)}`}
      >
        <table className="w-full border-collapse text-[8pt]">
          <tbody>
            <tr>
              <th className="w-[22mm] border border-black bg-neutral-200 px-1.5 py-[1mm] text-left font-bold">수급자 명</th>
              <td className="border border-black px-1.5 py-[1mm]">{resident.name}</td>
              <th className="w-[12mm] border border-black bg-neutral-200 px-1.5 py-[1mm] text-left font-bold">성별</th>
              <td className="w-[16mm] border border-black px-1.5 py-[1mm]">{resident.gender}</td>
              <th className="w-[12mm] border border-black bg-neutral-200 px-1.5 py-[1mm] text-left font-bold">등급</th>
              <td className="w-[20mm] border border-black px-1.5 py-[1mm]">{resident.grade}</td>
            </tr>
          </tbody>
        </table>
        {pairs.map((pair, pi) => (
          <div
            key={`pg-${pi}`}
            style={pi < pairs.length - 1 ? { breakAfter: 'page', pageBreakAfter: 'always' } : undefined}
          >
            {/* 2장째부터 — 수급자와 서식 이름을 한 줄 다시 적어 두어 흩어져도 찾을 수 있게 */}
            {pi > 0 ? (
              <div className="mb-[1.5mm] flex items-baseline justify-between border-b border-black pb-[1mm] text-[7.5pt]">
                <span className="font-bold">
                  ▣ [평가지표-27] 욕창 예방 및 관리 — ({Number(ym.slice(5, 7))}월) 욕창발생 관리 및 처치 기록
                </span>
                <span className="shrink-0 pl-2">
                  {resident.name} · {resident.gender} · {resident.grade}
                </span>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-1.5">
              {pair.map((r, i) => (
                <div key={r ? `p-${r.id}` : `blank-${pi}-${i}`}>
                  <Sheet row={r} print blankYear={yearOf(ym)} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="3-6"
        title="욕창발생 관리 및 처치 기록"
        sign={false}
        desc="2026 간호기록지 「▣ [평가지표-27] 욕창 예방 및 관리 — (월) 욕창발생 관리 및 처치 기록」 그대로입니다. 날짜마다 한 장씩, 부위는 인체 전신도에 점으로 찍어 남기고 깊이·배액·냄새·처치는 원본 선택지에 표시합니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 기록지 출력
            </Btn>
            <Btn variant="primary" disabled={rows.length ? !acc.canEdit : !acc.canWrite} onClick={() => setForm(blank())}>
              <Icon.plus className="h-4 w-4" /> 발생 기록 추가
            </Btn>
          </>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setYm((v) => (Number(v.slice(5, 7)) === 1 ? `${Number(v.slice(0, 4)) - 1}-12` : `${v.slice(0, 4)}-${String(Number(v.slice(5, 7)) - 1).padStart(2, '0')}`))}
              aria-label="이전 달"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">
              {ym.slice(0, 4)}년 {Number(ym.slice(5, 7))}월
            </span>
            <button
              type="button"
              onClick={() => setYm((v) => (Number(v.slice(5, 7)) === 12 ? `${Number(v.slice(0, 4)) + 1}-01` : `${v.slice(0, 4)}-${String(Number(v.slice(5, 7)) + 1).padStart(2, '0')}`))}
              aria-label="다음 달"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
            <Btn size="sm" className="ml-1" onClick={() => setYm(MATRIX_MONTH())}>
              이번 달
            </Btn>
            <PeriodJump mode="month" value={ym} onPick={setYm} />
          </div>
          <Badge tone="brand">{resident.name} · {resident.grade}</Badge>
          <Badge tone={rows.length ? 'warn' : 'gray'}>{rows.length}건</Badge>
          <span className="ml-auto hidden text-[12px] text-ink-600 sm:inline">월별 누적 저장 · 인체도에 부위 표시 · A4 한 장에 2건 인쇄</span>
        </div>

        {/* 원본 양식 머리 — ▣ 지표명 / ( 월) 제목 / 수급자 명·성별·등급 */}
        <div className="border-b-2 border-ink-800 bg-ink-50/40 px-3 py-2.5 sm:px-4">
          <div className="text-[12px] font-bold text-ink-800">▣ [평가지표-27] 욕창 예방 및 관리</div>
          <div className="mt-0.5 text-center text-[17px] font-extrabold tracking-tight text-ink-900">
            ( {Number(ym.slice(5, 7))} 월) 욕창발생 관리 및 처치 기록
          </div>
          <table className="mt-2 w-full max-w-[560px] border-collapse text-[12px]">
            <tbody>
              <tr>
                <th className="w-[74px] whitespace-nowrap border border-ink-400 bg-ink-100 px-2 py-1 text-left font-bold text-ink-800 sm:w-[86px]">수급자 명</th>
                <td className="whitespace-nowrap border border-ink-400 px-2 py-1 font-semibold text-ink-900">{resident.name}</td>
                <th className="w-[50px] whitespace-nowrap border border-ink-400 bg-ink-100 px-2 py-1 text-left font-bold text-ink-800 sm:w-[54px]">성별</th>
                <td className="whitespace-nowrap border border-ink-400 px-2 py-1 text-ink-900">{resident.gender}</td>
                <th className="w-[50px] whitespace-nowrap border border-ink-400 bg-ink-100 px-2 py-1 text-left font-bold text-ink-800 sm:w-[54px]">등급</th>
                <td className="whitespace-nowrap border border-ink-400 px-2 py-1 text-ink-900">{resident.grade}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {rows.length === 0 ? (
          <div className="border-b border-ink-100 px-3 py-3 text-center text-[13px] text-ink-700 sm:px-4">
            이 달의 욕창 발생 기록이 없습니다. 욕창이 발생하면 <b className="text-ink-900">[발생 기록 추가]</b>로 부위·사진·처치를 남겨 주세요.
            <div className="mt-1 text-[12px] text-ink-600">아래는 실제로 인쇄되는 빈 양식입니다(한 장에 2건).</div>
          </div>
        ) : null}

        <div className="grid gap-3 p-3 sm:p-4 md:grid-cols-2">
          {(rows.length ? rows : [undefined, undefined]).map((r, i) =>
            r ? (
              <div key={r.id} className="rounded-xl border border-ink-300 bg-white p-2 shadow-[0_1px_2px_rgba(16,17,20,0.06)]">
                <Sheet row={r} blankYear={yearOf(ym)} />
                <div className="mt-2 space-y-1.5 border-t border-dashed border-ink-300 pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {photosOf(r.id).length ? (
                      <>
                        <div className="flex items-center gap-1">
                          {photosOf(r.id).slice(0, 3).map((f, k) => (
                            <AttachThumb key={`${f.name}-${k}`} file={f} />
                          ))}
                        </div>
                        <span className="text-[11.5px] font-bold text-ink-800">사진 {photosOf(r.id).length}장</span>
                      </>
                    ) : (
                      <span className="text-[11.5px] text-ink-500">사진 없음</span>
                    )}
                    {r.values.healed ? (
                      <Badge tone="brand">치유 완료 {r.values.healed}</Badge>
                    ) : (
                      <Badge tone="warn">치료 중</Badge>
                    )}
                    <span className="ml-auto flex gap-1">
                      <button
                        type="button"
                        onClick={() => setForm({ ...r, values: { ...r.values } })}
                        className="rounded-md border border-ink-200 px-2.5 py-1 text-[12px] font-bold text-ink-800 hover:bg-ink-50"
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(r)}
                        className="rounded-md border border-danger-200 px-2.5 py-1 text-[12px] font-bold text-danger-600 hover:bg-danger-50"
                      >
                        삭제
                      </button>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-ink-50/70 px-2 py-1">
                    <span className="text-[11px] font-bold text-ink-700">작성자 서명</span>
                    <RecordSign
                      screen={KEY}
                      docKey={KEY}
                      docNo="3-6"
                      docTitle="욕창발생 관리 및 처치 기록"
                      scope={`${r.id}|staff`}
                      snapshot={`욕창발생 관리·처치 · ${resident.name} · ${r.values.date} ${r.values.site}`}
                      compact
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div key={`blank-${i}`} className="rounded-xl border border-dashed border-ink-300 bg-ink-50/30 p-2">
                <Sheet blankYear={yearOf(ym)} />
              </div>
            ),
          )}
        </div>

        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · 원본 T181의 깊이(①~④)·배액(①~③)·냄새(①~③)·처치(①~⑦+⑧기타) 항목을 그대로 따르고, 고른 항목만 굵게 표시합니다. 처치는 여러 개를 함께 고를 수 있습니다.
          <br />· 부위는 <b className="text-ink-800">인체 전신도</b>를 눌러 그 자리에 점을 찍고(빠른 선택 버튼은 이름과 위치를 함께 채웁니다), 글자로도 적을 수 있습니다.
          <br />· 사진은 IndexedDB에 보관하고 화면에는 장수·미리보기로, 출력물에는 장수를 적습니다. 이 기록이 평가 서류 「욕창 예방 및 관리」 지표의 증빙입니다.
          <br />· <b className="text-ink-800">치유(마감)일</b>은 화면 기록에만 두고, 평가 37번 「욕창 치유율 산출표」가 이 값으로 치유율을 계산해 출력합니다.
        </div>
      </Card>

      <Modal
        open={!!form}
        onClose={closeForm}
        size="xl"
        title="욕창발생 관리 및 처치 기록"
        sub={`${resident.name} · ${resident.grade} · T181 원본 양식`}
        footer={
          <>
            <Btn onClick={closeForm}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              <Icon.save className="h-3.5 w-3.5" /> 저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="날짜">
              <Inp type="date" value={form.values.date ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, date: v } })} />
            </Field>
            <Field label="크기">
              <Inp value={form.values.size ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, size: v } })} placeholder="예) 2.5×1.8cm" />
            </Field>

            <Field label="부위 — 인체도에서 눌러 표시하거나 직접 입력" className="sm:col-span-2">
              <div className="rounded-xl border border-ink-200 bg-ink-50/40 p-2">
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <div className="shrink-0 self-center">
                    <BodyDiagram
                      pt={pctOf(form.values.sitePt)}
                      width="min(100%, 240px)"
                      onPick={(p) => setForm({ ...form, values: { ...form.values, sitePt: `${p.x},${p.y}` } })}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Inp
                        value={form.values.site ?? ''}
                        onChange={(v) => setForm({ ...form, values: { ...form.values, site: v } })}
                        placeholder="예) 천골부(미골) / 오른쪽 발꿈치"
                        className="min-w-[180px] flex-1"
                      />
                      {form.values.sitePt ? (
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, values: { ...form.values, sitePt: '' } })}
                          className="rounded-md border border-ink-300 bg-white px-2 py-1 text-[11.5px] font-bold text-ink-700 hover:bg-ink-100"
                        >
                          위치 표시 지우기
                        </button>
                      ) : null}
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-3">
                      {SITE_PRESETS.map((s) => {
                        const on = form.values.site === s.label
                        return (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                values: { ...form.values, site: s.label, sitePt: on ? '' : `${s.x},${s.y}` },
                              })
                            }
                            className={cn(
                              'rounded-lg border-2 px-1.5 py-[3px] text-[11.5px] font-bold leading-snug',
                              on ? 'border-brand-700 bg-brand-50 text-brand-900' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                            )}
                          >
                            {s.label}
                          </button>
                        )
                      })}
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-600">
                      인체도를 누르면 그 자리에 <b className="text-danger-600">빨간 점</b>이 찍힙니다 — 기록지·인쇄에 같은 자리로 표시됩니다.
                      빠른 선택 버튼은 부위 이름과 위치를 함께 채웁니다(한 번 더 누르면 표시가 지워집니다).
                    </p>
                  </div>
                </div>
              </div>
            </Field>

            <Field label="색깔">
              <Inp value={form.values.color ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, color: v } })} placeholder="예) 적색 / 담홍색 / 검붉은색" />
            </Field>
            <Field label="치유(마감)일">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={form.values.healed ?? ''}
                  onChange={(e) => setForm({ ...form, values: { ...form.values, healed: e.target.value } })}
                  className="rounded-lg border border-ink-200 px-2 py-1 text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, values: { ...form.values, healed: form.values.healed ? '' : todayISO() } })}
                  className={cn(
                    'h-8 rounded-lg border px-2.5 text-[12.5px] font-bold',
                    form.values.healed ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-800',
                  )}
                >
                  {form.values.healed ? '✓ 치유 완료' : '치유 완료로 표시'}
                </button>
                <span className="text-[11px] text-ink-600">비우면 치료 중 · 37번 치유율에 반영</span>
              </div>
            </Field>

            <Field label="깊이(정도)" className="sm:col-span-2">
              <Pick value={form.values.depth ?? ''} onPick={(v) => setForm({ ...form, values: { ...form.values, depth: v } })} options={WOUND_DEPTH.map((x) => ({ value: x, label: x }))} />
            </Field>
            <Field label="배액">
              <Pick value={form.values.exudate ?? ''} onPick={(v) => setForm({ ...form, values: { ...form.values, exudate: v } })} options={WOUND_EXUDATE.map((x) => ({ value: x, label: x }))} />
            </Field>
            <Field label="냄새">
              <Pick value={form.values.odor ?? ''} onPick={(v) => setForm({ ...form, values: { ...form.values, odor: v } })} options={WOUND_ODOR.map((x) => ({ value: x, label: x }))} />
            </Field>
            <Field label="처치 (복수 선택)" className="sm:col-span-2">
              <div className="flex flex-wrap gap-1">
                {WOUND_CARE.filter((c) => !c.startsWith('⑧')).map((c) => {
                  const list = careListOf(form.values.care)
                  const on = list.includes(c)
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm({ ...form, values: { ...form.values, care: (on ? list.filter((x) => x !== c) : [...list, c]).join(',') } })}
                      className={cn(
                        'rounded-md border-2 px-1.5 py-[3px] text-[11.5px] leading-snug',
                        on ? 'border-brand-700 bg-brand-100 font-bold text-brand-900' : 'border-slate-500 bg-white text-ink-800',
                      )}
                    >
                      {on ? '☑' : '☐'} {c}
                    </button>
                  )
                })}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="text-[11.5px] font-bold text-ink-700">⑧ 기타</span>
                <Inp value={form.values.careEtc ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, careEtc: v } })} placeholder="직접 입력 — 예) 항생제 연고 도포" className="flex-1" />
              </div>
            </Field>
            <Field label="부위 사진 (여러 장 · IndexedDB 보관)" className="sm:col-span-2">
              <MultiAttach
                storeKey={`${KEY}|${form.id}`}
                files={attachListOf(state, `${KEY}|${form.id}`)}
                editing
                title="부위 사진"
                hint="사진 여러 장 · PDF 800KB까지 — 촬영일 기준으로 계속 추가"
                emptyLabel="부위 사진 올리기"
                onChange={(next) =>
                  update((d) => {
                    d.attachLists = d.attachLists ?? {}
                    d.attachLists[`${KEY}|${form.id}`] = next
                  })
                }
              />
            </Field>
            <Field label="비고" className="sm:col-span-2">
              <Area value={form.values.memo ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, memo: v } })} rows={2} placeholder="예) 2일 간격 드레싱, 주변 발적 감소. 다음 주 처치과 방문 예정." />
            </Field>
            <Field label="작성자">
              <select
                value={form.values.author ?? ''}
                onChange={(e) => setForm({ ...form, values: { ...form.values, author: e.target.value } })}
                className="field"
              >
                {state.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="rounded-lg border border-brand-200 bg-brand-50/50 px-2.5 py-2 text-[12px] leading-relaxed text-brand-800">
              저장한 뒤 기록지 카드에서 <b>작성자 서명</b>을 날인합니다. 서명은 10-12 전자서명 관리에 기록됩니다.
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
