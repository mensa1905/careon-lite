import { useMemo } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Inp, Pick, Stat } from '../components/ui'
import { DocToolbar, useDocMode } from '../components/DocMode'
import { access } from '../lib/permissions'
import { won, roomTypeLabel } from '../data/fees'
import { ensureFeeTable, roomRateOf } from '../data/rateTable'
import type { LivingRoom } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 7-3 건물 및 생활실 설정 — 생활실·침실 구성·정원
 *
 *  · 방마다 인실 구분(1인실·2인실·다인실…)을 골라 두면
 *    1-1 수급자 기본정보에서 그 방을 배정할 때 7-2 상급침실료가 자동으로 붙는다.
 *      예) 201호를 '1인실'로 등록 → 1-1에서 201호 배정 → ⑤ 상급침실료 1일 5,000원
 *  · 이름은 1-1 생활실 칸과 같은 이름이어야 연결된다('201호', '201호 1인실' 모두 가능).
 * ──────────────────────────────────────────────────────────── */

export function RoomsPage() {
  const { state, update, setFlash, go } = useStore()
  const table = useMemo(() => ensureFeeTable(state.feeTable), [state.feeTable])
  const base = useMemo(() => state.rooms ?? [], [state.rooms])
  const canEdit = access(state, 'm-9-2').canWrite
  const doc = useDocMode<LivingRoom[]>(base, (v) => update((d) => { d.rooms = v }), 'rooms')
  const rooms = doc.editing ? doc.draft : doc.doc

  /* 방마다 지금 사는 어르신 — 1-1 생활실 이름으로 맞춘다 */
  const occupants = useMemo(() => {
    const map = new Map<string, string[]>()
    state.residents
      .filter((r) => r.status !== '퇴소' && r.room?.trim())
      .forEach((r) => {
        const key = r.room.trim()
        map.set(key, [...(map.get(key) ?? []), r.name])
      })
    return map
  }, [state.residents])

  const patch = (i: number, p: Partial<LivingRoom>) =>
    doc.setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...p } : r)))

  const totals = useMemo(() => {
    const beds = rooms.reduce((a, r) => a + (Number(r.beds) || 0), 0)
    const living = rooms.filter((r) => r.use !== '미사용').length
    const empty = rooms.filter((r) => r.use !== '미사용' && !(occupants.get(r.name)?.length ?? 0)).length
    const roomTypes = table.roomTypes.map((t) => ({ name: t.name, count: rooms.filter((r) => r.type === t.name).length }))
    return { beds, living, empty, roomTypes }
  }, [rooms, occupants, table.roomTypes])

  return (
    <>
      <PageHead
        no="7-3"
        title="건물 및 생활실 설정"
        desc="생활실(호실)과 인실 구분·정원을 등록합니다. 여기서 정한 인실 구분이 7-2 상급침실료와 연결되어, 1-1에서 방을 배정하면 그 방의 상급침실료가 자동으로 계산됩니다."
        actions={
          <Btn onClick={() => go('m-9-3')} title="인실 유형별 상급침실료 설정으로 이동">
            <Icon.doc className="h-4 w-4" /> 7-2 수가설정
          </Btn>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="생활실" value={totals.living} unit="실" tone="blue" />
        <Stat label="정원 합계" value={totals.beds} unit="명" />
        <Stat label="빈 방" value={totals.empty} unit="실" tone={totals.empty ? 'brand' : 'gray'} />
        <Stat label="입소 중" value={state.residents.filter((r) => r.status !== '퇴소').length} unit="명" />
      </div>

      <DocToolbar
        editing={doc.editing}
        hasData
        onEdit={doc.begin}
        onSave={() => {
          doc.commit()
          setFlash('생활실 설정을 저장했습니다. 1-1 생활실·6번 본인부담금의 상급침실료가 이 구성으로 계산됩니다.')
        }}
        onCancel={doc.cancel}
        editable={canEdit}
        lockReason="생활실 설정은 대표·시설장만 수정할 수 있습니다."
        meta={<span>등록 <b className="num text-ink-800">{rooms.length}</b>실</span>}
      />

      <Card>
        <CardHead
          title="생활실 목록"
          sub="인실 구분은 7-2 상급침실료의 유형 이름과 같아야 연결됩니다"
          icon={<Icon.home />}
          right={
            doc.editing ? (
              <Btn
                size="sm"
                onClick={() =>
                  doc.setDraft((d) => [
                    ...d,
                    { id: `rm${Date.now()}`, name: '', type: table.roomTypes[0]?.name ?? '다인실', beds: 1, use: '사용', memo: '' },
                  ])
                }
              >
                <Icon.check className="h-3 w-3" /> 생활실 추가
              </Btn>
            ) : (
              <Badge tone="gray">{rooms.length}실</Badge>
            )
          }
        />
        <div className="p-3">
          {rooms.length ? (
            <div className="overflow-x-auto">
              <table className="grid-table min-w-[760px]">
                <thead>
                  <tr>
                    <th className="w-[170px]">생활실</th>
                    <th className="w-[170px]">인실 구분</th>
                    <th className="w-[80px] text-right">정원</th>
                    <th className="w-[110px]">사용 여부</th>
                    <th className="w-[190px]">입소 중</th>
                    <th className="w-[130px] text-right">상급침실료 (1일 / 월)</th>
                    <th>비고</th>
                    {doc.editing ? <th className="w-[56px]" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {rooms.map((r, i) => {
                    const people = occupants.get(r.name.trim()) ?? []
                    const daily = roomRateOf(table, r.type)
                    return (
                      <tr key={r.id}>
                        <td>
                          {doc.editing ? (
                            <Inp value={doc.draft[i].name} onChange={(v) => patch(i, { name: v })} placeholder="예) 201호" ariaLabel="생활실 이름" />
                          ) : (
                            <b className="text-[13px] text-ink-900">{r.name || '—'}</b>
                          )}
                        </td>
                        <td>
                          {doc.editing ? (
                            <div className="flex flex-wrap gap-1">
                              {table.roomTypes.map((t) => {
                                const on = doc.draft[i].type === t.name
                                return (
                                  <button
                                    key={t.name}
                                    type="button"
                                    onClick={() => patch(i, { type: t.name })}
                                    aria-label={`${r.name} ${roomTypeLabel(t.name)}`}
                                    className={cn(
                                      'rounded-lg border px-2 py-[3px] text-[12px] font-semibold transition',
                                      on ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                                    )}
                                  >
                                    {roomTypeLabel(t.name)}
                                  </button>
                                )
                              })}
                            </div>
                          ) : (
                            <Badge tone={daily ? 'blue' : 'gray'}>{roomTypeLabel(r.type)}</Badge>
                          )}
                        </td>
                        <td className="text-right">
                          {doc.editing ? (
                            <Inp
                              value={String(doc.draft[i].beds)}
                              onChange={(v) => patch(i, { beds: Math.max(1, Number(v.replace(/[^\d]/g, '')) || 1) })}
                              inputMode="numeric"
                              ariaLabel={`${r.name} 정원`}
                              className="w-[56px] text-center"
                            />
                          ) : (
                            <span className="num text-[13px] text-ink-800">{r.beds}명</span>
                          )}
                        </td>
                        <td>
                          {doc.editing ? (
                            <Pick
                              value={doc.draft[i].use}
                              onPick={(v) => patch(i, { use: v })}
                              size="xs"
                              ariaLabel={`${r.name} 사용 여부`}
                              options={[
                                { value: '사용', label: '사용' },
                                { value: '미사용', label: '미사용' },
                              ]}
                            />
                          ) : (
                            <span className={cn('text-[12.5px] font-semibold', r.use === '미사용' ? 'text-ink-500' : 'text-ink-800')}>{r.use}</span>
                          )}
                        </td>
                        <td className="text-[12.5px] text-ink-700">
                          {people.length ? people.join(' · ') : <span className="text-ink-500">비어 있음</span>}
                          {people.length > r.beds ? <span className="ml-1 text-[11px] font-bold text-danger-600">정원 초과</span> : null}
                        </td>
                        <td className="text-right text-[12.5px]">
                          <span className={cn('num font-semibold', daily ? 'text-ink-900' : 'text-ink-500')}>{won(daily)}</span>
                          <span className="num ml-1 text-[11.5px] text-ink-600">/ {won(daily * (Number(table.daysPerMonth) || 30))}</span>
                        </td>
                        <td className="text-[11.5px] text-ink-600">
                          {doc.editing ? (
                            <Inp value={doc.draft[i].memo ?? ''} onChange={(v) => patch(i, { memo: v })} ariaLabel="비고" placeholder="예) 창문 쪽 · 화장실 붙박이" />
                          ) : (
                            r.memo || ''
                          )}
                        </td>
                        {doc.editing ? (
                          <td>
                            <Btn size="xs" onClick={() => doc.setDraft((d) => d.filter((_, j) => j !== i))} title="이 생활실 삭제">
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
            <div className="rounded-xl border border-dashed border-ink-300 px-4 py-8 text-center">
              <div className="text-[13.5px] font-semibold text-ink-800">등록된 생활실이 없습니다</div>
              <div className="mt-1 text-[12.5px] text-ink-600">
                [수정]을 누르고 [생활실 추가]로 방을 등록해 주세요. 등록한 방은 1-1 수급자 기본정보에서 골라 배정합니다.
              </div>
              {doc.editing ? (
                <Btn
                  size="sm"
                  variant="primary"
                  className="mt-2"
                  onClick={() =>
                    doc.setDraft(() => [
                      { id: 'rm1', name: '1호실', type: '1인실', beds: 1, use: '사용', memo: '' },
                      { id: 'rm2', name: '2호실', type: '2인실', beds: 2, use: '사용', memo: '' },
                      { id: 'rm3', name: '3호실', type: '다인실', beds: 3, use: '사용', memo: '' },
                    ])
                  }
                >
                  <Icon.check className="h-3.5 w-3.5" /> 예시 3실 만들기
                </Btn>
              ) : null}
            </div>
          )}
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHead title="인실 유형별 현황" sub="7-2 상급침실료와 연결된 유형" icon={<Icon.grid />} />
          <div className="divide-y divide-ink-100">
            {totals.roomTypes.map((t) => (
              <div key={t.name} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <span className="text-[13px] font-semibold text-ink-800">{roomTypeLabel(t.name)}</span>
                <span className="flex items-center gap-2">
                  <span className="text-[12.5px] text-ink-600">{t.count}실</span>
                  <b className="num text-[13px] text-ink-900">{won(roomRateOf(table, t.name))} /일</b>
                </span>
              </div>
            ))}
          </div>
          <div className="border-t border-ink-100 px-4 py-2.5 text-[11.5px] leading-relaxed text-ink-600">
            유형별 1일 차액은 7-2 요양급여 수가설정에서 고칩니다. 여기서 정한 구성은 1-1 생활실 배정과 6번 청구의 ⑤ 상급침실료에 그대로 쓰입니다.
          </div>
        </Card>

        <Banner tone="blue">
          <b>1-1 생활실과 이름을 맞추세요.</b> 예를 들어 이 화면에 <b>201호(1인실)</b>를 등록하면, 1-1 수급자 기본정보의 생활실 칸에
          <b>201호</b>가 선택지로 뜨고, 그 방을 고른 어르신의 청구에는 ⑤ 상급침실료 1일 5,000원이 자동으로 들어갑니다.
          수급자가 지금 쓰는 방 이름이 목록에 없으면 여기에 먼저 등록해 주세요.
        </Banner>
      </div>
    </>
  )
}
