import { beachPath, channel, deck, flightLimits, grid, groundAt, trailZ, walks } from './terrain.js?v=7';
import { braid, crossing, crossings, suspension } from './reaches.js?v=1';

const colours = ['', '#2e95b0d2', '#48bdc2d4', '#99ebded0', '#ece4b9b3', '#9ab68587', '#54846769', '#a8d2a652'];
function band(h) {
  if (h < 0) return h < -.48 ? 1 : h < -.14 ? 2 : 3;
  if (h < .27) return h < .13 ? 4 : 5;
  return h < .6 ? 6 : h % .86 < .14 ? 7 : 0;
}

// Paint straight into the map's pixel grid. A tall, downscaled source canvas
// could disappear on phones while the later bridge and name layers survived.
function survey(ctx, cx, cz, sx, sz, fade = 0) {
  const { width, height } = ctx.canvas;
  const halfWidth = grid.width * Math.abs(sx) / 2;
  const left = Math.max(0, Math.round(cx - halfWidth));
  const right = Math.min(width, Math.round(cx + halfWidth));
  ctx.save();
  for (let row = 0; row < height; row++) {
    const z = (row + .5 - cz) / sz;
    if (z < grid.minZ || z > grid.minZ + grid.length) continue;
    if (fade) ctx.globalAlpha = Math.min(1, (row + .5) / fade, (height - row - .5) / fade);
    let start = left, shade = 0;
    for (let col = left; col <= right; col++) {
      const next = col === right ? 0 : band(groundAt((col + .5 - cx) / sx, z));
      if (next === shade) continue;
      if (shade) {
        ctx.fillStyle = colours[shade];
        ctx.fillRect(start, row, col - start, 1);
      }
      start = col;
      shade = next;
    }
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(sx, 0, 0, sz, cx, cz);
  ctx.lineJoin = 'round';
  ctx.fillStyle = ctx.strokeStyle = '#fff1c9';
  ctx.lineWidth = .68;
  for (const path of walks) {
    ctx.beginPath();
    for (const [x, z] of path) ctx.lineTo(x, z);
    ctx.stroke();
  }
  ctx.fillRect(deck.x - deck.halfX, deck.z - deck.halfZ, deck.halfX * 2, deck.halfZ * 2);
  ctx.strokeStyle = '#f1d4aacc';
  ctx.beginPath();
  for (let t = 0; t <= 7; t += .25) {
    const { x, z } = beachPath(t);
    ctx.lineTo(x, z);
  }
  ctx.stroke();
  for (const site of crossings) {
    const { x, z, width, span } = site;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let u = 0; u <= 6.5; u += .25) ctx.lineTo(x + side * (span / 2 + u), trailZ(site, side, u));
      ctx.stroke();
    }
    ctx.fillStyle = '#574335';
    ctx.fillRect(x - span / 2, z - width / 2, span, width);
    ctx.fillStyle = '#ffdfac';
    ctx.fillRect(x - span / 2, z - width / 2 + .34, span, width - .68);
    for (let u = x - span / 2; u < x + span / 2; u += 1.65)
      ctx.fillRect(u, z - width / 2 - .23, .3, width + .46);
  }
  ctx.setLineDash([1.1, 1.1]);
  ctx.strokeStyle = '#fff9';
  ctx.lineWidth = .36;
  for (const z of [flightLimits.upstream, flightLimits.downstream]) {
    ctx.beginPath();
    ctx.moveTo(-grid.width / 2, z);
    ctx.lineTo(grid.width / 2, z);
    ctx.stroke();
  }
  ctx.restore();
}

// One bearing at a time, independent of the photo task. All distances are
// horizontal metres, so hovering higher never pushes a landmark farther away.
// Use the shorter names on the fixed chart. Its most important bearings come
// first, so both bridges survive when there is little vertical room.
const sights = [
  [0, 0, '霧の水辺', 'Misty Cove'],
  [suspension.x, suspension.z, '吊り橋', 'Suspension Bridge', 'Susp. Br.'],
  [crossing.x, crossing.z, '中洲の双橋', 'Twin Bridges', 'Twin Br.'],
  [-2, 245, '湖', 'Still Lake', 'Lake'],
  [0, -56, '銀の河原', 'Silver Bend'],
  [1, 180, '夏の湿原', 'Summer Marsh', 'Marsh'],
  [0, -25, '森の早瀬', 'Rapids'],
  [braid(85, channel(85)).x, 85, '白い砂州', 'Sandbar'],
  [0, 115, '岩間の早瀬', 'Rocky Rapids', 'Boulders'],
  [deck.x, deck.z, '展望デッキ', 'Lookout'],
];

