import { startOneUseServer } from './offline'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function open(page: Page, id: string) {
  await page.goto('/#/' + id)
  await expect(page.locator('main> :not(.loading)').first()).toBeVisible()
}
const errors = new WeakMap<Page, string[]>()
test.beforeEach(({ page }) => {
  errors.set(page, [])
  page.on('pageerror', (e) => errors.get(page)!.push(e.message))
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))

test('各入口均能独立加载，窄屏不横向溢出', async ({ page }, info) => {
  const sizes = info.project.name === 'desktop' ? [1280, 1024, 915] : [320, 390, 768]
  for (const route of [
    'home',
    'scenario',
    'play',
    'strategy',
    'map',
    'cash',
    'mtt',
    'learn',
    'tasks',
    'profile',
    'settings',
    'history',
    'tools',
    'river',
  ]) {
    await open(page, route)
    for (const width of sizes) {
      await page.setViewportSize({ width, height: 820 })
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect.soft(extra, route + ' ' + width).toBeLessThanOrEqual(1)
    }
  }
})
test('签到、昵称、备份与恢复', async ({ page }) => {
  await open(page, 'home')
  await button(page, '每日签到').click()
  await page.getByText('签到领取 +50').click()
  await button(page, '关闭').click()
  await expect(page.locator('.wallet')).toContainText('650')
  await open(page, 'settings')
  await page.getByRole('textbox').fill('训练者')
  await button(page, '保存昵称').click()
  await page.getByRole('checkbox').check()
  await expect(page.locator('html')).toHaveAttribute('data-four', 'true')
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, '导出备份').click()])
  await page.getByRole('textbox').fill('临时昵称')
  await button(page, '保存昵称').click()
  await page.locator('[type=file]').setInputFiles(await file.path())
  await button(page, '确认替换').click()
  await expect(page.getByRole('textbox')).toHaveValue('训练者')
  await open(page, 'home')
  await expect(button(page, '已签到')).toBeVisible()
})
test('实战出牌、持久化、收藏、逐步回放与带牌重练', async ({ page }) => {
  await open(page, 'home')
  await button(page, '开始实战').click()
  await button(page, '单挑').click()
  await button(page, '开始实战').click()
  await expect(button(page, '弃牌')).toBeVisible()
  await page.reload()
  await button(page, '弃牌').click()
  await button(page, '复盘').click()
  await page.locator('.hand-list button').first().click()
  await button(page, '收藏对局').click()
  await page.locator('textarea').fill('观察翻前位置')
  await button(page, '下一步').click()
  await button(page, '直接查看结果').click()
  await expect(page.locator('.rec-neg')).toHaveText('-0.5 BB')
  await page.reload()
  await button(page, '收藏夹').click()
  await page.locator('.hand-list button').click()
  await expect(page.locator('textarea')).toHaveValue('观察翻前位置')
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, '导出牌谱').click()])
  const record = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(record.note).toBe('观察翻前位置')
  expect(record.hand.net).toBe(-0.5)
  expect(record.hand.hole).toHaveLength(2)
  expect(record.hand.showdown).toBeUndefined()
  await button(page, '用当前牌面构建场景').click()
  await expect(button(page, '开始练习')).toBeVisible()
})
test('特训答题、解锁与 3-bet 牌面复现', async ({ page }) => {
  await open(page, 'home')
  await button(page, '特训地图').click()
  await button(page, '进入地图').click()
  await button(page, '开始练习').click()
  for (const answer of ['我', '62.5%', '5.5 BB']) {
    await page.locator('.drill-options button').filter({ hasText: answer }).click()
    if (answer !== '5.5 BB') await button(page, '下一题').click()
  }
  await expect(page.getByText('已掌握本节点')).toBeVisible()
  await button(page, '下一节点').click()
  await button(page, '带入场景训练').click()
  await button(page, '开始练习').click()
  await expect(page.getByRole('button', { name: /跟注.*8\.5/ })).toBeVisible()
  await button(page, '弃牌').click()
  await expect(button(page, '下一手')).toBeVisible()
  await open(page, 'map')
  await expect(page.getByText('1 / 12 个节点')).toBeVisible()
})
test('河牌练习给出实算 EV 并记录', async ({ page }) => {
  await open(page, 'river')
  await button(page, '锦标赛泡沫').click()
  await button(page, '弃牌').click()
  await expect(page.getByText('本手 EV 损失')).toBeVisible()
  await expect(page.getByText('1 / 10', { exact: true })).toBeVisible()
  await button(page, '下一手').click()
  await open(page, 'profile')
  await expect(page.getByText('河牌 · 锦标赛泡沫')).toBeVisible()
})
test('自定义河牌面对下注并完成摊牌', async ({ page }) => {
  await open(page, 'scenario')
  await button(page, '河牌抓诈').click()
  await button(page, '开始练习').click()
  await page.getByRole('button', { name: /跟注.*24/ }).click()
  await expect(button(page, '下一手')).toBeVisible()
  await button(page, '复盘').click()
  await page.locator('.hand-list button').click()
  await button(page, '直接查看结果').click()
  await expect(page.locator('.replay-green')).toContainText('80 BB')
})
test('策略矩阵、收藏、节点练习与计算器', async ({ page }) => {
  await open(page, 'strategy')
  await expect(page.locator('main')).toContainText('AKs')
  await button(page, '保存策略').click()
  await page.locator('dialog input').fill('我的策略样本')
  await page.locator('dialog .primary').click()
  await button(page, '练习该节点').click()
  await page.locator('dialog .st-dialog-actions button').first().click()
  await expect(button(page, '下一手')).toBeVisible()
  await page.locator('dialog [aria-label=关闭]').click()
  await open(page, 'tools')
  await expect(page.locator('#pc-output')).toContainText('%')
  for (const t of ['底池赔率', '诈唬防守', 'ICM']) await button(page, t).click()
  await expect(button(page, 'ICM')).toHaveAttribute('aria-pressed', 'true')
})
for (const route of ['cash', 'mtt'])
  test(route + ' 测验断点、提交与报告', async ({ page }) => {
    await open(page, route)
    await button(page, '开始测试').click()
    for (let i = 1; i <= 36; i++) {
      if (i === 4) {
        await page.reload()
        await page.getByRole('button', { name: /继续测验.*4 题/ }).click()
      }
      await page.locator('.learn-options button').first().click()
      await button(page, i === 36 ? '提交并查看报告' : '提交并继续').click()
    }
    await expect(page.getByText('分项表现')).toBeVisible()
    await expect(page.getByText('逐题解析')).toBeVisible()
    await open(page, 'home')
    await expect(page.getByText('查看报告')).toBeVisible()
  })
