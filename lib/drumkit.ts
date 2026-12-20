// lib/drumkit.ts — the kit-slicer engine, entirely client-side: decode the
// visitor's audio, find transients, classify them into kick/snare/hat/other,
// estimate the loop's tempo, cut one-shot WAVs and pack the ZIP. Nothing here
// touches the network — the audio never leaves the device (T15).
//
// The detection is deliberately simple and honest: a broadband + high-band
// energy-flux onset detector with an adaptive threshold and a 40 ms
// refractory window, spectral-tilt + decay classification, and a tempo
// histogram over inter-onset intervals. It reports an estimate as an
// estimate (T6) and never invents slices it did not hear.

export type Bucket = "kick" | "snare" | "hat" | "other";

export type Onset = { time: number; strength: number };

export type Hit = {
  /** seconds from the start of the file */
  time: number;
  /** 0..1 onset strength */
  strength: number;
  bucket: Bucket;
  /** 1-based ordinal within its bucket — the slice list and ZIP names use it */
  index: number;
  startSample: number;
  endSample: number;
};

export type Kit = {
  hits: Hit[];
  bpm: number | null;
  bpmRough: boolean;
};

/** Decode any format the browser can (WAV/MP3/FLAC/OGG/…). Throws on a
 *  damaged or unsupported file — the caller shows an honest error (the
 *  acceptance sample is a 36-byte header-less WAV: it must fail cleanly). */
export async function decodeAudioFile(data: ArrayBuffer): Promise<AudioBuffer> {
  const Ctx: typeof OfflineAudioContext =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext!;
  const ctx = new Ctx(1, 128, 44100);
  return ctx.decodeAudioData(data);
}

/** Waveform columns, normalised 0..1 — drawn as SVG from real data. */
export function computePeaks(buffer: AudioBuffer, columns = 320): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const n = ch0.length;
  const out = new Array<number>(columns).fill(0);
  const per = Math.max(1, Math.floor(n / columns));
  for (let c = 0; c < columns; c++) {
    let max = 0;
    const from = c * per;
    const to = Math.min(n, from + per);
    for (let i = from; i < to; i += 4) {
      const v = Math.abs(ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i]);
      if (v > max) max = v;
    }
    out[c] = max;
  }
  const peak = Math.max(0.0001, ...out);
  return out.map((v) => v / peak);
}

/** Onset detection: per-frame low/high energy flux, adaptive threshold
 *  (sensitivity 1..10 lowers it), peak-picking with a 40 ms refractory.
 *  Async and chunked: a whole-song analysis yields to input every few ms,
 *  so a sensitivity drag or a re-slice never freezes the page. */
export async function findOnsets(
  buffer: AudioBuffer,
  sensitivity: number,
  onProgress?: (p: number) => void,
): Promise<Onset[]> {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const n = ch0.length;
  const rate = buffer.sampleRate;
  const hop = 512;
  const win = 1024;
  if (n < win) return [];
  const frames = Math.floor((n - win) / hop);
  const flux = new Float32Array(frames);
  let prevLow = 0;
  let prevHigh = 0;
  let globalMax = 0;
  let due = performance.now() + 12;
  for (let f = 0; f < frames; f++) {
    const from = f * hop;
    let low = 0;
    let high = 0;
    for (let i = from; i < from + win; i++) {
      const s = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      const p = i > 0 ? (ch1 ? (ch0[i - 1] + ch1[i - 1]) * 0.5 : ch0[i - 1]) : 0;
      const hp = s - p; // first difference = crude high band
      low += s * s;
      high += hp * hp;
    }
    low = Math.sqrt(low / win);
    high = Math.sqrt(high / win);
    const fLow = Math.max(0, low - prevLow);
    const fHigh = Math.max(0, high - prevHigh);
    flux[f] = fLow * 0.45 + fHigh * 0.55;
    prevLow = low;
    prevHigh = high;
    if (flux[f] > globalMax) globalMax = flux[f];
    if (f % 48 === 47) {
      onProgress?.((f / frames) * 0.75);
      if (performance.now() >= due) {
        await new Promise<void>((r) => setTimeout(r, 0));
        due = performance.now() + 12;
      }
    }
  }
  if (globalMax <= 0) return [];
  const sens = Math.min(10, Math.max(1, sensitivity));
  const factor = 2.2 - sens * 0.16;
  const minGapFrames = Math.max(1, Math.round((rate * 0.04) / hop));
  const onsets: Onset[] = [];
  let last = -minGapFrames * 2;
  for (let f = 1; f < frames - 1; f++) {
    let local = 0;
    let count = 0;
    for (let j = Math.max(0, f - 8); j <= Math.min(frames - 1, f + 8); j++) {
      local += flux[j];
      count++;
    }
    const thr = (local / count) * (1 + factor) + globalMax * 0.015;
    if (flux[f] > thr && flux[f] >= flux[f - 1] && flux[f] >= flux[f + 1] && f - last >= minGapFrames) {
      onsets.push({ time: refineTime(ch0, ch1, rate, (f * hop + win / 2) / rate), strength: Math.min(1, flux[f] / globalMax) });
      last = f;
    }
    if (f % 512 === 511) {
      onProgress?.(0.75 + (f / frames) * 0.25);
      if (performance.now() >= due) {
        await new Promise<void>((r) => setTimeout(r, 0));
        due = performance.now() + 12;
      }
    }
  }
  return onsets;
}

