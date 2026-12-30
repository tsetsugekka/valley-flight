import { viewfinder } from './finder.js?v=8';
import { clearance, flightMap, plan, reachable } from './navigation.js?v=3';
import { minimap } from './minimap.js?v=4';
import { arrange, makeSet, printPhoto } from './prints.js?v=1';
import { photoTitle } from './titles.js?v=8';
import { shoals } from './fish.js?v=7';
import { mallards } from './mallards.js?v=1';
import * as T from './vendor/three.module.min.js';
import { valley, islands, obstacles, wetland, riparian, riffles } from './valley.js?v=13';
import { channel, chaseFraction, flightFloor, flightLimits, groundAt, westLimit } from './terrain.js?v=7';
import { atmosphere } from './atmosphere.js?v=8';
import { drone } from './drone.js?v=5';
import { stream } from './stream.js?v=12';
import { soundscape } from './sounds.js?v=2';
import { bridgeBlocked, bridgeGap, crossings, ease, obstructedSpan } from './reaches.js?v=1';

const $ = (id) => document.getElementById(id);
const { abs, sin, cos, min, max, hypot } = Math;
const { clamp, lerp, smoothstep } = T.MathUtils;
const V = T.Vector3,
  canvas = $('brook'),
  status = $('status'),
  loadBar = $('loadBar'),
  loadLabel = $('loadLabel'),
  menu = $('menu'),
  gallery = $('gallery');
