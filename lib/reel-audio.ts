// 48 kHz mono. Overlap short grains at waveform matches so playback speed
// changes don't move the speaker's pitch. Each edit is stretched in isolation.
export function stretch(input: Float32Array, output: Float32Array) {
  const hop = 960,
    overlap = 720,
    grain = hop + overlap;
  if (!input.length || !output.length) return;
  if (input.length === output.length) {
    output.set(input);
    return;
  }
  if (Math.min(input.length, output.length) < grain) {
    for (let i = 0; i < output.length; i++)
      output[i] = input[Math.floor((i * input.length) / output.length)];
    return;
  }
  output.set(input.subarray(0, grain));
  for (let pos = hop; pos + overlap < output.length; pos += hop) {
    const length = Math.min(grain, output.length - pos);
    const target = Math.min(
      input.length - length,
      Math.round((pos * input.length) / output.length),
    );
    const low = Math.max(0, target - 360),
      high = Math.min(input.length - length, target + 360);
    let best = target,
      score = -Infinity;
    function compare(at: number) {
      let dot = 0,
        power = 0;
      for (let j = 0; j < overlap; j += 6) {
        const x = input[at + j];
        dot += output[pos + j] * x;
        power += x * x;
      }
      const value = dot / Math.sqrt(power + 1e-10);
      if (value > score) {
        best = at;
        score = value;
      }
    }
    compare(target);
    for (let at = low; at <= high; at += 6) compare(at);
    const coarse = best;
    for (
      let at = Math.max(low, coarse - 5);
      at <= Math.min(high, coarse + 5);
      at++
    )
      compare(at);
    for (let j = 0; j < overlap; j++) {
      const t = j / overlap;
      output[pos + j] +=
        (input[best + j] - output[pos + j]) * t * t * (3 - 2 * t);
    }
    output.set(input.subarray(best + overlap, best + length), pos + overlap);
  }
}

// High-pass rumble, level speech with a slow release and avoid lifting
// room tone. Leave space for music before the final peak check.
export function balanceVoice(sound: Float32Array) {
  let previous = 0,
    high = 0,
    energy = 0,
    gain = 1;
  for (let i = 0; i < sound.length; i++) {
    const sample = sound[i];
    high = 0.991 * (high + sample - previous);
    previous = sample;
    energy += (high * high - energy) * 0.0007;
    const rms = Math.sqrt(energy);
    const target =
      rms < 0.009 ? 1 : Math.max(0.35, Math.min(2.5, Math.sqrt(0.13 / rms)));
    gain += (target - gain) * (target < gain ? 0.003 : 0.00012);
    sound[i] = high * gain;
  }
  limitPeaks(sound);
}
export function limitPeaks(sound: Float32Array) {
  // Keep isolated plosives local. Ramp down before a transient, then
  // recover gradually. Both ends of every block respect its peak ceiling.
  const block = 48; // one millisecond at the project sample rate
  const envelope = new Float32Array(Math.ceil(sound.length / block));
  let active = false;
  for (let b = 0; b < envelope.length; b++) {
    let peak = 0;
    const end = Math.min(sound.length, (b + 1) * block);
    for (let i = b * block; i < end; i++)
      peak = Math.max(peak, Math.abs(sound[i]));
    envelope[b] = peak > 0.89 ? 0.89 / peak : 1;
    if (peak > 0.89) active = true;
  }
  if (!active) return;
  for (let b = envelope.length - 2; b >= 0; b--)
    envelope[b] = Math.min(envelope[b], envelope[b + 1] + 0.125);
  const recovery = 1 - Math.exp(-1 / 85);
  for (let b = 1; b < envelope.length; b++)
    envelope[b] = Math.min(
      envelope[b],
      envelope[b - 1] + (1 - envelope[b - 1]) * recovery,
    );
  let gain = envelope[0];
  for (let b = 0; b < envelope.length; b++) {
    const next = Math.min(envelope[b], envelope[b + 1] ?? 1);
    const end = Math.min(sound.length, (b + 1) * block);
    const delta = (next - gain) / (end - b * block);
    for (let i = b * block; i < end; i++) {
      sound[i] *= gain;
      gain += delta;
    }
    gain = next;
  }
}

