import { test, expect, vi } from 'vitest'
import { dispatch, localAccess } from '../../server/gecko'
import { encodeSpot, type Operation } from './contract'
const spot = {
  board: ['As', '7d', '2c'],
  pot: 7.5,
  ranges: ['AhKh:0.5', 'JdJh', '99'],
  stacks: [200, 150.25, 220],
  sizes: [33, 75],
}
const start: Operation = {
  op: 'solve',
  budget: 2,
  confirmed: 'test',
  spot,
  key: 'aa5db095-695d-42c8-b0a9-df62101356e1',
}
test('only loopback sockets and same-origin browsers have access', () => {
  expect(localAccess('127.0.0.1', 'localhost:4173', 'http://localhost:4173', 'same-origin')).toBe(true)
  expect(localAccess('127.0.0.1', 'p.example', 'https://p.example', 'same-origin')).toBe(false)
  expect(localAccess('192.168.0.5', 'localhost:4173', 'http://localhost:4173', 'same-origin')).toBe(false)
  expect(localAccess('::1', 'localhost:4173', 'http://localhost:4174', 'cross-site')).toBe(false)
})
test('converts BB to integer chips and checks for a possible joint deal', () => {
  const out = encodeSpot(spot)
  expect(out).toMatchObject({ pot: 750, stacks: [20000, 15025, 22000], bet_sizes: [0.33, 0.75] })
  expect(Object.values(out.ranges[0])).toEqual([0.5])
  expect(encodeSpot({ ...spot, ranges: ['AA', 'AQ'], stacks: [200] })).toMatchObject({ stack: 20000 })
  expect(() => encodeSpot({ ...spot, ranges: ['AA', 'AA', 'KK'] })).toThrow(/同时/)
  expect(() => encodeSpot({ ...spot, stacks: [100] })).toThrow()
})
test('commercial gateway enforces budget, mode, idempotency and official node endpoints', async () => {
  const call = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) =>
    Response.json({ id: 'slv_test', status: 'complete', livemode: false }),
  )
  const key = 'gecko_test_fixture'
  await dispatch(key, { op: 'estimate', spot }, call)
  expect(call.mock.calls[0][0]).toBe('https://api.gtogecko.com/v1/estimates')
  await dispatch(key, start, call)
  await dispatch(key, start, call)
  expect(call.mock.calls[1][0]).toBe('https://api.gtogecko.com/v1/solves')
  expect(call.mock.calls[2][1]!.headers).toHaveProperty('Idempotency-Key', start.key)
  expect(call.mock.calls[2][1]!.body).toBe(call.mock.calls[1][1]!.body)
  expect(JSON.parse(String(call.mock.calls[1][1]!.body))).toMatchObject({ max_credits: 2 })
  await dispatch(key, { op: 'status', id: 'slv_test' }, call)
  for (const node of ['n0', 'r:0:c:b33']) await dispatch(key, { op: 'node', id: 'slv_test', node }, call)
  expect(call.mock.calls[5][0]).toBe('https://api.gtogecko.com/v1/solves/slv_test/nodes/r:0:c:b33')
  await expect(dispatch(key, { op: 'node', id: 'slv_test', node: '../account' }, call)).rejects.toThrow()
  await expect(dispatch('gecko_live_fixture', start, call)).rejects.toThrow(/变更/)
  await expect(dispatch('', start, call)).rejects.toThrow(/密钥|KEY/)
  expect(call).toHaveBeenCalledTimes(6)
})
