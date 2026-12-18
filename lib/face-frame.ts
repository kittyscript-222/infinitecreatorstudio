// OpenCV frontal face classifier. See public/licenses/opencv.txt and scripts/convert-face-model.py.
// Input is a small luminance image. No descriptors or identity data are produced.
import cascade from "./face-cascade.json";
export type Face = { x: number; y: number; size: number; votes: number };
function region(sum: Float64Array, pos: number, w: number, rows: number) {
  return sum[pos] + sum[pos + w + rows] - sum[pos + w] - sum[pos + rows];
}
function accepts(
  sum: Float64Array,
  offset: number,
  stride: number,
  norm: number,
) {
  for (const stage of cascade) {
    let score = 0;
    for (let index = 1; index < stage.length;) {
      const threshold = stage[index++] * norm,
        left = stage[index++],
        right = stage[index++],
        count = stage[index++];
      let value = 0;
      for (let j = 0; j < count; j++) {
        const at = offset + stage[index++] + stage[index++] * stride;
        const width = stage[index++],
          height = stage[index++] * stride;
        value += region(sum, at, width, height) * stage[index++];
      }
      score += value < threshold ? left : right;
    }
    if (score < stage[0]) return false;
  }
  return true;
}

export function faces(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const clusters: Face[] = [];
  if (
    width > 256 ||
    height > 256 ||
    width < 24 ||
    height < 24 ||
    pixels.length !== width * height * 4
  )
    return clusters;
  const sum = new Float64Array((width + 1) * (height + 1)),
    sq = new Float64Array(sum.length);
  for (let scale = 1; 24 * scale <= Math.min(width, height); scale *= 1.14) {
    const w = Math.floor(width / scale),
      h = Math.floor(height / scale),
      stride = w + 1;
    sum.fill(0, 0, stride);
    sq.fill(0, 0, stride);
    for (let y = 0; y < h; y++) {
      let a = 0,
        b = 0,
        pos = (y + 1) * stride;
      sum[pos] = sq[pos] = 0;
      const row = Math.floor((y + 0.5) * scale) * width;
      for (let x = 0; x < w; x++) {
        const p = 4 * (row + Math.floor((x + 0.5) * scale));
        const v = (pixels[p] * 3 + pixels[p + 1] * 6 + pixels[p + 2]) / 10;
        a += v;
        b += v * v;
        pos++;
        sum[pos] = sum[pos - stride] + a;
        sq[pos] = sq[pos - stride] + b;
      }
    }
    const step = scale < 1.4 ? 1 : 2;
    for (let y = 0; y <= h - 24; y += step)
      for (let x = 0; x <= w - 24; x += step) {
        const pos = y * stride + x,
          inner = pos + stride + 1;
        const total = region(sum, inner, 22, 22 * stride);
        const variance =
          484 * region(sq, inner, 22, 22 * stride) - total * total;
        if (
          variance < 484 ** 2 * 64 ||
          !accepts(sum, pos, stride, Math.sqrt(variance))
        )
          continue;
        const cx = (x + 12) * scale,
          cy = (y + 12) * scale,
          size = 24 * scale;
        const near = clusters.find(
          (c) =>
            Math.abs(c.x - cx) < size * 0.25 &&
            Math.abs(c.y - cy) < size * 0.25 &&
            Math.abs(c.size - size) < size * 0.4,
        );
        if (near) {
          near.votes++;
          near.x += (cx - near.x) / near.votes;
          near.y += (cy - near.y) / near.votes;
          near.size += (size - near.size) / near.votes;
        } else if (clusters.length < 128)
          clusters.push({ x: cx, y: cy, size, votes: 1 });
      }
  }
  return clusters
    .filter((c) => c.votes >= (c.size < 34 ? 5 : 3))
    .map((c) => ({
      x: c.x / width,
      y: c.y / height,
      size: c.size / width,
      votes: c.votes,
    }));
}

// Hold a subject through brief occlusions. Prefer continuity over a larger passerby.
export function followFace() {
  let last: Face | undefined,
    seen = -Infinity;
  return (choices: Face[], time: number, anchor: number) => {
    if (time - seen > 0.85) last = undefined;
    let best: Face | undefined,
      score = -Infinity;
    for (const c of choices) {
      const distance = Math.hypot(
        c.x - (last?.x ?? anchor),
        c.y - (last?.y ?? 0.42),
      );
      if (last && distance > Math.max(0.2, last.size * 0.85)) continue;
      const rank =
        Math.min(c.votes, 10) * 0.035 + c.size - distance * (last ? 3 : 1);
      if (rank > score) {
        best = c;
        score = rank;
      }
    }
    if (best) {
      last = best;
      seen = time;
    }
    return last;
  };
}
export function faceMeter() {
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const follow = followFace();
  let prior: Uint8ClampedArray | undefined;
  return (
    image: OffscreenCanvas | HTMLCanvasElement,
    t: number,
    anchor: number,
  ) => {
    const scale = 208 / Math.max(image.width, image.height);
    const w = Math.max(1, Math.round(image.width * scale)),
      h = Math.max(1, Math.round(image.height * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.drawImage(image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const face = follow(faces(pixels, w, h), t, anchor);
    const previous = prior;
    prior = pixels;
    if (!face) return;
    const radius = Math.max(2, Math.round(Math.min(w, h) * face.size * 0.34));
    let motion = 0,
      light = 0,
      count = 0;
    for (
      let y = Math.max(0, Math.floor(face.y * h) - radius);
      y < Math.min(h, Math.floor(face.y * h) + radius);
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(face.x * w) - radius);
        x < Math.min(w, Math.floor(face.x * w) + radius);
        x++
      ) {
        const at = (y * w + x) * 4 + 1;
        light += pixels[at];
        count++;
        if (previous?.length === pixels.length)
          motion += Math.abs(pixels[at] - previous[at]);
      }
    }
    return {
      ...face,
      moving: motion > count * 24,
      light: light / Math.max(1, count),
    };
  };
}