/** Sample-accurate attack search around a detected flux frame: the frame time
 *  is hop-quantised (~10 ms), which smears inter-onset intervals and the tempo
 *  histogram built on them. Find the first sample near the frame where the
 *  mono mix crosses 35% of the local peak — the physical attack. */
function refineTime(ch0: Float32Array, ch1: Float32Array | null, rate: number, frameTime: number): number {
  const mono = (i: number) => (ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i]);
  const centre = Math.round(frameTime * rate);
  const from = Math.max(0, centre - Math.round(rate * 0.03));
  const to = Math.min(ch0.length - 1, centre + Math.round(rate * 0.02));
  let peak = 0;
  for (let i = from; i <= to; i++) {
    const a = Math.abs(mono(i));
    if (a > peak) peak = a;
  }
  if (peak <= 0.0001) return frameTime;
  const thr = peak * 0.35;
  for (let i = from; i <= to; i++) {
    if (Math.abs(mono(i)) >= thr) return i / rate;
  }
  return frameTime;
}

type Voice = { bucket: Bucket; decay: number };

/** Spectral tilt + decay classification for one onset window. */
function classifyAt(ch0: Float32Array, ch1: Float32Array | null, rate: number, start: number, end: number): Voice {
  const span = Math.max(64, Math.min(end, start + Math.round(rate * 0.3)) - start);
  let lowE = 0;
  let highE = 0;
  let totalE = 0;
  let ma = 0;
  const k = 0.25; // one-pole low-pass split point (~2 kHz at 44.1 kHz)
  for (let i = 0; i < span; i++) {
    const idx = start + i;
    const s = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
    ma += (s - ma) * k;
    lowE += ma * ma;
    highE += (s - ma) * (s - ma);
    totalE += s * s;
  }
  const total = Math.max(1e-9, totalE);
  const lowRatio = lowE / total;
  const highRatio = highE / total;
  // decay: time until the envelope falls under 18% of its peak
  let decay = span / rate;
  let peak = 0;
  const stride = 32;
  const frames: number[] = [];
  for (let i = 0; i < span; i += stride) {
    const idx = start + i;
    const s = Math.abs(ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx]);
    frames.push(s);
    if (s > peak) peak = s;
  }
  const thr = peak * 0.18;
  for (let j = frames.length - 1; j >= 0; j--) {
    if (frames[j] >= thr) {
      decay = (j * stride) / rate;
      break;
    }
  }
  if (decay <= 0.12 && highRatio >= 0.4) return { bucket: "hat", decay };
  if (lowRatio >= 0.7 && decay <= 0.32) return { bucket: "kick", decay };
  if (decay <= 0.3) return { bucket: "snare", decay };
  return { bucket: "other", decay };
}

/** Tempo estimate: histogram of inter-onset intervals folded into 70–180 BPM,
 *  smoothed over ±2 BPM. Confidence = the winning cluster's weight share. */
export function estimateBpm(onsets: Onset[]): { bpm: number | null; rough: boolean } {
  if (onsets.length < 4) return { bpm: null, rough: true };
  const bins = new Map<number, { w: number; sum: number }>();
  for (let i = 1; i < onsets.length; i++) {
    const ioi = onsets[i].time - onsets[i - 1].time;
    if (ioi <= 0.05 || ioi > 2.5) continue;
    let bpm = 60 / ioi;
    while (bpm < 70) bpm *= 2;
    while (bpm > 180) bpm /= 2;
    const key = Math.round(bpm);
    const bin = bins.get(key) ?? { w: 0, sum: 0 };
    bin.w += onsets[i].strength;
    bin.sum += bpm * onsets[i].strength;
    bins.set(key, bin);
  }
  let best = -1;
  let bestW = 0;
  let totalW = 0;
  for (const key of bins.keys()) {
    let w = 0;
    let sum = 0;
    for (let d = -2; d <= 2; d++) {
      const b = bins.get(key + d);
      if (b) {
        w += b.w;
        sum += b.sum;
      }
    }
    totalW += w;
    if (w > bestW) {
      bestW = w;
      best = sum / Math.max(1e-9, w);
    }
  }
  if (best < 0 || totalW <= 0) return { bpm: null, rough: true };
  return { bpm: Math.round(best), rough: bestW / totalW < 0.4 };
}

/** Cut slices, classify them, number them per bucket, estimate the tempo.
 *  Chunked: classifyAt scans up to 300 ms of audio per hit, so a whole
 *  song's kit is built in yielded batches that never block input for long. */