let language = document.documentElement.lang;
const text = (ja, en) => (language === 'en' ? en : ja);
// Capture the original copy before the flight instruments start updating.
const labels = [];
for (const [attribute, property] of [
  ['data-en', 'textContent'],
  ['data-label-en', 'ariaLabel'],
  ['data-title-en', 'title'],
]) {
  for (const node of document.querySelectorAll('[' + attribute + ']')) {
    labels.push({ node, property, ja: node[property], en: node.getAttribute(attribute) });
  }
}
const initialTask = $('subject').textContent;
function translate() {
  document.documentElement.lang = language;
  for (const label of labels) label.node[label.property] = label[language];
  document.title = $('title').textContent;
  const button = $('language');
  button.lang = text('en', 'ja');
  button.textContent = text('EN', '日本語');
  button.title = text('English', '日本語');
  button.setAttribute('aria-label', text('Switch to English', '日本語に切り替え'));
}
translate();
function loadProgress(percent, label) {
  if (label) loadLabel.textContent = label;
  loadBar.setAttribute('aria-valuenow', percent);
  loadBar.style.setProperty('--loaded', percent + '%');
  $('loadValue').textContent = percent + '%';
}
async function loadStage(percent, label) {
  loadProgress(percent, label);
  // Paint each milestone before the next synchronous stretch of scene construction.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}
function loadFailed(message) {
  status.classList.add('failed');
  loadLabel.textContent = message;
}
const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (!context) {
  loadFailed(text(
    'WebGL 2 に対応したブラウザーで開いてください。',
    'Open this game in a browser with WebGL 2 enabled.',
  ));
  throw Error('WebGL 2 required');
}
const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
await loadStage(10, text('地形を生成中', 'Building the valley'));
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(52, 1, 0.045, 235);
camera.layers.enable(1);
scene.background = new T.Color(0xc3e4ee);
scene.fog = new T.FogExp2(0xcbe4e4, 0.036);
scene.add(new T.HemisphereLight(0xd6e9ff, 0xa8a797, 1.115));
const sun = new T.DirectionalLight(0xfff4dd, 3.35);
sun.castShadow = true;
const shadowSize = innerWidth < 720 ? 1024 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
Object.assign(sun.shadow.camera, { left: -12, right: 12, bottom: -12, top: 12, near: 0.25, far: 67 });
sun.shadow.bias = -0.00024;
sun.shadow.normalBias = 0.026;
scene.add(sun, sun.target);
const sunOffset = new V(-11, 24, -14);
const shadowOrigin = new V();
let shadowWithCraft = false,
  shadowTime = 0;
const horizontal = new V(0, 1, 0).cross(sunOffset).normalize();
const vertical = sunOffset.clone().cross(horizontal).normalize();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const fill = new T.DirectionalLight(0xebf5ff, 0.41);
fill.position.set(-3, 4, 5);
scene.add(fill);
const audio = soundscape();
const groundShadow = new V();
const scenery = new Promise((resolve) => {
  const manager = T.DefaultLoadingManager;
  manager.onProgress = (_, loaded, total) => loadProgress(40 + Math.floor(45 * loaded / total));
  manager.onLoad = () => resolve(true);
  manager.onError = () => resolve(false);
});
const { horizon, bed, breeze } = valley(scene, groundShadow, renderer.capabilities.maxTextureSize);
await loadStage(40, text('風景を読み込み中', 'Loading scenery'));
const water = stream(scene, renderer, bed, obstacles, sun);
const air = atmosphere(water.overlay, water, riffles);
const craft = drone(scene),
  p = craft.root.position;
const aircraftSize = craft.root.scale.x;
const rotorRadius = 0.85 * aircraftSize;
const fish = shoals(scene, water, obstacles, breeze, bed);
const waterbirds = mallards(scene, water, renderer);
const finder = viewfinder(canvas, water.polarizer),
  upAxis = new V(0, 1, 0);
const goal = 5,
  counts = new Map();
let selectedPhoto = 0, frames = [], slot = 0, setURL = null;
const lensOffset = new V();
let milestoneUntil = 0,
  requestedHeight = null;
const trunks = wetland.map(([height, , lean], i) => [...islands[i], height, lean]);
trunks.push([...islands[7], 1.8, 0], [islands[3][0], islands[3][1], 0.105, 3.15, -0.92], ...riparian);
const airspace = flightMap(trunks);
const velocity = new V(),
  oldVelocity = new V(),
  accel = new V(),
  course = new V();
const held = new Set(),
  photos = [];
const shutter = $('shutter'),
  switcher = $('view'),
  stick = $('joystick'),
  swipeHint = $('swipeHint'),
  help = $('help'),
  bindings = $('bindings');
const liftKeys = [$('rise'), $('sink')];
const liftPointers = new Map();
const yawPointers = new Map();
let railPointer = null;
const launch = new V(0, 0.91, -22);
const maps = minimap(canvas, launch);
const ceiling = 17.5;
let headroom = ceiling,
  climb = 0,
  floor = 0.5,
  tapDirection = 0,
  tapUntil = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fogBlue = new T.Color(0x799bb9),
  follow = new V();
// Keep the angles continuous across the +/-pi seam. The camera trails
// the airframe by a few degrees, without following motor vibration or roll.
let heading = 0,
  desiredHeading = 0,
  chaseYaw = 0,
  steering = null,
  joystick = null,
  destination = null;
let time = 0,
  last = performance.now(),
  angle = 0,
  targetView = 0,
  tipUntil = 0,
  turnTipUntil = 0;
let ready = false,
  minRange = 0,
  boom = 1,
  pitch = 0.173;
const transition = { elapsed: 0, duration: 0 };
function paused() {
  return menu.open || gallery.open || document.hidden;
}
function tell(message, seconds = 1.75) {
  if (time < milestoneUntil) return;
  $('tip').textContent = message;
  tipUntil = time + seconds;
}
const aim = $('aim'), pin = $('waypoint'), remaining = $('remaining');
let hover = null, reading = false, request = null;
function hideAim() {
  hover = null;
  aim.hidden = true;
}
function cancelNavigation() {
  request = null;
  destination = null;
  if (!pin.hidden) pin.hidden = true;
}
function stopInput() {
  held.clear();
  for (const key of bindings.querySelectorAll('.pressed')) key.classList.remove('pressed');
  finder.stop();
  requestedHeight = null;
  liftPointers.clear();
  yawPointers.clear();
  setYawOpen(false);
  railPointer = null;
  climb = tapUntil = 0;
  liftKeys.forEach((button) => button.classList.remove('engaged'));
  steering = joystick = null;
  hideAim();
  canvas.classList.remove('turning');
  desiredHeading = heading;
  stick.hidden = true;
  cancelNavigation();
}
function resume() {
  if (gallery.open) clearSet();
  menu.close();
  gallery.close();
  canvas.focus({ preventScroll: true });
  last = performance.now();
  audio.pause(document.hidden);
}
function openDialog(dialog) {
  stopInput();
  dialog.showModal();
  audio.pause(true);
}
function reset() {
  stopInput();
  velocity.set(0, 0, 0);
  accel.set(0, 0, 0);
  floor = 0.5;
  headroom = ceiling;
  p.copy(launch);
  desiredHeading = heading = chaseYaw = Math.PI;
  follow.copy(p);
  craft.reset();
  water.reset();
  fish.forEach((f) => f.reset());
  time = angle = targetView = tipUntil = turnTipUntil = 0;
  transition.duration = 0;
  pitch = 0.173;
  $('picture').removeAttribute('src');
  $('picture').alt = $('caption').textContent = '';
  $('latest').removeAttribute('src');
  $('latest').hidden = true;
  $('save').removeAttribute('href');
  $('tip').textContent = '';
  for (const { src } of photos) if (src) URL.revokeObjectURL(src);
  photos.length = 0;
  counts.clear();
  finder.set(false);
  milestoneUntil = 0;
  $('milestone').hidden = true;
  $('roll').replaceChildren();
  updateAlbum();
  if (ready) draw(0);
  last = performance.now();
}
function updateAlbum() {
  const n = photos.length,
    done = n >= goal;
  $('subject').textContent = n ? photos.at(-1).title : text(initialTask, $('subject').dataset.en);
  $('ticks').hidden = done;
  $('finished').hidden = $('albumFinished').hidden = !done;
  $('counter').textContent = min(n, goal) + ' / ' + goal;
  $('albumCount').textContent = text(n + '枚', n + (n === 1 ? ' photo' : ' photos'));
  $('ticks').style.setProperty('--progress', (100 * min(n, goal)) / goal + '%');
  $('album').setAttribute(
    'aria-label',
    [
      text('アルバムを開く', 'Open album'),
      $('subject').textContent,
      $('albumCount').textContent,
      done ? $('albumFinished').textContent : '',
    ]
      .filter(Boolean)
      .join(text('　', ', ')),
  );
}
function toggleFinder() {
  if (!ready || paused()) return;
  stopInput();
  transition.duration = 0;
  // Carry the direction through the mode switch in both directions.
  // Looking back along the river is also a way to line up the return flight.
  if (finder.active) heading = desiredHeading = chaseYaw = finder.yaw;
  const axis = craft.gimbal.getWorldDirection(new V());
  finder.set(!finder.active, Math.asin(clamp(-axis.y, -1, 1)), heading);
  if (finder.active) craft.gimbal.getWorldPosition(lensOffset).sub(p);
  tipUntil = 0;
  canvas.focus({ preventScroll: true });
  draw(0);
}
function preset(view) {
  requestedHeight = null;
  targetView = view;
  const tilt = view === 0 ? 0.173 : view === 1 ? 1.445 : 0.236;
  const height = view === 0 ? 0.91 : view === 1 ? 13.75 : 9.6;
  const duration = max(0.52 + 0.61 * abs(view - angle) + 0.78 * abs(tilt - pitch), abs(height - p.y) / 7);
  Object.assign(transition, { from: angle, pitch, start: p.y, height, tilt, elapsed: 0, duration });
  climb = 0;
}
function switchView() {
  if (finder.active) finder.orient();
  else preset(targetView === 0 ? 1 : targetView === 1 ? 0.5 : 0);
  cancelNavigation();
  canvas.focus({ preventScroll: true });
}
function sample(x, y) {
  return water.pick(camera, x / innerWidth, 1 - y / innerHeight);
}
function place(node, x, y) {
  node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
}
// Coalesce mouse motion. An idle pointer over a stationary scene is free.
function previewTarget() {
  if (!hover || reading) return;
  if (hover.sampled && (time - hover.sampled < 0.1 || hover.view.equals(camera.matrixWorld))) return;
  const point = hover;
  reading = true;
  point.sampled = time;
  point.view = camera.matrixWorld.clone();
  sample(point.x, point.y).then((hit) => {
    reading = false;
    if (point === hover) aim.hidden = !reachable(p, hit, airspace);
  });
}
function bridgeHint(gap) {
  const low = (Math.floor(gap.below * 10) / 10).toFixed(1);
  const high = (Math.ceil(gap.above * 10) / 10).toFixed(1);
  tell(gap.below ? text(`橋を通過　${low} m 以下か ${high} m 以上`, `Cross at ${low} m or lower · ${high} m or higher`)
    : text(`橋脚をよけるか ${high} m まで上昇`, `Go around the pier or rise to ${high} m`), 2.5);
}
async function waypoint(control) {
  const hit = await control.pick;
  if (control !== request || paused() || finder.active) return;
  request = null;
  const path = plan(p, hit, airspace);
  if (!path) {
    const blocked = hit && obstructedSpan(p, hit);
    if (blocked) bridgeHint(blocked);
    else if (!hit || hit.distanceTo(p) > 0.7)
      tell(text('水面や足元の開けた場所を選んでください', 'Choose water, a path or open ground'), 1.3);
    return;
  }
  tipUntil = 0;
  destination = { hit, path, from: p.clone(), best: Infinity, lastMove: time };
  pin.hidden = false;
  pin.classList.remove('arrived');
  markTarget();
}
const projected = new V(), pilot = new V();
function projectDrone() {
  pilot.copy(p).project(camera);
  pilot.x = (1 + pilot.x) * innerWidth / 2;
  pilot.y = (1 - pilot.y) * innerHeight / 2;
}
function showSwipeHint() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  const steps = ['fly', 'turn', 'lift'];
  const events = new AbortController();
  let timer;
  function finish() {
    clearTimeout(timer);
    swipeHint.hidden = true;
    events.abort();
  }
  function next() {
    if (!steps.length || paused() || finder.active) return finish();
    swipeHint.dataset.step = steps.shift();
    swipeHint.style.transform = '';
    swipeHint.hidden = false;
    timer = setTimeout(next, 3200);
  }
  // Let the pilot try the first gesture before demonstrating the next one.
  const options = { capture: true, signal: events.signal };
  addEventListener('pointerdown', (event) => {
    if (event.target !== canvas || !steps.length) return finish();
    clearTimeout(timer);
    swipeHint.hidden = true;
  }, options);
  addEventListener('pointerup', () => {
    clearTimeout(timer);
    timer = setTimeout(next, 550);
  }, options);
  for (const event of ['keydown', 'blur', 'pointercancel']) addEventListener(event, finish, options);
  next();
}
function markTarget() {
  if (!destination) return;
  const { hit, path } = destination;
  projected.copy(hit).project(camera);
  projectDrone();
  const x = innerWidth * (1 + projected.x) / 2;
  const y = innerHeight * (1 - projected.y) / 2;
  const inset = abs(x - innerWidth / 2) < 118 ? min(100, 0.21 * innerHeight) : 26;
  const bottom = innerHeight - inset;
  place(pin, clamp(x, 29, innerWidth - 29), clamp(y, 22, bottom));
  pin.classList.toggle('below', y > bottom);
  const elevation = (camera.position.y - hit.y) / camera.position.distanceTo(hit);
  pin.style.setProperty('--tilt', clamp(elevation, 0.36, 1).toFixed(2));
  let distance = 0, last = p;
  for (const pt of path) {
    distance += hypot(pt.x - last.x, pt.z - last.z);
    last = pt;
  }
  const nearDrone = abs(x - pilot.x) < 0.14 * innerHeight + 24;
  const dy = y - pilot.y;
  const overlap = nearDrone && dy > -6 && dy < 78;
  const flip = (overlap || y < 60) && y + 50 < bottom;
  pin.classList.toggle('flip', flip);
  remaining.hidden = distance < 0.45 || (overlap && !flip);
  const label = distance.toFixed(1) + ' m';
  if (remaining.textContent !== label) remaining.textContent = label;
}
pin.addEventListener('animationend', () => {
  if (!destination) pin.hidden = true;
});
canvas.addEventListener('pointerleave', hideAim);
canvas.addEventListener('contextmenu', (event) => {
  if (ready && !paused() && !finder.active) event.preventDefault();
});
// The top and bottom strips follow the actual controls, including safe-area insets.
// Give the side strips a thumb's width so a swipe can start inside the screen.
function atEdge(x, y) {
  const top = $('music').getBoundingClientRect().bottom;
  const bottom = min($('modes').getBoundingClientRect().top, shutter.getBoundingClientRect().top);
  const side = clamp(innerWidth * 0.09, 32, 48);
  const left = max(side, $('album').getBoundingClientRect().left + 10);
  const right = min(innerWidth - side, $('lift').getBoundingClientRect().right - 8);
  return y <= top + 3 || y >= bottom - 3 || x <= left + 4 || x >= right - 4;
}
const surface = document.querySelector('main');
surface.addEventListener('pointerdown', (event) => {
  if (finder.active || !ready || paused()) return;
  if (!$('yawChoices').hidden && !event.target.closest('#yawPad') && !yawPointers.size) setYawOpen(false);
  const right = event.pointerType === 'mouse' && (event.button === 2 || (event.button === 0 && event.ctrlKey));
  if (!right && event.button !== 0) return;
  const x = event.clientX,
    y = event.clientY;
  const edge = event.pointerType === 'touch' && atEdge(x, y);
  const button = event.target.closest('#hud button');
  if (event.target !== canvas && !(edge && button && !button.closest('#lift, #yawPad'))) return;
  if ((right || edge) ? steering : joystick) return;
  // Retain the pressed frame even if the drone is still travelling at release.
  const control = { x, y, id: event.pointerId, drag: false };
  if (!button) {
    cancelNavigation();
    hideAim();
    if (!right && !joystick && !steering && !liftPointers.size && !yawPointers.size && railPointer === null) {
      control.pick = sample(x, y);
      request = control;
    }
    canvas.setPointerCapture(event.pointerId);
  }
  if (right || edge) {
    steering = control;
    steering.gain = Math.PI / (edge ? innerWidth * 0.8 : min(innerWidth * 0.72, 980));
    return;
  }
  joystick = control;
  joystick.dx = joystick.dz = 0;
  stick.style.left = x + 'px';
  stick.style.top = y + 'px';
});
surface.addEventListener('pointermove', (event) => {
  if (event.target === canvas && !event.buttons && event.pointerType === 'mouse' && ready && !finder.active && !paused()) {
    if (hover && hypot(hover.x - event.clientX, hover.y - event.clientY) > 24) aim.hidden = true;
    hover = { x: event.clientX, y: event.clientY };
    place(aim, hover.x, hover.y);
    return;
  }
  if (steering?.id === event.pointerId) {
    const dx = event.clientX - steering.x;
    const dy = event.clientY - steering.y;
    if (!steering.drag) {
      const touch = event.pointerType === 'touch';
      if (hypot(dx, dy) < (touch ? 7 : 5)) return;
      // Take over from a button only after a real swipe. Ordinary taps still click.
      canvas.setPointerCapture(event.pointerId);
      cancelNavigation();
      steering.drag = true;
      steering.vertical = touch && abs(dy) > abs(dx);
      steering.startHeight = p.y;
      if (!steering.vertical) canvas.classList.add('turning');
    }
    if (steering.vertical) setHeight(steering.startHeight - dy * 0.055);
    else {
      desiredHeading -= dx * steering.gain;
      steering.x = event.clientX;
    }
    return;
  }
  const j = joystick;
  if (!j || j.id !== event.pointerId) return;
  const x = event.clientX - j.x,
    z = event.clientY - j.y,
    d = hypot(x, z);
  if (!j.drag && d < 7) return;
  j.drag = true;
  const span = max(event.pointerType === 'touch' ? 64 : 87, d);
  j.dx = x / span;
  j.dz = z / span;
  stick.hidden = false;
  stick.firstElementChild.style.transform = 'translate(' + j.dx * 47 + 'px,' + j.dz * 47 + 'px)';
});
function release(event) {
  const control = joystick?.id === event.pointerId ? joystick : steering;
  if (control?.id !== event.pointerId) return;
  if (control === joystick) {
    joystick = null;
    stick.hidden = true;
  } else {
    steering = null;
    canvas.classList.remove('turning');
  }
  if (request !== control) return;
  if (!control.drag && event.type === 'pointerup' && hypot(event.clientX - control.x, event.clientY - control.y) < 7)
    waypoint(control);
  else request = null;
}
for (const name of ['pointerup', 'pointercancel']) surface.addEventListener(name, release);
canvas.addEventListener('lostpointercapture', release);
// A second pointer can fly vertically without stealing the steering finger.
function takeLift(direction, duration = 0.085) {
  cancelNavigation();
  transition.height = null;
  requestedHeight = null;
  tapDirection = direction;
  tapUntil = time + duration;
}
function holdButton(button, pointers, direction, start) {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !ready || paused()) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, direction);
    start(direction, event.pointerType === 'touch' ? 0.16 : undefined);
    canvas.focus({ preventScroll: true });
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, (event) => pointers.delete(event.pointerId));
  }
  button.addEventListener('click', (event) => {
    if (!event.detail && ready && !paused()) start(direction);
  });
}
function nudgeYaw(direction) {
  cancelNavigation();
  desiredHeading += direction * Math.PI / 24;
}
let dialHeading;
function updateYawDial() {
  if (reduced || dialHeading === heading) return;
  dialHeading = heading;
  // Scroll one repeating 15° interval per 60° of actual turn under the fixed needle.
  const shift = ((heading - Math.PI) * 45 / Math.PI) % 15;
  $('yawTicks').setAttribute('transform', `rotate(${shift})`);
}
function setYawOpen(open) {
  if (open) updateYawDial();
  $('yawToggle').setAttribute('aria-expanded', String(open));
  $('yawChoices').hidden = !open;
}
$('yawToggle').onclick = () => setYawOpen(true);
holdButton(liftKeys[0], liftPointers, 1, takeLift);
holdButton(liftKeys[1], liftPointers, -1, takeLift);
holdButton($('yawLeft'), yawPointers, 1, nudgeYaw);
holdButton($('yawRight'), yawPointers, -1, nudgeYaw);
const heightSlider = $('height');
function setHeight(value) {
  transition.height = null;
  requestedHeight = clamp(Math.round(value * 10) / 10, 0.5, ceiling);
  heightSlider.value = requestedHeight;
  tapUntil = 0;
  cancelNavigation();
}
heightSlider.addEventListener('input', () => setHeight(Number(heightSlider.value)));
heightSlider.addEventListener('pointerup', () => canvas.focus({ preventScroll: true }));
// Map touch positions directly so the top of the visible scale always means high.
const rail = $('rail');
function slideHeight(event) {
  if (event.pointerId !== railPointer) return;
  const rect = rail.getBoundingClientRect();
  setHeight(0.5 + (ceiling - 0.5) * (rect.bottom - event.clientY) / rect.height);
}
rail.addEventListener('pointerdown', (event) => {
  if (event.target === heightSlider || railPointer !== null || !ready || paused()) return;
  event.preventDefault();
  rail.setPointerCapture(event.pointerId);
  railPointer = event.pointerId;
  slideHeight(event);
});
rail.addEventListener('pointermove', slideHeight);
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  rail.addEventListener(name, (event) => {
    if (event.pointerId === railPointer) railPointer = null;
  });
}
const controls = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyE',
  'KeyQ',
  'ShiftLeft',
  'ShiftRight',
];
const keycaps = bindings.querySelectorAll('kbd[data-key]');
function markKey(code, pressed) {
  for (const key of keycaps)
    if (key.dataset.key.split(' ').includes(code)) key.classList.toggle('pressed', pressed);
}
addEventListener('keydown', (event) => {
  const code = event.code;
  if (!ready || paused() || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.target.type === 'range' && (code.startsWith('Arrow') || code === 'Home' || code === 'End'))
    return;
  if (code === 'Space' && document.activeElement.tagName === 'BUTTON') return;
  const continuous = controls.includes(code) || (finder.active && (code === 'KeyI' || code === 'KeyK'));
  if (
    !continuous &&
    !['Space', 'KeyC', 'KeyH', 'KeyM', 'KeyR', 'KeyP', 'Minus', 'Equal', 'NumpadAdd', 'NumpadSubtract', 'KeyV', 'Escape'].includes(
      code,
    )
  )
    return;
  event.preventDefault();
  if (event.repeat) return;
  markKey(code, true);
  if (code === 'KeyC' || (finder.active && code === 'Escape')) toggleFinder();
  else if (code === 'KeyH') help.click();
  else if (code === 'KeyM' && !finder.active) maps.cycle();
  else if (code === 'KeyP' && finder.active) {
    finder.filterBy(water.polarizer.value > 0 ? 0 : 1);
    tell(text('偏光　', 'Polarizer · ') + $('percent').value, 1.15);
  } else if (code === 'Escape') openDialog(menu);
  else if (code === 'KeyR') {
    cancelNavigation();
    if (finder.active) finder.centre();
    else faceRiver(false);
  } else if (finder.active && (code === 'Equal' || code === 'NumpadAdd')) finder.zoomBy(1.25);
  else if (finder.active && (code === 'Minus' || code === 'NumpadSubtract')) finder.zoomBy(0.8);
  else if (code === 'Space') takePhoto();
  else if (code === 'KeyV') switchView();
  else if (continuous) {
    held.add(code);
    if (!finder.active && (code === 'ArrowLeft' || code === 'ArrowRight'))
      desiredHeading += code === 'ArrowLeft' ? 0.055 : -0.055;
    if (code === 'ArrowUp' || code === 'KeyQ') takeLift(1);
    else if (code === 'ArrowDown' || code === 'KeyE') takeLift(-1);
    else if (!code.startsWith('Shift')) cancelNavigation();
  }
});
addEventListener('keyup', (event) => {
  held.delete(event.code);
  markKey(event.code, false);
});
addEventListener('blur', stopInput);
document.addEventListener('visibilitychange', () => {
  stopInput();
  last = performance.now();
  audio.pause(paused());
});
for (const d of [menu, gallery])
  d.addEventListener('cancel', (event) => {
    event.preventDefault();
    resume();
  });