// Fade only discontinuous source edits. Consecutive pieces of the same
// take (including a digital close-up) must keep uninterrupted audio.
export function softenJoin(samples: Float32Array, at: number) {
  const n = Math.min(192, at, samples.length - at);
  for (let i = 0; i < n; i++) {
    const t = i / n,
      gain = t * t * (3 - 2 * t);
    samples[at - 1 - i] *= gain;
    samples[at + i] *= gain;
  }
}

// Gentle downward expansion in gaps. Measure the quieter tenth of 20ms
// frames, then keep the gate open on both sides of voiced consonants.
export function quietRoom(sound: Float32Array, sampleRate: number) {
  const frame = Math.max(1, Math.round(sampleRate * 0.02));
  const levels = new Float32Array(Math.ceil(sound.length / frame));
  if (levels.length < 10) return;
  for (let f = 0; f < levels.length; f++) {
    let sum = 0;
    const end = Math.min((f + 1) * frame, sound.length);
    for (let i = f * frame; i < end; i++) sum += sound[i] * sound[i];
    levels[f] = Math.sqrt(sum / (end - f * frame));
  }
  const ordered = levels.slice().sort();
  const floor = ordered[Math.floor(levels.length * 0.1)];
  if (ordered[Math.floor(levels.length * 0.9)] < Math.max(0.015, floor * 4))
    return;
  const threshold = Math.min(0.02, Math.max(0.002, floor * 1.6));
  let gain = 1;
  for (let f = 0; f < levels.length; f++) {
    let peak = 0;
    for (
      let j = Math.max(0, f - 6);
      j <= Math.min(levels.length - 1, f + 2);
      j++
    )
      peak = Math.max(peak, levels[j]);
    const target =
      0.35 + 0.65 * Math.min(1, Math.max(0, (peak - threshold) / threshold));
    const end = Math.min((f + 1) * frame, sound.length);
    for (let i = f * frame; i < end; i++) {
      gain += (target - gain) * (target > gain ? 0.015 : 0.00045);
      sound[i] *= gain;
    }
  }
}

// A short, deterministic filtered-air swell at an occasional picture change.
// Leave dialogue, short inserts, pauses within one take and silent edits alone.
export function sceneAccents(
  sound: Float32Array,
  clips: { at: number; until: number; source: number }[],
  speech: { start: number; end: number }[],
  rate: number,
) {
  if (!sound.some((v) => Math.abs(v) > 0.005)) return;
  let last = -Infinity;
  let seed = 7;
  for (let i = 1; i < clips.length; i++) {
    const c = clips[i],
      prev = clips[i - 1];
    if (
      c.source === prev.source ||
      c.at - last < 4 ||
      c.at - prev.at < 1.2 ||
      c.until - c.at < 1.2
    )
      continue;
    if (speech.some((w) => w.start < c.at + 0.13 && w.end > c.at - 0.18))
      continue;
    const start = Math.round((c.at - 0.13) * rate),
      length = Math.round(0.23 * rate);
    if (start < 0 || start + length > sound.length) continue;
    let energy = 0;
    for (let j = start; j < start + length; j++) energy += sound[j] ** 2;
    if (energy / length > 0.0004) continue;
    let slow = 0,
      fast = 0;
    for (let j = 0; j < length; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1,
        t = j / length;
      slow += (noise - slow) * 0.036;
      fast += (noise - fast) * (0.09 + 0.19 * t);
      const window = Math.sin(Math.PI * t) ** 3;
      const sample = sound[start + j];
      sound[start + j] +=
        window * (fast - slow) * 0.047 * Math.max(0, 1 - Math.abs(sample));
    }
    last = c.at;
  }
}
