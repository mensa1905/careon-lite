import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, CardHead, Field, Icon, Inp, Modal, Sel } from '../components/ui'
import { docAction } from '../lib/permissions'
import { PrintPage } from '../components/PrintDocs'
import { TierDocsForScreen } from '../components/TierDocs'
import { fmtKo, todayISO } from '../lib/date'
import type { MenuRecord } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'
import { PeriodBar, PeriodJump, PeriodNav } from '../components/PeriodBar'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 3-3 의료서비스제공기록 — 2026 간호기록지 「▣ [평가지표-34] 간호 및 의료서비스 - 진료기록」
 *  · 날짜 / 진료구분(촉탁·가정간호·외래·입원·퇴원) / 병원명 / 진료사유 4칸 그대로
 *  · 행 추가·수정·A4 인쇄(원본처럼 12행 빈칸 포함)
 *  · 2026-12-10 사용자 지시 — 이 기록은 서명이 필요 없어 서명란을 없앴다(입력만 남긴다).
 *  · 예전 3-5 (key: nurse-visit) 기록도 그대로 읽어 온다.
 * ──────────────────────────────────────────────────────────── */

const KINDS = ['촉탁', '가정간호', '외래', '입원', '퇴원']
const NEW_KEY = 'nurse-clinic'
const OLD_KEY = 'nurse-visit'

