import { Fragment, useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, Icon, Modal } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction, hasRole, rolesTextOf } from '../lib/permissions'
import { PrintPage } from '../components/PrintDocs'
import { findDocSign, PrintApproval } from '../components/DocSign'
import { RecordSign, SignerMarks, recordSigners, shrinkDataUrl } from '../components/RecordSign'
import { PositionLinkBanner } from '../components/PositionLink'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'
import { SignModal, deviceSummary, signDocLink } from '../components/Signature'
import { cn } from '../lib/cn'
import { ageOf, DOW, dowIdx, daysInMonth, monthDates, nowStamp, nowTime, startOfWeek, todayISO } from '../lib/date'
import { dutyOf } from '../lib/roster'
import { POS_CODES, POS_HOURS, positionSince, positionStatus, posLabel, posShort, recordedCount } from '../lib/positionCheck'
import {
  ALL_HOURS,
  POS_SLOTS,
  STANDARD_GUIDE_NOTE,
  dueHoursOf,
  guideCodeAt,
  guideHoursByCode,
  guideOf,
  hourState,
  positionSignCount,
  recordedCode,
  slotState,
  standardGuideSlots,
  exceptionReason,
  type PosSlot,
} from '../lib/positionGuide'
import type { CareSheet } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 2-6 체위변경기록 — 지침 기반 자동 채움 + 서명·예외 수정 (2026-12-17 개편)
 *
 *  · 어르신마다 「체위변경 지침」을 한 번 등록해 두면(06~07 (반)좌위 → 07~09 앙와위 → …)
 *    날짜를 고를 때 그 지침표의 시간대별 자세가 자동으로 깔린다.
 *  · 지침값은 아직 「서명 대기」다. 종사자가 [✓ 지침대로 실시 · 내 서명]을 눌러야
 *    작성자·전자서명이 붙은 실시 기록으로 확정된다(미래 날짜는 예정표만 보고 서명은 잠근다).
 *  · 외진·목욕·식사·컨디션 같은 예외가 있던 시간대는 그 칸을 눌러 자세를 바꾸고 사유를 남긴다
 *    → 「예외 수정」 배지로 구분되고, 인쇄에도 사유가 함께 찍힌다.
 *  · 지침을 고쳐도 이미 서명된 과거 기록은 바뀌지 않는다(기록마다 그날 지침값을 `gHH`로 보관).
 *  · 5-4 직책별 권한 · 대표·시설장 vs 일반직원 [내 서명] · 2-8 하루 마감 · A4 인쇄(15일/16일 두 장) 유지.
 * ──────────────────────────────────────────────────────────── */

const EMPTY: CareSheet = {}

/** 자세별 색 — 지침 띠·배지·칸에 같은 색을 쓴다(한눈에 자세가 읽히게) */
const POS_STYLE: Record<string, { bar: string; chip: string; solid: string }> = {
  '1': { bar: 'bg-accent-400', chip: 'border-accent-300 bg-accent-50 text-accent-800', solid: 'bg-accent-500' },
  '2': { bar: 'bg-violet-400', chip: 'border-violet-300 bg-violet-50 text-violet-800', solid: 'bg-violet-500' },
  '3': { bar: 'bg-warn-400', chip: 'border-warn-300 bg-warn-50 text-warn-800', solid: 'bg-warn-500' },
  '4': { bar: 'bg-hq-400', chip: 'border-hq-300 bg-hq-50 text-hq-800', solid: 'bg-hq-500' },
  '5': { bar: 'bg-brand-400', chip: 'border-brand-300 bg-brand-50 text-brand-800', solid: 'bg-brand-500' },
  '6': { bar: 'bg-ink-400', chip: 'border-ink-300 bg-ink-100 text-ink-800', solid: 'bg-ink-500' },
}
const styleOf = (code?: string) => POS_STYLE[code ?? ''] ?? { bar: 'bg-ink-200', chip: 'border-ink-200 bg-ink-50 text-ink-600', solid: 'bg-ink-300' }

/** 인쇄용 자세 이름 — 실물 지침표와 같은 표기(③(왼쪽)측위 · ④(오른쪽)측위) */
const PRINT_POS: Record<string, string> = {
  '1': '①앙와위',
  '2': '②복위',
  '3': '③(왼쪽)측위',
  '4': '④(오른쪽)측위',
  '5': '⑤(반)좌위',
  '6': '⑥기타',
}

function PoseTag({ code, size = 'md', ghost = false }: { code: string; size?: 'sm' | 'md' | 'lg'; ghost?: boolean }) {
  if (!code) return <span className="text-[12px] text-ink-400">—</span>
  const st = styleOf(code)
  const pad = size === 'lg' ? 'px-2 py-[3px] text-[15px]' : size === 'sm' ? 'px-1.5 py-[1px] text-[11.5px]' : 'px-2 py-[2px] text-[13px]'
  return (
    <span
      className={cn(
        'inline-flex items-baseline gap-1 whitespace-nowrap rounded-md border font-bold leading-tight',
        pad,
        ghost ? 'border-dashed border-ink-300 bg-white/70 text-ink-500' : st.chip,
      )}
    >
      <span>{posShort(code)}</span>
      <span className="font-semibold">{posLabel(code)}</span>
    </span>
  )
}

/** 지침 띠 — 19시간대를 24시간 폭에 비례해 색으로 늘어놓는다 */
function GuideBand({ codes, className }: { codes: (h: string) => string; className?: string }) {
  return (
    <div className={cn('flex h-3 w-full overflow-hidden rounded-md border border-ink-200 bg-white', className)}>
      {ALL_HOURS.map((h) => (
        <span
          key={`gb-${h}`}
          title={`${h}시 — ${posLabel(codes(h)) || '지침 없음'}`}
          className={cn('h-full flex-1 border-r border-white/70 last:border-r-0', styleOf(codes(h)).bar)}
        />
      ))}
    </div>
  )
}

type RowState = 'future' | 'pending' | 'unsigned' | 'done' | 'exception' | 'none'

const STATE_BADGE: Record<RowState, { text: string; tone: 'gray' | 'brand' | 'warn' | 'danger' | 'blue' | 'violet' }> = {
  future: { text: '예정', tone: 'gray' },
  pending: { text: '서명 대기', tone: 'warn' },
  unsigned: { text: '실시·서명 전', tone: 'warn' },
  done: { text: '실시', tone: 'brand' },
  exception: { text: '예외 수정', tone: 'violet' },
  none: { text: '미기록', tone: 'gray' },
}

