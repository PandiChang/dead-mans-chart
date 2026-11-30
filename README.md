# Dead Man's Chart

![competition](https://make.fun/badge/best-pirate-game-20261130-1000.svg)
![rank](https://make.fun/badge/best-pirate-game-20261130-1000/PandiChang/dead-mans-chart/rank.svg)
![reward](https://make.fun/badge/best-pirate-game-20261130-1000/PandiChang/dead-mans-chart/reward.svg)

An entry for the [best pirate game competition](https://make.fun/bounty/best-pirate-game-20261130-1000) on make.fun.

## The game

You are the captain of a two-masted brig on a sea nobody has charted. The map
starts as blank parchment: coastlines, reefs, ports and buried treasure only
appear on the chart once you have sailed past them. Mind the wind — run
before it and you fly, beat into it and you crawl. Buy low in one port, sell
high in another, keep rum aboard so the crew's morale holds, and when an
enemy sloop closes in, aim with the mouse and let the broadside speak.

Reach **500 gold** to become a Pirate Legend. Lose your hull, or let morale
hit zero, and the sea claims you.

## How to play

| Key | Action |
| --- | --- |
| W / S | Raise or lower sail (0–3) |
| A / D or ← / → | Steer |
| Mouse | Aim the cannons (the gold arc shows the range) |
| Click / Space | Fire a three-gun broadside |
| E | Dock at a port / dig at a treasure X / leave port |
| B / N | Buy / sell one unit of the selected good (while docked) |
| R | Repair the hull for 15 gold (while docked) |
| ↑ / ↓ | Choose a good in the trade panel |
| M | Open the full chart |
| P / Esc | Pause |

## The world

- A deterministic 4000×3000 sea, generated from a seed: 4 ports, islands,
  reefs and 3 buried treasures. `?seed=N` fixes the sea; without it every
  voyage is a fresh one.
- **Wind** drifts slowly and sets your speed: downwind is fast, upwind is a
  crawl, so you tack. A heavy hold slows you down.
- **Trade**: rum, sugar, timber, spice and silk, each priced differently in
  every port. The trade table marks the cheapest port for each good.
- **Crew**: 12 sailors who drink rum on a timer. Run dry and morale falls;
  at zero morale they mutiny.
- **Enemies**: AI sloops appear on the horizon, close in and fire. Sink one
  and plunder its gold.
- **Treasure**: sail to the red X and press E to dig. Something usually
  guards it.
- **Sound**: cannon booms, splashes and coin chimes are synthesised live with
  the Web Audio API — no audio files, no network requests.

## Play it locally

```sh
node serve.ts
# open http://localhost:8080
```

The game is plain static files under `game/` — open `game/index.html` from
any static server in desktop Chrome and it plays with no network request.

## Screenshots

The four screenshots in `screenshots/` are real frames of the game itself,
staged deterministically with `?shot=1..4&seed=7` (see `shots.json`):

1. `1-cover.jpg` — full sail on surveyed sea, crew & cargo panel, an enemy
   sloop on the horizon, cannon arc on the water.
2. `2-trade.jpg` — docked at a port, the trade table open.
3. `3-treasure.jpg` — digging on the X while the chart fills in.
4. `4-combat.jpg` — a broadside duel at close range.

## Build the entry

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` into the output directory and
writes `dossier.json` there. Running it twice produces byte-identical output.

## License

MIT — see [LICENSE](LICENSE).
