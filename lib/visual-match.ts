// Compare equal-sized thumbnail grids. Same-colour regions in different positions
// count as different compositions. Pixels never leave the browser.
export function distance(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (!a.length || a.length % 4 || a.length !== b.length)
    throw new Error("Invalid grid");
  let total = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let j = 0; j < 3; j++) total += (a[i + j] - b[i + j]) ** 2;
  }
  return Math.sqrt(total / (a.length * 0.75));
}
