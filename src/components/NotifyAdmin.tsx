import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick } from './ui'
import { cn } from '../lib/cn'
import { todayISO } from '../lib/date'
import type { MenuRecord } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 알림 발송 관리자 — 보호자·직원에게 보내는 알림의 발송 이력과 수동 발송
 *  · 홈 알림센터(운영사 공지)와 별개로, 이 기관이 보호자·직원에게 보내는 알림을 모은다.
 *  · 정적 시제품이라 실제 문자·카카오 발송은 하지 않고, 보내는 흐름과 이력만 남긴다
 *    (상태에 '발송 완료(시뮬레이션)'으로 표시).
 *  · 기록은 records['notify-out'] 한 줄씩 — 수급자·기관·연락처는 가상 이름(김영수·김상현 등)이다.
 * ──────────────────────────────────────────────────────────── */

type Target = '보호자' | '직원' | '보호자+직원'
type Channel = '앱 알림' | '문자(SMS)' | '카카오 알림톡'

const TARGETS: Target[] = ['보호자', '직원', '보호자+직원']
const CHANNELS: Channel[] = ['앱 알림', '문자(SMS)', '카카오 알림톡']
const STORE = 'notify-out'

const CHANNEL_TONE: Record<string, string> = {
  '앱 알림': 'border-brand-200 bg-brand-50 text-brand-700',
  '문자(SMS)': 'border-blue-200 bg-blue-50 text-blue-700',
  '카카오 알림톡': 'border-warn-200 bg-warn-50 text-warn-700',
}

/** 기본 발송 이력 — 저장본이 비어 있어도 관리자 화면이 비어 보이지 않게 하는 가상 예시 */
const DEMO: { id: string; values: Record<string, string> }[] = [
  {
    id: 'demo-out-1',
    values: {
      date: todayISO(),
      time: '09:10',
      target: '보호자',
      channel: '문자(SMS)',
      title: '[아름다운요양원] 12월 본인부담금 청구 안내',
      body: '12월 본인부담금 청구서를 발송했습니다. 납부 기한은 12월 25일이며, 자동이체 신청은 사무실로 문의해 주세요.',
      count: '9',
      status: '발송 완료(시뮬레이션)',
      kind: '자동',
    },
  },
  {
    id: 'demo-out-2',
    values: {
      date: todayISO(),
      time: '08:40',
      target: '직원',
      channel: '앱 알림',
      title: '오늘 오후 프로그램 진행 인력 확인',
      body: '14:00 인지 활동 프로그램 진행 인력을 확인해 주세요. 부재 시 시설장에게 알려 주세요.',
      count: '6',
      status: '발송 완료(시뮬레이션)',
      kind: '수동',
    },
  },
  {
    id: 'demo-out-3',
    values: {
      date: todayISO(),
      time: '07:55',
      target: '보호자',
      channel: '카카오 알림톡',
      title: '박종수 생신 축하 안내',
      body: '오늘은 박종수 님의 생신입니다. 시설에서 작은 생신상을 준비했습니다. 보호자님의 따뜻한 마음 전해 주세요.',
      count: '1',
      status: '발송 완료(시뮬레이션)',
      kind: '자동',
    },
  },
  {
    id: 'demo-out-4',
    values: {
      date: '2026-12-01',
      time: '16:20',
      target: '보호자+직원',
      channel: '앱 알림',
      title: '동절기 면회 시간 변경 안내',
      body: '12월 1일부터 면회 시간이 10:00~17:00로 변경됩니다. 방문 전 발열 확인과 손소독에 협조해 주세요.',
      count: '15',
      status: '발송 완료(시뮬레이션)',
      kind: '수동',
    },
  },
]

