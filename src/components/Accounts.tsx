import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Stat } from './ui'
import { ROLE_PRESETS } from '../data/catalog'
import { ROLES, canEditAnyPerms, canManagePerms, hasRole, roleLabel, rolesTextOf } from '../lib/permissions'
import {
  DEFAULT_PASSWORD,
  addDaysISO,
  accountState,
  hashPw,
  inviteLink,
  inviteState,
  nameKey,
  nextStaffId,
  newInviteCode,
} from '../lib/accounts'
import { fmtKo, nowStamp, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import type { Invite, JoinRequest, Staff } from '../lib/types'
import { staffName } from '../lib/office'

/* ────────────────────────────────────────────────────────────
 * 회원사(요양원) 안의 계정 관리 — 5-1 직원 정보 안으로 들어간 패널
 *  1) 직원 초대 & 가입 신청 승인 (InvitePanel)
 *  2) 재직/퇴사자 계정 잠금 (StaffAccountPanel)
 *  3) 본사 원격 지원 동의 · 문의 (SupportPanel) — 7-1 시설정보·고객지원
 *  · 요양원 화면에는 '대표님 어드민' 메뉴가 따로 없고, 원래 자리(5-1·5-4·7-1)에서
 *    그대로 처리한다(케어포와 같은 방식).
 * ──────────────────────────────────────────────────────────── */

/** 근무형태 — 기관에서 쓰는 이름 그대로 */
const WORK_TYPES = ['주간', '퐁당당', '오후', '야간', '교대', '격일', '시간제']

/** 그 직책의 기본 프로그램 권한 — 새로 승인한 직원에게 붙여 준다 */
function presetFor(roles: string[]): string[] {
  const first = ROLE_PRESETS.find((p) => roles.includes(p.role))
  return first ? [...first.perms] : []
}

/** 클립보드 복사 — 막힌 브라우저는 임시 입력칸으로 대신한다 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const el = document.createElement('textarea')
      el.value = text
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(el)
      return ok
    } catch {
      return false
    }
  }
}

export function InvitePanel({ pending, decided }: { pending: JoinRequest[]; decided: JoinRequest[] }) {
  const { state, update, setFlash, today } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const [name, setName] = useState('')
  const [roles, setRoles] = useState<string[]>(['요양보호사'])
  const [workType, setWorkType] = useState('주간')
  const [phone, setPhone] = useState('')
  const [memo, setMemo] = useState('')
  const [days, setDays] = useState('14')
  const [made, setMade] = useState<Invite | null>(null)
  const [reject, setReject] = useState<JoinRequest | null>(null)
  const [reason, setReason] = useState('')

  const invites = (state.invites ?? []).slice().reverse()
  /* 초대·승인은 대표(원장) 또는 그 권한을 받은 관리자만 — 5-4 권한 설정과 같은 기준 */
  const can = canManagePerms(state) || canEditAnyPerms(state)
  const deny = () => setFlash('직원 초대·가입 승인은 대표(원장) 또는 권한을 받은 시설장만 할 수 있습니다. 5-4 권한 설정에서 부여합니다.')

  const issue = () => {
    if (!can) {
      deny()
      return
    }
    if (!roles.length) {
      setFlash('초대할 직책을 하나 이상 골라 주세요.')
      return
    }
    const code = newInviteCode((state.invites ?? []).map((i) => i.code))
    const inv: Invite = {
      id: `inv${Date.now()}`,
      code,
      roles: [...roles],
      workType,
      name: name.trim() || undefined,
      phone: phone.trim() || undefined,
      memo: memo.trim() || undefined,
      createdAt: nowStamp(),
      createdBy: me?.id ?? '직2',
      expiresAt: addDaysISO(today, Number(days) || 14),
    }
    update((d) => {
      d.invites = [...(d.invites ?? []), inv]
    })
    setMade(inv)
    setName('')
    setPhone('')
    setMemo('')
    setFlash(`초대 코드 ${code}를 발급했습니다 (${rolesTextOf({ roles } as Staff)} · ${workType}).`)
  }

  const approve = (r: JoinRequest) => {
    if (!can) {
      deny()
      return
    }
    let newId = ''
    update((d) => {
      const req = (d.joinReqs ?? []).find((x) => x.id === r.id)
      if (!req || req.status !== '대기') return
      newId = nextStaffId(d)
      const st: Staff = {
        id: newId,
        name: req.name,
        roles: req.roles.length ? [...req.roles] : ['요양보호사'],
        workType: req.workType || '주간',
        birth: req.birth || '1990-01-01',
        hireDate: todayISO(),
        phone: req.phone,
        loginId: req.loginId,
        pwHash: req.pwHash,
        locked: false,
        inviteCode: req.code,
        contract: '미작성',
        insurance: '미가입',
        permissions: presetFor(req.roles),
        signDone: false,
        memo: req.memo || `초대 코드 ${req.code}로 가입 — 대표 승인`,
      }
      d.staff.push(st)
      req.status = '승인'
      req.decidedAt = nowStamp()
      req.decidedBy = me?.id ?? '직2'
      req.staffId = newId
      const inv = (d.invites ?? []).find((i) => i.code === req.code)
      if (inv) {
        inv.usedAt = inv.usedAt ?? nowStamp()
        inv.usedName = inv.usedName ?? req.name
      }
    })
    setFlash(`${r.name} 님 가입을 승인했습니다 — 5-1 직원 정보에 ${newId}로 등록됐고, 이제 본인이 정한 아이디(${r.loginId})와 비밀번호로 로그인합니다.`)
  }

  const rejectNow = () => {
    if (!reject) return
    if (!can) {
      deny()
      return
    }
    update((d) => {
      const req = (d.joinReqs ?? []).find((x) => x.id === reject.id)
      if (!req || req.status !== '대기') return
      req.status = '반려'
      req.decidedAt = nowStamp()
      req.decidedBy = me?.id ?? '직2'
      req.reason = reason.trim()
    })
    setFlash(`${reject.name} 님 가입 신청을 반려했습니다.`)
    setReject(null)
    setReason('')
  }

  const revoke = (inv: Invite) => {
    if (!can) {
      deny()
      return
    }
    update((d) => {
      const it = (d.invites ?? []).find((i) => i.id === inv.id)
      if (it) it.revoked = true
    })
    setFlash(`초대 코드 ${inv.code}를 취소했습니다. 이 링크로는 더 이상 가입 신청을 할 수 없습니다.`)
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <Card>
          <CardHead
            title="직원 초대 코드 발급"
            sub="직책을 지정해 코드를 만들면, 그 코드로 가입한 사람은 그 직책(겸직 포함)으로 승인됩니다."
            icon={<Icon.plus />}
          />
          <div className="grid gap-2.5 p-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label="초대 대상 이름" hint="비워 두면 신청할 때 본인이 적습니다">
                <Inp value={name} onChange={setName} placeholder="예) 최지영" />
              </Field>
              <Field label="휴대폰" hint="선택 — 미리 적으면 대조에 쓸 수 있습니다">
                <Inp value={phone} onChange={setPhone} placeholder="010-0000-0000" />
              </Field>
            </div>
            <Field label="직책 (여러 개 고를 수 있다)" required hint="예: 대표 + 간호조무사 → 겸직으로 승인">
              <div className="flex flex-wrap gap-1.5">
                {ROLES.map((r) => {
                  const on = roles.includes(r)
                  return (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]))}
                      className={cn(
                        'rounded-lg border px-2.5 py-[6px] text-[13px] font-bold transition',
                        on ? 'border-brand-500 bg-brand-50 text-brand-800 ring-1 ring-brand-200' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                      )}
                    >
                      {roleLabel(r)}
                    </button>
                  )
                })}
              </div>
            </Field>
            <Field label="근무형태">
              <Pick value={workType} onPick={setWorkType} size="sm" options={WORK_TYPES.map((w) => ({ value: w, label: w }))} />
            </Field>
            <Field label="링크 유효기간">
              <Pick
                value={days}
                onPick={setDays}
                size="sm"
                options={[
                  { value: '3', label: '3일' },
                  { value: '7', label: '7일' },
                  { value: '14', label: '14일' },
                  { value: '30', label: '30일' },
                ]}
              />
            </Field>
            <Field label="메모" hint="초대 목록에만 보입니다">
              <Inp value={memo} onChange={setMemo} placeholder="예) 야간 전담 채용" />
            </Field>
            <Btn variant="primary" onClick={issue}>
              <Icon.plus className="h-4 w-4" /> 초대 코드 발급
            </Btn>
          </div>
        </Card>

        {made ? (
          <Card className="border-brand-300">
            <CardHead title="초대 코드가 발급되었습니다" sub={`${rolesTextOf({ roles: made.roles } as Staff)} · ${made.workType} · ${made.expiresAt}까지`} icon={<Icon.check />} />
            <div className="p-4">
              <div className="rounded-xl border border-dashed border-brand-300 bg-brand-50/60 px-3 py-3 text-center">
                <div className="text-[12px] font-bold text-brand-700">초대 코드</div>
                <div className="num mt-0.5 text-[26px] font-extrabold tracking-[.18em] text-brand-800">{made.code}</div>
              </div>
              <div className="mt-2 break-all rounded-lg bg-ink-50 px-2.5 py-2 text-[12px] leading-relaxed text-ink-700">{inviteLink(made.code)}</div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <Btn
                  size="sm"
                  variant="primary"
                  onClick={async () => setFlash((await copyText(inviteLink(made.code))) ? '초대 링크를 복사했습니다. 문자로 보내면 그 링크에서 바로 가입 신청을 씁니다.' : '복사가 막혀 있습니다. 코드를 직접 눌러 확인해 주세요.')}
                >
                  <Icon.copy className="h-3.5 w-3.5" /> 링크 복사
                </Btn>
                <Btn size="sm" onClick={async () => setFlash((await copyText(made.code)) ? `초대 코드 ${made.code}를 복사했습니다.` : '복사가 막혀 있습니다.')}>
                  코드만 복사
                </Btn>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
                직원이 링크를 열고 이름·휴대폰·아이디·비밀번호를 적어 신청하면, 아래 대기 목록에 뜹니다. 대표가 [승인]을 누르면 그때 계정이 만들어집니다.
              </p>
            </div>
          </Card>
        ) : null}
      </div>

      <div className="min-w-0 space-y-3">
        <Card>
          <CardHead
            title={`가입 신청 승인 대기 ${pending.length}건`}
            sub="승인하면 5-1 직원 정보에 등록되고, 신청할 때 정한 아이디·비밀번호로 바로 로그인할 수 있습니다."
            icon={<Icon.user />}
            right={<Badge tone={pending.length ? 'warn' : 'gray'}>{pending.length ? '처리 필요' : '대기 없음'}</Badge>}
          />
          {pending.length ? (
            <div className="divide-y divide-ink-100">
              {pending.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-50 text-[13px] font-bold text-accent-700">{r.name.slice(0, 1)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <b className="text-[13px] text-ink-900">{r.name}</b>
                      <Badge tone="blue">{rolesTextOf({ roles: r.roles } as Staff)}</Badge>
                      <Badge tone="gray">{r.workType}</Badge>
                    </div>
                    <div className="num text-[12px] text-ink-700">
                      아이디 {r.loginId}
                      {nameKey(r.loginId) === nameKey(r.name) ? <span className="ml-1 font-bold text-brand-700">= 성함</span> : null} · {r.phone} · 신청 {r.at.slice(5, 16)}
                      <span className="ml-1.5 text-ink-600">코드 {r.code}</span>
                    </div>
                    {r.memo ? <div className="truncate text-[12px] text-ink-600">{r.memo}</div> : null}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Btn size="sm" variant="primary" onClick={() => approve(r)}>
                      <Icon.check className="h-3.5 w-3.5" /> 승인
                    </Btn>
                    <Btn size="sm" onClick={() => setReject(r)}>
                      <Icon.close className="h-3.5 w-3.5" /> 반려
                    </Btn>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-3 py-8 text-center text-[13px] text-ink-600">
              대기 중인 신청이 없습니다. 초대 링크로 직원이 신청하면 이 자리에 뜹니다.
            </div>
          )}
        </Card>

        <Card>
          <CardHead
            title={`발급한 초대 코드 ${invites.length}건`}
            sub="코드는 한 사람만 쓸 수 있습니다. 쓰지 않은 코드는 [취소]로 막습니다."
            icon={<Icon.doc />}
            right={<Badge tone="gray">유효 {invites.filter((i) => inviteState(i, today) === '사용 가능').length}</Badge>}
          />
          {invites.length ? (
            <>
            {/* 모바일 — 표 대신 카드(가로 스크롤 없이 코드·상태·조치가 한눈에) */}
            <div className="divide-y divide-ink-100 sm:hidden">
              {invites.map((inv) => {
                const st = inviteState(inv, today)
                return (
                  <div key={inv.id} className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="num text-[14px] font-extrabold tracking-[.14em] text-ink-900">{inv.code}</span>
                      <Badge tone={st === '사용 가능' ? 'brand' : st === '사용됨' ? 'blue' : 'gray'}>{st}</Badge>
                      {st === '사용 가능' ? (
                        <span className="ml-auto flex gap-1">
                          <Btn
                            size="xs"
                            onClick={async () => setFlash((await copyText(inviteLink(inv.code))) ? `초대 링크(${inv.code})를 복사했습니다.` : '복사가 막혀 있습니다.')}
                          >
                            <Icon.copy className="h-3 w-3" /> 링크
                          </Btn>
                          <Btn size="xs" onClick={() => revoke(inv)}>
                            취소
                          </Btn>
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-[12px] text-ink-700">
                      {rolesTextOf({ roles: inv.roles } as Staff)} · {inv.workType} · {inv.expiresAt.slice(5)}까지
                      {inv.usedName || inv.name ? ` · ${inv.usedName || inv.name}` : ''}
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="grid-table min-w-[620px]">
                <thead>
                  <tr>
                    <th className="w-[96px]">코드</th>
                    <th>직책 · 근무</th>
                    <th className="w-[92px]">대상</th>
                    <th className="w-[104px]">만료</th>
                    <th className="w-[84px]">상태</th>
                    <th className="w-[150px]">조치</th>
                  </tr>
                </thead>
                <tbody>
                  {invites.map((inv) => {
                    const st = inviteState(inv, today)
                    return (
                      <tr key={inv.id}>
                        <td className="num text-[13px] font-extrabold tracking-wider text-ink-800">{inv.code}</td>
                        <td className="text-[12.5px] text-ink-800">
                          {rolesTextOf({ roles: inv.roles } as Staff)} · {inv.workType}
                        </td>
                        <td className="text-[12.5px] text-ink-700">{inv.usedName || inv.name || '—'}</td>
                        <td className="num text-[12.5px] text-ink-700">{inv.expiresAt.slice(5)}</td>
                        <td>
                          <Badge tone={st === '사용 가능' ? 'brand' : st === '사용됨' ? 'blue' : 'gray'}>{st}</Badge>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {st === '사용 가능' ? (
                              <>
                                <Btn
                                  size="xs"
                                  onClick={async () => setFlash((await copyText(inviteLink(inv.code))) ? `초대 링크(${inv.code})를 복사했습니다.` : '복사가 막혀 있습니다.')}
                                >
                                  <Icon.copy className="h-3 w-3" /> 링크
                                </Btn>
                                <Btn size="xs" onClick={() => revoke(inv)}>
                                  취소
                                </Btn>
                              </>
                            ) : (
                              <span className="text-[12px] text-ink-600">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <div className="px-3 py-6 text-center text-[13px] text-ink-600">아직 발급한 초대가 없습니다.</div>
          )}
        </Card>

        {decided.length ? (
          <Card>
            <CardHead title="최근 처리한 가입 신청" sub="승인·반려 이력이 남습니다(백데이터)." icon={<Icon.history />} />
            <div className="divide-y divide-ink-100">
              {decided.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2 text-[12.5px]">
                  <Badge tone={r.status === '승인' ? 'brand' : 'danger'}>{r.status}</Badge>
                  <b className="text-ink-800">{r.name}</b>
                  <span className="text-ink-700">
                    {rolesTextOf({ roles: r.roles } as Staff)} · {r.loginId}
                  </span>
                  {r.staffId ? <span className="text-ink-600">→ 5-1 {staffName(state, r.staffId)}</span> : null}
                  <span className="ml-auto num text-ink-600">{r.decidedAt ? r.decidedAt.slice(5, 16) : ''}</span>
                  {r.reason ? <span className="w-full text-ink-600">반려 사유: {r.reason}</span> : null}
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </div>

      <Modal
        open={!!reject}
        onClose={() => setReject(null)}
        title={`${reject?.name ?? ''} 님 가입 신청 반려`}
        sub="반려 사유는 신청자가 로그인할 때 안내 문구로 보입니다."
        size="sm"
        footer={
          <>
            <Btn onClick={() => setReject(null)}>취소</Btn>
            <Btn variant="danger" onClick={rejectNow}>
              반려 처리
            </Btn>
          </>
        }
      >
        <Field label="반려 사유">
          <Inp value={reason} onChange={setReason} placeholder="예) 서류 확인 후 다시 신청해 주세요" />
        </Field>
      </Modal>
    </div>
  )
}

/* ───────────────────────── 2) 직원 계정 · 잠금 ───────────────────────── */

export function StaffAccountPanel() {
  const { state, update, setFlash, go } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const [reset, setReset] = useState<Staff | null>(null)

  const ceoCount = state.staff.filter((s) => hasRole(s, '대표') && !s.locked).length

  const canLock = canManagePerms(state) || canEditAnyPerms(state)
  const toggleLock = (s: Staff) => {
    if (!canLock) {
      setFlash('계정 잠금·해제는 대표(원장) 또는 권한을 받은 시설장만 할 수 있습니다.')
      return
    }
    if (!s.locked && s.id === me?.id) {
      setFlash('지금 로그인한 계정은 잠글 수 없습니다. 다른 대표 계정으로 로그인한 뒤 처리해 주세요.')
      return
    }
    if (!s.locked && hasRole(s, '대표') && ceoCount <= 1) {
      setFlash('마지막 대표 계정은 잠글 수 없습니다. 다른 직원에게 대표 직책을 먼저 주세요.')
      return
    }
    update((d) => {
      const it = d.staff.find((x) => x.id === s.id)
      if (!it) return
      it.locked = !s.locked
      it.lockedAt = s.locked ? undefined : nowStamp()
      /* 잠근 사람이 지금 접속 중이면 세션도 끊는다 */
      if (it.locked && d.session?.userId === it.id) d.session = { userId: it.id }
    })
    setFlash(
      s.locked
        ? `${s.name} 계정 잠금을 해제했습니다. 이제 같은 아이디·휴대폰으로 로그인할 수 있습니다.`
        : `${s.name} 계정을 잠갔습니다(퇴사 처리). 로그인·상단 전환에서 "퇴사 또는 잠금 처리된 계정입니다"로 즉시 차단됩니다.`,
    )
  }

  const resetPw = () => {
    if (!reset) return
    if (!canLock) {
      setFlash('비밀번호 초기화는 대표(원장) 또는 권한을 받은 시설장만 할 수 있습니다.')
      return
    }
    update((d) => {
      const it = d.staff.find((x) => x.id === reset.id)
      if (it) {
        it.pwHash = hashPw(DEFAULT_PASSWORD)
        it.locked = false
      }
    })
    setFlash(`${reset.name} 계정의 비밀번호를 기본값(${DEFAULT_PASSWORD})으로 초기화했습니다. 잠금도 함께 풀었습니다.`)
    setReset(null)
  }

  return (
    <div className="space-y-3">
      <Banner tone="blue">
        <b>퇴사자는 즉시 잠금</b>하세요. 잠근 계정은 로그인 화면·상단 계정 전환에서 모두 막히고, 이미 열려 있던 화면도 다음 이동부터
        차단됩니다. 기록은 지우지 않고 그대로 보존됩니다(근로·평가 자료).
      </Banner>
      <Card>
        <CardHead
          title="직원 계정"
          sub={`${state.staff.length}명 · 재직 ${state.staff.filter((s) => !s.locked).length} · 잠금 ${state.staff.filter((s) => s.locked).length}`}
          icon={<Icon.user />}
          right={
            <Btn size="sm" onClick={() => go('staff')}>
              <Icon.pen className="h-3.5 w-3.5" /> 인적사항·서명은 5-1
            </Btn>
          }
        />
        {/* 모바일 — 카드(잠금 버튼을 스크롤 없이 바로 누른다) */}
        <div className="divide-y divide-ink-100 sm:hidden">
          {state.staff.map((s, i) => {
            const mine = s.id === me?.id
            return (
              <div key={s.id} className={cn('px-3 py-2.5', s.locked && 'bg-ink-50/50')}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="num text-[12px] font-bold text-ink-600">{i + 1}</span>
                  <b className={cn('text-[13px]', s.locked ? 'text-ink-700 line-through' : 'text-ink-900')}>{s.name}</b>
                  {hasRole(s, '대표') ? <Badge tone="brand">대표</Badge> : null}
                  {mine ? <Badge tone="blue">지금 로그인</Badge> : null}
                  <Badge tone={s.locked ? 'danger' : 'brand'}>{accountState(s)}</Badge>
                </div>
                <div className="mt-0.5 text-[12px] text-ink-700">
                  {rolesTextOf(s)} · {s.workType} · <span className="num">{s.loginId}</span>
                  {nameKey(s.loginId) === nameKey(s.name) ? <span className="ml-1 font-bold text-brand-700">(실명 아이디)</span> : null}
                  <span className="num ml-1 text-ink-600">{s.phone}</span>
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <Btn size="sm" variant={s.locked ? 'primary' : 'danger'} onClick={() => toggleLock(s)} disabled={s.id === me?.id && !s.locked}>
                    {s.locked ? '잠금 해제' : '계정 잠금(퇴사)'}
                  </Btn>
                  <Btn size="sm" onClick={() => setReset(s)}>
                    비번 초기화
                  </Btn>
                </div>
              </div>
            )
          })}
        </div>
        <div className="hidden overflow-x-auto sm:block">
          <table className="grid-table min-w-[760px]">
            <thead>
              <tr>
                <th className="w-[40px]">no</th>
                <th>이름 · 직책</th>
                <th className="w-[86px]">근무형태</th>
                <th className="w-[96px]">아이디</th>
                <th className="w-[124px]">휴대폰</th>
                <th className="w-[84px]">서명</th>
                <th className="w-[94px]">상태</th>
                <th className="w-[232px]">조치</th>
              </tr>
            </thead>
            <tbody>
              {state.staff.map((s, i) => {
                const mine = s.id === me?.id
                return (
                  <tr key={s.id} className={cn(s.locked && 'opacity-75')}>
                    <td className="num text-[12px] font-bold text-ink-600">{i + 1}</td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b className={cn('text-[13.5px]', s.locked ? 'text-ink-700 line-through' : 'text-ink-900')}>{s.name}</b>
                        {hasRole(s, '대표') ? <Badge tone="brand">대표</Badge> : null}
                        {mine ? <Badge tone="blue">지금 로그인</Badge> : null}
                      </div>
                      <div className="text-[12px] text-ink-700">{rolesTextOf(s)}</div>
                    </td>
                    <td className="text-[12.5px] text-ink-800">{s.workType}</td>
                    <td className="text-[12.5px] text-ink-800">
                      {s.loginId}
                      {nameKey(s.loginId) === nameKey(s.name) ? (
                        <span className="ml-1 rounded bg-brand-50 px-1 py-[1px] text-[10.5px] font-bold text-brand-700">실명</span>
                      ) : null}
                    </td>
                    <td className="num text-[12.5px] text-ink-700">{s.phone}</td>
                    <td>
                      <Badge tone={s.signDone ? 'brand' : 'warn'}>{s.signDone ? '등록' : '미등록'}</Badge>
                    </td>
                    <td>
                      <Badge tone={s.locked ? 'danger' : 'brand'}>{accountState(s)}</Badge>
                    </td>
                    <td>
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        <Btn size="xs" variant={s.locked ? 'primary' : 'danger'} onClick={() => toggleLock(s)} disabled={s.id === me?.id && !s.locked}>
                          {s.locked ? (
                            <>
                              <Icon.check className="h-3 w-3" /> 잠금 해제
                            </>
                          ) : (
                            <>
                              <Icon.close className="h-3 w-3" /> 계정 잠금(퇴사)
                            </>
                          )}
                        </Btn>
                        <Btn size="xs" onClick={() => setReset(s)}>
                          비번 초기화
                        </Btn>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-ink-100 bg-ink-50/60 px-4 py-2 text-[12px] leading-relaxed text-ink-700">
          · 신규 승인 직원은 성함을 아이디로 쓰고 비밀번호를 본인이 정합니다 — 대표가 승인하는 순간 5-1 명부에 들어갑니다. 로그인은 성함·아이디·휴대폰 번호 모두 됩니다.<br />
          · 퇴사 처리 후 재입사하면 [잠금 해제] 또는 [비밀번호 초기화]로 다시 열 수 있습니다(기록은 그대로).
        </div>
      </Card>

      <Modal
        open={!!reset}
        onClose={() => setReset(null)}
        title={`${reset?.name ?? ''} 비밀번호 초기화`}
        sub={`비밀번호를 기본값 ${DEFAULT_PASSWORD}로 바꾸고 잠금도 함께 풉니다.`}
        size="sm"
        footer={
          <>
            <Btn onClick={() => setReset(null)}>취소</Btn>
            <Btn variant="primary" onClick={resetPw}>
              초기화
            </Btn>
          </>
        }
      >
        <p className="text-[13.5px] leading-relaxed text-ink-800">
          본인에게 기본 비밀번호 <b className="num">{DEFAULT_PASSWORD}</b>를 알려 주고, 로그인 뒤 5-1에서 바꾸도록 안내하세요.
        </p>
      </Modal>
    </div>
  )
}


/* ───────────────────────── 4) 본사 지원 · 문의 ─────────────────────────
 * 요양원 쪽에서 본사(운영사)와 연결되는 자리.
 *  · 원격 지원 허용 여부는 회원사가 정한다(본사가 임의로 켤 수 없다).
 *  · 본사 요청은 여기서 승인/거절하고, 문의는 티켓으로 남겨 답변을 받는다.
 * ──────────────────────────────────────────────────────────────── */

export function SupportPanel() {
  const { state, update, setFlash } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const member = state.hq?.members.find((m) => m.primary)
  const [ticketOpen, setTicketOpen] = useState(false)
  const [t, setT] = useState({ title: '', body: '', screen: '2-1', urgency: '보통' })

  if (!member) {
    return (
      <Banner tone="warn">
        이 기관은 아직 플랫폼 회원사로 등록되어 있지 않습니다. 본사에 가입 문의를 남겨 주세요.
      </Banner>
    )
  }

  const requests = (state.hq?.requests ?? []).filter((r) => r.memberId === member.id && r.status === '대기')
  const tickets = (state.hq?.tickets ?? []).filter((x) => x.memberId === member.id).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const setConsent = (v: string) => {
    update((d) => {
      const it = d.hq.members.find((m) => m.id === member.id)
      if (it) it.remoteConsent = v as typeof it.remoteConsent
    })
    setFlash(
      v === '허용'
        ? '본사 원격 지원을 허용했습니다. 본사 운영자가 접속하면 상단에 원격 지원 중 띠가 뜨고 모든 수정이 감사로그에 남습니다.'
        : v === '요청 시 허용'
          ? '본사가 요청할 때만 원격 지원을 허용합니다. 요청이 오면 이 화면에서 승인할 수 있습니다.'
          : '본사 원격 지원을 중지했습니다. 본사에서 접속할 수 없습니다.',
    )
  }

  const decide = (id: string, ok: boolean) => {
    update((d) => {
      const r = d.hq.requests.find((x) => x.id === id)
      if (!r) return
      r.status = ok ? '승인' : '거절'
      r.decidedAt = nowStamp()
      d.hq.audit.unshift({
        id: `au${Date.now()}`,
        at: nowStamp(),
        actor: me?.name ?? '대표',
        memberId: member.id,
        memberName: member.name,
        action: '원격 요청',
        detail: ok ? '회원사가 본사 원격 지원 요청을 승인했습니다.' : '회원사가 본사 원격 지원 요청을 거절했습니다.',
      })
    })
    setFlash(ok ? '본사 원격 지원을 승인했습니다. 본사 운영자가 접속하면 상단 띠로 알려 드립니다.' : '본사 원격 지원 요청을 거절했습니다.')
  }

  const askRemote = () => {
    update((d) => {
      d.hq.requests.unshift({
        id: `rq${Date.now()}`,
        memberId: member.id,
        at: nowStamp(),
        by: '회원사',
        reason: '화면 사용 중 막힌 부분이 있어 본사 지원을 요청합니다.',
        status: '대기',
      })
    })
    setFlash('본사에 원격 지원을 요청했습니다. 본사에서 확인하면 연락드립니다.')
  }

  const submit = () => {
    if (!t.title.trim() || !t.body.trim()) {
      setFlash('문의 제목과 내용을 적어 주세요.')
      return
    }
    update((d) => {
      d.hq.tickets.unshift({
        id: `t${Date.now()}`,
        memberId: member.id,
        writerName: me?.name ?? '대표',
        title: t.title.trim(),
        body: t.body.trim(),
        screen: t.screen,
        urgency: t.urgency as '보통' | '급함',
        status: '접수',
        createdAt: nowStamp(),
        replies: [],
      })
    })
    setTicketOpen(false)
    setT({ title: '', body: '', screen: '2-1', urgency: '보통' })
    setFlash('본사에 문의를 접수했습니다. 답변이 달리면 이 화면에 표시됩니다.')
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/50 px-3 py-2 text-[12.5px] text-ink-800">
        <span className="rounded bg-brand-500 px-1.5 py-[1px] text-[11px] font-extrabold text-white">케어온 프로 제1호 회원사</span>
        <b className="text-ink-800">{member.name}</b>
        <span className="text-ink-600">· {member.facilityTypes.includes('노인요양공동생활가정') ? '노인요양공동생활가정' : member.facilityTypes.join('·')} · 가입 {member.appliedAt}</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHead
            title="본사 원격 지원 허용"
            sub="수급자 개인정보가 있는 화면이므로, 본사가 들어오려면 이 기관의 동의가 필요합니다."
            icon={<Icon.monitor />}
            right={<Badge tone={member.remoteConsent === '허용' ? 'brand' : member.remoteConsent === '중지' ? 'danger' : 'warn'}>{member.remoteConsent}</Badge>}
          />
          <div className="space-y-2.5 p-4">
            <Pick
              value={member.remoteConsent}
              onPick={setConsent}
              options={[
                { value: '허용', label: '허용' },
                { value: '요청 시 허용', label: '요청 시만' },
                { value: '중지', label: '중지' },
              ]}
            />
            <p className="text-[12.5px] leading-relaxed text-ink-700">
              · <b>허용</b> — 본사 운영자가 바로 접속할 수 있습니다. 접속·수정·종료가 모두 감사로그에 남습니다.
              <br />· <b>요청 시만</b> — 본사가 요청하면 아래에서 승인해야 열립니다.
              <br />· <b>중지</b> — 본사에서 접속할 수 없습니다.
            </p>
            <div className="flex flex-wrap gap-1.5 border-t border-ink-100 pt-2.5">
              <Btn size="sm" onClick={askRemote}>
                <Icon.bell className="h-3.5 w-3.5" /> 본사에 원격 지원 요청
              </Btn>
              <span className="text-[11.5px] text-ink-600 self-center">막힌 화면을 그대로 보여 주고 도움받고 싶을 때</span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHead
            title={`본사 원격 요청 ${requests.length}건`}
            sub="본사에서 요청한 원격 지원 — 승인하면 본사가 이 화면으로 들어옵니다."
            icon={<Icon.alert />}
            right={<Badge tone={requests.length ? 'warn' : 'gray'}>{requests.length ? '확인 필요' : '없음'}</Badge>}
          />
          <div className="divide-y divide-ink-100">
            {requests.map((r) => (
              <div key={r.id} className="px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="blue">{r.by}</Badge>
                  <span className="num text-[11.5px] text-ink-600">{r.at}</span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-700">{r.reason}</p>
                <div className="mt-1.5 flex gap-1.5">
                  <Btn size="sm" variant="primary" onClick={() => decide(r.id, true)}>
                    <Icon.check className="h-3.5 w-3.5" /> 허용
                  </Btn>
                  <Btn size="sm" onClick={() => decide(r.id, false)}>
                    거절
                  </Btn>
                </div>
              </div>
            ))}
            {!requests.length ? <div className="px-3 py-8 text-center text-[12.5px] text-ink-600">대기 중인 원격 요청이 없습니다.</div> : null}
          </div>
        </Card>
      </div>

      <Card>
        <CardHead
          title={`본사 문의 ${tickets.length}건`}
          sub="화면이 안 되거나 사용법이 궁금할 때 남깁니다. 답변은 이 목록에 달립니다."
          icon={<Icon.doc />}
          right={
            <Btn size="xs" variant="primary" onClick={() => setTicketOpen(true)}>
              <Icon.plus className="h-3 w-3" /> 문의하기
            </Btn>
          }
        />
        <div className="divide-y divide-ink-100">
          {tickets.map((x) => (
            <div key={x.id} className="px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={x.urgency === '급함' ? 'danger' : 'gray'}>{x.urgency}</Badge>
                <b className="min-w-0 flex-1 text-[13.5px] text-ink-900">{x.title}</b>
                <Badge tone={x.status === '답변 완료' ? 'brand' : x.status === '처리 중' ? 'blue' : 'warn'}>{x.status}</Badge>
                <span className="num text-[11px] text-ink-600">{x.createdAt}</span>
              </div>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-800">{x.body}</p>
              {x.replies.length ? (
                <div className="mt-1.5 space-y-1 rounded-lg border border-hq-100 bg-hq-50/60 p-2">
                  {x.replies.map((r, i) => (
                    <div key={i} className="text-[12.5px] leading-relaxed text-ink-700">
                      <b className="text-hq-800">{r.by}</b> <span className="num text-[11px] text-ink-600">{r.at}</span>
                      <div className="whitespace-pre-line">{r.text}</div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {!tickets.length ? <div className="px-3 py-8 text-center text-[12.5px] text-ink-600">본사에 남긴 문의가 없습니다.</div> : null}
        </div>
      </Card>

      <Banner tone="blue">
        본사 원격 지원은 <b>이 기관이 허용한 경우에만</b> 열립니다. 본사 운영자가 접속하면 화면 맨 위에 <b>🛠️ 원격 지원 중</b> 띠가 뜨고,
        누가 언제 무엇을 고쳤는지 본사 감사로그에 남습니다.
      </Banner>

      <Modal
        open={ticketOpen}
        onClose={() => setTicketOpen(false)}
        title="본사에 문의하기"
        sub="화면 번호를 함께 적으면 확인이 빠릅니다."
        footer={
          <>
            <Btn onClick={() => setTicketOpen(false)}>취소</Btn>
            <Btn variant="primary" onClick={submit}>접수</Btn>
          </>
        }
      >
        <div className="grid gap-2.5">
          <Field label="제목" required>
            <Inp value={t.title} onChange={(v) => setT({ ...t, title: v })} placeholder="예) 2-1 저장이 안 됩니다" />
          </Field>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="화면 번호">
              <Inp value={t.screen} onChange={(v) => setT({ ...t, screen: v })} placeholder="예) 2-1" />
            </Field>
            <Field label="급도">
              <Pick value={t.urgency} onPick={(v) => setT({ ...t, urgency: v })} size="sm" options={['보통', '급함'].map((u) => ({ value: u, label: u }))} />
            </Field>
          </div>
          <Field label="내용" required>
            <Area value={t.body} onChange={(v) => setT({ ...t, body: v })} rows={4} placeholder="어떤 화면에서 무엇을 하다가 어떻게 되었는지 적어 주세요." />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

/* ───────────────────────── 5) 문서 통합 안내 ───────────────────────── */

