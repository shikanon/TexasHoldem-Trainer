import type { Decision } from './decisions'
export function summarize(rows: Decision[]) {
  const unique = Array.from(new Map(rows.map((d) => [d.hand.id, d.hand])).values())
  const settled = unique.filter((h) => !h.incomplete)
  const pre = rows.filter((x) => x.street === '翻前')
  const first = [...new Set(pre.map((d) => d.hand.id))]
  const perHand = (match: (r: Decision) => boolean) => new Set(pre.filter(match).map((d) => d.hand.id)).size
  const rate = (title: string, chances: Decision[], kind: string) => ({
    title,
    n: chances.length,
    k: chances.filter((r) => r.move.kind === kind).length,
  })
  // Keep only the latest local assessment per decision and require target convergence.
  const scored = rows
    .flatMap((d) => {
      const assessment = d.hand.assessments?.find((g) => g.index === d.index)
      return assessment && assessment.gap <= 0.3 ? [{ d, assessment }] : []
    })
    .sort((a, b) => b.assessment.loss - a.assessment.loss)
  return {
    scored,
    unique,
    settled,
    net: settled.reduce((s, h) => s + h.net, 0),
    rates: [
      { title: 'VPIP', n: first.length, k: perHand((d) => ['call', 'raise'].includes(d.move.kind)) },
      { title: 'PFR', n: first.length, k: perHand((d) => d.move.kind === 'raise') },
      rate(
        '3-Bet',
        pre.filter((d) => d.raises === 1 && d.call > 0 && d.behind > d.call),
        'raise',
      ),
      rate(
        '弃对 3-Bet',
        pre.filter((d) => d.vs3),
        'fold',
      ),
      rate(
        '翻牌持续下注',
        rows.filter((d) => d.canCbet),
        'bet',
      ),
      rate(
        '弃对持续下注',
        rows.filter((d) => d.vsCbet),
        'fold',
      ),
    ],
  }
}
