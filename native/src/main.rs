// SPDX-License-Identifier: AGPL-3.0-or-later

mod config;
mod memory;
mod report;

use config::{Mode, Query, Request, Step};
use postflop_solver::{compute_exploitability, finalize, solve_step, PostFlopGame};
use serde::{de::DeserializeOwned, Serialize};
use std::fs::File;
use std::io::{self, BufRead, Read, Write};

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum Event {
    Estimate {
        normal: u64,
        compact: u64,
        bytes: u64,
        compressed: bool,
        #[serde(rename = "peakRSS")]
        peak: u64,
    },
    Progress {
        iteration: u32,
        exploitability: f32,
    },
    Result {
        iteration: u32,
        exploitability: f32,
        node: report::Node,
        #[serde(rename = "peakRSS")]
        peak: u64,
    },
    Error {
        message: String,
    },
}

fn send(event: Event) {
    let mut out = io::stdout().lock();
    if serde_json::to_writer(&mut out, &event).is_err()
        || out.write_all(b"\n").and_then(|_| out.flush()).is_err()
    {
        std::process::exit(1);
    }
}

fn line(reader: &mut impl BufRead) -> Result<Option<String>, String> {
    const MAX: u64 = 256 * 1024;
    let mut text = String::new();
    let n = reader
        .take(MAX + 1)
        .read_line(&mut text)
        .map_err(|_| "读取请求失败")?;
    if n as u64 > MAX {
        return Err("求解请求过长".into());
    }
    Ok((n > 0).then_some(text))
}

fn parse<T: DeserializeOwned>(text: &str) -> Result<T, String> {
    serde_json::from_str(text).map_err(|_| "求解参数格式无效".into())
}

fn inspect(game: &mut PostFlopGame, path: &[Step], iteration: u32, exploitability: f32) {
    match report::node(game, path) {
        Ok(node) => send(Event::Result {
            iteration,
            exploitability,
            node,
            peak: memory::peak_rss(),
        }),
        Err(message) => send(Event::Error { message }),
    }
}

fn run() -> Result<(), String> {
    let mut input = io::stdin().lock();
    let request: Request = parse(&line(&mut input)?.ok_or("缺少求解请求")?)?;

    // Share the capacity across all development and preview servers. A kernel
    // file lock is also released on forced cancellation and memory exits.
    let _lock = match std::env::var_os("POKERLAB_LOCK_FILE") {
        Some(path) => {
            let file = File::options()
                .read(true)
                .write(true)
                .create(true)
                .truncate(false)
                .open(path)
                .map_err(|_| "无法创建本地求解器锁文件")?;
            file.try_lock()
                .map_err(|_| "已有其他服务在使用本机求解器，请稍后重试")?;
            Some(file)
        }
        None => None,
    };

    memory::watch()?;
    let n = std::thread::available_parallelism()
        .map_or(1, usize::from)
        .min(8);
    let threads = std::env::var("RAYON_NUM_THREADS")
        .ok()
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(n)
        .clamp(1, n);
    rayon::ThreadPoolBuilder::new()
        .num_threads(threads)
        .build_global()
        .map_err(|_| "求解线程初始化失败")?;

    let mut game = request.game()?;
    let (normal, compact) = game.memory_usage();
    let compressed = matches!(request.mode, Mode::Compact) || normal > memory::TREE_LIMIT;
    let bytes = if compressed { compact } else { normal };
    send(Event::Estimate {
        normal,
        compact,
        bytes,
        compressed,
        peak: memory::peak_rss(),
    });
    if bytes > memory::TREE_LIMIT {
        return Err(
            "压缩后仍超过本地求解树 7.5 GB 预算，请减少下注尺度、缩小范围或改从下一街开始".into(),
        );
    }
    if request.estimate {
        return Ok(());
    }

    game.allocate_memory(compressed);
    let mut iteration = 0;
    let mut exploitability;
    loop {
        // Evaluate the exact best response on the full configured tree,
        // relative to the initial pot, not to the current node's pot.
        exploitability =
            compute_exploitability(&game) * 100.0 / game.tree_config().starting_pot as f32;
        if !exploitability.is_finite() {
            return Err("求解出现数值异常，请调整手牌权重或筹码深度".into());
        }
        exploitability = exploitability.max(0.0);
        send(Event::Progress {
            iteration,
            exploitability,
        });
        if iteration == request.iterations || (iteration > 0 && exploitability <= request.precision)
        {
            break;
        }
        let batch = (request.iterations - iteration).min(10);
        for _ in 0..batch {
            solve_step(&game, iteration);
            iteration += 1;
        }
    }
    finalize(&mut game);
    inspect(&mut game, &request.path, iteration, exploitability);
    while let Some(text) = line(&mut input)? {
        match parse::<Query>(&text) {
            Ok(query) => inspect(&mut game, &query.path, iteration, exploitability),
            Err(message) => send(Event::Error { message }),
        }
    }
    Ok(())
}

fn main() {
    if let Err(message) = run() {
        send(Event::Error { message });
        std::process::exit(1);
    }
}
