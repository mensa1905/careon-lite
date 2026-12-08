import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, MultiChips, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { polish } from '../lib/ai'
import { access, rolesTextOf} from '../lib/permissions'
import { addDays, todayISO } from '../lib/date'
import type { AdmissionEvent } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 1-3 입·퇴소 및 계약종료 관리
 *  · 입소 / 퇴소 / 계약갱신 / 계약종료를 한 대장에서 처리
 *  · 퇴소 처리 시 수급자 현황이 「퇴소」로 바뀌고 홈 입소 인원에서 빠진다
 *  · 정산·물품 반환·보호자 통보·제공문서 인계까지 확인해 확인서로 출력
 * ──────────────────────────────────────────────────────────── */

const KINDS: AdmissionEvent['kind'][] = ['입소', '퇴소', '계약갱신', '계약종료']
const REASONS = ['자택 복귀', '요양병원 입원', '타 시설 이전', '사망', '계약기간 만료', '본인·보호자 요청', '기타']
const SETTLE_STATES = ['완납', '일부 납부', '미납', '환불 완료', '정산 없음']
const RETURN_ITEMS = ['입소 계약서 원본', '개인정보 동의서', '개인 물품', '사물함 열쇠', '복약 정보', '보조기구', '기관 비품', '현금·귀중품']

const blank = (rid: string, author: string, grade: string, room: string): AdmissionEvent => ({
  id: `ad${Date.now()}`,
  rid,
  kind: '입소',
  date: todayISO(),
  from: todayISO(),
  to: addDays(todayISO(), 365),
  grade,
  room,
  reason: '',
  settle: '0',
  settleState: '정산 없음',
  returned: [],
  noticeDate: '',
  handover: '',
  note: '',
  author,
})

