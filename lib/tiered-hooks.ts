import { openings,isOpening,openingPhoto } from "./openings";
import { isDepth } from "./depth-hooks";
import type { Pen } from "./reel-art";
import { hookTypeface, prepareStarlet, type StarletFrame } from "./starlet";
import { selection, canvasTypeface, prepareTypeface } from "./typefaces";

const quartets = {
  Daylight:
    "A centered serif headline above four portraits rising in alternating order.",
  Cutaway:
    "Condensed capitals and an italic close over two pairs of side photos.",
  Reverie:
    "A fine italic opening and sculpted serif headline above staggered prints.",
} as const;
type Quartet = keyof typeof quartets;
export function isQuartet(name: string): name is Quartet {
  return Object.hasOwn(quartets, name);
}
export const photoStyles = {
  "Flash Five":
    "Five photos pop in one at a time around the speaker. Drop all five into the first frame or fill each spot.",
  ...openings,
  "Double Take": "Two portraits slide in on either side of the speaker.",
  "Twin Frame":
    "Bold type steps across the top as two portraits slide in at the lower corners.",
  Afterglow:
    "A centered serif title opens above two staggered photographs that rise into view.",
  ...quartets,
  "Still Life": "A wide photograph opens beneath a serif headline.",
  "Contact Sheet": "Three photographs appear in sequence below the title.",
} as const;
type PhotoStyle = keyof typeof photoStyles | "Paper portrait";
type Box = readonly [number, number, number, number];
// Shared portrait coordinates for the actual render and the gallery hit targets.
export const placements: Record<PhotoStyle, readonly Box[]> = {"02 · Sunday Edit":[[54,1152,291.6,403.2],[734.4,1152,291.6,403.2]],"04 · Contact Sheet":[[64.8,1305.6,302.4,364.8],[388.8,1305.6,302.4,364.8],[712.8,1305.6,302.4,364.8]],"06 · Soft Focus":[[54,979.2,248.4,326.4],[54,1324.8,248.4,326.4],[777.6,979.2,248.4,326.4],[777.6,1324.8,248.4,326.4]],"08 · Second Light":[[54,1344,291.6,288],[367.2,1228.8,345.6,403.2],[734.4,1344,291.6,288]],"10 · In Print":[[54,998.4,259.2,364.8],[702,1228.8,324,403.2]],"11 · Blue Hour":[[54,1324.8,226.8,307.2],[302.4,1324.8,226.8,307.2],[550.8,1324.8,226.8,307.2],[799.2,1324.8,226.8,307.2]],"15 · Last Light":[[54,1248,291.6,364.8],[734.4,1248,291.6,364.8],[367.2,1248,345.6,364.8]],
  "Paper portrait": [
    [52, 1030, 258, 288],
    [770, 1030, 258, 288],
    [52, 1338, 258, 288],
    [770, 1338, 258, 288],
  ],
  "Flash Five": [
    [46, 774, 268, 347],
    [763, 728, 268, 347],
    [51, 1158, 268, 347],
    [755, 1245, 268, 347],
    [405, 1340, 268, 347],
  ],
  "Twin Frame": [
    [50, 1210, 277, 362],
    [753, 1210, 277, 362],
  ],
  Afterglow: [
    [58, 1090, 279, 361],
    [742, 1260, 279, 361],
  ],
  Daylight: [
    [54, 987, 251, 312],
    [775, 987, 251, 312],
    [54, 1321, 251, 312],
    [775, 1321, 251, 312],
  ],
  Cutaway: [
    [52, 1020, 262, 257],
    [766, 1070, 262, 257],
    [52, 1295, 262, 333],
    [766, 1345, 262, 333],
  ],
  Reverie: [
    [57, 963, 242, 305],
    [787, 1045, 242, 305],
    [84, 1291, 242, 305],
    [760, 1373, 242, 305],
  ],
  "Still Life": [[215, 1390, 650, 352]],
  "Double Take": [
    [52, 537, 264, 365],
    [764, 537, 264, 365],
  ],
  "Contact Sheet": [
    [89, 1400, 290, 320],
    [395, 1400, 290, 320],
    [701, 1400, 290, 320],
  ],
};
export function isPhotoStyle(name: string): name is PhotoStyle {
  return Object.hasOwn(placements, name);
}
export async function decodePhotos(name: string, files?: (File | null)[]) {
  const images: ImageBitmap[] = [];
  if (!isPhotoStyle(name)) return images;
  try {
    for (let i = 0; i < placements[name].length; i++) {
      const file = files?.[i];
      if (file) images[i] = await createImageBitmap(file);
    }
    return images;
  } catch (error) {
    images.forEach((image) => image.close());
    throw error;
  }
}
export function photoType(name: PhotoStyle) {
  if (isQuartet(name)) return name;
  return name === "Double Take" || name === "Twin Frame"
    ? "Front Page"
    : "Silk & Ink";
}
export function drawPhotos(
  c: Pen,
  w: number,
  h: number,
  name: PhotoStyle,
  frames: readonly (HTMLCanvasElement | OffscreenCanvas | ImageBitmap)[],
  t: number,
  span = 3,
  offsets?: readonly { x: number; y: number }[],
) {
  if (span <= 0 || t >= span) return;
  const u = Math.min(w / 1080, h / 1920);
  c.save();
  c.translate((w - 1080 * u) / 2, (h - 1920 * u) / 2);
  c.scale(u, u);
  placements[name].forEach(([x, y, width, height], i) => {
    const img = frames[i];
    if (!img?.width) return;
    x += ((offsets?.[i]?.x ?? 0) * w) / u;
    y += ((offsets?.[i]?.y ?? 0) * h) / u;
    if(isOpening(name))return openingPhoto(c,name,i,t,span,x,y,width,height,img);
    const flash = name === "Flash Five";
    const delay =
      name === "Paper portrait"
        ? 0.48 + i * 0.16
        : isQuartet(name)
          ? 0.37 + i * (name === "Cutaway" ? 0.12 : 0.18)
          : name === "Twin Frame"
            ? 0.44 + i * 0.1
            : name === "Afterglow"
              ? 0.46 + i * 0.26
              : flash
                ? 0.32 + i * 0.27
                : 0.21 + i * 0.14;
    const elapsed = t / Math.min(1, span / 2.2) - delay;
    if (elapsed <= 0) return;
    const p = 1 - Math.pow(1 - Math.min(1, elapsed / (flash ? 0.22 : 0.52)), 4);
    c.save();
    c.globalAlpha *= Math.min(1, (span - t) / 0.22, p * 2);
    if (flash) {
      const zoom =
        1 -
        0.21 * (1 - p) +
        0.038 * Math.sin(Math.PI * Math.min(1, elapsed / 0.26));
      c.translate(x + width / 2, y + height / 2);
      c.scale(zoom, zoom);
      c.translate(-x - width / 2, -y - height / 2);
      c.drawImage(
        img,
        Math.max(0, (img.width - (img.height * width) / height) / 2),
        Math.max(0, (img.height - (img.width * height) / width) / 2),
        Math.min(img.width, (img.height * width) / height),
        Math.min(img.height, (img.width * height) / width),
        x,
        y,
        width,
        height,
      );
      c.restore();
      return;
    }
    if (name === "Cutaway") x += (i % 2 ? 1 : -1) * 94 * (1 - p);
    if (name === "Reverie") y += 53 * (1 - p);
    if (
      name === "Afterglow" ||
      name === "Daylight" ||
      name === "Paper portrait"
    )
      y += 130 * (1 - p);
    if (name === "Double Take" || name === "Twin Frame")
      x += (i ? 1 : -1) * 110 * (1 - p);
    if (name === "Contact Sheet") y += 76 * (1 - p);
    c.beginPath();
    c.rect(x, y, width, name === "Still Life" ? height * p : height);
    c.clip();
    c.fillStyle = "#fffcf5";
    c.fillRect(x, y, width, height);
    const scale =
      Math.max((width - 10) / img.width, (height - 10) / img.height) *
      (1 + 0.06 * (1 - p));
    const sw = (width - 10) / scale,
      sh = (height - 10) / scale;
    c.drawImage(
      img,
      (img.width - sw) / 2,
      (img.height - sh) / 2,
      sw,
      sh,
      x + 5,
      y + 5,
      width - 10,
      height - 10,
    );
    c.restore();
  });
  c.restore();
}
// Retain the original saved animation keys, including references in editing presets.
const editions = {
  "Step cut": "Solstice",
  "Photo fan": "Byline",
  "Split cover": "Dialogue",
  "Marker swipe": "Edition",
  "Iris cover": "Muse",
  "Margin notes": "Aside",
  "Focus pull": "Stillpoint",
  "Film strip": "Sequence",
  Staircase: "Offset",
  "Pen loop": "Cadence",
  "Soft focus": "Poise",
  "New classic": "Monograph",

  "Cover story": "Folio",
  "Spine flip": "High Rise",
  "Corner duet": "Crossfade",
  "Halo type": "Sonnet",
  "Bias cut": "Offbeat",
  "Grid shift": "Verso",
} as const;
type Edition = keyof typeof editions;
function isEdition(name: string): name is Edition {
  return Object.hasOwn(editions, name);
}
export function motionName(name: string) {
  if (name === "Paper portrait") return "Type Lift Photos";
  return isEdition(name) ? editions[name] : name;
}

