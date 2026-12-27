// lib/ui-strings.ts — every word the site's own code writes for a visitor
// (tool labels, states, errors, the chrome, the contact form), keyed. Pages
// pass uiStringsFor(language) into client components as props; a client
// component never imports lib/site-config and never hard-codes these words.

export type UiStrings = {
  // chrome
  questions: string;
  skipToContent: string;
  menu: string;
  // tool frame
  toolLabel: string;
  dropTitle: string;
  chooseFile: string;
  formatHint: string;
  changeFile: string;
  addAudio: string;
  addAudioHint: string;
  sliceTransients: string;
  sliceAgain: string;
  slicing: string;
  decoding: string;
  freeHint: string;
  moreOptions: string;
  sensitivity: string;
  sensitivityLow: string;
  sensitivityHigh: string;
  // kit result
  yourKitHint: string;
  kickLabel: string;
  snareLabel: string;
  hatLabel: string;
  otherLabel: string;
  hatsLabel: string;
  oneShots: string;
  kicksWord: string;
  snaresWord: string;
  hatsWord: string;
  othersWord: string;
  playHint: string;
  playBlocked: string;
  bpmLine: string;
  bpmRough: string;
  bpmMissing: string;
  exportZip: string;
  exportWav: string;
  exportHint: string;
  exportEmptyHint: string;
  exportDepth: string;
  depth16: string;
  depth24: string;
  studioGate: string;
  studioUnlockCta: string;
  studioUnlocked: string;
  slicesTitle: string;
  playWord: string;
  stopWord: string;
  // pads
  padPlay: string;
  padStop: string;
  keySet: string;
  keysShow: string;
  keysHide: string;
  keyPrompt: string;
  // stages
  stageDecoding: string;
  stageFinding: string;
  stageSorting: string;
  stageBuilding: string;
  stageReady: string;
  // errors
  errUnsupported: string;
  errDecode: string;
  errEmpty: string;
  errSlice: string;
  // example loop + pad sample downloads
  exampleLoad: string;
  exampleLoading: string;
  exampleResultLabel: string;
  exampleResultIdle: string;
  exampleCredit: string;
  commonsLink: string;
  exampleCreditHref: string;
  padSample: string;
  // contact form
  emailPlaceholder: string;
  messageLabel: string;
  messagePlaceholder: string;
  send: string;
  sending: string;
  statusSent: string;
  statusInvalid: string;
  statusError: string;
};

const en: UiStrings = {
  questions: "Questions about slicing",
  skipToContent: "Skip to content",
  menu: "Menu",
  toolLabel: "Drumkit Clone — turn a drum loop into a playable kit",
  dropTitle: "Drop a drum loop or a whole song",
  chooseFile: "Choose file",
  formatHint: "WAV · MP3 · FLAC · OGG — nothing is uploaded",
  changeFile: "Change file",
  addAudio: "Add audio",
  addAudioHint: "Load a different loop — the kit is rebuilt",
  sliceTransients: "Slice transients",
  sliceAgain: "Slice again",
  slicing: "Slicing…",
  decoding: "Decoding…",
  freeHint: "Free · runs in your browser",
  moreOptions: "More options",
  sensitivity: "Transient sensitivity",
  sensitivityLow: "fewer, cleaner hits",
  sensitivityHigh: "more, closer hits",
  yourKitHint: "Your kit lands here once sliced.",
  kickLabel: "Kick",
  snareLabel: "Snare",
  hatLabel: "Hat",
  otherLabel: "Other",
  hatsLabel: "Hats",
  oneShots: "one-shots",
  kicksWord: "kicks",
  snaresWord: "snares",
  hatsWord: "hats",
  othersWord: "other",
  playHint: "Tap a pad to hear it — its key plays it too.",
  playBlocked: "Audio blocked — click the page, then tap again.",
  bpmLine: "≈ {bpm} BPM (estimated)",
  bpmRough: "a busy loop can land a little off",
  bpmMissing: "tempo unclear — this loop's hits are too uneven to estimate",
  exportZip: "Export kit ZIP",
  exportWav: "Export kit WAV",
  exportHint: "ZIP of category-named WAV one-shots",
  exportEmptyHint: "Nothing sliced yet — raise the sensitivity and slice again.",
  exportDepth: "Export depth",
  depth16: "16-bit",
  depth24: "24-bit Studio",
  studioGate: "24-bit WAV is the Studio unlock — $9 once, yours forever. The free path keeps exporting 16-bit.",
  studioUnlockCta: "Unlock 24-bit WAV — $9 once",
  studioUnlocked: "Studio unlocked — 24-bit WAV is yours.",
  slicesTitle: "All slices",
  playWord: "Play",
  stopWord: "Stop",
  padPlay: "Play {name}",
  padStop: "Stop {name}",
  keySet: "Change the keyboard key for {name}",
  keysShow: "Remap keyboard keys",
  keysHide: "Hide key remapping",
  keyPrompt: "…",
  stageDecoding: "Decoding audio…",
  stageFinding: "Finding hits…",
  stageSorting: "Sorting into kick, snare and hats…",
  stageBuilding: "Building one-shots…",
  stageReady: "Kit ready",
  errUnsupported: "That file type can't be decoded — use WAV, MP3, FLAC or OGG.",
  errDecode: "Couldn't decode that audio — the file may be damaged or empty.",
  errEmpty: "That file holds no audible audio — nothing to slice.",
  errSlice: "Slicing failed on this file — try another one.",
  exampleLoad: "Try an example loop",
  exampleLoading: "Loading the example loop…",
  exampleResultLabel: "Sample result:",
  exampleResultIdle: "run the example and the one-shot counts it produces appear here.",
  exampleCredit: "Example: Casio MT-40 pattern © Maximilian Schönherr, CC BY-SA 4.0 —",
  commonsLink: "Wikimedia Commons",
  exampleCreditHref: "https://commons.wikimedia.org/wiki/File:Casio_MT-40_Drumpattern.mp3",
  padSample: "Download {name} sample (WAV)",
  emailPlaceholder: "you@example.com",
  messageLabel: "Your message",
  messagePlaceholder: "What happened, and what you expected instead",
  send: "Send message",
  sending: "Sending…",
  statusSent: "Thanks — your message is stored. We reply by email.",
  statusInvalid: "Add your email and a short message first.",
  statusError: "That didn't send — please try again.",
};

/** Single-language site (config.language "en", locales []): every language
 *  resolves to the English strings; new locales add their own dictionaries. */
export function uiStringsFor(_language: string): UiStrings {
  return en;
}

/** "{name}" template fill for composed labels (pad names, BPM line). */
export function formatTemplate(tpl: string, values: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_all, key: string) => String(values[key] ?? ""));
}
export const support={email:'Email for a reply',message:'Message',send:'Send message',pending:'Sending…',success:'Message received. Thank you.',failure:'Message not sent. Check your email address and message, then try again.',limit:'Too many messages. Please wait a minute and try again.'};
