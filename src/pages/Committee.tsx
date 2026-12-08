import { useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, Icon, Inp } from '../components/ui'
import { SigImage } from '../components/Signature'
import { CommitteeMemberDialog, CommitteeSigDialog } from '../components/CommitteeSign'
import { SignTaskRequestButton } from '../components/SignTask'
import { COMMITTEE_QUORUM, committeeCheck, committeeOf, memberSigOf, writeCommittee } from '../lib/committee'
import { access } from '../lib/permissions'
import { requestEvalOpen } from '../lib/evalKicks'
import type { CommitteeMember } from '../lib/types'
import { cn } from '../lib/cn'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 5-6 운영위원 (직원관리)
 *  · 운영위원 명부(성명·구분·연락처·소속·위촉일)와 전자서명을 한 곳에서 등록한다.
 *  · 여기서 등록·수정한 명부와 서명은 평가 서류 3번 운영위원회 회의록(공단서식 8)의
 *    '참석 위원' 고르기와 인쇄 서명란에 그대로 반영된다(같은 state.committee).
 *  · 명부를 먼저 다 보여 주고, 서명은 사람마다 한 번만 받아 두면 분기마다 다시 찍힌다.
 * ──────────────────────────────────────────────────────────── */
export function CommitteePage() {
  const { state, setFlash, go, update } = useStore()
  const list = committeeOf(state)
  const chk = committeeCheck(state)
  const perm = access(state, 'committee')

  const [addOpen, setAddOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<CommitteeMember | null>(null)
  const [signTarget, setSignTarget] = useState<CommitteeMember | null>(null)
  const [q, setQ] = useState('')

  const rows = q.trim() ? list.filter((m) => `${m.name}${m.role}${m.note ?? ''}${m.phone ?? ''}`.includes(q.trim())) : list

  /* 3번 운영위원회 — 위원에게 회의록·공람문서를 보내 열람·서명을 받는다 */
  const latestMinute = [...state.minutes].sort((a, b) => b.date.localeCompare(a.date))[0]
  const committeeDoc = {
    no: '3',
    title: `운영위원회 회의록 열람 및 서명 (${latestMinute?.round ?? '운영위원회'})`,
    screen: 'committee' as const,
    body: latestMinute
      ? `운영위원회 회의록을 읽고 참석 확인 서명을 해 주세요.

· 회의 : ${latestMinute.round} (${latestMinute.date} ${latestMinute.time})
· 장소 : ${latestMinute.place}
· 안건 : ${latestMinute.agenda || '—'}

[심의·논의]
${latestMinute.review || '—'}

[의결·향후 계획]
${latestMinute.decision || '—'}

위 회의에 참석하여 내용을 확인하였음을 서명으로 확인합니다.`
      : `운영위원회 회의록을 읽고 참석 확인 서명을 해 주세요.

· 회의 : ${new Date().getFullYear()}년 운영위원회
· 안건 : 심의 안건을 확인하고 서명해 주세요.

위 회의에 참석하여 내용을 확인하였음을 서명으로 확인합니다.`,
  }

  const del = async (m: CommitteeMember) => {
    if (!await askConfirm(`${m.name} 위원을 운영위원 명부에서 뺄까요? 이미 쓴 회의록의 서명란은 그대로 남습니다.`)) return
    writeCommittee(state, update, (xs) => xs.filter((x) => x.id !== m.id))
    setFlash(`${m.name} 위원을 명부에서 뺐습니다.`)
  }

  return (
    <>
      <PageHead
        no="5-6"
        title="운영위원"
        sign={false}
        desc="운영위원 명부와 전자서명을 등록해 두면 평가 서류 3번 운영위원회 회의록(공단서식 8)의 참석 위원 서명란에 그대로 날인됩니다."
        actions={
          <>
            <SignTaskRequestButton doc={committeeDoc} defaultGroup="committee" />
            <Btn size="sm" onClick={() => go('staff')} title="5-1 직원 정보관리 — 내부 직원 전자서명 등록">
              <Icon.user className="h-4 w-4" /> 직원 전자서명
            </Btn>
            <Btn variant="primary" size="sm" onClick={() => setAddOpen(true)} disabled={!perm.canWrite} title={perm.canWrite ? '운영위원을 명부에 올립니다' : '작성 권한이 없습니다'}>
              <Icon.plus className="h-4 w-4" /> 운영위원 등록
            </Btn>
          </>
        }
      />

      {/* 구성 요건 — 5인 이상, 시설장·종사자·보호자·지역사회(외부) 각 1명 */}
      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" data-committee-summary>
        <div className="rounded-xl border border-ink-200 bg-white px-3 py-2.5">
          <div className="text-[12px] font-semibold text-ink-700">운영위원</div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <b className="num text-[22px] font-extrabold tracking-tight text-ink-900">{chk.count}</b>
            <span className="text-[13px] font-semibold text-ink-700">명</span>
            <Badge tone={chk.quorum ? 'brand' : 'danger'} className="ml-auto">
              {chk.quorum ? `${COMMITTEE_QUORUM}인 이상 충족` : `${COMMITTEE_QUORUM}인 이상 필요`}
            </Badge>
          </div>
        </div>

        <div className="rounded-xl border border-ink-200 bg-white px-3 py-2.5">
          <div className="text-[12px] font-semibold text-ink-700">서명 등록</div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <b className={cn('num text-[22px] font-extrabold tracking-tight', chk.unsigned ? 'text-warn-700' : 'text-ink-900')}>{chk.signed}</b>
            <span className="text-[13px] font-semibold text-ink-700">/ {chk.count}명</span>
            {chk.demo ? <Badge tone="warn" className="ml-auto">시연 {chk.demo}건</Badge> : null}
          </div>
        </div>

        <div className="rounded-xl border border-ink-200 bg-white px-3 py-2.5">
          <div className="text-[12px] font-semibold text-ink-700">직책 구성</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {chk.seats.map((s) => (
              <span
                key={s.label}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-1.5 py-[1px] text-[11.5px] font-bold ring-1',
                  s.filled ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-danger-50 text-danger-700 ring-danger-200',
                )}
              >
                {s.filled ? <Icon.check className="h-3 w-3" /> : <Icon.close className="h-3 w-3" />} {s.label}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-ink-200 bg-white px-3 py-2.5">
          <div className="text-[12px] font-semibold text-ink-700">회의록 연동</div>
          <button
            type="button"
            onClick={() => {
              requestEvalOpen(3)
              go('evalPrep')
            }}
            className="mt-1 inline-flex items-center gap-1 rounded-lg border border-manual-200 bg-manual-50 px-2 py-1 text-[12.5px] font-bold text-manual-700 transition hover:bg-manual-100"
          >
            <Icon.doc className="h-3.5 w-3.5" /> 3번 운영위원회 회의록 <Icon.chevron className="h-3 w-3" />
          </button>
          <div className="mt-1 text-[11.5px] leading-snug text-ink-600">참석 위원을 고르면 등록 서명이 서명란에 찍힙니다</div>
        </div>
      </div>

      {chk.demo ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-warn-200 bg-warn-50/70 px-3 py-2 text-[12.5px] text-warn-800">
          <Icon.alert className="h-4 w-4" />
          <span>
            지금 명부의 서명 <b>{chk.demo}건</b>은 공개 시연용 기본 서명입니다. 실제 위원 서명으로 다시 등록해야 회의록에 본인 서명이
            찍힙니다.
          </span>
        </div>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-3 py-2">
          <span className="grid h-6 w-6 place-items-center rounded-lg bg-manual-600 text-white">
            <Icon.user className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13px] font-extrabold text-ink-900">운영위원 명부</span>
          <span className="text-[12px] text-ink-600">명부 {list.length}명 · 서명 {chk.signed}명</span>
          <div className="ml-auto w-full sm:w-[220px]">
            <Inp value={q} onChange={setQ} placeholder="성명·직책·소속으로 찾기" ariaLabel="운영위원 찾기" />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] table-fixed border-collapse text-[13.5px]" data-committee-table>
            <colgroup>
              <col className="w-[40px]" />
              <col className="w-[120px]" />
              <col className="w-[124px]" />
              <col />
              <col className="w-[112px]" />
              <col className="w-[88px]" />
              <col className="w-[158px]" />
              <col className="w-[112px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                <th className="px-2 py-2 text-center font-semibold">번호</th>
                <th className="px-2 py-2 font-semibold">성명</th>
                <th className="px-2 py-2 font-semibold">구분·직책</th>
                <th className="px-2 py-2 font-semibold">소속·비고</th>
                <th className="px-2 py-2 font-semibold">연락처</th>
                <th className="px-2 py-2 font-semibold">위촉일</th>
                <th className="px-2 py-2 font-semibold">전자서명</th>
                <th className="px-1.5 py-2 text-center font-semibold">관리</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m, i) => {
                const ev = memberSigOf(state, m)
                return (
                  <tr key={m.id} className="border-b border-ink-100 last:border-b-0 hover:bg-ink-50/40" data-committee-row={m.id}>
                    <td className="px-2 py-2 text-center text-ink-600">{i + 1}</td>
                    <td className="px-2 py-2">
                      <span className="flex items-center gap-1.5">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-100 text-[12px] font-extrabold text-ink-800">
                          {m.name.slice(0, 1)}
                        </span>
                        <b className="truncate font-bold text-ink-900">{m.name}</b>
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <span
                        className={cn(
                          'inline-block rounded px-1.5 py-[1px] text-[11.5px] font-bold',
                          m.role.includes('위원장') ? 'bg-manual-100 text-manual-800' : 'bg-manual-50 text-manual-700',
                        )}
                      >
                        {m.role}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-[12.5px] text-ink-800">
                      {m.note || (m.staffId ? `직원 ${state.staff.find((s) => s.id === m.staffId)?.name ?? ''}` : '—')}
                    </td>
                    <td className="px-2 py-2 text-[12.5px] text-ink-800">{m.phone || '—'}</td>
                    <td className="px-2 py-2 text-[12.5px] text-ink-800">{(m.since ?? m.at ?? '').replace(/-/g, '.') || '—'}</td>
                    <td className="px-2 py-2">
                      {ev ? (
                        <span className="flex items-center gap-1.5">
                          <SigImage dataUrl={ev.dataUrl} label="서명" height={24} className="max-w-[74px]" />
                          <span className="flex flex-col whitespace-nowrap leading-tight">
                            <span className={cn('text-[10.5px] font-bold', ev.demo ? 'text-warn-700' : 'text-ink-700')}>
                              {ev.demo ? '시연' : ev.from === '직원 전자서명' ? '직원 서명' : '등록'}
                            </span>
                            <span className="text-[10px] text-ink-600">{ev.at.slice(0, 10).replace(/-/g, '.')}</span>
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-danger-50 px-1.5 py-[1px] text-[11px] font-bold text-danger-700 ring-1 ring-danger-200">
                          미등록
                        </span>
                      )}
                    </td>
                    <td className="px-1.5 py-2">
                      <div className="flex flex-col items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSignTarget(m)}
                          disabled={!perm.canSign && !perm.canWrite}
                          className={cn(
                            'w-full rounded-md px-2 py-[4px] text-[12px] font-bold transition disabled:opacity-40',
                            ev
                              ? 'border border-ink-200 bg-white text-ink-800 hover:border-ink-300 hover:text-ink-900'
                              : 'bg-manual-600 text-white hover:bg-manual-700',
                          )}
                        >
                          {ev ? '서명 수정' : '서명 등록'}
                        </button>
                        <div className="flex items-center gap-2 text-[11.5px] font-bold">
                          <button
                            type="button"
                            onClick={() => setEditTarget(m)}
                            disabled={!perm.canEdit && !perm.canWrite}
                            className="text-ink-700 transition hover:text-ink-900 disabled:opacity-40"
                          >
                            수정
                          </button>
                          <span className="text-ink-200">|</span>
                          <button
                            type="button"
                            onClick={() => del(m)}
                            disabled={!perm.canDelete}
                            className="text-ink-600 transition hover:text-danger-700 disabled:opacity-40"
                          >
                            삭제
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!rows.length ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-[13px] text-ink-600">
                    {list.length ? '찾는 위원이 없습니다.' : '아직 운영위원이 없습니다 — [+ 운영위원 등록]으로 명부를 만들어 주세요.'}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink-100 bg-ink-50/50 px-3 py-2 text-[12px] text-ink-700">
          <span>
            <b className="text-ink-700">서명 등록</b>은 위원 본인이 태블릿·휴대폰으로 직접 하거나, 자리에 없을 때 [자동 필기체 서명
            생성]으로 시연 서명을 만들어 둡니다.
          </span>
          <button type="button" onClick={() => go('sign')} className="ml-auto font-bold text-brand-700 hover:underline">
            전자서명·보호자 서명 관리 <Icon.chevron className="inline h-3 w-3" />
          </button>
        </div>
      </Card>

      <div className="mt-3 rounded-xl border border-manual-200 bg-manual-50/40 px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">
        <b className="text-ink-800">연동</b> — 여기서 등록한 명부와 서명은 <b>평가 서류 3번 운영위원회</b>의 회의록 작성 창
        ‘참석 위원’과 인쇄물의 <b>참석 위원 서명</b>란에 실시간으로 반영됩니다. 위원을 빼도 이미 쓴 회의록의 서명 기록은 남습니다.
      </div>

      <CommitteeMemberDialog open={addOpen} onClose={() => setAddOpen(false)} />
      <CommitteeMemberDialog open={editTarget !== null} onClose={() => setEditTarget(null)} member={editTarget} />
      <CommitteeSigDialog open={signTarget !== null} onClose={() => setSignTarget(null)} member={signTarget} />
    </>
  )
}
