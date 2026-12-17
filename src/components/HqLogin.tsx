import { useState } from 'react'
import { useStore } from '../lib/store'
import { Btn, Field, Icon, Modal } from './ui'
import { HQ_ID, HQ_NAME, HQ_PW } from '../data/hq'
import { cn } from '../lib/cn'
import { CareOnTile } from './CareOnLogo'
import { BRAND_KO } from '../lib/brand'

/* ────────────────────────────────────────────────────────────
 * 본사 운영자 로그인 — 요양원 직원 계정(staff01~07)과 완전히 별개인 시제품 고정 계정
 *  · 요양원 화면에는 본사로 가는 버튼이 없다. 들어오는 길은 두 곳뿐이다.
 *    ① 로그인 화면의 [본사 운영자 로그인]  ② #hq 전용 경로(본사 로그인만 열린다)
 *  · 들어오면 요양원 화면과 다른 네이비 본사 슈퍼어드민이 열린다.
 * ──────────────────────────────────────────────────────────── */

function useHqLogin(onDone: () => void) {
  const { update, setFlash } = useStore()
  const [id, setId] = useState(HQ_ID)
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const submit = () => {
    if (id.trim() !== HQ_ID || pw !== HQ_PW) {
      setError('본사 운영자 아이디 또는 비밀번호가 맞지 않습니다.')
      return
    }
    update((d) => {
      d.hq.session = { at: new Date().toISOString(), name: HQ_NAME }
      d.hq.prevSession = d.session?.at ? { ...d.session } : undefined
      d.hq.remote = null
    })
    /* #hq 전용 입구로 들어온 경우 — 해시를 지워 본사 화면이 열리게 한다 */
    if (window.location.hash === '#hq') window.location.hash = ''
    setPw('')
    setError('')
    onDone()
    setFlash('운영사 본사 슈퍼어드민으로 접속했습니다. 회원사 전체를 관리합니다.')
  }
  return { id, setId, pw, setPw, error, setError, submit }
}

function HqLoginForm({ onDone }: { onDone: () => void }) {
  const f = useHqLogin(onDone)
  return (
    <>
      <div className="rounded-xl border border-hq-200 bg-hq-50/70 px-3 py-2 text-[12.5px] leading-relaxed text-hq-800">
        <b>시제품 본사 계정</b> — 아이디 <span className="num font-bold">{HQ_ID}</span>, 비밀번호 <span className="num font-bold">{HQ_PW}</span>
      </div>
      <div className="mt-3 grid gap-2.5">
        <Field label="본사 아이디">
          <input
            value={f.id}
            onChange={(e) => {
              f.setId(e.target.value)
              f.setError('')
            }}
            placeholder="hq_admin"
            aria-label="본사 아이디"
            className="field num"
          />
        </Field>
        <Field label="비밀번호">
          <input
            type="password"
            value={f.pw}
            onChange={(e) => {
              f.setPw(e.target.value)
              f.setError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') f.submit()
            }}
            placeholder="••••"
            aria-label="본사 비밀번호"
            autoComplete="current-password"
            className="field num"
          />
        </Field>
      </div>
      {f.error ? (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-danger-200 bg-danger-50 px-2.5 py-1.5 text-[12.5px] text-danger-700">
          <Icon.alert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {f.error}
        </div>
      ) : null}
      <div className="mt-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={f.submit}
          aria-label="본사 로그인"
          className="btn-primary min-w-[110px]"
        >
          <Icon.monitor className="h-3.5 w-3.5" /> 본사 로그인
        </button>
        <span className="text-[11.5px] text-ink-600">요양원 직원 계정과 별개입니다</span>
      </div>
      <p className="mt-2 text-[11.5px] leading-relaxed text-ink-600">
        원격 지원은 회원사가 허용한 경우에만 열리며, 접속·수정·종료가 본사 감사로그에 기록됩니다.
      </p>
    </>
  )
}

export function HqLoginModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="본사 운영자 로그인"
      sub="운영사(본사)가 가입한 요양원 전체를 관리하는 계정입니다. 요양원 직원 계정과 별개입니다."
      size="sm"
      footer={<CancelButton onClose={onClose} />}
    >
      <HqLoginForm onDone={onClose} />
    </Modal>
  )
}

function CancelButton({ onClose }: { onClose: () => void }) {
  const { setFlash } = useStore()
  return (
    <>
      <Btn
        onClick={() => {
          if (window.location.hash === '#hq') {
            window.location.hash = ''
            setFlash('요양원 로그인 화면으로 돌아왔습니다.')
          } else onClose()
        }}
      >
        취소
      </Btn>
      <span className="hidden" aria-hidden="true" />
    </>
  )
}

/* #hq 전용 화면 — 요양원 로그인 폼 없이 본사 로그인만 보여 준다 */
export function HqLoginPage() {
  const { setFlash } = useStore()
  return (
    <div className={cn('flex min-h-[100dvh] items-center justify-center bg-hq-900 px-4 py-8')}>
      <div className="w-full max-w-[430px]">
        <div className="mb-4 flex items-center justify-center gap-2.5">
          <CareOnTile size={44} />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[17px] font-extrabold tracking-tight text-white">{BRAND_KO}</span>
              <span className="rounded-md bg-brand-400 px-1.5 py-[1px] text-[11.5px] font-extrabold tracking-wide text-hq-900">HQ</span>
            </div>
            <div className="text-[12px] font-semibold text-hq-300">운영사 본사 슈퍼어드민 · 전용 입구 (#hq)</div>
          </div>
        </div>
        <div className="rounded-2xl border border-hq-700 bg-white p-5 shadow-lift">
          <h1 className="text-[17px] font-extrabold tracking-tight text-ink-900">본사 운영자 로그인</h1>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-700">
            가입한 요양원(회원사) 전체를 관리하는 본사 계정입니다. 요양원 화면과 완전히 분리되어 있고, 요양원 화면에는 본사로 가는 버튼이 없습니다.
          </p>
          <div className="mt-3">
            <HqLoginForm
              onDone={() => {
                /* 해시를 지우면 본사 화면이 열린다 */
                window.location.hash = ''
              }}
            />
          </div>
          <div className="mt-3">
            <Btn
              size="sm"
              onClick={() => {
                window.location.hash = ''
                setFlash('요양원 로그인으로 돌아왔습니다.')
              }}
            >
              요양원 로그인으로
            </Btn>
          </div>
        </div>
        <p className="mt-3 text-center text-[11px] leading-relaxed text-hq-400">
          본사 운영자는 회원사 승인·요금제·서비스 제어·원격 지원·공통 배포를 맡습니다. 요양원 직원·권한은 각 기관의 5-1·5-4에서 관리합니다.
        </p>
      </div>
    </div>
  )
}
