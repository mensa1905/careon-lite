import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/PageHead'
import { Area, Badge, Banner, Btn, Card, CardHead, Field, Icon, Inp, Modal, Pick, Stat } from '../components/ui'
import { PrintPage, PrintTable } from '../components/PrintDocs'
import { fmtKo, todayISO } from '../lib/date'
import { cn } from '../lib/cn'
import { REQUIRED_POSTINGS, type RequiredPosting } from '../data/board'
import type { MenuRecord } from '../lib/types'
import { askConfirm } from '../lib/askConfirm'

/* ────────────────────────────────────────────────────────────
 * 7-4 기관 공지사항 · 자료실
 *  · 평가에서 보는 4종 게시(비급여 비용표·주간식단표·직원 배치표·프로그램 일정표)를
 *    한눈에 확인하고, 원본 화면(1-1·5-1·5-2·5-2)으로 바로 넘어간다.
 *  · 공지사항은 대상(전체·보호자·직원)과 게시기간을 두고, 자료실은 서식·파일명을 남긴다.
 *  · 게시대장을 A4로 출력해 평가 현장 확인에 대비한다.
 * ──────────────────────────────────────────────────────────── */

type Tab = 'notice' | 'file'

const REQUIRED: RequiredPosting[] = REQUIRED_POSTINGS

const TARGETS = ['전체', '보호자', '직원', '홈페이지']

const blank = (kind: '공지사항' | '자료실'): MenuRecord => ({
  id: `b${Date.now()}`,
  values: {
    date: todayISO(),
    kind,
    title: '',
    content: '',
    target: '전체',
    pinned: '',
    until: '',
    file: '',
    version: '',
  },
})

