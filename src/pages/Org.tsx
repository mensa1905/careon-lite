import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { TierDocsForScreen } from '../components/TierDocs'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Stat, Toast } from '../components/ui'
import { DocToolbar, Ro, useDocMode } from '../components/DocMode'
import { SealImg, SealSlot, SEAL_LABEL, type SealKind } from '../components/Seal'
import { PrintPage } from '../components/PrintDocs'
import { SEAL_COLORS, defaultDesign, sampleSeal, sealDataUrl, shrinkImage, type SealDesign } from '../data/seals'
import { access } from '../lib/permissions'
import type { FeeTable, OrgInfo, Seals } from '../lib/types'
import { cn } from '../lib/cn'
import { nowStamp } from '../lib/date'
import { SupportPanel } from '../components/Accounts'
import { activeOrgOf, orgCodeText, orgTypeShort } from '../lib/orgs'
import { askConfirm } from '../lib/askConfirm'
import { won } from '../data/fees'
import { ensureFeeTable, roomRateOf, tableBasis } from '../data/rateTable'

const KINDS: SealKind[] = ['org', 'rep', 'director']

/* ────────────────────────────────────────────────────────────
 * 7-1 기관정보 관리 — 기관 기본정보 + 직인·도장 등록
 *  · 등록한 직인·도장은 1-1 입소 계약서, 5-5·5-1 내부결재 3단,
 *    각종 기관 서식 PDF 인쇄의 날인 자리에 자동으로 찍힌다.
 * ──────────────────────────────────────────────────────────── */

