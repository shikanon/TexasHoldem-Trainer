import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const local = resolve('.toolchain')
if (existsSync(join(local, 'cargo/bin/cargo'))) {
  process.env.RUSTUP_HOME = join(local, 'rustup')
  process.env.CARGO_HOME = join(local, 'cargo')
  process.env.PATH = join(local, 'cargo/bin') + ':' + process.env.PATH
}

const mode = process.argv[2] === 'test' ? 'test' : 'build'
const result = spawnSync('cargo', [mode, '--release', '--locked', '--manifest-path', 'native/Cargo.toml'], {
  stdio: 'inherit',
})
if (result.error) {
  console.error('找不到 Rust 工具链，请安装 Rust stable 和 Cargo。https://rustup.rs/')
  process.exit(1)
}
process.exit(result.status ?? 1)
