import { calculateRange, type RangeSpot } from './range'
self.onmessage = ({ data }: MessageEvent<RangeSpot>) => {
  try {
    const result = calculateRange(data, (progress) => self.postMessage({ progress }))
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '无法完成范围计算' })
  }
}
