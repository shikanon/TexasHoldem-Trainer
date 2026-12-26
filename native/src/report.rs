// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::config::{card, Step};
use postflop_solver::{card_to_string, hole_to_string, Action, PostFlopGame};
use serde::Serialize;

#[derive(Serialize)]
pub struct Node {
    player: &'static str,
    board: Vec<String>,
    pot: f64,
    trail: Vec<Trail>,
    actions: Vec<Move>,
    cards: Vec<String>,
    hands: Vec<Hand>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    opponent: Vec<EquityHand>,
    #[serde(skip_serializing_if = "Option::is_none")]
    continuation: Option<Continuation>,
}

#[derive(Serialize)]
struct Continuation {
    oop: Vec<(String, f32)>,
    ip: Vec<(String, f32)>,
    stack: f64,
}

fn continuation(game: &PostFlopGame) -> Result<Continuation, String> {
    let board = game.current_board();
    // play() applies each action's strategy in actual suit order, even for
    // isomorphic runouts. Export own reach, not normalized_weights(): a new
    // solve will account for the opponent's blockers once at its root.
    let reach = |player| {
        game.private_cards(player)
            .iter()
            .zip(game.weights(player))
            .filter_map(|(&(a, b), &weight)| {
                if weight > 0.0 && !board.contains(&a) && !board.contains(&b) {
                    Some(hole_to_string((a, b)).map(|hand| (hand, weight)))
                } else {
                    None
                }
            })
            .collect::<Result<Vec<_>, _>>()
    };
    let [oop_paid, ip_paid] = game.total_bet_amount();
    debug_assert_eq!(oop_paid, ip_paid);
    let stack = game.tree_config().effective_stack - oop_paid;
    Ok(Continuation {
        oop: reach(0)?,
        ip: reach(1)?,
        stack: stack as f64 / 100.0,
    })
}

#[derive(Serialize)]
struct Hand {
    hand: String,
    weight: f32,
    equity: f32,
    strategy: Vec<f32>,
    ev: Vec<f32>,
}

#[derive(Serialize)]
struct EquityHand {
    hand: String,
    weight: f32,
    equity: f32,
}

// hands() cached the joint reach for both players after applying the full path.
fn opponent(game: &PostFlopGame) -> Result<Vec<EquityHand>, String> {
    let other = 1 - game.current_player();
    let equity = game.equity(other);
    let mut result = Vec::new();
    for (i, &weight) in game.normalized_weights(other).iter().enumerate() {
        if weight <= 0.0 {
            continue;
        }
        if !weight.is_finite() || !equity[i].is_finite() {
            return Err("对手组合的权重或权益无效".into());
        }
        result.push(EquityHand {
            hand: hole_to_string(game.private_cards(other)[i])?,
            weight,
            equity: equity[i].clamp(0.0, 1.0),
        });
    }
    Ok(result)
}

#[derive(Serialize)]
struct Move {
    kind: &'static str,
    amount: f64,
}

#[derive(Serialize)]
struct Trail {
    player: &'static str,
    action: Move,
}

fn seat(game: &PostFlopGame) -> &'static str {
    if game.is_terminal_node() {
        "terminal"
    } else if game.is_chance_node() {
        "chance"
    } else if game.current_player() == 0 {
        "oop"
    } else {
        "ip"
    }
}

fn describe(action: Action, last_bet: i32) -> Move {
    let (kind, amount) = match action {
        Action::Fold => ("fold", 0),
        Action::Call => ("call", last_bet),
        Action::Check => ("check", 0),
        Action::Raise(n) => ("raise", n),
        Action::Bet(n) => ("bet", n),
        Action::AllIn(n) => ("allin", n),
        _ => unreachable!("only player actions have amounts"),
    };
    Move {
        kind,
        amount: amount as f64 / 100.0,
    }
}

