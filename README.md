[![make.fun · u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8](https://make.fun/badge/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8.svg)](https://make.fun/bounty/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8)
[![rank](https://make.fun/badge/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8/riniprinces/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8-entry/rank.svg)](https://make.fun/bounty/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8)
[![reward](https://make.fun/badge/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8/riniprinces/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8-entry/reward.svg)](https://make.fun/bounty/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8)

# Corgi Astronaut Slurping Ramen in Zero Gravity

A cheerful corgi in a tiny white spacesuit floats tilted inside a cozy station, bubble helmet on, tongue out and eyes crossed with joy as it slurps instant ramen with chopsticks. In zero gravity the noodles refuse to cooperate: they escape the tilted cup in glorious loops, one strand sticks to the helmet visor, and broth droplets, a halved egg, spring onion rings and a narutomaki swirl drift around the cabin. A big round window beside the corgi overlooks Earth, blue and cloudy under the stars, and a crooked wall sign warns that in zero-g dining, noodles escape.

## How it works

`main.ts` is a single dependency-free Node 22 program. The whole scene is hand-coded vector shapes (ellipses, polygons, capsules, bezier strokes, gradients and soft glows) rasterised with 2x supersampling, then encoded as a PNG with `node:zlib`. No image assets, no network, standard library only.

## Run

```sh
node main.ts
```

This writes a 1024x1024 PNG to `/output/entry.png`. For local testing you can pass a different output path as an argument or set `OUTPUT_PATH`, for example `node main.ts ./entry.png`.