$('music').onclick = () => {
  $('music').setAttribute('aria-pressed', String(audio.toggle()));
  canvas.focus({ preventScroll: true });
};
// A half turn at the current hover, without resetting the lens or the album.
function faceRiver(downstream) {
  cancelNavigation();
  const axis = downstream ? Math.PI : 0;
  desiredHeading = axis + 2 * Math.PI * Math.round((heading - axis) / (2 * Math.PI));
}
$('turn').onclick = () => {
  faceRiver(cos(desiredHeading) >= 0);
  canvas.focus({ preventScroll: true });
};
switcher.onclick = switchView;
help.onclick = () => {
  bindings.hidden = !bindings.hidden;
  help.setAttribute('aria-expanded', String(!bindings.hidden));
  canvas.focus({ preventScroll: true });
};
$('language').onclick = () => {
  const url = new URL(location.href);
  language = language === 'en' ? 'ja' : 'en';
  if (language === 'ja') url.searchParams.set('lang', 'ja');
  else url.searchParams.delete('lang');
  if (url.protocol !== 'file:') history.replaceState(history.state, '', url);
  const description = document.querySelector('meta[name="description"]');
  [description.content, description.dataset.other] = [description.dataset.other, description.content];
  translate();
  finder.describe();
  photos.forEach(({ title }, i) => {
    const button = $('roll').children[i];
    button.title = button.firstElementChild.alt = title;
  });
  const selected = [...$('roll').children].findIndex(
    (button) => button.getAttribute('aria-pressed') === 'true',
  );
  if (selected >= 0) selectPhoto(selected);
  tipUntil = 0;
  updateAlbum();
  updateHud();
  canvas.focus({ preventScroll: true });
};
$('pause').onclick = () => openDialog(menu);
$('resume').onclick = $('closeAlbum').onclick = resume;
$('again').onclick = () => {
  reset();
  resume();
};
$('flight').onclick = () => {
  if (finder.active) toggleFinder();
  else canvas.focus({ preventScroll: true });
};
$('finder').onclick = () => {
  if (!finder.active) toggleFinder();
  else canvas.focus({ preventScroll: true });
};
shutter.onclick = takePhoto;

