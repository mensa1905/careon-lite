import { rolesTextOf } from './permissions'
import type { AppState } from './types'
import type { EvalPrepItem } from '../data/evalPrep'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { todayISO } from './date'
import { computeEvalStatus } from './evalStatus'

/* ────────────────────────────────────────────────────────────
 * 10-11 지표 → 증빙 서류 연결
 *  지표마다 실제 그 지표를 판정하는 기록을 표로 뽑아
 *  화면에서 미리보고 A4로 바로 출력한다(기관 직인 포함).
 * ──────────────────────────────────────────────────────────── */

export interface EvidenceSheet {
  head: string[]
  rows: (string | number)[][]
  note?: string
  title?: string
}

const nameOf = (state: AppState, rid?: string) => state.residents.find((r) => r.id === rid)?.name ?? rid ?? ''
const staffName = (state: AppState, id?: string) => state.staff.find((s) => s.id === id)?.name ?? id ?? ''

/** 지표 하나의 '연동 기록' 표 — 열람 모드에서도 그대로 쓴다 */
export function evidenceSheetOf(state: AppState, item: EvalPrepItem): EvidenceSheet {
  const sig = (id: string) => (state.signatures[`staff:${id}`] ? '서명' : '미등록')

  switch (item.basis) {
    case 'committee':
      return {
        head: ['회의명', '일자', '참석', '참석자 서명', '주요 결정'],
        rows: state.minutes.map((m) => [
          `${m.round} ${m.kind}`,
          m.date,
          `${m.attendees.length}명`,
          `${m.attendees.filter((id) => state.signatures[`staff:${id}`]).length}/${m.attendees.length}`,
          (m.decision || '').slice(0, 40),
        ]),
      }
    case 'staffEdu':
      return {
        head: ['교육명', '일자', '강사', '방법', '참석', '서명'],
        rows: state.educations.map((e) => [
          e.kind,
          e.date,
          e.instructor,
          e.method,
          `${e.attendees.length}명`,
          `${e.attendees.filter((id) => state.signatures[`staff:${id}`]).length}/${e.attendees.length}`,
        ]),
      }
    case 'meds':
      return {
        head: ['수급자', '약품', '용량', '경로', '투약 시각', '기간'],
        rows: state.meds.map((m) => [nameOf(state, m.rid), m.drug, m.dose, m.route, m.times.join(', '), `${m.from}~${m.to}`]),
        note: `3-1 투약관리(구 2-1-2·3-9)와 같은 처방 ${state.meds.length}건`,
      }
    case 'counsel':
      return {
        head: ['일자', '수급자', '구분', '상담자', '내용'],
        rows: state.counsel
          .slice()
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((c) => [c.date, nameOf(state, c.rid), c.kind, staffName(state, c.staffId), (c.content || '').slice(0, 36)]),
      }
    case 'disaster':
      return {
        head: ['일자', '구분', '유형', '내용', '조치'],
        rows: state.disasters
          .slice()
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((d) => [d.date, d.type, d.kind, (d.content || '').slice(0, 30), (d.action || '').slice(0, 30)]),
      }
    case 'needs':
      return {
        head: ['수급자', '평가일', '작성자', '주요 욕구'],
        rows: state.residents.map((r) => {
          const a = (state.assessments[r.id] ?? [])[0]
          return [r.name, a?.date ?? '미작성', a?.author ?? '—', (a?.summary ?? '').slice(0, 40)]
        }),
      }
    case 'plan':
      return {
        head: ['수급자', '기간', '총괄목표', '작성자', '보호자 동의'],
        rows: state.residents.map((r) => {
          const p = state.plans[r.id]
          return [r.name, p ? `${p.from}~${p.to}` : '미작성', (p?.goal ?? '').slice(0, 34), p?.author ?? '—', state.signatures[`guardian:${r.id}:plan`] ? '전자서명' : '—']
        }),
      }
    case 'result':
      return {
        head: ['수급자', '평가기간', '작성자', '보호자 확인'],
        rows: state.residents.map((r) => {
          const x = state.results[r.id]
          return [r.name, x ? `${x.from}~${x.to}` : '미작성', x?.author ?? '—', state.signatures[`guardian:${r.id}:result`] ? '전자서명' : '—']
        }),
      }
    case 'progPhysical':
    case 'progCognitive':
    case 'progLeisure': {
      const kindLabel = item.basis === 'progPhysical' ? '신체' : item.basis === 'progCognitive' ? '인지' : '여가'
      const logs = Object.entries(state.programLogs).filter(([, log]) => log.done)
      const progs = state.programs.filter((p) => (p.type ?? '').includes(kindLabel))
      const rows = progs.map((p) => {
        const schedIds = state.programScheds.filter((s) => s.programId === p.id).map((s) => s.id)
        const done = Object.entries(state.programLogs).filter(([k, v]) => schedIds.some((id) => k.startsWith(`${id}|`)) && v.done)
        return [p.name, `${done.length}회 실시`, done.reduce((a, [, v]) => a + (v.participants?.length ?? 0), 0), (done[0]?.[1]?.content ?? '').slice(0, 34)]
      })
      return {
        head: ['프로그램', '실시', '연인원', '최근 내용'],
        rows: rows.length ? rows : [['—', `${logs.length}건 기록`, '', '']],
        note: '5-2 프로그램 제공기록의 완료 회차 기준입니다.',
      }
    }
    case 'meal': {
      const week = Object.keys(state.menus).sort().pop()
      const days = week ? state.menus[week] : []
      return {
        head: ['일자', '조식', '중식', '석식', '간식'],
        rows: days.map((d) => [d.date, d.cell.breakfast, d.cell.lunch, d.cell.dinner, [d.cell.amSnack, d.cell.pmSnack].filter(Boolean).join('/')]),
        note: week ? `${week} 주 식단표` : '식단표가 등록되지 않았습니다.',
      }
    }
    case 'weight': {
      const rows: (string | number)[][] = []
      Object.entries(state.nurse).forEach(([key, day]) => {
        day.vitals?.forEach((v) => {
          if (v.weight) rows.push([nameOf(state, day.rid ?? key.split('|')[0]), day.date ?? key.split('|')[1], `${v.weight}kg`, day.author ?? ''])
        })
      })
      return { head: ['수급자', '측정일', '체중', '기록자'], rows: rows.slice(-20).reverse(), note: '3-1 간호기록의 월 1회 체중 측정값입니다.' }
    }
    case 'staffRights':
    case 'staffHealth':
    case 'staffHR':
      return {
        head: ['직원', '직책', '입사일', '계약', '4대보험', '전자서명'],
        rows: state.staff.map((s) => [s.name, rolesTextOf(s), s.hireDate, s.contract, s.insurance, sig(s.id)]),
      }
    case 'health':
      return {
        head: ['수급자', '건강진단·검진', '비고'],
        rows: state.residents.map((r) => [r.name, r.docs?.find((d) => d.key === 'health')?.state ?? '—', r.disease]),
      }
    default:
      break
  }

  /* 공통 기록(케어포 메뉴 공통 엔진)으로 판정되는 지표 */
  const rows = item.menuKey ? state.records[item.menuKey] ?? [] : []
  if (rows.length) {
    const keys = Object.keys(rows[0].values).slice(0, 5)
    return {
      head: keys,
      rows: rows.slice(0, 20).map((r) => keys.map((k) => r.values[k] ?? '')),
      note: `${item.menu} 화면의 기록 ${rows.length}건 중 최근 20건`,
    }
  }
  return {
    head: ['확인 항목', '내용'],
    rows: [['판정 화면', item.menu], ['필수 증빙', item.docs]],
    note: '이 지표는 화면 기록과 현장 확인을 함께 봅니다. 아래 자가 점검 결과와 보관함 서류로 증빙을 갖춥니다.',
  }
}

