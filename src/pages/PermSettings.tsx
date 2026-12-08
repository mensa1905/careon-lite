import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Stat } from '../components/ui'
import {    
  DOCS,
  ROLES,
  canEditAnyPerms,
  canManagePerms,
  defaultMatrix,
  permFor,
  roleLabel,
  type Perm,
  type Role,
  rolesTextOf,
  hasRole,
} from '../lib/permissions'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 5-4 직책별 권한 설정
 * 문서(메뉴) × 직책 × [열람 / 작성 / 본인수정 / 타인수정 / 삭제 / 서명]
 *  · 작성과 수정은 따로 — 작성만 주고 수정은 잠글 수 있다.
 *  · 대표(원장)와 권한을 받은 시설장이 직접 켜고 끈다(기관마다 담당이 다르므로).
 *  · 체크하는 즉시 저장되어 메뉴·[작성]/[수정]/[서명하기] 버튼에 반영된다.
 * ──────────────────────────────────────────────────────────── */

const ACTIONS: { key: keyof Perm; label: string; hint: string }[] = [
  { key: 'view', label: '열람', hint: '메뉴를 열어 내용을 본다' },
  { key: 'write', label: '작성', hint: '새 문서를 처음 만든다 ([작성하기])' },
  { key: 'editOwn', label: '본인수정', hint: '자기가 쓴 기록을 고친다 ([수정])' },
  { key: 'editAny', label: '타인수정', hint: '다른 사람이 쓴 기록까지 고친다' },
  { key: 'del', label: '삭제', hint: '저장된 기록을 지운다' },
  { key: 'sign', label: '서명', hint: '서명란에 자기 서명을 넣는다 ([서명하기])' },
]

