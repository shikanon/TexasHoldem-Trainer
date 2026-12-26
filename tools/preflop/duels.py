"""Regenerate a separate two-voluntary-player action tree; never edit the reference checkout."""
from pathlib import Path
import subprocess as sp, shutil, os, json
root = Path.cwd()
work = root / '.toolchain/training'
ref = work / 'gtopen'
rev = 'cce623385cd9bf05868a8c05e0715b678b62ad06'
if not ref.exists():
    sp.run(['git','clone','--filter=blob:none','--no-checkout','https://github.com/MatthewPDingle/GTOpen.git',ref],check=True)
    sp.run(['git','sparse-checkout','set','crates','cache','tools/datagen','research/preflop-evolution/behavior/pass3'],cwd=ref,check=True)
    sp.run(['git','checkout','--detach',rev],cwd=ref,check=True)
assert sp.check_output(['git','rev-parse','HEAD'],cwd=ref,text=True).strip()==rev
temp=work/'duel-build'
(temp/'src').mkdir(parents=True,exist_ok=True)
# Export the pinned source, allowing re-runs without modifying the original.
sp.run(['git','diff','--quiet',rev,'--','crates/solver'],cwd=ref,check=True)
shutil.copytree(ref/'crates/solver',temp/'crates/solver',dirs_exist_ok=True)
for folder in ('research','cache','tools'):
    if not (temp/folder).exists():
        (temp/folder).symlink_to(ref/folder,target_is_directory=True)
module=temp/'crates/solver/src/preflop/mod.rs'
src=module.read_text()
anchor='// call (limp when no raise yet).'
assert src.count(anchor)==1
src=src.replace(anchor,'''// PokerLab adaptation: after two seats have invested voluntarily, all other seats fold.
        if inv_live <= cfg.posts[actor] && st.invested.iter().zip(&cfg.posts)
            .filter(|(v, post)| v > post).count() >= 2 {
            return acts;
        }
        '''+anchor)
src=src.replace('if to >= cfg.allin_threshold * cap {','if st.raises == 3 || to >= cfg.allin_threshold * cap {')
module.write_text(src)
tools=root/'tools/preflop'
shutil.copy(tools/'Cargo.lock',temp)
(temp/'Cargo.toml').write_text((tools/'Cargo.toml').read_text().replace('../../.toolchain/training/gtopen/',''))
shutil.copy(tools/'src/main.rs',temp/'src/main.rs')
os.environ.update(CARGO_TARGET_DIR=str(temp/'target'),RAYON_NUM_THREADS='6',PREFLOP_MAX_ARENA_MB='900')
sp.run(['cargo','build','--locked','--release'],cwd=temp,check=True)
out=root/'public/duels'
out.mkdir(exist_ok=True,parents=True)
for stack in (150,100,40,20,200):
    for seats in (9,8,6,7,2,3,4,5):
        for rake in (10,5,0):
            target=out/f'{seats}-{stack}-{rake}.json'
            if target.exists() and os.getenv('SKIP_EXISTING'): continue
            blob=sp.check_output([temp/'target/release/range-export',str(seats),str(stack),'220',str(rake),'duel'],cwd=ref)
            data=json.loads(blob)
            assert len(data['nodes'])==(seats-1)+(3 if stack<=40 else 4)*seats*(seats-1)//2
            assert all(0<=x<0.1 for x in data['gaps'])
            target.write_bytes(blob)
