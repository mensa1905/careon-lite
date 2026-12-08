import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Btn, Card, Icon, Stat } from '../components/ui'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { docAction } from '../lib/permissions'
import { PrintPage } from '../components/PrintDocs'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { cn } from '../lib/cn'
import { addDays, DOW, dowIdx, fmtKoFull, todayISO } from '../lib/date'
import type { CareNightDay } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 2-7 야간 순찰 기록 — 『일일 업무인계 및 야간 안전점검일지』(2026) 원본 표 그대로
 *  · 일일 업무인계(주간/야간) · 야간근무 준비(취약요인 5항목)
 *  · 야간근무 점검은 1일 2회 — 1회차(당일 24시경)·2회차(익일 04시경)를
 *    위아래 블록으로 나누고, 회차마다 순찰 시간(24시간제)·점검 10항목·
 *    특이사항·조치사항·점검자 서명을 따로 남긴다.
 *  · 평가 서류 지표 「야간보호」(매일 22~06시 2회 이상 순찰) 증빙이 이 화면입니다.
 * ──────────────────────────────────────────────────────────── */

const PREP_ITEMS = [
  { key: 'ext', label: '소화기 위치 및 상태 확인' },
  { key: 'exit', label: '생활실별 최단 비상대피로 확인' },
  { key: 'clear', label: '비상대피로 방해요인제거' },
  { key: 'contact', label: '비상연락망 확인' },
  { key: 'kit', label: '마스터키, 손전등 등 야간근무 준비물 확인' },
]

const CHECK_GROUPS: { key: string; label: string; items: { key: string; label: string }[] }[] = [
  {
    key: 'res',
    label: '수급자 확인',
    items: [
      { key: 'status', label: '수급자상태' },
      { key: 'rail', label: '침대난간' },
      { key: 'wander', label: '배회' },
    ],
  },
  {
    key: 'fac',
    label: '시설안전점검',
    items: [
      { key: 'door', label: '출입구 잠금장치' },
      { key: 'window', label: '창문개폐' },
      { key: 'fire', label: '소화기 및 비상구' },
      { key: 'light', label: '유도등' },
    ],
  },
  {
    key: 'etc',
    label: '기타사항',
    items: [
      { key: 'contact', label: '비상연락망' },
      { key: 'path', label: '대피로' },
      { key: 'etc', label: '기타' },
    ],
  },
]
const ALL_CHECKS = CHECK_GROUPS.flatMap((g) => g.items)

const CHIEF_ITEMS = [
  { key: 'hand', label: '인계사항 확인' },
  { key: 'order', label: '업무 지시 및 협조 사항 전달' },
  { key: 'time', label: '야간근무 점검시간 확인' },
  { key: 'action', label: '특이사항 및 조치 사항 확인' },
]

const RULES = [
  '야간근무 시간은 22시~익일 06시까지이며, 휴게 시간은 1시간입니다. (2시간 단위 순찰 / 2회 기록)',
  '야간근무는 응급상황, 수급자 이상행동 등을 대비한 대기 시간을 포함한 시간입니다.',
  '야간근무자는 근로계약서에 명시된 휴게시간에 사용자의 지휘 하에 있지 않았으며, 충분한 휴식을 취했음을 확인합니다.',
  '순찰 시 미흡사항 또는 특이사항 발생 시 『특이사항』란에 발생시간과 내용을 기록하고 조치결과는 조치사항에 기록합니다.',
]

/* ── 회차별 표기 ──────────────────────────────────────────────
 *  · 순찰 시간은 브라우저 로캘(09:30 PM)과 상관없이 24시간제 HH:MM 그대로.
 *  · 예전 저장본의 checkAt('00'·'04' — 시/분 조각)은
 *    1회차 24:00, 2회차 04:00 으로 읽어 준다(데이터 호환). */
