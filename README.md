# Still: The Art of Balance

A quiet rock-balancing game. Plain HTML, CSS and JavaScript with Matter.js 0.20 (MIT, in `vendor/`). No build step.

**Play:** open `index.html`, or run `node serve.mjs` and visit http://localhost:5190
**Turning a stone:** release it in mid-air (or tap it) and it waits inside a ring; drag the ring. Q/E, the scroll wheel, a second finger and the on-screen arrows also work. Released within 12 cm of a surface, it drops.
**Test the physics:** `npm test` (headless, runs its sections in parallel)

| File | What it does |
| --- | --- |
| `js/stones.js` | Generates each convex stone and paints its surface. One polygon is both the outline and the collision body. |
| `js/physics.js` | The Matter.js world: resting contact, stillness, held stones, undo. |
| `js/scene.js` | Lake, ridges, mist, sand. |
| `js/audio.js` | Wind, water, birds and stone sounds, all synthesised live. |
| `js/game.js` | Input, camera, modes, tutorial, picture. |

## Physics notes worth keeping
- Gravity is applied in `beforeSolve`, not by the engine. Matter's own order makes resting stones creep on any slope.
- `SLOP = 1` keeps both ends of a flat face in contact. Smaller values make tall towers shiver.
- The world stops only when every stone is still. Single stones are never put to sleep. A quiet sculpture is also run 4 s ahead, a few ms per frame, to catch slow topples.
- Undo snapshots carry contact forces. Without them, a restored tower can fall.
- Rolling resistance (`REST`) lets round stones settle in about 3 to 4 s. Above 0.03 it starts to disguise slow topples as rest. It slows a topple but never stops one; the tests check that.
- Resting faces are shallow crowns (`CROWN`). Rounder looks more natural but quickly makes towers impossible.
- Scale: 5 world px = 1 cm. The best height is kept in localStorage as `still.best`.
