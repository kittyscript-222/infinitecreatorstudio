// The preset key is persisted in designs, drafts and local backups.
export const files = {
  "Alegreya Sans 400": "AlegreyaSans.ttf",
  "Anton 400": "anton-400.woff2",
  "Barlow 700": "Barlow-Bold.ttf",
  "Barlow Semi Condensed 700": "barlow-semi-condensed-700.woff2",
  "Besley 500 italic": "besley-500-italic.woff2",
  "Bodoni Moda 400 italic": "bodoni-moda-400-italic.woff2",
  "Bricolage Grotesque 800": "bricolage-grotesque-800.woff2",
  "Chivo 500": "Chivo.ttf",
  "Cinzel 500": "Cinzel.ttf",
  "Comfortaa 700": "comfortaa-700.woff2",
  "Cormorant Garamond 600": "cormorant-garamond-600.woff2",
  "Cormorant Garamond 700": "cormorant-garamond-700.woff2",
  "DM Sans 700": "dm-sans-700.woff2",
  "Damion 400": "damion-400.woff2",
  "Dancing Script 700": "dancing-script-700.woff2",
  "EB Garamond 400": "eb-garamond-400.woff2",
  "EB Garamond 500 italic": "eb-garamond-500-italic.woff2",
  "Figtree 400": "figtree-400.woff2",
  "Figtree 600": "figtree-600.woff2",
  "Fraunces 500 italic": "fraunces-500-italic.woff2",
  "Gochi Hand 400": "gochi-hand-400.ttf",
  "IBM Plex Mono 400": "ibm-plex-mono-400.ttf",
  "IBM Plex Sans 400": "ibm-plex-sans-400.woff2",
  "Instrument Serif 400 italic": "instrument-serif-400-italic.woff2",
  "JetBrains Mono 400": "jetbrains-mono-400.ttf",
  "Josefin Sans 700": "josefin-sans-700.woff2",
  "Jost 400": "jost-400.woff2",
  "Kalam 700": "kalam-700.woff2",
  "Karla 400": "karla-400.woff2",
  "League Gothic 400": "LeagueGothic.ttf",
  "League Spartan 500": "LeagueSpartan.ttf",
  "Libre Franklin 500": "LibreFranklin.ttf",
  "Lora 500": "lora-500.woff2",
  "Manrope 400": "manrope-400.woff2",
  "Montserrat 700": "montserrat-700.woff2",
  "Mulish 400": "mulish-400.woff2",
  "Newsreader 500 italic": "newsreader-500-italic.woff2",
  "Onest 600": "onest-600.woff2",
  "Open Sans 500": "OpenSans.ttf",
  "Oswald 600": "oswald-600.woff2",
  "Outfit 600": "outfit-600.woff2",
  "Petrona 400 italic": "petrona-400-italic.woff2",
  "Playfair Display 700": "playfair-display-700.woff2",
  "Plus Jakarta Sans 400": "plus-jakarta-sans-400.woff2",
  "Plus Jakarta Sans 700": "plus-jakarta-sans-700.woff2",
  "Prata 400": "prata-400.ttf",
  "Public Sans 400": "public-sans-400.woff2",
  "Red Hat Display 600": "red-hat-display-600.woff2",
  "Roboto Condensed 700": "roboto-condensed-700.woff2",
  "Sacramento 400": "sacramento-400.ttf",
  "Space Mono 400": "space-mono-400.ttf",
  "Spectral 400 italic": "spectral-400-italic.woff2",
  "TikTok Sans 600": "tiktok-sans-600.woff2",
  "Work Sans 400": "work-sans-400.woff2",
} as const;
type Face = keyof typeof files;
export const trios = {
  "Trio 027 · Figtree / Petrona / Work Sans": [
    "Figtree 600",
    "Petrona 400 italic",
    "Work Sans 400",
  ],
  "Trio 070 · Comfortaa / Anton / Public Sans": [
    "Comfortaa 700",
    "Anton 400",
    "Public Sans 400",
  ],
  "Trio 077 · Comfortaa / EB Garamond / IBM Plex Mono": [
    "Comfortaa 700",
    "EB Garamond 400",
    "IBM Plex Mono 400",
  ],
  "Trio 135 · Gochi Hand / IBM Plex Sans / JetBrains Mono": [
    "Gochi Hand 400",
    "IBM Plex Sans 400",
    "JetBrains Mono 400",
  ],
  "Trio 166 · Cormorant Garamond / Sacramento / IBM Plex Sans": [
    "Cormorant Garamond 700",
    "Sacramento 400",
    "IBM Plex Sans 400",
  ],
  "Trio 167 · Oswald / Spectral / Manrope": [
    "Oswald 600",
    "Spectral 400 italic",
    "Manrope 400",
  ],
  "Trio 170 · Outfit / Besley / Space Mono": [
    "Outfit 600",
    "Besley 500 italic",
    "Space Mono 400",
  ],
  "Trio 171 · Barlow Semi Condensed / Newsreader / IBM Plex Mono": [
    "Barlow Semi Condensed 700",
    "Newsreader 500 italic",
    "IBM Plex Mono 400",
  ],
  "Trio 172 · Playfair Display / Damion / Karla": [
    "Playfair Display 700",
    "Damion 400",
    "Karla 400",
  ],
  "Trio 174 · Kalam / Anton / Mulish": ["Kalam 700", "Anton 400", "Mulish 400"],
  "Trio 175 · Plus Jakarta Sans / Instrument Serif / Work Sans": [
    "Plus Jakarta Sans 700",
    "Instrument Serif 400 italic",
    "Work Sans 400",
  ],
  "Trio 177 · Roboto Condensed / Lora / Jost": [
    "Roboto Condensed 700",
    "Lora 500",
    "Jost 400",
  ],
  "Trio 191 · Montserrat / Instrument Serif / IBM Plex Mono": [
    "Montserrat 700",
    "Instrument Serif 400 italic",
    "IBM Plex Mono 400",
  ],
  "Trio 195 · Onest / EB Garamond / Space Mono": [
    "Onest 600",
    "EB Garamond 400",
    "Space Mono 400",
  ],
  "Trio 220 · Josefin Sans / Besley / Space Mono": [
    "Josefin Sans 700",
    "Besley 500 italic",
    "Space Mono 400",
  ],
  "Trio 221 · Roboto Condensed / Instrument Serif / IBM Plex Mono": [
    "Roboto Condensed 700",
    "Instrument Serif 400 italic",
    "IBM Plex Mono 400",
  ],
  "Trio 222 · Prata / Damion / Karla": ["Prata 400", "Damion 400", "Karla 400"],
  "Trio 245 · Red Hat Display / Instrument Serif / JetBrains Mono": [
    "Red Hat Display 600",
    "Instrument Serif 400 italic",
    "JetBrains Mono 400",
  ],
  "Trio 355 · Fraunces / Bricolage Grotesque / Public Sans": [
    "Fraunces 500 italic",
    "Bricolage Grotesque 800",
    "Public Sans 400",
  ],
  "Trio 356 · Plus Jakarta Sans / Spectral / IBM Plex Sans": [
    "Plus Jakarta Sans 700",
    "Spectral 400 italic",
    "IBM Plex Sans 400",
  ],
  "Trio 388 · DM Sans / Figtree / TikTok Sans": [
    "DM Sans 700",
    "Figtree 400",
    "TikTok Sans 600",
  ],
  "Trio 389 · Dancing Script / Cormorant Garamond / IBM Plex Mono": [
    "Dancing Script 700",
    "Cormorant Garamond 600",
    "IBM Plex Mono 400",
  ],
  "Trio 479 · Bodoni Moda / Alegreya Sans / Montserrat": [
    "Bodoni Moda 400 italic",
    "Alegreya Sans 400",
    "Montserrat 700",
  ],
  "Trio 490 · League Gothic / League Spartan / JetBrains Mono": [
    "League Gothic 400",
    "League Spartan 500",
    "JetBrains Mono 400",
  ],
  "Trio 502 · Anton / Libre Franklin / IBM Plex Sans": [
    "Anton 400",
    "Libre Franklin 500",
    "IBM Plex Sans 400",
  ],
  "Trio 508 · EB Garamond / Open Sans / Chivo": [
    "EB Garamond 500 italic",
    "Open Sans 500",
    "Chivo 500",
  ],
  "Trio 509 · Cinzel / Jost / Plus Jakarta Sans": [
    "Cinzel 500",
    "Jost 400",
    "Plus Jakarta Sans 400",
  ],
} as const satisfies Record<string, readonly [Face, Face, Face]>;
export const typefaces = [
  "Sans",
  "Serif",
  "Mono",
  ...(Object.keys(trios) as (keyof typeof trios)[]),
  ...(Object.keys(files) as Face[]),
] as const;
type Role = 0 | 1 | 2;

