import { Fragment, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { Area, Badge, Banner, Btn, Card, CardHead, Icon, Inp, Modal, Sel } from '../components/ui'
import { DocToolbar, useDocMode } from '../components/DocMode'
import { FormGate } from '../components/EditGate'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { cn } from '../lib/cn'
import { docAction } from '../lib/permissions'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { todayISO } from '../lib/date'
import { admitDefaultDate, assessDateOf, useAdmitDateDefault } from '../lib/admitCheck'
import { DateWarn, PrintDateWarn } from '../components/DateWarn'
import type { MenuRecord } from '../lib/types'
import { MultiAttach, attachListOf, openAttach } from '../components/MultiAttach'
import { askConfirm } from '../lib/askConfirm'
import {
  BRADEN_ROWS,
  CHECKUP_RESULTS,
  FOLEY_BAG,
  FOLEY_CLEAN,
  FOLEY_POSITION,
  FOLEY_WEEKS,
  HEALTH_ROWS,
  HUHN_ACTIONS,
  HUHN_NOTE,
  HUHN_ROWS,
  HX_GROUPS,
  MED_DOC_KINDS,
  MMSE_ROWS,
  PRESSURE_SITES,
  TB_RESULTS,
  VACCINES,
  VISIT_KINDS,
  WOUND_CARE,
  WOUND_DEPTH,
  WOUND_EXUDATE,
  WOUND_ODOR,
  bradenLevel,
  huhnScore,
  mmseVerdict,
} from '../data/nurseForms'
import { PeriodBar, PeriodJump, PeriodNav } from '../components/PeriodBar'

/* ────────────────────────────────────────────────────────────
 * 3-3 ~ 3-9 간호 원본 서식 화면
 *  · 원본 HWP(수급자 건강관리 기록지)의 표·항목·배점·문구를 그대로 옮겼다.
 *  · 다른 화면과 같이 [조회] ↔ [수정] 게이트를 쓰고, 저장은 브라우저 저장본에 남긴다.
 *  · 첨부(스캔·PDF)는 nurseFiles 에 `${rid}|${key}` 로 한 건씩 둔다.
 * ──────────────────────────────────────────────────────────── */

const MONTH_NOW = () => todayISO().slice(0, 7)

/** 한 어르신·한 화면의 기록 1건(행) — 저장본 records 를 그대로 쓴다 */
function useSheet(screen: string, rid: string, suffix = '') {
  const { state, update } = useStore()
  const me = state.session?.userId ?? '직2'
  const id = `${screen}-${rid}${suffix}`
  const list = state.records?.[screen] ?? []
  /* 10년 보관 — 같은 서식도 날짜(회차)별로 새 기록을 쌓는다(예전 한 건짜리 id도 그대로 읽는다).
   *  · 같은 날 다시 저장하면 그날 기록을 고치고, 날짜가 바뀌면 새 줄이 붙는다. */
  const mine = list.filter((r) => r.id === id || r.id.startsWith(`${id}-`))
  const row = mine.slice().sort((a, b) => (b.values.at ?? '').localeCompare(a.values.at ?? ''))[0]
  const blank = useMemo<MenuRecord>(() => ({ id: `${id}-${todayISO()}`, rid, values: {} }), [id, rid])
  const save = (v: MenuRecord) =>
    update((d) => {
      d.records = d.records ?? {}
      const arr = d.records[screen] ?? []
      const next: MenuRecord = { ...v, values: { ...v.values, author: v.values.author || me, at: todayISO() } }
      const i = arr.findIndex((r) => r.id === v.id)
      if (i >= 0) arr[i] = next
      else arr.push(next)
      d.records[screen] = arr
    })
  const dm = useDocMode<MenuRecord>(row ?? blank, save, id)
  const values = dm.doc.values
  const set = (key: string, val: string) => dm.setDraft((d) => ({ ...d, values: { ...d.values, [key]: val } }))
  const toggle = (key: string, val: string) => {
    const cur = (values[key] ?? '').split(',').filter(Boolean)
    const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val]
    set(key, next.join(','))
  }
  const hasData = dm.editing
    ? true
    : !!row && Object.entries(row.values).some(([k, v]) => k !== 'author' && k !== 'at' && (v ?? '').trim())
  return { ...dm, values, set, toggle, hasData, row, me }
}

/* ───────── 첨부 칸(PDF·스캔) — 여러 장을 목록으로 쌓는다 ───────── */
function AttachBox({ stKey, title, hint, editing }: { stKey: string; title: string; hint?: string; editing: boolean }) {
  const { state, update } = useStore()
  const files = attachListOf(state, stKey)
  return (
    <div className="rounded-xl border border-ink-200 bg-white p-3">
      <MultiAttach
        storeKey={stKey}
        files={files}
        editing={editing}
        title={title}
        hint={hint}
        emptyLabel="스캔본·사진·PDF 올리기"
        onChange={(next: import('../lib/types').NurseFile[]) =>
          update((d) => {
            d.attachLists = d.attachLists ?? {}
            d.attachLists[stKey] = next
            if (d.nurseFiles) delete d.nurseFiles[stKey]
          })
        }
      />
    </div>
  )
}

/** 머리 정보 — 수급자·성별·연령·등급·작성일 */
function SheetMeta({ name, gender, age, grade, date }: { name: string; gender: string; age: number; grade: string; date?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ink-200 px-3 py-2 text-[12.5px] text-ink-800">
      <span>
        수급자명 <b className="text-ink-900">{name}</b>
      </span>
      <span>
        성별/연령 <b className="text-ink-900">{gender} / {age}세</b>
      </span>
      <span>
        등급 <b className="text-ink-900">{grade}</b>
      </span>
      {date ? (
        <span>
          작성일 <b className="num text-ink-900">{date}</b>
        </span>
      ) : null}
    </div>
  )
}

function useResident() {
  const { state, rid } = useStore()
  const r = state.residents.find((x) => x.id === rid) ?? state.residents[0]
  const age = r?.birth ? Number(todayISO().slice(0, 4)) - Number(r.birth.slice(0, 4)) : 0
  return { r, age }
}

/* ═══════════════════════ 3-2 감염병 건강진단 (T0) ═══════════════════════ */

