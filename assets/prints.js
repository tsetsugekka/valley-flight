import * as T from './vendor/three.module.min.js';

// Render the chosen field of view directly. Even a very thin 21:9 frame
// on a portrait phone gets a full negative, with no larger hidden margins.
export function printPhoto(renderer, source, rect, render) {
  const handheld = matchMedia('(pointer: coarse)').matches || innerWidth < 720;
  const aspect = rect.wide ? 21 / 9 : source.aspect;
  const longest = Math.min(
    renderer.capabilities.maxTextureSize,
    Math.max(handheld ? 1920 : 2560, rect.width, rect.height),
    Math.sqrt((handheld ? 2800000 : 4608000) * Math.max(aspect, 1 / aspect)),
  );
  const width = Math.round(longest * Math.min(aspect, 1));
  const height = Math.round(longest / Math.max(aspect, 1));
  const lens = source.clone();
  lens.aspect = aspect;
  lens.zoom *= Math.max(1, aspect / source.aspect);
  lens.updateProjectionMatrix();
  const output = new T.WebGLRenderTarget(width, height, { colorSpace: T.SRGBColorSpace });
  const pixels = new Uint8Array(width * height * 4);
  try {
    const visible = render(lens, output);
    renderer.readRenderTargetPixels(output, 0, 0, width, height, pixels);
    const print = document.createElement('canvas');
    print.width = width;
    print.height = height;
    const ctx = print.getContext('2d', { alpha: false });
    const image = ctx.createImageData(width, height);
    const stride = 4 * width;
    // The offscreen buffer is bottom-up. Its alpha channel was used by
    // the subject pass only and must never darken the saved photograph.
    for (let j = 0; j < height; j++) {
      image.data.set(pixels.subarray(j * stride, (j + 1) * stride), (height - 1 - j) * stride);
    }
    for (let i = 3; i < pixels.length; i += 4) image.data[i] = 255;
    ctx.putImageData(image, 0, 0);
    return { print, visible };
  } finally {
    renderer.setRenderTarget(null);
    output.dispose();
  }
}

// Keep the complete frame of every photograph. A portrait lead uses the
// same layout turned on its side. Mixed sets may need one strip of four.
export function arrange(photos) {
  const portrait = photos[0].height > photos[0].width;
  const ratios = photos.map(({ width, height }) => portrait ? height / width : width / height);
  const gap = 0.006, edge = 0.012;
  const span = (row) => (1 - gap * (row.length - 1)) / row.reduce((sum, i) => sum + ratios[i], 0);
  const pairs = [[1, 2], [3, 4]];
  const rows = span(pairs[0]) + span(pairs[1]) > 1.15 ? [[0], [1, 2, 3, 4]] : [[0], ...pairs];
  const boxes = [];
  let y = edge;
  for (const row of rows) {
    const height = span(row);
    let x = edge;
    for (const i of row) {
      const width = ratios[i] * height;
      boxes.push(portrait ? [y, x, height, width] : [x, y, width, height]);
      x += width + gap;
    }
    y += height + gap;
  }
  const w = 1 + 2 * edge, h = y + edge - gap;
  const factor = 2880 / Math.max(w, h);
  return {
    width: Math.round(factor * (portrait ? h : w)),
    height: Math.round(factor * (portrait ? w : h)),
    boxes: boxes.map((box) => box.map((v) => Math.round(v * factor))),
  };
}

export async function makeSet(photos, layout, current) {
  const page = document.createElement('canvas');
  page.width = layout.width;
  page.height = layout.height;
  const ctx = page.getContext('2d', { alpha: false });
  ctx.fillStyle = '#f3f1e9';
  ctx.fillRect(0, 0, page.width, page.height);
  ctx.imageSmoothingQuality = 'high';
  for (const [i, photo] of photos.entries()) {
    const image = new Image();
    image.src = photo.src;
    await image.decode();
    if (!current()) return;
    ctx.drawImage(image, ...layout.boxes[i]);
  }
  return new Promise((resolve) => page.toBlob(resolve, 'image/jpeg', 0.95));
}
