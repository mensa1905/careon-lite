import type { BundleDoc, ResidentBundle } from '../lib/auditorBundle'

/* ────────────────────────────────────────────────────────────
 * 평가자에게 보이는 종이 — 화면이 아니라 '문서'처럼
 *
 *  · 프로그램 제목 바·탭·단추가 없다. 머리말(기관·문서명·번호)만 있고
 *    본문과 결재란(전자서명)이 종이 서식처럼 이어진다.
 *  · 794px 폭(A4 비율)으로 그려 인쇄에서 그대로 한 장이 된다.
 * ──────────────────────────────────────────────────────────── */

const th = 'border border-[#c3c9d1] bg-[#eef1f5] px-2 py-1.5 text-left text-[12px] font-bold text-[#1c2330]'
const td = 'border border-[#c3c9d1] px-2 py-1.5 align-top text-[12px] leading-relaxed text-[#1c2330]'

export function PaperPage({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`print-page mx-auto w-full max-w-[794px] bg-white px-[46px] py-[40px] text-[#111318] shadow-[0_1px_2px_rgba(16,24,40,.08),0_8px_24px_-12px_rgba(16,24,40,.18)] ring-1 ring-ink-200/70 ${className}`}
    >
      {children}
    </div>
  )
}

function PaperHead({ org, term, title, no, sub }: { org: string; term?: string; title: string; no?: string; sub?: string }) {
  return (
    <div className="mb-3">
      <div className="flex items-baseline justify-between text-[11.5px] font-medium text-[#5c6470]">
        <span>{org}</span>
        {term ? <span>평가 대상 기간 {term}</span> : null}
      </div>
      <div className="mt-1 flex items-end justify-between gap-3">
        <h3 className="break-keep text-[21px] font-extrabold leading-tight tracking-tight">{title}</h3>
        {no ? <span className="shrink-0 text-[12.5px] font-bold text-[#5c6470]">{no}</span> : null}
      </div>
      {sub ? <div className="mt-0.5 text-[12px] font-medium text-[#5c6470]">{sub}</div> : null}
      <div className="mt-2 border-t-2 border-[#2b3038]" />
    </div>
  )
}