function aircraft(ctx, heading, scale) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.rotate(-heading);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9, 10);
  ctx.lineTo(0, 6);
  ctx.lineTo(-9, 10);
  ctx.closePath();
  ctx.strokeStyle = '#103333';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#fffef7';
  ctx.fill();
  ctx.restore();
}

function localMap(canvas, caption) {
  const ctx = canvas.getContext('2d');
  const unit = canvas.width / 160;
  ctx.lineJoin = 'round';
  const scale = 3.4;
  // Keep a short stretch on either side of the aircraft. Pan it 1:1 and
  // resample only when the visible circle reaches the end of this stretch.
  const tile = document.createElement('canvas'), pixels = scale * unit;
  tile.width = Math.ceil(grid.width * pixels);
  tile.height = canvas.height * 2;
  let center = Infinity;
  return ({ x, z }, heading, route, language) => {
    const row = z * pixels;
    if (Math.abs(row - center) > (tile.height - canvas.height) / 2) {
      center = Math.round(row);
      const g = tile.getContext('2d');
      g.clearRect(0, 0, tile.width, tile.height);
      survey(g, tile.width / 2, tile.height / 2 - center, pixels, pixels);
    }
    // Downstream (+Z) is up. Turn the terrain and all bearings together.
    ctx.setTransform(-1, 0, 0, -1, canvas.width, canvas.height);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(tile, (canvas.width - tile.width) / 2 - x * pixels, (canvas.height - tile.height) / 2 + center - row);
    ctx.setTransform(-unit, 0, 0, -unit, canvas.width / 2, canvas.height / 2);

    ctx.save();
    ctx.rotate(-heading);
    ctx.fillStyle = '#edfffa30';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 52, -2.15, -.99);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#ffffffac';
    for (let i = 0; i < 24; i++) {
      ctx.lineWidth = i % 6 ? 1 : 2;
      ctx.beginPath();
      ctx.moveTo(0, -78);
      ctx.lineTo(0, i % 6 ? -75 : -71);
      ctx.stroke();
      ctx.rotate(Math.PI / 12);
    }
    ctx.restore();

    let label = '', dx, dz, distance = Infinity;
    if (route) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (const pt of route.path) ctx.lineTo((pt.x - x) * scale, (pt.z - z) * scale);
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#fffef7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      dx = route.hit.x - x;
      dz = route.hit.z - z;
      distance = Math.hypot(dx, dz);
    } else {
      const a = -Math.sin(heading), b = -Math.cos(heading);
      for (const [u, v, ja, en] of sights) {
        const d = Math.hypot(u - x, v - z);
        if (d >= distance || d < 5.5 || (u - x) * a + (v - z) * b < d * .48) continue;
        distance = d;
        dx = u - x;
        dz = v - z;
        label = (language === 'en' ? en : ja) + '  ' + Math.round(d) + '\u00a0m';
      }
    }
    if (caption.textContent !== label) caption.textContent = label;
    if (distance < Infinity) {
      ctx.save();
      ctx.beginPath();
      if (distance * scale <= 68) {
        ctx.arc(dx * scale, dz * scale, 5, 0, Math.PI * 2);
      } else {
        // Beyond the chart, give a bearing rather than a false position.
        ctx.rotate(Math.atan2(dx, -dz));
        ctx.moveTo(0, -77);
        ctx.lineTo(6, -67);
        ctx.lineTo(-6, -67);
        ctx.closePath();
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#143336';
      ctx.fillStyle = route ? '#affff6' : '#ffde9d';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    aircraft(ctx, heading, 1);
  };
}

