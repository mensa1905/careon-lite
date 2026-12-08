import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { polish } from '../lib/ai'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { access, rolesTextOf} from '../lib/permissions'
import { nowTime, todayISO } from '../lib/date'
import type { MenuRecord } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 1-5 외출·외박 관리 — 케어포 1-5 를 실무형으로
 *  · 외출 / 외박 / 병원 입원·퇴원을 구분해 기록
 *  · 출발 시 수급자 현황이 「외출중」으로 바뀌고, [귀원 확인]으로 복귀·현황 복원
 *  · 일일현황판(홈)의 외출/외박 수치와 실시간 연동, 월별 대장 출력
 * ──────────────────────────────────────────────────────────── */

const KINDS = ['외출', '외박', '병원 입원', '병원 퇴원']

const blank = (rid: string, author: string): MenuRecord => ({
  id: `o${Date.now()}`,
  rid,
  values: {
    kind: '외출',
    outDate: todayISO(),
    outTime: nowTime(),
    backDate: '',
    backTime: '',
    purpose: '',
    place: '',
    guardian: '',
    hospital: '',
    agree: '동의',
    agreeBy: '',
    author,
  },
})

export function OutingPage() {
  const { state, rid, setRid, update, setFlash, printDoc, go, today } = useStore()
  const author = state.session?.userId ?? '직7'
  const all = state.records['m-1-5'] ?? []
  const [month, setMonth] = useState(today.slice(0, 7))
  const [kind, setKind] = useState('전체')
  const [back, setBack] = useState('전체')
  const [q, setQ] = useState('')
  const [form, setForm] = useState<MenuRecord | null>(null)
  const [view, setView] = useState<MenuRecord | null>(null)
  const [editing, setEditing] = useState(false)
  const [ai, setAi] = useState(false)

  const nameOf = (id?: string) => state.residents.find((r) => r.id === id)?.name ?? id ?? '—'
  const residentOf = (id?: string) => state.residents.find((r) => r.id === id)

  const list = useMemo(
    () =>
      all
        .filter((r) => (r.values.outDate ?? '').startsWith(month))
        .filter((r) => (kind === '전체' ? true : r.values.kind === kind))
        .filter((r) => (back === '전체' ? true : back === '미복귀' ? !r.values.backDate : !!r.values.backDate))
        .filter((r) => (q.trim() ? `${nameOf(r.rid)} ${r.values.place} ${r.values.purpose}`.includes(q.trim()) : true))
        .slice()
        .sort((a, b) => `${b.values.outDate}${b.values.outTime}`.localeCompare(`${a.values.outDate}${a.values.outTime}`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, month, kind, back, q],
  )

  const outNow = state.residents.filter((r) => r.status === '외출중')
  const monthRows = all.filter((r) => (r.values.outDate ?? '').startsWith(month))
  const pending = monthRows.filter((r) => !r.values.backDate && r.values.outDate <= today)
  const daysSince = (d: string) => Math.max(0, Math.round((new Date(`${today}T00:00:00`).getTime() - new Date(`${d}T00:00:00`).getTime()) / 86400000))
  const overdue = pending.filter((r) => daysSince(r.values.outDate) >= 1)

  const syncStatus = (rec: MenuRecord) => {
    const out = ['외출', '외박'].includes(rec.values.kind)
    update((d) => {
      const r = d.residents.find((x) => x.id === rec.rid)
      if (!r) return
      if (out && !rec.values.backDate) r.status = '외출중'
      else if (rec.values.backDate) r.status = '입소중'
    })
  }

  const save = () => {
    if (!form) return
    if (!form.rid) {
      setFlash('대상 수급자를 선택해 주세요.')
      return
    }
    update((d) => {
      d.records = d.records ?? {}
      const rows = d.records['m-1-5'] ?? []
      const i = rows.findIndex((r) => r.id === form.id)
      if (i >= 0) rows[i] = form
      else rows.unshift(form)
      d.records['m-1-5'] = rows
    })
    syncStatus(form)
    setForm(null)
    setFlash(editing ? '외출·외박 기록을 수정했습니다.' : '외출·외박 기록을 등록했습니다. 수급자 현황에 반영되었습니다.')
  }

  const checkBack = (rec: MenuRecord) => {
    const next = { ...rec, values: { ...rec.values, backDate: today, backTime: nowTime() } }
    update((d) => {
      const rows = d.records['m-1-5'] ?? []
      const i = rows.findIndex((r) => r.id === rec.id)
      if (i >= 0) rows[i] = next
    })
    syncStatus(next)
    setFlash(`${nameOf(rec.rid)} 귀원을 확인했습니다. (${today} ${nowTime()})`)
  }

  const print = () =>
    printDoc(
      <PrintPage title="외출·외박 관리대장" sub={`${month.replace('-', '년 ')}월 · ${state.orgInfo.name}`}>
        <PrintTable
          head={['연번', '수급자', '구분', '외출·외박 일시', '복귀 일시', '행선지', '보호자 동행', '확인자']}
          rows={
            list.length
              ? list.map((r, i) => [
                  list.length - i,
                  nameOf(r.rid),
                  r.values.kind,
                  `${r.values.outDate} ${r.values.outTime}`,
                  r.values.backDate ? `${r.values.backDate} ${r.values.backTime}` : '미복귀',
                  [r.values.place, r.values.hospital].filter(Boolean).join(' / ') || '-',
                  r.values.guardian || '-',
                  r.values.author,
                ])
              : [['', '기록 없음', '', '', '', '', '', '']]
          }
        />
        <div className="mt-2 text-[10px] leading-relaxed">
          외박·외출 시 보호자 동의와 행선지를 확인하고, 귀원 시 건강 상태와 소지품을 확인합니다. 미복귀자는 즉시 보호자에게 연락하고 관할 지자체에 보고합니다.
        </div>
      </PrintPage>,
    )

  /* 개별 확인서 — 보호자 동의·서명란과 기관 직인을 넣어 A4 한 장으로 출력 */
  const printOne = (rec: MenuRecord) => {
    const res = residentOf(rec.rid)
    printDoc(
      <PrintPage title="외출·외박 확인서" sub={`${nameOf(rec.rid)} · ${rec.values.outDate} · ${state.orgInfo.name}`} seal={['org']}>
        <table className="w-full border-collapse text-[10.5px]">
          <tbody>
            <tr>
              <th className="w-[86px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">성명</th>
              <td className="border border-neutral-500 px-2 py-1">{nameOf(rec.rid)}</td>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">생년월일</th>
              <td className="border border-neutral-500 px-2 py-1">{res?.birth ?? '—'}</td>
              <th className="w-[62px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">등급</th>
              <td className="border border-neutral-500 px-2 py-1">{res?.grade ?? '—'}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">침실</th>
              <td className="border border-neutral-500 px-2 py-1">{res?.room ?? '—'}</td>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">구분</th>
              <td className="border border-neutral-500 px-2 py-1">{rec.values.kind}</td>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">동의</th>
              <td className="border border-neutral-500 px-2 py-1">{rec.values.agree || '동의'}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">외출·외박 일시</th>
              <td className="border border-neutral-500 px-2 py-1">{rec.values.outDate} {rec.values.outTime}</td>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">복귀 일시</th>
              <td className="border border-neutral-500 px-2 py-1" colSpan={3}>
                {rec.values.backDate ? `${rec.values.backDate} ${rec.values.backTime}` : '미복귀'}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">행선지</th>
              <td className="border border-neutral-500 px-2 py-1" colSpan={2}>{[rec.values.place, rec.values.hospital].filter(Boolean).join(' / ') || '—'}</td>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">동행 보호자</th>
              <td className="border border-neutral-500 px-2 py-1" colSpan={2}>{rec.values.guardian || '—'}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">목적·특이사항</th>
              <td className="border border-neutral-500 px-2 py-1 whitespace-pre-line leading-relaxed" colSpan={5}>{rec.values.purpose || '—'}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-3 rounded border border-neutral-400 px-3 py-2 text-[8.8px] leading-relaxed">
          본인(보호자)은 위와 같이 외출·외박 일정과 행선지, 귀원 예정 시각을 안내받았으며, 외출 중 건강 이상·재난 발생 시 기관에 즉시 연락할 것에 동의합니다.
          <div className="mt-4 flex justify-between">
            <span>보호자 성명 {rec.values.agreeBy || res?.guardian.name || ''} {res?.guardian.relation ? `(${res.guardian.relation})` : ''} &nbsp; (서명 또는 인)</span>
            <span>확인자 {rec.values.author} &nbsp; (서명)</span>
          </div>
        </div>
      </PrintPage>,
    )
  }

  const canEdit = (rec: MenuRecord) => access(state, 'm-1-5', rec.values.author).canEdit

  return (
    <>
      <PageHead
        no="1-5"
        title="외출, 외박 관리"
        desc="외출·외박·병원 입퇴원을 기록하고 귀원 여부를 확인합니다. 외출 중인 어르신은 일일현황판과 1-1 수급자 현황에 바로 반영됩니다."
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 관리대장 출력
            </Btn>
            <Btn
              variant="primary"
              onClick={() => {
                setEditing(false)
                setForm(blank(rid, author))
              }}
            >
              <Icon.plus className="h-4 w-4" /> 외출·외박 등록
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="현재 외출·외박 중" value={outNow.length} unit="명" tone={outNow.length ? 'warn' : 'brand'} />
        <Stat label={`${month.replace('-', '.')} 기록`} value={monthRows.length} unit="건" />
        <Stat label="복귀 미확인" value={pending.length} unit="건" tone={pending.length ? 'danger' : 'brand'} />
        <Stat label="보호자 동반" value={monthRows.filter((r) => r.values.guardian).length} unit="건" tone="blue" />
      </div>

      {outNow.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-warn-200 bg-warn-50/70 px-3.5 py-2.5">
          <Badge tone="warn">외출 중</Badge>
          {outNow.map((r) => {
            const rec = all.find((x) => x.rid === r.id && !x.values.backDate)
            return (
              <span key={r.id} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-[13px] font-semibold text-ink-700 shadow-sm">
                {r.name}
                <span className="text-[11.5px] font-normal text-ink-600">
                  {rec ? `${rec.values.place || rec.values.kind} · ${rec.values.outTime}~` : ''}
                </span>
                {rec ? (
                  <button onClick={() => checkBack(rec)} className="rounded bg-brand-600 px-1.5 py-[1px] text-[11px] font-bold text-white hover:bg-brand-700">
                    귀원
                  </button>
                ) : null}
              </span>
            )
          })}
        </div>
      ) : null}

      {pending.length ? (
        <div className="mb-3 rounded-xl border border-danger-200 bg-danger-50/60 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-bold text-danger-700">
            <Icon.alert className="h-4 w-4" /> 복귀 미확인 {pending.length}건
            <span className="text-[12px] font-normal text-danger-600">· 외박은 복귀 예정일이 지나면 보호자에게 연락하고 지자체에 보고합니다.</span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {pending.map((r) => (
              <button
                key={r.id}
                onClick={() => { setView(r); setEditing(false) }}
                className="inline-flex items-center gap-1 rounded-lg border border-danger-200 bg-white px-2 py-1 text-[12.5px] font-semibold text-ink-700 hover:border-danger-300"
              >
                {nameOf(r.rid)}
                <span className="text-[11.5px] font-normal text-ink-600">{r.values.kind} {r.values.outDate.slice(5)}</span>
                {daysSince(r.values.outDate) >= 1 ? <span className="text-[11.5px] font-bold text-danger-600">{daysSince(r.values.outDate)}일 경과</span> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
          <span className="text-[12.5px] font-semibold text-ink-600">조회월</span>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-ink-200 px-2 py-1.5 text-[13px]" />
          <Pick value={kind} onPick={setKind} ariaLabel="구분" size="sm" options={['전체', ...KINDS].map((v) => ({ value: v, label: v === '전체' ? '구분 전체' : v }))} />
          <Pick
            value={back}
            onPick={setBack}
            ariaLabel="복귀 여부"
            size="sm"
            options={[
              { value: '전체', label: '복귀 전체' },
              { value: '복귀', label: '복귀 완료' },
              { value: '미복귀', label: '미복귀', tone: 'off' },
            ]}
          />
          <div className="relative">
            <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="수급자·행선지"
              className="w-[150px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
            />
          </div>
          <span className="ml-auto text-[12.5px] text-ink-600">
            {list.length}건 · 외박 {list.filter((r) => r.values.kind === '외박').length}건
          </span>
        </div>
      </Card>

      <Card>
        <CardHead title={`${month.replace('-', '.')} 외출·외박 기록`} sub="행을 누르면 수정" icon={<Icon.doc />} right={<Badge tone="gray">{list.length}건</Badge>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                <th className="w-[46px] px-2 py-2 text-center font-semibold">연번</th>
                <th className="w-[80px] px-2 py-2 font-semibold">수급자</th>
                <th className="w-[92px] px-2 py-2 font-semibold">구분</th>
                <th className="px-2 py-2 font-semibold">외출·외박 일시</th>
                <th className="px-2 py-2 font-semibold">복귀 일시</th>
                <th className="px-2 py-2 font-semibold">행선지</th>
                <th className="px-2 py-2 font-semibold">보호자 동행</th>
                <th className="w-[140px] px-2 py-2 text-center font-semibold">조회·확인</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={r.id} className="row-hover border-b border-ink-100">
                  <td className="num px-2 py-1.5 text-center text-[12.5px] text-ink-600">{list.length - i}</td>
                  <td className="px-2 py-1.5">
                    <button onClick={() => { setRid(r.rid ?? rid); go('basic') }} className="font-bold text-ink-800 hover:text-brand-700">
                      {nameOf(r.rid)}
                    </button>
                    <span className="ml-1 text-[11.5px] text-ink-600">{residentOf(r.rid)?.room}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <Badge tone={r.values.kind === '외박' ? 'violet' : r.values.kind.includes('병원') ? 'blue' : 'brand'}>{r.values.kind}</Badge>
                  </td>
                  <td className="num px-2 py-1.5 text-ink-700">
                    {r.values.outDate} {r.values.outTime}
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="num text-[13px] text-ink-700">{r.values.backDate ? `${r.values.backDate} ${r.values.backTime}` : <span className="text-danger-500">미복귀</span>}</div>
                    {!r.values.backDate && daysSince(r.values.outDate) >= 1 ? (
                      <div className="text-[11.5px] font-semibold text-danger-600">{daysSince(r.values.outDate)}일 경과</div>
                    ) : null}
                    <Badge tone={r.values.backDate ? 'brand' : 'warn'} className="mt-0.5">{r.values.backDate ? '복귀' : '외출 중'}</Badge>
                  </td>
                  <td className="px-2 py-1.5 text-[13px] text-ink-800">{[r.values.place, r.values.hospital].filter(Boolean).join(' / ') || '-'}</td>
                  <td className="px-2 py-1.5 text-[13px] text-ink-800">{r.values.guardian || '-'}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex justify-center gap-1">
                      <button
                        onClick={() => {
                          setView(r)
                          setEditing(false)
                        }}
                        className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50"
                      >
                        조회
                      </button>
                      {!r.values.backDate ? (
                        <button
                          onClick={() => checkBack(r)}
                          className="rounded-md border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[12px] font-semibold text-brand-700 hover:bg-brand-100"
                        >
                          귀원 확인
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!list.length ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-[13px] text-ink-600">
                    {month.replace('-', '.')} 외출·외박 기록이 없습니다. [외출·외박 등록]으로 첫 기록을 남겨 주세요.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Banner tone="blue">
          <b>외박</b>은 1박 이상 외출로, 보호자 동의와 행선지·연락처를 반드시 남깁니다. 복귀가 늦어지면 보호자에게 연락하고 관할 지자체에 보고합니다.
        </Banner>
        <Banner tone="gray">
          병원 입원·퇴원은 입소자 현황에서 제외되므로 <b>1-5</b>에 기록하고, 3-8 진료내역과 3-1 간호기록에 이어서 남겨 주세요.
        </Banner>
      </div>

      {/* 작성·수정 */}
      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? '외출·외박 기록 수정' : '외출·외박 등록'}
        sub="출발 시 수급자 현황이 「외출중」으로 바뀌고, 복귀 일시를 넣으면 「입소중」으로 돌아갑니다."
        size="lg"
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
                value={form.rid ?? ''}
                onChange={(v) => setForm({ ...form, rid: v })}
                options={state.residents.map((r) => ({ value: r.id, label: `${r.name} · ${r.grade} · ${r.room}` }))}
              />
            </Field>
            <Field label="구분" required>
              <Pick value={form.values.kind} ariaLabel="구분" onPick={(v) => setForm({ ...form, values: { ...form.values, kind: v } })} options={KINDS.map((k) => ({ value: k, label: k }))} />
            </Field>
            <Field label="외출·외박 일자">
              <Inp type="date" value={form.values.outDate} onChange={(v) => setForm({ ...form, values: { ...form.values, outDate: v } })} />
            </Field>
            <Field label="출발 시각">
              <Inp type="time" value={form.values.outTime} onChange={(v) => setForm({ ...form, values: { ...form.values, outTime: v } })} />
            </Field>
            <Field label="복귀 일자" hint="비워 두면 외출 중으로 표시됩니다.">
              <Inp type="date" value={form.values.backDate} onChange={(v) => setForm({ ...form, values: { ...form.values, backDate: v } })} />
            </Field>
            <Field label="복귀 시각">
              <Inp type="time" value={form.values.backTime} onChange={(v) => setForm({ ...form, values: { ...form.values, backTime: v } })} />
            </Field>
            <Field label="행선지">
              <Inp value={form.values.place} onChange={(v) => setForm({ ...form, values: { ...form.values, place: v } })} placeholder="예) 보호자 자택" />
            </Field>
            <Field label="병원명" hint="병원 입·퇴원일 때">
              <Inp value={form.values.hospital} onChange={(v) => setForm({ ...form, values: { ...form.values, hospital: v } })} placeholder="한빛요양병원" />
            </Field>
            <Field label="동행 보호자 (관계·연락처)">
              <Inp value={form.values.guardian} onChange={(v) => setForm({ ...form, values: { ...form.values, guardian: v } })} placeholder="김상현(자) 010-1000-0001" />
            </Field>
            <Field label="작성자">
              <Sel
                value={form.values.author}
                onChange={(v) => setForm({ ...form, values: { ...form.values, author: v } })}
                options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
              />
            </Field>
            <Field label="보호자 동의">
              <Pick
                value={form.values.agree || '동의'}
                ariaLabel="보호자 동의"
                onPick={(v) => setForm({ ...form, values: { ...form.values, agree: v } })}
                options={['동의', '미동의', '확인 전'].map((v) => ({ value: v, label: v, tone: v === '미동의' ? ('off' as const) : undefined }))}
              />
            </Field>
            <Field label="동의자(관계)">
              <Inp
                value={form.values.agreeBy}
                onChange={(v) => setForm({ ...form, values: { ...form.values, agreeBy: v } })}
                placeholder="김상현(자) 010-1000-0001"
              />
            </Field>
            <Field label="목적·특이사항" className="sm:col-span-2" right={<AIBtn label="AI 다듬기" onClick={() => setAi(true)} />}>
              <Area value={form.values.purpose} onChange={(v) => setForm({ ...form, values: { ...form.values, purpose: v } })} rows={3} placeholder="외출 목적, 보호자 동의 확인, 귀원 시 건강 상태 등" />
            </Field>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai}
        title="외출·외박 기록 다듬기"
        before={form?.values.purpose ?? ''}
        after={polish(form?.values.purpose ?? '', 'record')}
        onApply={(v) => {
          if (form) setForm({ ...form, values: { ...form.values, purpose: v } })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />

      {/* 조회 → 수정 */}
      <Modal
        open={view !== null}
        onClose={() => setView(null)}
        title={`외출·외박 ${editing ? '수정' : '조회'}`}
        sub={view ? `${nameOf(view.rid)} · ${view.values.kind} · ${view.values.outDate}` : ''}
        size="lg"
        footer={
          editing ? (
            <>
              <Btn onClick={() => setEditing(false)}>취소</Btn>
              <Btn variant="primary" onClick={() => { setForm(view); setView(null) }}>
                입력 화면으로
              </Btn>
            </>
          ) : (
            <>
              <Btn onClick={() => setView(null)}>닫기</Btn>
              <Btn onClick={() => view && printOne(view)}>
                <Icon.print className="h-3.5 w-3.5" /> 확인서 출력
              </Btn>
              <Btn
                variant="primary"
                disabled={!view || !canEdit(view)}
                title={view && !canEdit(view) ? '본인이 작성한 기록만 수정할 수 있습니다.' : undefined}
                onClick={() => {
                  if (!view) return
                  setForm(view)
                  setEditing(true)
                  setView(null)
                }}
              >
                수정
              </Btn>
            </>
          )
        }
      >
        {view ? (
          <div className="grid gap-2.5 text-[13.5px] sm:grid-cols-2">
            {[
              ['수급자', `${nameOf(view.rid)} (${residentOf(view.rid)?.grade ?? ''} · ${residentOf(view.rid)?.room ?? ''})`],
              ['구분', view.values.kind],
              ['출발', `${view.values.outDate} ${view.values.outTime}`],
              ['복귀', view.values.backDate ? `${view.values.backDate} ${view.values.backTime}` : '미복귀'],
              ['행선지', view.values.place || '—'],
              ['병원', view.values.hospital || '—'],
              ['보호자 동행', view.values.guardian || '—'],
              ['보호자 동의', view.values.agree || '동의'],
              ['작성자', view.values.author],
            ].map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-3 rounded-lg border border-ink-100 px-3 py-2">
                <span className="shrink-0 text-[12.5px] font-semibold text-ink-600">{k}</span>
                <span className={cn('text-right font-semibold text-ink-800', k === '복귀' && !view.values.backDate && 'text-danger-500')}>{v}</span>
              </div>
            ))}
            <div className="sm:col-span-2 rounded-lg border border-ink-100 px-3 py-2">
              <div className="mb-1 text-[12.5px] font-semibold text-ink-600">목적·특이사항</div>
              <p className="whitespace-pre-line leading-relaxed text-ink-700">{view.values.purpose || '—'}</p>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
