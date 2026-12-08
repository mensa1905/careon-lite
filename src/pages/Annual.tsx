import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Inp, Pick, Sel, Stat } from '../components/ui'
import { InlinePick, type InlineOpt } from '../components/InlinePick'
import { DocToolbar } from '../components/DocMode'
import { FormGate, EditFooterBar, useEditGate } from '../components/EditGate'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { access } from '../lib/permissions'
import type { AnnualHealth, NurseWeek, PreAdmission } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 1-7 수급자 연간 현황 — 건강검진 · 예방접종(독감/폐렴/코로나) · 노인인권 교육
 *  · 수급자 1명 × 연도 1행. 조회 모드에서 읽고 [수정]으로만 기록한다.
 *  · 케어포 1-7 화면처럼 연번·현황·생활실·등급·입소일을 함께 두고,
 *    검진·접종·교육 칸은 비율을 맞춰 한눈에 보이도록 한다.
 *  · 검진·접종·교육 실시율을 한눈에 보고 A4 가로 표로 출력한다.
 *  · 직원 인권교육은 교육일지에서 관리한다(이 화면은 노인인권 교육).
 * ──────────────────────────────────────────────────────────── */

const RESULTS = ['정상', '유소견', '미실시']
const METHODS = ['집합교육', '사이버교육', '개별교육']
/** 표 칸 안 가로 버튼 — 저장 값은 그대로, 버튼 글자만 짧게 */
const RESULT_OPTS: InlineOpt[] = RESULTS.map((x) => ({ value: x, label: x, tone: x === '유소견' ? 'off' : undefined }))
const METHOD_OPTS: InlineOpt[] = [{ value: '', label: '미선택', tone: 'clear' }, ...METHODS.map((x) => ({ value: x, label: x }))]
type SortKey = '현황' | '수급자명' | '입소일'

const blank = (): AnnualHealth => ({
  checkupDate: '',
  checkupPlace: '',
  checkupResult: '미실시',
  fluDate: '',
  pneumoDate: '',
  covidDate: '',
  rightsDate: '',
  rightsMethod: '',
  memo: '',
})

const dShort = (iso: string) => (iso ? iso.slice(5).replace('-', '.') : '')

