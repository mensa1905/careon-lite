import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Area, Badge, Btn, Field, Icon, Inp, Modal, Pick } from './ui'
import { FACILITY_TYPES, MEMBER_STATUS_TONE, PLAN_TONE, facilityText, memberNoText, memberOrdinal, seedOps } from '../data/hq'
import { orgCodeText } from '../lib/orgs'
import { cn } from '../lib/cn'
import type { FacilityType, MemberOrg, MemberPlan, MemberStatus } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * HQ-2 회원사 관리 — 1,000곳을 한 화면에서 다루는 목록
 *  · 검색(기관명·기관기호·대표자·연락처) + 운영 상태·급여 유형·요금제·경고 필터
 *  · 정렬 · 페이지당 20/50/100건 페이지네이션(1,000건 DOM 렌더 금지)
 *  · 체크박스 다중 선택 → 일괄 상태 변경 · 공지 발송 · 정산 대상 지정
 * ──────────────────────────────────────────────────────────── */

export type AlertKey = '전체' | 'storage' | 'backup' | 'stale' | 'unpaid'
export type BulkKind = 'status' | 'notice'

export interface MemberFilterPreset {
  status?: MemberOrg['status'] | '전체'
  alert?: AlertKey
}

interface Props {
  members: MemberOrg[]
  benchmarkOn: boolean
  unpaidIds: Set<string>
  ticketsOf: (id: string) => number
  preset?: MemberFilterPreset | null
  onToggleBench: (v: boolean) => void
  onResetBench: () => void
  onDetail: (m: MemberOrg) => void
  onRemote: (m: MemberOrg) => void
  onApprove: (m: MemberOrg) => void
  onStatus: (m: MemberOrg, s: MemberStatus) => void
  onBulkStatus: (ids: string[], s: MemberStatus) => void
  onBulkNotice: (ids: string[], title: string, body: string) => void
  onBulkBilling: (ids: string[]) => void
}

const STATUSES: MemberOrg['status'][] = ['활성', '승인대기', '이용정지', '해지']
const PLANS: MemberPlan[] = ['스탠다드', '베이직', '체험']

const ALERTS: { key: AlertKey; label: string }[] = [
  { key: '전체', label: '경고 전체' },
  { key: 'unpaid', label: '미납' },
  { key: 'storage', label: '용량 90%↑' },
  { key: 'backup', label: '백업 지연' },
  { key: 'stale', label: '14일 미접속' },
]

type SortKey = 'no' | 'name' | 'residents' | 'eval' | 'storage' | 'access' | 'status'

const storagePct = (m: MemberOrg): number => {
  const o = m.ops ?? seedOps(m)
  return Math.round((o.storageUsedMb / Math.max(1, o.storageLimitMb)) * 100)
}

const isStale = (m: MemberOrg): boolean => {
  if (m.status !== '활성' || m.lastAccess === '—') return false
  const day = m.lastAccess.slice(0, 10)
  const t = new Date(day + 'T00:00:00').getTime()
  if (Number.isNaN(t)) return false
  return Date.now() - t > 14 * 86400000
}

const HAY = (m: MemberOrg): string =>
  [
    m.name,
    m.ceo,
    m.contact,
    m.phone,
    m.email,
    memberNoText(m.memberNo),
    ...(m.orgs ?? []).flatMap((o) => [o.name, o.code, orgCodeText(o.code)]),
  ]
    .join(' ')
    .toLowerCase()