export function AdmissionPage() {
  const { state, rid, setRid, update, setFlash } = useStore()
  const author = state.session?.userId ?? '직7'
  const all = state.admissions ?? []
  const [kind, setKind] = useState('전체')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [q, setQ] = useState('')
  const [form, setForm] = useState<AdmissionEvent | null>(null)
  const [editing, setEditing] = useState(false)
  const [ai, setAi] = useState(false)
  const [preview, setPreview] = useState<PreviewDoc[] | null>(null)
  const [detail, setDetail] = useState<AdmissionEvent | null>(null)

  const nameOf = (id?: string) => state.residents.find((r) => r.id === id)?.name ?? id ?? '—'
  const nameOfStaff = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? id ?? '—'
  const residentOf = (id?: string) => state.residents.find((r) => r.id === id)
  const admitted = state.residents.filter((r) => r.status !== '퇴소')

  const years = useMemo(() => {
    const ys = new Set<string>([String(new Date().getFullYear())])
    all.forEach((e) => e.date && ys.add(e.date.slice(0, 4)))
    return [...ys].sort().reverse()
  }, [all])

  const list = useMemo(
    () =>
      all
        .filter((e) => (kind === '전체' ? true : e.kind === kind))
        .filter((e) => (year === '전체' ? true : e.date.startsWith(year)))
        .filter((e) => (q.trim() ? `${nameOf(e.rid)} ${e.reason} ${e.note}`.includes(q.trim()) : true))
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, kind, year, q],
  )

  const month = todayISO().slice(0, 7)
  const thisMonth = all.filter((e) => e.date.startsWith(month))
  const expiring = admitted
    .map((r) => ({ r, c: state.contracts?.[r.id] }))
    .filter(({ c }) => !!c?.to && c.to >= todayISO() && c.to <= addDays(todayISO(), 90))
    .sort((a, b) => (a.c?.to ?? '').localeCompare(b.c?.to ?? ''))

  const save = () => {
    if (!form) return
    if (!form.rid) {
      setFlash('대상 수급자를 선택해 주세요.')
      return
    }
    update((d) => {
      d.admissions = d.admissions ?? []
      const i = d.admissions.findIndex((e) => e.id === form.id)
      if (i >= 0) d.admissions[i] = form
      else d.admissions.unshift(form)
      d.residents = d.residents.map((r) => {
        if (r.id !== form.rid) return r
        if (form.kind === '입소') return { ...r, status: '입소중', admitDate: form.date, room: form.room || r.room, grade: form.grade || r.grade }
        if (form.kind === '퇴소') return { ...r, status: '퇴소' }
        return r
      })
    })
    setForm(null)
    setFlash(
      form.kind === '퇴소'
        ? `${nameOf(form.rid)} 퇴소 처리했습니다. 홈 입소 인원과 1-1 수급자 현황에 반영됩니다.`
        : `${form.kind} 처리를 저장했습니다.`,
    )
  }

  const printLedger = () => {
    const rows = all
      .filter((e) => e.date.startsWith(month))
      .sort((a, b) => a.date.localeCompare(b.date))
    setPreview([
      {
        name: `${month.replace('-', '.')} 입·퇴소 대장`,
        hint: '이번 달 입소·퇴소·계약 변동을 처리일 순으로 정리합니다.',
        node: (
          <PrintPage title="입·퇴소 및 계약 변동 대장" sub={`${month.replace('-', '년 ')}월 · ${state.orgInfo.name}`} seal={['org']}>
            <PrintTable
              head={['연번', '처리일', '수급자', '구분', '계약기간', '등급/생활실', '사유', '정산', '확인']}
              rows={
                rows.length
                  ? rows.map((e, i) => [
                      i + 1,
                      e.date,
                      nameOf(e.rid),
                      e.kind,
                      `${e.from} ~ ${e.to}`,
                      `${e.grade} / ${e.room}`,
                      e.reason || '-',
                      `${e.settleState}${Number(e.settle) ? ` (${Number(e.settle).toLocaleString('ko-KR')}원)` : ''}`,
                      e.author,
                    ])
                  : [['', '', '기록 없음', '', '', '', '', '', '']]
              }
            />
            <div className="mt-2 text-[10px] leading-relaxed">
              퇴소 시 본인부담금 정산, 개인물품·제공문서 반환, 보호자 통보를 확인하고 퇴소 확인서를 보관합니다. 계약기간 만료 30일 전에 재계약 여부를 확인합니다.
            </div>
          </PrintPage>
        ),
      },
    ])
  }

  const eventDoc = (e: AdmissionEvent): PreviewDoc => {
    const r = residentOf(e.rid)
    const title =
      e.kind === '입소' ? '입소 확인서' : e.kind === '퇴소' ? '퇴소(계약종료) 확인서' : e.kind === '계약갱신' ? '계약갱신 확인서' : '계약종료 예정 확인서'
    return {
      name: title,
      hint: `${nameOf(e.rid)} · ${e.date} 처리 기록으로 만든 확인서입니다.`,
      node: (
        <PrintPage title={title} sub={`${nameOf(e.rid)} · ${e.date}`} seal={['org', 'rep']}>
          <PrintTable
            head={['항목', '내용']}
            widths={['28%', '72%']}
            rows={[
              ['수급자', `${nameOf(e.rid)} (${e.grade} · ${e.room})`],
              ['인정번호', r?.certNo ?? '-'],
              ['처리 구분', e.kind],
              ['처리일', e.date],
              ['계약(급여제공) 기간', `${e.from} ~ ${e.to}`],
              ['퇴소 사유', e.reason || '-'],
              ['본인부담금 정산', `${e.settleState}${Number(e.settle) ? ` · ${Number(e.settle).toLocaleString('ko-KR')}원` : ''}`],
              ['반환·회수 확인', e.returned.length ? e.returned.join(', ') : '해당 없음'],
              ['보호자 통보일', e.noticeDate || '-'],
              ['제공문서·물품 인계', e.handover || '-'],
              ['특이사항', e.note || '-'],
              ['처리자', nameOfStaff(e.author)],
            ]}
          />
          <div className="mt-3 text-[10.5px] leading-relaxed">
            위와 같이 장기요양급여 이용계약의 {e.kind === '입소' ? '체결' : e.kind === '퇴소' ? '종료' : '변경'}을 확인합니다.
            {e.kind === '퇴소' ? ' 퇴소 후에는 개인정보 보유기간에 따라 기록을 보관하고, 보호자에게 정산 내역을 안내합니다.' : ''}
          </div>
          <div className="mt-6 flex justify-end gap-10 pr-6 text-[11px]">
            <div className="text-center">
              <div className="mb-6">수급자(보호자) 확인</div>
              <div className="border-t border-neutral-500 px-6">서명</div>
            </div>
            <div className="text-center">
              <div className="mb-6">기관장</div>
              <div className="border-t border-neutral-500 px-6">{state.orgInfo.name}장</div>
            </div>
          </div>
        </PrintPage>
      ),
    }
  }

  const openDetail = (e: AdmissionEvent) => setDetail(e)
  const canEdit = (e: AdmissionEvent) => access(state, 'admit', e.author).canEdit

  return (
    <>
      <PageHead
        no="1-3"
        title="입·퇴소 및 계약종료 관리"
        desc="입소·퇴소·계약갱신·계약종료를 처리하고 정산·물품 반환·보호자 통보까지 남깁니다. 퇴소 처리하면 홈 일일현황판의 입소 인원과 1-1 수급자 현황에 바로 반영됩니다."
        actions={
          <>
            <Btn onClick={printLedger}>
              <Icon.doc className="h-4 w-4" /> 대장 미리보기
            </Btn>
            <Btn
              variant="primary"
              onClick={() => {
                const r = residentOf(rid) ?? state.residents[0]
                setEditing(false)
                setForm(blank(r?.id ?? rid, author, r?.grade ?? '', r?.room ?? ''))
              }}
            >
              <Icon.plus className="h-4 w-4" /> 입·퇴소 처리
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="현재 입소" value={admitted.length} unit="명" tone="brand" />
        <Stat label="이번 달 입소" value={thisMonth.filter((e) => e.kind === '입소').length} unit="건" />
        <Stat label="이번 달 퇴소" value={thisMonth.filter((e) => e.kind === '퇴소').length} unit="건" tone={thisMonth.some((e) => e.kind === '퇴소') ? 'warn' : 'gray'} />
        <Stat label="90일 내 계약 만료" value={expiring.length} unit="명" tone={expiring.length ? 'warn' : 'brand'} />
      </div>

      {expiring.length ? (
        <Banner tone="warn">
          <b>계약 만료 예정 {expiring.length}명</b> — {expiring.map(({ r, c }) => `${r.name}(${c?.to})`).join(' · ')}. 30일 전까지 재계약 여부를 확인하고 1-1 입소 계약서을 갱신해 주세요.
        </Banner>
      ) : null}

      <Card className="my-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
          <span className="text-[12.5px] font-semibold text-ink-600">처리연도</span>
          <Pick value={year} onPick={setYear} ariaLabel="처리연도" size="sm" options={['전체', ...years].map((v) => ({ value: v, label: v === '전체' ? '연도 전체' : `${v}년` }))} />
          <Pick value={kind} onPick={setKind} ariaLabel="처리 구분" size="sm" options={['전체', ...KINDS].map((v) => ({ value: v, label: v === '전체' ? '구분 전체' : v }))} />
          <div className="relative">
            <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="수급자·사유"
              className="w-[150px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
            />
          </div>
          <span className="ml-auto text-[12.5px] text-ink-600">{list.length}건 · 처리자 {nameOfStaff(author)}</span>
        </div>
      </Card>

      <Card>
        <CardHead title="입·퇴소 및 계약 처리 대장" sub="행을 누르면 수정" icon={<Icon.doc />} right={<Badge tone="gray">{list.length}건</Badge>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                <th className="w-[92px] px-2 py-2 font-semibold">처리일</th>
                <th className="w-[86px] px-2 py-2 font-semibold">수급자</th>
                <th className="w-[92px] px-2 py-2 font-semibold">구분</th>
                <th className="px-2 py-2 font-semibold">계약기간</th>
                <th className="px-2 py-2 font-semibold">사유</th>
                <th className="w-[120px] px-2 py-2 font-semibold">정산</th>
                <th className="w-[64px] px-2 py-2 font-semibold">처리자</th>
                <th className="w-[92px] px-2 py-2 text-center font-semibold">조회</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id} className="row-hover border-b border-ink-100">
                  <td className="num px-2 py-1.5 text-[13px] text-ink-700">{e.date}</td>
                  <td className="px-2 py-1.5">
                    <button onClick={() => { setRid(e.rid); openDetail(e) }} className="font-bold text-ink-800 hover:text-brand-700">
                      {nameOf(e.rid)}
                    </button>
                    <span className="block text-[11.5px] text-ink-600">{e.room}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <Badge tone={e.kind === '퇴소' ? 'danger' : e.kind === '입소' ? 'brand' : 'blue'}>{e.kind}</Badge>
                  </td>
                  <td className="num px-2 py-1.5 text-[12.5px] text-ink-800">
                    {e.from} ~ {e.to}
                  </td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-800">{e.reason || '-'}</td>
                  <td className="px-2 py-1.5">
                    <span className={cn('text-[12.5px] font-semibold', e.settleState === '미납' ? 'text-danger-600' : 'text-ink-800')}>{e.settleState}</span>
                    {Number(e.settle) ? <span className="num block text-[11.5px] text-ink-600">{Number(e.settle).toLocaleString('ko-KR')}원</span> : null}
                  </td>
                  <td className="px-2 py-1.5 text-[12.5px] text-ink-800">{nameOfStaff(e.author)}</td>
                  <td className="px-2 py-1.5 text-center">
                    <button onClick={() => openDetail(e)} className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50">
                      조회
                    </button>
                  </td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-[13px] text-ink-600">
                    조건에 맞는 처리 기록이 없습니다. [입·퇴소 처리]로 기록을 남겨 주세요.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 상세 조회 */}
      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.kind} 처리 기록` : ''}
        sub={detail ? `${nameOf(detail.rid)} · ${detail.date} · ${nameOfStaff(detail.author)}` : ''}
        size="lg"
        footer={
          detail ? (
            <>
              <Btn onClick={() => setPreview([eventDoc(detail)])}>
                <Icon.print className="h-4 w-4" /> 확인서 미리보기
              </Btn>
              <Btn
                variant="primary"
                disabled={!canEdit(detail)}
                title={!canEdit(detail) ? '본인이 처리한 기록만 수정할 수 있습니다.' : undefined}
                onClick={() => {
                  setEditing(true)
                  setForm(detail)
                  setDetail(null)
                }}
              >
                수정
              </Btn>
            </>
          ) : null
        }
      >
        {detail ? (
          <div className="grid gap-2 text-[13.5px] sm:grid-cols-2">
            {[
              ['처리일', detail.date],
              ['구분', detail.kind],
              ['계약기간', `${detail.from} ~ ${detail.to}`],
              ['등급·생활실', `${detail.grade} · ${detail.room}`],
              ['퇴소 사유', detail.reason || '—'],
              ['본인부담금 정산', `${detail.settleState}${Number(detail.settle) ? ` · ${Number(detail.settle).toLocaleString('ko-KR')}원` : ''}`],
              ['보호자 통보일', detail.noticeDate || '—'],
              ['인계 확인', detail.handover || '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-3 rounded-lg border border-ink-100 px-3 py-2">
                <span className="shrink-0 text-[12.5px] font-semibold text-ink-600">{k}</span>
                <span className="text-right font-semibold text-ink-800">{v}</span>
              </div>
            ))}
            <div className="rounded-lg border border-ink-100 px-3 py-2 sm:col-span-2">
              <div className="mb-1 text-[12.5px] font-semibold text-ink-600">반환·회수 확인</div>
              <div className="font-semibold text-ink-800">{detail.returned.length ? detail.returned.join(' · ') : '해당 없음'}</div>
            </div>
            <div className="rounded-lg border border-ink-100 px-3 py-2 sm:col-span-2">
              <div className="mb-1 text-[12.5px] font-semibold text-ink-600">특이사항</div>
              <p className="whitespace-pre-line leading-relaxed text-ink-700">{detail.note || '—'}</p>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 작성·수정 */}
      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? '입·퇴소 처리 수정' : '입·퇴소 처리'}
        sub="퇴소를 저장하면 수급자 현황이 「퇴소」로 바뀌고 홈 입소 인원에서 빠집니다."
        size="xl"
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="수급자" required>
              <Sel
                value={form.rid}
                onChange={(v) => {
                  const r = residentOf(v)
                  setForm({ ...form, rid: v, grade: r?.grade ?? form.grade, room: r?.room ?? form.room })
                }}
                options={state.residents.map((r) => ({ value: r.id, label: `${r.name} · ${r.grade} · ${r.room} · ${r.status}` }))}
              />
            </Field>
            <Field label="처리 구분" required>
              <Pick
                value={form.kind}
                ariaLabel="처리 구분"
                onPick={(v) => setForm({ ...form, kind: v as AdmissionEvent['kind'], settleState: v === '입소' ? '정산 없음' : form.settleState })}
                options={KINDS.map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="처리일" required>
              <Inp type="date" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
            </Field>
            <Field label="계약(급여제공) 기간">
              <div className="flex items-center gap-1.5">
                <Inp type="date" value={form.from} onChange={(v) => setForm({ ...form, from: v })} />
                <span className="text-ink-500">~</span>
                <Inp type="date" value={form.to} onChange={(v) => setForm({ ...form, to: v })} />
              </div>
            </Field>
            <Field label="인정등급">
              <Pick
                value={form.grade}
                ariaLabel="인정등급"
                onPick={(v) => setForm({ ...form, grade: v })}
                options={['1등급', '2등급', '3등급', '4등급', '5등급', '인지지원등급'].map((g) => ({ value: g, label: g }))}
              />
            </Field>
            <Field label="생활실">
              <Inp value={form.room} onChange={(v) => setForm({ ...form, room: v })} placeholder="201호 1인실" />
            </Field>
            <Field label="퇴소·계약 사유" className="sm:col-span-2">
              <Pick
                value={form.reason}
                ariaLabel="퇴소·계약 사유"
                onPick={(v) => setForm({ ...form, reason: v })}
                options={['', ...REASONS].map((r) => ({ value: r, label: r || '해당 없음', tone: r ? undefined : ('clear' as const) }))}
              />
            </Field>
            <Field label="정산 상태">
              <Pick
                value={form.settleState}
                ariaLabel="정산 상태"
                onPick={(v) => setForm({ ...form, settleState: v })}
                options={SETTLE_STATES.map((s) => ({ value: s, label: s, tone: s === '미납' ? ('off' as const) : undefined }))}
              />
            </Field>
            <Field label="정산 금액(원)" hint="미납은 +, 환불은 −로 적습니다.">
              <Inp value={form.settle} onChange={(v) => setForm({ ...form, settle: v.replace(/[^0-9-]/g, '') })} placeholder="0" />
            </Field>
            <Field label="반환·회수 확인" className="sm:col-span-2">
              <MultiChips
                options={RETURN_ITEMS}
                values={form.returned}
                onToggle={(v) => setForm({ ...form, returned: form.returned.includes(v) ? form.returned.filter((x) => x !== v) : [...form.returned, v] })}
                size="sm"
              />
            </Field>
            <Field label="보호자 통보일">
              <Inp type="date" value={form.noticeDate} onChange={(v) => setForm({ ...form, noticeDate: v })} />
            </Field>
            <Field label="처리자">
              <Sel value={form.author} onChange={(v) => setForm({ ...form, author: v })} options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))} />
            </Field>
            <Field label="제공문서·물품 인계" className="sm:col-span-2">
              <Area value={form.handover} onChange={(v) => setForm({ ...form, handover: v })} rows={2} placeholder="입소 계약서·동의서 원본, 개인물품, 복약 정보 인계 등" />
            </Field>
            <Field
              label="특이사항"
              className="sm:col-span-2"
              right={<AIBtn label="AI 다듬기" onClick={() => setAi(true)} title="적은 내용을 기록체 문장으로 다듬습니다" />}
            >
              <Area value={form.note} onChange={(v) => setForm({ ...form, note: v })} rows={3} placeholder="정산 협의, 재계약 의사, 보호자 요청 등" />
            </Field>
            <div className="sm:col-span-2">
            <Banner tone="blue">
              퇴소 기록은 <b>2-1 요양급여제공 기록</b>·<b>3-1 간호기록</b>의 마지막 기록과 1-1 제공문서 상태를 함께 확인한 뒤 저장해 주세요.
              <button
                type="button"
                onClick={() => {
                  const prev = all.filter((e) => e.kind === form.kind).sort((a, b) => b.date.localeCompare(a.date))[0]
                  if (!prev) return
                  setForm({ ...form, handover: prev.handover, note: prev.note, returned: prev.returned })
                }}
                className="ml-2 rounded border border-brand-300 bg-white px-1.5 py-[1px] text-[12px] font-bold text-brand-700"
              >
                지난 {form.kind} 기록 불러오기
              </button>
            </Banner>
            </div>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai}
        title="특이사항 다듬기"
        before={form?.note ?? ''}
        after={polish(form?.note ?? '', 'record')}
        onApply={(v) => {
          if (form) setForm({ ...form, note: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />

      <DocPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        docs={preview ?? []}
        title="입·퇴소 문서 미리보기"
        sub="확인 후 인쇄하거나 PDF로 저장하세요. 기관 직인·대표자 도장이 함께 날인됩니다."
      />
    </>
  )
}
