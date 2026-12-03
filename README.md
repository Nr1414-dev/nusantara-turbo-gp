# Nusantara Turbo GP — Race the Volcanic Circuit

A 2D top-down racing game: 6 cars, 3 laps around an asymmetric volcanic
circuit in Indonesia. Three playable cars with truly different silhouettes
and handling (KANCIL hatchback, KOMODO sedan, GARUDA GT), five AI drivers
with their own racing lines, soft-contact collisions, and a full race loop:
menu → car select → countdown → race → results → race again.

Built for the make.fun bounty: https://make.fun/bounty/best-racing-game-20261202-2000

## Play

Open `game/index.html` in a desktop browser, or serve it locally:

```sh
node serve.ts
# then open http://localhost:8080
```

Controls: **Arrow keys / WASD** to drive, **Space** handbrake, **P** pause,
**M** mute, **1/2/3** pick a car on the menu. Mouse works for every button.

## Screenshots

Deterministic autopilot scenes, taken from the real game in a real browser:

```sh
# ?shot=cover|corner|action|finish &seed=N
```

See `shots.json` for the exact shot URLs and seeds.

## Entry

Built for the [make.fun Best Racing Game bounty](https://make.fun/bounty/best-racing-game-20261202-2000).
`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to
`/output` and writes `/output/dossier.json` via `vendor/makefun-game.ts`.
