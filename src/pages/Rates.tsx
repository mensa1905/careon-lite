import { useMemo } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Pick, Stat } from '../components/ui'
import { DocToolbar, Ro, useDocMode } from '../components/DocMode'
import { access } from '../lib/permissions'
import { nowStamp } from '../lib/date'
import { won, FEE_PRESETS, FACILITY_KIND_LABEL, feePresetOf, roomTypeLabel } from '../data/fees'
import { DEFAULT_FEE_TABLE, ensureFeeTable, mealDayOf, roomRateOf, tableBasis, tableExtras } from '../data/rateTable'
import type { ExtraFeeItem, FeeTable } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 7-2 요양급여 수가설정 — 기관 표준 수가표
 *
 *  · 여기서 정한 기본 수가(등급별 1일) · 식대 · 상급침실료(인실 유형별 1일) · 기타 비용이
 *    1-1 수급자 기본정보의 생활실(호실)과 만나 6번 본인부담금 청구의 비급여로 자동 산정된다.
 *      예) 1-1에서 201호 1인실로 배정 → ⑤ 상급침실료 = 1인실 1일 5,000원 × 급여일수
 *  · 어르신마다 다른 단가가 필요하면 1-1-1 입소 계약서에서 그 한 사람만 '개별 단가'로 바꾼다.
 *  · 값은 [수정] → 고치기 → [저장] 흐름이다. 저장하면 1-1·6번이 바로 새 값으로 계산한다.
 * ──────────────────────────────────────────────────────────── */

const GRADES = ['1등급', '2등급', '3등급', '4등급', '5등급', '인지지원등급']

const num = (v: string) => Number(String(v).replace(/[^\d]/g, '')) || 0

/** 금액 입력 — 숫자만 받고 오른쪽에 원 단위를 붙인다 */
function Money({
  value,
  onChange,
  ariaLabel,
  className,
}: {
  value: number
  onChange: (n: number) => void
  ariaLabel: string
  className?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <Inp
        value={String(value)}
        onChange={(v) => onChange(num(v))}
        inputMode="numeric"
        ariaLabel={ariaLabel}
        className="w-[104px] text-right"
      />
      <span className="text-[12.5px] font-semibold text-ink-600">원</span>
    </span>
  )
}

