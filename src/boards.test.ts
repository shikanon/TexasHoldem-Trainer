import { it, expect } from 'vitest'
import { dealBoard, highGroup, parseBoard, textures } from './boards'

it('parses compact hand histories and rejects malformed or blocked boards', () => {
  expect(parseBoard('aS,10♥️ 5♦，3C 2♠', [], false)).toEqual(['As', 'Th', '5d', '3c', '2s'])
  expect(parseBoard('Js8d4c', [], false)).toEqual(['Js', '8d', '4c'])
  for (const input of ['Ah2d', 'AcKh5h4d2s3h', 'As7C7c', '3a4s5s', 'AsKsQs!', '1d2c3s'])
    expect(typeof parseBoard(input, [], false)).toBe('string')
  expect(parseBoard('As7d2c', ['As'], false)).toContain('重复')
  expect(parseBoard('As7d2c', [], true)).toContain('短牌')
  expect(parseBoard('As7d2c', [], false, 4)).toContain('4 张')
})
it('deals by flop pattern and high card without reusing blocked cards', () => {
  for (const short of [true, false])
    for (const pattern of textures)
      for (const high of [1, 2, 3, 4]) {
        const dead = ['As', '9h']
        const board = dealBoard(pattern, high, 5, dead, short)
        const flop = board.slice(0, 3)
        expect(highGroup(flop)).toBe(high)
        expect(new Set([...dead, ...board]).size).toBe(7)
        expect(parseBoard(board.join(''), dead, short)).toEqual(board)
        if (pattern === '公对') expect(new Set(flop.map((c) => c[0])).size).toBe(2)
        else expect(new Set(flop.map((c) => c[1])).size).toBe(3 - textures.indexOf(pattern))
      }
})