function patrolTimeOf(log: CareNightDay, col: '1' | '2'): string {
  const raw = (log.checkAt?.[col] ?? '').trim()
  if (/^\d{1,2}$/.test(raw)) return col === '1' ? `24:${raw.padStart(2, '0')}` : `04:${raw.padStart(2, '0')}`
  return raw
}
function patrolDayOf(log: CareNightDay, col: '1' | '2'): string {
  return log.checkDay?.[col] ?? (col === '1' ? '당일' : '익일')
}
function specialOf(log: CareNightDay, col: '1' | '2'): string {
  return log.specials?.[col] ?? (col === '1' ? log.special : '')
}
function actionOf(log: CareNightDay, col: '1' | '2'): string {
  return log.actions?.[col] ?? (col === '1' ? log.action : '')
}

function maskTime24(v: string) {
  const d = v.replace(/[^0-9]/g, '').slice(0, 4)
  if (d.length <= 2) return d
  return `${d.slice(0, 2)}:${d.slice(2)}`
}
/** 순찰 시간 — 24:00~24:59(당일 자정)까지 허용한다 */
function cleanPatrolTime(v: string) {
  const d = v.replace(/[^0-9]/g, '').slice(0, 4)
  if (!d) return ''
  let h = 0
  let m = 0
  if (d.length <= 2) h = Number(d)
  else if (d.length === 3) {
    h = Number(d.slice(0, 1))
    m = Number(d.slice(1))
  } else {
    h = Number(d.slice(0, 2))
    m = Number(d.slice(2))
  }
  if (!Number.isFinite(h) || !Number.isFinite(m)) return ''
  return `${String(Math.min(24, h)).padStart(2, '0')}:${String(Math.min(59, m)).padStart(2, '0')}`
}

/** 특이사항·조치사항 칸 높이 — 저장된 글이 잘리지 않게 줄 수에 맞춘다 */
function rowsFor(text: string, min = 2) {
  return Math.min(8, Math.max(min, 1 + Math.ceil((text || '').length / 40)))
}

const EMPTY: CareNightDay = {
  dayHandover: '',
  nightHandover: '',
  prepTime: '21:30',
  present: '',
  capacity: '',
  prep: {},
  checks: { '1': {}, '2': {} },
  checkAt: { '1': '24:00', '2': '04:00' },
  checkDay: { '1': '당일', '2': '익일' },
  special: '',
  action: '',
  specials: {},
  actions: {},
  chief: {},
  author: '직4',
}

