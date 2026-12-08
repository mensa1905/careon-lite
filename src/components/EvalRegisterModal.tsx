import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Icon, Inp, Modal } from '../components/ui'
import { cn } from '../lib/cn'
import { todayISO } from '../lib/date'
import { computeEvalStatus } from '../lib/evalStatus'
import type { EvalPrepItem } from '../data/evalPrep'

/* ────────────────────────────────────────────────────────────
 * [작성 · 평가 자료 등록] — 한 창에서 세 가지를 끝낸다
 *   ① 기록 남기기  ② 기존 내용 수정  ③ 파일·자료 첨부
 *  지표 카드의 첫 번째 단계. 저장하면 10-11 판정에 바로 반영된다.
 * ──────────────────────────────────────────────────────────── */

type Tab = 'write' | 'edit' | 'file'

const TABS: { key: Tab; no: string; label: string; hint: string }[] = [
  { key: 'write', no: '1', label: '기록 남기기', hint: '오늘 한 일을 남깁니다' },
  { key: 'edit', no: '2', label: '기존 내용 수정', hint: '이미 남긴 기록을 고칩니다' },
  { key: 'file', no: '3', label: '파일 · 자료 첨부', hint: '서류를 보관함에 올립니다' },
]

export function EvalRegisterModal({
  open,
  item,
  onClose,
}: {
  open: boolean
  item?: EvalPrepItem
  onClose: () => void
}) {
  const { state, update, go, setRid, setFlash } = useStore()
  const [tab, setTab] = useState<Tab>('write')

  /* ① 기록 남기기 */
  const [actDate, setActDate] = useState(todayISO())
  const [actTitle, setActTitle] = useState('')
  const [actContent, setActContent] = useState('')

  /* ② 기존 내용 수정 */
  const [editId, setEditId] = useState<string | null>(null)
  const [editDate, setEditDate] = useState('')
  const [editTitle, setEditTitle] = useState('')
  const [editContent, setEditContent] = useState('')

  /* ③ 파일·자료 첨부 */
  const [fileName, setFileName] = useState('')
  const [fileDate, setFileDate] = useState(todayISO())

  const kind = item ? (item.evidenceKind ?? item.title) : ''
  const isActivity = item?.basis === 'activity'
  const st = useMemo(
    () => (item ? computeEvalStatus(state, todayISO(), [item])[item.no] : undefined),
    [state, item],
  )
  const saved = item ? state.evalFiles[String(item.no)] : undefined
  const records = useMemo(
    () => (item ? (state.records['eval-activity'] ?? []).filter((r) => r.values.kind === kind) : []),
    [state.records, item, kind],
  )
  const linked = item?.menuKey ? state.records[item.menuKey] ?? [] : []

  /* 창을 열 때마다 처음 상태로 */
  useEffect(() => {
    if (!open || !item) return
    setTab('write')
    setActDate(todayISO())
    setActTitle(`${item.evidenceKind ?? item.title} 기록`)
    setActContent('')
    setFileName(saved?.name ?? '')
    setFileDate(todayISO())
    const first = (state.records['eval-activity'] ?? []).filter((r) => r.values.kind === kind)[0]
    setEditId(first?.id ?? null)
    setEditDate(first?.values.date ?? todayISO())
    setEditTitle(first?.values.title ?? '')
    setEditContent(first?.values.content ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.no])

  const pickRecord = (id: string) => {
    const r = records.find((x) => x.id === id)
    setEditId(id)
    setEditDate(r?.values.date ?? todayISO())
    setEditTitle(r?.values.title ?? '')
    setEditContent(r?.values.content ?? '')
    setTab('edit')
  }

  const saveActivity = () => {
    if (!item) return
    update((d) => {
      d.records['eval-activity'] = [
        {
          id: `ev${Date.now()}`,
          values: { date: actDate, kind, title: actTitle.trim(), content: actContent.trim(), author: d.settings.author },
        },
        ...(d.records['eval-activity'] ?? []),
      ]
    })
    setFlash(`${kind} 기록을 남겼습니다. 이 지표 판정에 바로 반영됩니다.`)
    onClose()
  }

  const saveEdit = () => {
    if (!item || !editId) return
    update((d) => {
      const rows = d.records['eval-activity'] ?? []
      const row = rows.find((r) => r.id === editId)
      if (row) {
        row.values = { ...row.values, date: editDate, title: editTitle.trim(), content: editContent.trim() }
      }
    })
    setFlash('기존 기록을 수정했습니다.')
    onClose()
  }

  const saveFile = () => {
    if (!item || !fileName.trim()) return
    update((d) => {
      d.evalFiles[String(item.no)] = { name: fileName.trim(), date: fileDate }
    })
    setFlash('보관함에 평가 자료를 등록했습니다.')
    onClose()
  }

  const openScreen = (rid?: string) => {
    if (!item?.menuKey) return
    if (rid) setRid(rid)
    go(item.menuKey)
    onClose()
  }

  if (!item) return null

  const residents = state.residents.filter((r) => r.status !== '퇴소')
  const missIds = residents.filter((r) => st?.per?.[r.id] === false)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${item.no}. ${item.title} — 작성 · 평가 자료 등록`}
      sub={`${item.area} · ${item.point}점 · ${item.cycle} · ${item.how}`}
      size="lg"
      footer={
        <>
          <Btn onClick={onClose}>닫기</Btn>
          {tab === 'write' ? (
            isActivity ? (
              <Btn variant="primary" onClick={saveActivity} disabled={!actTitle.trim()}>
                <Icon.save className="h-4 w-4" /> 기록 저장
              </Btn>
            ) : item.menuKey ? (
              <Btn variant="primary" onClick={() => openScreen(missIds[0]?.id)}>
                <Icon.doc className="h-4 w-4" /> {item.menu} 화면에서 작성
              </Btn>
            ) : (
              <Btn variant="primary" onClick={() => setTab('file')}>
                <Icon.plus className="h-4 w-4" /> 자료 첨부로
              </Btn>
            )
          ) : tab === 'edit' ? (
            isActivity ? (
              <Btn variant="primary" onClick={saveEdit} disabled={!editId}>
                <Icon.save className="h-4 w-4" /> 수정 저장
              </Btn>
            ) : item.menuKey ? (
              <Btn variant="primary" onClick={() => openScreen()}>
                <Icon.doc className="h-4 w-4" /> {item.menu} 화면에서 수정
              </Btn>
            ) : null
          ) : (
            <Btn variant="primary" onClick={saveFile} disabled={!fileName.trim()}>
              <Icon.save className="h-4 w-4" /> 보관함에 등록
            </Btn>
          )}
        </>
      }
    >
      {/* 단계 */}
      <div className="mb-3 grid gap-1.5 sm:grid-cols-3">
        {TABS.map((t) => {
          const on = tab === t.key
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'flex items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition',
                on ? 'border-brand-500 bg-brand-50' : 'border-ink-200 bg-white hover:border-brand-300',
              )}
            >
              <span className={cn('num grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11.5px] font-extrabold', on ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-700')}>
                {t.no}
              </span>
              <span className="min-w-0">
                <span className={cn('block text-[13px] font-bold', on ? 'text-brand-800' : 'text-ink-700')}>{t.label}</span>
                <span className="block truncate text-[11.5px] text-ink-600">{t.hint}</span>
              </span>
            </button>
          )
        })}
      </div>

      {/* 평가 기준 — 어느 단계에서든 위에 보인다 */}
      <div className="mb-3 rounded-lg bg-ink-50 px-3 py-2">
        <div className="text-[11.5px] font-bold text-ink-600">평가자가 확인하는 것</div>
        <div className="mt-0.5 text-[13px] leading-relaxed text-ink-700">{item.check}</div>
      </div>

      {tab === 'write' ? (
        isActivity ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-[12.5px] font-semibold text-ink-800">기록 구분</div>
                <div className="rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-[13px] font-bold text-ink-700">{kind}</div>
              </div>
              <div>
                <div className="mb-1 text-[12.5px] font-semibold text-ink-800">실시·개정일</div>
                <Inp value={actDate} onChange={setActDate} type="date" />
              </div>
            </div>
            <div>
              <div className="mb-1 text-[12.5px] font-semibold text-ink-800">제목</div>
              <Inp value={actTitle} onChange={setActTitle} placeholder="예) 2026년 운영규정 개정·공람" />
            </div>
            <div>
              <div className="mb-1 text-[12.5px] font-semibold text-ink-800">내용</div>
              <textarea
                value={actContent}
                onChange={(e) => setActContent(e.target.value.slice(0, 500))}
                placeholder="누가·무엇을·어떻게 했는지 짧게 남깁니다."
                className="h-24 w-full resize-none rounded-lg border border-ink-200 px-3 py-2 text-[13.5px] placeholder:text-ink-500 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
              />
              <div className="text-right text-[11.5px] text-ink-600">{actContent.length}/500</div>
            </div>
            <p className="text-[12px] leading-relaxed text-ink-600">
              이 기록은 10-11 판정 근거로 바로 쓰입니다. 서류 원본은 [3 파일·자료 첨부]에 함께 올려 두세요.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-brand-200 bg-brand-50/50 px-3 py-2 text-[13px] leading-relaxed text-brand-900">
              이 지표는 <b>{item.menu}</b> 화면의 기록으로 판정합니다. 화면에서 작성하면 10-11에 바로 반영됩니다.
            </div>
            {st?.per ? (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-ink-800">어르신별 작성 상태 — 이름을 누르면 그 어르신 화면으로</span>
                  <span className="text-[11.5px] text-ink-600">{st.done ?? 0}/{st.need ?? residents.length}명</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {residents
                    .filter((r) => st.per?.[r.id] !== undefined)
                    .map((r) => {
                      const ok = st.per?.[r.id]
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => openScreen(r.id)}
                          className={cn(
                            'rounded-md px-2 py-1 text-[12.5px] font-bold transition',
                            ok ? 'bg-brand-50 text-brand-700 hover:bg-brand-100' : 'bg-danger-50 text-danger-600 hover:bg-danger-100',
                          )}
                        >
                          {r.name} {ok ? '✓' : '미완료'}
                        </button>
                      )
                    })}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-ink-200 bg-white px-3 py-2 text-[12.5px] text-ink-800">
                지금 기록 {linked.length}건 · {item.docs}
              </div>
            )}
            <p className="text-[12px] leading-relaxed text-ink-600">
              현장 확인 지표는 화면 기록과 함께 [2 자가 점검]을 남기면 충족으로 바뀝니다.
            </p>
          </div>
        )
      ) : tab === 'edit' ? (
        isActivity ? (
          records.length ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {records.slice(0, 6).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => pickRecord(r.id)}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-[12px] font-semibold transition',
                      editId === r.id ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-ink-200 bg-white text-ink-800 hover:border-brand-300',
                    )}
                  >
                    {r.values.date} · {(r.values.title ?? '').slice(0, 18) || '제목 없음'}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-[12.5px] font-semibold text-ink-800">실시·개정일</div>
                  <Inp value={editDate} onChange={setEditDate} type="date" />
                </div>
                <div>
                  <div className="mb-1 text-[12.5px] font-semibold text-ink-800">제목</div>
                  <Inp value={editTitle} onChange={setEditTitle} />
                </div>
              </div>
              <div>
                <div className="mb-1 text-[12.5px] font-semibold text-ink-800">내용</div>
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value.slice(0, 500))}
                  className="h-24 w-full resize-none rounded-lg border border-ink-200 px-3 py-2 text-[13.5px] focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
                />
              </div>
            </div>
          ) : (
            <Empty text="아직 남긴 기록이 없습니다. [1 기록 남기기]에서 먼저 남겨 주세요." />
          )
        ) : (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-ink-200 bg-white px-3 py-2">
              <div className="text-[12.5px] font-semibold text-ink-700">{item.menu} 기록 {linked.length}건</div>
              <div className="mt-0.5 text-[12px] text-ink-700">화면에서 [수정]을 누르면 그 기록을 고칩니다. 고친 내용은 10-11 판정에 바로 반영됩니다.</div>
            </div>
            {linked.length ? (
              <div className="overflow-x-auto rounded-lg border border-ink-200">
                <table className="w-full min-w-[420px] border-collapse text-left">
                  <tbody>
                    {linked.slice(0, 5).map((r) => (
                      <tr key={r.id} className="border-b border-ink-100 last:border-b-0 text-[12.5px] text-ink-700">
                        <td className="px-2.5 py-1.5 font-semibold">{r.values.date ?? ''}</td>
                        <td className="px-2.5 py-1.5">
                          {Object.entries(r.values)
                            .filter(([k]) => k !== 'date' && k !== 'author')
                            .slice(0, 2)
                            .map(([, v]) => v)
                            .join(' · ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty text="아직 화면에 기록이 없습니다. [1 기록 남기기]에서 화면을 열어 작성해 주세요." />
            )}
            {saved ? (
              <div className="rounded-lg border border-ink-200 px-3 py-2 text-[12.5px] text-ink-800">
                보관 서류 — <b className="text-ink-800">{saved.name}</b> ({saved.date})
              </div>
            ) : null}
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          <div className="text-[12.5px] text-ink-700">필수 증빙 — {item.docs}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-[12.5px] font-semibold text-ink-800">문서명</div>
              <Inp value={fileName} onChange={setFileName} placeholder="예) 2026년 운영규정 개정본.hwp" />
            </div>
            <div>
              <div className="mb-1 text-[12.5px] font-semibold text-ink-800">등록일</div>
              <Inp value={fileDate} onChange={setFileDate} type="date" />
            </div>
          </div>
          {saved ? (
            <div className="rounded-lg bg-brand-50 px-3 py-2 text-[12.5px] text-brand-800">
              보관함에 <b>{saved.name}</b>이(가) 등록되어 있습니다. 이름을 고쳐 다시 등록하면 바뀝니다.
            </div>
          ) : null}
          <p className="text-[12px] leading-relaxed text-ink-600">
            시제품이라 파일 자체는 저장하지 않고 문서명·등록일만 보관함에 남깁니다. 등록하면 이 지표가 바로 충족으로 바뀝니다.
          </p>
        </div>
      )}
    </Modal>
  )
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-lg border border-dashed border-ink-200 px-3 py-6 text-center text-[12.5px] text-ink-600">{text}</div>
}
