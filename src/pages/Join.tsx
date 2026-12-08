import { useState } from 'react'
import { useStore } from '../lib/store'
import { Banner, Badge, Btn, Field, Icon, Inp, PwInp } from '../components/ui'
import {
  LOGIN_ID_HINT,
  PW_HINT,
  cleanLoginId,
  digitsOf,
  findInvite,
  hashPw,
  inviteState,
  loginIdProblem,
  loginIdTaken,
  pwProblem,
} from '../lib/accounts'
import { roleLabel } from '../lib/permissions'
import { cn } from '../lib/cn'
import { CareOnTile } from '../components/CareOnLogo'
import type { JoinRequest } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 직원 가입 신청 — 초대 링크(#join/코드) 또는 로그인 화면의 [가입 신청]
 *  · 초대 코드에 적힌 직책(겸직 포함)으로만 신청할 수 있다(신청자가 직책을 못 바꾼다).
 *  · 신청은 '대기'로 저장되고, 대표가 [승인]해야 계정이 만들어진다.
 * ──────────────────────────────────────────────────────────── */

const fmtPhone = (v: string) => {
  const d = digitsOf(v).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`
}

export function JoinForm({ code: initialCode, onDone }: { code?: string; onDone?: () => void }) {
  const { state, update, setFlash } = useStore()
  const [code, setCode] = useState(initialCode ?? '')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [loginId, setLoginId] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [birth, setBirth] = useState('')
  const [memo, setMemo] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState<JoinRequest | null>(null)

  const inv = findInvite(state, code)
  const invStatus = inv ? inviteState(inv) : ''
  const usable = !!inv && invStatus === '사용 가능'
  const idSame = !!name.trim() && cleanLoginId(name) === cleanLoginId(loginId)

  /* 2026-12-08 사용자 확정 — 아이디는 본인이 직접 정한다.
   * 성함을 적어도 아이디를 자동으로 채우지 않고, 번거로운 분만 [성함과 같게]를 누른다. */
  const onName = (v: string) => setName(v)
  const onId = (v: string) => setLoginId(v)
  const matchName = () => setLoginId(name)

  const submit = () => {
    setError('')
    if (!inv) return setError('초대 코드를 확인해 주세요. 대표(원장)가 보낸 코드 6자리를 그대로 적습니다.')
    if (invStatus !== '사용 가능') return setError(`이 초대 코드는 지금 쓸 수 없습니다(${invStatus}). 새 코드를 요청하세요.`)
    if (!name.trim()) return setError('성함을 적어 주세요.')
    if (digitsOf(phone).length < 10) return setError('휴대폰 번호를 정확히 적어 주세요. (예: 010-0000-0000)')
    const idBad = loginIdProblem(loginId)
    if (idBad) return setError(idBad)
    if (loginIdTaken(state, loginId)) return setError('이미 쓰고 있는 아이디입니다. 다른 아이디를 지어 보세요. (예: 김미숙2)')
    if (state.staff.some((s) => digitsOf(s.phone) === digitsOf(phone))) return setError('이미 등록된 휴대폰 번호입니다. 대표에게 문의하세요.')
    const pwBad = pwProblem(pw)
    if (pwBad) return setError(pwBad)
    if (pw !== pw2) return setError('비밀번호가 서로 다릅니다. 두 칸을 똑같이 적어 주세요.')

    const req: JoinRequest = {
      id: `jr${Date.now()}`,
      code: inv.code,
      name: name.trim(),
      phone: fmtPhone(phone),
      loginId: cleanLoginId(loginId),
      pwHash: hashPw(pw),
      roles: [...inv.roles],
      workType: inv.workType,
      birth: birth || undefined,
      memo: memo.trim() || undefined,
      at: new Date().toISOString().slice(0, 16).replace('T', ' '),
      status: '대기',
    }
    update((d) => {
      d.joinReqs = [...(d.joinReqs ?? []), req]
      const it = (d.invites ?? []).find((i) => i.code === inv.code)
      if (it) {
        it.usedAt = req.at
        it.usedName = req.name
      }
    })
    setDone(req)
    setFlash('가입 신청을 접수했습니다. 대표(원장) 승인 후 로그인할 수 있습니다.')
  }

  if (done) {
    return (
      <div className="text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon.check className="h-6 w-6" />
        </span>
        <h2 className="mt-2 text-[16px] font-extrabold text-ink-900">가입 신청을 접수했습니다</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-800">
          {done.name} 님 · {done.roles.map(roleLabel).join('·')} · 아이디 <b className="text-[14px] text-ink-900">{done.loginId}</b>
          <br />
          대표(원장)가 <b>승인</b>하면 <b>아이디({done.loginId})</b>와 비밀번호로 로그인하실 수 있습니다. 승인 전에는 “승인 대기 중”으로 안내됩니다.
        </p>
        <div className="mt-3 flex justify-center gap-1.5">
          <Btn size="sm" onClick={() => (onDone ? onDone() : (window.location.hash = ''))}>
            로그인 화면으로
          </Btn>
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-2.5">
      <Field label="초대 코드" required hint="대표가 보낸 6자리 코드 — 링크로 들어왔다면 이미 채워져 있습니다">
        <div className="flex gap-1.5">
          <Inp value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder="예) A7K2QP" maxLength={10} className="num tracking-[.14em]" />
          {usable ? <Badge tone="brand" className="shrink-0 self-center">확인됨</Badge> : null}
        </div>
      </Field>
      {inv && !usable ? <Banner tone="warn">이 코드는 {invStatus} 상태입니다. 대표(원장)에게 새 초대 코드를 요청하세요.</Banner> : null}
      {usable ? (
        <div className="rounded-lg border border-brand-200 bg-brand-50/50 px-2.5 py-2 text-[12.5px] leading-relaxed text-brand-800">
          이 코드로 가입하면 <b>{inv!.roles.map(roleLabel).join('·')}</b> · {inv!.workType}로 등록됩니다. 직책은 대표가 정한 값이라 신청자가 바꿀 수 없습니다.
        </div>
      ) : null}

      <div className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="성함 (실명)" required labelClassName="text-[13.5px]" hint="신분증에 적힌 성함 그대로 적어 주세요">
            <Inp value={name} onChange={onName} placeholder="예) 김미숙" className="text-[16px] py-2" autoComplete="name" ariaLabel="가입 성함" />
          </Field>
          <Field label="휴대폰 번호" required labelClassName="text-[13.5px]" hint="로그인·전자서명에 함께 씁니다">
            <Inp value={phone} onChange={(v) => setPhone(fmtPhone(v))} placeholder="010-0000-0000" className="num text-[16px] py-2" inputMode="numeric" autoComplete="tel" ariaLabel="가입 휴대폰" />
          </Field>
        </div>
        <Field label="아이디" required labelClassName="text-[13.5px]" hint={LOGIN_ID_HINT}>
          <div className="flex gap-1.5">
            <Inp value={loginId} onChange={onId} placeholder="원하는 아이디 (예) 김미숙" className="text-[16px] py-2" autoComplete="username" ariaLabel="가입 아이디" />
            <Btn size="sm" onClick={matchName} disabled={!name.trim()} className="shrink-0 whitespace-nowrap">
              성함과 같게
            </Btn>
          </div>
          <div
            className={cn(
              'mt-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold leading-relaxed',
              idSame ? 'bg-brand-50 text-brand-800' : 'bg-ink-50 text-ink-700',
            )}
          >
            {idSame
              ? `성명 ${name.trim()} · 아이디 ${cleanLoginId(loginId)} — 같습니다 ✓ 이 아이디로 로그인하시면 됩니다.`
              : name.trim()
                ? `아이디는 본인이 정한 ${cleanLoginId(loginId) || '—'}(으)로 로그인합니다. 성함 ${name.trim()}은 명부에만 남습니다.`
                : '아이디를 직접 정하세요. 번거로우면 [성함과 같게]를 한 번 누르면 성함이 그대로 들어갑니다.'}
          </div>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="비밀번호" required labelClassName="text-[13.5px]" hint={PW_HINT}>
            <PwInp value={pw} onChange={setPw} placeholder="예) 1234" className="text-[16px] py-2" ariaLabel="가입 비밀번호" autoComplete="new-password" />
          </Field>
          <Field label="비밀번호 한 번 더" required labelClassName="text-[13.5px]" hint="두 칸이 같아야 신청됩니다">
            <PwInp value={pw2} onChange={setPw2} placeholder="같은 비밀번호" className="text-[16px] py-2" ariaLabel="가입 비밀번호 확인" autoComplete="new-password" />
          </Field>
        </div>
        <Field label="생년월일" labelClassName="text-[13.5px]" hint="선택 — 모르시면 비워 두셔도 됩니다">
          <Inp value={birth} onChange={setBirth} type="date" className="text-[15px]" />
        </Field>
      </div>
      <Field label="하고 싶은 말" hint="대표가 승인할 때 참고합니다(경력·희망 근무 등)">
        <Inp value={memo} onChange={setMemo} placeholder="예) 요양보호사 경력 3년, 주간 근무 희망" />
      </Field>

      {error ? <Banner tone="warn">{error}</Banner> : null}

      <Btn variant="primary" onClick={submit} className={cn('w-full justify-center', !usable && 'opacity-95')}>
        <Icon.check className="h-4 w-4" /> 가입 신청 보내기
      </Btn>
      <p className="text-[12px] leading-relaxed text-ink-600">
        신청 내용은 이 브라우저에 저장됩니다(시제품). 실제 개인정보를 넣지 말고 가상 성함·번호로 시험하세요.
        이미 신청했다면 대표 승인 여부를 로그인 화면에서 확인할 수 있습니다.
      </p>
    </div>
  )
}

/** 초대 링크(#join/코드)로 들어온 화면 */
export function JoinPage({ code }: { code: string }) {
  const { state } = useStore()
  const inv = findInvite(state, code)
  const pendingName = (state.joinReqs ?? []).find((r) => r.code === code && r.status === '대기')?.name
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-ink-50 px-4 py-8">
      <div className="w-full max-w-[460px]">
        <div className="mb-4 flex items-center justify-center gap-2.5">
          <CareOnTile size={44} />
          <div className="leading-tight">
            <div className="text-[17px] font-extrabold tracking-tight text-ink-900">아름다운요양원</div>
            <div className="text-[12px] font-semibold text-brand-700">CARE · 직원 가입 신청</div>
          </div>
        </div>

        <div className="rounded-2xl border border-ink-200 bg-white p-5 shadow-card">
          <h1 className="text-[15px] font-bold text-ink-900">초대 코드로 가입 신청</h1>
          <p className="mb-3 mt-1 text-[13px] leading-relaxed text-ink-700">
            {inv && inviteState(inv) === '사용 가능'
              ? `대표(원장)가 보낸 초대입니다 — ${inv.roles.map(roleLabel).join('·')} · ${inv.workType}.`
              : pendingName
                ? `${pendingName} 님의 신청이 이미 접수되어 대표 승인을 기다리고 있습니다.`
                : '초대 코드를 확인해 주세요. 코드가 맞지 않으면 대표(원장)에게 다시 요청하세요.'}
          </p>
          <JoinForm code={code} />
        </div>

        <p className="mt-3 text-center text-[11.5px] text-ink-600">
          승인되면 첫 화면에서 아이디·비밀번호로 로그인합니다. 데이터는 이 브라우저에만 저장됩니다.
        </p>
      </div>
    </div>
  )
}