test('录入外部对局，逐街行动并保存已知结果', async ({ page }) => {
  await open(page, 'history')
  await button(page, '手动录牌').click()
  await page.locator('main select').first().selectOption('2')
  if ((page.viewportSize()?.width || 1000) < 500) await page.setViewportSize({ width: 320, height: 720 })
  await button(page, '开始录入').click()
  expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  for (const c of ['A♠', 'A♥']) await button(page, c).click()
  await button(page, '跟注 0.5').click()
  await button(page, '过牌').click()
  for (const c of ['K♠', 'Q♥', '2♣']) await button(page, c).click()
  await button(page, '下注 1').click()
  await button(page, '弃牌').click()
  await button(page, '保存并复盘').click()
  await button(page, '直接查看结果').click()
  await expect(page.locator('.rec-neg')).toHaveText('-1 BB')
  await open(page, 'profile')
  await expect(page.locator('.rec-metrics strong').first()).toHaveText('0')
})
test('锦标赛升盲设置、暂离与恢复', async ({ page }) => {
  await open(page, 'play')
  await button(page, '锦标赛').click()
  await button(page, '3人').click()
  await button(page, '10 BB').click()
  await button(page, '每 3 手').click()
  await button(page, '开始锦标赛').click()
  await expect(button(page, '弃牌')).toBeVisible()
  await button(page, '退出牌桌').click()
  await button(page, '暂离并保存进度').click()
  await button(page, '开始实战').click()
  await expect(button(page, '弃牌')).toBeVisible()
  await button(page, '弃牌').click()
  await expect(button(page, '下一手')).toBeVisible()
  await page.reload()
  await button(page, '下一手').click()
  await expect(page.locator('.pg-module')).toContainText('第 1 级')
})
test('范围对抗编辑和非法输入', async ({ page }) => {
  await open(page, 'tools')
  await button(page, '范围对抗').click()
  await page.locator('#pc-rt-0').fill('KK+, AQs:50%')
  await page.locator('#pc-rt-1').fill('76s')
  await expect(page.locator('#pc-rt-0')).toHaveAttribute('aria-invalid', 'false')
  await button(page, '编辑矩阵').first().click()
  await expect(page.locator('.pc-range-grid button')).toHaveCount(169)
  await page.locator('#pc-rt-1').fill('QQQ')
  await expect(page.locator('#pc-rt-1')).toHaveAttribute('aria-invalid', 'true')
})
test('新手课程入口，错题立即重做并保留状态', async ({ page }) => {
  await open(page, 'home')
  await button(page, '新手入门').click()
  await expect(page.getByRole('heading', { name: '从发牌到摊牌' })).toBeVisible()
  await page.locator('.learn-options button:visible').filter({ hasText: '弃牌' }).click()
  await open(page, 'mistakes')
  await button(page, '过牌').click()
  await expect(page.getByText(/已答对 · 过牌/)).toBeVisible()
  await page.reload()
  await expect(page.getByText('已纠正')).toBeVisible()
})
test('缓存后离线进入尚未访问过的模块', async ({ page, context, browserName }) => {
  const server = await startOneUseServer()
  try {
    await page.goto(server.origin)
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  } finally {
    await server.stop()
  }
  // WebKit's emulated offline mode rejects navigation before dispatching
  // to the worker. On every engine the HTTP server is already gone.
  if (browserName === 'chromium') await context.setOffline(true)
  const other = await context.newPage()
  const response = await other.goto(server.origin + '#/strategy')
  expect(response?.fromServiceWorker()).toBe(true)
  await expect(other.locator('main')).toContainText('AKs')
  await button(other, '权益曲线').click()
  await expect(other.getByText(/每类起手牌抽样/)).toBeVisible()
  await other.goto(server.origin + '#/cash')
  await expect(button(other, '开始测试')).toBeVisible()
  await other.goto(server.origin + '#/preflop')
  await expect(other.locator('.study-matrix button')).toHaveCount(338)
  await other.getByLabel('有效筹码').selectOption('200')
  await expect(other.getByText(/有效后手 197.5 BB/)).toBeVisible()
  await other.close()
})
test('每日特训任务达到条件后仅能领取一次', async ({ page }) => {
  await open(page, 'map')
  await button(page, '开始练习').click()
  for (const answer of ['我', '62.5%', '5.5 BB', '8.5 BB', '37.8%']) {
    await page.locator('.drill-options button').filter({ hasText: answer }).click()
    if (answer === '37.8%') break
    await button(page, answer === '5.5 BB' ? '下一节点' : '下一题').click()
  }
  await open(page, 'tasks')
  await button(page, '领取').click()
  await expect(button(page, '已领取')).toBeDisabled()
  await page.reload()
  await expect(button(page, '已领取')).toBeDisabled()
  await expect(page.locator('main .reward-balance')).toContainText('700')
})
