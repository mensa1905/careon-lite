import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { AIBtn, Area, Badge, Btn, Card, CardHead, Choice, Field, Icon, Inp, Pick, Sel, Stat } from '../components/ui'
import { AIDialog } from '../components/AIDialog'
import { DocToolbar } from '../components/DocMode'
import { FormGate, useEditGate } from '../components/EditGate'
import { GuardianSignButton, SigImage } from '../components/Signature'
import { docSnapshot } from '../lib/signDoc'
import {  access, rolesTextOf } from '../lib/permissions'
import { polish } from '../lib/ai'
import { ageOf, fmtKo } from '../lib/date'
import { STAFF_ROLES } from '../data/catalog'
import { extraTotalOf, feeOfGrade, copayLabel, roomTypeLabel, won } from '../data/fees'
import { contractExtras, DEFAULT_FEE_TABLE, ensureFeeTable, roomRateOf, typeOfRoom } from '../data/rateTable'
import type { Resident } from '../lib/types'
import { useDraft } from '../lib/useDraft'
import { ContractPanel, ChangePanel, DocsPanel } from './BasicContract'
import { cn } from '../lib/cn'
import { PresenceChip } from '../components/DocPresence'

/**
 * embedded — 개인 편철(1-1) 안에 그대로 끼워 넣을 때. 화면 머리(PageHead)와
 *            바로가기 줄을 빼고 탭·입력 양식만 남긴다(다른 화면으로 튕기지 않게).
 * initialTab — 어느 탭부터 열지(1-1-1 계약서·1-1-2 인정서·1-1-3 제공문서).
 */
