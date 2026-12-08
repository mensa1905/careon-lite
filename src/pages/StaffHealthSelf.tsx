import { useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Badge, Banner, Btn, Card, CardHead, Icon, Inp, Pick } from '../components/ui'
import { SigImage, SignModal, signDocLink } from '../components/Signature'
import { MsdEditor, MsdPaper } from '../components/MsdForm'
import { SignTaskRequestButton } from '../components/SignTask'
import { downloadAttach, putAttach } from '../lib/fileStore'
import { rolesTextOf, hasRole } from '../lib/permissions'
import { fmtKo, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import type { EvalFile, MenuRecord } from '../lib/types'
import { staffVac } from '../lib/careStats'
import { msdHasPain, msdPainText, msdValues, parseMsd, stringifyMsd, withStaffPrefill, type MsdData } from '../lib/msd'

/* ────────────────────────────────────────────────────────────
 * 5-5 내 건강·근골격계 자가 문진 (직원 본인용)
 *  · 요양보호사·간호조무사·조리원 등 일반 직원이 7번 기초설정을 열지 않고도
 *    자기 건강검진 결과통보서(결핵 포함)를 첨부하고, 근골격계 증상조사표
 *    (공단서식 49)를 원본 그대로 클릭식 체크박스로 작성·서명한다.
 *  · 저장하면 m-8-8 기록에 바로 들어가 5번(직원건강관리) 판정·킥(health.musculo)과
 *    '전체 직원 N명 중 M명 완료' 집계에 즉시 반영된다.
 * ──────────────────────────────────────────────────────────── */

/** 5-5 ② 백신 접종 — 36번 지표와 같은 세 가지 */
const VAC_ROWS = [
  { k: 'flu', label: '독감(인플루엔자)' },
  { k: 'covid', label: '코로나19' },
  { k: 'etc', label: '기타' },
] as const

export function StaffHealthSelfPage() {
  const { state, update, setFlash, printDoc } = useStore()
  const me = state.staff.find((s) => s.id === state.session?.userId) ?? state.staff[0]
  const year = todayISO().slice(0, 4)
  const rows = state.records['m-8-8'] ?? []
  const rec = rows.find((r) => r.values.staff === me?.id && r.values.year === year) ?? rows.find((r) => r.values.staff === me?.id)
  const attachKey = `5-self:${me?.id ?? ''}`
  const files: EvalFile[] = state.evalAttach?.[attachKey] ?? []
  const sig = state.signatures?.[`staff:${me?.id}`]

  const [form, setForm] = useState(() => ({
    date: rec?.values.date ?? '',
    agency: rec?.values.agency ?? '',
    result: rec?.values.result ?? '',
    tb: rec?.values.tb ?? '',
    etc: rec?.values.musculoEtc ?? '',
    action: rec?.values.action ?? '',
  }))
  /* 근골격계 증상조사표 — 공단서식 49 원본 구조(1쪽 인적·작업 + 문항 1~5, 2쪽 6부위 × 6질문) */
  const [msd, setMsd] = useState<MsdData>(() => withStaffPrefill(parseMsd(rec?.values.musculoData), me ?? {}, rolesTextOf(me)))

  /* 5-5 ② 백신 접종 — 직원 1명·1년 1건(`staff-vaccine`). 36번 백신 접종률(직원)이 이 값을 읽는다 */
  const vacRec = (state.records['staff-vaccine'] ?? []).find((r) => r.values.staff === me?.id && r.values.year === year)
  const [vac, setVac] = useState(() => ({
    flu: vacRec?.values.flu ?? '',
    fluDate: vacRec?.values.fluDate ?? '',
    covid: vacRec?.values.covid ?? '',
    covidDate: vacRec?.values.covidDate ?? '',
    etc: vacRec?.values.etc ?? '',
    etcName: vacRec?.values.etcName ?? '',
    etcDate: vacRec?.values.etcDate ?? '',
    memo: vacRec?.values.memo ?? '',
  }))
  const [sigOpen, setSigOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const painText = msdPainText(msd)
  const hasPain = msdHasPain(msd)
  const musculo = hasPain ? '유소견' : '이상 없음'
  const sigAt = rec?.values.sigAt ?? ''

  /** 백신 한 칸 바꾸기 — 접종으로 찍으면 접종일 기본값을 오늘로 */
  const setVacField = (k: string, v: string) =>
    setVac((p) => {
      const next: Record<string, string> = { ...p, [k]: v }
      if (k === 'flu' || k === 'covid' || k === 'etc') {
        if (v === '접종' && !next[`${k}Date`]) next[`${k}Date`] = todayISO()
        if (v === '미접종') next[`${k}Date`] = ''
      }
      return next as typeof p
    })
  const vacState = (k: string) => (vac as Record<string, string>)[k] ?? ''
  const vacDate = (k: string) => (vac as Record<string, string>)[`${k}Date`] ?? ''
  const vacDone = VAC_ROWS.filter((v) => vacState(v.k) === '접종' || (!vacState(v.k) && !!vacDate(v.k))).length

  /* 관리자(대표·시설장) — 직원 접종 일괄 체크. 누르는 즉시 저장되어 36번에 반영된다 */
  const isManager = hasRole(me, '대표') || hasRole(me, '시설장')
  /* 5번 직원건강관리 — 근골격계 증상조사표(공단서식 49) 작성·서명 요청(관리자) */
  const msdDoc = {
    no: '5',
    title: `근골격계 증상조사표 작성 요청 (${year}년)`,
    form: 'msd' as const,
    screen: 'staff-health' as const,
    body: `근골격계질환 예방을 위한 증상조사표(공단서식 49)를 본인이 작성해 주세요.

· 대상 : 전 직원 (연 1회)
· 작성 : 이 요청을 열면 조사표 1쪽(인적·작업 기본, 문항 1~5)과 2쪽(통증 부위 6곳 × 6개 질문)이 그대로 나옵니다 — 네모 칸을 눌러 찍습니다.
· 제출 : 본인 서명 후 [본인 서명 후 제출]을 누르면 시설 결재함으로 전달됩니다.
· 확인 : 시설장 확인 후 최종 결재되면 5번 직원건강관리(연간관리현황)에 자동 반영됩니다.
· 통증이 있는 부위는 업무 조정·보건관리 상담으로 이어집니다.`,
  }
  const [bulkOpen, setBulkOpen] = useState(false)
  const bulkSet = (staffId: string, k: string, v: '접종' | '미접종') => {
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['staff-vaccine'] ?? []
      const i = list.findIndex((r) => r.values.staff === staffId && r.values.year === year)
      const base: MenuRecord = i >= 0 ? list[i] : { id: `vac${staffId}${year}`, values: { year, staff: staffId, flu: '', fluDate: '', covid: '', covidDate: '', etc: '', etcName: '', etcDate: '', memo: '', at: '', author: '' } }
      const next: MenuRecord = {
        ...base,
        values: {
          ...base.values,
          [k]: v,
          [`${k}Date`]: v === '접종' ? base.values[`${k}Date`] || todayISO() : '',
          at: todayISO(),
          author: me?.id ?? '',
        },
      }
      if (i >= 0) list[i] = next
      else list.unshift(next)
      d.records['staff-vaccine'] = list
    })
    setFlash(`${state.staff.find((s) => s.id === staffId)?.name ?? staffId} — ${VAC_ROWS.find((v) => v.k === k)?.label ?? k} ${v}로 저장했습니다.`)
  }

  const addPicked = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy(true)
    const rowsOut: EvalFile[] = []
    for (const f of Array.from(list).slice(0, 10)) {
      if (f.size > 20 * 1024 * 1024) continue
      let ref: string | undefined
      try {
        const dataUrl = await new Promise<string>((res, rej) => {
          const fr = new FileReader()
          fr.onload = () => res(String(fr.result))
          fr.onerror = () => rej(fr.error)
          fr.readAsDataURL(f)
        })
        const saved = await putAttach({ name: f.name, type: f.type || 'application/octet-stream', size: f.size, dataUrl, at: todayISO() })
        ref = saved.dataUrl?.startsWith('idb:') ? saved.dataUrl : undefined
      } catch {
        /* 읽지 못해도 이름은 남긴다 */
      }
      rowsOut.push({ name: f.name, date: todayISO(), size: f.size, type: f.type, ref })
    }
    setBusy(false)
    if (!rowsOut.length) {
      setFlash('20MB가 넘는 파일은 첨부할 수 없습니다.')
      return
    }
    update((d) => {
      d.evalAttach = d.evalAttach ?? {}
      d.evalAttach[attachKey] = [...rowsOut, ...(d.evalAttach[attachKey] ?? [])]
    })
    setFlash(`건강진단 결과통보서 ${rowsOut.length}건을 첨부했습니다 — 저장을 눌러 문진에 반영하세요.`)
  }

  const removeFile = (idx: number) => {
    update((d) => {
      d.evalAttach = d.evalAttach ?? {}
      d.evalAttach[attachKey] = (d.evalAttach[attachKey] ?? []).filter((_, i) => i !== idx)
    })
  }

  const save = () => {
    const at = fmtKo(todayISO())
    const by = me?.name ?? '직원'
    const values: Record<string, string> = {
      year,
      staff: me?.id ?? '',
      checkup: '실시',
      date: form.date || msd.date,
      agency: form.agency,
      result: form.result,
      tb: form.tb,
      ...msdValues(msd, {
        musculoEtc: form.etc,
        action: form.action || (hasPain ? '증상 부위 업무 조정·보건관리 상담 예정' : ''),
        files: files.map((f) => f.name).join(', '),
        sigAt: sigAt || (sig ? `${at} ${by}` : ''),
        memo: `자가 문진 ${at} · ${by}`,
      }),
    }
    const next: MenuRecord = rec ? { ...rec, values: { ...rec.values, ...values } } : { id: `hc${Date.now()}`, values }
    const vacValues: Record<string, string> = {
      year,
      staff: me?.id ?? '',
      flu: vac.flu,
      fluDate: vac.fluDate,
      covid: vac.covid,
      covidDate: vac.covidDate,
      etc: vac.etc,
      etcName: vac.etcName,
      etcDate: vac.etcDate,
      memo: vac.memo,
      at: todayISO(),
      author: me?.id ?? '',
    }
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['m-8-8'] ?? []
      const i = list.findIndex((r) => r.id === next.id)
      if (i >= 0) list[i] = next
      else list.unshift(next)
      d.records['m-8-8'] = list
      /* 백신 접종 — 같은 해 기록을 고치고, 없으면 새로 넣는다 */
      const vlist = d.records['staff-vaccine'] ?? []
      const vi = vlist.findIndex((r) => r.values.staff === vacValues.staff && r.values.year === vacValues.year)
      const vnext: MenuRecord = { id: vi >= 0 ? vlist[vi].id : `vac${Date.now()}`, values: vacValues }
      if (vi >= 0) vlist[vi] = vnext
      else vlist.unshift(vnext)
      d.records['staff-vaccine'] = vlist
    })
    setFlash(
      `자가 문진을 저장했습니다 — 5번 직원건강관리와 36번 백신 접종률에 바로 반영됩니다.${hasPain ? ` (근골격계 유소견: ${painText})` : ' (근골격계 이상 없음)'}`,
    )
  }

  const stat = useMemo(() => {
    const done = state.staff.filter((s) =>
      rows.some((r) => r.values.staff === s.id && r.values.year === year && r.values.checkup === '실시' && (r.values.musculo ?? '').trim()),
    ).length
    return { done, total: state.staff.length }
  }, [rows, state.staff, year])

  const print = () =>
    printDoc(
      <MsdPaper
        value={msd}
        orgName={state.orgInfo?.name ?? '아름다운요양원'}
        signerName={me?.name}
        signUrl={sig?.dataUrl}
        approverLine={`검진 ${form.date || '—'} · ${form.agency || '—'} · 판정 ${form.result || '—'} · 결핵 ${form.tb || '—'}`}
      />,
    )

  return (
    <>
      <PageHead
        no="5-5"
        title="내 건강·근골격계 자가 문진"
        desc="본인 건강진단 결과통보서(결핵 포함)를 첨부하고, 근골격계 증상조사표(공단서식 49)를 원본 그대로 직접 작성·서명합니다. 저장하면 5번 직원건강관리 판정에 바로 반영됩니다."
        actions={
          <>
            {isManager ? <SignTaskRequestButton doc={msdDoc} /> : null}
            <Btn size="sm" onClick={print} data-msd-print>
              <Icon.print className="h-3.5 w-3.5" /> 조사표 인쇄
            </Btn>
            <Badge tone={stat.done === stat.total ? 'brand' : 'warn'}>
              전체 직원 {stat.total}명 중 {stat.done}명 완료
            </Badge>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/50 px-3 py-2 text-[13px] text-ink-700">
        <span className="rounded bg-brand-600 px-1.5 py-[1px] text-[11px] font-extrabold text-white">본인 작성</span>
        <b>{me?.name}</b> · {rolesTextOf(me)} · {year}년
        {sig ? (
          <span className="inline-flex items-center gap-1 text-[12px] text-ink-700">
            <SigImage dataUrl={sig.dataUrl} height={22} label="내 서명" /> 등록된 내 서명으로 날인합니다
          </span>
        ) : (
          <span className="text-[12px] text-ink-700">아직 등록된 서명이 없습니다 — 아래 [서명 등록]에서 휴대폰으로 한 번 등록하세요</span>
        )}
      </div>

      {/* ① 근골격계 증상조사표 — 공단서식 49 (원본 그대로 클릭식) */}
      <Card>
        <CardHead
          title="① 근골격계 증상조사표 (공단서식 49)"
          sub="원본 서식 그대로 — 1쪽 인적·작업 기본과 문항 1~5, 2쪽 통증 부위 6곳 × 6개 질문을 네모 칸(□)을 눌러 찍습니다."
          icon={<Icon.check />}
          right={<Badge tone={hasPain ? 'warn' : 'brand'}>{hasPain ? `통증 ${painText}` : '통증 없음'}</Badge>}
        />
        <div className="p-3">
          <MsdEditor value={msd} onChange={setMsd} />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 bg-ink-50/60 px-3 py-2">
          <span className="text-[12px] text-ink-700">
            작성자 <b className="text-ink-800">{me?.name}</b> · {fmtKo(msd.date || todayISO())} · 근골격계 {musculo}
            {painText ? ` (${painText})` : ''}
          </span>
          <span className="inline-flex items-center gap-1 text-[12px] text-ink-700">
            본인 서명 <SigImage dataUrl={sig?.dataUrl} height={24} label="서명" />
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <Btn size="sm" onClick={print}>
              <Icon.print className="h-3.5 w-3.5" /> 인쇄
            </Btn>
            <Btn size="sm" variant="primary" onClick={save}>
              <Icon.save className="h-3.5 w-3.5" /> 저장
            </Btn>
          </span>
        </div>
      </Card>

      {/* 조치 기록 — 공단서식 49에는 없는 관리자 확인용 칸(5번 판정·비고에 남는다) */}
      <Card className="mt-3">
        <CardHead title="② 조치 기록 (관리자 확인용)" sub="공단서식 49에는 없는 칸입니다 — 5번 직원건강관리의 조치·비고로 남습니다." icon={<Icon.doc />} />
        <div className="grid gap-2 p-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-ink-700">특이사항</span>
            <textarea
              value={form.etc}
              onChange={(e) => setForm({ ...form, etc: e.target.value })}
              rows={3}
              placeholder="예: 허리 통증은 2024년부터, 2시간 이상 서 있으면 심해짐. 업무 조정 상담 희망."
              className="w-full rounded-lg border border-ink-200 px-2 py-1.5 text-[12.5px] leading-relaxed focus:border-brand-400 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] font-bold text-ink-700">요청·조치 (관리자 확인용)</span>
            <textarea
              value={form.action}
              onChange={(e) => setForm({ ...form, action: e.target.value })}
              rows={3}
              placeholder={hasPain ? '예: 중량물 들기 업무 조정, 보건관리자 상담 예약' : '해당 없음'}
              className="w-full rounded-lg border border-ink-200 px-2 py-1.5 text-[12.5px] leading-relaxed focus:border-brand-400 focus:outline-none"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 bg-ink-50/60 px-3 py-2">
          <span className="text-[12px] text-ink-700">이번 저장으로 5번 직원건강관리 상태 — <b className={hasPain ? 'text-warn-700' : 'text-brand-700'}>{musculo}</b></span>
          <Btn size="sm" variant="primary" className="ml-auto" onClick={save}>
            <Icon.save className="h-3.5 w-3.5" /> 저장
          </Btn>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-2 mt-3">
        {/* ③ 건강진단 결과통보서 */}
        <Card>
          <CardHead title="③ 건강진단 결과통보서(결핵 포함)" sub="근무 시작일까지 제출 — 공단 EDI 확인용" icon={<Icon.doc />} right={<Badge tone={files.length ? 'brand' : 'warn'}>첨부 {files.length}건</Badge>} />
          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2">
              <span className="text-[13px] font-bold text-ink-800">결과통보서 파일</span>
              <span className="text-[11.5px] text-ink-700">PDF·사진·스캔 무엇이든 (IndexedDB 보관)</span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                data-self-attach
                className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-[13px] font-bold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                <Icon.plus className="h-3.5 w-3.5" /> {busy ? '올리는 중…' : '파일 첨부'}
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  void addPicked(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>
            {files.length ? (
              <ul className="divide-y divide-ink-100 overflow-hidden rounded-lg border border-ink-200 bg-white">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 px-2 py-1.5 text-[12.5px]">
                    <Icon.doc className="h-3.5 w-3.5 shrink-0 text-ink-600" />
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink-800" title={f.name}>
                      {f.name}
                    </span>
                    <span className="num text-[11.5px] text-ink-600">{f.date.slice(5).replace('-', '.')}</span>
                    {f.ref ? (
                      <button
                        type="button"
                        onClick={() => void downloadAttach({ name: f.name, type: f.type ?? '', size: f.size ?? 0, dataUrl: f.ref ?? '', at: f.date })}
                        className="grid h-6 w-6 place-items-center rounded text-ink-600 hover:bg-ink-100 hover:text-ink-700"
                        title="내려받기"
                      >
                        <Icon.download className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    <button type="button" onClick={() => removeFile(i)} className="grid h-6 w-6 place-items-center rounded text-ink-500 hover:bg-danger-50 hover:text-danger-600" title="목록에서 빼기">
                      <Icon.close className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg bg-ink-50 px-2.5 py-2 text-[12px] leading-relaxed text-ink-700">
                건강진단 결과통보서에는 결핵(흉부 X선) 검사 결과가 함께 있어야 합니다. 파일을 올린 뒤 아래 검진일·판정을 적고 [저장]을 누르면 5번에 반영됩니다.
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[12px] font-bold text-ink-700">검진일</span>
                <Inp type="date" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-bold text-ink-700">검진기관</span>
                <Inp value={form.agency} onChange={(v) => setForm({ ...form, agency: v })} placeholder="예: ○○병원 건강검진센터" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-bold text-ink-700">검진 판정</span>
                <Pick
                  value={form.result}
                  ariaLabel="검진 판정"
                  size="sm"
                  onPick={(v) => setForm({ ...form, result: v })}
                  options={['정상', '유소견(일반)', '유소견(2차 검진 필요)'].map((v) => ({ value: v, label: v }))}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-bold text-ink-700">결핵 검사</span>
                <Pick
                  value={form.tb}
                  ariaLabel="결핵 검사"
                  size="sm"
                  onPick={(v) => setForm({ ...form, tb: v })}
                  options={['음성', '양성', '미실시'].map((v) => ({ value: v, label: v, tone: v === '미실시' ? 'off' : undefined }))}
                />
              </label>
            </div>
          </div>
        </Card>

        {/* ④ 서명 */}
        <Card>
          <CardHead title="④ 본인 전자서명" sub="문진 내용이 본인 것임을 서명으로 남깁니다" icon={<Icon.user />} right={<Badge tone={sig ? 'brand' : 'warn'}>{sig ? '등록됨' : '미등록'}</Badge>} />
          <div className="space-y-2 p-4">
            <SigImage dataUrl={sig?.dataUrl} height={54} label="본인 서명" />
            <div className="flex flex-wrap items-center gap-2">
              <Btn size="sm" onClick={() => setSigOpen(true)}>
                <Icon.pen className="h-3.5 w-3.5" /> {sig ? '다시 서명' : '서명 등록'}
              </Btn>
              <span className="text-[12px] text-ink-700">
                {sigAt ? `서명 반영 ${sigAt}` : sig ? '등록된 서명이 저장하면 함께 남습니다' : '등록된 서명이 없으면 저장해도 서명란은 비어 있습니다'}
              </span>
            </div>
            <div className="rounded-lg border border-ink-200 bg-ink-50/60 px-2.5 py-2 text-[11.5px] leading-relaxed text-ink-700">
              근골격계 증상조사표(공단서식 49)는 <b className="text-ink-700">본인이 직접 작성·서명</b>해야 인정됩니다. 서명 일시·기기(모바일 터치)는 전자서명 증빙에
              함께 남습니다.
            </div>
            <div className="rounded-lg bg-white px-2.5 py-1.5 text-[12px] text-ink-800 ring-1 ring-ink-200">
              지금 작성한 조사표는 <b className={hasPain ? 'text-warn-700' : 'text-brand-700'}>{musculo}</b>
              {painText ? ` (${painText})` : ''} — [저장]을 누르면 5번에 반영됩니다.
            </div>
          </div>
        </Card>
      </div>

      {/* ⑤ 백신 접종 — 36번 백신 접종률(직원)로 자동 집계 */}
      <Card className="mt-3">
        <div data-staff-vaccine>
        <CardHead
          title="⑤ 백신 접종 (독감 · 코로나19 · 기타)"
          sub="본인 또는 관리자가 접종 여부를 가로 버튼으로 찍고 접종일을 적습니다 — 저장하면 36번 백신 접종률(직원)에 바로 반영됩니다."
          icon={<Icon.check />}
          right={
            <Badge tone={vacDone ? 'brand' : 'warn'}>
              {vacDone}/{VAC_ROWS.length} 접종
            </Badge>
          }
        />
        <div className="divide-y divide-ink-100">
          {VAC_ROWS.map((v) => {
            const st = vacState(v.k)
            const date = vacDate(v.k)
            const on = st === '접종' || (!st && !!date)
            const no = st === '미접종'
            return (
              <div key={v.k} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2" data-vac={v.k}>
                <span className="w-[112px] shrink-0 text-[13.5px] font-bold text-ink-900">{v.label}</span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setVacField(v.k, '접종')}
                    aria-pressed={on}
                    className={cn('h-7 rounded-lg border px-2 text-[12px] font-bold transition', on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700')}
                  >
                    {on ? '✓ 접종' : '접종'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVacField(v.k, '미접종')}
                    aria-pressed={no}
                    className={cn('h-7 rounded-lg border px-2 text-[12px] font-bold transition', no ? 'border-danger-400 bg-danger-50 text-danger-700' : 'border-ink-200 bg-white text-ink-700')}
                  >
                    미접종
                  </button>
                </div>
                {on ? (
                  <label className="flex items-center gap-1 text-[11.5px] font-bold text-ink-600">
                    접종일
                    <Inp type="date" value={date} onChange={(x) => setVacField(`${v.k}Date`, x)} className="w-[132px]" />
                  </label>
                ) : null}
                {v.k === 'etc' && on ? (
                  <Inp
                    value={vac.etcName}
                    onChange={(x) => setVac((p) => ({ ...p, etcName: x }))}
                    placeholder="백신 이름(예: 폐렴구균·대상포진)"
                    className="w-[190px]"
                  />
                ) : null}
                {no ? <span className="text-[11.5px] text-ink-700">미접종 — 사유는 아래 비고에 적습니다</span> : null}
              </div>
            )
          })}
          <div className="px-3 py-2">
            <label className="block">
              <span className="mb-1 block text-[12px] font-bold text-ink-700">접종 메모(미접종 사유·증빙)</span>
              <textarea
                value={vac.memo}
                onChange={(e) => setVac({ ...vac, memo: e.target.value })}
                rows={2}
                placeholder="예: 10.16 보건소 접종 완료 / 미접종 — 개인 사정으로 다음 주 접종 예정"
                className="w-full rounded-lg border border-ink-200 px-2 py-1.5 text-[12.5px] leading-relaxed focus:border-brand-400 focus:outline-none"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 bg-ink-50/60 px-3 py-2 text-[11.5px] text-ink-700">
            <span>36번 백신 접종률 — 직원 {state.staff.length}명 중 접종 인원을 이 기록으로 셉니다</span>
            <span className="ml-auto font-bold text-amber-700">아래 [저장]을 눌러야 반영됩니다</span>
          </div>
        </div>
        </div>
      </Card>

      {/* 관리자 — 직원 접종 일괄 체크 (대표·시설장) */}
      {isManager ? (
        <Card className="mt-3">
          <CardHead
            title="관리자 — 직원 접종 일괄 체크"
            sub="직원 전원의 독감·코로나19·기타 접종을 한 표에서 찍으면 바로 저장되어 36번 백신 접종률에 반영됩니다."
            icon={<Icon.user />}
            right={
              <Btn size="sm" onClick={() => setBulkOpen((v) => !v)} aria-expanded={bulkOpen}>
                {bulkOpen ? '접기' : '열기'}
              </Btn>
            }
          />
          {bulkOpen ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-ink-50 text-[11.5px] text-ink-700">
                    <th className="w-[136px] border border-ink-200 px-2 py-1.5 text-left font-bold">직원</th>
                    {VAC_ROWS.map((v) => (
                      <th key={v.k} className="border border-ink-200 px-2 py-1.5 text-left font-bold">
                        {v.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.staff.map((st) => (
                    <tr key={st.id}>
                      <td className="border border-ink-200 px-2 py-1.5">
                        <div className="font-bold text-ink-900">{st.name}</div>
                        <div className="text-[11px] text-ink-600">{rolesTextOf(st)}</div>
                      </td>
                      {VAC_ROWS.map((v) => {
                        const cur = staffVac(state, st.id, year, v.k as 'flu')
                        const on = cur.state === '접종'
                        const no = cur.state === '미접종'
                        return (
                          <td key={v.k} className="border border-ink-200 px-2 py-1.5">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => bulkSet(st.id, v.k, '접종')}
                                aria-pressed={on}
                                className={cn('h-7 rounded-md border px-2 text-[11.5px] font-bold', on ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-700')}
                              >
                                {on ? '✓ 접종' : '접종'}
                              </button>
                              <button
                                type="button"
                                onClick={() => bulkSet(st.id, v.k, '미접종')}
                                aria-pressed={no}
                                className={cn('h-7 rounded-md border px-2 text-[11.5px] font-bold', no ? 'border-danger-400 bg-danger-50 text-danger-700' : 'border-ink-200 bg-white text-ink-700')}
                              >
                                미접종
                              </button>
                              {cur.date ? <span className="num text-[11px] text-ink-600">{cur.date.slice(5).replace('-', '.')}</span> : null}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>
      ) : null}

      <div className="mt-3">
        <Banner tone="blue">
          저장하면 <b>5번 직원건강관리</b>의 「전체 직원 {stat.total}명 중 {stat.done}명 완료」 집계와 근골격계 증상조사 킥(health.musculo)에 즉시 반영됩니다. 유소견자는
          업무 조정·치료 지원 결과를 <b>조치</b> 칸에 남겨 주세요. 서류 원본은 5번 [작성] 창의 파일 첨부로도 함께 보관됩니다.
        </Banner>
      </div>

      <SignModal
        open={sigOpen}
        onClose={() => setSigOpen(false)}
        title="본인 전자서명"
        sub={`${me?.name ?? ''} · 자가 문진 서명 (등록한 서명은 결재란·기록 서명란에도 함께 쓰입니다)`}
        link={signDocLink('staff-health', 'staff-health', `staff-health/${me?.id ?? ''}`)}
        signerName={me?.name ?? ''}
        signerRole={rolesTextOf(me)}
        doneLabel="서명 등록"
        onComplete={(dataUrl, meta) => {
          if (!dataUrl) return
          update((d) => {
            d.signatures[`staff:${me?.id}`] = {
              key: `staff:${me?.id}`,
              kind: 'staff',
              signerId: me?.id ?? '',
              signerName: me?.name ?? '',
              dataUrl,
              signedAt: meta.signedAt,
              device: meta.device,
            }
            const it = d.staff.find((x) => x.id === me?.id)
            if (it) it.signDone = true
          })
          setSigOpen(false)
          setFlash('본인 서명을 등록했습니다 — [저장]을 누르면 문진에 함께 남습니다.')
        }}
      />
    </>
  )
}