/** 공용 페이지 이동 — 정산 화면도 같이 쓴다 */
export function Pager({
  page,
  pageCount,
  total,
  from,
  to,
  onPage,
  right,
}: {
  page: number
  pageCount: number
  total: number
  from: number
  to: number
  onPage: (p: number) => void
  right?: ReactNode
}) {
  const nums: (number | '…')[] = []
  const push = (v: number | '…') => nums.push(v)
  const span = 1
  for (let p = 1; p <= pageCount; p++) {
    if (p === 1 || p === pageCount || (p >= page - span && p <= page + span)) push(p)
    else if (nums[nums.length - 1] !== '…') push('…')
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-100 px-3 py-2">
      <span className="num text-[12px] text-ink-700">
        전체 <b className="text-ink-800">{total.toLocaleString('ko-KR')}</b>건 중 {from.toLocaleString('ko-KR')}–{to.toLocaleString('ko-KR')}
      </span>
      <div className="ml-auto flex items-center gap-0.5">
        <button
          onClick={() => onPage(1)}
          disabled={page <= 1}
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 disabled:opacity-30"
          title="처음"
        >
          <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
          <Icon.chevron className="-ml-2 h-3.5 w-3.5 rotate-180" />
        </button>
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 disabled:opacity-30"
          title="이전"
        >
          <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
        </button>
        {nums.map((n, i) =>
          n === '…' ? (
            <span key={`e${i}`} className="px-1 text-[12px] text-ink-600">
              …
            </span>
          ) : (
            <button
              key={n}
              onClick={() => onPage(n)}
              className={cn(
                'num h-7 min-w-7 rounded-lg border px-1.5 text-[12px] font-bold',
                n === page ? 'border-hq-500 bg-hq-600 text-white' : 'border-ink-200 bg-white text-ink-800 hover:bg-ink-50',
              )}
            >
              {n}
            </button>
          ),
        )}
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount}
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 disabled:opacity-30"
          title="다음"
        >
          <Icon.chevron className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => onPage(pageCount)}
          disabled={page >= pageCount}
          className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 bg-white text-ink-700 disabled:opacity-30"
          title="끝"
        >
          <Icon.chevron className="h-3.5 w-3.5" />
          <Icon.chevron className="-ml-2 h-3.5 w-3.5" />
        </button>
      </div>
      {right}
    </div>
  )
}

