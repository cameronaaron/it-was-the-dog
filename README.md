# It Was The Dog

You're a cat, home alone, and someone keeps posting you weapons. Do as much
damage as you can in two minutes. When the key turns in the lock, drop the
weapon and sit still, or you get the blame instead of the dog.

Mushu (white, outgoing) and Bean (black, hiding) live there. Meow and Bean comes
to help, and whatever she breaks counts as yours. Cats can't resist hamsters:
chase one for long enough and you become god for 15 seconds, and gods can knock
down the walls. The hamsters are always fine.

One to eight players in a browser, on computers and phones. Bots fill the gaps.

## Play

You need [Node.js](https://nodejs.org) 22.19 or newer.

```sh
npm install
npm start
```

Open the address it prints. The **Invite** button gives a link that works for
anyone on the same wifi.

| | Computer | Phone |
| --- | --- | --- |
| Move | WASD (Shift runs) | left thumb (push to the edge to run) |
| Look | mouse | right thumb |
| Swat or fire | click | red button |
| Grab, throw | E or right click | GRAB, then THROW |
| Jump, drop weapon, meow | Space, Q, F | buttons |

## Play with people elsewhere

`npm run deploy` puts it on your Cloudflare account (sign in once with
`npx wrangler login`). Room codes and invite links then work from anywhere.

## Change things

| File | What's in it |
| --- | --- |
| `public/level.js` | the flat, every object, what it costs and how tough it is |
| `public/sim.js` | all the rules and physics; runs on the server only |
| `public/models.js`, `view.js`, `sound.js` | how it looks and sounds |
| `public/main.js` | controls, screens, network |
| `src/worker.js` | rooms |

`npm test` runs the rules and a real server. `npm run vendor` rebuilds
`public/vendor/three.js`; do it after using a new part of three.js.

## Things that weren't obvious

- **Rapier in a Worker**: `rapier3d-compat` compiles its WASM from base64 at
  run time, which Workers forbid. The Worker imports the `.wasm` from
  `@dimforge/rapier3d` and starts it by hand. Tests use the compat build in Node;
  a benchmark gave identical results in both.
- **Free every physics world.** Rooms can share one isolate, and WASM memory
  isn't garbage collected.
- **Heavy things need 9x the wear, and the robot's stab has a 6 s cooldown and
  costs 8%.** Before that, four bots emptied the flat in 60 s and the robot ate
  most of the money.
- **Mercy after a knockdown.** Each cat was knocked down 12 times and stabbed 5
  times a round. With 2.5 s of protection, a robot slower than walking and lazier
  bots, it's about 7 and 2.5.
- **God mode has to be earned.** At a 7 s chase a good player was god within 5 s
  and up to 6 times a round. Now it's 10 s of chasing, with a 15 s break after.
- **The building is one mesh.** A broken wall has its triangles squashed to
  nothing, so demolition costs no extra draw calls.
- **Cloudflare tunnels need port 7844 out.** Some VPNs block it; disconnect, or
  exclude `cloudflared` from the VPN.
- **The seat key touches `sessionStorage` only while the page closes.** A
  reload then keeps your cat, but a duplicated tab becomes a second player.
- **Your own cat isn't predicted**, so you feel your ping: about 65 ms from key to
  movement on the same machine, plus the round trip when playing remotely.
- **Give each `wrangler dev` its own `--inspector-port`.** Started side by side on
  the default, 6 of 8 failed with "address already in use"; with their own, none did.

## Licence

The game is [MIT](LICENSE): use it, change it, share it, just keep the notice.
It includes three.js (MIT) and the fonts Titan One and Comic Neue (SIL Open Font
License); their licences are in [public/licenses](public/licenses).