export function NotifyAdmin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, update, setFlash } = useStore()
  const [tab, setTab] = useState<'list' | 'new'>('list')
  const [q, setQ] = useState('')
  const [fTarget, setFTarget] = useState<'전체' | Target>('전체')
  const [form, setForm] = useState<{ target: Target; channel: Channel; title: string; body: string; when: '지금' | '예약' }>({
    target: '보호자',
    channel: '앱 알림',
    title: '',
    body: '',
    when: '지금',
  })

  const stored = state.records?.[STORE] ?? []
  const rows = useMemo(() => {
    const list = [...stored, ...DEMO.filter((d) => !stored.some((s) => s.id === d.id))]
    return list
      .filter((r) => (fTarget === '전체' ? true : r.values.target === fTarget))
      .filter((r) => (q.trim() ? JSON.stringify(r.values).includes(q.trim()) : true))
      .sort((a, b) => `${b.values.date}${b.values.time ?? ''}`.localeCompare(`${a.values.date}${a.values.time ?? ''}`))
  }, [stored, fTarget, q])

  const guardians = state.residents.filter((r) => r.status !== '퇴소' && r.guardian?.name)
  const staff = state.staff.filter((s) => !s.locked)
  const countOf = (t: Target) => (t === '보호자' ? guardians.length : t === '직원' ? staff.length : guardians.length + staff.length)
  const monthSent = rows.filter((r) => (r.values.date ?? '').startsWith(todayISO().slice(0, 7))).length
  const sentPeople = rows
    .filter((r) => (r.values.status ?? '').includes('발송 완료'))
    .reduce((a, r) => a + Number(r.values.count || 0), 0)

  const send = () => {
    if (!form.title.trim() || !form.body.trim()) {
      setFlash('제목과 내용을 적어 주세요.')
      return
    }
    const now = new Date()
    const rec: MenuRecord = {
      id: `out-${now.getTime()}`,
      values: {
        date: todayISO(),
        time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        target: form.target,
        channel: form.channel,
        title: form.title,
        body: form.body,
        count: String(countOf(form.target)),
        status: '발송 완료(시뮬레이션)',
        kind: '수동',
        by: state.session?.userId ?? '직1',
      },
    }
    update((d) => {
      d.records = d.records ?? {}
      d.records[STORE] = [rec, ...(d.records[STORE] ?? [])]
    })
    setForm((f) => ({ ...f, title: '', body: '' }))
    setTab('list')
    setFlash(`${form.target} ${countOf(form.target)}명에게 ${form.channel} 발송을 기록했습니다. (실제 발송 없음)` )
  }

  const remove = async (r: MenuRecord) => {
    if (r.id.startsWith('demo-')) {
      setFlash('기본 예시 이력은 지울 수 없습니다. 새로 보낸 기록만 지울 수 있습니다.')
      return
    }
    if (!await askConfirm(`「${r.values.title}」 발송 기록을 지울까요?`)) return
    update((d) => {
      d.records[STORE] = (d.records[STORE] ?? []).filter((x) => x.id !== r.id)
    })
    setFlash('발송 기록을 지웠습니다.')
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="알림 발송 관리"
      sub="보호자·직원에게 보내는 알림의 발송 이력과 수동 발송 — 시제품은 실제 문자·카카오 발송 없이 이력만 남깁니다."
      footer={<Btn onClick={onClose}>닫기</Btn>}
    >
      <div className="mb-3 grid grid-cols-3 gap-2">
        {[
          ['이번 달 발송', `${monthSent}건`],
          ['받은 인원', `${sentPeople}명`],
          ['보호자·직원', `${guardians.length}+${staff.length}명`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-ink-200 bg-ink-50/50 px-3 py-2">
            <div className="text-[11.5px] font-semibold text-ink-600">{k}</div>
            <div className="num mt-0.5 text-[16px] font-extrabold text-ink-800">{v}</div>
          </div>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
        <button onClick={() => setTab('list')} className={cn('tab', tab === 'list' && 'tab-active')}>
          발송 내역 <span className="num ml-1 text-[11.5px] text-ink-600">{rows.length}</span>
        </button>
        <button onClick={() => setTab('new')} className={cn('tab', tab === 'new' && 'tab-active')}>
          새 발송
        </button>
        {tab === 'list' ? (
          <div className="relative ml-auto">
            <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="제목·내용 조회"
              className="w-[168px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
            />
          </div>
        ) : null}
      </div>

      {tab === 'list' ? (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-1">
            {(['전체', ...TARGETS] as const).map((t) => (
              <button
                key={t}
                onClick={() => setFTarget(t as '전체' | Target)}
                className={cn(
                  'rounded-md border px-2 py-[3px] text-[12px] font-semibold transition',
                  fTarget === t ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-300',
                )}
              >
                {t}
              </button>
            ))}
          </div>
          <Card>
            <CardHead title={`발송 내역 ${rows.length}건`} sub="최근 발송 순 · 예시 이력은 '예시' 표시" icon={<Icon.bell />} />
            <div className="divide-y divide-ink-100">
              {rows.map((r) => (
                <div key={r.id} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn('rounded-[4px] border px-1.5 py-[1px] text-[11px] font-bold', CHANNEL_TONE[r.values.channel] ?? 'border-ink-200 bg-white text-ink-700')}>
                      {r.values.channel}
                    </span>
                    <Badge tone="gray">{r.values.target}</Badge>
                    {r.values.kind === '자동' ? <Badge tone="blue">자동</Badge> : null}
                    {r.id.startsWith('demo-') ? <Badge tone="warn">예시</Badge> : null}
                    <span className="num ml-auto text-[11.5px] text-ink-600">
                      {r.values.date} {r.values.time ?? ''}
                    </span>
                  </div>
                  <div className="mt-1 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-bold text-ink-900">{r.values.title}</div>
                      <div className="mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-700">{r.values.body}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-600">
                        <span>수신 {r.values.count ?? '—'}명</span>
                        <span>· {r.values.status}</span>
                        {r.values.by ? <span>· 보낸 사람 {state.staff.find((s) => s.id === r.values.by)?.name ?? r.values.by}</span> : null}
                      </div>
                    </div>
                    {!r.id.startsWith('demo-') ? (
                      <Btn size="xs" variant="danger" onClick={() => remove(r)}>
                        삭제
                      </Btn>
                    ) : null}
                  </div>
                </div>
              ))}
              {!rows.length ? <div className="px-3 py-8 text-center text-[13px] text-ink-600">조건에 맞는 발송 내역이 없습니다.</div> : null}
            </div>
          </Card>
        </>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
          <Card>
            <CardHead title="새 알림 발송" sub="보호자·직원에게 보낼 내용을 적고 발송을 기록합니다." icon={<Icon.plus />} />
            <div className="grid gap-3 p-4">
              <Field label="받는 사람">
                <Pick value={form.target} ariaLabel="받는 사람" onPick={(v) => setForm((f) => ({ ...f, target: v as Target }))} options={TARGETS.map((t) => ({ value: t, label: `${t} (${countOf(t)}명)` }))} />
              </Field>
              <Field label="보내는 방법">
                <Pick value={form.channel} ariaLabel="보내는 방법" onPick={(v) => setForm((f) => ({ ...f, channel: v as Channel }))} options={CHANNELS.map((c) => ({ value: c, label: c }))} />
              </Field>
              <Field label="제목" required>
                <Inp value={form.title} onChange={(v) => setForm((f) => ({ ...f, title: v }))} placeholder="예) 12월 면회 시간 변경 안내" />
              </Field>
              <Field label="내용" required hint="보호자에게는 존댓말로, 날짜·시간·문의처를 함께 적으면 전달이 정확합니다.">
                <textarea
                  value={form.body}
                  onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                  rows={6}
                  placeholder="예) 12월 1일부터 면회 시간이 10:00~17:00로 변경됩니다. 방문 전 발열 확인과 손소독에 협조해 주세요."
                  className="w-full resize-y rounded-lg border border-ink-200 bg-white px-3 py-2 text-[13.5px] leading-relaxed focus:border-brand-400 focus:outline-none"
                />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3">
                <span className="text-[12.5px] text-ink-700">
                  받는 사람 <b className="num text-ink-800">{countOf(form.target)}명</b> · {form.channel}
                </span>
                <Btn variant="primary" onClick={send}>
                  <Icon.bell className="h-4 w-4" /> 발송 기록하기
                </Btn>
              </div>
            </div>
          </Card>

          <div className="space-y-3">
            <Card>
              <CardHead title="받는 사람" sub="가상 명부" icon={<Icon.user />} />
              <div className="max-h-[220px] divide-y divide-ink-100 overflow-y-auto">
                {(form.target !== '직원' ? guardians.map((r) => ({ id: r.id, name: `${r.name} 보호자(${r.guardian.relation})` })) : [])
                  .concat(form.target !== '보호자' ? staff.map((s) => ({ id: s.id, name: `${s.name} (${s.roles.join('·')})` })) : [])
                  .map((p) => (
                    <div key={p.id} className="flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] text-ink-800">
                      <span className="h-1 w-1 rounded-full bg-brand-500" />
                      <span className="truncate">{p.name}</span>
                    </div>
                  ))}
              </div>
            </Card>
            <Banner tone="blue">
              실제 문자·카카오 발송은 문자 서비스 연동 후에 가능합니다. 지금은 보내는 내용과 이력만 남기고, 상태에
              ‘발송 완료(시뮬레이션)’으로 표시합니다.
            </Banner>
          </div>
        </div>
      )}
    </Modal>
  )
}