export function CareNightPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const today = todayISO()
  const [date, setDate] = useState(today)
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(date, editing, gate.cancel)
  const log = state.careNight?.[date] ?? EMPTY
  const hasData = !!state.careNight?.[date]
  const acc = docAction(state, 'care-night', hasData, log.author)
  const admitted = state.residents.filter((r) => r.status !== '퇴소')

  const patch = (fn: (d: CareNightDay) => void) =>
    update((s) => {
      const cur = s.careNight?.[date] ?? { ...EMPTY, checks: { '1': {}, '2': {} }, prep: {}, chief: {} }
      const next: CareNightDay = {
        ...cur,
        prep: { ...cur.prep },
        chief: { ...cur.chief },
        checks: { '1': { ...(cur.checks?.['1'] ?? {}) }, '2': { ...(cur.checks?.['2'] ?? {}) } },
        checkAt: { ...(cur.checkAt ?? {}) },
        checkDay: { ...(cur.checkDay ?? {}) },
        specials: { ...(cur.specials ?? {}) },
        actions: { ...(cur.actions ?? {}) },
      }
      fn(next)
      if (!s.careNight) s.careNight = {}
      s.careNight[date] = next
    })
  const touch = () => {
    if (!editing) {
      if (!acc.canWrite && !acc.canEdit) {
        setFlash(acc.lockReason)
        return false
      }
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 회차별 점검을 찍고 [저장]을 누르세요.')
    }
    return true
  }
  const toggle = (col: '1' | '2', key: string) => {
    if (!touch()) return
    patch((d) => {
      d.checks[col][key] = !d.checks[col][key]
    })
  }
  const togglePrep = (key: string) => {
    if (!touch()) return
    patch((d) => {
      d.prep[key] = !d.prep[key]
    })
  }
  const toggleChief = (key: string) => {
    if (!touch()) return
    patch((d) => {
      d.chief[key] = !d.chief[key]
    })
  }
  const setText = (key: keyof CareNightDay, v: string) => {
    if (!touch()) return
    patch((d) => {
      ;(d[key] as string) = v
    })
  }
  const setCheckTime = (col: '1' | '2', v: string) => {
    if (!touch()) return
    patch((d) => {
      d.checkAt = { ...(d.checkAt ?? {}), [col]: v }
    })
  }
  const setCheckDay = (col: '1' | '2', v: string) => {
    if (!touch()) return
    patch((d) => {
      d.checkDay = { ...(d.checkDay ?? {}), [col]: v }
    })
  }
  /** 회차별 특이사항·조치사항 — 1회차는 예전 공통 칸(special·action)에도 같이 남긴다 */
  const setRoundNote = (col: '1' | '2', kind: 'special' | 'action', v: string) => {
    if (!touch()) return
    patch((d) => {
      if (kind === 'special') {
        d.specials = { ...(d.specials ?? {}), [col]: v }
        if (col === '1') d.special = v
      } else {
        d.actions = { ...(d.actions ?? {}), [col]: v }
        if (col === '1') d.action = v
      }
    })
  }

  const counts = useMemo(() => {
    const one = ALL_CHECKS.filter((i) => log.checks?.['1']?.[i.key]).length
    const two = ALL_CHECKS.filter((i) => log.checks?.['2']?.[i.key]).length
    const prep = PREP_ITEMS.filter((i) => log.prep?.[i.key]).length
    return { one, two, prep, per: { '1': one, '2': two } as Record<'1' | '2', number> }
  }, [log])
  const staffName = (id?: string) => state.staff.find((s) => s.id === id)?.name ?? ''

  /* 인쇄 — 1차(24:00)·2차(04:00)를 『똑같은 양식 두 장』으로 각각 한 페이지씩 찍는다.
   *  한 표에 차수 칸만 나눠 넣던 예전 양식은 “한 장으로 두 번을 표현했다”고 지적받았다(2026-12-05). */
  const roundSheet = (col: '1' | '2') => (
    <div className="mt-1">
      <table className="w-full border-collapse text-[8px]">
        <tbody>
          <tr>
            <td colSpan={4} className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] text-center text-[10px] font-bold">
              {col}차 야간 안전점검일지 — {col === '1' ? '당일 24:00' : '익일 04:00'}
            </td>
          </tr>
          <tr>
            <td className="border border-neutral-500 px-1 py-[2px]">일자 {date.replace(/-/g, '.')} ({DOW[dowIdx(date)]})</td>
            <td className="border border-neutral-500 px-1 py-[2px]">순찰 {patrolDayOf(log, col)} {patrolTimeOf(log, col) || '—'}</td>
            <td className="border border-neutral-500 px-1 py-[2px]">점검자 {staffName(log.author) || '—'}</td>
            <td className="border border-neutral-500 px-1 py-[2px]">현원 {log.present || admitted.length}명</td>
          </tr>
          {CHECK_GROUPS.map((g) =>
            g.items.map((it, i) => (
              <tr key={`p-${col}-${g.key}-${it.key}`}>
                {i === 0 ? (
                  <td rowSpan={g.items.length} className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-[1px] text-center font-bold">
                    {g.label}
                  </td>
                ) : null}
                <td className="border border-neutral-500 px-1 py-[1px]">{it.label}</td>
                <td className="w-[34px] border border-neutral-500 px-1 py-[1px] text-center">{log.checks?.[col]?.[it.key] ? '√' : ''}</td>
                <td className="w-[120px] border border-neutral-500 px-1 py-[1px]" />
              </tr>
            )),
          )}
          <tr>
            <td className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] font-bold">특이사항</td>
            <td colSpan={3} className="h-[30px] border border-neutral-500 px-1 py-[1px] align-top whitespace-pre-wrap">
              {specialOf(log, col)}
            </td>
          </tr>
          <tr>
            <td className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] font-bold">조치사항</td>
            <td colSpan={3} className="h-[24px] border border-neutral-500 px-1 py-[1px] align-top whitespace-pre-wrap">
              {actionOf(log, col)}
            </td>
          </tr>
          <tr>
            <td className="border border-neutral-500 bg-neutral-100 px-1 py-[1px] font-bold">점검자 서명</td>
            <td colSpan={3} className="h-[26px] border border-neutral-500 px-1 py-[1px]">
              {(() => {
                const sigs = recordSigners(state, 'care-night', `${date}|${col}`)
                return sigs.length ? <SignerMarks signers={sigs} height={13} /> : ''
              })()}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )

  const doPrint = () =>
    printDoc(
      <>
        <PrintPage
          title="야간 안전점검일지 (1차 · 당일 24:00)"
          sub={`${fmtKoFull(date)} · ${state.orgInfo?.name ?? '아름다운요양원'} · 근무자 ${staffName(log.author) || '—'}`}
          approval="none"
          seal={['org']}
        >
          {roundSheet('1')}
          <table className="w-full border-collapse text-[7.5px]">
            <tbody>
              <tr>
                <td className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] font-bold">일일 업무인계</td>
                <td className="border border-neutral-500 px-1 py-[2px] align-top whitespace-pre-wrap">
                  <b>주간</b> {log.dayHandover || '—'}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] font-bold">야간근무 준비</td>
                <td className="border border-neutral-500 px-1 py-[2px] leading-[1.5]">
                  시간 {log.prepTime || '—'} · {PREP_ITEMS.map((p) => `${log.prep?.[p.key] ? '☑' : '□'}${p.label}`).join('  ')}
                </td>
              </tr>
            </tbody>
          </table>
        </PrintPage>
        <PrintPage
          title="야간 안전점검일지 (2차 · 익일 04:00)"
          sub={`${fmtKoFull(date)} · ${state.orgInfo?.name ?? '아름다운요양원'} · 근무자 ${staffName(log.author) || '—'}`}
          approval="none"
          seal={['org']}
        >
          {roundSheet('2')}
          <div style={{ height: 6 }} />
          <table className="w-full border-collapse text-[7.5px]">
            <tbody>
              <tr>
                <td className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] font-bold">일일 업무인계(야간)</td>
                <td className="border border-neutral-500 px-1 py-[2px] align-top whitespace-pre-wrap">{log.nightHandover || '—'}</td>
              </tr>
              <tr>
                <td className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-[2px] font-bold">야간근무수칙</td>
                <td className="border border-neutral-500 px-1 py-[2px] text-[6.5px] leading-[1.4]">
                  {RULES.map((r, i) => (
                    <div key={`rule-${i}`}>* {r}</div>
                  ))}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-500 bg-neutral-100 px-1 py-[2px] font-bold">시설장 확인</td>
                <td className="border border-neutral-500 px-1 py-[2px] text-[7px] leading-[1.5]">
                  {CHIEF_ITEMS.map((c) => `${log.chief?.[c.key] ? '☑' : '□'}${c.label}`).join('  ')}
                </td>
              </tr>
            </tbody>
          </table>
        </PrintPage>
      </>,
    )

  return (
    <>
      <PageHead
        no="2-7"
        title="야간 순찰 기록"
        sign={false}
        desc="『일일 업무인계 및 야간 안전점검일지』 그대로입니다 — 주간·야간 업무인계와 야간 안전취약요인 5항목을 남기고, 1차(당일 24:00)와 2차(익일 04:00) 점검표를 똑같은 양식 두 장으로 각각 작성합니다. 두 장 모두 점검항목·특이사항·점검자 서명이 있어야 인정됩니다."
        actions={
          <Btn onClick={doPrint}>
            <Icon.print className="h-4 w-4" /> 일지 출력
          </Btn>
        }
      />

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
          setFlash('야간 순찰 기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={
          <>
            <span className="num">{date.replace(/-/g, '.')} ({DOW[dowIdx(date)]})</span>
            <span>근무자 {staffName(log.author) || '미지정'}</span>
          </>
        }
      />

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-ink-100 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setDate(addDays(date, -1))}
              aria-label="이전 날"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">
              {date.replace(/-/g, '.')} ({DOW[dowIdx(date)]})
            </span>
            <button
              type="button"
              onClick={() => setDate(addDays(date, 1))}
              aria-label="다음 날"
              className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50"
            >
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
            <Btn size="sm" className={cn('ml-1', date === today && 'border-brand-300 text-brand-700')} onClick={() => setDate(today)}>
              오늘
            </Btn>
          </div>
          <Badge tone={counts.one && counts.two ? 'brand' : 'warn'}>1회차 {counts.one}/10 · 2회차 {counts.two}/10</Badge>
          <Badge tone={counts.prep === PREP_ITEMS.length ? 'brand' : 'gray'}>준비 {counts.prep}/{PREP_ITEMS.length}</Badge>
          <span className="ml-auto text-[12px] font-semibold text-ink-700">현원 {log.present || admitted.length}명 / 정원 {log.capacity || state.residents.length}명</span>
        </div>

        <FormGate editing={editing} hint={false}>
          {/* 일일 업무인계 */}
          <div className="border-b border-ink-100 px-3 py-2.5 sm:px-4">
            <div className="mb-1 text-[13px] font-bold text-ink-800">일일 업무인계</div>
            <div className="grid gap-2 md:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-ink-700">주간</span>
                <textarea
                  value={log.dayHandover}
                  readOnly={!editing}
                  onChange={(e) => setText('dayHandover', e.target.value)}
                  rows={3}
                  aria-label="일일 업무인계 주간"
                  placeholder="예) 오후 3시 박종수 어지럼 호소 — 혈압 100/60, 30분 안정 후 회복. 저녁 식사량 1/2."
                  className="w-full rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-[12.5px] leading-relaxed text-ink-800 placeholder:text-ink-400 read-only:border-transparent read-only:bg-ink-50/40 focus:border-brand-400 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-ink-700">야간</span>
                <textarea
                  value={log.nightHandover}
                  readOnly={!editing}
                  onChange={(e) => setText('nightHandover', e.target.value)}
                  rows={3}
                  aria-label="일일 업무인계 야간"
                  placeholder="예) 야간 순찰 2회 실시. 박영희 배회 1회 있어 생활실 안내 후 안정. 특이사항 없음."
                  className="w-full rounded-lg border border-ink-200 bg-white px-2 py-1.5 text-[12.5px] leading-relaxed text-ink-800 placeholder:text-ink-400 read-only:border-transparent read-only:bg-ink-50/40 focus:border-brand-400 focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* 야간근무 준비 */}
          <div className="border-b border-ink-100 px-3 py-2.5 sm:px-4">
            <div className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-ink-800">
              야간근무 준비 <span className="text-[11px] font-medium text-ink-600">(√표시)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-[12px] font-semibold text-ink-800">
                시간
                <input
                  type="text"
                  inputMode="numeric"
                  value={log.prepTime}
                  readOnly={!editing}
                  onChange={(e) => setText('prepTime', maskTime24(e.target.value))}
                  onBlur={() => {
                    if (!editing) return
                    const t = cleanPatrolTime(log.prepTime)
                    if (t !== log.prepTime) setText('prepTime', t)
                  }}
                  placeholder="21:30"
                  maxLength={5}
                  pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
                  title="24시간제로 적습니다 — 예) 21:30"
                  aria-label="야간근무 준비 시간 (24시간제)"
                  className="num h-[30px] w-[72px] rounded-md border border-ink-200 px-1.5 text-center text-[13px] read-only:border-transparent read-only:bg-transparent"
                />
              </label>
              <label className="flex items-center gap-1 text-[12px] font-semibold text-ink-800">
                현원
                <input
                  value={log.present}
                  readOnly={!editing}
                  onChange={(e) => setText('present', e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  placeholder={String(admitted.length)}
                  aria-label="현원"
                  className="num h-[30px] w-[44px] rounded-md border border-ink-200 px-1 text-center text-[13px] read-only:border-transparent read-only:bg-transparent"
                />
                명 / 정원
                <input
                  value={log.capacity}
                  readOnly={!editing}
                  onChange={(e) => setText('capacity', e.target.value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric"
                  placeholder={String(state.residents.length)}
                  aria-label="정원"
                  className="num h-[30px] w-[44px] rounded-md border border-ink-200 px-1 text-center text-[13px] read-only:border-transparent read-only:bg-transparent"
                />
                명
              </label>
            </div>
            <div className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {PREP_ITEMS.map((p) => (
                <label
                  key={`prep-${p.key}`}
                  className={cn(
                    'flex min-h-[40px] cursor-pointer items-start gap-2 rounded-lg border px-2 py-1.5 text-[12.5px] transition',
                    log.prep?.[p.key] ? 'border-brand-600 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={!!log.prep?.[p.key]}
                    onChange={() => togglePrep(p.key)}
                    disabled={!editing}
                    className="mt-[2px] h-[16px] w-[16px] accent-brand-600"
                  />
                  <span className="min-w-0 flex-1 leading-snug">{p.label}</span>
                </label>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-ink-200 bg-ink-50/50 px-2 py-1.5">
              <span className="text-[11.5px] font-bold text-ink-800">근무자 서명</span>
              <RecordSign
                screen="care-night"
                docKey="care-night"
                docNo="2-7"
                docTitle="야간 순찰 기록"
                scope={`${date}|staff`}
                date={date}
                snapshot={`야간 순찰 기록 · ${date} · 근무자`}
                compact
                multiple
              />
            </div>
          </div>
        </FormGate>
      </Card>

      {/* 야간근무 점검 — 1차(24:00)·2차(04:00)를 『똑같은 양식 두 장』으로 나란히(PC) / 위아래(모바일) */}
      <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2">
        <span className="text-[13.5px] font-extrabold text-ink-900">야간근무 점검 — 1일 2회</span>
        <span className="text-[11.5px] leading-snug text-ink-700">
          1차(당일 24:00)와 2차(익일 04:00)를 <b className="text-ink-700">각각 한 장씩</b> 씁니다 — 두 장 모두 점검항목·특이사항·점검자 서명이 있어야 인정됩니다.
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <Badge tone={counts.one && counts.one === ALL_CHECKS.length ? 'brand' : 'warn'}>1차 {counts.one}/{ALL_CHECKS.length}</Badge>
          <Badge tone={counts.two && counts.two === ALL_CHECKS.length ? 'brand' : 'warn'}>2차 {counts.two}/{ALL_CHECKS.length}</Badge>
        </span>
      </div>
      <div className="mb-3 grid gap-3 md:grid-cols-2" data-night-rounds>
        {(['1', '2'] as const).map((col) => {
          const day = patrolDayOf(log, col)
          const time = patrolTimeOf(log, col)
          const roundDone = counts.per[col] === ALL_CHECKS.length && !!specialOf(log, col).trim()
          return (
            <div key={`round-${col}`} data-night-round={col}>
            <Card className="h-full overflow-hidden">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-ink-200 bg-ink-50/70 px-3 py-2">
                <span
                  className={cn(
                    'grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[12.5px] font-extrabold',
                    roundDone ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700 ring-1 ring-brand-200',
                  )}
                >
                  {col}
                </span>
                <b className="text-[13px] text-ink-900">{col}차 야간 안전점검일지</b>
                <span className="rounded bg-white px-1.5 py-[1px] text-[11px] font-bold text-ink-700 ring-1 ring-ink-200">
                  {col === '1' ? '당일 24:00' : '익일 04:00'}
                </span>
                <Badge tone={counts.per[col] === ALL_CHECKS.length ? 'brand' : counts.per[col] ? 'warn' : 'gray'}>
                  {counts.per[col]}/{ALL_CHECKS.length}항목
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-ink-100 px-3 py-1.5">
                <label className="flex items-center gap-1 text-[11.5px] font-bold text-ink-800">
                  일자
                  <span className="num rounded bg-ink-50 px-1.5 py-[1px] text-[12px] text-ink-800">{date.replace(/-/g, '.')} ({DOW[dowIdx(date)]})</span>
                </label>
                <label className="flex items-center gap-1 text-[11.5px] font-bold text-ink-800">
                  순찰 시간
                  <select
                    value={day}
                    disabled={!editing}
                    onChange={(e) => setCheckDay(col, e.target.value)}
                    aria-label={`${col}회차 순찰 날짜 구분`}
                    className="h-[28px] rounded-md border border-ink-200 bg-white px-1 text-[12px] font-semibold disabled:border-transparent disabled:bg-transparent"
                  >
                    <option value="당일">당일</option>
                    <option value="익일">익일</option>
                  </select>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={time}
                    readOnly={!editing}
                    onChange={(e) => setCheckTime(col, maskTime24(e.target.value))}
                    onBlur={() => {
                      if (!editing) return
                      const t = cleanPatrolTime(patrolTimeOf(log, col))
                      if (t !== time) setCheckTime(col, t)
                    }}
                    placeholder={col === '1' ? '24:00' : '04:00'}
                    maxLength={5}
                    title="24시간제로 적습니다 — 예) 24:00 · 04:00"
                    aria-label={`${col}회차 순찰 시간 (24시간제)`}
                    className="num h-[28px] w-[62px] rounded-md border border-ink-200 px-1 text-center text-[13px] font-bold read-only:border-transparent read-only:bg-transparent"
                  />
                </label>
                <span className="ml-auto text-[11.5px] font-semibold text-ink-700">점검자 {staffName(log.author) || '미지정'}</span>
              </div>

              <div className="px-3 py-2">
                <div className="grid gap-1.5">
                  {CHECK_GROUPS.map((g) => (
                    <div key={`g-${col}-${g.key}`} className="overflow-hidden rounded-lg border border-ink-200 bg-white">
                      <div className="border-b border-ink-100 bg-ink-50/70 px-2 py-1 text-[11.5px] font-bold text-ink-800">{g.label}</div>
                      {g.items.map((it) => {
                        const on = !!log.checks?.[col]?.[it.key]
                        return (
                          <button
                            key={`ck-${col}-${it.key}`}
                            type="button"
                            onClick={() => toggle(col, it.key)}
                            aria-pressed={on}
                            aria-label={`${col}회차 ${it.label}`}
                            className="flex w-full items-center gap-2 border-b border-ink-100 px-2 py-1.5 text-left last:border-b-0 hover:bg-brand-50/40"
                          >
                            <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink-700">{it.label}</span>
                            <span
                              className={cn(
                                'grid h-8 w-10 shrink-0 place-items-center rounded-lg border-2 text-[15px] font-bold',
                                on ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-700',
                              )}
                            >
                              {on ? '√' : '·'}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-2 px-3 pb-2">
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-bold text-ink-700">특이사항 <span className="text-danger-600">*</span></span>
                  <textarea
                    value={specialOf(log, col)}
                    readOnly={!editing}
                    onChange={(e) => setRoundNote(col, 'special', e.target.value)}
                    rows={rowsFor(specialOf(log, col))}
                    aria-label={`${col}회차 특이사항`}
                    placeholder={col === '1' ? '예) 24:30 박영희 생활실 밖 배회 — 없으면 ‘특이사항 없음’' : '예) 02:10 화재경보기 오작동 점검 — 없으면 ‘특이사항 없음’'}
                    className={cn(
                      'w-full rounded-md border bg-white px-2 py-1 text-[12px] leading-relaxed read-only:border-transparent read-only:bg-transparent',
                      editing && !specialOf(log, col).trim() ? 'border-warn-300' : 'border-ink-200',
                    )}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-bold text-ink-700">조치사항</span>
                  <textarea
                    value={actionOf(log, col)}
                    readOnly={!editing}
                    onChange={(e) => setRoundNote(col, 'action', e.target.value)}
                    rows={rowsFor(actionOf(log, col))}
                    aria-label={`${col}회차 조치사항`}
                    placeholder={col === '1' ? '예) 생활실 안내 후 24:45 입실 확인' : '예) 경보기 점검 요청, 시설장 06:30 보고'}
                    className="w-full rounded-md border border-ink-200 bg-white px-2 py-1 text-[12px] leading-relaxed read-only:border-transparent read-only:bg-transparent"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-ink-100 bg-white px-3 py-2">
                <span className="text-[11.5px] font-bold text-ink-800">{col}회차 점검자 서명</span>
                <RecordSign
                  screen="care-night"
                  docKey="care-night"
                  docNo="2-7"
                  docTitle="야간 순찰 기록"
                  scope={`${date}|${col}`}
                  date={date}
                  snapshot={`야간 순찰 ${col}회차 점검 · ${date}`}
                  compact
                  multiple
                />
              </div>
            </Card>
            </div>
          )
        })}
      </div>

      {/* 야간근무수칙 · 시설장 확인 */}
      <Card className="mb-3">
        <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <div className="px-3 py-2.5 sm:px-4">
            <div className="mb-1.5 text-[13px] font-bold text-ink-800">야간근무수칙</div>
            <ul className="space-y-1 text-[12px] leading-relaxed text-ink-800">
              {RULES.map((r, i) => (
                <li key={`r-${i}`} className="flex gap-1.5">
                  <span className="text-ink-500">·</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-ink-200 bg-ink-50/50 px-2 py-1.5">
              <span className="text-[11.5px] font-bold text-ink-800">근무자 서명 (수칙 확인)</span>
              <RecordSign screen="care-night" docKey="care-night" docNo="2-7" docTitle="야간 순찰 기록" scope={`${date}|rules`} snapshot={`야간 근무수칙 확인 · ${date}`} compact multiple />
            </div>
          </div>
          <div className="border-t border-ink-100 px-3 py-2.5 md:border-l md:border-t-0 sm:px-4">
            <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-ink-800">
              시설장 확인 <span className="text-[11px] font-medium text-ink-600">(√표시)</span>
            </div>
            <div className="space-y-1">
              {CHIEF_ITEMS.map((c) => (
                <label
                  key={`chief-${c.key}`}
                  className={cn(
                    'flex cursor-pointer items-start gap-2 rounded-lg border px-2 py-1.5 text-[12px] transition',
                    log.chief?.[c.key] ? 'border-brand-600 bg-brand-100 text-brand-900' : 'border-slate-500 bg-white text-ink-800',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={!!log.chief?.[c.key]}
                    onChange={() => toggleChief(c.key)}
                    disabled={!editing}
                    className="mt-[2px] h-[15px] w-[15px] accent-brand-600"
                  />
                  <span className="min-w-0 flex-1 leading-snug">{c.label}</span>
                </label>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-ink-200 bg-ink-50/50 px-2 py-1.5">
              <span className="text-[11.5px] font-bold text-ink-800">시설장 서명</span>
              <RecordSign screen="care-night" docKey="care-night" docNo="2-7" docTitle="야간 순찰 기록" scope={`${date}|chief`} snapshot={`야간 순찰 기록 시설장 확인 · ${date}`} compact />
            </div>
          </div>
        </div>
        <div className="border-t border-ink-100 px-3 py-2 text-[12px] leading-relaxed text-ink-600">
          · 야간(22시~익일 06시) 순찰은 1차(당일 24:00)·2차(익일 04:00) 두 장을 각각 씁니다(2시간 단위 순찰). 한 장에 24시·04시를 함께 적는 방식은 지적 대상이라 쓰지 않습니다.
          <br />· 이 기록이 평가 서류 「야간보호」 지표의 증빙입니다. 하루 한 장씩 남기면 최근 7일 야간 점검이 자동 집계됩니다.
        </div>
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('야간 순찰 기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={`${date} · 1차(24:00) ${counts.one}/10 · 2차(04:00) ${counts.two}/10`}
      />
    </>
  )
}
