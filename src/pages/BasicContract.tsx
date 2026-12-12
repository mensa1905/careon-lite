import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../lib/store'
import { AIBtn, Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Sel } from '../components/ui'
import { DocToolbar, FormRow, FormTable, Ro, useDocMode } from '../components/DocMode'
import { GuardianSignButton, SigImage } from '../components/Signature'
import { SignProof, stampKo } from '../components/SignProof'
import { SealImg, SealSlot } from '../components/Seal'
import { PrintPage } from '../components/PrintDocs'
import { AIDialog } from '../components/AIDialog'
import { DocPreviewModal, type PreviewDoc } from '../components/DocPreview'
import { COST_CONFIRM, KEY_NOTICES, PRIVACY_CONSENT, STANDARD_TERMS, TERMS_ADDENDUM, TERMS_PREFIX, TERMS_TITLE } from '../data/contractTerms'
import { PresenceButtons, PresenceCard } from '../components/DocPresence'
import { presenceOf, setPresence, type Presence } from '../lib/docPresence'
import {  access, rolesTextOf } from '../lib/permissions'
import { polish } from '../lib/ai'
import { docSnapshot } from '../lib/signDoc'
import { COPAY_PRESETS, copayLabel, extraMonthlyOf, FEE_UNITS, MEAL_DAY_DEFAULT, ROOM_PRESETS, roomTypeOf, SNACK_DAY_DEFAULT, won, feeBreakdown, feeOfGrade, GRADE_FEES } from '../data/fees'
import { contractDaily, contractExtras, ensureFeeTable, feeModeOf, tableToContractPatch } from '../data/rateTable'
import { addDays, todayISO } from '../lib/date'
import type { CareContract, ChangeRequest, Resident } from '../lib/types'
import { cn } from '../lib/cn'

/* ────────────────────────────────────────────────────────────
 * 1-1 수급자 정보관리 — 입소 계약서 / 급여변경 사유서 / 제공문서 탭
 *  · 케어포 1-1 의 「입소 계약서 · 계약서 이력 · 입소시 제공문서」 구성을 따른다.
 *  · 모든 값은 조회 모드에서 읽기 전용, [작성]/[수정] → [저장]/[취소].
 * ──────────────────────────────────────────────────────────── */

const SERVICE_TYPES = ['시설급여(노인요양시설)', '시설급여(노인요양공동생활가정)', '단기보호']
const PAY_METHODS = ['자동이체', '카드', '현금', '계좌이체']

export const blankContract = (r: Resident): CareContract => {
  const fee = feeOfGrade(r.grade)
  const roomType = roomTypeOf(r.room)
  const roomFee = ROOM_PRESETS.find((p) => p.value === roomType)?.monthly ?? 0
  const days = Number(fee.days) || 30
  const extraFee = roomFee + MEAL_DAY_DEFAULT * days + SNACK_DAY_DEFAULT * days
  return {
    rid: r.id,
    no: `${todayISO().slice(0, 4)}-${r.id.slice(1).padStart(3, '0')}`,
    date: todayISO(),
    from: r.admitDate,
    to: addDays(r.admitDate, 365 * 2 - 1),
    serviceType: SERVICE_TYPES[0],
    grade: r.grade,
    dailyFee: String(fee.daily),
    daysPerMonth: String(fee.days),
    copayRate: String(r.copayRate ?? 20),
    extraFee: String(extraFee),
    roomType,
    roomFee: String(roomFee),
    roomUnit: '월',
    mealFee: String(MEAL_DAY_DEFAULT),
    mealUnit: '일',
    snackFee: String(SNACK_DAY_DEFAULT),
    snackUnit: '일',
    beautyFee: '0',
    otherExtraFee: '0',
    extraNote: '',
    payDay: '매월 5일',
    payMethod: '자동이체',
    scheduleDays: '주 7일(연중)',
    scheduleTimes: '09:00 ~ 18:00 (야간 당직 상시)',
    scheduleNote: `목욕 ${r.bathDay}요일 · 프로그램 주 5회`,
    special: '',
    repName: '직2',
    staffId: r.staffId,
    residentSigned: false,
    guardianSigned: false,
    note: '',
  }
}

/* ══════════════════════════ 입소 계약서 ══════════════════════════ */

