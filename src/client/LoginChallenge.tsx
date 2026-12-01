import { useEffect, useId, useRef, useState } from 'react'
import type { LoginChallenge as Challenge, LoginProof } from '../login.js'
import type { Translate } from './copy.js'

interface Captcha {
  appendTo(element: HTMLElement): void
  onReady(callback: () => void): void
  onSuccess(callback: () => void): void
  onError(callback: () => void): void
  getValidate(): LoginProof | false
  destroy?(): void
}

type InitializeCaptcha = (
  config: Record<string, string | boolean>,
  onInitialize: (captcha: Captcha) => void,
) => void

interface CaptchaWindow extends Window {
  initGeetest?: InitializeCaptcha
  initGeetest4?: InitializeCaptcha
}

const sources = {
  3: 'https://static.geetest.com/static/js/gt.0.4.9.js',
  4: 'https://static.geetest.com/v4/gt4.js',
} as const

function cleanProof(
  value: LoginProof | false,
  version: Challenge['version'],
): LoginProof | undefined {
  if (!value || typeof value !== 'object') return
  if (version === 3 && 'geetest_challenge' in value) {
    const { geetest_challenge, geetest_validate, geetest_seccode } = value
    return { geetest_challenge, geetest_validate, geetest_seccode }
  }
  if (version === 4 && 'lot_number' in value) {
    const { lot_number, captcha_output, pass_token, gen_time } = value
    return { lot_number, captcha_output, pass_token, gen_time }
  }
}

function destroyCaptcha(captcha: Captcha | undefined) {
  try {
    captcha?.destroy?.()
  } catch {
    // A failure in the SDK must not interrupt React cleanup.
  }
}

export function LoginChallenge({
  t,
  challenge,
  onProof,
}: {
  t: Translate
  challenge: Challenge
  onProof: (proof: LoginProof) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const loader = useRef<HTMLDivElement>(null)
  const area = `gh-captcha-${useId().replaceAll(':', '')}`
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    const mount = container.current
    const scripts = loader.current
    const view: CaptchaWindow | null | undefined = mount?.ownerDocument.defaultView
    if (!mount || !scripts || !view) return

    let active = true
    let solved = false
    let captcha: Captcha | undefined
    let script: HTMLScriptElement | undefined
    const isChinese = /^zh(?:-|$)/i.test(view.navigator.language)
    const timeout = view.setTimeout(fail, 12_000)

    function fail() {
      view?.clearTimeout(timeout)
      if (!active) return
      active = false
      destroyCaptcha(captcha)
      mount?.replaceChildren()
      setStatus('failed')
    }

    function start() {
      if (!active || !view || !mount) return
      const initialize = challenge.version === 3 ? view.initGeetest : view.initGeetest4
      if (!initialize) {
        fail()
        return
      }
      const config: Record<string, string | boolean> =
        challenge.version === 3
          ? {
              gt: challenge.id,
              challenge: challenge.challenge,
              product: 'custom',
              area: `#${area}`,
              offline: false,
              new_captcha: true,
              https: true,
              lang: isChinese ? 'zh-cn' : 'en',
            }
          : {
              captchaId: challenge.id,
              riskType: challenge.riskType,
              userInfo: JSON.stringify({ session_id: challenge.sessionId }),
              product: 'float',
              language: isChinese ? 'zho' : 'eng',
              protocol: 'https://',
            }
      try {
        initialize(config, (widget) => {
          if (!active) {
            destroyCaptcha(widget)
            return
          }
          captcha = widget
          try {
            widget.onReady(() => {
              view.clearTimeout(timeout)
              if (active) setStatus('ready')
            })
            widget.onError(fail)
            widget.onSuccess(() => {
              if (!active || solved) return
              try {
                const proof = cleanProof(widget.getValidate(), challenge.version)
                if (proof) {
                  solved = true
                  onProof(proof)
                  return
                }
              } catch {
                // Treat an SDK exception like an unusable callback result.
              }
              fail()
            })
            widget.appendTo(mount)
          } catch {
            fail()
          }
        })
      } catch {
        fail()
      }
    }

    if (challenge.version === 3 ? view.initGeetest : view.initGeetest4) {
      start()
    } else {
      script = scripts.ownerDocument.createElement('script')
      script.src = sources[challenge.version]
      script.onload = start
      script.onerror = fail
      scripts.append(script)
    }

    return () => {
      view.clearTimeout(timeout)
      const widget = active ? captcha : undefined
      active = false
      destroyCaptcha(widget)
      mount.replaceChildren()
      if (script) {
        script.onload = null
        script.onerror = null
        script.remove()
      }
    }
  }, [area, challenge, onProof])

  return (
    <div className="gh-dialog-stack" id={area}>
      <p className="gh-muted">{t('account.login.challenge')}</p>
      {status === 'loading' && (
        <p className="gh-muted" role="status">
          {t('account.login.challengeLoading')}
        </p>
      )}
      {status === 'failed' && (
        <p className="text-sm text-danger" role="alert">
          {t('account.login.challengeFailed')}
        </p>
      )}
      <div ref={container} />
      <div ref={loader} hidden />
    </div>
  )
}
