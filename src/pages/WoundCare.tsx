import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Area, Badge, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick } from '../components/ui'
import { PrintPage } from '../components/PrintDocs'
import { RecordSign } from '../components/RecordSign'
import { MultiAttach, attachListOf } from '../components/MultiAttach'
import { findDocSign } from '../components/DocSign'
import { docAction } from '../lib/permissions'
import { cn } from '../lib/cn'
import { fmtKo, todayISO } from '../lib/date'
import { WOUND_CARE, WOUND_DEPTH, WOUND_EXUDATE, WOUND_ODOR } from '../data/nurseForms'
import type { MenuRecord } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 3-6 욕창발생 관리 및 처치 기록 — T181 원본 양식
 *  · ▣ [평가지표-27] 욕창 예방 및 관리 — ( 월) 욕창발생 관리 및 처치 기록
 *  · 월별(YYYY-MM) 누적 저장(10년 보관), 날짜별 회차를 추가·수정·삭제
 *  · 날짜·부위·사진(여러 장)·크기·색깔·깊이·배액·냄새·처치(복수)·비고
 *  · 작성자·확인자 서명(RecordSign) · A4 인쇄
 * ──────────────────────────────────────────────────────────── */

const KEY = 'nurse-wound'
const MATRIX_MONTH = () => todayISO().slice(0, 7)

type WoundRow = MenuRecord

