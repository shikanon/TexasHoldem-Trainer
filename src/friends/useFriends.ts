import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, HistoryPage, Lobby, Table } from './model'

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
  const [key] = useState(identity)
  const [nick, setNick] = useState(() => localStorage.getItem('pl.friends.nick') || defaultName.slice(0, 12))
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
  const request = useCallback(
    async (action: Action, quiet = false) => {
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
        const response = await fetch('./api/friends', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, action }),
          signal: control.signal,
          cache: 'no-store',
        })
        const data = await response.json()
        if (n !== sequence.current) return
        setOffline(false)
        if (!response.ok) {
          fail(data.error || '操作未完成，请重试')
          if (action.op === 'view' && response.status === 409) {
            setRoom(undefined)
            location.hash = '/friends'
          }
          return
        }
        const host = response.headers.get('X-Friends-Host')
        if (host) setOrigin(location.protocol + '//' + host)
        if ('name' in action) localStorage.setItem('pl.friends.nick', action.name)
        if (action.op === 'history') return data as HistoryPage
        if ('players' in data) {
          offset.current = data.serverTime - Date.now()
          setRoom(data as Table)
          setInvite('')
          if (routeCode() !== data.code) location.hash = '/friends/' + data.code
        } else setLobby(data as Lobby)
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
    [key],
  )
  useEffect(() => {
    const route = () => {
      const next = routeCode()
      sequence.current++
      setCode(next)
      setRoom((current) => (current?.code === next ? current : undefined))
      setInvite('')
    }
    addEventListener('hashchange', route)
    return () => {
      sequence.current++
      removeEventListener('hashchange', route)
    }
  }, [])
  useEffect(() => {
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
  }, [room?.code, code, request])
  useEffect(() => {
    if (!error) return
    const timeout = setTimeout(() => fail(''), 4500)
    return () => clearTimeout(timeout)
  }, [error])
  const alert = offline ? '无法连接好友桌服务，正在重试。请确认已启动 PokerLab 服务。' : error
  return {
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
