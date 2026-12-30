const $ = (id) => document.getElementById(id);
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const halfPi = Math.PI / 2;

export function viewfinder(canvas, polarizer) {
  const pad = $('pad'),
    frame = $('frame'),
    pointers = new Map();
  let steering = null;
  const lens = {
    active: false,
    yaw: 0,
    pitch: 0,
    zoom: 1,
    wide: false,
    dx: 0,
    dz: 0,
    set(active, tilt = 0, heading = 0) {
      lens.active = active;
      lens.stop();
      lens.filterBy(0);
      setFilterOpen(false);
      Object.assign(lens, { yaw: heading, pitch: active ? tilt : 0, zoom: 1, wide: false });
      $('flight').setAttribute('aria-pressed', String(!active));
      $('finder').setAttribute('aria-pressed', String(active));
      $('tools').hidden = pad.hidden = !active;
      $('hud').classList.toggle('framing', active);
      canvas.classList.toggle('framing', active);
      lens.describe();
      lens.resize();
      updateZoom();
    },
    describe() {
      const english = document.documentElement.lang === 'en';
      if (matchMedia('(pointer: coarse)').matches) {
        const fly = english
          ? 'Drag in the center to fly, or tap a destination. Swipe sideways from an edge or tap the compass below minus to open the turn controls. Swipe vertically at an edge to change altitude.'
          : '中央でドラッグして移動、行き先をタップして飛行。画面の端で横にスワイプ、またはマイナスの下のボタンをタップして旋回ボタンを開きます。画面の端で上下にスワイプして昇降。';
        const aim = english
          ? 'Drag to look around, pinch to zoom, and use the left stick to move. Tap Flight to return.'
          : 'ドラッグで回転、ピンチでズーム、左下のスティックで移動。「飛行」で戻ります。';
        const controls = english
          ? ' Hold plus or minus on the right to climb or descend. Tap the shutter to take a photo.'
          : '右の高度計のプラスかマイナスを長押しして昇降。シャッターをタップして撮影。';
        canvas.setAttribute('aria-label', (lens.active ? aim : fly) + controls);
        return;
      }
      const flight = english
        ? 'Fly with WASD or drag with the left mouse button. Click water or ground to fly there. Turn with the left and right arrows or drag with the right mouse button. Up arrow or Q to rise, down arrow or E to descend. Shift to boost, R to face upstream, V to change view, C for free camera, Space to take a photo.'
        : flightLabel;
      const aim = english
        ? 'Drag to look around, or use the left and right arrows to pan and I and K to tilt. WASD to fly, up arrow or Q to rise, down arrow or E to descend. Scroll to zoom, P for the polarizer, Space to shoot, C to return to flight.'
        : 'ドラッグで構図を調整。左右キーで横向き、IとKで上下の角度を調整。WASDで移動、↑またはQで上昇、↓またはEで下降。ホイールでズーム、Pで偏光、スペースで撮影、Cで飛行に戻る。';
      canvas.setAttribute('aria-label', lens.active ? aim : flight);
    },
    stop() {
      pointers.clear();
      steering = null;
      lens.dx = lens.dz = 0;
      pad.firstElementChild.style.transform = '';
    },
    resize() {
      frame.hidden = !lens.wide;
      $('wide').setAttribute('aria-pressed', String(lens.wide));
      const width = lens.wide ? Math.min(canvas.width, Math.round((canvas.height * 21) / 9)) : canvas.width;
      const height = lens.wide ? Math.min(canvas.height, Math.round((width * 9) / 21)) : canvas.height;
      const left = Math.floor((canvas.width - width) / 2),
        top = Math.floor((canvas.height - height) / 2);
      lens.rect = { width, height, wide: lens.wide };
      Object.assign(frame.style, {
        left: (100 * left) / canvas.width + '%',
        top: (100 * top) / canvas.height + '%',
        width: (100 * width) / canvas.width + '%',
        height: (100 * height) / canvas.height + '%',
      });
    },
    orient() {
      lens.pitch = lens.pitch < -halfPi + 0.025 ? 0 : -halfPi;
    },
    tick(held, dt) {
      const key = (a, b) => Number(held.has(a)) - Number(held.has(b));
      const rate = (dt * (held.has('ShiftLeft') || held.has('ShiftRight') ? 1.9 : 0.81)) / lens.zoom;
      lens.yaw += key('ArrowLeft', 'ArrowRight') * rate;
      lens.pitch = clamp(lens.pitch + key('KeyI', 'KeyK') * rate, -halfPi, halfPi);
    },
    zoomBy(factor) {
      lens.zoom = clamp(lens.zoom * factor, 1, 4);
      updateZoom();
    },
    filterBy(value) {
      polarizer.value = value;
      $('polarizer').value = Math.round(value * 100);
      $('percent').value = $('polarizer').value + '%';
      $('pl').classList.toggle('filtered', value > 0);
      $('pl').style.setProperty('--turn', value * 90 + 'deg');
    },
    restore(shot) {
      lens.set(true, shot.tilt, shot.yaw);
      lens.zoom = shot.zoom;
      lens.wide = shot.wide;
      lens.filterBy(shot.filter);
      lens.resize();
      updateZoom();
    },
    centre() {
      lens.yaw = lens.pitch = 0;
    },
  };
  const flightLabel = canvas.getAttribute('aria-label');
  function setFilterOpen(open) {
    $('filter').hidden = !open;
    $('pl').setAttribute('aria-expanded', String(open));
  }
  $('pl').onclick = () => {
    setFilterOpen($('filter').hidden);
    canvas.focus({ preventScroll: true });
  };
  $('closeFilter').onclick = $('pl').onclick;
  $('polarizer').oninput = () => lens.filterBy(Number($('polarizer').value) / 100);
  $('polarizer').onpointerup = () => canvas.focus({ preventScroll: true });
  function updateZoom() {
    $('zoom').textContent = lens.zoom.toFixed(1) + '×';
    $('in').disabled = lens.zoom >= 4;
    $('out').disabled = lens.zoom <= 1;
  }
  for (const [id, action] of Object.entries({
    level: lens.centre,
    zoom: () => lens.zoomBy(1 / lens.zoom),
    in: () => lens.zoomBy(1.25),
    out: () => lens.zoomBy(0.8),
    wide: () => {
      lens.wide = !lens.wide;
      lens.resize();
    },
  }))
    $(id).onclick = () => {
      action();
      canvas.focus({ preventScroll: true });
    };
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!lens.active) return;
      e.preventDefault();
      const scale = e.deltaMode === 0 ? 0.0019 : 0.065;
      lens.zoomBy(Math.exp(clamp(-e.deltaY * scale, -0.32, 0.32)));
    },
    { passive: false },
  );
  canvas.addEventListener('pointerdown', (e) => {
    if (!lens.active || e.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const x = e.clientX,
      y = e.clientY;
    if (pointers.size === 2) {
      const other = Array.from(pointers.values()).find((p) => p !== last);
      const length = (u, v) => Math.max(12, Math.hypot(u - other.x, v - other.y));
      lens.zoomBy(length(x, y) / length(last.x, last.y));
    } else {
      const sensitivity = 1.79 / Math.min(canvas.clientWidth, canvas.clientHeight) / lens.zoom;
      lens.yaw -= (x - last.x) * sensitivity;
      lens.pitch = clamp(lens.pitch - (y - last.y) * sensitivity, -halfPi, halfPi);
    }
    Object.assign(last, { x, y });
  });
  function move(e) {
    if (steering !== e.pointerId) return;
    const box = pad.getBoundingClientRect();
    const dx = e.clientX - box.x - box.width / 2,
      dz = e.clientY - box.y - box.height / 2;
    const r = box.width * 0.36,
      d = Math.max(r, Math.hypot(dx, dz));
    lens.dx = dx / d;
    lens.dz = dz / d;
    pad.firstElementChild.style.transform = 'translate(' + lens.dx * r + 'px,' + lens.dz * r + 'px)';
  }
  pad.addEventListener('pointerdown', (e) => {
    if (steering !== null || e.button !== 0) return;
    pad.setPointerCapture(e.pointerId);
    steering = e.pointerId;
    move(e);
  });
  pad.addEventListener('pointermove', move);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, (e) => pointers.delete(e.pointerId));
    pad.addEventListener(name, (e) => {
      if (steering !== e.pointerId) return;
      steering = null;
      lens.dx = lens.dz = 0;
      pad.firstElementChild.style.transform = '';
    });
  }
  return lens;
}