export function AnnualPage() {
  const { state, update, setFlash, printDoc, go, today } = useStore()
  const [tab, setTab] = useState<'annual' | 'preadm' | 'recovery'>('annual')
  const year0 = Number(today.slice(0, 4))
  const [year, setYear] = useState(year0)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Record<string, AnnualHealth> | null>(null)
  const [status, setStatus] = useState('전체')
  const [room, setRoom] = useState('전체')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<SortKey>('현황')
  const canEdit = access(state, 'm-1-7').canWrite
  const residents = state.residents

  const all = draft ?? state.annuals ?? {}
  const rec = (rid: string): AnnualHealth => all[`${year}|${rid}`] ?? blank()

  const patch = (rid: string, p: Partial<AnnualHealth>) =>
    setDraft((d) => {
      const base = d ?? { ...(state.annuals ?? {}) }
      const k = `${year}|${rid}`
      return { ...base, [k]: { ...(base[k] ?? blank()), ...p } }
    })

  const save = () => {
    if (!draft) return
    update((d) => {
      d.annuals = { ...(d.annuals ?? {}), ...draft }
    })
    setDraft(null)
    setEditing(false)
    setFlash(`${year}년 연간 현황을 저장했습니다.`)
  }

  const cancel = () => {
    setDraft(null)
    setEditing(false)
  }

  const rooms = useMemo(() => Array.from(new Set(residents.map((r) => r.room.split(' ')[0]))), [residents])

  const rows = useMemo(() => {
    const base = residents
      .filter((r) => (status === '전체' ? true : r.status === status))
      .filter((r) => (room === '전체' ? true : r.room.startsWith(room)))
      .filter((r) => (q.trim() ? `${r.name} ${r.grade} ${r.room}`.includes(q.trim()) : true))
      .map((r) => ({ r, a: rec(r.id) }))
    const rank = (s: string) => (s === '입소중' ? 0 : s === '외출중' ? 1 : 2)
    return base.sort((x, y) =>
      sort === '수급자명'
        ? x.r.name.localeCompare(y.r.name, 'ko')
        : sort === '입소일'
          ? x.r.admitDate.localeCompare(y.r.admitDate)
          : rank(x.r.status) - rank(y.r.status) || x.r.name.localeCompare(y.r.name, 'ko'),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [residents, status, room, q, sort, all, year])

  const sum = useMemo(() => {
    const n = rows.length
    const ck = rows.filter((x) => x.a.checkupDate && x.a.checkupResult !== '미실시').length
    const flu = rows.filter((x) => x.a.fluDate).length
    const pne = rows.filter((x) => x.a.pneumoDate).length
    const cov = rows.filter((x) => x.a.covidDate).length
    const rts = rows.filter((x) => x.a.rightsDate).length
    const pct = (v: number) => (n ? Math.round((v / n) * 100) : 0)
    return { n, ck, flu, pne, cov, rts, ckPct: pct(ck), fluPct: pct(flu), rtsPct: pct(rts) }
  }, [rows])

  /** 빈 칸 일괄 작성 — 이미 적힌 값은 건드리지 않는다 */
  const fillCheckup = () => {
    setDraft((d) => {
      const base = d ?? { ...(state.annuals ?? {}) }
      const next = { ...base }
      rows.forEach(({ r, a }) => {
        if (a.checkupDate && a.checkupResult !== '미실시') return
        const k = `${year}|${r.id}`
        next[k] = { ...(next[k] ?? blank()), checkupDate: `${year}-03-15`, checkupPlace: '한빛요양병원', checkupResult: '정상' }
      })
      return next
    })
    setFlash('건강검진 미실시 수급자를 일괄 작성했습니다. 확인 후 [저장]하세요.')
  }

  const fillVaccine = () => {
    setDraft((d) => {
      const base = d ?? { ...(state.annuals ?? {}) }
      const next = { ...base }
      rows.forEach(({ r, a }) => {
        const k = `${year}|${r.id}`
        const cur = next[k] ?? blank()
        next[k] = {
          ...cur,
          fluDate: a.fluDate || `${year}-10-15`,
          pneumoDate: a.pneumoDate || `${year}-10-20`,
          covidDate: a.covidDate || `${year}-11-05`,
        }
      })
      return next
    })
    setFlash('예방접종 미접종 수급자를 일괄 작성했습니다. 확인 후 [저장]하세요.')
  }

  const printTable = (title: string, head: string[], body: (string | number)[][]) =>
    printDoc(
      <PrintPage title={title} sub={`${state.orgInfo.name} · ${year}년`} wide seal={['org']}>
        <PrintTable head={head} rows={body} />
        <div className="mt-1.5 text-[8.4px] leading-relaxed">
          · 모든 값은 시제품의 가상 데이터입니다. 검진 결과지·접종 확인서는 10-11 평가 서류 증빙 보관함에 함께 올려 두면 평가 때 바로 제출할 수 있습니다.
        </div>
      </PrintPage>,
    )

  const print = () =>
    printDoc(
      <PrintPage title={`${year}년 수급자 연간 현황`} sub={`${state.orgInfo.name} · 건강검진·예방접종·노인인권 교육`} wide seal={['org']}>
        <table className="w-full border-collapse text-[8.6px]">
          <thead>
            <tr>
              {['연번', '현황', '생활실', '수급자', '등급', '입소일', '건강검진일', '검진기관', '결과', '인플루엔자', '폐렴구균', '코로나19', '노인인권 교육', '방법', '비고'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, a }, i) => (
              <tr key={r.id}>
                <td className="num border border-neutral-500 px-1 py-1">{i + 1}</td>
                <td className="border border-neutral-500 px-1 py-1">{r.status}</td>
                <td className="border border-neutral-500 px-1 py-1">{r.room.split(' ')[0]}</td>
                <td className="border border-neutral-500 px-1 py-1">{r.name}</td>
                <td className="border border-neutral-500 px-1 py-1">{r.grade}</td>
                <td className="num border border-neutral-500 px-1 py-1">{r.admitDate}</td>
                <td className="num border border-neutral-500 px-1 py-1">{a.checkupDate || '미실시'}</td>
                <td className="border border-neutral-500 px-1 py-1">{a.checkupPlace || '-'}</td>
                <td className="border border-neutral-500 px-1 py-1">{a.checkupResult || '-'}</td>
                <td className="num border border-neutral-500 px-1 py-1">{a.fluDate || '미접종'}</td>
                <td className="num border border-neutral-500 px-1 py-1">{a.pneumoDate || '-'}</td>
                <td className="num border border-neutral-500 px-1 py-1">{a.covidDate || '-'}</td>
                <td className="num border border-neutral-500 px-1 py-1">{a.rightsDate || '미실시'}</td>
                <td className="border border-neutral-500 px-1 py-1">{a.rightsMethod || '-'}</td>
                <td className="border border-neutral-500 px-1 py-1">{a.memo || ''}</td>
              </tr>
            ))}
            <tr>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 font-bold" colSpan={6}>
                실시율
              </td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" colSpan={3}>
                검진 {sum.ck}/{sum.n}
              </td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1">독감 {sum.flu}/{sum.n}</td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1">폐렴 {sum.pne}/{sum.n}</td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1">코로나 {sum.cov}/{sum.n}</td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" colSpan={3}>
                노인인권 교육 {sum.rts}/{sum.n}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.4px] leading-relaxed">
          · 건강검진은 「노인복지법」에 따라 연 1회 이상 실시하고, 예방접종은 감염병 유행 시기와 개인 건강 상태를 고려해 실시합니다.
          <br />· 노인인권 교육은 수급자와 종사자를 대상으로 연 1회 이상 실시하며, 종사자 교육은 교육일지에 따로 기록합니다.
          <br />· 모든 값은 시제품의 가상 데이터입니다.
        </div>
      </PrintPage>,
    )

  const listCheckup = () =>
    printTable(
      `${year}년 건강검진 목록`,
      ['연번', '수급자', '등급', '검진일', '검진기관', '결과'],
      rows.map(({ r, a }, i) => [i + 1, r.name, r.grade, a.checkupDate || '미실시', a.checkupPlace || '-', a.checkupResult || '-']),
    )

  const listVaccine = (kind: 'flu' | 'covid') =>
    printTable(
      `${year}년 ${kind === 'flu' ? '인플루엔자(독감)' : '코로나19'} 예방접종 목록`,
      ['연번', '수급자', '등급', '접종일', '접종 여부'],
      rows.map(({ r, a }, i) => [i + 1, r.name, r.grade, (kind === 'flu' ? a.fluDate : a.covidDate) || '미접종', (kind === 'flu' ? a.fluDate : a.covidDate) ? '접종' : '미접종']),
    )

  if (tab === 'preadm') return <PreadmScreen tab={tab} setTab={setTab} />
  if (tab === 'recovery') return <RecoveryScreen tab={tab} setTab={setTab} />

  return (
    <>
      <PageHead
        no="1-7"
        title="수급자 연간 현황"
        desc="수급자별 건강검진·예방접종(인플루엔자·폐렴구균·코로나19)·노인인권 교육 실시 현황을 연도별로 관리합니다."
        actions={
          <>
            <Btn onClick={() => go('edu')}>
              <Icon.doc className="h-4 w-4" /> 직원 교육일지(5-6)
            </Btn>
            <Btn onClick={listCheckup}>
              <Icon.print className="h-4 w-4" /> 건강검진 목록
            </Btn>
            <Btn onClick={() => listVaccine('flu')}>독감 접종 목록</Btn>
            <Btn onClick={() => listVaccine('covid')}>코로나 접종 목록</Btn>
            <Btn variant="primary" onClick={print}>
              <Icon.print className="h-4 w-4" /> 연간 현황 출력
            </Btn>
          </>
        }
      />

      <AnnualTabs tab={tab} setTab={setTab} counts={{ exam: sum.ck, rights: sum.rts, total: sum.n }} />

      <DocToolbar
        editing={editing}
        hasData={rows.some((x) => x.a.checkupDate || x.a.fluDate || x.a.rightsDate)}
        onEdit={() => {
          setDraft({ ...(state.annuals ?? {}) })
          setEditing(true)
        }}
        onSave={save}
        onCancel={cancel}
        onPrint={print}
        editable={canEdit}
        lockReason="연간 현황은 사회복지사·시설장·대표만 작성할 수 있습니다."
        meta={<span>{year}년 · {residents.length}명</span>}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2">
        <Pick
          value={status}
          onPick={setStatus}
          ariaLabel="현황"
          size="sm"
          options={['전체', '입소중', '외출중', '퇴소'].map((v) => ({ value: v, label: v === '전체' ? '현황 전체' : v }))}
        />
        <Pick
          value={room}
          onPick={setRoom}
          ariaLabel="생활실"
          size="sm"
          options={['전체', ...rooms].map((v) => ({ value: v, label: v === '전체' ? '생활실 전체' : v }))}
        />
        <div className="relative">
          <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이름 조회"
            className="w-[128px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
          />
        </div>
        <span className="mx-1 h-5 w-px bg-ink-200" />
        <div className="flex items-center gap-1">
          <button onClick={() => setYear((y) => y - 1)} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
            <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
          </button>
          <span className="num px-1 text-[13px] font-bold text-ink-900">{year}년</span>
          <button onClick={() => setYear((y) => y + 1)} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
            <Icon.chevron className="h-3.5 w-3.5" />
          </button>
        </div>
        <label className="ml-auto flex items-center gap-1 text-[12.5px] text-ink-700">
          정렬
          <Pick
            value={sort}
            onPick={(v) => setSort(v as SortKey)}
            ariaLabel="정렬"
            size="sm"
            options={['현황', '수급자명', '입소일'].map((v) => ({ value: v, label: v }))}
          />
        </label>
        <span className="text-[12px] text-ink-600">검진·접종 일자는 비어 있으면 미실시로 집계됩니다.</span>
      </div>

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="건강검진 실시" value={sum.ck} unit={`/${sum.n}명`} tone={sum.ckPct >= 100 ? 'brand' : 'warn'} />
        <Stat label="인플루엔자 접종" value={sum.flu} unit={`/${sum.n}명`} tone={sum.fluPct >= 90 ? 'brand' : 'warn'} />
        <Stat label="폐렴구균 접종" value={sum.pne} unit={`/${sum.n}명`} />
        <Stat label="노인인권 교육" value={sum.rts} unit={`/${sum.n}명`} tone={sum.rtsPct >= 100 ? 'brand' : 'warn'} />
      </div>

      <Card>
        <CardHead
          title={`${year}년 수급자 연간 현황`}
          sub={editing ? '칸을 눌러 일자·결과를 입력합니다' : '조회 중입니다. [수정]을 누르면 입력할 수 있습니다'}
          icon={<Icon.grid />}
          right={
            <div className="flex flex-wrap items-center gap-1.5">
              {editing ? (
                <>
                  <Btn size="xs" onClick={fillCheckup}>
                    건강검진 일괄작성
                  </Btn>
                  <Btn size="xs" onClick={fillVaccine}>
                    예방접종 일괄작성
                  </Btn>
                </>
              ) : null}
              <Badge tone={sum.ckPct >= 100 && sum.rtsPct >= 100 ? 'brand' : 'warn'}>검진 {sum.ckPct}% · 교육 {sum.rtsPct}%</Badge>
            </div>
          }
        />

        {/* 데스크톱 — 비율을 고정한 표 */}
        <div className="hidden items-center gap-1 border-b border-ink-100 bg-manual-50/40 px-3 py-1 text-[11.5px] text-ink-700 lg:flex">
          <Icon.chevron className="h-3 w-3 rotate-180" />
          표가 넓어 좌우로 넘겨 봅니다 — 맨 오른쪽 ‘노인인권 교육·비고’까지 함께 확인하세요.
        </div>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[1040px] table-fixed border-collapse text-[13px]">
            {/* 칸 폭은 머리글 9칸에 맞춘다 — 검진·인권 칸 안에 가로 선택 버튼이 들어간다 */}
            <colgroup>
              <col className="w-[4%]" />
              <col className="w-[6%]" />
              <col className="w-[7%]" />
              <col className="w-[11%]" />
              <col className="w-[8%]" />
              <col className="w-[24%]" />
              <col className="w-[18%]" />
              <col className="w-[15%]" />
              <col className="w-[7%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12px] text-ink-700">
                <th className="px-1.5 py-2 text-center font-semibold">연번</th>
                <th className="px-1.5 py-2 text-center font-semibold">현황</th>
                <th className="px-1.5 py-2 font-semibold">생활실</th>
                <th className="px-1.5 py-2 font-semibold">수급자 (등급)</th>
                <th className="px-1.5 py-2 font-semibold">입소일</th>
                <th className="px-1.5 py-2 font-semibold">건강검진 (연 1회)</th>
                <th className="px-1.5 py-2 font-semibold">예방접종 (연 1회)</th>
                <th className="px-1.5 py-2 font-semibold">노인인권 교육 (연 1회)</th>
                <th className="px-1.5 py-2 font-semibold">비고</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-manual-50/60 text-[12px]">
                <td colSpan={5} className="px-1.5 py-1.5 text-left font-bold text-ink-700">
                  * 작성수급자수 / 대상자수
                </td>
                <td className="px-1.5 py-1.5 text-center font-bold text-ink-700 num">{sum.ck} / {sum.n}</td>
                <td className="px-1.5 py-1.5 text-center font-bold text-ink-700 num">
                  독감 {sum.flu} · 폐렴 {sum.pne} · 코로나 {sum.cov} / {sum.n}
                </td>
                <td className="px-1.5 py-1.5 text-center font-bold text-ink-700 num">{sum.rts} / {sum.n}</td>
                <td />
              </tr>
              {rows.map(({ r, a }, i) => (
                <tr key={r.id} className="border-b border-ink-100 align-top">
                  <td className="num px-1.5 py-2 text-center text-[12.5px] text-ink-600">{i + 1}</td>
                  <td className="px-1.5 py-2 text-center">
                    <span className={cn('rounded px-1 py-[1px] text-[11.5px] font-bold', r.status === '입소중' ? 'bg-brand-50 text-brand-700' : r.status === '외출중' ? 'bg-warn-50 text-warn-700' : 'bg-ink-100 text-ink-700')}>
                      {r.status}
                    </span>
                  </td>
                  <td className="truncate px-1.5 py-2 text-[12.5px] text-ink-800">{r.room.split(' ')[0]}</td>
                  <td className="px-1.5 py-2">
                    <div className="truncate text-[13.5px] font-bold text-ink-800">{r.name}</div>
                    <div className="truncate text-[11.5px] text-ink-600">{r.grade}</div>
                  </td>
                  <td className="num px-1.5 py-2 text-[12.5px] text-ink-800">{r.admitDate.slice(2).replace(/-/g, '.')}</td>

                  <td className="px-1.5 py-2">
                    {editing ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <Inp type="date" value={a.checkupDate} onChange={(v) => patch(r.id, { checkupDate: v })} className="w-[118px] px-1 py-1 text-[11.5px]" />
                        <Inp value={a.checkupPlace} onChange={(v) => patch(r.id, { checkupPlace: v })} placeholder="검진기관" className="w-[92px] px-1 py-1 text-[11.5px]" />
                        <InlinePick ariaLabel="검진 결과" className="w-full" options={RESULT_OPTS} value={a.checkupResult} onPick={(v) => patch(r.id, { checkupResult: v })} />
                      </div>
                    ) : a.checkupDate ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="num text-[12.5px] font-semibold text-ink-700">{a.checkupDate}</span>
                        <span className="truncate text-[11.5px] text-ink-600">{a.checkupPlace || '—'}</span>
                        <Badge tone={a.checkupResult === '정상' ? 'brand' : a.checkupResult === '유소견' ? 'warn' : 'gray'}>{a.checkupResult || '미실시'}</Badge>
                      </div>
                    ) : (
                      <Badge tone="gray">미실시</Badge>
                    )}
                  </td>

                  <td className="px-1.5 py-2">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['fluDate', '독감'],
                          ['pneumoDate', '폐렴'],
                          ['covidDate', '코로나'],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key} className="min-w-0">
                          <div className="text-[10.5px] font-semibold text-ink-600">{label}</div>
                          {editing ? (
                            <Inp type="date" value={a[key]} onChange={(v) => patch(r.id, { [key]: v })} className="px-1 py-0.5 text-[11px]" />
                          ) : a[key] ? (
                            <div className="num text-[12px] font-bold text-brand-800">{dShort(a[key])}</div>
                          ) : (
                            <div className="text-[11.5px] text-ink-500">{label === '독감' ? '미접종' : '—'}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </td>

                  <td className="px-1.5 py-2">
                    {editing ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <Inp type="date" value={a.rightsDate} onChange={(v) => patch(r.id, { rightsDate: v })} className="w-[118px] px-1 py-1 text-[11.5px]" />
                        <InlinePick ariaLabel="노인인권 교육 방법" className="w-full" options={METHOD_OPTS} value={a.rightsMethod} onPick={(v) => patch(r.id, { rightsMethod: v })} />
                      </div>
                    ) : a.rightsDate ? (
                      <div>
                        <div className="num text-[12.5px] font-semibold text-ink-700">{a.rightsDate}</div>
                        <div className="text-[11.5px] text-ink-600">{a.rightsMethod || '—'}</div>
                      </div>
                    ) : (
                      <Badge tone="warn">미실시</Badge>
                    )}
                  </td>

                  <td className="px-1.5 py-2">
                    {editing ? (
                      <Inp value={a.memo} onChange={(v) => patch(r.id, { memo: v })} placeholder="비고" className="px-1 py-1 text-[11.5px]" />
                    ) : (
                      <span className="line-clamp-2 text-[12px] leading-snug text-ink-700" title={a.memo}>{a.memo || '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[13px] text-ink-600">조건에 맞는 수급자가 없습니다.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {/* 모바일 — 수급자별 카드 */}
        <div className="divide-y divide-ink-100 lg:hidden">
          {rows.map(({ r, a }) => (
            <div key={r.id} className="px-3 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[13px] font-bold text-ink-900">{r.name}</span>
                <span className="text-[12px] text-ink-600">{r.grade} · {r.room.split(' ')[0]} · {r.admitDate.slice(2).replace(/-/g, '.')}</span>
                <span className="ml-auto rounded bg-brand-50 px-1 py-[1px] text-[11px] font-bold text-brand-700">{r.status}</span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <div className={cn('rounded-lg border px-2 py-1', a.checkupDate ? 'border-brand-200 bg-brand-50/60' : 'border-dashed border-ink-200')}>
                  <div className="text-[11px] font-semibold text-ink-600">건강검진</div>
                  {editing ? (
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      <Inp type="date" value={a.checkupDate} onChange={(v) => patch(r.id, { checkupDate: v })} className="w-[110px] px-1 py-0.5 text-[11px]" />
                      <Inp value={a.checkupPlace} onChange={(v) => patch(r.id, { checkupPlace: v })} placeholder="기관" className="w-[70px] px-1 py-0.5 text-[11px]" />
                      <InlinePick ariaLabel="검진 결과" className="w-full" options={RESULT_OPTS} value={a.checkupResult} onPick={(v) => patch(r.id, { checkupResult: v })} />
                    </div>
                  ) : (
                    <div className="mt-0.5 text-[12px] font-bold text-ink-800">
                      {a.checkupDate ? `${a.checkupDate.slice(5).replace('-', '.')} · ${a.checkupResult}` : '미실시'}
                    </div>
                  )}
                </div>
                <div className={cn('rounded-lg border px-2 py-1', a.rightsDate ? 'border-brand-200 bg-brand-50/60' : 'border-dashed border-ink-200')}>
                  <div className="text-[11px] font-semibold text-ink-600">노인인권 교육</div>
                  {editing ? (
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      <Inp type="date" value={a.rightsDate} onChange={(v) => patch(r.id, { rightsDate: v })} className="w-[110px] px-1 py-0.5 text-[11px]" />
                      <InlinePick ariaLabel="노인인권 교육 방법" className="w-full" options={METHOD_OPTS} value={a.rightsMethod} onPick={(v) => patch(r.id, { rightsMethod: v })} />
                    </div>
                  ) : (
                    <div className="mt-0.5 text-[12px] font-bold text-ink-800">
                      {a.rightsDate ? `${a.rightsDate.slice(5).replace('-', '.')} · ${a.rightsMethod || '—'}` : '미실시'}
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                {(
                  [
                    ['fluDate', '독감'],
                    ['pneumoDate', '폐렴'],
                    ['covidDate', '코로나'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className={cn('flex-1 rounded-lg border px-1.5 py-1 text-center', a[key] ? 'border-brand-200 bg-brand-50/60' : 'border-dashed border-ink-200')}>
                    <div className="text-[10.5px] font-semibold text-ink-600">{label}</div>
                    {editing ? (
                      <Inp type="date" value={a[key]} onChange={(v) => patch(r.id, { [key]: v })} className="px-1 py-0.5 text-[10.5px]" />
                    ) : (
                      <div className={cn('num text-[11.5px] font-bold', a[key] ? 'text-brand-800' : 'text-ink-500')}>{a[key] ? dShort(a[key]) : '—'}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {!rows.length ? <div className="py-8 text-center text-[13px] text-ink-600">조건에 맞는 수급자가 없습니다.</div> : null}
        </div>

        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          건강검진·예방접종 기록은 평가 지표의 증빙으로 쓰입니다. 직원 인권교육은{' '}
          <button onClick={() => go('edu')} className="font-semibold text-brand-700 hover:underline">
            교육일지
          </button>
          에서, 계약의사 진료·투약은 3-1 간호기록에서 관리합니다.
        </div>
      </Card>

      <div className="mt-3">
        <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
          수급자·검진기관은 모두 가상(김영수 등 9명, 한빛요양병원)입니다. 실제 운영에서는 검진 결과지를 스캔해 10-11 평가 서류의 증빙 보관함에 함께
          올려 두면 평가 때 바로 제출할 수 있습니다.
        </Banner>
      </div>
    </>
  )
}

/* ────────────────────────────────────────────────────────────
 * 1-7 두 번째 탭 — 입소 전 건강검진 · 입소 시 인권보호지침
 *  · 「노인복지법」과 장기요양급여 제공기준에 따라 입소 전 건강검진(결핵검진 포함)
 *    결과를 확인하고, 입소할 때 노인인권보호지침을 교부·설명한 뒤 확인을 받는다.
 *  · 두 탭 모두 같은 연도·수급자 기준이고, [수정]으로만 기록한다.
 * ──────────────────────────────────────────────────────────── */

function AnnualTabs({
  tab,
  setTab,
  counts,
}: {
  tab: 'annual' | 'preadm' | 'recovery'
  setTab: (t: 'annual' | 'preadm' | 'recovery') => void
  counts: { exam: number; rights: number; total: number }
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
      <button onClick={() => setTab('annual')} className={cn('tab', tab === 'annual' && 'tab-active')}>
        연간 현황
        <span className="num ml-1 text-[11.5px] opacity-60">
          검진 {counts.exam}/{counts.total}
        </span>
      </button>
      <button onClick={() => setTab('preadm')} className={cn('tab', tab === 'preadm' && 'tab-active')}>
        입소 전 건강검진 · 인권보호지침
      </button>
      <button onClick={() => setTab('recovery')} className={cn('tab', tab === 'recovery' && 'tab-active')} title="1-11 수급자 호전현황(관절·욕창)을 이 화면으로 합쳤습니다">
        관절 · 욕창 호전현황
      </button>
      <span className="ml-auto hidden pr-1 text-[12px] text-ink-600 sm:inline">수급자 1명 × 연도 1행 · 호전현황은 기록 단위</span>
    </div>
  )
}

const blankPreadm = (rid: string): PreAdmission => ({
  rid,
  examDate: '',
  examOrg: '',
  tbDate: '',
  tbResult: '미실시',
  result: '미실시',
  rightsDate: '',
  rightsBy: '직1',
  rightsSigned: false,
  guardianName: '',
  memo: '',
})

const PREADM_RESULT = ['정상', '유소견', '미실시']


/* ────────────────────────────────────────────────────────────
 * 관절 · 욕창 호전현황 — 예전 1-11 화면을 1-7 안의 탭으로 합쳤다.
 *  · 욕창: 3-2에서 주 단위로 남긴 단계(8주)를 그대로 읽어 호전·악화를 표시한다.
 *  · 관절: 통증 정도(0~10)·관절가동범위(ROM)·치료 횟수를 기록으로 남기고 변화를 본다.
 *  · 표에서 바로 추가·삭제하며, 같은 값을 두 번 적지 않는다.
 * ──────────────────────────────────────────────────────────── */

const STAGE_NUM: Record<string, number> = {
  없음: 0,
  '1단계(발적)': 1,
  '2단계(부분결손)': 2,
  '3단계(전층결손)': 3,
  '4단계(심부조직손상)': 4,
  '심부조직손상 의심': 4,
}
const JOINT_AREAS = ['어깨', '팔꿈치', '손목·손가락', '고관절', '무릎', '발목', '허리']
const STAGES = ['없음', '1단계(발적)', '2단계(부분결손)', '3단계(전층결손)', '4단계(심부조직손상)']

function RecoveryScreen({ tab, setTab }: { tab: 'annual' | 'preadm' | 'recovery'; setTab: (t: 'annual' | 'preadm' | 'recovery') => void }) {
  const { state, update, setFlash, today, go, setRid } = useStore()
  const residents = state.residents
  const [draft, setDraft] = useState<{ rid: string; kind: '관절' | '욕창'; date: string; area: string; pain: string; rom: string; stage: string; note: string }>({
    rid: residents[0]?.id ?? '어1',
    kind: '관절',
    date: today,
    area: '무릎',
    pain: '',
    rom: '',
    stage: '없음',
    note: '',
  })
  /* 기관(조직)별로 같은 기록이 여러 벌 들어 있어 같은 내용은 한 번만 보여 준다 */
  const seen = new Set<string>()
  const list = (state.records['m-1-11'] ?? []).filter((rec) => {
    const v = rec.values
    const k = [v.date, v.rid, v.kind, v.area, v.pain, v.rom, v.stage, v.joint, v.pressure, v.note].join('|')
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  const jointRows = list.filter((r) => (r.values.kind ?? '관절') === '관절').sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))

  /* 욕창 — 최근 8주 주간 기록에서 처음·마지막 단계 */
  const POS_TIMES = ['08', '10', '12', '14', '16', '18', '20', '22']
  const rateOf = (w?: NurseWeek) => {
    const cells = w?.cells
    if (!cells) return null
    const days = Object.keys(cells)
    let done = 0
    days.forEach((d) => POS_TIMES.forEach((t) => {
      if (cells[d]?.[`pos_${t}`]) done += 1
    }))
    const goal = days.length * POS_TIMES.length
    return goal ? Math.round((done / goal) * 100) : null
  }
  const woundRows = residents
    .map((r) => {
      const weeks = Object.keys(state.nurseWeek ?? {})
        .filter((k) => k.startsWith(`${r.id}|`))
        .map((k) => ({ k, w: state.nurseWeek[k] }))
        .filter((x) => x.w?.pressure?.stage)
        .sort((a, b) => a.k.localeCompare(b.k))
        .slice(-8)
      if (!weeks.length) return null
      const first = weeks[0].w.pressure!
      const last = weeks[weeks.length - 1].w.pressure!
      const d = (STAGE_NUM[last.stage] ?? 0) - (STAGE_NUM[first.stage] ?? 0)
      return { r, first, last, d, lastKey: weeks[weeks.length - 1].k.split('|')[1], rate: rateOf(weeks[weeks.length - 1].w), weeks: weeks.length }
    })
    .filter(Boolean) as {
    r: (typeof residents)[number]
    first: { stage: string; site: string; tool: string }
    last: { stage: string; site: string; tool: string }
    d: number
    lastKey: string
    rate: number | null
    weeks: number
  }[]

  const add = () => {
    if (draft.kind === '관절' && !draft.pain && !draft.rom) {
      setFlash('관절 기록은 통증 정도나 관절가동범위(ROM) 중 하나를 적어 주세요.')
      return
    }
    update((d) => {
      const arr = d.records['m-1-11'] ?? []
      d.records['m-1-11'] = [
        {
          id: `j-${Date.now()}`,
          rid: draft.rid,
          values: {
            kind: draft.kind,
            date: draft.date,
            area: draft.area,
            pain: draft.pain,
            rom: draft.rom,
            stage: draft.kind === '욕창' ? draft.stage : '',
            note: draft.note,
          },
        },
        ...arr,
      ]
    })
    setFlash(`${draft.rid} ${draft.kind} 기록을 추가했습니다.`)
    setDraft((x) => ({ ...x, pain: '', rom: '', note: '' }))
  }
  const del = (id: string) => {
    update((d) => {
      d.records['m-1-11'] = (d.records['m-1-11'] ?? []).filter((x) => x.id !== id)
    })
    setFlash('기록을 삭제했습니다.')
  }

  const nameOf = (rid?: string) => residents.find((r) => r.id === rid)?.name ?? rid ?? ''

  return (
    <>
      <PageHead
        no="1-7"
        title="수급자 연간 현황"
        desc="연간 건강검진·예방접종·인권 교육과 함께, 관절·욕창 호전현황을 같은 화면에서 봅니다. 욕창은 12-8 주간 기록에서 자동으로 가져오고, 관절은 통증·가동범위를 기록으로 남깁니다."
        actions={
          <Btn onClick={() => go('m-3-3')} title="12-9 욕창예방·욕창간호 기록조회(8주 추이 그래프)">
            <Icon.doc className="h-4 w-4" /> 욕창 추이(3-3)
          </Btn>
        }
      />
      <AnnualTabs tab={tab} setTab={setTab} counts={{ exam: 0, rights: 0, total: residents.length }} />

      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <Stat label="욕창 기록 수급자" value={woundRows.length} unit={`/${residents.length}명`} tone={woundRows.length ? 'brand' : 'gray'} />
        <Stat label="욕창 호전" value={woundRows.filter((w) => w.d < 0).length} unit="명" tone="brand" />
        <Stat label="관절 기록" value={jointRows.length} unit="건" tone={jointRows.length ? 'brand' : 'gray'} />
      </div>

      <Card className="mb-3">
        <CardHead
          title="욕창 호전현황"
          sub="12-8 욕창예방 관리의 주간 단계 기록(최근 8주)을 그대로 읽습니다 — 첫 기록과 최근 기록을 비교합니다."
          icon={<Icon.history />}
          right={<Badge tone={woundRows.some((w) => w.d < 0) ? 'brand' : 'gray'}>호전 {woundRows.filter((w) => w.d < 0).length}명</Badge>}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-ink-50 text-ink-700">
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">수급자</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">부위</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">첫 기록 단계</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">최근 단계</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">변화</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">사용 도구</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">최근 8주 체위변경</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">최근 기록일</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">추이</th>
              </tr>
            </thead>
            <tbody>
              {woundRows.length ? (
                woundRows.map(({ r, first, last, d, lastKey, rate, weeks }) => (
                  <tr key={r.id}>
                    <td className="border border-ink-200 px-2 py-1 font-semibold text-ink-800">{r.name}</td>
                    <td className="border border-ink-200 px-2 py-1">{last.site || first.site || '—'}</td>
                    <td className="border border-ink-200 px-2 py-1">{first.stage}</td>
                    <td className="border border-ink-200 px-2 py-1 font-semibold">{last.stage}</td>
                    <td className="border border-ink-200 px-2 py-1">
                      <Badge tone={d < 0 ? 'brand' : d > 0 ? 'danger' : 'gray'}>{d < 0 ? `호전 ${-d}단계` : d > 0 ? `악화 ${d}단계` : '유지'}</Badge>
                    </td>
                    <td className="border border-ink-200 px-2 py-1">{last.tool || '—'}</td>
                    <td className="border border-ink-200 px-2 py-1">
                      {rate === null ? (
                        <span className="text-ink-500">—</span>
                      ) : (
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-ink-100">
                            <span className={cn('block h-full rounded-full', rate >= 90 ? 'bg-brand-500' : 'bg-warn-400')} style={{ width: `${rate}%` }} />
                          </span>
                          <span className={cn('num text-[11.5px] font-bold', rate >= 90 ? 'text-brand-700' : 'text-warn-700')}>{rate}%</span>
                          <span className="text-[11px] text-ink-600">{weeks}주</span>
                        </span>
                      )}
                    </td>
                    <td className="border border-ink-200 px-2 py-1 num">{lastKey}</td>
                    <td className="border border-ink-200 px-2 py-1">
                      <button
                        onClick={() => {
                          setRid(r.id)
                          go('m-3-3')
                        }}
                        className="text-[11.5px] font-bold text-brand-700 underline decoration-dotted hover:text-brand-800"
                      >
                        8주 추이
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="border border-ink-200 px-2 py-3 text-center text-ink-600">
                    욕창 단계 기록이 없습니다 — 12-8 욕창예방 관리에서 주 1회 기록하면 여기에 자동으로 모입니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHead title="관절 호전현황" sub="통증 정도(0~10)·관절가동범위(ROM)·치료 횟수를 날짜별로 남기고 변화를 봅니다." icon={<Icon.check />} right={<Badge tone={jointRows.length ? 'brand' : 'gray'}>{jointRows.length}건</Badge>} />
        <div className="grid gap-1.5 border-b border-ink-100 bg-ink-50/60 p-3 sm:grid-cols-2 xl:grid-cols-7">
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">수급자</span>
            <Sel value={draft.rid} onChange={(v) => setDraft((d) => ({ ...d, rid: v }))} options={residents.map((r) => ({ value: r.id, label: `${r.name} (${r.id})` }))} />
          </label>
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">구분</span>
            <Sel value={draft.kind} onChange={(v) => setDraft((d) => ({ ...d, kind: v as '관절' | '욕창' }))} options={[{ value: '관절', label: '관절' }, { value: '욕창', label: '욕창' }]} />
          </label>
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">날짜</span>
            <Inp type="date" value={draft.date} onChange={(v) => setDraft((d) => ({ ...d, date: v }))} />
          </label>
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">부위</span>
            <Sel value={draft.area} onChange={(v) => setDraft((d) => ({ ...d, area: v }))} options={JOINT_AREAS.map((a) => ({ value: a, label: a }))} />
          </label>
          {draft.kind === '관절' ? (
            <>
              <label className="grid gap-[3px]">
                <span className="text-[11.5px] font-bold text-ink-700">통증(0~10)</span>
                <Inp value={draft.pain} onChange={(v) => setDraft((d) => ({ ...d, pain: v.replace(/[^0-9]/g, '') }))} placeholder="4" />
              </label>
              <label className="grid gap-[3px]">
                <span className="text-[11.5px] font-bold text-ink-700">ROM(°)</span>
                <Inp value={draft.rom} onChange={(v) => setDraft((d) => ({ ...d, rom: v.replace(/[^0-9]/g, '') }))} placeholder="110" />
              </label>
            </>
          ) : (
            <label className="grid gap-[3px]">
              <span className="text-[11.5px] font-bold text-ink-700">단계</span>
              <Sel value={draft.stage} onChange={(v) => setDraft((d) => ({ ...d, stage: v }))} options={STAGES.map((x) => ({ value: x, label: x }))} />
            </label>
          )}
          <div className="flex items-end">
            <Btn variant="primary" onClick={add} className="w-full">
              <Icon.plus className="h-3.5 w-3.5" /> 기록 추가
            </Btn>
          </div>
          <label className="grid gap-[3px] sm:col-span-2 xl:col-span-7">
            <span className="text-[11.5px] font-bold text-ink-700">메모</span>
            <Inp value={draft.note} onChange={(v) => setDraft((d) => ({ ...d, note: v }))} placeholder="예) 물리치료 주 2회 후 무릎 굴곡 통증 감소" />
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-ink-50 text-ink-700">
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">날짜</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">수급자</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">구분</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">부위</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">통증 / ROM</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">욕창 단계</th>
                <th className="border border-ink-200 px-2 py-1 text-left font-bold">메모</th>
                <th className="border border-ink-200 px-2 py-1 text-center font-bold">삭제</th>
              </tr>
            </thead>
            <tbody>
              {list.length ? (
                list
                  .slice()
                  .sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))
                  .map((r) => (
                    <tr key={r.id}>
                      <td className="border border-ink-200 px-2 py-1 num">{r.values.date}</td>
                      <td className="border border-ink-200 px-2 py-1 font-semibold">{nameOf(r.rid) || r.values.name || '—'}</td>
                      <td className="border border-ink-200 px-2 py-1">
                        {r.values.kind || (r.values.joint ? '관절' : r.values.pressure ? '욕창' : '관절')}
                      </td>
                      <td className="border border-ink-200 px-2 py-1">{r.values.area || r.values.joint || r.values.pressure || '—'}</td>
                      <td className="border border-ink-200 px-2 py-1">
                        {r.values.pain ? `통증 ${r.values.pain}` : ''}
                        {r.values.pain && r.values.rom ? ' · ' : ''}
                        {r.values.rom ? `ROM ${r.values.rom}°` : ''}
                        {!r.values.pain && !r.values.rom ? '—' : ''}
                      </td>
                      <td className="border border-ink-200 px-2 py-1">{r.values.stage || r.values.change || '—'}</td>
                      <td className="border border-ink-200 px-2 py-1">{r.values.note || (r.values.joint || r.values.pressure ? '' : '—') || (r.values.change === '호전' ? '호전' : '—')}</td>
                      <td className="border border-ink-200 px-1 py-1 text-center">
                        <button onClick={() => del(r.id)} className="rounded px-1.5 text-[12px] font-bold text-danger-600 hover:bg-danger-50" aria-label="기록 삭제">
                          삭제
                        </button>
                      </td>
                    </tr>
                  ))
              ) : (
                <tr>
                  <td colSpan={8} className="border border-ink-200 px-2 py-3 text-center text-ink-600">
                    아직 기록이 없습니다 — 위에서 수급자·부위·통증(또는 ROM)을 적고 [기록 추가]를 누르면 여기에 쌓입니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="mt-3 rounded-xl border border-ink-200 bg-ink-50 px-3 py-2 text-[12px] text-ink-700">
        예전 1-11 수급자 호전현황(관절, 욕창)을 이 화면의 탭으로 합쳤습니다 — 같은 내용을 두 메뉴에서 적지 않습니다.
      </div>
    </>
  )
}

function PreadmScreen({ tab, setTab }: { tab: 'annual' | 'preadm' | 'recovery'; setTab: (t: 'annual' | 'preadm' | 'recovery') => void }) {
  const { state, update, setFlash, printDoc, today, go, setRid } = useStore()
  const gate = useEditGate()
  const [draft, setDraft] = useState<Record<string, PreAdmission> | null>(null)
  const canWrite = access(state, 'm-1-7').canWrite
  const residents = state.residents
  const all = draft ?? state.preadm ?? {}
  const rec = (rid: string): PreAdmission => all[rid] ?? blankPreadm(rid)

  const sum = useMemo(() => {
    const n = residents.length
    const exam = residents.filter((r) => {
      const a = rec(r.id)
      return a.examDate && a.result !== '미실시'
    }).length
    const tb = residents.filter((r) => {
      const a = rec(r.id)
      return a.tbDate && a.tbResult !== '미실시'
    }).length
    const rights = residents.filter((r) => {
      const a = rec(r.id)
      return a.rightsDate && a.rightsSigned
    }).length
    return { n, exam, tb, rights }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [residents, all])

  const begin = () => {
    setDraft({ ...(state.preadm ?? {}) })
    gate.begin()
  }
  const save = () => {
    if (!draft) return
    update((d) => {
      d.preadm = { ...(d.preadm ?? {}), ...draft }
    })
    gate.save()
    setDraft(null)
    setFlash('입소 전 건강검진·인권보호지침 기록을 저장했습니다.')
  }
  const cancel = () => {
    gate.cancel()
    setDraft(null)
  }
  const patch = (rid: string, p: Partial<PreAdmission>) => {
    if (!draft) return
    setDraft({ ...draft, [rid]: { ...(draft[rid] ?? blankPreadm(rid)), ...p } })
  }

  const print = () =>
    printDoc(
      <PrintPage title="입소 전 건강검진·인권보호지침 확인 대장" sub={`${state.orgInfo.name} · ${today.slice(0, 4)}년`} wide seal={['org']}>
        <table className="w-full border-collapse text-[8.8px]">
          <thead>
            <tr>
              {['연번', '수급자', '등급', '입소일', '검진일', '검진기관', '결핵검진일', '검진결과', '인권지침 교부일', '교부자', '확인'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {residents.map((r, i) => {
              const a = rec(r.id)
              return (
                <tr key={r.id}>
                  <td className="num border border-neutral-500 px-1 py-1">{i + 1}</td>
                  <td className="border border-neutral-500 px-1 py-1">{r.name}</td>
                  <td className="border border-neutral-500 px-1 py-1">{r.grade}</td>
                  <td className="num border border-neutral-500 px-1 py-1">{r.admitDate}</td>
                  <td className="num border border-neutral-500 px-1 py-1">{a.examDate || '미실시'}</td>
                  <td className="border border-neutral-500 px-1 py-1">{a.examOrg || '-'}</td>
                  <td className="num border border-neutral-500 px-1 py-1">{a.tbDate || '미실시'}</td>
                  <td className="border border-neutral-500 px-1 py-1">{a.result || '미실시'}</td>
                  <td className="num border border-neutral-500 px-1 py-1">{a.rightsDate || '미교부'}</td>
                  <td className="border border-neutral-500 px-1 py-1">{state.staff.find((s) => s.id === a.rightsBy)?.name ?? a.rightsBy}</td>
                  <td className="border border-neutral-500 px-1 py-1 text-center">{a.rightsSigned ? '확인' : '미확인'}</td>
                </tr>
              )
            })}
            <tr>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1 text-center font-bold" colSpan={4}>
                실시율
              </td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" colSpan={2}>
                건강검진 {sum.exam}/{sum.n}
              </td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" colSpan={2}>
                결핵검진 {sum.tb}/{sum.n}
              </td>
              <td className="border border-neutral-500 bg-neutral-100 px-1 py-1" colSpan={3}>
                인권보호지침 교부·확인 {sum.rights}/{sum.n}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-[8.4px] leading-relaxed">
          · 입소 전 건강검진은 결핵검진을 포함하며, 검진 결과지는 개인 편철 서류(1-1 제공문서)에 함께 보관합니다.
          <br />· 노인인권보호지침은 입소 시 수급자·보호자에게 교부하고 설명한 뒤 확인을 받습니다.
          <br />· 모든 값은 시제품의 가상 데이터입니다.
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="1-7"
        title="수급자 연간 현황"
        desc="입소 전 건강검진(결핵검진 포함)과 입소 시 노인인권보호지침 교부·확인을 수급자별로 관리합니다."
        actions={
          <>
            <Btn onClick={() => go('binder')} title="1-1 개인 편철 — 검진 결과지·인권보호지침 교부 확인서 보관">
              <Icon.doc className="h-4 w-4" /> 1-1 개인 편철
            </Btn>
            <Btn onClick={() => go('evalPrep')} title="10-11 평가 서류 — 지표별 준비자료">
              <Icon.check className="h-4 w-4" /> 10-11 평가
            </Btn>
            <Btn variant="primary" onClick={print}>
              <Icon.print className="h-4 w-4" /> 확인 대장 출력
            </Btn>
          </>
        }
      />
      <AnnualTabs tab={tab} setTab={setTab} counts={{ exam: sum.exam, rights: sum.rights, total: sum.n }} />

      <DocToolbar
        editing={gate.editing}
        hasData={residents.some((r) => rec(r.id).examDate || rec(r.id).rightsDate)}
        onEdit={begin}
        onSave={save}
        onCancel={cancel}
        onPrint={print}
        editable={canWrite}
        lockReason="입소 전 건강검진·인권보호지침 기록은 사회복지사·시설장·대표만 작성할 수 있습니다."
        meta={<span>{sum.n}명 · 입소 시 확인</span>}
      />

      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <Stat label="입소 전 건강검진" value={sum.exam} unit={`/${sum.n}명`} tone={sum.exam >= sum.n ? 'brand' : 'warn'} />
        <Stat label="결핵검진" value={sum.tb} unit={`/${sum.n}명`} tone={sum.tb >= sum.n ? 'brand' : 'warn'} />
        <Stat label="인권보호지침 확인" value={sum.rights} unit={`/${sum.n}명`} tone={sum.rights >= sum.n ? 'brand' : 'warn'} />
      </div>

      <Card>
        <CardHead
          title="입소 전 건강검진 · 인권보호지침"
          sub={gate.editing ? '칸을 눌러 일자·결과를 입력합니다' : '조회 중입니다. [수정]을 누르면 입력할 수 있습니다'}
          icon={<Icon.doc />}
          right={<Badge tone={sum.exam >= sum.n && sum.rights >= sum.n ? 'brand' : 'warn'}>검진 {Math.round((sum.exam / Math.max(1, sum.n)) * 100)}% · 확인 {Math.round((sum.rights / Math.max(1, sum.n)) * 100)}%</Badge>}
        />
        <FormGate editing={gate.editing} className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12px] text-ink-700">
                <th className="w-[118px] px-2 py-2 font-semibold">수급자</th>
                <th className="w-[84px] px-2 py-2 font-semibold">입소일</th>
                <th className="w-[146px] px-2 py-2 font-semibold">입소 전 건강검진</th>
                <th className="w-[104px] px-2 py-2 font-semibold">결핵검진일</th>
                <th className="w-[106px] px-2 py-2 font-semibold">검진 결과</th>
                <th className="w-[150px] px-2 py-2 font-semibold">인권보호지침 교부</th>
                <th className="w-[80px] px-2 py-2 text-center font-semibold">확인</th>
                <th className="px-2 py-2 font-semibold">비고</th>
              </tr>
            </thead>
            <tbody>
              {residents.map((r) => {
                const a = rec(r.id)
                return (
                  <tr key={r.id} className="border-b border-ink-100 align-top">
                    <td className="px-2 py-2">
                      {/* 조회 모드에서도 개인 편철로 넘어갈 수 있게 링크(role=link)로 둔다 —
                       *  <button>은 FormGate의 disabled fieldset에 가려 눌리지 않는다 */}
                      <span
                        role="link"
                        tabIndex={0}
                        onClick={() => {
                          setRid(r.id)
                          go('binder')
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            setRid(r.id)
                            go('binder')
                          }
                        }}
                        className="cursor-pointer text-[13.5px] font-bold text-ink-800 underline decoration-dotted decoration-ink-300 underline-offset-2 hover:text-brand-700"
                        title={`${r.name} 개인 편철(1-1) 열기 — 검진 결과지·교부 확인서 보관`}
                      >
                        {r.name}
                      </span>
                      <div className="text-[11.5px] text-ink-600">
                        {r.grade} · {r.room.split(' ')[0]}
                      </div>
                    </td>
                    <td className="num px-2 py-2 text-[12.5px] text-ink-800">{r.admitDate.slice(2)}</td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <div className="flex flex-wrap gap-1">
                          <Inp type="date" value={a.examDate} onChange={(v) => patch(r.id, { examDate: v })} className="w-[118px] px-1 py-1 text-[11.5px]" />
                          <Inp value={a.examOrg} onChange={(v) => patch(r.id, { examOrg: v })} placeholder="검진기관" className="w-[88px] px-1 py-1 text-[11.5px]" />
                        </div>
                      ) : (
                        <>
                          <span className="num text-[12.5px] font-semibold text-ink-700">{a.examDate || <span className="text-ink-500">미실시</span>}</span>
                          <div className="truncate text-[11.5px] text-ink-600">{a.examOrg || '—'}</div>
                        </>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <Inp type="date" value={a.tbDate} onChange={(v) => patch(r.id, { tbDate: v })} className="w-[118px] px-1 py-1 text-[11.5px]" />
                      ) : (
                        <span className="num text-[12.5px] text-ink-700">{a.tbDate || <span className="text-ink-500">미실시</span>}</span>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <InlinePick
                          ariaLabel="검진 결과"
                          className="justify-start"
                          options={PREADM_RESULT.map((x) => ({ value: x, label: x, tone: x === '유소견' ? 'off' : undefined }))}
                          value={a.result}
                          onPick={(v) => patch(r.id, { result: v || '미실시' })}
                        />
                      ) : (
                        <Badge tone={a.result === '정상' ? 'brand' : a.result === '유소견' ? 'warn' : 'gray'}>{a.result || '미실시'}</Badge>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <div className="flex flex-wrap gap-1">
                          <Inp type="date" value={a.rightsDate} onChange={(v) => patch(r.id, { rightsDate: v })} className="w-[118px] px-1 py-1 text-[11.5px]" />
                          <Sel
                            value={a.rightsBy}
                            onChange={(v) => patch(r.id, { rightsBy: v })}
                            options={state.staff.map((s) => ({ value: s.id, label: s.name }))}
                            className="px-1 py-1 text-[12px]"
                          />
                        </div>
                      ) : (
                        <>
                          <span className="num text-[12.5px] text-ink-700">{a.rightsDate || <span className="text-ink-500">미교부</span>}</span>
                          <div className="truncate text-[11.5px] text-ink-600">{state.staff.find((s) => s.id === a.rightsBy)?.name ?? a.rightsBy}</div>
                        </>
                      )}
                    </td>
                    <td className="px-2 py-1 text-center">
                      <button
                        type="button"
                        disabled={!gate.editing}
                        onClick={() => patch(r.id, { rightsSigned: !a.rightsSigned })}
                        className={cn(
                          'rounded-lg border px-2 py-1 text-[11.5px] font-bold transition',
                          a.rightsSigned ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600',
                          !gate.editing && 'cursor-default',
                        )}
                      >
                        {a.rightsSigned ? '확인' : '미확인'}
                      </button>
                    </td>
                    <td className="px-2 py-1">
                      {gate.editing ? (
                        <Inp value={a.memo} onChange={(v) => patch(r.id, { memo: v })} placeholder="비고" className="px-1 py-1 text-[11.5px]" />
                      ) : (
                        <span className="line-clamp-2 text-[12px] leading-snug text-ink-700" title={a.memo}>
                          {a.memo || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </FormGate>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          입소 전 건강검진은 결핵검진을 포함해 확인하고, 결과지는 1-1 제공문서(개인 편철)에 함께 보관합니다. 인권보호지침은 교부·설명 후
          수급자·보호자 확인을 받습니다.
        </div>
      </Card>

      <EditFooterBar editing={gate.editing} onSave={save} onCancel={cancel} summary={<>검진 {sum.exam} · 확인 {sum.rights} / {sum.n}</>} />

      <div className="mt-3">
        <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
          수급자·검진기관은 모두 가상(김영수 등 9명, 한빛요양병원)입니다. 실제 운영에서는 검진 결과지와 인권보호지침 확인서를 스캔해 10-11 증빙
          보관함에 함께 올려 두면 평가 때 바로 제출할 수 있습니다.
        </Banner>
      </div>
    </>
  )
}