export function BoardPage() {
  const { state, update, setFlash, printDoc, go } = useStore()
  const [tab, setTab] = useState<Tab>('notice')
  const [form, setForm] = useState<MenuRecord | null>(null)
  const [read, setRead] = useState<MenuRecord | null>(null)
  const [q, setQ] = useState('')

  const rows = state.records['m-10-4'] ?? []
  const notices = rows.filter((r) => (r.values.kind ?? '공지사항') !== '자료실')
  const files = rows.filter((r) => r.values.kind === '자료실')

  const matched = (req: string) =>
    notices
      .filter((r) => (r.values.title ?? '').includes(req))
      .sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? ''))[0]

  const posted = useMemo(() => REQUIRED.filter((r) => matched(r.key)), [notices])
  const requiredPosted = posted.length

  const save = () => {
    if (!form) return
    if (!form.values.title?.trim()) {
      setFlash('제목을 넣어 주세요.')
      return
    }
    update((d) => {
      d.records = d.records ?? {}
      const list = d.records['m-10-4'] ?? []
      const i = list.findIndex((r) => r.id === form.id)
      if (i >= 0) list[i] = form
      else list.unshift(form)
      d.records['m-10-4'] = list
    })
    setFlash(form.values.kind === '자료실' ? '자료실에 등록했습니다.' : '공지사항을 게시했습니다.')
    setForm(null)
  }

  const publish = (req: RequiredPosting) => {
    const rec: MenuRecord = {
      id: `req-${req.key}-${Date.now()}`,
      values: {
        date: todayISO(),
        kind: '공지사항',
        title: `${req.label} — ${fmtKo(todayISO())} 기준`,
        content: req.template,
        target: '전체',
        pinned: '고정',
        until: '',
        author: state.session?.userId ?? '직1',
      },
    }
    update((d) => {
      d.records = d.records ?? {}
      d.records['m-10-4'] = [rec, ...(d.records['m-10-4'] ?? [])]
    })
    setFlash(`${req.label} 게시물을 올렸습니다. 10-11 17번(정보제공) 게시 4종에 반영됩니다.`)
  }

  const remove = async (r: MenuRecord) => {
    if (!await askConfirm(`「${r.values.title}」을(를) 삭제할까요?`)) return
    update((d) => {
      d.records['m-10-4'] = (d.records['m-10-4'] ?? []).filter((x) => x.id !== r.id)
    })
    setFlash('삭제했습니다.')
  }

  const togglePin = (r: MenuRecord) => {
    update((d) => {
      const it = (d.records['m-10-4'] ?? []).find((x) => x.id === r.id)
      if (it) it.values = { ...it.values, pinned: it.values.pinned ? '' : '고정' }
    })
  }

  const listOf = (kind: Tab) => {
    const base = kind === 'file' ? files : notices
    const filtered = q.trim() ? base.filter((r) => JSON.stringify(r.values).includes(q.trim())) : base
    return filtered.slice().sort((a, b) => {
      if (!!a.values.pinned !== !!b.values.pinned) return a.values.pinned ? -1 : 1
      return (b.values.date ?? '').localeCompare(a.values.date ?? '')
    })
  }

  const visible = listOf(tab)

  const print = () =>
    printDoc(
      <PrintPage title="기관 게시대장" sub={`${state.orgInfo.name} · ${fmtKo(todayISO())} 기준`} wide sign={false}>
        <div className="mb-2 text-[10px] font-bold">평가 게시 4종</div>
        <PrintTable
          head={['게시 항목', '게시 여부', '게시일', '게시 제목']}
          rows={REQUIRED.map((r) => {
            const m = matched(r.key)
            return [r.label, m ? '게시됨' : '미게시', m?.values.date ?? '-', m?.values.title ?? '-']
          })}
        />
        <div className="mb-2 mt-3 text-[10px] font-bold">공지사항</div>
        <PrintTable
          head={['게시일', '제목', '대상', '게시기간', '작성자']}
          rows={notices.map((r) => [r.values.date ?? '', r.values.title ?? '', r.values.target ?? '전체', r.values.until || '계속', r.values.author ?? '']) }
        />
        <div className="mb-2 mt-3 text-[10px] font-bold">자료실</div>
        <PrintTable
          head={['등록일', '자료명', '파일', '버전']}
          rows={files.length ? files.map((r) => [r.values.date ?? '', r.values.title ?? '', r.values.file ?? '-', r.values.version ?? '-']) : [['-', '등록된 자료 없음', '-', '-']]}
        />
      </PrintPage>,
    )

  return (
    <>
      <PageHead
        no="7-4"
        title="기관 공지사항 · 자료실"
        desc="비급여 비용표·식단표·직원 배치표·프로그램 일정표 게시 여부를 확인하고, 보호자·직원에게 보내는 공지와 평가 서식을 한곳에 모읍니다."
        actions={
          <>
            <Btn size="sm" onClick={print}>
              <Icon.print className="h-3.5 w-3.5" /> 게시대장
            </Btn>
            <Btn size="sm" onClick={() => go('evalPrep')}>
              <Icon.check className="h-3.5 w-3.5" /> 10-11 17번
            </Btn>
            <Btn size="sm" variant="primary" onClick={() => setForm(blank(tab === 'file' ? '자료실' : '공지사항'))}>
              <Icon.plus className="h-3.5 w-3.5" /> {tab === 'file' ? '자료 등록' : '공지 등록'}
            </Btn>
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="게시 4종" value={`${requiredPosted}/4`} tone={requiredPosted === 4 ? 'brand' : 'warn'} />
        <Stat label="공지사항" value={`${notices.length}`} unit="건" />
        <Stat label="자료실" value={`${files.length}`} unit="건" tone="blue" />
        <Stat label="이번 달 게시" value={`${notices.filter((r) => (r.values.date ?? '').startsWith(todayISO().slice(0, 7))).length}`} unit="건" />
      </div>

      <Card className="mb-3">
        <CardHead
          title="평가 게시 4종"
          sub="평가 현장에서 게시판을 직접 확인합니다. 원본 화면의 값이 바뀌면 이 게시물도 갱신해 주세요."
          icon={<Icon.check />}
          right={<Badge tone={requiredPosted === 4 ? 'brand' : 'warn'}>{requiredPosted === 4 ? '4종 게시 완료' : `미게시 ${4 - requiredPosted}`}</Badge>}
        />
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
          {REQUIRED.map((req) => {
            const m = matched(req.key)
            return (
              <div key={req.key} className={cn('rounded-xl border p-3', m ? 'border-brand-200 bg-brand-50/30' : 'border-warn-300 bg-warn-50/40')}>
                <div className="flex items-center gap-1.5">
                  <span className={cn('grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white', m ? 'bg-brand-500' : 'bg-warn-500')}>
                    {m ? '✓' : '!'}
                  </span>
                  <b className="min-w-0 flex-1 truncate text-[13.5px] text-ink-900">{req.label}</b>
                </div>
                <div className="mt-1 line-clamp-2 break-keep text-[11.5px] leading-snug text-ink-700" title={m ? `${m.values.date} · ${m.values.title}` : req.hint}>{m ? `${m.values.date} · ${m.values.title}` : req.hint}</div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {m ? (
                    <Btn size="xs" onClick={() => setRead(m)}>
                      보기
                    </Btn>
                  ) : (
                    <Btn size="xs" variant="primary" onClick={() => publish(req)}>
                      게시하기
                    </Btn>
                  )}
                  <Btn size="xs" onClick={() => go(req.sourceKey)}>
                    {req.source}
                  </Btn>
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-1 rounded-xl bg-ink-100 p-1">
        <button onClick={() => setTab('notice')} className={cn('tab flex items-center gap-1.5', tab === 'notice' && 'tab-active')}>
          공지사항
          <span className="num rounded bg-white/70 px-1.5 py-[1px] text-[11.5px] font-extrabold text-ink-800">{notices.length}</span>
        </button>
        <button onClick={() => setTab('file')} className={cn('tab flex items-center gap-1.5', tab === 'file' && 'tab-active')}>
          자료실
          <span className="num rounded bg-white/70 px-1.5 py-[1px] text-[11.5px] font-extrabold text-ink-800">{files.length}</span>
        </button>
        <div className="relative ml-auto">
          <Icon.search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-600" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="제목·내용 조회"
            className="w-[168px] rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-2 text-[13px] focus:border-brand-400 focus:outline-none"
          />
        </div>
      </div>

      <Card>
        <CardHead
          title={tab === 'notice' ? `공지사항 ${visible.length}건` : `자료실 ${visible.length}건`}
          sub={tab === 'notice' ? '고정 공지를 먼저, 최근 게시일 순으로 봅니다.' : '평가 서식·안내문 파일명을 남깁니다(시제품은 파일명만 기록).'}
          icon={<Icon.doc />}
          right={<Badge tone="gray">{visible.filter((r) => r.values.pinned).length ? `고정 ${visible.filter((r) => r.values.pinned).length}` : '일반'}</Badge>}
        />
        <div className="divide-y divide-ink-100">
          {visible.map((r) => (
            <div key={r.id} className="flex items-start gap-2 px-3.5 py-2.5">
              <span className="num mt-0.5 w-[76px] shrink-0 text-[11.5px] text-ink-700">{r.values.date}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {r.values.pinned ? <Badge tone="warn">고정</Badge> : null}
                  <button onClick={() => setRead(r)} className="min-w-0 truncate text-left text-[13.5px] font-bold text-ink-900 hover:text-brand-700">
                    {r.values.title}
                  </button>
                  <Badge tone="gray">{r.values.target ?? '전체'}</Badge>
                  {r.values.kind === '자료실' && r.values.file ? <span className="truncate text-[11px] text-ink-600">{r.values.file}</span> : null}
                </div>
                <div className="mt-0.5 line-clamp-1 text-[12.5px] text-ink-700">{r.values.content}</div>
                <div className="mt-0.5 text-[11px] text-ink-600">
                  {r.values.until ? `${r.values.until}까지` : '계속 게시'} · 작성 {state.staff.find((s) => s.id === r.values.author)?.name ?? r.values.author ?? '—'}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <button onClick={() => setForm({ ...r })} className="rounded p-1 text-ink-600 hover:bg-ink-50 hover:text-ink-700" title="수정">
                  <Icon.pen className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => togglePin(r)} className="rounded px-1 text-[11px] font-semibold text-ink-600 hover:text-warn-700">
                  {r.values.pinned ? '고정해제' : '고정'}
                </button>
                <button onClick={() => remove(r)} className="rounded px-1 text-[11px] font-semibold text-ink-500 hover:text-danger-600">
                  삭제
                </button>
              </div>
            </div>
          ))}
          {!visible.length ? (
            <div className="px-3 py-10 text-center text-[13px] text-ink-600">
              {tab === 'notice' ? '등록된 공지사항이 없습니다.' : '등록된 자료가 없습니다.'}
            </div>
          ) : null}
        </div>
      </Card>

      <div className="mt-3">
        <Banner tone="blue">
          <b>10-11 17번 정보제공</b>은 게시판 4종의 비치·안내를 현장에서 확인합니다. 위 4종을 모두 게시한 뒤 게시대장을 출력해 평가 파일에
          넣어 두면, 현장 확인 때 제목과 날짜를 그대로 대조할 수 있습니다.
        </Banner>
      </div>

      {/* 읽기 */}
      <Modal
        open={!!read}
        onClose={() => setRead(null)}
        title={read?.values.title ?? ''}
        sub={read ? `${read.values.kind ?? '공지사항'} · ${read.values.date} · 대상 ${read.values.target ?? '전체'}${read.values.file ? ` · ${read.values.file}` : ''}` : ''}
        footer={
          <>
            <Btn onClick={() => setRead(null)}>닫기</Btn>
            <Btn
              onClick={() => {
                if (!read) return
                setForm({ ...read })
                setRead(null)
              }}
            >
              수정
            </Btn>
          </>
        }
      >
        {read ? (
          <>
            <div className="whitespace-pre-line text-[13px] leading-[1.8] text-ink-700">{read.values.content || '내용이 없습니다.'}</div>
            <div className="mt-3 border-t border-ink-100 pt-2 text-[11.5px] text-ink-600">
              게시기간 {read.values.until ? `${read.values.until}까지` : '계속'} · 작성 {state.staff.find((s) => s.id === read.values.author)?.name ?? read.values.author ?? '—'}
              {read.values.version ? ` · 버전 ${read.values.version}` : ''}
            </div>
          </>
        ) : null}
      </Modal>

      {/* 등록·수정 */}
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.values.kind === '자료실' ? '자료 등록' : '공지사항 등록'}
        sub="공지는 보호자·직원에게 그대로 보입니다. 개인정보가 들어가지 않도록 확인해 주세요."
        footer={
          <>
            <Btn onClick={() => setForm(null)}>취소</Btn>
            <Btn variant="primary" onClick={save}>
              저장
            </Btn>
          </>
        }
      >
        {form ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label="구분">
              <Pick
                value={form.values.kind ?? '공지사항'}
                onPick={(v) => setForm({ ...form, values: { ...form.values, kind: v } })}
                size="sm"
                options={['공지사항', '자료실'].map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="게시일">
              <Inp type="date" value={form.values.date ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, date: v } })} />
            </Field>
            <Field label="제목" required className="sm:col-span-2">
              <Inp value={form.values.title ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, title: v } })} placeholder="예) 12월 비급여 비용표 안내" />
            </Field>
            <Field label="대상">
              <Pick
                value={form.values.target ?? '전체'}
                onPick={(v) => setForm({ ...form, values: { ...form.values, target: v } })}
                size="sm"
                options={TARGETS.map((t) => ({ value: t, label: t }))}
              />
            </Field>
            <Field label="게시기간" hint="비우면 계속 게시">
              <Inp type="date" value={form.values.until ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, until: v } })} />
            </Field>
            {form.values.kind === '자료실' ? (
              <>
                <Field label="파일명" hint="시제품은 파일명만 기록합니다">
                  <Inp value={form.values.file ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, file: v } })} placeholder="예) 2026_욕구사정서식.hwp" />
                </Field>
                <Field label="버전">
                  <Inp value={form.values.version ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, version: v } })} placeholder="예) 2026-12" />
                </Field>
              </>
            ) : null}
            <Field label="내용" className="sm:col-span-2">
              <Area value={form.values.content ?? ''} onChange={(v) => setForm({ ...form, values: { ...form.values, content: v } })} rows={5} placeholder="공지 내용을 적습니다." />
            </Field>
            <Field label="고정" hint="목록 맨 위에 고정합니다" className="sm:col-span-2">
              <Pick
                value={form.values.pinned ?? ''}
                onPick={(v) => setForm({ ...form, values: { ...form.values, pinned: v } })}
                size="sm"
                options={[{ value: '', label: '일반' }, { value: '고정', label: '고정' }]}
              />
            </Field>
          </div>
        ) : null}
      </Modal>
    </>
  )
}
