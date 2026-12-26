import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { plan } from '../src/lab/model'
import { initial } from '../src/state'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}
test('同一条线路换位，独立完成十手并保留报告', async ({ page }) => {
  test.setTimeout(100000)
  await page.goto('/#/lab')
  await page.getByLabel('训练牌面').selectOption('单色')
  await btn(page, '开始十手专项').click()
  const felt = page.locator('.lab-table')
  await expect(felt).toContainText('IP 后手', { timeout: 20000 })
  await fits(page)
  const board = await felt.locator('.pl-cards').first().innerText()
  const hand = await felt.locator('.pl-cards').last().innerText()
  await btn(page, '换位到 OOP').click()
  await expect(felt).toContainText('OOP 先手', { timeout: 15000 })
  expect(await felt.locator('.pl-cards').first().innerText()).toEqual(board)
  expect(await felt.locator('.pl-cards').last().innerText()).not.toEqual(hand)
  await page.locator('.lab-actions button').first().click()
  await btn(page, '换位到 IP').click()
  expect(await felt.locator('.pl-cards').last().innerText()).toEqual(hand)
  for (let i = 0; i < 10; i++) {
    await expect(felt).toContainText('IP 后手', { timeout: 15000 })
    await page.locator('.lab-actions button').last().click()
    await expect(page.locator('.lab-feedback')).toContainText('EV 损失')
    await btn(page, i === 9 ? '查看十手报告' : '下一手').click()
  }
  await expect(page.getByText('十手报告')).toBeVisible()
  await expect(page.locator('.study-detail')).toHaveCount(10)
  await fits(page)
  await page.reload()
  await expect(page.locator('.lab-recent')).toHaveCount(1)
})
test('满足样本门槛提供推荐，平台样本与练习分列', async ({ page }) => {
  const { boards } = plan('双色', 5, 0, 'oop')
  const answers = boards.flatMap((board, i) =>
    [0, 1].map((j) => ({
      source: 'strategy',
      date: Date.now(),
      ok: false,
      loss: 1,
      lossUnit: 'BB',
      question: '决策' + i + '-' + j,
      topic: '河牌',
      spot: { board, seat: 'oop', pot: 15.5, gap: 0.12 },
      selected: '弃牌',
      correct: '跟注',
      explanation: 'x',
    })),
  )
  await page.addInitScript((p) => localStorage.setItem('pl:profile:v1', JSON.stringify(p)), {
    ...initial,
    answers,
  })
  await page.goto('/#/lab')
  await expect(btn(page, '开始推荐的十手')).toBeVisible()
  await page.getByLabel('诊断样本').selectOption('复盘')
  await expect(btn(page, '开始推荐的十手')).toHaveCount(0)
  await page.getByLabel('诊断样本').selectOption('练习')
  await btn(page, '开始推荐的十手').click()
  await expect(page.locator('.lab-table')).toContainText('OOP 先手', { timeout: 15000 })
  await expect(page.locator('.lab-route button')).toHaveCount(3)
})
test('9 人深筹码范围可练习 4-Bet 和 5-Bet，对照抽水', async ({ page }) => {
  await page.goto('/#/preflop')
  await btn(page, '线下 8 人 · 150 BB').click()
  await btn(page, '面对 4-Bet').click()
  await expect(page.getByText(/底池 45.5 BB/)).toBeVisible()
  await page.getByLabel('人数').selectOption('9')
  await page.getByLabel('开池位').selectOption('LJ')
  await page.getByLabel('模型与抽水').selectOption({ label: '双人入池 · 无抽水' })
  await expect(page.locator('.pf-trail')).toContainText('LJ')
  await fits(page)
  await btn(page, '面对 5-Bet').click()
  await expect(btn(page, '翻前已全下')).toBeDisabled()
  await btn(page, '测一测').last().click()
  await expect(page.getByRole('dialog')).toContainText('5-Bet')
  await btn(page, '弃牌').click()
  await expect(page.getByRole('dialog')).toContainText('最高频率')
})
test('跨平台牌谱库可筛选、保存、查重、导出及撤销', async ({ page }) => {
  const mix = ['gg', 'winamax', 'heads-up']
    .map((s) => readFileSync('tests/fixtures/' + s + '.txt', 'utf8'))
    .join('\n')
  await page.goto('/#/history')
  async function store() {
    await btn(page, '批量导入').click()
    await page.getByLabel('粘贴牌谱').fill(mix)
    await btn(page, '检查牌谱').click()
    await btn(page, '存入历史牌谱库').click()
  }
  await store()
  await expect(page.getByText('筛选结果 · 3 手')).toBeVisible()
  await fits(page)
  await page.getByLabel('平台').selectOption('Winamax')
  await expect(page.locator('.archive-item')).toHaveCount(1)
  await page.locator('.archive-item').click()
  await page.getByLabel(/复盘笔记/).fill('留意转牌')
  await btn(page, '收藏对局').click()
  await btn(page, '对局列表').click()
  await expect(page.locator('.archive-item')).toContainText('★')
  await page.reload()
  await btn(page, '历史牌谱库').click()
  await btn(page, '只看收藏').click()
  await expect(page.locator('.archive-item')).toHaveCount(1)
  await page.locator('.archive-item').click()
  await expect(page.getByLabel(/复盘笔记/)).toHaveValue('留意转牌')
  await btn(page, '对局列表').click()
  await store()
  await expect(page.getByText(/库内重复 3 手/)).toBeVisible()
  await page.getByLabel('导入批次').selectOption({ index: 1 })
  const [download] = await Promise.all([page.waitForEvent('download'), btn(page, '导出整批').click()])
  const data = JSON.parse(readFileSync(await download.path(), 'utf8'))
  expect(data).toHaveLength(3)
  expect(JSON.stringify(data)).toContain('留意转牌')
  page.once('dialog', (dialog) => dialog.accept())
  await btn(page, '撤销整批').click()
  await expect(page.getByText('筛选结果 · 0 手')).toBeVisible()
})
test('完成十二题评估，重载后可以查看与重练', async ({ page }) => {
  await page.goto('/#/map')
  await page.getByText('阶段能力评估').click()
  await btn(page, '开始评估 · 12 题').click()
  for (let i = 0; i < 12; i++) {
    await page.locator('.drill-options button').first().click()
    await btn(page, i === 11 ? '提交评估' : '下一题').click()
  }
  await expect(page.locator('details')).toHaveCount(12)
  await fits(page)
  await page.reload()
  await page.getByText('阶段能力评估').click()
  await expect(page.getByLabel('评估记录')).toBeVisible()
  await page.locator('details summary').first().click()
  await btn(page, '重练这个节点').click()
  await expect(page.locator('.drill-prompt')).toBeVisible()
})
test('转牌路径换位不提前泄露河牌，回到终点保留先前选牌', async ({ page }) => {
  await page.goto('/#/solver')
  await btn(page, '转牌听牌').click()
  await btn(page, '开始求解').click()
  await page.locator('.gtr-actions button').first().click()
  await expect(page.locator('.gtr-heading')).toContainText('IP 后手方行动')
  await page.locator('.gtr-actions button').first().click()
  await btn(page, '发河牌 A♠').click()
  await expect(page.locator('.gtr-heading')).toContainText('河牌')
  await btn(page, '换位练习').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.lab-table')).toContainText('河牌')
  const holding = await dialog.locator('.lab-table .pl-cards').last().innerText()
  await btn(page, '换位到 IP').click()
  await expect(dialog.locator('.lab-table')).toContainText('转牌')
  await expect(dialog.locator('.lab-table .pl-cards').first().locator('.pl-card')).toHaveCount(4)
  await expect(dialog.locator('.lab-route')).not.toContainText('A♠')
  await dialog.locator('.lab-route button').last().click()
  expect(await dialog.locator('.lab-table .pl-cards').last().innerText()).toEqual(holding)
  await fits(page)
})
