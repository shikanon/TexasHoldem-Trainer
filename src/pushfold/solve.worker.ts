import { solve, type Params } from './solve'

self.onmessage = ({ data }: MessageEvent<Params>) => {
  self.postMessage(solve(data))
}
