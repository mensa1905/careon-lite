import { useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Btn, Card, CardHead, Icon, Inp, Sel } from './ui'
import { cn } from '../lib/cn'
import type { NurseFile } from '../lib/types'
import { MultiAttach, attachListOf } from './MultiAttach'
import { PresenceButtons } from './DocPresence'
import { presenceOf, setPresence, type Presence } from '../lib/docPresence'
import type { AppState } from '../lib/types'

/* ────────────────────────────────────────────────────────────
 * 1-1-2 표준장기요양이용계획서·인정서 — 2026-12-02 두 칸으로 나눔
 *  ① 장기요양인정서      : 공단 발행 인정서 파일 + 인정번호·등급·인정기간
 *  ② 표준장기요양이용계획서 : 공단 발행 계획서 파일 + 급여종류·제공일정·핵심 내용
 *  · 파일 바이너리는 IndexedDB(careon_files)에 넣고 상태에는 참조만 남긴다 — 이미지는 줄여서, PDF는 800KB까지.
 * ──────────────────────────────────────────────────────────── */

const SERVICE_TYPES = ['시설급여(노인요양시설)', '시설급여(노인요양공동생활가정)', '단기보호', '방문요양', '방문목욕', '주·야간보호']

export function CertFilePanel({ rid }: { rid: string }) {
  const { state, update, setFlash } = useStore()
  const r = state.residents.find((x) => x.id === rid)
  /* 2026-12-11 — 인정서·표준이용계획서도 「있다/없다」 한 번으로 기록한다. 파일·인정정보는 선택 사항. */
  const setFlag = (slot: 'cert' | 'stdplan', title: string, v: Presence) => {
    update((d: AppState) => {
      setPresence(d, rid, slot, v)
    })
    setFlash(`${title} 서류를 「${v}」로 저장했습니다.`)
  }
  const rec = state.certDocs?.[rid] ?? {}
  const planFile = state.planDocs?.[rid]
  const [serviceType, setServiceType] = useState(rec.serviceType ?? '')
  const [summary, setSummary] = useState(rec.summary ?? '')
  const [num, setNum] = useState(r?.certNo ?? '')
  const [grade, setGrade] = useState(r?.grade ?? '')
  const [from, setFrom] = useState(r?.certFrom ?? '')
  const [to, setTo] = useState(r?.certTo ?? '')
  if (!r) return null

  /** ① 인정서 정보 — 인적 인정 정보는 residents 에, 파일은 certDocs 에 */
  const saveCert = () => {
    update((d) => {
      const res = d.residents.find((x) => x.id === rid)
      if (res) {
        res.certNo = num
        res.grade = grade
        res.certFrom = from
        res.certTo = to
      }
      d.certDocs = d.certDocs ?? {}
      d.certDocs[rid] = { ...(d.certDocs[rid] ?? {}), serviceType, summary }
    })
    setFlash('① 장기요양인정서 정보를 저장했습니다.')
  }

  /** ② 표준이용계획서 정보 */
  const savePlan = () => {
    update((d) => {
      d.certDocs = d.certDocs ?? {}
      d.certDocs[rid] = { ...(d.certDocs[rid] ?? {}), serviceType, summary }
    })
    setFlash('② 표준장기요양이용계획서 내용을 저장했습니다.')
  }

  const certKey = `cert|${rid}|cert`
  const planKey = `cert|${rid}|plan`
  /* 사진·파일 여러 장 — attachLists 우선, 예전 한 건짜리 저장값(certDocs·planDocs)도 첫 장으로 읽는다 */
  const certFile: NurseFile | undefined = rec.dataUrl
    ? { name: rec.name ?? '인정서', type: rec.type ?? 'image/jpeg', size: rec.size ?? 0, dataUrl: rec.dataUrl, at: rec.at ?? '' }
    : undefined
  const certList = attachListOf(state, certKey)
  const planList = attachListOf(state, planKey)
  const certFiles = certList.length ? certList : certFile ? [certFile] : []
  const planFiles = planList.length ? planList : planFile ? [planFile] : []

  const putFiles = (target: 'cert' | 'plan', next: NurseFile[]) => {
    const first = next[0]
    update((d) => {
      d.attachLists = d.attachLists ?? {}
      d.attachLists[target === 'cert' ? certKey : planKey] = next
      if (target === 'cert') {
        d.certDocs = d.certDocs ?? {}
        d.certDocs[rid] = first
          ? { ...(d.certDocs[rid] ?? {}), name: first.name, type: first.type, size: first.size, dataUrl: first.dataUrl, at: first.at }
          : { ...(d.certDocs[rid] ?? {}), name: undefined, type: undefined, size: undefined, dataUrl: undefined, at: undefined }
      } else if (first) {
        d.planDocs = d.planDocs ?? {}
        d.planDocs[rid] = first
      } else if (d.planDocs) {
        delete d.planDocs[rid]
      }
    })
    setFlash(`${next.length}장 첨부 상태로 저장했습니다.`)
  }

  return (
    <div className="mt-3 grid gap-3 xl:grid-cols-2">
      {/* ① 장기요양인정서 */}
      <Card>
        <CardHead
          title="① 장기요양인정서"
          sub="공단이 발행한 인정서 — 파일을 그대로 올려 두고 인정 정보를 입력합니다."
          icon={<Icon.doc />}
          right={<Badge tone={certFiles.length ? 'brand' : 'warn'}>{certFiles.length ? `${certFiles.length}장 등록됨` : '파일 없음'}</Badge>}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 bg-brand-50/40 px-3 py-2">
          <span className="text-[12.5px] font-extrabold text-ink-800">서류 보유 — 받아 왔으면 [있다]</span>
          <PresenceButtons value={presenceOf(state, r, 'cert')} onChange={(v) => setFlag('cert', '장기요양인정서', v)} ariaLabel="장기요양인정서 보유" size="sm" />
        </div>
        <div className="border-b border-ink-100 p-3">
          <MultiAttach storeKey={certKey} files={certFiles} onChange={(next) => putFiles('cert', next)} emptyLabel="① 인정서 파일 올리기" hint="사진 여러 장 · PDF 800KB까지 — 계속 추가할 수 있습니다 (선택)" />
        </div>
        <div className="grid gap-2 p-3 sm:grid-cols-2">
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">인정번호</span>
            <Inp value={num} onChange={setNum} placeholder="0000-00000" />
          </label>
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">장기요양등급</span>
            <Sel value={grade} onChange={setGrade} options={['1등급', '2등급', '3등급', '4등급', '5등급', '인지지원등급'].map((g) => ({ value: g, label: g }))} />
          </label>
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">인정기간 시작</span>
            <Inp type="date" value={from} onChange={setFrom} />
          </label>
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">인정기간 종료</span>
            <Inp type="date" value={to} onChange={setTo} />
          </label>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Btn variant="primary" onClick={saveCert}>
              <Icon.save className="h-4 w-4" /> ① 인정서 저장
            </Btn>
            <span className="text-[11.5px] text-ink-600">저장하면 1-1-2 본문·일괄 출력 1-1-2 장에 반영됩니다.</span>
          </div>
        </div>
      </Card>

      {/* ② 표준장기요양이용계획서 */}
      <Card>
        <CardHead
          title="② 표준장기요양이용계획서"
          sub="공단이 발행한 표준이용계획서 — 인정서와 따로 파일을 두고 급여종류·제공일정을 적습니다."
          icon={<Icon.doc />}
          right={<Badge tone={planFiles.length ? 'brand' : 'warn'}>{planFiles.length ? `${planFiles.length}장 등록됨` : '파일 없음'}</Badge>}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 bg-brand-50/40 px-3 py-2">
          <span className="text-[12.5px] font-extrabold text-ink-800">서류 보유 — 받아 왔으면 [있다]</span>
          <PresenceButtons value={presenceOf(state, r, 'stdplan')} onChange={(v) => setFlag('stdplan', '표준장기요양이용계획서', v)} ariaLabel="표준장기요양이용계획서 보유" size="sm" />
        </div>
        <div className="border-b border-ink-100 p-3">
          <MultiAttach storeKey={planKey} files={planFiles} onChange={(next) => putFiles('plan', next)} emptyLabel="② 표준이용계획서 파일 올리기" hint="사진 여러 장 · PDF 800KB까지 — 계속 추가할 수 있습니다 (선택)" />
        </div>
        <div className="grid gap-2 p-3">
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">급여종류</span>
            <Sel value={serviceType} onChange={setServiceType} options={[{ value: '', label: '선택' }, ...SERVICE_TYPES.map((s) => ({ value: s, label: s }))]} />
          </label>
          <label className="grid gap-[3px]">
            <span className="text-[11.5px] font-bold text-ink-700">표준이용계획 핵심 내용(제공일정·횟수 포함)</span>
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={3}
              placeholder="예) 주 5일 시설급여, 신체활동 지원 주 3회, 인지활동 프로그램 주 2회, 목욕 주 1회"
              className={cn('field min-h-[66px] resize-y text-[13px]')}
            />
          </label>
          <div className="flex items-center gap-2">
            <Btn variant="primary" onClick={savePlan}>
              <Icon.save className="h-4 w-4" /> ② 이용계획서 저장
            </Btn>
            <span className="text-[11.5px] text-ink-600">파일은 인정서와 별도로 보관됩니다.</span>
          </div>
        </div>
      </Card>
    </div>
  )
}
