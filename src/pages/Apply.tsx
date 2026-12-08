import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Field, Icon, Inp, Area, Pick } from '../components/ui'
import { addDays, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import { FACILITY_TYPES, facilityText, evalSetOf } from '../data/hq'
import { PW_HINT, hashPw, pwProblem } from '../lib/accounts'
import { orgCodeText } from '../lib/orgs'
import { CareOnTile } from '../components/CareOnLogo'
import type { FacilityType, MemberOrg, OrgUnit } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 회원사(요양원) 가입 신청 — 케어온 홈페이지의 회원가입
 *  · #apply 로 열린다. 신청하면 본사 슈퍼어드민 [회원사 관리]에 승인대기로 뜬다.
 *  · 한 회원사가 사업체(기관기호)를 여러 개 운영할 수 있으므로, 사업체마다
 *    기관명·기관유형·장기요양기관기호(11자리)를 각각 적어 한 번에 신청한다.
 *  · 승인 전에는 로그인 계정이 만들어지지 않는다(대표 어드민의 직원 가입과 같은 원칙).
 * ──────────────────────────────────────────────────────────── */

const PLANS: { value: MemberOrg['plan']; label: string; hint: string }[] = [
  { value: '스탠다드', label: '스탠다드', hint: '평가 서류·공단 서식·원격 지원 포함' },
  { value: '베이직', label: '베이직', hint: '기록·출력 중심' },
  { value: '체험', label: '체험(14일)', hint: '가입 승인 후 14일 무료' },
]

type UnitRow = { name: string; type: FacilityType; code: string }

const emptyUnit = (): UnitRow => ({ name: '', type: '노인요양공동생활가정', code: '' })

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 11)

