// Convert only structural markers. The common parser still replays all chips,
// cards and streets; an unrecognised or unbalanced hand never receives a score.
export const boundary = /\n(?=(?:PokerStars (?:Zoom )?Hand #|(?:GGPoker )?Poker Hand #|Winamax Poker - ))/
export function normalize(text: string) {
  const lines = text
    .trim()
    .replace(/\r/g, '')
    .split('\n')
    .map((v) => v.trim())
  const head = lines[0]
  if (/^(GGPoker )?Poker Hand #/.test(head)) {
    const match = head.match(/^(?:GGPoker )?Poker Hand #([A-Z]*\d+):\s*(.*)$/i)
    if (
      !match ||
      /cash drop|second (?:board|flop)|run it twice|short deck|bomb pot|insurance|cashout/i.test(text)
    )
      throw Error('暂不支持此 GG 牌谱类型')
    const [, , rest] = match
    lines[0] = 'PokerStars Hand #1: ' + rest.replace(/Hold['’]?em No Limit/i, "Hold'em No Limit")
    // No timezone is included in some HH exports; retain the wall time as UTC.
    if (/\d\d:\d\d:\d\d$/.test(head)) lines[0] += ' UTC'
    const data = lines
      .map((l) => l.replace(/: collected /, ' collected ').replace(/\]\s*\[/g, '] ['))
      .join('\n')
    return { text: data, room: 'GGPoker', id: match[1], prefix: 'gg' }
  }
  if (head.startsWith('Winamax Poker - ')) {
    const m = head.match(/HandId:\s*#([\d-]+).*?Hold'?em no limit\s*\(([^)]+)\)\s*-\s*(.+)$/i)
    if (!m || /second board|run it twice|bounty jackpot/i.test(text))
      throw Error('暂不支持此 Winamax 牌谱类型')
    const amounts = m[2].replace(/[€$£ ]/g, '').split('/')
    if (amounts.length !== 2 && amounts.length !== 3) throw Error('盲注格式有误')
    lines[0] =
      'PokerStars Hand #1: ' +
      (head.includes('Tournament') ? 'Tournament #1, ' : '') +
      "Hold'em No Limit (" +
      amounts.slice(-2).join('/') +
      ') - ' +
      m[3]
    const names: string[] = []
    const data = lines
      .map((l) => {
        const seat = l.match(/^Seat (\d+): (.+) \(([$€£]?[\d.,]+)[$€£]?(?:, [^)]*)?\)$/)
        if (seat) {
          names.push(seat[2])
          return 'Seat ' + seat[1] + ': ' + seat[2] + ' (' + seat[3] + ' in chips)'
        }
        const name = names.find(
          (n) =>
            l.startsWith(n + ' ') &&
            /^(posts|calls|folds|checks|bets|raises|shows)\b/.test(l.slice(n.length + 1)),
        )
        if (name) l = name + ': ' + l.slice(name.length + 1).replace(/^posts ante /, 'posts the ante ')
        return l
          .replace(/(\d)[€$£]/g, '$1')
          .replace(/\]\[/g, '] [')
          .replace('*** PRE-FLOP ***', '*** HOLE CARDS ***')
      })
      .join('\n')
    return { text: data, id: m[1], room: 'Winamax', prefix: 'wm' }
  }
  return { text, room: 'PokerStars', prefix: 'ps', id: '' }
}
export const room = (id: string) =>
  id.startsWith('gg-')
    ? 'GGPoker'
    : id.startsWith('wm-')
      ? 'Winamax'
      : id.startsWith('ps-')
        ? 'PokerStars'
        : 'PokerLab'