// Use the headline for the hook, the accent for supporting text and the label for metadata or the closing beat.
export function beatRole(i: number, count: number): Role {
  return i === 0 ? 0 : i === count - 1 ? 2 : 1;
}
export function selection(name: string): readonly Face[] {
  if (Object.hasOwn(trios, name)) return trios[name as keyof typeof trios];
  return Object.hasOwn(files, name) ? [name as Face] : [];
}
export function faceStyle(name: string, role: Role = 0) {
  const group = selection(name);
  const face = group[role] ?? group[0];
  if (!face) return;
  return {
    fontFamily: "Studio " + face,
    fontWeight: Number(face.match(/\d{3}/)![0]),
    fontStyle: face.endsWith("italic")
      ? ("italic" as const)
      : ("normal" as const),
  };
}
export function canvasTypeface(
  name: string,
  size: number,
  fallback: string,
  role: Role = 0,
) {
  const v = faceStyle(name, role);
  return v
    ? (v.fontStyle === "italic" ? "italic " : "") +
        v.fontWeight +
        " " +
        size +
        'px "' +
        v.fontFamily +
        '"'
    : fallback;
}
const pending = new Map<Face, Promise<void>>();
async function loadFace(face: Face) {
  if (typeof document !== "undefined") {
    const matches = await document.fonts.load(canvasTypeface(face, 32, ""));
    if (!matches.length) throw Error("Missing font: " + face);
    return;
  }
  const { fontFamily, fontWeight, fontStyle } = faceStyle(face)!;
  const scope = globalThis as unknown as { fonts: FontFaceSet };
  const resource = new FontFace(
    fontFamily,
    "url(/typefaces/" + files[face] + ")",
    { weight: String(fontWeight), style: fontStyle },
  );
  scope.fonts.add(await resource.load());
}
export async function prepareTypeface(name: string) {
  await Promise.all(
    selection(name).map((face) => {
      if (!pending.has(face))
        pending.set(
          face,
          loadFace(face).catch((e) => {
            pending.delete(face);
            throw e;
          }),
        );
      return pending.get(face);
    }),
  );
}

export function previewStyle(name: string, role: Role = 0) {
  const style = faceStyle(name, role);
  if (style) return { ...style, fontFamily: JSON.stringify(style.fontFamily) };
}
