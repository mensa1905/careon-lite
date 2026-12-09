import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Field, Icon, Inp, Sel } from './ui'
import { PrintPage, PrintSection, PrintTable } from './PrintDocs'
import { cn } from '../lib/cn'
import type { MenuRecord } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 수급자 제재 기록 (1-1-3 각종 서약서 및 동의서 안)
 *  · MYBOX 「2026 개인편철」 원본 서식(014) 문구 그대로 — 사유 ①~⑦ · 방법 ①~⑧
 *  · 표 열: 일시 | 제재사유 | 제재방법 | 제재자 | 통지대상자 | 통지일시(제재일시) | 통지방법
 *  · 기록은 화면 키 m-2-4(좌측 메뉴에서 내린 2-2 신체제재 기록)의 저장본을 그대로 쓴다.
 * ──────────────────────────────────────────────────────────── */

export const RESTRAINT_REASONS = [
  '어르신 본인이나 타인의 신체적 손상을 예방하기 위해',
  '침대에서 낙상예방',
  '휠체어 사용에 대한 인지력 저하로 휠체어 이용 중 낙상 및 상해사고 예방',
  '심한 폭력이나 자기 상해의 우려가 있는 경우',
  '치료에 필요한 수액공급 및 처치, 드레싱을 유지하기 위해',
  '다른 통제수단이 비효율적이거나 적절하지 않을 경우',
  '어르신의 안정을 위해 필요하다고 판단될 경우',
]

export const RESTRAINT_METHODS = [
  '오른쪽 손목 억제',
  '왼쪽 손목 억제',
  '양쪽 손목 억제',
  '침대 안전지지대-가슴억제대(수면시)',
  '휠체어 안전지지대-가슴억제대형',
  '침대 안전바, 식탁',
  '휠체어 안전벨트, 식탁',
]

export const CIRCLE = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧']
const NOTIFY_WAYS = ['전화', '문자', '방문', '서면', '기타']
const REC_KEY = 'm-2-4'

const nowTime = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 예전 2-2 양식(date·from·to·observe·agree)으로 저장된 기록도 읽히게 맞춘다 */
export function normRecord(v: Record<string, string>) {
  const at = v.at || [v.date, v.from].filter(Boolean).join(' ')
  return {
    at,
    reason: v.reason ?? '',
    method: v.method ?? '',
    by: v.by || v.author || '',
    notifyTo: v.notifyTo ?? '',
    notifyAt: v.notifyAt ?? '',
    notifyWay: v.notifyWay ?? '',
  }
}

/** 표에 넣을 값 — 열 순서(일시·사유·방법·제재자·통지대상자·통지일시(제재일시)·통지방법) 그대로 */
function recRow(v: ReturnType<typeof normRecord>): string[] {
  return [v.at, v.reason, v.method, v.by, v.notifyTo, v.notifyAt, v.notifyWay]
}

/** 저장값 → 편집값 */
function toDraft(rec: MenuRecord) {
  const v = normRecord(rec.values)
  const codes = (s: string) => CIRCLE.filter((c) => (s ?? '').includes(c))
  const at = v.at
  return {
    id: rec.id,
    atDate: at.slice(0, 10) || today(),
    atTime: at.slice(11, 16) || nowTime(),
    reasonCodes: codes(v.reason),
    methodCodes: codes(v.method),
    etc: (v.method ?? '').match(/⑧\s*기타\(([^)]*)\)/)?.[1] ?? '',
    by: v.by ?? '',
    notifyTo: v.notifyTo ?? '',
    notifyAtDate: v.notifyAt.slice(0, 10),
    notifyAtTime: v.notifyAt.slice(11, 16),
    notifyWay: v.notifyWay ?? '전화',
  }
}
type Draft = ReturnType<typeof toDraft>

const compose = (codes: string[], etc = '') =>
  [
    ...CIRCLE.map((c, i) => (codes.includes(c) ? (i === 7 ? `⑧ 기타(${etc.trim()})` : c) : '')).filter(Boolean),
  ].join(', ')

