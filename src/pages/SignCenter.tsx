import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Area, Modal, Pick, Sel, Stat } from '../components/ui'
import { SignModal, SigImage, EvidenceList, deviceSummary, makeCode, signDocLink, signLink } from '../components/Signature'
import { SignCancelButton } from '../components/SignCancel'
import { canCancelDocSign, canCancelStaffSign, isSignManager, removeDocSign, removeGuardianSign, removeStaffSign } from '../lib/signCancel'
import { PrintPage } from '../components/PrintDocs'
import { cn } from '../lib/cn'
import { stampKo } from '../components/SignProof'
import { CELL_LABEL } from '../components/DocSign'
import type { AppState, DocSign, SignDocType, SignRequest, Staff } from '../lib/types'
import { DOC_LABEL, docSnapshot } from '../lib/signDoc'
import { rolesTextOf } from '../lib/permissions'
import { askConfirm } from '../lib/askConfirm'

/* 서류별 [서명하기] 기록 한 줄 — 서명 옆에 [서명 취소](본인 서명, 관리자는 전체)를 둔다 */
function DocSignRow({ ds, me, onCancel }: { ds: DocSign; me?: Staff; onCancel: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-2.5" data-docsign-row={ds.key}>
      <span className="num w-[46px] shrink-0 text-[12.5px] font-bold text-ink-700">{ds.docNo}</span>
      <div className="min-w-[160px] flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-bold text-ink-800">
          {ds.docTitle}
          <Badge tone={ds.cell === 'head' ? 'violet' : 'brand'}>{CELL_LABEL[ds.cell === 'head' ? 'head' : 'staff']}</Badge>
        </div>
        <div className="num text-[11.5px] text-ink-600">범위 {ds.scope}</div>
      </div>
      <img src={ds.dataUrl} alt="서명" className="h-7 max-w-[90px] object-contain" />
      <div className="text-[12px] leading-tight text-ink-700">
        <b className="block text-ink-800">
          {ds.name} · {ds.role}
        </b>
        <span className="num">{stampKo(ds.signedAt)}</span>
        <span className="block text-[11px] text-ink-600">{ds.device}</span>
      </div>
      {canCancelDocSign(me, ds) ? (
        <SignCancelButton kind="doc" label="서명 취소" size="compact" onCancel={onCancel} title={`${ds.name} 님의 ${ds.docNo} ${ds.docTitle} 서명 취소`} />
      ) : null}
    </div>
  )
}