export function NurseClinicPage() {
  const { state, rid, update, setFlash, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const rows = useMemo(() => {
    const merged = [...(state.records?.[OLD_KEY] ?? []), ...(state.records?.[NEW_KEY] ?? [])]
    const seen = new Set<string>()
    return merged
      .filter((x) => x.rid === rid)
      .filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
      .slice()
      .sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))
  }, [state.records, rid])
  const acc = docAction(state, NEW_KEY, rows.length > 0, rows[0]?.values.author)
  const [form, setForm] = useState<MenuRecord | null>(null)
  /* 2026-12-10 사용자 지시 — 지난 달 진료기록도 골라 볼 수 있게 월 이동 줄을 둔다 */
  const [ym, setYm] = useState(() => todayISO().slice(0, 7))
  const [allMonths, setAllMonths] = useState(false)
  const monthLabel = `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`
  const shown = allMonths ? rows : rows.filter((r) => (r.values.date ?? '').slice(0, 7) === ym)
  const shiftMonth = (n: number) => {
    const y = Number(ym.slice(0, 4))
    const m = Number(ym.slice(5, 7)) + n
    const d = new Date(y, m - 1, 1)
    setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }

  const blank = (): MenuRecord => ({
    id: `clinic-${rid}-${Date.now()}`,
    rid,
    values: { date: todayISO(), kind: '촉탁', hospital: '', reason: '', author: state.session?.userId ?? '' },
  })

  const save = () => {
    if (!form) return
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records[NEW_KEY] ?? []
      const i = list.findIndex((x) => x.id === form.id)
      if (i >= 0) list[i] = form
      else list.unshift(form)
      d.records[NEW_KEY] = list
    })
    setForm(null)
    setFlash('의료서비스 제공기록을 저장했습니다.')
  }
  const remove = async (id: string) => {
    if (!acc.canDelete) {
      setFlash('삭제 권한이 없습니다. 5-4 권한 설정에서 대표가 조정합니다.')
      return
    }
    if (!await askConfirm('이 진료 기록을 지울까요?')) return
    update((d) => {
      d.records = d.records ?? {}
      d.records[NEW_KEY] = (d.records[NEW_KEY] ?? []).filter((x) => x.id !== id)
      d.records[OLD_KEY] = (d.records[OLD_KEY] ?? []).filter((x) => x.id !== id)
    })
    setFlash('진료 기록을 지웠습니다.')
  }

  const print = () => {
    const blankRows = Math.max(12, shown.length)
    printDoc(
      <PrintPage title="[평가지표-34] 간호 및 의료서비스 - 진료기록" sub={`${resident.name} · ${resident.grade} · ${resident.room}`} seal={['org']}>
        <table className="w-full table-fixed border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="w-[22%] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">날  짜</th>
              <th className="w-[20%] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">진 료 구 분</th>
              <th className="w-[24%] border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">병  원  명</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-left font-bold">진 료 사 유</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: blankRows }, (_, i) => {
              const r = shown[i]
              return (
                <tr key={`pr-${i}`}>
                  <td className="num h-[18px] border border-neutral-500 px-1 py-[2px]">{r?.values.date ?? '/'}</td>
                  <td className="border border-neutral-500 px-1 py-[2px]">{r?.values.kind ?? ''}</td>
                  <td className="border border-neutral-500 px-1 py-[2px]">{r?.values.hospital ?? ''}</td>
                  <td className="border border-neutral-500 px-1 py-[2px]">{r?.values.reason ?? ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="mt-1 text-[7.5px] text-neutral-500">■ 아름다운요양원 간호기록지(2026) 진료기록 양식 준용(가상 데이터)</div>
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="3-3"
        title="의료서비스제공기록"
        sign={false}
        desc="2026 간호기록지 「[평가지표-34] 간호 및 의료서비스 - 진료기록」 그대로입니다 — 날짜 · 진료구분(촉탁·가정간호·외래·입원·퇴원) · 병원명 · 진료사유를 한 줄씩 남깁니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 진료기록지
            </Btn>
            <Btn variant="primary" disabled={rows.length ? !acc.canEdit : !acc.canWrite} onClick={() => setForm(blank())}>
              <Icon.plus className="h-4 w-4" /> 진료 추가
            </Btn>
          </>
        }
      />

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 바로 아래 같은 자리(2026-12-10) */}
      <PeriodBar
        label={allMonths ? '전체' : '월간'}
        right={<Badge tone={shown.length ? 'blue' : 'gray'}>{allMonths ? `전체 ${shown.length}건` : `이 달 ${shown.length}건`}</Badge>}
      >
        {allMonths ? (
          <span className="text-[12.5px] font-semibold text-ink-700">모든 달의 진료기록을 날짜 순으로 봅니다</span>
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
            jump={{ mode: 'month', value: ym, onPick: setYm }}
          />
        )}
        {allMonths ? (
          <PeriodJump
            mode="month"
            value={ym}
            onPick={(v) => {
              setYm(v)
              setAllMonths(false)
            }}
          />
        ) : null}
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
      </PeriodBar>

      <TierDocsForScreen screen={NEW_KEY} />
      <Card>
        <CardHead
          title="진료기록"
          sub="▣ [평가지표-34] 간호 및 의료서비스 — 촉탁의 진료, 가정간호, 외래·입원·퇴원을 날짜와 사유로 남깁니다."
          icon={<Icon.check />}
          right={<Badge tone="gray">{shown.length}건</Badge>}
        />
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] table-fixed border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-ink-50 text-ink-700">
                <th className="w-[104px] border border-ink-200 px-2 py-1.5 text-left font-bold">날짜</th>
                <th className="w-[100px] border border-ink-200 px-2 py-1.5 text-left font-bold">진료구분</th>
                <th className="w-[150px] border border-ink-200 px-2 py-1.5 text-left font-bold">병원명</th>
                <th className="border border-ink-200 px-2 py-1.5 text-left font-bold">진료사유</th>
                <th className="w-[64px] border border-ink-200 px-1 py-1.5 text-center font-bold">관리</th>
              </tr>
            </thead>
            <tbody>
              {shown.length ? (
                shown.map((r) => (
                  <tr key={`vr-${r.id}`} className="hover:bg-ink-50/50">
                    <td className="num border border-ink-200 px-2 py-1.5 text-ink-800">{r.values.date ? fmtKo(r.values.date) : ''}</td>
                    <td className="border border-ink-200 px-2 py-1.5">
                      <Badge tone={r.values.kind === '입원' ? 'warn' : r.values.kind === '퇴원' ? 'brand' : 'blue'}>{r.values.kind || '-'}</Badge>
                    </td>
                    <td className="border border-ink-200 px-2 py-1.5 text-ink-700">{r.values.hospital || '-'}</td>
                    <td className="border border-ink-200 px-2 py-1.5 text-ink-700">{r.values.reason || '-'}</td>
                    <td className="border border-ink-200 px-1 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => setForm({ ...r })}
                        className="rounded-md px-1.5 py-1 text-[11.5px] font-bold text-ink-700 hover:bg-ink-100 hover:text-ink-800"
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(r.id)}
                        className="rounded-md px-1.5 py-1 text-[11.5px] font-bold text-danger-600 hover:bg-danger-50"
                      >
                        삭제
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="border border-ink-200 px-2 py-8 text-center text-[13px] text-ink-600">
                    등록된 진료 기록이 없습니다. [진료 추가]로 첫 기록을 남기세요.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {/* 모바일 — 한 건을 카드로 펼쳐 날짜·병원·사유를 한눈에 */}
        <div className="divide-y divide-ink-100 md:hidden">
          {shown.length ? (
            shown.map((r) => (
              <div key={`mc-${r.id}`} className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="num text-[13.5px] font-bold text-ink-900">{r.values.date ? fmtKo(r.values.date) : '날짜 없음'}</span>
                  <Badge tone={r.values.kind === '입원' ? 'warn' : r.values.kind === '퇴원' ? 'brand' : 'blue'}>{r.values.kind || '-'}</Badge>
                  <span className="ml-auto flex gap-1">
                    <button
                      type="button"
                      onClick={() => setForm({ ...r })}
                      className="rounded-md border border-ink-200 px-2 py-1 text-[11.5px] font-bold text-ink-800"
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(r.id)}
                      className="rounded-md border border-danger-200 px-2 py-1 text-[11.5px] font-bold text-danger-600"
                    >
                      삭제
                    </button>
                  </span>
                </div>
                <div className="mt-1 text-[12.5px] text-ink-700">
                  <span className="font-semibold text-ink-700">병원</span> {r.values.hospital || '—'}
                </div>
                <div className="mt-0.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-800">
                  <span className="font-semibold text-ink-700">사유</span> {r.values.reason || '—'}
                </div>
              </div>
            ))
          ) : (
            <div className="px-3 py-8 text-center text-[13px] text-ink-600">등록된 진료 기록이 없습니다. [진료 추가]로 첫 기록을 남기세요.</div>
          )}
        </div>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · 진료구분은 원본 표기 그대로 촉탁 · 가정간호 · 외래 · 입원 · 퇴원 다섯 가지입니다. 진료 날짜·구분·병원명·사유만 적습니다(서명 없음).
        </div>
      </Card>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form && rows.some((r) => r.id === form.id) ? '진료 기록 수정' : '진료 기록 추가'}
        sub="2026 간호기록지 「진료기록」 4칸과 같습니다."
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              <Icon.save className="h-3.5 w-3.5" /> 저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="날짜">
              <Inp type="date" value={form.values.date ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, date: v } })} />
            </Field>
            <Field label="진료구분">
              <Sel
                value={form.values.kind ?? '촉탁'}
                onChange={(v) => setForm({ ...form, values: { ...form.values, kind: v } })}
                options={KINDS.map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="병원명">
              <Inp value={form.values.hospital ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, hospital: v } })} placeholder="예) 김포 바로들내과의원" />
            </Field>
            <Field label="진료사유" className="sm:col-span-2">
              <Inp
                value={form.values.reason ?? ''}
                onChange={(v) => setForm({ ...form, values: { ...form.values, reason: v } })}
                placeholder="예) 오금 통증 악화 — 진찰 및 주사 처방, 다음 진료 2주 후"
              />
            </Field>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
