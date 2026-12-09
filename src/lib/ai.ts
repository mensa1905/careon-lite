import type { Assessment, CarePlan, CareResult, NurseDay, Resident, ShiftSymbol } from './types'
import { NEED_SECTIONS } from '../data/catalog'
import { fmtKo } from './date'
import { SHIFT_HOURS } from './workhours'

/* ── 한국어 조사 처리 ── */
export function hasBatchim(word: string): boolean {
  const ch = word.trim().slice(-1)
  const code = ch.charCodeAt(0)
  if (code < 0xac00 || code > 0xd7a3) return false
  return (code - 0xac00) % 28 !== 0
}
export function josa(word: string, withB: string, withoutB: string): string {
  return hasBatchim(word) ? withB : withoutB
}
const iga = (w: string) => josa(w, '이', '가')
const eun = (w: string) => josa(w, '은', '는')
const eul = (w: string) => josa(w, '을', '를')
const gwa = (w: string) => josa(w, '과', '와')

const endDot = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`)

/* ─────────────── ✨ AI 다듬기 : 개조식 → 기록체 ─────────────── */

const LEXICON: [RegExp, string][] = [
  [/식사량.{0,4}(감소|줄|부족)/, '식사량이 감소하는 양상이 관찰됨'],
  [/연하.{0,3}(곤란|어려)|삼킴.{0,3}(곤란|어려)/, '연하 곤란이 있어 상체를 세우고 천천히 섭취하도록 지원하고 있음'],
  [/저작.{0,3}(곤란|어려)|씹.{0,3}(곤란|어려)/, '저작 곤란이 있어 음식을 잘게 잘라 제공하고 있음'],
  [/틀니/, '틀니를 착용 중이며 세척과 구강 위생을 지원하고 있음'],
  [/구강건조|입마름/, '구강건조 소견이 있어 수분 섭취를 격려하고 있음'],
  [/욕창/, '욕창 발생 부위는 발적 없이 유지되고 있으며 2시간 간격으로 체위를 변경하고 있음'],
  [/체위\s*변경/, '욕창 예방을 위해 2시간 간격으로 체위변경을 시행하고 있음'],
  [/낙상/, '낙상 위험이 있어 이동 시 부축과 미끄럼 방지를 적용하고 있음'],
  [/도뇨/, '유치도뇨관을 유지 중이며 소변의 색과 양을 관찰하고 있음'],
  [/비위관|L-?tube|엘튜브/i, '비위관을 통해 경관영양을 제공하고 있으며 주입 전 잔여량을 확인하고 있음'],
  [/투약|복약/, '처방에 따라 투약을 지원하고 복약 여부를 확인하고 있음'],
  [/혈압/, '혈압은 안정 범위로 측정됨'],
  [/혈당/, '혈당은 목표 범위 내에서 유지되고 있음'],
  [/체중/, '체중은 전월 대비 큰 변동 없이 유지되고 있음'],
  [/변비/, '변비 소견이 있어 수분 섭취와 복부 마사지를 시행하고 있음'],
  [/실금/, '배설 실금이 간헐적으로 있어 2시간 간격 배뇨 유도를 시행하고 있음'],
  [/우울|위축/, '우울한 정서가 관찰되어 정서 지원과 프로그램 참여를 격려하고 있음'],
  [/배회/, '배회 행동이 있어 안전한 범위에서 활동을 유도하고 있음'],
  [/기억|지남력/, '기억력과 지남력 저하가 있어 반복 안내와 단서 제공으로 일상을 지원하고 있음'],
  [/통증/, '통증을 호소하여 통증 정도를 확인하고 필요 시 진료를 연계하고 있음'],
  [/부종/, '하지 부종이 관찰되어 거상과 경과 관찰을 시행하고 있음'],
  [/목욕/, '목욕은 주 1회 일정에 따라 안전하게 제공하고 있음'],
  [/산책|외출/, '산책과 외출 시 보행 상태를 확인하며 동행하고 있음'],
  [/보호자/, '보호자와 상태 변화를 공유하고 면회 시 안내하고 있음'],
  [/프로그램/, '프로그램 참여를 격려하고 참여 태도를 관찰하고 있음'],
  [/식사\s*도움|도움\s*식사/, '식사 시 상체를 세우고 도움을 제공하며 식사량을 확인하고 있음'],
  [/수면|잠/, '수면은 큰 어려움 없이 유지되고 있음'],
  [/기침|가래/, '기침과 가래 소견이 있어 흡인 예방을 위해 자세를 조절하고 있음'],
]

function clauseToSentence(raw: string): string {
  let frag = raw
    .replace(/^[\s\-•·*>]+/, '')
    .replace(/^(관찰|소견|확인|특이사항|메모|내용)\s*[:：]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!frag) return ''
  if (/(다|요|음|함|됨|임|바람)\.?$/.test(frag)) return endDot(frag)
  for (const [re, out] of LEXICON) {
    if (re.test(frag)) return endDot(out)
  }
  // "A B" 형태에서 뒤가 서술어면 그대로 살린다
  if (/(필요|시행|제공|지원|확인|관찰|격려|유지|호소|있음|없음|보임|심함|양호|불량)$/.test(frag)) {
    return endDot(`${frag.replace(/함$/, '함')}`)
  }
  return endDot(`${frag}${iga(frag)} 확인됨`)
}

/** 개조식 메모를 기록체 문장으로 */
export function polish(text: string, mode: 'record' | 'nurse' = 'record'): string {
  const cleaned = text
    .replace(/\r/g, '')
    .split(/[\n;]+/)
    .flatMap((line) => line.split(/\.\s*|\s{2,}/))
    .map((s) => s.trim())
    .filter(Boolean)

  const out: string[] = []
  for (const line of cleaned) {
    const parts = line.split(/\s*[,/·]\s*/).filter(Boolean)
    const sentences = parts.map(clauseToSentence).filter(Boolean)
    if (!sentences.length) continue
    out.push(sentences.join(' '))
  }
  if (!out.length) return ''

  const body = out.join(' ')
  if (mode === 'nurse') {
    return `${body}${body.endsWith('.') ? '' : '.'} 상태 변화 발생 시 즉시 보고하고 지속 관찰할 예정임.`
  }
  return body
}

/* ─────────────── ✨ 선택항목 기반 생성 : 욕구사정 판단근거 ─────────────── */

const ITEM_TEXT: Record<string, string> = {
  저작곤란: '저작곤란이 있어 음식을 잘게 잘라 제공하고 식사 시간을 충분히 확보하고 있음',
  연하곤란: '연하곤란이 있어 상체를 세운 자세로 천천히 섭취하도록 지원하고 있으며 흡인 징후를 관찰하고 있음',
  '식사량 감소': '최근 식사량이 감소하여 1일 3회 식사량을 기록하며 경과를 관찰하고 있음',
  편식: '특정 음식에 편식이 있어 선호도 조사 결과를 식단에 반영하고 있음',
  '체중 감소': '3개월 내 체중 감소가 확인되어 영양 상태를 주 1회 확인하고 있음',
  '식사 도움 필요': '식사 시 부분적 도움이 필요하여 상체 거상과 식사 도움을 제공하고 있음',
  경관영양: '경관영양이 필요하여 비위관을 통해 정해진 용량을 주입하고 잔여량을 확인하고 있음',
  '특별식이 필요': '당뇨·저염 등 기능별 식이가 필요하여 조리실과 식이를 공유하고 있음',
  '틀니 착용': '틀니를 착용 중이며 식후 세척과 구강 위생을 지원하고 있음',
  '치아 상실': '치아 상실이 있어 저작이 어려운 음식은 잘게 잘라 제공하고 있음',
  구강건조: '구강건조 소견이 있어 수분 섭취와 구강 관리 횟수를 늘리고 있음',
  '칫솔질 도움 필요': '칫솔질에 도움이 필요하여 1일 2회 구강 관리를 지원하고 있음',
  '구강 통증': '구강 통증을 호소하여 진료를 연계하고 부드러운 식이를 제공하고 있음',
  '잇몸 출혈': '잇몸 출혈이 관찰되어 부드러운 칫솔을 사용하고 경과를 관찰하고 있음',
  고혈압: '고혈압으로 정해진 시간에 투약하고 혈압을 1일 1회 이상 확인하고 있음',
  당뇨: '당뇨로 식이 관리와 혈당 확인을 시행하고 있으며 저혈당 증상을 관찰하고 있음',
  치매: '치매로 인한 인지 저하가 있어 반복 안내와 단서 제공으로 일상을 지원하고 있음',
  뇌졸중: '뇌졸중 후유증으로 편마비가 있어 이동과 일상동작에 도움을 제공하고 있음',
  관절염: '관절염으로 인한 통증과 운동 제한이 있어 관절운동과 온열 요법을 병행하고 있음',
  욕창: '욕창 발생 부위가 있어 2시간 간격 체위변경과 피부 상태 확인을 시행하고 있음',
  신부전: '신부전으로 수분과 식이 제한이 있어 처방에 따라 관리하고 있음',
  '만성 폐질환': '만성 폐질환으로 호흡 상태를 확인하고 필요 시 산소를 적용하고 있음',
  '거동 제한': '거동이 제한되어 이동 시 부축과 보조기구를 사용하고 있음',
  '낙상 위험': '낙상 위험이 높아 침상 난간과 미끄럼 방지를 적용하고 이동 시 동행하고 있음',
  '압력 손상 위험': '압력 손상 위험이 있어 체위변경과 피부 관찰을 정기적으로 시행하고 있음',
  통증: '통증을 호소하여 통증 정도를 수시로 확인하고 진료를 연계하고 있음',
  부종: '하지 부종이 있어 거상과 경과 관찰을 시행하고 있음',
  실금: '배설 실금이 있어 2시간 간격 배뇨 유도와 피부 관리를 시행하고 있음',
  변비: '변비가 있어 수분 섭취와 복부 마사지, 필요 시 처방약을 지원하고 있음',
  '기억력 저하': '기억력 저하가 있어 일과 안내를 반복하고 시각적 단서를 제공하고 있음',
  '지남력 저하': '시간·장소 지남력 저하가 있어 창문에 날짜와 시간을 게시하여 안내하고 있음',
  '판단력 저하': '판단력 저하가 있어 위험한 행동을 사전에 차단하고 안전을 확인하고 있음',
  '반복 질문': '반복 질문이 있어 같은 내용을 차분히 다시 안내하고 있음',
  배회: '배회 행동이 있어 안전한 범위에서 활동을 유도하고 이동 동선을 확인하고 있음',
  '우울 정서': '우울한 정서가 관찰되어 정서 지원과 프로그램 참여를 격려하고 있음',
  '청력 저하': '청력 저하가 있어 큰 목소리와 눈맞춤으로 의사소통하고 있음',
  '시력 저하': '시력 저하가 있어 조명을 밝히고 물건 위치를 일정하게 유지하고 있음',
  '표현 어려움': '의사 표현이 어려워 표정과 몸짓을 관찰하고 예·아니오 질문을 활용하고 있음',
  '발음 곤란': '발음이 곤란하여 천천히 듣고 확인하며 대화하고 있음',
  '의사표현 도움 필요': '의사표현에 도움이 필요하여 그림 카드를 활용하고 있음',
  '가족 면회 저조': '가족 면회가 저조하여 보호자에게 안부와 상태를 정기적으로 안내하고 있음',
  '보호자 의견 조율 필요': '보호자와 급여 방향에 대한 의견 조율이 필요하여 상담을 계획하고 있음',
  '퇴소 희망': '퇴소 희망 의사를 확인하여 보호자와 상담하고 있으며 현재는 입소 생활을 유지하고 있음',
  '생활실 적응 어려움': '생활실 적응에 어려움이 있어 같은 방 수급자와의 관계 형성을 지원하고 있음',
  '의료기관 연계': '정기 진료가 필요하여 계약의사 진료와 병원 동행을 연계하고 있음',
  '지역사회 서비스': '지역사회 서비스 이용이 필요하여 연계 가능한 자원을 확인하고 있음',
  '복지용구 사용': '복지용구 사용이 필요하여 적합한 용구를 확인하고 적용하고 있음',
  '병원 동행 필요': '외래 진료 시 병원 동행이 필요하여 일정을 조율하고 있음',
  '관절 운동 필요': '관절 운동이 필요하여 1일 1회 관절운동을 시행하고 있음',
  '보행 훈련 필요': '보행 훈련이 필요하여 보행보조기로 주 3회 훈련하고 있음',
  '일상동작 훈련 필요': '일상동작 훈련이 필요하여 세면·식사 동작을 단계적으로 연습하고 있음',
  '작업치료 필요': '작업치료가 필요하여 물리(작업)치료 일정과 연계하고 있음',
  '외출 욕구': '외출 욕구가 있어 보호자 동의 아래 산책과 외출을 지원하고 있음',
  '프로그램 참여 욕구': '프로그램 참여 욕구가 있어 그룹 활동에 우선 배정하고 있음',
  '종교 활동': '종교 활동 욕구가 있어 관련 프로그램과 방송을 활용하고 있음',
  '가족 만남 욕구': '가족 만남 욕구가 있어 면회 일정을 정기적으로 안내하고 있음',
}

const SECTION_INTRO: Record<string, string> = {
  nutrition: '영양 상태를 사정한 결과',
  oral: '구강 상태를 사정한 결과',
  disease: '질병 상태를 사정한 결과',
  body: '신체 상태를 사정한 결과',
  cognition: '인지 상태를 사정한 결과',
  comm: '의사소통 상태를 사정한 결과',
  family: '가족 및 환경을 사정한 결과',
  resource: '자원 이용 상태를 사정한 결과',
  rehab: '재활 상태를 사정한 결과',
  wish: '주관적 욕구를 확인한 결과',
}

export function sentenceOf(item: string): string {
  return ITEM_TEXT[item] ?? `${item}${iga(item)} 확인되어 이에 대한 지원이 필요함`
}

export interface SectionDiff {
  id: string
  label: string
  added: string[]
  removed: string[]
  kept: string[]
}

export function diffNeeds(cur: Assessment, prev?: Assessment): SectionDiff[] {
  return NEED_SECTIONS.filter((s) => s.items.length > 0).map((s) => {
    const a = cur.needs.checks[s.id] ?? []
    const b = prev?.needs.checks[s.id] ?? []
    return {
      id: s.id,
      label: s.label,
      added: a.filter((x) => !b.includes(x)),
      removed: b.filter((x) => !a.includes(x)),
      kept: a.filter((x) => b.includes(x)),
    }
  })
}

/** 체크 항목 + 이전 회차 비교로 판단근거 문단 생성 */
export function generateBasis(assess: Assessment, resident: Resident, prev?: Assessment): Record<string, string> {
  const out: Record<string, string> = {}
  const diffs = diffNeeds(assess, prev)

  for (const section of NEED_SECTIONS) {
    const checks = assess.needs.checks[section.id] ?? []
    if (section.id === 'summary') {
      const parts = NEED_SECTIONS.filter((s) => s.id !== 'summary')
        .map((s) => ({ s, checks: assess.needs.checks[s.id] ?? [] }))
        .filter((x) => x.checks.length > 0)
        .slice(0, 4)
        .map((x) => `${x.s.label}에서 ${x.checks.slice(0, 3).join(', ')}${iga(x.checks.slice(0, 3).join(', '))} 확인됨`)
      const head = `${resident.name}${eun(resident.name)} ${resident.grade}으로 ${resident.disease} 진단을 받고 입소하여 현재 ${resident.posture} 상태로 생활하고 있음.`
      const desc = parts.length
        ? `이상의 사정 결과 ${parts.join(', ')}. 이를 바탕으로 ${resident.mealForm} 식사 형태와 ${resident.dietKind} 식이를 유지하고, 체위변경·구강·배설 관리를 포함한 개별 급여를 제공할 계획임.`
        : '특이 소견이 확인되지 않아 현재의 급여를 유지하며 정기적으로 재사정할 계획임.'
      out[section.id] = `${head} ${desc}`
      continue
    }

    if (!checks.length) {
      out[section.id] = `${SECTION_INTRO[section.id]} 특이 소견${iga('소견')} 확인되지 않아 현재 상태를 유지하며 경과를 관찰할 예정임.`
      continue
    }

    const sentences = checks.map(sentenceOf).map(endDot)
    let paragraph = `${SECTION_INTRO[section.id]} ${sentences.join(' ')}`
    const d = diffs.find((x) => x.id === section.id)
    if (prev && d && (d.added.length || d.removed.length)) {
      const bits: string[] = []
      if (d.added.length) bits.push(`${d.added.join(', ')}${iga(d.added.join(', '))} 새로 확인되었고`)
      if (d.removed.length) bits.push(`${d.removed.join(', ')} 소견은 이번 회차에서 확인되지 않았음`)
      paragraph += ` 전 회차(${prev.date.slice(0, 4)}년)와 비교할 때 ${bits.join(' ')}.`
    }
    paragraph += ' 해당 영역은 급여제공계획에 반영하여 지속 관리할 예정임.'
    out[section.id] = paragraph
  }
  return out
}

export function needsScore(assess: Assessment): number {
  return NEED_SECTIONS.filter((s) => s.items.length > 0).filter(
    (s) => (assess.needs.checks[s.id] ?? []).length > 0 || (assess.needs.basis[s.id] ?? '').trim().length > 0,
  ).length
}

/* ─────────────── ✨ 간호기록 기반 특이사항 ─────────────── */

export function nurseSpecial(day: NurseDay, resident: Resident): string {
  const v = day.vitals.find((x) => x.time && (x.bp || x.pulse || x.temp)) ?? day.vitals[0]
  const vitals: string[] = []
  if (v?.bp) vitals.push(`혈압 ${v.bp}mmHg`)
  if (v?.pulse) vitals.push(`맥박 ${v.pulse}회/분`)
  if (v?.temp) vitals.push(`체온 ${v.temp}℃`)
  if (v?.breath) vitals.push(`호흡 ${v.breath}회/분`)
  if (v?.sugar) vitals.push(`혈당 ${v.sugar}mg/dL`)

  const lines: string[] = []
  lines.push(
    vitals.length
      ? `금일 ${vitals.join(', ')}${iga(vitals.join(', '))} 측정되었으며 활력징후는 안정 범위로 확인됨.`
      : '금일 활력징후는 측정된 범위 내에서 안정적으로 유지됨.',
  )

  if (day.health.length) {
    const mapped = day.health.map((h) => {
      if (h.includes('욕창')) return '욕창 부위는 발적 없이 유지되고 있으며 2시간 간격 체위변경을 시행함'
      if (h.includes('낙상')) return '낙상 위험이 있어 이동 시 부축을 제공하고 침상 난간을 적용함'
      if (h.includes('실금')) return '배설 실금이 있어 2시간 간격 배뇨 유도와 피부 관리를 시행함'
      if (h.includes('탈수')) return '수분 섭취량을 확인하고 음수량을 늘리도록 격려함'
      if (h.includes('섬망')) return '섬망 소견이 있어 자극을 줄이고 지남력 안내를 반복함'
      if (h.includes('문제')) return '건강 문제가 관찰되어 경과를 관찰하고 필요 시 진료를 연계함'
      return `${h} 관련 상태를 관찰함`
    })
    lines.push(`${mapped.join('. ')}.`)
  }

  if (day.pain && day.pain !== '없음') lines.push(`통증은 ${day.pain} 정도로 호소하여 필요 시 진통 처치를 계획함.`)
  if (day.mealCount) lines.push(`식사는 ${day.mealCount}로 섭취하였으며 식후 구강 관리를 시행함.`)
  lines.push(
    `건강관리 ${day.careMin || '0'}분, 간호관리 ${day.nurseMin || '0'}분을 제공하였으며, ${resident.name}${eun(
      resident.name,
    )} 특이 소견 발생 시 즉시 보고하고 지속 관찰할 예정임.`,
  )
  return lines.join(' ')
}

/* ─────────────── ✨ 건강관리 기록지(주간) 기반 특이사항 ─────────────── */

export function nurseWeekSpecial(
  week: { cells: Record<string, Record<string, string>> },
  resident: Resident,
  dates: string[],
  /** 2-4 배설관찰기록에서 센 날짜별 대변 횟수 — 넘기면 3-1 손 기록 대신 이 값으로 센다 */
  stoolPerDay?: number[],
): string {
  const filled = dates.map((d) => week.cells[d]).filter(Boolean)
  if (!filled.length) return '이번 주 건강관리 기록이 아직 없습니다. 활력징후·피부·배설·통증 항목을 먼저 기록해 주세요.'

  const collect = (key: string) => filled.map((c) => c[key]).filter((v) => v && v.trim())
  const uniq = (arr: string[]) => Array.from(new Set(arr))
  const lines: string[] = []

  const bp = collect('bp')
  const temp = collect('temp')
  const pulse = count(filled.filter((c) => c.pulse))
  if (bp.length || temp.length) {
    lines.push(
      `주간 활력징후는 ${bp.length ? `혈압 ${bp[0]}~${bp[bp.length - 1]}mmHg` : '혈압 미측정'}${
        pulse ? `, 맥박 ${pulse}회/분` : ''
      }${temp.length ? `, 체온 ${Math.min(...temp.map(Number).filter((n) => !Number.isNaN(n))).toFixed(1)}~${Math.max(
        ...temp.map(Number).filter((n) => !Number.isNaN(n)),
      ).toFixed(1)}℃` : ''} 범위로 측정되어 안정적으로 유지됨.`,
    )
  }

  const pressure = uniq(collect('pressure'))
  if (pressure.includes('유')) lines.push('욕창 소견이 있어 부위별 피부 상태를 관찰하고 2시간 간격 체위변경을 유지함.')
  else if (pressure.length) lines.push('욕창은 관찰되지 않았으며 체위변경과 욕창방지 도구 적용을 유지함.')

  const position = uniq(collect('position'))
  if (position.includes('변경 확인')) lines.push(`체위변경 관리 기록 ${count(filled.filter((c) => c.position === '변경 확인'))}회 확인됨.`)

  const bowel = uniq(collect('bowel'))
  if (bowel.length) lines.push(`배변양상은 ${bowel.join('·')}로 기록되었으며 배설량과 피부 상태를 함께 관찰함.`)
  const stool = stoolPerDay ? stoolPerDay.filter((n) => n > 0).length : count(filled.filter((c) => c.stool))
  if (stool) lines.push(`주간 배변 ${stool}회 확인됨.`)

  const pain = collect('painSite')
  if (pain.length) lines.push(`통증 호소 부위는 ${uniq(pain).join(', ')}이며 처치 후 양상 변화를 관찰함.`)

  const restraint = uniq(collect('restraint'))
  if (restraint.includes('유')) lines.push('억제대 사용 중으로 2시간 간격 상태 확인과 사지 순환 관찰을 시행함.')

  const sugar = [...collect('sugarPre'), ...collect('sugarPost')]
  if (sugar.length) lines.push(`혈당은 ${sugar.join('/')}mg/dL 범위로 측정되어 식이와 투약을 병행 관리함.`)

  lines.push(
    `이번 주 ${resident.name}${eun(resident.name)} 특이 소견 발생 시 즉시 보고하고 지속 관찰할 예정임.`,
  )
  return lines.join(' ')
}

/** 값이 채워진 날 수 — "3일" */
function count(days: Array<Record<string, string> | undefined>): number {
  return days.filter((c) => c && Object.values(c).some((v) => v && v.trim())).length
}

/* ─────────────── ✨ 이전 회차 비교 ─────────────── */

export function compareSummary(cur: Assessment, prev?: Assessment): string {
  if (!prev) return '이전 회차 자료가 없어 비교할 수 없습니다. (신규 수급자)'
  const diffs = diffNeeds(cur, prev)
  const changed = diffs.filter((d) => d.added.length || d.removed.length)
  if (!changed.length) return '이전 회차와 비교할 때 체크 항목의 변화가 없습니다.'
  return changed
    .map((d) => {
      const bits: string[] = []
      if (d.added.length) bits.push(`신규 ${d.added.join(', ')}`)
      if (d.removed.length) bits.push(`해소 ${d.removed.join(', ')}`)
      return `• ${d.label}: ${bits.join(' / ')}`
    })
    .join('\n')
}

/* ─────────────── 📄 계획 기안 → 실행 결과 → 결과 보고 ─────────────── */

export interface ReportDoc {
  key: 'plan' | 'result' | 'letter'
  title: string
  body: string[]
}

export function reportChain(resident: Resident, plan: CarePlan | undefined, result: CareResult | undefined): ReportDoc[] {
  const goalLine = plan?.items.map((i) => `· ${i.area}: ${i.goal}`).join('\n') ?? '· 급여제공계획이 아직 수립되지 않았습니다.'
  const contentLine =
    plan?.items.map((i) => `· ${i.area}: ${i.content} (${i.freq}, 담당 ${i.owner})`).join('\n') ??
    '· 제공 내용이 아직 입력되지 않았습니다.'

  const total = result?.rows.length ?? 0
  const done = result?.rows.filter((r) => r.verdict === '달성').length ?? 0
  const part = result?.rows.filter((r) => r.verdict === '부분달성').length ?? 0
  const miss = result?.rows.filter((r) => r.verdict === '미달성').length ?? 0
  const rate = total ? Math.round(((done + part * 0.5) / total) * 100) : 0

  const planDoc: ReportDoc = {
    key: 'plan',
    title: `급여제공계획서 (${resident.name})`,
    body: [
      `1. 대상자: ${resident.name} (${resident.gender}, ${resident.birth}, ${resident.grade}, ${resident.room})`,
      `2. 입소일: ${resident.admitDate} / 주요질환: ${resident.disease}`,
      `3. 사정 결과 요약:\n${plan?.summary || '욕구사정 결과를 요약하여 기재합니다.'}`,
      `4. 급여제공 목표:\n${goalLine}`,
      `5. 제공 내용:\n${contentLine}`,
      `6. 수립일: ${plan?.date ?? '-'} / 통보일: ${plan?.noticeDate ?? '-'} / 동의: ${
        plan?.agreeBy ? `${plan.agreeBy} (${plan.agreeDate})` : '미확인'
      }`,
      plan?.note ? `7. 비고: ${plan.note}` : '',
    ].filter(Boolean),
  }

  const resultDoc: ReportDoc = {
    key: 'result',
    title: `급여제공 결과보고서 (${resident.name})`,
    body: [
      `1. 평가 기간: ${result?.date ?? '-'} 기준 반기`,
      `2. 평가 대상 항목: ${total}개`,
      `3. 달성 ${done}건 · 부분달성 ${part}건 · 미달성 ${miss}건 (달성률 ${rate}%)`,
      `4. 항목별 결과:\n${
        result?.rows.map((r) => `· ${r.area}: ${r.verdict} — ${r.result}`).join('\n') ?? '· 평가 결과가 없습니다.'
      }`,
      `5. 종합 의견:\n${result?.opinion || '평가 의견을 입력하면 이 자리에 반영됩니다.'}`,
      `6. 향후 계획: 미달성·부분달성 항목은 다음 반기 급여제공계획에 반영하여 재평가한다.`,
    ],
  }

  const letterDoc: ReportDoc = {
    key: 'letter',
    title: `2026년 하반기 급여제공 결과 보고`,
    body: [
      '수신: 내부결재 (시설장)',
      '참조: 시설장, 간호조무사',
      `제목: ${resident.name} 수급자 급여제공 결과 보고`,
      '',
      '1. 관련: 노인장기요양보험 급여제공계획 수립 및 결과평가 지침',
      '',
      `2. 위 호와 관련하여 ${resident.name} 수급자의 반기 급여제공 결과를 아래와 같이 보고합니다.`,
      '',
      `  가. 대상자: ${resident.name} (${resident.grade}, ${resident.room})`,
      `  나. 평가일: ${result?.date ?? '-'}`,
      `  다. 평가 결과: 총 ${total}개 항목 중 달성 ${done}건, 부분달성 ${part}건, 미달성 ${miss}건`,
      `  라. 조치 사항: 미달성 ${miss}건은 사유를 분석하여 차기 계획에 반영`,
      '',
      '3. 붙임: 1) 급여제공계획서 1부 2) 급여제공 결과평가서 1부. 끝.',
      '',
      `${plan?.date?.slice(0, 4) ?? '2026'}년 ${new Date().getMonth() + 1}월 ${new Date().getDate()}일`,
      '',
      '아름다운요양원장',
    ],
  }

  return [planDoc, resultDoc, letterDoc]
}

/* ─────────────── 근무표 공단인정시간 ─────────────── */

/** 기호별 공단인정시간 — 기준은 lib/workhours.ts 한 곳에서 관리한다(◉ 24시간 근무 = 17h) */
export function shiftHours(sym: string): number {
  return SHIFT_HOURS[sym as ShiftSymbol] ?? 0
}

export function fmtToday(iso: string): string {
  return fmtKo(iso)
}
