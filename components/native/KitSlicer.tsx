"use client";

// KitSlicer — Drumkit Clone's tool. Decode the visitor's audio in their
// browser, find transients, sort them onto kick/snare/hat/other pads, play
// them from memory (pads, keyboard, touch), estimate the loop tempo and
// export the kit as a ZIP of category-named WAV one-shots. The audio never
// leaves the device. The DOM contract: #dkcFile input, the "Slice
// transients" primary, [data-tool][data-state] (sliced when the kit is
// ready), [data-pad] buttons that play, and the "Export kit ZIP" download.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Dropzone, Field, PrimaryAction } from "../Layout";
import {
  assembleKit,
  buildZip,
  computePeaks,
  decodeAudioFile,
  downloadKitWav,
  encodeWav,
  findOnsets,
  type Bucket,
  type Hit,
} from "../../lib/drumkit";
import { formatTemplate, type UiStrings } from "../../lib/ui-strings";
// Report the export itself the moment the visitor presses it: the kit's own
// export report waits 1.2 s for dedup, which a tab closed right after the
// download never reaches, so the record lost every final-download export.
import { track } from "../../lib/shipsite-events";

const PAD_CAP = 12;
const BUCKET_ORDER: Bucket[] = ["kick", "snare", "hat", "other"];
const PLACEHOLDER_BUCKETS: Bucket[] = ["kick", "snare", "hat", "other"];
const BUCKET_KEYS: Record<Bucket, string[]> = {
  kick: ["Space", "B"],
  snare: ["S", "K"],
  hat: ["H", "J", "L", ";"],
  other: ["A", "D", "F", "G"],
};
const ACCEPT = "audio/*,.wav,.mp3,.flac,.ogg,.oga,.m4a,.aac,.aiff,.aif,.opus,.webm";
const EXAMPLE_URL = "/audio/casio-mt40-drumpattern.mp3";
const EXAMPLE_NAME = "casio-mt40-drumpattern.mp3";
const KNOWN_AUDIO = ["wav", "mp3", "flac", "ogg", "oga", "m4a", "aac", "aiff", "aif", "opus", "webm"];

type ToolState = "empty" | "decoding" | "ready" | "working" | "sliced" | "error";
type ErrorKey = "errDecode" | "errEmpty" | "errSlice" | "errUnsupported";
type StageKey = "stageDecoding" | "stageFinding" | "stageSorting" | "stageBuilding" | "stageReady";
type KitState = {
  hits: Hit[];
  bpm: number | null;
  bpmRough: boolean;
  peaks: number[];
  duration: number;
};

function normalizeKey(key: string): string {
  return key === "Space" ? " " : key.toLowerCase();
}

