import { useEffect, useRef, useState } from 'react'
import type { HandRecord } from '../shared'
import { act, deal, nextDeal, spotDefault, type Config, type Game, type Seed } from './engine'
import { ruleAction } from './rules'
import { Setup } from './Setup'
import { Table } from './Table'
import './play.css'

interface PlayProps {
  mode: 'play' | 'scenario' | 'quick'
  seed?: Seed
  go: (route: string) => void
  onHand: (record: HandRecord) => void
  hands: HandRecord[]
  name: string
}

function quickDeal() {
  return deal({ ...spotDefault(), pot: 5.5, facing: Math.random() < 0.5 ? 2 : 0 })
}

const activeKey = 'pl:play:active:'
function load(mode: PlayProps['mode'], seed?: Seed) {
  try {
    if (!seed) {
      const old = JSON.parse(localStorage.getItem(activeKey + mode) ?? 'null')
      if (old?.cfg && old.seats?.length && (!old.record || old.tournament)) return old as Game
    }
  } catch {
    /* Fresh deal */
  }
  return mode === 'quick' ? quickDeal() : null
}

function Session({ mode, seed, go, onHand, hands, name }: PlayProps) {
  const [game, set] = useState(() => load(mode, seed))
  const [last, setLast] = useState<Config>()
  const [fast, speed] = useState(false)
  const [paused, pause] = useState(false)
  const saved = useRef('')
  useEffect(() => {
    if (game?.record && saved.current !== game.id) {
      saved.current = game.id
      onHand(game.record)
    }
    try {
      if (game?.record && !game.tournament) localStorage.removeItem(activeKey + mode)
      else if (game) localStorage.setItem(activeKey + mode, JSON.stringify(game))
    } catch {
      /* No storage available, continue in memory. */
    }
  }, [game, mode, onHand])
  useEffect(() => {
    if (!game || paused || game.actor === game.cfg.hero || game.actor < 0) return
    const delay = game.seats[game.cfg.hero].folded ? 60 : fast ? 120 : 480
    const timer = window.setTimeout(() => {
      const move = ruleAction(game)
      set((prev) => (prev === game ? act(game, move) : prev))
    }, delay)
    return () => window.clearTimeout(timer)
  }, [game, fast, paused])
  function start(cfg: Config) {
    setLast(cfg)
    set(deal(cfg))
    pause(false)
    window.scrollTo(0, 0)
  }
  function exit() {
    set(null)
    pause(false)
    window.scrollTo(0, 0)
    if (mode === 'quick') go('scenario')
    try {
      localStorage.removeItem(activeKey + mode)
    } catch {
      /* No storage */
    }
  }
  return (
    <div className="pg-module">
      {game ? (
        <Table
          game={game}
          name={name}
          exit={exit}
          go={go}
          move={(move) => set((old) => (old === game ? act(game, move) : old))}
          next={() => {
            if (game.tournament?.placement) start(game.tournament.start)
            else set(nextDeal(game))
          }}
          paused={paused}
          pause={pause}
          fast={fast}
          toggle={() => speed(!fast)}
        />
      ) : (
        <Setup spot={mode !== 'play'} previous={last} seed={seed} start={start} hands={hands} go={go} />
      )}
    </div>
  )
}

export default function Play(props: PlayProps) {
  return <Session key={props.mode + JSON.stringify(props.seed)} {...props} />
}
