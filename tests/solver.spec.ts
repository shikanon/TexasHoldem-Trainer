import { expect, test, type Page } from '@playwright/test'
import { presets } from '../src/solver/config'
import type { SolverEvent } from '../src/solver/types'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test('从大厅求解河牌、查看双方行动、练习、缓存并导出', async ({ page }) => {
  await page.goto('/')
  await page.locator('.tile-strategy').click()
  await expect(page).toHaveURL(/#\/solver$/)
  await button(page, '估算内存').click()
  await expect(page.locator('.sl-state')).toContainText('标准树预计')
  await button(page, '开始求解').click()
  await expect(page.locator('.sl-report')).toContainText('达到目标精度')
  await expect(page.locator('.gtr-grid button')).toHaveCount(169)
  await expect(page.locator('.gtr-ev tbody tr')).toHaveCount(4)
  await page.locator('.gtr-actions button').nth(1).click()
  await expect(page.locator('.gtr-heading')).toContainText('IP 后手方行动')
  await expect(page.locator('.gtr-heading')).toContainText('27 BB')
  await button(page, '上一步').click()
  await expect(page.locator('.gtr-heading')).toContainText('OOP 先手方行动')
  await expect(page.locator('.sl-report')).toContainText('已读取本机缓存')
  await button(page, '练习当前节点').click()
  await page.locator('.gtr-options button').first().click()
  await expect(page.locator('dialog')).toContainText('损失')
  await button(page, '关闭').click()
  const file = page.waitForEvent('download')
  await button(page, '导出节点').click()
  expect((await file).suggestedFilename()).toContain('PokerLab-')
  await button(page, '调整设置').click()
  await button(page, '最近求解').click()
  await expect(page.locator('.sl-recent')).toContainText('18 BB')
})

test('转牌进入发牌节点，河牌可回退，切换压缩', async ({ page }) => {
  await page.goto('/#/solver')
  await button(page, '转牌听牌').click()
  await page.getByLabel('内存模式').selectOption('compact')
  await button(page, '开始求解').click()
  await expect(page.locator('.sl-report')).toContainText('16 位压缩')
  await page.locator('.gtr-actions button').first().click()
  await expect(page.locator('.gtr-heading')).toContainText('IP 后手方行动')
  await page.locator('.gtr-actions button').first().click()
  await expect(page.locator('.gtr-deck button:enabled')).toHaveCount(48)
  await button(page, '随机发牌').click()
  await expect(page.locator('.gtr-heading')).toContainText('河牌')
  await button(page, '起点').click()
  await expect(page.locator('.gtr-heading')).toContainText('转牌 · OOP')
  await page.locator('.gtr-actions button').first().click()
  await expect(page.locator('.gtr-heading')).toContainText('IP 后手方行动')
  await page.locator('.gtr-actions button').first().click()
  await button(page, '发河牌 A♠').click()
  await button(page, '从河牌重新配置').click()
  await expect(page.getByLabel('起始底池')).toHaveValue('12')
  await expect(page.getByLabel('有效后手')).toHaveValue('40')
  await expect(page.getByLabel('OOP 先行动范围')).toHaveValue(/:/)
  await button(page, '开始求解').click()
  await expect(page.locator('.gtr-heading')).toContainText('河牌 · OOP')
  await expect(page.locator('.gtr-path')).toHaveCount(0)
})

test('推弃模式本地计算、切换位置和改变有效筹码', async ({ page }) => {
  await page.goto('/#/pushfold')
  await expect(page.locator('.pf-grid button')).toHaveCount(169)
  await expect(page.locator('.pf-legend')).toContainText('58.3%')
  await button(page, 'BB 大盲 · 跟或弃').click()
  await expect(page.locator('.pf-legend')).toContainText('36.7%')
  await button(page, '20 BB').click()
  await expect(page.locator('.pf-legend')).toContainText('20.9%')
  await button(page, '练习此位置').click()
  await expect(page.locator('dialog')).toContainText('推弃练习')
  await button(page, '跟注').click()
  await expect(page.locator('dialog')).toContainText('损失')
})

test('求解服务拦截超限与非法任务，保留双人真实均衡', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop')
  const send = async (fields: object) => {
    const response = await request.post('/api/solver', {
      data: { ...presets[0].data, path: [], estimate: false, ...fields },
    })
    return {
      status: response.status(),
      events: (await response.text())
        .trim()
        .split('\n')
        .map((row) => JSON.parse(row) as SolverEvent),
    }
  }
  for (const fields of [{ pot: -1 }, { oop: 'AcAd', ip: 'AcKd' }, { mem: 50e9 }])
    expect((await send(fields)).status).toBe(400)
  const overflow = await send({
    oop: '*',
    ip: '*',
    board: ['2s', '3d', '4c'],
    pot: 6,
    stack: 94,
    bets: [
      [33, 75],
      [33, 75],
      [33, 75],
    ],
  })
  const estimate = overflow.events.find((e) => e.type === 'estimate')
  expect(estimate?.bytes).toBeGreaterThan(7.5e9)
  expect(estimate?.peakRSS).toBeLessThan(1e9)
  expect(overflow.events.at(-1)?.type).toBe('error')
  expect(overflow.events.some((e) => e.type === 'progress')).toBe(false)
  const analytic = {
    oop: 'AsAh,7h5h',
    ip: 'KcKd',
    board: ['2s', '3d', '4c', 'Jd', '8s'],
    pot: 10,
    stack: 10,
    bets: [[50], [50], [100]],
    jam: false,
    precision: 0.001,
    iterations: 2000,
  }
  const result = (await send(analytic)).events.find((e) => e.type === 'result')
  expect(result?.node.hands.find((h) => h.hand === '7h5h')?.strategy[1]).toBeCloseTo(0.5, 2)
  expect(result?.peakRSS).toBeLessThan(1e8)
  expect(
    (await send({ ...analytic, path: [1] })).events.find((e) => e.type === 'result')?.node.hands[0]
      .strategy[1],
  ).toBeCloseTo(0.5, 2)
})

