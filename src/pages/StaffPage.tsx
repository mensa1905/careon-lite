import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel } from '../components/ui'
import { ALL_PERMS, PERM_TREE, ROLE_PRESETS } from '../data/catalog'
import { DocToolbar } from '../components/DocMode'
import { FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { SigImage, SignModal, signDocLink } from '../components/Signature'
import { SignCancelButton } from '../components/SignCancel'
import { canCancelStaffSign, removeStaffSign } from '../lib/signCancel'
import { DOCS, ROLES, access, canEditAnyPerms, canManagePerms, isCeoLogin, permForRoles, roleLabel, rolesSuffixOf, rolesText, rolesTextOf, staffLabel } from '../lib/permissions'
import type { Staff, ShiftSymbol, WorkTime } from '../lib/types'
import { cn } from '../lib/cn'
import { WORK_SYMBOLS, WORK_SYMBOL_LABEL, WORK_TYPES, defaultWorkTimes, fmtWorkTime, hoursOfWorkTime, newWorkTime, symbolForType, workTimesOf } from '../lib/worktime'
import { InvitePanel, StaffAccountPanel } from '../components/Accounts'
import { DEFAULT_PASSWORD, cleanLoginId, hashPw, loginIdProblem, loginIdTaken, nameKey, nextStaffId } from '../lib/accounts'
import { putAttach } from '../lib/fileStore'
import { fmtKo, todayISO } from '../lib/date'
import type { EvalFile } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/** 근무형태 — 기관에서 쓰는 이름을 그대로 고를 수 있게 둔다(퐁당당은 3일 순환 근무) */
export { WORK_TYPES }

/**
 * 5-1 직원 정보관리
 *  · 직책은 복수(겸직) — 체크하는 즉시 저장본에 반영되어 상단 배지·메뉴 권한이 함께 바뀐다.
 *  · 권한은 가진 직책의 합집합(OR)으로 계산한다.
 */
export function StaffPage() {
  const { state, update, setFlash, beginEdit, go } = useStore()
  const [sid, setSid] = useState(state.staff[0]?.id ?? '직1')
  const source = state.staff.find((s) => s.id === sid) ?? state.staff[0]
  const [draft, setDraft] = useState<Staff>(source)
  const [permOpen, setPermOpen] = useState(false)
  const [permDraft, setPermDraft] = useState<string[]>(source.permissions)
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(sid, editing, gate.cancel)
  const [sigOpen, setSigOpen] = useState(false)
  const [sigData, setSigData] = useState('')
  /* 5-1 안에서 명부·초대·계정 잠금을 탭으로 오간다(대표님 어드민 메뉴를 없앤 자리) */
  const [tab, setTab] = useState<'list' | 'invite' | 'lock'>('list')
  const pending = (state.joinReqs ?? []).filter((r) => r.status === '대기')
  const decided = (state.joinReqs ?? []).filter((r) => r.status !== '대기').slice(-6).reverse()
  const lockedCount = state.staff.filter((x) => x.locked).length
  /* 초대·가입 승인·계정 잠금은 대표(원장) 또는 그 권한을 받은 시설장만 */
  const canManage = canManagePerms(state) || canEditAnyPerms(state)

  /* ── 2026-12-05 신규 입사 등록 · 퇴사 처리 ───────────────────────── */
  const [hireOpen, setHireOpen] = useState(false)
  const [hire, setHire] = useState({
    name: '',
    roles: ['요양보호사'] as string[],
    hireDate: todayISO(),
    workType: '주간',
    wtStart: '09:00',
    wtEnd: '18:00',
    wtOvernight: false,
    wtBreak: 1,
    wtSymbol: '○' as ShiftSymbol,
    phone: '',
    loginId: '',
    checkupDate: '',
    checkupResult: '정상',
    tb: '음성',
    painParts: [] as string[],
    etc: '',
  })
  const [hireFiles, setHireFiles] = useState<EvalFile[]>([])
  const [hireBusy, setHireBusy] = useState(false)
  const hireFile = useRef<HTMLInputElement | null>(null)
  const [exitOpen, setExitOpen] = useState(false)
  const [exitTarget, setExitTarget] = useState(sid)
  const [exitDate, setExitDate] = useState(todayISO())
  const [exitLock, setExitLock] = useState(true)
  const [exitMemo, setExitMemo] = useState('')
  const hireNextId = nextStaffId(state)

  const openHire = () => {
    setHire({
      name: '',
      roles: ['요양보호사'],
      hireDate: todayISO(),
      workType: '주간',
      wtStart: '09:00',
      wtEnd: '18:00',
      wtOvernight: false,
      wtBreak: 1,
      wtSymbol: '○' as ShiftSymbol,
      phone: '',
      loginId: '',
      checkupDate: '',
      checkupResult: '정상',
      tb: '음성',
      painParts: [],
      etc: '',
    })
    setHireFiles([])
    setHireOpen(true)
  }

  const pickHireFile = async (list: FileList | null) => {
    if (!list?.length) return
    setHireBusy(true)
    const out: EvalFile[] = []
    for (const f of Array.from(list).slice(0, 10)) {
      if (f.size > 20 * 1024 * 1024) continue
      let ref: string | undefined
      try {
        const dataUrl = await new Promise<string>((res, rej) => {
          const fr = new FileReader()
          fr.onload = () => res(String(fr.result))
          fr.onerror = () => rej(fr.error)
          fr.readAsDataURL(f)
        })
        const saved = await putAttach({ name: f.name, type: f.type || 'application/octet-stream', size: f.size, dataUrl, at: todayISO() })
        ref = saved.dataUrl?.startsWith('idb:') ? saved.dataUrl : undefined
      } catch {
        /* 이름만 남긴다 */
      }
      out.push({ name: f.name, date: todayISO(), size: f.size, type: f.type, ref })
    }
    setHireBusy(false)
    setHireFiles((p) => [...out, ...p])
  }

  const saveHire = () => {
    if (!hire.name.trim()) {
      setFlash('신규 직원의 성함을 적어 주세요.')
      return
    }
    if (!hire.hireDate) {
      setFlash('입사일을 적어 주세요.')
      return
    }
    /* 아이디 — 본인이 정한다(비워 두면 성함 그대로). 한글·영문·숫자 2자 이상이면 된다 */
    const wantedId = cleanLoginId(hire.loginId.trim() || hire.name)
    const idBad = loginIdProblem(wantedId)
    if (idBad) {
      setFlash(idBad)
      return
    }
    if (loginIdTaken(state, wantedId)) {
      setFlash('이미 쓰고 있는 아이디입니다. 다른 아이디를 지어 보세요. (예: 김미숙2)')
      return
    }
    let newId = ''
    update((d) => {
      newId = nextStaffId(d)
      const loginId = wantedId
      const preset = ROLE_PRESETS.find((p) => p.role === hire.roles[0])?.perms ?? ['수급자 정보', '제공기록']
      const st: Staff = {
        id: newId,
        name: hire.name.trim(),
        roles: hire.roles.length ? [...hire.roles] : ['요양보호사'],
        workType: hire.workType,
        /* 5-1에서 정한 근무시간 — 5-2 근무일정표가 이 목록을 그대로 불러온다 */
        workTimes: [
          newWorkTime({
            type: hire.workType,
            start: hire.wtStart || '09:00',
            end: hire.wtEnd || '18:00',
            overnight: hire.wtOvernight,
            breakHours: Number(hire.wtBreak) || 0,
            symbol: hire.wtSymbol,
          }),
        ],
        birth: '1990-01-01',
        hireDate: hire.hireDate,
        phone: hire.phone,
        loginId,
        pwHash: hashPw(DEFAULT_PASSWORD),
        locked: false,
        contract: '미작성',
        insurance: '미가입',
        permissions: preset,
        signDone: false,
        memo: `신규 입사 등록 ${fmtKo(todayISO())} · 초기 비밀번호 ${DEFAULT_PASSWORD}`,
      }
      d.staff.push(st)
      /* 신규 입사자 건강검진 결과통보서 — 본인 자가 문진(5-5)과 같은 자리에 보관 */
      if (hireFiles.length) {
        d.evalAttach = d.evalAttach ?? {}
        d.evalAttach[`5-self:${newId}`] = [...hireFiles]
      }
      /* 근골격계 증상조사·건강검진을 함께 남기면 5번 직원건강관리에 바로 반영된다 */
      if (hire.checkupDate || hire.painParts.length || hireFiles.length) {
        d.records = d.records ?? {}
        const list = d.records['m-8-8'] ?? []
        list.unshift({
          id: `hc${Date.now()}`,
          values: {
            year: hire.hireDate.slice(0, 4),
            staff: newId,
            checkup: '실시',
            date: hire.checkupDate || hire.hireDate,
            agency: '',
            result: hire.checkupResult,
            tb: hire.tb,
            musculo: hire.painParts.length ? '유소견' : '이상 없음',
            musculoParts: hire.painParts.join(', '),
            musculoEtc: hire.etc,
            files: hireFiles.map((f) => f.name).join(', '),
            action: hire.painParts.length ? '입사 시 업무 조정·보건관리 상담' : '',
            memo: `입사 등록 시 건강검진·근골격계 문진(${fmtKo(todayISO())})`,
          },
        })
        d.records['m-8-8'] = list
      }
      /* 입사 등록 자체를 인사 기록으로 남긴다 */
      d.records['m-9-5'] = [
        {
          id: `hire${Date.now()}`,
          values: {
            date: hire.hireDate,
            kind: '입사',
            title: `${hire.name.trim()} 입사 등록`,
            staff: newId,
            body: `${rolesText(hire.roles)} · ${hire.workType} · 건강검진 결과통보서 ${hireFiles.length}건 첨부`,
          },
        },
        ...(d.records['m-9-5'] ?? []),
      ]
    })
    setHireOpen(false)
    setSid(newId)
    setTab('list')
    setFlash(`${hire.name.trim()} 님을 ${newId}로 입사 등록했습니다 — 아이디${hire.loginId.trim() ? '' : `는 성함 그대로(${wantedId})`}, 초기 비밀번호 ${DEFAULT_PASSWORD}, 5-1에서 서명을 등록해 주세요.`)
  }

  const openExit = (id?: string) => {
    setExitTarget(id ?? sid)
    setExitDate(todayISO())
    setExitLock(true)
    setExitMemo('')
    setExitOpen(true)
  }

  const saveExit = () => {
    const target = state.staff.find((x) => x.id === exitTarget)
    if (!target) return
    update((d) => {
      const it = d.staff.find((x) => x.id === exitTarget)
      if (!it) return
      if (exitLock) {
        it.locked = true
        it.lockedAt = `${exitDate} 퇴사`
      }
      it.memo = [it.memo, `퇴사 처리 ${exitDate}${exitMemo ? ` · ${exitMemo}` : ''}${exitLock ? ' · 계정 잠금' : ''}`].filter(Boolean).join(' / ')
      d.records['m-9-5'] = [
        {
          id: `exit${Date.now()}`,
          values: {
            date: exitDate,
            kind: '퇴사',
            title: `${it.name} 퇴사 처리`,
            staff: it.id,
            body: `${rolesTextOf(it)} · ${exitLock ? '계정 잠금' : '계정 유지'}${exitMemo ? ` · ${exitMemo}` : ''}`,
          },
        },
        ...(d.records['m-9-5'] ?? []),
      ]
    })
    setExitOpen(false)
    setFlash(`${target.name} 님을 퇴사 처리했습니다${exitLock ? ' — 계정을 잠가 로그인·전환에서 차단됩니다' : ''}. (${exitDate})`)
  }

  /** 등록 전자서명 취소 — 본인 또는 대표·시설장. 이미 찍힌 결재란 서명은 그대로 둔다. */
  const cancelSignature = async () => {
    const me = state.staff.find((x) => x.id === state.session?.userId)
    if (!canCancelStaffSign(me, sid)) {
      setFlash('등록 서명은 본인 또는 대표(원장)·시설장만 취소할 수 있습니다.')
      return
    }
    const who = state.staff.find((x) => x.id === sid)
    if (
      !await askConfirm(
        `${who?.name ?? ''} 님의 등록 전자서명을 취소할까요?\n이 서명으로 이미 찍힌 결재란·기록지 서명은 그대로 남고, 이후 [서명하기]는 휴대폰 서명을 다시 받습니다.`,
      )
    )
      return
    update((d) => removeStaffSign(d, sid))
    window.setTimeout(() => beginEdit(), 0)
    setFlash(`${who?.name ?? ''} 님의 등록 전자서명을 취소했습니다.`)
  }

  const saveSignature = (dataUrl: string, meta: { signedAt: string; device: string }) => {    if (!dataUrl) return
    update((d) => {
      d.signatures[`staff:${sid}`] = {
        key: `staff:${sid}`,
        kind: 'staff',
        signerId: sid,
        signerName: draft.name,
        dataUrl,
        signedAt: meta.signedAt,
        device: meta.device,
      }
      const it = d.staff.find((x) => x.id === sid)
      if (it) it.signDone = true
    })
    /* 서명은 수정 모드의 취소 대상이 아니다 — 취소 기준점을 지금 상태로 다시 잡는다 */
    window.setTimeout(() => beginEdit(), 0)
    setSigOpen(false)
    setSigData('')
    setFlash(`${draft.name} 전자서명을 휴대폰에서 등록했습니다. (${meta.device})`)
  }

  useEffect(() => {
    const s = state.staff.find((x) => x.id === sid)
    if (s) {
      setDraft(s)
      setPermDraft(s.permissions)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid])

  /* 직책 체크는 누르는 즉시 저장본에 반영한다 — 상단 배지·5-4 권한·메뉴가 바로 바뀐다 */
  const toggleRole = (r: string) => {
    if (!editing) return
    const cur = draft.roles ?? []
    const next = cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]
    if (!next.length) {
      setFlash('직책은 최소 한 개가 필요합니다.')
      return
    }
    setDraft({ ...draft, roles: next })
    update((d) => {
      const it = d.staff.find((x) => x.id === sid)
      if (it) it.roles = next
    })
    setFlash(`${draft.name} 직책을 ${rolesText(next)}(으)로 바꿨습니다. 권한도 함께 바뀝니다.`)
  }

  const save = () => {
    /* 아이디 — 본인이 정하고 한글·영문·숫자 2자 이상이면 된다 */
    const idBad = loginIdProblem(draft.loginId)
    if (idBad) {
      setFlash(idBad)
      return
    }
    if (loginIdTaken(state, draft.loginId, undefined, draft.id)) {
      setFlash('이미 다른 직원이 쓰고 있는 아이디입니다. 다른 아이디를 지어 보세요. (예: 김미숙2)')
      return
    }
    update((d) => {
      const i = d.staff.findIndex((s) => s.id === sid)
      if (i >= 0) d.staff[i] = { ...draft, loginId: cleanLoginId(draft.loginId) }
    })
    gate.save()
    setFlash('직원 정보를 저장했습니다.')
  }

  const cancel = () => {
    gate.cancel()
    setDraft(source)
    setPermDraft(source.permissions)
  }

  /* ── 근무형태·근무시간(5-1 → 5-2 연동) ─────────────────────────────
   *  · 저장된 목록이 없으면 근무형태로 기본값을 계산해 보여 준다(저장본은 건드리지 않는다).
   *  · 한 번이라도 고치면 그때부터 이 직원의 근무시간 목록으로 저장된다. */
  const times = workTimesOf(draft)
  const explicitTimes = !!draft.workTimes?.length
  const setTimes = (next: WorkTime[]) => setDraft({ ...draft, workTimes: next })
  const patchTime = (id: string, p: Partial<WorkTime>) => setTimes(times.map((w) => (w.id === id ? { ...w, ...p } : w)))
  const addTime = () => {
    const type = draft.workType || '주간'
    const base = defaultWorkTimes(type, draft)[0]
    setTimes([...times, newWorkTime({ type, symbol: symbolForType(type), start: base.start, end: base.end, overnight: base.overnight, breakHours: base.breakHours })])
  }
  const removeTime = (id: string) => {
    if (times.length <= 1) {
      setFlash('근무시간은 최소 한 개가 필요합니다 — 고칠 때는 [근무시간 추가]로 새 시간을 먼저 만든 뒤 지워 주세요.')
      return
    }
    setTimes(times.filter((w) => w.id !== id))
  }

  const missingPerm = draft.permissions.length === 0

  /* 이 직책들을 합친 실제 권한 — 겸직이면 두 직책의 권한이 더해진다 */
  const union = (() => {
    let view = 0
    let write = 0
    let edit = 0
    let del = 0
    let sign = 0
    for (const d of DOCS) {
      const p = permForRoles(state.permMatrix, d.key, draft.roles ?? [])
      if (p.view) view++
      if (p.write) write++
      if (p.editOwn || p.editAny) edit++
      if (p.del) del++
      if (p.sign) sign++
    }
    return { view, write, edit, del, sign }
  })()

  return (
    <>
      <PageHead
        no="5-1"
        title="직원 정보관리"
        desc="직원의 인적사항과 직책(겸직 포함)·근무형태·전자서명을 관리합니다. 직책을 여러 개 체크하면 그 직책들의 권한을 합쳐서 적용합니다."
        actions={
          <>
            <Badge tone="gray">재직 {state.staff.filter((x) => !x.locked).length}명</Badge>
            {pending.length ? <Badge tone="warn">가입 승인 대기 {pending.length}</Badge> : null}
            {lockedCount ? <Badge tone="danger">잠금 {lockedCount}</Badge> : null}
            {canManage ? (
              <button
                type="button"
                onClick={openHire}
                data-hire-open
                title="이름·직책·입사일·근무형태 + 건강검진 결과통보서·근골격계 증상조사를 함께 등록"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-[13px] font-extrabold text-white shadow-sm transition hover:bg-brand-700"
              >
                <Icon.plus className="h-4 w-4" /> 신규 직원 입사 등록
              </button>
            ) : null}
            {canManage ? (
              <button
                type="button"
                onClick={() => openExit()}
                data-exit-open
                title="퇴사일을 적고 계정을 잠급니다"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-danger-300 bg-white px-3 text-[13.5px] font-bold text-danger-700 transition hover:bg-danger-50"
              >
                퇴사 처리
              </button>
            ) : null}
            {canManage ? (
              <Btn size="sm" onClick={() => setTab('invite')} title="초대 코드 발급 · 가입 신청 승인">
                <Icon.plus className="h-3.5 w-3.5" /> 직원 초대
              </Btn>
            ) : null}
            <Btn size="sm" onClick={() => go('perms')} title="5-4 직책별 권한 설정">
              <Icon.grid className="h-3.5 w-3.5" /> 권한 설정
            </Btn>
          </>
        }
      />

      {isCeoLogin(state) ? (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/50 px-3 py-1.5 text-[12.5px] text-ink-800">
          <span className="rounded bg-brand-600 px-1.5 py-[1px] text-[11px] font-extrabold text-white">대표(원장) 모드</span>
          직원 초대·가입 승인·퇴사자 잠금과 <b className="text-ink-800">5-4 권한 매트릭스</b>가 이 계정에 모두 열려 있습니다 — 별도
          ‘대표님 어드민’ 메뉴 없이 이 화면과 5-4에서 그대로 처리합니다.
        </div>
      ) : null}

      {/* 5-1 상단 탭 — 명부 / 초대·가입 승인 / 계정 잠금 */}
      <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
        {(
          [
            ['list', '직원 명부 · 인적사항', 0],
            ['invite', '직원 초대 · 가입 승인', pending.length],
            ['lock', '계정 잠금(퇴사 처리)', lockedCount],
          ] as ['list' | 'invite' | 'lock', string, number][]
        ).map(([k, label, n]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            disabled={k !== 'list' && !canManage}
            title={k !== 'list' && !canManage ? '대표(원장) 또는 권한을 받은 시설장만 쓸 수 있습니다' : undefined}
            className={cn('tab flex items-center gap-1.5', tab === k && 'tab-active', k !== 'list' && !canManage && 'opacity-50')}
          >
            {label}
            {n ? <span className="num rounded bg-warn-300 px-1.5 py-[1px] text-[11.5px] font-extrabold text-manual-900">{n}</span> : null}
          </button>
        ))}
        <button
          onClick={() => go('perms')}
          className="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-bold text-ink-800 hover:bg-white hover:text-brand-700"
          title="5-4 직책별 권한 설정 — 문서×직책 권한 매트릭스"
        >
          <Icon.grid className="h-3.5 w-3.5" /> 5-4 권한 설정
        </button>
      </div>

      {tab !== 'list' && !canManage ? (
        <Banner tone="warn">
          직원 초대·가입 승인·계정 잠금은 <b>대표(원장)</b> 또는 그 권한을 받은 시설장만 할 수 있습니다. 지금 로그인은{' '}
          {rolesTextOf(state.staff.find((x) => x.id === state.session?.userId))}입니다. 권한은 대표가 5-4 권한 설정에서 줍니다.
        </Banner>
      ) : tab === 'invite' ? (
        <InvitePanel pending={pending} decided={decided} />
      ) : tab === 'lock' ? (
        <StaffAccountPanel />
      ) : (
      <>
      <DocToolbar
        editing={editing}
        hasData
        onEdit={() => gate.begin()}
        onSave={save}
        onCancel={cancel}
        editable={access(state, 'staff').canWrite}
        lockReason={`직원 정보는 대표·시설장만 작성할 수 있습니다 (현재 ${access(state, 'staff').roleText}).`}
        meta={<span>{staffLabel(draft)}</span>}
        extra={
          editing ? (
            <Btn size="sm" onClick={() => setPermOpen(true)}>
              <Icon.user className="h-3.5 w-3.5" /> 권한 설정
            </Btn>
          ) : null
        }
      />

      <div className="grid gap-3 xl:grid-cols-[268px_minmax(0,1fr)]">
        <Card>
          <CardHead title="직원 목록" sub={`${state.staff.length}명`} icon={<Icon.user />} />
          <div className="p-2">
            {state.staff.map((s, i) => (
              <button
                key={s.id}
                onClick={() => setSid(s.id)}
                className={cn(
                  'mb-1 flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition',
                  s.id === sid
                    ? 'border-brand-400 border-l-[4px] border-l-brand-500 bg-brand-50 shadow-[inset_0_0_0_1px_rgba(5,148,112,0.25)]'
                    : 'border-transparent hover:border-ink-200 hover:bg-ink-50',
                )}
              >
                <span className={cn('grid h-8 w-8 place-items-center rounded-full text-[13px] font-bold', s.id === sid ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-800')}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className={cn('text-[13px] font-bold', s.id === sid ? 'text-brand-900' : 'text-ink-900')}>{s.name}</span>
                    <span className="text-[12px] text-ink-600">{rolesSuffixOf(s)}</span>
                    {s.id === sid ? <span className="rounded bg-brand-500 px-1 py-0 text-[10.5px] font-bold text-white">선택</span> : null}
                  </span>
                  <span className="text-[12px] text-ink-600">
                    {s.workType} · 입사 {s.hireDate}
                  </span>
                </span>
                {s.locked ? <Badge tone="danger" className="px-1.5 py-0 text-[10.5px]">잠금</Badge> : null}
                {!s.signDone ? <Badge tone="warn" className="px-1.5 py-0 text-[10.5px]">서명 전</Badge> : null}
              </button>
            ))}
          </div>
        </Card>

        <div className="space-y-3">
          {missingPerm ? (
            <Banner tone="warn">프로그램 권한이 비어 있습니다. 권한을 지정해야 저장할 수 있습니다.</Banner>
          ) : null}

          <Card>
            <CardHead
              title="인적사항"
              sub={staffLabel(draft)}
              icon={<Icon.user />}
              right={
                <>
                  <Badge tone="brand">{draft.contract}</Badge>
                  {canManage && !draft.locked ? (
                    <Btn size="xs" variant="danger" onClick={() => openExit(draft.id)} title="이 직원의 퇴사일을 적고 계정을 잠급니다">
                      퇴사 처리
                    </Btn>
                  ) : null}
                  {draft.locked ? <Badge tone="danger">퇴사·잠금</Badge> : null}
                </>
              }
            />
            <FormGate editing={editing} className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="성명" required>
                <Inp value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} ariaLabel="성명" />
              </Field>
              <Field label="근무형태" required hint="대표 근무형태 — 아래 근무형태·근무시간 목록의 기준입니다">
                <Pick
                  value={draft.workType}
                  ariaLabel="근무형태"
                  size="sm"
                  onPick={(v) => setDraft({ ...draft, workType: v })}
                  options={Array.from(new Set([draft.workType || '주간', ...WORK_TYPES])).map((w) => ({ value: w, label: w }))}
                />
              </Field>
              <Field
                label="근무시간 기준"
                hint="아래 근무형태·근무시간에서 종사자별로 고칩니다 — 5-2 근무일정표에 그대로 쓰입니다"
                className="sm:col-span-2"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {times.map((w) => {
                    const h = hoursOfWorkTime(w)
                    return (
                      <span
                        key={w.id}
                        className="num inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-ink-50 px-2 py-1 text-[13px] font-semibold text-ink-800"
                      >
                        <b className="text-brand-700">{w.symbol}</b> {w.type} {fmtWorkTime(w)} · 인정 {h.total}h
                      </span>
                    )
                  })}
                </div>
              </Field>
              <Field label="생년월일">
                {editing ? <Inp type="date" value={draft.birth} onChange={(v) => setDraft({ ...draft, birth: v })} /> : <span className="num text-[13px] font-semibold text-ink-800">{draft.birth}</span>}
              </Field>
              <Field label="입사일" required>
                {editing ? <Inp type="date" value={draft.hireDate} onChange={(v) => setDraft({ ...draft, hireDate: v })} /> : <span className="num text-[13px] font-semibold text-ink-800">{draft.hireDate}</span>}
              </Field>
              <Field label="휴대폰 (로그인 번호)" hint="이 번호로 로그인하면 직책 권한이 바로 적용됩니다">
                <Inp value={draft.phone} onChange={(v) => setDraft({ ...draft, phone: v })} placeholder="010-0000-0001" />
              </Field>
              <Field label="아이디" hint="본인이 정하는 아이디 — 한글·영문·숫자 2자 이상">
                <div className="flex gap-1.5">
                  <Inp value={draft.loginId} onChange={(v) => setDraft({ ...draft, loginId: v })} placeholder="예) 김미숙" className="text-[14px]" ariaLabel="아이디" />
                  <Btn
                    size="xs"
                    className="shrink-0 whitespace-nowrap"
                    disabled={!editing || !draft.name.trim()}
                    onClick={() => setDraft({ ...draft, loginId: draft.name })}
                    title="아이디를 성함과 같게 바꿉니다"
                  >
                    성함과 같게
                  </Btn>
                </div>
                <div className="mt-1 text-[12px] leading-relaxed">
                  {nameKey(draft.loginId) === nameKey(draft.name) && draft.name.trim() ? (
                    <span className="font-bold text-brand-700">성명 {draft.name} = 아이디 {draft.loginId} — 같습니다 ✓</span>
                  ) : (
                    <span className="text-ink-700">
                      성명 <b className="text-ink-700">{draft.name || '—'}</b> · 아이디 <b className="text-ink-700">{draft.loginId || '—'}</b> — 로그인은
                      <b className="text-ink-700"> 이 아이디</b>로 합니다(성함으로는 들어오지 않습니다).
                    </span>
                  )}
                </div>
              </Field>
              <Field label="근로계약">
                <Pick
                  value={draft.contract}
                  ariaLabel="근로계약"
                  size="sm"
                  onPick={(v) => setDraft({ ...draft, contract: v as Staff['contract'] })}
                  options={[{ value: '근로계약 완료', label: '완료' }, { value: '미작성', label: '미작성', tone: 'off' }]}
                />
              </Field>
              <Field label="4대보험">
                <Pick
                  value={draft.insurance}
                  ariaLabel="4대보험"
                  size="sm"
                  onPick={(v) => setDraft({ ...draft, insurance: v as Staff['insurance'] })}
                  options={[{ value: '4대보험 가입', label: '가입' }, { value: '미가입', label: '미가입', tone: 'off' }]}
                />
              </Field>

              <div className="sm:col-span-2 lg:col-span-4">
                <Field label={`직책 (복수 선택 · ${(draft.roles ?? []).length}개)`} hint="겸직이면 두 개 이상 체크하세요. 체크한 직책의 권한을 합쳐 적용합니다.">
                  <div className="flex flex-wrap gap-1.5">
                    {ROLES.map((r) => {
                      const on = (draft.roles ?? []).includes(r)
                      return (
                        <button
                          key={r}
                          type="button"
                          disabled={!editing}
                          onClick={() => toggleRole(r)}
                          aria-pressed={on}
                          data-role-chip={r}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[13.5px] font-bold transition',
                            on ? 'border-brand-400 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-600',
                            editing ? 'hover:border-brand-300' : 'cursor-default',
                          )}
                        >
                          <span className={cn('grid h-4 w-4 place-items-center rounded border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white')}>
                            {on ? '✓' : ''}
                          </span>
                          {roleLabel(r)}
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-2 rounded-lg bg-ink-50 px-2.5 py-1.5 text-[12.5px] text-ink-800">
                    합쳐진 직책 <b className="text-ink-900">{rolesText(draft.roles ?? [])}</b> — 권한은 이 직책들의 합집합(OR)입니다.
                    <span className="ml-1 text-ink-600">열람 {union.view} · 작성 {union.write} · 수정 {union.edit} · 삭제 {union.del} · 서명 {union.sign}개 문서</span>
                  </div>
                </Field>
              </div>

              <Field label="메모" className="sm:col-span-2 lg:col-span-4">
                <Inp value={draft.memo} onChange={(v) => setDraft({ ...draft, memo: v })} placeholder="담당 구역·업무" />
              </Field>
            </FormGate>
          </Card>

          {/* ── 근무형태·근무시간 — 종사자별 복수 등록, 5-2 근무일정표가 그대로 불러온다 ── */}
          <Card>
            <CardHead
              title="근무형태 · 근무시간"
              sub={`${times.length}개${explicitTimes ? '' : ' (근무형태 기본값)'} · 한 사람이 여러 개를 가질 수 있습니다 — 5-2 근무일정표가 이 목록을 그대로 불러옵니다${editing ? '' : ' · [수정]을 누르면 고칩니다'}`}
              icon={<Icon.clock />}
              right={
                editing ? (
                  <span data-add-worktime>
                    <Btn size="sm" variant="primary" onClick={addTime} title="이 직원의 근무형태·근무시간을 하나 더 만듭니다">
                      <Icon.plus className="h-3.5 w-3.5" /> 근무시간 추가
                    </Btn>
                  </span>
                ) : null
              }
            />
            <div className="space-y-2 p-4" data-worktimes>
              {times.map((w) => {
                const h = hoursOfWorkTime(w)
                const bad = h.total <= 0
                return (
                  <div
                    key={w.id}
                    data-worktime-row
                    className={cn('rounded-xl border p-2.5', editing ? 'border-ink-200 bg-white' : 'border-ink-100 bg-ink-50/60', bad && 'border-danger-300 bg-danger-50/40')}
                  >
                    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                      {/* 근무형태 · 근무표 기호 */}
                      {editing ? (
                        <>
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">근무형태</span>
                            <Sel
                              value={w.type}
                              onChange={(v) => {
                                const b = defaultWorkTimes(v, draft)[0]
                                patchTime(w.id, { type: v, symbol: symbolForType(v), start: b.start, end: b.end, overnight: b.overnight, breakHours: b.breakHours })
                              }}
                              options={Array.from(new Set([w.type, ...WORK_TYPES])).map((t) => ({ value: t, label: t }))}
                              className="min-w-[104px]"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">근무표 기호</span>
                            <Sel
                              value={w.symbol}
                              onChange={(v) => patchTime(w.id, { symbol: v as ShiftSymbol })}
                              options={WORK_SYMBOLS.map((s) => ({ value: s, label: `${s} ${WORK_SYMBOL_LABEL[s]}` }))}
                              className="min-w-[104px]"
                            />
                          </label>
                        </>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="grid h-9 w-9 place-items-center rounded-lg border-2 border-brand-300 bg-brand-50 text-[16px] font-bold text-brand-700">{w.symbol}</span>
                          <div>
                            <div className="text-[15px] font-extrabold text-ink-900">{w.type}</div>
                            <div className="text-[11.5px] text-ink-600">근무표 {w.symbol} {WORK_SYMBOL_LABEL[w.symbol]}</div>
                          </div>
                        </div>
                      )}

                      {/* 시작 ~ 종료 */}
                      {editing ? (
                        <div className="flex items-end gap-1">
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">시작</span>
                            <Inp type="time" value={w.start} onChange={(v) => patchTime(w.id, { start: v })} className="num w-[108px] text-center text-[14px]" ariaLabel="근무 시작 시각" />
                          </label>
                          <span className="pb-2 text-[15px] font-bold text-ink-500">~</span>
                          <label className="block">
                            <span className="mb-1 block text-[11.5px] font-bold text-ink-700">종료</span>
                            <Inp type="time" value={w.end} onChange={(v) => patchTime(w.id, { end: v })} className="num w-[108px] text-center text-[14px]" ariaLabel="근무 종료 시각" />
                          </label>
                          <button
                            type="button"
                            onClick={() => patchTime(w.id, { overnight: !w.overnight })}
                            aria-pressed={w.overnight}
                            title="종료 시각이 다음 날이면 눌러 주세요(24시간 근무 등)"
                            className={cn(
                              'mb-[1px] ml-1 h-[38px] rounded-lg border-2 px-2.5 text-[12.5px] font-bold transition',
                              w.overnight ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600',
                            )}
                          >
                            익일
                          </button>
                        </div>
                      ) : (
                        <div>
                          <div className="num text-[16px] font-extrabold text-ink-900">{fmtWorkTime(w)}</div>
                          <div className="text-[11.5px] text-ink-600">
                            체류 {h.span}h · 휴게 {w.breakHours ? `${w.breakHours}h` : '없음'}
                            {w.overnight ? ' · 다음 날 종료' : ''}
                          </div>
                        </div>
                      )}

                      {/* 휴게 */}
                      {editing ? (
                        <label className="block">
                          <span className="mb-1 block text-[11.5px] font-bold text-ink-700">휴게(시간)</span>
                          <Inp
                            value={String(w.breakHours)}
                            onChange={(v) => patchTime(w.id, { breakHours: Math.max(0, Math.min(12, Number(v.replace(/[^0-9.]/g, '')) || 0)) })}
                            inputMode="numeric"
                            className="num w-[84px] text-center text-[14px]"
                            ariaLabel="휴게시간"
                          />
                        </label>
                      ) : null}

                      {/* 인정시간 */}
                      <div className="min-w-[104px]">
                        <div className="text-[11.5px] font-bold text-ink-700">공단인정</div>
                        <div className={cn('num text-[16px] font-extrabold', bad ? 'text-danger-600' : 'text-accent-700')}>
                          {bad ? '시간 확인' : `${h.total}h`}
                        </div>
                        {!bad && h.night ? <div className="num text-[11px] text-ink-600">주간 {h.day}h · 야간 {h.night}h</div> : null}
                      </div>

                      {/* 삭제 */}
                      {editing ? (
                        <button
                          type="button"
                          onClick={() => removeTime(w.id)}
                          disabled={times.length <= 1}
                          title={times.length <= 1 ? '근무시간은 최소 한 개가 필요합니다' : '이 근무시간을 목록에서 지웁니다'}
                          className="mb-[3px] ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-danger-300 bg-white px-2.5 text-[12.5px] font-bold text-danger-700 transition hover:bg-danger-50 disabled:opacity-40"
                        >
                          <Icon.close className="h-3.5 w-3.5" /> 삭제
                        </button>
                      ) : null}
                    </div>
                    {w.memo ? <div className="mt-1.5 text-[11.5px] text-ink-600">{w.memo}</div> : null}
                  </div>
                )
              })}

              <div className="rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
                공단인정시간 = 체류시간 − 휴게시간입니다(24시간 근무 09:00~익일 09:00 · 휴게 7h → 17h = 주간 10h + 야간 7h).
                <b className="text-ink-800"> 5-2 근무일정표</b>는 이 목록의 각 근무시간을 날짜 칸에서 골라 편성하고, [일괄등록]의{' '}
                <b className="text-ink-800">근무형태 그대로</b>로 한 달을 한 번에 채웁니다. 퐁당당은 3일 순환(◉ 1일 → 휴무 2일)으로 돌립니다.
                {!explicitTimes ? <span className="ml-1 text-ink-600">지금은 근무형태({draft.workType}) 기본값을 보여 주고 있습니다 — 고치면 이 직원의 근무시간으로 저장됩니다.</span> : null}
              </div>
            </div>
          </Card>

          <Card>
            <CardHead
              title="프로그램 권한"
              sub={`${draft.permissions.length}/${ALL_PERMS.length}개 메뉴`}
              icon={<Icon.grid />}
              right={
                editing ? (
                  <Btn size="sm" onClick={() => setPermOpen(true)}>
                    권한 설정
                  </Btn>
                ) : (
                  <Badge tone="gray">수정에서 변경</Badge>
                )
              }
            />
            <div className="space-y-2 p-5">
              <div className="flex flex-wrap gap-1.5">
                {draft.permissions.length ? (
                  draft.permissions.map((p) => (
                    <Badge key={p} tone="brand">
                      {p}
                    </Badge>
                  ))
                ) : (
                  <Badge tone="danger">권한 없음</Badge>
                )}
              </div>
              <div className="grid gap-2 pt-2 sm:grid-cols-2">
                <div className="rounded-xl border border-ink-100 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-[13px] font-semibold text-ink-800">
                    <span>전자서명</span>
                    <Badge tone={draft.signDone ? 'brand' : 'warn'}>{draft.signDone ? '등록됨' : '미등록'}</Badge>
                  </div>
                  <div className="mb-1.5">
                    <SigImage dataUrl={state.signatures[`staff:${sid}`]?.dataUrl} height={38} label="전자서명" />
                  </div>
                  <Btn size="sm" disabled={!editing} onClick={() => setSigOpen(true)}>
                    {state.signatures[`staff:${sid}`] ? '다시 서명' : '서명 등록'}
                  </Btn>
                  {state.signatures[`staff:${sid}`] && canCancelStaffSign(state.staff.find((x) => x.id === state.session?.userId), sid) ? (
                    <span className="ml-1.5 inline-flex align-middle">
                      <SignCancelButton kind="staff" label="서명 취소" size="compact" onCancel={cancelSignature} title={`${draft.name} 님의 등록 전자서명 취소`} />
                    </span>
                  ) : null}
                  <div className="mt-1.5 text-[12px] text-ink-700">
                    결재란(<b className="text-ink-700">[담당자 | 원장/시설장]</b>)의 [서명하기]를 누르면 <b className="text-ink-700">여기 등록한 본인 서명이 바로 날인</b>됩니다. 아직 등록 전이면 휴대폰 서명 창이 열리고(PC는 QR 안내), 그 서명이 최초 서명으로 저장됩니다.
                    <span className="num ml-1 text-ink-600">{draft.phone}</span>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-600">
                    본인 휴대폰에서만 손가락으로 서명합니다. 서명 일시·기기(모바일 터치)가 10-12 전자서명 증빙에 남습니다.
                  </p>
                </div>
                <div className="rounded-xl border border-ink-100 p-3">
                  <div className="mb-1.5 text-[13px] font-semibold text-ink-800">처리권한</div>
                  <div className="flex flex-wrap gap-1">
                    {['수급자 삭제', '직원 삭제', '근무관리', '출력·다운로드'].map((p) => (
                      <Badge key={p} tone="gray">
                        {p}
                      </Badge>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-600">대표만 부여할 수 있습니다.</p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      </>
      )}

      <Modal
        open={permOpen}
        onClose={() => setPermOpen(false)}
        size="lg"
        title="프로그램 권한 설정"
        sub="직책 프리셋을 고르면 기본 메뉴가 한 번에 선택되고, 메뉴 단위로 더 켜고 끌 수 있습니다."
        footer={
          <>
            <Btn onClick={() => setPermOpen(false)}>취소</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                setDraft({ ...draft, permissions: permDraft })
                setPermOpen(false)
                setFlash('권한을 적용했습니다. 저장을 눌러 반영하세요.')
              }}
            >
              적용
            </Btn>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-[188px_minmax(0,1fr)]">
          <div className="rounded-xl border border-ink-100 p-2">
            <div className="mb-1 px-1 text-[12px] font-bold uppercase tracking-wider text-ink-600">직책 프리셋</div>
            {ROLE_PRESETS.map((p) => (
              <button
                key={p.role}
                onClick={() => setPermDraft(p.perms)}
                className={cn(
                  'mb-0.5 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] transition',
                  permDraft.length === p.perms.length && p.perms.every((x) => permDraft.includes(x))
                    ? 'bg-brand-50 font-bold text-brand-800'
                    : 'text-ink-800 hover:bg-ink-50',
                )}
              >
                {p.role}
                <span className="num text-[11.5px] text-ink-600">{p.perms.length}</span>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {PERM_TREE.map((g) => (
              <div key={g.group} className="rounded-xl border border-ink-100 p-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[13px] font-bold text-ink-700">{g.group}</span>
                  <button
                    onClick={() =>
                      setPermDraft((prev) =>
                        g.items.every((i) => prev.includes(i)) ? prev.filter((p) => !g.items.includes(p)) : Array.from(new Set([...prev, ...g.items])),
                      )
                    }
                    className="text-[11.5px] font-semibold text-brand-700 hover:underline"
                  >
                    전체
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {g.items.map((item) => {
                    const on = permDraft.includes(item)
                    return (
                      <button
                        key={item}
                        onClick={() => setPermDraft((prev) => (on ? prev.filter((p) => p !== item) : [...prev, item]))}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-lg border px-2 py-[3px] text-[12.5px] font-semibold transition',
                          on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-600 hover:text-ink-700',
                        )}
                      >
                        {on ? <Icon.check className="h-3 w-3" /> : null}
                        {item}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            <div className="rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] text-ink-700">
              선택 {permDraft.length}개 · 권한은 저장 후 적용되며, 2-1 작성자 후보와 로그인 메뉴에 반영됩니다.
            </div>
          </div>
        </div>
      </Modal>
      {/* 신규 직원 입사 등록 — 이름·직책·입사일·근무형태 + 건강검진 결과통보서·근골격계 증상조사 */}
      <Modal
        open={hireOpen}
        onClose={() => setHireOpen(false)}
        size="lg"
        title="신규 직원 입사 등록"
        sub={`새 직원 번호 ${hireNextId} · 초기 비밀번호 ${DEFAULT_PASSWORD} · 건강검진 결과통보서와 근골격계 증상조사를 함께 받습니다`}
        footer={
          <>
            <Btn onClick={() => setHireOpen(false)}>취소</Btn>
            <Btn variant="primary" onClick={saveHire}>
              <Icon.save className="h-4 w-4" /> 입사 등록
            </Btn>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2" data-hire-modal>
          <Field label="성함" required labelClassName="text-[13px]">
            <Inp
              value={hire.name}
              onChange={(v) => setHire((h) => ({ ...h, name: v }))}
              placeholder="예: 김미숙"
            />
          </Field>
          <Field label="입사일" required>
            <Inp type="date" value={hire.hireDate} onChange={(v) => setHire({ ...hire, hireDate: v })} />
          </Field>
          <Field label="근무형태" required>
            <Pick
              value={hire.workType}
              ariaLabel="근무형태"
              size="sm"
              onPick={(v) => {
                const d0 = defaultWorkTimes(v, { roles: hire.roles })[0]
                setHire({ ...hire, workType: v, wtStart: d0.start, wtEnd: d0.end, wtOvernight: d0.overnight, wtBreak: d0.breakHours, wtSymbol: d0.symbol })
              }}
              options={WORK_TYPES.map((w) => ({ value: w, label: w }))}
            />
          </Field>
          <Field label="근무시간 (기본)" hint="5-2 근무일정표에서 이 시간으로 근무를 편성합니다 — 입사 뒤 5-1에서 여러 개를 더할 수 있습니다">
            <div className="flex flex-wrap items-end gap-1.5">
              <Inp type="time" value={hire.wtStart} onChange={(v) => setHire({ ...hire, wtStart: v })} className="num w-[104px] text-center" ariaLabel="입사자 근무 시작 시각" />
              <span className="pb-2 text-[14px] font-bold text-ink-500">~</span>
              <Inp type="time" value={hire.wtEnd} onChange={(v) => setHire({ ...hire, wtEnd: v })} className="num w-[104px] text-center" ariaLabel="입사자 근무 종료 시각" />
              <button
                type="button"
                onClick={() => setHire({ ...hire, wtOvernight: !hire.wtOvernight })}
                aria-pressed={hire.wtOvernight}
                className={cn(
                  'h-[38px] rounded-lg border-2 px-2 text-[12.5px] font-bold transition',
                  hire.wtOvernight ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600',
                )}
              >
                익일
              </button>
              <label className="flex items-center gap-1 text-[12.5px] font-semibold text-ink-700">
                휴게
                <Inp
                  value={String(hire.wtBreak)}
                  onChange={(v) => setHire({ ...hire, wtBreak: Math.max(0, Number(v.replace(/[^0-9.]/g, '')) || 0) })}
                  inputMode="numeric"
                  className="num w-[60px] text-center"
                  ariaLabel="입사자 휴게시간"
                />
                h
              </label>
              <span className="num pb-2 text-[12.5px] font-bold text-accent-700">
                인정 {hoursOfWorkTime({ id: 't', type: hire.workType, start: hire.wtStart, end: hire.wtEnd, overnight: hire.wtOvernight, breakHours: hire.wtBreak, symbol: hire.wtSymbol }).total}h
              </span>
            </div>
          </Field>
          <Field label="휴대폰 (로그인 번호)">
            <Inp value={hire.phone} onChange={(v) => setHire({ ...hire, phone: v })} placeholder="010-0000-0000" />
          </Field>
          <Field label="아이디" hint="본인이 정함 — 비워 두면 성함 그대로" labelClassName="text-[13px]">
            <Inp value={hire.loginId} onChange={(v) => setHire({ ...hire, loginId: v })} placeholder={`예: ${hire.name || '김미숙'}`} ariaLabel="신규 직원 아이디" />
          </Field>
          <Field label="직책 (복수 선택)" className="sm:col-span-2">
            <div className="flex flex-wrap gap-1.5">
              {ROLES.map((r) => {
                const on = hire.roles.includes(r)
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setHire({ ...hire, roles: on ? hire.roles.filter((x) => x !== r) : [...hire.roles, r] })}
                    aria-pressed={on}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[13px] font-bold transition',
                      on ? 'border-brand-400 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-600',
                    )}
                  >
                    <span className={cn('grid h-4 w-4 place-items-center rounded border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white')}>{on ? '✓' : ''}</span>
                    {roleLabel(r)}
                  </button>
                )
              })}
            </div>
          </Field>

          <div className="sm:col-span-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13.5px] font-extrabold text-ink-800">건강검진 결과통보서(결핵 포함) 첨부</span>
              <span className="rounded bg-white px-1.5 py-[1px] text-[11.5px] font-bold text-ink-800 ring-1 ring-ink-200">{hireFiles.length}건</span>
              <button
                type="button"
                onClick={() => hireFile.current?.click()}
                disabled={hireBusy}
                className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-[13px] font-bold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                <Icon.plus className="h-3.5 w-3.5" /> {hireBusy ? '올리는 중…' : '파일 첨부'}
              </button>
              <input ref={hireFile} type="file" multiple className="hidden" onChange={(e) => { void pickHireFile(e.target.files); e.target.value = '' }} />
            </div>
            {hireFiles.length ? (
              <ul className="mt-1.5 divide-y divide-amber-100 overflow-hidden rounded-lg border border-amber-200 bg-white">
                {hireFiles.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 px-2 py-1 text-[12px]">
                    <Icon.doc className="h-3 w-3 text-ink-600" />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <button type="button" onClick={() => setHireFiles((p) => p.filter((_, x) => x !== i))} className="text-ink-500 hover:text-danger-600" title="빼기">
                      <Icon.close className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[11.5px] text-ink-700">근무 시작일까지 받아 두는 서류입니다. 파일이 없으면 아래 검진일만 적어도 기록됩니다.</p>
            )}
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-ink-700">검진일</span>
                <Inp type="date" value={hire.checkupDate} onChange={(v) => setHire({ ...hire, checkupDate: v })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-ink-700">판정</span>
                <Pick value={hire.checkupResult} ariaLabel="검진 판정" size="sm" onPick={(v) => setHire({ ...hire, checkupResult: v })} options={['정상', '유소견(일반)', '유소견(2차 검진 필요)'].map((v) => ({ value: v, label: v }))} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-ink-700">결핵 검사</span>
                <Pick value={hire.tb} ariaLabel="결핵 검사" size="sm" onPick={(v) => setHire({ ...hire, tb: v })} options={['음성', '양성', '미실시'].map((v) => ({ value: v, label: v, tone: v === '미실시' ? 'off' : undefined }))} />
              </label>
            </div>
          </div>

          <div className="sm:col-span-2 rounded-xl border border-manual-200 bg-manual-50/40 p-3">
            <div className="mb-1 text-[13.5px] font-extrabold text-ink-800">근골격계 증상조사(공단서식 49)</div>
            <p className="mb-1.5 text-[11.5px] text-ink-700">입사 시 확인한 통증 부위를 찍습니다 — 자세한 조사는 직원이 5-5 「내 건강·근골격계 자가 문진」에서 직접 작성·서명합니다.</p>
            <div className="flex flex-wrap gap-1.5">
              {['목', '어깨', '팔/팔꿈치', '손목/손', '허리', '다리', '발'].map((part) => {
                const on = hire.painParts.includes(part)
                return (
                  <button
                    key={part}
                    type="button"
                    onClick={() => setHire({ ...hire, painParts: on ? hire.painParts.filter((x) => x !== part) : [...hire.painParts, part] })}
                    aria-pressed={on}
                    className={cn('rounded-lg border px-2 py-1 text-[12.5px] font-bold transition', on ? 'border-warn-400 bg-warn-50 text-warn-800' : 'border-ink-200 bg-white text-ink-700')}
                  >
                    {part}
                  </button>
                )
              })}
            </div>
            <label className="mt-2 block">
              <span className="mb-1 block text-[11.5px] font-bold text-ink-700">특이사항</span>
              <Inp value={hire.etc} onChange={(v) => setHire({ ...hire, etc: v })} placeholder="예: 허리 통증 3년, 중량물 작업 시 통증 심함" />
            </label>
          </div>
        </div>
      </Modal>

      {/* 퇴사 처리 — 퇴사일 입력 + 계정 잠금 */}
      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        size="md"
        title="퇴사 처리"
        sub="퇴사일을 남기고 계정을 잠급니다. 잠근 계정은 로그인·계정 전환에서 즉시 차단됩니다."
        footer={
          <>
            <Btn onClick={() => setExitOpen(false)}>취소</Btn>
            <Btn variant="danger" onClick={saveExit}>
              <Icon.check className="h-4 w-4" /> 퇴사 처리
            </Btn>
          </>
        }
      >
        <div className="space-y-3" data-exit-modal>
          <Field label="직원">
            <Pick
              value={exitTarget}
              ariaLabel="퇴사 처리할 직원"
              onPick={setExitTarget}
              options={state.staff.filter((x) => !x.locked).map((x) => ({ value: x.id, label: `${x.name} · ${rolesTextOf(x)}` }))}
            />
          </Field>
          <Field label="퇴사일" required>
            <Inp type="date" value={exitDate} onChange={setExitDate} />
          </Field>
          <label className="flex items-start gap-2 rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2 text-[13px]">
            <input type="checkbox" checked={exitLock} onChange={(e) => setExitLock(e.target.checked)} className="mt-[2px] h-4 w-4 accent-danger-600" />
            <span>
              <b className="text-ink-800">계정 잠금</b> — 퇴사자는 즉시 잠급니다. 이미 열려 있던 화면도 다음 이동부터 막힙니다.
            </span>
          </label>
          <Field label="사유·인수인계 (선택)">
            <Inp value={exitMemo} onChange={setExitMemo} placeholder="예: 개인 사정 · 근무기록 인수인계 완료" />
          </Field>
        </div>
      </Modal>

      <SignModal
        open={sigOpen}
        onClose={() => setSigOpen(false)}
        title="직원 전자서명"
        sub={`${staffLabel(draft)} · 5-1 등록 서명은 서류 결재란·10-12 증빙에 함께 쓰입니다.`}
        link={signDocLink('staff', 'staff-8-1', `staff/staff:${sid}`)}
        signerName={draft.name}
        signerRole={rolesText(draft.roles)}
        doneLabel="서명 등록"
        onComplete={saveSignature}
      />
    </>
  )
}
