import { calculate, type Spot } from './showdown'
self.onmessage = ({ data }: MessageEvent<Spot>) => {
  try {
    const result = calculate(data, (progress) => self.postMessage({ progress }))
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '无法完成计算' })
  }
}
