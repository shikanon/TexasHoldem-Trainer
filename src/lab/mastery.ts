import { drills } from '../drills'
import { shuffle } from '../poker'
import type { Answer, Profile } from '../state'
import { day } from '../state'
import type { Attempt } from '../shared'
const pick = (a: number[]) => shuffle(a)[0]
export function assessment(id: number) {
  const open = pick([2, 2.25, 2.5, 3, 3.5]),
    three = pick([9, 10, 11, 12]),
    pot = pick([8, 12, 16, 20, 24]),
    bet = pot * pick([0.25, 0.5, 0.75, 1, 1.5])
  const outs = pick([4, 6, 8, 9, 12, 15]),
    worse = pick([6, 7, 8, 9]),
    better = pick([3, 4, 5])
  const ace = pick([0, 1, 2]),
    remaining = pick([2, 3]),
    size = pick([0.33, 0.5, 0.75, 1]),
    units = pick([12, 16, 20, 24, 28])
  const pct = (n: number) => (100 * n).toFixed(1) + '%'
  const bb = (n: number) => +n.toFixed(2) + ' BB'
  function make(
    key: string,
    question: string,
    correct: string,
    distractors: string[],
    explanation: string,
  ): Attempt {
    const options = shuffle([
      correct,
      ...shuffle([...new Set(distractors)].filter((x) => x !== correct)).slice(0, 2),
    ])
    return {
      assessment: id,
      source: 'map',
      topic: drills.find((d) => d.id === key)!.title,
      question: '阶段评估 · ' + question,
      correct,
      options,
      explanation,
      selected: '',
      ok: false,
    }
  }
  return [
    make(
      'position',
      '按钮开到 ' +
        bb(open) +
        ' 偷盲，盲注 0.5 / 1，无前注。假设遇到抵抗就输掉开池额，需要两位盲注一起弃牌的最低概率？',
      pct(open / (open + 1.5)),
      [pct(1.5 / (open + 1.5)), pct(open / (2 * open + 1.5)), pct(open / (open + 1))],
      '风险是开池总额，收益是两位盲注。保本弃牌率 = 风险 ÷（风险 + 收益）。',
    ),
    make(
      'threebet',
      'BTN 开到 ' + bb(open) + '，SB 弃牌，BB 加到 ' + bb(three) + '。BTN 需要再补多少筹码才能跟注？',
      bb(three - open),
      [bb(three), bb(three - 1), bb(three + open)],
      '已投入的开池金额仍在这一轮下注里，跟注只补差额。',
    ),
    make(
      'ace',
      '翻牌 A♠ 7♦ 2♣，你手上还有 ' + ace + ' 张 A。对手还有几种 AA 组合？',
      String(((3 - ace) * (2 - ace)) / 2),
      ['0', '1', '3', '6'],
      '从未出现的 A 中任取两张，顺序不影响组合。',
    ),
    make(
      'king',
      'K 高翻牌，手牌加公共牌一共三张同花色。未知牌中仍有 ' +
        outs +
        ' 张指定的非同花补牌。只算这组补牌，转牌命中的概率？',
      pct(outs / 47),
      [pct(outs / 46), pct(outs / 52), pct(outs / 45)],
      '已知 5 张，下一张从 47 张未知牌中发出。不能把后门听牌直接算作命中。',
    ),
    make(
      'middle',
      'J♣ T♥ 6♦ 翻牌，你拿 9♣ 8♠。已知其余明牌中有 ' +
        (4 - remaining) +
        ' 张 Q，且没有 7。多少张转牌能直接成顺？',
      String(remaining + 4),
      ['4', '5', '6', '7', '8'],
      '两端都能补成顺子。四张 7 加上未出现的 Q。',
    ),
    make(
      'low',
      '9♠ 8♦ 6♠ 三人底池，原有 ' +
        bb(pot) +
        '。对手下注 ' +
        bb(bet) +
        '，另一家跟注，你再跟注后的总底池是多少？',
      bb(pot + 3 * bet),
      [bb(pot + bet), bb(pot + 2 * bet), bb(3 * bet)],
      '两次对手投入和自己的一次跟注都要加到初始底池。',
    ),
    make(
      'blank',
      '转牌面对全下，只剩一张牌。已知自己的两张牌和四张公共牌，恰好有 ' +
        outs +
        ' 张干净补牌且没有平分。河牌赢率？',
      pct(outs / 46),
      [pct(outs / 47), pct(outs / 52), pct(outs / 45)],
      '只剩一张待发的牌，分母为 52 − 6 = 46。',
    ),
    make(
      'over',
      '高张转牌，底池 ' +
        bb(units) +
        '，你用零摊牌价值的手牌下注 ' +
        bb(units * size) +
        '，被跟就放弃。至少需要多少弃牌率？',
      pct(size / (1 + size)),
      [pct(size / (1 + 2 * size)), pct(size), pct(1 / (1 + size))],
      '诈唬只在对手弃牌时赢得原池。用下注额除以原池加下注额。',
    ),
    make(
      'flush',
      '转牌公共牌中三张红桃，你手中有 ' + (3 - remaining) + ' 张红桃。未见牌中还有多少张红桃？',
      String(13 - 3 - (3 - remaining)),
      ['8', '9', '10', '11'],
      '一门花色共 13 张，依次扣除公共牌和自己手中的红桃。',
    ),
    make(
      'value',
      '河牌下注 ' +
        bb(bet) +
        '，对手一定跟注，范围内 ' +
        worse +
        ' 个更弱和 ' +
        better +
        ' 个更强组合等权，没有平分或加注。相比过牌，下注增量 EV？',
      bb(((worse - better) * bet) / (worse + better)),
      [bb((bet * worse) / (worse + better)), bb(bet), bb(-bet)],
      '过牌可以实现当前摊牌价值，额外收益只看对方跟注后赢或输的一份下注。',
    ),
    make(
      'bluff',
      '河牌极化下注 ' +
        bb(bet) +
        ' 到 ' +
        bb(pot) +
        ' 的底池，价值牌必胜、诈唬必败。要让抓诈牌跟弃无差别，诈唬应占下注范围的多少？',
      pct(bet / (pot + 2 * bet)),
      [pct(bet / (pot + bet)), pct(pot / (pot + 2 * bet)), pct(bet / pot)],
      '抓诈跟注保本权益等于跟注成本除以跟注后底池。诈唬占比不同于诈唬和价值组合之比。',
    ),
    make(
      'catch',
      '河牌底池 ' +
        bb(pot) +
        '，对手全下 ' +
        bb(bet) +
        '。面对 ' +
        better +
        ' 个诈唬和 ' +
        worse +
        ' 个价值组合，等权且只赢诈唬。跟注相对弃牌的 EV？',
      bb(((pot + 2 * bet) * better) / (worse + better) - bet),
      [bb((pot * better) / (worse + better)), bb(-bet), bb(bet)],
      '跟注 EV = 赢率 × 跟注后总池 − 跟注成本。已投入的筹码不再算作成本。',
    ),
  ]
}
export function exams(p: Profile) {
  const all = new Map<number, Answer[]>()
  for (const a of p.answers)
    if (a.assessment && !a.review) {
      if (!all.has(a.assessment)) all.set(a.assessment, [])
      all.get(a.assessment)!.push(a)
    }
  return [...all]
    .filter(([, rows]) => rows.length === drills.length)
    .map(([id, rows]) => ({ id, rows, n: rows.filter((a) => a.ok).length }))
}
export function mastery(p: Profile) {
  const completed = exams(p)
  const byTopic = drills.map((d) => {
    const attempts = p.answers.filter(
      (a) => a.source === 'map' && !a.assessment && !a.review && a.topic === d.title,
    )
    const done = p.completed.includes(d.id)
    const tests = completed.flatMap((e) => e.rows.filter((a) => a.topic === d.title))
    const dates = new Set(
      tests
        .slice(0, 2)
        .filter((a) => a.ok)
        .map((a) => day(a.date)),
    )
    const level = !done
      ? attempts.length || tests.length
        ? 1
        : 0
      : dates.size === 2
        ? 4
        : tests[0]?.ok
          ? 3
          : 2
    return {
      d,
      level,
      label: ['待学习', '练习中', '已通关', '已验证', '稳定'][level],
      due: done && (!tests.length || Date.now() - tests[0].date >= 7 * 86400000),
    }
  })
  return { byTopic, completed }
}