export function ContractPanel({ resident }: { resident: Resident }) {
  const { state, update, setFlash, printDoc, go } = useStore()
  const nameOfStaff = (id?: string) => state.staff.find((x) => x.id === id)?.name ?? (id ?? '')
  const rid = resident.id
  const source = state.contracts[rid] ?? blankContract(resident)
  const hasData = !!state.contracts[rid]
  const doc = useDocMode<CareContract>(source, (v) => update((d) => { d.contracts[rid] = v }), rid)
  const feeTable = ensureFeeTable(state.feeTable)
  const days = Number(doc.doc.daysPerMonth) || feeTable.daysPerMonth
  /** 이 계약서가 개별 단가(custom)를 쓰는가 — 아니면 7-2 표준 수가를 그대로 보여 준다 */
  const tableCustom = feeModeOf(doc.doc) === 'custom'
  /* 비급여 — 7-2 표준 수가(기본) 또는 계약서 개별 단가(custom) */
  const extras = useMemo(
    () => contractExtras(doc.doc, feeTable, { roomName: resident.room, days }),
    [doc.doc, feeTable, resident.room, days],
  )
  const fee = useMemo(
    () => feeBreakdown({ daily: contractDaily(doc.doc, feeTable), days: doc.doc.daysPerMonth, copayRate: doc.doc.copayRate, extra: extras.total }),
    [doc.doc, feeTable, extras.total],
  )
  /* 비급여 칸을 고치면 그 어르신만의 개별 단가(custom)로 바뀐다 — 나머지는 7-2 표준 수가를 따른다 */
  const patchCost = (p: Partial<CareContract>) => {
    const merged = { ...doc.draft, ...p, feeMode: 'custom' as const }
    const total = extraMonthlyOf(merged, Number(merged.daysPerMonth) || feeTable.daysPerMonth).total
    doc.patch({ ...p, feeMode: 'custom', extraFee: String(total) })
  }
  /* 7-2 표준 수가로 되돌리기 — 개별 단가를 지우고 표를 따른다 */
  const useTable = () => {
    doc.patch({ feeMode: 'table' })
    setFlash('이 어르신 계약서를 7-2 요양급여 수가설정(표준 수가)으로 되돌렸습니다. [저장]을 누르면 6번 청구에도 반영됩니다.')
  }
  const [ai, setAi] = useState<null | 'special'>(null)
  const [preview, setPreview] = useState(false)
  const [openCh, setOpenCh] = useState<number | null>(0)
  const canEdit = access(state, 'basic', resident.staffId).canEdit
  const guardianSig = state.signatures[`guardian:${rid}:contract`]

  const print = () =>
    printDoc(
      <>
        <ContractDoc resident={resident} c={doc.doc} guardianSig={guardianSig?.dataUrl} guardianAt={guardianSig?.signedAt} />
        <TermsDoc />
        <PrivacyDoc resident={resident} />
        <CostDoc resident={resident} c={doc.doc} />
      </>,
    )

  const printTerms = () => printDoc(<TermsDoc />)

  const previewDocs: PreviewDoc[] = [
    { name: '이용계약서', hint: '계약 조건·당사자 날인 (1쪽)', node: <ContractDoc resident={resident} c={doc.doc} guardianSig={guardianSig?.dataUrl} guardianAt={guardianSig?.signedAt} /> },
    { name: '계약서 약관 전문', hint: `제1조~제22조 · 부칙 (${STANDARD_TERMS.length}장)`, node: <TermsDoc /> },
    { name: '개인정보 동의서', hint: '별지 제1호 — 수집·이용 및 제3자 제공', node: <PrivacyDoc resident={resident} /> },
    { name: '비용 부담 확인서', hint: '별지 제2호 — 본인부담·비급여 안내', node: <CostDoc resident={resident} c={doc.doc} /> },
  ]

  return (
    <>
      <DocToolbar
        editing={doc.editing}
        hasData={hasData}
        onEdit={doc.begin}
        onSave={() => {
          doc.commit()
          update((d) => {
            const r = d.residents.find((x) => x.id === rid)
            if (r) {
              /* 계약서의 본인부담률·등급을 수급자 정보(1-1)에도 같이 맞춘다 — 6번 본인부담금이 같은 값으로 계산된다 */
              r.copayRate = Number(doc.draft.copayRate) || 0
              r.grade = doc.draft.grade
              const entry = r.docs.find((x) => x.key === 'std')
              if (entry) entry.state = '제공'
              else r.docs.push({ key: 'std', label: '입소 계약서', state: '제공' })
            }
          })
          setFlash('입소 계약서를 저장했습니다. 본인부담률·비급여가 6번 본인부담금 관리의 청구액에 바로 반영됩니다.')
        }}
        onCancel={doc.cancel}
        onPrint={print}
        editable={canEdit}
        lockReason={`본인 담당 문서만 수정할 수 있습니다 — 담당 ${state.staff.find((x) => x.id === resident.staffId)?.name ?? ''}.`}
        extra={
          <>
            <Btn size="sm" onClick={() => setPreview(true)} title="계약서·약관·별지를 A4 화면으로 먼저 확인합니다.">
              <Icon.doc className="h-3.5 w-3.5" /> 미리보기
            </Btn>
            <GuardianSignButton
              rid={rid}
              docType="contract"
              docTitle="입소 계약서 동의"
              snapshot={docSnapshot(state, rid, 'contract')}
            />
          </>
        }
        meta={
          <>
            <span>계약번호 <b className="num text-ink-800">{source.no}</b></span>
            <span>계약일 <b className="num text-ink-700">{source.date}</b></span>
            {doc.editing && doc.dirty ? <span className="font-semibold text-warn-700">저장하지 않은 변경</span> : null}
          </>
        }
      />

      <div className="mb-3">
        <PresenceCard
          no="1-1-1"
          title="입소 계약서 서류 보유"
          sub="원본·사본을 보관 중이면 [있다] — 계약 조건 입력·서명은 선택 사항입니다"
          value={presenceOf(state, resident, 'contract')}
          onChange={(v) => {
            update((d) => {
              setPresence(d, resident.id, 'contract', v)
            })
            setFlash(`입소 계약서 서류를 「${v}」로 저장했습니다.`)
          }}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="space-y-4">
          <Card>
            <CardHead
              title="계약 정보"
              sub="장기요양급여 이용계약서"
              icon={<Icon.doc />}
              right={
                <>
                  <Badge tone={source.residentSigned && source.guardianSigned ? 'brand' : 'warn'}>
                    {source.residentSigned && source.guardianSigned ? '서명 완료' : '서명 대기'}
                  </Badge>
                  <Badge tone="blue">{source.grade}</Badge>
                </>
              }
            />
            <FormTable className="rounded-none border-0 border-t border-ink-200">
              <tbody>
                <FormRow label="계약번호 / 계약일">
                  {doc.editing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Inp value={doc.draft.no} onChange={(v) => doc.patch({ no: v })} className="w-[130px]" />
                      <Inp type="date" value={doc.draft.date} onChange={(v) => doc.patch({ date: v })} className="w-[150px]" />
                    </div>
                  ) : (
                    <span className="flex flex-wrap items-center gap-2">
                      <b className="num text-[13px] text-ink-900">{doc.doc.no}</b>
                      <span className="text-ink-500">|</span>
                      <b className="num text-[13px] text-ink-900">{doc.doc.date}</b>
                    </span>
                  )}
                </FormRow>
                <FormRow label="계약기간">
                  {doc.editing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Inp type="date" value={doc.draft.from} onChange={(v) => doc.patch({ from: v })} className="w-[150px]" />
                      <span className="text-ink-600">~</span>
                      <Inp type="date" value={doc.draft.to} onChange={(v) => doc.patch({ to: v })} className="w-[150px]" />
                      <span className="text-[12.5px] text-ink-600">인정기간 내에서 자동 갱신</span>
                    </div>
                  ) : (
                    <span className="num text-[13px] font-semibold text-ink-900">
                      {doc.doc.from} ~ {doc.doc.to}
                    </span>
                  )}
                </FormRow>
                <FormRow label="급여종류 / 등급">
                  {doc.editing ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Pick
                        value={doc.draft.serviceType}
                        ariaLabel="급여종류"
                        size="sm"
                        onPick={(v) => doc.patch({ serviceType: v })}
                        options={SERVICE_TYPES.map((v) => ({ value: v, label: v.replace('시설급여', '') }))}
                      />
                      <Pick
                        value={doc.draft.grade}
                        ariaLabel="등급"
                        size="sm"
                        onPick={(v) => {
                          const daily = Number(feeTable.grades[v]) || feeOfGrade(v).daily
                          patchCost({ grade: v, dailyFee: String(daily), daysPerMonth: String(feeTable.daysPerMonth) })
                        }}
                        options={GRADE_FEES.map((g) => ({ value: g.grade, label: g.grade, hint: `일당 ${won(Number(feeTable.grades[g.grade]) || g.daily)}` }))}
                      />
                    </div>
                  ) : (
                    <span className="text-[13px] font-semibold text-ink-900">
                      {doc.doc.serviceType} · {doc.doc.grade}
                    </span>
                  )}
                </FormRow>
                <FormRow label="일일 수가 / 월 급여일수">
                  {doc.editing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Inp value={doc.draft.dailyFee} onChange={(v) => doc.patch({ dailyFee: v.replace(/[^\d]/g, '') })} className="w-[120px]" />
                      <span className="text-[12.5px] text-ink-600">원/일</span>
                      <span className="text-ink-500">×</span>
                      <Inp value={doc.draft.daysPerMonth} onChange={(v) => patchCost({ daysPerMonth: v.replace(/[^\d]/g, '') })} className="w-[64px]" />
                      <span className="text-[12.5px] text-ink-600">일/월</span>
                    </div>
                  ) : (
                    <span className="num text-[13px] font-semibold text-ink-900">
                      {won(Number(doc.doc.dailyFee))} × {doc.doc.daysPerMonth}일 = <b>{won(fee.total)}</b>
                    </span>
                  )}
                </FormRow>
                <FormRow label="본인부담률">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="num text-[13px] text-ink-900">{copayLabel(doc.doc.copayRate)}</b>
                    <span className="text-[12.5px] text-ink-600">월 본인부담 {won(fee.copay)}</span>
                    {doc.editing ? <span className="rounded bg-brand-50 px-1.5 py-[1px] text-[11.5px] font-semibold text-brand-700">아래 「비용 산정」에서 고칩니다</span> : null}
                  </span>
                </FormRow>
                <FormRow label="비급여(월)">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="num text-[13px] text-ink-900">{won(extras.total)}</b>
                    <span className="text-[12.5px] text-ink-600">
                      ④ 식사재료비 {won(extras.meal)} · ⑤ 상급침실료 {won(extras.room)} · ⑥ 이·미용비 {won(extras.beauty)} · ⑦ 간식·기타 {won(extras.snack + extras.other)}
                    </span>
                  </span>
                </FormRow>
                <FormRow label="납부일 / 방법">
                  {doc.editing ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Inp value={doc.draft.payDay} onChange={(v) => doc.patch({ payDay: v })} />
                      <Pick value={doc.draft.payMethod} ariaLabel="납부 방법" size="sm" onPick={(v) => doc.patch({ payMethod: v })} options={PAY_METHODS.map((v) => ({ value: v, label: v }))} />
                    </div>
                  ) : (
                    <span className="text-[13px] font-semibold text-ink-900">
                      {doc.doc.payDay} · {doc.doc.payMethod}
                    </span>
                  )}
                </FormRow>
                <FormRow label="급여제공일정">
                  {doc.editing ? (
                    <div className="grid gap-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Inp value={doc.draft.scheduleDays} onChange={(v) => doc.patch({ scheduleDays: v })} placeholder="주 7일(연중)" />
                        <Inp value={doc.draft.scheduleTimes} onChange={(v) => doc.patch({ scheduleTimes: v })} placeholder="09:00 ~ 18:00" />
                      </div>
                      <Inp value={doc.draft.scheduleNote} onChange={(v) => doc.patch({ scheduleNote: v })} placeholder="목욕 화요일 · 프로그램 주 5회" />
                    </div>
                  ) : (
                    <div className="space-y-0.5 text-[13px] font-semibold leading-relaxed text-ink-900">
                      <div>{doc.doc.scheduleDays} · {doc.doc.scheduleTimes}</div>
                      {doc.doc.scheduleNote ? <div className="text-[13px] font-normal text-ink-700">{doc.doc.scheduleNote}</div> : null}
                    </div>
                  )}
                </FormRow>
                <FormRow label="특약사항">
                  {doc.editing ? (
                    <div>
                      <div className="mb-1.5 flex justify-end">
                        <AIBtn label="AI 다듬기" onClick={() => setAi('special')} />
                      </div>
                      <Area value={doc.draft.special} onChange={(v) => doc.patch({ special: v })} rows={3} placeholder="상급침실료·면회·외출 조건 등 기관과 수급자가 합의한 사항" />
                    </div>
                  ) : (
                    <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-ink-800">{doc.doc.special || '—'}</p>
                  )}
                </FormRow>
                <FormRow label="담당자 / 대표자">
                  {doc.editing ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Sel
                        value={doc.draft.staffId}
                        onChange={(v) => doc.patch({ staffId: v })}
                        options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                      />
                      <Sel
                        value={doc.draft.repName}
                        onChange={(v) => doc.patch({ repName: v })}
                        options={state.staff.map((s) => ({ value: s.id, label: `${s.name} (${rolesTextOf(s)})` }))}
                      />
                    </div>
                  ) : (
                    <span className="text-[13px] font-semibold text-ink-900">
                      담당 {state.staff.find((x) => x.id === doc.doc.staffId)?.name ?? doc.doc.staffId} · 기관장 {state.staff.find((x) => x.id === doc.doc.repName)?.name ?? doc.doc.repName}
                    </span>
                  )}
                </FormRow>
              </tbody>
            </FormTable>
          </Card>

          <Card>
            <CardHead
              title="비용 산정 — 본인부담률·비급여"
              sub="장기요양급여비용 명세서(별지 제24호서식) 항목 순서 — 급여 ①·②·③ · 비급여 ④~⑧"
              icon={<Icon.grid />}
              right={<Badge tone="brand">⑩ 월 {won(fee.copay + extras.total)}</Badge>}
            />
            {/* 수가 기준 — 7-2 표준 수가를 따르거나, 이 어르신만 개별 단가를 쓴다 */}
            <div className="flex flex-wrap items-center gap-2 border-t border-ink-200 bg-ink-50/70 px-3.5 py-2.5">
              <span className="text-[12.5px] font-bold text-ink-800">수가 기준</span>
              <Pick
                value={feeModeOf(doc.doc)}
                ariaLabel="수가 기준"
                size="xs"
                onPick={(v) => {
                  if (!doc.editing || v === feeModeOf(doc.doc)) return
                  if (v === 'table') {
                    doc.patch({ feeMode: 'table' })
                    setFlash('7-2 요양급여 수가설정(표준 수가)을 따릅니다. [저장]을 누르세요.')
                  } else {
                    doc.patch({
                      feeMode: 'custom',
                      ...tableToContractPatch(feeTable, { grade: doc.draft.grade, roomName: resident.room, days: Number(doc.draft.daysPerMonth) || days }),
                    })
                    setFlash('이 어르신만의 개별 단가로 바뀈습니다 — 지금 값은 7-2 표준 수가에서 복사했습니다. 고른 뒤 [저장]을 누르세요.')
                  }
                }}
                options={[
                  { value: 'table', label: '7-2 표준 수가' },
                  { value: 'custom', label: '개별 단가' },
                ]}
              />
              <span className="min-w-0 flex-1 text-[11.5px] leading-relaxed text-ink-600">
                {feeModeOf(doc.doc) === 'table'
                  ? `${resident.room || '생활실 미배정'} ${roomTypeOf(resident.room)} · 7-2에서 고친 수가가 이 계약서·6번 청구에 그대로 적용됩니다.`
                  : '이 어르신만의 단가를 씁니다 — 7-2 수가를 고쳐도 이 계약서 금액은 바뀌지 않습니다.'}
              </span>
              {doc.editing ? (
                <Btn size="xs" onClick={() => go('m-9-3')} title="7-2 요양급여 수가설정 열기">
                  <Icon.pen className="h-3 w-3" /> 7-2 수가설정
                </Btn>
              ) : null}
            </div>
            <div className="divide-y divide-ink-100 border-t border-ink-200">
              <div className="min-w-0 divide-y divide-ink-100">
                <CostRow no="①" title="본인부담률" hint="급여비용 중 어르신이 부담하는 비율 · 감경은 공단 결정 통지서 기준">
                  {doc.editing ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {COPAY_PRESETS.map((p) => (
                        <Chip key={p.value} on={doc.draft.copayRate === p.value} onClick={() => doc.patch({ copayRate: p.value })}>
                          {p.caption} {p.label}
                        </Chip>
                      ))}
                      <span className="ml-1 flex items-center gap-1">
                        <Inp
                          value={doc.draft.copayRate}
                          ariaLabel="본인부담률 직접입력"
                          onChange={(v) => {
                            const digits = v.replace(/[^\d]/g, '').slice(0, 2)
                            doc.patch({ copayRate: digits === '' ? '' : String(Math.min(100, Number(digits))) })
                          }}
                          className="w-[54px] text-center"
                        />
                        <span className="text-[12.5px] font-semibold text-ink-600">% 직접입력</span>
                      </span>
                    </div>
                  ) : (
                    <span className="flex flex-wrap items-center gap-2">
                      <b className="text-[13px] text-ink-900">{copayLabel(doc.doc.copayRate)}</b>
                      <span className="text-[12.5px] text-ink-600">월 본인부담 {won(fee.copay)}</span>
                    </span>
                  )}
                </CostRow>

                <CostRow no="④" title="식사재료비(식대)" hint="7-2 식대(조·중·석 1일 단가) × 월 급여일수">
                  {doc.editing && tableCustom ? (
                    <MoneyRow value={doc.draft.mealFee ?? ''} onChange={(v) => patchCost({ mealFee: v })} unit={doc.draft.mealUnit ?? '일'} onUnit={(u) => patchCost({ mealUnit: u })} ariaLabel="식사재료비" />
                  ) : (
                    <CostAmount amount={extras.meal} hint={extras.lines[0].hint} />
                  )}
                </CostRow>

                <CostRow no="⑤" title="상급침실 이용에 따른 추가비용" hint="생활실(1-1)의 인실 유형 × 7-2 1일 차액 × 월 급여일수">
                  {doc.editing && tableCustom ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ROOM_PRESETS.map((p) => (
                          <Chip
                            key={p.value}
                            on={doc.draft.roomType === p.value}
                            onClick={() => patchCost({ roomType: p.value, roomFee: String(p.monthly), roomUnit: '월' })}
                          >
                            {p.label} {p.monthly ? won(p.monthly) : '0원'}
                          </Chip>
                        ))}
                        <Chip on={doc.draft.roomType === '직접입력'} onClick={() => patchCost({ roomType: '직접입력' })}>
                          직접입력
                        </Chip>
                      </div>
                      <MoneyRow value={doc.draft.roomFee ?? ''} onChange={(v) => patchCost({ roomFee: v })} unit={doc.draft.roomUnit ?? '월'} onUnit={(u) => patchCost({ roomUnit: u })} ariaLabel="상급침실료" />
                    </div>
                  ) : (
                    <CostAmount amount={extras.room} hint={extras.lines[1].hint} />
                  )}
                </CostRow>

                <CostRow no="⑥" title="이·미용비" hint="7-2 기타 비용 — 이발·파마 등 실제 소요비용(월)">
                  {doc.editing && tableCustom ? (
                    <div className="flex items-center gap-1.5">
                      <Inp value={doc.draft.beautyFee ?? ''} onChange={(v) => patchCost({ beautyFee: v.replace(/[^\d]/g, '') })} className="w-[112px] text-right" ariaLabel="이·미용비" />
                      <span className="text-[12.5px] text-ink-600">원 / 월</span>
                    </div>
                  ) : (
                    <CostAmount amount={extras.beauty} hint="월정액" />
                  )}
                </CostRow>

                <CostRow no="⑦" title="간식비" hint="7-2 간식 1일 단가 × 월 급여일수">
                  {doc.editing && tableCustom ? (
                    <MoneyRow value={doc.draft.snackFee ?? ''} onChange={(v) => patchCost({ snackFee: v })} unit={doc.draft.snackUnit ?? '일'} onUnit={(u) => patchCost({ snackUnit: u })} ariaLabel="간식비" />
                  ) : (
                    <CostAmount amount={extras.snack} hint={extras.lines[3].hint} />
                  )}
                </CostRow>

                <CostRow no="⑦" title="기타 비급여" hint="7-2 기타 비용 — 위생용품·기저귀 등(월)">
                  {doc.editing && tableCustom ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Inp value={doc.draft.otherExtraFee ?? ''} onChange={(v) => patchCost({ otherExtraFee: v.replace(/[^\d]/g, '') })} className="w-[112px] text-right" ariaLabel="기타 비급여" />
                      <span className="text-[12.5px] text-ink-600">원 / 월</span>
                      <Inp value={doc.draft.extraNote ?? ''} onChange={(v) => patchCost({ extraNote: v })} className="w-[176px]" placeholder="항목명 — 예) 기저귀·위생소모품" ariaLabel="기타 비급여 항목명" />
                    </div>
                  ) : (
                    <CostAmount amount={extras.other} hint={doc.doc.extraNote?.trim() || '항목 없음'} />
                  )}
                </CostRow>
              </div>

              {/* 실시간 합계 — 입력하는 즉시 ③·⑧·⑩ 이 바뀐다 */}
              <div className="bg-ink-50/60 px-3.5 py-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-xl border border-ink-200 bg-white px-3 py-2">
                    <div className="text-[12px] font-semibold text-ink-700">③ 급여 계</div>
                    <div className="num text-[16px] font-extrabold text-ink-900">{won(fee.total)}</div>
                    <div className="text-[11px] text-ink-600">{won(Number(doc.doc.dailyFee) || 0)} × {doc.doc.daysPerMonth}일</div>
                  </div>
                  <div className="rounded-xl border border-ink-200 bg-white px-3 py-2">
                    <div className="text-[12px] font-semibold text-ink-700">⑧ 비급여 계</div>
                    <div className="num text-[16px] font-extrabold text-ink-900">{won(extras.total)}</div>
                    <div className="text-[11px] text-ink-600">④+⑤+⑥+⑦ 합계</div>
                  </div>
                  <div className="rounded-xl bg-brand-50 px-3 py-2">
                    <div className="text-[12px] font-semibold text-brand-800">⑩ 본인부담총액 (①+⑧)</div>
                    <div className="num text-[18px] font-extrabold text-brand-700">{won(fee.copay + extras.total)}</div>
                    <div className="num text-[11px] text-brand-800/70">① {won(fee.copay)} + ⑧ {won(extras.total)}</div>
                  </div>
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-ink-600">
                  1일 단가로 넣은 칸은 월 급여일수 <b className="num text-ink-700">{extras.days}일</b>을 곱해 계산합니다. 저장하면 6번 본인부담금 관리의 청구액·청구서에 같은 값으로 반영됩니다.
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="계약 당사자" sub="수급자 · 보호자 · 기관" icon={<Icon.user />} />
            <div className="grid gap-3 p-5 md:grid-cols-3">
              <div className="rounded-xl border border-ink-200 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <b className="text-[13.5px] text-ink-800">수급자</b>
                  <Badge tone={source.residentSigned ? 'brand' : 'gray'}>{source.residentSigned ? '서명' : '서명 전'}</Badge>
                </div>
                <div className="text-[13px] leading-relaxed text-ink-800">
                  {resident.name} ({resident.gender}, {resident.birth})
                  <br />
                  인정번호 {resident.certNo}
                  <br />
                  {resident.grade} · {resident.room}
                </div>
                <div className="mt-2 grid h-[52px] place-items-center rounded-lg border border-dashed border-ink-200 text-[12px] text-ink-500">
                  {doc.editing ? (
                    <button
                      onClick={() => doc.patch({ residentSigned: !doc.draft.residentSigned })}
                      className="text-[12.5px] font-semibold text-brand-600 hover:underline"
                    >
                      {doc.draft.residentSigned ? '서명 확인 취소' : '서명 확인으로 표시'}
                    </button>
                  ) : (
                    '서면 서명'
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-ink-200 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <b className="text-[13.5px] text-ink-800">보호자</b>
                  <Badge tone={guardianSig || source.guardianSigned ? 'brand' : 'warn'}>
                    {guardianSig ? '전자서명 완료' : source.guardianSigned ? '서면 서명' : '미서명'}
                  </Badge>
                </div>
                <div className="text-[13px] leading-relaxed text-ink-800">
                  {resident.guardian.name} ({resident.guardian.relation})
                  <br />
                  {resident.guardian.phone}
                  <br />
                  <span className="text-ink-600">입소 계약서 동의</span>
                </div>
                <div className="mt-2 grid h-[52px] place-items-center rounded-lg border border-dashed border-ink-200">
                  <SigImage dataUrl={guardianSig?.dataUrl} height={40} label="보호자 서명" />
                </div>
                <div className="mt-1.5">
                  <SignProof ev={guardianSig} showDevice />
                </div>
              </div>
              <div className="rounded-xl border border-ink-200 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <b className="text-[13.5px] text-ink-800">기관</b>
                  <Badge tone="blue">{state.orgInfo.name}</Badge>
                </div>
                <div className="text-[13px] leading-relaxed text-ink-800">
                  대표자 {state.orgInfo.ceo}
                  <br />
                  기관번호 {state.orgInfo.orgNo}
                  <br />
                  <span className="text-ink-600">{state.orgInfo.address}</span>
                </div>
                <div className="mt-2 flex h-[52px] items-center justify-end gap-2">
                  <SigImage dataUrl={state.signatures[`staff:${doc.doc.repName}`]?.dataUrl} height={36} label="대표자 서명" />
                  <SealImg kind="org" size={44} />
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead
              title="계약서 약관 전문"
              sub={`${TERMS_TITLE} · ${STANDARD_TERMS.length}장 ${STANDARD_TERMS.reduce((a, c) => a + c.articles.length, 0)}개 조항 · 부칙 ${TERMS_ADDENDUM.length}조`}
              icon={<Icon.doc />}
              right={
                <div className="flex gap-1">
                  <Btn size="xs" onClick={() => setOpenCh(openCh === null ? 0 : null)}>
                    {openCh === null ? '전체 펼치기' : '접기'}
                  </Btn>
                  <Btn size="xs" onClick={printTerms}>
                    <Icon.print className="h-3 w-3" /> 전문 출력
                  </Btn>
                </div>
              }
            />
            <div className="p-4">
              <p className="mb-2 rounded-lg bg-ink-50 px-2.5 py-2 text-[12.5px] leading-relaxed text-ink-700">
                계약서와 함께 A4로 출력됩니다. 장을 누르면 조문 본문이 펼쳐집니다. 전문은 「입소 계약서」 탭에서 언제든 확인할 수 있고,
                개인정보 동의서·비용 부담 확인서는 별지로 함께 출력됩니다.
              </p>
              <div className="overflow-hidden rounded-xl border border-ink-200">
                {STANDARD_TERMS.map((ch, ci) => {
                  const open = openCh === ci
                  return (
                    <div key={ch.title} className="border-b border-ink-200 last:border-b-0">
                      <button
                        onClick={() => setOpenCh(open ? null : ci)}
                        className={cn(
                          'flex w-full items-center gap-2 px-3 py-2 text-left transition',
                          open ? 'bg-brand-50/70' : 'bg-white hover:bg-ink-50',
                        )}
                      >
                        <span className={cn('shrink-0 text-[13.5px] font-bold', open ? 'text-brand-800' : 'text-ink-800')}>{ch.title}</span>
                        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-600">{ch.articles.map((a) => a.title).join(' · ')}</span>
                        <span className="num shrink-0 text-[12px] font-semibold text-ink-600">
                          {ch.articles[0].no}~{ch.articles[ch.articles.length - 1].no}
                        </span>
                        <Icon.chevron className={cn('h-3.5 w-3.5 shrink-0 text-ink-600 transition', open && 'rotate-90')} />
                      </button>
                      {open ? (
                        <div className="border-t border-ink-100 bg-white px-3.5 py-2.5">
                          {ch.sub ? <div className="mb-1.5 text-[12px] font-semibold text-ink-600">{ch.sub}</div> : null}
                          {ch.articles.map((a) => (
                            <div key={a.no} className="mb-2.5 last:mb-0">
                              <div className="text-[13.5px] font-bold text-ink-800">
                                {a.no}({a.title})
                              </div>
                              {a.body.map((p, i) => (
                                <p key={i} className="mt-0.5 flex gap-1.5 text-[13px] leading-relaxed text-ink-800">
                                  <span className="shrink-0 font-semibold text-brand-700">{CIRCLED[i]}</span>
                                  <span>{p}</span>
                                </p>
                              ))}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {[
                  { t: '개인정보 동의서', d: '별지 제1호', n: <PrivacyDoc resident={resident} /> },
                  { t: '비용 부담 확인서', d: '별지 제2호', n: <CostDoc resident={resident} c={doc.doc} /> },
                ].map((x) => (
                  <div key={x.t} className="flex items-center justify-between gap-2 rounded-xl border border-ink-200 px-3 py-2">
                    <div>
                      <div className="text-[13px] font-bold text-ink-800">{x.t}</div>
                      <div className="text-[11.5px] text-ink-600">{x.d} · 계약서와 함께 출력</div>
                    </div>
                    <Btn size="xs" onClick={() => printDoc(x.n)}>
                      <Icon.print className="h-3 w-3" /> 출력
                    </Btn>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="계약서 이력" sub="계약·변경 기록" icon={<Icon.history />} right={<Badge tone="gray">{1 + state.changeReqs.filter((c) => c.rid === rid).length}건</Badge>} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                    <th className="w-[46px] px-2 py-2 text-center font-semibold">연번</th>
                    <th className="px-2 py-2 font-semibold">구분</th>
                    <th className="px-2 py-2 font-semibold">계약일</th>
                    <th className="px-2 py-2 font-semibold">계약기간</th>
                    <th className="px-2 py-2 font-semibold">수급자 서명</th>
                    <th className="px-2 py-2 font-semibold">보호자 서명</th>
                    <th className="w-[70px] px-2 py-2 text-center font-semibold">조회</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-ink-100">
                    <td className="num px-2 py-1.5 text-center text-[12.5px] text-ink-600">1</td>
                    <td className="px-2 py-1.5 font-semibold text-ink-800">이용계약</td>
                    <td className="num px-2 py-1.5 text-ink-700">{source.date}</td>
                    <td className="num px-2 py-1.5 text-ink-800">{source.from} ~ {source.to}</td>
                    <td className="px-2 py-1.5">
                      <Badge tone={source.residentSigned ? 'brand' : 'gray'}>{source.residentSigned ? '서명' : '미서명'}</Badge>
                    </td>
                    <td className="px-2 py-1.5">
                      <Badge tone={guardianSig || source.guardianSigned ? 'brand' : 'warn'}>
                        {guardianSig ? '전자서명' : source.guardianSigned ? '서면 서명' : '요청 전'}
                      </Badge>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <Btn size="xs" onClick={print}>
                        출력
                      </Btn>
                    </td>
                  </tr>
                  {state.changeReqs
                    .filter((c) => c.rid === rid)
                    .map((c, i) => (
                      <tr key={c.id} className="border-b border-ink-100">
                        <td className="num px-2 py-1.5 text-center text-[12.5px] text-ink-600">{i + 2}</td>
                        <td className="px-2 py-1.5 text-ink-700">{c.kind}</td>
                        <td className="num px-2 py-1.5 text-ink-700">{c.date}</td>
                        <td className="px-2 py-1.5 text-[12.5px] text-ink-700">
                          {c.before} → {c.after}
                        </td>
                        <td className="px-2 py-1.5 text-ink-500">—</td>
                        <td className="px-2 py-1.5">
                          <Badge tone={c.agreed ? 'brand' : 'warn'}>{c.agreed ? '동의' : '대기'}</Badge>
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <Btn size="xs" onClick={() => go('basic')}>
                            변경서
                          </Btn>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="space-y-4 xl:sticky xl:top-2 xl:self-start">
          <Card>
            <CardHead
              title="월 본인부담 요약"
              sub="급여 ① + 비급여 ④~⑦ = ⑩"
              icon={<Icon.check />}
              right={<Badge tone="brand">⑩ {won(fee.copay + extras.total)}</Badge>}
            />
            <div className="space-y-1.5 p-4">
              <div className="flex items-baseline justify-between gap-2 border-b border-dashed border-ink-100 pb-1.5">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink-800">③ 급여 계</div>
                  <div className="text-[11.5px] text-ink-600">
                    {won(Number(doc.doc.dailyFee))} × {doc.doc.daysPerMonth}일
                  </div>
                </div>
                <div className="num shrink-0 text-[13px] font-bold text-ink-800">{won(fee.total)}</div>
              </div>
              <div className="flex items-baseline justify-between gap-2 pl-2">
                <span className="text-[12.5px] text-ink-700">① 본인부담 ({copayLabel(doc.doc.copayRate)})</span>
                <span className="num text-[13.5px] font-semibold text-ink-700">{won(fee.copay)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-2 pl-2 border-b border-dashed border-ink-100 pb-1.5">
                <span className="text-[12.5px] text-ink-700">② 공단부담</span>
                <span className="num text-[13.5px] font-semibold text-ink-700">{won(fee.benefit)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-2 pb-1.5">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink-800">⑧ 비급여 계</div>
                  <div className="text-[11.5px] text-ink-600">{extras.detailed ? '④ 식사 · ⑤ 상급침실 · ⑥ 이·미용 · ⑦ 간식·기타' : '예전 계약 — 합계 기준'}</div>
                </div>
                <div className="num shrink-0 text-[13px] font-bold text-ink-800">{won(extras.total)}</div>
              </div>
              <div className="mt-1 rounded-xl bg-brand-50 px-3 py-2.5">
                <div className="text-[12.5px] font-semibold text-brand-800">⑩ 본인부담총액 (①+⑧)</div>
                <div className="num mt-0.5 text-[19px] font-extrabold text-brand-700">{won(fee.copay + extras.total)}</div>
                <div className="mt-0.5 text-[11.5px] text-brand-800/70">
                  {doc.doc.payDay} · {doc.doc.payMethod}
                </div>
              </div>
              <p className="text-[11.5px] leading-relaxed text-ink-600">
                본인부담률·비급여 칸은 계약 정보 아래 「비용 산정」에서 고칩니다. 저장하면 6번 본인부담금 관리가 같은 값으로 계산합니다.
              </p>
            </div>
          </Card>

          <Card>
            <CardHead title="다음 할 일" icon={<Icon.chevron />} />
            <div className="grid gap-1.5 p-4">
              <Btn size="sm" variant="primary" onClick={() => setPreview(true)}>
                <Icon.doc className="h-3.5 w-3.5" /> 계약서·약관 A4 미리보기
              </Btn>
              <Btn size="sm" onClick={print}>
                <Icon.print className="h-3.5 w-3.5" /> 계약서·약관·별지 전체 출력
              </Btn>
              <Btn size="sm" onClick={printTerms}>
                <Icon.print className="h-3.5 w-3.5" /> 계약서 약관 전문만 출력
              </Btn>
              <Btn size="sm" onClick={() => go('basic')}>
                <Icon.doc className="h-3.5 w-3.5" /> 급여변경 사유서 작성
              </Btn>
              <Btn size="sm" onClick={() => go('sign')}>
                <Icon.check className="h-3.5 w-3.5" /> 보호자 서명 요청·증빙
              </Btn>
              <Btn size="sm" onClick={() => go('m-9-1')}>
                <Icon.home className="h-3.5 w-3.5" /> 기관 직인·도장 등록
              </Btn>
            </div>
          </Card>
        </div>
      </div>

      <DocPreviewModal
        open={preview}
        onClose={() => setPreview(false)}
        docs={previewDocs}
        title="입소 계약 서류 미리보기"
        sub={`${resident.name} · 계약서 1쪽 + 계약서 약관 전문 + 별지 2쪽 = A4 4쪽 구성`}
      />

      <AIDialog
        open={ai === 'special'}
        title="특약사항 다듬기"
        before={doc.draft.special}
        after={polish(doc.draft.special, 'record')}
        onApply={(v) => {
          doc.patch({ special: v })
          setAi(null)
        }}
        onClose={() => setAi(null)}
      />
    </>
  )
}

/* ── 비용 산정 칸 — 버튼으로 바로 고르는 입력(모바일에서도 한 번에) ── */
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-lg border px-2.5 py-1 text-[13px] font-semibold transition',
        on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
      )}
    >
      {children}
    </button>
  )
}

function MoneyRow({ value, onChange, unit, onUnit, ariaLabel }: { value: string; onChange: (v: string) => void; unit: '월' | '일'; onUnit: (u: '월' | '일') => void; ariaLabel: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Inp value={value} onChange={(v) => onChange(v.replace(/[^\d]/g, ''))} className="w-[112px] text-right" ariaLabel={ariaLabel} />
      <span className="text-[12.5px] text-ink-600">원</span>
      <span className="ml-1 flex gap-1">
        {FEE_UNITS.map((u) => (
          <Chip key={u} on={unit === u} onClick={() => onUnit(u)}>
            {u === '일' ? '1일 단가' : '월 정액'}
          </Chip>
        ))}
      </span>
    </div>
  )
}

function CostRow({ no, title, hint, children }: { no: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="num grid h-[19px] w-[19px] shrink-0 place-items-center rounded-md bg-ink-100 text-[11.5px] font-extrabold text-ink-700">{no}</span>
        <b className="text-[13.5px] text-ink-800">{title}</b>
        {hint ? <span className="text-[11.5px] leading-snug text-ink-600">{hint}</span> : null}
      </div>
      <div className="mt-1.5 pl-[25px]">{children}</div>
    </div>
  )
}

function CostAmount({ amount, hint }: { amount: number; hint?: string }) {
  return (
    <span className="flex flex-wrap items-baseline gap-2">
      <b className={cn('num text-[13px]', amount ? 'text-ink-900' : 'text-ink-500')}>{won(amount)}</b>
      {hint ? <span className="text-[12.5px] text-ink-600">{hint}</span> : null}
    </span>
  )
}

/* ── 계약서 A4 인쇄(세로) — 계약서 본문 ── */
function ContractDoc({ resident, c, guardianSig, guardianAt }: { resident: Resident; c: CareContract; guardianSig?: string; guardianAt?: string }) {
  const { state } = useStore()
  const feeTable = ensureFeeTable(state.feeTable)
  const days = Number(c.daysPerMonth) || feeTable.daysPerMonth
  const ex = contractExtras(c, feeTable, { roomName: resident.room, days })
  const daily = contractDaily(c, feeTable)
  const fee = feeBreakdown({ daily, days: c.daysPerMonth, copayRate: c.copayRate, extra: ex.total })
  return (
    <PrintPage title="장기요양급여 이용계약서" sub={`계약번호 ${c.no} · 계약일 ${c.date} · 시설급여(노인요양공동생활가정)`} seal={false}>
      <table className="w-full border-collapse text-[10px]">
        <tbody>
          <tr>
            <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">기관</th>
            <td className="border border-neutral-500 px-1.5 py-1">{state.orgInfo.name} (기관번호 {state.orgInfo.orgNo})</td>
            <th className="w-[60px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">대표자</th>
            <td className="border border-neutral-500 px-1.5 py-1">{state.orgInfo.ceo}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">수급자</th>
            <td className="border border-neutral-500 px-1.5 py-1">
              {resident.name} ({resident.gender}, {resident.birth}) · 인정번호 {resident.certNo}
            </td>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">등급</th>
            <td className="border border-neutral-500 px-1.5 py-1">{c.grade}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">보호자</th>
            <td className="border border-neutral-500 px-1.5 py-1">
              {resident.guardian.name} ({resident.guardian.relation}) · {resident.guardian.phone}
            </td>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">계약기간</th>
            <td className="num border border-neutral-500 px-1.5 py-1">
              {c.from} ~ {c.to}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-1.5 text-[10px] font-bold">[ 계약 조건 ]</div>
      <table className="mt-0.5 w-full border-collapse text-[8.6px]">
        <tbody>
          {[
            ['급여의 종류', `${c.serviceType} · ${c.grade}`],
            ['급여의 내용', '신체활동 지원, 간호·건강관리, 인지·신체기능 향상 훈련, 목욕·식사·배설 관리, 프로그램·상담 (급여제공계획에 따름)'],
            ['급여 제공 일정', `${c.scheduleDays} · ${c.scheduleTimes}${c.scheduleNote ? ` · ${c.scheduleNote}` : ''}`],
            ['급여비용', `일일 수가 ${won(daily)} × 월 ${c.daysPerMonth}일 = ${won(fee.total)} (공단부담 ${won(fee.benefit)})`],
            ['본인부담금', `월 급여비용의 ${copayLabel(c.copayRate)} = ${won(fee.copay)}`],
            [
              '비급여',
              `④ 식사재료비 ${won(ex.meal)} · ⑤ 상급침실료 ${won(ex.room)} · ⑥ 이·미용비 ${won(ex.beauty)} · ⑦ 간식비 ${won(ex.snack)}${ex.other ? ` · ⑦ ${c.extraNote?.trim() || '기타'} ${won(ex.other)}` : ''} = ⑧ ${won(ex.total)}`,
            ],
            ['납부일·방법', `${c.payDay} · ${c.payMethod} · 월 본인부담총액 ${won(fee.copay + ex.total)}`],
            ['담당자', `${state.staff.find((x) => x.id === c.staffId)?.name ?? ''} (급여제공계획 수립·상담 담당)`],
          ].map(([k, v]) => (
            <tr key={k}>
              <th className="w-[86px] border border-neutral-500 bg-neutral-100 px-1.5 py-[3px] text-left">{k}</th>
              <td className="border border-neutral-500 px-1.5 py-[3px]">{v}</td>
            </tr>
          ))}
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-[3px] text-left">특약사항</th>
            <td className="border border-neutral-500 px-1.5 py-[3px]">{c.special || '없음'}</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-1.5 text-[8.8px] font-bold">[ 계약 전 설명 확인 ]</div>
      <div className="mt-0.5 grid grid-cols-2 gap-x-3 gap-y-[1px] text-[8px] leading-snug">
        {KEY_NOTICES.map((n) => (
          <div key={n}>□ {n}</div>
        ))}
      </div>

      <div className="mt-1.5 text-[8.6px] leading-relaxed">
        위 계약 조건과 별첨 「{TERMS_TITLE}」 전문, 개인정보 동의서, 비용 부담 확인서의 내용을 충분히 설명받고 확인하였으며, 「노인장기요양보험법」 및
        입소 계약서에 따라 아래와 같이 계약을 체결합니다. 수급자(또는 보호자)는 계약서 1부와 약관 전문 1부를 받았습니다.
      </div>

      <table className="mt-1.5 w-full border-collapse text-[8.6px]">
        <tbody>
          <tr>
            <th className="w-[80px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">기관</th>
            <td className="border border-neutral-500 px-1.5 py-1">
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">{state.orgInfo.name} 대표자 {state.orgInfo.ceo}</span>
                <span className="inline-flex shrink-0 items-center gap-1 pr-1">
                  <span className="text-[7.5px] text-neutral-500">(직인)</span>
                  <SealImg kind="org" size={34} />
                </span>
              </span>
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">수급자</th>
            <td className="border border-neutral-500 px-1.5 py-1">
              <span className="flex items-center justify-between gap-2">
                <span>{resident.name}</span>
                <span className="text-[7.5px] text-neutral-500">(서명 또는 인)</span>
              </span>
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">보호자</th>
            <td className="border border-neutral-500 px-1.5 py-1">
              <span className="flex items-center justify-between gap-2">
                <span>{resident.guardian.name} ({resident.guardian.relation})</span>
                <span className="inline-flex items-center gap-1.5">
                  {guardianSig ? (
                    <span className="inline-flex flex-col items-center">
                      <img src={guardianSig} alt="보호자 서명" style={{ height: 26 }} />
                      <span className="text-[6.5px] text-neutral-500">전자서명 {stampKo(guardianAt)}</span>
                    </span>
                  ) : (
                    <span className="text-[7.5px] text-neutral-500">(서명 또는 인)</span>
                  )}
                </span>
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-1 text-right text-[8.6px]">
        {c.date.slice(0, 4)}년 {Number(c.date.slice(5, 7))}월 {Number(c.date.slice(8))}일
      </div>
    </PrintPage>
  )
}

/* ── 표준이용약관 전문(부속 약관) ── */
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳']

export function TermsDoc({ compact = false }: { compact?: boolean }) {
  return (
    <PrintPage
      title={TERMS_TITLE}
      sub="시설급여(노인요양공동생활가정) · 입소 계약서 제10068호 조문 구성을 참고한 샘플 전문"
      seal={compact ? false : ['org']}
    >
      <div className="text-[8.1px] leading-[1.5]">
        <div className="mb-1 rounded border border-neutral-400 bg-neutral-50 px-1.5 py-1">
          {TERMS_PREFIX.map((p, i) => (
            <p key={i} className="mb-0.5 last:mb-0">
              {p}
            </p>
          ))}
        </div>
        {STANDARD_TERMS.map((ch) => (
          <div key={ch.title} className="mb-1.5">
            <div className="mb-0.5 border-b border-neutral-400 pb-0.5 text-[10px] font-bold">
              {ch.title}
              {ch.sub ? <span className="ml-1 text-[7.6px] font-normal text-neutral-600">— {ch.sub}</span> : null}
            </div>
            {ch.articles.map((a) => (
              <div key={a.no} className="mb-[3px]">
                <span className="font-bold">
                  {a.no}({a.title})
                </span>{' '}
                {a.body.map((p, i) => (
                  <span key={i} className="ml-0.5">
                    <span className="font-semibold">{CIRCLED[i]}</span> {p}{' '}
                  </span>
                ))}
              </div>
            ))}
          </div>
        ))}
        <div className="mt-1 border-t border-neutral-400 pt-1">
          <div className="mb-0.5 text-[10px] font-bold">부칙</div>
          {TERMS_ADDENDUM.map((p, i) => (
            <p key={i} className="mb-[2px]">
              <span className="font-semibold">제{i + 1}조</span> {p}
            </p>
          ))}
        </div>
        <div className="mt-2 flex items-end justify-between text-[8.6px]">
          <div>
            위 약관을 수령하고 내용을 확인하였습니다.
            <div className="mt-1">
              수급자 {`(서명)`} &nbsp;&nbsp; 보호자 {`(서명)`}
            </div>
          </div>
          <div className="text-right">
            {new Date().getFullYear()}년 {new Date().getMonth() + 1}월 {new Date().getDate()}일
          </div>
        </div>
      </div>
    </PrintPage>
  )
}

/* ── 별지 제1호 개인정보 동의서 ── */
export function PrivacyDoc({ resident }: { resident: Resident }) {
  const { state } = useStore()
  return (
    <PrintPage title={PRIVACY_CONSENT.title} sub={`${resident.name} · ${resident.certNo}`} seal={['org']}>
      <div className="text-[8.6px] leading-relaxed">
        <p className="mb-1">
          {state.orgInfo.name}은(는) 「개인정보 보호법」에 따라 아래와 같이 개인정보를 수집·이용하며, 동의를 받고자 합니다.
        </p>
        <table className="w-full border-collapse text-[8.2px]">
          <thead>
            <tr>
              {['수집·이용 목적', '수집 항목', '보유 기간'].map((h) => (
                <th key={h} className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PRIVACY_CONSENT.items.map((it) => (
              <tr key={it.purpose}>
                <td className="border border-neutral-500 px-1.5 py-1 align-top">{it.purpose}</td>
                <td className="border border-neutral-500 px-1.5 py-1 align-top">{it.fields}</td>
                <td className="border border-neutral-500 px-1.5 py-1 align-top">{it.period}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-1.5 font-bold">제3자 제공</div>
        <ul className="mb-1 mt-0.5 list-inside list-disc">
          {PRIVACY_CONSENT.thirdParty.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <div className="font-bold">동의를 거부할 권리</div>
        <ul className="mt-0.5 list-inside list-disc">
          {PRIVACY_CONSENT.rights.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <div className="mt-2 border border-neutral-500 px-2 py-1.5">
          <b>동의 여부</b> □ 동의함 &nbsp; □ 동의하지 않음 &nbsp;&nbsp;(개인정보 수집·이용 및 제3자 제공에 동의합니다.)
          <table className="mt-2 w-full border-collapse text-[8.6px]">
            <tbody>
              <tr>
                <th className="w-[90px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">수급자</th>
                <td className="border border-neutral-500 px-1.5 py-1">{resident.name} (서명)</td>
                <th className="w-[90px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">보호자</th>
                <td className="border border-neutral-500 px-1.5 py-1">
                  {resident.guardian.name} ({resident.guardian.relation}) (서명)
                </td>
              </tr>
            </tbody>
          </table>
          <div className="mt-1.5 text-right">
            {state.orgInfo.name} 대표자 {state.orgInfo.ceo} (직인)
          </div>
        </div>
      </div>
    </PrintPage>
  )
}

/* ── 별지 제2호 비용 부담 확인서 ── */
export function CostDoc({ resident, c }: { resident: Resident; c: CareContract }) {
  const { state } = useStore()
  const feeTable = ensureFeeTable(state.feeTable)
  const days = Number(c.daysPerMonth) || feeTable.daysPerMonth
  const ex = contractExtras(c, feeTable, { roomName: resident.room, days })
  const fee = feeBreakdown({ daily: contractDaily(c, feeTable), days: c.daysPerMonth, copayRate: c.copayRate, extra: ex.total })
  return (
    <PrintPage title={COST_CONFIRM.title} sub={`${resident.name} · ${c.grade} · ${c.from} ~ ${c.to}`} seal={['org']}>
      <div className="text-[8.6px] leading-relaxed">
        <table className="w-full border-collapse text-[8.6px]">
          <tbody>
            {COST_CONFIRM.rows.map((r) => (
              <tr key={r.label}>
                <th className="w-[110px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">{r.label}</th>
                <td className="border border-neutral-500 px-1.5 py-1">{r.value}</td>
              </tr>
            ))}
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">③ 급여 계</th>
              <td className="border border-neutral-500 px-1.5 py-1">
                월 급여비용 {won(fee.total)} — ① 본인부담 {won(fee.copay)} ({copayLabel(c.copayRate)}) · ② 공단부담 {won(fee.benefit)}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">④~⑦ 비급여</th>
              <td className="border border-neutral-500 px-1.5 py-1">
                ④ 식사재료비 {won(ex.meal)} · ⑤ 상급침실료 {won(ex.room)} · ⑥ 이·미용비 {won(ex.beauty)} · ⑦ 간식비 {won(ex.snack)}
                {ex.other ? ` · ⑦ ${c.extraNote?.trim() || '기타'} ${won(ex.other)}` : ''} → ⑧ 비급여 계 {won(ex.total)}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">⑩ 본인부담총액</th>
              <td className="border border-neutral-500 px-1.5 py-1 font-bold">
                ① + ⑧ = {won(fee.copay + ex.total)} (월 납부액)
              </td>
            </tr>
          </tbody>
        </table>
        <ul className="mt-1.5 list-inside list-disc">
          {COST_CONFIRM.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <p className="mt-1.5">
          위 비용 부담 내용을 설명받고 확인하였습니다. 수급자의 인정등급·감경 여부가 변경되면 변경된 기준으로 다시 안내받습니다.
        </p>
        <table className="mt-2 w-full border-collapse text-[8.6px]">
          <tbody>
            <tr>
              <th className="w-[90px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">보호자</th>
              <td className="border border-neutral-500 px-1.5 py-1">{resident.guardian.name} ({resident.guardian.relation}) (서명)</td>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-1.5 py-1 text-left">일자</th>
              <td className="num border border-neutral-500 px-1.5 py-1">{c.date}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-1.5 text-right">
          {state.orgInfo.name} 대표자 {state.orgInfo.ceo} (직인)
        </div>
      </div>
    </PrintPage>
  )
}

/* ══════════════════════════ 급여변경 사유서 ══════════════════════════ */

const CHANGE_KINDS = ['급여종류 변경', '수가 변경', '급여일정 변경', '등급 변경', '담당자 변경', '기타']

export function ChangePanel({ resident }: { resident: Resident }) {
  const { state, update, setFlash, printDoc } = useStore()
  const rid = resident.id
  const list = state.changeReqs.filter((c) => c.rid === rid).slice().sort((a, b) => b.date.localeCompare(a.date))
  const canEdit = access(state, 'basic', resident.staffId).canEdit
  const blank = (): ChangeRequest => ({
    id: `ch${Date.now()}`,
    rid,
    date: todayISO(),
    kind: CHANGE_KINDS[0],
    before: '',
    after: '',
    reason: '',
    noticeDate: todayISO(),
    agreed: false,
    author: state.session?.userId ?? '직7',
  })
  const [modal, setModal] = useState<null | ChangeRequest>(null)
  const [editing, setEditing] = useState(false)
  const [ai, setAi] = useState(false)

  const save = () => {
    if (!modal) return
    update((d) => {
      const i = d.changeReqs.findIndex((c) => c.id === modal.id)
      if (i >= 0) d.changeReqs[i] = modal
      else d.changeReqs.unshift(modal)
    })
    setModal(null)
    setFlash(editing ? '급여변경 사유서를 수정했습니다.' : '급여변경 사유서를 등록했습니다.')
  }

  const printOne = (c: ChangeRequest) => printDoc(<ChangeDoc resident={resident} c={c} />)

  return (
    <>
      <DocToolbar
        editing={false}
        hasData={list.length > 0}
        onEdit={() => {
          if (!canEdit) return
          setEditing(false)
          setModal(blank())
        }}
        onSave={() => undefined}
        onCancel={() => undefined}
        editLabel="작성"
        editable={canEdit}
        lockReason={`본인 담당 문서만 작성할 수 있습니다 — 담당 ${state.staff.find((x) => x.id === resident.staffId)?.name ?? ''}.`}
        onPrint={list.length ? () => printOne(list[0]) : undefined}
        meta={<span>변경 기록 <b className="num text-ink-800">{list.length}</b>건 · 보호자 동의 {list.filter((c) => c.agreed).length}건</span>}
      />

      {list.length ? (
        <Card>
          <CardHead title={`${resident.name} 급여변경 이력`} sub="급여종류·수가·일정·담당자가 바뀐 사유" icon={<Icon.history />} right={<Badge tone="gray">{list.length}건</Badge>} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50/70 text-left text-[12.5px] text-ink-700">
                  <th className="w-[46px] px-2 py-2 text-center font-semibold">연번</th>
                  <th className="w-[104px] px-2 py-2 font-semibold">변경일</th>
                  <th className="w-[108px] px-2 py-2 font-semibold">구분</th>
                  <th className="px-2 py-2 font-semibold">변경 전</th>
                  <th className="px-2 py-2 font-semibold">변경 후</th>
                  <th className="px-2 py-2 font-semibold">사유</th>
                  <th className="w-[74px] px-2 py-2 font-semibold">동의</th>
                  <th className="w-[92px] px-2 py-2 text-center font-semibold">조회/출력</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c, i) => (
                  <tr key={c.id} className="row-hover border-b border-ink-100">
                    <td className="num px-2 py-1.5 text-center text-[12.5px] text-ink-600">{list.length - i}</td>
                    <td className="num px-2 py-1.5 text-ink-700">{c.date}</td>
                    <td className="px-2 py-1.5">
                      <Badge tone="blue">{c.kind}</Badge>
                    </td>
                    <td className="px-2 py-1.5 text-[13px] text-ink-800">{c.before}</td>
                    <td className="px-2 py-1.5 text-[13px] font-semibold text-ink-800">{c.after}</td>
                    <td className="max-w-[240px] px-2 py-1.5 text-[12.5px] leading-snug text-ink-700">{c.reason}</td>
                    <td className="px-2 py-1.5">
                      <Badge tone={c.agreed ? 'brand' : 'warn'}>{c.agreed ? '동의' : '대기'}</Badge>
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex justify-center gap-1">
                        <button
                          onClick={() => {
                            setEditing(true)
                            setModal(c)
                          }}
                          className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50"
                        >
                          조회
                        </button>
                        <button onClick={() => printOne(c)} className="rounded-md border border-ink-200 px-1.5 py-0.5 text-[12px] font-semibold text-ink-800 hover:bg-ink-50">
                          출력
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Banner tone="warn">
          {resident.name}의 급여변경 사유서가 없습니다. 상단 [급여변경 사유서 작성]으로 첫 기록을 남겨 주세요. 계약 내용(급여종류·수가·일정·담당자)이
          바뀌면 반드시 사유서를 남기고 보호자 동의를 받아야 합니다.
        </Banner>
      )}

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={`급여변경 사유서 ${editing ? '조회' : '작성'}`}
        sub={`${resident.name} · ${resident.grade} · ${resident.room}`}
        size="lg"
        footer={
          editing ? (
            <>
              <Btn onClick={() => setModal(null)}>닫기</Btn>
              <Btn
                variant="primary"
                disabled={!canEdit}
                onClick={() => {
                  setEditing(false)
                  setModal({ ...(modal as ChangeRequest) })
                }}
              >
                수정
              </Btn>
            </>
          ) : (
            <>
              <Btn onClick={() => setModal(null)}>취소</Btn>
              <Btn variant="primary" onClick={save}>
                <Icon.save className="h-4 w-4" /> 저장
              </Btn>
            </>
          )
        }
      >
        {modal ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="변경일">
              {editing ? <Ro value={modal.date} /> : <Inp type="date" value={modal.date} onChange={(v) => setModal({ ...modal, date: v })} />}
            </Field>
            <Field label="변경 구분">
              {editing ? (
                <Ro value={modal.kind} />
              ) : (
                <Pick value={modal.kind} ariaLabel="변경 구분" onPick={(v) => setModal({ ...modal, kind: v })} options={CHANGE_KINDS.map((k) => ({ value: k, label: k }))} />
              )}
            </Field>
            <Field label="변경 전">
              {editing ? <Ro value={modal.before} /> : <Inp value={modal.before} onChange={(v) => setModal({ ...modal, before: v })} placeholder="예) 3등급 시설급여 일당 80,520원" />}
            </Field>
            <Field label="변경 후">
              {editing ? <Ro value={modal.after} /> : <Inp value={modal.after} onChange={(v) => setModal({ ...modal, after: v })} placeholder="예) 2등급 시설급여 일당 88,860원" />}
            </Field>
            <Field
              label="변경 사유"
              className="sm:col-span-2"
              right={editing ? null : <AIBtn label="AI 다듬기" onClick={() => setAi(true)} />}
            >
              {editing ? (
                <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-ink-800">{modal.reason || '—'}</p>
              ) : (
                <Area value={modal.reason} onChange={(v) => setModal({ ...modal, reason: v })} rows={3} placeholder="인정등급 변경, 상태 변화, 보호자 요청 등 변경 사유를 기록체로 적습니다." />
              )}
            </Field>
            <Field label="보호자 통보일">
              {editing ? (
                <Ro value={modal.noticeDate} />
              ) : (
                <Inp type="date" value={modal.noticeDate} onChange={(v) => setModal({ ...modal, noticeDate: v })} />
              )}
            </Field>
            <Field label="보호자 동의">
              {editing ? (
                <Badge tone={modal.agreed ? 'brand' : 'warn'}>{modal.agreed ? '동의 완료' : '미회수'}</Badge>
              ) : (
                <div className="flex gap-1.5">
                  {[
                    [true, '동의 완료'],
                    [false, '미회수'],
                  ].map(([v, label]) => (
                    <button
                      key={String(v)}
                      onClick={() => setModal({ ...modal, agreed: v as boolean })}
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-[13px] font-semibold',
                        modal.agreed === v ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700',
                      )}
                    >
                      {String(label)}
                    </button>
                  ))}
                </div>
              )}
            </Field>
            <div className="sm:col-span-2 rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] text-ink-700">
              저장하면 계약서 이력에 함께 남고, 인쇄 시 직인·보호자 서명 자리가 포함됩니다.
            </div>
          </div>
        ) : null}
      </Modal>

      <AIDialog
        open={ai}
        title="변경 사유 다듬기"
        before={modal?.reason ?? ''}
        after={polish(modal?.reason ?? '', 'record')}
        onApply={(v) => {
          if (modal) setModal({ ...modal, reason: v })
          setAi(false)
        }}
        onClose={() => setAi(false)}
      />
    </>
  )
}

function ChangeDoc({ resident, c }: { resident: Resident; c: ChangeRequest }) {
  const { state } = useStore()
  return (
    <PrintPage title="급여변경 사유서" sub={`${resident.name} · ${c.date}`} seal={['org']}>
      <table className="w-full border-collapse text-[10.5px]">
        <tbody>
          <tr>
            <th className="w-[86px] border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">수급자</th>
            <td className="border border-neutral-500 px-2 py-1.5">
              {resident.name} ({resident.birth}) · {resident.grade} · 인정번호 {resident.certNo}
            </td>
            <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">보호자</th>
            <td className="border border-neutral-500 px-2 py-1.5">
              {resident.guardian.name} ({resident.guardian.relation})
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">변경일</th>
            <td className="num border border-neutral-500 px-2 py-1.5">{c.date}</td>
            <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">변경 구분</th>
            <td className="border border-neutral-500 px-2 py-1.5">{c.kind}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">변경 전</th>
            <td className="border border-neutral-500 px-2 py-1.5">{c.before}</td>
            <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">변경 후</th>
            <td className="border border-neutral-500 px-2 py-1.5 font-semibold">{c.after}</td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">변경 사유</th>
            <td className="border border-neutral-500 px-2 py-1.5 leading-relaxed" colSpan={3}>
              {c.reason}
            </td>
          </tr>
          <tr>
            <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">보호자 통보</th>
            <td className="border border-neutral-500 px-2 py-1.5">
              {c.noticeDate} · {c.agreed ? '동의 완료' : '동의 회수 전'}
            </td>
            <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">작성자</th>
            <td className="border border-neutral-500 px-2 py-1.5">{state.staff.find((s) => s.id === c.author)?.name ?? c.author}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-[10.5px] leading-relaxed">
        위와 같이 급여제공계획 및 계약 내용을 변경하고자 하며, 변경 내용을 수급자·보호자에게 안내하였습니다. 보호자는 변경 내용에 동의합니다.
      </p>
      <div className="mt-3 flex items-end justify-between text-[10.5px]">
        <div>
          보호자 {resident.guardian.name} (서명)
          <div className="mt-4 inline-block h-6 w-[120px] border-b border-neutral-400" />
        </div>
        <div className="text-right">
          {state.orgInfo.name}장
          <div className="mt-1 inline-flex items-center gap-2">
            <SealImg kind="org" size={40} />
          </div>
        </div>
      </div>
    </PrintPage>
  )
}

/* ══════════════════════════ 입소시 제공문서 ══════════════════════════ */

const PROVIDED_DOCS = [
  { key: 'privacy', label: '개인정보 동의서', short: '개인정보 수집·이용 동의' },
  { key: 'elderRights', label: '노인인권 보호지침', short: '노인인권 보호지침 안내' },
  { key: 'staffRights', label: '직원인권 보호지침', short: '직원인권 보호지침 안내' },
  { key: 'lifeSustaining', label: '연명의료 결정제도', short: '연명의료 결정제도 안내' },
]

const DOC_TEXTS: Record<string, { title: string; paras: string[] }> = {
  privacy: {
    title: '개인정보 수집·이용 및 제3자 제공 동의서',
    paras: [
      '1. 수집·이용 목적: 장기요양급여 제공, 급여비용 청구, 건강관리 기록, 보호자 안내',
      '2. 수집 항목: 성명, 생년월일, 성별, 주소, 연락처, 인정번호·등급, 건강정보(질환·투약·욕창 등), 보호자 성명·관계·연락처',
      '3. 보유 기간: 급여 제공 종료 후 관계 법령이 정한 기간(5년)까지 보관 후 파기',
      '4. 동의 거부 권리: 동의를 거부할 수 있으나, 이 경우 장기요양급여 제공이 제한될 수 있습니다.',
      '5. 제3자 제공: 국민건강보험공단(급여비용 청구), 계약 의료기관(진료 연계) 외에는 제공하지 않습니다.',
    ],
  },
  elderRights: {
    title: '노인인권 보호지침 안내',
    paras: [
      '1. 어르신의 존엄과 자기결정권을 존중하며, 신체적·정서적·언어적 학대를 하지 않습니다.',
      '2. 욕구와 선호를 확인하여 개별 급여제공계획에 반영하고, 일상생활의 선택권을 보장합니다.',
      '3. 학대·방임·유기·경제적 착취를 발견하면 즉시 기관장에게 보고하고, 신고 의무에 따라 관계 기관에 신고합니다.',
      '4. 고충이 있으면 고충처리 담당자에게 말씀하실 수 있으며, 불이익 없이 처리됩니다.',
    ],
  },
  staffRights: {
    title: '직원인권 보호지침 안내',
    paras: [
      '1. 종사자는 폭언·폭행·성희롱·갑질로부터 보호받으며, 위험 상황 발생 시 즉시 기관장에게 보고합니다.',
      '2. 수급자·보호자로부터의 부당한 요구에 대해 기관은 함께 대응하며, 종사자에게 책임을 전가하지 않습니다.',
      '3. 종사자 간 상호 존중과 안전한 근로환경 조성을 위해 정기적으로 의견을 수렴합니다.',
      '4. 인권 침해가 발생하면 내부 신고 절차에 따라 조사하고, 피해자 보호 조치를 우선합니다.',
    ],
  },
  lifeSustaining: {
    title: '연명의료 결정제도 안내',
    paras: [
      '1. 임종과정에 있는 환자가 연명의료를 중단할 수 있는 제도로, 사전연명의료의향서 또는 연명의료계획서로 의사를 밝힐 수 있습니다.',
      '2. 기관은 어르신과 보호자에게 제도를 안내하고, 의사 결정을 존중하며 강요하지 않습니다.',
      '3. 의사 결정 시 담당 의사·보호자와 충분히 상담하고, 결정 내용을 급여제공계획과 기록에 반영합니다.',
      '4. 결정을 변경하고자 하는 경우 언제든지 다시 논의할 수 있습니다.',
    ],
  },
}

export function DocsPanel({ resident }: { resident: Resident }) {
  const { state, update, printDoc, setFlash } = useStore()
  const canEdit = access(state, 'basic', resident.staffId).canEdit

  const stateOf = (key: string) => resident.docs.find((d) => d.key === key)?.state ?? '미작성'
  /* 2026-12-11 — 서류를 받아 왔으면 [있다]만 누른다. 예전과 같은 '제공'으로 저장해 평가 지표와 바로 이어진다. */
  const setDocState = (key: string, label: string, v: '제공' | '미작성') => {
    update((d) => {
      const r = d.residents.find((x) => x.id === resident.id)
      if (!r) return
      const cur = r.docs.find((x) => x.key === key)
      if (cur) cur.state = v
      else r.docs.push({ key, label, state: v })
    })
    setFlash(`${label} 서류를 「${v === '제공' ? '있다' : '없다'}」로 저장했습니다.`)
  }

  const printDocOne = (key: string) => {
    const meta = DOC_TEXTS[key]
    if (!meta) return
    printDoc(
      <PrintPage title={meta.title} sub={`${resident.name} · ${resident.birth}`} seal={['org']}>
        <table className="w-full border-collapse text-[10.5px]">
          <tbody>
            <tr>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">수급자</th>
              <td className="border border-neutral-500 px-2 py-1.5">
                {resident.name} ({resident.gender}, {resident.birth})
              </td>
              <th className="w-[70px] border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">보호자</th>
              <td className="border border-neutral-500 px-2 py-1.5">
                {resident.guardian.name} ({resident.guardian.relation}) · {resident.guardian.phone}
              </td>
            </tr>
            <tr>
              <th className="border border-neutral-500 bg-neutral-100 px-2 py-1.5 text-left">기관</th>
              <td className="border border-neutral-500 px-2 py-1.5" colSpan={3}>
                {state.orgInfo.name} ({state.orgInfo.orgNo}) · {state.orgInfo.address}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-2 space-y-1 border border-neutral-400 px-2.5 py-2 text-[10.5px] leading-relaxed">
          {meta.paras.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <p className="mt-2 text-[10.5px]">
          본인(보호자)은 위 내용을 충분히 설명 듣고 이해하였으며 이에 동의합니다.
        </p>
        <div className="mt-5 flex items-end justify-between text-[10.5px]">
          <div>
            보호자 {resident.guardian.name} (서명)
            <div className="mt-5 inline-block h-6 w-[130px] border-b border-neutral-400" />
          </div>
          <div className="text-right">
            {state.orgInfo.name}장
            <div className="mt-1 inline-flex items-center gap-2">
              <SealImg kind="org" size={40} />
            </div>
          </div>
        </div>
      </PrintPage>,
    )
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border-2 border-brand-200 bg-brand-50/60 px-3.5 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-extrabold text-brand-900">
          <Icon.doc className="h-4 w-4" /> 서류 보유 — 있다 / 없다
        </span>
        <span className="text-[12.5px] leading-snug text-ink-700">
          입소 시 받아 온 문서는 [있다]만 눌러 두세요 — 누르면 바로 저장되고 10-10·10-11 평가 지표(제공문서 동의)에 반영됩니다.
        </span>
        {!canEdit ? <span className="text-[12px] font-semibold text-warn-700">본인 담당 문서만 고칠 수 있습니다.</span> : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {PROVIDED_DOCS.map((d) => {
          const st = stateOf(d.key)
          return (
            <Card key={d.key}>
              <CardHead
                title={d.label}
                sub={d.short}
                icon={<Icon.doc />}
                right={<Badge tone={st === '제공' ? 'brand' : st === '필요시 안내' ? 'blue' : 'warn'}>{st === '제공' ? '있다' : st === '필요시 안내' ? '필요시' : '없다'}</Badge>}
              />
              <div className="space-y-2 p-3.5">
                <div className="rounded-lg bg-ink-50 px-2.5 py-2 text-[12px] leading-relaxed text-ink-700">{DOC_TEXTS[d.key].paras[0]}</div>
                <PresenceButtons
                  value={st === '제공' ? '있다' : '없다'}
                  onChange={(v) => setDocState(d.key, d.label, v === '있다' ? '제공' : '미작성')}
                  ariaLabel={`${d.label} 보유`}
                  size="md"
                  className="w-full [&>button]:flex-1"
                />
                {st === '필요시 안내' ? <div className="text-[11.5px] text-ink-600">예전 기록: 필요시 안내 — [있다]나 [없다]를 누르면 정리됩니다.</div> : null}
                <Btn size="sm" className="w-full" onClick={() => printDocOne(d.key)}>
                  <Icon.print className="h-3.5 w-3.5" /> 서식 출력
                </Btn>
              </div>
            </Card>
          )
        })}
      </div>

      <Banner tone="blue">
        <b>입소 계약서</b> 탭의 계약서가 서명까지 끝나면 입소 계약서 문서 상태가 자동으로 「있다」로 바뀝니다. 연명의료 결정제도는 입소 시 필수가 아니며
        필요 시 안내합니다.
      </Banner>
    </>
  )
}
