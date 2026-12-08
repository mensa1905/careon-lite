import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Inp, Modal, Pick } from './ui'
import { PrintPage, PrintTable } from './PrintDocs'
import { addDays, daysInMonth, fmtKo, startOfWeek, todayISO, weekDates } from '../lib/date'

/* ────────────────────────────────────────────────────────────
 * 기간 출력 — 시작일~종료일을 정해 여러 기록을 한 번에 모아 인쇄
 *  · 화면마다 따로 출력하지 않아도, 월 단위·기간 단위로 어르신별 기록을 모은다.
 *  · 2-1 요양급여 · 3-1 간호(투약·욕창 포함) · 상담 · 외출 · 점검을 골라 담는다.
 * ──────────────────────────────────────────────────────────── */

type Kind = 'care' | 'nurse' | 'med' | 'wound' | 'counsel' | 'outing' | 'check'

const KINDS: { k: Kind; label: string; hint: string }[] = [
  { k: 'care', label: '2-1 요양급여', hint: '날짜별 제공 항목 수·특이사항' },
  { k: 'nurse', label: '3-1 간호', hint: '활력·특이사항' },
  { k: 'med', label: '투약기록', hint: '처방 대비 제공 체크' },
  { k: 'wound', label: '욕창 기록', hint: '부위·깊이·처치' },
  { k: 'counsel', label: '상담일지', hint: '상담 구분·내용' },
  { k: 'outing', label: '외출·외박', hint: '외출·복귀' },
  { k: 'check', label: '점검표', hint: '일일·정기점검 비고' },
]