export function ContagionPage() {
  const { state, setFlash, printDoc } = useStore()
  const { r, age } = useResident()
  const sheet = useSheet('nurse-checkup', r?.id ?? '')
  const { values, set, editing } = sheet
  useAdmitDateDefault(r, editing, values.date ?? '', (v) => set('date', v))
  const acc = docAction(state, 'nurse-contagion', sheet.hasData, sheet.row?.values.author)
  const vaccines = (values.vaccines ?? '').split(',').filter(Boolean)

  const print = () =>
    printDoc(
      <PrintPage title="감염병 건강진단 / 건강진단서" sub={`${r.name} · ${r.grade} · ${values.date ?? ''}`}>
        <PrintTable
          head={['항목', '내용']}
          widths={['26%', '74%']}
          rows={[
            ['수급자명', r.name],
            ['성별/연령', `${r.gender} / ${age}세`],
            ['검진일', values.date ?? '-'],
            ['결핵(흉부X선) 검사', values.tb ?? '-'],
            ['잠복결핵', values.latent ?? '-'],
            ['예방접종', vaccines.join(', ') || '-'],
            ['검진기관', values.agency ?? '-'],
            ['특이사항', values.memo ?? '-'],
            ['작성자', values.author ?? '-'],
          ]}
        />
        <PrintDateWarn date={values.date} admit={r.admitDate} label="검진일" />
        <div className="mt-2 text-[10px] text-neutral-500">
          첨부: {attachListOf(state, `${r.id}|checkup`).length ? `${attachListOf(state, `${r.id}|checkup`).length}장 (${attachListOf(state, `${r.id}|checkup`).map((f) => f.name).join(', ')})` : '건강진단서 스캔본 없음'}
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="3-7"
        title="감염병 건강진단"
        desc="입소 시·연 1회 받는 결핵(흉부X선)·잠복결핵·예방접종 확인과 건강진단서 스캔본을 한 자리에 둡니다. 원본 서식(감염병 건강진단 / 건강진단서)을 그대로 따릅니다."
        actions={
          <Btn onClick={print}>
            <Icon.print className="h-4 w-4" /> 건강진단 기록지
          </Btn>
        }
      />
      <DocToolbar
        editing={editing}
        hasData={sheet.hasData}
        onEdit={sheet.begin}
        onSave={() => {
          sheet.commit()
          setFlash('감염병 건강진단 기록을 저장했습니다.')
        }}
        onCancel={sheet.cancel}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={<span>{r.name} · {r.grade}</span>}
      />
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card>
          <CardHead title="감염병 건강진단 기록" sub="▣ [평가지표-22] 수급자 건강관리" icon={<Icon.check />} />
          <FormGate editing={editing}>
            <div className="grid gap-2 p-3 sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">검진일 <span className="font-normal text-ink-600">(입소일 이전)</span></span>
                <Inp type="date" value={values.date ?? ''} onChange={(v) => set('date', v)} />
                <DateWarn date={values.date} admit={r.admitDate} label="검진일" />
                {r.admitDate ? <span className="text-[11.5px] text-ink-600">입소일 {r.admitDate} — 입소일 이전(당일 포함)이면 정상이고, 이후면 경고가 뜽니다. 기본값은 입소일입니다.</span> : null}
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">검진기관</span>
                <Inp value={values.agency ?? ''} onChange={(v) => set('agency', v)} placeholder="예) 000보건소 / 000병원(가상)" />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">결핵(흉부X선) 검사 결과</span>
                <Sel value={values.tb ?? ''} onChange={(v) => set('tb', v)} options={[{ value: '', label: '선택' }, ...TB_RESULTS.map((x) => ({ value: x, label: x }))]} />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">잠복결핵 검사</span>
                <Sel value={values.latent ?? ''} onChange={(v) => set('latent', v)} options={[{ value: '', label: '선택' }, ...CHECKUP_RESULTS.map((x) => ({ value: x, label: x }))]} />
              </label>
              <div className="sm:col-span-2">
                <div className="mb-1 text-[12px] font-bold text-ink-700">예방접종</div>
                <div className="flex flex-wrap gap-1.5">
                  {VACCINES.map((v) => {
                    const on = vaccines.includes(v)
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => sheet.toggle('vaccines', v)}
                        className={cn(
                          'rounded-lg border-2 px-2 py-1 text-[12.5px] font-semibold transition',
                          on ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800',
                        )}
                      >
                        {on ? '☑' : '☐'} {v}
                      </button>
                    )
                  })}
                </div>
              </div>
              <label className="grid gap-1 sm:col-span-2">
                <span className="text-[12px] font-bold text-ink-700">특이사항</span>
                <Area value={values.memo ?? ''} onChange={(v) => set('memo', v)} rows={3} placeholder="검진 결과·조치·재검 안내 등" />
              </label>
            </div>
          </FormGate>
          <SheetMeta name={r.name} gender={r.gender} age={age} grade={r.grade} date={values.date} />
        </Card>
        <div className="grid content-start gap-3">
          <AttachBox stKey={`${r.id}|checkup`} title="건강진단서 · 결핵검진 결과서" editing={editing} />
          <Banner tone="gray">평가지는 입소 시 건강검진과 연 1회 결핵검진 기록을 확인합니다. 스캔본을 올려 두면 10-11 증빙에서 바로 열 수 있습니다.</Banner>
        </div>
      </div>
    </>
  )
}

/* ═══════════════════════ 3-3 각종 의료서류 (T1) ═══════════════════════ */

interface MedDocRow {
  id: string
  kind: string
  date: string
  hospital: string
  memo: string
  fileKey: string
  author: string
}