function careListOf(v?: string) {
  return (v ?? '').split(',').map((x) => x.trim()).filter(Boolean)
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

  const blank = (): WoundRow => ({
    id: `wound-${resident.id}-${Date.now()}`,
    rid: resident.id,
    values: {
      date: todayISO(),
      site: '',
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
    if (!await askConfirm(`${fmtKo(row.values.date)} ${row.values.site || ''} 기록을 지울까요?`)) return
    update((d) => {
      d.records = d.records ?? {}
      d.records[KEY] = (d.records[KEY] ?? []).filter((x) => x.id !== row.id)
      if (d.attachLists?.[`${KEY}|${row.id}`]) delete d.attachLists[`${KEY}|${row.id}`]
    })
    setFlash('욕창 기록을 지웠습니다.')
  }

  const print = () => {
    const monthLabel = `${ym.slice(0, 4)}-${ym.slice(5, 7)}`
    const blanks = Math.max(0, 6 - rows.length)
    printDoc(
      <PrintPage
        title={`(${Number(ym.slice(5, 7))}월) 욕창발생 관리 및 처치 기록`}
        sub={`${resident.name} · ${resident.gender} · ${resident.grade} · ${monthLabel} · ▣ [평가지표-27] 욕창 예방 및 관리`}
        wide
        approval="none"
      >
        <table className="w-full border-collapse text-[8px]">
          <tbody>
            <tr>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">수급자 명</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{resident.name}</td>
              <th className="w-[44px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">성별</th>
              <td className="w-[48px] border border-neutral-500 px-1 py-[2px]">{resident.gender}</td>
              <th className="w-[44px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">등급</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{resident.grade}</td>
              <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">작성월</th>
              <td className="border border-neutral-500 px-1 py-[2px]">{monthLabel}</td>
            </tr>
            <tr>
              <td colSpan={8} className="border border-neutral-500 px-1 py-[2px] text-[7px] leading-relaxed">
                깊이 ① 피부색변화 ② 물집/표피파괴 ③ 피하조직노출 ④ 근조직과 뼈노출 · 배액 ① 장액혈액상 ② 화농성 ③ 이물질 · 냄새 ① 없음 ② 보통(mild) ③ 심함(foul)
              </td>
            </tr>
          </tbody>
        </table>
        <table className="mt-1 w-full table-fixed border-collapse text-[7px]">
          <thead>
            <tr>
              {[
                ['날짜', '9%'],
                ['부위', '8%'],
                ['크기', '8%'],
                ['색깔', '7%'],
                ['깊이(정도)', '11%'],
                ['배액', '9%'],
                ['냄새', '8%'],
                ['처치', '17%'],
                ['비고', '15%'],
                ['작성/확인', '8%'],
              ].map(([h, w]) => (
                <th key={h} style={{ width: w }} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const sig = findDocSign(state, KEY, `${r.id}|staff`, 'staff')
              const head = findDocSign(state, KEY, `${r.id}|head`, 'staff')
              const photoCount = photosOf(r.id).length
              return (
                <tr key={`p-${r.id}`}>
                  <td className="num border border-neutral-500 px-1 py-[2px] text-center">{r.values.date?.replace(/-/g, '.')}</td>
                  <td className="border border-neutral-500 px-1 py-[2px]">{r.values.site}</td>
                  <td className="border border-neutral-500 px-1 py-[2px]">{r.values.size}</td>
                  <td className="border border-neutral-500 px-1 py-[2px]">{r.values.color}</td>
                  <td className="border border-neutral-500 px-1 py-[2px] text-[6.5px]">{r.values.depth}</td>
                  <td className="border border-neutral-500 px-1 py-[2px] text-[6.5px]">{r.values.exudate}</td>
                  <td className="border border-neutral-500 px-1 py-[2px] text-[6.5px]">{r.values.odor}</td>
                  <td className="border border-neutral-500 px-1 py-[2px] text-[6.5px] align-top leading-tight">
                    {careListOf(r.values.care).join(' · ')}
                    {r.values.careEtc ? ` · 기타: ${r.values.careEtc}` : ''}
                    {photoCount ? <div className="text-[6px] text-neutral-500">사진 {photoCount}장</div> : null}
                  </td>
                  <td className="border border-neutral-500 px-1 py-[2px] text-[6.5px] align-top leading-tight">{r.values.memo}</td>
                  <td className="border border-neutral-500 px-1 py-[2px] text-center text-[6px] leading-tight">
                    {sig ? <img src={sig.dataUrl} alt="작성자 서명" style={{ height: 12, margin: '0 auto' }} /> : authorName(r.values.author)}
                    {head ? (
                      <>
                        <div className="text-neutral-500">확인</div>
                        <img src={head.dataUrl} alt="확인자 서명" style={{ height: 10, margin: '0 auto' }} />
                      </>
                    ) : null}
                  </td>
                </tr>
              )
            })}
            {Array.from({ length: blanks }, (_, i) => (
              <tr key={`blank-${i}`}>
                {Array.from({ length: 10 }, (_, j) => (
                  <td key={j} className="h-[20px] border border-neutral-500 px-1 py-[2px]">
                    {j === 0 ? '     년     월     일 (    요일)' : ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-1 flex justify-between text-[7px] text-neutral-500">
          <span>■ 아름다운요양원 간호기록지 「욕창발생 관리 및 처치 기록」 양식 준용(가상 데이터)</span>
          <span>
            {monthLabel} · {rows.length}건 · 작성자 {authorName(state.session?.userId)}
          </span>
        </div>
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="3-6"
        title="욕창발생 관리 및 처치 기록"
        sign={false}
        desc="2026 간호기록지 「▣ [평가지표-27] 욕창 예방 및 관리 — (월) 욕창발생 관리 및 처치 기록」 그대로입니다. 월별로 누적해 날짜·부위·사진·크기·색깔·깊이·배액·냄새·처치를 남기고 작성자·확인자가 서명합니다."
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
          </div>
          <Badge tone="brand">{resident.name} · {resident.grade}</Badge>
          <Badge tone={rows.length ? 'warn' : 'gray'}>{rows.length}건</Badge>
          <span className="ml-auto text-[12px] text-ink-600">월별 누적 저장 · 작성자·확인자 서명 · A4 인쇄</span>
        </div>

        {rows.length === 0 ? (
          <div className="px-4 py-10 text-center text-[13.5px] text-ink-600">
            이 달의 욕창 발생 기록이 없습니다. 욕창이 발생하면 [발생 기록 추가]로 부위·사진·처치를 남겨 주세요.
          </div>
        ) : (
          <>
            {/* PC — 원본 표 항목 그대로 */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[980px] border-collapse text-[12px]">
                <thead>
                  <tr className="bg-ink-50 text-[11.5px] text-ink-700">
                    {['날짜', '부위', '사진', '크기', '색깔', '깊이(정도)', '배액', '냄새', '처치', '비고', '치유(마감)일', '서명', '관리'].map((h) => (
                      <th key={h} className="border border-ink-200 px-1.5 py-1.5 text-left font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const photos = photosOf(r.id)
                    return (
                      <tr key={`r-${r.id}`} className="align-top hover:bg-ink-50/40">
                        <td className="num whitespace-nowrap border border-ink-200 px-1.5 py-1.5 font-semibold text-ink-800">{r.values.date}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-ink-800">{r.values.site || '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-[11.5px] text-ink-700">{photos.length ? `${photos.length}장` : '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5">{r.values.size || '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5">{r.values.color || '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-[11px]">{r.values.depth || '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-[11px]">{r.values.exudate || '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-[11px]">{r.values.odor || '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-[11px] leading-snug">
                          {careListOf(r.values.care).join(' · ') || '—'}
                          {r.values.careEtc ? <div className="text-ink-700">기타: {r.values.careEtc}</div> : null}
                        </td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-[11px] leading-snug text-ink-800">{r.values.memo || '—'}</td>
                        <td className="border border-ink-200 px-1.5 py-1.5 text-center">
                          {r.values.healed ? (
                            <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[11px] font-bold text-brand-700">{r.values.healed}</span>
                          ) : (
                            <span className="text-[11px] text-ink-600">치료 중</span>
                          )}
                        </td>
                        <td className="border border-ink-200 px-1 py-1 text-center">
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="text-[10px] font-bold text-ink-600">작성</span>
                            <RecordSign screen={KEY} docKey={KEY} docNo="3-6" docTitle="욕창발생 관리 및 처치 기록" scope={`${r.id}|staff`} snapshot={`욕창발생 관리·처치 · ${resident.name} · ${r.values.date} ${r.values.site}`} compact />
                            <span className="mt-0.5 text-[10px] font-bold text-ink-600">확인</span>
                            <RecordSign screen={KEY} docKey={KEY} docNo="3-6" docTitle="욕창발생 관리 및 처치 기록(확인)" scope={`${r.id}|head`} snapshot={`욕창발생 관리·처치 확인 · ${resident.name} · ${r.values.date}`} compact />
                          </div>
                        </td>
                        <td className="whitespace-nowrap border border-ink-200 px-1 py-1 text-center">
                          <button type="button" onClick={() => setForm({ ...r, values: { ...r.values } })} className="rounded-md px-1.5 py-1 text-[11.5px] font-bold text-ink-700 hover:bg-ink-100 hover:text-ink-800">
                            수정
                          </button>
                          <button type="button" onClick={() => remove(r)} className="rounded-md px-1.5 py-1 text-[11.5px] font-bold text-danger-600 hover:bg-danger-50">
                            삭제
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* 모바일 — 한 건을 카드로 */}
            <div className="divide-y divide-ink-100 md:hidden">
              {rows.map((r) => {
                const photos = photosOf(r.id)
                return (
                  <div key={`m-${r.id}`} className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="num text-[13.5px] font-bold text-ink-900">{r.values.date ? fmtKo(r.values.date) : '날짜 없음'}</span>
                      <Badge tone="warn">{r.values.site || '부위 미입력'}</Badge>
                      <span className="ml-auto flex gap-1">
                        <button type="button" onClick={() => setForm({ ...r, values: { ...r.values } })} className="rounded-md border border-ink-200 px-2 py-1 text-[11.5px] font-bold text-ink-800">
                          수정
                        </button>
                        <button type="button" onClick={() => remove(r)} className="rounded-md border border-danger-200 px-2 py-1 text-[11.5px] font-bold text-danger-600">
                          삭제
                        </button>
                      </span>
                    </div>
                    <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[12px] text-ink-700">
                      <span>크기 {r.values.size || '—'}</span>
                      <span>색깔 {r.values.color || '—'}</span>
                      <span className="col-span-2">깊이 {r.values.depth || '—'}</span>
                      <span>배액 {r.values.exudate || '—'}</span>
                      <span>냄새 {r.values.odor || '—'}</span>
                      <span className="col-span-2">처치 {careListOf(r.values.care).join(' · ') || '—'}{r.values.careEtc ? ` · 기타 ${r.values.careEtc}` : ''}</span>
                      <span className="col-span-2">사진 {photos.length ? `${photos.length}장` : '없음'}</span>
                      <span className="col-span-2">치유(마감)일 {r.values.healed || '치료 중'}</span>
                      {r.values.memo ? <span className="col-span-2 text-ink-800">비고 {r.values.memo}</span> : null}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-ink-50/60 px-2 py-1">
                      <span className="text-[11px] font-bold text-ink-700">작성자</span>
                      <RecordSign screen={KEY} docKey={KEY} docNo="3-6" docTitle="욕창발생 관리 및 처치 기록" scope={`${r.id}|staff`} snapshot={`욕창발생 관리·처치 · ${resident.name} · ${r.values.date}`} compact />
                      <span className="ml-2 text-[11px] font-bold text-ink-700">확인자</span>
                      <RecordSign screen={KEY} docKey={KEY} docNo="3-6" docTitle="욕창발생 관리 및 처치 기록(확인)" scope={`${r.id}|head`} snapshot={`욕창발생 관리·처치 확인 · ${resident.name} · ${r.values.date}`} compact />
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · 원본 T181의 깊이(①~④)·배액(①~③)·냄새(①~③)·처치(①~⑦+기타) 항목을 그대로 따릅니다. 처치는 여러 개를 함께 고를 수 있습니다.
          <br />· 사진은 IndexedDB에 보관되고, 출력물에는 사진 장수를 적습니다. 이 기록이 평가 서류 「욕창 예방 및 관리」 지표의 증빙입니다.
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
            <Field label="부위">
              <Inp value={form.values.site ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, site: v } })} placeholder="예) 천골부 / 미골 / 오른쪽 발꿈치" />
            </Field>
            <Field label="크기">
              <Inp value={form.values.size ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, size: v } })} placeholder="예) 2.5×1.8cm" />
            </Field>
            <Field label="색깔">
              <Inp value={form.values.color ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, color: v } })} placeholder="예) 적색 / 담홍색 / 검붉은색" />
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
            <Field label="치유(마감)일" className="sm:col-span-2">
              <div className="flex flex-wrap items-center gap-2">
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
                <span className="text-[11.5px] leading-relaxed text-ink-700">
                  비우면 <b>치료 중</b>으로 남고, 날짜가 있으면 37번 욕창 치유율 산출표에서 <b>치유</b>로 셈니다.
                </span>
              </div>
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
              저장한 뒤 표에서 <b>작성자 서명</b>과 <b>확인자(시설장) 서명</b>을 각각 날인합니다. 서명은 10-12 전자서명 관리에 기록됩니다.
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
