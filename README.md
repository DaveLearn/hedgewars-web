# Hedgewars in the browser

[Hedgewars](https://www.hedgewars.org) 1.0.3, the turn-based artillery game, running in a browser tab. One player hosts
and sends an invite link; the others join directly, browser to browser. There is no server.

## How it works

- `engine/` is the released engine. It is written in Pascal; its own converter (`engine/tools/pas2c`, Haskell) turns it
  into C, and Emscripten turns that into WebAssembly. Changes are under `{$IFDEF WEBGL}`.
- `port/` stands in for the desktop: the socket to the menu program, PhysicsFS on plain files, and the thread in which
  computer players think (a stack of its own, given a few ms per picture; see `thinking.txt` for who may be paused).
- `web/engine.js` runs one match and draws map previews; `web/setup.js` says what to play in the words of the desktop
  menu; `web/room.js` is the shared room; `web/data.py` packs the game's data and reads rules and weapon sets from the
  desktop menu's source.
- Every engine plays the whole match itself. Only moves are sent, through the host, and checksums are compared each turn.
  The host keeps all moves, so someone who comes late replays them quickly and then watches.

## Building

Needs [pixi](https://pixi.sh), and Emscripten as installed by the qcde-claude checkout next door.

    pixi run fetch     # the released game, 178 MB
    pixi run build
    pixi run serve     # http://localhost:8151

Licence: GPL 2, like the game. See `web/SOURCE.md`.