function selectPhoto(i) {
  selectedPhoto = i;
  const { src, thumb, title, width, height } = photos[i];
  $('dimensions').textContent = width + ' × ' + height;
  $('compose').hidden = photos.length < goal;
  $('compose').disabled = !photos.every((photo) => photo.src);
  $('picture').width = width;
  $('picture').height = height;
  $('picture').src = src || thumb;
  $('picture').alt = $('caption').textContent = title;
  $('save').hidden = !src;
  if (src) $('save').href = src;
  $('save').download = title + '.jpg';
  const strip = $('roll');
  Array.from(strip.children).forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  const button = strip.children[i];
  strip.scrollLeft +=
    button.getBoundingClientRect().left -
    strip.getBoundingClientRect().left +
    (button.clientWidth - strip.clientWidth) / 2;
}
function showAlbum() {
  const n = photos.length;
  $('empty').hidden = n > 0;
  document.querySelector('figure').hidden = n === 0;
  openDialog(gallery);
  if (n) selectPhoto(n - 1);
}
$('revisit').onclick = () => {
  const shot = photos[selectedPhoto].pose;
  stopInput();
  transition.duration = 0;
  p.copy(shot.position);
  follow.copy(p);
  heading = chaseYaw = desiredHeading = shot.heading;
  angle = shot.angle;
  pitch = shot.pitch;
  targetView = shot.targetView;
  floor = flightFloor(p.x, p.z);
  lensOffset.subVectors(shot.lens, p);
  velocity.setScalar(0);
  accel.setScalar(0);
  finder.restore(shot);
  tipUntil = 0;
  resume();
  draw(0);
};
function clearSet() {
  if (setURL) URL.revokeObjectURL(setURL);
  setURL = null;
  $('saveSet').removeAttribute('href');
  $('sheet').replaceChildren();
  $('sheet').style.backgroundImage = '';
  for (const button of $('roll').children) delete button.dataset.slot;
  frames = [];
  $('editor').hidden = true;
  $('setError').hidden = true;
}
function selectFrame(i) {
  slot = i;
  const strip = $('roll').children;
  Array.from($('sheet').children).forEach((button, j) => {
    button.setAttribute('aria-pressed', String(i === j));
  });
  Array.from(strip).forEach((button, j) => {
    button.setAttribute('aria-pressed', String(j === frames[i]));
    const index = frames.indexOf(j);
    if (index < 0) delete button.dataset.slot;
    else button.dataset.slot = index + 1;
  });
}
async function editSet(indices, position) {
  clearSet();
  frames = indices;
  const pictures = frames.map((index) => photos[index]);
  const sheet = $('sheet'), link = $('saveSet');
  const layout = arrange(pictures);
  const ratio = layout.width / layout.height;
  document.querySelector('figure').hidden = true;
  $('editor').hidden = false;
  sheet.style.setProperty('--ratio', ratio);
  link.setAttribute('aria-disabled', 'true');
  layout.boxes.forEach(([x, y, width, height], i) => {
    const button = document.createElement('button');
    button.dataset.slot = i + 1;
    button.setAttribute('aria-label', i + 1 + ' · ' + pictures[i].title);
    Object.assign(button.style, {
      left: (100 * x / layout.width) + '%', top: (100 * y / layout.height) + '%',
      width: (100 * width / layout.width) + '%', height: (100 * height / layout.height) + '%',
      backgroundImage: 'url(' + pictures[i].thumb + ')',
    });
    button.onclick = () => selectFrame(i);
    sheet.append(button);
  });
  selectFrame(position);
  const current = () => frames === indices;
  try {
    const blob = await makeSet(pictures, layout, current);
    if (!current()) return;
    setURL = URL.createObjectURL(blob);
    sheet.style.backgroundImage = 'url(' + setURL + ')';
    for (const button of sheet.children) button.style.backgroundImage = '';
    link.href = setURL;
    link.download = pictures[0].title + text('・組写真.jpg', ' - Photo Set.jpg');
    link.removeAttribute('aria-disabled');
  } catch {
    if (current()) {
      $('backToPhotos').click();
      $('setError').hidden = false;
    }
  }
}
function pickPhoto(i) {
  if (!frames.length) return selectPhoto(i);
  const next = [...frames], old = frames.indexOf(i);
  if (old === slot) return;
  if (old >= 0) next[old] = frames[slot];
  next[slot] = i;
  editSet(next, slot);
}
$('compose').onclick = () => {
  const rest = photos.map((_, i) => i).filter((i) => i !== selectedPhoto);
  editSet([selectedPhoto, ...rest.slice(1 - goal)], 0);
};
$('backToPhotos').onclick = () => {
  const lead = frames[0];
  clearSet();
  document.querySelector('figure').hidden = false;
  selectPhoto(lead);
};
$('album').onclick = showAlbum;
gallery.addEventListener('keydown', (event) => {
  if (!photos.length || !['ArrowLeft', 'ArrowRight'].includes(event.code)) return;
  event.preventDefault();
  const delta = event.code === 'ArrowLeft' ? -1 : 1;
  if (frames.length) selectFrame((slot + goal + delta) % goal);
  else selectPhoto(clamp(selectedPhoto + delta, 0, photos.length - 1));
});
function expose(lens) {
  const { print, visible } = printPhoto(renderer, lens, finder.rect, (camera, output) => {
    water.render(camera, time, p, velocity, output);
    return water.subjects(camera, output);
  });
  const { width, height } = print;
  const titles = photoTitle(visible, lens.position.y, counts);
  const thumb = document.createElement('canvas');
  const factor = 180 / max(width, height);
  thumb.width = Math.round(width * factor);
  thumb.height = Math.round(height * factor);
  thumb.getContext('2d').drawImage(print, 0, 0, thumb.width, thumb.height);
  const photo = {
    get title() {
      return titles[language];
    },
    thumb: thumb.toDataURL('image/jpeg', 0.86),
    width, height,
    pose: {
      position: p.clone(), lens: lens.position.clone(), heading, angle, targetView, pitch,
      yaw: finder.active ? finder.yaw : heading,
      tilt: finder.active ? finder.pitch : new T.Euler().setFromQuaternion(lens.quaternion, 'YXZ').x,
      zoom: lens.zoom, wide: finder.wide, filter: water.polarizer.value,
    },
    src: null,
  };
  const i = photos.push(photo) - 1;
  print.toBlob(
    (blob) => {
      if (photos[i] !== photo) return;
      photo.src = blob ? URL.createObjectURL(blob) : print.toDataURL('image/jpeg', 0.95);
      if (gallery.open && !frames.length) selectPhoto(selectedPhoto);
    },
    'image/jpeg',
    0.95,
  );
  const button = document.createElement('button'),
    img = new Image();
  img.src = $('latest').src = photo.thumb;
  $('latest').hidden = false;
  img.alt = button.title = photo.title;
  button.append(img);
  button.onclick = () => pickPhoto(i);
  $('roll').append(button);
}
function takePhoto() {
  if (!ready || paused()) return;
  canvas.focus({ preventScroll: true });
  if (finder.active) {
    expose(camera);
  } else {
    const lens = camera.clone();
    craft.gimbal.getWorldPosition(lens.position);
    craft.gimbal.getWorldQuaternion(lens.quaternion);
    if (targetView === 1 && lens.aspect < 0.8) {
      lens.zoom *= lerp(0.66, 1, smoothstep(lens.aspect, 0.48, 0.8));
      lens.updateProjectionMatrix();
    }
    craft.root.visible = false;
    groundShadow.set(0, 99, 0);
    try {
      renderer.shadowMap.needsUpdate = true;
      expose(lens);
    } finally {
      craft.root.visible = true;
      groundShadow.copy(p);
      renderer.shadowMap.needsUpdate = true;
      displayFlight();
    }
  }
  if (!reduced) $('flash').animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: 230 });
  audio.shutter();
  updateAlbum();
  if (photos.length === goal) {
    tipUntil = 0;
    milestoneUntil = time + 3.45;
    $('milestone').hidden = false;
    audio.finale();
  } else {
    const name = photos.at(-1).title;
    tell(text('「' + name + '」を撮影しました', 'Captured “' + name + '”'));
  }
  updateHud();
}

