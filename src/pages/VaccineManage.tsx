import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Area, Badge, Banner, Btn, Card, CardHead, Icon, Inp, Modal } from '../components/ui'
import { MultiAttach, attachListOf } from '../components/MultiAttach'
import { cn } from '../lib/cn'
import { todayISO } from '../lib/date'
import { VAC_KEYS, VAC_NAME, VAC_SHORT, type VacKey } from '../lib/careStats'
import type { AnnualHealth } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 3-7-1 예방접종 관리 (2026-12-05 사용자 지시로 신설)
 *  · 3. 간호급여 기록 안에서 어르신별 독감(인플루엔자)·코로나19·기타 접종을
 *    가로 버튼(접종/미접종)으로 한 번에 찍고, 접종일·증빙(영수증 등)을 남긴다.
 *  · 저장하면 1-7 수급자 연간 현황(같은 annuals 저장소)과 36번 백신 접종률에
 *    바로 반영된다 — 한 곳에서 넣고 한 곳에서 읽는다.
 * ──────────────────────────────────────────────────────────── */

const blank = (): AnnualHealth => ({
  checkupDate: '',
  checkupPlace: '',
  checkupResult: '',
  fluDate: '',
  pneumoDate: '',
  covidDate: '',
  rightsDate: '',
  rightsMethod: '',
  memo: '',
  fluState: '',
  covidState: '',
  etcName: '',
  etcState: '',
  etcDate: '',
  vaccineNote: '',
})

const yearOf = () => todayISO().slice(0, 4)