export function ApplyPage() {
  const { state, update, setFlash } = useStore()
  const [form, setForm] = useState({
    corpName: '',
    bizNo: '',
    address: '',
    tel: '',
    ceo: '',
    ceoPhone: '',
    email: '',
    adminId: '',
    adminPw: '',
    plan: '스탠다드' as MemberOrg['plan'],
    memo: '',
    agree: false,
  })
  /* 운영 사업체(기관기호) — 1개부터. [+ 사업체 추가]로 늘린다 */
  const [units, setUnits] = useState<UnitRow[]>([emptyUnit()])
  const [done, setDone] = useState<{ id: string; name: string; units: UnitRow[] } | null>(null)
  const today = todayISO()

  const types = useMemo(() => Array.from(new Set(units.map((u) => u.type))) as FacilityType[], [units])
  const usedCodes = useMemo(
    () => new Set((state.hq?.members ?? []).flatMap((m) => (m.orgs ?? []).map((o) => o.code)).filter(Boolean)),
    [state.hq?.members],
  )

  const patch = (p: Partial<typeof form>) => setForm({ ...form, ...p })
  const patchUnit = (i: number, p: Partial<UnitRow>) => setUnits(units.map((u, k) => (k === i ? { ...u, ...p } : u)))

  const addUnit = () => setUnits([...units, emptyUnit()])
  const removeUnit = (i: number) => {
    if (units.length <= 1) {
      setFlash('사업체는 최소 1개가 필요합니다.')
      return
    }
    setUnits(units.filter((_, k) => k !== i))
  }
  /** 사업체 개수 고르기 — 1·2·3…을 누르면 그만큼 줄을 만든다 */
  const setUnitCount = (n: number) => {
    setUnits((prev) => {
      if (n <= prev.length) return prev.slice(0, n)
      return [...prev, ...Array.from({ length: n - prev.length }, emptyUnit)]
    })
  }

  const submit = () => {
    if (!form.corpName.trim() || !form.bizNo.trim() || !form.address.trim() || !form.tel.trim()) {
      setFlash('업체 정보(대표 기관명·사업자등록번호·주소·대표 전화번호)를 모두 적어 주세요.')
      return
    }
    if (!form.ceo.trim() || !form.ceoPhone.trim() || !form.email.trim()) {
      setFlash('대표자 정보(대표자명·휴대폰·이메일)를 모두 적어 주세요.')
      return
    }
    if (!form.adminId.trim() || !form.adminPw) {
      setFlash('관리자 로그인 아이디와 비밀번호를 정해 주세요. (아이디는 한글·영문·숫자 2자 이상, 비밀번호는 4자리 이상)')
      return
    }
    const pwBad = pwProblem(form.adminPw)
    if (pwBad) {
      setFlash(pwBad)
      return
    }
    for (const [i, u] of units.entries()) {
      if (!u.name.trim()) {
        setFlash(`${i + 1}번째 사업체의 기관명을 적어 주세요.`)
        return
      }
      if (u.code.length !== 11) {
        setFlash(`${i + 1}번째 사업체(${u.name.trim()})의 장기요양기관기호를 11자리로 적어 주세요. 지금 ${u.code.length}자리입니다.`)
        return
      }
      if (usedCodes.has(u.code)) {
        setFlash(`기관기호 ${orgCodeText(u.code)}은(는) 이미 등록된 사업체입니다. 기관기호를 확인해 주세요.`)
        return
      }
    }
    if (new Set(units.map((u) => u.code)).size !== units.length) {
      setFlash('같은 기관기호를 두 사업체에 적었습니다. 사업체마다 다른 기관기호를 넣어 주세요.')
      return
    }
    if (!form.agree) {
      setFlash('개인정보 수집·이용 동의에 체크해 주세요.')
      return
    }
    const id = `m-${Date.now().toString(36)}`
    const memberNo = Math.max(0, ...(state.hq?.members ?? []).map((m) => m.memberNo || 0)) + 1
    const orgs: OrgUnit[] = units.map((u, i) => ({
      id: `${id}-o${i + 1}`,
      name: u.name.trim(),
      type: u.type,
      code: u.code,
      main: i === 0,
    }))
    const member: MemberOrg = {
      id,
      memberNo,
      name: form.corpName.trim(),
      facilityTypes: types,
      orgs,
      evalSet: evalSetOf(types),
      bizNo: form.bizNo.trim(),
      ceo: form.ceo.trim(),
      contact: form.ceo.trim(),
      phone: form.tel.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      plan: form.plan,
      status: '승인대기',
      appliedAt: today,
      trialEndsAt: form.plan === '체험' ? addDays(today, 14) : undefined,
      residents: 0,
      staffCount: 0,
      lastAccess: '—',
      evalPct: 0,
      remoteConsent: '요청 시 허용',
      memo: form.memo.trim(),
      adminId: form.adminId.trim(),
      adminPwHash: hashPw(form.adminPw),
    }
    update((d) => {
      d.hq = d.hq ?? { session: null, remote: null, members: [], requests: [], releases: [], tickets: [], audit: [], service: { groups: {}, features: {}, banner: { on: false, text: '' } } }
      d.hq.members.push(member)
      d.hq.audit.unshift({
        id: `au${Date.now()}`,
        at: new Date().toLocaleString('ko-KR'),
        actor: form.ceo.trim(),
        memberId: id,
        memberName: member.name,
        action: '가입 신청',
        detail: `홈페이지에서 가입을 신청했습니다. (${form.plan} · 사업체 ${orgs.length}개: ${orgs.map((o) => `${o.name} ${orgCodeText(o.code)}`).join(', ')})`,
      })
    })
    setDone({ id, name: member.name, units })
  }

  if (done) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-ink-50 px-4 py-8">
        <div className="w-full max-w-[520px] rounded-2xl border border-ink-200 bg-white p-6 shadow-card">
          <div className="text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600">
              <Icon.check className="h-6 w-6" />
            </span>
            <h1 className="mt-3 text-[18px] font-extrabold text-ink-900">가입 신청을 접수했습니다</h1>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-700">
              <b className="text-ink-800">{done.name}</b>의 신청이 운영사 본사에 전달되었습니다. 담당자가 사업자등록증과 장기요양기관 지정서를 확인한 뒤
              승인하면, 신청할 때 적은 대표자 휴대폰으로 안내드립니다.
            </p>
          </div>
          <div className="mt-3 rounded-xl border border-dashed border-ink-300 bg-ink-50 px-3 py-2.5">
            <div className="text-[11.5px] font-bold text-ink-600">접수번호</div>
            <div className="num text-[15px] font-extrabold tracking-wide text-ink-900">{done.id.toUpperCase()}</div>
          </div>
          <div className="mt-3 overflow-hidden rounded-xl border border-ink-200">
            <div className="border-b border-ink-100 bg-ink-50/70 px-3 py-1.5 text-[12px] font-bold text-ink-800">
              등록한 사업체(기관기호) {done.units.length}개
            </div>
            <table className="w-full text-[12.5px]">
              <tbody>
                {done.units.map((u, i) => (
                  <tr key={i} className="border-b border-ink-100 last:border-b-0">
                    <td className="px-3 py-1.5 font-semibold text-ink-800">{u.name}</td>
                    <td className="px-2 py-1.5 text-ink-700">{FACILITY_TYPES.find((t) => t.value === u.type)?.label ?? u.type}</td>
                    <td className="num px-3 py-1.5 text-right font-semibold text-ink-700">{orgCodeText(u.code)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-ink-700">
            승인 전에는 로그인 계정이 만들어지지 않습니다. 승인되면 대표 계정으로 로그인해 <b className="text-ink-700">5-1 직원 정보</b>에서 직원을
            초대하고, 사업체가 2개 이상이면 화면 위 <b className="text-ink-700">기관기호 전환</b> 버튼으로 사업체를 바꿔 가며 씁니다.
          </p>
          <button
            onClick={() => {
              window.location.hash = ''
              window.location.reload()
            }}
            className="mt-4 w-full rounded-lg bg-brand-500 px-3 py-2.5 text-[13px] font-bold text-white hover:bg-brand-600"
          >
            돌아가기
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-[100dvh] bg-ink-50 px-4 py-8">
      <div className="mx-auto w-full max-w-[680px]">
        <div className="mb-4 flex items-center justify-center gap-2.5">
          <CareOnTile size={44} />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[17px] font-extrabold tracking-tight text-ink-900">케어온</span>
              <span className="rounded-md bg-brand-50 px-1.5 py-[1px] text-[11.5px] font-extrabold tracking-wide text-brand-700">CareOn</span>
            </div>
            <div className="text-[12px] font-semibold text-hq-700">장기요양 통합 기록·평가 플랫폼 · 회원사 가입</div>
          </div>
        </div>

        <div className="rounded-2xl border border-ink-200 bg-white p-5 shadow-card">
          <h1 className="text-[18px] font-extrabold tracking-tight text-ink-900">우리 요양원도 함께 쓰기</h1>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-700">
            케어온의 기록·평가 ERP를 우리 기관에 맞춰 쓰는 신청입니다. 사업체(기관기호)를 여러 개 운영하면 사업체마다 따로 적어 주세요. 본사 확인 후
            승인하며, 승인 전에는 비용이 나가지 않습니다.
          </p>

          {/* ① 업체(법인/기관) 정보 */}
          <div className="mt-4 rounded-xl border border-ink-200">
            <div className="flex items-center gap-1.5 border-b border-ink-100 bg-ink-50/60 px-3 py-1.5">
              <span className="grid h-4 w-4 place-items-center rounded bg-brand-500 text-[10px] font-extrabold text-white">1</span>
              <span className="text-[13px] font-bold text-ink-800">업체(법인·기관) 정보</span>
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-2">
              <Field label="대표 기관명" required className="sm:col-span-2" hint="여러 사업체를 운영하면 회사(법인) 이름을 적습니다">
                <Inp value={form.corpName} onChange={(v) => patch({ corpName: v })} placeholder="예) 아름다운복지재단" />
              </Field>
              <Field label="사업자등록번호" required>
                <Inp value={form.bizNo} onChange={(v) => patch({ bizNo: v })} placeholder="000-00-00000" />
              </Field>
              <Field label="대표 전화번호" required>
                <Inp value={form.tel} onChange={(v) => patch({ tel: v })} placeholder="031-000-0000" />
              </Field>
              <Field label="주소" required className="sm:col-span-2">
                <Inp value={form.address} onChange={(v) => patch({ address: v })} placeholder="경기도 000시 000로 00" />
              </Field>
            </div>
          </div>

          {/* ② 대표자·관리자 정보 */}
          <div className="mt-3 rounded-xl border border-ink-200">
            <div className="flex items-center gap-1.5 border-b border-ink-100 bg-ink-50/60 px-3 py-1.5">
              <span className="grid h-4 w-4 place-items-center rounded bg-brand-500 text-[10px] font-extrabold text-white">2</span>
              <span className="text-[13px] font-bold text-ink-800">대표자 정보 · 관리자 로그인</span>
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-2">
              <Field label="대표자명" required>
                <Inp value={form.ceo} onChange={(v) => patch({ ceo: v })} placeholder="예) 홍길동" />
              </Field>
              <Field label="대표자 휴대폰" required hint="승인 안내를 이 번호로 드립니다">
                <Inp value={form.ceoPhone} onChange={(v) => patch({ ceoPhone: v })} placeholder="010-0000-0000" />
              </Field>
              <Field label="이메일" required>
                <Inp value={form.email} onChange={(v) => patch({ email: v })} placeholder="example@example.kr" />
              </Field>
              <Field label="관리자 로그인 아이디" required hint="승인 후 이 아이디로 로그인합니다 — 한글·영문·숫자 2자 이상">
                <Inp value={form.adminId} onChange={(v) => patch({ adminId: v })} placeholder="예) 홍길동" />
              </Field>
              <Field label="관리자 비밀번호" required hint={PW_HINT}>
                <Inp type="password" value={form.adminPw} onChange={(v) => patch({ adminPw: v })} placeholder="비밀번호" />
              </Field>
              <Field label="희망 요금제">
                <Pick
                  value={form.plan}
                  onPick={(v) => patch({ plan: v as MemberOrg['plan'] })}
                  size="sm"
                  options={PLANS.map((p) => ({ value: p.value, label: p.label, hint: p.hint }))}
                />
              </Field>
            </div>
          </div>

          {/* ③ 운영 사업체(기관기호) */}
          <div className="mt-3 rounded-xl border border-brand-200">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-brand-200 bg-brand-50/60 px-3 py-1.5">
              <span className="grid h-4 w-4 place-items-center rounded bg-brand-500 text-[10px] font-extrabold text-white">3</span>
              <span className="text-[13px] font-bold text-brand-900">운영 사업체(기관기호)</span>
              <span className="text-[11.5px] text-brand-800/80">사업체마다 기관명 · 기관유형 · 장기요양기관기호를 각각 적습니다</span>
            </div>
            <div className="p-3">
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[12.5px] font-bold text-ink-800">몇 개의 사업(센터)을 운영하십니까?</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setUnitCount(n)}
                    className={cn(
                      'min-w-[34px] rounded-lg border px-2 py-[3px] text-[12.5px] font-bold transition',
                      units.length === n ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                    )}
                  >
                    {n}개
                  </button>
                ))}
                <button
                  type="button"
                  onClick={addUnit}
                  className="ml-auto flex items-center gap-1 rounded-lg border border-dashed border-brand-400 px-2 py-[3px] text-[12.5px] font-bold text-brand-700 hover:bg-brand-50"
                >
                  <Icon.plus className="h-3 w-3" /> 사업체 추가
                </button>
              </div>

              <div className="space-y-2">
                {units.map((u, i) => {
                  const codeOk = u.code.length === 11
                  return (
                    <div key={i} className="rounded-xl border border-ink-200 bg-white p-2.5">
                      <div className="mb-1.5 flex items-center gap-1.5">
                        <span className="num rounded bg-ink-100 px-1.5 py-[1px] text-[11px] font-extrabold text-ink-800">{i + 1}번째 사업체</span>
                        {i === 0 ? <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[10.5px] font-bold text-brand-700">대표 사업체</span> : null}
                        {units.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => removeUnit(i)}
                            className="ml-auto rounded px-1.5 py-[1px] text-[11.5px] font-bold text-ink-600 hover:bg-danger-50 hover:text-danger-600"
                          >
                            삭제
                          </button>
                        ) : null}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Field label="기관명" required>
                          <Inp value={u.name} onChange={(v) => patchUnit(i, { name: v })} placeholder={i === 0 ? '예) 아름다운요양원' : '예) 아름다운주간보호'} />
                        </Field>
                        <Field label="장기요양기관기호" required hint={codeOk ? '11자리 확인' : `11자리 중 ${u.code.length}자리 입력`}>
                          <input
                            value={u.code}
                            onChange={(e) => patchUnit(i, { code: digits(e.target.value) })}
                            inputMode="numeric"
                            placeholder="00000000000"
                            aria-label={`${i + 1}번째 사업체 장기요양기관기호`}
                            className={cn('field num', codeOk ? 'border-brand-400' : u.code.length ? 'border-warn-400' : '')}
                          />
                        </Field>
                      </div>
                      <Field label="기관 유형" required className="mt-2" hint="유형에 따라 적용되는 평가지표 세트가 달라집니다">
                        <div className="space-y-1.5">
                          {(['시설급여', '재가급여'] as const).map((g) => (
                            <div key={g} className="flex flex-wrap items-center gap-1.5">
                              <span className="w-[46px] shrink-0 text-[11px] font-bold text-ink-600">{g}</span>
                              {FACILITY_TYPES.filter((t) => t.group === g).map((t) => {
                                const on = u.type === t.value
                                return (
                                  <button
                                    key={t.value}
                                    type="button"
                                    onClick={() => patchUnit(i, { type: t.value })}
                                    className={cn(
                                      'rounded-lg border px-2 py-[4px] text-[12px] font-semibold transition',
                                      on ? 'border-brand-500 bg-brand-50 text-brand-800 ring-1 ring-brand-200' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                                    )}
                                  >
                                    {t.label}
                                  </button>
                                )
                              })}
                            </div>
                          ))}
                        </div>
                      </Field>
                      <div className="mt-1.5 rounded-lg bg-ink-50 px-2 py-1 text-[11.5px] text-ink-700">
                        적용 평가 세트 <b className="text-ink-700">{evalSetOf([u.type])}</b> · 기관기호{' '}
                        <span className="num">{u.code ? orgCodeText(u.code) : '미입력'}</span>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-brand-100 bg-brand-50/40 px-2.5 py-1.5 text-[12px] text-ink-800">
                <span className="font-bold text-brand-800">신청 요약</span>
                <span>사업체 {units.length}개</span>
                <span className="text-ink-500">|</span>
                <span>{facilityText(types)}</span>
                <span className="text-ink-500">|</span>
                <span>{evalSetOf(types)}</span>
              </div>
            </div>
          </div>

          <Field label="지금 가장 어려운 점" className="mt-3" hint="평가 준비·서식·직원 관리 등">
            <Area value={form.memo} onChange={(v) => patch({ memo: v })} rows={3} placeholder="예) 40지표 중 어떤 서류가 빠졌는지 매번 헷갈립니다." />
          </Field>

          <div className="mt-3 rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2.5">
            <label className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-800">
              <input
                type="checkbox"
                checked={form.agree}
                onChange={(e) => patch({ agree: e.target.checked })}
                className="mt-[2px] h-4 w-4 rounded border-ink-300 text-brand-500 focus:ring-brand-300"
              />
              <span>
                가입 심사와 승인 안내를 위해 기관 정보·대표자 연락처·기관기호를 수집·이용하는 데 동의합니다. 승인 전에는 수급자 개인정보를 받지
                않으며, 시제품이므로 실제 개인정보는 입력하지 마세요.
              </span>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Btn variant="primary" onClick={submit} className="min-w-[150px]">
              <Icon.check className="h-4 w-4" /> 가입 신청
            </Btn>
            <button
              onClick={() => {
                window.location.hash = ''
                window.location.reload()
              }}
              className="text-[13px] font-semibold text-ink-600 hover:text-ink-700"
            >
              돌아가기
            </button>
            <span className="ml-auto text-[11.5px] text-ink-600">본사 확인 후 1~2일 안에 연락드립니다</span>
          </div>
        </div>

        <p className="mt-3 text-center text-[11.5px] text-ink-600">
          이미 가입한 기관은 대표 계정으로 로그인해 5-1 직원 정보에서 직원을 초대할 수 있습니다.
          {state.hq?.members?.length ? ` 현재 플랫폼 회원사 ${state.hq.members.length}곳.` : ''}
        </p>
      </div>
    </div>
  )
}