// Interrupt the preset's climb independently of the stabilised lens.
function changeView(dt, reach, boost) {
  let up = held.has('ArrowUp') || held.has('KeyQ'),
    down = held.has('ArrowDown') || held.has('KeyE');
  for (const direction of liftPointers.values()) {
    if (direction > 0) up = true;
    else down = true;
  }
  const lift = up || down ? Number(up) - Number(down) : time < tapUntil ? tapDirection : 0;
  if (up || down || lift) transition.height = requestedHeight = null;
  const gap = bridgeGap(p.x, p.z);
  const beneath = gap && p.y <= gap.below;
  headroom = beneath ? gap.below : ceiling;
  const tr = transition;
  if (tr.duration) {
    tr.elapsed += dt;
    const u = min(1, tr.elapsed / tr.duration);
    angle = lerp(tr.from, targetView, smoothstep(u, 0, 1));
    pitch = lerp(tr.pitch, tr.tilt, smoothstep(u, 0.038, 1));
    if (tr.height !== null) {
      p.y = lerp(tr.start, tr.height, smoothstep(u, 0, 0.965));
      // End the climb at a beam. A preset must not catch up in one step
      // with the altitude it would have reached over open water.
      if (gap && (p.y > headroom || (!beneath && p.y < gap.above))) tr.height = null;
    }
    if (u === 1) tr.duration = 0;
  }
  floor = max(flightFloor(p.x, p.z, reach), gap && !beneath ? gap.above : 0);
  if (requestedHeight !== null) {
    const target = clamp(requestedHeight, floor, headroom),
      delta = target - p.y;
    climb = T.MathUtils.damp(climb, clamp(delta * 6, -8.5, 8.5), 19, dt);
    if (abs(delta) < 0.008 || (delta - climb * dt) * delta <= 0) {
      p.y = target;
      climb = 0;
      requestedHeight = null;
    } else p.y = clamp(p.y + climb * dt, floor, headroom);
    return;
  }
  const limit = lift > 0 ? headroom - p.y : p.y - floor;
  const rate = (boost ? 6.2 : lift > 0 ? 3.8 : 3.3) * min(1, 0.19 + max(0, limit) * 0.97);
  climb = T.MathUtils.damp(climb, lift * rate, lift ? 7.6 : 16, dt);
  if (abs(climb) < 0.001) climb = 0;
  p.y = clamp(p.y + climb * dt, floor, headroom);
  if ((p.y === floor && climb < 0) || (p.y === headroom && climb > 0)) climb = 0;
}
function followRoute(boost) {
  const route = destination, leg = route.path[0];
  course.set(leg.x - p.x, 0, leg.z - p.z);
  const dist = course.length(), lastLeg = route.path.length === 1;
  if (!lastLeg && dist < 0.26) {
    route.from = route.path.shift();
    route.best = Infinity;
    return followRoute(boost);
  }
  if (dist < 0.045 && velocity.length() < 0.21) {
    destination = null;
    pin.classList.add('arrived');
    course.setScalar(0);
    return;
  }
  if (dist < route.best - 0.025) {
    route.best = dist;
    route.lastMove = time;
  } else if (time - route.lastMove > 0.85) {
    // Never keep driving into a trunk if clearance changed during a climb.
    cancelNavigation();
    course.setScalar(0);
    tell(text('障害物の手前でホバリング', 'Hovering clear of an obstacle'));
    return;
  }
  // Aim a little ahead on the intended leg. On a long traverse, aiming
  // straight at the end would carry sideways momentum past nearby trees.
  if (dist > 1.4) {
    const dx = leg.x - route.from.x, dz = leg.z - route.from.z;
    const length = hypot(dx, dz);
    const back = max(0, (course.x * dx + course.z * dz) / length - 1.4) / length;
    course.x -= dx * back;
    course.z -= dz * back;
  }
  course.setLength(min(boost ? 8.4 : 6.1, dist * 2.7 + (lastLeg ? 0 : 0.65)));
}
function fly(dt) {
  const boost = held.has('ShiftLeft') || held.has('ShiftRight');
  if (finder.active) finder.tick(held, dt);
  else {
    let turn = Number(held.has('ArrowLeft')) - Number(held.has('ArrowRight'));
    for (const direction of yawPointers.values()) turn += direction;
    turn = clamp(turn, -1, 1);
    desiredHeading += turn * dt * (boost ? 2.1 : 1.48);
    const delta = desiredHeading - heading;
    const step = (1 - Math.exp(-16 * dt)) * delta;
    heading += abs(delta) < 0.0001 ? delta : clamp(step, -3.9 * dt, 3.9 * dt);
    chaseYaw = reduced ? heading : T.MathUtils.damp(chaseYaw, heading, 11, dt);
    if (abs(chaseYaw - heading) < 0.0001) chaseYaw = heading;
  }
  course.set(
    Number(held.has('KeyD')) - Number(held.has('KeyA')),
    0,
    Number(held.has('KeyS')) - Number(held.has('KeyW')),
  );
  if (course.lengthSq()) {
    cancelNavigation();
    course.setLength(boost ? 8.4 : 4.3);
  } else if (finder.active) course.set(finder.dx * 6.4, 0, finder.dz * 6.4);
  else if (joystick?.drag) course.set(joystick.dx * 8.4, 0, joystick.dz * 8.4);
  else if (destination) followRoute(boost);
  // A clicked waypoint is already in world coordinates.
  if (!destination) course.applyAxisAngle(upAxis, finder.active ? finder.yaw : heading);
  oldVelocity.copy(velocity);
  const response = destination ? (course.lengthSq() < velocity.lengthSq() ? 11 : 5.3) : course.lengthSq() ? 6.8 : 8.7;
  velocity.lerp(course, 1 - Math.exp(-dt * response));
  if (velocity.lengthSq() < 0.00001) velocity.set(0, 0, 0);
  accel.subVectors(velocity, oldVelocity).multiplyScalar(1 / dt);
  const prevX = p.x, prevZ = p.z;
  p.addScaledVector(velocity, dt);
  if (bridgeBlocked(p.x, p.y, p.z)) {
    if (time >= tipUntil && !finder.active) bridgeHint(bridgeGap(p.x, p.z));
    // Slide parallel to the rail.
    if (!bridgeBlocked(p.x, p.y, prevZ)) {
      p.z = prevZ;
      velocity.z = 0;
    } else {
      p.x = prevX;
      velocity.x = 0;
      if (bridgeBlocked(p.x, p.y, p.z)) p.z = prevZ;
    }
  }
  p.z = clamp(p.z, flightLimits.upstream, flightLimits.downstream);
  const reach = channel(p.z);
  const { x: mid, w, shelf } = reach,
    edge = w + shelf - 0.43;
  p.x = clamp(p.x, westLimit(p.z, reach), mid + edge);
  changeView(dt, reach, boost);
  for (const [base, z, r, height, lean] of trunks) {
    const x = base - lean * p.y;
    const dx = p.x - x,
      dz = p.z - z,
      dist = hypot(dx, dz);
    const radius = clearance(p.y, r, height);
    if (destination && radius && dist > radius && dist < radius + 0.45) {
      // Brake only the component closing on the obstacle, not the turn.
      const excess = -(velocity.x * dx + velocity.z * dz) / dist - (dist - radius) * 9;
      if (excess > 0) {
        velocity.x += dx * excess / dist;
        velocity.z += dz * excess / dist;
      }
    }
    if (dist < radius) {
      p.x = x + (dist ? dx / dist : 1) * radius;
      p.z = clamp(z + (dist ? dz / dist : 0) * radius, flightLimits.upstream, flightLimits.downstream);
    }
  }
  // Include a step that lands exactly at the bank. Let a shutter or mission
  // message finish first, without refreshing the hint while pushing against it.
  if (!finder.active && prevZ !== p.z && (p.z === flightLimits.upstream || p.z === flightLimits.downstream))
    turnTipUntil = max(time, tipUntil, milestoneUntil) + 3.1;
}

