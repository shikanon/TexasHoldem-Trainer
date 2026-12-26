// SPDX-License-Identifier: AGPL-3.0-or-later

use crate::memory;
use postflop_solver::{
    card_from_str, ActionTree, BetSize, BetSizeOptions, BoardState, CardConfig, PostFlopGame,
    Range, TreeConfig, NOT_DEALT,
};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Auto,
    Compact,
}

#[derive(Deserialize)]
#[serde(untagged)]
pub enum Step {
    Action(usize),
    Card(String),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub path: Vec<Step>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    board: Vec<String>,
    oop: Vec<(String, f32)>,
    ip: Vec<(String, f32)>,
    pot: f64,
    stack: f64,
    bets: [Vec<u16>; 3],
    raises: Vec<u16>,
    jam: bool,
    pub mode: Mode,
    pub iterations: u32,
    pub precision: f32,
    pub estimate: bool,
    #[serde(default)]
    pub path: Vec<Step>,
}

fn chips(bb: f64) -> Result<i32, String> {
    let n = bb * 100.0;
    if !(0.01..=10_000.0).contains(&bb) || (n.round() - n).abs() > 1e-6 {
        return Err("底池和有效筹码应在 0.01 至 10000 BB 之间，最多两位小数".into());
    }
    Ok(n.round() as i32)
}

pub fn card(text: &str) -> Result<u8, String> {
    card_from_str(text).map_err(|_| "牌面格式无效".into())
}

fn range(combos: &[(String, f32)]) -> Result<Range, String> {
    if !(1..=1326).contains(&combos.len()) {
        return Err("手牌范围需包含 1 至 1326 个组合".into());
    }
    let mut result = Range::new();
    for (hand, weight) in combos {
        if !hand.is_ascii() || hand.len() != 4 || !(0.0 < *weight && *weight <= 1.0) {
            return Err("组合或权重无效".into());
        }
        let a = card(&hand[..2])?;
        let b = card(&hand[2..])?;
        if a == b || result.get_weight_by_cards(a, b) > 0.0 {
            return Err("组合中有重复牌或重复的组合".into());
        }
        result.set_weight_by_cards(a, b, *weight);
    }
    Ok(result)
}

impl Request {
    pub fn game(&self) -> Result<PostFlopGame, String> {
        if !(1..=2000).contains(&self.iterations) || !(0.001..=10.0).contains(&self.precision) {
            return Err("迭代次数或目标精度无效".into());
        }
        let initial_state = match self.board.len() {
            3 => BoardState::Flop,
            4 => BoardState::Turn,
            5 => BoardState::River,
            _ => return Err("请设置 3 至 5 张公共牌".into()),
        };
        let mut board = [NOT_DEALT; 5];
        for (i, text) in self.board.iter().enumerate() {
            let c = card(text)?;
            if board.contains(&c) {
                return Err("公共牌不能重复".into());
            }
            board[i] = c;
        }
        let cards = CardConfig {
            range: [range(&self.oop)?, range(&self.ip)?],
            flop: [board[0], board[1], board[2]],
            turn: board[3],
            river: board[4],
        };

        if self.bets.iter().any(|street| {
            !(1..=4).contains(&street.len()) || street.iter().any(|s| !(1..=500).contains(s))
        }) || self.raises.len() > 2
            || self.raises.iter().any(|s| !(25..=500).contains(s))
        {
            return Err("每街支持 1–4 个下注尺度（1–500%）和至多 2 个加注尺度（25–500%）".into());
        }

        let sizes = |values: &[u16]| {
            let mut options: Vec<_> = values
                .iter()
                .map(|&n| BetSize::PotRelative(n as f64 / 100.0))
                .collect();
            if self.jam {
                options.push(BetSize::AllIn);
            }
            options
        };
        let street = |i: usize| {
            let options = BetSizeOptions {
                bet: sizes(&self.bets[i]),
                raise: sizes(&self.raises),
            };
            [options.clone(), options]
        };
        let config = TreeConfig {
            initial_state,
            starting_pot: chips(self.pot)?,
            effective_stack: chips(self.stack)?,
            flop_bet_sizes: street(0),
            turn_bet_sizes: street(1),
            river_bet_sizes: street(2),
            // No rake, extra all-ins or merging of neighbouring sizes.
            ..TreeConfig::default()
        };
        let tree = memory::abstract_tree(|| ActionTree::new(config))
            .map_err(|_| "无法生成行动树，请调整下注尺度")?;
        PostFlopGame::with_config(cards, tree).map_err(|msg| {
            if msg == "Too many nodes" {
                "该行动树超过本地内存预算，请减少下注或加注尺度".into()
            } else {
                "双方范围与公共牌冲突，请确保至少存在一对互不重叠的手牌".into()
            }
        })
    }
}
