import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { defaults, type Action, type Lobby, type Table } from '../src/friends/model'

async function unusedPort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  server.close()
  await once(server, 'close')
  if (!address || typeof address === 'string') throw Error('找不到测试端口')
  return address.port
}

// Kill only our isolated preview. This exercises durability without close hooks.
test('好友桌 · 在加注、散桌和绑定账号后强制重启，恢复牌局、牌谱与登录状态', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '每轮只启动一组独立进程')
  test.setTimeout(60000)
  const port = await unusedPort()
  const origin = 'http://127.0.0.1:' + port
  const dir = mkdtempSync(join(tmpdir(), 'pokerlab-restart-'))
  const host = randomBytes(24).toString('hex')
  const guest = randomBytes(24).toString('hex')
  let child: ChildProcess
  async function start() {
    child = spawn(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        'preview',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort',
        '--bypass-lock',
      ],
      {
        env: { ...process.env, POKERLAB_FRIENDS_DIR: dir },
        stdio: ['ignore', 'ignore', 'inherit'],
      },
    )
    await expect
      .poll(
        async () => {
          if (child.exitCode !== null) throw Error('预览服务启动失败')
          return fetch(origin)
            .then((r) => r.ok)
            .catch(() => false)
        },
        { timeout: 10000 },
      )
      .toBe(true)
  }
  async function stop() {
    if (child && child.exitCode === null && !child.signalCode) {
      const exited = once(child, 'exit')
      child.kill('SIGKILL')
      await exited
    }
  }
  async function api<T = Table>(key: string, action: Action): Promise<T> {
    const response = await fetch(origin + '/api/friends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, action }),
    })
    expect(response.status).toBe(200)
    return response.json()
  }
  try {
    await start()
    const club = (await api<Lobby>(host, { op: 'club', name: '甲', title: '周末' })).clubs[0].code
    await api(guest, { op: 'joinClub', name: '乙', code: club })
    const { code } = await api(host, {
      op: 'create',
      name: '甲',
      cfg: { ...defaults, title: '周末牌局', club, seconds: 60 },
    })
    await api(guest, { op: 'join', code, name: '乙' })
    await api(guest, { op: 'sit', code, seat: 1 })
    const first = await api(host, { op: 'start', code })
    const raised = await api(host, { op: 'play', code, turn: first.turn, move: { type: 'raise', to: 8 } })
    await stop()
    await start()
    const restored = await api(host, { op: 'view', code })
    expect(restored.turn).toBe(raised.turn)
    expect(restored.players[0].hole).toEqual(first.players[0].hole)
    expect(restored.players[1].hole).toBeUndefined()
    await page.addInitScript((key) => localStorage.setItem('pl.friends.device', key), guest)
    await page.goto(origin + '/#/friends/' + code)
    await expect(page.getByRole('button', { name: '跟注 6' })).toBeVisible()
    await page.getByRole('button', { name: '弃牌', exact: true }).click()
    await expect(page.locator('.fr-center-board')).toContainText('本手结束')
    for (let i = 2; i <= 11; i++) {
      const r = await api(host, { op: 'start', code })
      await api(r.actor === 0 ? host : guest, { op: 'play', code, turn: r.turn, move: { type: 'fold' } })
    }
    await api(host, { op: 'finish', code })
    await stop()
    await start()
    const home = await api<Lobby>(guest, { op: 'home' })
    expect(home.clubs[0]).toMatchObject({ code: club, members: ['甲', '乙'], rooms: [] })
    expect(home.rooms[0]).toMatchObject({ code, state: '已结束', hands: 11, net: -2 })
    await page.reload()
    await expect(page.getByRole('button', { name: '查看战绩' })).toBeVisible()
    await page.getByRole('button', { name: '牌谱', exact: true }).click()
    const entries = page.locator('dialog details')
    await expect(entries).toHaveCount(10)
    await page.getByRole('button', { name: '加载更早牌谱' }).click()
    await expect(entries).toHaveCount(11)
    await entries.last().locator('summary').click()
    await expect(entries.last()).toContainText('第 1 手')
    await expect(entries.last()).toContainText('加注至 8')
    await expect(entries.last().locator('.pl-card')).toHaveCount(2)
    await expect(page.getByRole('button', { name: '加载更早牌谱' })).toHaveCount(0)

    await page.getByRole('button', { name: '关闭', exact: true }).click()
    await page.getByRole('button', { name: '返回大厅' }).click()
    await page.locator('.fr-bind').click()
    const username = 'restart_' + randomBytes(5).toString('hex')
    const password = randomBytes(16).toString('hex')
    await page.getByLabel('账号', { exact: true }).fill(username)
    await page.getByLabel('密码', { exact: true }).fill(password)
    await page.getByLabel('确认密码').fill(password)
    await page.getByRole('button', { name: '注册并绑定' }).click()
    await page.getByRole('button', { name: '我已保存', exact: true }).click()
    const profile = page.getByRole('button', { name: '账号管理 ' + username })
    await expect(profile).toBeVisible()
    await stop()
    await start()
    await page.reload()
    await expect(profile).toBeVisible()
    await expect(page.locator('.fr-room')).toContainText('11 手 · -2')
    await expect(page.locator('.fr-room')).toContainText(code)
  } finally {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
