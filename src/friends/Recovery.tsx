import { useState } from 'react'
import { ArrowLeft, Check, Copy, Download, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react'
import { Dialog } from '../parts'
import { normalizeRecovery, usernamePattern, type Recovery } from './model'
import type { Session } from './useFriends'

export function RecoveryDialog({ recovery, done }: { recovery: Recovery; done: () => void }) {
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState('')
  const { username, code, login } = recovery
  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(code)
      else {
        const input = document.createElement('textarea')
        input.value = code
        input.style.position = 'fixed'
        input.style.opacity = '0'
        document.querySelector('dialog[open]')!.append(input)
        try {
          input.select()
          if (!document.execCommand('copy')) throw Error()
        } finally {
          input.remove()
        }
      }
      setCopied(true)
      setMessage('')
    } catch {
      setMessage('请长按选中找回码，手动复制或下载保存。')
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          'PokerLab 好友桌\n服务 ' +
            location.origin +
            '\n账号 ' +
            username +
            '\n找回码 ' +
            code +
            '\n\n请私下保管，用于忘记密码时重置。更新或使用后本码失效。\n',
        ],
        { type: 'text/plain;charset=utf-8' },
      ),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'PokerLab-好友桌找回码.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  return (
    <Dialog title={login ? '密码已更新' : '保存找回码'} close={done}>
      <div className="fr-auth-note">
        <ShieldCheck size={20} />
        <span>
          {login
            ? '所有设备已退出。保存新找回码后，请用新密码登录。原有牌局和记录都已保留。'
            : '忘记密码时，凭账号和这组找回码就能重设密码。'}
        </span>
      </div>
      <div className="fr-recovery">
        <small>账号　{username}</small>
        <code aria-label="找回码">{code}</code>
        <div>
          <button className="btn ghost" onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? '已复制' : '复制找回码'}
          </button>
          <button className="btn ghost" onClick={download}>
            <Download size={15} />
            下载保存
          </button>
        </div>
      </div>
      <small role="status">
        {message || '找回码仅显示一次。请单独保存，不要发给他人。以前的找回码已失效。'}
      </small>
      <button className="btn primary" onClick={done}>
        {login ? '我已保存，去登录' : '我已保存'}
      </button>
    </Dialog>
  )
}

export type PasswordMode = 'change' | 'reset' | 'renew'
export function PasswordDialog({
  s,
  mode,
  initialUsername,
  back,
  close,
  forgot,
}: {
  s: Session
  mode: PasswordMode
  initialUsername: string
  back: () => void
  close: () => void
  forgot: () => void
}) {
  const [username, setUsername] = useState(initialUsername)
  const [current, setCurrent] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [visible, show] = useState(false)
  const reset = mode === 'reset'
  const renew = mode === 'renew'
  const account = s.lobby.account
  const title = reset
    ? '忘记密码'
    : renew
      ? account?.needsRecovery
        ? '生成找回码'
        : '更新找回码'
      : '修改密码'
  async function submit() {
    if (s.busy) return
    if (reset) {
      if (!usernamePattern.test(username.trim())) return s.fail('请输入原好友桌账号。')
      if (!/^[A-F0-9]{32}$/.test(normalizeRecovery(code))) return s.fail('请输入完整的 32 位找回码。')
    } else if (current.length < 8 || !current.trim()) return s.fail('请输入当前密码。')
    if (renew) return s.request({ op: 'renewRecovery', currentPassword: current })
    if (password.length < 8 || !password.trim()) return s.fail('新密码至少 8 位，不能全为空格。')
    if (password !== confirm) return s.fail('两次输入的新密码不一致。')
    if (reset)
      return s.request({
        op: 'resetPassword',
        username: username.trim(),
        recoveryCode: code,
        newPassword: password,
      })
    if (current === password) return s.fail('新密码不能与当前密码相同。')
    return s.request({ op: 'changePassword', currentPassword: current, newPassword: password })
  }
  return (
    <Dialog title={title} close={close}>
      <form
        className="fr-auth fr-password-form"
        method="post"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="fr-auth-note">
          <ShieldCheck size={19} />
          <span>
            {reset
              ? '请输入账号和此前保存的一次性找回码。重置后所有设备需重新登录，牌局和战绩会保留。'
              : renew
                ? '请验证当前密码。生成新码后，旧找回码立即失效，密码不变。'
                : '修改后所有设备需重新登录，并会获得新的找回码。牌局、俱乐部、战绩和牌谱都会保留。'}
          </span>
        </div>
        {reset ? (
          <>
            <label className="fr-auth-field">
              账号
              <input
                name="username"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                readOnly={!!account}
                maxLength={24}
                value={username}
                placeholder="输入原账号"
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <label className="fr-auth-field">
              找回码
              <input
                name="recovery"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                autoCorrect="off"
                maxLength={96}
                value={code}
                placeholder="粘贴或输入 32 位找回码"
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <input type="hidden" autoComplete="username" name="username" value={account?.username ?? ''} />
            <label className="fr-auth-field">
              当前密码
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                maxLength={128}
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                placeholder="输入当前密码"
              />
            </label>
          </>
        )}
        {!renew && (
          <>
            <div className="fr-auth-field">
              <label htmlFor="fr-new-pass">新密码</label>
              <div className="fr-password">
                <input
                  id="fr-new-pass"
                  name="newPassword"
                  type={visible ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="设置 8–128 位新密码"
                />
                <button
                  type="button"
                  aria-label={visible ? '隐藏新密码' : '显示新密码'}
                  onClick={() => show(!visible)}
                >
                  {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            <label className="fr-auth-field">
              确认新密码
              <input
                type="password"
                name="confirm"
                autoComplete="new-password"
                maxLength={128}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="再次输入新密码"
              />
            </label>
          </>
        )}
        {reset && <small>仍记得密码？登录后可重新生成找回码。两者都丢失时无法自助找回。</small>}
        {!window.isSecureContext && <small>当前为 HTTP 连接。请仅在可信网络操作。</small>}
        {s.alert && (
          <p role="alert" className="fr-error">
            {s.alert}
          </p>
        )}
        <button type="submit" disabled={s.busy} className="btn primary">
          <KeyRound size={16} />
          {s.busy ? '处理中…' : renew ? '生成新找回码' : reset ? '重置密码' : '确认修改'}
        </button>
        <div className="between">
          <button type="button" disabled={s.busy} className="fr-auth-link" onClick={back}>
            <ArrowLeft size={14} />
            {account ? '返回账号管理' : '返回登录'}
          </button>
          {!reset && (
            <button type="button" disabled={s.busy} className="fr-auth-link accent" onClick={forgot}>
              忘记密码？
            </button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
