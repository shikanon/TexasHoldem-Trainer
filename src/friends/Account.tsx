import { useState } from 'react'
import { BadgeCheck, Eye, EyeOff, KeyRound, LockKeyhole, LogOut, ShieldCheck, UserRound } from 'lucide-react'
import { Dialog } from '../parts'
import { usernamePattern } from './model'
import { PasswordDialog, type PasswordMode } from './Recovery'
import type { Session } from './useFriends'

type Mode = 'login' | 'register' | 'profile' | PasswordMode
export function AccountDialog({
  s,
  initial,
  initialUsername = '',
  close,
}: {
  s: Session
  initial: Mode
  initialUsername?: string
  close: () => void
}) {
  const [mode, setMode] = useState(initial)
  const [username, setUsername] = useState(initialUsername)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [visible, show] = useState(false)
  const [nick, setNick] = useState(s.nick)
  const { account, rooms, clubs } = s.lobby
  const profile = mode === 'profile' || !!account
  const register = mode === 'register'
  const hasData = rooms.length > 0 || clubs.length > 0

  function switchTo(next: Mode) {
    setMode(next)
    setPassword('')
    setConfirm('')
    show(false)
    s.fail('')
  }
  if (mode === 'change' || mode === 'reset' || mode === 'renew') {
    return (
      <PasswordDialog
        key={mode}
        mode={mode}
        s={s}
        initialUsername={account?.username ?? username}
        back={() => switchTo(account ? 'profile' : 'login')}
        forgot={() => switchTo('reset')}
        close={close}
      />
    )
  }
  async function submit() {
    if (s.busy) return
    if (profile) {
      const nickname = nick.trim()
      if (!nickname) return s.fail('请输入昵称')
      if (account) await s.request({ op: 'rename', nickname })
      else {
        localStorage.setItem('pl.friends.nick', nickname)
        s.setNick(nickname)
        close()
      }
      return
    }
    const id = username.trim()
    if (!usernamePattern.test(id)) return s.fail('账号需为 3–24 位，可用中文、字母、数字、下划线和短横线。')
    if (password.length < 8 || !password.trim()) return s.fail('密码至少 8 位，不能全为空格。')
    if (register) {
      if (password !== confirm) return s.fail('两次输入的密码不一致。')
      if (!nick.trim()) return s.fail('请输入昵称')
      await s.request({ op: 'register', username: id, password, nickname: nick.trim() })
    } else await s.request({ op: 'login', username: id, password })
  }
  const nickname = (
    <label className="fr-auth-field">
      牌桌昵称
      <input
        aria-label="牌桌昵称"
        autoComplete="nickname"
        value={nick}
        maxLength={12}
        onChange={(e) => setNick(e.target.value)}
        placeholder="牌友看到的名字"
      />
    </label>
  )
  return (
    <Dialog title={account ? '我的好友桌账号' : profile ? '游客昵称' : '好友桌账号'} close={close}>
      <form
        className="fr-auth"
        method="post"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {profile ? (
          <>
            {account && (
              <div className="fr-profile">
                <span className="fr-ico">
                  <BadgeCheck size={22} />
                </span>
                <div>
                  <b>{account.username}</b>
                  <small>
                    {rooms.length} 个牌局 · {clubs.length} 个俱乐部
                  </small>
                </div>
              </div>
            )}
            {nickname}
            <small>修改昵称仅对新建或首次加入的牌桌生效。</small>
          </>
        ) : (
          <>
            <div className="fr-auth-tabs">
              <button
                type="button"
                disabled={s.busy}
                aria-pressed={!register}
                onClick={() => switchTo('login')}
              >
                账号登录
              </button>
              <button
                type="button"
                disabled={s.busy}
                aria-pressed={register}
                onClick={() => switchTo('register')}
              >
                注册账号
              </button>
            </div>
            <div className="fr-auth-note">
              <ShieldCheck size={18} />
              <div>
                {register
                  ? hasData
                    ? '注册会把当前游客的 ' +
                      rooms.length +
                      ' 个牌局、' +
                      clubs.length +
                      ' 个俱乐部及战绩、牌谱绑定到新账号。'
                    : '注册后，换设备登录同一服务即可找回牌局、俱乐部、战绩和牌谱。'
                  : hasData
                    ? '登录后显示账号存档。当前游客记录单独保留，退出登录后可查看。'
                    : '登录原账号即可找回牌局、俱乐部、战绩和牌谱。请连接开桌时的同一服务。'}
              </div>
            </div>
            <label className="fr-auth-field">
              账号
              <input
                aria-label="账号"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={register ? '3–24 位中文、字母、数字、_ 或 -' : '输入好友桌账号'}
              />
            </label>
            {register && nickname}
            <div className="fr-auth-field">
              <label htmlFor="fr-password">密码</label>
              <div className="fr-password">
                <input
                  id="fr-password"
                  name="password"
                  value={password}
                  type={visible ? 'text' : 'password'}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  maxLength={128}
                  placeholder={register ? '请设置 8–128 位密码' : '输入密码'}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={visible ? '隐藏密码' : '显示密码'}
                  onClick={() => show(!visible)}
                >
                  {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            {register && (
              <label className="fr-auth-field">
                确认密码
                <input
                  type="password"
                  name="confirm"
                  autoComplete="new-password"
                  maxLength={128}
                  value={confirm}
                  placeholder="再次输入密码"
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
            )}
            {!window.isSecureContext && <small>当前为 HTTP 连接。请仅在可信网络登录，并使用独立密码。</small>}
          </>
        )}
        {s.alert && (
          <p role="alert" className="fr-error">
            {s.alert}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={s.busy}>
          {!profile && <KeyRound size={16} />}
          {s.busy ? '处理中…' : profile ? '保存昵称' : register ? '注册并绑定' : '登录'}
        </button>
        {account ? (
          <>
            <div className="fr-security-actions">
              <button
                type="button"
                className="btn ghost"
                disabled={s.busy}
                onClick={() => switchTo('change')}
              >
                <LockKeyhole size={15} />
                修改密码
              </button>
              <button type="button" className="btn ghost" disabled={s.busy} onClick={() => switchTo('renew')}>
                <ShieldCheck size={15} />
                {account.needsRecovery ? '生成找回码' : '更新找回码'}
              </button>
            </div>
            <button
              type="button"
              className="btn ghost"
              disabled={s.busy}
              onClick={() => s.request({ op: 'logout' })}
            >
              <LogOut size={15} />
              退出登录
            </button>
          </>
        ) : (
          <div className={mode === 'login' ? 'between' : ''}>
            <button
              type="button"
              className="fr-auth-link"
              disabled={s.busy}
              onClick={() => switchTo(profile ? 'login' : 'profile')}
            >
              <UserRound size={15} />
              {profile ? '返回账号登录' : '修改游客昵称'}
            </button>
            {mode === 'login' && (
              <button
                type="button"
                className="fr-auth-link accent"
                disabled={s.busy}
                onClick={() => switchTo('reset')}
              >
                忘记密码？
              </button>
            )}
          </div>
        )}
      </form>
    </Dialog>
  )
}
