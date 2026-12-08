import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { staffName } from '../lib/office'
import { polish } from '../lib/ai'
import {  access, rolesTextOf } from '../lib/permissions'
import { navOf } from '../data/catalog'
import { specOf, type MenuField } from '../data/menus'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { fmtKo } from '../lib/date'
import { cn } from '../lib/cn'
import type { MenuRecord } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/** 케어포 메뉴 골격을 그대로 옮긴 공통 기록 화면 — 조회·신규작성·수정·삭제·출력 */
export function RecordsPage({ screen }: { screen: string }) {
  const { state, rid, setRid, update, setFlash, printDoc, today } = useStore()
  const { group, item } = navOf(screen)
  const spec = useMemo(() => specOf(group, item), [group, item])
  const rows = state.records?.[screen] ?? []

  const [modal, setModal] = useState<null | MenuRecord>(null)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('전체')
  const [grade, setGrade] = useState('전체')
  const [room, setRoom] = useState('전체')
  const [editing, setEditing] = useState(false)
  const [aiField, setAiField] = useState<string | null>(null)
  const myId = state.session?.userId ?? state.staff[0]?.id ?? ''

  const rooms = useMemo(() => Array.from(new Set(state.residents.map((r) => r.room.split(' ')[0]))), [state.residents])
  const grades = ['1등급', '2등급', '3등급', '4등급', '5등급', '인지지원등급']

  const residents = useMemo(
    () =>
      state.residents.filter((r) => {
        if (status !== '전체' && r.status !== status) return false
        if (grade !== '전체' && r.grade !== grade) return false
        if (room !== '전체' && !r.room.startsWith(room)) return false
        if (q.trim() && !`${r.name} ${r.grade} ${r.room} ${r.disease}`.includes(q.trim())) return false
        return true
      }),
    [state.residents, status, grade, room, q],
  )

  const visible = useMemo(
    () =>
      rows
        .filter((r) => (item.resident ? r.rid === rid : true))
        .filter((r) => (q.trim() && !item.resident ? JSON.stringify(r.values).includes(q.trim()) : true))
        .slice()
        .sort((a, b) => (b.values.date ?? b.values.outDate ?? '').localeCompare(a.values.date ?? a.values.outDate ?? '')),
    [rows, rid, item.resident, q],
  )

  const blank = (): MenuRecord => ({
    id: `r${Date.now()}`,
    rid: item.resident ? rid : undefined,
    values: Object.fromEntries(spec.fields.map((f) => [f.key, f.key === 'author' ? myId : ''])),
  })

  /* 이전 기록 불러오기 — 일지·점검처럼 반복 작성하는 문서에 쓴다 */
  const loadPrev = () => {
    if (!modal) return
    const prev = rows
      .filter((r) => r.id !== modal.id)
      .slice()
      .sort((a, b) => (b.values.date ?? b.values.outDate ?? '').localeCompare(a.values.date ?? a.values.outDate ?? ''))[0]
    if (!prev) {
      setFlash('불러올 이전 기록이 없습니다.')
      return
    }
    const next = { ...modal.values }
    spec.fields.forEach((f) => {
      if (f.type === 'date' || f.type === 'time') return
      next[f.key] = prev.values[f.key] ?? ''
    })
    if (spec.fields.some((f) => f.type === 'date')) next[spec.fields.find((f) => f.type === 'date')!.key] = today
    setModal({ ...modal, values: next })
    setFlash('이전 기록의 내용을 불러왔습니다. 오늘 날짜로 저장하세요.')
  }

  const rowCanEdit = (r: MenuRecord) => access(state, screen, r.values.author ?? myId).canEdit
  const rowCanDelete = (r: MenuRecord) => access(state, screen, r.values.author ?? myId).canDelete
  const acc = access(state, screen)

  const openNew = () => {
    const rec = blank()
    if (spec.fields.some((f) => f.type === 'date')) {
      const d = spec.fields.find((f) => f.type === 'date')!
      rec.values[d.key] = today
    }
    setEditing(false)
    setModal(rec)
  }

  const save = () => {
    if (!modal) return
    update((s) => {
      s.records = s.records ?? {}
      const list = s.records[screen] ?? []
      const i = list.findIndex((r) => r.id === modal.id)
      if (i >= 0) list[i] = modal
      else list.unshift(modal)
      s.records[screen] = list
    })
    setModal(null)
    setFlash(editing ? '수정했습니다.' : '등록했습니다.')
  }

  const remove = async (id: string) => {
    if (!await askConfirm('이 기록을 삭제할까요?')) return
    update((s) => {
      s.records = s.records ?? {}
      s.records[screen] = (s.records[screen] ?? []).filter((r) => r.id !== id)
    })
    setFlash('삭제했습니다.')
  }

  const print = () =>
    printDoc(
      <PrintPage title={`${item.no} ${item.label}`} sub={`아름다운요양원 · ${fmtKo(today)} 기준${item.resident ? ` · ${rid}` : ''}`}>
        <PrintTable
          head={spec.columns.map((c) => c.label)}
          rows={
            visible.length
              ? visible.map((r) => spec.columns.map((c) => r.values[c.key] ?? ''))
              : [spec.columns.map((_, i) => (i === 0 ? '기록 없음' : ''))]
          }
        />
      </PrintPage>,
    )

  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]

  return (
    <>
      <PageHead
        no={item.no}
        title={item.label}
        desc={item.desc || `${group.full} 메뉴입니다. 표에서 [수정]을 누르면 고치고, [작성]으로 새 기록을 남깁니다.`}
        actions={
          <>
            <Btn onClick={print}>
              <Icon.print className="h-4 w-4" /> 출력
            </Btn>
            {!spec.readOnly ? (
              <Btn
                variant="primary"
                onClick={openNew}
                disabled={!acc.canWrite}
                title={!acc.canWrite ? `${acc.roleText}은(는) 이 문서를 새로 작성할 권한이 없습니다. 5-4 권한 설정에서 조정합니다.` : undefined}
              >
                <Icon.plus className="h-4 w-4" /> 작성
              </Btn>
            ) : null}
          </>
        }
      />

      <TierDocsForScreen screen={screen} />

      {/* 공통 필터 */}
      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
          <span className="text-[12.5px] font-semibold text-ink-600">2026년</span>
          {item.resident ? (
          <>
          <Pick
            value={status}
            onPick={setStatus}
            ariaLabel="현황"
            size="sm"
            options={['전체', '입소중', '외출중', '퇴소'].map((v) => ({ value: v, label: v === '전체' ? '현황 전체' : v }))}
          />
          <Pick
            value={grade}
            onPick={setGrade}
            ariaLabel="등급"
            size="sm"
            options={['전체', ...grades].map((v) => ({ value: v, label: v === '전체' ? '등급 전체' : v }))}
          />
          <Pick
            value={room}
            onPick={setRoom}
            ariaLabel="생활실"
            size="sm"
            options={['전체', ...rooms].map((v) => ({ value: v, label: v === '전체' ? '생활실 전체' : v }))}
          />
          </>
          ) : null}
          <div className="relative">
            <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={item.resident ? '이름 조회' : '내용 조회'}
              className="w-[150px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
            />
          </div>
          <span className="ml-auto text-[12.5px] text-ink-600">
            {item.resident ? `수급자 ${residents.length}명` : `기록 ${visible.length}건`}
          </span>
        </div>
      </Card>

      <div className={cn('grid gap-3', item.resident ? 'xl:grid-cols-[300px_minmax(0,1fr)]' : '')}>
        {item.resident ? (
          <Card className="h-fit">
            <CardHead title="수급자 목록" sub="현황·등급·생활실" icon={<Icon.user />} right={<Badge tone="gray">{residents.length}명</Badge>} />
            <div className="max-h-[560px] overflow-y-auto p-2">
              {residents.map((r, i) => (
                <button
                  key={r.id}
                  onClick={() => setRid(r.id)}
                  className={cn(
                    'mb-1 flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition',
                    r.id === rid ? 'border-brand-300 bg-brand-50/70' : 'border-transparent hover:bg-ink-50',
                  )}
                >
                  <span className="num w-4 text-[11.5px] text-ink-600">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-bold text-ink-800">
                      {r.name}
                      <span className="ml-1 text-[11.5px] font-semibold text-ink-600">{r.grade}</span>
                    </span>
                    <span className="block text-[11.5px] text-ink-600">
                      {r.status} · {r.room}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <div className="border-t border-ink-100 px-3 py-2 text-[12px] text-ink-700">
              전체 {state.residents.length}명 · 남 {state.residents.filter((r) => r.gender === '남').length}명 · 여{' '}
              {state.residents.filter((r) => r.gender === '여').length}명
            </div>
          </Card>
        ) : null}

        <Card>
          <CardHead
            title={item.resident ? `${resident.name} · ${item.label}` : item.label}
            sub={spec.note ?? '케어포 화면의 표 구성(연번·구분·일자·내용·작성자)을 그대로 따랐습니다.'}
            icon={<Icon.doc />}
            right={
              <div className="flex items-center gap-1.5">
                <Badge tone="gray">{visible.length}건</Badge>
                {spec.readOnly ? <Badge tone="blue">조회 전용</Badge> : null}
              </div>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50/70 text-[12.5px] text-ink-700">
                  <th className="w-[46px] px-2 py-2 text-center font-semibold">연번</th>
                  {spec.columns.map((c) => (
                    <th key={c.key} className="px-2 py-2 text-left font-semibold" style={c.width ? { width: c.width } : undefined}>
                      {c.label}
                    </th>
                  ))}
                  {!spec.readOnly ? <th className="w-[92px] px-2 py-2 text-center font-semibold">수정/삭제</th> : null}
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => (
                  <tr key={r.id} className="row-hover border-b border-ink-100">
                    <td className="num px-2 py-1.5 text-center text-[12.5px] text-ink-600">{visible.length - i}</td>
                    {spec.columns.map((c) => (
                      <td key={c.key} className="px-2 py-1.5 text-ink-700">
                        {(c.key === 'author' ? staffName(state, r.values[c.key]) : r.values[c.key]) || <span className="text-ink-500">-</span>}
                      </td>
                    ))}
                    {!spec.readOnly ? (
                      <td className="px-2 py-1.5 text-center">
                        <div className="flex justify-center gap-1">
                          <button
                            onClick={() => {
                              setEditing(true)
                              setModal(r)
                            }}
                            className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50"
                            title={`${staffName(state, r.values.author)} 기록 — 눌러서 수정`}
                          >
                            수정
                          </button>
                          <button
                            disabled={!rowCanDelete(r)}
                            title={!rowCanDelete(r) ? `삭제 권한이 없습니다 — 작성자 ${staffName(state, r.values.author)} (현재 ${acc.roleText}).` : undefined}
                            onClick={() => remove(r.id)}
                            className="rounded-md border border-danger-200 px-1.5 py-0.5 text-[12px] font-semibold text-danger-600 hover:bg-danger-50 disabled:opacity-40"
                          >
                            삭제
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
                {!visible.length ? (
                  <tr>
                    <td colSpan={spec.columns.length + (spec.readOnly ? 1 : 2)} className="px-3 py-10 text-center text-[13px] text-ink-600">
                      등록된 기록이 없습니다.{spec.readOnly ? '' : ' [작성]으로 첫 기록을 남겨 보세요.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="mt-3">
        <Banner tone="blue" icon={<Icon.alert className="mt-0.5 h-4 w-4" />}>
          {item.no} 화면의 메뉴명·표 구성·버튼 흐름(작성 · 수정 · 저장 · 삭제 · 출력)을 그대로 옮겼습니다. 입력값은 이 브라우저에
          저장되며, 대상자는 모두 가상 이름(김영수 등 9명)입니다.
        </Banner>
      </div>

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={`${item.label} ${editing ? '수정' : '작성'}`}
        sub={`${item.no} · ${group.full}${item.resident ? ` · ${resident.name}` : ''}`}
        footer={
          <>
            {!editing && spec.fields.length ? (
              <Btn onClick={loadPrev} title="같은 메뉴의 가장 최근 기록 내용을 채웁니다.">
                <Icon.history className="h-4 w-4" /> 이전 기록 불러오기
              </Btn>
            ) : null}
            <Btn onClick={() => setModal(null)}>취소</Btn>
            <Btn variant="primary" onClick={save} disabled={editing && modal ? !rowCanEdit(modal) : false}>
              <Icon.save className="h-4 w-4" /> 저장
            </Btn>
          </>
        }
      >
        {modal ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {spec.fields.map((f) => (
              <Field
                key={f.key}
                label={f.label}
                className={f.type === 'area' ? 'sm:col-span-2' : undefined}
                right={f.type === 'area' && !editing ? <AIBtn label="AI 다듬기" onClick={() => setAiField(f.key)} /> : null}
              >
                <FieldInput
                  field={f}
                  value={modal.values[f.key] ?? ''}
                  onChange={(v) => setModal({ ...modal, values: { ...modal.values, [f.key]: v } })}
                  readOnly={editing && !rowCanEdit(modal)}
                />
              </Field>
            ))}
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={aiField !== null}
        title="AI 문구 다듬기"
        before={modal && aiField ? modal.values[aiField] ?? '' : ''}
        after={polish(modal && aiField ? modal.values[aiField] ?? '' : '', 'record')}
        onApply={(v) => {
          if (modal && aiField) setModal({ ...modal, values: { ...modal.values, [aiField]: v } })
          setAiField(null)
        }}
        onClose={() => setAiField(null)}
      />
    </>
  )
}

function FieldInput({
  field,
  value,
  onChange,
  readOnly,
}: {
  field: MenuField
  value: string
  onChange: (v: string) => void
  readOnly?: boolean
}) {
  if (readOnly) return <p className="whitespace-pre-line rounded-lg bg-ink-50 px-3 py-2 text-[13.5px] leading-relaxed text-ink-700">{value || '—'}</p>
  if (field.type === 'area') return <Area value={value} onChange={onChange} rows={3} />
  /* 선택 항목은 드롭다운 대신 옆으로 나열된 버튼 — 한 번에 보고 한 번에 찍는다 */
  if (field.type === 'select')
    return <Pick value={value} onPick={onChange} ariaLabel={field.label} options={(field.options ?? []).map((o) => ({ value: o, label: o }))} />
  if (field.type === 'date') return <Inp type="date" value={value} onChange={onChange} />
  if (field.type === 'time') return <Inp type="time" value={value} onChange={onChange} />
  return <Inp value={value} onChange={onChange} placeholder={field.placeholder} />
}