export function PeriodPrintButton() {
  const { state, printDoc } = useStore()
  const today = todayISO()
  const [open, setOpen] = useState(false)
  const [rid, setRid] = useState('전체')
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const [kinds, setKinds] = useState<Kind[]>(['care', 'nurse', 'med', 'wound'])

  const residents = useMemo(() => state.residents.filter((r) => r.status !== '퇴소'), [state.residents])
  const picked = rid === '전체' ? residents : residents.filter((r) => r.id === rid)
  const days = useMemo(() => {
    const list: string[] = []
    let d = from
    while (d <= to && list.length < 400) {
      list.push(d)
      d = addDays(d, 1)
    }
    return list
  }, [from, to])

  const toggle = (k: Kind) => setKinds((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]))

  const monthQuick = (offset: number) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00`)
    d.setMonth(d.getMonth() + offset)
    const y = d.getFullYear()
    const m = d.getMonth() + 1
    const last = daysInMonth(y, m)
    setFrom(`${y}-${String(m).padStart(2, '0')}-01`)
    setTo(`${y}-${String(m).padStart(2, '0')}-${String(offset === 0 ? Number(today.slice(8)) : last).padStart(2, '0')}`)
  }

  const print = () => {
    const pages = picked.map((r) => {
      const rows = days.map((d) => {
        const care = state.care[`${r.id}|${d}`]
        const marks = care?.marks ?? {}
        const notes = Object.values(care?.notes ?? {}).filter(Boolean).join(' / ')
        const week = state.nurseWeek[`${r.id}|${startOfWeek(d)}`]
        const vital = week?.cells?.[d] ?? {}
        const nurseLine = [vital.bp ? `혈압 ${vital.bp}` : '', vital.temp ? `체온 ${vital.temp}` : ''].filter(Boolean).join(' · ')
        const orders = (state.meds ?? []).filter((m) => m.rid === r.id && d >= m.from && d <= m.to)
        const need = orders.reduce((a, m) => a + m.times.length, 0)
        const done = orders.reduce((a, m) => a + (state.medChecks[`${m.id}|${d}`] ?? []).length, 0)
        const wounds = (state.records?.['nurse-wound'] ?? []).filter((x) => x.rid === r.id && x.values.date === d)
        const counsel = state.counsel.filter((c) => c.rid === r.id && c.date === d)
        const outing = (state.records['m-1-5'] ?? []).filter((x) => x.rid === r.id && (x.values.outDate === d || x.values.backDate === d))
        const checks = Object.entries(state.checklists ?? {})
          .filter(([, sh]) => Object.keys(sh.cells).some((k) => k.endsWith(`|${d}`) && sh.cells[k]))
          .map(([k]) => k.split('|')[0])
        const parts: string[] = []
        if (kinds.includes('care')) parts.push(`제공 ${Object.values(marks).filter((v) => v && v.trim()).length}건${notes ? ` · ${notes}` : ''}`)
        if (kinds.includes('nurse') && (nurseLine || week?.special)) parts.push([nurseLine, week?.special].filter(Boolean).join(' · '))
        if (kinds.includes('med') && need) parts.push(`투약 ${done}/${need}`)
        if (kinds.includes('wound') && wounds.length) parts.push(wounds.map((w) => `욕창 ${w.values.site} ${w.values.depth} ${w.values.size}`).join(' / '))
        if (kinds.includes('counsel') && counsel.length) parts.push(counsel.map((c) => `상담 ${c.kind}`).join(' / '))
        if (kinds.includes('outing') && outing.length) parts.push(outing.map((o) => `${o.values.kind} ${o.values.outTime ?? ''}→${o.values.backTime ?? '미복귀'}`).join(' / '))
        if (kinds.includes('check') && checks.length) parts.push(`점검 ${Array.from(new Set(checks)).join(', ')}`)
        return [d.slice(5).replace('-', '.'), parts.join(' | ') || '—']
      })
      return (
        <PrintPage key={r.id} title={`${r.name} 기간 기록 모음`} sub={`${state.orgInfo.name} · ${from.replace(/-/g, '.')} ~ ${to.replace(/-/g, '.')} · ${r.grade} · ${r.room}`} wide approval="none">
          <PrintTable head={['날짜', '기록 내용']} widths={['9%', '91%']} rows={rows} />
          <div className="mt-1.5 text-[8.5px] text-neutral-600">
            표시 항목: {kinds.map((k) => KINDS.find((x) => x.k === k)?.label).join(' · ')} · {days.length}일 · 가상 데이터
          </div>
        </PrintPage>
      )
    })
    printDoc(<>{pages}</>)
    setOpen(false)
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="기간 출력 — 시작일~종료일을 정해 여러 기록을 한 번에 인쇄합니다"
        className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-transparent px-2.5 text-[13px] font-semibold text-hq-100 transition hover:border-white/30 hover:bg-white/10 hover:text-white sm:flex"
      >
        <Icon.print className="h-3.5 w-3.5 text-brand-300" />
        <span className="hidden 2xl:inline">기간 출력</span>
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title="기간 출력 — 월 단위 · 시작일~종료일"
        sub="어르신별로 기간 안의 기록을 한 장에 모아 인쇄합니다. 화면마다 따로 출력하지 않아도 됩니다."
        footer={
          <>
            <span className="mr-auto text-[12px] text-ink-600">{picked.length}명 · {days.length}일</span>
            <Btn onClick={() => setOpen(false)}>취소</Btn>
            <Btn variant="primary" onClick={print} disabled={!days.length || !picked.length}>
              <Icon.print className="h-4 w-4" /> 출력
            </Btn>
          </>
        }
      >
        <div className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">수급자</span>
              <Pick value={rid} onPick={setRid} size="sm" options={[{ value: '전체', label: '전체' }, ...residents.map((r) => ({ value: r.id, label: `${r.name} (${r.grade})` }))]} />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">시작일</span>
              <Inp type="date" value={from} onChange={setFrom} />
            </label>
            <label className="grid gap-1">
              <span className="text-[12px] font-bold text-ink-700">종료일</span>
              <Inp type="date" value={to} onChange={setTo} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-bold text-ink-700">빠른 기간</span>
            <Btn size="sm" onClick={() => monthQuick(0)}>이번 달</Btn>
            <Btn size="sm" onClick={() => monthQuick(-1)}>지난 달</Btn>
            <Btn size="sm" onClick={() => { const w = startOfWeek(today); setFrom(w); setTo(weekDates(w)[6]) }}>이번 주</Btn>
            <span className="ml-2 text-[11.5px] text-ink-600">월 단위로 저장된 기록은 그 달 전체가 그대로 담깁니다.</span>
          </div>
          <div>
            <div className="mb-1 text-[12px] font-bold text-ink-700">담을 기록</div>
            <div className="flex flex-wrap gap-1.5">
              {KINDS.map((k) => {
                const on = kinds.includes(k.k)
                return (
                  <button
                    key={k.k}
                    onClick={() => toggle(k.k)}
                    title={k.hint}
                    className={
                      on
                        ? 'rounded-lg border border-brand-400 bg-brand-50 px-2.5 py-1 text-[12.5px] font-semibold text-brand-800'
                        : 'rounded-lg border border-ink-200 bg-white px-2.5 py-1 text-[12.5px] font-semibold text-ink-700'
                    }
                  >
                    {on ? '☑' : '☐'} {k.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="rounded-lg border border-ink-200 bg-ink-50/50 px-3 py-2 text-[12.5px] leading-relaxed text-ink-700">
            {from && to ? `${fmtKo(from)} ~ ${fmtKo(to)} · ${days.length}일` : '기간을 정해 주세요.'} — 어르신 1명당 A4 1장으로 출력됩니다. 결재란은 이 요약 문서에는 넣지 않고,
            원본 서식(2-1·3-1) 출력물의 원래 자리에 들어갑니다.
          </div>
        </div>
      </Modal>
    </>
  )
}
