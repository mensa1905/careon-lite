import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Stat, Toast, Area } from '../components/ui'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { HqMembers, type AlertKey, type MemberFilterPreset } from '../components/HqMembers'
import { HqBilling } from '../components/HqBilling'
import { billingRowsFor, benchMembersWith, emptyBench, hqAlerts, type HqAlertItem, type HqBillingRow } from '../lib/hqBench'
import {
  FACILITY_TYPES,
  HQ_NAME,
  MEMBER_STATUS_TONE,
  SERVICE_FEATURES,
  SERVICE_GROUPS,
  evalSetOf,
  facilityText,
  feeOfPlan,
  memberName,
  memberNoText,
  memberOrdinal,
  seedOps,
  won,
} from '../data/hq'
import { orgCodeText, orgTypeShort } from '../lib/orgs'
import { currentPlan, switchAllows } from '../lib/service'
import { computeEvalStatus, summarize, activeEvalItems } from '../lib/evalStatus'
import { hasRole } from '../lib/permissions'
import { addDays, fmtKo, nowStamp, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import { CareOnTile } from '../components/CareOnLogo'
import type { CsTicket, FacilityType, HqAudit, HqBilling as HqBillingType, HqRelease, MemberOrg } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * HQ 본사 슈퍼어드민 — 플랫폼 운영사가 회원사(요양원) 전체를 관리한다
 *  · 요양원 내부의 직원·권한 관리(5-1·5-4)와 완전히 다른 층위다.
 *    요양원 = 한 기관의 직원·권한 / HQ = 가입한 모든 기관.
 *  · 회원사 관리 · 원격 지원(동의+감사로그) · 공통 배포 · CS 문의를 한 화면에 모은다.
 * ──────────────────────────────────────────────────────────── */

type Section = 'dash' | 'members' | 'releases' | 'tickets' | 'audit' | 'control' | 'billing'

const NAV: { key: Section; no: string; label: string; desc: string }[] = [
  { key: 'dash', no: 'HQ-1', label: '본사 대시보드', desc: '회원사·문의·배포 현황' },
  { key: 'members', no: 'HQ-2', label: '회원사 관리', desc: '가입 승인·정지·요금제·원격 지원' },
  { key: 'releases', no: 'HQ-3', label: '공통 배포', desc: '공지·평가 서류·공단 서식' },
  { key: 'tickets', no: 'HQ-4', label: '문의 · CS', desc: '회원사 문의 답변·원격 연결' },
  { key: 'audit', no: 'HQ-5', label: '원격 지원 감사로그', desc: '접속·수정·종료·배포 기록' },
  { key: 'control', no: 'HQ-6', label: '서비스 제어', desc: '전 회원사 메뉴·기능 일괄 On/Off' },
  { key: 'billing', no: 'HQ-7', label: '정산 · 세금계산서', desc: '월 구독 청구·카드 자동결제·계좌이체·세금계산서 발행' },
]

const AUDIT_TONE: Record<string, 'brand' | 'blue' | 'warn' | 'danger' | 'gray' | 'violet'> = {
  '원격 접속': 'blue',
  '원격 수정': 'violet',
  '원격 종료': 'gray',
  '원격 요청': 'warn',
  '회원 승인': 'brand',
  '이용 정지': 'danger',
  '이용 해제': 'brand',
  '요금제 변경': 'blue',
  '공지 배포': 'brand',
  '문의 답변': 'blue',
  '가입 신청': 'gray',
  '서비스 제어': 'violet',
  '정산 · 청구': 'blue',
  '세금계산서': 'brand',
  '일괄 조치': 'violet',
}

export function HqShell() {
  const { state, update, setFlash, printDoc, flash } = useStore()
  const [section, setSection] = useState<Section>('dash')
  const [drawer, setDrawer] = useState(false)
  const [memberModal, setMemberModal] = useState<MemberOrg | null>(null)
  const [newMember, setNewMember] = useState(false)
  const [newForm, setNewForm] = useState<{ facilityTypes: FacilityType[]; plan: MemberOrg['plan'] }>({
    facilityTypes: ['노인요양공동생활가정'],
    plan: '스탠다드',
  })
  const [releaseForm, setReleaseForm] = useState<HqRelease | null>(null)
  const [ticketModal, setTicketModal] = useState<CsTicket | null>(null)
  const [reply, setReply] = useState('')
  const [remoteAsk, setRemoteAsk] = useState<MemberOrg | null>(null)
  const [remoteReason, setRemoteReason] = useState('')
  const [ticketFilter, setTicketFilter] = useState<'전체' | CsTicket['status']>('전체')
  const [auditFilter, setAuditFilter] = useState<'전체' | '원격 지원' | '회원사 관리' | '배포' | '문의'>('전체')
  const [releaseKind, setReleaseKind] = useState<'전체' | HqRelease['kind']>('전체')
  const [memberPreset, setMemberPreset] = useState<MemberFilterPreset | null>(null)
  const [billingFocus, setBillingFocus] = useState<string[] | null>(null)

  const hq = state.hq
  const today = todayISO()
  const evalNow = useMemo(() => summarize(computeEvalStatus(state), activeEvalItems(state)), [state])
  const admitted = state.residents.filter((r) => r.status !== '퇴소').length
  const liveStaff = state.staff.filter((s) => !s.locked).length

  /** primary 회원사는 이 화면의 실제 규모·달성률로 덮어 보여 준다 */
  const withLive = (m: MemberOrg): MemberOrg =>
    m.primary ? { ...m, residents: admitted, staffCount: liveStaff, evalPct: evalNow.pct, lastAccess: `${today} ${nowStamp().slice(11, 16)}` } : m

  /* 회원 번호 순 — 제1호 아름다운요양원이 항상 맨 위
     · 1,000개 규모 시뮬레이션이 켜져 있으면 가상 회원사를 뒤에 합친다(저장본에는 넣지 않는다) */
  const realMembers = [...hq.members].sort((a, b) => (a.memberNo || 0) - (b.memberNo || 0)).map(withLive)
  const benchOn = !!hq.bench?.on
  const members = benchOn ? [...realMembers, ...benchMembersWith(hq.bench)] : realMembers
  const pendingMembers = members.filter((m) => m.status === '승인대기')
  const openTickets = hq.tickets.filter((t) => t.status !== '답변 완료')
  const pendingRequests = hq.requests.filter((r) => r.status === '대기')
  const memberTickets = (id: string) => hq.tickets.filter((t) => t.memberId === id && t.status !== '답변 완료').length

  /* 이번 달 청구 행 — 가상 회원사 + 실제 회원사를 합쳐 미납·경고를 한 곳에서 계산한다 */
  const month = today.slice(0, 7)
  const billingRows = billingRowsFor(hq, members, month)
  const unpaidIds = new Set(billingRows.filter((r) => r.state === '연체').map((r) => r.member.id))
  const alerts = hqAlerts(members, month, hq)

  const auditAdd = (d: typeof hq, action: HqAudit['action'], detail: string, member?: MemberOrg) => {
    d.audit.unshift({
      id: `au${Date.now()}${Math.random().toString(36).slice(2, 5)}`,
      at: nowStamp(),
      actor: d.session?.name ?? HQ_NAME,
      memberId: member?.id,
      memberName: member?.name,
      action,
      detail,
    })
    if (d.audit.length > 500) d.audit = d.audit.slice(0, 500)
  }

  const startRemote = (member: MemberOrg) => {
    const rep = state.staff.find((s) => hasRole(s, '대표') && !s.locked) ?? state.staff.find((s) => !s.locked) ?? state.staff[0]
    if (!rep) {
      setFlash('원격 지원에 사용할 요양원 대표 계정이 없습니다.')
      return
    }
    update((d) => {
      const prev = d.session
      d.hq.prevSession = prev?.at ? { ...prev } : d.hq.prevSession
      d.hq.remote = { memberId: member.id, startedAt: nowStamp(), prevSession: prev?.at ? { ...prev } : undefined }
      /* 원격 지원으로 들어가면 그 회원사의 기관 유형 평가 세트가 열린다 */
      d.evalSet = undefined
      d.session = { userId: rep.id, at: new Date().toISOString(), phone: rep.phone }
      /* 한 번 승인받은 요청은 이번 접속에만 쓴다 — 다음에는 다시 요청한다 */
      d.hq.requests.forEach((r) => {
        if (r.memberId === member.id && r.status === '승인' && !r.usedAt) r.usedAt = nowStamp()
      })
      auditAdd(d.hq, '원격 접속', `${member.name} 원격 지원을 시작했습니다. (회원사 동의: ${member.remoteConsent})`, member)
    })
    setFlash(`${member.name} 원격 지원을 시작합니다. 화면 위 띠에서 [본사 어드민으로 복귀]를 누르면 돌아옵니다.`)
  }

  const askRemote = (member: MemberOrg) => {
    if (member.id.startsWith('bench-')) {
      setFlash('가상 회원사는 실제 데이터가 없어 원격 지원을 열 수 없습니다. 시뮬레이션 목록에서만 조회됩니다.')
      return
    }
    if (member.status !== '활성') {
      setFlash(`${member.name}은(는) ${member.status} 상태라 원격 지원을 열 수 없습니다. 먼저 승인·해제해 주세요.`)
      return
    }
    if (member.remoteConsent === '중지') {
      setFlash(`${member.name}이(가) 원격 지원을 '중지'로 두었습니다. 회원사가 허용해야 접속할 수 있습니다.`)
      return
    }
    if (member.remoteConsent === '허용' || hq.requests.some((r) => r.memberId === member.id && r.status === '승인' && !r.usedAt)) {
      startRemote(member)
      return
    }
    setRemoteReason('')
    setRemoteAsk(member)
  }

  const sendRemoteRequest = () => {
    if (!remoteAsk) return
    const m = remoteAsk
    update((d) => {
      d.hq.requests.unshift({
        id: `rq${Date.now()}`,
        memberId: m.id,
        at: nowStamp(),
        by: '본사',
        reason: remoteReason.trim() || '문의 확인을 위해 원격 지원을 요청합니다.',
        status: '대기',
      })
      auditAdd(d.hq, '원격 요청', `${m.name}에 원격 지원을 요청했습니다. (회원사 승인 대기)`, m)
    })
    setFlash(`${m.name}에 원격 지원을 요청했습니다. 회원사가 7-1 시설정보 → 본사 지원·문의에서 허용하면 접속할 수 있습니다.`)
    setRemoteAsk(null)
  }

  const approveMember = (m: MemberOrg) => {
    if (m.id.startsWith('bench-')) {
      update((d) => {
        d.hq.bench = d.hq.bench ?? emptyBench()
        d.hq.bench.status[m.id] = '활성'
        auditAdd(d.hq, '회원 승인', `[시뮬레이션] ${m.name} 가입을 승인했습니다.`, m)
      })
      setFlash(`${m.name} 가입을 승인했습니다. (시뮬레이션 — 실제 저장본에는 남지 않습니다)`)
      return
    }
    update((d) => {
      const it = d.hq.members.find((x) => x.id === m.id)
      if (!it) return
      it.status = '활성'
      it.joinedAt = today
      if (it.plan === '체험') it.trialEndsAt = addDays(today, 14)
      auditAdd(d.hq, '회원 승인', `${m.name} 가입을 승인했습니다. (${m.plan} · ${facilityText(m.facilityTypes)})`, m)
    })
    setFlash(`${m.name} 가입을 승인했습니다. 이제 기관 대표가 로그인해 직원을 초대할 수 있습니다.`)
  }

  const setMemberStatus = (m: MemberOrg, status: MemberOrg['status']) => {
    if (m.id.startsWith('bench-')) {
      update((d) => {
        d.hq.bench = d.hq.bench ?? emptyBench()
        d.hq.bench.status[m.id] = status
        auditAdd(d.hq, status === '이용정지' ? '이용 정지' : '이용 해제', `[시뮬레이션] ${m.name} 상태를 ${status}로 바꿨습니다.`, m)
      })
      setFlash(`${m.name} 상태를 ${status}로 바꿨습니다. (시뮬레이션)`)
      return
    }
    update((d) => {
      const it = d.hq.members.find((x) => x.id === m.id)
      if (it) it.status = status
      auditAdd(d.hq, status === '이용정지' ? '이용 정지' : '이용 해제', `${m.name} 상태를 ${status}로 바꿨습니다.`, m)
    })
    setFlash(status === '이용정지' ? `${m.name} 이용을 정지했습니다. 로그인·원격 지원이 막힙니다.` : `${m.name} 이용 정지를 해제했습니다.`)
  }

  /* ── 1,000개 회원사 규모 시뮬레이션 ── */
  const toggleBench = (on: boolean) => {
    update((d) => {
      d.hq.bench = d.hq.bench ?? emptyBench()
      d.hq.bench.on = on
      auditAdd(d.hq, '서비스 제어', on ? '가상 회원사 1,000곳 규모 시뮬레이션을 켰습니다.' : '가상 회원사 1,000곳 규모 시뮬레이션을 껐습니다.')
    })
    setFlash(on ? '가상 회원사 1,000곳을 목록에 합쳤습니다. 실제 자료와 섞이지 않는 시뮬레이션입니다.' : '가상 회원사를 목록에서 뺐습니다. 실제 회원사만 보입니다.')
  }

  const resetBench = () => {
    update((d) => {
      const on = !!d.hq.bench?.on
      d.hq.bench = { ...emptyBench(), on }
      auditAdd(d.hq, '서비스 제어', '시뮬레이션에서 바꾼 상태·청구 처리를 모두 초기화했습니다.')
    })
    setFlash('시뮬레이션 상태를 처음으로 되돌렸습니다.')
  }

  /* ── 회원사 일괄 조치 ── */
  const bulkStatus = (ids: string[], status: MemberOrg['status']) => {
    const targets = members.filter((m) => ids.includes(m.id))
    if (!targets.length) return
    update((d) => {
      d.hq.bench = d.hq.bench ?? emptyBench()
      targets.forEach((m) => {
        if (m.id.startsWith('bench-')) {
          d.hq.bench!.status[m.id] = status
          return
        }
        const it = d.hq.members.find((x) => x.id === m.id)
        if (it) it.status = status
      })
      auditAdd(d.hq, '일괄 조치', `선택한 회원사 ${targets.length.toLocaleString('ko-KR')}곳의 상태를 ${status}(으)로 바꿨습니다.${targets.some((m) => m.id.startsWith('bench-')) ? ' (시뮬레이션 포함)' : ''}`)
    })
    setFlash(`회원사 ${targets.length.toLocaleString('ko-KR')}곳의 상태를 ${status}(으)로 바꿨습니다.`)
  }

  const bulkNotice = (ids: string[], title: string, body: string) => {
    const id = `rel${Date.now()}`
    update((d) => {
      const rel: HqRelease = {
        id,
        kind: '공지',
        title,
        version: '',
        body,
        targets: [...ids],
        status: '배포됨',
        createdAt: today,
        distributedAt: today,
        author: d.hq.session?.name ?? HQ_NAME,
      }
      d.hq.releases.unshift(rel)
      d.notices.unshift({
        id: `rel-${id}`,
        cat: '안내',
        title,
        date: today,
        summary: body.slice(0, 80),
        body: body.split('\n').filter((x) => x.trim()),
        pinned: false,
        readBy: [],
      })
      auditAdd(d.hq, '공지 배포', `공지 「${title}」을(를) 선택한 ${ids.length.toLocaleString('ko-KR')}개 회원사에 배포했습니다.`)
    })
    setFlash(`공지 「${title}」을(를) ${ids.length.toLocaleString('ko-KR')}개 회원사에 배포했습니다.`)
  }

  const bulkBilling = (ids: string[]) => {
    setBillingFocus(ids)
    setSection('billing')
    setFlash(`선택한 ${ids.length.toLocaleString('ko-KR')}곳만 보이는 정산 화면으로 이동했습니다.`)
  }

  const saveMember = () => {
    if (!memberModal) return
    const m = memberModal
    if (m.id.startsWith('bench-')) {
      setFlash('가상 회원사는 시뮬레이션 데이터라 수정할 수 없습니다. 상태 변경만 일괄 조치로 반영됩니다.')
      setMemberModal(null)
      return
    }
    update((d) => {
      const it = d.hq.members.find((x) => x.id === m.id)
      if (!it) return
      const planChanged = it.plan !== m.plan
      it.plan = m.plan
      it.trialEndsAt = m.trialEndsAt
      it.contact = m.contact
      it.phone = m.phone
      it.email = m.email
      it.memo = m.memo
      it.facilityTypes = [...m.facilityTypes]
      it.evalSet = evalSetOf(m.facilityTypes)
      if (planChanged) auditAdd(d.hq, '요금제 변경', `${m.name} 요금제를 ${m.plan}(으)로 바꿨습니다.`, m)
    })
    setFlash(`${m.name} 회원사 정보를 저장했습니다.`)
    setMemberModal(null)
  }

  const submitApplication = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const name = String(f.get('name') ?? '').trim()
    if (!name) {
      setFlash('기관명을 넣어 주세요.')
      return
    }
    const types = newForm.facilityTypes.length ? newForm.facilityTypes : (['노인요양공동생활가정'] as FacilityType[])
    const plan = newForm.plan
    const id = `m-${Date.now().toString(36)}`
    const memberNo = Math.max(0, ...hq.members.map((m) => m.memberNo || 0)) + 1
    const member: MemberOrg = {
      id,
      memberNo,
      name,
      facilityTypes: [...types],
      evalSet: evalSetOf(types),
      bizNo: '000-00-00000',
      ceo: String(f.get('ceo') ?? ''),
      contact: String(f.get('contact') ?? ''),
      phone: String(f.get('phone') ?? ''),
      email: String(f.get('email') ?? ''),
      address: String(f.get('address') ?? ''),
      plan,
      status: '승인대기',
      appliedAt: today,
      trialEndsAt: plan === '체험' ? addDays(today, 14) : undefined,
      residents: 0,
      staffCount: 0,
      lastAccess: '—',
      evalPct: 0,
      remoteConsent: '요청 시 허용',
      memo: String(f.get('memo') ?? ''),
    }
    update((d) => {
      d.hq.members.push(member)
      auditAdd(d.hq, '가입 신청', `${name} 가입 신청을 접수했습니다. (${plan} · ${facilityText(types)})`, member)
    })
    setNewMember(false)
    setFlash(`${name} 가입 신청을 접수했습니다. 서류 확인 후 [승인]을 눌러 주세요.`)
  }

  const saveRelease = (rel: HqRelease) => {
    const publish = rel.status === '배포됨'
    update((d) => {
      const next: HqRelease = { ...rel, status: publish ? '배포됨' : '작성 중', distributedAt: publish ? today : rel.distributedAt }
      const i = d.hq.releases.findIndex((r) => r.id === rel.id)
      if (i >= 0) d.hq.releases[i] = next
      else d.hq.releases.unshift(next)
      if (publish) {
        const targets = next.targets.length ? next.targets : d.hq.members.map((m) => m.id)
        const cat = next.kind === '매뉴얼' ? '고시·평가' : next.kind === '서식' ? '업데이트' : '안내'
        if (!d.notices.some((n) => n.releaseId === next.id)) {
          d.notices.unshift({
            id: `rel-${next.id}`,
            cat,
            title: next.title,
            date: today,
            summary: next.body.slice(0, 80),
            body: next.body.split('\n').filter((x) => x.trim()),
            pinned: next.kind !== '공지',
            link: next.kind === '매뉴얼' ? { label: '10-11 평가 서류', to: 'evalPrep' } : undefined,
            releaseId: next.id,
            readBy: [],
          })
        }
        auditAdd(d.hq, '공지 배포', `${next.kind} 「${next.title}」을(를) ${targets.length}개 회원사에 배포했습니다.`)
      }
    })
    setReleaseForm(null)
    setFlash(publish ? '회원사 첫 화면 알림센터에 배포했습니다.' : '초안을 저장했습니다. [배포]를 누르면 회원사 첫 화면에 반영됩니다.')
  }

  const distribute = (rel: HqRelease) => {
    const targets = rel.targets.length ? rel.targets : hq.members.map((m) => m.id)
    update((d) => {
      const it = d.hq.releases.find((r) => r.id === rel.id)
      if (!it) return
      it.status = '배포됨'
      it.distributedAt = today
      const cat = it.kind === '매뉴얼' ? '고시·평가' : it.kind === '서식' ? '업데이트' : '안내'
      if (!d.notices.some((n) => n.releaseId === it.id)) {
        d.notices.unshift({
          id: `rel-${it.id}`,
          cat,
          title: it.title,
          date: today,
          summary: it.body.slice(0, 80),
          body: it.body.split('\n').filter((x) => x.trim()),
          pinned: it.kind !== '공지',
          link: it.kind === '매뉴얼' ? { label: '10-11 평가 서류', to: 'evalPrep' } : undefined,
          releaseId: it.id,
          readBy: [],
        })
      }
      auditAdd(d.hq, '공지 배포', `${it.kind} 「${it.title}」을(를) ${targets.length}개 회원사에 배포했습니다.`)
    })
    setFlash(`「${rel.title}」을(를) ${targets.length}개 회원사 첫 화면 알림센터에 배포했습니다.`)
  }

  const deleteRelease = async (rel: HqRelease) => {
    if (rel.status === '배포됨') {
      setFlash('이미 배포한 자료는 지울 수 없습니다. 새 개정판으로 덮어써 주세요.')
      return
    }
    if (!await askConfirm(`「${rel.title}」 초안을 지울까요?`)) return
    update((d) => {
      d.hq.releases = d.hq.releases.filter((r) => r.id !== rel.id)
    })
    setFlash('초안을 지웠습니다.')
  }

  const openTicket = (t: CsTicket) => {
    setTicketModal(t)
    setReply('')
  }

  const sendReply = () => {
    if (!ticketModal) return
    if (!reply.trim()) {
      setFlash('답변 내용을 넣어 주세요.')
      return
    }
    const text = reply.trim()
    update((d) => {
      const it = d.hq.tickets.find((x) => x.id === ticketModal.id)
      if (!it) return
      it.replies.push({ at: nowStamp(), by: d.hq.session?.name ?? HQ_NAME, text })
      it.status = '답변 완료'
      auditAdd(d.hq, '문의 답변', `${memberName(d.hq, it.memberId)} 문의 「${it.title}」에 답변했습니다.`)
    })
    setTicketModal({ ...ticketModal, replies: [...ticketModal.replies, { at: nowStamp(), by: HQ_NAME, text }], status: '답변 완료' })
    setReply('')
    setFlash('답변을 등록했습니다. 회원사 문의 화면에 바로 보입니다.')
  }

  const setTicketStatus = (t: CsTicket, status: CsTicket['status']) => {
    update((d) => {
      const it = d.hq.tickets.find((x) => x.id === t.id)
      if (it) it.status = status
    })
    setTicketModal({ ...t, status })
    setFlash(`문의 상태를 '${status}'(으)로 바꿨습니다.`)
  }

  const printAudit = () =>
    printDoc(
      <PrintPage title="본사 원격 지원 감사로그" sub={`${state.orgInfo.name} 운영사 · ${fmtKo(today)} 기준`} wide sign={false}>
        <PrintTable
          head={['일시', '처리자', '회원사', '구분', '내용']}
          rows={sortAudit(hq.audit)
            .slice(0, 60)
            .map((a) => [a.at, a.actor, a.memberName ?? '—', a.action, a.detail])}
        />
        <div className="mt-1.5 text-[8px] leading-relaxed">
          원격 지원 중의 기록 수정은 같은 화면 기준 1분에 한 줄로 묶여 저장됩니다. 개인정보 접근은 회원사 동의와 이 로그로만 통제됩니다.
        </div>
      </PrintPage>,
    )

  const logout = () => {
    update((d) => {
      const prev = d.hq.prevSession
      d.hq.session = null
      d.hq.remote = null
      d.session = prev?.at ? prev : { userId: d.session?.userId ?? '직1' }
    })
    setFlash('본사 어드민에서 로그아웃했습니다.')
  }

  const goSection = (s: Section) => {
    setSection(s)
    setDrawer(false)
    if (s !== 'members') setMemberPreset(null)
  }

  const visibleTickets = hq.tickets.filter((t) => ticketFilter === '전체' || t.status === ticketFilter)
  const sortedTickets = [...visibleTickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const visibleReleases = hq.releases.filter((r) => releaseKind === '전체' || r.kind === releaseKind)

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-ink-50">
      {/* ── 본사 전용 헤더 — 요양원 화면의 그린과 구분되는 네이비 ── */}
      <header className="z-30 flex h-[56px] shrink-0 items-center gap-2 bg-hq-900 px-3 text-white sm:gap-3 sm:px-5">
        <button onClick={() => setDrawer(true)} className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-white lg:hidden" title="본사 메뉴">
          <Icon.menu className="h-4 w-4" />
        </button>
        <CareOnTile size={36} />
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-extrabold tracking-tight">케어온</span>
            <span className="hidden rounded bg-brand-400 px-1.5 py-[1px] text-[10.5px] font-extrabold text-hq-900 sm:inline">CareOn</span>
            <span className="rounded bg-white/15 px-1.5 py-[1px] text-[10.5px] font-extrabold text-hq-100">HQ</span>
          </div>
          <div className="truncate text-[11.5px] font-medium text-hq-300">운영사 본사 슈퍼어드민 · 장기요양 통합 기록·평가 플랫폼</div>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="hidden text-[12px] text-hq-300 md:inline">{fmtKo(today)}</span>
          <span className="hidden items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[12.5px] font-bold text-white sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
            {hq.session?.name ?? HQ_NAME}
          </span>
          <button onClick={logout} className="flex h-8 items-center gap-1 rounded-lg border border-white/20 px-2.5 text-[12.5px] font-semibold text-hq-100 hover:bg-white/10" title="본사 로그아웃 — 요양원 화면으로 돌아갑니다">
            <Icon.close className="h-3.5 w-3.5" /> 로그아웃
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[236px] shrink-0 flex-col border-r border-hq-800 bg-hq-800 text-hq-100 lg:flex">
          <HqNav section={section} go={goSection} counts={{ members: members.length, pending: pendingMembers.length, tickets: openTickets.length, requests: pendingRequests.length }} />
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-5 sm:py-5">
            {section === 'dash' ? (
              <Dash
                members={members}
                pending={pendingMembers.length}
                tickets={openTickets}
                requests={pendingRequests.length}
                releases={hq.releases}
                audit={hq.audit}
                rows={billingRows}
                avgEval={Math.round(members.filter((m) => m.status === '활성').reduce((a, m) => a + m.evalPct, 0) / Math.max(1, members.filter((m) => m.status === '활성').length))}
                go={goSection}
                openTicket={openTicket}
                alerts={alerts}
                benchOn={benchOn}
                onAlert={(key) => {
                  setSection('members')
                  setMemberPreset({ alert: key })
                }}
              />
            ) : null}

            {section === 'members' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h1 className="text-[20px] font-extrabold tracking-tight text-ink-900">회원사 관리</h1>
                    <p className="mt-0.5 text-[13px] text-ink-700">
                      가입한 요양원의 승인·정지·요금제·원격 지원을 관리합니다. <b className="text-ink-700">{members.length.toLocaleString('ko-KR')}곳</b> 규모에서도 검색·필터·일괄 조치로 처리합니다.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Btn size="sm" onClick={() => (window.location.hash = '#apply')} title="홈페이지 가입 신청 화면 열기">
                      <Icon.home className="h-3.5 w-3.5" /> 가입 페이지
                    </Btn>
                    <Btn
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setNewForm({ facilityTypes: ['노인요양공동생활가정'], plan: '스탠다드' })
                        setNewMember(true)
                      }}
                    >
                      <Icon.plus className="h-3.5 w-3.5" /> 가입 신청 접수
                    </Btn>
                  </div>
                </div>
                <HqMembers
                  members={members}
                  benchmarkOn={benchOn}
                  unpaidIds={unpaidIds}
                  ticketsOf={memberTickets}
                  preset={memberPreset}
                  onToggleBench={toggleBench}
                  onResetBench={resetBench}
                  onDetail={setMemberModal}
                  onRemote={askRemote}
                  onApprove={approveMember}
                  onStatus={setMemberStatus}
                  onBulkStatus={bulkStatus}
                  onBulkNotice={bulkNotice}
                  onBulkBilling={bulkBilling}
                />
              </div>
            ) : null}

            {section === 'releases' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h1 className="text-[20px] font-extrabold tracking-tight text-ink-900">공통 배포</h1>
                    <p className="mt-0.5 text-[13px] text-ink-700">운영사 공지·평가 서류 개정판·공단 서식을 한 번 올려 가입한 모든 요양원의 첫 화면 알림센터에 배포합니다.</p>
                  </div>
                  <Btn
                    size="sm"
                    variant="primary"
                    onClick={() =>
                      setReleaseForm({
                        id: `rel${Date.now()}`,
                        kind: '공지',
                        title: '',
                        version: '',
                        body: '',
                        targets: [],
                        status: '작성 중',
                        createdAt: today,
                        author: hq.session?.name ?? HQ_NAME,
                      })
                    }
                  >
                    <Icon.plus className="h-3.5 w-3.5" /> 새 배포 작성
                  </Btn>
                </div>

                <Banner tone="blue">
                  <b>회원사 유형별 평가지표 세트</b> — 회원사마다 기관 유형(시설급여: 공동생활가정 40지표·노인요양시설 45지표 / 재가급여: 주야간보호 36·방문요양 26·방문목욕 25·방문간호 19지표,
                  병설은 복수)을 두고 있습니다. 10-11 평가 서류이 회원사 유형에 맞는 세트를 열며, 원격 지원으로 들어가면 그 회원사 유형 세트가 그대로 열립니다.
                  골라 배포할 수 있게 확장합니다.
                </Banner>

                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
                  {(['전체', '공지', '매뉴얼', '서식'] as const).map((k) => (
                    <button key={k} onClick={() => setReleaseKind(k)} className={cn('tab', releaseKind === k && 'tab-active')}>
                      {k === '전체' ? '전체' : k}
                      <span className="num ml-1 text-[11.5px] text-ink-600">{k === '전체' ? hq.releases.length : hq.releases.filter((r) => r.kind === k).length}</span>
                    </button>
                  ))}
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  {visibleReleases.map((r) => {
                    const notice = state.notices.find((n) => n.releaseId === r.id)
                    const read = notice?.readBy?.length ?? 0
                    return (
                      <Card key={r.id}>
                        <div className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={r.kind === '공지' ? 'blue' : r.kind === '매뉴얼' ? 'warn' : 'violet'}>{r.kind}</Badge>
                            {r.version ? <span className="num text-[11.5px] font-bold text-ink-700">{r.version}</span> : null}
                            <Badge tone={r.status === '배포됨' ? 'brand' : 'gray'}>{r.status}</Badge>
                            <span className="num ml-auto text-[11px] text-ink-600">{r.status === '배포됨' ? `배포 ${r.distributedAt}` : `작성 ${r.createdAt}`}</span>
                          </div>
                          <div className="mt-1.5 text-[13.5px] font-bold text-ink-900">{r.title}</div>
                          <p className="mt-1 line-clamp-3 whitespace-pre-line text-[12.5px] leading-relaxed text-ink-800">{r.body}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-600">
                            <span>대상 {r.targets.length ? `${r.targets.length}곳` : `전체 ${hq.members.length}곳`}</span>
                            {r.status === '배포됨' ? <span>· {notice ? `확인 ${read}/${r.targets.length || hq.members.length}곳` : '확인 집계 전'}</span> : null}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {r.status === '작성 중' ? (
                              <>
                                <Btn size="sm" variant="primary" onClick={() => distribute(r)}>
                                  <Icon.check className="h-3.5 w-3.5" /> 전체 회원사 배포
                                </Btn>
                                <Btn size="sm" onClick={() => setReleaseForm({ ...r })}>수정</Btn>
                                <Btn size="sm" variant="danger" onClick={() => deleteRelease(r)}>삭제</Btn>
                              </>
                            ) : (
                              <>
                                <Btn size="sm" onClick={() => setReleaseForm({ ...r, id: `rel${Date.now()}`, title: `${r.title} (재배포)`, status: '작성 중', distributedAt: undefined })}>
                                  새 판으로 다시 배포
                                </Btn>
                                <Btn size="sm" onClick={() => setReleaseForm({ ...r })}>보기</Btn>
                              </>
                            )}
                          </div>
                        </div>
                      </Card>
                    )
                  })}
                </div>
              </div>
            ) : null}

            {section === 'tickets' ? (
              <div className="space-y-3">
                <div>
                  <h1 className="text-[20px] font-extrabold tracking-tight text-ink-900">문의 · CS</h1>
                  <p className="mt-0.5 text-[13px] text-ink-700">회원사가 7-1 시설정보 → 본사 지원·문의에 남긴 문의입니다. 답변하고, 필요하면 그 회원사 화면으로 바로 들어가 확인합니다.</p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="접수" value={`${hq.tickets.filter((t) => t.status === '접수').length}`} unit="건" tone="warn" />
                  <Stat label="처리 중" value={`${hq.tickets.filter((t) => t.status === '처리 중').length}`} unit="건" tone="blue" />
                  <Stat label="답변 완료" value={`${hq.tickets.filter((t) => t.status === '답변 완료').length}`} unit="건" tone="brand" />
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
                  {(['전체', '접수', '처리 중', '답변 완료'] as const).map((s) => (
                    <button key={s} onClick={() => setTicketFilter(s)} className={cn('tab', ticketFilter === s && 'tab-active')}>
                      {s}
                    </button>
                  ))}
                </div>
                <Card>
                  <div className="divide-y divide-ink-100">
                    {sortedTickets.map((t) => (
                      <button key={t.id} onClick={() => openTicket(t)} className="flex w-full flex-wrap items-start gap-2 px-4 py-3 text-left transition hover:bg-ink-50">
                        <span className={cn('mt-0.5 rounded px-1.5 py-[1px] text-[11px] font-bold', t.urgency === '급함' ? 'bg-danger-50 text-danger-700' : 'bg-ink-100 text-ink-700')}>{t.urgency}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <b className="text-[13.5px] text-ink-900">{t.title}</b>
                            <Badge tone="gray">{memberName(hq, t.memberId)}</Badge>
                            <span className="num text-[11.5px] text-ink-600">{t.screen}</span>
                            <Badge tone={t.status === '답변 완료' ? 'brand' : t.status === '처리 중' ? 'blue' : 'warn'}>{t.status}</Badge>
                          </span>
                          <span className="mt-0.5 block truncate text-[12.5px] text-ink-700">{t.body}</span>
                        </span>
                        <span className="num shrink-0 text-[11px] text-ink-600">{t.createdAt} · 답변 {t.replies.length}</span>
                      </button>
                    ))}
                    {!sortedTickets.length ? <div className="px-4 py-10 text-center text-[13px] text-ink-600">문의가 없습니다.</div> : null}
                  </div>
                </Card>
              </div>
            ) : null}

            {section === 'control' ? <HqControl /> : null}

            {section === 'billing' ? <HqBilling members={members} focusIds={billingFocus} onClearFocus={() => setBillingFocus(null)} /> : null}

            {section === 'audit' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h1 className="text-[20px] font-extrabold tracking-tight text-ink-900">원격 지원 감사로그</h1>
                    <p className="mt-0.5 text-[13px] text-ink-700">회원사 동의 아래 이뤄진 원격 접속·수정·종료와 배포·회원사 변경 기록입니다. 이 기록은 지워지지 않고 쌓입니다.</p>
                  </div>
                  <Btn size="sm" onClick={printAudit}>
                    <Icon.print className="h-3.5 w-3.5" /> 감사로그 출력
                  </Btn>
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
                  {(['전체', '원격 지원', '회원사 관리', '배포', '문의'] as const).map((f) => (
                    <button key={f} onClick={() => setAuditFilter(f)} className={cn('tab', auditFilter === f && 'tab-active')}>
                      {f}
                    </button>
                  ))}
                  <span className="ml-auto hidden pr-2 text-[11.5px] text-ink-600 sm:block">수정 기록은 같은 화면 1분 단위로 묶입니다</span>
                </div>
                <Card>
                  <div className="divide-y divide-ink-100">
                    {sortAudit(hq.audit)
                      .filter((a) => {
                        if (auditFilter === '전체') return true
                        if (auditFilter === '원격 지원') return a.action.startsWith('원격')
                        if (auditFilter === '회원사 관리') return ['회원 승인', '이용 정지', '이용 해제', '요금제 변경', '가입 신청', '일괄 조치'].includes(a.action)
                        if (auditFilter === '배포') return a.action === '공지 배포'
                        return a.action === '문의 답변'
                      })
                      .slice(0, 120)
                      .map((a) => (
                        <div key={a.id} className="flex flex-wrap items-start gap-2 px-3.5 py-2">
                          <span className="num w-[128px] shrink-0 text-[11.5px] text-ink-700">{a.at}</span>
                          <Badge tone={AUDIT_TONE[a.action] ?? 'gray'}>{a.action}</Badge>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12.5px] leading-snug text-ink-700">{a.detail}</span>
                            <span className="mt-0.5 block text-[11px] text-ink-600">
                              {a.memberName ? `${a.memberName} · ` : ''}{a.actor}{a.screen ? ` · ${a.screen}` : ''}
                            </span>
                          </span>
                        </div>
                      ))}
                    {!hq.audit.length ? <div className="px-4 py-10 text-center text-[13px] text-ink-600">감사 기록이 없습니다.</div> : null}
                  </div>
                </Card>
              </div>
            ) : null}
          </div>
        </main>
      </div>

      {drawer ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-hq-900/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[250px] max-w-[84vw] flex-col bg-hq-800 shadow-lift">
            <div className="flex items-center justify-between px-3 py-2.5 text-white">
              <span className="text-[13px] font-bold">본사 메뉴</span>
              <button onClick={() => setDrawer(false)} className="grid h-7 w-7 place-items-center rounded-lg bg-white/10">
                <Icon.close className="h-4 w-4" />
              </button>
            </div>
            <HqNav
              section={section}
              go={goSection}
              counts={{
                members: members.length,
                pending: pendingMembers.length,
                tickets: openTickets.length,
                requests: pendingRequests.length,
                unpaid: (hq.billing ?? []).filter((b) => b.month === today.slice(0, 7) && b.state !== '결제 완료').length,
              }}
            />
          </div>
        </div>
      ) : null}

      {/* 회원사 상세 */}
      <Modal
        open={!!memberModal}
        onClose={() => setMemberModal(null)}
        title={memberModal ? `${memberModal.name}` : ''}
        sub={memberModal ? `${memberOrdinal(memberModal.memberNo)} 회원사 (${memberNoText(memberModal.memberNo)}) · ${facilityText(memberModal.facilityTypes)} · ${memberModal.plan} · ${memberModal.status}` : ''}
        size="lg"
        footer={
          memberModal ? (
            <>
              <Btn onClick={() => setMemberModal(null)}>닫기</Btn>
              <Btn
                variant="primary"
                disabled={memberModal.status !== '활성' || memberModal.remoteConsent === '중지'}
                onClick={() => askRemote(memberModal)}
              >
                원격 지원
              </Btn>
              <Btn variant="primary" disabled={memberModal.id.startsWith('bench-')} title={memberModal.id.startsWith('bench-') ? '가상 회원사는 시뮬레이션 데이터라 저장할 수 없습니다' : undefined} onClick={saveMember}>
                저장
              </Btn>
            </>
          ) : null
        }
      >
        {memberModal ? (
          <div className="space-y-3">
            {memberModal.id.startsWith('bench-') ? (
              <div className="rounded-xl border border-accent-200 bg-accent-50/70 px-3 py-2 text-[12px] leading-relaxed text-accent-800">
                <b>1,000개 회원사 시뮬레이션의 가상 기관</b> — 실제 자료와 연결되지 않습니다. 상태 변경은 목록의 일괄 조치로 반영되고, 여기서는 저장되지 않습니다.
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="입소자" value={`${memberModal.residents}`} unit="명" />
              <Stat label="직원" value={`${memberModal.staffCount}`} unit="명" />
              <Stat label="평가 달성" value={`${memberModal.evalPct}`} unit="%" />
              <Stat label="미해결 문의" value={`${memberTickets(memberModal.id)}`} unit="건" />
            </div>
            <div className="rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2.5 text-[12.5px] leading-relaxed text-ink-800">
              <b className="text-ink-800">적용 평가 세트</b> — {memberModal.evalSet ?? evalSetOf(memberModal.facilityTypes)}
              <div className="mt-0.5 text-[11.5px] text-ink-600">기관 유형이 다르면 10-11 평가지표 세트도 달라집니다(공동생활가정 40 · 요양시설 45 · 재가급여 36·26·25·19).</div>
            </div>
            <div className="overflow-hidden rounded-xl border border-ink-200">
              <div className="flex items-center justify-between border-b border-ink-100 bg-ink-50/70 px-3 py-1.5">
                <b className="text-[12.5px] text-ink-700">운영 사업체(기관기호) {(memberModal.orgs ?? []).length}개</b>
                <span className="text-[11px] text-ink-600">승인하면 이 기관기호로 회원사 화면이 열립니다</span>
              </div>
              <table className="w-full text-[12px]">
                <tbody>
                  {(memberModal.orgs ?? []).map((o) => (
                    <tr key={o.id} className="border-b border-ink-100 last:border-b-0">
                      <td className="px-3 py-1.5">
                        <span className="font-bold text-ink-800">{o.name}</span>
                        {o.main ? <span className="ml-1 rounded bg-brand-50 px-1 text-[10px] font-bold text-brand-700">대표</span> : null}
                      </td>
                      <td className="px-2 py-1.5 text-ink-700">{orgTypeShort(o.type)}</td>
                      <td className="num px-3 py-1.5 text-right font-semibold text-ink-700">{orgCodeText(o.code)}</td>
                    </tr>
                  ))}
                  {!(memberModal.orgs ?? []).length ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-3 text-center text-[12px] text-ink-600">등록된 사업체(기관기호)가 없습니다.</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              <div className="border-t border-ink-100 bg-ink-50/60 px-3 py-1.5 text-[11.5px] text-ink-700">
                관리자 로그인 아이디 <b className="num text-ink-700">{memberModal.adminId || '—'}</b> · 비밀번호는 해시로만 보관(화면에 보이지 않음)
              </div>
            </div>
            {(() => {
              const o = memberModal.ops ?? seedOps(memberModal)
              const pct = Math.round((o.storageUsedMb / Math.max(1, o.storageLimitMb)) * 100)
              const bill = (hq.billing ?? []).find((b) => b.memberId === memberModal.id && b.month === today.slice(0, 7))
              return (
                <div className="rounded-xl border border-ink-200 bg-ink-50/40 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-bold text-ink-900">데이터 격리 · 저장용량 · 접속</span>
                    <Badge tone={o.isolation === '준비 중' ? 'gray' : 'brand'}>{o.isolation}</Badge>
                    <Badge tone={o.backup === '정상' ? 'brand' : o.backup === '지연' ? 'warn' : 'danger'}>백업 {o.backup}</Badge>
                    <span className="ml-auto text-[11.5px] text-ink-600">최근 백업 {o.backupAt.slice(5, 16)}</span>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center justify-between text-[11.5px] text-ink-700">
                        <span>첨부파일 저장용량</span>
                        <span className="num font-bold text-ink-700">{o.storageUsedMb.toLocaleString('ko-KR')} / {o.storageLimitMb.toLocaleString('ko-KR')}MB</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100">
                        <div className={cn('h-full rounded-full', pct >= 90 ? 'bg-danger-400' : pct >= 70 ? 'bg-warn-400' : 'bg-brand-500')} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                      <div className="mt-0.5 text-[11px] text-ink-600">사진·스캔·PDF 포함 · 한도의 {pct}%</div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[12px]">
                      <div className="rounded-lg bg-white px-2 py-1.5"><span className="block text-[10.5px] text-ink-600">최근 7일 접속</span><b className="num">{o.activeStaff7d}명</b></div>
                      <div className="rounded-lg bg-white px-2 py-1.5"><span className="block text-[10.5px] text-ink-600">오늘 기록</span><b className="num">{o.recordsToday}건</b></div>
                      <div className="rounded-lg bg-white px-2 py-1.5"><span className="block text-[10.5px] text-ink-600">API 응답</span><b className="num">{o.apiLatencyMs}ms · {o.traffic}</b></div>
                      <div className="rounded-lg bg-white px-2 py-1.5"><span className="block text-[10.5px] text-ink-600">이번 달 청구</span><b className="num">{bill ? `${bill.state} · ${won(bill.fee)}` : `${won(feeOfPlan(memberModal.plan))} · 청구 전`}</b></div>
                    </div>
                  </div>
                  <div className="mt-1.5 text-[11px] text-ink-600">
                    {o.isolatedAt ? `${o.isolatedAt} 테넌트 분리 완료 · ` : ''}회원사 자료는 다른 회원사와 섞이지 않습니다. 이 값은 본사 화면에만 보입니다.
                  </div>
                </div>
              )
            })()}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label="기관 유형" className="sm:col-span-2" hint="병설이면 여러 개를 함께 고릅니다. 유형에 따라 적용 평가 세트가 바뀝니다.">
                <div className="space-y-1.5">
                  {(['시설급여', '재가급여'] as const).map((g) => (
                    <div key={g} className="flex flex-wrap items-center gap-1.5">
                      <span className="w-[46px] shrink-0 text-[11px] font-bold text-ink-600">{g}</span>
                      {FACILITY_TYPES.filter((t) => t.group === g).map((t) => {
                        const on = memberModal.facilityTypes.includes(t.value)
                        return (
                          <button
                            key={t.value}
                            type="button"
                            onClick={() =>
                              setMemberModal({
                                ...memberModal,
                                facilityTypes: on
                                  ? memberModal.facilityTypes.filter((x) => x !== t.value)
                                  : [...memberModal.facilityTypes, t.value],
                              })
                            }
                            className={cn(
                              'rounded-lg border px-2 py-[4px] text-[12px] font-semibold',
                              on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                            )}
                          >
                            {on ? '✓ ' : ''}{t.label}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </Field>
              <Field label="요금제">
                <Pick
                  value={memberModal.plan}
                  onPick={(v) => setMemberModal({ ...memberModal, plan: v as MemberOrg['plan'] })}
                  size="sm"
                  options={['스탠다드', '베이직', '체험'].map((p) => ({ value: p, label: p }))}
                />
              </Field>
              <Field label="무료체험 종료일">
                <Inp type="date" value={memberModal.trialEndsAt ?? ''} onChange={(v) => setMemberModal({ ...memberModal, trialEndsAt: v || undefined })} />
              </Field>
              <Field label="원격 지원 동의" hint="회원사가 정합니다 — 본사가 바꿀 수 없습니다">
                <div className="flex items-center gap-1.5">
                  <Badge tone={memberModal.remoteConsent === '허용' ? 'brand' : memberModal.remoteConsent === '중지' ? 'danger' : 'warn'}>{memberModal.remoteConsent}</Badge>
                  <span className="text-[11.5px] text-ink-600">7-1 시설정보에서 변경</span>
                </div>
              </Field>
              <Field label="대표자">
                <Inp value={memberModal.ceo} onChange={(v) => setMemberModal({ ...memberModal, ceo: v })} />
              </Field>
              <Field label="실무 담당자">
                <Inp value={memberModal.contact} onChange={(v) => setMemberModal({ ...memberModal, contact: v })} />
              </Field>
              <Field label="연락처">
                <Inp value={memberModal.phone} onChange={(v) => setMemberModal({ ...memberModal, phone: v })} />
              </Field>
              <Field label="이메일">
                <Inp value={memberModal.email} onChange={(v) => setMemberModal({ ...memberModal, email: v })} />
              </Field>
              <Field label="가입 신청 / 승인" className="sm:col-span-2">
                <div className="num text-[13px] text-ink-800">신청 {memberModal.appliedAt} · 승인 {memberModal.joinedAt ?? '—'}</div>
              </Field>
              <Field label="메모" className="sm:col-span-2">
                <Area value={memberModal.memo} onChange={(v) => setMemberModal({ ...memberModal, memo: v })} rows={3} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-1.5 border-t border-ink-100 pt-2.5">
              {memberModal.status === '승인대기' ? <Btn size="sm" variant="primary" onClick={() => { approveMember(memberModal); setMemberModal(null) }}>가입 승인</Btn> : null}
              {memberModal.status === '활성' ? <Btn size="sm" variant="danger" onClick={() => { setMemberStatus(memberModal, '이용정지'); setMemberModal(null) }}>이용 정지</Btn> : null}
              {memberModal.status === '이용정지' ? <Btn size="sm" onClick={() => { setMemberStatus(memberModal, '활성'); setMemberModal(null) }}>이용 해제</Btn> : null}
              <Btn size="sm" onClick={() => goSection('audit')}>감사로그 보기</Btn>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 가입 신청 접수 */}
      <Modal open={newMember} onClose={() => setNewMember(false)} title="회원사 가입 신청 접수" sub="홈페이지 가입 신청(#apply)과 같은 내용입니다. 접수 후 [승인]하면 계정이 열립니다." size="lg">
        <form onSubmit={submitApplication} className="grid gap-2.5 sm:grid-cols-2">
          <Field label="기관명" required className="sm:col-span-2">
            <input name="name" placeholder="예) 한빛요양원" className="field" />
          </Field>
          <Field label="기관 유형" required className="sm:col-span-2" hint="병설이면 여러 개를 함께 고를 수 있습니다">
            <div className="space-y-1.5">
              {(['시설급여', '재가급여'] as const).map((g) => (
                <div key={g} className="flex flex-wrap items-center gap-1.5">
                  <span className="w-[46px] shrink-0 text-[11px] font-bold text-ink-600">{g}</span>
                  {FACILITY_TYPES.filter((t) => t.group === g).map((t) => {
                    const on = newForm.facilityTypes.includes(t.value)
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() =>
                          setNewForm({
                            ...newForm,
                            facilityTypes: on ? newForm.facilityTypes.filter((x) => x !== t.value) : [...newForm.facilityTypes, t.value],
                          })
                        }
                        className={cn(
                          'rounded-lg border px-2 py-[4px] text-[12px] font-semibold',
                          on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                        )}
                      >
                        {on ? '✓ ' : ''}{t.label}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </Field>
          <Field label="희망 요금제">
            <Pick
              value={newForm.plan}
              onPick={(v) => setNewForm({ ...newForm, plan: v as MemberOrg['plan'] })}
              size="sm"
              options={['스탠다드', '베이직', '체험'].map((p) => ({ value: p, label: p }))}
            />
          </Field>
          <Field label="대표자">
            <input name="ceo" className="field" />
          </Field>
          <Field label="담당자">
            <input name="contact" className="field" />
          </Field>
          <Field label="연락처">
            <input name="phone" className="field" />
          </Field>
          <Field label="이메일">
            <input name="email" className="field" />
          </Field>
          <Field label="주소" className="sm:col-span-2">
            <input name="address" className="field" />
          </Field>
          <Field label="메모" className="sm:col-span-2">
            <input name="memo" placeholder="예) 평가 준비 상담 희망" className="field" />
          </Field>
          <div className="sm:col-span-2 flex justify-end gap-1.5">
            <Btn onClick={() => setNewMember(false)}>취소</Btn>
            <Btn variant="primary" type="submit">접수</Btn>
          </div>
        </form>
      </Modal>

      {/* 원격 지원 요청 */}
      <Modal
        open={!!remoteAsk}
        onClose={() => setRemoteAsk(null)}
        title={`${remoteAsk?.name ?? ''} 원격 지원 요청`}
        sub="이 회원사는 '요청 시 허용'으로 두었습니다. 회원사가 7-1 시설정보에서 승인해야 접속됩니다."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setRemoteAsk(null)}>취소</Btn>
            <Btn variant="primary" onClick={sendRemoteRequest}>요청 보내기</Btn>
          </>
        }
      >
        <Field label="요청 사유" hint="회원사 화면에 그대로 보입니다">
          <Area value={remoteReason} onChange={setRemoteReason} rows={3} placeholder="예) 2-1 저장 오류를 재현해 확인하겠습니다." />
        </Field>
      </Modal>

      {/* 배포 작성 */}
      <Modal
        open={!!releaseForm}
        onClose={() => setReleaseForm(null)}
        title="배포 작성"
        sub="공지·평가 서류 개정판·공단 서식을 작성해 전체 회원사에 배포합니다."
        size="lg"
        footer={
          releaseForm ? (
            <>
              <Btn onClick={() => setReleaseForm(null)}>취소</Btn>
              <Btn onClick={() => saveRelease({ ...releaseForm, status: '작성 중' })}>초안 저장</Btn>
              <Btn
                variant="primary"
                onClick={() => {
                  if (!releaseForm.title.trim()) {
                    setFlash('제목을 넣어 주세요.')
                    return
                  }
                  saveRelease({ ...releaseForm, status: '배포됨', distributedAt: today })
                }}
              >
                저장 후 배포
              </Btn>
            </>
          ) : null
        }
      >
        {releaseForm ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="구분">
              <Pick
                value={releaseForm.kind}
                onPick={(v) => setReleaseForm({ ...releaseForm, kind: v as HqRelease['kind'] })}
                size="sm"
                options={['공지', '매뉴얼', '서식'].map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="판 번호" hint="매뉴얼·서식만 (예: 2026-12)">
              <Inp value={releaseForm.version} onChange={(v) => setReleaseForm({ ...releaseForm, version: v })} />
            </Field>
            <Field label="제목" required className="sm:col-span-2">
              <Inp value={releaseForm.title} onChange={(v) => setReleaseForm({ ...releaseForm, title: v })} />
            </Field>
            <Field label="내용" className="sm:col-span-2">
              <Area value={releaseForm.body} onChange={(v) => setReleaseForm({ ...releaseForm, body: v })} rows={6} />
            </Field>
            <Field label="배포 대상" hint="지금은 전체 회원사 배포입니다" className="sm:col-span-2">
              <div className="rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-[12.5px] text-ink-800">
                전체 {hq.members.length}곳 · 기관 유형별 평가지표 세트는 10-11에 탑재되어 있습니다.
              </div>
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* 문의 상세 */}
      <Modal
        open={!!ticketModal}
        onClose={() => setTicketModal(null)}
        title={ticketModal?.title ?? ''}
        sub={ticketModal ? `${memberName(hq, ticketModal.memberId)} · ${ticketModal.screen} · ${ticketModal.createdAt} · ${ticketModal.status}` : ''}
        size="lg"
        footer={
          ticketModal ? (
            <>
              <Btn onClick={() => setTicketModal(null)}>닫기</Btn>
              <Btn onClick={() => setTicketStatus(ticketModal, ticketModal.status === '접수' ? '처리 중' : '접수')}>
                {ticketModal.status === '접수' ? '처리 중으로' : '접수로 되돌리기'}
              </Btn>
              <Btn
                variant="primary"
                onClick={() => {
                  const m = hq.members.find((x) => x.id === ticketModal.memberId)
                  if (m) {
                    setTicketModal(null)
                    askRemote(m)
                  }
                }}
              >
                <Icon.monitor className="h-3.5 w-3.5" /> 바로 원격 지원
              </Btn>
              <Btn variant="primary" onClick={sendReply}>
                답변 등록
              </Btn>
            </>
          ) : null
        }
      >
        {ticketModal ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-ink-200 bg-ink-50/70 px-3 py-2.5 text-[13.5px] leading-relaxed text-ink-700">{ticketModal.body}</div>
            <div className="space-y-2">
              <div className="text-[12.5px] font-bold text-ink-700">답변 {ticketModal.replies.length}건</div>
              {ticketModal.replies.map((r, i) => (
                <div key={i} className="rounded-xl border border-hq-200 bg-hq-50/60 px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[11.5px] text-hq-700">
                    <b>{r.by}</b>
                    <span className="num text-ink-600">{r.at}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-ink-700">{r.text}</p>
                </div>
              ))}
              {!ticketModal.replies.length ? <div className="rounded-lg bg-ink-50 px-3 py-4 text-center text-[12.5px] text-ink-600">아직 답변이 없습니다.</div> : null}
            </div>
            <Field label="답변 작성" hint="회원사 문의 화면에 그대로 보입니다">
              <Area value={reply} onChange={setReply} rows={3} placeholder="예) 확인했습니다. 원격 지원으로 들어가 저장 경로를 점검하겠습니다." />
            </Field>
          </div>
        ) : null}
      </Modal>

      <Toast msg={flash} />
    </div>
  )
}


/* ───────────────────────── HQ-6 서비스 제어 ─────────────────────────
 * 본사가 회원사 화면의 메뉴·기능을 일괄로 켜고 끈다.
 *  · 재무회계처럼 요금제별로 숨기는 메뉴를 여기서 정한다.
 *  · 요금제를 골라 두면 그 요금제 회원사에만 적용되고(빈 값 = 전체),
 *    회원사 화면은 다시 로그인하지 않아도 다음 화면부터 바로 반영된다.
 *  · 홈페이지 공지 띠는 회원사 첫 화면 위에 그대로 뜬다.
 * ──────────────────────────────────────────────────────────────────── */

function HqControl() {
  const { state, update, setFlash } = useStore()
  const svc = state.hq?.service ?? { groups: {}, features: {}, banner: { on: false, text: '' } }
  const plan = currentPlan(state)
  const primary = state.hq?.members?.find((m) => m.primary)
  const [bannerText, setBannerText] = useState(svc.banner.text)
  const plans: MemberOrg['plan'][] = ['스탠다드', '베이직', '체험']

  const log = (detail: string) =>
    update((d) => {
      d.hq.audit.unshift({
        id: `au${Date.now()}${Math.random().toString(36).slice(2, 5)}`,
        at: nowStamp(),
        actor: d.hq.session?.name ?? HQ_NAME,
        action: '서비스 제어',
        detail,
      })
      if (d.hq.audit.length > 500) d.hq.audit = d.hq.audit.slice(0, 500)
    })

  const setGroup = (id: string, patch: Partial<{ on: boolean; plans: MemberOrg['plan'][] }>) => {
    update((d) => {
      const cur = d.hq.service.groups[id] ?? { on: true, plans: [] }
      d.hq.service.groups[id] = { ...cur, ...patch }
    })
  }
  const setFeature = (key: string, patch: Partial<{ on: boolean; plans: MemberOrg['plan'][] }>) => {
    update((d) => {
      const cur = d.hq.service.features[key] ?? { on: true, plans: [] }
      d.hq.service.features[key] = { ...cur, ...patch }
    })
  }

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-[20px] font-extrabold tracking-tight text-ink-900">서비스 제어</h1>
        <p className="mt-0.5 text-[13px] text-ink-700">
          가입한 모든 요양원(회원사)의 메뉴·기능을 본사에서 일괄로 켜고 끕니다. 요금제별로 다르게 적용할 수 있고, 회원사 화면에는 다음 화면부터
          바로 반영됩니다.
        </p>
      </div>

      <Banner tone="blue">
        지금 <b>제1호 {primary?.name ?? '회원사'}</b>(요금제 <b>{primary?.plan ?? plan}</b>) 화면에 적용되는 값입니다. 재무회계를 끄면 그
        회원사 좌측 메뉴에서 그 대분류가 통째로 사라지고, 열려 있던 화면은 ‘사용하지 않는 메뉴’ 안내로 바뀝니다.
      </Banner>

      <Card>
        <CardHead
          title="메뉴 대분류 일괄 On/Off"
          sub="요금제 칸을 비우면 전체 회원사에 적용됩니다. 끄면 그 대분류가 회원사 메뉴에서 사라집니다."
          icon={<Icon.grid />}
          right={<Badge tone="brand">{SERVICE_GROUPS.filter((g) => (svc.groups[g.id]?.on ?? true)).length} / {SERVICE_GROUPS.length} 노출</Badge>}
        />
        <div className="divide-y divide-ink-100">
          {SERVICE_GROUPS.map((g) => {
            const sw = svc.groups[g.id] ?? { on: true, plans: [] }
            const live = switchAllows(sw, plan)
            return (
              <div key={g.id} data-svc-group={g.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3.5 py-2">
                <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-md bg-ink-100 text-[12px] font-extrabold text-ink-800">{g.id}</span>
                <span className="min-w-0 flex-1 text-[13.5px] font-bold text-ink-800">
                  {g.label}
                  {g.id === '12' ? <span className="ml-1.5 rounded bg-ink-50 px-1 py-[1px] text-[10.5px] font-semibold text-ink-600">데모 스위치 · 내용은 그대로</span> : null}
                </span>
                <button
                  type="button"
                  role="switch"
                  data-svc-switch={g.id}
                  aria-checked={sw.on}
                  onClick={() => {
                    setGroup(g.id, { on: !sw.on })
                    log(`${g.id}번 ${g.label} 메뉴를 ${sw.on ? '숨김' : '노출'}으로 바꿨습니다.${sw.plans.length ? ` (${sw.plans.join('·')})` : ' (전체 요금제)'}`)
                    setFlash(`${g.id}번 ${g.label} — ${!sw.on ? '노출' : '숨김'}으로 바꿨습니다. 회원사 화면에 바로 반영됩니다.`)
                  }}
                  className={cn(
                    'relative h-5 w-9 shrink-0 rounded-full transition',
                    sw.on ? 'bg-brand-500' : 'bg-ink-300',
                  )}
                  title={sw.on ? '끄기 — 회원사 메뉴에서 숨김' : '켜기 — 회원사 메뉴에 노출'}
                >
                  <span className={cn('absolute top-[2px] h-4 w-4 rounded-full bg-white shadow transition', sw.on ? 'left-[18px]' : 'left-[2px]')} />
                </button>
                <span className={cn('w-[42px] shrink-0 text-[11.5px] font-bold', sw.on ? 'text-brand-700' : 'text-ink-600')}>{sw.on ? '노출' : '숨김'}</span>
                <span className="flex items-center gap-0.5">
                  {plans.map((p) => {
                    const on = sw.plans.includes(p)
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          const next = on ? sw.plans.filter((x) => x !== p) : [...sw.plans, p]
                          setGroup(g.id, { plans: next })
                        }}
                        className={cn(
                          'rounded border px-1.5 py-[1px] text-[11px] font-semibold',
                          on ? 'border-hq-500 bg-hq-50 text-hq-800' : 'border-ink-200 bg-white text-ink-600 hover:border-hq-300',
                        )}
                        title="이 요금제에만 적용"
                      >
                        {p}
                      </button>
                    )
                  })}
                  <span className="ml-1 w-[74px] shrink-0 text-right text-[10.5px] text-ink-600">
                    제1호: <b className={live ? 'text-brand-700' : 'text-danger-600'}>{live ? '노출' : '숨김'}</b>
                  </span>
                </span>
              </div>
            )
          })}
        </div>
        <div className="border-t border-ink-100 bg-ink-50/60 px-3.5 py-1.5 text-[11.5px] text-ink-700">
          요금제 칩(<b>스탠다드·베이직·체험</b>)은 이 스위치를 적용할 요금제입니다. 아무 칩도 고르지 않으면 <b>전체 요금제</b>에 적용됩니다.
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHead title="기능 스위치" sub="메뉴 대분류와 별개로 특정 기능만 잠급니다." icon={<Icon.alert />} />
          <div className="divide-y divide-ink-100">
            {SERVICE_FEATURES.map((f) => {
              const sw = svc.features[f.key] ?? { on: true, plans: [] }
              const live = switchAllows(sw, plan)
              return (
                <div key={f.key} className="flex items-center gap-2 px-3.5 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-bold text-ink-800">{f.label}</span>
                    <span className="block text-[11.5px] text-ink-600">{f.desc}</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sw.on}
                    onClick={() => {
                      setFeature(f.key, { on: !sw.on })
                      log(`${f.label} 기능을 ${sw.on ? '숨김' : '노출'}으로 바꿨습니다.`)
                      setFlash(`${f.label} — ${!sw.on ? '노출' : '숨김'}으로 바꿨습니다.`)
                    }}
                    className={cn('relative h-5 w-9 shrink-0 rounded-full transition', sw.on ? 'bg-brand-500' : 'bg-ink-300')}
                  >
                    <span className={cn('absolute top-[2px] h-4 w-4 rounded-full bg-white shadow transition', sw.on ? 'left-[18px]' : 'left-[2px]')} />
                  </button>
                  <span className={cn('w-[34px] text-[11.5px] font-bold', live ? 'text-brand-700' : 'text-danger-600')}>{live ? '노출' : '숨김'}</span>
                </div>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHead
            title="회원사 첫 화면 공지 띠"
            sub="켜면 모든 회원사 일일 현황판 위에 이 문장이 뜹니다."
            icon={<Icon.bell />}
            right={<Badge tone={svc.banner.on ? 'brand' : 'gray'}>{svc.banner.on ? '표시 중' : '꺼짐'}</Badge>}
          />
          <div className="space-y-2 p-3.5">
            <Inp value={bannerText} onChange={setBannerText} placeholder="예) 12월 6일 02:00~04:00 정기 점검 — 저장은 자동으로 이어집니다." />
            <div className="flex flex-wrap gap-1.5">
              <Btn
                size="sm"
                variant="primary"
                onClick={() => {
                  update((d) => {
                    d.hq.service.banner = { on: true, text: bannerText.trim() }
                  })
                  log(`회원사 첫 화면 공지 띠를 켰습니다. 「${bannerText.trim().slice(0, 40)}」`)
                  setFlash('회원사 첫 화면에 공지 띠를 띄웠습니다.')
                }}
                disabled={!bannerText.trim()}
              >
                <Icon.check className="h-3.5 w-3.5" /> 표시하기
              </Btn>
              <Btn
                size="sm"
                onClick={() => {
                  update((d) => {
                    d.hq.service.banner = { on: false, text: bannerText }
                  })
                  log('회원사 첫 화면 공지 띠를 껐습니다.')
                  setFlash('공지 띠를 껐습니다.')
                }}
              >
                끄기
              </Btn>
            </div>
            <p className="text-[11.5px] leading-relaxed text-ink-600">
              띠는 회원사 화면 위쪽에 ‘본사 공지’ 배지와 함께 뜨고, 회원이 [닫기]를 누르면 그 화면에서는 접힙니다.
            </p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHead title="최근 서비스 제어 기록" sub="본사 감사로그에 함께 남습니다" icon={<Icon.doc />} />
        <div className="divide-y divide-ink-100">
          {state.hq.audit.filter((a) => a.action === '서비스 제어').slice(0, 6).map((a) => (
            <div key={a.id} className="flex items-start gap-2 px-3.5 py-1.5">
              <span className="num w-[104px] shrink-0 text-[11px] text-ink-600">{a.at}</span>
              <span className="min-w-0 flex-1 text-[12.5px] text-ink-700">{a.detail}</span>
            </div>
          ))}
          {!state.hq.audit.some((a) => a.action === '서비스 제어') ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-ink-600">아직 바꾼 기록이 없습니다 — 지금은 모든 메뉴가 켜져 있습니다.</div>
          ) : null}
        </div>
      </Card>
    </div>
  )
}

function sortAudit(list: HqAudit[]): HqAudit[] {
  return [...list].sort((a, b) => b.at.localeCompare(a.at))
}

function HqNav({
  section,
  go,
  counts,
}: {
  section: Section
  go: (s: Section) => void
  counts: { members: number; pending: number; tickets: number; requests: number; unpaid?: number }
}) {
  return (
    <>
      <div className="px-3 pb-2 pt-3">
        <div className="flex items-center gap-1.5 rounded-xl bg-brand-400/15 px-2.5 py-2">
          <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-400 text-hq-900">
            <Icon.monitor className="h-3.5 w-3.5" />
          </span>
          <div className="leading-tight">
            <div className="text-[12px] font-extrabold text-white">HQ 본사 슈퍼어드민</div>
            <div className="text-[10.5px] text-hq-300">플랫폼 전체 회원사</div>
          </div>
        </div>
      </div>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {NAV.map((n) => {
          const on = section === n.key
          const badge = n.key === 'members' ? counts.pending : n.key === 'tickets' ? counts.tickets : n.key === 'billing' ? (counts.unpaid ?? 0) : 0
          return (
            <button
              key={n.key}
              onClick={() => go(n.key)}
              className={cn('flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left transition', on ? 'bg-white/10 text-white' : 'text-hq-200 hover:bg-white/5')}
            >
              <span className={cn('num mt-[1px] w-[34px] shrink-0 rounded px-1 py-[1px] text-center text-[10.5px] font-extrabold', on ? 'bg-brand-400 text-hq-900' : 'bg-white/10 text-hq-300')}>
                {n.no}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1">
                  <span className={cn('block text-[13.5px] font-bold', on ? 'text-white' : 'text-hq-100')}>{n.label}</span>
                  {badge ? <span className="num rounded bg-warn-300 px-1 py-[1px] text-[10.5px] font-extrabold text-hq-900">{badge}</span> : null}
                  {n.key === 'members' && counts.requests ? <span className="rounded bg-accent-300 px-1 py-[1px] text-[10px] font-extrabold text-hq-900">요청</span> : null}
                </span>
                <span className={cn('mt-0.5 block text-[10.5px] leading-snug', on ? 'text-hq-200' : 'text-hq-400')}>{n.desc}</span>
              </span>
            </button>
          )
        })}
      </nav>
      <div className="shrink-0 border-t border-white/10 px-3 py-2.5 text-[10.5px] leading-relaxed text-hq-400">
        본사 계정은 요양원 직원 명부와 별개입니다.
        <br />
        요양원 내부 직원·권한 = 각 기관의 <b className="text-hq-200">5-1 직원 정보 · 5-4 권한 설정</b>
      </div>
    </>
  )
}

function Dash({
  members,
  pending,
  tickets,
  requests,
  releases,
  audit,
  rows,
  avgEval,
  go,
  openTicket,
  alerts,
  benchOn,
  onAlert,
}: {
  members: MemberOrg[]
  pending: number
  tickets: CsTicket[]
  requests: number
  releases: HqRelease[]
  audit: HqAudit[]
  rows: HqBillingRow[]
  avgEval: number
  go: (s: Section) => void
  openTicket: (t: CsTicket) => void
  alerts: HqAlertItem[]
  benchOn: boolean
  onAlert: (key: AlertKey) => void
}) {
  const active = members.filter((m) => m.status === '활성')
  const storageOf = (m: MemberOrg) => {
    const o = m.ops
    return o ? Math.round((o.storageUsedMb / Math.max(1, o.storageLimitMb)) * 100) : 0
  }
  const statusCounts = (['활성', '승인대기', '이용정지', '해지'] as const).map((s) => ({ s, n: members.filter((m) => m.status === s).length }))
  const planCounts = (['스탠다드', '베이직', '체험'] as const).map((p) => ({ p, n: members.filter((m) => m.plan === p).length }))
  /* 용량이 가장 찬 회원사부터 — 1,000곳에서도 지켜볼 곳만 보여 준다 */
  const watch = [...members].sort((a, b) => storageOf(b) - storageOf(a)).slice(0, 6)
  const thisMonth = todayISO().slice(0, 7)
  const sumFee = members.filter((m) => m.status !== '승인대기').reduce((a, m) => a + feeOfPlan(m.plan), 0)
  const sumPaid = rows.filter((b) => b.state === '결제 완료').reduce((a, b) => a + b.fee, 0)
  const sumOver = rows.filter((b) => b.state === '연체').reduce((a, b) => a + b.fee, 0)
  const invWait = rows.filter((b) => b.invoice === '발행 대기').length
  const storage = members.reduce((a, m) => a + (m.ops?.storageUsedMb ?? 0), 0)
  const storageLimit = members.reduce((a, m) => a + (m.ops?.storageLimitMb ?? 0), 0)
  const remoteMonth = audit.filter((a) => a.action === '원격 접속' && a.at.startsWith(thisMonth)).length
  const distributed = releases.filter((r) => r.status === '배포됨').length
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-extrabold tracking-tight text-ink-900">본사 대시보드</h1>
          <p className="mt-0.5 text-[13px] text-ink-700">플랫폼에 가입한 요양원 전체의 현황을 봅니다. 각 요양원 내부 화면이 아니라 회원사 운영을 관리하는 자리입니다.</p>
        </div>
        <div className="flex gap-1.5">
          <Btn size="sm" onClick={() => go('members')}>
            <Icon.user className="h-3.5 w-3.5" /> 회원사 관리
          </Btn>
          <Btn size="sm" variant="primary" onClick={() => go('tickets')}>
            <Icon.bell className="h-3.5 w-3.5" /> 문의 {tickets.length}
          </Btn>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="전체 회원사" value={`${members.length}`} unit="곳" />
        <Stat label="활성" value={`${active.length}`} unit="곳" tone="brand" />
        <Stat label="승인 대기" value={`${pending}`} unit="곳" tone={pending ? 'warn' : 'gray'} />
        <Stat label="미해결 문의" value={`${tickets.length}`} unit="건" tone={tickets.length ? 'danger' : 'gray'} />
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="이번 달 원격 지원" value={`${remoteMonth}`} unit="회" tone="blue" />
        <Stat label="원격 요청 대기" value={`${requests}`} unit="건" tone={requests ? 'warn' : 'gray'} />
        <Stat label="배포한 자료" value={`${distributed}`} unit="건" />
        <Stat label="활성 회원사 평균 평가" value={`${avgEval}`} unit="%" tone="violet" />
      </div>

      <Card>
        <CardHead
          title="이상 기관 우선 알림"
          sub={benchOn ? `가상 1,000곳 포함 ${members.length.toLocaleString('ko-KR')}곳에서 지금 손봐야 할 곳만 추렸습니다` : '미납·용량·백업·미접속에서 지금 손봐야 할 곳만 추렸습니다'}
          icon={<Icon.alert />}
          right={<Badge tone={alerts.some((a) => a.tone === 'danger' && a.count) ? 'danger' : 'brand'}>조치 필요 {alerts.reduce((a, x) => a + x.count, 0).toLocaleString('ko-KR')}건</Badge>}
        />
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-5">
          {alerts.map((a) => (
            <button
              key={a.id}
              onClick={() => onAlert(a.id as AlertKey)}
              className={cn(
                'rounded-xl border px-3 py-2 text-left transition hover:shadow-sm',
                a.count === 0 ? 'border-ink-200 bg-white' : a.tone === 'danger' ? 'border-danger-200 bg-danger-50/50' : 'border-warn-200 bg-warn-50/50',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[12px] font-bold text-ink-800">{a.label}</span>
                <span className={cn('num text-[16px] font-extrabold', a.count === 0 ? 'text-ink-500' : a.tone === 'danger' ? 'text-danger-600' : 'text-warn-700')}>
                  {a.count.toLocaleString('ko-KR')}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-ink-600">{a.count === 0 ? '없음' : a.sample}{a.count > 2 ? ' 외' : ''}</div>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-ink-100 px-3.5 py-2">
          <span className="text-[11.5px] font-bold text-ink-700">상태 분포</span>
          <div className="flex min-w-[180px] flex-1 overflow-hidden rounded-full bg-ink-100">
            {statusCounts.map(({ s, n }) => (
              <div
                key={s}
                className={cn('h-2.5', s === '활성' ? 'bg-brand-500' : s === '승인대기' ? 'bg-warn-400' : s === '이용정지' ? 'bg-danger-400' : 'bg-ink-300')}
                style={{ width: `${(n / Math.max(1, members.length)) * 100}%` }}
                title={`${s} ${n}곳`}
              />
            ))}
          </div>
          {statusCounts.map(({ s, n }) => (
            <span key={s} className="num text-[11.5px] text-ink-700">
              {s} <b className="text-ink-800">{n.toLocaleString('ko-KR')}</b>
            </span>
          ))}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {planCounts.map(({ p, n }) => (
              <span key={p} className="num text-[11.5px] text-ink-700">
                {p} <b className="text-ink-800">{n.toLocaleString('ko-KR')}</b>
              </span>
            ))}
          </span>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHead title="회원사 현황" sub="기관 유형·요금제·평가 달성률" icon={<Icon.grid />} right={<Btn size="xs" onClick={() => go('members')}>전체 관리</Btn>} />
          <div className="divide-y divide-ink-100 sm:hidden">
            {members.slice(0, 8).map((m) => (
              <div key={m.id} className="flex flex-wrap items-center gap-1.5 px-3 py-2">
                <b className="text-[13px] text-ink-900">{m.name}</b>
                {m.primary ? <span className="rounded bg-accent-50 px-1 text-[10px] font-bold text-accent-700">이 화면</span> : null}
                <Badge tone={MEMBER_STATUS_TONE[m.status]}>{m.status}</Badge>
                <span className="ml-auto num text-[11.5px] text-ink-700">입소 {m.residents} · 직원 {m.staffCount}</span>
                <span className="w-full text-[11px] text-ink-600">{facilityText(m.facilityTypes)} · 평가 {m.evalPct}%</span>
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto sm:block">
            <table className="grid-table min-w-[760px]">
              <thead>
                <tr>
                  <th>기관</th>
                  <th className="w-[120px]">기관 유형</th>
                  <th className="w-[96px]">상태</th>
                  <th className="w-[92px] text-right">입소/직원</th>
                  <th className="w-[88px]">평가</th>
                  <th className="w-[86px]">원격</th>
                </tr>
              </thead>
              <tbody>
                {members.slice(0, 8).map((m) => (
                  <tr key={m.id}>
                    <td>
                      <span className="num mr-1 text-[10.5px] font-bold text-ink-600">{memberNoText(m.memberNo)}</span>
                      <b className="text-[13px] text-ink-800">{m.name}</b>
                      {m.primary ? <span className="ml-1 rounded bg-brand-50 px-1 py-[1px] text-[10px] font-bold text-brand-700">{memberOrdinal(m.memberNo)}</span> : null}
                    </td>
                    <td className="text-[11.5px] leading-snug text-ink-700">{facilityText(m.facilityTypes)}</td>
                    <td>
                      <Badge tone={MEMBER_STATUS_TONE[m.status]}>{m.status}</Badge>
                    </td>
                    <td className="num text-right text-[12px]">{m.residents} / {m.staffCount}</td>
                    <td className="num text-[12px] font-bold text-ink-800">{m.evalPct}%</td>
                    <td>
                      <Badge tone={m.remoteConsent === '허용' ? 'brand' : m.remoteConsent === '중지' ? 'danger' : 'warn'}>{m.remoteConsent}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {members.length > 8 ? (
            <div className="flex flex-wrap items-center gap-1 border-t border-ink-100 px-3.5 py-2 text-[11.5px] text-ink-700">
              최근 가입 순 8곳만 표시 · 외 <b className="num text-ink-800">{(members.length - 8).toLocaleString('ko-KR')}</b>곳
              <button onClick={() => go('members')} className="ml-auto rounded-lg border border-ink-200 px-2 py-0.5 font-semibold text-ink-800 hover:bg-ink-50">회원사 관리에서 전체 보기</button>
            </div>
          ) : null}
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHead title="처리할 일" icon={<Icon.alert />} />
            <div className="space-y-1.5 p-3">
              <button onClick={() => go('members')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-hq-300 hover:bg-hq-50/50">
                <span className="text-[13px] font-semibold text-ink-700">가입 승인 대기</span>
                <Badge tone={pending ? 'warn' : 'brand'}>{pending}곳</Badge>
              </button>
              <button onClick={() => go('members')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-hq-300 hover:bg-hq-50/50">
                <span className="text-[13px] font-semibold text-ink-700">원격 지원 요청</span>
                <Badge tone={requests ? 'warn' : 'brand'}>{requests}건</Badge>
              </button>
              <button onClick={() => go('tickets')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-hq-300 hover:bg-hq-50/50">
                <span className="text-[13px] font-semibold text-ink-700">미해결 문의</span>
                <Badge tone={tickets.length ? 'danger' : 'brand'}>{tickets.length}건</Badge>
              </button>
              <button onClick={() => go('releases')} className="flex w-full items-center justify-between rounded-lg border border-ink-100 px-3 py-2 text-left hover:border-hq-300 hover:bg-hq-50/50">
                <span className="text-[13px] font-semibold text-ink-700">작성 중인 배포</span>
                <Badge tone="gray">{releases.filter((r) => r.status === '작성 중').length}건</Badge>
              </button>
            </div>
          </Card>

          <Card>
            <CardHead title="최근 문의" icon={<Icon.bell />} right={<Btn size="xs" onClick={() => go('tickets')}>전체</Btn>} />
            <div className="divide-y divide-ink-100">
              {tickets.slice(0, 3).map((t) => (
                <button key={t.id} onClick={() => openTicket(t)} className="w-full px-3.5 py-2 text-left hover:bg-ink-50">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={t.urgency === '급함' ? 'danger' : 'gray'}>{t.urgency}</Badge>
                    <b className="min-w-0 flex-1 truncate text-[12.5px] text-ink-800">{t.title}</b>
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-600">{members.find((m) => m.id === t.memberId)?.name ?? '—'} · {t.createdAt}</div>
                </button>
              ))}
              {!tickets.length ? <div className="px-3 py-6 text-center text-[12.5px] text-ink-600">미해결 문의가 없습니다.</div> : null}
            </div>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <button onClick={() => go('billing')} className="text-left">
          <Stat label="이번 달 청구" value={won(sumFee)} />
        </button>
        <button onClick={() => go('billing')} className="text-left">
          <Stat label="수납 완료" value={won(sumPaid)} tone="brand" />
        </button>
        <button onClick={() => go('billing')} className="text-left">
          <Stat label="연체" value={won(sumOver)} tone={sumOver ? 'danger' : 'gray'} />
        </button>
        <button onClick={() => go('billing')} className="text-left">
          <Stat label="세금계산서 발행 대기" value={`${invWait}`} unit="건" tone={invWait ? 'warn' : 'gray'} />
        </button>
      </div>

      <Card>
        <CardHead
          title="회원사 데이터 · 접속 모니터링"
          sub="테넌트 격리 · 백업 · 첨부 저장용량 · 최근 7일 접속"
          icon={<Icon.monitor />}
          right={
            <span className="flex items-center gap-2">
              <span className="num text-[11.5px] text-ink-700">전체 {Math.round(storage / Math.max(1, storageLimit) * 100)}% · {storage.toLocaleString('ko-KR')}MB / {storageLimit.toLocaleString('ko-KR')}MB</span>
              <Btn size="xs" onClick={() => go('members')}>회원사 관리</Btn>
            </span>
          }
        />
        <div className="divide-y divide-ink-100 sm:hidden">
          {watch.map((m) => {
            const o = m.ops ?? seedOps(m)
            const pct = Math.round((o.storageUsedMb / Math.max(1, o.storageLimitMb)) * 100)
            return (
              <button key={m.id} onClick={() => go('members')} className="block w-full px-3 py-2 text-left">
                <div className="flex flex-wrap items-center gap-1.5">
                  <b className="text-[13px] text-ink-900">{m.name}</b>
                  <Badge tone={o.isolation === '준비 중' ? 'gray' : 'brand'}>{o.isolation}</Badge>
                  <Badge tone={o.traffic === '정상' ? 'brand' : o.traffic === '주의' ? 'warn' : 'danger'}>{o.traffic}</Badge>
                  <span className="ml-auto num text-[11.5px] text-ink-700">저장 {pct}%</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
                  <div className={cn('h-full rounded-full', pct >= 90 ? 'bg-danger-400' : pct >= 70 ? 'bg-warn-400' : 'bg-brand-500')} style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
                <div className="mt-1 text-[11px] text-ink-600">7일 접속 {o.activeStaff7d}명 · 오늘 기록 {o.recordsToday}건 · 응답 {o.apiLatencyMs}ms</div>
              </button>
            )
          })}
        </div>
        <div className="hidden overflow-x-auto sm:block">
          <table className="grid-table min-w-[820px]">
            <thead>
              <tr>
                <th>회원사</th>
                <th className="w-[132px]">데이터 격리</th>
                <th className="w-[160px]">첨부 저장용량</th>
                <th className="w-[92px] text-right">7일 접속</th>
                <th className="w-[92px] text-right">오늘 기록</th>
                <th className="w-[130px]">API · 트래픽</th>
              </tr>
            </thead>
            <tbody>
              {watch.map((m) => {
                const o = m.ops ?? seedOps(m)
                const pct = Math.round((o.storageUsedMb / Math.max(1, o.storageLimitMb)) * 100)
                return (
                  <tr key={m.id}>
                    <td>
                      <b className="text-[13px] text-ink-800">{m.name}</b>
                      <div className="text-[11px] text-ink-600">백업 {o.backup} · {o.backupAt.slice(5, 16)}</div>
                    </td>
                    <td>
                      <Badge tone={o.isolation === '준비 중' ? 'gray' : 'brand'}>{o.isolation}</Badge>
                      {o.isolatedAt ? <div className="num mt-0.5 text-[10.5px] text-ink-600">{o.isolatedAt} 격리</div> : null}
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-[74px] overflow-hidden rounded-full bg-ink-100">
                          <div className={cn('h-full rounded-full', pct >= 90 ? 'bg-danger-400' : pct >= 70 ? 'bg-warn-400' : 'bg-brand-500')} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                        <span className="num text-[11.5px] font-bold text-ink-800">{pct}%</span>
                      </div>
                      <div className="num text-[10.5px] text-ink-600">{o.storageUsedMb.toLocaleString('ko-KR')} / {o.storageLimitMb.toLocaleString('ko-KR')}MB</div>
                    </td>
                    <td className="num text-right text-[12px]">{o.activeStaff7d}명</td>
                    <td className="num text-right text-[12px]">{o.recordsToday}건</td>
                    <td>
                      <Badge tone={o.traffic === '정상' ? 'brand' : o.traffic === '주의' ? 'warn' : 'danger'}>{o.traffic}</Badge>
                      <div className="num mt-0.5 text-[10.5px] text-ink-600">{o.apiLatencyMs}ms · {o.trafficPct}%</div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHead title="최근 감사 기록" sub="원격 지원·회원사 변경·배포" icon={<Icon.history />} right={<Btn size="xs" onClick={() => go('audit')}>감사로그</Btn>} />
        <div className="divide-y divide-ink-100">
          {sortAudit(audit).slice(0, 6).map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2 text-[12.5px]">
              <span className="num w-[126px] shrink-0 text-[11.5px] text-ink-600">{a.at}</span>
              <Badge tone={AUDIT_TONE[a.action] ?? 'gray'}>{a.action}</Badge>
              <span className="min-w-0 flex-1 truncate text-ink-700">{a.detail}</span>
              <span className="shrink-0 text-[11px] text-ink-600">{a.memberName ?? ''}</span>
            </div>
          ))}
        </div>
      </Card>

      <Banner tone="gray">
        <b>요양원 안의 직원 관리와 다릅니다.</b> 요양원 직원·권한은 각 기관의 5-1·5-4에서 관리하고, 이 본사 어드민은 그 위에서
        가입한 모든 요양원(회원사)의 승인·정지·배포·원격 지원을 관리합니다.
      </Banner>
    </div>
  )
}
