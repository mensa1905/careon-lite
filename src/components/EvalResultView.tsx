import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Icon, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import type { EvalFormDef } from '../data/evalForms'
import { orgFormTitle } from '../lib/evalForms'
import type { EvalFile } from '../lib/types'
import { previewOf, type PreviewBlock } from '../lib/attachPreview'
import { AttachPaper, usePreview, fileKindLabel } from './AttachPreview'
import { checklistRowsOf, kickRowsOf, rowChecked, type ChecklistRow } from '../lib/formChecklist'
import { resolveKickList } from '../lib/evalKicks'

/* ────────────────────────────────────────────────────────────
 * [결과 보기] — 첨부·체크 중심 서식의 통합 결과 화면
 *
 *   평가자가 이 지표를 볼 때 실제로 넘겨 보는 순서 그대로 세운다.
 *     ① 계획 (공문·계획서)  →  ② 결과 (공문·결과서)  →  ③ 보고서 (본문·증빙)
 *     →  ④ 확인 사항 (체크리스트·메모)
 *   · 내용을 새로 쓰지 않아도 되는 서식(901·902·915·931·933 …)은
 *     [출력] 대신 [결과 보기]를 열어 이 통합 화면을 보고, 여기서 [출력]을 누른다.
 *   · 인쇄는 화면에 보이는 그대로 — PDF 모든 쪽·이미지·한글 요약이 함께 나간다.
 * ──────────────────────────────────────────────────────────── */

const SECTIONS = [
  { key: 'plan' as const, no: '①', label: '계획', sub: '공문 · 계획서', tone: 'emerald' as const, bar: 'bg-emerald-500', head: 'bg-emerald-50', chip: 'bg-emerald-600' },
  { key: 'result' as const, no: '②', label: '결과', sub: '공문 · 결과서', tone: 'blue' as const, bar: 'bg-blue-500', head: 'bg-blue-50', chip: 'bg-blue-600' },
  { key: 'report' as const, no: '③', label: '보고서', sub: '본문 · 증빙', tone: 'amber' as const, bar: 'bg-amber-500', head: 'bg-amber-50', chip: 'bg-amber-600' },
]

