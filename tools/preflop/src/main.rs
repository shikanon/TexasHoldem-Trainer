// Original trees export through the opener vs 3-bet. The separate two-entrant
// study also exports responses to 4-bets and, for deep stacks, 5-bet jams.
use serde_json::{json, Value};
use solver::preflop::{
    equity::{class_label, EquityTable, EXACT_PATH, NUM_CLASSES},
    PreflopSolver,
};
use std::{sync::Arc, time::Instant};

fn walk(s: &PreflopSolver, path: &mut Vec<usize>, raisers: &[String], out: &mut Vec<Value>) {
    let v = s.node_view(path).unwrap();
    let Some(pos) = v.actor_pos else { return };
    if raisers.len() < 2 || pos == raisers[raisers.len() % 2] {
        let freq = v.strategy.unwrap();
        let acts: Vec<_> = v
            .actions
            .iter()
            .enumerate()
            .map(|(i, a)| {
                let weights: Vec<_> = freq[i * NUM_CLASSES..(i + 1) * NUM_CLASSES]
                    .iter()
                    .map(|x| (x * 1000.).round() as u32)
                    .collect();
                json!({"kind":a.kind,"to":a.to,"mix":weights})
            })
            .collect();
        out.push(json!({"pos":pos,"vs":raisers,"actions":acts,"pot":v.pot,"rare":v.low_reach}));
        if raisers.len() >= 2
            && (raisers.len() == 4
                || !v
                    .actions
                    .iter()
                    .any(|a| a.kind == "raise" || a.kind == "jam"))
        {
            return;
        }
    }
    let must_raise = raisers.len() >= 2 && pos == raisers[raisers.len() % 2];
    for (i, a) in v.actions.iter().enumerate() {
        let mut line = raisers.to_vec();
        match a.kind.as_str() {
            "raise" | "jam"
                if line.len() < 4 && (line.len() < 2 || pos == line[line.len() % 2]) =>
            {
                line.push(pos.clone())
            }
            "fold" if !must_raise => (),
            _ => continue,
        }
        path.push(i);
        walk(s, path, &line, out);
        path.pop();
    }
}
fn main() {
    let args: Vec<_> = std::env::args().collect();
    let seats: usize = args[1].parse().unwrap();
    let depth: usize = args[2].parse().unwrap();
    let iters: usize = args[3].parse().unwrap();
    let rake: usize = args[4].parse().unwrap();
    let duel = args.get(5).is_some_and(|s| s == "duel");
    assert!((2..=9).contains(&seats) && (duel || seats <= 6));
    let mut pos = match seats {
        9 => vec!["UTG", "UTG+1", "MP", "LJ", "HJ", "CO", "BTN", "SB", "BB"],
        8 => vec!["UTG", "UTG+1", "MP", "HJ", "CO", "BTN", "SB", "BB"],
        7 => vec!["UTG", "MP", "HJ", "CO", "BTN", "SB", "BB"],
        _ => ["UTG", "HJ", "CO", "BTN", "SB", "BB"][6 - seats..].to_vec(),
    };
    if seats == 2 {
        pos[0] = "BTN";
    }
    let mut posts = vec![0.; seats];
    posts[seats - 2] = 0.5;
    posts[seats - 1] = 1.;
    let config = json!({"positions":pos,"stack":depth,"posts":posts,"ante":0.0,"limp":false,
       "open_raises":[if depth<=40 {2.0}else{2.5}],"raise_mults":[3.0],"max_raises":if duel {4}else{3},"add_allin":false,
       "allin_threshold":0.40,"rake_pct":rake,"rake_cap":match rake {0=>0.0,10=>2.0,_=>3.0},"no_flop_no_drop":true,
       "realization":"balanced","call_only_seats":[]});
    let now = Instant::now();
    let mut s = PreflopSolver::new(
        serde_json::from_value(config.clone()).unwrap(),
        Arc::new(EquityTable::load_or_build_exact(EXACT_PATH)),
    )
    .unwrap();
    for i in 1..=iters {
        s.iterate();
        if i == 1 || i % 100 == 0 {
            eprintln!("{seats} {depth} {rake}: {i} {:?}", now.elapsed())
        }
    }
    let mut nodes = Vec::new();
    walk(&s, &mut Vec::new(), &[], &mut nodes);
    if !duel {
        nodes.retain(|node| node["vs"].as_array().unwrap().len() <= 2);
    }
    let classes: Vec<_> = (0..NUM_CLASSES).map(class_label).collect();
    let gaps = s.br_gaps();
    eprintln!("{} nodes, gaps {:?}", nodes.len(), gaps);
    if !duel {
        assert_eq!(nodes.len(), seats * seats - 1);
    }
    println!(
        "{}",
        json!({"duel":duel,"config":config,"iterations":iters,"gaps":gaps,"classes":classes,"nodes":nodes})
    );
}
