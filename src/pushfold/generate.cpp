// Offline generator. Rebuild from the repo root with
// c++ -O3 -std=c++17 -pthread src/pushfold/generate.cpp -o /tmp/pf-gen
// /tmp/pf-gen src/pushfold/tiedBoards.json > src/pushfold/winDifferences.json
#include <algorithm>
#include <array>
#include <cassert>
#include <cstdint>
#include <cstdio>
#include <thread>
#include <vector>

using namespace std;
using Mask = uint64_t;
constexpr int classes = 169;
constexpr int parallelism = 6;
constexpr int boardsPerDeal = 1712304; // C(48,5)
using Matrix = array<int64_t, classes * classes>;

struct Hole {
  Mask cards;
  int hand;
};
struct Entry {
  Mask cards;
  int hand;
  int score;
};
struct Board {
  Mask cards;
  int multiplicity;
};

static vector<Board> boards;
static vector<Hole> holes;
static Matrix wins[parallelism];
static int straight[8192], flushScore[8192];

int highBit(int mask) {
  return 1 << (31 - __builtin_clz(mask));
}
int highest(int ranks, int n) {
  while (__builtin_popcount(ranks) > n) ranks &= ranks - 1;
  return ranks;
}

// Each suit occupies 13 bits, ace high. For equal-length hands a numeric
// comparison of rank masks is a lexicographic comparison of their ranks.
int evaluate(Mask cards) {
  const int a = cards & 8191, b = (cards >> 13) & 8191,
            c = (cards >> 26) & 8191, d = cards >> 39;
  const int ranks = a | b | c | d;
  const int quads = a & b & c & d;
  const int trips = ((a & b) & (c | d)) | ((c & d) & (a | b));
  const int pairs = (a & b) | (c & d) | ((a | b) & (c | d));
  constexpr int cat = 1 << 26;
  const int suited = flushScore[a] | flushScore[b] | flushScore[c] | flushScore[d];
  // With 7 cards a flush excludes a full house or quads.
  if (suited) return suited;
  if (quads) return 7 * cat + (quads << 13) + highBit(ranks ^ quads);
  if (trips && (pairs & (pairs - 1))) {
    int top = highBit(trips);
    return 6 * cat + (top << 13) + highBit(pairs ^ top);
  }
  if (straight[ranks]) return 4 * cat + straight[ranks];
  if (trips) return 3 * cat + (trips << 13) + highest(ranks ^ trips, 2);
  if (pairs & (pairs - 1)) {
    int two = highest(pairs, 2);
    return 2 * cat + (two << 13) + highBit(ranks ^ two);
  }
  if (pairs) return cat + (pairs << 13) + highest(ranks ^ pairs, 3);
  return highest(ranks, 5);
}

void countWins(int threadId) {
  auto& totals = wins[threadId];
  array<Entry, 1081> hands; // C(47,2)
  for (size_t idx = threadId; idx < boards.size(); idx += parallelism) {
    const auto board = boards[idx];
    int n = 0;
    for (auto hole : holes) {
      if (hole.cards & board.cards) continue;
      hands[n++] = {hole.cards, hole.hand, evaluate(hole.cards | board.cards)};
    }
    assert(n == int(hands.size()));
    sort(hands.begin(), hands.end(), [](auto x, auto y){return x.score < y.score;});
    // Count strictly won ordered matchups. Ties contribute zero to W - L.
    int weaker = 0;
    for (int i = 1; i < n; i++) {
      if (hands[i].score > hands[i-1].score) weaker = i;
      auto row = totals.data() + classes * hands[i].hand;
      for (int j = 0; j < weaker; j++) {
        if (!(hands[i].cards & hands[j].cards)) {
          row[hands[j].hand] += board.multiplicity;
        }
      }
    }
  }
}

void addBoard(Mask mask, int need, int from) {
  if (need) {
    for (int i = from; i <= 52 - need; i++) addBoard(mask | (Mask(1) << i), need - 1, i + 1);
    return;
  }
  // Represent every suit permutation by its sorted suit masks.
  int prev = -1, copies = 0, weight = 24;
  for (int s = 0; s < 4; s++) {
    int suit = (mask >> (13*s)) & 8191;
    if (suit < prev) return;
    copies = suit == prev ? copies + 1 : 1;
    weight /= copies;
    prev = suit;
  }
  boards.push_back({mask, weight});
}

int main(int argc, char** argv) {
  for (int m = 0; m < 8192; m++) {
    if (__builtin_popcount(m) < 5) continue;
    int high = 0;
    if ((m & 4111) == 4111) high = 5; // wheel
    for (int i = 0; i <= 8; i++) if (((m >> i) & 31) == 31) high = 6+i;
    straight[m] = high;
    flushScore[m] = high ? (8 << 26) + high : (5 << 26) + highest(m, 5);
  }
  for (int i = 0; i < 52; i++) {
    for (int j = i+1; j < 52; j++) {
      int a = 12 - i%13, b = 12 - j%13;
      if ((a > b) == (i/13 == j/13)) swap(a, b);
      holes.push_back({(Mask(1) << i) | (Mask(1) << j), 13*a+b});
    }
  }
  addBoard(0, 5, 0);
  int total = 0;
  for (auto board : boards) total += board.multiplicity;
  assert(boards.size() == 134459 && total == 2598960);
  fprintf(stderr, "Enumerating %zu canonical boards, %zu hands.\n", boards.size(), holes.size());
  vector<thread> workers;
  for (int t = 0; t < parallelism; t++) workers.emplace_back(countWins, t);
  for (auto& worker : workers) worker.join();
  Matrix sum = {}, deals = {};
  for (auto& totals : wins) {
    for (size_t i = 0; i < totals.size(); i++) sum[i] += totals[i];
  }
  for (auto x : holes) for (auto y : holes) {
    if (!(x.cards & y.cards)) deals[classes*x.hand+y.hand] += boardsPerDeal;
  }
  puts("[");
  for (int i = 0; i < classes-1; i++) {
    for (int j = i+1; j < classes; j++) {
      int ij = classes*i+j, ji = classes*j+i;
      assert(deals[ij] > 0 && (sum[ij] + sum[ji]) <= deals[ij]);
      printf("%lld%s", (long long)(sum[ij] - sum[ji]), (i == classes-2) ? "" : ",");
    }
    puts("");
  }
  puts("]");
  if (argc == 2) {
    FILE* ties = fopen(argv[1], "w");
    if (!ties) return 1;
    fprintf(ties, "[\n");
    for (int i = 0; i < classes; i++) {
      for (int j = i; j < classes; j++) {
        int ij = classes*i+j, ji = classes*j+i;
        const auto count = deals[ij] - sum[ij] - sum[ji];
        assert(count >= 0);
        fprintf(ties, "%lld%s", (long long)count, i == classes-1 ? "" : ",");
      }
      fprintf(ties, "\n");
    }
    fprintf(ties, "]\n");
    if (fclose(ties)) return 1;
  }
}