export function PaperDoc({ doc, org, term }: { doc: BundleDoc; org: string; term?: string }) {
  const signs = doc.signs.filter((s) => s.name || s.sig)
  return (
    <PaperPage>
      <PaperHead org={org} term={term} title={doc.title} no={doc.no} sub={doc.sub} />

      <div className="space-y-2.5">
        {doc.blocks.map((b, i) => {
          if (b.kind === 'meta')
            return (
              <table key={i} className="w-full table-fixed border-collapse">
                <tbody>
                  {b.rows.map(([k, v]) => (
                    <tr key={k}>
                      <th className="w-[190px] border border-[#c3c9d1] bg-[#eef1f5] px-2.5 py-1.5 text-left text-[12px] font-semibold text-[#5c6470]">
                        {k}
                      </th>
                      <td className={`${td} font-medium`}>{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          if (b.kind === 'table')
            return (
              <table key={i} className="w-full table-fixed border-collapse">
                <colgroup>
                  {(b.widths ?? b.head.map(() => 1 / b.head.length)).map((w, j) => (
                    <col key={j} style={{ width: `${(w / (b.widths ?? b.head.map(() => 1 / b.head.length)).reduce((a, c) => a + c, 0)) * 100}%` }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    {b.head.map((h) => (
                      <th key={h} className={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((c, ci) => (
                        <td key={ci} className={`${td} ${ci === 0 ? 'font-semibold' : ''} break-keep`}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          if (b.kind === 'text')
            return (
              <div key={i} className="break-keep">
                {b.label ? <div className="text-[11.5px] font-bold text-[#5c6470]">{b.label}</div> : null}
                <div className="whitespace-pre-wrap text-[12.5px] leading-relaxed">{b.text}</div>
              </div>
            )
          if (b.kind === 'files')
            return (
              <div key={i}>
                <div className="text-[11.5px] font-bold text-[#5c6470]">{b.label}</div>
                <table className="mt-1 w-full border-collapse">
                  <tbody>
                    {b.files.map((f, fi) => (
                      <tr key={fi}>
                        <td className={td}>{f.name}</td>
                        <td className={`${td} w-[110px] text-right text-[11.5px] text-[#5c6470]`}>
                          {f.at ? f.at.slice(0, 10).replace(/-/g, '.') : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          return null
        })}
      </div>

      {/* 결재란 — 작성자·시설장·대표 전자서명 */}
      {signs.length ? (
        <table className="mt-4 w-full border-collapse">
          <tbody>
            <tr>
              {signs.map((s) => (
                <td key={s.cell} className="h-[128px] w-1/3 border border-[#2b3038] p-0 align-top">
                  <div className="border-b border-[#c3c9d1] bg-[#eef1f5] px-2 py-1 text-[11.5px] font-bold">{s.cell}</div>
                  <div className="grid h-[62px] place-items-center px-1">
                    {s.sig ? <img src={s.sig} alt={`${s.name ?? ''} 서명`} className="max-h-[56px] max-w-full object-contain" /> : null}
                  </div>
                  <div className="px-2 pb-1">
                    <div className="text-[12px] font-bold leading-tight">{s.name ?? ''}</div>
                    <div className="text-[10.5px] leading-tight text-[#5c6470]">
                      {[s.role, s.at ? s.at.slice(0, 16).replace(/-/g, '.') : ''].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      ) : null}
    </PaperPage>
  )
}

export function PaperCover({
  org,
  term,
  title,
  date,
  bundles,
}: {
  org: string
  term: string
  title: string
  date: string
  bundles: ResidentBundle[]
}) {
  return (
    <PaperPage className="flex min-h-[1080px] flex-col">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="text-[12px] font-semibold tracking-[0.18em] text-[#5c6470]">{org}</div>
        <h2 className="mt-4 break-keep text-[30px] font-extrabold leading-tight tracking-tight">{title}</h2>
        <div className="mt-3 h-px w-40 bg-[#9aa3ad]" />
        <div className="mt-4 text-[13px] font-semibold">평가 대상 기간 {term}</div>
        <div className="mt-8 text-[13px] font-bold">표본 수급자</div>
        <ul className="mt-2 space-y-1 text-[13px] font-medium">
          {bundles.map((b, i) => (
            <li key={b.resident.id}>
              {i + 1}. {b.resident.name} ({b.resident.grade} · {b.resident.room || '—'})
            </li>
          ))}
        </ul>
        <p className="mt-10 max-w-[430px] break-keep text-[11.5px] leading-relaxed text-[#5c6470]">
          본 편철은 직원이 자기 계정으로 직접 작성·전자서명하고 시설장·대표의 결재를 거친 기록입니다.
        </p>
      </div>
      <div className="text-center text-[11.5px] font-medium text-[#5c6470]">작성 기준일 {date}</div>
    </PaperPage>
  )
}

export function PaperSection({ bundle }: { bundle: ResidentBundle }) {
  const r = bundle.resident
  return (
    <PaperPage className="min-h-[560px]">
      <div className="pt-10">
        <div className="text-[30px] font-extrabold tracking-tight">{r.name}</div>
        <div className="mt-1 text-[13px] font-semibold text-[#5c6470]">개인 편철 기록</div>
        <div className="mt-3 border-t-2 border-[#2b3038]" />
        <table className="mt-6 w-full table-fixed border-collapse">
          <tbody>
            {bundle.summary.map(([k, v]) => (
              <tr key={k}>
                <th className="w-[150px] border-b border-[#e2e6eb] py-1.5 text-left text-[12px] font-semibold text-[#5c6470]">{k}</th>
                <td className="border-b border-[#e2e6eb] py-1.5 text-[12.5px] font-medium">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-8 text-[12px] font-bold">수록 서류</div>
        <ol className="mt-1 space-y-0.5 text-[12px] font-medium text-[#39404b]">
          {bundle.docs.map((d) => (
            <li key={d.key}>
              <span className="mr-1.5 inline-block w-[46px] font-bold text-[#5c6470]">{d.no}</span>
              {d.title}
            </li>
          ))}
        </ol>
      </div>
    </PaperPage>
  )
}
