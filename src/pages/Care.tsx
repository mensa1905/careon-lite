import { Fragment, useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Sel } from '../components/ui'
import { InlinePick, StepBtn, type InlineOpt } from '../components/InlinePick'
import { CARE_CONDITIONS, CARE_ROWS, CARE_SECTIONS, INTAKE_LEVELS, MEAL_KINDS, WALK_KINDS } from '../data/catalog'
import { addDays, dowIdx, fmtKo, startOfWeek, weekDates, DOW, isWeekend, todayISO, isoOf } from '../lib/date'
import type { CareDay, MenuRecord } from '../lib/types'
import { PrintPage } from '../components/PrintDocs'
import { RecordSign, SignerMarks, recordSigners } from '../components/RecordSign'
import { DocToolbar } from '../components/DocMode'
import { EditFooterBar, FormGate, useEditGate, useResetEditOn } from '../components/EditGate'
import { logEdit } from '../lib/office'
import { docAction, hasRole, roleLabel, rolesTextOf } from '../lib/permissions'
import { importPlan, medText, vitalText, weekLinks, type DayLink } from '../lib/link'
import { rosterLine, rosterOf, suggestWriter, workingOn, writerNote } from '../lib/roster'
import { cn } from '../lib/cn'
import { crossCheckWeek, pressureOf } from '../lib/crossCheck'
import { excretionCount, type ExcretionTally } from '../lib/excretion'
import { CrossBanner } from '../components/CrossBanner'
import { PeriodBar, PeriodNav } from '../components/PeriodBar'

const EMPTY: CareDay = { marks: {}, texts: {}, notes: {} }
const AREAS = CARE_SECTIONS.map((s) => ({ key: s.key, label: s.label }))
/** 건강관리·간호관리 시간 — 2026-12-09 사용자 지시 「10분을 고정값으로 하고 거기서 더하기 빼기」.
 *  · 화면: 저장된 적이 없는 날은 기본 10분을 연한 글씨로 보여 주고, −/+가 이 10분에서 오르내린다.
 *  · 저장: −/+나 숫자 입력으로 실제로 손댄 날에만 값이 남는다(0까지 내리면 '0'으로 남는다).
 *  · 인쇄: 저장된 값만 찍는다 — 적지 않은 날에 10분이 저절로 찍히면 서명 없는 시간이 되기 때문이다. */
const DEFAULT_MIN: Record<string, number> = { healthMin: 10, nurseMin: 10 }
/** 표 칸 안 선택 버튼 — 제공 / 미제공 (2026-12-09 「미기록」은 없앴다) */
/* ── 목욕 제공 기록 — 아름다운요양원 요양기록지(2026) TABLE 3 r41~r44 그대로 ──
 *  날짜(월/일·요일) | 상태관찰(목욕 전·후: 혈압·체온·얼굴·입술·손톱색깔·피부손상·인지상태)
 *  | 특이사항(목욕 불가 사유) | 제공자 서명
 *  · 임의로 만들었던 방법(전신입욕·샤워…)·시간·보조자 칸은 원본에 없어 없앴다.
 *  · 위 주간 표의 「목욕」 칸과 같은 저장값(marks.bath)을 쓰므로 날짜·제공 여부가 항상 같다. */
type BathPhase = 'pre' | 'post'
const BATH_PHASES: { key: BathPhase; label: string }[] = [
  { key: 'pre', label: '목욕 전' },
  { key: 'post', label: '목욕 후' },
]
const BATH_OBS: {
  key: string
  label: string
  kind: 'text' | 'pick'
  placeholder?: string
  unit?: string
  opts?: string[]
}[] = [
  { key: 'Bp', label: '혈압', kind: 'text', placeholder: '120/80' },
  { key: 'Temp', label: '체온(℃)', kind: 'text', placeholder: '36.5' },
  /* 2026-12-10 사용자 지시 — 「정상」과 「양호」는 같은 뜻이라 한 가지만 남긴다(양호). */
  { key: 'Face', label: '얼굴', kind: 'pick', opts: ['양호', '창백', '홍조'] },
  { key: 'Lip', label: '입술', kind: 'pick', opts: ['양호', '청색증', '건조'] },
  { key: 'Nail', label: '손톱색깔', kind: 'pick', opts: ['양호', '청색증'] },
  { key: 'Skin', label: '피부손상', kind: 'pick', opts: ['없음', '발적', '찰과상'] },
  { key: 'Mind', label: '인지상태', kind: 'pick', opts: ['양호', '명료', '혼돈'] },
]
/** 저장 키 — bathPreBp / bathPostTemp … (주간 표의 혈압·체온 칸과 섞이지 않게 따로 둔다) */
const bathKey = (phase: BathPhase, key: string) => `bath${phase === 'pre' ? 'Pre' : 'Post'}${key}`
const BATH_OBS_KEYS = BATH_PHASES.flatMap((p) => BATH_OBS.map((o) => bathKey(p.key, o.key)))
/** 상태관찰·특이사항에 한 글자라도 적혔는가 */
const bathHasDetail = (day: CareDay) => [...BATH_OBS_KEYS, 'bathNote'].some((k) => (day.texts[k] ?? '').trim() !== '')
/** 목욕 제공자 서명 키 — 10-12 전자서명 관리에도 같은 기록으로 남는다 */
const bathSignKey = (rid: string, date: string) => `care-bath|${rid}|${date}|staff`
/** 목욕 기록에 잡히는 날 — 위 표에 ✓/●을 찍은 날 + 기본 목욕 요일 + 이미 적힌 날 */
const bathRowDays = (days: string[], bathDay: string, getDay: (d: string) => CareDay) =>
  days.filter((d) => {
    const m = getDay(d).marks.bath ?? ''
    return m === '✓' || m === '●' || DOW[dowIdx(d)] === bathDay || bathHasDetail(getDay(d))
  })

/* 2026-12-09 사용자 지시 — 「미기록」 선택지는 없앴다. 미기록은 기록이 없는 것 자체로 드러나고,
 *  고른 버튼을 한 번 더 누르면 값이 비워지는 동작(InlinePick)으로 잘못 찍은 것을 되돌린다.
 *  2026-12-10 사용자 지시 — 「미제공」도 없앴다. 제공을 했으면 ✓제공을 찍고, 제공하지 않은 날은
 *  빈칸으로 둔다(제공하지 않았다는 낱말 자체가 어르신을 부정하는 것처럼 읽힌다는 지적).
 *  예전 저장본의 ● 값은 지우지 않고 그대로 읽어 인쇄·교차점검에만 쓴다. */
const MARK_OPTS: InlineOpt[] = [{ value: '✓', label: '✓제공' }]
/** 식사 종류 — 저장 값은 그대로 두고 버튼 글자만 짧게 */
const MEAL_OPTS: InlineOpt[] = MEAL_KINDS.map((k) => ({
  value: k,
  label: k.replace(/^\d+\s*/, '').replace(/\s*\(.*\)$/, ''),
}))
/** 섭취량 — 전량 / 1/2이상 / 1/2미만 / 기타(거부·금식 등은 특이사항에 사유를 적는다) */
const INTAKE_OPTS: InlineOpt[] = INTAKE_LEVELS.map((k) => ({
  value: k,
  label: k === '1' ? '전량' : k.replace(/\s/g, ''),
  hint: k === '기타' ? '거부·금식 등 못 드신 사유는 이 영역 「특이사항」 칸에 적습니다' : undefined,
}))
/** 산책(외출) 동행 — 「없음」은 없앴다(2026-12-09). 안 나간 날은 빈칸으로 두고, 고른 값을 한 번 더 누르면 지워진다. */
const WALK_OPTS: InlineOpt[] = WALK_KINDS.map((k) => ({ value: k, label: k }))
/** 왼쪽 구분 열(좁은 칸)에 넣을 줄 나눔 — 50px 폭에서도 단어가 쪼개지지 않게 */
const SEC_LINES: Record<string, string[]> = {
  '신체활동 지원': ['신체활동', '지원'],
  '인지관리 및 의사소통': ['인지관리', '의사소통'],
  '건강 및 간호관리': ['건강·간호'],
  '기능회복훈련': ['기능', '회복훈련'],
}
/** 건강 및 간호관리 영역의 작성자 서명 — 내용을 3-1 간호일지에서 가져오므로
 *  서명은 간호조무사가 하고, 관리 책임자인 대표(원장)·시설장이 대신할 수 있다.
 *  요양보호사·조리원 등 다른 직책은 이 칸에 [내 서명] 버튼이 뜨지 않는다. */
const HEALTH_SIGN_ROLES = ['간호조무사', '대표', '시설장']
/** 모바일 섹션 머리줄에 쓰는 짧은 이름 */
const SEC_SHORT: Record<string, string> = {
  '신체활동 지원': '신체활동 지원',
  '인지관리 및 의사소통': '인지·의사소통',
  '건강 및 간호관리': '건강·간호관리',
  '기능회복훈련': '기능회복훈련',
}