export function SignCenterPage() {
  const { state, rid: currentRid, update, setFlash, printDoc, go } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const [tab, setTab] = useState<'req' | 'ev' | 'staff' | 'doc'>('req')
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'signed'>('all')
  const [newOpen, setNewOpen] = useState(false)
  const [newForm, setNewForm] = useState<{ rid: string; type: SignDocType; name: string; relation: string; phone: string; channel: string; snapshot: string }>({
    rid: currentRid,
    type: 'contract',
    name: '',
    relation: '',
    phone: '',
    channel: '알림톡',
    snapshot: '',
  })
  const [sigOpen, setSigOpen] = useState<string | 'new' | null>(null)
  const [sigName, setSigName] = useState('')
  const [sigData, setSigData] = useState('')

  const reqs = useMemo(() => [...state.signRequests].sort((a, b) => b.sentAt.localeCompare(a.sentAt)), [state.signRequests])
  const shownReqs = statusFilter === 'all' ? reqs : reqs.filter((r) => r.status === statusFilter)
  const latestSigned = reqs.find((r) => r.status === 'signed')
  const sent = reqs.filter((r) => r.status === 'sent')
  const signed = reqs.filter((r) => r.status === 'signed')
  const staffSigned = state.staff.filter((s) => state.signatures[`staff:${s.id}`])
  const evidences = Object.values(state.signatures)

  /** 문서별 서명 연동 현황 — 각 문서가 실제로 읽는 서명 키와 같은 것을 센다 */
  const linkedDocs = useMemo(() => {
    const live = state.residents.filter((r) => r.status !== '퇴소')
    const guardianCount = (type: SignDocType, pool = live) => pool.filter((r) => state.signatures[`guardian:${r.id}:${type}`]).length
    const latestOf = (prefix: string) =>
      evidences
        .filter((e) => e.key.startsWith(prefix))
        .sort((a, b) => b.signedAt.localeCompare(a.signedAt))[0]
    const planPool = live.filter((r) => state.plans[r.id])
    const resultPool = live.filter((r) => state.results[r.id])
    const minutesSigned = state.minutes.filter((m) => m.attendees.length > 0 && m.attendees.every((id) => state.signatures[`staff:${id}`])).length
    const eduAtt = state.educations.reduce((a, e) => a + e.attendees.length, 0)
    const eduSig = state.educations.reduce((a, e) => a + e.attendees.filter((id) => state.signatures[`staff:${id}`]).length, 0)
    const fmtLatest = (ev?: { signerName: string; signedAt: string }) => (ev ? `${ev.signerName} ${stampKo(ev.signedAt)}` : '')
    const contractEv = latestOf('guardian:')
    const staffEv = latestOf('staff:')
    return [
      {
        key: 'contract',
        no: '1-1',
        name: '입소 계약서',
        done: guardianCount('contract'),
        total: live.length,
        unit: '명',
        latest: fmtLatest(evidences.filter((e) => e.key.endsWith(':contract')).sort((a, b) => b.signedAt.localeCompare(a.signedAt))[0] ?? contractEv),
        screen: 'basic',
        type: 'contract' as SignDocType,
        rid: currentRid,
      },
      {
        key: 'plan',
        no: '1-1-4',
        name: '급여제공계획 동의',
        done: guardianCount('plan', planPool),
        total: planPool.length,
        unit: '명',
        latest: fmtLatest(evidences.filter((e) => e.key.endsWith(':plan')).sort((a, b) => b.signedAt.localeCompare(a.signedAt))[0]),
        screen: 'plan',
        type: 'plan' as SignDocType,
        rid: currentRid,
      },
      {
        key: 'result',
        no: '1-4',
        name: '급여제공결과평가 확인',
        done: guardianCount('result', resultPool),
        total: resultPool.length,
        unit: '명',
        latest: fmtLatest(evidences.filter((e) => e.key.endsWith(':result')).sort((a, b) => b.signedAt.localeCompare(a.signedAt))[0]),
        screen: 'result',
        type: 'result' as SignDocType,
        rid: currentRid,
      },
      {
        key: 'minutes',
        no: '5-5',
        name: '회의록 참석자 서명',
        done: minutesSigned,
        total: state.minutes.length,
        unit: '건',
        latest: fmtLatest(staffEv),
        screen: 'm-8-5',
      },
      {
        key: 'edu',
        no: '5-6',
        name: '교육일지 참석자 서명',
        done: eduSig,
        total: eduAtt,
        unit: '명',
        latest: fmtLatest(staffEv),
        screen: 'edu',
      },
    ]
  }, [state, evidences, currentRid])

  const startNew = (rid: string, type: SignDocType) => {
    const r = state.residents.find((x) => x.id === rid)
    setNewForm({
      rid,
      type,
      name: r?.guardian.name ?? '',
      relation: r?.guardian.relation ?? '',
      phone: r?.guardian.phone ?? '',
      channel: '알림톡',
      snapshot: docSnapshot(state, rid, type),
    })
    setNewOpen(true)
  }

  const createRequest = () => {
    const now = new Date()
    const req: SignRequest = {
      id: `sr${Date.now()}`,
      code: makeCode(),
      rid: newForm.rid,
      docType: newForm.type,
      docTitle: `${DOC_LABEL[newForm.type]}`,
      guardianId: newForm.name,
      guardianName: newForm.name,
      relation: newForm.relation,
      phone: newForm.phone,
      status: 'sent',
      channel: newForm.channel,
      sentAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 7 * 86400000).toISOString(),
      snapshot: newForm.snapshot,
      log: [{ at: now.toISOString(), action: `요청 발송(${newForm.channel})`, by: '관리자', device: deviceSummary() }],
    }
    update((d) => {
      d.signRequests.unshift(req)
    })
    setNewOpen(false)
    setFlash(`보호자 서명 요청을 만들었습니다. 코드 ${req.code}`)
  }

  const staffOf = (id: string | 'new' | null) => (id && id !== 'new' ? state.staff.find((s) => s.id === id) : undefined)

  const saveStaffSig = (dataUrl: string, meta: { signedAt: string; device: string }) => {
    if (sigOpen === null) return
    const sid = sigOpen === 'new' ? '' : sigOpen
    if (!sid) return
    const staff = state.staff.find((s) => s.id === sid)
    if (!staff) return
    update((d) => {
      d.signatures[`staff:${sid}`] = {
        key: `staff:${sid}`,
        kind: 'staff',
        signerId: sid,
        signerName: staff.name,
        dataUrl,
        signedAt: meta.signedAt,
        device: meta.device,
      }
      const it = d.staff.find((s) => s.id === sid)
      if (it) it.signDone = true
    })
    setSigOpen(null)
    setSigData('')
    setSigName('')
    setFlash(`${staff.name} 전자서명을 휴대폰에서 등록했습니다. (${meta.device})`)
  }

  /* ── 서명 취소 — 본인 서명은 본인이, 남의 서명은 관리자 ── */
  const cancelDoc = async (ds: AppState['docSigns'][string]) => {
    if (!canCancelDocSign(me, ds)) {
      setFlash(`${ds.name} 님의 서명은 본인 또는 대표(원장)·시설장만 취소할 수 있습니다.`)
      return
    }
    if (!await askConfirm(`${ds.name} 님의 ${ds.docNo} ${ds.docTitle} 서명을 취소할까요?\n결재란·인쇄물·서명 증빙에서 함께 빠집니다.`)) return
    update((d) => removeDocSign(d, ds))
    setFlash(`${ds.docNo} ${ds.docTitle} — ${ds.name} 님의 서명을 취소했습니다.`)
  }

  const cancelStaffSig = async (staffId: string, name: string) => {
    if (!canCancelStaffSign(me, staffId)) {
      setFlash(`${name} 님의 등록 서명은 본인 또는 대표(원장)·시설장만 취소할 수 있습니다.`)
      return
    }
    if (!await askConfirm(`${name} 님의 등록 전자서명을 취소할까요?\n이 서명으로 찍힌 결재란 서명은 그대로 두고, 앞으로의 [서명하기]는 휴대폰 서명을 다시 받습니다.`)) return
    update((d) => removeStaffSign(d, staffId))
    setFlash(`${name} 님의 등록 전자서명을 취소했습니다.`)
  }

  const cancelGuardianEv = async (key: string, name: string) => {
    if (!isSignManager(me)) {
      setFlash('보호자 서명 취소는 대표(원장)·시설장 또는 그 서류 화면에서 할 수 있습니다.')
      return
    }
    const rest = key.replace(/^guardian:/, '')
    const cut = rest.indexOf(':')
    const rid = cut >= 0 ? rest.slice(0, cut) : rest
    const slot = cut >= 0 ? rest.slice(cut + 1) : ''
    if (!await askConfirm(`보호자 ${name} 님의 전자서명을 취소할까요?\n서류 서명란·인쇄물에서 빠지고, 서명 요청은 '서명 대기'로 되돌아갑니다.`)) return
    update((d) => removeGuardianSign(d, rid, slot, me?.name ?? '관리자', deviceSummary()))
    setFlash(`보호자 ${name} 님의 전자서명을 취소했습니다.`)
  }

  const printEvidence = (req: SignRequest) => {    printDoc(
      <PrintPage title="전자서명 확인서" sub={`${req.docTitle} · ${req.rid}`}>
        <table className="w-full border-collapse text-[10.5px]">
          <tbody>
            <tr>
              <th className="w-[110px] border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">문서</th>
              <td className="border border-neutral-500 px-2 py-1">{req.docTitle}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">서명자</th>
              <td className="border border-neutral-500 px-2 py-1">
                {req.guardianName} ({req.relation}) · {req.phone}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">발송 / 열람 / 완료</th>
              <td className="border border-neutral-500 px-2 py-1">
                {req.sentAt.replace('T', ' ').slice(0, 19)} / {(req.openedAt ?? '—').replace('T', ' ').slice(0, 19)} /{' '}
                {(req.signedAt ?? '—').replace('T', ' ').slice(0, 19)}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">서명 기기</th>
              <td className="border border-neutral-500 px-2 py-1">{req.evidence?.device ?? '—'}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">원본 스냅샷</th>
              <td className="whitespace-pre-wrap border border-neutral-500 px-2 py-1 leading-relaxed">{req.snapshot}</td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1 text-left">서명</th>
              <td className="border border-neutral-500 px-2 py-1">
                {req.signature ? <img src={req.signature} alt="서명" style={{ height: 56 }} /> : '—'}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-2 text-[8.5px] text-neutral-600">아름다운요양원 전자서명 증빙 · 요청코드 {req.code}</div>
      </PrintPage>,
    )
  }

  return (
    <>
      <PageHead
        no="10-12"
        title="전자서명 · 보호자 서명"
        desc="직책별 직원 서명과 보호자 서명 요청·회수를 한 곳에서 관리합니다. 서명은 본인 휴대폰에서만 하고(PC는 QR 안내), 서명 1건마다 발송·열람·서명 일시, 기기(모바일 터치), 문서 스냅샷이 증빙으로 남습니다."
        actions={
          <>
            <Btn onClick={() => startNew(currentRid, 'contract')}>
              <Icon.plus className="h-4 w-4" /> 서명 요청
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Stat label="서명 대기" value={sent.length} unit="건" tone={sent.length ? 'warn' : 'brand'} />
        <Stat label="서명 완료" value={signed.length} unit="건" tone="brand" />
        <Stat label="직원 서명 등록" value={`${staffSigned.length}/${state.staff.length}`} unit="명" />
        <Stat label="증빙 보관" value={evidences.length} unit="건" />
      </div>

      {/* 문서별 서명 연동 현황 — 1-1·1-1-4·1-4·5-5·5-6의 서명이 여기로 모인다 */}
      <Card className="mb-3">
        <CardHead
          title="문서별 서명 연동 현황"
          sub="보호자·직원이 서명하면 해당 문서와 인쇄 서식의 서명란에 서명 이미지·서명일시가 바로 들어갑니다."
          icon={<Icon.doc />}
          right={<Badge tone="brand">{linkedDocs.reduce((a, d) => a + d.done, 0)}/{linkedDocs.reduce((a, d) => a + d.total, 0)} 완료</Badge>}
        />
        <div className="divide-y divide-ink-100">
          {linkedDocs.map((d) => (
            <div key={d.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <span className="w-[34px] shrink-0 text-[12px] font-bold text-ink-600">{d.no}</span>
              <span className="w-[190px] shrink-0 text-[13.5px] font-semibold text-ink-800">{d.name}</span>
              <span className="flex min-w-[130px] items-center gap-1.5">
                <span className="h-1.5 w-[96px] overflow-hidden rounded-full bg-ink-100">
                  <span className={cn('block h-full rounded-full', d.done >= d.total && d.total ? 'bg-brand-600' : 'bg-warn-500')} style={{ width: `${d.total ? Math.round((d.done / d.total) * 100) : 0}%` }} />
                </span>
                <b className="num text-[13px] text-ink-700">{d.done}/{d.total}{d.unit}</b>
              </span>
              <span className="min-w-[150px] flex-1 text-[12px] text-ink-600">{d.latest ? `최근 ${d.latest}` : '아직 서명 없음'}</span>
              <span className="flex items-center gap-1">
                {d.type ? (
                  <Btn size="xs" onClick={() => startNew(d.rid ?? currentRid, d.type!)}>
                    서명 요청
                  </Btn>
                ) : null}
                <Btn size="xs" onClick={() => go(d.screen)}>
                  문서 열기
                </Btn>
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-ink-100 bg-ink-50/50 px-4 py-2 text-[12px] text-ink-700">
          서명 요청 → 보호자 휴대폰 서명 → 증빙(서명일시·서명자·관계·기기) 저장 → 문서·인쇄 서식 자동 반영. 직원 서명은 아래 [직원 서명] 탭에서 등록합니다.
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl bg-ink-100 p-1">
          {[
            { k: 'req', label: `요청함 ${reqs.length}` },
            { k: 'ev', label: `서명 증빙 ${evidences.length}` },
            { k: 'staff', label: `직원 서명 ${staffSigned.length}/${state.staff.length}` },
            { k: 'doc', label: `서류 서명 ${Object.keys(state.docSigns ?? {}).length}` },
          ].map((t) => (
            <button key={t.k} onClick={() => setTab(t.k as typeof tab)} className={`tab ${tab === t.k ? 'tab-active' : ''}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'doc' ? (
        <Card>
          <CardHead
            title="서류별 [서명하기] 기록"
            sub="각 서류 오른쪽 위 결재란([담당자 | 원장/시설장])의 [서명하기]를 누르면 로그인한 본인의 등록 서명이 그 칸에 바로 날인됩니다. 처음 한 번만 휴대폰에서 서명을 등록하고(PC는 QR 안내), 서명 일시·서명자·직책·기기·문서 요약은 백데이터로 남습니다."
            icon={<Icon.check />}
            right={<Badge tone="gray">{Object.keys(state.docSigns ?? {}).length}건</Badge>}
          />
          <div className="divide-y divide-ink-100">
            {Object.values(state.docSigns ?? {})
              .sort((a, b) => b.signedAt.localeCompare(a.signedAt))
              .map((ds) => (
                <DocSignRow key={ds.key} ds={ds} me={me} onCancel={() => cancelDoc(ds)} />
              ))}
            {!Object.keys(state.docSigns ?? {}).length ? (
              <div className="px-4 py-6 text-center text-[12.5px] text-ink-600">
                서류 오른쪽 위 결재란의 [서명하기]를 누르면(등록 서명 자동 날인 포함) 여기에 기록됩니다.
              </div>
            ) : null}
          </div>
        </Card>
      ) : tab === 'req' ? (
        <Card>
          <CardHead
            title="보호자 서명 요청"
            sub="문서를 골라 요청하면 링크·6자리 코드가 생깁니다. 보호자가 서명하면 원본 서식에 자동 기입됩니다."
            icon={<Icon.doc />}
            right={<Badge tone="gray">로컬 저장 · Supabase 연동 대비</Badge>}
          />
          <div className="flex flex-wrap gap-1.5 border-b border-ink-100 bg-ink-50/50 px-4 py-2.5 text-[12.5px] text-ink-700">
            <span className="font-semibold text-ink-800">바로 요청:</span>
            {state.residents.filter((r) => r.status !== '퇴소').slice(0, 3).map((r) => (
              <button
                key={r.id}
                onClick={() => startNew(r.id, 'contract')}
                className="rounded-lg border border-ink-200 bg-white px-2 py-1 font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
              >
                {r.name} · 계약서
              </button>
            ))}
            <button
              onClick={() => startNew(currentRid, 'plan')}
              className="rounded-lg border border-ink-200 bg-white px-2 py-1 font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
            >
              급여제공계획 동의
            </button>
            <button
              onClick={() => startNew(currentRid, 'result')}
              className="rounded-lg border border-ink-200 bg-white px-2 py-1 font-semibold text-ink-800 hover:border-brand-300 hover:text-brand-700"
            >
              결과평가 확인
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-100 px-4 py-2">
            {([
              ['all', `전체 ${reqs.length}`],
              ['sent', `미서명 ${sent.length}`],
              ['signed', `서명완료 ${signed.length}`],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setStatusFilter(k)}
                className={cn(
                  'rounded-lg border px-2 py-1 text-[12.5px] font-semibold transition',
                  statusFilter === k ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:text-ink-800',
                )}
              >
                {label}
              </button>
            ))}
            <span className="ml-auto text-[12px] text-ink-600">케어포 전자서명 발송 이력과 같은 목록입니다.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="grid-table min-w-[900px]">
              <thead>
                <tr>
                  <th>문서</th>
                  <th>수급자</th>
                  <th>보호자</th>
                  <th>연락처</th>
                  <th>발송</th>
                  <th>상태</th>
                  <th>코드</th>
                  <th className="w-[220px]">관리</th>
                </tr>
              </thead>
              <tbody>
                {shownReqs.length ? (
                  shownReqs.map((r) => {
                    const res = state.residents.find((x) => x.id === r.rid)
                    return (
                      <tr key={r.id}>
                        <td className="text-[13px] font-semibold text-ink-800">{r.docTitle}</td>
                        <td className="text-[13px]">{res?.name ?? r.rid}</td>
                        <td className="text-[13px]">{r.guardianName} ({r.relation})</td>
                        <td className="num text-[12.5px]">{r.phone}</td>
                        <td className="num text-[12px] text-ink-700">{r.sentAt.replace('T', ' ').slice(0, 16)}</td>
                        <td>
                          <Badge tone={r.status === 'signed' ? 'brand' : r.status === 'sent' ? 'warn' : 'gray'}>
                            {r.status === 'signed' ? '서명 완료' : r.status === 'sent' ? '서명 대기' : '취소'}
                          </Badge>
                        </td>
                        <td className="num text-[12.5px] font-bold text-brand-700">{r.code}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            <Btn size="xs" onClick={() => window.open(signLink(r.code), '_blank')}>
                              서명 화면
                            </Btn>
                            {r.status === 'signed' ? (
                              <Btn size="xs" onClick={() => printEvidence(r)}>
                                증빙 PDF
                              </Btn>
                            ) : (
                              <Btn
                                size="xs"
                                variant="danger"
                                onClick={() =>
                                  update((d) => {
                                    const it = d.signRequests.find((x) => x.id === r.id)
                                    if (it && it.status === 'sent') {
                                      it.status = 'canceled'
                                      it.log.push({ at: new Date().toISOString(), action: '요청 취소', by: '관리자' })
                                    }
                                  })
                                }
                              >
                                취소
                              </Btn>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[13.5px] text-ink-600">
                      아직 보호자 서명 요청이 없습니다. 위 [서명 요청]으로 시작하세요.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {latestSigned ? (
            <div className="border-t border-ink-100 bg-ink-50/40 p-4">
              <div className="mb-2 flex items-center gap-2">
                <Badge tone="brand">최근 서명 증빙</Badge>
                <span className="text-[13px] font-semibold text-ink-700">{latestSigned.docTitle}</span>
                <span className="text-[12px] text-ink-600">
                  {latestSigned.guardianName}({latestSigned.relation}) · {(latestSigned.signedAt ?? '').replace('T', ' ').slice(0, 16)}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)]">
                <SigImage dataUrl={latestSigned.signature} height={58} />
                <EvidenceList req={latestSigned} />
              </div>
            </div>
          ) : null}
        </Card>
      ) : tab === 'ev' ? (
        <div className="space-y-3">
          {evidences.length ? (
            evidences.map((e) => (
              <Card key={e.key}>
                <CardHead
                  title={e.kind === 'guardian' ? `보호자 서명 — ${e.signerName}(${e.relation})` : `직원 서명 — ${e.signerName}`}
                  sub={`${e.signedAt.replace('T', ' ').slice(0, 19)} · ${e.device}`}
                  icon={<Icon.check />}
                  right={
                    <span className="flex items-center gap-1.5">
                      <Badge tone={e.kind === 'guardian' ? 'brand' : 'blue'}>{e.kind === 'guardian' ? '보호자' : '직원'}</Badge>
                      {e.kind === 'staff' && canCancelStaffSign(me, e.signerId) ? (
                        <SignCancelButton
                          kind="staff"
                          label="서명 취소"
                          size="compact"
                          onCancel={() => cancelStaffSig(e.signerId, e.signerName)}
                          title={`${e.signerName} 님의 등록 전자서명 취소`}
                        />
                      ) : null}
                      {e.kind === 'guardian' && isSignManager(me) ? (
                        <SignCancelButton
                          kind="guardian"
                          label="서명 취소"
                          size="compact"
                          onCancel={() => cancelGuardianEv(e.key, e.signerName)}
                          title={`보호자 ${e.signerName} 님의 전자서명 취소`}
                        />
                      ) : null}
                    </span>
                  }
                />
                <div className="grid gap-3 p-4 sm:grid-cols-[220px_minmax(0,1fr)]">
                  <SigImage dataUrl={e.dataUrl} height={64} />
                  <div className="text-[12.5px] leading-relaxed text-ink-800">
                    <div>연락처 {e.phone ?? '—'}</div>
                    <div>기기 {e.device}</div>
                    {e.snapshot ? <div className="mt-1 line-clamp-3 text-ink-600">{e.snapshot}</div> : null}
                    {e.requestId ? <div className="mt-1 text-ink-600">요청 {e.requestId}</div> : null}
                  </div>
                </div>
              </Card>
            ))
          ) : (
            <Banner tone="warn">아직 보관된 서명 증빙이 없습니다. 보호자 서명 요청이나 직원 서명 등록을 먼저 해 주세요.</Banner>
          )}
        </div>
      ) : (
        <>
        <Card className="mb-3">
          <CardHead
            title="서류별 [서명하기] 기록"
            sub="각 서류 오른쪽 위 결재란([담당자 | 원장/시설장])의 [서명하기]를 누르면 로그인한 본인의 등록 서명이 그 칸에 바로 날인됩니다. 처음 한 번만 휴대폰에서 서명을 등록하고(PC는 QR 안내), 서명 일시·서명자·직책·기기·문서 요약은 백데이터로 남습니다."
            icon={<Icon.check />}
            right={<Badge tone="gray">{Object.keys(state.docSigns ?? {}).length}건</Badge>}
          />
          <div className="divide-y divide-ink-100">
            {Object.values(state.docSigns ?? {})
              .sort((a, b) => b.signedAt.localeCompare(a.signedAt))
              .slice(0, 12)
              .map((ds) => (
                <DocSignRow key={ds.key} ds={ds} me={me} onCancel={() => cancelDoc(ds)} />
              ))}
            {!Object.keys(state.docSigns ?? {}).length ? (
              <div className="px-4 py-6 text-center text-[12.5px] text-ink-600">
                서류 오른쪽 위 결재란의 [서명하기]를 누르면(등록 서명 자동 날인 포함) 여기에 기록됩니다.
              </div>
            ) : null}
          </div>
        </Card>
        <Card>
          <CardHead title="직책별 직원 전자서명" sub="모바일에서 손가락으로 서명하면 서류 작성자·결재 서명란에 그대로 쓰입니다." icon={<Icon.user />} />
          <div className="divide-y divide-ink-100">
            {state.staff.map((s) => {
              const sig = state.signatures[`staff:${s.id}`]
              return (
                <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <div className="w-[120px] shrink-0">
                    <div className="text-[13.5px] font-bold text-ink-800">{s.name}</div>
                    <div className="text-[12px] text-ink-600">{rolesTextOf(s)}</div>
                  </div>
                  <div className="min-w-[130px] flex-1">
                    {sig ? <SigImage dataUrl={sig.dataUrl} height={40} /> : <span className="text-[12.5px] text-ink-500">서명 미등록</span>}
                  </div>
                  <div className="num hidden text-[12px] text-ink-600 sm:block">
                    {sig ? sig.signedAt.replace('T', ' ').slice(0, 16) : '—'}
                  </div>
                  <Btn size="xs" onClick={() => setSigOpen(s.id)}>
                    {sig ? '다시 서명' : '서명 등록'}
                  </Btn>
                  {sig && canCancelStaffSign(me, s.id) ? (
                    <SignCancelButton kind="staff" label="서명 취소" size="compact" onCancel={() => cancelStaffSig(s.id, s.name)} title={`${s.name} 님의 등록 전자서명 취소`} />
                  ) : null}
                </div>
              )
            })}
          </div>
        </Card>
        </>
      )}

      {/* 새 서명 요청 */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        size="lg"
        title="보호자 서명 요청"
        sub="보호자 휴대폰으로 링크와 코드를 보냅니다."
        footer={
          <>
            <Btn onClick={() => setNewOpen(false)}>취소</Btn>
            <Btn variant="primary" onClick={createRequest}>
              <Icon.doc className="h-4 w-4" /> 요청 만들기
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="수급자">
              <Sel
                value={newForm.rid}
                onChange={(v) => {
                  const r = state.residents.find((x) => x.id === v)
                  setNewForm((f) => ({
                    ...f,
                    rid: v,
                    name: r?.guardian.name ?? '',
                    relation: r?.guardian.relation ?? '',
                    phone: r?.guardian.phone ?? '',
                    snapshot: docSnapshot(state, v, f.type),
                  }))
                }}
                options={state.residents.filter((r) => r.status !== '퇴소').map((r) => ({ value: r.id, label: `${r.name} (${r.grade})` }))}
              />
            </Field>
            <Field label="문서">
              <Pick
                value={newForm.type}
                ariaLabel="서명 문서"
                size="sm"
                onPick={(v) =>
                  setNewForm((f) => ({ ...f, type: v as SignDocType, snapshot: docSnapshot(state, f.rid, v as SignDocType) }))
                }
                options={(Object.keys(DOC_LABEL) as SignDocType[]).map((k) => ({
                  value: k,
                  label: DOC_LABEL[k].replace('입소 계약서 동의', '입소 계약서').replace('급여제공계획 동의', '급여제공계획').replace('급여제공결과평가 보호자 확인', '결과평가 확인'),
                  hint: DOC_LABEL[k],
                }))}
              />
            </Field>
            <Field label="보호자">
              <Inp value={newForm.name} onChange={(v) => setNewForm((f) => ({ ...f, name: v }))} />
            </Field>
            <Field label="관계">
              <Inp value={newForm.relation} onChange={(v) => setNewForm((f) => ({ ...f, relation: v }))} />
            </Field>
            <Field label="휴대폰">
              <Inp value={newForm.phone} onChange={(v) => setNewForm((f) => ({ ...f, phone: v }))} />
            </Field>
            <Field label="발송 방법">
              <Pick
                value={newForm.channel}
                ariaLabel="발송 방법"
                size="sm"
                onPick={(v) => setNewForm((f) => ({ ...f, channel: v }))}
                options={['알림톡', '문자', '보호자앱', '링크 복사'].map((c) => ({ value: c, label: c }))}
              />
            </Field>
          </div>
          <Field label="보호자에게 보여 줄 문서 내용(스냅샷)" hint="요청 시점의 내용이 증빙으로 보관됩니다. 필요하면 수정하세요.">
            <Area value={newForm.snapshot} onChange={(v) => setNewForm((f) => ({ ...f, snapshot: v }))} rows={7} />
          </Field>
        </div>
      </Modal>

      {/* 직원 서명 — 휴대폰 손가락 서명만. PC에서는 본인 휴대폰 안내 + QR */}
      <SignModal
        open={sigOpen !== null}
        onClose={() => setSigOpen(null)}
        title="직원 전자서명"
        sub={staffOf(sigOpen) ? `${staffOf(sigOpen)?.name} · ${rolesTextOf(staffOf(sigOpen))}` : ''}
        link={signDocLink('sign', 'staff-reg', `staff/staff:${sigOpen ?? ''}`)}
        signerName={staffOf(sigOpen)?.name ?? ''}
        signerRole={rolesTextOf(staffOf(sigOpen))}
        doneLabel="서명 등록"
        onComplete={saveStaffSig}
      />
    </>
  )
}