// The engine's possible_cards() reflects initial ranges only. Also account
// for combos eliminated by the path and by each opponent's blockers.
fn runouts(game: &PostFlopGame) -> u64 {
    let board = game
        .current_board()
        .iter()
        .fold(0u64, |mask, c| mask | (1 << c));
    let deck = ((1u64 << 52) - 1) & !board;
    let live = |player| {
        game.private_cards(player)
            .iter()
            .zip(game.weights(player))
            .filter_map(|(&(a, b), &w)| (w > 0.0).then_some((1u64 << a) | (1u64 << b)))
            .collect::<Vec<_>>()
    };
    let ip = live(1);
    let mut possible = 0;
    for a in live(0) {
        for &b in &ip {
            if a & b == 0 {
                possible |= deck & !(a | b);
                if possible == deck {
                    return deck;
                }
            }
        }
    }
    possible
}

fn hands(game: &mut PostFlopGame, count: usize) -> Result<Vec<Hand>, String> {
    game.cache_normalized_weights();
    let player = game.current_player();
    let weights = game.normalized_weights(player);
    let equity = game.equity(player);
    let strategy = game.strategy();
    let values = game.expected_values_detail(player);
    let mut result = Vec::with_capacity(weights.len());
    for (i, &weight) in weights.iter().enumerate() {
        if weight <= 0.0 {
            continue;
        }
        let mut hand = Hand {
            hand: hole_to_string(game.private_cards(player)[i])?,
            weight,
            equity: equity[i].clamp(0.0, 1.0),
            strategy: Vec::with_capacity(count),
            ev: Vec::with_capacity(count),
        };
        if !weight.is_finite() || !equity[i].is_finite() {
            return Err("当前路径权重过小，无法稳定评估，请调整手牌范围".into());
        }
        for j in 0..count {
            // Source arrays are action-major, then indexed by private hand.
            let k = j * weights.len() + i;
            if !strategy[k].is_finite() || !values[k].is_finite() {
                return Err("当前路径计算精度不足，请调整手牌范围".into());
            }
            hand.strategy.push(strategy[k]);
            hand.ev.push(values[k] / 100.0);
        }
        result.push(hand);
    }
    Ok(result)
}

pub fn node(game: &mut PostFlopGame, path: &[Step]) -> Result<Node, String> {
    if path.len() > 100 {
        return Err("行动路径过长".into());
    }
    game.back_to_root();
    let mut last_bet = 0;
    let mut trail = Vec::new();
    for step in path {
        if game.is_terminal_node() {
            return Err("牌局已结束，无法继续行动".into());
        }
        match step {
            Step::Card(text) if game.is_chance_node() => {
                let c = card(text)?;
                if runouts(game) & (1 << c) == 0 {
                    return Err("当前路径下无法发出这张公共牌".into());
                }
                game.play(c as usize);
                last_bet = 0;
            }
            Step::Action(i) if !game.is_chance_node() => {
                let action = *game.available_actions().get(*i).ok_or("当前节点无此行动")?;
                trail.push(Trail {
                    player: seat(game),
                    action: describe(action, last_bet),
                });
                if let Action::Raise(n) | Action::Bet(n) | Action::AllIn(n) = action {
                    last_bet = n;
                }
                game.play(*i);
            }
            _ => return Err("行动路径与当前节点不匹配".into()),
        }
    }

    let pot = game.tree_config().starting_pot + game.total_bet_amount().iter().sum::<i32>();
    let mut node = Node {
        player: seat(game),
        board: game
            .current_board()
            .into_iter()
            .map(card_to_string)
            .collect::<Result<_, _>>()?,
        pot: pot as f64 / 100.0,
        trail,
        cards: Vec::new(),
        actions: Vec::new(),
        hands: Vec::new(),
        opponent: Vec::new(),
        continuation: None,
    };
    if game.is_chance_node() {
        let possible = runouts(game);
        for c in 0..52 {
            if possible & (1 << c) != 0 {
                node.cards.push(card_to_string(c)?);
            }
        }
    } else if !game.is_terminal_node() {
        node.actions = game
            .available_actions()
            .into_iter()
            .map(|a| describe(a, last_bet))
            .collect();
        node.hands = hands(game, node.actions.len())?;
        node.opponent = opponent(game)?;
        if matches!(path.last(), Some(Step::Card(_))) {
            node.continuation = Some(continuation(game)?);
        }
    }
    Ok(node)
}