export default function KitSlicer({ strings: t }: { strings: UiStrings }) {
  const [state, setState] = useState<ToolState>("empty");
  const [stageKey, setStageKey] = useState<StageKey | "">("");
  const [progress, setProgress] = useState(0);
  const [errorKey, setErrorKey] = useState<ErrorKey | null>(null);
  const [fileName, setFileName] = useState("");
  const [kit, setKit] = useState<KitState | null>(null);
  const [sens, setSens] = useState(6);
  const [playing, setPlaying] = useState(new Set<number>());
  const [audioBlocked, setAudioBlocked] = useState(false);
  const requestId = useRef(0);
  const [listening, setListening] = useState<number | null>(null);
  const [keysShown, setKeysShown] = useState(false);
  const [overrides, setOverrides] = useState<Map<number, string>>(new Map());
  const [over, setOver] = useState(false);
  const [depth, setDepth] = useState<16 | 24>(16);
  const [studio, setStudio] = useState<{ entitled: boolean; open: boolean }>({ entitled: false, open: false });
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d) setStudio({ entitled: d.entitled === true, open: d.ready === true && d.keysBound === true && d.publicSales !== false }); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const bufferRef = useRef<AudioBuffer | null>(null);
  const kitRef = useRef<KitState | null>(null);
  const stateRef = useRef<ToolState>("empty");
  const sensRef = useRef(6);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourcesRef = useRef<Map<number, AudioBufferSourceNode>>(new Map());
  const flashesRef = useRef<Map<number, number>>(new Map());
  const padElsRef = useRef<Map<number, HTMLElement>>(new Map());
  const fileRef = useRef<HTMLInputElement | null>(null);
  const changeRef = useRef<HTMLInputElement | null>(null);
  const resliceTimer = useRef<number | null>(null);

  useEffect(() => { kitRef.current = kit; }, [kit]);
  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { sensRef.current = sens; }, [sens]);
  useEffect(() => () => {
    ctxRef.current?.close().catch(() => {});
    for (const id of flashesRef.current.values()) window.clearTimeout(id);
    if (resliceTimer.current) window.clearTimeout(resliceTimer.current);
  }, []);

  const labelFor = useCallback((bucket: Bucket) => {
    return bucket === "kick" ? t.kickLabel : bucket === "snare" ? t.snareLabel : bucket === "hat" ? t.hatLabel : t.otherLabel;
  }, [t]);
  const hitName = useCallback((hit: Hit) => `${labelFor(hit.bucket)} ${hit.index}`, [labelFor]);

  // pads: a playable kit balanced across buckets — kicks, snares and hats
  // keep their own pads (evenly spaced through the loop) so the grid rows
  // map to the keyboard's common layout; leftovers fill up to 12. Every
  // slice keeps its own name so pads and the slice list stay the same kit.
  const pads = useMemo<{ hit: Hit; i: number }[]>(() => {
    const current = kit;
    if (!current) return [];
    const withIndex = current.hits.map((hit, i) => ({ hit, i }));
    if (withIndex.length <= PAD_CAP) {
      return withIndex.sort((a, b) => BUCKET_ORDER.indexOf(a.hit.bucket) - BUCKET_ORDER.indexOf(b.hit.bucket) || a.hit.time - b.hit.time);
    }
    const cap: Record<Bucket, number> = { kick: 4, snare: 4, hat: 4, other: 2 };
    const chosen: { hit: Hit; i: number }[] = [];
    const taken = new Set<number>();
    const even = (list: { hit: Hit; i: number }[], n: number) => {
      const out: { hit: Hit; i: number }[] = [];
      for (let k = 0; k < n && list.length > 0; k++) {
        const pick = list[Math.round((k * (list.length - 1)) / Math.max(1, n - 1))];
        if (!taken.has(pick.i)) { taken.add(pick.i); out.push(pick); }
      }
      return out;
    };
    for (const bucket of BUCKET_ORDER) {
      const list = withIndex.filter((x) => x.hit.bucket === bucket).sort((a, b) => a.hit.time - b.hit.time);
      chosen.push(...even(list, Math.min(cap[bucket], list.length)));
    }
    if (chosen.length < PAD_CAP) {
      const rest = withIndex.filter((x) => !taken.has(x.i)).sort((a, b) => a.hit.time - b.hit.time);
      chosen.push(...even(rest, PAD_CAP - chosen.length));
    }
    return chosen.sort((a, b) => BUCKET_ORDER.indexOf(a.hit.bucket) - BUCKET_ORDER.indexOf(b.hit.bucket) || a.hit.time - b.hit.time);
  }, [kit]);
  const padKeys = useMemo(() => {
    const keys = new Map<number,string>();
    const spare = [...'QWERTYUIOPZXCVNM'];
    for (const {i, hit} of pads) {
      const preferred = BUCKET_KEYS[hit.bucket].find(k=> !Array.from(keys.values()).includes(k));
      keys.set(i, preferred ?? spare.shift()!);
    }
    overrides.forEach((key,i)=>keys.set(i,key));
    return keys;
  }, [pads,overrides]);


  // ── audio: one shared context, one source per hit, instant start ──
  const ensureCtx = useCallback((): AudioContext => {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    return ctxRef.current;
  }, []);

  // The browser may start the context suspended (autoplay policy, headless,
  // tab restored in the background). Wake it on the first gesture anywhere, so
  // the first pad tap already has a running context to play into.
  useEffect(() => {
    const wake = () => {
      const ctx = ctxRef.current;
      if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
    };
    document.addEventListener("pointerdown", wake);
    return () => document.removeEventListener("pointerdown", wake);
  }, []);

  const stopHit = useCallback((i: number) => {
    const src = sourcesRef.current.get(i);
    if (src) {
      try { src.stop(); } catch { /* already ended */ }
      sourcesRef.current.delete(i);
    }
    setPlaying(new Set(sourcesRef.current.keys()));
  }, []);

  const playHit = useCallback(async (i: number) => {
    const buffer = bufferRef.current;
    const hit = kitRef.current?.hits[i];
    if (!buffer || !hit) return;
    const ctx = ensureCtx();
    // autoplay policy: the context may sit suspended until a real user gesture
    // resumes it — wait for it to actually run, or say why nothing can play
    if (ctx.state !== "running") {
      try { await ctx.resume(); } catch { /* resume may reject without a gesture */ }
    }
    if (ctx.state !== "running") {
      setAudioBlocked(true);
      return;
    }
    setAudioBlocked(false);
    const src = sourcesRef.current.get(i);
    if (src) { try { src.stop(); } catch { /* already ended */ } }
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.9;
    node.connect(gain);
    gain.connect(ctx.destination);
    const from = hit.startSample / buffer.sampleRate;
    const dur = Math.max(0.01, (hit.endSample - hit.startSample) / buffer.sampleRate);
    node.start(0, from, dur);
    sourcesRef.current.set(i, node);
    node.onended = () => {
      if (sourcesRef.current.get(i) === node) sourcesRef.current.delete(i);
      setPlaying(new Set(sourcesRef.current.keys()));
    };
    setPlaying(new Set(sourcesRef.current.keys()));
    // every hit answers with the pad flash (150–250ms scale + key shine)
    const el = padElsRef.current.get(i);
    if (el) {
      el.classList.remove("play");
      void el.offsetWidth;
      el.classList.add("play");
      const prev = flashesRef.current.get(i);
      if (prev) window.clearTimeout(prev);
      flashesRef.current.set(i, window.setTimeout(() => el.classList.remove("play"), 220));
    }
  }, [ensureCtx]);

  const toggleHit = useCallback((i: number) => {
    if (playing.has(i)) stopHit(i);
    else void playHit(i);
  }, [playing, playHit, stopHit]);

  // ── slicing ──
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const runSlice = useCallback(async (keepKit = false) => {
    const buffer = bufferRef.current;
    if (!buffer) return;
    const token = ++requestId.current;
    for (const src of sourcesRef.current.values()) src.stop();
    sourcesRef.current.clear();
    setListening(null);
    // a re-slice keeps the old kit on screen (and exportable) until the new one lands
    if (!keepKit) {
      setKit(null);
      kitRef.current = null;
    }
    setState("working");
    setErrorKey(null);
    setProgress(6);
    setStageKey("stageFinding");
    await frame();
      if (token !== requestId.current) return;
    let hits: Hit[] = [];
    let bpm: number | null = null;
    let bpmRough = true;
    try {
      const onsets = await findOnsets(buffer, sensRef.current, (p) => setProgress(6 + Math.round(p * 32)));
      setProgress(42);
      await frame();
      if (token !== requestId.current) return;
      setStageKey("stageSorting");
      const assembled = await assembleKit(buffer, onsets, (p) => setProgress(42 + Math.round(p * 32)));
      hits = assembled.hits;
      bpm = assembled.bpm;
      bpmRough = assembled.bpmRough;
      setProgress(74);
      await frame();
      if (token !== requestId.current) return;
      setStageKey("stageBuilding");
      if (!hits.length) {
        setErrorKey("errEmpty");
        setState("error");
        return;
      }
      const peaks = computePeaks(buffer);
      const next: KitState = { hits, bpm, bpmRough, peaks, duration: buffer.duration };
      setKit(next);
      kitRef.current = next;
      setOverrides(new Map());
      setPlaying(new Set());
      sourcesRef.current.clear();
      setProgress(100);
      setStageKey("stageReady");
      setState("sliced");
    } catch {
      setState("error");
      setErrorKey("errSlice");
      setStageKey("");
      setProgress(0);
    }
  }, []);

  const onSens = useCallback((value: number) => {
    setSens(value);
    sensRef.current = value;
    if (stateRef.current === "sliced") {
      if (resliceTimer.current) window.clearTimeout(resliceTimer.current);
      resliceTimer.current = window.setTimeout(() => { void runSlice(true); }, 300);
    }
  }, [runSlice]);

  // ── example: a real CC BY-SA drum loop (Casio MT-40 pattern, recorded by
  // Maximilian Schönherr on Wikimedia Commons), fetched from the site and
  // sliced exactly like a visitor's file ──
  const loadExample = useCallback(async () => {
    if (stateRef.current === "decoding" || stateRef.current === "working") return;
    const token = ++requestId.current;
    setState("decoding");
    setStageKey("stageDecoding");
    setErrorKey(null);
    setProgress(4);
    try {
      const res = await fetch(EXAMPLE_URL);
      if (!res.ok) throw new Error(String(res.status));
      const raw = await res.blob();
      const file = new File([raw], EXAMPLE_NAME, { type: "audio/mpeg" });
      if (fileRef.current) {
        const dt = new DataTransfer();
        dt.items.add(file);
        fileRef.current.files = dt.files;
      }
      setFileName(EXAMPLE_NAME);
      if (token !== requestId.current) return;
      const buffer = await decodeAudioFile(await file.arrayBuffer());
      if (token !== requestId.current) return;
      bufferRef.current = buffer;
      await runSlice(true);
    } catch {
      if (token !== requestId.current) return;
      setState("error");
      setErrorKey("errDecode");
      setStageKey("");
      setProgress(0);
    }
  }, [runSlice]);

  const onFile = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    const token = ++requestId.current;
    if (resliceTimer.current) window.clearTimeout(resliceTimer.current);
    for (const src of sourcesRef.current.values()) src.stop();
    setListening(null);
    bufferRef.current = null;
    setErrorKey(null);
    setKit(null);
    kitRef.current = null;
    setOverrides(new Map());
    setPlaying(new Set());
    sourcesRef.current.clear();
    setAudioBlocked(false);
    setFileName(file.name);
    setState("decoding");
    setStageKey("stageDecoding");
    setProgress(20);
    try {
      const data = await file.arrayBuffer();
      if (token !== requestId.current) return;
      setProgress(35);
      const buffer = await decodeAudioFile(data);
      if (token !== requestId.current) return;
      if (buffer.length < 1 || buffer.duration < 0.01) throw new Error("empty");
      bufferRef.current = buffer;
      setProgress(100);
      setStageKey("");
      setState("ready");
    } catch {
      if (token !== requestId.current) return;
      bufferRef.current = null;
      setProgress(0);
      setStageKey("");
      setState("error");
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      setErrorKey(KNOWN_AUDIO.includes(ext) ? "errDecode" : "errUnsupported");
    }
  }, []);

  const exportZip = useCallback(() => {
    const buffer = bufferRef.current;
    const current = kitRef.current;
    if (!buffer || !current) return;
    const files = current.hits.map((hit) => ({
      name: `${hit.bucket}-${String(hit.index).padStart(2, "0")}.wav`,
      data: encodeWav(buffer, hit.startSample, hit.endSample),
    }));
    const blob = new Blob([buildZip(files)], { type: "application/zip" });
    track("export", { format: "zip" });
    const base = (fileName || "loop").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-").slice(0, 40) || "loop";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${base}-kit.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, [fileName]);

  // ── keyboard: common sampler layout (kick=Space/B, snare=S/K, hats in a
  // row), every pad's key remappable from its own badge ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const current = kitRef.current;
      if (!current) return;
      if (listening !== null) {
        if (e.key === "Escape") { setListening(null); return; }
        if (e.key.length === 1) {
          const key = e.key === " " ? "Space" : e.key.toUpperCase();
          setOverrides((prev) => {
            const next = new Map(prev);
            for (const [i, existing] of padKeys) {
              if (existing === key && i !== listening) next.set(i, padKeys.get(listening)!);
            }
            next.set(listening, key);
            return next;
          });
          setListening(null);
          e.preventDefault();
        }
        return;
      }
      const active = el;
      if (active && active.tagName === "BUTTON" && e.key === "Enter") return;
      // Kit built: Space plays the kick pad instead of re-triggering the focused slice button.
      if (active && active.tagName === "BUTTON" && e.key === " ") {
        if (stateRef.current !== "sliced") return;
        active.blur();
      }
      const padsNow = pads;
      if (padsNow.length === 0) return;
      const norm = normalizeKey(e.key);
      if (!norm) return;
      const hit = padsNow.find((h) => normalizeKey(padKeys.get(h.i)!) === norm);
      if (hit) {
        e.preventDefault();
        const i = hit.i;
        if (i >= 0) toggleHit(i);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listening, pads, padKeys, toggleHit]);

  const wavePath = useMemo(() => {
    if (!kit || kit.peaks.length === 0) return "";
    const cols = kit.peaks.length;
    const mid = 60;
    const half = 52;
    let d = "";
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1)) * 1000;
      const amp = Math.max(1.2, kit.peaks[c] * half);
      d += `M${x.toFixed(1)} ${(mid - amp).toFixed(1)}V${(mid + amp).toFixed(1)}`;
    }
    return d;
  }, [kit]);

  const counts = useMemo(() => {
    const base: Record<Bucket, number> = { kick: 0, snare: 0, hat: 0, other: 0 };
    for (const hit of kit?.hits ?? []) base[hit.bucket] += 1;
    return base;
  }, [kit]);

  const summary = kit
    ? `${kit.hits.length} ${t.oneShots} — ${counts.kick} ${t.kicksWord}, ${counts.snare} ${t.snaresWord}, ${counts.hat} ${t.hatsWord}, ${counts.other} ${t.othersWord} · ${t.playHint}`
    : "";
  const bpmLine = kit
    ? kit.bpm
      ? kit.bpmRough
        ? `${formatTemplate(t.bpmLine, { bpm: kit.bpm })} — ${t.bpmRough}`
        : formatTemplate(t.bpmLine, { bpm: kit.bpm })
      : t.bpmMissing
    : "";

  const primaryLabel = state === "empty" || (state === "error" && !bufferRef.current) ? t.addAudio : state === "decoding" ? t.decoding : state === "working" ? t.slicing : state === "sliced" ? t.sliceAgain : t.sliceTransients;
  // actionable: a decoded buffer waiting to be sliced, a slice to redo, or a retry after an error
  const primaryReady = state === "ready" || state === "sliced" || (state === "error" && !!bufferRef.current);
  const busy = state === "decoding" || state === "working";

  const onPickFile = (file: File | null | undefined) => {
    void onFile(file);
  };

  const resetInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    onPickFile(file);
  };

  return (
    <div data-capability="kit-slicer" data-operation="tool-spec" data-state={state === "sliced" ? "success" : state} data-error={errorKey ?? undefined}><section
      aria-label={t.toolLabel}
      className="ss-tool"
      data-tool="kit-slicer"


      data-state={state}
      data-error={state === "error" ? errorKey ?? "errSlice" : undefined}
    >
      <div className="ss-tool-body" data-split="">
        <div
          className="ss-tool-part"
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            onPickFile(e.dataTransfer.files?.[0]);
          }}
        >
          <Dropzone
            choose={t.chooseFile}
            over={over}
            file={
              <input
                ref={fileRef}
                id="dkcFile"
                name="dkcfile" data-tool-input="dkcfile"
                type="file"
                accept={ACCEPT}
                className="ss-hidden-file"
                data-primary-upload=""
                onChange={resetInput}
              />
            }
          >
            <svg className="ss-drop-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M12 3v10m0-10 4 4m-4-4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <strong className="ss-drop-title">{t.dropTitle}</strong>
            <span className="hint">{t.formatHint}</span>
          </Dropzone>
          <input ref={changeRef} id="dkcChangeFile" type="file" accept={ACCEPT} className="ss-hidden-file" aria-hidden="true" tabIndex={-1} onChange={resetInput} />
          <div className="ss-filebar">
            <span className="ss-filename">{fileName}</span>
            <button type="button" className="ss-quiet" onClick={() => changeRef.current?.click()}>{t.changeFile}</button>
          </div>
          {state === "empty" && (
            <button type="button" className="ss-quiet ss-example" data-shipsite-example="" onClick={() => void loadExample()}>{t.exampleLoad}</button>
          )}
          <div className="ss-wave" aria-hidden="true">
            {kit ? (
              <svg viewBox="0 0 1000 120" preserveAspectRatio="none">
                <path className="wline" d={wavePath} fill="none" vectorEffect="non-scaling-stroke" />
                {kit.hits.map((hit, i) => {
                  const x = Math.min(999, Math.max(1, (hit.time / Math.max(0.001, kit.duration)) * 1000));
                  return (
                    <line
                      key={`${hit.bucket}-${hit.index}-${i}`}
                      className="hit"
                      x1={x}
                      x2={x}
                      y1={10}
                      y2={110}
                      vectorEffect="non-scaling-stroke"
                      style={{ transitionDelay: `${Math.min(i * 30, 900)}ms` }}
                    />
                  );
                })}
              </svg>
            ) : null}
            <div className="phead" />
          </div>
          <div className="ss-stageline">
            <span className="ss-stage">{stageKey ? t[stageKey] : ""}</span>
            <div className="ss-progress" role="progressbar" aria-label="Slicing progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
              <i style={{ width: `${progress}%` }} />
            </div>
          </div>
          <p className="ss-error" role="alert">{errorKey ? t[errorKey] : ""}</p>
          <div className="ss-tool-foot">
            <PrimaryAction
              className="ss-slice" data-jtbd-action="slice"
              aria-disabled={!primaryReady}
              aria-busy={busy || undefined}
              onClick={() => {
                if (primaryReady) void runSlice();
                else if (!busy) fileRef.current?.click();
              }}
            >
              {primaryLabel}
            </PrimaryAction>
            <span className="hint">{t.freeHint}</span>
          </div>
        </div>
        <div className="ss-tool-part">
          <div className="ss-padbar">
            <button
              type="button"
              className="ss-quiet ss-keys-toggle"
              aria-expanded={keysShown}
              onClick={() => setKeysShown((v) => !v)}
            >
              {keysShown ? t.keysHide : t.keysShow}
            </button>
          </div>
          <div className="ss-pads" role="group" aria-label="Pad kit">
            {pads.length === 0
              ? PLACEHOLDER_BUCKETS.map((bucket) => (
                  <div className="ss-padcell" key={bucket}>
                    <span className="ss-pad-label">
                      {bucket === "kick" ? t.kickLabel : bucket === "snare" ? t.snareLabel : bucket === "hat" ? t.hatsLabel : t.otherLabel}
                    </span>
                  </div>
                ))
              : pads.map(({ hit, i }) => {
                  const name = hitName(hit);
                  const isPlaying = playing.has(i);
                  return (
                    <div className="ss-padcell" key={`${hit.bucket}-${hit.index}`}>
                      <button
                        type="button"
                        className={`ss-pad${isPlaying ? " play" : ""}`}
                        data-pad=""
                        data-bucket={hit.bucket}
                        style={{ "--bucket": `var(--kit-${hit.bucket})` } as CSSProperties}
                        aria-pressed={isPlaying}
                        aria-label={isPlaying ? formatTemplate(t.padStop, { name }) : formatTemplate(t.padPlay, { name })}
                        title={audioBlocked ? t.playBlocked : undefined}
                        onClick={() => toggleHit(i)}
                        ref={(el) => {
                          if (el) padElsRef.current.set(i, el);
                          else padElsRef.current.delete(i);
                        }}
                      >
                        {name}
                      </button>
                      {keysShown && (
                      <button
                        type="button"
                        className="keybtn"
                        data-listening={listening === i ? "" : undefined}
                        aria-label={formatTemplate(t.keySet, { name })}
                        onClick={() => setListening(listening === i ? null : i)}
                      >
                        {listening === i ? t.keyPrompt : padKeys.get(i)}
                      </button>
                      )}
                    </div>
                  );
                })}
          </div>
          <p className="ss-kithint" role="status">{audioBlocked ? t.playBlocked : t.yourKitHint}</p>
          <div className="ss-resulton" data-tool-output="" aria-live="polite">
            <p className="hint">{summary}</p>
            <p className="ss-bpm">{bpmLine}</p>
          <p className="hint ss-slices-title">{t.slicesTitle}</p>
            <ul className="ss-slices">
              {(kit?.hits ?? []).map((hit, i) => {
                const name = hitName(hit);
                const isPlaying = playing.has(i);
                return (
                  <li key={`${hit.bucket}-${hit.index}`}>
                    <button
                      type="button"
                      className="ss-slice-row"
                      data-bucket={hit.bucket}
                      style={{ "--bucket": `var(--kit-${hit.bucket})` } as CSSProperties}
                      aria-pressed={isPlaying}
                      aria-label={isPlaying ? formatTemplate(t.padStop, { name }) : formatTemplate(t.padPlay, { name })}
                      onClick={() => toggleHit(i)}
                    >
                      <span className="ss-slice-dot" aria-hidden="true" />
                      <span className="ss-slice-name">{name}</span>
                      <span className="ss-slice-meta">
                        {hit.time.toFixed(1)}s · {Math.max(1, Math.round(((hit.endSample - hit.startSample) / (bufferRef.current?.sampleRate ?? 44100)) * 1000))} ms
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="ss-more-actions">
              <button type="button" className="ss-quiet" onClick={() => fileRef.current?.click()}>{t.addAudio}</button>
              <span className="hint">{t.addAudioHint}</span>
            </p>
          </div>
          <div className="ss-tool-foot ss-export-foot">
            <div className="ss-export-buttons">
              <button type="button" className="ss-primary ss-export" data-export="zip" data-shipsite-export="zip" disabled={!kit || kit.hits.length === 0} onClick={exportZip}>
                {t.exportZip}
              </button>
              <button type="button" className="ss-primary ss-export ss-export-wav" data-export="wav" data-shipsite-export="wav" disabled={!kit || kit.hits.length === 0}
                onClick={() => {
                  const b = bufferRef.current;
                  if (!b || !kit) return;
                  if (depth === 24 && !studio.entitled) { track("paywall_shown"); return; }
                  track("export", { format: "wav", depth });
                  downloadKitWav(b, kit.hits, fileName, depth);
                }}>
                {t.exportWav}
              </button>
              {studio.open ? (
                <Field label={t.exportDepth} htmlFor="export-depth">
                  <select id="export-depth" value={depth} onChange={(e) => setDepth(e.target.value === "24" ? 24 : 16)}>
                    <option value="16">{t.depth16}</option>
                    <option value="24">{t.depth24}</option>
                  </select>
                </Field>
              ) : null}
            </div>
            {depth === 24 && !studio.entitled ? (
              <p className="hint" role="status">
                {t.studioGate}
                {studio.open ? <> <a href="/api/pay/checkout?plan=studio">{t.studioUnlockCta}</a></> : null}
              </p>
            ) : depth === 24 && studio.entitled ? (
              <p className="hint">{t.studioUnlocked}</p>
            ) : (
              <span className="hint">{kit && kit.hits.length === 0 ? t.exportEmptyHint : t.exportHint}</span>
            )}
          </div>
        </div>
      </div>
      <details className="ss-tool-more">
        <summary>{t.moreOptions}</summary>
        <Field label={t.sensitivity} htmlFor="sens" value={String(sens)}>
          <input
            id="sens"
            name="sens"
            type="range"
            min={1}
            max={10}
            step={1}
            value={sens}
            disabled={state === "decoding"}
            onChange={(e) => onSens(Number(e.target.value))}
            aria-valuetext={`${sens} of 10`}
          />
        </Field>
        <p className="hint">{t.sensitivityLow} · {t.sensitivityHigh}</p>
      </details>
    </section></div>
  );
}