export function HqMembers(props: Props) {
  const { members, benchmarkOn, unpaidIds, ticketsOf, preset } = props
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'전체' | MemberOrg['status']>(preset?.status ?? '전체')
  const [type, setType] = useState<'전체' | FacilityType>('전체')
  const [plan, setPlan] = useState<'전체' | MemberPlan>('전체')
  const [alert, setAlert] = useState<AlertKey>(preset?.alert ?? '전체')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'no', dir: 1 })
  const [pageSize, setPageSize] = useState(20)
  const [page, setPage] = useState(1)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [bulkStatus, setBulkStatus] = useState<MemberStatus>('이용정지')
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [noticeTitle, setNoticeTitle] = useState('')
  const [noticeBody, setNoticeBody] = useState('')

  /* 선택한 회원사가 목록에서 사라져도(필터 변경) id 는 유지 — 일괄 조치 대상은 명확히 표시한다 */
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = members.filter((m) => {
      if (status !== '전체' && m.status !== status) return false
      if (type !== '전체' && !m.facilityTypes.includes(type)) return false
      if (plan !== '전체' && m.plan !== plan) return false
      if (alert === 'storage' && storagePct(m) < 90) return false
      if (alert === 'backup' && (m.ops?.backup ?? '정상') === '정상') return false
      if (alert === 'stale' && !isStale(m)) return false
      if (alert === 'unpaid' && !unpaidIds.has(m.id)) return false
      if (needle && !HAY(m).includes(needle)) return false
      return true
    })
    const dir = sort.dir
    const storage = new Map(list.map((m) => [m.id, storagePct(m)]))
    return list.sort((a, b) => {
      let d = 0
      if (sort.key === 'no') d = (a.memberNo || 0) - (b.memberNo || 0)
      else if (sort.key === 'name') d = a.name.localeCompare(b.name, 'ko')
      else if (sort.key === 'residents') d = a.residents - b.residents
      else if (sort.key === 'eval') d = a.evalPct - b.evalPct
      else if (sort.key === 'storage') d = (storage.get(a.id) ?? 0) - (storage.get(b.id) ?? 0)
      else if (sort.key === 'access') d = String(a.lastAccess).localeCompare(String(b.lastAccess))
      else if (sort.key === 'status') d = a.status.localeCompare(b.status, 'ko')
      return d * dir
    })
  }, [members, q, status, type, plan, alert, unpaidIds, sort])

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const cur = Math.min(page, pageCount)
  const from = (cur - 1) * pageSize
  const slice = filtered.slice(from, from + pageSize)
  const selList = [...sel]
  const pageAllOn = slice.length > 0 && slice.every((m) => sel.has(m.id))

  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const togglePage = () =>
    setSel((s) => {
      const n = new Set(s)
      if (pageAllOn) slice.forEach((m) => n.delete(m.id))
      else slice.forEach((m) => n.add(m.id))
      return n
    })

  const sortHead = (key: SortKey, label: string, cls?: string) => (
    <th
      className={cn('cursor-pointer select-none', cls)}
      onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === 1 ? -1 : 1 }))}
      title="누르면 정렬"
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        <span className={cn('text-[10px]', sort.key === key ? 'text-hq-600' : 'text-ink-500')}>{sort.key === key ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span>
      </span>
    </th>
  )

  const chip = (on: boolean, extra?: string) =>
    cn(
      'rounded-lg border px-2 py-1 text-[12px] font-semibold',
      on ? 'border-hq-500 bg-hq-50 text-hq-800' : 'border-ink-200 bg-white text-ink-700',
      extra,
    )

  return (
    <div className="space-y-3">
      {/* 시뮬레이션 토글 */}
      <div
        className={cn(
          'flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2',
          benchmarkOn ? 'border-accent-300 bg-accent-50/70' : 'border-ink-200 bg-white',
        )}
      >
        <div className="flex w-full min-w-0 items-start gap-2 sm:w-auto sm:flex-1">
          <span className={cn('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg', benchmarkOn ? 'bg-accent-500 text-white' : 'bg-ink-100 text-ink-700')}>
            <Icon.grid className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-extrabold text-ink-900">
              1,000개 회원사 규모 시뮬레이션
              {benchmarkOn ? <Badge tone="blue">켜짐 · 가상 1,000곳</Badge> : <Badge tone="gray">꺼짐</Badge>}
            </div>
            <div className="text-[11.5px] leading-relaxed text-ink-700">
              켜면 가상 회원사 1,000곳이 목록·정산·대시보드에 합쳐집니다. 실제 회원사 자료와는 섞이지 않고, 저장본도 커지지 않습니다.
            </div>
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {benchmarkOn ? (
            <Btn size="sm" onClick={props.onResetBench} title="시뮬레이션에서 바꾼 상태·청구 처리를 모두 되돌립니다">
              <Icon.reset className="h-3.5 w-3.5" /> 시뮬레이션 초기화
            </Btn>
          ) : null}
          <button
            type="button"
            role="switch"
            aria-checked={benchmarkOn}
            aria-label="1,000개 회원사 시뮬레이션"
            data-bench-toggle
            onClick={() => {
              props.onToggleBench(!benchmarkOn)
              setSel(new Set())
            }}
            className={cn('relative h-6 w-11 shrink-0 rounded-full transition', benchmarkOn ? 'bg-accent-500' : 'bg-ink-300')}
          >
            <span className={cn('absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition', benchmarkOn ? 'left-[24px]' : 'left-[3px]')} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">전체 회원사</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-ink-900">
            {members.length.toLocaleString('ko-KR')}<span className="ml-0.5 text-[12px] font-semibold text-ink-600">곳</span>
          </div>
        </div>
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">활성</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-brand-700">
            {members.filter((m) => m.status === '활성').length.toLocaleString('ko-KR')}<span className="ml-0.5 text-[12px] font-semibold text-ink-600">곳</span>
          </div>
        </div>
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">승인 대기</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-warn-700">
            {members.filter((m) => m.status === '승인대기').length.toLocaleString('ko-KR')}<span className="ml-0.5 text-[12px] font-semibold text-ink-600">곳</span>
          </div>
        </div>
        <div className="rounded-xl border border-ink-200/70 bg-white px-3.5 py-2.5">
          <div className="text-[12.5px] font-semibold text-ink-600">이용 정지</div>
          <div className="num mt-0.5 text-[17px] font-bold leading-tight text-danger-600">
            {members.filter((m) => m.status === '이용정지').length.toLocaleString('ko-KR')}<span className="ml-0.5 text-[12px] font-semibold text-ink-600">곳</span>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-ink-200 bg-white">
        {/* 검색 + 필터 */}
        <div className="space-y-1.5 border-b border-ink-100 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative min-w-[180px] flex-1 sm:max-w-[340px]">
              <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
              <input
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1) }}
                placeholder="기관명 · 기관기호 · 대표자 · 연락처"
                aria-label="회원사 검색"
                className="w-full rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-7 text-[13px] focus:border-hq-400 focus:outline-none"
              />
              {q ? (
                <button onClick={() => setQ('')} className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-ink-600 hover:bg-ink-100" aria-label="검색 지우기">
                  <Icon.close className="h-3 w-3" />
                </button>
              ) : null}
            </div>
            <span className="num text-[12px] text-ink-700">
              <b className="text-ink-800">{filtered.length.toLocaleString('ko-KR')}</b> / {members.length.toLocaleString('ko-KR')}곳
            </span>
            {q || status !== '전체' || type !== '전체' || plan !== '전체' || alert !== '전체' ? (
              <button
                onClick={() => {
                  setQ('')
                  setStatus('전체')
                  setType('전체')
                  setPlan('전체')
                  setAlert('전체')
                  setPage(1)
                }}
                className="ml-auto flex items-center gap-0.5 rounded-lg border border-ink-200 px-2 py-1 text-[11.5px] font-semibold text-ink-700 hover:bg-ink-50"
              >
                <Icon.reset className="h-3 w-3" /> 필터 초기화
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(['전체', ...STATUSES] as const).map((s) => (
              <button key={s} onClick={() => { setStatus(s); setPage(1) }} className={chip(status === s)}>
                {s}
                <span className="num ml-1 text-[11px] text-ink-600">
                  {s === '전체' ? members.length.toLocaleString('ko-KR') : members.filter((m) => m.status === s).length.toLocaleString('ko-KR')}
                </span>
              </button>
            ))}
            <span className="mx-1 hidden h-4 w-px bg-ink-200 sm:block" />
            {[{ value: '전체' as const, label: '유형 전체' }, ...FACILITY_TYPES.map((t) => ({ value: t.value, label: t.short }))].map((t) => (
              <button key={t.value} onClick={() => { setType(t.value); setPage(1) }} className={chip(type === t.value, 'text-[11.5px]')}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(['전체', ...PLANS] as const).map((p) => (
              <button key={p} onClick={() => { setPlan(p); setPage(1) }} className={chip(plan === p, 'text-[11.5px]')}>
                {p === '전체' ? '요금제 전체' : p}
                <span className="num ml-1 text-[11px] text-ink-600">
                  {p === '전체' ? '' : members.filter((m) => m.plan === p).length.toLocaleString('ko-KR')}
                </span>
              </button>
            ))}
            <span className="mx-1 hidden h-4 w-px bg-ink-200 sm:block" />
            {ALERTS.map((a) => (
              <button key={a.key} onClick={() => { setAlert(a.key); setPage(1) }} className={chip(alert === a.key, cn('text-[11.5px]', a.key !== '전체' && alert === a.key && 'border-danger-300 bg-danger-50 text-danger-700'))}>
                {a.key !== '전체' ? '⚠ ' : ''}
                {a.label}
              </button>
            ))}
            <div className="ml-auto flex items-center gap-1">
              <span className="text-[11.5px] text-ink-600">페이지당</span>
              {[20, 50, 100].map((n) => (
                <button key={n} onClick={() => { setPageSize(n); setPage(1) }} className={chip(pageSize === n, 'num text-[11.5px]')}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 모바일 카드 */}
        <div className="divide-y divide-ink-100 lg:hidden">
          {slice.map((m) => (
            <div key={m.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={sel.has(m.id)}
                  onChange={() => toggle(m.id)}
                  aria-label={`${m.name} 선택`}
                  className="h-3.5 w-3.5 accent-hq-600"
                />
                <b className="text-[13px] text-ink-900">{m.name}</b>
                <span className="num rounded bg-ink-100 px-1 py-[1px] text-[10.5px] font-bold text-ink-700">{memberNoText(m.memberNo)}</span>
                {m.primary ? <Badge tone="brand">{memberOrdinal(m.memberNo)}</Badge> : null}
                <Badge tone={MEMBER_STATUS_TONE[m.status]}>{m.status}</Badge>
                <Badge tone={PLAN_TONE[m.plan]}>{m.plan}</Badge>
              </div>
              <div className="mt-0.5 text-[11.5px] text-ink-700">
                {facilityText(m.facilityTypes)} · 입소 {m.residents} / 직원 {m.staffCount} · 평가 {m.evalPct}% · 저장 {storagePct(m)}%
              </div>
              <div className="text-[11px] text-ink-600">최근 접속 {m.lastAccess} · {m.phone}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                <Btn size="xs" onClick={() => props.onDetail(m)}>상세</Btn>
                <Btn
                  size="xs"
                  variant="primary"
                  disabled={m.status !== '활성' || m.remoteConsent === '중지' || m.id.startsWith('bench-')}
                  title={m.id.startsWith('bench-') ? '가상 회원사는 원격 지원 대상이 아닙니다' : m.status !== '활성' ? '승인·이용 해제 후 원격 지원할 수 있습니다' : m.remoteConsent === '중지' ? '회원사가 원격 지원을 중지했습니다' : undefined}
                  onClick={() => props.onRemote(m)}
                >
                  원격 지원
                </Btn>
                {m.status === '승인대기' ? <Btn size="xs" variant="primary" onClick={() => props.onApprove(m)}>승인</Btn> : null}
                {m.status === '이용정지' ? <Btn size="xs" onClick={() => props.onStatus(m, '활성')}>해제</Btn> : null}
                {ticketsOf(m.id) ? <Badge tone="warn">문의 {ticketsOf(m.id)}</Badge> : null}
              </div>
            </div>
          ))}
          {!slice.length ? <div className="px-3 py-10 text-center text-[13px] text-ink-600">조건에 맞는 회원사가 없습니다.</div> : null}
        </div>

        {/* 데스크톱 표 */}
        <div className="hidden overflow-x-auto lg:block">
          <table className="grid-table min-w-[1180px]">
            <thead>
              <tr>
                <th className="w-[34px]">
                  <input type="checkbox" checked={pageAllOn} onChange={togglePage} aria-label="이 페이지 전체 선택" className="h-3.5 w-3.5 accent-hq-600" />
                </th>
                {sortHead('no', '기관', 'w-[310px]')}
                <th className="w-[116px]">기관 유형</th>
                {sortHead('status', '요금제 · 상태', 'w-[118px]')}
                {sortHead('residents', '입소/직원', 'w-[88px] text-right')}
                {sortHead('eval', '평가', 'w-[84px]')}
                {sortHead('storage', '저장', 'w-[92px]')}
                {sortHead('access', '최근 접속', 'w-[104px]')}
                <th className="w-[56px] text-center">문의</th>
                <th className="w-[228px]">조치</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((m) => {
                const pct = storagePct(m)
                return (
                  <tr key={m.id} className={sel.has(m.id) ? 'bg-hq-50/40' : undefined}>
                    <td>
                      <input type="checkbox" checked={sel.has(m.id)} onChange={() => toggle(m.id)} aria-label={`${m.name} 선택`} className="h-3.5 w-3.5 accent-hq-600" />
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="num rounded bg-ink-100 px-1 py-[1px] text-[10.5px] font-bold text-ink-700">{memberNoText(m.memberNo)}</span>
                        <button onClick={() => props.onDetail(m)} className="text-[13.5px] font-bold text-ink-900 hover:text-hq-700">
                          {m.name}
                        </button>
                        {m.primary ? <Badge tone="brand">{memberOrdinal(m.memberNo)}</Badge> : null}
                        {m.id.startsWith('bench-') ? <span className="rounded bg-accent-50 px-1 py-[1px] text-[10px] font-bold text-accent-700">가상</span> : null}
                      </div>
                      <div className="text-[11.5px] text-ink-600">{m.ceo} · {m.contact} · {m.phone}</div>
                      <div className="num text-[10.5px] text-ink-600">{(m.orgs ?? []).map((o) => orgCodeText(o.code)).join(' · ') || '기관기호 미등록'}</div>
                    </td>
                    <td className="text-[12px] leading-snug text-ink-800">
                      {facilityText(m.facilityTypes)}
                      <div className="text-[10.5px] text-ink-600">사업체 {m.orgs?.length ?? 1}개</div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        <Badge tone={PLAN_TONE[m.plan]}>{m.plan}</Badge>
                        <Badge tone={MEMBER_STATUS_TONE[m.status]}>{m.status}</Badge>
                      </div>
                      {m.trialEndsAt ? <div className="mt-0.5 text-[10.5px] text-ink-600">체험 ~{m.trialEndsAt.slice(5)}</div> : null}
                    </td>
                    <td className="num text-right text-[12.5px] text-ink-800">{m.residents} / {m.staffCount}</td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-9 overflow-hidden rounded-full bg-ink-100">
                          <div className={cn('h-full rounded-full', m.evalPct >= 80 ? 'bg-brand-500' : m.evalPct >= 50 ? 'bg-warn-400' : 'bg-danger-400')} style={{ width: `${Math.min(100, m.evalPct)}%` }} />
                        </div>
                        <span className="num text-[11.5px] font-bold text-ink-800">{m.evalPct}%</span>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <span className={cn('num text-[11.5px] font-bold', pct >= 90 ? 'text-danger-600' : pct >= 70 ? 'text-warn-700' : 'text-ink-800')}>{pct}%</span>
                      </div>
                      <div className="mt-0.5 h-1 w-11 overflow-hidden rounded-full bg-ink-100">
                        <div className={cn('h-full rounded-full', pct >= 90 ? 'bg-danger-400' : pct >= 70 ? 'bg-warn-400' : 'bg-brand-500')} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                    </td>
                    <td className="num text-[11.5px] text-ink-700">{m.lastAccess}</td>
                    <td className="text-center">
                      {ticketsOf(m.id) ? <Badge tone="warn">{ticketsOf(m.id)}</Badge> : <span className="text-[12px] text-ink-500">—</span>}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        <Btn size="xs" onClick={() => props.onDetail(m)}>상세</Btn>
                        <Btn
                          size="xs"
                          variant="primary"
                          disabled={m.status !== '활성' || m.remoteConsent === '중지' || m.id.startsWith('bench-')}
                          title={m.id.startsWith('bench-') ? '가상 회원사는 원격 지원 대상이 아닙니다' : m.status !== '활성' ? '승인·이용 해제 후 원격 지원할 수 있습니다' : m.remoteConsent === '중지' ? '회원사가 원격 지원을 중지했습니다' : undefined}
                          onClick={() => props.onRemote(m)}
                        >
                          원격 지원
                        </Btn>
                        {m.status === '승인대기' ? <Btn size="xs" variant="primary" onClick={() => props.onApprove(m)}>승인</Btn> : null}
                        {m.status === '활성' ? <Btn size="xs" variant="danger" onClick={() => props.onStatus(m, '이용정지')}>정지</Btn> : null}
                        {m.status === '이용정지' ? <Btn size="xs" onClick={() => props.onStatus(m, '활성')}>해제</Btn> : null}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!slice.length ? (
                <tr>
                  <td colSpan={10} className="px-3 py-10 text-center text-[13px] text-ink-600">조건에 맞는 회원사가 없습니다.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <Pager
          page={cur}
          pageCount={pageCount}
          total={filtered.length}
          from={filtered.length ? from + 1 : 0}
          to={Math.min(filtered.length, from + pageSize)}
          onPage={setPage}
        />
      </div>

      {/* 일괄 조치 바 */}
      {sel.size ? (
        <div className="sticky bottom-2 z-20 flex flex-wrap items-center gap-1.5 rounded-xl border border-hq-300 bg-hq-800 px-3 py-2 text-white shadow-lift">
          <b className="num text-[13.5px]">선택 {sel.size.toLocaleString('ko-KR')}곳</b>
          <button onClick={() => setSel(new Set(filtered.map((m) => m.id)))} className="rounded-lg border border-white/25 px-2 py-1 text-[11.5px] font-semibold text-hq-100 hover:bg-white/10">
            조건에 맞는 {filtered.length.toLocaleString('ko-KR')}곳 모두 선택
          </button>
          <span className="mx-1 h-4 w-px bg-white/20" />
          <span className="text-[11.5px] text-hq-200">일괄 상태</span>
          <div className="rounded-lg bg-white p-0.5">
            <Pick
              value={bulkStatus}
              onPick={(v) => setBulkStatus(v as MemberStatus)}
              size="sm"
              options={STATUSES.map((s) => ({ value: s, label: s }))}
            />
          </div>
          <Btn size="xs" variant="soft" onClick={() => props.onBulkStatus(selList, bulkStatus)}>
            <Icon.check className="h-3 w-3" /> 적용
          </Btn>
          <Btn size="xs" variant="soft" onClick={() => setNoticeOpen(true)}>
            <Icon.bell className="h-3 w-3" /> 공지 발송
          </Btn>
          <Btn size="xs" variant="soft" onClick={() => props.onBulkBilling(selList)}>
            <Icon.doc className="h-3 w-3" /> 정산 대상 지정
          </Btn>
          <button onClick={() => setSel(new Set())} className="ml-auto flex items-center gap-0.5 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-hq-200 hover:bg-white/10">
            <Icon.close className="h-3 w-3" /> 선택 해제
          </button>
        </div>
      ) : null}

      <Modal
        open={noticeOpen}
        onClose={() => setNoticeOpen(false)}
        title={`선택한 ${sel.size.toLocaleString('ko-KR')}곳에 공지 발송`}
        sub="본사 공지로 회원사 첫 화면 알림센터에 배포됩니다. 실제 회원사와 시뮬레이션 회원사가 함께 선택될 수 있습니다."
        size="md"
        footer={
          <>
            <Btn onClick={() => setNoticeOpen(false)}>취소</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                if (!noticeTitle.trim()) return
                props.onBulkNotice(selList, noticeTitle.trim(), noticeBody.trim())
                setNoticeOpen(false)
                setNoticeTitle('')
                setNoticeBody('')
                setSel(new Set())
              }}
              disabled={!noticeTitle.trim()}
            >
              <Icon.bell className="h-3.5 w-3.5" /> {sel.size.toLocaleString('ko-KR')}곳에 발송
            </Btn>
          </>
        }
      >
        <div className="space-y-2.5">
          <Field label="제목" required>
            <Inp value={noticeTitle} onChange={setNoticeTitle} placeholder="예) 12월 정기 점검 안내 (12/6 02:00~04:00)" />
          </Field>
          <Field label="내용" hint="줄바꿈 그대로 회원사 알림에 보입니다">
            <Area value={noticeBody} onChange={setNoticeBody} rows={5} placeholder="점검 시간 동안 로그인·기록 저장이 잠시 멈춥니다." />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
