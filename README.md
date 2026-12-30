# Valley Flight

[**Play in English**](https://tsetsugekka.github.io/valley-flight/) · [日本語で遊ぶ](https://tsetsugekka.github.io/valley-flight/?lang=ja)

[![A quadcopter over the valley](cover.webp)](https://tsetsugekka.github.io/valley-flight/)

Fly a small quadcopter through a summer river valley and take five photographs. You choose the subjects. Make five studies of the same bend in the river, or follow the water all the way to the lake. The shutter stays active after the fifth shot.

## A first flight

You start just above the rapids, facing downstream. Hold W or drag forward to follow the stream past the boardwalk, under both bridges and through the marsh to the lake. The top of both maps always points downstream. You have 289 metres ahead of you and another 41 metres to explore behind you.

For a quieter shot, stop by the viewing deck on your right. Open the free camera and move the polarizer slider to trade the reflection of the sky for a view of the riverbed.

Open the album to return to the viewpoint of a favorite shot, save a JPEG, or arrange five pictures into a single print. **Save your photos before restarting or closing the tab.** The album lives in the current session.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Fly, hover, fly faster | WASD or left drag, release to hover, hold Shift for speed |
| Fly to a spot | Click a reachable point on the water, bank or boardwalk |
| Climb / descend | ↑ / ↓ or Q / E |
| Turn / face upstream | ← / → or right drag, R to face upstream |
| Change view / cycle map / toggle guide | V / M / H |
| Open or leave the free camera | C |
| Frame a shot | Drag to aim, scroll to zoom, P to toggle the polarizer |
| Take a photo | Space or the shutter button |

On desktop, click the compass between the altitude scale and the shutter to reveal the turn arrows. Click an arrow to turn a little or hold it to keep turning.

On touchscreens, drag in the center of the scene to fly. Drag farther to fly faster, or tap a reachable spot to fly there. Start a swipe just inside any edge. Swipe sideways to turn or vertically to change altitude. You can also hold **+** or **−** on the right, drag the height scale, or tap the bottom-left compass to reveal the left and right turn buttons. Tap **Free camera** to frame a shot. Drag to look around, move with the left stick and pinch to zoom.

## Run locally

Use a WebGL 2 browser. The game ships with Three.js and all its textures. From the repository root, start a static server.

```sh
python3 -m http.server 8773 --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8773/). There is no build step. For the flight, river and photography tests, run `node tests/physics.mjs` with Node.js 24.

## Explore the code

- [Terrain](assets/terrain.js), [river flow](assets/flow.js) and [water rendering](assets/stream.js) describe the channel, currents and surface.
- [Navigation](assets/navigation.js) and the [map](assets/minimap.js) use the same valley geometry to plan a route and show where the drone is.
- [The drone](assets/drone.js) and [flight controller](assets/brook.js) handle the aircraft, controls and camera.
- [Viewfinder](assets/finder.js), [photo titles](assets/titles.js) and [prints](assets/prints.js) turn a flight into a photo set.

## Credits

[Three.js](https://threejs.org/) r180 is bundled under its [MIT license](assets/vendor/LICENSE). The water, camera, drone, bridges, wildlife and ambient sound run in the browser.

The game uses adapted CC0 materials from Poly Haven. The river and forest use [River Small Rocks](https://polyhaven.com/a/river_small_rocks), [Bark Brown 01](https://polyhaven.com/a/bark_brown_01), [Mossy Rock](https://polyhaven.com/a/mossy_rock), [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), [Rock Path](https://polyhaven.com/a/rock_path) and [Forest Floor](https://polyhaven.com/a/forest_floor). The sky uses [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky).
