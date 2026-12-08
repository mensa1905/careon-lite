import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Field, Icon, Inp, Modal, Pick, Sel } from './ui'
import { SigImage, SignaturePad } from './Signature'
import {
  COMMITTEE_ROLES,
  attendeeLabel,
  attendeesOf,
  committeeCheck,
  committeeOf,
  memberSigOf,
  nextMemberId,
  writeCommittee,
} from '../lib/committee'
import type { CommitteeMember } from '../lib/types'
import { todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import { penSignature } from '../lib/penSign'
import { askConfirm } from '../lib/askConfirm'

/* 회의록 쓰기·출력 창의 참석 위원 고르기 — 고른 위원 서명만 서명란에 찍힌다 */
export function CommitteeAttendPicker({ period, onPick }: { period: string; onPick?: (names: string) => void }) {
  const { state, update } = useStore()
  const all = committeeOf(state)
  if (!all.length) return null
  const picked = attendeesOf(state, period)
  const ids = new Set(picked.map((m) => m.id))

  const toggle = (id: string) => {
    let nextIds: string[] = []
    update((d) => {
      const cur = d.committeeAttend?.[period] ?? all.map((m) => m.id)
      nextIds = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
      d.committeeAttend = { ...(d.committeeAttend ?? {}), [period]: nextIds }
    })
    /* 고른 위원이 바뀌면 회의록 '출석위원' 칸도 같은 순서로 다시 적는다(서명란과 글자가 어긋나지 않게) */
    if (onPick) {
      const set = new Set(nextIds)
      onPick(all.filter((m) => set.has(m.id)).map(attendeeLabel).join(', '))
    }
  }

  return (
    <div className="rounded-xl border border-manual-200 bg-manual-50/40 px-3 py-2" data-attend-picker>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-extrabold text-ink-800">참석 위원</span>
        <span className="rounded bg-white px-1.5 py-[1px] text-[11.5px] font-bold text-manual-700 ring-1 ring-manual-200">
          {picked.length}/{all.length}
        </span>
        <span className="hidden text-[11.5px] text-ink-700 sm:inline">고른 위원의 등록 서명이 회의록 서명란에 그대로 찍힙니다</span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {all.map((m) => {
          const on = ids.has(m.id)
          const ev = memberSigOf(state, m)
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => toggle(m.id)}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2 py-[3px] text-[12px] font-semibold transition',
                on ? 'border-manual-600 bg-manual-600 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-manual-300',
              )}
            >
              {m.name}
              <span className={cn('text-[10.5px] font-bold', on ? 'text-white/80' : 'text-ink-600')}>{m.role.replace('(위원장)', '')}</span>
              {ev ? (
                ev.demo ? (
                  <span className={cn('text-[10px] font-bold', on ? 'text-white/70' : 'text-warn-600')}>시연</span>
                ) : null
              ) : (
                <span className={cn('text-[10px]', on ? 'text-white/70' : 'text-danger-500')}>서명 전</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ────────────────────────────────────────────────────────────
 * 운영위원 등록·수정 창 — 5-6 운영위원 화면과 3번 운영위원회 패널이 함께 쓴다
 * ──────────────────────────────────────────────────────────── */
export function CommitteeMemberDialog({
  open,
  onClose,
  member,
}: {
  open: boolean
  onClose: () => void
  /** 있으면 수정, 없으면 새로 등록 */
  member?: CommitteeMember | null
}) {
  const { state, setFlash, update } = useStore()
  const blank = { name: '', role: '보호자 대표', staffId: '', phone: '', note: '', since: todayISO() }
  const [draft, setDraft] = useState(blank)

  useEffect(() => {
    if (!open) return
    setDraft(
      member
        ? {
            name: member.name,
            role: member.role,
            staffId: member.staffId ?? '',
            phone: member.phone ?? '',
            note: member.note ?? '',
            since: member.since ?? (member.at ?? '').slice(0, 10),
          }
        : blank,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member?.id])

  const save = () => {
    const name = draft.name.trim() || state.staff.find((s) => s.id === draft.staffId)?.name || ''
    if (!name) {
      setFlash('위원 이름을 적어 주세요.')
      return
    }
    const list = committeeOf(state)
    if (member) {
      writeCommittee(state, update, (rows) =>
        rows.map((x) =>
          x.id === member.id
            ? {
                ...x,
                name,
                role: draft.role,
                staffId: draft.staffId || undefined,
                phone: draft.phone.trim() || undefined,
                note: draft.note.trim() || undefined,
                since: draft.since || x.since,
              }
            : x,
        ),
      )
      setFlash(`${name} 위원 정보를 고쳤습니다 — 회의록 참석 위원 이름·직책도 함께 바뀝니다.`)
    } else {
      const row: CommitteeMember = {
        id: nextMemberId(list),
        name,
        role: draft.role,
        staffId: draft.staffId || undefined,
        phone: draft.phone.trim() || undefined,
        note: draft.note.trim() || undefined,
        since: draft.since || todayISO(),
        at: todayISO(),
      }
      writeCommittee(state, update, (rows) => [...rows, row])
      setFlash(`${row.name} 위원을 명부에 올렸습니다. [서명 등록]으로 서명을 받아 두세요.`)
    }
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={member ? '운영위원 수정' : '운영위원 등록'}
      sub="운영위원회 위원은 5인 이상 — 시설장·종사자 대표·보호자 대표·지역사회(외부) 전문가를 함께 둡니다."
      size="sm"
      footer={
        <>
          <Btn onClick={onClose}>취소</Btn>
          <Btn variant="primary" onClick={save}>
            <Icon.check className="h-4 w-4" /> {member ? '저장' : '명부에 올리기'}
          </Btn>
        </>
      }
    >
      <div className="space-y-2.5">
        <Field label="내부 직원이면" hint="직원을 고르면 5-1에 등록한 전자서명을 그대로 씁니다.">
          <Sel
            value={draft.staffId}
            onChange={(v) => {
              const s = state.staff.find((x) => x.id === v)
              setDraft({ ...draft, staffId: v, name: s?.name ?? draft.name })
            }}
            options={[
              { value: '', label: '직접 입력 (보호자 대표·지역사회/외부 전문가)' },
              ...state.staff.map((s) => ({ value: s.id, label: `${s.name} · ${s.roles.join('·')}` })),
            ]}
          />
        </Field>
        <Field label="성명" required>
          <Inp value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} placeholder="예: 박정숙" ariaLabel="위원 성명" />
        </Field>
        <Field label="구분·직책">
          <Pick
            value={draft.role}
            onPick={(v) => setDraft({ ...draft, role: v })}
            ariaLabel="위원 구분"
            options={COMMITTEE_ROLES.map((r) => ({ value: r, label: r }))}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="연락처">
            <Inp value={draft.phone} onChange={(v) => setDraft({ ...draft, phone: v })} placeholder="010-0000-0000" ariaLabel="위원 연락처" />
          </Field>
          <Field label="위촉일">
            <Inp type="date" value={draft.since} onChange={(v) => setDraft({ ...draft, since: v })} ariaLabel="위촉일" />
          </Field>
        </div>
        <Field label="소속·비고">
          <Inp
            value={draft.note}
            onChange={(v) => setDraft({ ...draft, note: v })}
            placeholder="예: ○○주민센터 사회복지팀 / 어1 보호자"
            ariaLabel="위원 소속·비고"
          />
        </Field>
        <div className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-700">
          내부 직원은 5-1에 등록한 전자서명이 그대로 쓰입니다. 보호자 대표·지역사회/외부 전문가는 명부에 올린 뒤 [서명 등록]으로
          본인 서명을 받아 두세요.
        </div>
      </div>
    </Modal>
  )
}

/* ────────────────────────────────────────────────────────────
 * 운영위원 서명 등록 창 — 손서명 패드(마우스·터치·펜) + [자동 필기체 서명 생성]
 *  · 위원이 그 자리에 있으면 태블릿·휴대폰으로 본인이 직접 서명한다.
 *  · 위원이 없을 때는 [자동 필기체 서명 생성]으로 이름 석 자를 사인처럼 만들어 두고,
 *    실제 명부 확정 때 본인 서명으로 다시 등록한다.
 *  · 저장한 서명은 3번 운영위원회 회의록(공단서식 8) 참석 위원 서명란에 그대로 찍힌다.
 * ──────────────────────────────────────────────────────────── */
export function CommitteeSigDialog({
  open,
  onClose,
  member,
}: {
  open: boolean
  onClose: () => void
  member: CommitteeMember | null
}) {
  const { state, setFlash, update } = useStore()
  const current = member ? memberSigOf(state, member) : undefined
  const [sig, setSig] = useState('')
  const [mode, setMode] = useState<'pad' | 'auto'>('pad')
  const [padKey, setPadKey] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setSig('')
    setMode('pad')
    setPadKey((k) => k + 1)
  }, [open, member?.id])

  if (!member) return null

  const auto = async () => {
    setBusy(true)
    try {
      const url = await penSignature(member.name)
      if (!url) throw new Error('empty')
      setSig(url)
      setMode('auto')
      setFlash(`${member.name} 위원의 필기체 서명을 만들었습니다 — [서명 등록]을 눌러 저장하세요.`)
    } catch {
      setFlash('자동 서명을 만들지 못했습니다. 서명 패드에 손으로 그려 주세요.')
    } finally {
      setBusy(false)
    }
  }

  const save = () => {
    if (!sig) {
      setFlash('서명란에 서명해 주세요 — 또는 [자동 필기체 서명 생성]을 눌러 주세요.')
      return
    }
    const at = new Date().toISOString()
    const demo = mode === 'auto'
    writeCommittee(state, update, (rows) =>
      rows.map((x) =>
        x.id === member.id
          ? { ...x, sig: { dataUrl: sig, at: at.slice(0, 10), device: demo ? '자동 필기체(시연)' : '서명 패드 (마우스·터치)', demo } }
          : x,
      ),
    )
    setFlash(
      demo
        ? `${member.name} 위원의 시연 서명을 등록했습니다 — 실제 위원 서명으로 다시 등록해 주세요.`
        : `${member.name} 위원 서명을 등록했습니다 — 회의록 서명란에 바로 찍힙니다.`,
    )
    onClose()
  }

  const clearSig = async () => {
    if (!await askConfirm(`${member.name} 위원의 등록 서명을 취소할까요?\n회의록(공단서식 8) 참석 위원 서명란에서 빠지고, 다시 서명을 받아 등록할 수 있습니다.`)) return
    writeCommittee(state, update, (rows) =>
      rows.map((x) => (x.id === member.id ? { ...x, sig: undefined } : x)),
    )
    setSig('')
    setMode('pad')
    setPadKey((k) => k + 1)
    setFlash(`${member.name} 위원의 등록 서명을 지웠습니다.`)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={`운영위원 서명 — ${member.name}`}
      sub={`${member.role} · 한 번 등록하면 다음 분기 회의록에도 그대로 찍힙니다`}
      footer={
        <>
          {current ? (
            <Btn onClick={clearSig} className="text-danger-600">
              <Icon.close className="h-4 w-4" /> 등록 서명 지우기
            </Btn>
          ) : null}
          <span className="flex-1" />
          <Btn onClick={onClose}>취소</Btn>
          <Btn variant="primary" onClick={save} disabled={!sig}>
            <Icon.pen className="h-4 w-4" /> 서명 등록
          </Btn>
        </>
      }
    >
      <div className="space-y-3" data-committee-sign-dialog>
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2">
          <span className="text-[12.5px] font-bold text-ink-700">지금 등록된 서명</span>
          {current ? (
            <>
              <SigImage dataUrl={current.dataUrl} label="서명" height={30} className="max-w-[140px]" />
              <span className="text-[11.5px] text-ink-700">
                {current.demo ? '시연 기본 서명' : current.from} · {current.at.slice(0, 10).replace(/-/g, '.')}
              </span>
            </>
          ) : (
            <span className="text-[12px] text-ink-600">아직 없습니다 — 아래에서 서명해 주세요.</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode('pad')
              setSig('')
              setPadKey((k) => k + 1)
            }}
            className={cn(
              'rounded-lg border px-2.5 py-1 text-[12.5px] font-bold transition',
              mode === 'pad' ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
            )}
          >
            손으로 서명
          </button>
          <Btn size="xs" variant="soft" onClick={() => void auto()} disabled={busy} title="이름을 필기체 사인으로 만들어 둡니다">
            <Icon.sparkle className="h-3.5 w-3.5" /> {busy ? '만드는 중…' : '자동 필기체 서명 생성'}
          </Btn>
          <span className="text-[11.5px] text-ink-600">마우스·손가락·펜 모두 됩니다</span>
        </div>

        {mode === 'auto' && sig ? (
          <div className="rounded-xl border-2 border-dashed border-brand-200 bg-white p-2" data-auto-sign>
            <img src={sig} alt={`${member.name} 자동 서명`} className="mx-auto block max-h-[190px] w-full object-contain" />
            <div className="mt-1 text-center text-[11.5px] text-ink-600">
              자동으로 만든 서명입니다 — 실제 위원 서명으로 다시 등록하면 이 값이 바뀝니다.
            </div>
          </div>
        ) : (
          <SignaturePad key={padKey} onChange={setSig} height={190} hint="위원 본인이 손가락·펜으로 서명해 주세요." />
        )}

        <div className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-700">
          등록한 서명은 <b>평가 서류 3번 운영위원회 회의록(공단서식 8)</b>의 참석 위원 서명란과 인쇄물에 그대로 찍힙니다. 서명한
          일시·방법은 증빙으로 함께 저장됩니다.
        </div>
      </div>
    </Modal>
  )
}

/* ────────────────────────────────────────────────────────────
 * 3번 운영위원회 지표 패널 — 명부 요약 + 위원별 빠른 서명 등록
 *  · 명부·서명의 본 화면은 5-6 운영위원(직원관리)이다. 여기서는 그 자리에서 바로
 *    서명을 받을 수 있게 같은 명부를 읽고 쓰며, [5-6 운영위원]으로 넘어갈 수 있다.
 * ──────────────────────────────────────────────────────────── */
export function CommitteeSignPanel() {
  const { state, go } = useStore()
  const list = committeeOf(state)
  const chk = committeeCheck(state)
  const [sign, setSign] = useState<CommitteeMember | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-manual-200 bg-white shadow-card" data-committee-panel>
      <div className="flex flex-wrap items-center gap-2 border-b border-manual-100 bg-manual-50/70 px-3 py-2">
        <span className="grid h-5 w-5 place-items-center rounded-md bg-manual-600 text-white">
          <Icon.pen className="h-3 w-3" />
        </span>
        <span className="text-[13.5px] font-extrabold text-ink-800">운영위원 명부·서명</span>
        <span className="rounded bg-white px-1.5 py-[1px] text-[11.5px] font-bold text-manual-700 ring-1 ring-manual-200">
          서명 {chk.signed}/{chk.count}
        </span>
        <span className="hidden text-[11.5px] text-ink-700 sm:inline">
          한 번 등록하면 분기 회의록(공단서식 8) 참석 위원 서명란에 그대로 찍힙니다
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-ink-200 bg-white px-2 text-[12px] font-bold text-ink-800 hover:border-manual-300 hover:text-manual-700"
          >
            <Icon.plus className="h-3 w-3" /> 위원 추가
          </button>
          <button
            type="button"
            onClick={() => go('committee')}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-manual-600 px-2 text-[12px] font-bold text-white hover:bg-manual-700"
          >
            5-6 운영위원 명부 <Icon.chevron className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="grid gap-1.5 p-2 sm:grid-cols-2">
        {list.map((m) => {
          const ev = memberSigOf(state, m)
          const staff = m.staffId ? state.staff.find((s) => s.id === m.staffId) : undefined
          return (
            <div key={m.id} className="flex items-center gap-2 rounded-lg border border-ink-100 px-2 py-1.5" data-member={m.id}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink-100 text-[12.5px] font-extrabold text-ink-800">
                {m.name.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1">
                  <b className="truncate text-[13px] font-bold text-ink-900">{m.name}</b>
                  <span className="shrink-0 rounded bg-manual-50 px-1 py-[1px] text-[10.5px] font-bold text-manual-700">{m.role}</span>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-ink-600">
                  {ev
                    ? `${ev.demo ? '시연 서명' : ev.from} · ${ev.at.slice(0, 10).replace(/-/g, '.')}`
                    : staff
                      ? '직원 전자서명 미등록'
                      : '서명 미등록'}
                </span>
              </span>
              {ev ? <SigImage dataUrl={ev.dataUrl} label="서명" height={26} className="max-w-[86px]" /> : null}
              <button
                type="button"
                onClick={() => setSign(m)}
                className={cn(
                  'shrink-0 rounded-md px-1.5 py-[3px] text-[11.5px] font-bold transition',
                  ev ? 'border border-ink-200 bg-white text-ink-700 hover:text-ink-800' : 'bg-manual-600 text-white hover:bg-manual-700',
                )}
                title={ev ? '서명을 다시 등록합니다' : '서명 패드로 서명을 등록합니다'}
              >
                {ev ? '다시' : '서명 등록'}
              </button>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-manual-100 bg-manual-50/40 px-3 py-1.5 text-[11.5px] text-ink-700">
        <span>회의록을 쓸 때 참석 위원을 고르면 그 위원 서명만 서명란에 찍힙니다.</span>
        <span className="ml-auto text-ink-600">명부·연락처·위촉일은 5-6 운영위원에서 관리합니다</span>
      </div>

      <CommitteeSigDialog open={sign !== null} onClose={() => setSign(null)} member={sign} />
      <CommitteeMemberDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  )
}