test('手机与桌面可操作完整参数，无横向溢出', async ({ page }, info) => {
  await page.goto('/#/solver')
  await page.locator('.sl-config .pc-board button[aria-label]').first().click()
  await button(page, '编辑矩阵').first().click()
  for (const width of info.project.name === 'desktop' ? [915, 1024, 1440] : [320, 375, 768]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      1,
    )
  }
  await button(page, '清空').click()
  await button(page, '开始求解').click()
  await expect(page.locator('.sl-state')).toContainText('选好')
})

test('翻牌长任务可主动取消，排队任务随即取得本机计算资源', async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop')
  await page.goto('/#/solver')
  await button(page, 'A 高翻牌').click()
  await page.getByLabel('迭代上限').selectOption('2000')
  await page.getByLabel('目标可利用度').selectOption('0.01')
  await button(page, '开始求解').click()
  await expect(page.locator('.sl-state')).toContainText('当前可利用度')
  const queued = await fetch(baseURL + '/api/solver', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...presets[0].data, estimate: true, path: [] }),
    signal: AbortSignal.timeout(8000),
  })
  const stream = queued.body!.getReader()
  const decoder = new TextDecoder()
  const first = decoder.decode((await stream.read()).value)
  expect(first).toContain('"type":"queue"')
  await button(page, '取消任务').click()
  await expect(page.locator('.sl-state')).toContainText('任务已取消')
  const second = decoder.decode((await stream.read()).value)
  expect(second).toContain('"type":"estimate"')
  await stream.cancel()
  await expect(button(page, '开始求解')).toBeEnabled()
})

test('从教学牌桌带入街初参数，内存超限后可手动精简', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop')
  await page.goto('/#/strategy')
  await button(page, '快速翻牌').click()
  for (const label of ['2♠', '3♦', '4♣'])
    await page.locator('dialog').getByRole('button', { name: label, exact: true }).click()
  await page.locator('dialog .primary').click()
  await button(page, '从本街起点求解 GTO').click()
  await expect(page.getByLabel('起始底池')).toHaveValue('5.5')
  await expect(page.getByLabel('有效后手')).toHaveValue('97.5')
  await page.getByLabel('起始底池').fill('6')
  await page.getByLabel('有效后手').fill('94')
  for (const street of ['翻牌', '转牌', '河牌']) await page.getByLabel(street + '下注').fill('33,75')
  for (const btn of await button(page, '任意牌').all()) await btn.click()
  await button(page, '估算内存').click()
  await expect(button(page, '开始求解')).toBeDisabled()
  await expect(page.locator('.sl-state')).toContainText('超出预算')
  await button(page, '简化行动树').click()
  await expect(page.getByLabel('翻牌下注')).toHaveValue('50')
  await button(page, '估算内存').click()
  await expect(page.locator('.sl-state')).toContainText('压缩树预计')
  await expect(button(page, '开始求解')).toBeEnabled()
})

test('锦标赛 ICM 双盲推弃分别显示双方最佳反应', async ({ page }) => {
  await page.goto('/#/pushfold')
  await button(page, '锦标赛 ICM').click()
  await expect(page.locator('.pf-legend')).toContainText('49.3%')
  await expect(page.getByText('小盲最佳反应增益', { exact: true })).toBeVisible()
  await expect(page.getByText('大盲最佳反应增益', { exact: true })).toBeVisible()
  await button(page, 'BB 大盲 · 跟或弃').click()
  await expect(page.locator('.pf-legend')).toContainText('12.3%')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
})