export function OrgPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const [tab, setTab] = useState<'info' | 'seal' | 'support'>('info')
  const org1 = activeOrgOf(state)
  const canEdit = access(state, 'm-9-1').canWrite
  const org = useDocMode<OrgInfo>(state.orgInfo, (v) => update((d) => { d.orgInfo = v }), 'org')
  /* 상급침실료(1인실·2인실) — 7-2 수가설정과 같은 저장칸(state.feeTable.roomTypes)을 쓴다.
   *  한쪽에서 고쳐 저장하면 다른 쪽도 그대로 바뀐다. */
  const feeBase = useMemo(() => ensureFeeTable(state.feeTable), [state.feeTable])
  const fee = useDocMode<FeeTable>(feeBase, (v) => update((d) => { d.feeTable = { ...v, updatedAt: nowStamp() } }), 'fee-org')
  const canFee = access(state, 'm-9-3').canWrite
  const feeDays = Math.max(1, Math.round(Number(fee.doc.daysPerMonth) || 30))
  const seals = useDocMode<Seals>(state.seals, (v) => update((d) => { d.seals = v }), 'seals')
  const [busy, setBusy] = useState<SealKind | null>(null)
  const [gen, setGen] = useState<{ kind: SealKind; design: SealDesign }>(() => ({ kind: 'org', design: defaultDesign('org', state.orgInfo) }))

  const pickGen = (kind: SealKind) => setGen({ kind, design: defaultDesign(kind, state.orgInfo) })
  const patchGen = (p: Partial<SealDesign>) => setGen((g) => ({ ...g, design: { ...g.design, ...p } }))

  const registerGenerated = () => {
    if (!seals.editing) {
      setFlash('도장을 등록하려면 먼저 상단 [수정]을 눌러 주세요.')
      return
    }
    const kind = gen.kind
    seals.setDraft((d) => ({
      ...d,
      [kind]: { dataUrl: sealDataUrl(gen.design), name: `${SEAL_LABEL[kind]} (글자로 생성)`, updatedAt: nowStamp(), source: 'generated' as const },
    }))
    setFlash(`${SEAL_LABEL[kind]}을(를) 만들었습니다. [저장]을 누르면 인쇄 서식에 찍힙니다.`)
  }

  const autoAll = () => {
    if (!seals.editing) {
      setFlash('기본 도장을 만들려면 먼저 상단 [수정]을 눌러 주세요.')
      return
    }
    seals.setDraft((d) => {
      const next = { ...d }
      KINDS.forEach((k) => {
        next[k] = {
          dataUrl: sealDataUrl(defaultDesign(k, state.orgInfo)),
          name: `${SEAL_LABEL[k]} (기본값)`,
          updatedAt: nowStamp(),
          source: 'generated' as const,
        }
      })
      return next
    })
    setFlash('기관명·대표자·시설장 이름으로 기본 도장 3종을 만들었습니다. [저장]을 누르세요.')
  }

  const registered = useMemo(() => KINDS.filter((k) => seals.doc[k]), [seals.doc])

  const upload = async (kind: SealKind, file: File | null) => {
    if (!file) return
    setBusy(kind)
    try {
      const dataUrl = await shrinkImage(file)
      seals.setDraft((d) => ({
        ...d,
        [kind]: { dataUrl, name: file.name.replace(/\.[^.]+$/, ''), updatedAt: nowStamp(), source: 'upload' as const },
      }))
      setFlash(`${SEAL_LABEL[kind]} 이미지를 불러왔습니다. [저장]을 눌러 등록하세요.`)
    } catch (e) {
      setFlash(e instanceof Error ? e.message : '이미지를 불러오지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  const placeSample = (kind: SealKind) => {
    seals.setDraft((d) => ({ ...d, [kind]: sampleSeal(kind) }))
    setFlash(`${SEAL_LABEL[kind]} 샘플을 넣었습니다. [저장]을 누르면 등록됩니다.`)
  }

  const removeSeal = async (kind: SealKind) => {
    if (!await askConfirm(`${SEAL_LABEL[kind]}을(를) 삭제할까요? 저장하면 인쇄 날인에서도 빠집니다.`)) return
    seals.setDraft((d) => ({ ...d, [kind]: undefined }))
    setFlash('삭제했습니다. [저장]을 눌러 반영하세요.')
  }

  const printCheck = () =>
    printDoc(
      <PrintPage title="직인·도장 날인 확인" sub="등록된 직인·도장이 서식 하단 날인 자리에 이렇게 찍힙니다." seal={KINDS}>
        <table className="mt-2 w-full border-collapse text-[11px]">
          <tbody>
            <tr>
              <th className="w-[120px] border border-neutral-400 bg-neutral-100 px-2 py-1.5 text-left">등록 직인</th>
              <td className="border border-neutral-400 px-2 py-1.5">
                {KINDS.map((k) => (
                  <span key={k} className="mr-4 inline-flex items-center gap-1.5">
                    {seals.doc[k] ? <SealImg kind={k} size={26} /> : <span className="text-neutral-400">미등록</span>}
                    {SEAL_LABEL[k]}
                  </span>
                ))}
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-3 border border-neutral-400 p-3 text-[10.5px] leading-relaxed">
          위와 같이 「아름다운요양원」의 직인과 대표자·시설장 도장을 등록하였음을 확인합니다.
          <div className="mt-6 flex items-end justify-end gap-8 pb-2">
            <span>아름다운요양원장</span>
            <span className="inline-block h-[46px] w-[46px] border border-dashed border-neutral-300" />
          </div>
        </div>
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="7-1"
        title="기관정보 관리"
        desc="기관 기본정보와 인쇄 서식에 날인할 직인·도장을 등록하고, 본사(운영사) 원격 지원 동의·문의를 이 화면에서 관리합니다."
        actions={
          <>
            <Btn onClick={printCheck}>
              <Icon.print className="h-4 w-4" /> 날인 확인 출력
            </Btn>
          </>
        }
      />

      <TierDocsForScreen screen="m-9-1" />

      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-200 bg-white p-1.5">
        {(
          [
            ['info', '기관 정보'],
            ['seal', `직인·도장 (${registered.length}/3)`],
            ['support', '본사 지원 · 문의'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('tab', tab === k && 'tab-active')}>
            {label}
          </button>
        ))}
        <span className="ml-auto pr-1 text-[12.5px] text-ink-600">
          {org1 ? (
            <>
              지금 기관기호 <b className="text-ink-700">{org1.name}</b> · {orgTypeShort(org1.type)} ·{' '}
              <span className="num">{orgCodeText(org1.code)}</span>
            </>
          ) : (
            <>기관번호 {state.orgInfo.orgNo}</>
          )}{' '}
          · 정원 {state.orgInfo.capacity}
        </span>
      </div>

      {tab === 'support' ? (
        <SupportPanel />
      ) : tab === 'info' ? (
        <>
          <DocToolbar
            editing={org.editing}
            hasData
            onEdit={org.begin}
            onSave={() => {
              org.commit()
              setFlash('기관 정보를 저장했습니다.')
            }}
            onCancel={org.cancel}
            editable={canEdit}
            lockReason="기관 정보는 대표·시설장만 수정할 수 있습니다."
            meta={<span>최근 저장 {state.settings.lastSaved || '—'}</span>}
          />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
            <div className="space-y-4">
            <Card>
              <CardHead title="기관 기본정보" sub="공단 신고·계약서·내부 기안에 쓰는 값" icon={<Icon.home />} />
              <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="기관명" required>
                  {org.editing ? <Inp value={org.draft.name} onChange={(v) => org.patch({ name: v })} /> : <Ro value={org.doc.name} />}
                </Field>
                <Field label="장기요양기관번호" hint="가상 번호입니다.">
                  {org.editing ? <Inp value={org.draft.orgNo} onChange={(v) => org.patch({ orgNo: v })} maxLength={11} /> : <Ro value={org.doc.orgNo} className="num" />}
                </Field>
                <Field label="사업자등록번호">
                  {org.editing ? <Inp value={org.draft.bizNo} onChange={(v) => org.patch({ bizNo: v })} /> : <Ro value={org.doc.bizNo} className="num" />}
                </Field>
                <Field label="대표자">
                  {org.editing ? <Inp value={org.draft.ceo} onChange={(v) => org.patch({ ceo: v })} /> : <Ro value={org.doc.ceo} />}
                </Field>
                <Field label="시설장">
                  {org.editing ? <Inp value={org.draft.director} onChange={(v) => org.patch({ director: v })} /> : <Ro value={org.doc.director} />}
                </Field>
                <Field label="개원일">
                  {org.editing ? <Inp type="date" value={org.draft.openDate} onChange={(v) => org.patch({ openDate: v })} /> : <Ro value={org.doc.openDate} className="num" />}
                </Field>
                <Field label="주소" className="sm:col-span-2">
                  {org.editing ? <Inp value={org.draft.address} onChange={(v) => org.patch({ address: v })} /> : <Ro value={org.doc.address} />}
                </Field>
                <Field label="홈페이지">
                  {org.editing ? <Inp value={org.draft.homepage} onChange={(v) => org.patch({ homepage: v })} /> : <Ro value={org.doc.homepage} />}
                </Field>
                <Field label="전화">
                  {org.editing ? <Inp value={org.draft.phone} onChange={(v) => org.patch({ phone: v })} /> : <Ro value={org.doc.phone} className="num" />}
                </Field>
                <Field label="팩스">
                  {org.editing ? <Inp value={org.draft.fax} onChange={(v) => org.patch({ fax: v })} /> : <Ro value={org.doc.fax} className="num" />}
                </Field>
                <Field label="정원·인력">
                  {org.editing ? <Inp value={org.draft.capacity} onChange={(v) => org.patch({ capacity: v })} /> : <Ro value={org.doc.capacity} />}
                </Field>
                <Field label="비고" className="sm:col-span-2 lg:col-span-3">
                  {org.editing ? <Inp value={org.draft.memo} onChange={(v) => org.patch({ memo: v })} /> : <Ro value={org.doc.memo} />}
                </Field>
              </div>
            </Card>

            {/* ── 상급침실료 — 7-2 수가설정과 같은 칸을 본다 ───────────────── */}
            <Card>
              <CardHead
                title="상급침실료 (1인실·2인실)"
                sub="호실(7-3)의 인실 구분에 따라 어르신 본인부담에 붙는 1일 비용 — 7-2 수가설정과 같은 값입니다"
                icon={<Icon.home />}
                right={
                  <span className="flex items-center gap-1.5">
                    <Badge tone="gray">{fee.doc.year ?? 2027}년</Badge>
                    {fee.editing ? (
                      <>
                        <Btn size="xs" variant="primary" onClick={() => { fee.commit(); setFlash('상급침실료를 저장했습니다. 7-2 수가설정·1-1 호실·6-1 계산기·6번 청구에 같은 값으로 반영됩니다.') }}>
                          저장
                        </Btn>
                        <Btn size="xs" onClick={fee.cancel}>취소</Btn>
                      </>
                    ) : (
                      <Btn size="xs" onClick={fee.begin} disabled={!canFee} title={canFee ? '상급침실료 수정' : '대표·시설장만 수정할 수 있습니다'}>수정</Btn>
                    )}
                  </span>
                }
              />
              <div className="p-3">
                <div className="overflow-x-auto">
                  <table className="grid-table min-w-[420px]">
                    <thead>
                      <tr>
                        <th className="w-[150px]">인실 구분</th>
                        <th className="w-[150px] text-right">1일 비용</th>
                        <th className="text-right">월 환산({feeDays}일)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {['다인실', '2인실', '1인실'].map((type) => {
                        const i = fee.doc.roomTypes.findIndex((r) => r.name === type)
                        const rate = roomRateOf(fee.doc, type)
                        const label = type === '다인실' ? '일반실(다인실)' : type
                        return (
                          <tr key={type}>
                            <td className="font-semibold text-ink-900">{label}</td>
                            <td className="text-right">
                              {fee.editing && i >= 0 ? (
                                <span className="inline-flex items-center gap-1">
                                  <Inp
                                    value={String(fee.draft.roomTypes[i].daily)}
                                    onChange={(v) => fee.setDraft((d) => ({
                                      ...d,
                                      roomTypes: d.roomTypes.map((r, j) => (j === i ? { ...r, daily: Number(String(v).replace(/[^\d]/g, '')) || 0 } : r)),
                                    }))}
                                    inputMode="numeric"
                                    ariaLabel={`${label} 1일 비용`}
                                    className="w-[104px] text-right"
                                  />
                                  <span className="text-[12.5px] font-semibold text-ink-600">원</span>
                                </span>
                              ) : (
                                <b className={cn('num text-[13px]', rate ? 'text-ink-900' : 'text-ink-500')}>{won(rate)}</b>
                              )}
                            </td>
                            <td className={cn('num text-right text-[13px]', rate ? 'text-ink-700' : 'text-ink-500')}>{won(rate * feeDays)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-ink-600">
                  {tableBasis(fee.doc)} · 일반실(다인실)은 0원이 보통입니다. 이 값은 7-2 수가설정·③ 상급침실료와 같은 칸이라,
                  어느 화면에서 고쳐 저장해도 1-1 호실 배정 · 6-1 간편계산기 · 6번 본인부담금 ⑤에 바로 함께 쓰입니다.
                </p>
              </div>
            </Card>
            </div>

            <div className="space-y-4">
              <Card>
                <CardHead title="날인 자동 적용" sub="등록한 직인은 인쇄물에 자동" icon={<Icon.check />} />
                <div className="space-y-2 p-4 text-[13px] leading-relaxed text-ink-800">
                  {[
                    ['1-1 입소 계약서', '장기요양급여 이용계약서 계약 당사자 날인', () => go('basic')],
                    ['5-5 회의록', '운영위원회 회의록·결과 보고 기안', () => go('m-8-5')],
                    ['5-2 프로그램', '계획 기안문·실행 결과·결과 보고 3단', () => go('progRec')],
                    ['7-1 계산기', '본인부담금 산출 내역서', () => go('m-7-10')],
                  ].map(([name, desc, fn]) => (
                    <button
                      key={String(name)}
                      onClick={fn as () => void}
                      className="flex w-full items-start gap-2 rounded-lg border border-ink-100 px-2.5 py-2 text-left transition hover:border-brand-300 hover:bg-brand-50/40"
                    >
                      <Icon.doc className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                      <span>
                        <b className="text-ink-800">{String(name)}</b>
                        <span className="mt-0.5 block text-[12px] text-ink-600">{String(desc)}</span>
                      </span>
                    </button>
                  ))}
                  <p className="rounded-lg bg-ink-50 px-2.5 py-2 text-[12px] text-ink-700">
                    직인·도장이 등록되지 않은 서식은 날인 자리를 비워 두고 「직인 미등록」 안내만 표시합니다.
                  </p>
                </div>
              </Card>
              <Card>
                <CardHead title="등록 현황" icon={<Icon.check />} />
                <div className="grid grid-cols-3 gap-2 p-4">
                  {KINDS.map((k) => (
                    <div key={k} className="rounded-xl border border-ink-100 px-2 py-2.5 text-center">
                      <div className="mx-auto grid h-[52px] place-items-center">
                        {state.seals[k] ? <SealImg kind={k} size={46} /> : <span className="text-[11px] text-ink-500">미등록</span>}
                      </div>
                      <div className="mt-1 text-[11.5px] font-semibold text-ink-700">{SEAL_LABEL[k]}</div>
                      <Badge tone={state.seals[k] ? 'brand' : 'warn'} className="mt-1">
                        {state.seals[k] ? (state.seals[k]!.source === 'sample' ? '샘플' : '등록') : '없음'}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        </>
      ) : (
        <>
          <DocToolbar
            editing={seals.editing}
            hasData={registered.length > 0}
            onEdit={seals.begin}
            onSave={() => {
              seals.commit()
              setFlash('직인·도장을 저장했습니다. 인쇄 서식 날인 자리에 바로 반영됩니다.')
            }}
            onCancel={seals.cancel}
            editable={canEdit}
            lockReason="직인·도장은 대표·시설장만 등록할 수 있습니다."
            meta={seals.dirty && seals.editing ? <span className="font-semibold text-warn-700">저장하지 않은 변경</span> : <span>최근 저장 {state.settings.lastSaved || '—'}</span>}
          />

          <Banner tone="blue">
            PNG·JPG·SVG 파일을 올려 주세요. 배경이 투명한 PNG를 권장합니다(흰 배경이면 사각 테두리가 함께 찍힙니다). 등록한 이미지는 이 브라우저에만
            저장되는 시제품 기준입니다.
          </Banner>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            {KINDS.map((kind) => {
              const seal = seals.doc[kind]
              return (
                <Card key={kind}>
                  <CardHead
                    title={SEAL_LABEL[kind]}
                    sub={seal ? (seal.source === 'sample' ? '샘플 이미지' : seal.name) : '아직 등록하지 않음'}
                    icon={<Icon.check />}
                    right={seal ? <Badge tone={seal.source === 'sample' ? 'warn' : 'brand'}>{seal.source === 'sample' ? '샘플' : seal.source === 'generated' ? '자동 생성' : '등록됨'}</Badge> : <Badge tone="gray">미등록</Badge>}
                  />
                  <div className="p-4">
                    <div className="relative grid h-[190px] place-items-center rounded-xl border border-dashed border-ink-200 bg-[linear-gradient(45deg,#f8fafc_25%,transparent_25%,transparent_50%,#f8fafc_50%,#f8fafc_75%,transparent_75%)] bg-[length:14px_14px]">
                      {seal ? (
                        <SealImg kind={kind} size={132} />
                      ) : (
                        <div className="text-center text-[13px] text-ink-600">
                          <Icon.doc className="mx-auto h-7 w-7 text-ink-500" />
                          <div className="mt-1.5">등록된 {SEAL_LABEL[kind]}이 없습니다.</div>
                        </div>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[12px] text-ink-600">
                      <span>{seal?.updatedAt || '—'}</span>
                      <span>{seal ? (seal.source === 'upload' ? '업로드' : seal.source === 'generated' ? '글자로 생성' : '샘플') : ''}</span>
                    </div>

                    {seals.editing ? (
                      <div className="mt-2 grid gap-1.5">
                        <label
                          className={cn(
                            'flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-brand-300 bg-brand-50 px-3 py-2 text-[13.5px] font-bold text-brand-700 transition hover:bg-brand-100',
                            busy === kind && 'pointer-events-none opacity-60',
                          )}
                        >
                          <Icon.plus className="h-4 w-4" />
                          {seal ? '이미지 교체' : '이미지 등록'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/svg+xml"
                            className="hidden"
                            onChange={(e) => {
                              void upload(kind, e.target.files?.[0] ?? null)
                              e.target.value = ''
                            }}
                          />
                        </label>
                        <div className="flex gap-1.5">
                          <Btn size="sm" className="flex-1" onClick={() => placeSample(kind)}>
                            샘플 넣기
                          </Btn>
                          <Btn size="sm" variant="danger" className="flex-1" onClick={() => removeSeal(kind)} disabled={!seal}>
                            삭제
                          </Btn>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 rounded-lg bg-ink-50 px-2.5 py-2 text-[12px] text-ink-700">
                        {seal ? '교체·삭제하려면 상단 [수정]을 누르세요.' : '상단 [수정]을 누르면 이미지를 등록할 수 있습니다.'}
                      </p>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>

          <Card className="mt-3">
            <CardHead
              title="도장 만들기"
              sub="스캔한 이미지가 없어도 글자만 넣으면 인쇄용 도장을 만들어 등록합니다"
              icon={<Icon.plus />}
              right={<Badge tone="blue">글자로 자동 생성</Badge>}
            />
            <div className="grid gap-3 p-4 lg:grid-cols-[220px_minmax(0,1fr)]">
              <div>
                <div className="grid h-[190px] place-items-center rounded-xl border border-dashed border-ink-200 bg-[linear-gradient(45deg,#f8fafc_25%,transparent_25%,transparent_50%,#f8fafc_50%,#f8fafc_75%,transparent_75%)] bg-[length:14px_14px]">
                  <img src={sealDataUrl(gen.design)} alt="만든 도장 미리보기" style={{ height: 148, width: 148, objectFit: 'contain' }} draggable={false} />
                </div>
                <div className="mt-1.5 text-center text-[12px] text-ink-600">
                  {SEAL_LABEL[gen.kind]} · {gen.design.shape} · 미리보기
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-[58px] shrink-0 text-[12.5px] font-bold text-ink-700">등록 대상</span>
                  {KINDS.map((k) => (
                    <button
                      key={k}
                      onClick={() => pickGen(k)}
                      className={cn(
                        'rounded-md border px-2 py-1 text-[12.5px] font-semibold transition',
                        gen.kind === k ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                      )}
                    >
                      {SEAL_LABEL[k]}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-[58px] shrink-0 text-[12.5px] font-bold text-ink-700">모양</span>
                  {(['원형', '사각'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => patchGen({ shape: s })}
                      className={cn(
                        'rounded-md border px-2 py-1 text-[12.5px] font-semibold transition',
                        gen.design.shape === s ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                      )}
                    >
                      {s}
                    </button>
                  ))}
                  <span className="ml-2 w-[34px] shrink-0 text-[12.5px] font-bold text-ink-700">색</span>
                  {SEAL_COLORS.map((c) => (
                    <button
                      key={c.value}
                      onClick={() => patchGen({ color: c.value })}
                      title={c.label}
                      aria-label={c.label}
                      className={cn(
                        'h-6 w-6 rounded-full border-2 transition',
                        gen.design.color === c.value ? 'border-brand-500 ring-2 ring-brand-200' : 'border-white ring-1 ring-ink-200',
                      )}
                      style={{ background: c.value }}
                    />
                  ))}
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-0.5 block text-[12px] font-semibold text-ink-700">위 글자(기관명)</span>
                    <Inp value={gen.design.top} onChange={(v) => patchGen({ top: v })} maxLength={16} placeholder="아름다운요양원" className="px-2 py-1.5 text-[13px]" />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[12px] font-semibold text-ink-700">가운데 글자</span>
                    <Inp value={gen.design.center} onChange={(v) => patchGen({ center: v })} maxLength={8} placeholder="직인" className="px-2 py-1.5 text-[13px]" />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[12px] font-semibold text-ink-700">아래 글자(이름)</span>
                    <Inp value={gen.design.bottom} onChange={(v) => patchGen({ bottom: v })} maxLength={10} placeholder="대표1" className="px-2 py-1.5 text-[13px]" />
                  </label>
                </div>
                <p className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-700">
                  위 글자는 7-1 기관 정보의 기관명·대표자·시설장 값을 기본으로 채웁니다. 등록 대상·모양을 바꾸면 그 기준으로 다시 채워집니다.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Btn variant="primary" size="sm" onClick={registerGenerated}>
                    <Icon.check className="h-3.5 w-3.5" /> 이 도장 등록
                  </Btn>
                  <Btn size="sm" onClick={autoAll}>
                    <Icon.sparkle className="h-3.5 w-3.5" /> 기본 도장 3종 자동 생성
                  </Btn>
                  {!seals.editing ? <span className="self-center text-[12px] text-ink-600">등록하려면 상단 [수정]을 누르세요.</span> : null}
                </div>
              </div>
            </div>
          </Card>

          <Card className="mt-3">
            <CardHead title="서식 적용 미리보기" sub="계약서·기안문 날인 자리" icon={<Icon.doc />} />
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <div className="rounded-xl border border-ink-200 bg-white p-4">
                <div className="text-center text-[13.5px] font-bold text-ink-800">장기요양급여 이용계약서</div>
                <div className="mt-4 flex items-end justify-between text-[12px] text-ink-700">
                  <div>
                    <div>수급자 박종수 (서명)</div>
                    <div className="mt-3">보호자 박지훈 (서명)</div>
                  </div>
                  <SealSlot kind="org" label="아름다운요양원장" />
                </div>
              </div>
              <div className="rounded-xl border border-ink-200 bg-white p-4">
                <div className="text-center text-[13.5px] font-bold text-ink-800">운영위원회 결과 보고</div>
                <div className="mt-4 text-right text-[12px] text-ink-700">
                  <div>아름다운요양원장</div>
                  <div className="mt-1 flex justify-end gap-1">
                    <SealSlot kind="org" size={44} label="직인" />
                    <SealSlot kind="rep" size={44} label="대표자" />
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </>
      )}

      <Toast msg="" />
    </>
  )
}