// Keep the lake at the top and the text upright at every heading.
// Expand the transverse axis on small screens so the side channel is legible.
function overviewMap(canvas, caption, launch) {
  const { upstream, downstream } = flightLimits;
  const places = [[launch.x, launch.z, '起点', 'Launch'], ...sights];
  const base = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let xAt, zAt;
  function chart(language) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    base.width = canvas.width = w * 2;
    base.height = canvas.height = h * 2;
    const g = base.getContext('2d');
    ctx.scale(2, 2);
    ctx.lineJoin = 'round';
    const sx = -.4 * w / grid.width, sy = (24 - h) / (downstream - upstream);
    xAt = x => .232 * w + sx * x;
    zAt = z => 12 + sy * (z - downstream);
    survey(g, 2 * xAt(0), 2 * zAt(0), 2 * sx, 2 * sy, 24);
    g.scale(2, 2);
    for (const { x, z, span } of crossings) {
      g.fillStyle = '#ffdea2';
      g.fillRect(xAt(x - span / 2), zAt(z) - 1.2, span * sx, 2.4);
    }
    const size = w < 135 ? 10 : 11.5;
    g.font = '600 ' + size + 'px system-ui, sans-serif';
    g.textBaseline = 'middle';
    g.shadowColor = '#021a1c';
    g.shadowBlur = 4;
    const labels = [];
    for (const [, z, ja, en, short] of places) {
      const y = zAt(z);
      const bridge = z === suspension.z || z === crossing.z;
      if (!bridge && labels.some(other => Math.abs(y - other) < size + 6)) continue;
      labels.push(y);
      const english = short && g.measureText(en).width > .48 * w ? short : en;
      const label = language === 'en' ? english : ja;
      g.fillStyle = bridge ? '#ffe3ae' : z === launch.z ? '#bffff5' : '#f2faf8';
      g.beginPath();
      g.arc(.452 * w, y, 1.6, 0, 2 * Math.PI);
      g.fill();
      g.fillText(label, .49 * w, y + .5, .48 * w);
    }
  }
  return ({ x, z }, heading, route, language, refresh) => {
    if (refresh) chart(language);
    ctx.clearRect(0, 0, base.width / 2, base.height / 2);
    ctx.drawImage(base, 0, 0, base.width / 2, base.height / 2);
    if (route) {
      ctx.beginPath();
      ctx.moveTo(xAt(x), zAt(z));
      for (const pt of route.path) ctx.lineTo(xAt(pt.x), zAt(pt.z));
      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(xAt(route.hit.x), zAt(route.hit.z), 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#bffff5';
      ctx.fill();
      ctx.strokeStyle = '#103333';
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(xAt(x), zAt(z));
    ctx.beginPath();
    const radius = Math.min(10.5, .036 * base.width);
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.fillStyle = '#063431b8';
    ctx.fill();
    ctx.strokeStyle = '#bdfff4d9';
    ctx.lineWidth = 1;
    ctx.stroke();
    aircraft(ctx, heading - Math.PI, radius / 15);
    ctx.restore();
    const offset = z - launch.z;
    const d = Math.round(Math.abs(offset));
    const en = language === 'en';
    let label = en ? '↑ Downstream' : '↑ 下流　上流 ↓';
    if (d) label = en
      ? d + ' m ' + (offset > 0 ? 'downstream' : 'upstream')
      : '起点から' + (offset > 0 ? '下流 ' : '上流 ') + d + ' m';
    if (caption.textContent !== label) caption.textContent = label;
  };
}

export function minimap(flight, launch) {
  const get = id => document.getElementById(id);
  const panel = get('mapPanel'), toggle = get('mapToggle'), caption = get('mapCaption');
  const overview = get('overview'), nearby = get('minimap');
  const drawFull = overviewMap(overview, caption, launch), drawLocal = localMap(nearby, caption);
  let lastX, lastZ, lastAngle, lastRoute, lastLanguage, refresh = true;
  new ResizeObserver(() => { refresh = true; }).observe(overview);
  function labelToggle() {
    const en = document.documentElement.lang === 'en';
    toggle.title = panel.hidden ? (en ? 'Show map' : '地図を表示') : (en ? 'Hide map' : '地図を閉じる');
    toggle.setAttribute('aria-label', toggle.title);
  }
  function show(local, hide = false) {
    panel.hidden = hide;
    overview.hidden = local;
    nearby.hidden = !local;
    get('maps').classList.toggle('local', local);
    get('mapFull').setAttribute('aria-pressed', !local);
    get('mapLocal').setAttribute('aria-pressed', local);
    toggle.setAttribute('aria-expanded', !hide);
    labelToggle();
    refresh = true;
    flight.focus({ preventScroll: true });
  }
  get('mapFull').onclick = () => show(false);
  get('mapLocal').onclick = () => show(true);
  get('mapSurface').onclick = () => show(!overview.hidden);
  toggle.onclick = () => show(overview.hidden, !panel.hidden);
  return {
    cycle() {
      if (panel.hidden) show(false);
      else show(true, overview.hidden);
    },
    draw(p, heading, route, language) {
      if (language !== lastLanguage) {
        lastLanguage = language;
        labelToggle();
        refresh = true;
      }
      if (panel.hidden) return;
      if (!refresh && p.x === lastX && p.z === lastZ && heading === lastAngle && route === lastRoute) return;
      lastX = p.x;
      lastZ = p.z;
      lastAngle = heading;
      lastRoute = route;
      const draw = overview.hidden ? drawLocal : drawFull;
      draw(p, heading, route, language, refresh);
      refresh = false;
    },
  };
}
