#!/bin/bash
# Run from the repository root. Only the resulting JSON is needed at runtime.
set -eu
base="$PWD"
work="$base/.toolchain/training"
rev=cce623385cd9bf05868a8c05e0715b678b62ad06
mkdir -p "$work" "$base/public/preflop"
if [ ! -d "$work/gtopen" ]; then
 git clone --filter=blob:none --no-checkout https://github.com/MatthewPDingle/GTOpen.git "$work/gtopen"
 git -C "$work/gtopen" sparse-checkout set crates cache tools/datagen research/preflop-evolution/behavior/pass3
 git -C "$work/gtopen" checkout --detach "$rev"
fi
test "$(git -C "$work/gtopen" rev-parse HEAD)" = "$rev"
export CARGO_TARGET_DIR="$work/target"
export RAYON_NUM_THREADS="${RAYON_NUM_THREADS:-8}"
cargo build --release --locked --manifest-path tools/preflop/Cargo.toml
cd "$work/gtopen"
for depth in 100 20 40 200; do
 for seats in 6 2 3 4 5; do
  file="$base/public/preflop/$seats-$depth.json"
  "$work/target/release/range-export" "$seats" "$depth" 220 5 > "$work/chart.tmp"
  mv "$work/chart.tmp" "$file"
 done
done