export function MedDocsPage() {
  const { state, update, setFlash } = useStore()
  const { r } = useResident()
  const rows = (state.records?.['nurse-meddocs'] ?? []).filter((x) => x.rid === r.id)
  const [open, setOpen] = useState<MedDocRow | null>(null)
  const acc = docAction(state, 'nurse-meddocs', rows.length > 0, rows[0]?.values.author)

  const asRow = (rec: MenuRecord): MedDocRow => ({
    id: rec.id,
    kind: rec.values.kind ?? '',
    date: rec.values.date ?? '',
    hospital: rec.values.hospital ?? '',
    memo: rec.values.memo ?? '',
    fileKey: rec.values.fileKey ?? '',
    author: rec.values.author ?? '',
  })

  const save = () => {
    if (!open) return
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['nurse-meddocs'] ?? []
      const rec: MenuRecord = {
        id: open.id,
        rid: r.id,
        values: {
          kind: open.kind,
          date: open.date,
          hospital: open.hospital,
          memo: open.memo,
          fileKey: open.fileKey,
          author: open.author || state.session?.userId || '',
        },
      }
      const i = list.findIndex((x) => x.id === open.id)
      if (i >= 0) list[i] = rec
      else list.unshift(rec)
      d.records['nurse-meddocs'] = list
    })
    setOpen(null)
    setFlash('의료서류를 등록했습니다.')
  }

  const blank = (): MedDocRow => ({
    id: `md-${r.id}-${Date.now()}`,
    kind: MED_DOC_KINDS[0],
    date: admitDefaultDate(r),
    hospital: '',
    memo: '',
    fileKey: `meddoc|${Date.now()}`,
    author: state.session?.userId ?? '',
  })

  return (
    <>
      <PageHead
        no="3-8"
        title="진단서, 혈액검사 결과서 등 각종 의료서류"
        desc="진단서·소견서·건강검진표·혈액검사 결과 등을 서류별로 올려 두고, 서류 정보(종류·발급일·발급기관)를 함께 남깁니다. 발급일은 입소일 이전(당일 포함)이면 정상이고, 입소일 이후면 경고가 뜽니다."
        actions={
          <Btn variant="primary" disabled={!acc.canWrite} onClick={() => setOpen(blank())}>
            <Icon.plus className="h-4 w-4" /> 서류 등록
          </Btn>
        }
      />
      {rows.length === 0 ? (
        <Card>
          <div className="px-4 py-10 text-center text-[13.5px] text-ink-600">
            등록된 의료서류가 없습니다. [서류 등록]을 눌러 진단서·검사결과서 스캔본을 올려 주세요.
          </div>
        </Card>
      ) : (
        <div className="grid gap-2 lg:grid-cols-2">
          {rows.map((rec) => {
            const d = asRow(rec)
            const files = attachListOf(state, d.fileKey)
            const file = files[0]
            return (
              <Card key={rec.id}>
                <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-3 py-2">
                  <Badge tone="brand">{d.kind}</Badge>
                  <span className="num text-[13px] font-bold text-ink-800">{d.date}</span>
                  <span className="text-[13px] text-ink-800">{d.hospital || '발급기관 미입력'}</span>
                  <div className="ml-auto flex gap-1">
                    {files.length ? (
                      <Btn size="sm" onClick={() => openAttach(file)}>
                        <Icon.doc className="h-3.5 w-3.5" /> 열람 {files.length}장
                      </Btn>
                    ) : null}
                    <Btn size="sm" variant="soft" onClick={() => setOpen(d)}>
                      수정
                    </Btn>
                    <Btn
                      size="sm"
                      variant="soft"
                      onClick={async () => {
                        if (!await askConfirm('이 의료서류를 삭제할까요?')) return
                        update((x) => {
                          x.records['nurse-meddocs'] = (x.records['nurse-meddocs'] ?? []).filter((y) => y.id !== rec.id)
                        })
                        setFlash('삭제했습니다.')
                      }}
                    >
                      삭제
                    </Btn>
                  </div>
                </div>
                <div className="px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">
                  {d.memo || '메모 없음'}
                  <DateWarn date={d.date} admit={r.admitDate} label="발급일" />
                  <div className="mt-1 text-[11.5px] text-ink-600">{file ? file.name : '첨부 파일 없음'}</div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title="의료서류 등록" sub={`${r.name} · 서류 정보와 스캔본을 함께 남깁니다.`}>
        {open ? (
          <div className="grid gap-2">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">서류 종류</span>
              <Sel value={open.kind} onChange={(v) => setOpen({ ...open, kind: v })} options={MED_DOC_KINDS.map((x) => ({ value: x, label: x }))} />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">발급일 <span className="font-normal text-ink-600">(입소일 이전)</span></span>
                <Inp type="date" value={open.date} onChange={(v) => setOpen({ ...open, date: v })} />
                <DateWarn date={open.date} admit={r.admitDate} label="발급일" />
                {r.admitDate ? <span className="text-[11.5px] text-ink-600">입소일 {r.admitDate} — 입소일 이전(당일 포함)이면 정상입니다.</span> : null}
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">발급기관</span>
                <Inp value={open.hospital} onChange={(v) => setOpen({ ...open, hospital: v })} placeholder="예) 000병원(가상)" />
              </label>
            </div>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">메모(검사 결과 요약)</span>
              <Area value={open.memo} onChange={(v) => setOpen({ ...open, memo: v })} rows={2} />
            </label>
            <AttachBox stKey={open.fileKey} title="서류 스캔본 · PDF" editing />
            <div className="flex justify-end gap-1.5 pt-1">
              <Btn onClick={() => setOpen(null)}>취소</Btn>
              <Btn variant="primary" onClick={save}>
                <Icon.save className="h-4 w-4" /> 저장
              </Btn>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}

/* ═══════════════════════ 3-4 간호통합사정 ═══════════════════════ */

const ASSESS_TABS = [
  { k: 'fall', no: '3-9-1', label: '낙상위험도' },
  { k: 'braden', no: '3-9-2', label: '욕창위험도' },
  { k: 'cog', no: '3-9-3', label: '인지기능(K-MMSE)' },
  { k: 'need', no: '3-9-4', label: '수급자간호사정' },
] as const

export function NurseAssessPage({ part }: { part?: 'fall' | 'braden' | 'cog' | 'need' }) {
  const [tab, setTab] = useState<'fall' | 'braden' | 'cog' | 'need'>(part ?? 'fall')
  const active = tab
  return (
    <>
      <PageHead
        no={part ? (ASSESS_TABS.find((t) => t.k === part)?.no ?? '3-9') : '3-9'}
        title={part ? `${ASSESS_TABS.find((t) => t.k === part)?.label ?? '간호통합사정'}` : '간호통합사정'}
        desc={
          part
            ? '원본 간호기록지의 사정 서식을 그대로 작성합니다. 작성일 기본값은 입소일이며, 욕구사정 이전에 완료해야 합니다.'
            : '낙상위험도·욕창위험도·인지기능·수급자간호사정 네 가지 통합 사정을 원본 서식 그대로 한 화면에서 작성합니다.'
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
        {ASSESS_TABS.map((t) => (
          <button key={t.k} onClick={() => setTab(t.k)} className={cn('tab flex items-center gap-1', active === t.k && 'tab-active')}>
            <span className="num text-[11px] font-bold opacity-70">{t.no}</span>
            {t.label}
          </button>
        ))}
      </div>
      {active === 'fall' ? <FallSheet /> : null}
      {active === 'braden' ? <BradenSheet /> : null}
      {active === 'cog' ? <CogSheet /> : null}
      {active === 'need' ? <NeedSheet /> : null}
    </>
  )
}

function ScaleHead({ title, sub, onPrint, hasData, editing, begin, save, cancel, acc, meta }: {
  title: string
  sub: string
  onPrint: () => void
  hasData: boolean
  editing: boolean
  begin: () => void
  save: () => void
  cancel: () => void
  acc: ReturnType<typeof docAction>
  meta: React.ReactNode
}) {
  const { setFlash } = useStore()
  return (
    <DocToolbar
      editing={editing}
      hasData={hasData}
      onEdit={begin}
      onSave={() => {
        save()
        setFlash(`${title}를 저장했습니다.`)
      }}
      onCancel={cancel}
      onPrint={onPrint}
      canWrite={acc.canWrite}
      canEdit={acc.canEdit}
      lockReason={acc.lockReason}
      meta={meta}
      extra={<span className="hidden text-[12px] text-ink-600 sm:inline">{sub}</span>}
    />
  )
}

/* ── 3-4-1 낙상위험도 (Huhn) ── */

function FallSheet() {
  const { state, printDoc } = useStore()
  const { r } = useResident()
  const s = useSheet('nurse-fall', r.id)
  const { values, set, editing } = s
  useAdmitDateDefault(r, editing, values.date ?? '', (v) => set('date', v))
  const assessDay = assessDateOf(state, r.id)
  const acc = docAction(state, 'nurse-fall', s.hasData, s.row?.values.author)
  const total = HUHN_ROWS.reduce((a, row) => a + huhnScore(row.id, values[`h_${row.id}`] ?? ''), 0)
  const answered = HUHN_ROWS.filter((row) => !!values[`h_${row.id}`]).length
  const level = !answered ? '미평가' : total <= 4 ? '낙상위험 낮음' : total <= 10 ? '낙상위험 높음' : '낙상위험도 아주 높음'
  const actions = (values.actions ?? '').split(',').filter(Boolean)
  const print = () =>
    printDoc(
      <PrintPage title="[통합적 사정] 낙상위험도 평가 (Huhn의 낙상위험측정도구)" sub={`${r.name} · 작성일 ${values.date ?? ''}`} wide>
        <PrintTable
          head={['구분', '4점', '3점', '2점', '1점', '점수']}
          rows={HUHN_ROWS.map((row) => {
            const col = values[`h_${row.id}`] ?? ''
            return [row.label.replace(/\n/g, ' '), row.cells.s4.replace(/\n/g, ' '), row.cells.s3.replace(/\n/g, ' '), row.cells.s2.replace(/\n/g, ' '), row.cells.s1.replace(/\n/g, ' '), col ? `${huhnScore(row.id, col)}점(${col}점란)` : '-']
          }).concat([['점수 합계', '', '', '', '', `${total}점 · ${level}`]])}
        />
        <PrintDateWarn date={values.date} admit={r.admitDate} label="작성일" />
        <div className="mt-2 text-[10px]">※ {HUHN_NOTE}</div>
        <div className="mt-1 text-[10px]">조치: {actions.join(' / ') || '-'}</div>
      </PrintPage>,
    )

  return (
    <>
      <ScaleHead
        title="낙상위험도 평가"
        sub="원본: Huhn의 낙상위험측정도구 7항목"
        onPrint={print}
        hasData={s.hasData}
        editing={editing}
        begin={s.begin}
        save={s.commit}
        cancel={s.cancel}
        acc={acc}
        meta={<span>{r.name} · {answered ? `${total}점 · ${level}` : '미평가'}</span>}
      />
      <Card>
        <CardHead title="[통합적 사정] 낙상위험도 평가" sub="Huhn의 낙상위험측정도구 — 항목별로 4·3·2·1점란 중 하나를 찍으면 합계가 자동 계산됩니다." icon={<Icon.check />} right={<Badge tone={!answered ? 'gray' : total >= 11 ? 'danger' : total >= 5 ? 'warn' : 'brand'}>{answered ? `${total}점 · ${level}` : '미평가'}</Badge>} />
        <FormGate editing={editing} hint={false}>
          <div className="grid gap-2 border-b border-ink-100 p-3 sm:grid-cols-3">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">작성일 <span className="font-normal text-ink-600">(기본: 입소일)</span></span>
              <Inp type="date" value={values.date ?? ''} onChange={(v) => set('date', v)} />
              <DateWarn date={values.date} admit={r.admitDate} label="작성일" orderDate={assessDay} />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">다음 측정 예정일</span>
              <Inp type="date" value={values.next ?? ''} onChange={(v) => set('next', v)} />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">작성자</span>
              <Inp value={values.author ?? ''} onChange={(v) => set('author', v)} />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-ink-50">
                  <th className="border border-ink-200 px-2 py-1.5 text-left">구분</th>
                  <th className="border border-ink-200 px-2 py-1.5">4점</th>
                  <th className="border border-ink-200 px-2 py-1.5">3점</th>
                  <th className="border border-ink-200 px-2 py-1.5">2점</th>
                  <th className="border border-ink-200 px-2 py-1.5">1점</th>
                  <th className="w-[64px] border border-ink-200 px-2 py-1.5">점수</th>
                </tr>
              </thead>
              <tbody>
                {HUHN_ROWS.map((row) => {
                  const picked = values[`h_${row.id}`] ?? ''
                  return (
                    <tr key={row.id}>
                      <th className="whitespace-pre-line border border-ink-200 bg-white px-2 py-1.5 text-left font-semibold text-ink-700">{row.label}</th>
                      {(['4', '3', '2', '1'] as const).map((col) => {
                        const text = row.cells[`s${col}` as 's4' | 's3' | 's2' | 's1']
                        const on = picked === col
                        return (
                          <td key={col} className="border border-ink-200 p-0">
                            <button
                              type="button"
                              onClick={() => set(`h_${row.id}`, on ? '' : col)}
                              className={cn(
                                'h-full min-h-[46px] w-full whitespace-pre-line px-2 py-1.5 text-left text-[11.5px] leading-snug transition',
                                on ? 'bg-brand-50 font-bold text-brand-800 ring-2 ring-inset ring-brand-400' : 'text-ink-800 hover:bg-ink-50',
                                text === '-' && 'text-ink-500',
                              )}
                            >
                              {on ? '◉ ' : ''}
                              {text}
                            </button>
                          </td>
                        )
                      })}
                      <td className="num border border-ink-200 bg-ink-50/60 px-2 py-1.5 text-center font-bold">{huhnScore(row.id, picked)}</td>
                    </tr>
                  )
                })}
                <tr>
                  <th colSpan={5} className="border border-ink-200 bg-ink-100 px-2 py-1.5 text-left">점수 합계</th>
                  <td className="num border border-ink-200 bg-brand-50 px-2 py-1.5 text-center text-[13px] font-extrabold text-brand-800">{answered ? total : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="border-t border-ink-100 bg-ink-50/40 px-3 py-2 text-[12px] text-ink-800">※ {HUHN_NOTE}</div>
          <div className="grid gap-2 p-3">
            <div>
              <div className="mb-1 text-[12px] font-bold text-ink-700">낙상위험 예방을 위한 기관 조치 내용</div>
              <div className="grid gap-1 sm:grid-cols-2">
                {HUHN_ACTIONS.map((a) => {
                  const on = actions.includes(a)
                  return (
                    <button key={a} type="button" onClick={() => s.toggle('actions', a)} className={cn('flex items-start gap-1.5 rounded-lg border-2 px-2 py-1.5 text-left text-[12px] leading-snug transition', on ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800')}>
                      <span className={cn('leading-none', on ? 'text-brand-700' : 'text-ink-700')}>{on ? '☑' : '☐'}</span>
                      <span>{a}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">작성자 의견</span>
              <Area value={values.note ?? ''} onChange={(v) => set('note', v)} rows={2} />
            </label>
          </div>
        </FormGate>
      </Card>
    </>
  )
}

/* ── 3-4-2 욕창위험도 (Braden) ── */

function BradenSheet() {
  const { state, printDoc } = useStore()
  const { r } = useResident()
  const s = useSheet('nurse-braden', r.id)
  const { values, set, editing } = s
  useAdmitDateDefault(r, editing, values.date ?? '', (v) => set('date', v))
  const assessDay = assessDateOf(state, r.id)
  const acc = docAction(state, 'nurse-braden', s.hasData, s.row?.values.author)
  const total = BRADEN_ROWS.reduce((a, row) => a + Number(values[row.id] || 0), 0)
  const answered = BRADEN_ROWS.filter((row) => !!values[row.id]).length
  const lv = answered ? bradenLevel(total) : { label: '미평가', tone: 'gray' as const }
  const print = () =>
    printDoc(
      <PrintPage title="[통합적 사정] 욕창위험도 평가 (Braden Scale)" sub={`${r.name} · 작성일 ${values.date ?? ''}`} wide>
        <PrintTable
          head={['구분', '선택', '점수']}
          rows={BRADEN_ROWS.map((row) => [row.label, row.options.find((o) => String(o.score) === values[row.id])?.label ?? '-', values[row.id] ?? '-']).concat([['합계', '', `${total}점 · ${lv.label}`]])}
        />
        <PrintDateWarn date={values.date} admit={r.admitDate} label="작성일" />
      </PrintPage>,
    )
  return (
    <>
      <ScaleHead
        title="욕창위험도 평가"
        sub="원본: Braden Scale 6영역"
        onPrint={print}
        hasData={s.hasData}
        editing={editing}
        begin={s.begin}
        save={s.commit}
        cancel={s.cancel}
        acc={acc}
        meta={<span>{r.name} · {answered ? `${total}점 · ${lv.label}` : '미평가'}</span>}
      />
      <Card>
        <CardHead
          title="[통합적 사정] 욕창위험도 평가"
          sub="Braden Scale — 6영역 중 하나씩 고르면 합계가 자동 계산됩니다."
          icon={<Icon.check />}
          right={<Badge tone={answered ? lv.tone : 'gray'}>{answered ? `${total}점 · ${lv.label}` : '미평가'}</Badge>}
        />
        <FormGate editing={editing} hint={false}>
          <div className="grid gap-2 border-b border-ink-100 p-3 sm:grid-cols-4">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">작성일 <span className="font-normal text-ink-600">(기본: 입소일)</span></span>
              <Inp type="date" value={values.date ?? ''} onChange={(v) => set('date', v)} />
              <DateWarn date={values.date} admit={r.admitDate} label="작성일" orderDate={assessDay} />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">요양등급</span>
              <Inp value={values.grade ?? r.grade} onChange={(v) => set('grade', v)} />
            </label>
            <label className="grid gap-1 sm:col-span-2">
              <span className="text-[12px] font-bold text-ink-700">작성자</span>
              <Inp value={values.author ?? ''} onChange={(v) => set('author', v)} />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-[12px]">
              <thead>
                <tr className="bg-ink-50">
                  <th className="w-[120px] border border-ink-200 px-2 py-1.5">구분</th>
                  <th className="border border-ink-200 px-2 py-1.5">점수 · 척도</th>
                  <th className="border border-ink-200 px-2 py-1.5 text-left">내용</th>
                  <th className="w-[56px] whitespace-nowrap border border-ink-200 px-1 py-1.5">점수</th>
                </tr>
              </thead>
              <tbody>
                {BRADEN_ROWS.map((row) => (
                  <Fragment key={row.id}>
                    {row.options.map((o, i) => {
                      const on = values[row.id] === String(o.score)
                      return (
                        <tr key={`${row.id}-${o.score}`} className={on ? 'bg-brand-50/70' : undefined}>
                          {i === 0 ? (
                            <th rowSpan={row.options.length} className="border border-ink-200 bg-white px-2 py-1 text-left text-[12.5px] font-bold text-ink-700">
                              {row.label}
                            </th>
                          ) : null}
                          <td className="border border-ink-200 p-0">
                            <button type="button" onClick={() => set(row.id, on ? '' : String(o.score))} className={cn('h-full min-h-[40px] w-full px-2 py-1 text-left text-[11.5px] leading-snug transition', on ? 'font-bold text-brand-800' : 'text-ink-800 hover:bg-ink-50')}>
                              {on ? '◉ ' : ''}
                              {o.label}
                            </button>
                          </td>
                          <td className="border border-ink-200 px-2 py-1 text-[11px] leading-snug text-ink-800">{o.text}</td>
                          <td className="num border border-ink-200 bg-ink-50/50 px-1 py-1 text-center font-bold">{on ? o.score : ''}</td>
                        </tr>
                      )
                    })}
                  </Fragment>
                ))}
                <tr>
                  <th colSpan={3} className="border border-ink-200 bg-ink-100 px-2 py-1.5 text-left">점수 합계 · 판정</th>
                  <td className="num border border-ink-200 bg-brand-50 px-1 py-1.5 text-center text-[13px] font-extrabold text-brand-800">{answered ? total : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="whitespace-pre-line border-t border-ink-100 bg-ink-50/40 px-3 py-2 text-[11.5px] leading-relaxed text-ink-800">
            {'※ 욕창위험도평가 결과 — 9 이하: 위험이 매우 높음 / 10-12: 위험이 높음 / 13-14: 중간 정도의 위험 있음 / 15-18: 약간의 위험 있음 / 19-23: 위험 없음'}
            {'\n※ 18점 이하면서 ‘활동상태’ 1점 또는 ‘움직임’ 1점인 경우 체위변경서비스 대상자입니다.'}
          </div>
        </FormGate>
      </Card>
    </>
  )
}

/* ── 3-4-3 인지기능 (K-MMSE) ── */

function CogSheet() {
  const { state, printDoc } = useStore()
  const { r } = useResident()
  const s = useSheet('nurse-cog', r.id)
  const { values, set, editing } = s
  useAdmitDateDefault(r, editing, values.date ?? '', (v) => set('date', v))
  const assessDay = assessDateOf(state, r.id)
  const acc = docAction(state, 'nurse-cog', s.hasData, s.row?.values.author)
  const total = MMSE_ROWS.reduce((a, row) => a + Number(values[row.id] || 0), 0)
  const answered = MMSE_ROWS.filter((row) => values[row.id] !== undefined).length
  const vd = answered ? mmseVerdict(total) : { label: '미평가', tone: 'gray' as const }
  const print = () =>
    printDoc(
      <PrintPage title="[통합적 사정] 인지기능검사 (K-MMSE)" sub={`${r.name} · 작성일 ${values.date ?? ''}`} wide>
        <PrintTable
          head={['영역', '항목', '질문내용', '배점', '점수']}
          rows={MMSE_ROWS.map((row) => [row.group, row.label, row.question, row.max, values[row.id] ?? '0']).concat([['합계', '', '', 30, `${total}점 · ${vd.label}`]])}
        />
        <PrintDateWarn date={values.date} admit={r.admitDate} label="작성일" />
      </PrintPage>,
    )
  return (
    <>
      <ScaleHead
        title="인지기능상태검사"
        sub="원본: 한국판 K-MMSE 30점"
        onPrint={print}
        hasData={s.hasData}
        editing={editing}
        begin={s.begin}
        save={s.commit}
        cancel={s.cancel}
        acc={acc}
        meta={<span>{r.name} · {answered ? `${total}/30 · ${vd.label}` : '미평가'}</span>}
      />
      <Card>
        <CardHead title="[통합적 사정] 인지기능검사" sub="한국판 간이 정신상태 검사(K-MMSE) — 항목별 점수를 고르면 30점 만점 합계가 자동 계산됩니다." icon={<Icon.check />} right={<Badge tone={vd.tone}>{total}/30 · {vd.label}</Badge>} />
        <FormGate editing={editing} hint={false}>
          <div className="grid gap-2 border-b border-ink-100 p-3 sm:grid-cols-3">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">작성일 <span className="font-normal text-ink-600">(기본: 입소일)</span></span>
              <Inp type="date" value={values.date ?? ''} onChange={(v) => set('date', v)} />
              <DateWarn date={values.date} admit={r.admitDate} label="작성일" orderDate={assessDay} />
            </label>
            <label className="grid gap-1 sm:col-span-2">
              <span className="text-[12px] font-bold text-ink-700">특이사항(무학·문맹 교정 등)</span>
              <Inp value={values.note ?? ''} onChange={(v) => set('note', v)} />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[12px]">
              <thead>
                <tr className="bg-ink-50">
                  <th className="w-[120px] border border-ink-200 px-2 py-1.5">영역</th>
                  <th className="w-[92px] border border-ink-200 px-2 py-1.5">항목</th>
                  <th className="border border-ink-200 px-2 py-1.5 text-left">질문 내용</th>
                  <th className="w-[48px] border border-ink-200 px-1 py-1.5">배점</th>
                  <th className="w-[86px] border border-ink-200 px-1 py-1.5">점수</th>
                </tr>
              </thead>
              <tbody>
                {MMSE_ROWS.map((row) => (
                  <tr key={row.id}>
                    <td className="border border-ink-200 bg-white px-2 py-1 text-[11.5px] font-semibold text-ink-700">{row.group}</td>
                    <td className="border border-ink-200 bg-white px-2 py-1 text-[11.5px] text-ink-800">{row.label}</td>
                    <td className="border border-ink-200 px-2 py-1 text-[11px] leading-snug text-ink-800">{row.question}</td>
                    <td className="num border border-ink-200 bg-ink-50/50 px-1 py-1 text-center">{row.max}</td>
                    <td className="border border-ink-200 p-0">
                      <select
                        value={values[row.id] ?? '0'}
                        onChange={(e) => set(row.id, e.target.value)}
                        className="num h-full w-full bg-transparent px-1 py-1 text-center text-[12.5px] font-bold text-ink-800 focus:outline-none"
                      >
                        {Array.from({ length: row.max + 1 }, (_, i) => (
                          <option key={i} value={String(i)}>
                            {i}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
                <tr>
                  <th colSpan={4} className="border border-ink-200 bg-ink-100 px-2 py-1.5 text-left">측정점수 합계(30점 만점)</th>
                  <td className="num border border-ink-200 bg-brand-50 px-1 py-1.5 text-center text-[13px] font-extrabold text-brand-800">{answered ? `${total} / 30` : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="whitespace-pre-line border-t border-ink-100 bg-ink-50/40 px-3 py-2 text-[11.5px] leading-relaxed text-ink-800">
            {'※ 점수 교정(무학 또는 문맹인 경우) — 시간지남력 1점, 주의집중 및 계산 2점, 언어기능 1점 가산(영역별 만점 초과 불가)'}
            {'\n※ 판정 — ① 확정적 치매: 19점 이하 또는 치매약 복용 ② 치매의심: 20~23점 ③ 확정적 정상: 24점 이상'}
          </div>
        </FormGate>
      </Card>
    </>
  )
}

/* ── 3-4-4 수급자간호사정 (T6 + T7) ── */

function NeedSheet() {
  const { state, printDoc } = useStore()
  const { r } = useResident()
  const s = useSheet('nurse-need', r.id)
  const { values, set, editing } = s
  useAdmitDateDefault(r, editing, values.date ?? '', (v) => set('date', v))
  const assessDay = assessDateOf(state, r.id)
  const acc = docAction(state, 'nurse-need', s.hasData, s.row?.values.author)
  const hx = (values.hx ?? '').split(',').filter(Boolean)
  const vitals: [string, string][] = [
    ['bp', '혈압(mm/Hg)'],
    ['pulse', '맥박(회/분)'],
    ['temp', '체온(℃)'],
    ['resp', '호흡(회/분)'],
    ['glucose', '혈당(mg/dL)'],
    ['weight', '체중(kg)'],
    ['height', '신장(cm)'],
  ]
  const print = () =>
    printDoc(
      <PrintPage title="[통합적 사정] 수급자 간호사정" sub={`${r.name} · ${r.grade} · 작성일 ${values.date ?? ''}`} wide>
        <PrintTable head={['기초정보', '값']} widths={['30%', '70%']} rows={vitals.map(([k, label]) => [label, values[k] ?? '-'])} />
        <div className="mt-2 text-[10px] leading-relaxed">주요병력: {hx.join(', ') || '-'}\n현재 복용약: {values.drug ?? '-'}</div>
        <div className="mt-2">
          <PrintTable head={['세부 건강상태', '선택']} widths={['26%', '74%']} rows={HEALTH_ROWS.map((row) => [row.label, values[`t_${row.id}`] ?? '-']).concat([['간호계획', values.plan ?? '-']])} />
        </div>
        <PrintDateWarn date={values.date} admit={r.admitDate} label="작성일" />
      </PrintPage>,
    )
  return (
    <>
      <ScaleHead
        title="수급자간호사정"
        sub="원본: 수급자 간호사정(전반기) + 세부 건강상태"
        onPrint={print}
        hasData={s.hasData}
        editing={editing}
        begin={s.begin}
        save={s.commit}
        cancel={s.cancel}
        acc={acc}
        meta={<span>{r.name} · {r.grade}</span>}
      />
      <Card className="mb-3">
        <CardHead title="[통합적 사정] 수급자 간호사정 (전반기)" sub="기초정보 · 현 증상 및 주요병력 · 현재 복용약" icon={<Icon.check />} />
        <FormGate editing={editing} hint={false}>
          <div className="grid gap-2 border-b border-ink-100 p-3 sm:grid-cols-3">
            <label className="grid gap-1 sm:col-span-2">
              <span className="text-[12px] font-bold text-ink-700">상담일자 <span className="font-normal text-ink-600">(기본: 입소일)</span></span>
              <Inp type="date" value={values.date ?? ''} onChange={(v) => set('date', v)} />
              <DateWarn date={values.date} admit={r.admitDate} label="작성일" />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">상담자</span>
              <Inp value={values.author ?? ''} onChange={(v) => set('author', v)} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2 border-b border-ink-100 p-3 sm:grid-cols-4 xl:grid-cols-7">
            {vitals.map(([k, label]) => (
              <label key={k} className="grid gap-1">
                <span className="text-[11.5px] font-bold text-ink-700">{label}</span>
                <Inp value={values[k] ?? ''} onChange={(v) => set(k, v)} placeholder="—" />
              </label>
            ))}
          </div>
          <div className="border-b border-ink-100 p-3">
            <div className="mb-1.5 text-[12.5px] font-bold text-ink-700">현 증상 및 주요병력</div>
            <div className="grid gap-2">
              {HX_GROUPS.map((g) => (
                <div key={g.group} className="flex flex-wrap items-start gap-1.5">
                  <span className="mt-0.5 w-[132px] shrink-0 text-[11.5px] font-bold text-ink-700">{g.group}</span>
                  <div className="flex flex-1 flex-wrap gap-1">
                    {g.items.map((it) => {
                      const on = hx.includes(it)
                      return (
                        <button key={it} type="button" onClick={() => s.toggle('hx', it)} className={cn('rounded-md border-2 px-1.5 py-[3px] text-[11.5px] transition', on ? 'border-brand-700 bg-brand-100 font-bold text-brand-900' : 'border-slate-500 bg-white text-ink-800')}>
                          {on ? '☑' : '☐'} {it}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="p-3">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">현재 복용약</span>
              <Area value={values.drug ?? ''} onChange={(v) => set('drug', v)} rows={2} placeholder="예) 아모디핀 5mg 1일 1회(아침) …" />
            </label>
          </div>
        </FormGate>
      </Card>

      <Card>
        <CardHead title="세부 건강상태" sub="14개 항목 — 원본 보기에서 가장 가까운 상태 하나를 고릅니다." icon={<Icon.grid />} />
        <FormGate editing={editing} hint={false}>
          <div className="grid gap-2 p-3 lg:grid-cols-2">
            {HEALTH_ROWS.map((row) => {
              const cur = values[`t_${row.id}`] ?? ''
              return (
                <div key={row.id} className="rounded-lg border border-ink-200 p-2">
                  <div className="mb-1 text-[12px] font-bold text-ink-700">{row.label}</div>
                  <div className="grid gap-[3px]">
                    {row.options.map((o) => {
                      const on = cur === o
                      return (
                        <button key={o} type="button" onClick={() => set(`t_${row.id}`, on ? '' : o)} className={cn('rounded px-1.5 py-[3px] text-left text-[11.5px] leading-snug transition', on ? 'bg-brand-100 font-bold text-brand-900' : 'text-ink-800 hover:bg-ink-50')}>
                          {on ? '◉' : '○'} {o}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="border-t border-ink-100 p-3">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">간호계획</span>
              <Area value={values.plan ?? ''} onChange={(v) => set('plan', v)} rows={3} placeholder="사정 결과에 따른 간호계획" />
            </label>
          </div>
        </FormGate>
      </Card>
    </>
  )
}

/* ═══════════════════════ 3-5 간호 및 의료서비스(진료기록) (T17) ═══════════════════════ */

export function VisitPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const { r } = useResident()
  const rows = (state.records?.['nurse-visit'] ?? []).filter((x) => x.rid === r.id).slice().sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))
  const acc = docAction(state, 'nurse-visit', rows.length > 0, rows[0]?.values.author)
  const [form, setForm] = useState<MenuRecord | null>(null)

  const blank = (): MenuRecord => ({ id: `visit-${r.id}-${Date.now()}`, rid: r.id, values: { date: todayISO(), kind: '촉탁', hospital: '', reason: '', author: state.session?.userId ?? '' } })

  const save = () => {
    if (!form) return
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['nurse-visit'] ?? []
      const i = list.findIndex((x) => x.id === form.id)
      if (i >= 0) list[i] = form
      else list.unshift(form)
      d.records['nurse-visit'] = list
    })
    setForm(null)
    setFlash('진료기록을 저장했습니다.')
  }

  const print = () =>
    printDoc(
      <PrintPage title="[평가지표-34] 간호 및 의료서비스 - 진료기록" sub={`${r.name} · ${r.grade}`}>
        <PrintTable
          head={['날짜', '진료구분', '병원명', '진료사유']}
          widths={['16%', '16%', '30%', '38%']}
          rows={rows.length ? rows.map((x) => [x.values.date ?? '', x.values.kind ?? '', x.values.hospital ?? '', x.values.reason ?? '']) : [['', '', '', ''], ['/', '', '', '']]}
        />
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="3-3"
        title="간호 및 의료서비스(진료기록)"
        desc="촉탁·가정간호·외래·입원·퇴원 진료를 날짜·병원명·사유로 남깁니다. 원본 진료기록 표와 같은 순서입니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 진료기록지
            </Btn>
            <Btn variant="primary" disabled={!acc.canWrite && !acc.canEdit} onClick={() => setForm(blank())}>
              <Icon.plus className="h-4 w-4" /> 진료 추가
            </Btn>
          </>
        }
      />

      <TierDocsForScreen screen="nurse-visit" defaultOpen={false} />
      <Card>
        <CardHead title="진료기록" sub="▣ [평가지표-34] 간호 및 의료서비스" icon={<Icon.check />} right={<Badge tone="gray">{rows.length}건</Badge>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-ink-50">
                {['날짜', '진료구분', '병원명', '진료사유', ''].map((h, i) => (
                  <th key={i} className="border border-ink-200 px-2 py-1.5 text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((x) => (
                  <tr key={x.id}>
                    <td className="num border border-ink-200 px-2 py-1.5 whitespace-nowrap">{x.values.date}</td>
                    <td className="border border-ink-200 px-2 py-1.5"><Badge tone="blue">{x.values.kind}</Badge></td>
                    <td className="border border-ink-200 px-2 py-1.5">{x.values.hospital}</td>
                    <td className="whitespace-pre-line border border-ink-200 px-2 py-1.5 text-ink-800">{x.values.reason}</td>
                    <td className="border border-ink-200 px-1 py-1 text-right whitespace-nowrap">
                      <Btn size="sm" variant="soft" onClick={() => setForm(x)}>수정</Btn>
                      <Btn
                        size="sm"
                        variant="soft"
                        onClick={async () => {
                          if (!await askConfirm('이 진료기록을 삭제할까요?')) return
                          update((d) => {
                            d.records['nurse-visit'] = (d.records['nurse-visit'] ?? []).filter((y) => y.id !== x.id)
                          })
                        }}
                      >
                        삭제
                      </Btn>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="border border-ink-200 px-2 py-8 text-center text-[13px] text-ink-600">진료기록이 없습니다 — [진료 추가]로 등록합니다.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={!!form} onClose={() => setForm(null)} title="진료기록 작성" sub={`${r.name} · 진료 1건`}>
        {form ? (
          <div className="grid gap-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">날짜</span>
                <Inp type="date" value={form.values.date ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, date: v } })} />
              </label>
              <label className="grid gap-1">
                <span className="text-[12px] font-bold text-ink-700">진료구분</span>
                <div className="flex flex-wrap gap-1">
                  {VISIT_KINDS.map((k) => (
                    <button key={k} type="button" onClick={() => setForm({ ...form, values: { ...form.values, kind: k } })} className={cn('rounded-lg border-2 px-2 py-1 text-[12.5px] font-semibold', form.values.kind === k ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800')}>
                      {form.values.kind === k ? '◉' : '○'} {k}
                    </button>
                  ))}
                </div>
              </label>
              <label className="grid gap-1 sm:col-span-2">
                <span className="text-[12px] font-bold text-ink-700">병원명</span>
                <Inp value={form.values.hospital ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, hospital: v } })} placeholder="예) 한빛요양병원(가상)" />
              </label>
              <label className="grid gap-1 sm:col-span-2">
                <span className="text-[12px] font-bold text-ink-700">진료사유</span>
                <Area value={form.values.reason ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, reason: v } })} rows={3} />
              </label>
            </div>
            <div className="flex justify-end gap-1.5">
              <Btn onClick={() => setForm(null)}>취소</Btn>
              <Btn variant="primary" onClick={save}><Icon.save className="h-4 w-4" /> 저장</Btn>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}

/* ═══════════════════════ 3-4 욕창발생 고위험군 관찰 (T177) ═══════════════════════ */

export function PressureWatchPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const { r } = useResident()
  const [month, setMonth] = useState(MONTH_NOW())
  const s = useSheet('nurse-pw', r.id, `-${month}`)
  const { values, set, editing } = s
  const acc = docAction(state, 'nurse-pressure', s.hasData, s.row?.values.author)
  const days = Array.from({ length: 31 }, (_, i) => i + 1)
  /** 그날 <확인자> 서명 범위 — 날짜별로 한 칸씩 */
  const signScope = (d: number) => `${r.id}|pw|${month}|d${d}`
  const dateOf = (d: number) => `${month}-${String(d).padStart(2, '0')}`
  const hasAnySign = days.some((d) => recordSigners(state, 'nurse-pressure', signScope(d)).length > 0)

  const printWatch = () =>
    printDoc(
      <PrintPage title={`(${Number(month.slice(5, 7))}월) 욕창발생 고위험군 관찰 기록`} sub={`${r.name} · ${month}`} wide>
        <PrintTable
          head={['날짜', ...PRESSURE_SITES.map((x) => x.label), '확인자']}
          rows={days.map((d) => {
            const sigs = recordSigners(state, 'nurse-pressure', signScope(d))
            return [
              `${d}일`,
              /* 2026-12-10 — 「없음」을 빈칸과 헷갈리지 않게 인쇄에도 글자로 찍는다 */
              ...PRESSURE_SITES.map((x) => ((values[`d${d}_${x.id}`] ?? '') === '-' ? '없음' : values[`d${d}_${x.id}`] ?? '')),
              /* 2026-12-12 — 일자별 <확인자> 서명(서명이 없으면 예전에 적은 이름) */
              sigs.length ? (
                <SignerMarks signers={sigs} height={11} showName={false} />
              ) : (
                (values[`check${d}`] ?? '') || (!hasAnySign && d === 1 ? values.checker ?? '' : '')
              ),
            ]
          })}
        />
        <div className="mt-1 text-[8.5px]">욕창 있음: ○      욕창 없음: '없음'      빈칸: 아직 관찰하지 않음      확인자: 그날 관찰한 직원의 서명</div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="3-4"
        title="욕창발생고위험군 관찰기록"
        desc="고위험군의 1일 1회 부위별 관찰(T177)입니다. 그날 관찰한 직원이 일자별 <확인자> 칸에 서명합니다. 욕창이 발생한 뒤의 관리·처치는 3-6 욕창발생 관리 및 처치 기록에서 남깁니다."
        actions={
          <Btn onClick={printWatch}>
            <Icon.print className="h-4 w-4" /> 관찰 기록지
          </Btn>
        }
      />
      <PeriodBar
        label="월간"
        right={
          <>
            <Badge tone="gray">{r.name} · {r.grade}</Badge>
            <span className="text-[12px] text-ink-600">▣ [평가지표-27] 고위험군 1일 1회 관찰</span>
          </>
        }
      >
        <PeriodNav
          text={`${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`}
          onPrev={() => {
            const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)
            setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
          }}
          onNext={() => {
            const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)
            setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
          }}
          onCurrent={() => setMonth(MONTH_NOW())}
          currentLabel="이번 달"
          isCurrent={month === MONTH_NOW()}
          prevLabel="이전 달"
          nextLabel="다음 달"
          currentTitle="이번 달로 이동"
          jump={{ mode: 'month', value: month, onPick: setMonth }}
        />
      </PeriodBar>

      {(
        <>
          <DocToolbar
            editing={editing}
            hasData={s.hasData}
            onEdit={s.begin}
            onSave={() => {
              s.commit()
              setFlash(`${month} 욕창 고위험군 관찰 기록을 저장했습니다.`)
            }}
            onCancel={s.cancel}
            canWrite={acc.canWrite}
            canEdit={acc.canEdit}
            lockReason={acc.lockReason}
            meta={<span>{month} · 욕창 있음 ○ / 없음 = 「없음」 / 빈칸 = 미관찰</span>}
          />
          <Card>
            <CardHead
              title={`(${Number(month.slice(5, 7))}월) 욕창발생 고위험군 관찰 기록`}
              sub="▣ [평가지표-27] 욕창 예방 및 관리 — 칸을 누르면 ○(있음) → 「없음」 → 빈칸(미관찰) 순서로 바뀝니다."
              icon={<Icon.check />}
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-100 bg-ink-50/60 px-3 py-1.5 text-[11.5px] font-semibold text-ink-700">
              <span className="inline-flex items-center gap-1">
                <span className="grid h-5 min-w-[22px] place-items-center rounded bg-danger-100 px-[3px] text-[12px] font-extrabold text-danger-800">○</span>
                욕창 있음
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="grid h-5 min-w-[30px] place-items-center rounded bg-ink-100 px-[3px] text-[10.5px] font-extrabold text-ink-800 ring-1 ring-inset ring-ink-300">없음</span>
                욕창 없음
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="grid h-5 min-w-[22px] place-items-center rounded border border-dashed border-ink-300 bg-white" />
                빈칸 — 아직 관찰하지 않음
              </span>
              <span className="inline-flex items-center gap-1 text-brand-800">
                <Icon.pen className="h-3.5 w-3.5" /> 확인자 — 그날 관찰한 직원이 서명
              </span>
            </div>
            <FormGate editing={editing} hint={false}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] border-collapse text-[11.5px]">
                  <thead>
                    <tr className="bg-ink-50">
                      <th className="w-[52px] border border-ink-200 px-1 py-1.5">날짜</th>
                      {PRESSURE_SITES.map((x) => (
                        <th key={x.id} className="border border-ink-200 px-1 py-1.5">{x.label}</th>
                      ))}
                      <th className="w-[96px] border border-ink-200 px-1 py-1.5">확인자</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((d) => {
                      const sigs = recordSigners(state, 'nurse-pressure', signScope(d))
                      return (
                      <tr key={d}>
                        <th className="num border border-ink-200 bg-ink-50/40 px-1 py-0.5 text-center font-semibold">{d}일</th>
                        {PRESSURE_SITES.map((x) => {
                          const k = `d${d}_${x.id}`
                          const v = values[k] ?? ''
                          return (
                            <td key={x.id} className="border border-ink-200 p-0 text-center">
                              <button
                                type="button"
                                onClick={() => set(k, v === '' ? '○' : v === '○' ? '-' : '')}
                                title={v === '○' ? '욕창 있음' : v === '-' ? '욕창 없음 — 누르면 빈칸(미관찰)' : '아직 관찰하지 않음 — 누르면 있음(○)'}
                                className={cn(
                                  'grid h-full min-h-[26px] w-full place-items-center text-[14px] font-bold transition',
                                  v === '○'
                                    ? 'bg-danger-100 text-danger-800'
                                    : v === '-'
                                      ? 'bg-ink-100 text-[10.5px] font-extrabold text-ink-800 ring-1 ring-inset ring-ink-300 hover:bg-ink-200'
                                      : 'text-transparent hover:bg-brand-50',
                                )}
                              >
                                {v === '○' ? '○' : v === '-' ? '없음' : ''}
                              </button>
                            </td>
                          )
                        })}
                        <td className="border border-ink-200 px-0.5 py-1 text-center align-middle">
                          {!sigs.length && values[`check${d}`] ? (
                            <div className="mb-[2px] text-[10.5px] text-ink-700">{values[`check${d}`]}</div>
                          ) : null}
                          <RecordSign
                            screen="nurse-pressure"
                            docKey="nurse-pressure"
                            docNo="3-4"
                            docTitle="욕창발생고위험군 관찰기록"
                            scope={signScope(d)}
                            date={dateOf(d)}
                            snapshot={`욕창발생고위험군 관찰기록 · ${r.name} · ${dateOf(d).replace(/-/g, '.')} 확인자`}
                            compact
                            multiple
                            label="서명"
                            onSigned={(sg) => set(`check${d}`, sg.name)}
                          />
                        </td>
                      </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </FormGate>
          </Card>
        </>
      )}

    </>
  )
}

/* ═══════════════════════ 3-5 유치도뇨관 관리기록 (T189) ═══════════════════════ */

export function FoleyPage() {
  const { state, setFlash, printDoc } = useStore()
  const { r } = useResident()
  const s = useSheet('nurse-foley', r.id)
  const { values, set, editing } = s
  const acc = docAction(state, 'nurse-foley', s.hasData, s.row?.values.author)
  /* 2026-12-10 사용자 지시 — 지난 달 점검 기록도 골라 볼 수 있게 월 이동 줄을 둔다 */
  const [ym, setYm] = useState(() => todayISO().slice(0, 7))
  const [allMonths, setAllMonths] = useState(false)
  const monthLabel = `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`
  const shiftMonth = (n: number) => {
    const y = Number(ym.slice(0, 4))
    const m = Number(ym.slice(5, 7)) + n
    const d = new Date(y, m - 1, 1)
    setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  /** 그 달에 찍힌 주차만 — 아직 날짜가 없는 줄은 이번 달에서만 보여 준다(입력 자리) */
  const weeks = FOLEY_WEEKS.map((w, i) => ({ w, n: i + 1 })).filter(({ n }) => {
    if (allMonths) return true
    const d = values[`w${n}_date`] ?? ''
    if (d) return d.slice(0, 7) === ym
    return ym === todayISO().slice(0, 7)
  })

  const print = () =>
    printDoc(
      <PrintPage title={`(${allMonths ? '전체' : Number(ym.slice(5, 7)) + '월'}) 유치도뇨관 관리 기록`} sub={`${r.name} · 최초 삽입일 ${values.first ?? '-'}${allMonths ? '' : ` · ${monthLabel}`}`} wide>
        <PrintTable
          head={['주차', '점검일', '삽입부분 청결', '꼬임', '막힘', '교체', '도뇨관 위치', 'URINE BAG 위치', '특이사항', '점검자 서명']}
          rows={weeks.map(({ w, n }) => {
            const sigs = recordSigners(state, 'nurse-foley', `${r.id}|foley|w${n}`)
            return [
              w,
              values[`w${n}_date`] ?? '',
              values[`w${n}_clean`] ?? '',
              values[`w${n}_twist`] ?? '',
              values[`w${n}_block`] ?? '',
              values[`w${n}_change`] ?? '',
              values[`w${n}_pos`] ?? '',
              values[`w${n}_bag`] ?? '',
              values[`w${n}_note`] ?? '',
              sigs.length ? (
                <SignerMarks signers={sigs} height={13} />
              ) : (
                values[`w${n}_who`] ?? ''
              ),
            ]
          })}
        />
        <div className="mt-1 text-[8.5px]">삽입사유: {values.reason ?? '-'} · 특이사항: {values.memo ?? '-'}</div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="3-5"
        title="유치도뇨관 관리기록"
        desc="최초 삽입일·삽입사유와 주 1회 점검(삽입부분 청결·도뇨관 꼬임/막힘/교체·위치·소변주머니 위치)을 원본 표 그대로 기록합니다."
        actions={
          <Btn onClick={print}>
            <Icon.print className="h-4 w-4" /> 관리 기록지
          </Btn>
        }
      />

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 바로 아래 같은 자리(2026-12-10) */}
      <PeriodBar
        label={allMonths ? '전체' : '월간'}
        right={r.foley ? <Badge tone="warn">유치도뇨 대상자</Badge> : <Badge tone="gray">유치도뇨 아님</Badge>}
      >
        {allMonths ? (
          <span className="text-[12.5px] font-semibold text-ink-700">모든 주차의 점검 기록을 봅니다</span>
        ) : (
          <PeriodNav
            text={monthLabel}
            onPrev={() => shiftMonth(-1)}
            onNext={() => shiftMonth(1)}
            onCurrent={() => setYm(todayISO().slice(0, 7))}
            currentLabel="이번 달"
            isCurrent={ym === todayISO().slice(0, 7)}
            prevLabel="이전 달"
            nextLabel="다음 달"
            currentTitle="이번 달로 이동"
          />
        )}
        <PeriodJump
          mode="month"
          value={ym}
          onPick={(v) => {
            setYm(v)
            setAllMonths(false)
          }}
        />
        <button
          type="button"
          onClick={() => setAllMonths((v) => !v)}
          className={cn(
            'rounded-lg border px-2 py-[3px] text-[12px] font-bold transition',
            allMonths ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:bg-ink-50',
          )}
        >
          {allMonths ? '월별 보기' : '전체 보기'}
        </button>
        <Badge tone={weeks.length ? 'blue' : 'gray'}>{weeks.length}주</Badge>
      </PeriodBar>

      <DocToolbar
        editing={editing}
        hasData={s.hasData}
        onEdit={s.begin}
        onSave={() => {
          s.commit()
          setFlash('유치도뇨관 관리기록을 저장했습니다.')
        }}
        onCancel={s.cancel}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={<span>{r.name} · 최초 삽입 {values.first || '—'}</span>}
      />
      <Card>
        <CardHead
          title={`(${allMonths ? '전체' : Number(ym.slice(5, 7)) + '월'}) 유치도뇨관 관리 기록`}
          sub="▣ [참고] — 주 1회 점검 결과를 남깁니다."
          icon={<Icon.check />}
        />
        <FormGate editing={editing} hint={false}>
          <div className="grid gap-2 border-b border-ink-100 p-3 sm:grid-cols-3">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">유치도뇨관 최초삽입일</span>
              <Inp type="date" value={values.first ?? ''} onChange={(v) => set('first', v)} />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">유치도뇨관 삽입사유</span>
              <Inp value={values.reason ?? ''} onChange={(v) => set('reason', v)} />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">특이사항</span>
              <Inp value={values.memo ?? ''} onChange={(v) => set('memo', v)} />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-ink-50">
                  <th rowSpan={2} className="w-[44px] border border-ink-200 px-1">주차</th>
                  <th rowSpan={2} className="w-[92px] border border-ink-200 px-1">점검일</th>
                  <th colSpan={5} className="border border-ink-200 px-1 py-1">점 검 내 용</th>
                  <th rowSpan={2} className="w-[96px] border border-ink-200 px-1">점검자 서명</th>
                </tr>
                <tr className="bg-ink-50">
                  <th className="border border-ink-200 px-1">삽입부분 청결상태</th>
                  <th className="border border-ink-200 px-1">도뇨관 관리(꼬임·막힘·교체)</th>
                  <th className="border border-ink-200 px-1">도뇨관 위치</th>
                  <th className="border border-ink-200 px-1">URINE BAG 위치</th>
                  <th className="border border-ink-200 px-1">특이사항</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map(({ w, n }) => {
                  const k = (f: string) => `w${n}_${f}`
                  const yesno = (f: string, label: string) => {
                    const v = values[k(f)] ?? ''
                    return (
                      <div className="flex items-center gap-1">
                        <span className="w-[26px] text-[11px] text-ink-700">{label}</span>
                        {['유', '무'].map((o) => (
                          <button key={o} type="button" onClick={() => set(k(f), v === o ? '' : o)} className={cn('rounded border px-1 py-[1px] text-[11px]', v === o ? 'border-brand-400 bg-brand-50 font-bold text-brand-700' : 'border-ink-200 text-ink-800')}>
                            {v === o ? '☑' : '☐'}{o}
                          </button>
                        ))}
                      </div>
                    )
                  }
                  return (
                    <tr key={w}>
                      <th className="border border-ink-200 bg-ink-50/40 px-1 py-1 text-center font-semibold">{w}</th>
                      <td className="border border-ink-200 p-0"><Inp type="date" value={values[k('date')] ?? ''} onChange={(v) => set(k('date'), v)} className="h-full min-h-[26px] w-full rounded-none border-0 px-0.5 py-0 text-[11px]" /></td>
                      <td className="border border-ink-200 p-1">
                        <div className="flex flex-col gap-[2px]">
                          {FOLEY_CLEAN.map((o) => (
                            <button key={o} type="button" onClick={() => set(k('clean'), values[k('clean')] === o ? '' : o)} className={cn('rounded px-1 text-left text-[11px]', values[k('clean')] === o ? 'bg-brand-50 font-bold text-brand-700' : 'text-ink-800')}>
                              {values[k('clean')] === o ? '◉' : '○'} {o}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="border border-ink-200 p-1">
                        <div className="flex flex-col gap-[2px]">
                          {yesno('twist', '꼬임')}
                          {yesno('block', '막힘')}
                          {yesno('change', '교체')}
                        </div>
                      </td>
                      <td className="border border-ink-200 p-1">
                        <div className="flex flex-col gap-[2px]">
                          {FOLEY_POSITION.map((o) => (
                            <button key={o} type="button" onClick={() => set(k('pos'), values[k('pos')] === o ? '' : o)} className={cn('rounded px-1 text-left text-[11px]', values[k('pos')] === o ? 'bg-brand-50 font-bold text-brand-700' : 'text-ink-800')}>
                              {values[k('pos')] === o ? '◉' : '○'} {o}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="border border-ink-200 p-1">
                        <div className="flex flex-col gap-[2px]">
                          {FOLEY_BAG.map((o) => (
                            <button key={o} type="button" onClick={() => set(k('bag'), values[k('bag')] === o ? '' : o)} className={cn('rounded px-1 text-left text-[11px]', values[k('bag')] === o ? 'bg-brand-50 font-bold text-brand-700' : 'text-ink-800')}>
                              {values[k('bag')] === o ? '◉' : '○'} {o}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="border border-ink-200 p-0"><input value={values[k('note')] ?? ''} onChange={(e) => set(k('note'), e.target.value)} className="h-full min-h-[26px] w-full bg-transparent px-1 text-[11px]" /></td>
                      <td className="border border-ink-200 p-1 text-center align-middle">
                        {!recordSigners(state, 'nurse-foley', `${r.id}|foley|w${n}`).length && values[k('who')] ? (
                          <div className="mb-[2px] text-[10.5px] text-ink-700">{values[k('who')]}</div>
                        ) : null}
                        <RecordSign
                          screen="nurse-foley"
                          docKey="nurse-foley"
                          docNo="3-5"
                          docTitle="유치도뇨관 관리기록"
                          scope={`${r.id}|foley|w${n}`}
                          date={values[k('date')] || undefined}
                          snapshot={`유치도뇨관 관리기록 · ${r.name} · ${w}${values[k('date')] ? ` (${values[k('date')]})` : ''}`}
                          compact
                          multiple
                          label="서명"
                          onSigned={(sg) => set(k('who'), sg.name)}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </FormGate>
      </Card>
    </>
  )
}