export function RatesPage() {
  const { state, update, setFlash, go } = useStore()
  const base = useMemo(() => ensureFeeTable(state.feeTable), [state.feeTable])
  const doc = useDocMode<FeeTable>(base, (v) => update((d) => { d.feeTable = { ...v, updatedAt: nowStamp() } }), 'feeTable')
  const t = doc.editing ? doc.draft : doc.doc
  const days = Math.max(1, Number(t.daysPerMonth) || 30)
  const mealDay = mealDayOf(t)
  const rooms = state.rooms ?? []
  const canEdit = access(state, 'm-9-3').canWrite

  const patchGrades = (grade: string, n: number) => doc.patch({ grades: { ...doc.draft.grades, [grade]: n } })
  const patchRoomType = (i: number, p: Partial<FeeTable['roomTypes'][number]>) =>
    doc.setDraft((d) => ({ ...d, roomTypes: d.roomTypes.map((r, j) => (j === i ? { ...r, ...p } : r)) }))
  const patchExtra = (i: number, p: Partial<ExtraFeeItem>) =>
    doc.setDraft((d) => ({ ...d, extras: d.extras.map((e, j) => (j === i ? { ...e, ...p } : e)) }))

  /* 이 표를 쓰는 어르신 — 1-1-1 계약서에서 '개별 단가'로 바꾼 사람만 빠진다 */
  const tableUsers = state.residents.filter((r) => r.status !== '퇴소' && state.contracts?.[r.id]?.feeMode !== 'custom')
  const customUsers = state.residents.filter((r) => r.status !== '퇴소' && state.contracts?.[r.id]?.feeMode === 'custom')
  const sample = tableExtras(t, { roomName: '1인실', roomType: '1인실', days })
  const preset = feePresetOf(t.year, t.kind)
  /* 연도별로 묶어 둔다 — 2027년(의결값)을 먼저 보여 준다 */
  const presetYears = [2027, 2026]

  return (
    <>
      <PageHead
        no="7-2"
        title="요양급여 수가설정"
        desc="기관 표준 수가표입니다. 기본 수가(등급별 1일)·식대·상급침실료(인실 유형별 1일)·기타 비용을 여기서 정하면, 1-1 수급자의 생활실(호실)을 통해 6번 본인부담금 청구의 비급여가 자동으로 산정됩니다."
        actions={
          <Btn onClick={() => go('m-9-2')} title="생활실·침실 구성·정원 설정으로 이동">
            <Icon.home className="h-4 w-4" /> 7-3 생활실 설정
          </Btn>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="3~5등급 1일 수가" value={won(t.grades['3등급'] ?? 0)} tone="blue" />
        <Stat label="식대 1일(3식)" value={won(mealDay)} />
        <Stat label="상급침실 1인실" value={`${(roomRateOf(t, '1인실') || 0).toLocaleString('ko-KR')}원`} unit="/일" />
        <Stat label="표준 수가 적용" value={`${tableUsers.length}명`} unit={customUsers.length ? `· 개별 ${customUsers.length}명` : ''} tone="brand" />
      </div>

      <DocToolbar
        editing={doc.editing}
        hasData
        onEdit={doc.begin}
        onSave={() => {
          doc.commit()
          setFlash('수가를 저장했습니다. 1-1 생활실·6번 본인부담금 청구가 새 수가로 다시 계산됩니다.')
        }}
        onCancel={doc.cancel}
        editable={canEdit}
        lockReason="수가 설정은 대표·시설장만 수정할 수 있습니다."
        meta={
          <>
            <span>기준 <b className="text-ink-800">{preset.year}년 {FACILITY_KIND_LABEL[preset.kind]}</b>{preset.confirmed ? '' : ' (고시 개정 전 의결값)'}</span>
            <span>적용일 <b className="num text-ink-800">{base.from}</b></span>
            {base.updatedAt ? <span>최근 저장 <b className="num text-ink-700">{base.updatedAt}</b></span> : null}
            {doc.dirty ? <span className="font-semibold text-warn-700">저장하지 않은 변경</span> : null}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="space-y-4">
          {/* ── ① 기본 수가 ─────────────────────────────── */}
          <Card>
            <CardHead
              title="① 급여 기본 수가"
              sub="등급별 1일 급여수가 — 6-1 간편계산기와 6번 청구의 ① 본인부담금(1일 수가 × 급여일수 × 본인부담률)이 됩니다"
              icon={<Icon.doc />}
              right={
                <span className="flex items-center gap-1.5">
                  <Badge tone={preset.confirmed ? 'gray' : 'warn'}>
                    {preset.year}년 {FACILITY_KIND_LABEL[preset.kind]}
                  </Badge>
                  <Badge tone="gray">{days}일 기준</Badge>
                </span>
              }
            />
            <div className="p-3">
              {doc.editing ? (
                <div className="mb-2 space-y-1.5 rounded-lg bg-ink-50 px-2.5 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[12.5px] font-semibold text-ink-600">공단 수가 불러오기</span>
                    {presetYears.map((y) => (
                      <span key={y} className="flex flex-wrap items-center gap-1">
                        <span className="text-[11.5px] font-bold text-ink-500">{y}년</span>
                        {FEE_PRESETS.filter((p) => p.year === y).map((p) => (
                          <Btn
                            key={p.key}
                            size="sm"
                            onClick={() => {
                              doc.patch({ grades: { ...doc.draft.grades, ...p.grades }, year: p.year, kind: p.kind, from: p.from })
                              setFlash(`${p.year}년 ${p.label} 수가(${p.caption})를 불러왔습니다. [저장]을 누르면 6-1·6번에 바로 반영됩니다.`)
                            }}
                            title={p.caption}
                          >
                            {p.short}
                            {p.confirmed ? '' : ' (의결)'}
                          </Btn>
                        ))}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11.5px] leading-relaxed text-ink-600">{preset.caption} · {preset.source}</span>
                    <span className="ml-auto flex items-center gap-1.5">
                      <span className="text-[12.5px] font-semibold text-ink-600">월 급여일수</span>
                      <Inp
                        value={String(doc.draft.daysPerMonth)}
                        onChange={(v) => doc.patch({ daysPerMonth: Math.max(1, Math.min(31, num(v))) })}
                        inputMode="numeric"
                        ariaLabel="월 급여일수"
                        className="w-[64px] text-center"
                      />
                      <span className="text-[12.5px] font-semibold text-ink-600">일</span>
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="overflow-x-auto">
                <table className="grid-table min-w-[560px]">
                  <thead>
                    <tr>
                      <th className="w-[130px]">등급</th>
                      <th className="w-[160px] text-right">1일 수가</th>
                      <th className="w-[150px] text-right">월 환산({days}일)</th>
                      <th className="text-right">본인부담 20% (월)</th>
                      <th className="w-[210px]">비고</th>
                    </tr>
                  </thead>
                  <tbody>
                    {GRADES.map((g) => {
                      const daily = Number(t.grades[g]) || 0
                      return (
                        <tr key={g}>
                          <td className="font-semibold text-ink-900">{g}</td>
                          <td className="text-right">
                            {doc.editing ? (
                              <Money value={doc.draft.grades[g] ?? 0} onChange={(n) => patchGrades(g, n)} ariaLabel={`${g} 1일 수가`} />
                            ) : (
                              <b className="num text-[13px] text-ink-900">{won(daily)}</b>
                            )}
                          </td>
                          <td className="num text-right text-[13px] text-ink-700">{won(daily * days)}</td>
                          <td className="num text-right text-[13px] text-ink-700">{won(Math.round((daily * days * 20) / 100))}</td>
                          <td className="text-[11.5px] text-ink-600">
                            {g === '인지지원등급' ? '공동생활가정 고시에 없는 등급 — 실무 확인' : ''}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
                지금 표는 <b className="text-ink-800">{tableBasis(t)}</b>입니다. {preset.year}년 {FACILITY_KIND_LABEL[preset.kind]} 수가는 1등급{' '}
                <b className="num text-ink-800">{won(preset.grades['1등급'])}</b> · 2등급 <b className="num text-ink-800">{won(preset.grades['2등급'])}</b> · 3~5등급{' '}
                <b className="num text-ink-800">{won(preset.grades['3등급'])}</b>입니다. ({preset.confirmed ? '고시 확정' : '고시 개정 전 · 2026.10.30 장기요양위원회 의결값'})
                <br />
                2027년 공동생활가정은 2026년(1등급 74,590 · 2등급 69,210 · 3~5등급 63,800원)보다 약 3.6% 오른 금액이고,
                2027년 금액을 담은 개정 고시는 2026-12-12 확인 시점에 아직 나오지 않았습니다(현행 고시 제2026-189호).
                2026년 12월까지 청구는 [2026년] 수가를, 2027년 1월부터는 [2027년] 수가를 쓰면 됩니다. 본인부담률은 어르신마다 1-1 기본정보에서 정합니다(감경 0·6·8·12%).
              </p>
            </div>
          </Card>

          {/* ── ② 식대 ───────────────────────────────── */}
          <Card>
            <CardHead title="② 식대" sub="조·중·석 단가의 합이 ④ 식사재료비, 간식이 ⑦ 간식비가 됩니다" icon={<Icon.grid />} />
            <div className="p-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ['breakfast', '조식'],
                    ['lunch', '중식'],
                    ['dinner', '석식'],
                    ['snack', '간식'],
                  ] as const
                ).map(([k, label]) => (
                  <div key={k} className="rounded-xl border border-ink-200 bg-white px-3 py-2.5">
                    <div className="text-[12.5px] font-semibold text-ink-600">{label} (1일)</div>
                    {doc.editing ? (
                      <Money
                        value={doc.draft.meal[k]}
                        onChange={(n) => doc.patch({ meal: { ...doc.draft.meal, [k]: n } })}
                        ariaLabel={`${label} 1일 단가`}
                        className="mt-1"
                      />
                    ) : (
                      <b className="num mt-1 block text-[16px] font-extrabold text-ink-900">{won(t.meal[k])}</b>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-2.5 grid gap-2 rounded-xl bg-ink-50 px-3 py-2.5 sm:grid-cols-3">
                <div className="text-[13px] text-ink-700">
                  식사재료비 ④ <b className="num text-ink-900">{won(mealDay)}</b> /일
                  <span className="ml-1 text-[11.5px] text-ink-600">(조+중+석)</span>
                </div>
                <div className="text-[13px] text-ink-700">
                  간식비 ⑦ <b className="num text-ink-900">{won(t.meal.snack)}</b> /일
                </div>
                <div className="text-[13px] text-ink-700">
                  월 합계 <b className="num text-ink-900">{won((mealDay + (Number(t.meal.snack) || 0)) * days)}</b>
                  <span className="ml-1 text-[11.5px] text-ink-600">({days}일)</span>
                </div>
              </div>
            </div>
          </Card>

          {/* ── ③ 상급침실료 ───────────────────────────── */}
          <Card>
            <CardHead
              title="③ 상급침실료"
              sub="인실 유형별 1일 차액 — 7-3 생활실의 인실 구분과 이름이 같으면 그 방을 쓰는 어르신에게 자동 적용됩니다"
              icon={<Icon.home />}
              right={
                doc.editing ? (
                  <Btn
                    size="sm"
                    onClick={() =>
                      doc.setDraft((d) => ({ ...d, roomTypes: [...d.roomTypes, { name: '새 유형', daily: 0 }] }))
                    }
                  >
                    <Icon.check className="h-3 w-3" /> 유형 추가
                  </Btn>
                ) : (
                  <Badge tone="gray">{t.roomTypes.length}종</Badge>
                )
              }
            />
            <div className="p-3">
              <div className="overflow-x-auto">
                <table className="grid-table min-w-[620px]">
                  <thead>
                    <tr>
                      <th className="w-[150px]">인실 유형</th>
                      <th className="w-[160px] text-right">1일 차액</th>
                      <th className="w-[150px] text-right">월 환산({days}일)</th>
                      <th className="text-right">이 유형 생활실</th>
                      <th className="w-[170px]">비고</th>
                      {doc.editing ? <th className="w-[56px]" /> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {t.roomTypes.map((r, i) => {
                      const inUse = rooms.filter((x) => x.type === r.name)
                      return (
                        <tr key={`${r.name}-${i}`}>
                          <td>
                            {doc.editing ? (
                              <Inp value={doc.draft.roomTypes[i].name} onChange={(v) => patchRoomType(i, { name: v })} ariaLabel="인실 유형 이름" className="w-[116px]" />
                            ) : (
                              <b className="text-[13px] text-ink-900">{roomTypeLabel(r.name)}</b>
                            )}
                          </td>
                          <td className="text-right">
                            {doc.editing ? (
                              <Money value={doc.draft.roomTypes[i].daily} onChange={(n) => patchRoomType(i, { daily: n })} ariaLabel={`${r.name} 1일 차액`} />
                            ) : (
                              <b className={cn('num text-[13px]', r.daily ? 'text-ink-900' : 'text-ink-500')}>{won(r.daily)}</b>
                            )}
                          </td>
                          <td className="num text-right text-[13px] text-ink-700">{won(r.daily * days)}</td>
                          <td className="text-right text-[12.5px] text-ink-700">
                            {inUse.length ? `${inUse.length}실` : <span className="text-ink-500">없음</span>}
                          </td>
                          <td className="text-[11.5px] text-ink-600">
                            {doc.editing ? (
                              <Inp value={doc.draft.roomTypes[i].note ?? ''} onChange={(v) => patchRoomType(i, { note: v })} ariaLabel="비고" />
                            ) : (
                              r.note || ''
                            )}
                          </td>
                          {doc.editing ? (
                            <td>
                              <Btn
                                size="xs"
                                onClick={() => doc.setDraft((d) => ({ ...d, roomTypes: d.roomTypes.filter((_, j) => j !== i) }))}
                                title="이 유형 삭제"
                              >
                                삭제
                              </Btn>
                            </td>
                          ) : null}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
                다인실(3·4인실)은 0원이 일반적입니다. 아름다운요양원 비급여 신고액은 1인실 5,000원 · 2인실 4,000원(1일)입니다.
                생활실의 인실 구분은 <b>7-3 건물 및 생활실 설정</b>에서 방마다 고릅니다.
              </p>
            </div>
          </Card>

          {/* ── ④ 기타 비용 ────────────────────────────── */}
          <Card>
            <CardHead
              title="④ 기타 비용(비급여)"
              sub="이·미용비(⑥)와 위생용품·기저귀 등(⑦) — 켜 둔 항목만 청구에 들어갑니다"
              icon={<Icon.alert />}
              right={
                doc.editing ? (
                  <Btn
                    size="sm"
                    onClick={() =>
                      doc.setDraft((d) => ({
                        ...d,
                        extras: [...d.extras, { id: `x${Date.now()}`, name: '새 항목', group: 'etc', amount: 0, unit: '월', on: true, note: '' }],
                      }))
                    }
                  >
                    <Icon.check className="h-3 w-3" /> 항목 추가
                  </Btn>
                ) : (
                  <Badge tone="gray">{t.extras.filter((e) => e.on).length}건 부과</Badge>
                )
              }
            />
            <div className="p-3">
              {t.extras.length ? (
                <div className="overflow-x-auto">
                  <table className="grid-table min-w-[720px]">
                    <thead>
                      <tr>
                        <th className="w-[190px]">항목명</th>
                        <th className="w-[110px]">명세서</th>
                        <th className="w-[150px] text-right">단가</th>
                        <th className="w-[110px]">기준</th>
                        <th className="w-[80px]">부과</th>
                        <th className="w-[150px] text-right">월 합계({days}일)</th>
                        <th className="w-[150px]">비고</th>
                        {doc.editing ? <th className="w-[56px]" /> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {t.extras.map((e, i) => {
                        const monthly = e.unit === '일' ? e.amount * days : e.amount
                        return (
                          <tr key={e.id}>
                            <td>
                              {doc.editing ? (
                                <Inp value={doc.draft.extras[i].name} onChange={(v) => patchExtra(i, { name: v })} ariaLabel="항목명" />
                              ) : (
                                <b className="text-[13px] text-ink-900">{e.name}</b>
                              )}
                            </td>
                            <td>
                              {doc.editing ? (
                                <Pick
                                  value={doc.draft.extras[i].group}
                                  onPick={(v) => patchExtra(i, { group: v as ExtraFeeItem['group'] })}
                                  size="xs"
                                  ariaLabel={`${e.name} 명세서 항목`}
                                  options={[
                                    { value: 'beauty', label: '⑥ 이·미용' },
                                    { value: 'etc', label: '⑦ 기타' },
                                  ]}
                                />
                              ) : (
                                <Badge tone={e.group === 'beauty' ? 'blue' : 'gray'}>{e.group === 'beauty' ? '⑥' : '⑦'}</Badge>
                              )}
                            </td>
                            <td className="text-right">
                              {doc.editing ? (
                                <Money value={doc.draft.extras[i].amount} onChange={(n) => patchExtra(i, { amount: n })} ariaLabel={`${e.name} 단가`} />
                              ) : (
                                <span className="num text-[13px] text-ink-800">{won(e.amount)}</span>
                              )}
                            </td>
                            <td>
                              {doc.editing ? (
                                <Pick
                                  value={doc.draft.extras[i].unit}
                                  onPick={(v) => patchExtra(i, { unit: v as ExtraFeeItem['unit'] })}
                                  size="xs"
                                  ariaLabel={`${e.name} 단가 기준`}
                                  options={[
                                    { value: '월', label: '월' },
                                    { value: '일', label: '1일' },
                                  ]}
                                />
                              ) : (
                                <span className="text-[12.5px] text-ink-700">{e.unit === '일' ? '1일' : '월'}</span>
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() => doc.editing && patchExtra(i, { on: !e.on })}
                                disabled={!doc.editing}
                                className={cn(
                                  'rounded-lg border px-2 py-1 text-[12px] font-bold',
                                  e.on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600',
                                )}
                              >
                                {e.on ? '부과' : '미부과'}
                              </button>
                            </td>
                            <td className="num text-right text-[13px] text-ink-800">{e.on ? won(monthly) : '—'}</td>
                            <td className="text-[11.5px] text-ink-600">
                              {doc.editing ? (
                                <Inp value={doc.draft.extras[i].note ?? ''} onChange={(v) => patchExtra(i, { note: v })} ariaLabel="비고" />
                              ) : (
                                e.note || ''
                              )}
                            </td>
                            {doc.editing ? (
                              <td>
                                <Btn size="xs" onClick={() => doc.setDraft((d) => ({ ...d, extras: d.extras.filter((_, j) => j !== i) }))} title="이 항목 삭제">
                                  삭제
                                </Btn>
                              </td>
                            ) : null}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-ink-300 px-4 py-6 text-center text-[13px] text-ink-600">
                  등록된 기타 비용이 없습니다 — [수정]을 누르고 [항목 추가]로 이·미용비·위생용품을 넣어 주세요.
                </div>
              )}
              <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
                이·미용비는 실제 이용한 달에만 실비로 부과하는 기관이 많습니다. 금액 0원 · [부과] 상태로 두면 청구서에 0원으로
                표시되고, 그 달만 금액을 고쳐 청구할 수 있습니다.
              </p>
            </div>
          </Card>
        </div>

        {/* ── 오른쪽: 적용 미리보기 ───────────────────── */}
        <div className="space-y-4">
          <Card>
            <CardHead title="적용 미리보기" sub="1인실 · 본인부담 20% 기준" icon={<Icon.grid />} />
            <div className="space-y-2 p-4 text-[13px] leading-relaxed text-ink-800">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-ink-600">급여 ③ (3등급)</span>
                <b className="num">{won((Number(t.grades['3등급']) || 0) * days)}</b>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-ink-600">① 본인부담 20%</span>
                <b className="num">{won(Math.round(((Number(t.grades['3등급']) || 0) * days * 20) / 100))}</b>
              </div>
              <div className="border-t border-dashed border-ink-200 pt-1.5" />
              {sample.lines.map((l) => (
                <div key={`${l.no}-${l.key}`} className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-ink-700">
                    <span className="mr-1 text-[11.5px] text-ink-500">{l.no}</span>
                    {l.label}
                  </span>
                  <b className={cn('num shrink-0', l.amount ? 'text-ink-800' : 'text-ink-500')}>{won(l.amount)}</b>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-2 border-t border-ink-200 pt-1.5">
                <span className="font-semibold text-ink-700">⑧ 비급여 계</span>
                <b className="num">{won(sample.total)}</b>
              </div>
              <div className="rounded-xl bg-brand-50 px-3 py-2.5">
                <div className="text-[12px] font-semibold text-brand-800">⑩ 본인부담총액 (①+⑧)</div>
                <div className="num mt-0.5 text-[19px] font-extrabold text-brand-700">
                  {won(Math.round(((Number(t.grades['3등급']) || 0) * days * 20) / 100) + sample.total)}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="어디에 쓰이나" sub="7-2 → 1-1 → 6번 연동" icon={<Icon.chevron />} />
            <div className="space-y-2 p-4 text-[12.5px] leading-relaxed text-ink-700">
              <div className="rounded-lg bg-ink-50 px-3 py-2">
                <b>7-2 수가설정</b>
                <div className="text-ink-600">기본 수가 · 식대 · 상급침실료(인실 유형) · 기타 비용</div>
              </div>
              <div className="text-center text-ink-400">↓</div>
              <div className="rounded-lg bg-ink-50 px-3 py-2">
                <b>1-1 수급자 기본정보</b>
                <div className="text-ink-600">생활실(호실) 배정 → 인실 유형이 정해지고 상급침실료가 자동 표시</div>
              </div>
              <div className="text-center text-ink-400">↓</div>
              <div className="rounded-lg bg-ink-50 px-3 py-2">
                <b>6 본인부담금 청구</b>
                <div className="text-ink-600">급여 본인부담 + 비급여(식대·상급침실료·기타) 자동 산정</div>
              </div>
              <Btn size="sm" className="w-full" onClick={() => go('m-7-1')}>
                <Icon.chevron className="h-3.5 w-3.5" /> 6번 본인부담금 청구관리 열기
              </Btn>
              <Btn size="sm" className="w-full" onClick={() => go('m-9-2')}>
                <Icon.chevron className="h-3.5 w-3.5" /> 7-3 생활실 설정 열기
              </Btn>
            </div>
          </Card>

          {customUsers.length ? (
            <Banner tone="warn">
              <b>개별 단가 {customUsers.length}명</b> — {customUsers.map((r) => r.name).join(' · ')} 님은 1-1-1 입소 계약서에서
              개별 단가를 씁니다. 이 표를 고쳐도 그분들 청구액은 바뀌지 않습니다.
            </Banner>
          ) : (
            <Banner tone="blue">
              모든 어르신이 이 표준 수가를 따릅니다. 값을 바꾸면 6번 청구액이 바로 다시 계산됩니다.
            </Banner>
          )}

          <Card>
            <CardHead title="적용일" icon={<Icon.check />} />
            <div className="p-4">
              <Field label="적용일">
                {doc.editing ? (
                  <Inp type="date" value={doc.draft.from} onChange={(v) => doc.patch({ from: v })} ariaLabel="적용일" />
                ) : (
                  <Ro value={t.from} />
                )}
              </Field>
              <div className="mt-2 text-[11.5px] leading-relaxed text-ink-600">
                이미 발행한 청구서(원장)는 그 달 금액이 그대로 남고, 아직 발행하지 않은 달부터 새 수가로 계산됩니다.
              </div>
            </div>
          </Card>
        </div>
      </div>

      {doc.editing ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-warn-300 bg-warn-50/60 px-3.5 py-2.5">
          <span className="text-[12.5px] font-semibold text-manual-900">
            기본값으로 되돌리려면 [취소]를 누르고 다시 [수정]하세요. (공단 고시값은 위 버튼으로 다시 불러올 수 있습니다)
          </span>
          <Btn size="sm" onClick={() => doc.patch({ ...DEFAULT_FEE_TABLE, grades: { ...DEFAULT_FEE_TABLE.grades }, meal: { ...DEFAULT_FEE_TABLE.meal } })}>
            기본값 넣기
          </Btn>
        </div>
      ) : null}
    </>
  )
}
