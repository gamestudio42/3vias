<p align="center">
  <img src="apps/game/public/icon-512.png" width="88" alt="Três Vias">
</p>

<h1 align="center">Três Vias</h1>

<p align="center"><strong>Run a highway patrol post in 1990s Brazil, from the radio desk to the tow truck.</strong></p>

<p align="center">
  <a href="https://gamestudio42.github.io/3vias/"><img src="https://img.shields.io/badge/Play-d8b23a?style=for-the-badge&labelColor=1e1c18&color=d8b23a" alt="Play Três Vias"></a>
  <a href="https://github.com/gamestudio42/3vias/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/gamestudio42/3vias/ci.yml?branch=main&style=for-the-badge&labelColor=1e1c18&label=CI" alt="CI status"></a>
  <a href="https://github.com/gamestudio42"><img src="https://img.shields.io/badge/Game_Studio_42-1e1c18?style=for-the-badge&labelColor=1e1c18&color=2a4a8a" alt="Game Studio 42"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0--or--later-d8b23a?style=for-the-badge&labelColor=1e1c18" alt="License: AGPL-3.0-or-later"></a>
</p>

<p align="center">
  A mountain stretch of highway in a Brazil of the early 1990s that never was. You run a post of
  the PRB, a fictional federal highway patrol: drive the patrol car, help the people who crashed,
  stop and check the ones who pass, call the ambulance and the tow, haul wrecks to the pound with
  the post's own tow pickup, and build the post room by room. Low-poly 3D in the PS1 style.
  In Portuguese. Nothing to install.
</p>

<p align="center">
  <a href="https://gamestudio42.github.io/3vias/"><img src="docs/screenshots/cover.jpg" alt="The Três Vias title: the yellow 3, the ticket pad and the mountain road" width="800"></a>
</p>

> **Alpha 0.2.2.** The **campaign** is open with its first two acts: a new sergeant learns the job
> at a finished post, then is promoted to raise one from an empty lot. **Free play** has the post
> already built, with the patrol car, the highway motorcycle, the civilian pickup and the tow
> pickup in the yard. New: robberies and gunfights on the highway, officers who go straight or
> crooked, and people inside every vehicle.

## See the work

<table>
<tr>
<td align="center" width="50%" valign="top">
<img src="docs/screenshots/rain.jpg" alt="The patrol car on the mountain road in the rain at dusk, siren on" width="460"><br>
Rain on the windscreen, fog on the mountain, the siren on.
</td>
<td align="center" width="50%" valign="top">
<img src="docs/screenshots/build.jpg" alt="The works requisition over the post's grid of rooms" width="460"><br>
Build the post room by room from the works requisition.
</td>
</tr>
<tr>
<td align="center" width="50%" valign="top">
<img src="docs/screenshots/tow.jpg" alt="The tow pickup lifting a wrecked car by the front" width="460"><br>
Hook the cable, wind it in, lift the forks and tow it to the pound.
</td>
<td align="center" width="50%" valign="top">
<img src="docs/screenshots/medics.jpg" alt="Two medics kneeling by a casualty beside the stretcher" width="460"><br>
The ambulance crew carries the stretcher to the casualty.
</td>
</tr>
<tr>
<td align="center" width="50%" valign="top">
<img src="docs/screenshots/cable.jpg" alt="The Central's tow driver walking the cable out to a wreck" width="460"><br>
The tow driver walks the cable from the truck to the wreck.
</td>
<td align="center" width="50%" valign="top">
<img src="docs/screenshots/new-game.jpg" alt="The new game screen: campaign or free play" width="460"><br>
The campaign, or free play with the post already built.
</td>
</tr>
</table>

## Why Três Vias

- **The post, not a hero.** You are the post's command: every officer has a shift, fatigue and
  morale, and any patrol car on duty can be yours to drive.
- **Three ways.** The name is the ticket filled in triplicate, and the three roads of every stop:
  the law, looking away, or taking the deal.
- **A road that hurts.** Traffic of the 1990s, fog on the mountain, rain on the windscreen,
  crashes that dent, tear off wheels and catch fire.
- **Everything by hand.** The radio on the dashboard, the stretcher, the tow cable, the guns
  signed out at the armoury.

## Play

Open **[gamestudio42.github.io/3vias](https://gamestudio42.github.io/3vias/)**.

| Action | How |
| --- | --- |
| Drive, walk | `W` `A` `S` `D`; `Space` is the handbrake |
| Get out, get in | `F` |
| Siren and lights, gears | `T`; `Q` and `E` |
| On foot: aim, help, stop a driver | The mouse aims; `E`; right button |
| Guns (signed out at the armoury) | `1` to `4`, click fires |
| Radio: calls, ambulance, tow, roadblock | `R`, in the car, on the motorcycle or on foot |
| Motorcycle: tuck in, lean back | `↑`, `↓` |
| Officers' equipment, map | `6`, `Tab` |
| Tow pickup controls | `E` standing at its tail |
| Build the post, the team | `O`, `P` |
| Pause, all the keys | `Esc`, `F1` |

The title menu has the version notes (Novidades) and the player's readme (Sobre o jogo), read from
[CHANGELOG.md](CHANGELOG.md) and [docs/LEIA-ME.md](docs/LEIA-ME.md).

## Develop

Requires Node.js 22+ and pnpm 10.

```sh
pnpm install
pnpm dev        # http://localhost:5299
```

| Command | Purpose |
| --- | --- |
| `pnpm check` | Type check and the production build |
| `pnpm build` | Production build in `apps/game/dist` (`BASE_PATH=/path/` to serve it elsewhere) |
| `pnpm alpha` | The GameStudio42 game-server ZIP: `release/3vias-<version>.zip`, `game_id` `3vias` |

Every push to `main` builds `apps/game/dist` for GitHub Pages. The testing hooks
(`window.__tresvias`, the time and rain keys, the URL switches) exist only in `pnpm dev`; a
release build has none of them.

The design notes stay with the author; this repository holds the game, its version notes and
the player's readme.

## Licence

The code is `AGPL-3.0-or-later` ([LICENSE](LICENSE)). The logo and the icon are the author's art.
Everything in the game is fiction: the patrol, the roads, the towns, the people, the companies
and the vehicles.