export async function assembleKit(
  buffer: AudioBuffer,
  onsets: Onset[],
  onProgress?: (p: number) => void,
): Promise<Kit> {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const rate = buffer.sampleRate;
  const n = buffer.length;
  const counts: Record<Bucket, number> = { kick: 0, snare: 0, hat: 0, other: 0 };
  const preRoll = Math.round(rate * 0.004);
  const hits: Hit[] = [];
  let due = performance.now() + 12;
  for (let i = 0; i < onsets.length; i++) {
    const o = onsets[i];
    const nextTime = i + 1 < onsets.length ? onsets[i + 1].time : buffer.duration;
    const startSample = Math.max(0, Math.round(o.time * rate) - preRoll);
    const voice = classifyAt(ch0, ch1, rate, startSample, Math.max(startSample + 64, Math.round(nextTime * rate)));
    const maxEnd = Math.min(n, Math.round((o.time + Math.min(1.5, voice.decay + 0.12)) * rate));
    const gapEnd = Math.max(startSample + Math.round(rate * 0.03), Math.round((nextTime - 0.002) * rate));
    const endSample = Math.min(maxEnd, gapEnd, n);
    counts[voice.bucket] += 1;
    hits.push({
      time: o.time,
      strength: o.strength,
      bucket: voice.bucket,
      index: counts[voice.bucket],
      startSample,
      endSample: Math.max(startSample + 1, endSample),
    });
    if (i % 48 === 47) {
      onProgress?.((i + 1) / onsets.length);
      if (performance.now() >= due) {
        await new Promise<void>((r) => setTimeout(r, 0));
        due = performance.now() + 12;
      }
    }
  }
  const { bpm, rough } = estimateBpm(onsets);
  return { hits, bpm, bpmRough: rough };
}

/** 16-bit PCM WAV encoder for one slice of an AudioBuffer. */
export function encodeWav(buffer: AudioBuffer, from: number, to: number): ArrayBuffer {
  const rate = buffer.sampleRate;
  const channels = Math.min(2, buffer.numberOfChannels);
  const start = Math.max(0, Math.min(buffer.length - 1, Math.floor(from)));
  const end = Math.max(start, Math.min(buffer.length, Math.floor(to)));
  const frames = end - start;
  const bytes = frames * channels * 2;
  const out = new ArrayBuffer(44 + bytes);
  const view = new DataView(out);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, bytes, true);
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = start; i < end; i++) {
    for (let c = 0; c < channels; c++) {
      let v = data[c][i] ?? 0;
      v = v < -1 ? -1 : v > 1 ? 1 : v;
      view.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      off += 2;
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

/** Store-only ZIP writer (WAVs are already compressed enough; no deps).
 *  A zero-entry kit still writes a valid, non-empty archive. */
export function buildZip(files: { name: string; data: ArrayBuffer }[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const body = new Uint8Array(file.data);
    const crc = crc32(body);
    const size = body.length;
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 file names
    lv.setUint16(8, 0, true); // stored, not deflated
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    parts.push(local, body);
    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);
    central.push(cen);
    offset += local.length + size;
  }
  let centralSize = 0;
  for (const c of central) centralSize += c.length;
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const c of central) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(end, pos);
  return out.buffer;
}

/** Kit WAV: every slice back to back, in the loop's order — the kit as one
 *  standard PCM WAV file (the reconstructed drum stem; 16-bit on the free
 *  path, 24-bit for the Studio unlock). Downloads itself as <stem>-kit.wav. */
export function downloadKitWav(buffer: AudioBuffer, hits: Hit[], fileName: string, depth: 16 | 24 = 16): void {
  const rate = buffer.sampleRate;
  const channels = Math.min(2, buffer.numberOfChannels);
  const ordered = [...hits].sort((a, b) => a.startSample - b.startSample);
  let frames = 0;
  for (const h of ordered) frames += Math.max(1, h.endSample - h.startSample);
  const bytesPerSample = depth / 8;
  const bytes = frames * channels * bytesPerSample;
  const out = new ArrayBuffer(44 + bytes);
  const view = new DataView(out);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, depth, true);
  writeStr(36, "data");
  view.setUint32(40, bytes, true);
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let off = 44;
  for (const h of ordered) {
    const start = Math.max(0, h.startSample);
    const end = Math.min(buffer.length, Math.max(start + 1, h.endSample));
    for (let i = start; i < end; i++) {
      for (let c = 0; c < channels; c++) {
        let v = data[c][i] ?? 0;
        v = v < -1 ? -1 : v > 1 ? 1 : v;
        if (depth === 24) {
          const val = Math.round(v * 0x7fffff);
          view.setUint8(off, val & 0xff);
          view.setUint8(off + 1, (val >> 8) & 0xff);
          view.setUint8(off + 2, (val >> 16) & 0xff);
          off += 3;
        } else {
          view.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
          off += 2;
        }
      }
    }
  }
  const stem = fileName.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-") || "drumkit";
  const blob = new Blob([out], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${stem}-kit.wav`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
