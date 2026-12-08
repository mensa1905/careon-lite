import type { EvalFormDef } from '../data/evalForms'
import type { FormCtx } from '../lib/evalForms'
import { orgFormTitle } from '../lib/evalForms'
import { fmtKo, todayISO } from '../lib/date'
import { attendeesOf, memberSigOf } from '../lib/committee'
import { CheckTablePaper } from './EvalCheckGrid'
import { MsdPaper } from './MsdForm'
import { parseMsd } from '../lib/msd'

/* ────────────────────────────────────────────────────────────
 * 공단서식 양식지 — 화면 미리보기와 인쇄가 같은 종이를 쓴다.
 *  · 라벨–칸 표(머리) + 본문 표 + 붙임 문구 + 하단 서식 표기
 *  · 값이 비어 있으면 종이에 빈칸으로 나온다(그대로 손으로 적어 쓸 수 있게).
 * ──────────────────────────────────────────────────────────── */

export function EvalFormPaper({
  form,
  values,
  ctx,
  issued = false,
  photos = [],
}: {
  form: EvalFormDef
  values: Record<string, string>
  ctx: FormCtx
  issued?: boolean
  /** 증빙 사진 — 이미 data URL로 풀어 둔 것만 받는다(인쇄 순간에 읽으면 빈칸이 된다) */
  photos?: { name: string; src: string; field?: string }[]
}) {
  const resident = ctx.rid ? ctx.state.residents.find((r) => r.id === ctx.rid) : undefined
  /* 공단서식 49 근골격계 증상조사표 — 5-5 자가 문진과 같은 원본 양식(2쪽)으로 인쇄한다 */
  if (form.no === 49) {
    const staff = ctx.state.staff.find((s) => s.id === values.staff)
    const msd = parseMsd(values.msd)
    return (
      <MsdPaper
        value={msd}
        orgName={ctx.state.orgInfo?.name ?? '아름다운요양원'}
        signerName={staff?.name ?? msd.name}
        signUrl={staff ? ctx.state.signatures?.[`staff:${staff.id}`]?.dataUrl : undefined}
      />
    )
  }
  const rows = form.tables ?? []
  const head = form.note
  /* 사진은 칸별(사진 칸)과 서식 전체(붙임)로 나뉜다 */
  const photosOfField = (key: string) => photos.filter((p) => p.field === key)
  const loosePhotos = photos.filter((p) => !p.field)

  return (
    <div className="print-page bg-white px-6 py-5 text-[12px] leading-[1.55] text-black" style={{ width: 794 }}>
      <div className="flex items-start justify-between text-[10px] text-neutral-600">
        <span>{form.self ? '자체 서식' : `공단서식 ${form.no}`}</span>
        <span>{ctx.state.orgInfo?.name ?? '아름다운요양원'}</span>
      </div>

      <h1 className="mt-2 border-y-2 border-black py-2 text-center text-[16px] font-bold leading-snug">{orgFormTitle(form, ctx.state)}</h1>

      {resident ? (
        <table className="mt-2 w-full border-collapse text-[11px]">
          <tbody>
            <tr>
              <th className="w-[86px] border border-neutral-400 bg-neutral-100 px-1 py-[3px] font-semibold">수급자명</th>
              <td className="border border-neutral-400 px-1.5 py-[3px]">{resident.name}</td>
              <th className="w-[86px] border border-neutral-400 bg-neutral-100 px-1 py-[3px] font-semibold">생년월일</th>
              <td className="border border-neutral-400 px-1.5 py-[3px]">{resident.birth}</td>
              <th className="w-[74px] border border-neutral-400 bg-neutral-100 px-1 py-[3px] font-semibold">등급</th>
              <td className="border border-neutral-400 px-1.5 py-[3px]">{resident.grade}</td>
            </tr>
            <tr>
              <th className="border border-neutral-400 bg-neutral-100 px-1 py-[3px] font-semibold">인정번호</th>
              <td className="border border-neutral-400 px-1.5 py-[3px]">{resident.certNo}</td>
              <th className="border border-neutral-400 bg-neutral-100 px-1 py-[3px] font-semibold">침실</th>
              <td className="border border-neutral-400 px-1.5 py-[3px]">{resident.room}</td>
              <th className="border border-neutral-400 bg-neutral-100 px-1 py-[3px] font-semibold">입소일</th>
              <td className="border border-neutral-400 px-1.5 py-[3px]">{fmtKo(resident.admitDate)}</td>
            </tr>
          </tbody>
        </table>
      ) : null}

      <table className="mt-2 w-full table-fixed border-collapse text-[11.5px]">
        <colgroup>
          <col style={{ width: 118 }} />
          <col />
        </colgroup>
        <tbody>
          {form.fields.map((f) => (
            <tr key={f.key}>
              <th className="border border-neutral-400 bg-neutral-100 px-1.5 py-[3px] text-left align-top font-semibold">
                {f.label}
                {f.required ? <span className="ml-0.5 text-red-600">*</span> : null}
              </th>
              <td className="whitespace-pre-wrap border border-neutral-400 px-1.5 py-[4px] align-top">
                <div className="min-h-[20px]">
                {f.kind === 'radio' && !values[f.key] ? (
                  <span className="text-neutral-500">{(f.options ?? []).map((o) => `□ ${o}`).join('   ')}</span>
                ) : f.kind === 'radio' ? (
                  <span>
                    {(f.options ?? [])
                      .map((o) => (o === values[f.key] ? `☑ ${o}` : `□ ${o}`))
                      .join('   ')}
                  </span>
                ) : f.kind === 'check' ? (
                  <span>{values[f.key] ? `☑ ${values[f.key]}` : '□'}</span>
                ) : f.kind === 'photo' ? (
                  <PhotoGrid items={photosOfField(f.key)} emptyLabel="(사진 붙이는 칸)" />
                ) : (
                  values[f.key] || <span className="text-neutral-400"> </span>
                )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {rows.map((t, ti) => {
        const labelRows = t.rowLabels ?? []
        const rowCount =
          typeof t.rows === 'number'
            ? t.rows
            : t.rows === 'residents'
              ? Math.max(4, ctx.state.residents.filter((r) => r.status !== '퇴소').length)
              : t.rows === 'staff'
                ? Math.max(4, ctx.state.staff.length)
                : 4
        return (
          <div key={ti} className="mt-3">
            {t.title ? <div className="mb-1 text-[11px] font-semibold">{t.title}</div> : null}
            <table className="w-full table-fixed border-collapse text-[10.5px]">
              <thead>
                <tr>
                  {t.cols.map((c) => (
                    <th key={c} className="border border-neutral-500 bg-neutral-100 px-1 py-[3px] text-center font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: labelRows.length || rowCount }).map((_, ri) => {
                  const res = t.rows === 'residents' ? ctx.state.residents.filter((r) => r.status !== '퇴소')[ri] : undefined
                  const stf = t.rows === 'staff' ? ctx.state.staff[ri] : undefined
                  return (
                    <tr key={ri}>
                      {t.cols.map((c, ci) => (
                        <td key={c} className="border border-neutral-400 px-1 py-[6px] align-top">
                          {ci === 0
                            ? res?.name ?? stf?.name ?? labelRows[ri] ?? ''
                            : res || stf
                              ? ''
                              : ci === t.cols.length - 1
                                ? ''
                                : ''}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {t.cellHint ? <div className="mt-0.5 text-[8.5px] text-neutral-500">※ 칸 표시: {t.cellHint}</div> : null}
          </div>
        )
      })}

      {/* 원본 양식지의 점검표 — 고른 네모 칸만 채워진다 */}
      {form.checkTables?.length ? <CheckTablePaper tables={form.checkTables} values={values} /> : null}

      {head ? <div className="mt-3 border-t border-neutral-400 pt-1 text-[10.5px] text-neutral-700">{head}</div> : null}

      {/* 붙임 — 증빙 사진 (훈련·조치·교육·프로그램 현장 사진) */}
      {loosePhotos.length ? (
        <div className="mt-3 border-t border-neutral-400 pt-1.5" data-print-photos={loosePhotos.length}>
          <div className="mb-1 text-[10.5px] font-bold">
            붙임 — 증빙 사진 <span className="font-normal text-neutral-600">{loosePhotos.length}장</span>
          </div>
          <PhotoGrid items={loosePhotos} />
        </div>
      ) : form.hasPhotos ? (
        <div className="mt-3 border-t border-neutral-400 pt-1.5" data-print-photos="0">
          <div className="mb-1 text-[10.5px] font-bold">붙임 — 증빙 사진</div>
          <div className="border border-dashed border-neutral-400 py-4 text-center text-[8.5px] text-neutral-500">
            사진 붙이는 곳 — 서류함 › 쓰기 창의 「증빙 사진」 칸에서 올리면 이 자리에 인쇄됩니다
          </div>
        </div>
      ) : null}

      {/* 공단서식 8 — 참석 위원 서명란: 운영위원 명부에 등록해 둔 서명이 자동으로 찍힌다 */}
      {form.no === 8 ? <AttendeeSignBlock ctx={ctx} /> : null}

      <div className="mt-4 flex items-end justify-between text-[10px] text-neutral-500">
        <span>
          {form.no}. {orgFormTitle(form, ctx.state)} · {ctx.state.orgInfo?.name ?? '아름다운요양원'} · 출력 {fmtKo(todayISO())} ·{' '}
          {issued ? '발급본' : '미리보기 · 발급본 아님'}
        </span>
        <span>1/1</span>
      </div>
    </div>
  )
}

/* 사진 격자 — 인쇄 종이에 그대로 들어가게 크기를 고정한다 */
function PhotoGrid({ items, emptyLabel }: { items: { name: string; src: string }[]; emptyLabel?: string }) {
  if (!items.length) {
    return (
      <div className="border border-dashed border-neutral-400 py-3 text-center text-[8.5px] text-neutral-500">
        {emptyLabel ?? '사진 붙이는 곳'}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-3 gap-1" style={{ breakInside: 'avoid' }}>
      {items.map((p, i) => (
        <figure key={`${p.name}-${i}`} className="m-0 border border-neutral-400 p-[2px]" style={{ breakInside: 'avoid' }}>
          <img src={p.src} alt={p.name} style={{ width: '100%', height: 92, objectFit: 'cover', display: 'block' }} />
          <figcaption className="truncate text-[7.5px] text-neutral-600" title={p.name}>
            {p.name}
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

function AttendeeSignBlock({ ctx }: { ctx: FormCtx }) {
  const list = attendeesOf(ctx.state, ctx.period)
  return (
    <div className="mt-3 border border-neutral-500" data-sign-block="committee">
      <div className="border-b border-neutral-400 bg-neutral-100 px-2 py-[3px] text-[10px] font-bold">
        참석 위원 서명 <span className="font-normal text-neutral-600">(직책·이름·서명 — 등록된 서명이 자동으로 찍힙니다)</span>
      </div>
      {list.length ? (
        <div className="grid grid-cols-5">
          {list.map((m) => {
            const ev = memberSigOf(ctx.state, m)
            return (
              <div key={m.id} className="border-r border-neutral-300 px-1 py-1 text-center last:border-r-0">
                <div className="truncate text-[8px] text-neutral-600">{m.role}</div>
                <div className="text-[10.5px] font-semibold">{m.name}</div>
                <div className="mt-0.5 flex h-[30px] items-end justify-center">
                  {ev ? (
                    <img src={ev.dataUrl} alt={`${m.name} 서명`} style={{ maxHeight: 28, maxWidth: '100%', objectFit: 'contain' }} />
                  ) : (
                    <span className="text-[7.5px] text-neutral-400">(서명)</span>
                  )}
                </div>
                <div className="text-[7px] text-neutral-500">{ev ? ev.at.slice(0, 10).replace(/-/g, '.') : ''}</div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="px-2 py-3 text-center text-[8.5px] text-neutral-500">참석 위원을 회의록 작성 창에서 골라 주세요</div>
      )}
    </div>
  )
}