export const tiered = {
  "Silk & Ink":
    "A fine byline opens into a high-contrast serif title and a sweeping italic close.",
  "Front Page":
    "Tight sans lettering and an oversized italic phrase cut in on alternating edges.",
  "Cover story":
    "A small opening rises into a serif headline on the left, with an italic reply lower right.",
  "Spine flip":
    "Tall condensed capitals climb in three steps above a quiet closing line.",
  "Corner duet":
    "Two offset pairs enter from opposite sides, with a bold lead and a softer finish.",
  "Halo type":
    "A single italic opening floats above a three-line serif composition.",
  "Bias cut":
    "Heavy sans headlines cut in on alternating beats with a smaller italic aside.",
  "Grid shift":
    "A wide headline gives way to a descending staircase of smaller phrases.",
} as const;
type Layout = keyof typeof tiered | Edition | Quartet;
export function isTiered(name: string): name is Layout {
  return Object.hasOwn(tiered, name) || isEdition(name);
}
export function hasPortraitLayout(name?: string) {
  return (
    name === "Starlet" ||
    (!!name && (isDepth(name) || isTiered(name) || isPhotoStyle(name)))
  );
}
const defaults = {
  "Step cut": ["Prata 400", "Newsreader 500 italic", "Barlow 700"],
  Daylight: ["Playfair Display 700", "EB Garamond 500 italic", "Work Sans 400"],
  Cutaway: ["Oswald 600", "Instrument Serif 400 italic", "Figtree 600"],
  Reverie: ["Cormorant Garamond 700", "Barlow 700", "Bodoni Moda 400 italic"],
  "Photo fan": ["ReelDisplay", "Instrument Serif 400 italic", "Figtree 600"],
  "Split cover": ["Barlow 700", "Newsreader 500 italic", "Work Sans 400"],
  "Marker swipe": [
    "Barlow Semi Condensed 700",
    "Spectral 400 italic",
    "Figtree 600",
  ],
  "Iris cover": [
    "Playfair Display 700",
    "Instrument Serif 400 italic",
    "Newsreader 500 italic",
  ],
  "Margin notes": [
    "Instrument Serif 400 italic",
    "Barlow 700",
    "Work Sans 400",
  ],
  "Focus pull": ["Cormorant Garamond 700", "Figtree 400", "Petrona 400 italic"],
  "Film strip": ["Oswald 600", "EB Garamond 500 italic", "IBM Plex Mono 400"],
  Staircase: ["ReelDisplay", "Newsreader 500 italic", "Barlow 700"],
  "Pen loop": ["Barlow 700", "Instrument Serif 400 italic", "Figtree 400"],
  "Soft focus": [
    "Playfair Display 700",
    "Figtree 600",
    "Bodoni Moda 400 italic",
  ],
  "New classic": [
    "League Gothic 400",
    "EB Garamond 500 italic",
    "Work Sans 400",
  ],

  "Cover story": [
    "ReelDisplay",
    "Instrument Serif 400 italic",
    "Work Sans 400",
  ],
  "Spine flip": ["League Gothic 400", "Newsreader 500 italic", "Barlow 700"],
  "Corner duet": ["Barlow 700", "Bodoni Moda 400 italic", "Figtree 600"],
  "Halo type": [
    "Cormorant Garamond 700",
    "Instrument Serif 400 italic",
    "Spectral 400 italic",
  ],
  "Bias cut": ["Anton 400", "Fraunces 500 italic", "Barlow 700"],
  "Grid shift": [
    "Playfair Display 700",
    "Newsreader 500 italic",
    "IBM Plex Mono 400",
  ],
  "Silk & Ink": ["ReelDisplay", "Instrument Serif 400 italic", "Work Sans 400"],
  "Front Page": ["Barlow 700", "Newsreader 500 italic", "Figtree 600"],
};
export function prepareTiered(name: Layout) {
  return Promise.all(
    defaults[name].map((face) =>
      face === "ReelDisplay" ? prepareStarlet() : prepareTypeface(face),
    ),
  );
}

