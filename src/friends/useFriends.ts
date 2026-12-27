import { useCallback, useEffect, useRef, useState } from 'react'
import type { AccountAction, Action, HistoryPage, Lobby, Recovery, Table } from './model'

const authEvent = 'pl.friends.authChanged'
function retireGuest(key: string) {
  if (localStorage.getItem('pl.friends.device') === key) {
    localStorage.removeItem('pl.friends.device')
    localStorage.removeItem('pl.friends.nick')
  }
}
function identity() {
  const existing = localStorage.getItem('pl.friends.device')
  if (existing && /^[0-9a-f]{48}$/.test(existing)) return existing
  const key = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  localStorage.setItem('pl.friends.device', key)
  return key
}
function routeCode() {
  return location.hash.match(/^#\/friends\/(\d{6})$/)?.[1] ?? ''
}
export function useFriends(defaultName: string) {
  const [recovery, setRecovery] = useState<Recovery>()
  const [revision, refresh] = useState(0)
  const [nick, setNick] = useState(() => localStorage.getItem('pl.friends.nick') || defaultName.slice(0, 12))
  // The server compares this hint with the cookie before accepting an action.
  const viewer = useRef<string | undefined>(undefined)
  const profileLoaded = useRef(false)
  const [lobby, setLobby] = useState<Lobby>({ rooms: [], clubs: [] })
  const [room, setRoom] = useState<Table>()
  const [code, setCode] = useState(routeCode)
  const [invite, setInvite] = useState('')
  const [origin, setOrigin] = useState(location.origin)
  const [error, fail] = useState('')
  const [offline, setOffline] = useState(false)
  const [busy, loading] = useState(false)
  const sequence = useRef(0)
  const pending = useRef(false)
  const offset = useRef(0)
  const reset = useCallback(() => {
    sequence.current++
    viewer.current = undefined
    profileLoaded.current = false
    setRoom(undefined)
    setRecovery(undefined)
    setLobby({ rooms: [], clubs: [] })
    setInvite('')
    setNick(localStorage.getItem('pl.friends.nick') || defaultName.slice(0, 12))
    refresh((n) => n + 1)
  }, [defaultName])
  const request = useCallback(
    async (action: Action | AccountAction, quiet = false) => {
      if (pending.current) return
      if (!quiet) {
        loading(true)
        pending.current = true
        fail('')
      }
      const n = ++sequence.current
      const control = new AbortController()
      const timeout = setTimeout(() => control.abort(), 6000)
      try {
        const key = identity()
        const response = await fetch('./api/friends', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key,
            action,
            account: viewer.current ?? (action.op === 'home' ? undefined : ''),
          }),
          signal: control.signal,
          cache: 'no-store',
        })
        const data = await response.json()
        if (n !== sequence.current) return
        setOffline(false)
        if (!response.ok) {
          fail(data.error || '操作未完成，请重试')
          if (response.status === 401) {
            if (!profileLoaded.current && viewer.current)
              fail('未能保持登录，请允许此站点使用 Cookie 后重新登录。')
            if (data.renewGuest) retireGuest(key)
            reset()
          } else if (action.op === 'view' && response.status === 409) {
            setRoom(undefined)
            location.hash = '/friends'
          }
          return
        }
        if ('ok' in data) {
          if (action.op === 'register') retireGuest(key)
          reset()
          if (action.op === 'register' || action.op === 'login')
            viewer.current = action.username.trim().toLowerCase()
          if (data.recoveryCode)
            setRecovery({
              username: data.username,
              code: data.recoveryCode,
              login: action.op === 'changePassword' || action.op === 'resetPassword',
            })
          if (action.op !== 'renewRecovery') localStorage.setItem(authEvent, String(Date.now()))
          return data as { ok: true }
        }
        const host = response.headers.get('X-Friends-Host')
        if (host) setOrigin(location.protocol + '//' + host)
        if ('name' in action && !viewer.current) localStorage.setItem('pl.friends.nick', action.name)
        if (action.op === 'history') return data as HistoryPage
        if ('players' in data) {
          offset.current = data.serverTime - Date.now()
          setRoom(data as Table)
          setInvite('')
          if (routeCode() !== data.code) location.hash = '/friends/' + data.code
        } else {
          if (data.account && !profileLoaded.current) setNick(data.account.nickname)
          profileLoaded.current = true
          viewer.current = data.account?.username ?? ''
          setLobby(data as Lobby)
        }
        return data as Table | Lobby
      } catch {
        if (sequence.current === n) setOffline(true)
      } finally {
        clearTimeout(timeout)
        if (!quiet) {
          pending.current = false
          loading(false)
        }
      }
    },
    [reset],
  )
  useEffect(() => {
    const route = () => {
      const next = routeCode()
      sequence.current++
      setCode(next)
      setRoom((current) => (current?.code === next ? current : undefined))
      setInvite('')
    }
    const changed = (e: StorageEvent) => {
      if (e.key === authEvent || e.key === null) reset()
    }
    addEventListener('storage', changed)
    addEventListener('hashchange', route)
    return () => {
      sequence.current++
      removeEventListener('storage', changed)
      removeEventListener('hashchange', route)
    }
  }, [reset])
  useEffect(() => {
    if (recovery) return
    let stopped = false
    let timer: number
    async function poll() {
      if (room && room.code === code) {
        await request({ op: 'view', code }, true)
      } else if (!room) {
        const data = await request({ op: 'home' }, true)
        if (!stopped && code && data && 'rooms' in data && routeCode() === code) {
          if (data.rooms.some((r) => r.code === code)) await request({ op: 'view', code }, true)
          else setInvite(code)
        }
      }
      if (!stopped) timer = window.setTimeout(poll, room ? 800 : 4500)
    }
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [room?.code, code, request, revision, recovery])
  useEffect(() => {
    if (!error) return
    const timeout = setTimeout(() => fail(''), 4500)
    return () => clearTimeout(timeout)
  }, [error])
  const alert = offline ? '无法连接好友桌服务，正在重试。请确认已启动 PokerLab 服务。' : error
  return {
    revision,
    recovery,
    dismissRecovery: () => setRecovery(undefined),
    room,
    lobby,
    invite,
    nick,
    setNick,
    origin,
    busy,
    request,
    alert,
    fail,
    now: Date.now() + offset.current,
  }
}
export type Session = ReturnType<typeof useFriends>