export function BasicPage({
  embedded = false,
  initialTab = 'basic',
}: {
  embedded?: boolean
  initialTab?: 'basic' | 'contract' | 'change' | 'docs'
} = {}) {
  const { state, rid, update, setFlash, go, today, setTabHint } = useStore()
  const resident = state.residents.find((r) => r.id === rid) ?? state.residents[0]
  const { draft, patch, dirty, reset: resetDraft } = useDraft<Resident>(resident)
  const gate = useEditGate()
  const editing = gate.editing
  const [ai, setAi] = useState<null | 'disease' | 'note'>(null)
  const [tab, setTab] = useState<'basic' | 'contract' | 'change' | 'docs'>(initialTab)

  /* 탭을 옮기면 수정 중이던 내용을 버리고 조회 모드로 돌아간다 */
  useEffect(() => {
    if (gate.editing) {
      gate.cancel()
      resetDraft()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  /* 다른 어르신으로 바뀌면 수정 중이던 내용은 버린다 */
  useEffect(() => {
    if (gate.editing) {
      gate.cancel()
      resetDraft()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rid])

  const assess = state.assessments[rid]?.[0]
  const scores = useMemo(() => {    const fall = assess ? Object.values(assess.fall).reduce((a, b) => a + b, 0) : 0
    const pressure = assess ? Object.values(assess.pressure).reduce((a, b) => a + b, 0) : 0
    return { fall, pressure }
  }, [assess])

  /* ── 7-2 수가설정 × 7-3 생활실 → 이 어르신에게 적용되는 상급침실료 ──
   *  생활실을 고르면 그 방의 인실 유형(1인실·2인실…)이 정해지고, 7-2의 1일 차액이 붙는다.
   *  계약서가 '개별 단가'면 계약서 금액을 그대로 보여 준다. */
  const feeTable = useMemo(() => ensureFeeTable(state.feeTable), [state.feeTable])
  const rooms = state.rooms ?? []
  const contract = state.contracts[resident.id]
  const feeDays = Number(contract?.daysPerMonth) || feeTable.daysPerMonth
  const draftRoomType = typeOfRoom(rooms, draft.room)
  const feeNow = useMemo(
    () => contractExtras(contract, feeTable, { roomName: draft.room, roomType: draftRoomType, days: feeDays }),
    [contract, feeTable, draft.room, draftRoomType, feeDays],
  )

  const save = () => {
    update((d) => {
      const i = d.residents.findIndex((r) => r.id === rid)
      if (i >= 0) d.residents[i] = draft
      /* 계약서(1-1-1)·본인부담금(6번)도 같은 등급·본인부담률을 보도록 함께 맞춘다.
       * 등급이 바뀌면 1일 수가도 그 등급 기준으로 다시 잡는다(계약서에서 따로 고칠 수 있다). */
      const c = d.contracts?.[rid]
      if (c) {
        c.copayRate = String(draft.copayRate ?? 20)
        if (c.grade !== draft.grade) {
          c.grade = draft.grade
          c.dailyFee = String(feeOfGrade(draft.grade).daily)
          c.daysPerMonth = String(feeOfGrade(draft.grade).days)
        }
        /* 생활실이 바뀌면 인실 유형도 함께 맞춘다 — 7-2 상급침실료가 이 유형으로 계산된다.
         * 계약서가 '개별 단가'인 어르신만 금액도 새 방 기준으로 다시 적는다(표준 수가면 표를 따른다). */
        const roomType = typeOfRoom(d.rooms ?? rooms, draft.room)
        c.roomType = roomType
        if (c.feeMode === 'custom') {
          const roomDaily = roomRateOf(d.feeTable ?? DEFAULT_FEE_TABLE, roomType)
          c.roomUnit = '월'
          c.roomFee = String(roomDaily * (Number(c.daysPerMonth) || 30))
        }
        /* 급여일수가 바뀌면 1일 단가 비급여(식사재료비·간식비)의 월 합계도 다시 계산한다 */
        c.extraFee = String(extraTotalOf(c, Number(c.daysPerMonth) || 30))
      }
    })
    gate.save()
    setFlash('수급자 정보를 저장했습니다. 생활실·상급침실료와 6번 본인부담금 청구액에 바로 반영됩니다.')
  }

  const cancel = () => {
    gate.cancel()
    resetDraft()
  }

  const staffOptions = [{ value: '', label: '선택' }, ...state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))]  /* 보호자 선택 — 수급자마다 등록된 보호자 이름(가상 인명)을 그대로 보여 준다 */
  const guardianOptions = state.residents
    .map((r) => ({ value: r.guardian.name, label: r.guardian.name }))
    .filter((o, i, a) => o.value && a.findIndex((x) => x.value === o.value) === i)

  return (
    <>
      {embedded ? null : (
        <PageHead
          no="1-1"
          title="수급자 기본정보·계약"
          desc="1-1 개인 편철의 기본정보 영역입니다. 인정등급·인정기간·보호자·입소 계약서·제공문서를 여기서 고치면 편철 1-1-1~1-1-6에 바로 반영됩니다."
          actions={
            <>
              <Btn variant="soft" onClick={() => go('binder')} title="어르신 1인 서류철 — 목차·완비율·일괄 출력">
                <Icon.doc className="h-4 w-4" /> 개인 편철 열기
              </Btn>
              <Btn onClick={() => go('assess')}>
                <Icon.history className="h-4 w-4" /> 기초평가 보기
              </Btn>
            </>
          }
        />
      )}

      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-white p-1.5">
        {(
          [
            ['basic', '기초정보'],
            ['contract', '입소 계약서'],
            ['change', '급여변경 사유서'],
            ['docs', '입소시 제공문서'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('tab', tab === k && 'tab-active')}>
            {label}
            {k === 'contract' ? (
              <span className={cn('ml-1 rounded px-1 py-[1px] text-[10.5px] font-bold', state.contracts[rid]?.guardianSigned || state.signatures[`guardian:${rid}:contract`] ? 'bg-brand-100 text-brand-700' : 'bg-warn-50 text-warn-700')}>
                {state.contracts[rid]?.guardianSigned || state.signatures[`guardian:${rid}:contract`] ? '서명' : '대기'}
              </span>
            ) : null}
            {k === 'change' ? (
              <span className="ml-1 rounded bg-ink-100 px-1 py-[1px] text-[10.5px] font-bold text-ink-700">{state.changeReqs.filter((c) => c.rid === rid).length}</span>
            ) : null}
          </button>
        ))}
        <span className={cn('ml-auto flex items-center gap-1 pr-1', embedded && 'hidden')}>
          <button onClick={() => go('assess')} className="rounded-md border border-ink-200 px-2 py-[3px] text-[12px] font-semibold text-ink-700 hover:bg-ink-50">
            기초평가
          </button>
          <button onClick={() => go('counsel')} className="rounded-md border border-ink-200 px-2 py-[3px] text-[12px] font-semibold text-ink-700 hover:bg-ink-50">
            상담일지
          </button>
          <button onClick={() => go('binder')} className="rounded-md border border-brand-200 bg-brand-50 px-2 py-[3px] text-[12px] font-bold text-brand-700 hover:bg-brand-100">
            개인 편철
          </button>
          <button onClick={() => go('sign')} className="rounded-md border border-ink-200 px-2 py-[3px] text-[12px] font-semibold text-ink-700 hover:bg-ink-50">
            서명 관리
          </button>
        </span>
      </div>

      {tab === 'contract' ? (
        <ContractPanel resident={resident} />
      ) : tab === 'change' ? (
        <ChangePanel resident={resident} />
      ) : tab === 'docs' ? (
        <DocsPanel resident={resident} />
      ) : (
        <>
      <DocToolbar
        editing={editing}
        hasData
        onEdit={() => gate.begin()}
        onSave={save}
        onCancel={cancel}
        editable={access(state, 'basic', resident.staffId).canEdit}
        lockReason={`본인 담당 문서만 수정할 수 있습니다 — 담당 ${resident.staffId} (현재 ${access(state, 'basic').me?.name}).`}
        meta={
          <>
            <span>수급자 <b className="text-ink-800">{resident.name}</b></span>
            <span>입소 <b className="num text-ink-700">{resident.admitDate}</b></span>
            {dirty && editing ? <span className="font-semibold text-warn-700">저장하지 않은 변경</span> : null}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_318px]">
        <FormGate editing={editing} className="space-y-4">
          <Card>
            <CardHead
              title="기본정보"
              sub={`${resident.name} · ${ageOf(draft.birth)}세`}
              icon={<Icon.user />}
              right={
                <>
                  <Badge tone={draft.status === '입소중' ? 'brand' : draft.status === '외출중' ? 'warn' : 'gray'}>{draft.status}</Badge>
                  <Badge tone="blue">{draft.grade}</Badge>
                  <Badge tone="gray">본인부담 {copayLabel(draft.copayRate ?? 20)}</Badge>
                </>
              }
            />
            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="성명" required>
                <Inp value={draft.name} onChange={(v) => patch({ name: v })} />
              </Field>
              <Field label="생년월일" required>
                {editing ? <Inp type="date" value={draft.birth} onChange={(v) => patch({ birth: v })} /> : <span className="num text-[13px] font-semibold text-ink-800">{draft.birth}</span>}
              </Field>
              <Field label="성별">
                <Choice
                  options={[
                    { value: '남', label: '남' },
                    { value: '여', label: '여' },
                  ]}
                  value={draft.gender}
                  onChange={(v) => patch({ gender: v as '남' | '여' })}
                />
              </Field>
              <Field label="현황">
                <Choice
                  options={[
                    { value: '입소중', label: '입소중' },
                    { value: '외출중', label: '외출중' },
                    { value: '퇴소', label: '퇴소' },
                  ]}
                  value={draft.status}
                  onChange={(v) => patch({ status: v as Resident['status'] })}
                  size="sm"
                />
              </Field>

              <Field label="인정등급" required hint="등급 변경은 '인정등급 변경/갱신'에서만 반영됩니다.">
                <Pick
                  value={draft.grade}
                  ariaLabel="인정등급"
                  size="sm"
                  onPick={(v) => patch({ grade: v })}
                  options={['1등급', '2등급', '3등급', '4등급', '5등급', '인지지원등급'].map((g) => ({ value: g, label: g.replace('등급', '').replace('지원', ''), hint: g }))}
                />
              </Field>
              <Field label="인정번호" required>
                <Inp value={draft.certNo} onChange={(v) => patch({ certNo: v })} maxLength={12} />
              </Field>
              <Field label="인정기간" required className="sm:col-span-2">
                {editing ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Inp type="date" value={draft.certFrom} onChange={(v) => patch({ certFrom: v })} className="min-w-0 flex-1" />
                    <span className="text-ink-600">~</span>
                    <Inp type="date" value={draft.certTo} onChange={(v) => patch({ certTo: v })} className="min-w-0 flex-1" />
                  </div>
                ) : (
                  <span className="num text-[13px] font-semibold text-ink-800">
                    {draft.certFrom} ~ {draft.certTo}
                  </span>
                )}
              </Field>

              <Field label="본인부담률" className="sm:col-span-2" hint="급여비용 중 어르신이 부담하는 비율 — 일반 20% · 감경 12%·8% · 기초 0%. 저장하면 입소 계약서(1-1-1)·본인부담금(6번)에 같이 반영됩니다">
                {editing ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="[&>div]:grid [&>div]:grid-cols-2 [&>div]:gap-1.5">
                      <Choice
                        options={[
                          { value: '20', label: '일반 20%' },
                          { value: '12', label: '감경 12%' },
                          { value: '8', label: '감경 8%' },
                          { value: '0', label: '기초 0%' },
                        ]}
                        value={String(draft.copayRate ?? 20)}
                        onChange={(v) => patch({ copayRate: Number(v) })}
                        size="sm"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <Inp
                        value={String(draft.copayRate ?? '')}
                        onChange={(v) => patch({ copayRate: Math.min(100, Number(v.replace(/[^0-9]/g, '').slice(0, 2)) || 0) })}
                        className="w-[52px] text-center"
                      />
                      <span className="text-[13px] font-semibold text-ink-600">%</span>
                    </div>
                  </div>
                ) : (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="num rounded bg-brand-50 px-1.5 py-[1px] text-[12.5px] font-extrabold text-brand-800">{copayLabel(draft.copayRate ?? 20)}</span>
                    <span className="text-[12px] text-ink-600">입소 계약서(1-1-1)·6번 본인부담금에 같은 값으로 적용</span>
                  </span>
                )}
              </Field>

              <Field label="입소일" required>
                {editing ? <Inp type="date" value={draft.admitDate} onChange={(v) => patch({ admitDate: v })} /> : <span className="num text-[13px] font-semibold text-ink-800">{draft.admitDate}</span>}
              </Field>
              <Field label="생활실" className="sm:col-span-2" hint="7-3에 등록한 생활실을 고르면 인실 유형이 정해지고, 7-2 상급침실료가 자동으로 붙습니다">
                {editing ? (
                  <div className="space-y-1.5">
                    {rooms.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {rooms.map((rm) => {
                          const on = rm.name === draft.room
                          const daily = roomRateOf(feeTable, rm.type)
                          return (
                            <button
                              key={rm.id || rm.name}
                              type="button"
                              onClick={() => patch({ room: rm.name })}
                              title={`${rm.type} · 1일 ${won(daily)}`}
                              className={cn(
                                'rounded-xl border-2 px-2.5 py-1.5 text-left transition active:scale-[.98]',
                                on
                                  ? 'border-brand-700 bg-brand-100 text-brand-900 shadow-[inset_0_0_0_1px_rgba(2,115,52,.45)]'
                                  : 'border-slate-500 bg-white text-ink-800 hover:border-brand-600 hover:bg-brand-50/60',
                              )}
                            >
                              <span className="block text-[13px] font-bold leading-tight">{rm.name}</span>
                              <span className="mt-0.5 block text-[11px] font-semibold text-ink-600">
                                {rm.type} · {daily ? `1일 ${won(daily)}` : '추가비용 없음'}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-ink-300 px-2.5 py-2 text-[12px] text-ink-600">
                        등록된 생활실이 없습니다 — 7-3 건물 및 생활실 설정에서 먼저 방을 등록해 주세요.
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11.5px] font-semibold text-ink-600">인실 구분으로 바로 지정</span>
                      {(['다인실', '2인실', '1인실'] as const).map((type) => {
                        const rate = roomRateOf(feeTable, type)
                        const on = draftRoomType === type && !rooms.some((rm) => rm.name === draft.room)
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => patch({ room: type })}
                            title={`${roomTypeLabel(type)} · 1일 ${won(rate)}`}
                            className={cn(
                              'rounded-lg border px-2 py-[3px] text-[12px] font-semibold transition',
                              on ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-400',
                            )}
                          >
                            {roomTypeLabel(type)} · {rate ? `1일 ${won(rate)}` : '추가비용 없음'}
                          </button>
                        )
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Inp value={draft.room} onChange={(v) => patch({ room: v })} placeholder="호실 직접 입력 — 예) 201호" ariaLabel="생활실 직접 입력" className="min-w-0 flex-1" />
                      <Btn size="sm" onClick={() => go('m-9-2')} title="7-3 건물 및 생활실 설정">
                        <Icon.home className="h-3.5 w-3.5" /> 7-3 생활실
                      </Btn>
                    </div>
                  </div>
                ) : (
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="text-[13px] text-ink-900">{draft.room || '미배정'}</b>
                    {draft.room ? <Badge tone="gray">{draftRoomType}</Badge> : null}
                  </span>
                )}
              </Field>
              <div className="rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-2.5 sm:col-span-2 lg:col-span-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-bold text-ink-800">
                      상급침실료 — 7-2 수가설정 × 생활실
                      {contract?.feeMode === 'custom' ? (
                        <span className="ml-1.5 rounded bg-warn-50 px-1.5 py-[1px] text-[10.5px] font-bold text-warn-700">계약서 개별 단가</span>
                      ) : (
                        <span className="ml-1.5 rounded bg-brand-100 px-1.5 py-[1px] text-[10.5px] font-bold text-brand-700">7-2 표준 수가</span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[12px] text-ink-700">
                      {draftRoomType}
                      {draft.room ? ` · ${draft.room}` : ' · 생활실 미배정'} · 1일 {won(roomRateOf(feeTable, draftRoomType))} × {feeDays}일
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="num text-[18px] font-extrabold text-brand-700">{won(feeNow.room)}</div>
                    <div className="text-[11px] text-ink-600">월 · 식대 {won(feeNow.meal)} · 간식 {won(feeNow.snack)}</div>
                  </div>
                </div>
                <div className="mt-1 text-[11.5px] leading-relaxed text-ink-600">
                  이 금액이 6번 본인부담금 청구의 ⑤ 상급침실료로 들어갑니다. 인실 유형별 단가는 7-2에서 고칩니다.
                </div>
              </div>
              <Field label="신장 / 체중">
                {editing ? (
                  <div className="flex items-center gap-2">
                    <Inp value={String(draft.height)} onChange={(v) => patch({ height: Number(v) || 0 })} />
                    <span className="text-[13px] text-ink-600">cm</span>
                    <Inp value={String(draft.weight)} onChange={(v) => patch({ weight: Number(v) || 0 })} />
                    <span className="text-[13px] text-ink-600">kg</span>
                  </div>
                ) : (
                  <span className="num text-[13px] font-semibold text-ink-800">
                    {draft.height} cm / {draft.weight} kg
                  </span>
                )}
              </Field>
              <Field label="목욕 요일">
                <Choice
                  options={['월', '화', '수', '목', '금', '토', '일'].map((d) => ({ value: d, label: d }))}
                  value={draft.bathDay}
                  onChange={(v) => patch({ bathDay: v })}
                  size="sm"
                />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHead title="건강 · 돌봄 특이사항" sub="AI 다듬기로 개조식 메모를 기록체로" icon={<Icon.alert />} />
            <div className="grid gap-3 p-5">
              <Field
                label="주요질환"
                required
                right={editing ? <AIBtn label="AI 다듬기" onClick={() => setAi('disease')} /> : null}
                hint="진단명·수술력·욕창 단계 등 급여에 영향을 주는 내용을 적습니다."
              >
                <Area value={draft.disease} onChange={(v) => patch({ disease: v })} rows={3} />
              </Field>
              <Field label="돌봄 특이사항(비고)" right={editing ? <AIBtn label="AI 다듬기" onClick={() => setAi('note')} /> : null}>
                <Area value={draft.note} onChange={(v) => patch({ note: v })} rows={3} />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="자세 상태">
                  <Choice
                    options={[
                      { value: '와상', label: '와상' },
                      { value: '준와상', label: '준와상' },
                      { value: '활동', label: '활동' },
                    ]}
                    value={draft.posture}
                    onChange={(v) => patch({ posture: v as Resident['posture'] })}
                    size="sm"
                  />
                </Field>
                <Field label="관 관리">
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => patch({ foley: !draft.foley })}
                      className={`rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold transition ${
                        draft.foley ? 'border-accent-400 bg-accent-50 text-accent-700' : 'border-ink-200 bg-white text-ink-600'
                      }`}
                    >
                      유치도뇨 {draft.foley ? 'ON' : 'OFF'}
                    </button>
                    <button
                      onClick={() => patch({ ltube: !draft.ltube })}
                      className={`rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold transition ${
                        draft.ltube ? 'border-violet-400 bg-violet-50 text-violet-700' : 'border-ink-200 bg-white text-ink-600'
                      }`}
                    >
                      L-tube {draft.ltube ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </Field>
                <Field label="치아 상태">
                  <Inp value={draft.teeth} onChange={(v) => patch({ teeth: v })} />
                </Field>
                <Field label="식사형태">
                  <Pick
                    value={draft.mealForm}
                    ariaLabel="식사형태"
                    onPick={(v) => patch({ mealForm: v })}
                    options={['일반식', '다진식', '미음식', '경관유동식', '연하곤란식'].map((v) => ({ value: v, label: v }))}
                  />
                </Field>
                <Field label="기능별 식이">
                  <Pick
                    value={draft.dietKind}
                    ariaLabel="기능별 식이"
                    onPick={(v) => patch({ dietKind: v })}
                    options={['일반식', '당뇨식', '저염식', '경관식', '고칼슘식', '저단백식'].map((v) => ({ value: v, label: v }))}
                  />
                </Field>
                <Field label="배설 상태">
                  <Inp value={draft.bowel} onChange={(v) => patch({ bowel: v })} />
                </Field>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="보호자 · 담당 직원" icon={<Icon.user />} />
            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="보호자">
                <Pick
                  value={draft.guardian.name}
                  ariaLabel="보호자"
                  onPick={(v) => patch({ guardian: { ...draft.guardian, name: v } })}
                  options={guardianOptions.filter((o) => o.value !== '')}
                />
              </Field>
              <Field label="관계">
                <Inp value={draft.guardian.relation} onChange={(v) => patch({ guardian: { ...draft.guardian, relation: v } })} />
              </Field>
              <Field label="연락처">
                <Inp value={draft.guardian.phone} onChange={(v) => patch({ guardian: { ...draft.guardian, phone: v } })} />
              </Field>
              <Field label="담당 직원">
                <Sel value={draft.staffId} onChange={(v) => patch({ staffId: v })} options={staffOptions} />
              </Field>
            </div>
          </Card>
        </FormGate>

        <div className="space-y-4">
          <Card>
            <CardHead title="한눈에 보기" icon={<Icon.alert />} />
            <div className="space-y-2.5 p-4">
              <div className="grid grid-cols-2 gap-2">
                <Stat label="낙상 위험도" value={scores.fall} unit="점" tone={scores.fall >= 5 ? 'danger' : 'brand'} />
                <Stat label="욕창 위험도" value={scores.pressure} unit="점" tone={scores.pressure <= 18 ? 'warn' : 'brand'} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {scores.fall >= 5 ? <Badge tone="danger">낙상 고위험</Badge> : <Badge tone="brand">낙상 양호</Badge>}
                {scores.pressure <= 18 ? <Badge tone="warn">체위변경 대상</Badge> : null}
                {draft.foley ? <Badge tone="blue">유치도뇨</Badge> : null}
                {draft.ltube ? <Badge tone="violet">비위관</Badge> : null}
                {draft.status === '외출중' ? <Badge tone="warn">외출 중</Badge> : null}
              </div>
              <div className="rounded-xl bg-ink-50 p-3 text-[13px] leading-relaxed text-ink-800">
                <div className="mb-1 flex items-center justify-between text-[12.5px] font-semibold text-ink-600">
                  <span>인정기간</span>
                  <span>{draft.certFrom} ~ {draft.certTo}</span>
                </div>
                <div className="flex items-center justify-between text-[12.5px] font-semibold text-ink-600">
                  <span>입소일</span>
                  <span>{fmtKo(draft.admitDate)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between border-t border-ink-200 pt-1 text-[12.5px] font-semibold text-ink-600">
                  <span>생활실</span>
                  <span>{draft.room ? `${draft.room} (${draftRoomType})` : '미배정'}</span>
                </div>
                <div className="flex items-center justify-between text-[12.5px] font-semibold text-ink-600">
                  <span>상급침실료</span>
                  <span className="num text-ink-800">{won(feeNow.room)} /월</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[12.5px] font-semibold text-ink-600">
                  <span>오늘</span>
                  <span>{fmtKo(today)}</span>
                </div>
              </div>
              <div className="grid gap-1.5">
                <Btn size="sm" onClick={() => go('care')}>
                  <Icon.chevron className="h-3.5 w-3.5" /> 2-1 요양급여제공 기록 작성
                </Btn>
                <Btn size="sm" onClick={() => go('nurse')}>
                  <Icon.chevron className="h-3.5 w-3.5" /> 3-1 간호급여 제공기록 작성
                </Btn>
                <Btn size="sm" onClick={() => go('plan')}>
                  <Icon.chevron className="h-3.5 w-3.5" /> 1-1-5 급여제공계획
                </Btn>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead
              title="제공문서 — 있다 / 없다"
              sub="1-1-3 각종 서약서·동의서·기본정보 「서류 보유 현황」과 같은 값"
              icon={<Icon.doc />}
              right={
                <Btn
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setTabHint('pledges')
                    go('binder')
                  }}
                  title="1-1 개인 편철의 각종 서약서·동의서에서 [있다]/[없다]로 고칩니다"
                >
                  <Icon.pen className="h-3.5 w-3.5" /> 1-1-3에서 고르기
                </Btn>
              }
            />
            <div className="grid gap-1.5 p-4 sm:grid-cols-2">
              {draft.docs.map((doc) => (
                <div key={doc.key} className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 px-2.5 py-1.5">
                  <span className="min-w-0 truncate text-[13px] font-medium text-ink-700">{doc.label}</span>
                  <PresenceChip value={doc.state === '제공' ? '있다' : '없다'} />
                </div>
              ))}
              <div className="text-[12px] leading-relaxed text-ink-600 sm:col-span-2">
                여기서는 보기만 합니다. 1-1-3(각종 서약서·동의서)이나 1-1 기본정보의 「서류 보유 현황」에서 [있다]/[없다]를 누르면 바로 저장되고,
                10-10·10-11 평가 지표(제공문서 동의)에도 그대로 반영됩니다.
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="전자서명" sub="입소 계약서 보호자 서명" icon={<Icon.check />} />
            <div className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 px-2.5 py-2">
                <div>
                  <div className="text-[13px] font-bold text-ink-700">보호자 서명</div>
                  <div className="text-[11.5px] text-ink-600">
                    {state.signatures[`guardian:${rid}:contract`]
                      ? `${state.signatures[`guardian:${rid}:contract`].signerName}(${state.signatures[`guardian:${rid}:contract`].relation}) · ${state.signatures[`guardian:${rid}:contract`].signedAt.slice(0, 10)}`
                      : '아직 받지 않음'}
                  </div>
                </div>
                <SigImage dataUrl={state.signatures[`guardian:${rid}:contract`]?.dataUrl} height={34} label="보호자 서명" />
              </div>
              <GuardianSignButton
                rid={rid}
                docType="contract"
                docTitle="입소 계약서 동의"
                snapshot={docSnapshot(state, rid, 'contract')}
                className="w-full"
              />
              <div className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 px-2.5 py-2">
                <div>
                  <div className="text-[13px] font-bold text-ink-700">담당 직원 서명</div>
                  <div className="text-[11.5px] text-ink-600">{state.staff.find((s) => s.id === draft.staffId)?.name ?? '—'}</div>
                </div>
                <SigImage dataUrl={state.signatures[`staff:${draft.staffId}`]?.dataUrl} height={34} label="직원 서명" />
              </div>
              <Btn size="sm" className="w-full" onClick={() => go('sign')}>
                <Icon.chevron className="h-3.5 w-3.5" /> 전자서명·증빙 관리
              </Btn>
            </div>
          </Card>

          <Card>
            <CardHead title="프로그램 권한 참고" sub="직원 5-1 연동" icon={<Icon.user />} />
            <div className="p-4 text-[12.5px] leading-relaxed text-ink-700">
              담당 직원{' '}
              <b className="text-ink-800">
                {state.staff.find((s) => s.id === draft.staffId)?.name} ({rolesTextOf(state.staff.find((s) => s.id === draft.staffId))})
              </b>
              가 이 수급자의 요양급여·간호 기록 작성자 후보로 표시됩니다. 직책별 권한은 5-1에서 바꿀 수 있습니다.
              <div className="mt-2 flex flex-wrap gap-1">
                {STAFF_ROLES.slice(0, 5).map((r) => (
                  <Badge key={r}>{r}</Badge>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>

        </>
      )}

      <AIDialog
        open={ai !== null}
        title={ai === 'disease' ? '주요질환 다듬기' : '돌봄 특이사항 다듬기'}
        before={ai === 'disease' ? draft.disease : draft.note}
        after={polish(ai === 'disease' ? draft.disease : draft.note, 'record')}
        onApply={(v) => {
          if (ai === 'disease') patch({ disease: v })
          else patch({ note: v })
          setAi(null)
        }}
        onClose={() => setAi(null)}
      />
    </>
  )
}