export function PermSettingsPage() {
  const { state, update, setFlash, go } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const isCeo = hasRole(me, '대표')
  const canManage = canManagePerms(state)
  const canAny = canEditAnyPerms(state)
  const [role, setRole] = useState<Role>('요양보호사')
  const [group, setGroup] = useState('전체')

  const groups = useMemo(() => ['전체', ...Array.from(new Set(DOCS.map((d) => d.group)))], [])
  const docs = DOCS.filter((d) => group === '전체' || d.group === group)
  const matrix = state.permMatrix

  /** 이 직책 칸을 지금 내가 바꿀 수 있는가 — 대표 칸은 대표만 */
  const canEditRole = (r: string) => canManage && (r !== '대표' || isCeo)

  const summary = (r: Role) => {
    let view = 0
    let write = 0
    let edit = 0
    let del = 0
    let sign = 0
    for (const d of DOCS) {
      const p = permFor(matrix, d.key, r)
      if (p.view) view++
      if (p.write) write++
      if (p.editOwn || p.editAny) edit++
      if (p.del) del++
      if (p.sign) sign++
    }
    return { view, write, edit, del, sign }
  }

  const setPerm = (doc: string, action: keyof Perm) => {
    if (!canEditRole(role)) return
    update((d) => {
      const cur: Perm = { ...permFor(d.permMatrix, doc, role) }
      const next: Perm = { ...cur, [action]: !cur[action] }
      /* 조회 없이 작성·수정만 켜 두면 화면에 못 들어가므로 조회를 함께 켠다 */
      if (action !== 'view' && next[action]) next.view = true
      if (action === 'view' && !next.view) {
        next.write = false
        next.editOwn = false
        next.editAny = false
        next.del = false
        next.sign = false
      }
      /* 타인수정은 본인수정을 포함한다 */
      if (action === 'editAny' && next.editAny) next.editOwn = true
      if (action === 'editOwn' && !next.editOwn && next.editAny) next.editAny = false
      d.permMatrix[doc] = { ...(d.permMatrix[doc] ?? {}), [role]: next }
    })
  }

  const resetRole = () => {
    if (!canEditRole(role)) return
    const base = defaultMatrix()
    update((d) => {
      for (const doc of DOCS) {
        d.permMatrix[doc.key] = { ...(d.permMatrix[doc.key] ?? {}), [role]: base[doc.key][role] }
      }
    })
    setFlash(`${roleLabel(role)} 권한을 최소 기본값으로 되돌렸습니다.`)
  }

  /** 작성만 — 저장한 뒤에는 고칠 수 없게 한다(수정은 시설장·대표만) */
  const writeOnly = () => {
    if (!canEditRole(role)) return
    update((d) => {
      for (const doc of DOCS) {
        const cur = permFor(d.permMatrix, doc.key, role)
        if (!cur.write) continue
        d.permMatrix[doc.key] = { ...(d.permMatrix[doc.key] ?? {}), [role]: { ...cur, view: true, editOwn: false, editAny: false } }
      }
    })
    setFlash(`${roleLabel(role)}이(가) 작성할 수 있는 문서 ${summary(role).write}개를 '작성만·수정잠금'으로 바꿨습니다.`)
  }

  const grantAllView = () => {
    if (!canEditRole(role)) return
    update((d) => {
      for (const doc of DOCS) {
        const cur = permFor(d.permMatrix, doc.key, role)
        d.permMatrix[doc.key] = { ...(d.permMatrix[doc.key] ?? {}), [role]: { ...cur, view: true } }
      }
    })
    setFlash(`${roleLabel(role)}에게 전 문서 열람 권한을 주었습니다.`)
  }

  const sm = summary(role)

  return (
    <>
      <PageHead
        no="5-4"
        title="직책별 권한 설정"
        desc="문서별로 직책마다 열람·작성·수정·삭제·서명을 켜고 끕니다. 1차 기본값은 최소 권한으로 잡혀 있고, 기관마다 담당이 다르므로 대표(원장)와 시설장이 직접 조정합니다."
        actions={
          <>
            <Badge tone={isCeo ? 'brand' : canManage ? 'blue' : 'danger'}>
              {isCeo ? '대표(원장) 모드' : canManage ? '시설장 관리 모드' : `${rolesTextOf(me)} — 열람 전용`}
            </Badge>
            <Btn onClick={grantAllView} disabled={!canEditRole(role)}>
              <Icon.check className="h-4 w-4" /> 전 문서 열람 허용
            </Btn>
            <Btn onClick={writeOnly} disabled={!canEditRole(role)} title="작성은 되지만 저장 후 수정은 잠깁니다">
              <Icon.doc className="h-4 w-4" /> 작성만·수정잠금
            </Btn>
            <Btn onClick={resetRole} disabled={!canEditRole(role)}>
              <Icon.reset className="h-4 w-4" /> {roleLabel(role)} 기본값
            </Btn>
          </>
        }
      />

      {!canManage ? (
        <div className="mb-3">
          <Banner tone="warn">권한 부여·변경은 대표(원장)와 권한을 받은 시설장만 할 수 있습니다. 지금은 내용만 볼 수 있습니다.</Banner>
        </div>
      ) : !canAny || !isCeo ? (
        <div className="mb-3">
          <Banner tone="blue">
            지금은 <b>{rolesTextOf(me)}</b> 권한으로 관리합니다. 대표(원장) 칸은 대표만 바꿀 수 있어 열람으로 표시됩니다.
          </Banner>
        </div>
      ) : null}

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label={`${roleLabel(role)} 열람`} value={`${sm.view}/${DOCS.length}`} unit="문서" />
        <Stat label="작성" value={`${sm.write}`} unit="문서" tone="blue" />
        <Stat label="수정(본인·타인)" value={`${sm.edit}`} unit="문서" tone="brand" />
        <Stat label="삭제" value={`${sm.del}`} unit="문서" tone={sm.del ? 'warn' : 'gray'} />
        <Stat label="서명" value={`${sm.sign}`} unit="문서" tone="blue" />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
          {ROLES.map((r) => (
            <button key={r} onClick={() => setRole(r)} className={cn('tab', role === r && 'tab-active')}>
              {roleLabel(r)}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {groups.map((g) => (
            <button
              key={g}
              onClick={() => setGroup(g)}
              className={cn(
                'rounded-lg border px-2 py-1 text-[12.5px] font-semibold transition',
                group === g ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:text-ink-800',
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      <Card>
        <CardHead
          title={`${roleLabel(role)} 권한 — ${group}`}
          sub="체크하면 즉시 저장되어 메뉴와 [작성]·[수정]·[서명하기] 버튼에 바로 반영됩니다. 열람을 끄면 작성·수정·삭제·서명도 함께 꺼집니다."
          icon={<Icon.grid />}
          right={
            <div className="flex items-center gap-1.5">
              <Badge tone="gray">{docs.length}개 문서</Badge>
              <Badge tone={canEditRole(role) ? 'brand' : 'gray'}>{canEditRole(role) ? '편집 가능' : '잠김'}</Badge>
            </div>
          }
        />
        <div className="overflow-x-auto">
          <table className="grid-table min-w-[820px]">
            <thead>
              <tr>
                <th className="w-[70px]">번호</th>
                <th>문서</th>
                <th className="w-[86px]">구분</th>
                {ACTIONS.map((a) => (
                  <th key={a.key} className="w-[74px] text-center" title={a.hint}>
                    {a.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => {
                const p = permFor(matrix, d.key, role)
                return (
                  <tr key={d.key}>
                    <td className="num text-[12.5px] font-bold text-ink-700">{d.no}</td>
                    <td className="text-[13.5px] font-semibold text-ink-800">{d.label}</td>
                    <td className="text-[12px] text-ink-600">{d.group}</td>
                    {ACTIONS.map((a) => {
                      const on = !!p[a.key]
                      const dim = a.key !== 'view' && !p.view
                      return (
                        <td key={a.key} className="text-center">
                          <button
                            disabled={!canEditRole(role)}
                            onClick={() => setPerm(d.key, a.key)}
                            aria-label={`${d.label} ${role} ${a.label} ${on ? '해제' : '부여'}`}
                            title={`${d.label} · ${roleLabel(role)} ${a.label} — ${a.hint}`}
                            className={cn(
                              'mx-auto grid h-6 w-6 place-items-center rounded-md border text-[13px] font-bold transition',
                              on
                                ? a.key === 'del'
                                  ? 'border-danger-400 bg-danger-500 text-white'
                                  : 'border-brand-500 bg-brand-500 text-white'
                                : 'border-ink-300 bg-white text-transparent hover:border-brand-300',
                              dim && 'opacity-40',
                              !canEditRole(role) && 'cursor-default opacity-60',
                            )}
                          >
                            ✓
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-ink-100 bg-ink-50/60 px-4 py-2 text-[12px] leading-relaxed text-ink-700">
          · <b>작성</b>은 새 문서를 만들 때, <b>본인수정·타인수정</b>은 이미 저장된 기록을 고칠 때 씁니다. 작성만 켜 두면 [저장] 뒤에 기록이 잠깁니다.<br />
          · <b>타인수정</b>을 켜면 본인수정도 함께 켜집니다. 대표(원장)는 전 문서의 모든 권한을 가지며, 시설장 권한도 주거나 뺄 수 있습니다.
        </div>
      </Card>

      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {ROLES.map((r) => {
          const s = summary(r)
          return (
            <div key={r} className="flex items-center gap-3 rounded-xl border border-ink-200 bg-white px-3 py-2">
              <span
                className={cn(
                  'grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[12px] font-bold',
                  r === '대표' ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-800',
                )}
              >
                {r.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-bold text-ink-800">{roleLabel(r)}</div>
                <div className="text-[12px] text-ink-600">
                  열람 {s.view} · 작성 {s.write} · 수정 {s.edit} · 삭제 {s.del} · 서명 {s.sign}
                </div>
              </div>
              <button onClick={() => setRole(r)} className="text-[12px] font-semibold text-brand-700 hover:underline">
                설정
              </button>
            </div>
          )
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-[12.5px] text-ink-700">
        <Icon.user className="h-4 w-4 text-brand-600" />
        지금 로그인 <b className="text-ink-800">{me?.name}</b> · {rolesTextOf(me)} · <span className="num">{me?.phone}</span>
        <span className="ml-auto flex gap-1.5">
          <Btn size="sm" onClick={() => go('staff')}>
            <Icon.user className="h-3.5 w-3.5" /> 5-1 직원 정보
          </Btn>
          <Btn size="sm" onClick={() => go('sign')}>
            <Icon.check className="h-3.5 w-3.5" /> 10-12 서명 현황
          </Btn>
        </span>
      </div>
    </>
  )
}
