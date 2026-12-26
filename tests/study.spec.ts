import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { initial } from '../src/state'
import { presets } from '../src/solver/config'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  for (const d of await page.locator('dialog[open]').all())
    expect(await d.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
}
test('导入真实格式牌谱、还原筹码、精确评分及诊断下钻', async ({ page }) => {
  await page.goto('/#/history')
  await button(page, '批量导入').click()
  const txt = readFileSync('tests/fixtures/heads-up.txt', 'utf8')
  await page.getByLabel('粘贴牌谱').fill(txt + '\n' + txt)
  await button(page, '检查牌谱').click()
  await expect(page.getByRole('dialog')).toContainText('重复 1')
  await fits(page)
  await button(page, '导入 1 手').click()
  await page.locator('.hand-list button').first().click()
  await button(page, '从翻前范围库载入双方范围').click()
  await expect(page.locator('.pc-root [role=status]')).toContainText('已载入翻前范围')
  await button(page, '河牌 · 跟注').click()
  await expect(page.locator('.study-stats')).toContainText('25.0%')
  await expect(page.locator('.pc-root')).toContainText('有效后手 77 BB')
  await page.getByLabel('OOP · BB范围').fill('KK,JJ,AJs,98s')
  await page.getByLabel('IP · BTN（我）范围').fill('AQs,TT,AJs')
  await button(page, '确认范围并评分').click()
  await expect(page.locator('.pc-root [role=status]')).toContainText('所选损失', { timeout: 20000 })
  await fits(page)
  await page.goto('/#/profile')
  await page.getByText('深度诊断', { exact: false }).first().click()
  await expect(page.getByText(/平均 EV 损失/)).toBeVisible()
  await page.getByLabel('诊断街次').selectOption({ label: '翻牌' })
  await expect(page.locator('.study-stats')).toContainText('0 / 1 次机会')
  await fits(page)
  await page.getByRole('button', { name: /复盘 →/ }).click()
  await expect(page.getByText('逐街分析')).toBeVisible()
})
test('查看混合策略、练习、将双方范围传入翻后求解器', async ({ page }) => {
  await page.goto('/#/preflop')
  await expect(page.locator('.study-matrix button')).toHaveCount(338)
  await button(page, '开池 → 3-Bet → 跟注').click()
  await expect(page.getByText(/底池 15.5 BB/)).toBeVisible()
  await page.locator('.study-matrix').first().getByRole('button', { name: 'AA', exact: true }).click()
  await expect(page.locator('.study-matrix button[aria-pressed=true]')).toHaveCount(2)
  await button(page, '测一测').last().click()
  await page.getByRole('dialog').getByRole('button', { name: '弃牌' }).click()
  await expect(page.getByRole('dialog')).toContainText('最高频率')
  await button(page, '关闭').click()
  await page.getByLabel('开池位').selectOption('CO')
  await page.getByLabel('防守位').selectOption('BTN')
  await page.getByLabel('有效筹码').selectOption('40')
  await expect(page.getByText(/底池 13.5 BB/)).toBeVisible()
  await fits(page)
  await button(page, '带入翻后求解器 →').click()
  await expect(page.getByLabel('起始底池')).toHaveValue('13.5')
  await expect(page.getByLabel('有效后手')).toHaveValue('34')
  await expect(page.getByLabel('OOP 先行动范围')).toHaveValue(/:/)
})
test('双方范围随下注路径更新', async ({ page }) => {
  await page.goto('/#/solver')
  await button(page, '开始求解').click()
  const duel = page.locator('.gtr .study-detail')
  await duel.locator('summary').click()
  await expect(duel.locator('.study-matrix button')).toHaveCount(338)
  const before = await duel.locator('summary').innerText()
  await duel.locator('.street-bins button').first().click()
  await expect(duel).toContainText('权益 0–10%')
  await page.locator('.gtr-actions button').nth(1).click()
  await expect(duel.locator('summary')).not.toHaveText(before)
  await fits(page)
})
test('原题纠正后，换牌重新求解并单列新题正确率', async ({ page }) => {
  const a = {
    date: 1234,
    source: 'strategy',
    topic: 'GTO 求解 · 河牌',
    question: '河牌测试',
    options: ['弃牌', '跟注'],
    selected: '弃牌',
    correct: '跟注',
    loss: 0.5,
    lossUnit: 'BB',
    ok: false,
    explanation: '原题',
    variant: { kind: 'post', settings: presets[0].data, hand: 'KhQh', player: 'oop', path: [] },
  }
  await page.addInitScript((profile) => localStorage.setItem('pl:profile:v1', JSON.stringify(profile)), {
    ...initial,
    answers: [{ ...a, review: true, date: 2345, ok: true, loss: undefined }, a],
  })
  await page.goto('/#/focus')
  await button(page, '生成相似牌局').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('起始范围', { timeout: 15000 })
  await dialog.locator('.fc-options button').first().click()
  await expect(dialog).toContainText('可剥削度')
  await fits(page)
  await button(page, '返回诊断').click()
  await expect(page.getByText('新题正确率').locator('..')).toContainText('1 次')
})
test.describe('模拟商业接口', () => {
  test.use({ serviceWorkers: 'block' })
  test('三人单街云端接口样例按估价、确认、查询、浏览后续节点运行', async ({ page }) => {
    const calls: string[] = []
    await page.route('**/api/gecko', (route) => {
      const data = route.request().postDataJSON()
      calls.push(data.op)
      const json =
        data.op === 'info'
          ? { mode: 'test', local: true }
          : data.op === 'estimate'
            ? { credits: 2, exact: true }
            : data.op === 'solve'
              ? { id: 'slv_test', status: 'complete', board: data.spot.board, credits: 2, livemode: false }
              : data.node === 'n0'
                ? {
                    node_id: 'n0',
                    type: 'decision',
                    pot: 750,
                    player: 0,
                    actions: ['c', 'b250'],
                    frequencies: [0.5, 0.5],
                    hands: { AsAh: { range: 1, strategy: [0.5, 0.5], evs: null } },
                    children: { c: 'n1', b250: 'n2' },
                  }
                : { node_id: 'n1', type: 'boundary', pot: 750 }
      return route.fulfill({ json })
    })
    await page.goto('/#/cloud')
    await button(page, '发送参数并免费核价').click()
    await expect(button(page, '限额提交求解')).toBeDisabled()
    await page.getByRole('checkbox').check()
    await button(page, '限额提交求解').click()
    await page.getByRole('button', { name: /过牌 · 50/ }).click()
    await expect(page.getByText('本街路径结束。')).toBeVisible()
    await button(page, '上一步').click()
    await expect(page.getByLabel('查看组合')).toHaveValue('AsAh')
    await fits(page)
    expect(calls.filter((x) => x === 'solve')).toHaveLength(1)
  })
})