/** 지표 1개의 증빙 미리보기 문서 */
export function evidenceDocsFor(state: AppState, item: EvalPrepItem) {
  const sheet = evidenceSheetOf(state, item)
  const check = state.evalChecks[String(item.no)]
  const file = state.evalFiles[String(item.no)]
  const st = computeEvalStatus(state, todayISO(), [item])[item.no]
  const verdictLine = st
    ? `${st.verdict}${st.count ? ` ${st.count}` : ''} · ${st.note}${st.done !== undefined && st.need !== undefined ? ` (${st.done}/${st.need})` : ''}`
    : '판정 전'

  const page = (
    <PrintPage title={`평가 증빙 — ${item.no}. ${item.title}`} sub={`${item.area} · ${item.sub} · ${item.point}점 · ${item.cycle}`}>
      <table className="w-full border-collapse text-[10px]">
        <tbody>
          <tr>
            <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">확인 방법</th>
            <td className="border border-neutral-500 px-1.5 py-1">{item.how}</td>
            <th className="w-[64px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">판정 화면</th>
            <td className="border border-neutral-500 px-1.5 py-1">{item.menu}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">평가 기준</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>{item.check}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">필수 증빙</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>{item.docs}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">현재 판정</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>{verdictLine}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">자가 점검</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>
              {check ? `${check.verdict} · ${check.date} · ${check.memo || '메모 없음'}` : '자가 점검 미실시'}
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">보관 서류</th>
            <td className="border border-neutral-500 px-1.5 py-1" colSpan={3}>{file ? `${file.name} (${file.date})` : '보관함에 올린 서류 없음'}</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-2 text-[10px] font-bold">연동 기록</div>
      <div className="mt-1">
        <PrintTable head={sheet.head} rows={sheet.rows.length ? sheet.rows : [['기록 없음']]} />
      </div>
      {sheet.note ? <div className="mt-1 text-[8px] text-neutral-600">{sheet.note}</div> : null}

      <div className="mt-4 flex justify-between text-[8.5px]">
        <span>확인자(시설장) ______________________ (서명)</span>
        <span>확인일 {todayISO()}</span>
      </div>
    </PrintPage>
  )

  return [
    {
      name: '증빙 확인서',
      hint: `${item.no}. ${item.title} — 기준·연동 기록·자가 점검·보관 서류를 한 장으로`,
      node: page,
    },
  ]
}
