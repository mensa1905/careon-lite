import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { SignTaskRequestButton } from '../components/SignTask'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Stat } from '../components/ui'
import { PrintPage } from '../components/PrintDocs'
import {  access, rolesTextOf } from '../lib/permissions'
import { todayISO } from '../lib/date'
import type { MenuRecord } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 5-8 연간관리현황(건강검진·근골격계)
 *  · 직원별 건강검진 실시·유소견, 근골격계 증상, 조치를 한 표에서 관리
 *  · 미실시자·유소견자를 자동 집계해 평가 지표 근거로 쓴다.
 * ──────────────────────────────────────────────────────────── */

export function HealthPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [form, setForm] = useState<MenuRecord | null>(null)
  const canEdit = access(state, 'm-8-8').canWrite
  const rows = state.records['m-8-8'] ?? []
  /* 5번 직원건강관리 — 근골격계 증상조사표(공단서식 49) 작성·서명 요청 */
  const msdDoc = {
    no: '5',
    title: `근골격계 증상조사표 작성 요청 (${year}년)`,
    form: 'msd' as const,
    screen: 'm-8-8' as const,
    body: `근골격계질환 예방을 위한 증상조사표(공단서식 49)를 본인이 작성해 주세요.

· 대상 : 전 직원 (연 1회)
· 작성 : 이 요청을 열면 조사표 1쪽(인적·작업 기본, 문항 1~5)과 2쪽(통증 부위 6곳 × 6개 질문)이 그대로 나옵니다 — 네모 칸을 눌러 찍습니다.
· 제출 : 본인 서명 후 [본인 서명 후 제출]을 누르면 시설 결재함으로 전달됩니다.
· 확인 : 시설장 확인 후 최종 결재되면 5번 직원건강관리(연간관리현황)에 자동 반영됩니다.
· 통증이 있는 부위는 업무 조정·보건관리 상담으로 이어집니다.`,
  }

  const rowOf = (staffId: string) =>
    rows.find((r) => r.values.staff === staffId && r.values.year === year) ?? rows.find((r) => r.values.staff === staffId)

  const open = (staffId: string) => {
    const cur = rowOf(staffId)
    setForm(
      cur ?? {
        id: `hc${Date.now()}`,
        values: { year, staff: staffId, checkup: '미실시', date: '', result: '', musculo: '이상 없음', action: '', memo: '' },
      },
    )
  }

  const save = () => {
    if (!form) return
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['m-8-8'] ?? []
      const i = list.findIndex((r) => r.id === form.id)
      if (i >= 0) list[i] = form
      else list.unshift(form)
      d.records['m-8-8'] = list
    })
    setForm(null)
    setFlash('건강검진·근골격계 기록을 저장했습니다.')
  }

  const stat = useMemo(() => {
    const done = state.staff.filter((s) => rowOf(s.id)?.values.checkup === '실시').length
    const find = state.staff.filter((s) => (rowOf(s.id)?.values.result ?? '').includes('유소견')).length
    const musculo = state.staff.filter((s) => rowOf(s.id)?.values.musculo === '유소견').length
    return { done, find, musculo }
  }, [state.staff, rows, year])

  const print = () =>
    printDoc(
      <PrintPage title="직원 건강검진·근골격계 관리대장" sub={`${year}년 · ${state.orgInfo.name}`}>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '42px' }}>직원</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '58px' }}>직종</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '60px' }}>검진</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '58px' }}>검진일</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">검진 결과</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5" style={{ width: '62px' }}>근골격계</th>
              <th className="border border-neutral-500 bg-neutral-100 px-1 py-0.5">조치·비고</th>
            </tr>
          </thead>
          <tbody>
            {state.staff.map((s) => {
              const v = rowOf(s.id)?.values
              return (
                <tr key={s.id}>
                  <td className="border border-neutral-500 px-1 py-0.5 text-center">{s.name}</td>
                  <td className="border border-neutral-500 px-1 py-0.5">{rolesTextOf(s)}</td>
                  <td className="border border-neutral-500 px-1 py-0.5 text-center">{v?.checkup ?? '미실시'}</td>
                  <td className="border border-neutral-500 px-1 py-0.5 text-center">{v?.date ?? ''}</td>
                  <td className="border border-neutral-500 px-1 py-0.5">{v?.result ?? ''}</td>
                  <td className="border border-neutral-500 px-1 py-0.5 text-center">{v?.musculo ?? ''}</td>
                  <td className="border border-neutral-500 px-1 py-0.5">{[v?.action, v?.memo].filter(Boolean).join(' / ')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="mt-2 text-[10px] leading-relaxed">
          검진 실시 {stat.done}/{state.staff.length}명 · 유소견 {stat.find}명 · 근골격계 유소견 {stat.musculo}명. 유소견자는 2차 검진·업무 조정 결과를 비고에 기록한다.
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="5-8"
        title="연간관리현황(건강검진,근골격계)"
        desc="직원별 건강검진 실시·유소견과 근골격계 증상·조치를 연도별로 관리합니다."
        actions={
          <>
            <SignTaskRequestButton doc={msdDoc} />
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 관리대장 출력
            </Btn>
          </>
        }
      />

      <TierDocsForScreen screen="m-8-8" />

      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={`${year}년 검진 실시`} value={stat.done} unit={`/ ${state.staff.length}명`} tone={stat.done === state.staff.length ? 'brand' : 'warn'} />
        <Stat label="검진 유소견" value={stat.find} unit="명" tone={stat.find ? 'warn' : 'gray'} />
        <Stat label="근골격계 유소견" value={stat.musculo} unit="명" tone={stat.musculo ? 'danger' : 'gray'} />
        <Stat label="미실시" value={state.staff.length - stat.done} unit="명" tone={state.staff.length - stat.done ? 'danger' : 'brand'} />
      </div>

      <Card>
        <CardHead
          title="직원 건강검진 현황"
          sub="행을 눌러 검진일·결과·조치를 입력"
          icon={<Icon.user />}
          right={
            <>
              <Pick
                value={year}
                onPick={setYear}
                ariaLabel="연도"
                size="sm"
                options={['2025', '2026', '2027'].map((y) => ({ value: y, label: `${y}년` }))}
              />
              <Badge tone="gray">{state.staff.filter((s) => rowOf(s.id)).length}명 기록</Badge>
            </>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                <th className="px-3 py-2 font-semibold">직원</th>
                <th className="px-3 py-2 font-semibold">직종</th>
                <th className="w-[86px] px-2 py-2 font-semibold">건강검진</th>
                <th className="w-[104px] px-2 py-2 font-semibold">검진일</th>
                <th className="px-2 py-2 font-semibold">검진 결과</th>
                <th className="w-[92px] px-2 py-2 font-semibold">근골격계</th>
                <th className="px-2 py-2 font-semibold">조치·비고</th>
                <th className="w-[70px] px-2 py-2 text-center font-semibold">입력</th>
              </tr>
            </thead>
            <tbody>
              {state.staff.map((s) => {
                const v = rowOf(s.id)?.values
                return (
                  <tr key={s.id} className="row-hover border-b border-ink-100">
                    <td className="px-3 py-1.5 font-bold text-ink-800">
                      {s.name} <span className="text-[11.5px] font-normal text-ink-600">{s.id}</span>
                    </td>
                    <td className="px-3 py-1.5 text-[13px] text-ink-800">{rolesTextOf(s)}</td>
                    <td className="px-2 py-1.5">
                      <Badge tone={v?.checkup === '실시' ? 'brand' : v?.checkup === '미실시' ? 'warn' : 'gray'}>{v?.checkup ?? '미입력'}</Badge>
                    </td>
                    <td className="num px-2 py-1.5 text-[12.5px] text-ink-800">{v?.date || '—'}</td>
                    <td className="px-2 py-1.5 text-[13px] text-ink-700">{v?.result || '—'}</td>
                    <td className="px-2 py-1.5">
                      <Badge tone={v?.musculo === '유소견' ? 'danger' : 'gray'}>{v?.musculo || '—'}</Badge>
                    </td>
                    <td className="px-2 py-1.5 text-[12.5px] text-ink-700">{[v?.action, v?.memo].filter(Boolean).join(' / ') || '—'}</td>
                    <td className="px-2 py-1.5 text-center">
                      <Btn size="xs" disabled={!canEdit} onClick={() => open(s.id)}>
                        {v ? '수정' : '입력'}
                      </Btn>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-3">
        <Banner tone="blue">
          건강검진은 연 1회 이상 실시하고 결과를 보관합니다. 근골격계 유소견자는 업무 조정·치료 지원 결과를 비고에 남기면 <b>지표 35 종사자 건강관리</b>
          근거가 됩니다.
        </Banner>
      </div>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title="건강검진·근골격계 기록"
        sub={form ? `${form.values.staff} · ${form.values.year}년` : ''}
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="연도">
              <Pick
                value={form.values.year}
                ariaLabel="연도"
                onPick={(v) => setForm({ ...form, values: { ...form.values, year: v } })}
                options={['2025', '2026', '2027'].map((y) => ({ value: y, label: `${y}년` }))}
              />
            </Field>
            <Field label="건강검진">
              <Pick
                value={form.values.checkup}
                ariaLabel="건강검진"
                onPick={(v) => setForm({ ...form, values: { ...form.values, checkup: v } })}
                options={['실시', '미실시'].map((v) => ({ value: v, label: v, tone: v === '미실시' ? ('off' as const) : undefined }))}
              />
            </Field>
            <Field label="검진일">
              <Inp type="date" value={form.values.date} onChange={(v) => setForm({ ...form, values: { ...form.values, date: v } })} />
            </Field>
            <Field label="검진 결과">
              <Inp value={form.values.result} onChange={(v) => setForm({ ...form, values: { ...form.values, result: v } })} placeholder="정상 / 유소견(고혈압) 등" />
            </Field>
            <Field label="근골격계">
              <Pick
                value={form.values.musculo}
                ariaLabel="근골격계"
                onPick={(v) => setForm({ ...form, values: { ...form.values, musculo: v } })}
                options={['이상 없음', '유소견', '미조사'].map((v) => ({ value: v, label: v, tone: v === '유소견' ? ('off' as const) : undefined }))}
              />
            </Field>
            <Field label="조치">
              <Inp value={form.values.action} onChange={(v) => setForm({ ...form, values: { ...form.values, action: v } })} placeholder="2차 검진, 업무 조정 등" />
            </Field>
            <Field label="비고" className="sm:col-span-2">
              <Inp value={form.values.memo} onChange={(v) => setForm({ ...form, values: { ...form.values, memo: v } })} />
            </Field>
            <div className="sm:col-span-2 text-[12.5px] text-ink-600">오늘 {todayISO()} 기준 · 직원 {form.values.staff}</div>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