// Each line has an optical alignment, size limits, type role and entrance cue.
// Alignment ranges from -1 at the left margin to +1 at the right.
type LineSpec = [
  align: number,
  height: number,
  width: number,
  role: 0 | 1 | 2,
  cue: number,
  cap?: boolean,
];
type Composition = {
  motion?: "lift" | "glide" | "cut" | "drift";
  above: number;
  top: number;
  lower: number;
  gap: number;
  lines: LineSpec[];
};
const compositions: Record<Edition, Composition> = {
  "Step cut": {
    above: 4,
    top: 293,
    lower: 0,
    gap: 24,
    motion: "lift",
    lines: [
      [-0.92, 54, 755, 2, 0, true],
      [-0.35, 150, 846, 0, 0.16],
      [0.2, 95, 795, 0, 0.3],
      [0.88, 104, 795, 1, 0.42],
    ],
  },
  "Photo fan": {
    above: 4,
    top: 277,
    lower: 0,
    gap: 23,
    motion: "lift",
    lines: [
      [-1, 47, 730, 2, 0, true],
      [-1, 157, 885, 0, 0.16],
      [-1, 92, 760, 0, 0.28],
      [-0.52, 108, 782, 1, 0.4],
    ],
  },
  "Split cover": {
    above: 2,
    top: 266,
    lower: 1240,
    gap: 20,
    motion: "glide",
    lines: [
      [-1, 65, 685, 2, 0],
      [-1, 175, 868, 0, 0.14],
      [1, 73, 725, 2, 0.42],
      [1, 154, 850, 1, 0.58],
    ],
  },
  "Marker swipe": {
    above: 4,
    top: 295,
    lower: 0,
    gap: 23,
    motion: "cut",
    lines: [
      [0, 62, 745, 2, 0],
      [0, 162, 890, 0, 0.12, true],
      [0, 93, 816, 0, 0.23, true],
      [0, 89, 790, 1, 0.37],
    ],
  },
  "Iris cover": {
    above: 4,
    top: 294,
    lower: 0,
    gap: 19,
    motion: "drift",
    lines: [
      [0.95, 79, 727, 2, 0],
      [0.95, 145, 864, 0, 0.19],
      [0.95, 94, 800, 0, 0.27],
      [0.95, 82, 760, 1, 0.43],
    ],
  },
  "Margin notes": {
    above: 1,
    top: 249,
    lower: 1300,
    gap: 18,
    motion: "lift",
    lines: [
      [-0.72, 69, 850, 2, 0, true],
      [-1, 157, 861, 0, 0.26],
      [-1, 102, 813, 0, 0.42],
      [-1, 116, 832, 1, 0.58],
    ],
  },
  "Focus pull": {
    above: 4,
    top: 285,
    lower: 0,
    gap: 20,
    motion: "drift",
    lines: [
      [0, 81, 765, 2, 0],
      [0, 147, 856, 0, 0.19],
      [0, 104, 799, 0, 0.3],
      [0, 60, 745, 1, 0.46],
    ],
  },
  "Film strip": {
    above: 2,
    top: 280,
    lower: 1300,
    gap: 21,
    motion: "cut",
    lines: [
      [0, 47, 700, 2, 0, true],
      [0, 134, 805, 0, 0.15, true],
      [-0.5, 145, 835, 0, 0.43, true],
      [0.72, 113, 806, 1, 0.59],
    ],
  },
  Staircase: {
    above: 4,
    top: 286,
    lower: 0,
    gap: 17,
    motion: "glide",
    lines: [
      [-0.99, 61, 720, 2, 0],
      [-0.46, 157, 845, 0, 0.17],
      [0.15, 98, 758, 0, 0.28],
      [0.86, 98, 786, 1, 0.4],
    ],
  },
  "Pen loop": {
    above: 0,
    top: 0,
    lower: 1280,
    gap: 21,
    motion: "lift",
    lines: [
      [0.05, 66, 754, 2, 0],
      [0.05, 131, 862, 0, 0.13],
      [0.05, 105, 781, 0, 0.28],
      [0.05, 163, 856, 1, 0.46],
    ],
  },
  "Soft focus": {
    above: 2,
    top: 250,
    lower: 1250,
    gap: 22,
    motion: "drift",
    lines: [
      [0.72, 85, 718, 2, 0],
      [-0.48, 144, 869, 0, 0.21],
      [-0.16, 104, 805, 0, 0.51],
      [0.53, 70, 762, 1, 0.65],
    ],
  },
  "New classic": {
    above: 4,
    top: 284,
    lower: 0,
    gap: 19,
    motion: "lift",
    lines: [
      [0, 47, 717, 2, 0, true],
      [0, 172, 846, 0, 0.2, true],
      [0, 104, 800, 0, 0.29, true],
      [0, 81, 793, 1, 0.44],
    ],
  },

  "Cover story": {
    above: 2,
    top: 300,
    lower: 1170,
    gap: 17,
    lines: [
      [-0.89, 51, 660, 2, 0, true],
      [-0.82, 225, 854, 0, 0.15],
      [0.22, 119, 690, 0, 0.52],
      [0.94, 180, 795, 1, 0.69],
    ],
  },
  "Spine flip": {
    above: 3,
    top: 345,
    lower: 1100,
    gap: 12,
    lines: [
      [-1, 69, 600, 2, 0, true],
      [-0.32, 164, 735, 0, 0.13, true],
      [1, 189, 778, 0, 0.28, true],
      [0.63, 143, 830, 1, 0.64],
    ],
  },
  "Corner duet": {
    above: 2,
    top: 349,
    lower: 1250,
    gap: 21,
    lines: [
      [0.98, 95, 645, 2, 0],
      [-1, 165, 810, 0, 0.18],
      [1, 158, 782, 1, 0.47],
      [-0.85, 104, 680, 0, 0.72],
    ],
  },
  "Halo type": {
    above: 1,
    top: 255,
    lower: 1180,
    gap: 15,
    lines: [
      [0.62, 123, 812, 2, 0],
      [-0.92, 165, 810, 0, 0.29, true],
      [-0.22, 70, 580, 2, 0.48],
      [0.82, 166, 755, 1, 0.7],
    ],
  },
  "Bias cut": {
    above: 2,
    top: 335,
    lower: 1130,
    gap: 16,
    lines: [
      [-1, 146, 767, 0, 0, true],
      [0.92, 141, 763, 1, 0.16],
      [0.65, 62, 640, 2, 0.49, true],
      [-0.84, 202, 856, 0, 0.62, true],
    ],
  },
  "Grid shift": {
    above: 1,
    top: 315,
    lower: 1230,
    gap: 24,
    lines: [
      [-0.75, 204, 851, 0, 0],
      [-1, 57, 650, 2, 0.36, true],
      [-0.12, 136, 705, 0, 0.53],
      [1, 142, 693, 1, 0.72],
    ],
  },
};