export function CarePositionPage() {
  const { state, rid, update, setFlash, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const today = todayISO()
  const now = nowTime()
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }))
  const [half, setHalf] = useState<1 | 2>(() => (Number(today.slice(8)) > 15 ? 2 : 1))
  const [view, setView] = useState<'day' | 'month'>('day')
  const [dayDate, setDayDate] = useState(today)
  const [pick, setPick] = useState('3')
  const [guideOpen, setGuideOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [excEdit, setExcEdit] = useState<{ slot: PosSlot; hour: string; code: string; reason: string } | null>(null)
  const [pad, setPad] = useState<{ date: string; hours: string[]; after?: () => void } | null>(null)
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(`${rid}|${ym.y}-${ym.m}|${half}`, editing, gate.cancel)

  const me = state.staff.find((s) => s.id === state.session?.userId)
  const guide = guideOf(state, rid)
  const month = `${ym.y}-${String(ym.m).padStart(2, '0')}`
  const all = useMemo(() => monthDates(ym.y, ym.m), [ym.y, ym.m])
  const days = all.filter((d) => (half === 1 ? Number(d.slice(8)) <= 15 : Number(d.slice(8)) >= 16))
  const sheetOfDate = (date: string): CareSheet => state.carePosition?.[`${rid}|${date}`] ?? EMPTY
  const hasData = all.some((d) => Object.keys(sheetOfDate(d)).length > 0)
  const acc = docAction(state, 'care-position', hasData, resident.staffId)
  const status = positionStatus(state, rid, today, now)
  const since = positionSince(state, rid)
  const pressureSite =
    state.nurseWeek?.[`${rid}|${startOfWeek(today)}`]?.pressure?.site || state.careStatus?.[rid]?.pressureSite || ''
  const isManager = !!me && (hasRole(me, '대표') || hasRole(me, '시설장'))
  /* 실시 확인·서명은 그 시간에 실제로 제공한 종사자가 한다 — 5-4에서 이 기록의 서명 권한을 가진
   * 직책(요양보호사 등)이면 담당자가 아니어도 서명할 수 있다(누가 했는지 서명·실시자로 남는다).
   * 지침 등록·수정은 담당자·관리자만. */
  const canRecord = acc.canWrite || acc.canEdit || (acc.perm.view && acc.canSign)
  const canGuide = isManager || acc.canWrite || acc.canEdit

  const writerName = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? ''

  /* ── 월간 표 손으로 찍기(기존 방식 유지) ── */
  const patch = (date: string, fn: (s: CareSheet) => void) =>
    update((s) => {
      const k = `${rid}|${date}`
      const cur = s.carePosition?.[k] ?? {}
      const next: CareSheet = { ...cur }
      fn(next)
      if (!s.carePosition) s.carePosition = {}
      s.carePosition[k] = next
    })
  const touch = () => {
    if (!editing) {
      if (!acc.canWrite && !acc.canEdit) {
        setFlash(acc.lockReason)
        return false
      }
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 체위를 찍은 뒤 [저장]을 누르세요.')
    }
    return true
  }
  const stamp = (date: string, hour: string) => {
    if (date > today) {
      setFlash('미래 날짜는 지침 예정표만 볼 수 있습니다 — 실시 기록은 그날이 되어야 합니다.')
      return
    }
    if (!touch()) return
    const key = `h${hour}`
    const cur = sheetOfDate(date)[key] ?? ''
    const g = guideCodeAt(guide, hour)
    patch(date, (s) => {
      if (cur === pick) {
        delete s[key]
        delete s[`w${hour}`]
        delete s[`x${hour}`]
        delete s[`g${hour}`]
      } else {
        s[key] = pick
        s[`w${hour}`] = state.session?.userId ?? ''
        if (g) s[`g${hour}`] = g
      }
    })
  }

  /* ── 지침대로 실시 확인 + 내 서명 ── */
  const putSigns = async (date: string, hours: string[], dataUrl: string, meta: { signedAt: string; device: string }) => {
    if (!me) return
    const small = await shrinkDataUrl(dataUrl, 120)
    update((d) => {
      hours.forEach((hh) => {
        const scope = `${rid}|${date}|${hh}`
        const base = `care-position|${scope}|staff`
        const existing = Object.values(d.docSigns ?? {}).filter(
          (s) => s.docKey === 'care-position' && s.scope === scope && (!s.cell || s.cell === 'staff'),
        )
        if (existing.some((s) => s.staffId === me.id)) return
        let key = base
        if (existing.length) {
          let n = 1
          while (d.docSigns[`${base}#${n}`]) n += 1
          key = `${base}#${n}`
        }
        d.docSigns[key] = {
          key,
          docKey: 'care-position',
          docNo: '2-6',
          docTitle: '체위변경기록',
          scope,
          cell: 'staff',
          staffId: me.id,
          name: me.name,
          role: rolesTextOf(me),
          phone: me.phone ?? '',
          dataUrl: small,
          signedAt: meta.signedAt,
          device: meta.device,
          source: 'registered',
          snapshot: `체위변경기록 · ${resident.name} · ${date.replace(/-/g, '.')} · ${hh}시`,
          seq: existing.length + 1,
        }
      })
    })
  }

  /** 등록 서명이 있으면 바로 날인, 없으면 휴대폰 서명판을 한 번 띄운다 */
  const withSignature = (date: string, hours: string[], after?: () => void) => {
    const mine = me ? state.signatures?.[`staff:${me.id}`] : undefined
    if (mine?.dataUrl) {
      void putSigns(date, hours, mine.dataUrl, { signedAt: new Date().toISOString(), device: `등록 서명 자동 날인 · ${deviceSummary()}` })
      after?.()
      return
    }
    setPad({ date, hours, after })
  }

  const guardDay = (date: string) => {
    if (date > today) {
      setFlash('미래 날짜는 지침 예정표만 볼 수 있습니다 — 실시 확인·서명은 그날이 되어야 합니다.')
      return false
    }
    if (!canRecord) {
      setFlash(acc.lockReason)
      return false
    }
    if (!isManager && me && dutyOf(state, me.id, date) === false) {
      setFlash('그날 근무(5-2 근무일정표)가 아닙니다 — 기록은 그날 근무자가 남깁니다. (대표·시설장은 확인 후 서명할 수 있습니다)')
      return false
    }
    return true
  }

  /** 지침대로 실시 확인 — 지난 시간대는 지침값을 기록으로 채우고 서명까지 한 번에 */
  const confirmSlot = (date: string, slot: PosSlot, code?: string, reason?: string) => {
    if (!guardDay(date)) return
    const due = dueHoursOf(date, today, now).filter((h) => slot.hours.includes(h))
    if (!due.length) {
      setFlash('아직 그 시간대가 되지 않았습니다 — 시간이 지나면 서명할 수 있습니다.')
      return
    }
    if (!canRecord) return
    const open = due.filter((h) => !recordedCode(state, rid, date, h))
    if (!open.length && !code && !reason) {
      withSignature(date, due.filter((h) => positionSignCount(state, rid, date, h) === 0))
      setFlash(`${slot.label} — 이미 실시로 적혀 있습니다. 서명만 남깁니다.`)
      return
    }
    update((s) => {
      const k = `${rid}|${date}`
      if (!s.carePosition) s.carePosition = {}
      const cur = s.carePosition[k] ?? {}
      const next: CareSheet = { ...cur }
      due.forEach((h) => {
        const g = guideCodeAt(guide, h)
        const v = code ?? g
        if (!v) return
        next[`h${h}`] = v
        next[`w${h}`] = me?.id ?? ''
        if (g) next[`g${h}`] = g
        if (reason) next[`x${h}`] = reason
        else delete next[`x${h}`]
      })
      s.carePosition[k] = next
    })
    if (acc.canSign) withSignature(date, due.filter((h) => positionSignCount(state, rid, date, h) === 0))
    setFlash(
      `${slot.label} — ${code ? '예외 자세로 기록하고' : '지침대로 실시 확인하고'} ${acc.canSign ? '내 서명을 남겼습니다.' : '기록했습니다(서명 권한 없음).'}`,
    )
  }

  const confirmDay = () => {
    const date = dayDate
    if (!guardDay(date)) return
    const due = dueHoursOf(date, today, now)
    const open = due.filter((h) => !recordedCode(state, rid, date, h) && guideCodeAt(guide, h))
    if (!open.length) {
      setFlash('지금까지 시간대가 모두 실시로 적혀 있습니다. 빠진 서명만 남깁니다.')
      withSignature(date, due.filter((h) => positionSignCount(state, rid, date, h) === 0))
      return
    }
    update((s) => {
      const k = `${rid}|${date}`
      if (!s.carePosition) s.carePosition = {}
      const cur = s.carePosition[k] ?? {}
      const next: CareSheet = { ...cur }
      open.forEach((h) => {
        const g = guideCodeAt(guide, h)
        next[`h${h}`] = g
        next[`w${h}`] = me?.id ?? ''
        next[`g${h}`] = g
        delete next[`x${h}`]
      })
      s.carePosition[k] = next
    })
    if (acc.canSign) withSignature(date, due.filter((h) => positionSignCount(state, rid, date, h) === 0))
    setFlash(
      `${date.replace(/-/g, '.')} — 지금까지 ${open.length}개 시간대를 지침대로 실시 확인했습니다.${acc.canSign ? ' (내 서명 포함)' : ''}`,
    )
  }

  /* ── 하루치 요약 ── */
  const dayHours = dueHoursOf(dayDate, today, now)
  const dayStats = useMemo(() => {
    let done = 0
    let exc = 0
    let wait = 0
    let planned = 0
    dayHours.forEach((h) => {
      const st = hourState(state, rid, dayDate, h, today, now)
      if (st === 'done') done += 1
      else if (st === 'exception') {
        done += 1
        exc += 1
      } else if (st === 'pending' || st === 'unsigned') wait += 1
      else if (st === 'future') planned += 1
    })
    return { total: dayHours.length, done, exc, wait, planned }
  }, [state, rid, dayDate, today, now, dayHours])

  /* ── 인쇄(월간 2장) ── */
  const doPrint = () => {
    /* 하루 화면에서 다른 달을 보고 있으면 그 달을 인쇄한다 */
    const py = view === 'day' ? Number(dayDate.slice(0, 4)) : ym.y
    const pm = view === 'day' ? Number(dayDate.slice(5, 7)) : ym.m
    const monthDatesOf = view === 'day' ? monthDates(py, pm) : all
    const halves: { from: number; to: number; dates: string[] }[] = [
      { from: 1, to: 15, dates: monthDatesOf.slice(0, 15) },
      { from: 16, to: daysInMonth(py, pm), dates: monthDatesOf.slice(15) },
    ]
    printDoc(
      <>
        {halves.map((h) => {
          const notes: string[] = []
          h.dates.forEach((d) => {
            ALL_HOURS.forEach((hh) => {
              const ex = exceptionReason(state, rid, d, hh)
              if (ex) notes.push(`${Number(d.slice(8))}일 ${hh}시 ${posShort(recordedCode(state, rid, d, hh))} — ${ex}`)
            })
          })
          return (
            <PrintPage
              key={`pt-${h.from}`}
              title={`(${pm}월) 체위변경기록`}
              sub={`${resident.name} · ${resident.grade} · ${py}.${pm}.${h.from} ~ ${pm}.${h.to}`}
              wide
              approvalNode={<PrintApproval staffSign={findDocSign(state, 'care-position', `${rid}|${month}`, 'staff')} />}
              approval="top"
            >
              <table className="w-full border-collapse text-[8px]">
                <tbody>
                  <tr>
                    <th className="w-[62px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">수급자 명</th>
                    <td className="border border-neutral-500 px-1 py-[2px]">{resident.name}</td>
                    <th className="w-[34px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">성별</th>
                    <td className="w-[38px] border border-neutral-500 px-1 py-[2px]">{resident.gender}</td>
                    <th className="w-[34px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">나이</th>
                    <td className="w-[38px] border border-neutral-500 px-1 py-[2px]">{ageOf(resident.birth)}</td>
                    <th className="w-[34px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">등급</th>
                    <td className="w-[52px] border border-neutral-500 px-1 py-[2px]">{resident.grade}</td>
                    <th className="w-[58px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">체위구분</th>
                    <td className="border border-neutral-500 px-1 py-[2px]">{since ? '체위변경 대상' : '대상 아님'}</td>
                    <th className="w-[58px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-left font-bold">욕창위치</th>
                    <td className="border border-neutral-500 px-1 py-[2px]">{pressureSite || '없음'}</td>
                  </tr>
                  <tr>
                    <td colSpan={31} className="border border-neutral-500 px-1 py-[2px] text-[7px] leading-relaxed">
                      자세① 앙와위 ・ 자세② 복위 ・ 자세③ 좌측위(왼쪽) ・ 자세④ 우측위(오른쪽) ・ 자세⑤ (반)좌위 ・ 자세⑥ 기타
                      {guide ? ` ・ ※ 체위변경 지침(${guide.updatedAt?.slice(0, 10) ?? ''} 등록)에 따라 실시하고 확인·서명함` : ''}
                    </td>
                  </tr>
                </tbody>
              </table>
              <table className="mt-1 w-full table-fixed border-collapse text-[7.5px]">
                <thead>
                  <tr>
                    <th rowSpan={2} className="w-[30px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">시간</th>
                    {h.dates.map((d) => (
                      <th key={`ph-${d}`} colSpan={2} className="border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center font-bold">
                        {Number(d.slice(8))} ({DOW[dowIdx(d)]})
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {h.dates.map((d) => (
                      <Fragment key={`pd-${d}`}>
                        <th className="w-[15px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center text-[5.5px] font-medium">체위</th>
                        <th className="w-[30px] border border-neutral-500 bg-neutral-100 px-0 py-[1px] text-center text-[5.5px] font-medium">서명</th>
                      </Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ALL_HOURS.map((hh) => (
                    <tr key={`ph-r-${hh}`}>
                      <th className="border border-neutral-500 bg-neutral-100 px-0 py-0 text-center text-[6.5px] font-medium">{hh}시</th>
                      {h.dates.map((d) => {
                        const sh = sheetOfDate(d)
                        const code = sh[`h${hh}`] ?? ''
                        const ex = (sh[`x${hh}`] ?? '').trim()
                        return (
                          <Fragment key={`pc-${d}-${hh}`}>
                            <td className={cn('border border-neutral-500 px-0 py-0 text-center leading-[1.05]', ex && 'bg-neutral-100')}>
                              <span className="font-bold">{posShort(code)}</span>
                              {ex ? <span className="text-[5px] align-super">※</span> : null}
                            </td>
                            <td className="border border-neutral-500 px-0 py-0 text-center text-[5px] leading-[1.05] text-neutral-600">
                              {recordSigners(state, 'care-position', `${rid}|${d}|${hh}`).length ? (
                                <SignerMarks signers={recordSigners(state, 'care-position', `${rid}|${d}|${hh}`)} height={8} showName={false} />
                              ) : null}
                            </td>
                          </Fragment>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {notes.length ? (
                <div className="mt-1 border-t border-neutral-400 pt-[2px] text-[7px] leading-snug">
                  <b>※ 예외 시간대</b> — {notes.join(' / ')}
                </div>
              ) : null}
              <div className="mt-1 flex justify-between text-[7px] text-neutral-500">
                <span>■ 아름다운요양원 요양기록지(2026) 「(월) 체위변경기록」 양식 준용{guide ? ' · 체위변경 지침 연동' : ''}</span>
                <span>
                  {py}.{String(pm).padStart(2, '0')}.{h.from} ~ {pm}.{h.to}
                </span>
              </div>
            </PrintPage>
          )
        })}
      </>,
    )
  }

  /* ── 하루 상세 행 데이터 ── */
  const rows = POS_SLOTS.map((slot) => {
    const g = guide?.slots?.[slot.key] ?? ''
    const due = dueHoursOf(dayDate, today, now).filter((h) => slot.hours.includes(h))
    const codes = slot.hours.map((h) => recordedCode(state, rid, dayDate, h))
    const reasons = slot.hours.map((h) => exceptionReason(state, rid, dayDate, h))
    const signed = slot.hours.map((h) => positionSignCount(state, rid, dayDate, h) > 0)
    const st = slotState(state, rid, dayDate, slot, today, now)
    const dueCodes = slot.hours.map((h, i) => (due.includes(h) ? codes[i] : '')).filter(Boolean)
    const dueReasons = slot.hours.map((h, i) => (due.includes(h) ? reasons[i] : '')).filter(Boolean)
    const dueSigned = slot.hours.map((h, i) => (due.includes(h) ? signed[i] : true))
    const anyEx = dueReasons.length > 0 || st.state === 'exception'
    const allDone = due.length > 0 && dueCodes.length === due.length && dueSigned.every(Boolean)
    const rowState: RowState =
      dayDate > today || due.length === 0
        ? 'future'
        : !g && !dueCodes.length
          ? 'none'
          : anyEx
            ? 'exception'
            : allDone
              ? 'done'
              : dueCodes.length === due.length
                ? 'unsigned'
                : 'pending'
    const shown = dueCodes.length ? dueCodes : codes.filter(Boolean)
    const uniq = Array.from(new Set(shown))
    return { slot, g, due, codes, reasons, rowState, shown, uniq, dueReasons }
  })

  const pendingHours = dayStats.wait
  const guideHours = guideHoursByCode(guide)

  return (
    <>
      <PageHead
        no="2-6"
        title="체위변경기록"
        sign={false}
        desc="어르신별 「체위변경 지침」을 한 번 등록해 두면, 같은 시간대는 같은 자세로 자동 채워집니다. 종사자는 [✓ 지침대로 실시 · 내 서명]만 누르고, 외진·목욕·컨디션 같은 예외가 있던 시간대만 자세와 사유를 고칩니다. 미래 날짜는 예정표만 보이고 서명은 잠깁니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 기록지 2장 출력
          </Btn>
        }
      />

      {/* 지침 줄 — [수급자별 지침 설정] · [체위변경 매뉴얼] · 보기 전환 */}
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200/70 bg-brand-50/50 px-3 py-2">
        <button
          type="button"
          onClick={() => {
            if (!canGuide) {
              setFlash(acc.lockReason)
              return
            }
            setGuideOpen(true)
          }}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border-2 border-brand-600 bg-white px-2.5 text-[12.5px] font-bold text-brand-800 shadow-[0_1px_0_rgba(3,199,90,0.15)] transition hover:bg-brand-50"
        >
          <span className="text-[14px]">📋</span> 수급자별 지침 설정
        </button>
        <button
          type="button"
          onClick={() => setManualOpen(true)}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border-2 border-slate-500 bg-white px-2.5 text-[12.5px] font-bold text-ink-800 transition hover:border-brand-600 hover:text-brand-800"
        >
          <span className="text-[14px]">📖</span> 체위변경 매뉴얼
        </button>
        <span className="order-3 min-w-0 basis-full text-[12.5px] font-semibold text-ink-700 md:order-none md:basis-0 md:flex-1 md:truncate">
          {guide ? (
            <>
              <b className="text-brand-800">지침 적용 중</b> · {writerName(guide.updatedBy) || '—'} {guide.updatedAt?.slice(0, 16) ?? ''}
              {guide.note ? <span className="ml-1 text-ink-600">· {guide.note}</span> : null}
            </>
          ) : (
            <span className="text-warn-800">지침 미등록 — [수급자별 지침 설정]에서 [표준 지침 불러오기] 한 번이면 됩니다.</span>
          )}
        </span>
        <div className="order-2 ml-auto flex shrink-0 items-center gap-1 rounded-lg bg-white p-0.5 shadow-[inset_0_0_0_1px_rgba(16,17,20,0.08)] md:order-none md:ml-0">
          {(['day', 'month'] as const).map((v) => (
            <button
              key={`view-${v}`}
              type="button"
              onClick={() => {
                setView(v)
                /* 달을 넘나들며 봤을 때 보기 전환이 같은 곳을 가리키게 달을 맞춘다 */
                if (v === 'month') setYm({ y: Number(dayDate.slice(0, 4)), m: Number(dayDate.slice(5, 7)) })
              }}
              aria-pressed={view === v}
              className={cn(
                'rounded-md px-2.5 py-1 text-[12.5px] font-bold transition',
                view === v ? 'bg-brand-600 text-white' : 'text-ink-700 hover:text-ink-900',
              )}
            >
              {v === 'day' ? '오늘·하루 확인' : '월간 표'}
            </button>
          ))}
        </div>
      </div>

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 아래 같은 자리 */}
      <PeriodBar
        label={view === 'day' ? '일자' : '월간'}
        right={
          <>
            <Badge tone="brand">
              {resident.name} · {resident.grade}
            </Badge>
            {view === 'day' ? (
              <Badge tone={dayStats.wait ? 'warn' : 'brand'}>
                {dayDate > today ? `예정 ${Object.keys(guide?.slots ?? {}).length}구간` : `확인 ${dayStats.done}/${dayStats.total}`}
              </Badge>
            ) : (
              <Badge tone={stat_rate(state, rid, all, today, since) >= 90 ? 'brand' : 'warn'}>
                이번 달 {stat_rate(state, rid, all, today, since)}%
              </Badge>
            )}
            <span className="text-[12px] font-semibold text-ink-700">
              {since ? `대상 ${since.since ? since.since.slice(5).replace('-', '.') + '부터' : '지침 등록'} · ${since.source}` : '체위변경 대상 아님'}
            </span>
          </>
        }
      >
        {view === 'day' ? (
          <PeriodNav
            text={`${dayDate.replace(/-/g, '.')} (${DOW[dowIdx(dayDate)]})`}
            onPrev={() => setDayDate(addDay(dayDate, -1))}
            onNext={() => setDayDate(addDay(dayDate, 1))}
            onCurrent={() => {
              setDayDate(today)
              setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) })
            }}
            currentLabel="오늘"
            isCurrent={dayDate === today}
            prevLabel="전날"
            nextLabel="다음 날"
            currentTitle="오늘로 이동"
            jump={{ mode: 'day', value: dayDate, onPick: (v) => setDayDate(v) }}
          />
        ) : (
          <PeriodNav
            text={`${ym.y}년 ${ym.m}월`}
            onPrev={() => setYm((v) => (v.m === 1 ? { y: v.y - 1, m: 12 } : { ...v, m: v.m - 1 }))}
            onNext={() => setYm((v) => (v.m === 12 ? { y: v.y + 1, m: 1 } : { ...v, m: v.m + 1 }))}
            onCurrent={() => {
              setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) })
              setHalf(Number(today.slice(8)) > 15 ? 2 : 1)
            }}
            currentLabel="이번 달"
            isCurrent={month === today.slice(0, 7)}
            prevLabel="이전 달"
            nextLabel="다음 달"
            currentTitle="이번 달로 이동"
            jump={{ mode: 'month', value: month, onPick: (v) => setYm({ y: Number(v.slice(0, 4)), m: Number(v.slice(5, 7)) }) }}
          />
        )}
      </PeriodBar>

      {status && status.level !== 0 && status.level !== 3 ? (
        <div className="mb-3">
          <PositionLinkBanner target={status} />
        </div>
      ) : since ? (
        <div className="mb-3 rounded-xl border border-brand-200/70 bg-brand-50/50 px-3.5 py-2 text-[13px] text-brand-800">
          <b className="font-bold">{since.source} 연동</b> — {since.since ? `${since.since}부터` : '지침 등록일부터'} 체위변경 대상자입니다. 오늘 회차{' '}
          {status?.done.length ?? 0}/{status?.due.length ?? 0}회 기록됨
          {status && status.missing.length ? ` · 남은 회차 ${status.missing.map((h) => `${h}시`).join(', ')}` : ' · 오늘 회차 완료'}
        </div>
      ) : null}

      {view === 'day' ? (
        <Card className="mb-3">
          {/* 하루 머리 — 수급자 · 지침 띠 · 일괄 확인 */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-100 bg-ink-50/60 px-3 py-2 text-[12.5px] text-ink-700 sm:px-4">
            <span>
              <b className="font-bold text-ink-900">수급자</b> {resident.name}
            </span>
            <span>
              <b className="font-bold text-ink-900">성별</b> {resident.gender}
            </span>
            <span>
              <b className="font-bold text-ink-900">나이</b> {ageOf(resident.birth)}세
            </span>
            <span>
              <b className="font-bold text-ink-900">등급</b> {resident.grade}
            </span>
            <span>
              <b className="font-bold text-ink-900">욕창위치</b> {pressureSite || '없음'}
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-x-2 gap-y-1">
              {POS_CODES.map((p) => (
                <span key={`lg-${p.code}`} className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className={cn('inline-block h-2.5 w-2.5 rounded-sm', styleOf(p.code).solid)} />
                  <b className="text-ink-800">
                    {p.short} {p.label}
                  </b>
                </span>
              ))}
            </span>
          </div>

          <div className="border-b border-ink-100 px-3 py-2 sm:px-4">
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-[12px] font-bold text-ink-700">지침</span>
              {guide ? (
                <GuideBand codes={(h) => guideCodeAt(guide, h)} className="min-w-0 flex-1" />
              ) : (
                <span className="text-[12.5px] text-ink-500">지침을 등록하면 여기에 24시간 자세 띠가 보입니다.</span>
              )}
              <span className="shrink-0 text-[11.5px] font-semibold text-ink-600">06시 → 24시 → 05시</span>
            </div>
          </div>

          {/* 일괄 확인 줄 */}
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50/40 px-3 py-2.5 sm:px-4">
            {dayDate > today ? (
              <div className="flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-ink-700">
                <Icon.alert className="h-4 w-4 text-ink-500" />
                미래 날짜입니다 — 지침 예정표만 보이고, 실시 확인·서명은 그날이 되어야 열립니다.
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={confirmDay}
                  disabled={!guide || !canRecord}
                  className={cn(
                    'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border-2 px-3 text-[13.5px] font-bold transition',
                    guide && canRecord
                      ? 'border-brand-700 bg-brand-600 text-white shadow-[0_1px_0_rgba(1,94,43,0.35)] hover:bg-brand-700'
                      : 'cursor-not-allowed border-ink-200 bg-ink-100 text-ink-500',
                  )}
                  title={guide ? '지금까지 지난 시간대를 지침대로 실시 확인하고 내 서명을 남깁니다' : '먼저 수급자별 지침을 등록하세요'}
                >
                  <Icon.check className="h-4 w-4" /> 지침대로 실시 · 내 서명
                </button>
                <span className="text-[12px] font-semibold text-ink-700">
                  {guide
                    ? pendingHours
                      ? `지금(${now})까지 ${pendingHours}개 시간대가 서명 대기입니다 — 버튼 한 번이면 지침대로 채우고 서명합니다.`
                      : '지금까지 시간대가 모두 확인되었습니다.'
                    : '지침을 먼저 등록해야 자동 채움이 됩니다.'}
                </span>
              </>
            )}
            <span className="ml-auto flex items-center gap-1.5">
              <Badge tone="brand">실시 {dayStats.done - dayStats.exc}</Badge>
              <Badge tone="violet">예외 {dayStats.exc}</Badge>
              <Badge tone="warn">대기 {dayStats.wait}</Badge>
            </span>
          </div>

          {/* PC·태블릿 — 시간대별 한 줄 */}
          <div className="hidden md:block">
            <div className="grid grid-cols-[112px_1.05fr_1.05fr_104px_1fr_92px] items-center gap-2 border-b border-ink-100 bg-ink-50 px-3 py-1.5 text-[11.5px] font-bold text-ink-700 sm:px-4">
              <span>시간대</span>
              <span>지침 (기본값)</span>
              <span>실시 기록</span>
              <span>상태</span>
              <span>서명</span>
              <span className="text-right">예외</span>
            </div>
            {rows.map((r) => {
              const b = STATE_BADGE[r.rowState]
              return (
                <div
                  key={`drow-${r.slot.key}`}
                  data-slot={r.slot.key}
                  data-slot-state={r.rowState}
                  className={cn(
                    'grid grid-cols-[112px_1.05fr_1.05fr_104px_1fr_92px] items-center gap-2 border-b border-ink-100 px-3 py-1.5 last:border-b-0 sm:px-4',
                    r.rowState === 'future' && 'bg-ink-50/40',
                    r.rowState === 'exception' && 'bg-violet-50/40',
                    r.g === '' && 'opacity-90',
                  )}
                >
                  <span className="num text-[12.5px] font-bold text-ink-800">{r.slot.label}</span>
                  <span>
                    {r.g ? <PoseTag code={r.g} ghost={r.rowState === 'future' || r.rowState === 'pending'} /> : <span className="text-[12px] text-ink-400">지침 없음</span>}
                  </span>
                  <span className="flex flex-wrap items-center gap-1">
                    {r.shown.length ? (
                      r.uniq.length === 1 ? (
                        <PoseTag code={r.uniq[0]} />
                      ) : (
                        r.slot.hours.map((h, i) => (r.codes[i] ? <span key={`dv-${h}`} className="text-[11.5px] font-semibold text-ink-700">{`${h}시 `}<PoseTag code={r.codes[i]} size="sm" /></span> : null))
                      )
                    ) : (
                      <span className="text-[12px] text-ink-400">—</span>
                    )}
                    {r.dueReasons.length ? (
                      <span className="text-[11.5px] font-semibold text-violet-800">{r.dueReasons.join(' / ')}</span>
                    ) : null}
                  </span>
                  <span>
                    <Badge tone={b.tone}>{b.text}</Badge>
                  </span>
                  <span className="flex flex-wrap items-center gap-1">
                    {r.due.length ? (
                      r.slot.hours
                        .filter((h) => r.due.includes(h))
                        .map((h) => {
                          const signers = recordSigners(state, 'care-position', `${rid}|${dayDate}|${h}`)
                          return (
                            <span key={`ds-${h}`} className="inline-flex items-center gap-1">
                              {r.slot.hours.length > 1 ? <span className="num text-[10.5px] text-ink-600">{h}시</span> : null}
                              {signers.length ? (
                                <SignerMarks signers={signers} height={17} showName />
                              ) : dayDate > today ? (
                                <span className="text-[11px] text-ink-400">잠김</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => confirmSlot(dayDate, r.slot)}
                                  className="rounded-md border border-dashed border-brand-400 bg-white px-1.5 py-[2px] text-[11px] font-bold text-brand-700 transition hover:bg-brand-50"
                                >
                                  서명
                                </button>
                              )}
                            </span>
                          )
                        })
                    ) : (
                      <span className="text-[11px] text-ink-400">—</span>
                    )}
                  </span>
                  <span className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (dayDate > today) {
                          setFlash('미래 날짜는 예외를 넣을 수 없습니다. 그날이 되어 기록하세요.')
                          return
                        }
                        if (!canRecord) {
                          setFlash(acc.lockReason)
                          return
                        }
                        setExcEdit({ slot: r.slot, hour: r.due[0] ?? r.slot.hours[0], code: r.uniq[0] || r.g || '1', reason: r.dueReasons[0] ?? '' })
                      }}
                      className={cn(
                        'inline-flex min-h-[26px] items-center gap-1 rounded-md border px-1.5 text-[11.5px] font-bold transition',
                        r.rowState === 'exception'
                          ? 'border-violet-400 bg-violet-50 text-violet-800 hover:bg-violet-100'
                          : 'border-ink-300 bg-white text-ink-700 hover:border-brand-500 hover:text-brand-800',
                      )}
                      title="외진·목욕·식사·컨디션 등으로 자세를 바꾼 시간대를 기록합니다"
                    >
                      <Icon.pen className="h-3 w-3" /> {r.rowState === 'exception' ? '고치기' : '예외'}
                    </button>
                  </span>
                </div>
              )
            })}
          </div>

          {/* 모바일 — 한 시간대씩 카드 */}
          <div className="md:hidden">
            {rows.map((r) => {
              const b = STATE_BADGE[r.rowState]
              return (
                <div
                  key={`mrow-${r.slot.key}`}
                  data-slot={r.slot.key}
                  data-slot-state={r.rowState}
                  className={cn('border-b border-ink-100 px-3 py-2 last:border-b-0', r.rowState === 'exception' && 'bg-violet-50/40')}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="num text-[12.5px] font-bold text-ink-800">{r.slot.label}</span>
                    <Badge tone={b.tone}>{b.text}</Badge>
                    <button
                      type="button"
                      onClick={() => {
                        if (dayDate > today) {
                          setFlash('미래 날짜는 예외를 넣을 수 없습니다.')
                          return
                        }
                        if (!canRecord) {
                          setFlash(acc.lockReason)
                          return
                        }
                        setExcEdit({ slot: r.slot, hour: r.due[0] ?? r.slot.hours[0], code: r.uniq[0] || r.g || '1', reason: r.dueReasons[0] ?? '' })
                      }}
                      className="ml-auto rounded-md border border-ink-300 bg-white px-1.5 py-[2px] text-[11px] font-bold text-ink-700"
                    >
                      예외
                    </button>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[11.5px] font-semibold text-ink-600">지침</span>
                    {r.g ? <PoseTag code={r.g} size="sm" ghost /> : <span className="text-[11.5px] text-ink-400">없음</span>}
                    <span className="text-[11.5px] font-semibold text-ink-600">실시</span>
                    {r.uniq.length ? <PoseTag code={r.uniq[0]} size="sm" /> : <span className="text-[11.5px] text-ink-400">—</span>}
                    {r.dueReasons.length ? <span className="text-[11px] font-semibold text-violet-800">{r.dueReasons[0]}</span> : null}
                  </div>
                  {r.due.length && dayDate <= today ? (
                    <div className="mt-1 flex items-center gap-2 border-t border-ink-100 pt-1">
                      <span className="text-[11px] font-semibold text-ink-600">서명</span>
                      {r.slot.hours
                        .filter((h) => r.due.includes(h))
                        .map((h) => {
                          const signers = recordSigners(state, 'care-position', `${rid}|${dayDate}|${h}`)
                          return (
                            <span key={`ms-${h}`} className="inline-flex items-center gap-1">
                              {signers.length ? (
                                <SignerMarks signers={signers} height={14} showName />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => confirmSlot(dayDate, r.slot)}
                                  className="rounded-md border border-brand-400 bg-white px-2 py-[3px] text-[11.5px] font-bold text-brand-700"
                                >
                                  내 서명
                                </button>
                              )}
                            </span>
                          )
                        })}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600 sm:px-4">
            · 지침은 어르신마다 한 번만 등록하면 됩니다. 시간대별 자세가 자동으로 깔리고, 종사자는 실시 확인·서명만 합니다.
            <br />· 예외 시간대는 [예외]를 눌러 자세를 바꾸고 사유(외진·목욕·식사·컨디션 등)를 남깁니다 — 인쇄에도 ※로 함께 찍힙니다.
            <br />· 미래 날짜·아직 오지 않은 시간대는 예정표만 보이고 서명이 잠깁니다(공단 평가에서 사전 일괄 작성으로 보이지 않게).
          </div>
        </Card>
      ) : (
        <>
          <DocToolbar
            editing={editing}
            hasData={hasData}
            onEdit={() => {
              if (!acc.canWrite && !acc.canEdit) {
                setFlash(acc.lockReason)
                return
              }
              gate.begin()
            }}
            onSave={() => {
              gate.save()
              setFlash('체위변경기록을 저장했습니다.')
            }}
            onCancel={() => gate.cancel()}
            canWrite={acc.canWrite}
            canEdit={acc.canEdit}
            lockReason={acc.lockReason}
            meta={
              <>
                <span>
                  {resident.name} · {resident.grade}
                </span>
                <span className="num">
                  {ym.y}.{String(ym.m).padStart(2, '0')}
                </span>
              </>
            }
          />

          <Card className="mb-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-ink-100 px-3 py-2.5 sm:px-4">
              <div className="flex items-center gap-1 rounded-lg bg-ink-50 p-0.5">
                {([1, 2] as const).map((h) => (
                  <button
                    key={`half-${h}`}
                    type="button"
                    onClick={() => setHalf(h)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[12.5px] font-bold transition',
                      half === h ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-700 hover:text-ink-800',
                    )}
                  >
                    {h === 1 ? '1~15일' : '16~31일'}
                  </button>
                ))}
              </div>
              {status && status.level !== 0 ? (
                <Badge tone={status.level === 3 ? 'brand' : 'danger'}>
                  오늘 {status.done.length}/{status.due.length}회
                </Badge>
              ) : null}
              <span className="ml-auto text-[12px] font-semibold text-ink-700">반월(1~15일 / 16~31일)로 나눠 원본처럼 적습니다 · 흐린 글씨는 지침 예정값(서명 전)</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-ink-100 px-3 py-1.5 text-[12px] text-ink-700 sm:px-4">
              {POS_CODES.map((p) => (
                <span key={`lg-m-${p.code}`} className="whitespace-nowrap">
                  <b className="text-ink-800">{p.short}</b> {p.label}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-brand-100 bg-brand-50/40 px-3 py-2 sm:px-4">
              <span className="text-[12.5px] font-bold text-brand-800">자세</span>
              {POS_CODES.map((p) => (
                <button
                  key={`pick-${p.code}`}
                  type="button"
                  onClick={() => setPick(p.code)}
                  aria-pressed={pick === p.code}
                  title={p.label}
                  className={cn(
                    'inline-flex min-h-[30px] items-center gap-1 rounded-lg border-2 px-2 text-[12px] font-bold transition',
                    pick === p.code
                      ? 'border-brand-700 bg-brand-100 text-brand-900 shadow-[inset_0_0_0_1px_rgba(2,115,52,.35)]'
                      : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:text-brand-800',
                  )}
                >
                  <span className="text-[13px]">{p.short}</span>
                  {p.label}
                </button>
              ))}
              <span className="ml-auto text-[11.5px] text-ink-600">칸을 누르면 고른 자세가 찍히고, 같은 자세를 다시 누르면 지워집니다.</span>
            </div>

            <FormGate editing={editing} hint={false}>
              <div className="freeze-tbl hidden overflow-x-auto md:block">
                <table className="w-full min-w-[900px] table-fixed border-collapse text-[11.5px]">
                  <thead>
                    <tr className="bg-ink-50 text-ink-700">
                      <th rowSpan={2} className="w-[40px] border border-ink-200 px-1 py-1 text-center font-bold">
                        시간
                      </th>
                      {days.map((d) => (
                        <th
                          key={`dh-${d}`}
                          colSpan={2}
                          className={cn(
                            'border border-ink-200 px-0 py-1 text-center font-bold',
                            d === today && 'bg-brand-100 text-brand-900',
                            dowIdx(d) >= 5 && d !== today && 'text-ink-700',
                          )}
                        >
                          <span className="num text-[12px]">{Number(d.slice(8))}</span>
                          <span className="ml-[1px] text-[10px] font-medium">{DOW[dowIdx(d)]}</span>
                        </th>
                      ))}
                    </tr>
                    <tr className="bg-ink-50 text-[10px] text-ink-700">
                      {days.map((d) => (
                        <Fragment key={`sub-${d}`}>
                          <th className="w-[20px] whitespace-nowrap border border-ink-200 px-0 py-[1px] text-center text-[8px] font-semibold">체위</th>
                          <th className="w-[46px] whitespace-nowrap border border-ink-200 px-0 py-[1px] text-center text-[8px] font-semibold">서명</th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ALL_HOURS.map((hh) => (
                      <tr key={`r-${hh}`}>
                        <th className="border border-ink-200 bg-ink-50/60 px-0 py-0 text-center text-[10.5px] font-semibold text-ink-700">{hh}시</th>
                        {days.map((d) => {
                          const sh = sheetOfDate(d)
                          const code = sh[`h${hh}`] ?? ''
                          const g = guideCodeAt(guide, hh)
                          const ex = (sh[`x${hh}`] ?? '').trim()
                          const changed = !!code && !!g && code !== g
                          return (
                            <Fragment key={`c-${d}-${hh}`}>
                              <td className={cn('border border-ink-200 p-0', d === today && 'bg-brand-50/80', ex && 'bg-violet-50')}>
                                <button
                                  type="button"
                                  onClick={() => stamp(d, hh)}
                                  title={`${Number(d.slice(8))}일 ${hh}시 — ${code ? posLabel(code) : g ? `지침 ${posLabel(g)} (서명 전)` : '미기록'}${ex ? ` · 예외: ${ex}` : ''}`}
                                  aria-label={`${Number(d.slice(8))}일 ${hh}시 체위`}
                                  className={cn(
                                    'grid h-[26px] w-full place-items-center text-[13px] font-bold transition',
                                    code ? 'text-ink-900' : g ? 'text-ink-400' : 'text-slate-500 hover:bg-brand-50',
                                  )}
                                >
                                  <span className={cn(code && (ex || changed) && 'text-violet-800')}>{posShort(code || g) || '·'}</span>
                                </button>
                              </td>
                              <td className={cn('border border-ink-200 p-0 align-middle', d === today && 'bg-brand-50/80')}>
                                <RecordSign
                                  screen="care-position"
                                  docKey="care-position"
                                  docNo="2-6"
                                  docTitle="체위변경기록"
                                  scope={`${rid}|${d}|${hh}`}
                                  date={d}
                                  snapshot={`체위변경기록 · ${resident.name} · ${d.replace(/-/g, '.')} · ${hh}시`}
                                  narrow
                                  multiple
                                  label="서명"
                                  shrink={120}
                                  className="py-[1px]"
                                />
                              </td>
                            </Fragment>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden">
                <div className="flex gap-1 overflow-x-auto border-b border-ink-100 px-2 py-2">
                  {days.map((d) => (
                    <button
                      key={`mchip-${d}`}
                      type="button"
                      onClick={() => {
                        setDayDate(d)
                        setView('day')
                      }}
                      className={cn(
                        'num shrink-0 rounded-lg border px-2 py-1 text-[12px] font-bold',
                        d === today ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-800',
                      )}
                    >
                      {Number(d.slice(8))}({DOW[dowIdx(d)]})
                    </button>
                  ))}
                </div>
                <div className="px-3 py-3 text-[12.5px] leading-relaxed text-ink-700">
                  폰에서는 <b>[오늘·하루 확인]</b> 화면에서 시간대별로 지침 자세를 확인하고 서명합니다. 위에서 날짜를 누르면 그 날 하루 화면으로 열립니다.
                </div>
              </div>
            </FormGate>

            <div className="grid grid-cols-2 gap-2 border-t border-ink-100 px-3 py-2.5 sm:grid-cols-4 sm:px-4">
              <StatBox label="대상 일수" value={`${stat_month(state, rid, all, today, since).perDays}`} unit="일" />
              <StatBox label="기록한 날" value={`${stat_month(state, rid, all, today, since).doneDays}`} unit="일" tone="brand" />
              <StatBox
                label="회차 기록"
                value={`${stat_month(state, rid, all, today, since).filled}/${stat_month(state, rid, all, today, since).slots}`}
                unit="회"
                tone={stat_month(state, rid, all, today, since).rate >= 90 ? 'brand' : 'warn'}
              />
              <StatBox label="부족한 날" value={`${stat_month(state, rid, all, today, since).gapDays}`} unit="일" tone={stat_month(state, rid, all, today, since).gapDays ? 'warn' : 'gray'} />
            </div>
            <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
              · 2시간 간격({POS_HOURS.map((h) => `${h}시`).join('·')}) 회차를 기준으로 오늘 빠진 회차를 셉니다. 체위를 찍으면 알람이 바로 해소됩니다.
              <br />· 흐린 글씨(①·③ …)는 그날의 지침 예정값입니다 — 아직 서명 전이라 실시 기록이 아닙니다.
            </div>
          </Card>

          <EditFooterBar
            editing={editing}
            onSave={() => {
              gate.save()
              setFlash('체위변경기록을 저장했습니다.')
            }}
            onCancel={() => gate.cancel()}
            summary={`${resident.name} · ${ym.y}.${ym.m} ${half === 1 ? '1~15일' : '16~31일'}`}
          />
        </>
      )}

      <GuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        guideHours={guideHours}
        onPrint={() => {
          setManualOpen(true)
        }}
      />

      <ManualModal open={manualOpen} onClose={() => setManualOpen(false)} />

      {/* 예외 수정 */}
      <Modal
        open={!!excEdit}
        onClose={() => setExcEdit(null)}
        title={`예외 수정 — ${excEdit?.slot.label ?? ''}`}
        sub={`${resident.name} · ${dayDate.replace(/-/g, '.')} · 지침 ${posShort(guide?.slots?.[excEdit?.slot.key ?? ''])} ${posLabel(guide?.slots?.[excEdit?.slot.key ?? '']) || '없음'}`}
        size="md"
        footer={
          <>
            <Btn onClick={() => setExcEdit(null)}>닫기</Btn>
            {excEdit ? (
              <Btn
                variant="primary"
                onClick={() => {
                  confirmSlot(dayDate, excEdit.slot, excEdit.code, excEdit.reason.trim())
                  setExcEdit(null)
                }}
              >
                <Icon.save className="h-4 w-4" /> 저장하고 서명
              </Btn>
            ) : null}
          </>
        }
      >
        {excEdit ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
              지침은 <b>{posShort(guide?.slots?.[excEdit.slot.key])} {posLabel(guide?.slots?.[excEdit.slot.key]) || '미등록'}</b>입니다. 그 시간에 외진·목욕·식사·컨디션 등으로
              자세를 바꿨다면 아래에서 실제 자세와 사유를 남기세요.
            </div>
            <div>
              <div className="mb-1 text-[12.5px] font-bold text-ink-800">실제로 한 자세</div>
              <div className="flex flex-wrap gap-1.5">
                {POS_CODES.map((p) => (
                  <button
                    key={`exc-${p.code}`}
                    type="button"
                    onClick={() => setExcEdit((v) => (v ? { ...v, code: p.code } : v))}
                    className={cn(
                      'inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border-2 px-2.5 text-[13px] font-bold transition',
                      excEdit.code === p.code ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-400 bg-white text-ink-800 hover:border-brand-600',
                    )}
                  >
                    <span className="text-[15px]">{p.short}</span> {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 text-[12.5px] font-bold text-ink-800">사유·특이사항</div>
              <div className="mb-1.5 flex flex-wrap gap-1">
                {['외진', '목욕', '식사', '컨디션 저하', '처치·간호', '프로그램', '보호자 면회'].map((t) => (
                  <button
                    key={`chip-${t}`}
                    type="button"
                    onClick={() => setExcEdit((v) => (v ? { ...v, reason: v.reason === t ? '' : t } : v))}
                    className={cn(
                      'rounded-full border px-2.5 py-[3px] text-[11.5px] font-bold transition',
                      excEdit.reason === t ? 'border-violet-500 bg-violet-100 text-violet-900' : 'border-ink-300 bg-white text-ink-700 hover:border-violet-400',
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <input
                value={excEdit.reason}
                onChange={(e) => setExcEdit((v) => (v ? { ...v, reason: e.target.value } : v))}
                placeholder="예: 10:00 외진으로 앉은 자세 유지, 12:30 귀가 후 앙와위"
                className="w-full rounded-lg border border-ink-300 px-2.5 py-2 text-[12.5px] text-ink-900 outline-none focus:border-brand-500"
              />
              <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600">
                사유를 비우고 자세만 다르게 남기면 「변경」으로만 표시됩니다. 서명은 저장할 때 내 등록 서명으로 함께 날인됩니다.
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 등록 서명이 없을 때 한 번 — 휴대폰 서명판 */}
      <SignModal
        open={!!pad}
        onClose={() => setPad(null)}
        title="2-6 체위변경기록 — 담당자 서명"
        sub={`${me?.name ?? ''} ${rolesTextOf(me)} · ${resident.name} · ${(pad?.date ?? '').replace(/-/g, '.')} ${pad?.hours.length ?? 0}개 시간대`}
        link={signDocLink('care-position', 'care-position', `staff/${rid}|${pad?.date ?? ''}`)}
        signerName={me?.name ?? ''}
        signerRole={rolesTextOf(me)}
        onComplete={(dataUrl, meta) => {
          const p = pad
          setPad(null)
          if (!p) return
          /* 처음 한 번은 5-1 등록 서명으로도 남긴다(다음부터 한 번에 날인) */
          if (me && !state.signatures?.[`staff:${me.id}`]) {
            update((d) => {
              d.signatures[`staff:${me.id}`] = {
                key: `staff:${me.id}`,
                kind: 'staff',
                signerId: me.id,
                signerName: me.name,
                dataUrl,
                signedAt: meta.signedAt,
                device: meta.device,
              }
              const it = d.staff.find((x) => x.id === me.id)
              if (it) it.signDone = true
            })
          }
          void putSigns(p.date, p.hours, dataUrl, meta)
          p.after?.()
        }}
      />
    </>
  )
}

/** 이번 달 요약 — 2시간 회차 기준(기존 화면과 같은 계산) */
function stat_month(state: Parameters<typeof recordedCount>[0], rid: string, all: string[], today: string, since: { since: string } | null) {
  let perDays = 0
  let doneDays = 0
  let slots = 0
  let filled = 0
  let gapDays = 0
  all
    .filter((d) => d <= today)
    .forEach((d) => {
      const target = !!since && d >= since.since
      if (!target) return
      perDays += 1
      const n = recordedCount(state, rid, d)
      slots += POS_HOURS.length
      filled += n
      if (n > 0) doneDays += 1
      if (n < POS_HOURS.length) gapDays += 1
    })
  return { perDays, doneDays, slots, filled, gapDays, rate: slots ? Math.round((filled / slots) * 100) : 0 }
}
const stat_rate = (state: Parameters<typeof recordedCount>[0], rid: string, all: string[], today: string, since: { since: string } | null) =>
  stat_month(state, rid, all, today, since).rate

function StatBox({ label, value, unit, tone = 'gray' }: { label: string; value: string; unit: string; tone?: 'gray' | 'brand' | 'warn' }) {
  const map = { gray: 'text-ink-900', brand: 'text-brand-700', warn: 'text-warn-700' }
  return (
    <div className="rounded-xl border border-ink-200/70 bg-white px-3 py-2">
      <div className="text-[12px] font-semibold text-ink-600">{label}</div>
      <div className={cn('num mt-0.5 text-[17px] font-bold leading-tight', map[tone])}>
        {value}
        <span className="ml-1 text-[11.5px] font-semibold text-ink-600">{unit}</span>
      </div>
    </div>
  )
}

const addDay = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/* ────────────────────────────────────────────────────────────
 * 수급자별 지침 설정
 * ──────────────────────────────────────────────────────────── */
function GuideModal({
  open,
  onClose,
  guideHours,
  onPrint,
}: {
  open: boolean
  onClose: () => void
  guideHours: { code: string; hours: number }[]
  onPrint: () => void
}) {
  const { state, rid, update, setFlash } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const guide = guideOf(state, rid)
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const [slots, setSlots] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!open) return
    setSlots({ ...(guideOf(state, rid)?.slots ?? {}) })
    setNote(guideOf(state, rid)?.note ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rid])

  const applyStandard = () => {
    setSlots(standardGuideSlots())
    setNote((v) => v || STANDARD_GUIDE_NOTE)
    setFlash('표준 지침(06~07 (반)좌위 → …)을 불러왔습니다 — [지침 저장]을 눌러야 적용됩니다.')
  }

  const filled = POS_SLOTS.filter((s) => slots[s.key]).length
  const sameAsStandard = POS_SLOTS.every((s) => (slots[s.key] ?? '') === (standardGuideSlots()[s.key] ?? ''))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`📋 수급자별 체위변경 지침 — ${resident?.name ?? ''}`}
      sub="한 번 등록해 두면 같은 시간대는 매일 같은 자세로 2-6 기록에 자동으로 깔립니다. 저장해도 이미 서명된 과거 기록은 바뀌지 않습니다."
      size="xl"
      footer={
        <>
          <Btn onClick={applyStandard}>
            <Icon.download className="h-4 w-4" /> 표준 지침 불러오기
          </Btn>
          <Btn onClick={onPrint}>📖 매뉴얼·지침표 보기</Btn>
          <span className="mr-auto text-[12px] font-semibold text-ink-600">
            {filled}/{POS_SLOTS.length}시간대 입력
            {sameAsStandard ? ' · 표준 지침과 같음' : ''}
          </span>
          <Btn onClick={onClose}>닫기</Btn>
          <Btn
            variant="primary"
            onClick={() => {
              const me2 = me
              if (!me2) return
              update((d) => {
                if (!d.positionGuides) d.positionGuides = {}
                d.positionGuides[rid] = {
                  slots: { ...slots },
                  note: note.trim(),
                  updatedAt: nowStamp(),
                  updatedBy: me2.id,
                  standard: sameAsStandard,
                }
              })
              setFlash(`${resident?.name ?? ''} 님의 체위변경 지침을 저장했습니다 — 이제 2-6에 자동으로 채워집니다.`)
              onClose()
            }}
          >
            <Icon.save className="h-4 w-4" /> 지침 저장
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-2 text-[12.5px] leading-relaxed text-brand-900">
          <b>지침은 「시간대 → 자세」</b>입니다. 실물 지침표(『체위변경 매뉴얼』「○○○ 어르신 체위변경 지침」)의 19시간대를 그대로 옮겨 적으면 됩니다.
          {guide ? (
            <span className="ml-1 text-brand-800">
              (지금 적용 중: {state.staff.find((s) => s.id === guide.updatedBy)?.name ?? ''} {guide.updatedAt?.slice(0, 16) ?? ''})
            </span>
          ) : (
            <span className="ml-1 font-bold text-warn-800">아직 등록 전입니다 — [표준 지침 불러오기]로 한 번에 채울 수 있습니다.</span>
          )}
        </div>

        <div className="grid gap-1.5 sm:grid-cols-2">
          {POS_SLOTS.map((s) => (
            <div key={`gs-${s.key}`} className={cn('flex items-center gap-1.5 rounded-lg border px-2 py-1.5', slots[s.key] ? 'border-ink-200 bg-white' : 'border-dashed border-ink-300 bg-ink-50/50')}>
              <span className="num w-[92px] shrink-0 text-[12px] font-bold text-ink-800">{s.label}</span>
              <div className="flex flex-1 flex-wrap gap-1">
                {POS_CODES.filter((p) => p.code !== '6').map((p) => (
                  <button
                    key={`gsb-${s.key}-${p.code}`}
                    type="button"
                    onClick={() => setSlots((v) => ({ ...v, [s.key]: v[s.key] === p.code ? '' : p.code }))}
                    aria-pressed={slots[s.key] === p.code}
                    title={p.label}
                    className={cn(
                      'grid h-7 min-w-[34px] place-items-center rounded-md border text-[12px] font-bold transition',
                      slots[s.key] === p.code ? cn('border-transparent text-white', styleOf(p.code).solid) : 'border-ink-300 bg-white text-ink-700 hover:border-brand-500',
                    )}
                  >
                    {p.short}
                  </button>
                ))}
              </div>
              <span className="w-[64px] shrink-0 text-right text-[11px] font-semibold text-ink-600">{posLabel(slots[s.key]) || '—'}</span>
            </div>
          ))}
        </div>

        <div>
          <div className="mb-1 text-[12.5px] font-bold text-ink-800">지침 비고</div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={STANDARD_GUIDE_NOTE}
            className="w-full rounded-lg border border-ink-300 px-2.5 py-2 text-[12.5px] text-ink-900 outline-none focus:border-brand-500"
          />
        </div>

        <div className="rounded-lg bg-ink-50 px-3 py-2 text-[12px] leading-relaxed text-ink-700">
          <b>하루 배분</b> — {guideHours.length ? guideHours.map((g) => `${posShort(g.code)} ${posLabel(g.code)} ${g.hours}시간`).join(' · ') : '아직 없음'}
          <br />
          ※ 지침을 고쳐도 이미 서명된 과거 기록은 그대로 남습니다(그날의 지침값을 기록에 함께 보관).
        </div>
      </div>
    </Modal>
  )
}

/* ────────────────────────────────────────────────────────────
 * 체위변경 매뉴얼 — 첨부 실물 자료(『체위변경 매뉴얼』·『체위변경 지침』)를 화면용으로 옮김
 *  · 공개 시연 사이트에 실수급자 이름이 든 원본 스캔을 올리지 않는다 → 같은 내용을 표로 다시 적는다.
 * ──────────────────────────────────────────────────────────── */
const MANUAL_POSES = [
  {
    code: '1',
    title: '① 앙와위',
    desc: '천장을 똑바로 보고 바로 누운 자세',
    how: ['어깨와 엉덩이 부분을 잡고 어르신 몸을 골려 정면으로 돌려 눕힌다.', '어깨·목·머리를 고정할 수 있도록 적당한 위치에 쿠션을 댄다.', '팔을 약간 안으로 굽히고 팔 아래에 쿠션을 댄다.'],
  },
  {
    code: '2',
    title: '② 복위',
    desc: '엎드려 누운 자세',
    how: ['등 마사지, 등이나 엉덩이 욕창 치료 시 활용한다.', '수급자의 얼굴이 향하고자 하는 방향의 반대편 어깨와 엉덩이를 잡고 골리듯 몸을 뒤로 뒤집는다.', '몸 밑으로 들어간 팔은 돌리지 않도록 빠준다.', '낮은 베개는 머리에 대고, 다리와 배 밑에도 쿠션을 대서 몸을 지지해준다.'],
  },
  {
    code: '3',
    title: '③ (왼쪽)측위',
    desc: '왼쪽 옆으로 누운 자세',
    how: ['몸을 돌릴 때 몸 아래 위치할 팔과 다리가 눌리지 않도록 주의하며 수급자 어깨와 허벅지에 손을 얹고 몸을 왼쪽(또는 오른쪽) 옆으로 돌린다.', '아래쪽 다리는 밑에 깔리지 않은지 확인하고, 두 다리 사이에는 가벼운 쿠션이나 수건을 끼워 위쪽 다리를 지지한다.', '체중이 분산될 수 있도록 양쪽 다리는 충분히 벌려준다.', '나머지 쿠션을 이용해 상반신(팔, 가슴)의 압력을 분산시킬 수 있도록 몸을 지지해준다.'],
  },
  {
    code: '4',
    title: '④ (오른쪽)측위',
    desc: '오른쪽 옆으로 누운 자세',
    how: ['③과 같은 방법으로 오른쪽으로 돌린다. 좌·우를 번갈아 실시해 한쪽만 눌리지 않게 한다.'],
  },
  {
    code: '5',
    title: '⑤ (반)좌위',
    desc: '상체를 올리고 기대어 앉은 자세',
    how: ['앙와위 자세에서 수급자가 편안한지, 몸 위치는 올바른지 확인한다.', '침대 상태 난간을 세워 상체를 들어준다(앉은 자세 만들기).', '머리와 허리, 어깨(등), 무릎 밑에 쿠션을 대주고 필요시 발 밑에도 낮은 쿠션을 놓아 몸을 지지해준다.', '수급자에게 불편한 곳은 없는지 물어보고 필요시 조정한다.'],
  },
]

function ManualModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, rid, printDoc } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const guide = guideOf(state, rid)
  const slots = guide?.slots ?? standardGuideSlots()

  const printGuide = () => {
    const half = Math.ceil(POS_SLOTS.length / 2)
    const cols = [POS_SLOTS.slice(0, half), POS_SLOTS.slice(half)]
    printDoc(
      <PrintPage
        title={`${resident?.name ?? ''} 어르신 체위변경 지침`}
        sub={`아름다운요양원 · ${guide ? `${guide.updatedAt?.slice(0, 10) ?? ''} 등록` : '표준 지침(등록 전)'}`}
        seal={false}
      >
        <p className="mb-1 text-[8px] leading-relaxed">
          ※ 급여계획 및 수급자 상태를 반영하여 작성한 본 지침(체위변경지침)에 따라 수급자 자세를 변경해 주세요.
        </p>
        <div className="flex gap-2">
          {cols.map((col, ci) => (
            <table key={`pg-${ci}`} className="w-1/2 table-fixed border-collapse text-[9px]">
              <thead>
                <tr>
                  <th className="w-[76px] border border-neutral-500 bg-neutral-100 py-[2px] font-bold">시 간</th>
                  <th className="border border-neutral-500 bg-neutral-100 py-[2px] font-bold">체 위</th>
                </tr>
              </thead>
              <tbody>
                {col.map((s) => (
                  <tr key={`pgr-${s.key}`}>
                    <td className="border border-neutral-500 py-[3px] text-center font-bold">{s.label.replace('~', ' ~ ')}</td>
                    <td className="border border-neutral-500 py-[3px] text-center">{PRINT_POS[slots[s.key]] ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
        <div className="mt-1 text-[7.5px] text-neutral-600">
          자세① 앙와위 · ② 복위 · ③ (왼쪽)측위 · ④ (오른쪽)측위 · ⑤ (반)좌위 ・ 지침 비고: {guide?.note || STANDARD_GUIDE_NOTE}
        </div>
      </PrintPage>,
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="📖 체위변경 매뉴얼"
      sub="스스로 몸을 움직일 수 없는 수급자의 자세를 바꿈으로써 신진대사를 돕고 욕창 및 피부질환을 예방합니다."
      size="xl"
      footer={
        <>
          <Btn onClick={onClose}>닫기</Btn>
          <Btn variant="primary" onClick={printGuide}>
            <Icon.print className="h-4 w-4" /> {resident?.name ?? ''} 어르신 지침표 인쇄
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
          <b className="text-ink-900">준비</b>
          <br />① 가능한 한 수급자의 의사를 묻고, 협조 하에 실시한다.
          <br />② 체위변경 시 수건(이불), 쿠션을 준비해 수급자 몸을 뒤집거나 고정하는 데 사용한다. (수급자 몸 밑에 수건 또는 이불 같고 이를 당기거나 밀어 체위를 변경할 수도 있다)
          <br />③ 요양보호사는 변경 체위 반대쪽 난간을 올려 자세 변경 중 발생할 수 있는 낙상사고를 예방한다.
          <br />④ 요양보호사는 수급자 몸을 안정적으로 돌리거나 밀수 있는 위치에 자리를 잡는다.
        </div>

        <div>
          <div className="mb-1 text-[13px] font-bold text-ink-900">체위 종류와 자세 변경 방법</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {MANUAL_POSES.map((p) => (
              <div key={`mp-${p.code}`} className="rounded-xl border border-ink-200 p-2.5">
                <div className="flex items-center gap-1.5">
                  <span className={cn('grid h-6 w-6 place-items-center rounded-md text-[13px] font-bold text-white', styleOf(p.code).solid)}>{posShort(p.code)}</span>
                  <b className="text-[13px] text-ink-900">{p.title}</b>
                  <span className="text-[11.5px] text-ink-600">{p.desc}</span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-1 text-[12px] leading-relaxed text-ink-700">
                  {p.how.map((h, i) => (
                    <li key={`mh-${p.code}-${i}`}>· {h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-ink-200 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
          <b className="text-ink-900">마무리</b>
          <br />① 낙상사고 등 안전사고 방지를 위해 침대 난간 올리기 등의 조치를 실시한다.
          <br />② 수시로 수급자 상태를 확인하고 수급자 상태를 반영하여 마련된 체위변경 지침(별도지시)에 따라 다시 체위를 변경한다.
        </div>

        <div>
          <div className="mb-1 flex items-center gap-2">
            <b className="text-[13px] text-ink-900">{resident?.name ?? ''} 어르신 체위변경 지침</b>
            <span className="text-[11.5px] text-ink-600">{guide ? `등록 ${guide.updatedAt?.slice(0, 10) ?? ''}` : '아직 등록 전 — 표준 지침 표시'}</span>
          </div>
          <div className="flex gap-2">
            {[POS_SLOTS.slice(0, 10), POS_SLOTS.slice(10)].map((col, ci) => (
              <div key={`mt-${ci}`} className="w-1/2 overflow-hidden rounded-lg border border-ink-200">
                <div className="flex bg-ink-100 px-2 py-1 text-[11.5px] font-bold text-ink-800">
                  <span className="w-[86px]">시간</span>
                  <span>체위</span>
                </div>
                {col.map((s) => (
                  <div key={`mtr-${s.key}`} className="flex items-center border-t border-ink-100 px-2 py-[3px]">
                    <span className="num w-[86px] text-[11.5px] font-semibold text-ink-700">{s.label}</span>
                    <PoseTag code={slots[s.key]} size="sm" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-warn-50 px-3 py-2 text-[12px] leading-relaxed text-warn-900">
          ※ 지침은 어르신마다 다릅니다. 위 표준 지침은 예시(첨부 실물 지침의 시간대 패턴)이고, 실제 지침은 [📋 수급자별 지침 설정]에서 그 어르신의 지침으로 등록·수정하세요.
        </div>
      </div>
    </Modal>
  )
}