/** 코드만 있는 사유·방법을 읽기 좋은 문구로 — 표의 title·인쇄에 쓴다 */
export function restraintText(value: string, kind: 'reason' | 'method') {
  const list = kind === 'reason' ? RESTRAINT_REASONS : RESTRAINT_METHODS
  const etc = value.match(/⑧\s*기타\(([^)]*)\)/)?.[1] ?? ''
  const parts = CIRCLE.slice(0, list.length)
    .map((c, i) => (value.includes(c) ? `${c} ${list[i]}` : ''))
    .filter(Boolean)
  if (kind === 'method' && value.includes('⑧')) parts.push(`⑧ 기타${etc ? `(${etc})` : ''}`)
  return parts.join(' / ')
}

export function RestraintRecord({ rid }: { rid: string }) {
  const { state, update, setFlash, printDoc } = useStore()
  const r = state.residents.find((x) => x.id === rid)
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const rows = useMemo(
    () =>
      (state.records?.[REC_KEY] ?? [])
        .filter((x) => x.rid === rid)
        .slice()
        .sort((a, b) => normRecord(b.values).at.localeCompare(normRecord(a.values).at)),
    [state.records, rid],
  )
  const [draft, setDraft] = useState<Draft | null>(null)
  const editing = draft ? rows.some((x) => x.id === draft.id) : false

  const openNew = () =>
    setDraft({
      id: `rs${Date.now()}`,
      atDate: today(),
      atTime: nowTime(),
      reasonCodes: [],
      methodCodes: [],
      etc: '',
      by: me?.name ?? '',
      notifyTo: r ? `${r.guardian.name}(${r.guardian.relation})` : '',
      notifyAtDate: today(),
      notifyAtTime: nowTime(),
      notifyWay: '전화',
    })

  const save = () => {
    if (!draft) return
    if (!draft.reasonCodes.length || !draft.methodCodes.length) {
      setFlash('신체제재 사유와 방법을 하나 이상 골라 주세요.')
      return
    }
    const rec: MenuRecord = {
      id: draft.id,
      rid,
      values: {
        at: `${draft.atDate} ${draft.atTime}`.trim(),
        reason: compose(draft.reasonCodes),
        method: compose(draft.methodCodes, draft.etc),
        by: draft.by || me?.name || '',
        notifyTo: draft.notifyTo,
        notifyAt: draft.notifyAtDate ? `${draft.notifyAtDate} ${draft.notifyAtTime}`.trim() : '',
        notifyWay: draft.notifyWay,
      },
    }
    update((s) => {
      s.records = s.records ?? {}
      const list = s.records[REC_KEY] ?? []
      const i = list.findIndex((x) => x.id === rec.id)
      if (i >= 0) list[i] = rec
      else list.unshift(rec)
      s.records[REC_KEY] = list
    })
    setDraft(null)
    setFlash(editing ? '수급자 제재 기록을 수정했습니다.' : '수급자 제재 기록을 등록했습니다.')
  }

  const remove = async (id: string) => {
    if (!await askConfirm('이 제재 기록을 삭제할까요?')) return
    update((s) => {
      s.records = s.records ?? {}
      s.records[REC_KEY] = (s.records[REC_KEY] ?? []).filter((x) => x.id !== id)
    })
    setFlash('삭제했습니다.')
  }

  const toggle = (key: 'reasonCodes' | 'methodCodes', c: string) =>
    setDraft((d) =>
      d ? { ...d, [key]: d[key].includes(c) ? d[key].filter((x) => x !== c) : [...d[key], c] } : d,
    )

  const print = () =>
    printDoc(
      <PrintPage title="수급자 제재 기록" sub={`1-1-3 각종 서약서 및 동의서 · ${r?.name ?? ''} (${r?.grade ?? ''})`} sign={false}>
        <PrintSection title="수급자">
          <PrintTable
            center
            head={['수급자 명', '성별', '생년월일', '등급']}
            widths={['40%', '15%', '25%', '20%']}
            rows={[[r?.name ?? '', r?.gender ?? '', r?.birth ?? '', r?.grade ?? '']]}
          />
        </PrintSection>
        <PrintSection title="신체제재 사유">
          <ol className="space-y-0.5 text-[10px] leading-relaxed">
            {RESTRAINT_REASONS.map((t, i) => (
              <li key={t}>
                {CIRCLE[i]} {t}
              </li>
            ))}
          </ol>
        </PrintSection>
        <PrintSection title="신체제재 방법">
          <ol className="space-y-0.5 text-[10px] leading-relaxed">
            {RESTRAINT_METHODS.map((t, i) => (
              <li key={t}>
                {CIRCLE[i]} {t}
              </li>
            ))}
            <li>⑧ 기타( &nbsp;&nbsp;&nbsp;&nbsp; )</li>
          </ol>
        </PrintSection>
        <PrintSection title="제재 기록">
          <PrintTable
            center
            head={['일시', '제재사유', '제재방법', '제재자', '통지대상자', '통지일시(제재일시)', '통지방법']}
            widths={['14%', '22%', '22%', '10%', '14%', '14%', '8%']}
            rows={rows.length ? rows.map((x) => recRow(normRecord(x.values))) : [['기록 없음', '', '', '', '', '', '']]}
          />
        </PrintSection>
        <p className="mt-2 text-[10px] leading-relaxed text-neutral-600">
          ※ 신체제재는 절박성·비대체성·일시성 요건에 해당할 때 최소한으로 실시하며, 실시 전·후 보호자에게 알리고 동의를 받습니다.
        </p>
      </PrintPage>,
    )

  return (
    <div data-restraint-log="" className="overflow-hidden rounded-xl border border-ink-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 bg-ink-50/60 px-3 py-2.5">
        <Icon.doc className={cn('h-4 w-4 shrink-0', rows.length ? 'text-brand-600' : 'text-ink-600')} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-bold text-ink-900">수급자 제재 기록</span>
          <span className="block text-[12px] text-ink-600">신체제재 사유·방법·통지 내역 · 표(대장)로 계속 쌓는 서식</span>
        </span>
        <Badge tone={rows.length ? 'brand' : 'gray'}>{rows.length}건</Badge>
        <Btn size="xs" variant="primary" onClick={openNew}>
          <Icon.plus className="h-3.5 w-3.5" /> 기록 추가
        </Btn>
        <Btn size="xs" onClick={print}>
          <Icon.print className="h-3.5 w-3.5" /> 인쇄
        </Btn>
      </div>

      <div className="space-y-3 px-3 py-3">
        {/* 수급자 — 선택한 어르신 자동 연동 */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-ink-200 bg-ink-50/40 px-3 py-2 text-[12.5px] sm:grid-cols-4">
          {[
            ['수급자 명', r?.name ?? '—'],
            ['성별', r?.gender ?? '—'],
            ['생년월일', r?.birth ?? '—'],
            ['등급', r?.grade ?? '—'],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-1.5">
              <span className="shrink-0 text-[11.5px] font-bold text-ink-600">{k}</span>
              <span className="truncate font-bold text-ink-800">{v}</span>
            </div>
          ))}
        </div>

        {/* 사유 ①~⑦ · 방법 ①~⑧ — 원본 서식의 선택 항목 */}
        <div className="grid gap-2 lg:grid-cols-2">
          <div className="rounded-lg border border-ink-200 px-2.5 py-2">
            <div className="mb-1 text-[11.5px] font-extrabold tracking-tight text-ink-700">신체제재 사유</div>
            <ul className="space-y-[2px] text-[12px] leading-[1.45] text-ink-700">
              {RESTRAINT_REASONS.map((t, i) => (
                <li key={t} className="flex gap-1">
                  <span className="shrink-0 font-bold text-ink-700">{CIRCLE[i]}</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-ink-200 px-2.5 py-2">
            <div className="mb-1 text-[11.5px] font-extrabold tracking-tight text-ink-700">신체제재 방법</div>
            <ul className="space-y-[2px] text-[12px] leading-[1.45] text-ink-700">
              {RESTRAINT_METHODS.map((t, i) => (
                <li key={t} className="flex gap-1">
                  <span className="shrink-0 font-bold text-ink-700">{CIRCLE[i]}</span>
                  <span>{t}</span>
                </li>
              ))}
              <li className="flex gap-1">
                <span className="shrink-0 font-bold text-ink-700">⑧</span>
                <span>기타( 직접 입력 )</span>
              </li>
            </ul>
          </div>
        </div>

        {/* 기록 표 */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-[12px]">
            <thead>
              <tr className="bg-ink-50 text-[11.5px] text-ink-800">
                {['일시', '제재사유', '제재방법', '제재자', '통지대상자', '통지일시(제재일시)', '통지방법', ''].map((h) => (
                  <th key={h} className="border border-ink-200 px-1.5 py-1 text-center font-bold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((x) => {
                  const v = normRecord(x.values)
                  return (
                  <tr key={x.id} className="align-middle">
                    <td className="num whitespace-nowrap border border-ink-200 px-1.5 py-1 text-center">{v.at || '—'}</td>
                    <td className="border border-ink-200 px-1.5 py-1 text-center" title={restraintText(v.reason, 'reason')}>
                      {v.reason || '—'}
                    </td>
                    <td className="border border-ink-200 px-1.5 py-1 text-center" title={restraintText(v.method, 'method')}>
                      {v.method || '—'}
                    </td>
                    <td className="whitespace-nowrap border border-ink-200 px-1.5 py-1 text-center">{state.staff.find((s) => s.id === v.by)?.name ?? (v.by || '—')}</td>
                    <td className="border border-ink-200 px-1.5 py-1 text-center">{v.notifyTo || '—'}</td>
                    <td className="num whitespace-nowrap border border-ink-200 px-1.5 py-1 text-center">{v.notifyAt || '—'}</td>
                    <td className="whitespace-nowrap border border-ink-200 px-1.5 py-1 text-center">{v.notifyWay || '—'}</td>
                    <td className="whitespace-nowrap border border-ink-200 px-1 py-1 text-center">
                      <button
                        onClick={() => setDraft(toDraft(x))}
                        className="rounded px-1 py-0.5 text-[11.5px] font-bold text-brand-700 hover:bg-brand-50"
                      >
                        수정
                      </button>
                      <button
                        onClick={() => remove(x.id)}
                        className="rounded px-1 py-0.5 text-[11.5px] font-bold text-danger-600 hover:bg-danger-50"
                      >
                        삭제
                      </button>
                    </td>
                  </tr>
                  )
                })
              ) : (
                <tr>
                  <td colSpan={8} className="border border-ink-200 px-2 py-4 text-center text-[12px] text-ink-600">
                    제재 기록이 없습니다. 실제 제재를 실시한 경우에만 [기록 추가]로 남깁니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 작성·수정 */}
        {draft ? (
          <div className="rounded-xl border border-brand-200 bg-brand-50/30 p-2.5">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[13px] font-extrabold text-brand-800">{editing ? '제재 기록 수정' : '제재 기록 추가'}</span>
              <span className="text-[11.5px] text-ink-600">사유·방법은 원본 서식의 번호를 눌러 고릅니다(여러 개 선택 가능).</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-4">
              <Field label="일시">
                <div className="flex gap-1">
                  <Inp type="date" value={draft.atDate} onChange={(v) => setDraft({ ...draft, atDate: v })} />
                  <Inp type="time" value={draft.atTime} onChange={(v) => setDraft({ ...draft, atTime: v })} className="w-[96px]" />
                </div>
              </Field>
              <Field label="제재자">
                <Sel
                  value={draft.by}
                  onChange={(v) => setDraft({ ...draft, by: v })}
                  options={[{ value: '', label: '선택' }, ...state.staff.map((s) => ({ value: s.name, label: s.name }))]}
                />
              </Field>
              <Field label="통지대상자">
                <Inp value={draft.notifyTo} onChange={(v) => setDraft({ ...draft, notifyTo: v })} placeholder="보호자 이름(관계)" />
              </Field>
              <Field label="통지방법">
                <Sel
                  value={draft.notifyWay}
                  onChange={(v) => setDraft({ ...draft, notifyWay: v })}
                  options={NOTIFY_WAYS.map((w) => ({ value: w, label: w }))}
                />
              </Field>
            </div>

            <div className="mt-2 grid gap-2">
              <Field label="신체제재 사유">
                <div className="flex flex-wrap gap-1">
                  {RESTRAINT_REASONS.map((t, i) => {
                    const c = CIRCLE[i]
                    const on = draft.reasonCodes.includes(c)
                    return (
                      <button
                        key={c}
                        onClick={() => toggle('reasonCodes', c)}
                        title={t}
                        className={cn(
                          'flex items-center gap-1 rounded-lg border px-1.5 py-[3px] text-[11.5px] font-bold transition',
                          on ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                        )}
                      >
                        <span className="num">{c}</span>
                        <span className="max-w-[190px] truncate">{t}</span>
                      </button>
                    )
                  })}
                </div>
              </Field>
              <Field label="신체제재 방법">
                <div className="flex flex-wrap items-center gap-1">
                  {RESTRAINT_METHODS.map((t, i) => {
                    const c = CIRCLE[i]
                    const on = draft.methodCodes.includes(c)
                    return (
                      <button
                        key={c}
                        onClick={() => toggle('methodCodes', c)}
                        title={t}
                        className={cn(
                          'flex items-center gap-1 rounded-lg border px-1.5 py-[3px] text-[11.5px] font-bold transition',
                          on ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                        )}
                      >
                        <span className="num">{c}</span>
                        <span className="max-w-[190px] truncate">{t}</span>
                      </button>
                    )
                  })}
                  <button
                    onClick={() => toggle('methodCodes', '⑧')}
                    className={cn(
                      'flex items-center gap-1 rounded-lg border px-1.5 py-[3px] text-[11.5px] font-bold transition',
                      draft.methodCodes.includes('⑧') ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                    )}
                  >
                    ⑧ 기타
                  </button>
                  {draft.methodCodes.includes('⑧') ? (
                    <Inp value={draft.etc} onChange={(v) => setDraft({ ...draft, etc: v })} placeholder="기타 방법" className="w-[150px]" />
                  ) : null}
                </div>
              </Field>
              <Field label="통지일시(제재일시)">
                <div className="flex gap-1">
                  <Inp type="date" value={draft.notifyAtDate} onChange={(v) => setDraft({ ...draft, notifyAtDate: v })} />
                  <Inp type="time" value={draft.notifyAtTime} onChange={(v) => setDraft({ ...draft, notifyAtTime: v })} className="w-[96px]" />
                </div>
              </Field>
            </div>

            <div className="mt-2 flex items-center gap-1.5">
              <Btn size="sm" variant="primary" onClick={save}>
                <Icon.save className="h-3.5 w-3.5" /> 저장
              </Btn>
              <Btn size="sm" onClick={() => setDraft(null)}>
                취소
              </Btn>
              <span className="ml-auto text-[11.5px] text-ink-600">
                저장된 내용은 이 수급자의 개인 편철 1-1-3과 인쇄에 바로 반영됩니다.
              </span>
            </div>
          </div>
        ) : null}

        <p className="text-[11.5px] leading-relaxed text-ink-600">
          ※ 신체제재는 절박성·비대체성·일시성 요건에 해당할 때 최소한으로 실시하고, 실시 전·후 보호자에게 알립니다. 표의 사유·방법 번호는 위 선택 항목과 같습니다.
        </p>
      </div>
    </div>
  )
}

/** 개인 편철 일괄 출력 — 1-1-3 장에 제재 기록 표를 붙인다 */
export function RestraintPrintSection({ rid }: { rid: string }) {
  const { state } = useStore()
  const r = state.residents.find((x) => x.id === rid)
  const rows = (state.records?.[REC_KEY] ?? []).filter((x) => x.rid === rid)
  if (!rows.length) return null
  return (
    <PrintSection title="수급자 제재 기록">
      <div className="mb-1 text-[10px]">
        {r?.name ?? ''} · {r?.gender ?? ''} · {r?.birth ?? ''} · {r?.grade ?? ''}
      </div>
      <PrintTable
        center
        head={['일시', '제재사유', '제재방법', '제재자', '통지대상자', '통지일시(제재일시)', '통지방법']}
        widths={['14%', '22%', '22%', '10%', '14%', '14%', '8%']}
        rows={rows.map((x) => recRow(normRecord(x.values)))}
      />
    </PrintSection>
  )
}
