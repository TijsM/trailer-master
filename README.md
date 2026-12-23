# Trailer Master

**Play: https://tijsm.github.io/trailer-master/** (every push to `main` publishes it)

A landscape PWA that teaches you to reverse a trailer. 60 levels in six chapters, seven trailers,
Three.js, no backend. Textures and skies are baked into the build, so nothing is fetched at run time.

    npm install
    npm run build     # writes dist/
    npm run serve     # http://localhost:5180, also prints the LAN address

`dist/index.html` is one self-contained file and also opens by double-click. To install it and play offline,
upload `dist/` to any static HTTPS host: browsers only allow service workers over HTTPS or on localhost.

## Controls

| | Touch | Keyboard |
|---|---|---|
| Steer | Turn the wheel, let go and it returns to centre | Left/Right or A/D, X centres |
| Drive | One lever: up is forward, down is reverse, further is faster | Up/W forward, Down/S reverse |
| Stop | Centre the lever, or let go | Let go. Space brakes harder |
| Predicted path, camera / get out and look | Top bar | G, C |
| Restart, pause | Top bar | R, Esc |

Outside the car, drag the scene to look around it. The camera button cycles top, low and map views.
In the driver's seat, drag a mirror to aim it (double-tap resets) or drag the windscreen to glance sideways.

## Code

- `src/physics.js`: vehicle and trailer dimensions, hitch model, jackknife limits, scoring
- `src/levels.js`: levels as plain data. Add an entry to a chapter and it appears in the menu,
  then run `npm run pars` to prove it can be solved and set its target time
- `src/kit.js`, `body.js`, `models.js`: materials, bodywork, vehicles and trailers
- `src/world.js`, `view.js`: ground, sky, scenery, light, cameras, mirrors
- `src/main.js`: game loop, lesson, input, menus

`npm test` checks the hitch physics and proves every level is solvable with its real vehicle dimensions.

With the server running, these drive the real game in Chrome:

    node test/e2e.mjs "" levels:0/3    # one third of the levels; also 1/3 and 2/3
    node test/e2e.mjs "" lesson        # also: offline, crash
    node test/cost.mjs                 # triangles and draw calls per level
    node test/stall.mjs                # longest frame when a level opens

## Credits

Ground, wall and foliage textures and the skies come from [Poly Haven](https://polyhaven.com), CC0.
`assets.mjs` regenerates `src/assets/` from the originals.
