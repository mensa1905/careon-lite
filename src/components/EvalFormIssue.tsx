import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import type { EvalFormDef } from '../data/evalForms'
import { autoFields, defaultPeriod, fillKey, handFields, initialValues, orgFormTitle, periodLabel, type FormCtx } from '../lib/evalForms'
import { EvalFormPaper } from './EvalFormPaper'
import { loadPhotoSrcs } from './EvalPhotos'
import { CheckTableGrid, CheckTableHead } from './EvalCheckGrid'
import { CommitteeAttendPicker } from './CommitteeSign'

/* ────────────────────────────────────────────────────────────
 * 공단서식 양식 출력 — 실버케어투데이와 같은 3걸음
 *   ① 기간(달) 선택  →  ② 빈칸 채우기(그때만 쓰는 칸 / 서류함에서 쓰는 칸 / 표)
 *   →  ③ 미리보기 · 발급하고 출력
 *  앱 기록으로 채운 칸은 손대지 않아도 되고, 못 채운 칸만 여기서 적는다.
 * ──────────────────────────────────────────────────────────── */

type Step = 'period' | 'fill' | 'preview'

export function EvalFormIssueModal({
  open,
  form,
  itemNo,
  onClose,
  onWrite,
  initial,
}: {
  open: boolean
  form: EvalFormDef | null
  itemNo: number
  onClose: () => void
  /** '서류함에서 이 서류 쓰기·열기' */
  onWrite: (form: EvalFormDef) => void
  /** 서류 쓰기에서 넘어온 값 — 있으면 그 값으로 빈칸 채우기부터 시작한다 */
  initial?: { period: string; rid?: string; values: Record<string, string> }
}) {
  const { state, update, printDoc, setFlash } = useStore()
  const [step, setStep] = useState<Step>('period')
  const [period, setPeriod] = useState('')
  const [rid, setRid] = useState<string | undefined>(undefined)
  const [values, setValues] = useState<Record<string, string>>({})
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [zoom, setZoom] = useState(1)

  const residents = state.residents.filter((r) => r.status !== '퇴소')

  /* 증빙 사진 — 이 서식에 붙인 사진을 미리 풀어 둔다(인쇄 창이 뜨기 전에 끝나야 한다) */
  const photoFiles = (state.evalAttach?.[String(itemNo)] ?? []).filter(
    (f) => f.slot === 'photo' && (f.formNo ?? form?.no) === form?.no,
  )
  const photoSig = photoFiles.map((f) => f.ref ?? f.name).join('|')
  const [photoSrcs, setPhotoSrcs] = useState<{ name: string; src: string; field?: string }[]>([])
  useEffect(() => {
    if (!open) return
    let alive = true
    void loadPhotoSrcs(photoFiles).then((list) => {
      if (alive) setPhotoSrcs(list)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form?.no, photoSig])

  useEffect(() => {
    if (!open || !form) return
    const p = initial?.period ?? defaultPeriod(form)
    const r = initial?.rid ?? (form.target === '어르신별' ? residents[0]?.id : undefined)
    setStep(initial ? 'fill' : 'period')
    setPeriod(p)
    setRid(r)
    setValues(initial?.values ? { ...initial.values } : {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form?.no])

  useEffect(() => {
    if (step !== 'preview') return
    const fit = () => {
      const w = wrapRef.current?.clientWidth ?? 0
      if (w) setZoom(Math.min(1, Math.max(0.32, (w - 20) / 794)))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [step])

  const ctx: FormCtx | null = form ? { state, form, period, rid } : null
  const hand = useMemo(() => (form ? handFields(form) : []), [form])
  const auto = useMemo(() => (form ? autoFields(form) : []), [form])
  const autoValues = useMemo(() => (ctx ? initialValues(ctx, state.evalFormFills?.[fillKey(form!.no, period, rid)]) : {}), [ctx, state.evalFormFills, form, period, rid])

  /* 서류함에 쓴 서류값 — 점검표 선택·칸 내용이 종이에 그대로 나오게 바탕에 깔고,
   * 그 위에 데이터 자동값과 이 화면에서 고친 값을 덮어쓴다. */
  const docValues = useMemo(() => {
    if (!form) return {} as Record<string, string>
    const doc = [...(state.evalFormDocs ?? [])]
      .filter((d) => d.formNo === form.no && (form.target !== '어르신별' || d.rid === rid))
      .filter((d) => form.period === 'none' || !d.period || d.period === period)
      .sort((a, b) => b.at.localeCompare(a.at))[0]
    return (doc?.values ?? {}) as Record<string, string>
  }, [form, rid, period, state.evalFormDocs])

  /* 빈 auto 값('')이 서류함 값을 덮어쓰지 않게 — 값이 있는 칸만 위에 얹는다.
   *  (전부 체크 칸인 점검표는 auto 값이 없어, 예전에는 인쇄 미리보기에서 ☑가 모두 □로 나왔다) */
  const merged = useMemo(() => {
    const autoFilled = Object.fromEntries(Object.entries(autoValues).filter(([, v]) => (v ?? '') !== ''))
    return { ...docValues, ...autoFilled, ...values }
  }, [docValues, autoValues, values])

  const setValue = (k: string, v: string) => {
    setValues((p) => ({ ...p, [k]: v }))
    if (!form) return
    const key = fillKey(form.no, period, rid)
    update((d) => {
      d.evalFormFills = d.evalFormFills ?? {}
      d.evalFormFills[key] = { ...(d.evalFormFills[key] ?? {}), [k]: v }
    })
  }

  const loadPrevFill = () => {
    if (!form) return
    const prev = [...(state.evalFormFills ? Object.entries(state.evalFormFills) : [])]
      .filter(([k]) => k.startsWith(`${form.no}|`))
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))[0]
    if (!prev) {
      setFlash('지난 발급본에서 적은 칸이 아직 없습니다.')
      return
    }
    setValues({ ...prev[1] })
    setFlash('지난 발급본에서 적은 칸을 불러왔습니다.')
  }

  const openDoc = () => {
    if (!form) return
    const doc = [...(state.evalFormDocs ?? [])]
      .filter((d) => d.formNo === form.no && (form.target !== '어르신별' || d.rid === rid))
      .sort((a, b) => b.at.localeCompare(a.at))[0]
    if (doc) {
      setValues({ ...doc.values })
      setPeriod(doc.period)
      setStep('fill')
      setFlash(`${doc.at}에 쓴 서류의 내용을 채웠습니다.`)
      return
    }
    onWrite(form)
  }

  const issue = () => {
    if (!form) return
    const by = state.staff.find((s) => s.id === state.settings.author)?.name ?? state.settings.author
    /* 사진은 인쇄 직전에 한 번 더 풀어 둔다 — 방금 붙인 사진도 종이에 나오게 */
    void loadPhotoSrcs(photoFiles).then((photos) => {
      update((d) => {
        d.evalIssues = d.evalIssues ?? []
        d.evalIssues = [
          { id: `ei${Date.now()}`, formNo: form.no, title: orgFormTitle(form, state), itemNo, period, rid, by, at: fmtKo(todayISO()) },
          ...d.evalIssues,
        ].slice(0, 60)
      })
      printDoc(<EvalFormPaper form={form} values={merged} ctx={ctx!} photos={photos} issued />)
      setStep('preview')
    })
    setFlash(
      form.self
        ? '양식지를 인쇄 창으로 보냈습니다. [PDF로 저장]을 고르면 파일로 받을 수 있어요.'
        : `공단서식 ${form.no} 양식지를 인쇄 창으로 보냈습니다. [PDF로 저장]을 고르면 파일로 받을 수 있어요.`,
    )
  }

  if (!form) return null

  const stepNo = step === 'period' ? 1 : step === 'fill' ? 2 : 3

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${form.self ? '자체 서식' : `공단서식 ${form.no}`} · ${orgFormTitle(form, state)}`}
      sub={
        <span className="inline-flex items-center gap-1.5">
          {[1, 2, 3].map((n) => (
            <span key={n} className={cn('inline-flex items-center gap-1', n === stepNo ? 'font-bold text-brand-700' : 'text-ink-600')}>
              <span
                className={cn(
                  'grid h-4 w-4 place-items-center rounded-full text-[10.5px] font-extrabold',
                  n === stepNo ? 'bg-brand-600 text-white' : n < stepNo ? 'bg-brand-100 text-brand-700' : 'bg-ink-100 text-ink-600',
                )}
              >
                {n}
              </span>
              {n === 1 ? '기간' : n === 2 ? '빈칸 채우기' : '미리보기'}
              {n < 3 ? <Icon.chevron className="h-3 w-3 text-ink-200" /> : null}
            </span>
          ))}
        </span>
      }
      size={step === 'preview' ? 'xl' : 'md'}
      footer={
        step === 'period' ? (
          <>
            <Btn onClick={onClose}>닫기</Btn>
            <Btn variant="primary" onClick={() => setStep('fill')}>
              다음 · 빈칸 채우기 <Icon.chevron className="h-3.5 w-3.5" />
            </Btn>
          </>
        ) : step === 'fill' ? (
          <>
            <Btn onClick={() => setStep('period')}>이전</Btn>
            <Btn onClick={() => setStep('preview')}>미리보기</Btn>
            <Btn variant="primary" onClick={issue}>
              <Icon.print className="h-4 w-4" /> 발급하고 출력
            </Btn>
          </>
        ) : (
          <>
            <Btn onClick={() => setStep('fill')}>빈칸 다시 채우기</Btn>
            <Btn onClick={onClose}>닫기</Btn>
            <Btn variant="primary" onClick={issue}>
              <Icon.print className="h-4 w-4" /> 발급하고 출력
            </Btn>
          </>
        )
      }
    >
      {step === 'period' ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-ink-200 bg-ink-50/60 px-3.5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-bold text-ink-700">{periodLabel(form)}</span>
              <input
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                type={form.period === 'year' ? 'number' : form.period === 'month' ? 'month' : 'text'}
                className="h-8 rounded-lg border border-ink-200 bg-white px-2 text-[13px]"
              />
              <span className="text-[12.5px] text-ink-700">
                {form.period === 'none' ? '기간 없이 그날 기준으로 발급합니다.' : `${period} 기준`}
              </span>
            </div>
            {form.target === '어르신별' ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[12.5px] font-bold text-ink-800">대상 (어르신 {residents.length}명)</span>
                {residents.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRid(r.id)}
                    className={cn(
                      'rounded-lg border px-2 py-[3px] text-[12.5px] font-semibold transition',
                      rid === r.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                    )}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <p className="text-[12.5px] leading-relaxed text-ink-700">
            칸을 채우는 곳: <b className="text-ink-700">서류함 › 쓰기 › 쓴 서류의 [공단 양식으로]</b>. 기간을 고르고 다음을 누르면, 앱 기록으로
            채운 칸과 손으로 적을 칸을 나눠 보여 드립니다.
          </p>
        </div>
      ) : step === 'fill' ? (
        <div className="space-y-3">
          <p className="rounded-lg border border-brand-200 bg-brand-50/60 px-3 py-2 text-[12.5px] leading-relaxed text-brand-900">
            데이터로 채운 칸 <b className="num">{auto.length}</b>개 · 손으로 적을 칸 <b className="num">{hand.length}</b>개. 못 채운 칸을 여기서
            적어 출력해요. 비워 두면 종이에 빈칸으로 나옵니다.
          </p>
          {form.hasPhotos || photoFiles.length ? (
            <p className="rounded-lg border border-ink-200 bg-ink-50/70 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
              <b className="text-brand-700">증빙 사진 {photoFiles.length}장</b>이 이 서식에 붙어 있습니다 — [발급하고 출력]을 누르면 종이에 사진
              격자로 함께 인쇄됩니다. 사진은 서류함 › 쓰기 창의 「증빙 사진」 칸에서 붙입니다.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={loadPrevFill}
              className="flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 py-1 text-[12.5px] font-semibold text-ink-800 hover:bg-ink-50"
            >
              <Icon.history className="h-3.5 w-3.5" /> 지난 발급본에서 적은 칸 불러오기
            </button>
            <button
              type="button"
              onClick={openDoc}
              className="flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2.5 py-1 text-[12.5px] font-semibold text-ink-800 hover:bg-ink-50"
            >
              <Icon.doc className="h-3.5 w-3.5" /> 서류함에서 이 서류 쓰기·열기
            </button>
          </div>

          {form.no === 8 ? <CommitteeAttendPicker period={period} onPick={(names) => setValues((p) => ({ ...p, attendees: names }))} /> : null}

          {hand.length ? (
            <section>
              <h4 className="mb-1.5 text-[13px] font-bold text-ink-800">
                그때만 쓰는 칸 · {hand.length}
                <span className="ml-1.5 text-[11.5px] font-semibold text-ink-600">서식을 낼 때마다 달라지는 칸이에요</span>
              </h4>
              <div className="space-y-1.5">
                {hand.map((f) => (
                  <label key={f.key} className="flex items-center gap-2">
                    <span className="w-[118px] shrink-0 text-[12.5px] font-semibold text-ink-800">
                      {f.label}
                      {f.required ? <span className="text-danger-600">*</span> : null}
                    </span>
                    {f.kind === 'multi' ? (
                      <textarea
                        value={values[f.key] ?? ''}
                        onChange={(e) => setValue(f.key, e.target.value)}
                        rows={2}
                        placeholder={f.placeholder}
                        className="min-h-[40px] flex-1 rounded-lg border border-ink-200 px-2 py-1 text-[13px] focus:border-brand-400 focus:outline-none"
                      />
                    ) : (
                      <input
                        value={values[f.key] ?? ''}
                        onChange={(e) => setValue(f.key, e.target.value)}
                        type={f.kind === 'date' ? 'date' : 'text'}
                        placeholder={f.placeholder}
                        className="h-8 flex-1 rounded-lg border border-ink-200 px-2 text-[13px] focus:border-brand-400 focus:outline-none"
                      />
                    )}
                  </label>
                ))}
              </div>
            </section>
          ) : null}

          <section>
            <h4 className="mb-1 text-[13px] font-bold text-ink-800">
              서류함에서 쓰는 칸 · {auto.length}
              <span className="ml-1.5 text-[11.5px] font-semibold text-ink-600">서류함에서 그 서류를 쓰고 [공단 양식으로]를 누르면 채워져요</span>
            </h4>
            <div className="rounded-lg border border-ink-100 bg-ink-50/50 px-3 py-1.5">
              <ul className="space-y-0.5 text-[12px] text-ink-800">
                {auto.map((f) => (
                  <li key={f.key} className="flex gap-2">
                    <span className="text-ink-600">·</span>
                    <span className="w-[92px] shrink-0">{f.label}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink-700">{autoValues[f.key] || '—'}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {form.checkTables?.length ? (
            <section>
              <h4 className="mb-1 text-[13px] font-bold text-ink-800">점검표</h4>
              <CheckTableHead tables={form.checkTables} values={merged} />
              <div className="mt-1.5">
                <CheckTableGrid
                  tables={form.checkTables}
                  values={merged}
                  onChange={(k, v) => setValue(k, v)}
                  onMemo={(k, v) => setValue(k, v)}
                />
              </div>
            </section>
          ) : null}

          {form.attachmentBoard ? (
            <p className="rounded-lg border border-ink-200 bg-ink-50/70 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
              <b className="text-ink-900">첨부가 본체인 서식입니다.</b> {form.boardHint ?? '원본 서류는 서류함 › 쓰기 창에서 올립니다.'}
            </p>
          ) : null}

          {form.tables?.length ? (
            <section>
              <h4 className="mb-1 text-[13px] font-bold text-ink-800">표</h4>
              <p className="text-[12px] text-ink-700">표 칸은 여기서 적지 않아요 — 원본 표를 그대로 두고 종이에 손으로 적습니다.</p>
              <ul className="mt-1 space-y-0.5 text-[12px] text-ink-800">
                {form.tables.map((t, i) => (
                  <li key={i}>· {t.title ?? t.cols.join(' / ')}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-700">
            <span className="rounded bg-ink-100 px-2 py-[2px] font-bold text-ink-800">미리보기</span>
            <span>화면에서 확인한 뒤 [발급하고 출력]을 누르면 인쇄 창이 열립니다.</span>
          </div>
          <div ref={wrapRef} className="max-h-[62vh] overflow-y-auto rounded-xl border border-ink-200 bg-ink-100/60 p-2">
            <div style={{ width: 794 * zoom, height: 'auto', margin: '0 auto', overflow: 'hidden' }}>
              <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left', width: 794 }}>
                <EvalFormPaper form={form} values={merged} ctx={ctx!} photos={photoSrcs} />
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
