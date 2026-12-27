// Service worker: deixa o app abrir sem internet (PWA).
//
// Na primeira visita guarda o app INTEIRO de uma vez (a lista FILES). Cada
// versão tem a sua cópia completa: nunca mistura arquivos novos com velhos.
//   com internet: usa a rede (sempre a versão nova)
//   sem internet, ou internet que não responde: usa a cópia guardada
//
// VERSION e FILES são escritos por "npm run offline" (tools/make-offline.mjs).
// Obs.: dentro do link do claude.ai o service worker é bloqueado; ele só
// funciona quando o app está num endereço próprio (ex.: GitHub Pages).

const VERSION = '01d96cec0782';
const FILES = [
  './',
  'index.html',
  'manifest.json',
  'termos.html',
  'conheca/estilo.css',
  'css/assistant.css',
  'css/four-decks.css',
  'css/icons.css',
  'css/library.css',
  'css/mashup.css',
  'css/practice.css',
  'css/pro.css',
  'css/report.css',
  'css/sampler.css',
  'css/set.css',
  'css/stage.css',
  'css/stems.css',
  'css/style.css',
  'fonts/archivo.woff2',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/analysis-cache.js',
  'js/analysis-jobs.js',
  'js/analysis-worker.js',
  'js/analyzer.js',
  'js/ask.js',
  'js/assistant-help.js',
  'js/assistant-state.js',
  'js/assistant-view.js',
  'js/assistant.js',
  'js/audio-engine.js',
  'js/audio-params.js',
  'js/audio-unlock.js',
  'js/auto-dj-plan.js',
  'js/auto-dj-view.js',
  'js/auto-dj-words.js',
  'js/auto-dj.js',
  'js/auto-transition.js',
  'js/bass-mono.js',
  'js/bass-swap.js',
  'js/beat-align.js',
  'js/beat-fx.js',
  'js/beat-phase.js',
  'js/beatgrid.js',
  'js/bpm-detect.js',
  'js/build-up.js',
  'js/channel-strip.js',
  'js/clock.js',
  'js/compatibility.js',
  'js/cover-art.js',
  'js/crossfader.js',
  'js/cue-bus.js',
  'js/cue-button.js',
  'js/cue-memory.js',
  'js/cue-view.js',
  'js/deck-tools.js',
  'js/deck-tricks.js',
  'js/deck-view.js',
  'js/deck.js',
  'js/demo-run.js',
  'js/demo-songs.js',
  'js/disc-view.js',
  'js/drag-order.js',
  'js/error-log.js',
  'js/extras-page.js',
  'js/extras-view.js',
  'js/feedback.js',
  'js/format.js',
  'js/four-decks.js',
  'js/fx-pad.js',
  'js/fx-presets.js',
  'js/fx-view.js',
  'js/fx-worklet.js',
  'js/gig-check.js',
  'js/grid-memory.js',
  'js/groove.js',
  'js/home-view.js',
  'js/key-detect.js',
  'js/key-names.js',
  'js/key-sheet.js',
  'js/keylock-worklet.js',
  'js/kick-phase.js',
  'js/legal-view.js',
  'js/lesson-checks.js',
  'js/lessons.js',
  'js/library-bar.js',
  'js/library-filter.js',
  'js/library-meta.js',
  'js/library-pick.js',
  'js/library-rows.js',
  'js/library-view.js',
  'js/library.js',
  'js/loudness.js',
  'js/main.js',
  'js/mashup-clip.js',
  'js/mashup-dj.js',
  'js/mashup-mix.js',
  'js/mashup-plan.js',
  'js/mashup-player.js',
  'js/mashup-shows.js',
  'js/mashup-view.js',
  'js/meters.js',
  'js/mix-choice.js',
  'js/mix-preview-card.js',
  'js/mix-preview.js',
  'js/mixer-view.js',
  'js/modes.js',
  'js/night-memory.js',
  'js/now-playing-view.js',
  'js/pad-actions.js',
  'js/pads-view.js',
  'js/phase-meter.js',
  'js/phone-tabs.js',
  'js/phrase-timing.js',
  'js/pitch-view.js',
  'js/play-history.js',
  'js/practice-view.js',
  'js/pro-mix-session.js',
  'js/queue-view.js',
  'js/rehearsal.js',
  'js/report-sheet.js',
  'js/runout-notice.js',
  'js/same-song.js',
  'js/sampler-bank.js',
  'js/sampler-page.js',
  'js/sampler-sheet.js',
  'js/sampler-sounds.js',
  'js/sampler-store.js',
  'js/sampler-timing.js',
  'js/sampler.js',
  'js/scratch-worklet.js',
  'js/scratch.js',
  'js/send-fx.js',
  'js/set-brain.js',
  'js/set-fix.js',
  'js/set-plan.js',
  'js/set-queue.js',
  'js/set-recorder.js',
  'js/set-report.js',
  'js/set-view.js',
  'js/sfx.js',
  'js/song-memory.js',
  'js/song-print.js',
  'js/song-sheet.js',
  'js/song-store.js',
  'js/song-strip.js',
  'js/song-tags.js',
  'js/stage-light.js',
  'js/stem-source.js',
  'js/stem-view.js',
  'js/sync-deck.js',
  'js/taste.js',
  'js/tempo-sync.js',
  'js/tips.js',
  'js/touch-slider.js',
  'js/track-analyzer.js',
  'js/track-features.js',
  'js/track-sections.js',
  'js/trainer.js',
  'js/transition-fx.js',
  'js/transition-marks.js',
  'js/transition-performer.js',
  'js/transition-picture.js',
  'js/transition-planner.js',
  'js/transition-styles.js',
  'js/transition-voices.js',
  'js/voice-chop.js',
  'js/voice-detect.js',
  'js/voice-files.js',
  'js/voice-key.js',
  'js/voice-maker.js',
  'js/voice-model.js',
  'js/voice-regions.js',
  'js/voice-split-worker.js',
  'js/voice-split.js',
  'js/wake-lock.js',
  'js/wav.js',
  'js/wave-zoom.js',
  'js/waveform-data.js',
  'js/waveform-view.js',
];

const PREFIX = 'dj-assistido-';
const CACHE = PREFIX + VERSION;
const SLOW_MS = 5000;     // a página não chegou em 5 s: abre a cópia guardada
let useCopy = false;      // decidido quando a página abre e vale para os arquivos dela

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.mode === 'navigate' ? openPage(request) : openFile(request));
});

async function openPage(request) {
  const copy = await saved(request);
  try {
    const response = await fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(copy ? SLOW_MS : 60000) });
    useCopy = false;
    return response;
  } catch {
    useCopy = Boolean(copy);
    return copy ?? Response.error();
  }
}

async function openFile(request) {
  if (useCopy) return (await saved(request)) ?? fetch(request);
  try {
    // "no-cache": sempre pergunta ao servidor se tem versão nova.
    return await fetch(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' }));
  } catch {
    return (await saved(request)) ?? Response.error();
  }
}

async function saved(request) {
  const cache = await caches.open(CACHE);
  return cache.match(request, { ignoreSearch: true });
}