function updateHud() {
  if (!$('yawChoices').hidden) updateYawDial();
  if (!finder.active) maps.draw(p, heading, destination, language);
  const down = cos(desiredHeading) >= 0;
  const turn = down ? text('下流へ', 'Downstream') : text('上流へ', 'Upstream');
  if ($('turnName').textContent !== turn) {
    $('turnName').textContent = turn;
    $('turn').title = down ? text('下流を向く', 'Face downstream') : text('上流を向く', 'Face upstream');
    $('turn').setAttribute('aria-label', $('turn').title);
  }
  const icon = targetView === 0 ? 'stream' : targetView === 1 ? 'map' : 'valley';
  if (switcher.dataset.lens !== icon) switcher.dataset.lens = icon;
  const newView = finder.active
    ? finder.pitch < -Math.PI / 2 + 0.025
      ? text('水平', 'Level')
      : text('真下', 'Down')
    : targetView === 0
      ? text('俯瞰', 'Overhead')
      : targetView === 1
        ? text('遠景', 'Vista')
        : text('低空', 'Low');
  if ($('viewName').textContent !== newView) {
    $('viewName').textContent = newView;
    const shortcut = matchMedia('(pointer: coarse)').matches ? '' : ' · V';
    switcher.title = text(newView + 'に切り替え', 'Switch view · ' + newView) + shortcut;
    switcher.setAttribute('aria-label', switcher.title);
  }
  liftKeys[0].classList.toggle('engaged', climb > 0.03);
  liftKeys[1].classList.toggle('engaged', climb < -0.03);
  liftKeys[0].classList.toggle('limit', p.y >= headroom);
  liftKeys[1].classList.toggle('limit', p.y <= floor);
  const meters = p.y.toFixed(1);
  if ($('meters').textContent !== meters) $('meters').textContent = meters;
  if (requestedHeight === null && heightSlider.value !== meters) heightSlider.value = meters;
  const level = (y) => (100 * (y - 0.5)) / (ceiling - 0.5) + '%';
  $('rail').style.setProperty('--level', level(p.y));
  $('destination').hidden = requestedHeight === null;
  if (requestedHeight !== null && $('destination').textContent !== requestedHeight.toFixed(1) + ' m') {
    $('destination').textContent = requestedHeight.toFixed(1) + ' m';
    $('destination').style.bottom = level(requestedHeight);
  }
  if (turnTipUntil && (finder.active || p.z !== (down ? flightLimits.upstream : flightLimits.downstream)))
    turnTipUntil = 0;
  if (time >= tipUntil) {
    let hint = '';
    if (time < turnTipUntil && time >= milestoneUntil)
      hint = down
        ? text('上流の河原です　「下流へ」で反転', 'Upper bend · Tap Downstream to turn')
        : text('湖の奥です　「上流へ」で反転', 'Lake’s end · Tap Upstream to turn');
    if ($('tip').textContent !== hint) $('tip').textContent = hint;
  }
  if (time >= milestoneUntil && !$('milestone').hidden) $('milestone').hidden = true;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.085);
  last = now;
  if (paused() || !dt) return;
  time += dt;
  const steps = Math.ceil(dt * 90);
  for (let i = 0; i < steps; i++) fly(dt / steps);
  draw(dt);
}
function displayFlight() {
  // Match the chase framing as the boom retracts. Restore the real
  // gimbal transform before handling a shutter press or a camera switch.
  if (boom < 1) craft.root.scale.setScalar(aircraftSize * boom);
  water.render(camera, time, p, velocity);
  if (boom < 1) craft.root.scale.setScalar(aircraftSize);
}
function draw(dt) {
  const view = smoothstep(angle, 0, 1);
  const heightMix = smoothstep(p.y, 1, ceiling);
  const tilt = max(pitch, 0.173 + 0.186 * smoothstep(p.y, 4.4, ceiling));
  const { woods, bar, lake, meadow } = channel(p.z);
  const openView = 0.133 - 0.109 * woods;
  const level = 1 - smoothstep(tilt, 0.235, 0.96);
  const lensTilt = -min(Math.PI / 2, 0.105 + 1.165 * (tilt - 0.173) - openView * level);
  craft.pose(time, dt, velocity, accel, lensTilt, climb, heading);
  for (const f of fish) f.update(time, dt, p);
  waterbirds(time, p);
  air(time);
  breeze.value = time;
  // Open the portrait lens as it looks straight down the wide river.
  const overhead = smoothstep(tilt, 0.86, 1.445) * smoothstep(abs(p.z), 1, 19);
  const zoom = finder.active ? finder.zoom : lerp(1, clamp(camera.aspect / 0.7, 0.68, 1), overhead);
  if (camera.zoom !== zoom) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  const range = lerp(max(4.18, minRange), max(6.4, minRange + 0.9), view);
  follow.lerp(p, 1 - Math.exp(-dt * 13));
  // A level chase lens reveals the treetops during low flight. Keep the
  // gimbal independent and return to the original angle on the climb.
  let chaseTilt = tilt - (0.082 + openView) * level * (1 - 0.34 * smoothstep(p.y, 2, 9));
  // The chase lens can still be below the beams after the craft emerges.
  // Lower the arc before either end of the sight line reaches the deck.
  for (const site of crossings) {
    if (p.y > site.deck - .26 || abs(p.z - site.z) > range + 5) continue;
    const offset = .138 + .041 * level;
    const rise = clamp((site.deck - .6 - p.y) / range, 0, .99);
    const limit = Math.asin(rise) - offset;
    if (chaseTilt <= limit) continue;
    const dz = site.z - p.z;
    const trail = follow.z - p.z + range * cos(limit + offset) * cos(chaseYaw);
    const dist = dz * (dz - trail) <= 0 ? 0 : min(abs(dz), abs(dz - trail));
    const below = ease(site.deck - .26, site.deck - .88, p.y);
    chaseTilt = lerp(chaseTilt, limit, below * ease(site.width / 2 + 3.4, site.width / 2 + .53, dist));
  }
  camera.rotation.set(-chaseTilt, chaseYaw, 0, 'YXZ');
  const chaseArc = chaseTilt + 0.138 + 0.041 * level;
  const behind = range * cos(chaseArc);
  camera.position.set(
    follow.x + behind * sin(chaseYaw),
    p.y + range * sin(chaseArc),
    follow.z + behind * cos(chaseYaw),
  );
  const clear = finder.active ? 1 : chaseFraction(p, camera.position);
  boom = !dt || finder.active ? clear : min(clear, T.MathUtils.damp(boom, clear, 8, dt));
  if (boom > .9999) boom = 1;
  if (boom < 1) camera.position.lerp(p, 1 - boom);
  craft.root.visible = !finder.active;
  if (finder.active) {
    camera.rotation.set(finder.pitch, finder.yaw, 0, 'YXZ');
    // Lock out rotor bob in the stabilised finder, including on a revisit.
    camera.position.copy(p).add(lensOffset);
  }
  const aerial = max(view, heightMix * 0.83);
  horizon.position.set(camera.position.x * 0.89, 6.45, camera.position.z * 0.89 + max(0, camera.position.z - 14) * 0.094);
  if (finder.active) groundShadow.set(0, 99, 0);
  else groundShadow.copy(p);
  sun.intensity = 4.24 + bar * 0.09 - 0.46 * woods;
  scene.fog.color.set(0x93b6cb).lerp(fogBlue, bar);
  scene.fog.density = max(
    0.0069 + 0.0003 * heightMix,
    (0.0097 + woods * 0.0029 - bar * 0.003) * (1 - 0.5 * aerial),
  );
  const rush = (1 - heightMix) * (1 - .92 * lake - .65 * meadow);
  audio.mix(woods, velocity.length() + abs(climb) * 0.8, rush * (groundAt(p.x, p.z) < 0 ? 1 : 0.2));
  const ahead = finder.active ? 0 : 4 * (1 - view);
  sun.target.position.set(p.x - ahead * sin(chaseYaw), 0, p.z - ahead * cos(chaseYaw));
  // Cover the upstream edge of the wider overhead frame with the shadow map.
  const extent = 12 + (12 + 29 * max(0, 1 - camera.zoom)) * heightMix;
  const lightView = sun.shadow.camera;
  const resizeShadows = lightView.right !== extent;
  if (resizeShadows) {
    lightView.left = lightView.bottom = -extent;
    lightView.right = lightView.top = extent;
    lightView.updateProjectionMatrix();
  }
  const texel = (2 * extent) / shadowSize;
  for (const axis of [horizontal, vertical]) {
    const coord = sun.target.position.dot(axis);
    sun.target.position.addScaledVector(axis, Math.round(coord / texel) * texel - coord);
  }
  sun.position.copy(sun.target.position).add(sunOffset);
  // A telephoto close-up can resolve small stones well beyond the usual
  // cutoff. Either end of the valley can be in front of the aircraft.
  const detailRange = 21 * (finder.active ? camera.zoom : 1);
  for (const obj of scene.children) {
    const { band, detail, blades, blooms, lowestCrown, levels } = obj.userData;
    if (band === undefined) continue;
    const delta = band - p.z;
    const limit = obj.userData.range ?? (detail ? detailRange : 31);
    obj.visible = abs(delta) < limit && (lowestCrown === undefined || camera.position.y > lowestCrown);
    if (levels && obj.visible) obj.geometry = levels[abs(delta) < 40 * max(1, zoom) ? 0 : 1];
    if ((blades || blooms) && obj.visible) {
      const dist = abs(delta) / Math.sqrt(zoom);
      const far = smoothstep(dist, 6, 23), distant = smoothstep(dist, 24, 68);
      if (blades) obj.userData.visibleBlades = Math.round(lerp(blades, 7, far) - 5 * distant);
      if (blooms) obj.count = Math.round(blooms * (1 - .94 * distant));
    }
  }
  // The moving flock casts a shadow even when the aircraft is out of frame.
  // At hover the aircraft moves less than half a shadow texel in 0.1 s.
  // Flying, changing cameras and resetting all refresh the map immediately.
  const moving =
    (craft.root.visible && (climb || velocity.lengthSq() || chaseYaw !== heading)) ||
    ((craft.root.visible || (p.z > 205 && p.z < 266)) && time - shadowTime >= 0.1);
  if (
    !ready ||
    !dt ||
    moving ||
    resizeShadows ||
    shadowWithCraft !== craft.root.visible ||
    !shadowOrigin.equals(sun.target.position)
  ) {
    renderer.shadowMap.needsUpdate = true;
    shadowOrigin.copy(sun.target.position);
    shadowWithCraft = craft.root.visible;
    shadowTime = time;
  }
  displayFlight();
  previewTarget();
  markTarget();
  updateHud();
  if (!ready) {
    craft.reflect(renderer);
    displayFlight();
    ready = true;
    loadProgress(100, text('準備完了', 'Ready to fly'));
    document.querySelector('main').classList.remove('loading');
    const dismiss = () => {
      status.hidden = true;
      status.querySelector('picture').remove();
    };
    if (reduced) dismiss();
    else status.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 460, easing: 'ease-in' }).onfinish = dismiss;
    showSwipeHint();
  }
  if (!swipeHint.hidden && swipeHint.dataset.step === 'fly') {
    projectDrone();
    place(swipeHint, pilot.x, pilot.y);
  }
}
function resize() {
  hideAim();
  renderer.setPixelRatio(min(1.8, devicePixelRatio, Math.sqrt(2200000 / (innerWidth * innerHeight))));
  renderer.setSize(innerWidth, innerHeight, false);
  finder.resize();
  camera.aspect = innerWidth / innerHeight;
  camera.fov = min(camera.aspect < 0.8 ? 62 : 52, (2 * Math.atan(1.15 / camera.aspect) * 180) / Math.PI);
  camera.updateProjectionMatrix();
  // Keep the rotor-tip span under 35% of even the narrowest portrait view.
  minRange = rotorRadius / (0.34 * camera.aspect * Math.tan((camera.fov * Math.PI) / 360));
}
addEventListener('resize', resize);
resize();
reset();
if (await scenery) {
  await loadStage(90, text('カメラを準備中', 'Preparing the camera'));
  requestAnimationFrame(frame);
} else {
  loadFailed(text(
    '風景の読み込みに失敗しました。ページを再読み込みしてください。',
    'Could not load the scenery. Reload the page to try again.',
  ));
}