export function CarePage() {
  const { state, rid, update, setFlash, printDoc, go, today, askReason } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()))
  /* 통합 탭 — 주간 기록지(원천) / 식사 도움(2-1-1) / 특이사항(2-1-3) */
  const [tab, setTab] = useState<'sheet' | 'meal' | 'special'>('sheet')
  /* 모바일에서 수급자 상태 카드는 기본 접힘 — 주간 표가 먼저 보이게 */
  const [statusOpen, setStatusOpen] = useState(false)
  const [writerOpen, setWriterOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  /* 작성자 칸에서 [전체]를 눌러 휴무·미배치까지 펼친 칸 — 키: '영역|날짜' */
  const [allStaffOpen, setAllStaffOpen] = useState<Record<string, boolean>>({})
  const gate = useEditGate()
  const editing = gate.editing
  useResetEditOn(rid, editing, gate.cancel)

  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const status = state.careStatus[rid] ?? { conditions: [], pressureSite: '', antiTool: '' }
  /* 로그인한 사람 — 대표(원장)·시설장만 다른 직원을 골라 대신 서명하고,
   * 일반 직원은 이름 목록 없이 본인 서명만 넣는다(5-2에서 그날 근무자일 때만). */
  const me = state.staff.find((s) => s.id === state.session?.userId)
  const isManager = !!me && (hasRole(me, '대표') || hasRole(me, '시설장'))

  /* 정리된 옛 메뉴(2-1-1·2-1-3)로 들어오면 이 화면의 해당 탭을 바로 연다 */
  const { tabHint, setTabHint } = useStore()
  useEffect(() => {
    if (!tabHint) return
    if (tabHint === 'meal' || tabHint === 'special') setTab(tabHint)
    setTabHint(null)
  }, [tabHint, setTabHint])

  /* ── 하루 기록 찍기(선택 항목 가로 버튼) 판은 없앴다 ──
   * 이제 주간 표의 각 요일 칸 안에 선택 버튼이 직접 들어 있어, 일지를 보는 자리에서
   * 한 번 누르면 그 값이 찍힌다. */

  const getDay = (date: string): CareDay => state.care[`${rid}|${date}`] ?? EMPTY
  /** 이번 주에 저장된 기록이 있는가 — [작성]과 [수정]을 가른다 */
  const hasWeekData = days.some((d) => {
    const x = getDay(d)
    return Object.keys(x.marks).length > 0 || Object.keys(x.texts).length > 0 || Object.keys(x.notes).length > 0
  })

  const counts = useMemo(() => {
    let on = 0
    let missing = 0
    days.forEach((date) => {
      const d = getDay(date)
      CARE_ROWS.forEach((r) => {
        if (r.kind !== 'mark') return
        const v = d.marks[r.key]
        if (v === '✓') on++
        else missing++
      })
    })
    return { on, missing }
  }, [days, state.care, rid])

  const patch = (date: string, fn: (d: CareDay) => void) =>
    update((s) => {
      const k = `${rid}|${date}`
      const cur = s.care[k] ?? { marks: {}, texts: {}, notes: {} }
      const next: CareDay = { marks: { ...cur.marks }, texts: { ...cur.texts }, notes: { ...cur.notes } }
      fn(next)
      s.care[k] = next
    })

  const setText = (date: string, key: string, val: string) =>
    patch(date, (d) => {
      d.texts[key] = val
    })

  const setNote = (date: string, area: string, val: string) =>
    patch(date, (d) => {
      d.notes[area] = val
    })

  /* 작성자: 날짜별 지정 → 영역 기본 작성자 → 그날 근무자 순으로 정한다 */
  const writerOn = (area: string, date: string) =>
    state.careWriters[`${rid}|${area}|${date}`] ??
    state.careWriters[`${rid}|${area}`] ??
    suggestWriter(state, date, area)
  const setWriter = (area: string, date: string, staffId: string) =>
    update((d) => {
      d.careWriters[`${rid}|${area}|${date}`] = staffId
    })
  const setAreaWriter = (area: string, staffId: string) =>
    update((d) => {
      d.careWriters[`${rid}|${area}`] = staffId
    })
  /** 영역별 기본 작성자(주간 기준) */
  const writerOf = (area: string) => state.careWriters[`${rid}|${area}`] ?? suggestWriter(state, today, area)

  /* 2-1의 작성자는 담당자(수급자 정보) 이거나 이번 주 영역 작성자다 */
  const myId = state.session?.userId ?? ''
  const weekWriters = AREAS.map((a) => writerOn(a.key, days[0]))
  const careAuthor = weekWriters.includes(myId) ? myId : resident.staffId
  const acc = docAction(state, 'care', hasWeekData, careAuthor)
  /* 찍기 — 조회 모드에서 버튼 한 번이면 수정 모드로 바뀌면서 그 값이 바로 찍힌다 */
  const stamp = (fn: () => void) => {
    if (!acc.canWrite && !acc.canEdit) {
      setFlash(acc.lockReason)
      return
    }
    if (!editing) {
      gate.begin()
      setFlash('수정 모드로 바뀌었습니다 — 찍은 값은 [저장]을 눌러야 반영됩니다.')
    }
    fn()
  }
  /** 글자를 치거나 숫자를 고칠 때도 수정 모드로 들어간다(조회 상태에서 바로 입력) */
  const touch = () => {
    if (!editing) stamp(() => {})
  }
  /* 표 칸 안 버튼이 부르는 찍기 — 모두 stamp를 거쳐 권한·수정 모드를 함께 처리한다 */
  const pickMark = (date: string, key: string, v: string) =>
    /* 마감된 날의 기록을 고치거나 지우면 사유를 받아 변경 이력에 남긴다 */
    (() => {
      const before = getDay(date).marks[key] ?? ''
      const closed = !!state.closings?.[`${rid}|${date}`]
      if (closed && before !== v) {
        const label = CARE_ROWS.find((r) => r.key === key)?.label ?? key
        askReason({
          title: `${rid} — ${date} 마감된 기록 수정`,
          sub: `2-1 요양급여제공기록 · ${label} (${before || '미기록'} → ${v || '미기록'}). 마감된 날은 사유를 남겨야 고칠 수 있습니다.`,
          label: '수정·취소 사유',
          placeholder: '예) 반 이상이 아니라 전량 드셔서 섭취량을 고쳤습니다.',
          onOk: (reason) => {
            stamp(() =>
              patch(date, (x) => {
                x.marks[key] = v
              }),
            )
            update((d) => {
              logEdit(d, {
                by: state.session?.userId ?? '직3',
                target: `2-1 요양급여제공기록 · ${rid} · ${date} · ${label}`,
                rid,
                date,
                action: v ? '수정' : '취소',
                reason,
                before: before || '미기록',
                after: v || '미기록',
              })
            })
            setFlash('사유와 함께 고쳤습니다. 원래 기록·사유는 변경 이력(2-8)에 남습니다.')
          },
        })
        return
      }
      stamp(() =>
        patch(date, (x) => {
          x.marks[key] = v
        }),
      )
    })()
  const pickText = (date: string, key: string, v: string) => stamp(() => setText(date, key, v))
  /* 섭취량 「기타」 — 거부·금식 등 못 먹은 사유는 같은 영역 「특이사항」 칸에 적도록 안내한다 */
  const pickIntake = (date: string, v: string) => {
    const was = getDay(date).texts.intake ?? ''
    pickText(date, 'intake', v)
    if (v === '기타' && was !== '기타') setFlash('섭취량 「기타」 — 거부·금식 등 사유는 이 영역 「특이사항」 칸에 적어 주세요.')
  }
  const stepCount = (date: string, key: string, delta: number) =>
    stamp(() =>
      patch(date, (x) => {
        const cur = x.texts[key] ?? ''
        const base = cur === '' ? (DEFAULT_MIN[key] ?? 0) : Number(cur) || 0
        const n = Math.max(0, base + delta)
        /* 기본 10분이 있는 칸은 0도 '0'으로 남긴다 — 지운 빈칸과 0분을 구분해야 화면에 0이 유지된다 */
        x.texts[key] = n ? String(n) : DEFAULT_MIN[key] !== undefined ? '0' : ''
      }),
    )
  /** 작성자 지정 — 당일 근무자 버튼 한 번이면 수정 모드로 바뀌면서 그 사람이 찍힌다.
   *  이미 그 사람인 칸을 한 번 더 눌러도 비우지 않는다(작성자 칸은 빌 수 없다). */
  const pickWriter = (area: string, date: string, id: string) => {
    if (!id || id === writerOn(area, date)) return
    stamp(() => setWriter(area, date, id))
  }
  const links = useMemo(() => weekLinks(state, rid, weekStart), [state, rid, weekStart])
  /* 서식 교차점검 — 3-1 간호기록지·12-8 욕창관리와 이번 주 값이 어긋난 곳 */
  const issues = useMemo(() => crossCheckWeek(state, rid, weekStart), [state, rid, weekStart])
  /* 12-8 욕창예방 관리의 이번 주 단계 — 3-1에서 욕창 '유'로 적힌 날과 함께 보여 준다 */
  const p32 = pressureOf(state, rid, weekStart)
  const woundDays = days.filter((d) => (state.nurseWeek?.[`${rid}|${weekStart}`]?.cells?.[d]?.pressure ?? '') === '유')
  const linkedDays = links.filter((l) => l.any)

  /** 당일 근무자 자동 매칭 — 날짜별로 직접 고른 칸은 그대로 두고,
   *  기본 작성자가 휴무·미배치인 날만 5-2의 그날 근무자로 채운다. */
  const autoMatch = () => {
    const picks: [string, string, string][] = []
    let blankDays = 0
    AREAS.forEach((a) => {
      days.forEach((date) => {
        if (!workingOn(state, date).length) {
          if (a.key === AREAS[0].key) blankDays += 1
          return
        }
        if (state.careWriters[`${rid}|${a.key}|${date}`]) return
        const cur = writerOn(a.key, date)
        if (cur && writerNote(state, cur, date).working) return
        const next = suggestWriter(state, date, a.key)
        if (next && next !== cur) picks.push([a.key, date, next])
      })
    })
    update((d) => {
      picks.forEach(([area, date, id]) => {
        d.careWriters[`${rid}|${area}|${date}`] = id
      })
    })
    const parts: string[] = []
    if (picks.length) parts.push(`${picks.length}칸을 당일 근무자로 채웠습니다`)
    if (blankDays) parts.push(`${blankDays}일은 5-2 근무일정표가 비어 있어 그대로 두었습니다`)
    setFlash(
      parts.length
        ? `5-2 기준 ${parts.join(' · ')}. 직접 고른 칸은 바꾸지 않았습니다.`
        : '모든 칸이 이미 당일 근무자로 지정되어 있습니다.',
    )
  }

  const toggleCondition = (c: string) =>
    update((d) => {
      const cur = d.careStatus[rid] ?? { conditions: [], pressureSite: '', antiTool: '' }
      d.careStatus[rid] = {
        ...cur,
        conditions: cur.conditions.includes(c) ? cur.conditions.filter((x) => x !== c) : [...cur.conditions, c],
      }
    })

  const setStatusText = (field: 'pressureSite' | 'antiTool', val: string) =>
    update((d) => {
      const cur = d.careStatus[rid] ?? { conditions: [], pressureSite: '', antiTool: '' }
      d.careStatus[rid] = { ...cur, [field]: val }
    })

  const copyPrev = (from: string, to: string) => {
    const src = getDay(from)
    update((d) => {
      d.care[`${rid}|${to}`] = {
        marks: { ...src.marks },
        texts: { ...src.texts },
        notes: { ...src.notes },
      }
    })
    setFlash(`${fmtKo(from)} 기록을 ${fmtKo(to)}로 복사했습니다.`)
    setCopyOpen(false)
  }

  const bathDone = days.filter((d) => (getDay(d).marks.bath ?? '') === '✓').length
  /* 배설 관찰 기록(2-2 m-2-2) — 이번 주·이 어르신 것만 */
  const bowelRows = (state.records['m-2-2'] ?? [])
    .filter((r) => r.rid === rid && (r.values.date ?? '') >= days[0] && (r.values.date ?? '') <= days[6])
    .slice()
    .sort((a, b) => `${a.values.date ?? ''} ${a.values.time ?? ''}`.localeCompare(`${b.values.date ?? ''} ${b.values.time ?? ''}`))
  const bowelName = (v: string) => state.staff.find((s) => s.id === v)?.name ?? v
  /* 주간 특이사항 및 조치사항 — 원본 요양기록지 맨 아래 칸 */
  const weekNote =
    (state.records['care-week'] ?? []).find((r) => r.id === `cw|${rid}|${weekStart}`)?.values.note ?? ''
  /* 목욕 제공 기록에 잡히는 날 — 위 표 ✓/● + 목욕 요일 + 이미 적힌 날. 위·아래가 같은 marks.bath를 쓴다 */
  const bathDates = bathRowDays(days, resident.bathDay, getDay)
  const bathOtherDays = days.filter((d) => !bathDates.includes(d))
  const bathSignedCount = bathDates.filter((d) => !!state.docSigns?.[bathSignKey(rid, d)]).length
  const workingToday = workingOn(state, today).map((p) => `${p.name}(${p.label})`)
  const dayHasNoStaff = days.filter((d) => workingOn(state, d).length === 0)

  /* ── 출력: [별지 제16호서식] 장기요양급여 제공기록지 ── */
  const sheet = (weekDays: string[], monthLabel: string, sub: string) => (
    <PrintPage title={`(${monthLabel}) 장기요양급여 제공기록지 (시설급여/단기보호)`} sub={sub} wide>
      <table className="w-full border-collapse text-[8.5px]">
        <tbody>
          <tr>
            <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">수급자명</th>
            <td className="border border-neutral-500 px-1 py-0.5">{resident.name}</td>
            <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">생년월일</th>
            <td className="border border-neutral-500 px-1 py-0.5">{resident.birth}</td>
            <th className="w-[72px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">장기요양등급</th>
            <td className="border border-neutral-500 px-1 py-0.5">{resident.grade}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">인정번호</th>
            <td className="border border-neutral-500 px-1 py-0.5">{resident.certNo}</td>
            <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">침실</th>
            <td className="border border-neutral-500 px-1 py-0.5">{resident.room}</td>
            <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">장기요양기관</th>
            <td className="border border-neutral-500 px-1 py-0.5">아름다운요양원 (00000000000)</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">수급자 상태</th>
            <td colSpan={5} className="border border-neutral-500 px-1 py-0.5 leading-relaxed">
              {CARE_CONDITIONS.map((c) => `${status.conditions.includes(c) ? '☑' : '□'} ${c}`).join('  ')}
              {status.pressureSite ? `  · 욕창 부위: ${status.pressureSite}` : ''}
              {status.antiTool ? `  · 욕창방지 보조도구: ${status.antiTool}` : ''}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="mt-1 w-full border-collapse text-[8.5px]">
        <tbody>
          <tr>
            <th className="w-[168px] border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">날짜(요일)</th>
            {weekDays.map((d) => (
              <th key={d} className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-center font-bold">
                ({DOW[dowIdx(d)]}) {Number(d.slice(5, 7))}.{d.slice(8)}
              </th>
            ))}
          </tr>
          {CARE_SECTIONS.map((sec) => {
            const rows = CARE_ROWS.filter((r) => r.section === sec.label)
            return (
              <Fragment key={sec.key}>
                <tr>
                  <td colSpan={8} className="border border-neutral-500 bg-neutral-200 px-1 py-0.5 text-left font-bold">
                    {sec.label}
                  </td>
                </tr>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <th className="border border-neutral-500 px-1 py-0.5 text-left font-medium">{row.label}</th>
                    {weekDays.map((d) => {
                      const day = getDay(d)
                      let val = ''
                      if (row.key === 'bath') {
                        /* 원본 서식의 「목욕」 칸은 제공 여부만 — 방법·시간은 원본에 없는 항목이라 적지 않는다 */
                        const bv = day.marks.bath ?? ''
                        val = bv === '●' ? '' : bv
                      } else if (row.key === 'toilet') {
                        /* 화장실이용 · 기저귀 교환 — 2-4 배설관찰기록에서 자동 집계(손으로 적지 않는다) */
                        const c = excretionCount(state, rid, d, day.texts.toilet)
                        val = c.n ? `${c.n}${row.unit ?? ''}` : ''
                      } else if (row.kind === 'mark') {
                        /* 예전 저장본의 ●(미제공) 표시는 인쇄에는 찍지 않는다 — 2026-12-10 지시로 미제공은 없앴다 */
                        const mv = day.marks[row.key] ?? ''
                        val = mv === '●' ? '' : mv
                      } else if (row.kind === 'count') val = day.texts[row.key] ? `${day.texts[row.key]}${row.unit ?? ''}` : ''
                      else if (row.kind === 'text') val = day.texts[row.key] ?? ''
                      else if (row.key === 'mealKind')
                        /* 복수 선택 — 「1 일반식, 4 보충식」의 앞 번호를 떼고 「일반식, 보충식」으로 */
                        val = (day.texts.mealKind ?? '')
                          .split(',')
                          .map((s) => s.trim().replace(/^\d+\s*/, ''))
                          .filter(Boolean)
                          .join(', ')
                      else if (row.key === 'intake') val = day.texts.intake === '1' ? '전량' : day.texts.intake ?? ''
                      else if (row.key === 'walk') val = day.texts.walk ?? ''
                      else if (row.key === 'vitals')
                        val = [day.texts.bp, day.texts.temp ? `${day.texts.temp}℃` : ''].filter(Boolean).join(' / ')
                      return (
                        <td key={d} className="border border-neutral-500 px-1 py-0.5 text-center leading-tight">
                          {val}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr>
                  <th className="border border-neutral-500 px-1 py-0.5 text-left font-medium">특이사항</th>
                  {weekDays.map((d) => (
                    <td key={`n-${d}`} className="border border-neutral-500 px-1 py-0.5 align-top leading-snug">
                      {getDay(d).notes[sec.key] || ''}
                    </td>
                  ))}
                </tr>
                <tr>
                  {/* 원본 서식처럼 「작성자 성명」 줄을 두고, 요일 칸 안에 (서명)을 찍는다 */}
                  <th className="border border-neutral-500 px-1 py-0.5 text-left font-bold">작성자 성명</th>
                  {weekDays.map((d) => {
                    const wid = writerOn(sec.key, d)
                    const sigs = recordSigners(state, 'care', `${rid}|${d}|${sec.key}`)
                    const note = writerNote(state, wid, d)
                    const who = state.staff.find((s) => s.id === wid)
                    return (
                      <td key={`w-${d}`} className="border border-neutral-500 px-1 py-0.5 text-center align-middle">
                        {sigs.length ? (
                          /* 서명한 사람마다 한 줄씩 위아래로 — 이름도 서명 아래에 작게 남긴다 */
                          <SignerMarks signers={sigs} height={24} />
                        ) : note.working && who ? (
                          <div className="leading-tight">
                            {who.name}
                            <div className="text-[7px] text-neutral-400">(서명)</div>
                          </div>
                        ) : null}
                      </td>
                    )
                  })}
                </tr>
              </Fragment>
            )
          })}
          <tr>
            <th className="border border-neutral-500 px-1 py-0.5 text-left font-bold">입·퇴소 / 외박·복귀 / 외출시간</th>
            {weekDays.map((d) => (
              <td key={`io-${d}`} className="border border-neutral-500 px-1 py-0.5 text-[8px] leading-tight">
                {getDay(d).texts.io || ''}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {/* ── 주간 특이사항 및 조치사항 — 원본 요양기록지 TABLE 3 r45~r48 ── */}
      <table className="mt-1 w-full border-collapse text-[8px]">
        <tbody>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5 text-left font-bold">
              주간 특이사항 및 조치사항{' '}
              <span className="font-normal">
                (목욕/배설/식이/수면/욕창/어르신교육-낙상예방,욕창예방,관절구축예방,노인학대예방)
              </span>
            </th>
          </tr>
          <tr>
            <td className="h-[46px] whitespace-pre-wrap border border-neutral-500 px-1 py-0.5 align-top leading-snug">
              {weekNote}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="mt-1 text-[8px] text-neutral-500">
        ■ 노인장기요양보험법 시행규칙 [별지 제16호서식] · 210mm×297mm[백상지 80g/㎡] · 아름다운요양원 양식 준용(가상 데이터)
      </div>
    </PrintPage>
  )

  const printWeek = () =>
    printDoc(sheet(days, `${days[0].slice(0, 4)}년 ${Number(days[0].slice(5, 7))}월`, `${resident.name} · ${resident.grade} · ${fmtKo(days[0])} ~ ${fmtKo(days[6])}`))

  const printMonth = () => {
    const first = `${days[0].slice(0, 7)}-01`
    const lastDay = new Date(Number(days[0].slice(0, 4)), Number(days[0].slice(5, 7)), 0).getDate()
    const last = isoOf(Number(days[0].slice(0, 4)), Number(days[0].slice(5, 7)), lastDay)
    const weeks: string[] = []
    let cur = startOfWeek(first)
    while (cur <= last) {
      weeks.push(cur)
      cur = addDays(cur, 7)
    }
    printDoc(
      <>
        {weeks.map((w) => (
          <Fragment key={w}>
            {sheet(weekDates(w), `${w.slice(0, 4)}년 ${Number(w.slice(5, 7))}월`, `${resident.name} · ${resident.grade} · ${fmtKo(weekDates(w)[0])} ~ ${fmtKo(weekDates(w)[6])}`)}
          </Fragment>
        ))}
      </>,
    )
  }

  return (
    <>
      <PageHead
        no="2-1"
        title="요양급여제공 기록"
        sign={tab === 'sheet'}
        signScope={`${resident.id}|${weekStart}`}
        desc="아름다운요양원이 쓰는 노인장기요양보험법 시행규칙 [별지 제16호서식] 장기요양급여 제공기록지(시설급여) 항목·순서 그대로입니다. 아래 주간 일지의 요일 칸 안 버튼을 누르면 그 자리에서 바로 찍힙니다."
        actions={
          <>
            <Btn onClick={printMonth}>
              <Icon.doc className="h-4 w-4" /> 월간 기록지
            </Btn>
            <Btn onClick={printWeek}>
              <Icon.print className="h-4 w-4" /> 주간 기록지
            </Btn>
          </>
        }
      />

      {/* 기간 이동 줄 — 2·3번 모든 화면에서 PageHead 바로 아래 같은 자리(2026-12-10) */}
      <PeriodBar
        label="주간"
        right={<Badge tone="brand">{resident.name} · {resident.grade}</Badge>}
      >
        <PeriodNav
          text={`${days[0].replace(/-/g, '.')} ~ ${days[6].replace(/-/g, '.')}`}
          onPrev={() => setWeekStart(addDays(weekStart, -7))}
          onNext={() => setWeekStart(addDays(weekStart, 7))}
          onCurrent={() => setWeekStart(startOfWeek(todayISO()))}
          currentLabel="이번 주"
          isCurrent={weekStart === startOfWeek(todayISO())}
          prevLabel="이전 주"
          nextLabel="다음 주"
          currentTitle="이번 주로 이동"
        />
        <span className="flex items-center gap-2 text-[12.5px]">
          <span className="font-semibold text-ink-700">제공 <b className="num text-brand-700">{counts.on}</b></span>
          <span className="font-semibold text-ink-700">
            미입력 <b className={cn('num', counts.missing ? 'text-warn-700' : 'text-brand-700')}>{counts.missing}</b>
          </span>
        </span>
      </PeriodBar>

      {/* ── 통합 탭 — 2-1-1·2-1-3은 따로 들어가지 않고 이 화면 안에서 본다.
          2026-12-10 사용자 지시 — 1-1 수급자 개인편철 상단 탭처럼 «누를 수 있는 버튼»으로 보이게.
          색은 1-1(진한 초록)과 구분해 인디고로 둔다. ── */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label="2-1 요양급여 기록 탭"
          data-care-tabs="1"
          className="flex items-stretch gap-1.5 overflow-x-auto rounded-2xl border border-indigo-200 bg-indigo-100/70 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
        >
          {(
            [
              ['sheet', '2-1', '주간 기록지', '별지 제16호서식 · 7일 전체'],
              ['meal', '2-1-1', '식사 도움', '통합 · 어르신 × 요일'],
              ['special', '2-1-3', '특이사항', '통합 · 주간 모아보기'],
            ] as const
          ).map(([k, no, label, hint]) => {
            const on = tab === k
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={on}
                aria-current={on ? 'page' : undefined}
                data-on={on ? '1' : undefined}
                onClick={() => setTab(k)}
                title={hint}
                className={cn(
                  'flex min-h-[48px] shrink-0 grow flex-col items-start justify-center gap-[2px] rounded-xl border px-3 py-1.5 text-left transition',
                  on
                    ? 'border-indigo-800 bg-gradient-to-b from-indigo-600 to-indigo-800 text-white shadow-[0_6px_16px_-6px_rgba(49,46,129,0.75)] ring-2 ring-indigo-300'
                    : 'border-indigo-200 bg-gradient-to-b from-white to-indigo-50 text-ink-800 hover:-translate-y-px hover:border-indigo-400 hover:from-white hover:to-indigo-100 hover:text-indigo-900 hover:shadow-[0_3px_10px_-6px_rgba(49,46,129,0.55)]',
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      'num rounded px-1 text-[11px] font-extrabold leading-4 tracking-tight',
                      on ? 'bg-white/25 text-white' : 'bg-indigo-100 text-indigo-800',
                    )}
                  >
                    {no}
                  </span>
                  <span className="whitespace-nowrap text-[13.5px] font-bold">{label}</span>
                </span>
                <span className={cn('whitespace-nowrap text-[11px] font-semibold leading-tight', on ? 'text-indigo-100' : 'text-ink-600')}>
                  {hint}
                </span>
              </button>
            )
          })}
        </div>
        <span className="text-[12px] text-ink-600">예전 2-1-1·2-1-3 메뉴는 이 화면의 탭으로 합쳤습니다 — 같은 내용을 두 번 적지 않습니다.</span>
      </div>

      {/* 2026-12-03 — 뒷면 4개 기록지는 2-2~2-5 화면으로 나갔다(원본 양식 그대로) */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-2.5 py-2">
        <span className="mr-1 text-[12px] font-bold text-ink-700">뒷면 기록지</span>
        {(
          [
            ['care-diet', '2-2', '식이형태 및 섭취량'],
            ['care-oral', '2-3', '구강관리'],
            ['care-excretion', '2-4', '배설관찰기록'],
            ['care-bath', '2-5', '목욕기록'],
          ] as const
        ).map(([key, no, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => go(key)}
            className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white px-2 py-[5px] text-[12.5px] font-semibold text-ink-800 transition hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700"
          >
            <span className="num rounded bg-ink-100 px-1 text-[11px] font-bold text-ink-700">{no}</span>
            {label}
            <Icon.chevron className="h-3 w-3" />
          </button>
        ))}
        <span className="ml-auto hidden text-[11.5px] text-ink-600 sm:inline">목욕·배설 기록은 2-5·2-4에서 봅니다(같은 저장값)</span>
      </div>

      {tab === 'sheet' ? (
        <>
      <CrossBanner items={issues} scopeLabel={`${resident.name} · 이번 주`} />

      <DocToolbar
        editing={editing}
        hasData={hasWeekData}
        onEdit={() => {
          if (!acc.canWrite && !acc.canEdit) {
            setFlash(acc.lockReason)
            return
          }
          gate.begin()
        }}
        onSave={() => {
          gate.save()
          setFlash('급여기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        canWrite={acc.canWrite}
        canEdit={acc.canEdit}
        lockReason={acc.lockReason}
        meta={
          <>
            <span>{resident.name} · {resident.grade}</span>
            <span className="num">
              {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
            </span>
          </>
        }
        extra={
          editing ? (
            <>
              <Btn size="sm" onClick={() => setCopyOpen(true)}>
                <Icon.copy className="h-3.5 w-3.5" /> 전일 기록 복사
              </Btn>
              {isManager ? (
                <>
                  <Btn size="sm" onClick={() => setWriterOpen(true)}>
                    <Icon.user className="h-3.5 w-3.5" /> 작성자 지정
                  </Btn>
                  <Btn size="sm" variant="primary" onClick={autoMatch}>
                    <Icon.check className="h-3.5 w-3.5" /> 당일 근무자 자동 매칭
                  </Btn>
                </>
              ) : null}
            </>
          ) : null
        }
      />

      {/* ── 모바일 요약줄 — 카드 대신 한 줄로 접어 두고 [상세 펼치기]로 연다 ── */}
      <div className="mb-2 flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2 md:hidden">
        <Icon.user className="h-4 w-4 shrink-0 text-brand-600" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 text-[12.5px]">
            <b className="text-ink-900">{resident.name}</b>
            <span className="text-ink-600">{resident.grade} · {resident.room}</span>
            {resident.posture !== '활동' ? <Badge tone="warn">{resident.posture}</Badge> : null}
            <span className="text-ink-600">상태 {status.conditions.length}개</span>
          </div>
          <div className="truncate text-[11.5px] text-ink-600">
            {status.conditions.length ? status.conditions.slice(0, 6).join(' · ') : '표시된 상태 없음'}
          </div>
        </div>
        <button
          onClick={() => setStatusOpen((v) => !v)}
          className="shrink-0 rounded-lg border border-ink-200 px-2 py-1 text-[12px] font-bold text-ink-800"
        >
          {statusOpen ? '상세 접기' : '상세 펼치기'}
        </button>
      </div>

      {/* ── 기록지 머리말: 수급자 상태 ── */}
      <Card className={cn('mb-3', !(statusOpen || editing) && 'hidden md:block')}>
        <CardHead
          title="수급자 상태"
          sub="기록지 첫 장의 수급자 상태·욕창 표시입니다. 항목을 눌러 표시를 켜고 끕니다."
          icon={<Icon.user />}
          right={<Badge tone="gray">별지 제16호서식 머리말</Badge>}
        />
        <FormGate editing={editing} className="block">
          <div className="grid gap-4 p-4 xl:grid-cols-[268px_minmax(0,1fr)]">
          <div className="grid gap-y-1 text-[13px]">
            {[
              ['수급자명', resident.name],
              ['생년월일', resident.birth],
              ['장기요양등급', resident.grade],
              ['장기요양인정번호', resident.certNo],
              ['침실', resident.room],
              ['장기요양기관', '아름다운요양원'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 border-b border-dashed border-ink-100 pb-0.5">
                <span className="w-[104px] shrink-0 whitespace-nowrap text-ink-700">{k}</span>
                <span className={cn('font-semibold text-ink-800', k === '장기요양기관' ? 'text-[12.5px]' : 'num')}>{v}</span>
              </div>
            ))}
          </div>
          <div>
            <div className="flex flex-wrap gap-1">
              {CARE_CONDITIONS.map((c) => (
                <button
                  key={c}
                  onClick={() => toggleCondition(c)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg border-2 px-2 py-[5px] text-[12.5px] font-semibold transition',
                    status.conditions.includes(c)
                      ? 'border-brand-700 bg-brand-100 text-brand-900'
                      : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:text-brand-800',
                  )}
                >
                  <span className={cn('text-[12.5px] leading-none', status.conditions.includes(c) ? 'text-brand-700' : 'text-ink-700')}>
                    {status.conditions.includes(c) ? '☑' : '□'}
                  </span>
                  {c}
                </button>
              ))}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-700">
                욕창 부위
                <input
                  value={status.pressureSite}
                  onChange={(e) => setStatusText('pressureSite', e.target.value)}
                  placeholder="예) 천골부"
                  className="field-sm flex-1"
                />
              </label>
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-700">
                욕창방지 보조도구
                <input
                  value={status.antiTool}
                  onChange={(e) => setStatusText('antiTool', e.target.value)}
                  placeholder="예) 에어매트"
                  className="field-sm flex-1"
                />
              </label>
            </div>
          </div>
          </div>
        </FormGate>
      </Card>

      {/* ━━ 주간 표 — 요일 칸 안에 선택 버튼이 직접 들어 있어 일지에서 바로 찍는다 ━━ */}
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">
          <Badge tone="brand">
            {resident.name} · {resident.grade}
          </Badge>
          <Badge tone="gray">{resident.mealForm}</Badge>
          <Badge tone="blue">{resident.dietKind}</Badge>
          {resident.posture !== '활동' ? <Badge tone="warn">{resident.posture}</Badge> : null}
          <span className="hidden h-4 w-px bg-ink-200 sm:block" />
          <span className="flex items-center gap-2 text-[12.5px]">
            <span className="font-semibold text-ink-700">
              제공 <b className="num text-brand-700">{counts.on}</b>
            </span>
            <span className="font-semibold text-ink-700">
              미입력 <b className={cn('num', counts.missing ? 'text-warn-700' : 'text-brand-700')}>{counts.missing}</b>
            </span>
            <span className="hidden font-semibold text-ink-700 sm:inline">
              오늘 근무 <b className="text-accent-700">{workingToday.join('·') || '없음'}</b>
            </span>
          </span>
          <div className="ml-auto hidden items-center gap-2 text-[12.5px] text-ink-700 md:flex">
            <span className="inline-flex items-center gap-1">
              <span className="grid h-5 w-5 place-items-center rounded-md border border-brand-200 bg-brand-50 text-[12px] font-bold text-brand-700">✓</span>
              제공
            </span>
            <span className="inline-flex items-center gap-1 text-[12px] text-ink-600">누른 값을 한 번 더 누르면 지워집니다</span>
          </div>
        </div>

        {/* 5-2 근무일정표 연동 줄 — 날짜별 근무자는 작성자를 고르는 대표·시설장에게만 보여 준다
         *  (일반 직원 화면은 원본 서식처럼 이름 없이 깔끔하게 둔다). */}
        {isManager ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-ink-100 bg-ink-50/50 px-4 py-2 text-[12px]">
            <span className="inline-flex items-center gap-1 font-bold text-ink-800">
              <Icon.clock className="h-3.5 w-3.5 text-brand-600" /> 5-2 연동
            </span>
            {days.map((d) => {
              const on = workingOn(state, d)
              return (
                <span key={`r-${d}`} className="hidden items-center gap-1 rounded-md border border-ink-100 bg-white px-1.5 py-[2px] sm:inline-flex">
                  <b className="text-ink-600">{DOW[dowIdx(d)]}</b>
                  <span className={cn('font-semibold', on.length ? 'text-ink-700' : 'text-danger-600')}>{on.length ? rosterLine(state, d) : '미배치'}</span>
                </span>
              )
            })}
            <span className="text-[12px] font-semibold text-ink-700 sm:hidden">
              {dayHasNoStaff.length ? `근무자 없는 날 ${dayHasNoStaff.length}일` : '날짜별 근무자는 표 머리글에'}
            </span>
            <Btn size="xs" className="ml-auto" onClick={() => go('shift')}>
              5-2 근무일정표 열기
            </Btn>
          </div>
        ) : null}
        {dayHasNoStaff.length ? (
          <div className="border-b border-warn-200 bg-warn-50 px-4 py-1.5 text-[12.5px] font-semibold text-warn-800">
            <span className="sm:hidden">근무자 없는 날 {dayHasNoStaff.length}일 — 기록지 작성자를 먼저 지정하세요.</span>
            <span className="hidden sm:inline">
              {dayHasNoStaff.map((d) => fmtKo(d)).join(', ')} — 5-2 근무일정표에 근무자가 없습니다. 기록지 작성자를 먼저 지정하세요.
            </span>
          </div>
        ) : null}

        {/* 조회 모드 안내 — 표 칸 안 버튼이 바로 찍힌다 */}
        {!editing ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-brand-100 bg-brand-50/40 px-3 py-1.5 text-[12px] font-semibold text-brand-800 sm:px-4">
            <Icon.pen className="h-3 w-3" />
            <span>칸 안 버튼을 한 번 누르면 수정 모드로 바뀌며 그 값이 찍힙니다</span>
            <span className="text-brand-600">· 고른 버튼을 한 번 더 누르면 지워집니다</span>
            {isManager ? (
              <span className="hidden text-ink-700 sm:inline">· 영역마다 맨 아래 작성자 줄은 5-2 근무자 버튼을 눌러 바로 지정합니다</span>
            ) : null}
          </div>
        ) : null}

        {/* 모바일: 어느 칸부터 손대야 하는지 바로 보이게 */}
        <div className="flex items-center justify-between gap-2 border-b border-ink-100 bg-white px-3 py-1.5 text-[12px] font-semibold text-ink-700 sm:hidden">
          <span>옆으로 밀면 나머지 요일 · 칸 안 버튼을 그냥 누르세요</span>
          <span className="shrink-0 text-[11px] text-ink-600">✓제공</span>
        </div>

        {/* 표 칸 안 버튼 — 조회 모드에서 한 번 누르면 수정 모드로 바뀌며 그 값이 찍힌다. */}
        <div data-ro={editing ? undefined : '1'} className="freeze-tbl overflow-x-auto">
          <table className="care-matrix w-full border-collapse">
            <thead>
              <tr>
                <th className="c-sec tbl-head sticky left-0 top-0 z-30 border-b border-r border-ink-200" />
                <th className="c-svc tbl-head sticky top-0 z-30 border-b border-r border-ink-200 px-3 py-2 text-left text-[12.5px] font-bold text-ink-800">
                  제공 서비스 · 항목
                </th>
                {days.map((date) => {
                  const isToday = date === todayISO()
                  return (
                    <th
                      key={date}
                      className={cn(
                        'c-day-h sticky top-0 z-20 border-b border-l border-ink-100 text-center',
                        'tbl-head',
                        /* 오늘 날짜 열 — 2026-12-10 사용자 지시로 한 단계 진하게(모든 주간 표 공통) */
                        isToday && 'bg-brand-100',
                      )}
                    >
                      <div className={cn('text-[13px] font-bold leading-tight', isToday ? 'text-brand-900' : isWeekend(date) ? 'text-ink-700' : 'text-ink-700')}>
                        {DOW[dowIdx(date)]}
                      </div>
                      <div className={cn('num flex items-baseline justify-center gap-[2px] whitespace-nowrap text-[11.5px] leading-tight', isToday ? 'text-brand-800' : 'text-ink-600')}>
                        {date.slice(5).replace('-', '.')}
                        {isToday ? <span className="text-[8.5px] font-bold">오늘</span> : null}
                      </div>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {CARE_SECTIONS.map((sec) => {
                const rows = CARE_ROWS.filter((r) => r.section === sec.label)
                /* 2026-12-06 — 원본 [별지 제16호서식]처럼 「작성자 성명」 줄을 표 맨 아래에 모아 두지 않고,
                 *  영역(신체활동·인지·건강·기능회복)마다 그 영역의 맨 아래(특이사항 다음) 줄에 둔다. */
                const healthSign = sec.key === 'health'
                return (
                  <Fragment key={sec.key}>
                    {/* 모바일에서만: 구분 열 대신 섹션 머리줄 */}
                    <tr className="sm:hidden">
                      <th className="c-svc sticky left-0 z-10 border-y border-r border-ink-200 bg-brand-50 px-2 py-1 text-left text-[12px] font-extrabold text-brand-800">
                        {SEC_SHORT[sec.label] ?? sec.label}
                      </th>
                      <td colSpan={7} className="border-y border-ink-200 bg-brand-50/40" />
                    </tr>
                    {rows.map((row, i) => (
                      <tr key={row.key} className={cn(i === 0 && 'border-t-2 border-ink-200')}>
                        {i === 0 ? (
                          /* 영역 이름 칸 — 항목 줄 + 특이사항 + 작성자 성명을 한 칸으로 묶는다 */
                          <td rowSpan={rows.length + 2} className="c-sec sticky left-0 z-10 border-b border-r border-ink-200 bg-ink-50 px-0 py-2 text-center align-middle">
                            <span className="block text-[11px] font-bold leading-tight text-ink-800">
                              {(SEC_LINES[sec.label] ?? sec.label.split(' ')).map((w) => (
                                <span key={w} className="block whitespace-nowrap">
                                  {w}
                                </span>
                              ))}
                            </span>
                          </td>
                        ) : null}
                        <td
                          className={cn(
                            'c-svc tbl-side sticky z-10 border-b border-r border-ink-200 px-3 py-[5px] text-[13px] font-semibold text-ink-800',
                            i === 0 && 'border-t-2 border-ink-200',
                          )}
                        >
                          {row.label}
                          {row.key === 'bath' ? <span className="ml-1 text-[11px] text-ink-600">(요일 {resident.bathDay})</span> : null}
                          {/* 2026-12-09 — 식사 종류는 둘 이상을 함께 고를 수 있다는 것을 라벨에서 일려 준다 */}
                          {row.key === 'mealKind' ? (
                            <span className="ml-1 whitespace-nowrap text-[10.5px] font-bold text-brand-700">(복수 선택)</span>
                          ) : null}
                        </td>
                        {days.map((date) => {
                          const day = getDay(date)
                          const isToday = date === todayISO()
                          return (
                            <td
                              key={date}
                              className={cn(
                                'c-day border-b border-l border-ink-100 align-middle',
                                isWeekend(date) && 'bg-ink-50/40',
                                isToday && 'bg-brand-50/80',
                              )}
                            >
                              <DayCell
                                row={row}
                                day={day}
                                date={date}
                                editing={editing}
                                link={links.find((l) => l.date === date)}
                                onMark={(v) => pickMark(date, row.key, v)}
                                onPick={(key, v) => (key === 'intake' ? pickIntake(date, v) : pickText(date, key, v))}
                                onType={(key, v) => setText(date, key, v)}
                                onStep={(key, delta) => stepCount(date, row.key, delta)}
                                onFocus={touch}
                                onGo={() => go('care-excretion')}
                              />
                            </td>
                          )
                        })}
                      </tr>
                    ))}

                    {/* 특이사항 — 원본 서식처럼 그 영역의 마지막 항목 줄 */}
                    <TextRow
                      label="특이사항"
                      noSec
                      days={days}
                      editing={editing}
                      onFocus={touch}
                      get={(d) => getDay(d).notes[sec.key] ?? ''}
                      onChange={(d, v) => setNote(d, sec.key, v)}
                      placeholder="특이사항"
                      hint={
                        healthSign
                          ? (d) => {
                              const l = links.find((x) => x.date === d)
                              if (!l) return ''
                              return [l.special, medText(l)].filter(Boolean).join(' / ')
                            }
                          : undefined
                      }
                    />

                    {/* 작성자 성명(서명) — 원본 서식처럼 그 영역의 맨 아래 줄.
                     *  건강 및 간호관리는 3-1 간호일지에서 가져온 내용이므로 서명도 간호조무사(및 대표·시설장)만 넣는다. */}
                    <tr data-writer-row={sec.key}>
                      <td className="c-svc sticky z-10 border-b border-r border-ink-200 bg-ink-50 px-3 py-1.5 text-[12px] font-semibold text-ink-800">
                        작성자 성명
                      </td>
                      {days.map((d) => {
                        const wid = writerOn(sec.key, d)
                        const note = wid ? writerNote(state, wid, d) : null
                        const roster = rosterOf(state, d)
                        const noRoster = !roster.some((p) => p.working)
                        const off = note ? !note.working && !noRoster : false
                        const cell = `${sec.key}|${d}`
                        const showAll = !!allStaffOpen[cell]
                        /* 버튼 순서는 직원 명부 순서로 고정 — 사람을 바꿔도 자리가 흔들리지 않는다.
                         * 기본은 그날 5-2 근무자만, [전체]를 펼치면 휴무·미배치까지(붉은 버튼).
                         * 지금 이 칸에 지정된 사람은 휴무여도 빠지지 않는다. */
                        const opts: InlineOpt[] = roster
                          .filter((p) => p.working || p.id === wid || showAll)
                          .filter((p, _i, arr) => {
                            /* 건강 및 간호관리 — 서명할 수 있는 직책(간호조무사·대표·시설장)만 고르게 한다.
                             *  그날 그 직책 근무자가 아무도 없으면 막지 않는다(기록 못 남기는 쪽이 더 큰 문제). */
                            if (!healthSign) return true
                            const st = state.staff.find((x) => x.id === p.id)
                            const ok = !!st && HEALTH_SIGN_ROLES.some((r) => hasRole(st, r))
                            const anyEligible = arr.some((q) => {
                              const sq = state.staff.find((x) => x.id === q.id)
                              return !!sq && HEALTH_SIGN_ROLES.some((r) => hasRole(sq, r))
                            })
                            return ok || !anyEligible
                          })
                          .map((p) => ({
                            value: p.id,
                            label: p.working ? p.name : `${p.name}·${p.sym === 'Ⅹ' ? '휴가' : '휴무'}`,
                            tone: p.working ? undefined : ('off' as const),
                            hint: `${p.name} · ${p.label}${p.working ? '' : ' — 휴무·미배치(확인 필요)'}`,
                          }))
                        const hidden = roster.filter((p) => !p.working && p.id !== wid)
                        return (
                          <td
                            key={`${sec.key}-${d}`}
                            className={cn(
                              'c-day c-writer border-b border-l border-ink-100 px-1 py-1',
                              d === todayISO() ? 'bg-brand-50/80' : off && isManager ? 'bg-danger-50/60' : 'bg-ink-50/60',
                            )}
                          >
                            {/* 대표(원장)·시설장만 — 그날 근무자 중에서 이 영역의 작성자를 고른다.
                             * 일반 직원에게는 이름 목록을 띄우지 않는다(자기 서명만 들어간다). */}
                            {isManager ? (
                              <InlinePick
                                ariaLabel={`${sec.label} 작성자 ${fmtKo(d)}`}
                                options={opts}
                                value={wid}
                                onPick={(v) => pickWriter(sec.key, d, v)}
                              />
                            ) : null}
                            {/* 원본 서식의 작성자 성명(서명) 칸 — 5-1 등록 서명으로 바로 날인하고, 함께 제공한 직원도 서명을 더한다 */}
                            <div className={cn(isManager ? 'mt-[3px]' : 'mt-0.5')}>
                              <RecordSign
                                screen="care"
                                docKey="care"
                                docNo="2-1"
                                docTitle="요양급여제공 기록"
                                scope={`${rid}|${d}|${sec.key}`}
                                snapshot={`요양급여제공 기록 · ${resident.name} · ${d.replace(/-/g, '.')} · ${sec.label}`}
                                compact
                                micro
                                multiple
                                date={d}
                                label="서명"
                                rolesOnly={healthSign ? HEALTH_SIGN_ROLES : undefined}
                              />
                            </div>
                            {isManager && hidden.length ? (
                              <div className="mt-[3px] flex items-center justify-center gap-[3px] leading-none">
                                <button
                                  type="button"
                                  aria-pressed={showAll}
                                  title={
                                    showAll
                                      ? '그날 근무자만 다시 보기'
                                      : `휴무·미배치 ${hidden.length}명까지 펼치기 — 대체 근무·관리자를 고를 때`
                                  }
                                  aria-label={`${sec.label} ${fmtKo(d)} 작성자 ${showAll ? '근무자만 보기' : '전체 보기'}`}
                                  onClick={() => setAllStaffOpen((m) => ({ ...m, [cell]: !m[cell] }))}
                                  className={cn(
                                    'shrink-0 rounded border px-[3px] py-[1px] text-[8.5px] font-bold leading-none transition active:scale-[.96]',
                                    showAll
                                      ? 'border-ink-300 bg-ink-100 text-ink-800'
                                      : 'border-ink-200 bg-white text-ink-600 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-700',
                                  )}
                                >
                                  {showAll ? '근무자만' : '전체'}
                                </button>
                              </div>
                            ) : null}
                          </td>
                        )
                      })}
                    </tr>
                  </Fragment>
                )
              })}

              <TextRow
                label="입·퇴소 · 외박/복귀 · 외출시간"
                days={days}
                editing={editing}
                onFocus={touch}
                get={(d) => getDay(d).texts.io ?? ''}
                onChange={(d, v) => setText(d, 'io', v)}
                placeholder="예) 10:20 외출 / 16:40 복귀"
              />
            </tbody>
          </table>
        </div>
        {/* 2026-12-09 — 기본 10분이 무엇을 뜻하는지 표 아래에 한 줄로 밝힌다 */}
        <div className="border-t border-ink-100 bg-ink-50/60 px-3 py-1.5 text-[11.5px] leading-relaxed text-ink-700">
          · <b>건강관리·간호관리 시간</b>은 <b>기본 10분</b>입니다 — 연한 글씨의 10은 아직 기록 전이라는 뜻이고,{' '}
          <b>−</b>/<b>+</b>를 누르거나 숫자를 적으면 그 날짜 기록이 되어 인쇄물에도 찍힙니다(기록 전 날은 인쇄에서 빈칸).
        </div>
      </Card>

      {/* ── 주간 특이사항 및 조치사항 — 원본 요양기록지 TABLE 3 r45~r48 ── */}
      <WeeklyCareNoteCard rid={rid} weekStart={weekStart} editing={editing} onFocus={touch} canWrite={acc.canWrite || acc.canEdit} />

      {/* ── 3. 간호관리 → 2-1 자동 연계 ── */}
      <Card className="mb-3">
        <CardHead
          title="간호·투약 자동 연계"
          sub="3-1 간호기록지(활력·투약 포함)에 기록된 이번 주 값을 같은 날짜·어르신 기준으로 그대로 가져옵니다. 두 번 적지 않아도 됩니다."
          icon={<Icon.clock />}
          right={
            <div className="flex items-center gap-1.5">
              <Badge tone={woundDays.length ? 'danger' : p32.hasStage ? 'warn' : 'gray'}>
                욕창 {woundDays.length ? '유' : p32.hasStage ? '관리 중' : '무'}
                {p32.hasStage ? ` · ${p32.stage}` : ''}
              </Badge>
              <Badge tone={linkedDays.length ? 'brand' : 'gray'}>연계 {linkedDays.length}일</Badge>
              <Btn
                size="sm"
                variant="primary"
                onClick={() => {
                  const plan = importPlan(state, rid, weekStart, state.care)
                  if (!plan.length) {
                    setFlash('이번 주에 불러올 간호·투약 기록이 없습니다. 3-1·3-4·3-9에 먼저 기록해 주세요.')
                    return
                  }
                  update((s) => {
                    plan.forEach((p) => {
                      const k = `${rid}|${p.date}`
                      const cur = s.care[k] ?? { marks: {}, texts: {}, notes: {} }
                      const next: CareDay = {
                        marks: { ...cur.marks },
                        texts: { ...cur.texts },
                        notes: { ...cur.notes },
                        links: { ...(cur.links ?? {}) },
                      }
                      p.patch(next)
                      s.care[k] = next
                    })
                  })
                  setFlash(`간호기록 ${plan.length}일치를 2-1에 불러왔습니다 — ${plan.map((p) => p.summary).join(', ')}`)
                }}
                title="3-1·3-4·3-9 기록을 이번 주 2-1의 혈압/체온·건강·간호 특이사항에 채웁니다(손으로 적은 칸은 그대로 둡니다)"
              >
                <Icon.copy className="h-3.5 w-3.5" /> 간호기록 불러오기
              </Btn>
            </div>
          }
        />
        <div className="grid gap-1.5 p-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {linkedDays.length ? (
            linkedDays.map((l) => (
              <div key={l.date} className="rounded-xl border border-brand-200 bg-brand-50/40 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <b className="num text-[12.5px] text-brand-800">{fmtKo(l.date)}</b>
                  <span className="ml-auto flex gap-1">
                    {l.from.map((f) => (
                      <span key={f} className="rounded bg-white px-1 py-[1px] text-[10px] font-bold text-brand-700 ring-1 ring-brand-200">
                        {f} 자동
                      </span>
                    ))}
                  </span>
                </div>
                <div className="mt-1 space-y-[2px] text-[11.5px] leading-snug text-ink-800">
                  {vitalText(l) ? (
                    <div>
                      <b className="text-ink-700">활력</b> {vitalText(l)}
                    </div>
                  ) : null}
                  {l.vitals.length ? (
                    <div className="line-clamp-2 break-keep" title={l.vitals.map((v) => `${v.time} ${v.bp}/${v.temp}`).join(' · ')}>
                      <b className="text-ink-700">3-1 활력 측정</b>{' '}
                      {l.vitals.map((v) => `${v.time ? `${v.time} ` : ''}${[v.bp, v.temp].filter(Boolean).join('/')}`).join(' · ')}
                    </div>
                  ) : null}
                  {l.weight ? (
                    <div>
                      <b className="text-ink-700">체중</b> {l.weight}kg{l.sugar ? ` · 혈당 ${l.sugar}` : ''}
                    </div>
                  ) : null}
                  {l.conditions.length ? (
                    <div className="line-clamp-2 break-keep" title={l.conditions.join(' · ')}>
                      <b className="text-ink-700">간호</b> {l.conditions.join(' · ')}
                    </div>
                  ) : null}
                  {medText(l) ? (
                    <div className="line-clamp-2 break-keep" title={medText(l)}>
                      <b className="text-ink-700">투약</b> {medText(l)}
                    </div>
                  ) : null}
                  {l.special ? (
                    <div className="line-clamp-2" title={l.special}>
                      <b className="text-ink-700">특이</b> {l.special}
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          ) : (
            <div className="sm:col-span-2 xl:col-span-4 rounded-xl border border-dashed border-ink-200 px-3 py-4 text-center text-[12.5px] text-ink-600">
              이번 주에 3-1 간호기록(활력·투약) 기록이 없습니다. 간호조무사가 기록하면 같은 날짜 칸에 자동으로 표시됩니다.
            </div>
          )}
        </div>
      </Card>

      <EditFooterBar
        editing={editing}
        onSave={() => {
          gate.save()
          setFlash('급여기록을 저장했습니다.')
        }}
        onCancel={() => gate.cancel()}
        summary={<>{resident.name} · 제공 {counts.on} · 미입력 {counts.missing}</>}
      />


      <div className="mt-3">
        <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
          기록 항목·구분·서명란은 아름다운요양원이 쓰는 [별지 제16호서식] 장기급여제공기록지(시설급여) 순서를 그대로 따랐습니다. 화면의
          대상자는 모두 가상 이름(김영수 등 9명)입니다.
        </Banner>
      </div>
        </>
      ) : tab === 'meal' ? (
        <MealTab weekStart={weekStart} setWeekStart={setWeekStart} onGoSheet={() => setTab('sheet')} />
      ) : (
        <SpecialTab weekStart={weekStart} setWeekStart={setWeekStart} onGoSheet={() => setTab('sheet')} />
      )}

      <Modal
        open={writerOpen}
        onClose={() => setWriterOpen(false)}
        title="영역별 기본 작성자 지정"
        sub="날짜를 따로 고르지 않은 칸에 적용될 기본 작성자입니다. 기록지 표에서 날짜별로 바꿀 수 있고, 휴무인 날은 [당일 근무자 자동 매칭]으로 그날 근무자로 채웁니다."
        footer={<Btn variant="primary" onClick={() => setWriterOpen(false)}>확인</Btn>}
      >
        <div className="space-y-2">
          {AREAS.map((a) => {
            const cur = writerOf(a.key)
            const note = cur ? writerNote(state, cur, today) : null
            return (
              <div key={a.key} className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 px-3 py-2.5">
                <span className="text-[13px] font-semibold text-ink-700">
                  {a.label}
                  {note && !note.working ? <span className="ml-1.5 text-[12px] font-bold text-danger-600">오늘 {note.label}</span> : null}
                </span>
                <Sel
                  value={cur}
                  onChange={(v) => setAreaWriter(a.key, v)}
                  options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                  className="w-[190px] py-1.5 text-[13.5px]"
                />
              </div>
            )
          })}
          <Banner tone="warn">오늘 근무자: {workingToday.join(' · ') || '근무일정표에 오늘 근무자가 없습니다.'}</Banner>
        </div>
      </Modal>

      <Modal
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        title="전일 기록 복사"
        sub="어제 기록을 그날 칸으로 그대로 복사합니다. 이미 기록된 칸은 덮어씁니다."
        footer={<Btn onClick={() => setCopyOpen(false)}>닫기</Btn>}
      >
        <div className="grid gap-2">
          {days.slice(1).map((d, i) => {
            const prev = days[i]
            return (
              <div key={d} className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 px-3 py-2">
                <div className="text-[13.5px] text-ink-800">
                  <b className="text-ink-800">{fmtKo(prev)}</b> 기록 → <b className="text-ink-800">{fmtKo(d)}</b>
                </div>
                <Btn size="sm" onClick={() => copyPrev(prev, d)}>
                  복사
                </Btn>
              </div>
            )
          })}
        </div>
      </Modal>
    </>
  )
}

/* ────────────────────────────────────────────────────────────
 * 2-1 [식사 도움] 탭 — 예전 2-1-1 통합식사도움기록을 이 화면 안으로
 *  · 2-1 주간 기록지의 식사 종류·섭취량 칸을 그대로 모아 어르신 × 7일로 보여 준다(자동 집계).
 *  · 예전 2-1-1에 손으로 적어 둔 '도움 정도' 기록이 있으면 같은 칸에 함께 표시한다.
 * ──────────────────────────────────────────────────────────── */
function MealTab({
  weekStart,
  setWeekStart,
  onGoSheet,
}: {
  weekStart: string
  setWeekStart: (v: string) => void
  onGoSheet: () => void
}) {
  const { state, rid, setRid } = useStore()
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const residents = state.residents.filter((r) => r.status !== '퇴소')
  const cellOf = (id: string, d: string) => {
    const day = state.care[`${id}|${d}`] ?? EMPTY
    return { kind: day.texts.mealKind ?? '', intake: day.texts.intake ?? '' }
  }
  /* 식사 종류는 복수 선택(2026-12-09) — 「1 일반식, 4 보충식」
   *  앞 번호를 떼고 「·」로 이어 좁은 요일 칸에서도 두 중짜라도 읽힌다. */
  const kindText = (v: string) =>
    v
      .split(',')
      .map((s) => s.trim().replace(/^\d+\s*/, ''))
      .filter(Boolean)
      .join(' · ')
  /* 예전 2-1-1 기록(수급자·일자별 도움 정도) — 남아 있으면 함께 보여 준다 */
  const helpOf = (id: string, d: string) =>
    (state.records['m-2-1-1'] ?? []).find((r) => r.rid === id && r.values.date === d)?.values.help ?? ''
  const summary = residents.map((r) => {
    let filled = 0
    days.forEach((d) => {
      const c = cellOf(r.id, d)
      if (c.kind || c.intake) filled += 1
    })
    return { r, filled }
  })
  const totalCells = residents.length * days.length
  const filledCells = summary.reduce((n, x) => n + x.filled, 0)

  return (
    <>
      <Card className="mb-3">
        <CardHead
          title="식사 도움 통합 (2-1-1)"
          sub="2-1 주간 기록지의 식사 종류·섭취량을 어르신 × 요일로 모아 봅니다. 따로 적지 않아도 되고, 여기서 본 값은 2-1 표와 같은 기록입니다."
          icon={<Icon.doc />}
          right={
            <div className="flex items-center gap-1.5">
              <Badge tone={filledCells === totalCells ? 'brand' : 'warn'}>
                기록 {filledCells}/{totalCells}칸
              </Badge>
              <Btn size="sm" variant="primary" onClick={onGoSheet}>
                주간 기록지에서 입력
              </Btn>
            </div>
          }
        />
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2">
          <div className="flex items-center gap-1">
            <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
            </button>
            <span className="num px-1 text-[13px] font-bold text-ink-900">
              {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
            </span>
            <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
              <Icon.chevron className="h-3.5 w-3.5" />
            </button>
            <Btn size="sm" className="ml-1" onClick={() => setWeekStart(startOfWeek(todayISO()))}>
              이번 주
            </Btn>
          </div>
          <span className="text-[12px] text-ink-600">식사 종류는 1 일반식 · 2 죽 · 3 유동식 · 4 보충식이며 <b className="text-ink-800">여러 개를 함께 고를 수 있습니다</b>(예: 일반식+보충식). 섭취량은 전량 · 1/2 이상 · 1/2 미만 · 기타(사유는 특이사항)입니다.</span>
        </div>
        <div className="freeze-tbl overflow-x-auto">
          <table className="grid-table min-w-[760px]">
            <thead>
              <tr>
                <th className="w-[132px]">수급자</th>
                {days.map((d) => (
                  <th key={d} className={cn('text-center', isWeekend(d) && 'bg-ink-200/70')}>
                    {DOW[dowIdx(d)]} {Number(d.slice(5, 7))}.{d.slice(8)}
                  </th>
                ))}
                <th className="w-[92px] text-center">기록</th>
              </tr>
            </thead>
            <tbody>
              {summary.map(({ r, filled }) => (
                <tr key={r.id} className={cn(r.id === rid && 'bg-brand-50/40')}>
                  <td>
                    <button onClick={() => setRid(r.id)} className="flex items-center gap-1.5 text-left">
                      <span className={cn('text-[13.5px] font-bold', r.id === rid ? 'text-brand-800' : 'text-ink-800')}>{r.name}</span>
                      <span className="rounded bg-ink-100 px-1 text-[11px] font-bold text-ink-700">{r.grade}</span>
                    </button>
                    <div className="text-[11.5px] text-ink-600">{r.mealForm}</div>
                  </td>
                  {days.map((d) => {
                    const c = cellOf(r.id, d)
                    const help = helpOf(r.id, d)
                    const empty = !c.kind && !c.intake
                    return (
                      <td key={d} className="text-center align-top">
                        {empty ? (
                          <span className="text-[12px] text-ink-500">미입력</span>
                        ) : (
                          <div className="leading-tight">
                            <div className="num text-[12.5px] font-semibold text-ink-800" title={kindText(c.kind)}>
                              {kindText(c.kind) || '—'}
                            </div>
                            <div className="text-[11.5px] text-ink-700">{c.intake ? (c.intake === '1' ? '전량' : c.intake) : ''}</div>
                          </div>
                        )}
                        {help ? (
                          <div className="mx-auto mt-0.5 w-fit rounded bg-accent-50 px-1 text-[10.5px] font-bold text-accent-700" title="예전 2-1-1에 적어 둔 도움 정도">
                            도움 {help}
                          </div>
                        ) : null}
                      </td>
                    )
                  })}
                  <td className="text-center">
                    <Badge tone={filled === 7 ? 'brand' : filled ? 'warn' : 'gray'}>{filled}/7</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-ink-100 bg-ink-50/60 px-4 py-2 text-[12px] leading-relaxed text-ink-700">
          · 값은 모두 2-1 주간 기록지의 식사 칸과 같습니다. 여기서 고치지 않고 <b>[주간 기록지에서 입력]</b>으로 옮겨 적습니다.<br />
          · 3일 이상 비어 있는 어르신은 평가(급여제공 기록의 연속성)에서 지적되므로 먼저 채워 주세요.
        </div>
      </Card>

      {summary.filter((x) => x.filled < 7).length ? (
        <Banner tone="warn">
          이번 주 식사 기록이 비어 있는 어르신 {summary.filter((x) => x.filled < 7).length}명 —{' '}
          {summary
            .filter((x) => x.filled < 7)
            .map((x) => `${x.r.name}(${x.filled}/7)`)
            .join(', ')}
        </Banner>
      ) : (
        <Banner tone="brand">이번 주 식사 기록이 모든 어르신 7일 모두 채워져 있습니다.</Banner>
      )}
    </>
  )
}

/* ────────────────────────────────────────────────────────────
 * 2-1 [특이사항] 탭 — 예전 2-1-3 요양급여 특이사항 관리 통합
 *  · 2-1 주간 기록지의 영역별 '특이사항' 칸을 날짜별로 모아 보여 준다.
 *  · 예전 2-1-3에 손으로 남긴 기록(구분·조치)도 같은 날짜 줄에 함께 보여 준다.
 * ──────────────────────────────────────────────────────────── */
function SpecialTab({
  weekStart,
  setWeekStart,
  onGoSheet,
}: {
  weekStart: string
  setWeekStart: (v: string) => void
  onGoSheet: () => void
}) {
  const { state, rid, setRid } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const days = useMemo(() => weekDates(weekStart), [weekStart])
  const manual = (state.records['m-2-1-3'] ?? []).filter(
    (r) => r.rid === rid && r.values.date >= days[0] && r.values.date <= days[6],
  )
  const rows = days
    .map((d) => {
      const day = state.care[`${rid}|${d}`] ?? EMPTY
      const notes = CARE_SECTIONS.map((sec) => ({ area: sec.label, text: (day.notes[sec.key] ?? '').trim() })).filter(
        (x) => x.text,
      )
      const extra = manual.filter((r) => r.values.date === d)
      return { d, notes, extra }
    })
    .filter((x) => x.notes.length || x.extra.length)
  const total = rows.reduce((n, x) => n + x.notes.length + x.extra.length, 0)

  return (
    <Card>
      <CardHead
        title="특이사항 모아보기 (2-1-3)"
        sub="2-1 주간 기록지 영역별 '특이사항' 칸을 날짜별로 모았습니다. 적는 자리는 그대로 2-1 칸이고, 여기서는 빠뜨린 날이 없는지만 봅니다."
        icon={<Icon.alert />}
        right={
          <div className="flex items-center gap-1.5">
            <Badge tone={total ? 'brand' : 'gray'}>{total}건</Badge>
            <Btn size="sm" variant="primary" onClick={onGoSheet}>
              주간 기록지에서 입력
            </Btn>
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-2">
        <div className="flex items-center gap-1">
          <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
            <Icon.chevron className="h-3.5 w-3.5 rotate-180" />
          </button>
          <span className="num px-1 text-[13px] font-bold text-ink-900">
            {days[0].replace(/-/g, '.')} ~ {days[6].replace(/-/g, '.')}
          </span>
          <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="grid h-7 w-7 place-items-center rounded-lg border border-ink-200 text-ink-700 hover:bg-ink-50">
            <Icon.chevron className="h-3.5 w-3.5" />
          </button>
        </div>
        <Badge tone="brand">
          {resident.name} · {resident.grade}
        </Badge>
      </div>

      {rows.length ? (
        <div className="divide-y divide-ink-100">
          {rows.map(({ d, notes, extra }) => (
            <div key={d} className="px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <b className="num text-[13px] text-ink-800">
                  {DOW[dowIdx(d)]} {Number(d.slice(5, 7))}.{d.slice(8)}
                </b>
                <span className="rounded bg-ink-100 px-1 text-[10.5px] font-bold text-ink-700">{notes.length + extra.length}건</span>
                <span className="ml-auto text-[11.5px] font-semibold text-brand-700">{resident.name}</span>
              </div>
              {notes.length ? (
                <ul className="mt-1 space-y-1">
                  {notes.map((n) => (
                    <li key={n.area} className="flex gap-1.5 text-[13px] leading-snug">
                      <span className="w-[104px] shrink-0 text-[11.5px] font-bold text-brand-700">{n.area}</span>
                      <span className="text-ink-700">{n.text}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {extra.length ? (
                <ul className="mt-1 space-y-1">
                  {extra.map((r) => (
                    <li key={r.id} className="flex flex-wrap gap-1.5 text-[13px] leading-snug">
                      <span className="rounded bg-accent-50 px-1 text-[11px] font-bold text-accent-700">{r.values.kind || '특이'}</span>
                      <span className="text-ink-700">{r.values.content}</span>
                      {r.values.action ? <span className="text-ink-700">→ 조치 {r.values.action}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="px-4 py-10 text-center text-[13px] text-ink-600">
          이번 주에 기록된 특이사항이 없습니다. 2-1 주간 기록지 영역마다 맨 아래 '특이사항' 칸에 적으면 여기에 모입니다.
        </div>
      )}
      <div className="border-t border-ink-100 bg-ink-50/60 px-4 py-2 text-[12px] leading-relaxed text-ink-700">
        · 예전 2-1-3에 적어 둔 기록(구분·조치)은 <span className="rounded bg-accent-50 px-1 text-[11px] font-bold text-accent-700">구분</span> 표시로 함께 나옵니다 — 기록은 지우지 않았습니다.
      </div>
    </Card>
  )
}

/* ───────── 표 칸 안 직접 선택 (2-1) ───────── */
function DayCell({
  row,
  day,
  date,
  editing,
  link,
  onMark,
  onPick,
  onType,
  onStep,
  onFocus,
  onGo,
}: {
  row: (typeof CARE_ROWS)[number]
  day: CareDay
  /** 이 칸의 날짜 — 화장실이용 칸이 2-4 배설관찰기록을 그날짜로 세는 데 쓴다 */
  date: string
  editing: boolean
  link?: DayLink
  onMark: (v: string) => void
  onPick: (key: string, v: string) => void
  onType: (key: string, v: string) => void
  onStep: (key: string, delta: number) => void
  onFocus: () => void
  /** 화장실이용 칸을 눌렀을 때 2-4 배설관찰기록으로 간다 */
  onGo: () => void
}) {
  const { state, rid } = useStore()
  const ro = !editing
  const inputCls =
    'num w-full rounded-[6px] border border-ink-200 bg-white px-1 text-center text-[11.5px] text-ink-800 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none'

  if (row.key === 'bath')
    return (
      <div className="grid justify-items-center gap-[1px]">
        <InlinePick ariaLabel="목욕" options={MARK_OPTS} value={day.marks.bath ?? ''} onPick={onMark} />
        {/* 상태관찰을 적었으면 작은 표시만 — 방법·시간은 원본 서식에 없는 항목이라 두지 않는다 */}
        {bathHasDetail(day) ? (
          <span
            className="max-w-[52px] truncate text-[8px] font-bold leading-none text-brand-700"
            title={`목욕 제공 기록에 상태관찰·특이사항이 적혀 있습니다 — ${day.texts.bathPreBp ?? ''}${day.texts.bathPostBp ? ` → ${day.texts.bathPostBp}` : ''}`}
          >
            상태관찰
          </span>
        ) : null}
      </div>
    )

  if (row.kind === 'mark')
    return <InlinePick ariaLabel={row.label} options={MARK_OPTS} value={day.marks[row.key] ?? ''} onPick={onMark} />

  /* 화장실이용하기 (기저귀 교환) — 2026-12-09 사용자 지시로 − / + 를 없애고 2-4 배설관찰기록에서 자동으로 센다.
   *  두 서식이 서로 다른 횟수를 보이면 평가(기록의 일관성)에서 바로 문제가 되기 때문이다. */
  if (row.key === 'toilet') {
    const c = excretionCount(state, rid, date, day.texts.toilet)
    const t: ExcretionTally = c.tally
    return (
      <button
        type="button"
        onClick={onGo}
        aria-label={`${row.label} ${c.n}회 — 2-4 배설관찰기록에서 자동으로 가져옵니다. 누르면 2-4로 이동합니다.`}
        title={
          c.auto
            ? `2-4 배설관찰기록 자동 집계 — 소변 ${t.urine} · 대변 ${t.stool} · 교환 ${t.change}. 누르면 2-4로 이동합니다.`
            : c.n
              ? '2-4에 기록하기 전에 손으로 적어 둔 값입니다 — 2-4에 기록하면 그 값으로 바뀝니다.'
              : '2-4 배설관찰기록에 오늘 기록이 없습니다 — 누르면 2-4로 이동합니다.'
        }
        className="grid w-full justify-items-center gap-[1px] rounded-[6px] px-[1px] py-[2px] transition hover:bg-brand-50/70 active:scale-[.98]"
      >
        <span className="flex items-baseline justify-center gap-[2px] leading-none">
          <b className="num text-[14px] font-extrabold text-ink-900">{c.n || '–'}</b>
          {c.n ? <span className="text-[10px] font-semibold text-ink-600">{row.unit ?? '회'}</span> : null}
        </span>
        {c.auto ? (
          <>
            <span className="num block w-full text-center text-[8.5px] font-semibold leading-none text-ink-700">
              소변{t.urine}·대변{t.stool}·교환{t.change}
            </span>
            <span className="block text-[7.5px] font-bold leading-none text-brand-700">2-4 자동</span>
          </>
        ) : (
          <span className="text-[8.5px] leading-none text-ink-500">{c.n ? '이전 기록' : '2-4에 기록'}</span>
        )}
      </button>
    )
  }

  if (row.kind === 'count') {
    /* 건강관리·간호관리 — 저장된 적이 없으면 기본 10분을 연하게 보여 준다 */
    const raw = day.texts[row.key]
    const def = DEFAULT_MIN[row.key]
    const isDefault = raw === undefined && def !== undefined
    return (
      <div className="grid justify-items-center gap-[1px]">
        <div className="flex items-center justify-center gap-[2px]">
          <StepBtn dir="-" label={`${row.label} 줄이기`} onClick={() => onStep(row.key, -1)} />
          <input
            value={isDefault ? String(def) : raw ?? ''}
            readOnly={ro}
            data-default={isDefault ? '1' : undefined}
            onFocus={onFocus}
            onChange={(e) => onType(row.key, e.target.value.replace(/[^0-9.]/g, ''))}
            inputMode="numeric"
            placeholder={def !== undefined ? String(def) : '0'}
            aria-label={def !== undefined ? `${row.label} (기본 ${def}분)` : row.label}
            title={
              def !== undefined
                ? isDefault
                  ? `기본 ${def}분 — −/+를 누르거나 숫자를 적으면 이 날짜 기록이 됩니다.`
                  : `${row.label} ${raw || '0'}분 — −/+로 고칩니다.`
                : undefined
            }
            className={cn(
              'num h-[30px] w-[38px] rounded-[6px] border border-ink-200 bg-white text-center text-[12.5px] placeholder:text-ink-400 focus:border-brand-400 focus:outline-none sm:h-[28px]',
              isDefault ? 'font-semibold text-ink-400' : 'font-bold text-ink-800',
            )}
          />
          <StepBtn dir="+" label={`${row.label} 늘리기`} onClick={() => onStep(row.key, 1)} />
        </div>
        <span className="text-[8.5px] leading-none text-ink-600">{row.unit}</span>
      </div>
    )
  }

  if (row.kind === 'text')
    return (
      <input
        value={day.texts[row.key] ?? ''}
        readOnly={ro}
        onFocus={onFocus}
        onChange={(e) => onType(row.key, e.target.value)}
        placeholder={row.placeholder ?? '-'}
        aria-label={row.label}
        className="h-[30px] w-full rounded-[6px] border border-ink-200 bg-white px-1 text-center text-[11.5px] sm:h-[28px] text-ink-800 placeholder:text-ink-400 focus:border-brand-400 focus:outline-none"
      />
    )

  /* 식사 종류 — 한 끼에 둘 이상(일반식+보충식)을 함께 고를 수 있다(2026-12-09 사용자 지시).
   *  저장 값은 예전 단일 선택 그대로 쉼포로 잇는 문자열이라 기존 저장본·2-2·2-8과 계속 맞는다. */
  if (row.key === 'mealKind')
    return (
      <InlinePick
        multiple
        ariaLabel="식사 종류 (여러 개 선택 가능)"
        options={MEAL_OPTS}
        value={day.texts.mealKind ?? ''}
        onPick={(v) => onPick('mealKind', v)}
        cols={2}
        dense
      />
    )

  if (row.key === 'intake')
    return <InlinePick ariaLabel="섭취량" options={INTAKE_OPTS} value={day.texts.intake ?? ''} onPick={(v) => onPick('intake', v)} cols={2} dense />

  if (row.key === 'walk')
    return <InlinePick ariaLabel="산책(외출) 동행" options={WALK_OPTS} value={day.texts.walk ?? ''} onPick={(v) => onPick('walk', v)} />

  /* 혈압 / 체온 — 3-1·3-4 기록이 있으면 그 값을 먼저 보여 준다 */
  const linked = [link?.bp ?? '', link?.temp ? `${link.temp}℃` : ''].filter(Boolean).join(' · ')
  return (
    <div className="grid gap-[2px]">
      {linked ? (
        <span
          title={`${(link?.from ?? []).join('·')} 간호기록에서 자동으로 가져온 값입니다`}
          className="block truncate rounded bg-brand-50 px-1 py-[1px] text-center text-[8.5px] font-semibold leading-tight text-brand-800 ring-1 ring-brand-200"
        >
          <span className="mr-[2px] rounded bg-brand-600 px-1 text-[7.5px] font-bold text-white">자동</span>
          {linked}
        </span>
      ) : null}
      <input
        value={day.texts.bp ?? ''}
        readOnly={ro}
        onFocus={onFocus}
        onChange={(e) => onType('bp', e.target.value)}
        placeholder={link?.bp ? `혈압 ${link.bp}` : '혈압'}
        aria-label="혈압"
        className={cn(inputCls, 'h-[28px] sm:h-[26px]')}
      />
      <input
        value={day.texts.temp ?? ''}
        readOnly={ro}
        onFocus={onFocus}
        onChange={(e) => onType('temp', e.target.value)}
        placeholder={link?.temp ? `체온 ${link.temp}` : '체온'}
        aria-label="체온"
        className={cn(inputCls, 'h-[28px] sm:h-[26px]')}
      />
    </div>
  )
}


function TextRow({
  label,
  days,
  get,
  onChange,
  placeholder,
  hint,
  editing,
  onFocus,
  noSec = false,
}: {
  label: string
  /** 영역 이름 칸(rowSpan) 안에 들어가는 줄 — 왼쪽 구분 칸을 따로 그리지 않는다 */
  noSec?: boolean
  days: string[]
  get: (d: string) => string
  onChange: (d: string, v: string) => void
  placeholder: string
  /** 다른 화면(간호·투약)에서 자동으로 가져온 값 — 입력칸 아래에 보여 준다 */
  hint?: (d: string) => string
  editing: boolean
  onFocus: () => void
}) {
  return (
    <tr>
      {noSec ? null : <td className="c-sec sticky left-0 z-10 border-b border-r border-ink-200 bg-ink-50" />}
      <td className="c-svc sticky z-10 border-b border-r border-ink-200 bg-ink-50 px-3 py-1.5 text-[12.5px] font-bold text-ink-800">
        {label}
      </td>
      {days.map((d) => {
        const h = hint?.(d) ?? ''
        return (
          <td key={d} className="c-day border-b border-l border-ink-100 bg-white">
            <textarea
              value={get(d)}
              readOnly={!editing}
              onFocus={onFocus}
              onChange={(e) => onChange(d, e.target.value)}
              rows={2}
              placeholder={placeholder}
              className="w-full resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[12px] leading-snug text-ink-700 placeholder:text-ink-400 hover:border-ink-200 focus:border-brand-400 focus:bg-white focus:outline-none"
            />
            {h ? (
              <div className="mx-1 mb-1 rounded bg-brand-50 px-1 py-[2px] text-[10.5px] leading-tight text-brand-800" title={h}>
                <span className="mr-0.5 rounded bg-brand-600 px-1 text-[8px] font-bold text-white">자동</span>
                {h}
              </div>
            ) : null}
          </td>
        )
      })}
    </tr>
  )
}


/* ────────────────────────────────────────────────────────────
 * 주간 특이사항 및 조치사항 — 원본 요양기록지 TABLE 3 r45~r48 맨 아래 칸
 *  · 목욕/배설/식이/수면/욕창/어르신교육(낙상·욕창·관절구축·노인학대 예방)
 *  · 수급자·주 단위 한 칸. 인쇄물 맨 아래에 같은 칸으로 찍힌다.
 * ──────────────────────────────────────────────────────────── */
function WeeklyCareNoteCard({
  rid,
  weekStart,
  editing,
  onFocus,
  canWrite,
}: {
  rid: string
  weekStart: string
  editing: boolean
  onFocus: () => void
  canWrite: boolean
}) {
  const { state, update, setFlash } = useStore()
  const key = `cw|${rid}|${weekStart}`
  const row = (state.records['care-week'] ?? []).find((r) => r.id === key)
  const val = row?.values.note ?? ''
  const save = (note: string) => {
    if (!canWrite) {
      setFlash('이 기록을 수정할 권한이 없습니다. 5-4 권한 설정에서 대표가 조정합니다.')
      return
    }
    update((s) => {
      s.records = s.records ?? {}
      const list = s.records['care-week'] ?? []
      const i = list.findIndex((r) => r.id === key)
      const nr: MenuRecord = { id: key, rid, values: { week: weekStart, note } }
      if (i >= 0) list[i] = nr
      else list.push(nr)
      s.records['care-week'] = list
    })
  }
  return (
    <Card className="mb-3" data-week-note="1">
      <CardHead
        title="주간 특이사항 및 조치사항"
        sub="원본 요양기록지 맨 아래 칸 그대로 — 목욕·배설·식이·수면·욕창·어르신교육(낙상예방·욕창예방·관절구축예방·노인학대예방) 가운데 이번 주에 있었던 일과 조치를 적습니다."
        icon={<Icon.alert />}
        right={<Badge tone={val.trim() ? 'brand' : 'gray'}>{val.trim() ? '기록됨' : '미입력'}</Badge>}
      />
      <div className="p-2.5">
        <textarea
          value={val}
          readOnly={!editing}
          onFocus={onFocus}
          onChange={(e) => save(e.target.value)}
          rows={3}
          placeholder="예) 12/01 목욕 후 어지럼 호소 — 30분 휴식, 활력 안정 확인 / 12/02 저녁 식사량 감소 — 죽으로 변경 제공"
          aria-label="주간 특이사항 및 조치사항"
          className="w-full resize-y rounded-lg border border-ink-200 bg-white px-2.5 py-2 text-[13px] leading-relaxed text-ink-800 placeholder:text-ink-400 read-only:bg-ink-50/40 focus:border-brand-400 focus:outline-none"
        />
        <div className="mt-1 text-[11.5px] text-ink-600">적은 내용은 [주간 기록지] 인쇄물 맨 아래 같은 칸에 그대로 함께 인쇄됩니다.</div>      </div>
    </Card>
  )
}
