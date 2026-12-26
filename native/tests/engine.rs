// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::{json, Value};
use std::io::Write;
use std::process::{Command, Stdio};

fn river() -> Value {
    // A pot-sized bet with one value combo and one bluff against a bluff catcher.
    json!({
        "board":["2s","3d","4c","Jd","8s"],
        "oop":[["AsAh",1],["7h5h",1]],"ip":[["KcKd",1]],
        "pot":10,"stack":10,"bets":[[50],[50],[100]],"raises":[],"jam":false,
        "precision":0.001,"iterations":2000,"mode":"auto","estimate":false,"path":[]
    })
}

fn execute(data: &[Value], expected_exit: i32) -> Vec<Value> {
    let mut proc = Command::new(env!("CARGO_BIN_EXE_pokerlab-solver"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env_remove("POKERLAB_LOCK_FILE")
        .env("RAYON_NUM_THREADS", "2")
        .spawn()
        .unwrap();
    let mut stdin = proc.stdin.take().unwrap();
    for row in data {
        writeln!(stdin, "{row}").unwrap();
    }
    drop(stdin);
    let output = proc.wait_with_output().unwrap();
    assert_eq!(output.status.code(), Some(expected_exit), "{output:?}");
    String::from_utf8(output.stdout)
        .unwrap()
        .lines()
        .map(|l| serde_json::from_str(l).unwrap())
        .collect()
}

fn near(value: &Value, expected: f64, tolerance: f64) {
    assert!(
        (value.as_f64().unwrap() - expected).abs() <= tolerance,
        "{value} vs {expected}"
    );
}

#[test]
fn river_equilibrium_matches_analytical_solution_in_both_modes() {
    for mode in ["auto", "compact"] {
        let mut request = river();
        request["mode"] = json!(mode);
        let events = execute(&[request, json!({"path":[1]}), json!({"path":[1,1]})], 0);
        assert_eq!(events[0]["type"], "estimate");
        assert_eq!(events[0]["compressed"], mode == "compact");
        assert_eq!(events[1]["type"], "progress");
        let result = &events[events.len() - 3];
        near(&result["exploitability"], 0.0, 0.2);
        let hands = &result["node"]["hands"];
        assert_eq!(hands[0]["hand"], "7h5h");
        near(&hands[0]["strategy"][1], 0.5, 0.015);
        near(&hands[0]["equity"], 0.0, 0.0001);
        near(&hands[1]["equity"], 1.0, 0.0001);
        near(&hands[1]["strategy"][1], 1.0, 0.001);
        near(&hands[1]["ev"][1], 15.0, 0.25);
        let response = &events[events.len() - 2]["node"];
        assert_eq!(response["player"], "ip");
        assert_eq!(response["actions"][1]["kind"], "call");
        near(&response["hands"][0]["strategy"][1], 0.5, 0.015);
        near(&response["hands"][0]["ev"][1], 0.0, 0.25);
        let end = &events.last().unwrap()["node"];
        assert_eq!(end["player"], "terminal");
        near(&end["pot"], 30.0, 0.001);
        assert_eq!(end["trail"][1]["action"]["kind"], "call");
    }
}

#[test]
fn turn_to_river_respects_blockers_and_can_recover_from_an_invalid_query() {
    let mut request = river();
    request["board"] = json!(["2s", "3d", "4c", "Jd"]);
    request["iterations"] = json!(1); // uniform play to visit every branch
    request["path"] = json!([0, 0]);
    let events = execute(
        &[
            request,
            json!({"path":[0,0,"Kc"]}),
            json!({"path":[0,0,"As"]}),
            json!({"path":[2]}),
            json!({"path":[1,1,"8s",1]}),
        ],
        0,
    );
    let rows = &events[events.len() - 5..];
    assert_eq!(rows[0]["node"]["player"], "chance");
    assert_eq!(rows[0]["node"]["cards"].as_array().unwrap().len(), 46);
    assert_eq!(rows[1]["type"], "error");
    let river = &rows[2]["node"];
    assert_eq!(river["player"], "oop");
    assert_eq!(river["hands"].as_array().unwrap().len(), 1);
    assert_eq!(river["hands"][0]["hand"], "7h5h");
    assert_eq!(rows[3]["type"], "error");
    let facing = &rows[4]["node"];
    assert_eq!(facing["player"], "ip");
    near(&facing["actions"][1]["amount"], 5.0, 1e-6);
    near(&facing["pot"], 25.0, 1e-6);
}

#[test]
fn flop_uses_combo_weights_and_traverses_both_chance_nodes() {
    let mut request = river();
    request["board"] = json!(["2s", "3d", "4c"]);
    request["iterations"] = json!(1);
    request["oop"][0][1] = json!(0.4);
    request["ip"] = json!([["KcKd", 1], ["AsKd", 0.5]]);
    let events = execute(&[request, json!({"path":[0,0,"Jd",0,0,"8s"]})], 0);
    let hands = &events[events.len() - 2]["node"]["hands"];
    near(&hands[0]["weight"], 1.5, 1e-6);
    near(&hands[1]["weight"], 0.4, 1e-6);
    let river = &events.last().unwrap()["node"];
    assert_eq!(river["board"], json!(["2s", "3d", "4c", "Jd", "8s"]));
    assert_eq!(river["player"], "oop");
    assert_eq!(river["trail"].as_array().unwrap().len(), 4);
}

#[test]
fn malformed_and_impossible_requests_are_rejected() {
    for (key, value) in [
        ("board", json!(["2s", "2s", "4c"])),
        ("pot", json!(0.001)),
        ("raises", json!([1])),
        ("iterations", json!(2001)),
        ("ip", json!([["5hAh", 1]])),
        ("ip", json!([["2s3s", 1]])),
        ("ip", json!([["AsAs", 1]])),
        ("ip", json!([["As2h", 1.01]])),
        ("ip", json!([["As2h", 1], ["2hAs", 1]])),
    ] {
        let mut request = river();
        request[key] = value;
        assert_eq!(execute(&[request], 1)[0]["type"], "error");
    }
}

#[test]
fn oversized_flop_is_compressed_or_rejected_before_allocating_strategy_arrays() {
    let mut request = river();
    request["board"] = json!(["2s", "3d", "4c"]);
    request["bets"] = json!([[33, 75], [33, 75], [33, 75]]);
    request["stack"] = json!(94);
    request["pot"] = json!(6);
    request["jam"] = json!(true);
    let mut cards = vec![];
    for rank in "AKQJT98765432".chars() {
        for suit in "shdc".chars() {
            let label = format!("{rank}{suit}");
            if !request["board"].as_array().unwrap().contains(&json!(label)) {
                cards.push(label);
            }
        }
    }
    let mut combos = vec![];
    for (i, a) in cards.iter().enumerate() {
        for b in &cards[i + 1..] {
            combos.push(json!([format!("{a}{b}"), 1]));
        }
    }

    for (n, exit_code) in [(620, 0), (1176, 1)] {
        request["oop"] = json!(combos[..n]);
        request["ip"] = request["oop"].clone();
        request["estimate"] = json!(exit_code == 0);
        let events = execute(&[request.clone()], exit_code);
        let stats = &events[0];
        assert_eq!(stats["type"], "estimate");
        assert_eq!(stats["compressed"], true);
        assert!(stats["normal"].as_u64().unwrap() > 7_500_000_000);
        assert_eq!(stats["bytes"], stats["compact"]);
        assert!(stats["peakRSS"].as_u64().unwrap() < 1_000_000_000);
        if exit_code == 0 {
            assert_eq!(events.len(), 1);
            assert!(stats["bytes"].as_u64().unwrap() < 7_500_000_000);
        } else {
            assert!(stats["bytes"].as_u64().unwrap() > 7_500_000_000);
            assert_eq!(events[1]["type"], "error");
        }
    }
}

#[test]
fn pathological_tree_trips_hard_guard_during_construction() {
    let mut request = river();
    request["board"] = json!(["2s", "3d", "4c"]);
    request["pot"] = json!(0.01);
    request["stack"] = json!(10000);
    request["bets"] = json!([[1, 2, 3, 4], [1, 2, 3, 4], [1, 2, 3, 4]]);
    request["raises"] = json!([25, 26]);
    request["estimate"] = json!(true);
    assert!(execute(&[request], 86).is_empty());
}

#[test]
fn raise_is_relative_to_pot_after_the_call() {
    let mut request = river();
    request["iterations"] = json!(1);
    request["stack"] = json!(100);
    request["raises"] = json!([50]);
    request["path"] = json!([1]);
    let events = execute(
        &[request, json!({"path":[1,2]}), json!({"path":[1,2,1]})],
        0,
    );
    let first = &events[events.len() - 3]["node"];
    let second = &events[events.len() - 2]["node"];
    assert_eq!(first["actions"][2]["kind"], "raise");
    near(&first["actions"][2]["amount"], 25.0, 1e-6);
    near(&second["pot"], 45.0, 1e-6);
    near(&second["actions"][1]["amount"], 25.0, 1e-6);
    near(&events.last().unwrap()["node"]["pot"], 60.0, 1e-6);
}

#[test]
fn lock_excludes_another_solver() {
    let path = std::env::temp_dir().join(format!("pokerlab-{}.lock", std::process::id()));
    let lock = std::fs::File::create_new(&path).unwrap();
    lock.try_lock().unwrap();
    let mut proc = Command::new(env!("CARGO_BIN_EXE_pokerlab-solver"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .env("POKERLAB_LOCK_FILE", &path)
        .spawn()
        .unwrap();
    writeln!(proc.stdin.take().unwrap(), "{}", river()).unwrap();
    let output = proc.wait_with_output().unwrap();
    drop(lock);
    std::fs::remove_file(path).unwrap();
    assert_eq!(output.status.code(), Some(1));
    let event: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(event["type"], "error");
    assert!(event["message"].as_str().unwrap().contains("其他服务"));
}

#[test]
fn continuation_preserves_own_reach_and_actual_suits_across_isomorphic_runouts() {
    // With a monotone flop and suit-symmetric ranges As is grouped with Ad.
    // IP's KsTs is unblocked by AK after As, but KdTd still blocks AdKd.
    let mut request = river();
    request["board"] = json!(["2c", "7c", "9c"]);
    request["oop"] = json!([
        ["AsKs", 1],
        ["AhKh", 1],
        ["AdKd", 1],
        ["QsJs", 0.4],
        ["QhJh", 0.4],
        ["QdJd", 0.4]
    ]);
    request["ip"] = json!([
        ["KsTs", 1],
        ["KhTh", 1],
        ["KdTd", 1],
        ["8s6s", 0.7],
        ["8h6h", 0.7],
        ["8d6d", 0.7]
    ]);
    request["stack"] = json!(30);
    request["iterations"] = json!(15);
    let events = execute(
        &[
            request.clone(),
            json!({"path":[1]}),
            json!({"path":[1,1]}),
            json!({"path":[1,1,"As"]}),
            json!({"path":[1,1,"As",1]}),
            json!({"path":[1,1,"As",1,1,"8h"]}),
        ],
        0,
    );
    let nodes = events
        .iter()
        .filter(|e| e["type"] == "result")
        .map(|e| &e["node"])
        .collect::<Vec<_>>();
    assert_eq!(nodes.len(), 6);
    for (i, node) in nodes.iter().enumerate() {
        assert_eq!(node.get("continuation").is_some(), i == 3 || i == 5);
    }
    let turn = &nodes[3]["continuation"];
    let river = &nodes[5]["continuation"];
    near(&turn["stack"], 25.0, 1e-6);
    near(&river["stack"], 15.0, 1e-6);
    near(&nodes[5]["pot"], 40.0, 1e-6);
    assert!(!turn["oop"]
        .as_array()
        .unwrap()
        .iter()
        .any(|combo| combo[0] == "AsKs"));
    assert!(!river["ip"]
        .as_array()
        .unwrap()
        .iter()
        .any(|combo| combo[0] == "8h6h"));
    let probability = |idx: usize, hand: &Value| {
        nodes[idx]["hands"]
            .as_array()
            .unwrap()
            .iter()
            .find(|h| h["hand"] == *hand)
            .unwrap()["strategy"][1]
            .as_f64()
            .unwrap()
    };
    for (seat, root, action) in [("oop", 0, 3), ("ip", 1, 4)] {
        for pair in river[seat].as_array().unwrap() {
            let original = request[seat]
                .as_array()
                .unwrap()
                .iter()
                .find(|original| original[0] == pair[0])
                .unwrap()[1]
                .as_f64()
                .unwrap();
            let expected = original * probability(root, &pair[0]) * probability(action, &pair[0]);
            near(&pair[1], expected, 1e-6);
        }
    }
    // A fresh root must have exactly the same blocker-adjusted weights and
    // showdown equities, independently of the new tree and its strategies.
    request["board"] = nodes[5]["board"].clone();
    request["pot"] = nodes[5]["pot"].clone();
    request["stack"] = river["stack"].clone();
    request["oop"] = river["oop"].clone();
    request["ip"] = river["ip"].clone();
    request["bets"][2] = json!([10, 20]);
    let rerun = execute(&[request], 0);
    let fresh = &rerun.last().unwrap()["node"];
    assert!(fresh.get("continuation").is_none());
    assert_eq!(fresh["hands"].as_array().unwrap().len(), 5);
    for hand in fresh["hands"].as_array().unwrap() {
        let before = nodes[5]["hands"]
            .as_array()
            .unwrap()
            .iter()
            .find(|h| h["hand"] == hand["hand"])
            .unwrap();
        for field in ["weight", "equity"] {
            near(&hand[field], before[field].as_f64().unwrap(), 1e-5);
        }
    }
}

#[test]
fn bilateral_equity_tracks_the_action_and_joint_reach() {
    let events = execute(&[river(), json!({"path":[1]})], 0);
    let root = &events[events.len() - 2]["node"];
    let next = &events.last().unwrap()["node"];
    near(&root["opponent"][0]["equity"], 0.5, 1e-5);
    near(&next["hands"][0]["equity"], 1.0 / 3.0, 0.01);
    for node in [root, next] {
        let mut ev = 0.0;
        let mut joint = vec![];
        for side in ["hands", "opponent"] {
            let mut mass = 0.0;
            let mut weighted = 0.0;
            for combo in node[side].as_array().unwrap() {
                let w = combo["weight"].as_f64().unwrap();
                mass += w;
                weighted += w * combo["equity"].as_f64().unwrap();
            }
            joint.push(mass);
            ev += weighted / mass;
        }
        assert!((ev - 1.0).abs() < 1e-5);
        assert!((joint[0] - joint[1]).abs() < 1e-5);
    }
}