export function VaccineManagePage() {
  const { state, update, setFlash } = useStore()
  const [year, setYear] = useState(yearOf)
  const admitted = useMemo(() => state.residents.filter((r) => r.status !== '퇴소'), [state.residents])

  const base = useMemo(() => {
    const out: Record<string, AnnualHealth> = {}
    admitted.forEach((r) => {
      out[r.id] = { ...blank(), ...(state.annuals?.[`${year}|${r.id}`] ?? {}) }
    })
    return out
  }, [admitted, state.annuals, year])

  const [draft, setDraft] = useState<Record<string, AnnualHealth> | null>(null)
  const cur = draft ?? base
  const dirty = !!draft && JSON.stringify(cur) !== JSON.stringify(base)

  /* 증빙 모달 — 어르신 1명 */
  const [proofRid, setProofRid] = useState<string | null>(null)

  const patch = (rid: string, p: Partial<AnnualHealth>) =>
    setDraft((d) => {
      const src = d ?? base
      return { ...src, [rid]: { ...(src[rid] ?? blank()), ...p } }
    })

  const pick = (rid: string, k: VacKey, state2: '접종' | '미접종') => {
    const r = cur[rid] ?? blank()
    if (k === 'flu') patch(rid, { fluState: state2, fluDate: state2 === '접종' ? r.fluDate || todayISO() : '' })
    if (k === 'covid') patch(rid, { covidState: state2, covidDate: state2 === '접종' ? r.covidDate || todayISO() : '' })
    if (k === 'etc') patch(rid, { etcState: state2, etcDate: state2 === '접종' ? r.etcDate || todayISO() : '' })
  }

  const save = () => {
    update((d) => {
      d.annuals = d.annuals ?? {}
      Object.entries(cur).forEach(([rid, v]) => {
        d.annuals[`${year}|${rid}`] = { ...(d.annuals[`${year}|${rid}`] ?? blank()), ...v }
      })
    })
    setDraft(null)
    setFlash(`${year}년 예방접종 기록을 저장했습니다 — 36번 백신 접종률에 바로 반영됩니다.`)
  }

  const done = (k: VacKey) => admitted.filter((r) => {
    const v = cur[r.id] ?? blank()
    const st = k === 'flu' ? v.fluState : k === 'covid' ? v.covidState : v.etcState
    const date = k === 'flu' ? v.fluDate : k === 'covid' ? v.covidDate : v.etcDate
    return st === '접종' || (!st && !!date)
  }).length
  const miss = (k: VacKey) => admitted.filter((r) => {
    const v = cur[r.id] ?? blank()
    return (k === 'flu' ? v.fluState : k === 'covid' ? v.covidState : v.etcState) === '미접종'
  }).length

  const proofKey = proofRid ? `vaccine|${year}|${proofRid}` : ''
  const proofFiles = proofRid ? attachListOf(state, proofKey) : []

  return (
    <>
      <PageHead
        no="3-7-1"
        title="예방접종 관리"
        desc="어르신별 독감(인플루엔자)·코로나19·기타 접종을 가로 버튼으로 한 번에 체크하고, 접종일과 증빙(영수증·접종확인서)을 함께 남깁니다. 저장하면 1-7 수급자 연간 현황과 36번 백신 접종률이 자동으로 갱신됩니다."
        actions={
          <>
            <Badge tone={dirty ? 'warn' : 'gray'}>{dirty ? '저장 안 됨' : '저장됨'}</Badge>
            <Btn variant="primary" onClick={save} disabled={!dirty} title="이 화면의 접종 기록을 저장합니다">
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-[12.5px] font-bold text-ink-700">
          연도
          <input
            type="number"
            value={year}
            min={2020}
            max={2035}
            onChange={(e) => {
              setYear(e.target.value || yearOf())
              setDraft(null)
            }}
            className="num w-[84px] rounded-lg border border-ink-200 px-2 py-1 text-[13px] font-bold text-ink-800"
          />
        </label>
        {VAC_KEYS.map((k) => (
          <span key={k} className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2 py-1 text-[12px]">
            <b className="text-ink-700">{VAC_SHORT[k]}</b>
            <span className="num font-bold text-brand-700">
              {done(k)}/{admitted.length}
            </span>
            {miss(k) ? <span className="num font-bold text-danger-600">미접종 {miss(k)}</span> : null}
          </span>
        ))}
        <span className="ml-auto text-[11.5px] text-ink-600">접종일·증빙은 칸 안에서 바로 적습니다</span>
      </div>

      <Card>
        <CardHead
          title={`${year}년 어르신 예방접종 현황`}
          sub="접종 / 미접종을 가로 버튼으로 찍고 접종일을 적습니다 — 36번 지표가 이 기록으로 접종률을 계산합니다."
          icon={<Icon.check />}
          right={<Badge tone="brand">{admitted.length}명</Badge>}
        />
        <div className="overflow-x-auto">
          <table data-vaccine-table className="w-full min-w-[900px] border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-ink-50 text-[11.5px] text-ink-700">
                <th className="w-[110px] border border-ink-200 px-2 py-1.5 text-left font-bold">수급자</th>
                {VAC_KEYS.map((k) => (
                  <th key={k} className="border border-ink-200 px-2 py-1.5 text-left font-bold">
                    {VAC_NAME[k]}
                    {k === 'etc' ? <span className="ml-1 font-normal text-ink-600">(이름 직접 입력)</span> : null}
                  </th>
                ))}
                <th className="w-[96px] border border-ink-200 px-2 py-1.5 text-left font-bold">증빙</th>
              </tr>
            </thead>
            <tbody>
              {admitted.map((r) => {
                const v = cur[r.id] ?? blank()
                return (
                  <tr key={r.id} className="hover:bg-ink-50/40">
                    <td className="border border-ink-200 px-2 py-1.5">
                      <div className="font-bold text-ink-900">{r.name}</div>
                      <div className="text-[11px] text-ink-600">
                        {r.grade} · {r.room}
                      </div>
                    </td>
                    {VAC_KEYS.map((k) => (
                      <td key={k} className="border border-ink-200 px-2 py-1.5">
                        <VacCell
                          value={k === 'flu' ? v.fluState : k === 'covid' ? v.covidState : v.etcState}
                          date={k === 'flu' ? v.fluDate : k === 'covid' ? v.covidDate : v.etcDate}
                          etcName={k === 'etc' ? v.etcName : undefined}
                          onPick={(s) => pick(r.id, k, s)}
                          onDate={(d) =>
                            patch(
                              r.id,
                              k === 'flu' ? { fluDate: d, fluState: d ? '접종' : v.fluState } : k === 'covid' ? { covidDate: d, covidState: d ? '접종' : v.covidState } : { etcDate: d, etcState: d ? '접종' : v.etcState },
                            )
                          }
                          onEtcName={k === 'etc' ? (n) => patch(r.id, { etcName: n }) : undefined}
                        />
                      </td>
                    ))}
                    <td className="border border-ink-200 px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => setProofRid(r.id)}
                        className={cn(
                          'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-bold ring-1',
                          attachListOf(state, `vaccine|${year}|${r.id}`).length
                            ? 'bg-brand-50 text-brand-700 ring-brand-200'
                            : 'bg-white text-ink-700 ring-ink-200',
                        )}
                        title="접종 영수증·접종확인서를 첨부합니다"
                      >
                        <Icon.doc className="h-3 w-3" /> {attachListOf(state, `vaccine|${year}|${r.id}`).length}건
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 bg-ink-50/50 px-3 py-2">
          <span className="text-[11.5px] text-ink-700">
            독감·코로나19는 접종일만 적어도 접종으로 셉니다. 미접종이면 [미접종]을 눌러 사유를 비고에 남기세요.
          </span>
          <span className="ml-auto text-[11.5px] font-bold text-amber-700">증빙(영수증)은 [증빙] 버튼에서 여러 장 첨부</span>
        </div>
      </Card>

      <div className="mt-3">
        <Banner tone="blue">
          36번 백신 접종률은 이 화면(어르신)과 <b>5-5 내 건강·근골격계 자가 문진</b>(직원)을 합쳐 자동으로 계산됩니다. 저장하지 않으면
          지표에 반영되지 않으니 오른쪽 위 <b>[저장]</b>을 눌러 주세요.
        </Banner>
      </div>

      <Modal
        open={!!proofRid}
        onClose={() => setProofRid(null)}
        title="접종 증빙"
        sub={proofRid ? `${state.residents.find((r) => r.id === proofRid)?.name ?? ''} · ${year}년` : ''}
        footer={<Btn onClick={() => setProofRid(null)}>닫기</Btn>}
      >
        {proofRid ? (
          <div className="grid gap-2">
            <MultiAttach
              storeKey={proofKey}
              files={proofFiles}
              editing
              title="접종 영수증 · 접종확인서 · 예방접종도우미 출력"
              hint="사진·PDF 800KB까지 — 계속 추가"
              emptyLabel="증빙 올리기"
              onChange={(next) =>
                update((d) => {
                  d.attachLists = d.attachLists ?? {}
                  d.attachLists[proofKey] = next
                })
              }
            />
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">접종 메모(미접종 사유 포함)</span>
              <Area
                value={cur[proofRid]?.vaccineNote ?? ''}
                onChange={(v) => patch(proofRid, { vaccineNote: v })}
                rows={2}
                placeholder="예: 10.16 보건소 접종, 영수증 첨부 / 미접종 — 보호자 요청으로 가정에서 접종 예정"
              />
            </label>
            <div className="rounded-lg bg-ink-50 px-2 py-1.5 text-[11.5px] text-ink-700">
              메모는 [저장]을 눌러야 반영됩니다.
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}

function VacCell({
  value,
  date,
  etcName,
  onPick,
  onDate,
  onEtcName,
}: {
  value?: string
  date?: string
  etcName?: string
  onPick: (s: '접종' | '미접종') => void
  onDate: (d: string) => void
  onEtcName?: (n: string) => void
}) {
  const on = value === '접종' || (!value && !!date)
  const no = value === '미접종'
  return (
    <div className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={() => onPick('접종')}
        aria-pressed={on}
        className={cn(
          'h-7 rounded-md border px-2 text-[11.5px] font-bold transition',
          on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-200',
        )}
      >
        {on ? '✓ 접종' : '접종'}
      </button>
      <button
        type="button"
        onClick={() => onPick('미접종')}
        aria-pressed={no}
        className={cn(
          'h-7 rounded-md border px-2 text-[11.5px] font-bold transition',
          no ? 'border-danger-400 bg-danger-50 text-danger-700' : 'border-ink-200 bg-white text-ink-700 hover:border-danger-200',
        )}
      >
        미접종
      </button>
      {on ? <Inp type="date" value={date ?? ''} onChange={onDate} className="w-[126px]" /> : null}
      {onEtcName && on ? (
        <Inp value={etcName ?? ''} onChange={onEtcName} placeholder="백신 이름(예: 폐렴구균)" className="w-[110px]" />
      ) : null}
    </div>
  )
}