// Choose breaks at phrase boundaries. Prefer keeping connectors and
// measurements together when the title length permits.
function groups(words: string[]) {
  const n = words.length;
  const breaks = words
    .map((_, i) => i)
    .filter(
      (i) =>
        !i ||
        !(
          /\d$/.test(words[i - 1]) &&
          /^(%|days?|years?|months?|hours?|minutes?|seconds?|million|thousand|kg|miles?)$/i.test(
            words[i],
          )
        ),
    );
  if (breaks.length <= 4) return breaks;
  const cost = (i: number, target: number) => {
    const prev = words[i - 1];
    return (
      Math.abs(i - target) +
      (/^(the|an?|your|and|of|in|on|my|to|for|i|we|you|our|with|by|is|be|at|can|it|i['’]m)$/i.test(
        prev,
      )
        ? 1.7
        : 0) -
      (/[.,!?]$/.test(prev) ? 0.8 : 0)
    );
  };
  function best(options: number[], fraction: number) {
    return options.reduce((a, b) =>
      cost(a, n * fraction) <= cost(b, n * fraction) ? a : b,
    );
  }
  const mid = best(breaks.slice(2, -1), 0.52);
  const first = best(
    breaks.filter((i) => i > 0 && i < mid),
    0.23,
  );
  const last = best(
    breaks.filter((i) => i > mid),
    0.81,
  );
  return [0, first, mid, last];
}
export function drawTiered(
  c: Pen,
  w: number,
  h: number,
  style: Layout,
  font: string,
  colors: readonly string[],
  text: string,
  t: number,
  frame: StarletFrame & { photoRow?: boolean; titleAbove?: boolean } = {},
) {
  const span = frame.span ?? 3;
  if (t >= span || span <= 0) return;
  const layout = isEdition(style) ? compositions[style] : undefined;
  const words = text.trim().split(/\s+/),
    starts = groups(words);
  // Keep the closing phrase in the header, with a balanced break for long titles.
  if (
    (frame.titleAbove || layout?.motion) &&
    starts.length === 4 &&
    words.slice(starts[2]).join(" ").length <= 20
  )
    starts.pop();
  // Keep a short opening together when it stands alone above the speaker.
  if (
    layout?.motion &&
    layout.above === 1 &&
    starts.length === 3 &&
    words.length >= 4 &&
    starts[1] === 1 &&
    starts[2] === 2
  ) {
    starts[1] = 2;
    starts[2] = 3;
  }
  const rows = starts.map((start, i) =>
    words.slice(start, starts[i + 1]).join(" "),
  );
  const n = rows.length,
    silk =
      style === "Silk & Ink" || style === "Daylight" || style === "Reverie";
  const lineIndexes =
    n === 4 ? [0, 1, 2, 3] : n === 3 ? [0, 1, 3] : n === 2 ? [1, 3] : [1];
  const selected = selection(font),
    faces = selected.length === 3 ? selected : defaults[style];
  const [ink, , accent] = colors;
  const rate = Math.min(1, span / 2.2);
  const unit = Math.min(w / 1080, h / 1920);
  const ease = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 4;
  const hero = n >= 3 ? 1 : 0,
    lower = hero + 1;
  function elapsed(i: number) {
    const beats = frame.titleAbove
      ? [0, 0.16, 0.34, 0.48]
      : layout
        ? lineIndexes.map(
            (j) => layout.lines[j][4] - layout.lines[lineIndexes[0]][4],
          )
        : silk
          ? [0, 0.17, 0.59, 0.79]
          : [0, 0.13, 0.52, 0.68];
    const cue = frame.ticks?.[starts[i]];
    return (t - Math.min(span * 0.56, cue ?? beats[i] * rate)) / rate;
  }
  c.save();
  c.translate(w / 2, (h - 1920 * unit) / 2);
  c.scale(unit, unit);
  c.globalAlpha *= ease((span - t) / 0.26);
  const upper = frame.high ? 212 : 303;
  const middle = Math.min(
    frame.photoRow ? 1170 : 1240,
    Math.max(1110, (frame.chin ?? 0) * 1920 + 191),
  );

  // Fit the actual ink box, including italic overhangs. A uniform scale
  // preserves the type designer's proportions at every title length.
  function setLine(
    i: number,
    role: number,
    maxWidth: number,
    maxHeight: number,
    spacing: number,
    cap = false,
    phrase = rows[i],
  ) {
    const slot =
      selected.length !== 3
        ? role
        : n === 1
          ? t / rate < 0.55
            ? 2
            : t / rate < 0.86
              ? 1
              : 0
          : n === 2 && i === 0 && t / rate < 0.62
            ? 2
            : role;
    const value = cap ? phrase.toUpperCase() : phrase;
    const size = 240;
    const face = faces[slot];
    const css =
      frame.fontOverride && selected.length !== 3
        ? hookTypeface(frame.fontOverride, size)
        : canvasTypeface(face, size, "400 240px ReelDisplay, serif");
    c.font = css;
    const track =
      (selected.length === 3
        ? Math.max(-0.024, Math.min(0.09, spacing))
        : spacing) * size;
    c.letterSpacing = track + "px";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    const m = c.measureText(value);
    const left = m.actualBoundingBoxLeft ?? 0,
      right = m.actualBoundingBoxRight ?? m.width;
    const ascent = m.actualBoundingBoxAscent ?? 175,
      descent = m.actualBoundingBoxDescent ?? 45;
    const width = Math.max(1, left + right),
      height = Math.max(1, ascent + descent);
    const scale = Math.min(maxWidth / width, maxHeight / height, 1.45);
    return {
      value,
      css,
      track,
      scale,
      width: width * scale,
      height: height * scale,
      x: left,
      y: ascent,
      i,
    };
  }
  type Run = ReturnType<typeof setLine>;
  function revealLine(
    r: Run,
    x: number,
    y: number,
    color: string,
    side: number,
    slant = false,
  ) {
    const boundary =
      !frame.titleAbove && layout && layout.above > 0 && layout.above < n
        ? n < 3
          ? 1
          : layout.above
        : Math.ceil(n / 2);
    if (frame.layer && frame.layer !== (r.i < boundary ? "top" : "bottom"))
      return;
    const time = elapsed(r.i);
    if (time < 0) return;
    const p = ease(
      time /
        (layout?.motion
          ? { lift: 0.49, glide: 0.52, cut: 0.19, drift: 0.64 }[layout.motion]
          : style === "Halo type"
            ? 0.63
            : style === "Bias cut"
              ? 0.21
              : silk || style === "Cover story"
                ? 0.57
                : 0.32),
    );
    c.save();
    c.translate(x, y);
    // Fixed crop, moving type. The right-aligned lines enter from the opposite side.
    c.beginPath();
    c.rect(-24, -20, r.width + 48, r.height + 40);
    c.clip();
    c.globalAlpha *= ease(time / (silk ? 0.29 : 0.14));
    if (layout?.motion) {
      const rest = 1 - p;
      if (layout.motion === "lift") c.translate(0, rest * (r.height + 21));
      if (layout.motion === "glide") c.translate(side * rest * 106, rest * 9);
      if (layout.motion === "drift") {
        c.translate(0, rest * 26);
        c.globalAlpha *= p;
      }
      if (layout.motion === "cut") c.translate(0, rest * 12);
    } else if (layout) {
      const rest = 1 - p;
      switch (style) {
        case "Cover story":
          c.translate(r.i === n - 1 ? -48 * rest : 0, rest * (r.height + 19));
          break;
        case "Spine flip":
          c.translate(0, -rest * (r.height + 23));
          break;
        case "Corner duet":
          c.translate(side * rest * (r.width * 0.44 + 24), 0);
          break;
        case "Halo type":
          c.translate(0, rest * 39);
          c.globalAlpha *= p;
          break;
        case "Bias cut":
          c.translate(0, rest * 16);
          c.translate(r.width / 2, r.height / 2);
          c.scale(1 + 0.12 * rest, 1 + 0.12 * rest);
          c.translate(-r.width / 2, -r.height / 2);
          break;
        case "Grid shift":
          c.translate(-rest * 82, rest * 35);
          break;
      }
    } else if (silk) {
      c.translate(0, (1 - p) * (r.height * 0.76 + 18));
      if (slant) {
        c.translate((1 - p) * -72, 0);
        c.rotate(-0.032 * (1 - p));
      }
    } else {
      c.translate(side * (1 - p) * Math.min(125, r.width * 0.29), (1 - p) * 20);
      c.translate(r.width / 2, r.height / 2);
      c.scale(1 + 0.065 * (1 - p), 1 + 0.065 * (1 - p));
      c.translate(-r.width / 2, -r.height / 2);
    }
    c.scale(r.scale, r.scale);
    c.font = r.css;
    c.letterSpacing = r.track + "px";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillStyle = color;
    c.shadowBlur = unit * 15;
    c.shadowOffsetY = unit * 4;
    c.shadowColor = ink === "#201d1b" ? "#ffffffad" : "#110d1599";
    c.fillText(r.value, r.x, r.y);
    c.restore();
  }
  if (frame.titleAbove) {
    const lines = rows.map((_, i) => {
      const lead = n >= 3 && i === 0;
      const role = lead ? 2 : i === n - 1 && n > 1 ? 1 : 0;
      const height = lead
        ? style === "Reverie"
          ? 80
          : silk
            ? 47
            : 68
        : n === 1
          ? 210
          : n === 4
            ? 97
            : i === hero
              ? 151
              : 101;
      return setLine(
        i,
        role,
        lead ? 780 : 870,
        height,
        lead && silk && style !== "Reverie"
          ? 0.135
          : style === "Cutaway"
            ? 0
            : -0.03,
        (lead && silk && style !== "Reverie") ||
          (style === "Cutaway" && i === hero),
      );
    });
    const gap = silk ? 21 : 22;
    const total =
      lines.reduce((sum, line) => sum + line.height, 0) + gap * (n - 1);
    const scale = Math.min(1, (frame.high ? 275 : 378) / total);
    c.save();
    c.translate(0, frame.high ? 215 : 285);
    c.scale(scale, scale);
    let top = -total / 2;
    for (const line of lines) {
      const align =
        n === 1
          ? 0
          : style === "Reverie"
            ? line.i === 0
              ? -0.56
              : 0.48
            : silk || style === "Cutaway"
              ? 0
              : line.i % 2 === 0
                ? -0.83
                : 0.83;
      const x = -line.width / 2 + align * (442 - line.width / 2);
      revealLine(
        line,
        x,
        top,
        line.i === n - 1 && n > 1 ? accent : ink,
        align < 0 ? -1 : 1,
      );
      top += line.height + gap;
    }
    c.restore();
    c.restore();
    return;
  }
  if (layout) {
    const cut =
      layout.above === 4
        ? n
        : layout.above === 0
          ? 0
          : n < 3
            ? 1
            : Math.min(layout.above, n - 1);
    const runs = lineIndexes.map((j, i) => {
      const [align, height, width, role, , cap] = layout.lines[j];
      const face = n === 4 ? role : n === 3 ? [2, 0, 1][i] : i;
      const spacing = cap && height < 84 ? 0.105 : face === 1 ? -0.021 : -0.033;
      const full = setLine(
        i,
        face,
        n === 1 ? 865 : width,
        n === 1 ? 248 : height,
        spacing,
        cap,
      );
      const single = [{ align, run: full }];
      if (full.height >= 82 || rows[i].length < 13) return single;
      const parts = rows[i].split(" ");
      const cuts = parts
        .map((_, k) => k)
        .filter(
          (k) =>
            k > 0 &&
            !/^(the|an?|my|in|to|of|for|on|your|[0-9]+)$/i.test(parts[k - 1]),
        );
      if (!cuts.length) return single;
      const distance = (k: number) =>
        Math.abs(parts.slice(0, k).join(" ").length - rows[i].length / 2);
      const split = cuts.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
      const pair = [parts.slice(0, split), parts.slice(split)].map((chunk) =>
        setLine(
          i,
          face,
          Math.max(795, width),
          Math.min(90, Math.max(59, height * 0.52)),
          spacing,
          cap,
          chunk.join(" "),
        ),
      );
      const scale = Math.min(...pair.map((r) => r.scale));
      if (scale <= full.scale * 1.15) return single;
      return pair.map((r) => ({
        align,
        run: {
          ...r,
          width: (r.width * scale) / r.scale,
          height: (r.height * scale) / r.scale,
          scale,
        },
      }));
    });
    const editorial = !!layout.motion;
    function block(
      items: (typeof runs)[number],
      center: number,
      compact: boolean,
      gap: number,
    ) {
      if (!items.length) return;
      const total =
        items.reduce((v, item) => v + item.run.height, 0) +
        gap * (items.length - 1);
      const shrink = compact
        ? Math.min(0.82, 270 / total)
        : Math.min(
            1,
            (center < 800
              ? Math.min(editorial ? 380 : 460, 2 * (center - 111))
              : 518) / total,
          );
      if (editorial && center > 800) {
        const half = (total * shrink) / 2;
        const chin = (frame.chin ?? 0.655) * 1920;
        center = Math.min(1660 - half, Math.max(center, chin + 52 + half));
      }
      c.save();
      c.translate(0, center);
      c.scale(shrink, shrink);
      let y = -total / 2;
      for (const { align, run } of items) {
        const x = -run.width / 2 + align * (440 - run.width / 2);
        revealLine(
          run,
          x,
          y,
          run.i === n - 1 && n > 1 ? accent : ink,
          align < 0 ? -1 : 1,
        );
        y += run.height + gap;
      }
      c.restore();
    }
    block(
      runs.slice(0, cut).flat(),
      frame.high ? 219 : layout.top,
      !!frame.high,
      layout.gap,
    );
    block(
      runs.slice(cut).flat(),
      Math.max(layout.lower, Math.min(1310, (frame.chin ?? 0) * 1920 + 231)),
      false,
      layout.gap,
    );
    c.restore();
    return;
  }
  function spread(top: boolean) {
    const a = top ? 0 : lower;
    if (a >= n || elapsed(a) < 0) return;
    const pair = top ? hero === 1 : n === 4;
    const center = top ? upper : middle;
    const compact = top && frame.high ? 0.71 : 1;
    c.save();
    c.translate(0, center);
    c.scale(compact, compact);
    if (silk) {
      const lead = top && pair;
      const first = setLine(
        a,
        lead ? 2 : pair || top ? 0 : 1,
        lead ? 600 : 816,
        lead ? 43 : pair ? 143 : 203,
        lead ? 0.18 : -0.034,
        lead,
      );
      const second = pair
        ? setLine(
            a + 1,
            top ? 0 : 1,
            top ? 848 : 727,
            top ? 200 : 159,
            top ? -0.034 : -0.044,
          )
        : undefined;
      const gap = lead ? 31 : 12;
      const height = first.height + (second ? second.height + gap : 0);
      const offset = top || !second ? 0 : Math.min(65, (826 - first.width) / 2);
      revealLine(first, -first.width / 2 - offset, -height / 2, ink, -1);
      if (second) {
        const drift = top ? 0 : Math.min(88, (829 - second.width) / 2);
        revealLine(
          second,
          -second.width / 2 + drift,
          height / 2 - second.height,
          top ? ink : accent,
          1,
          !top,
        );
      }
    } else {
      const first = setLine(
        a,
        top ? (pair ? 2 : 0) : 1,
        top ? 690 : 745,
        top && pair ? 88 : pair ? 123 : 192,
        top && pair ? -0.038 : -0.041,
      );
      const second = pair
        ? setLine(a + 1, 0, 810, top ? 184 : 163, -0.048)
        : undefined;
      const gap = top ? 17 : 11;
      const height = first.height + (second ? gap + second.height : 0);
      const width = Math.max(first.width, second?.width ?? 0);
      const edge = Math.min(412, width / 2 + 95);
      revealLine(
        first,
        top ? -edge : edge - first.width,
        -height / 2,
        top ? ink : accent,
        top ? -1 : 1,
      );
      if (second)
        revealLine(
          second,
          top ? edge - second.width : -edge,
          height / 2 - second.height,
          ink,
          top ? 1 : -1,
        );
    }
    c.restore();
  }
  spread(true);
  spread(false);
  c.restore();
}
