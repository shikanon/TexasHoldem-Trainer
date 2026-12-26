// SPDX-License-Identifier: AGPL-3.0-or-later

//! Count live Rust allocations, including the solver, BEFORE calling the system
//! allocator. This is in addition to the solver's estimate and the RSS guard.
//! All limits are decimal bytes. Reserve headroom for work buffers, threads,
//! allocator metadata and process memory that does not pass through GlobalAlloc.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

pub const TREE_LIMIT: u64 = 7_500_000_000;
const HEAP_LIMIT: usize = 8_000_000_000;
const RSS_LIMIT: u64 = 8_800_000_000;
const ABSTRACT_LIMIT: usize = 128_000_000;
const MEMORY_EXIT: i32 = 86;

struct Meter;
#[global_allocator]
static ALLOCATOR: Meter = Meter;
static LIMIT: AtomicUsize = AtomicUsize::new(HEAP_LIMIT);
static RESERVED: AtomicUsize = AtomicUsize::new(0);

// These short-lived buffers dominate DCFR's allocation count. Charge the
// process in chunks to avoid a shared atomic in each inner loop. Unused credit
// remains charged, including when a thread exits. Only a fixed pool is used.
const CHUNK: usize = 256 * 1024;
thread_local! { static CREDIT: Cell<usize> = const { Cell::new(0) }; }

fn reserve(bytes: usize) {
    CREDIT.with(|credit| {
        let available = credit.get();
        if bytes <= available {
            credit.set(available - bytes);
        } else {
            let charge = (bytes - available).max(CHUNK);
            let limit = LIMIT.load(Relaxed);
            if charge > limit || RESERVED.fetch_add(charge, Relaxed) > limit - charge {
                // Never panic, allocate or try to serialize JSON in GlobalAlloc.
                unsafe { libc::_exit(MEMORY_EXIT) }
            }
            credit.set(available + charge - bytes);
        }
    });
}

fn release(bytes: usize) {
    CREDIT.with(|credit| {
        let available = credit.get() + bytes;
        if available >= 2 * CHUNK {
            RESERVED.fetch_sub(available - CHUNK, Relaxed);
            credit.set(CHUNK);
        } else {
            credit.set(available);
        }
    });
}

// SAFETY: all pointer operations use the original System allocator and layout.
// The default realloc path allocates a new block before releasing the old one,
// so temporary duplication is always accounted for.
unsafe impl GlobalAlloc for Meter {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        reserve(layout.size());
        let ptr = System.alloc(layout);
        if ptr.is_null() {
            release(layout.size());
        }
        ptr
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        reserve(layout.size());
        let ptr = System.alloc_zeroed(layout);
        if ptr.is_null() {
            release(layout.size());
        }
        ptr
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout);
        release(layout.size());
    }
}

// A pathological combination of tiny raises and very deep stacks can already
// explode before board runouts or the solver's own estimate are available.
pub fn abstract_tree<T>(build: impl FnOnce() -> T) -> T {
    LIMIT.store(ABSTRACT_LIMIT, Relaxed);
    let tree = build();
    LIMIT.store(HEAP_LIMIT, Relaxed);
    tree
}

#[cfg(unix)]
fn usage() -> u64 {
    // SAFETY: getrusage fills a process-local rusage on success.
    unsafe {
        let mut usage = std::mem::zeroed::<libc::rusage>();
        if libc::getrusage(libc::RUSAGE_SELF, &mut usage) != 0 {
            return 0;
        }
        // Darwin returns bytes, Linux and the BSDs return KiB.
        let unit = if cfg!(target_vendor = "apple") {
            1
        } else {
            1024
        };
        usage.ru_maxrss as u64 * unit
    }
}

#[cfg(windows)]
fn usage() -> u64 {
    use std::ffi::c_void;
    #[repr(C)]
    struct Counters {
        size: u32,
        faults: u32,
        peak_working_set: usize,
        rest: [usize; 7],
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn K32GetProcessMemoryInfo(handle: *mut c_void, info: *mut Counters, size: u32) -> i32;
    }
    // SAFETY: Counters has the PROCESS_MEMORY_COUNTERS ABI and lives until
    // the call returns. The current-process pseudo handle must not be closed.
    unsafe {
        let mut counters = std::mem::zeroed::<Counters>();
        counters.size = std::mem::size_of::<Counters>() as u32;
        let size = counters.size;
        K32GetProcessMemoryInfo(GetCurrentProcess(), &mut counters, size);
        counters.peak_working_set as u64
    }
}

pub fn peak_rss() -> u64 {
    let peak = usage();
    if peak >= RSS_LIMIT {
        unsafe { libc::_exit(MEMORY_EXIT) }
    }
    peak
}

// Also monitor memory not accounted for by GlobalAlloc. A peak reading
// covers transient spikes between polls. The allocator remains the primary
// guard since RSS checks alone cannot prevent a single oversized allocation.
pub fn watch() -> Result<(), String> {
    if peak_rss() == 0 {
        return Err("无法读取进程内存，已取消求解".into());
    }
    std::thread::Builder::new()
        .name("solver-rss".into())
        .spawn(|| loop {
            std::thread::sleep(std::time::Duration::from_millis(40));
            peak_rss();
        })
        .map(|_| ())
        .map_err(|_| "内存监控启动失败，已取消求解".into())
}