export function EvalResultViewModal({
  open,
  form,
  itemNo,
  itemTitle,
  verdict,
  onClose,
}: {
  open: boolean
  form: EvalFormDef | null
  itemNo: number
  itemTitle: string
  /** 지표 판정 — 충족·부족·진행 중 … */
  verdict?: string
  onClose: () => void
}) {
  const { state, update, printDoc, setFlash } = useStore()
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const files = useMemo<EvalFile[]>(() => {
    if (!form) return []
    const list = state.evalAttach?.[String(itemNo)] ?? []
    return list.filter((f) => (f.slot ?? 'report') !== 'photo' && (f.formNo == null || f.formNo === form.no))
  }, [state.evalAttach, itemNo, form])

  const photos = useMemo<EvalFile[]>(() => {
    if (!form) return []
    const list = state.evalAttach?.[String(itemNo)] ?? []
    return list.filter((f) => f.slot === 'photo' && (f.formNo ?? form.no) === form.no)
  }, [state.evalAttach, itemNo, form])

  /* 이 서식의 가장 최근 저장본 — 확인 사항(체크·메모)은 여기서 읽는다 */
  const doc = useMemo(() => {
    if (!form) return undefined
    return [...(state.evalFormDocs ?? [])]
      .filter((d) => d.formNo === form.no && d.itemNo === itemNo)
      .sort((a, b) => b.at.localeCompare(a.at))[0]
  }, [state.evalFormDocs, form, itemNo])

  const values = (doc?.values ?? {}) as Record<string, string>

  /* ④ 확인 사항 줄 + ⑤ 감점 방지 — 서식이 세운 확인 칸(901·902·915) 또는 그 지표 매뉴얼 ①②③.
   *  매뉴얼 줄은 지표 패널·[수정] 창과 같은 칸을 읽어 늘 같은 상태로 보인다(2026-12-07). */
  const checkRows = checklistRowsOf(form, itemNo)
  const kickRows = kickRowsOf(resolveKickList(state, todayISO(), itemNo))
  const checkDone = checkRows.filter((r) => rowChecked(state, r, itemNo, values)).length
  const memoText = (values.memo ?? '').trim()
  /* 예전에 앱에서 길게 적어 둔 내용(회의 내용·세부내용 …) — 지우지 않고 아래에 그대로 보여 준다.
   *  2026-12-07 개편 전에 저장한 서식도 [결과 보기]에서 내용이 사라지지 않게 한다. */
  const oldMemos = form
    ? form.fields
        .filter((f) => f.kind === 'multi' && f.key !== 'memo')
        .map((f) => ({ key: f.key, label: f.label, value: (values[f.key] ?? '').trim() }))
        .filter((r) => r.value)
    : []
  /* 세부 칸 — 파일에 들어 있는 사실값(날짜·구분·장소)만 한 줄씩 */
  const factRows = form
    ? form.fields
        .filter((f) => ['text', 'date', 'radio', 'time'].includes(f.kind ?? 'text'))
        .map((f) => ({ key: f.key, label: f.label, value: (values[f.key] ?? '').trim() }))
        .filter((r) => r.value)
    : []

  const groups = SECTIONS.map((s) => ({ ...s, files: files.filter((f) => (f.slot ?? 'report') === s.key) }))
  const totalFiles = files.length

  /* 출력 — 지금 화면의 미리보기를 그대로 종이로 */
  const print = async () => {
    if (!form) return
    /* 아직 풀지 않은 첨부가 있으면 인쇄 전에 모두 풀어 둔다 */
    const resolved: { file: EvalFile; block: PreviewBlock }[] = []
    for (const f of [...files, ...photos]) {
      try {
        resolved.push({ file: f, block: await previewOf(f) })
      } catch {
        /* 한 건을 못 풀어도 나머지는 인쇄한다 */
      }
    }
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    update((d) => {
      d.evalIssues = [
        {
          id: `ei${Date.now()}`,
          formNo: form.no,
          title: orgFormTitle(form, state),
          itemNo,
          period: doc?.period ?? '',
          rid: doc?.rid,
          by,
          at: fmtKo(todayISO()),
        },
        ...(d.evalIssues ?? []),
      ].slice(0, 60)
    })
    printDoc(
      <ResultPrint
        form={form}
        title={title}
        itemNo={itemNo}
        itemTitle={itemTitle}
        verdict={verdict}
        orgName={state.orgInfo?.name ?? '아름다운요양원'}
        state={state}
        doc={doc}
        values={values}
        checkRows={checkRows}
        checkDone={checkDone}
        kickRows={kickRows}
        factRows={factRows}
        oldMemos={oldMemos}
        memoText={memoText}
        groups={groups.map((g) => ({ no: g.no, label: g.label, sub: g.sub, files: resolved.filter((r) => g.files.some((x) => x === r.file)).map((r) => r) }))}
        photos={resolved.filter((r) => photos.includes(r.file))}
      />,
    )
    setFlash('계획 → 결과 → 보고서 → 확인 사항을 한 번에 인쇄 창으로 보냈습니다.')
  }

  if (!form) return null

  const title = orgFormTitle(form, state)
  const docAt = doc?.at ?? ''
  const statusText = doc ? (doc.status === '임시저장' ? '임시저장' : '저장됨') : '확인 사항 미저장'

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-hq-800 text-white">
            <Icon.doc className="h-4 w-4" />
          </span>
          <span className="break-keep">{title}</span>
          <span className="rounded-md bg-ink-100 px-1.5 py-[2px] text-[11.5px] font-bold text-ink-700">
            {form.self ? '자체 서식' : `공단서식 ${form.no}`}
          </span>
        </span>
      }
      sub={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="num font-bold text-ink-800">{itemNo}번 지표</span>
          {verdict ? (
            <span
              className={cn(
                'rounded px-1.5 py-[1px] text-[11.5px] font-bold',
                verdict === '충족' ? 'bg-brand-50 text-brand-700' : verdict === '부족' ? 'bg-danger-50 text-danger-600' : 'bg-warn-50 text-warn-700',
              )}
            >
              {verdict}
            </span>
          ) : null}
          <span className="text-ink-600">
            첨부 {totalFiles}건 {photos.length ? `· 사진 ${photos.length}장 ` : ''}· {statusText}
            {docAt ? ` (${docAt.slice(0, 10).replace(/-/g, '.')} ${doc?.author ?? ''})` : ''}
          </span>
        </span>
      }
      footer={
        <>
          <span className="mr-auto hidden items-center gap-1 text-[12.5px] text-ink-600 sm:flex">
            <Icon.alert className="h-3.5 w-3.5" /> 화면에 보이는 순서 그대로 인쇄됩니다 — 계획 → 결과 → 보고서 → 확인 사항
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-ink-300 bg-white px-4 text-[13px] font-bold text-ink-700 hover:bg-ink-50"
          >
            닫기
          </button>
          <button
            type="button"
            onClick={() => void print()}
            title="이 통합 미리보기 전체를 인쇄합니다"
            className="inline-flex h-9 min-w-[92px] items-center justify-center gap-1.5 rounded-lg bg-hq-800 px-4 text-[13px] font-bold text-white shadow-sm transition hover:bg-hq-900"
          >
            <Icon.print className="h-4 w-4" /> 출력
          </button>
        </>
      }
    >
      <div ref={scrollRef} className="space-y-3" data-result-view={form.no}>
        {/* 머리 요약 — 세 칸이 각각 몇 건인지 한 줄로 */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-ink-50/70 px-3 py-2">
          <span className="text-[12.5px] font-bold text-ink-800">평가자 확인 순서</span>
          {groups.map((g, i) => (
            <span key={g.key} className="flex items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11.5px] font-extrabold ring-1',
                  g.files.length ? 'bg-white text-ink-700 ring-ink-300' : 'bg-white/60 text-ink-600 ring-ink-200',
                )}
              >
                <span className={cn('grid h-4 w-4 place-items-center rounded-full text-[10px] font-extrabold text-white', g.files.length ? g.chip : 'bg-ink-300')}>
                  {i + 1}
                </span>
                {g.label}
                <b className="num">{g.files.length}</b>
              </span>
              <Icon.chevron className="h-3 w-3 text-ink-500" />
            </span>
          ))}
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-[2px] text-[11.5px] font-extrabold text-ink-700 ring-1 ring-ink-300">
            <span className="grid h-4 w-4 place-items-center rounded-full bg-ink-700 text-[10px] text-white">4</span>
            확인 사항
            <b className="num">
              {checkDone}/{checkRows.length}
            </b>
          </span>
          {kickRows.length ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-[2px] text-[11.5px] font-extrabold text-ink-700 ring-1 ring-ink-300">
              <span className="grid h-4 w-4 place-items-center rounded-full bg-amber-500 text-[10px] text-white">5</span>
              감점 방지
              <b className="num">{kickRows.length}</b>
            </span>
          ) : null}
        </div>

        {groups.map((g) => (
          <ResultSection key={g.key} section={g} />
        ))}

        {/* ④ 확인 사항 — 체크 결과 + 메모 · ⑤ 감점 방지 */}
        <ResultChecks
          rows={checkRows}
          state={state}
          itemNo={itemNo}
          values={values}
          hasDoc={!!doc}
          memoText={memoText}
          factRows={factRows}
          oldMemos={oldMemos}
        />
        <ResultKicks rows={kickRows} />

        {/* 붙임 — 증빙 사진 */}
        {photos.length ? (
          <section className="overflow-hidden rounded-xl border border-ink-200 bg-white" data-result-photos>
            <div className="flex items-center gap-2 border-b border-ink-100 bg-ink-50/80 px-3 py-2">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-ink-700 text-[10px] font-extrabold text-white">붙</span>
              <span className="text-[13.5px] font-extrabold text-ink-900">붙임 — 증빙 사진</span>
              <span className="num ml-auto text-[11.5px] font-bold text-ink-700">{photos.length}장</span>
            </div>
            <div className="grid grid-cols-2 gap-2 p-2.5 sm:grid-cols-3">
              {photos.map((f) => (
                <PhotoThumb key={`${f.name}-${f.date}-${f.ref ?? ''}`} file={f} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </Modal>
  )
}

function PhotoThumb({ file }: { file: EvalFile }) {
  const block = usePreview(file)
  return (
    <div className="overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
      {block?.kind === 'image' ? (
        <img src={block.src} alt={file.name} className="h-[110px] w-full object-cover" />
      ) : (
        <div className="grid h-[110px] place-items-center text-[11px] text-ink-600">{fileKindLabel(file)}</div>
      )}
      <div className="truncate bg-white px-1.5 py-[2px] text-[10.5px] font-semibold text-ink-800" title={file.name}>
        {file.name}
      </div>
    </div>
  )
}

/** ①·②·③ 한 칸 — 색 띠 + 머리 + 파일 미리보기 */
function ResultSection({
  section,
}: {
  section: {
    key: string
    no: string
    label: string
    sub: string
    tone: 'emerald' | 'blue' | 'amber'
    bar: string
    head: string
    chip: string
    files: EvalFile[]
  }
}) {
  const { no, label, sub, tone, bar, head, chip, files } = section
  return (
    <section className="overflow-hidden rounded-xl border border-ink-200 bg-white" data-result-section={section.key}>
      <div className="flex items-stretch">
        <span className={cn('w-1.5 shrink-0', bar)} aria-hidden="true" />
        <div className={cn('flex flex-1 flex-wrap items-center gap-2 px-3 py-2', head)}>
          <span className={cn('grid h-6 w-6 place-items-center rounded-full text-[12px] font-extrabold text-white shadow-sm', chip)}>{no}</span>
          <span className="text-[13px] font-extrabold tracking-tight text-ink-900">{label}</span>
          <span className="rounded bg-white px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700 ring-1 ring-ink-200">{sub}</span>
          <span className="num ml-auto text-[11.5px] font-extrabold text-ink-700">{files.length}건</span>
        </div>
      </div>
      <div className="space-y-2 p-2.5">
        {files.length ? (
          files.map((f) => <AttachRow key={`${f.name}-${f.date}-${f.ref ?? ''}`} file={f} tone={tone} />)
        ) : (
          <div className="rounded-lg border border-dashed border-ink-300 bg-ink-50/40 px-3 py-3 text-center text-[12px] font-semibold text-ink-600">
            {label} 자료가 아직 없습니다 — [수정]에서 {label} 칸에 파일을 올려 주세요
          </div>
        )}
      </div>
    </section>
  )
}

function AttachRow({ file, tone }: { file: EvalFile; tone: 'emerald' | 'blue' | 'amber' }) {
  const block = usePreview(file)
  return <AttachPaper file={file} block={block} tone={tone} />
}

/** ④ 확인 사항 — 서식 확인 칸 또는 그 지표 매뉴얼 ①②③ + 메모 + 세부 칸 */
function ResultChecks({
  rows,
  state,
  itemNo,
  values,
  hasDoc,
  memoText,
  factRows,
  oldMemos,
}: {
  rows: ChecklistRow[]
  state: ReturnType<typeof useStore>['state']
  itemNo: number
  values: Record<string, string>
  hasDoc: boolean
  memoText: string
  factRows: { key: string; label: string; value: string }[]
  oldMemos: { key: string; label: string; value: string }[]
}) {
  const done = rows.filter((r) => rowChecked(state, r, itemNo, values)).length
  return (
    <section className="overflow-hidden rounded-xl border border-ink-200 bg-white" data-result-section="check">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 bg-ink-50/80 px-3 py-2">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-ink-700 text-[12px] font-extrabold text-white shadow-sm">④</span>
        <span className="text-[13px] font-extrabold tracking-tight text-ink-900">확인 사항</span>
        <span className="rounded bg-white px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700 ring-1 ring-ink-200">
          {itemNo}번 지표 매뉴얼 · 체크리스트
        </span>
        {rows.length ? (
          <span className="num ml-auto rounded-full bg-white px-2 py-[2px] text-[11.5px] font-extrabold text-ink-800 ring-1 ring-ink-300" data-check-summary>
            {done} / {rows.length} 확인
          </span>
        ) : null}
      </div>

      <div className="p-2.5">
        {!hasDoc && rows.length ? (
          <div className="mb-2 rounded-lg border border-dashed border-warn-300 bg-warn-50/60 px-3 py-2 text-[12px] font-semibold text-warn-800">
            아직 확인 사항을 저장하지 않았습니다 — [수정]에서 항목을 확인하고 [저장]을 누르면 여기에 그대로 나옵니다.
          </div>
        ) : null}

        {rows.length ? (
          <table className="w-full border-collapse">
            <tbody>
              {rows.map((row) => {
                const on = rowChecked(state, row, itemNo, values)
                return (
                  <tr key={row.key} className="border-b border-ink-100 last:border-b-0" data-check-row={row.key}>
                    <td className="w-7 py-1.5 align-top">
                      <span className={cn('num block text-center text-[13px] font-extrabold', on ? 'text-emerald-600' : 'text-ink-500')}>{row.no || (on ? '✓' : '·')}</span>
                    </td>
                    <td className="py-1.5 pr-2 align-top">
                      <span className={cn('break-keep text-[12.5px] leading-snug', on ? 'font-bold text-ink-800' : 'font-medium text-ink-600')}>{row.label}</span>
                      {row.hint ? <span className="mt-[1px] block break-keep text-[11px] font-medium leading-snug text-ink-600">{row.hint}</span> : null}
                    </td>
                    <td className="w-12 py-1.5 text-right align-top">
                      <span className={cn('inline-flex items-center gap-0.5 rounded px-1.5 py-[1px] text-[10.5px] font-extrabold', on ? 'bg-emerald-600 text-white' : 'bg-ink-100 text-ink-600')}>
                        {on ? '확인' : '미확인'}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : null}

        {factRows.length ? (
          <div className="mt-2 grid gap-1 sm:grid-cols-2" data-result-facts>
            {factRows.map((r) => (
              <div key={r.key} className="flex items-center gap-1.5 rounded-lg border border-ink-100 bg-ink-50/50 px-2 py-1">
                <span className="text-[11.5px] font-bold text-ink-700">{r.label}</span>
                <span className="num ml-auto text-[12px] font-bold text-ink-800">{r.value}</span>
              </div>
            ))}
          </div>
        ) : null}

        {oldMemos.length ? (
          <div className="mt-2 space-y-1" data-result-oldmemo>
            {oldMemos.map((r) => (
              <div key={r.key} className="rounded-lg border border-ink-100 bg-ink-50/40 px-2.5 py-1.5">
                <div className="text-[11px] font-bold text-ink-700">{r.label}</div>
                <div className="mt-0.5 whitespace-pre-wrap break-keep text-[12.5px] leading-relaxed text-ink-700">{r.value}</div>
              </div>
            ))}
          </div>
        ) : null}

        {memoText ? (
          <div className="mt-2 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5" data-check-memo="memo">
            <div className="text-[11px] font-bold text-ink-700">메모</div>
            <div className="mt-0.5 whitespace-pre-wrap break-keep text-[12.5px] font-semibold leading-relaxed text-ink-800">{memoText}</div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

/** ⑤ 감점 방지 — 평가위원이 지적하는 함정과 지금 상태(자동 판정 포함) */
function ResultKicks({ rows }: { rows: ReturnType<typeof kickRowsOf> }) {
  if (!rows.length) return null
  return (
    <section className="overflow-hidden rounded-xl border-2 border-amber-200 bg-white" data-result-section="kick">
      <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-amber-500 text-[12px] font-extrabold text-white shadow-sm">⑤</span>
        <span className="text-[13px] font-extrabold tracking-tight text-ink-900">감점 방지</span>
        <span className="rounded bg-white px-1.5 py-[1px] text-[10.5px] font-bold text-ink-700 ring-1 ring-ink-200">평가위원 지적 포인트</span>
        <span className="num ml-auto text-[11.5px] font-extrabold text-amber-800">{rows.length}항</span>
      </div>
      <div className="divide-y divide-amber-100">
        {rows.map((r) => (
          <div key={r.id} className="flex items-start gap-2 px-3 py-1.5" data-kick-row={r.id}>
            <span className={cn('mt-[6px] h-2 w-2 shrink-0 rounded-full', r.done ? 'bg-emerald-500' : r.blocked ? 'bg-danger-500' : 'bg-ink-300')} />
            <span className="min-w-0 flex-1">
              <span className="block break-keep text-[12.5px] font-bold leading-snug text-ink-900">{r.label}</span>
              {r.reason ? <span className={cn('mt-[1px] block break-keep text-[11.5px] font-semibold leading-snug', r.blocked ? 'text-danger-700' : 'text-ink-700')}>{r.reason}</span> : null}
              {r.basis ? (
                <span className="mt-[2px] block break-keep text-[11px] font-medium leading-snug text-amber-800/80">
                  <b className="font-extrabold text-amber-900">감점 포인트</b> · {r.basis}
                </span>
              ) : null}
            </span>
            <span className={cn('shrink-0 rounded px-1.5 py-[1px] text-[10.5px] font-extrabold', r.done ? 'bg-emerald-100 text-emerald-700' : r.blocked ? 'bg-danger-50 text-danger-700' : 'bg-ink-100 text-ink-700')}>
              {r.auto ? '자동' : r.done ? '확인' : '미확인'}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ───────── 인쇄 — 화면과 같은 순서·같은 내용 ───────── */

function ResultPrint({
  form,
  title,
  itemNo,
  itemTitle,
  verdict,
  orgName,
  state,
  doc,
  values,
  checkRows,
  checkDone,
  kickRows,
  factRows,
  oldMemos,
  memoText,
  groups,
  photos,
}: {
  form: EvalFormDef
  title: string
  itemNo: number
  itemTitle: string
  verdict?: string
  orgName: string
  state: ReturnType<typeof useStore>['state']
  doc?: { at: string; author?: string; status?: string; period?: string }
  values: Record<string, string>
  checkRows: ChecklistRow[]
  checkDone: number
  kickRows: ReturnType<typeof kickRowsOf>
  factRows: { key: string; label: string; value: string }[]
  oldMemos: { key: string; label: string; value: string }[]
  memoText: string
  groups: { no: string; label: string; sub: string; files: { file: EvalFile; block: PreviewBlock }[] }[]
  photos: { file: EvalFile; block: PreviewBlock }[]
}) {
  const checks = checkRows

  return (
    <div className="text-[12px] text-black">
      {groups
        .filter((g) => g.files.length)
        .map((g) => (
          <div key={g.no} className="print-page bg-white px-1 py-1" data-print-section={g.no}>
            <div className="mb-2 flex items-end justify-between border-b-2 border-black pb-1">
              <div>
                <div className="text-[10px] text-neutral-600">
                  {orgName} · {itemNo}번 지표 {itemTitle} · {form.self ? '자체 서식' : `공단서식 ${form.no}`}
                </div>
                <div className="text-[15px] font-bold">
                  {g.no} {g.label} — {title}
                </div>
              </div>
              <div className="text-[10px] text-neutral-600">
                {g.sub} · {g.files.length}건 · 출력 {fmtKo(todayISO())}
              </div>
            </div>
            <div className="space-y-2">
              {g.files.map((f) => (
                <AttachPaper key={`${f.file.name}-${f.file.ref ?? ''}`} file={f.file} block={f.block} print />
              ))}
            </div>
          </div>
        ))}

      <div className="print-page bg-white px-1 py-1" data-print-section="check">
        <div className="mb-2 flex items-end justify-between border-b-2 border-black pb-1">
          <div>
            <div className="text-[10px] text-neutral-600">
              {orgName} · {itemNo}번 지표 {itemTitle} · {form.self ? '자체 서식' : `공단서식 ${form.no}`}
            </div>
            <div className="text-[15px] font-bold">④ 확인 사항 — 체크리스트 · 메모</div>
          </div>
          <div className="text-[10px] text-neutral-600">
            {verdict ? `판정 ${verdict} · ` : ''}
            {doc ? `${doc.status ?? '저장됨'} ${doc.at.slice(0, 10).replace(/-/g, '.')} ${doc.author ?? ''}` : '확인 사항 미저장'} · 출력 {fmtKo(todayISO())}
          </div>
        </div>

        {checks.length ? (
          <>
            <div className="mb-1 text-[10px] text-neutral-600">
              {itemNo}번 지표 매뉴얼 기준 · {checkDone}/{checks.length} 확인
            </div>
            <table className="w-full border-collapse text-[11px]">
              <tbody>
                {checks.map((row) => {
                  const on = rowChecked(state, row, itemNo, values)
                  return (
                    <tr key={row.key}>
                      <td className="w-7 border border-neutral-400 py-[3px] text-center align-top font-bold">{row.no}</td>
                      <td className="border border-neutral-400 px-1.5 py-[3px] align-top">{row.label}</td>
                      <td className="w-14 border border-neutral-400 py-[3px] text-center align-top font-bold">{on ? '☑ 확인' : '□'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        ) : null}

        {factRows.length ? (
          <table className="mt-2 w-full border-collapse text-[11px]">
            <tbody>
              {factRows.map((r) => (
                <tr key={r.key}>
                  <th className="w-[110px] border border-neutral-400 bg-neutral-100 px-1.5 py-[3px] text-left font-semibold">{r.label}</th>
                  <td className="border border-neutral-400 px-1.5 py-[3px]">{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        {oldMemos.map((r) => (
          <div key={r.key} className="mt-2 border border-neutral-400">
            <div className="border-b border-neutral-300 bg-neutral-100 px-1.5 py-[3px] text-[10px] font-bold">{r.label}</div>
            <div className="whitespace-pre-wrap px-1.5 py-[4px] text-[11px] leading-relaxed">{r.value}</div>
          </div>
        ))}

        {memoText ? (
          <div className="mt-2 border border-neutral-400">
            <div className="border-b border-neutral-300 bg-neutral-100 px-1.5 py-[3px] text-[10px] font-bold">메모</div>
            <div className="whitespace-pre-wrap px-1.5 py-[4px] text-[11px] leading-relaxed">{memoText}</div>
          </div>
        ) : null}

        {!doc && !checks.length ? <div className="mt-2 text-[11px] text-neutral-600">확인 사항이 아직 저장되지 않았습니다.</div> : null}
      </div>

      {kickRows.length ? (
        <div className="print-page bg-white px-1 py-1" data-print-section="kick">
          <div className="mb-2 flex items-end justify-between border-b-2 border-black pb-1">
            <div className="text-[15px] font-bold">⑤ 감점 방지 — 평가위원 지적 포인트</div>
            <div className="text-[10px] text-neutral-600">
              {itemNo}번 지표 {itemTitle} · {kickRows.length}항 · 출력 {fmtKo(todayISO())}
            </div>
          </div>
          <table className="w-full border-collapse text-[11px]">
            <tbody>
              {kickRows.map((r) => (
                <tr key={r.id}>
                  <td className="border border-neutral-400 px-1.5 py-[3px] align-top">
                    <b>{r.label}</b>
                    {r.reason ? <span className="block text-[10px] text-neutral-600">{r.reason}</span> : null}
                    {r.basis ? <span className="block text-[10px] text-neutral-500">감점 포인트 · {r.basis}</span> : null}
                  </td>
                  <td className="w-16 border border-neutral-400 py-[3px] text-center align-top font-bold">
                    {r.auto ? '자동' : r.done ? '☑ 확인' : '□'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {photos.length ? (
        <div className="print-page bg-white px-1 py-1" data-print-section="photos">
          <div className="mb-2 border-b-2 border-black pb-1 text-[15px] font-bold">붙임 — 증빙 사진 {photos.length}장</div>
          <div className="grid grid-cols-2 gap-2">
            {photos.map((p) => (
              <figure key={`${p.file.name}-${p.file.ref ?? ''}`} className="m-0 border border-neutral-400 p-[2px]">
                {p.block.kind === 'image' ? <img src={p.block.src} alt="" className="block h-[210px] w-full object-contain" /> : null}
                <figcaption className="truncate text-[7.5px] text-neutral-600">{p.file.name}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
