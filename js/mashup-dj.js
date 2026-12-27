// O diretor do mashup (Auto DJ Pro): enquanto o Auto DJ cuida do A e do B, ele traz
// convidadas nos decks C e D e monta os shows no meio da música.
//
// Um show passa por: escolher (quem combina) → abrir → separar as vozes → esperar a
// frase → no ar. Se algo não ficar pronto a tempo, fica para a frase seguinte: a
// música da casa nunca espera nem falha por causa dele.
//
// Convidada é sempre uma música que ainda NÃO tocou hoje (a lista vem do Auto DJ, que
// já passa pelo porteiro). A preferida é a próxima da fila: vira um anúncio dela.

import { alignShift } from './beat-align.js';
import { isDemo } from './demo-songs.js';
import { cutClip, openSong } from './mashup-clip.js';
import { balance, listener, loudnessOf } from './mashup-mix.js';
import { clipRange, clipStarts, hostStart, pairing } from './mashup-plan.js';
import { endShow, playShow } from './mashup-player.js';
import { ENDING, LEVELS, SHOWS, guestShare, hostSplits, recast, rolesOf } from './mashup-shows.js';
import { isSameSong, songIdentity } from './same-song.js';
import { VoiceMaker } from './voice-maker.js';
import { PIECE } from './voice-split.js';

const KEY = 'dj-mashup';
const PACE_KEY = 'dj-mashup-ritmo';
const ARM_SECONDS = 1.5;         // agenda o show faltando isto
const EXIT_MARGIN_BEATS = 8;     // acaba pelo menos isto antes da transição
const DRIFT_SECONDS = 0.06;      // a música da casa saiu do lugar (pulou, freou): encerra
const TRIES = 4;                 // quantas convidadas tenta abrir por música
const MOST_VISITS = 2;           // por festa, para a convidada não virar música repetida
const FIRST_GUESS = 4.5;          // segundos para separar um pedaço, até medir neste aparelho
const WARM_KIND = 'talk';         // a convidada adiantada é escolhida como se fosse para este
const MIN_GUEST = 0.25;          // a convidada canta pelo menos isto do show
const SLACK = 1.2;               // as transições também usam os mesmos Workers
const LONGEST = Math.max(...Object.values(SHOWS).map((show) => show.beats));
const ROLE_DECK = { guest: 0, third: 1 };

export class MashupDj {
  // env: { ctx, autoDj, decks: [C, D], fxOf(deck), maker (VoiceMaker), voices, entryOf(deck), gridOf(id), onMessage }
  constructor(env, storage = safeStorage()) {
    this.env = env;
    this.storage = storage;
    this.level = LEVELS.find((l) => l.id === storage?.getItem(KEY)) ?? LEVELS[0];
    this.phase = 'idle';       // 'idle' | 'opening' | 'splitting' | 'live'
    this.show = null;          // o show em preparo ou no ar
    this.host = null;          // a música da casa de agora (deck)
    this.visits = new Map();   // id → pedaços que ela já emprestou hoje (s)
    this.lastKind = null;
    this.wanted = false;       // você pediu um agora
    this.note = '';            // por que não tem show, em palavras
    this.warm = null;          // convidada já separada para a PRÓXIMA música: { entry, clip, start, … }
    this.ticket = 0;           // muda ao desistir: o que estava abrindo é ignorado
    this.#newHost(null);
  }

  get isOn() { return this.level.id !== 'off'; }
  get isLive() { return this.phase === 'live'; }
  // Em que tempo do show estamos (antes de começar é negativo).
  get beat() { return this.show?.run ? (this.env.ctx.currentTime - this.show.run.startTime) / this.show.run.beatClock : null; }

  setLevel(id) {
    this.level = LEVELS.find((l) => l.id === id) ?? LEVELS[0];
    try { this.storage?.setItem(KEY, this.level.id); } catch { /* sem espaço: vale só agora */ }
    this.count = 0;
    this.tries = 0;
    this.env.maker.calmHands = this.isOn ? Math.min(2, VoiceMaker.spareHands()) : 1;
    if (!this.isOn) { this.cancel(); this.#coolDown(); }
    else if (!this.env.voices.enabled) this.env.autoDj.setVoices(true);   // sem voz separada não há mashup
    if (this.phase !== 'live') this.#drop();
  }

  // Segundos para separar um pedaço neste aparelho (lembra da última vez).
  get pace() {
    const { maker } = this.env;
    const known = maker.pieceSeconds ?? (Number(this.storage?.getItem(PACE_KEY)) || FIRST_GUESS);
    return known / maker.calmHands;
  }

  // "Fazer um agora": o próximo que couber, sem esperar o intervalo.
  now() {
    if (!this.isOn) this.setLevel('strong');
    this.wanted = true;
    this.tries = 0;
  }

  // Festa nova: as convidadas voltam a valer.
  forget() { this.visits.clear(); }

  // Enquanto o show existe, a velocidade da casa não pode andar.
  holds(deck) { return this.phase === 'live' && this.show.cast.host.deck === deck; }

  // O Auto DJ vai agendar uma troca para "startTime": o show sai da frente.
  clear(startTime) {
    if (this.phase === 'live' ? this.show.run.endTime > startTime - 0.05 : this.phase !== 'idle') this.cancel();
  }

  cancel() {
    if (this.phase === 'live') {
      endShow(this.env.ctx, this.show.cast, this.show.run.chops);
      this.emptyAt = this.env.ctx.currentTime + 0.3;
      this.freeFrom = this.host?.position ?? 0;
    }
    this.#drop();
  }

  tick() {
    const { autoDj, ctx } = this.env;
    if (this.emptyAt && ctx.currentTime > this.emptyAt) this.#emptyDecks();
    const host = autoDj.enabled ? autoDj.current : null;
    if (this.phase === 'live') { this.#watch(host); return; }
    if (!this.isOn || !host?.isPlaying || autoDj.isMixing || autoDj.transition) {
      if (this.phase !== 'idle') this.#drop();
      return;
    }
    if (this.host !== host || this.hostBuffer !== host.buffer) this.#newHost(host);
    if (this.phase === 'splitting') this.#whenReady(host);
    else if (this.phase === 'idle' && !this.emptyAt) { this.#consider(host); this.#warmUp(); }
  }

  // --- internos ---

  #newHost(host) {
    this.#drop();
    this.host = host;
    this.hostBuffer = host?.buffer ?? null;
    this.count = 0;            // shows nesta música
    this.tries = 0;
    this.badGuests = null;     // as que não serviram para esta música
    this.freeFrom = null;      // a partir de onde pode começar o próximo (s da música)
    this.note = '';
  }

  // Guarda a velocidade deste aparelho, para a próxima festa já começar sabendo.
  #savePace() {
    const { pieceSeconds } = this.env.maker;
    if (!pieceSeconds) return;
    try { this.storage?.setItem(PACE_KEY, String(pieceSeconds)); } catch { /* sem espaço */ }
  }

  #drop() {
    this.#savePace();
    if (this.phase === 'splitting') this.env.maker.forgetSoon();
    this.ticket += 1;
    this.phase = 'idle';
    this.show = null;
  }

  #emptyDecks() {
    this.emptyAt = 0;
    for (const deck of this.env.decks) deck.unload();
  }

  // Adianta o trabalho: enquanto esta música toca, já separa quem vai conversar com a
  // PRÓXIMA. É a que vem depois dela na fila (ou a primeira que combinar).
  async #warmUp() {
    const { autoDj, maker, ctx, gridOf } = this.env;
    const [next, ...later] = autoDj.upcoming().map((o) => o.entry);
    if (!next || this.isWarming || maker.running.size || this.phase !== 'idle') return;
    if (this.warm && (this.warm.entry === next || later.includes(this.warm.entry))) return;
    this.#coolDown();
    const facts = { bpm: next.summary.bpm, key: next.summary.keyIn ?? next.summary.key, semitones: 0 };
    const pick = later.map((entry) => ({ entry, ...pairing(facts, songOf(entry)) }))
      .find(({ entry, rate }) => rate && this.#canVisit(entry));
    if (!pick) return;
    this.isWarming = true;
    try {
      const song = await openSong(pick.entry, ctx, { fixedGrid: gridOf(pick.entry.id) });
      const [best] = song.grid ? clipStarts(WARM_KIND, 'guest', song, pick.rate, 60 / facts.bpm, this.visits.get(pick.entry.id)) : [];
      if (!best) { this.#refuse(pick.entry); return; }
      this.warm = this.#makeClip(pick, song, best.start, 60 / facts.bpm);
      if (this.isOn) maker.prepare(this.warm.clip.buffer, 0, this.#clipEnd(WARM_KIND, this.warm));
    } catch (error) {
      console.warn('Mashup: não deu para adiantar a convidada', error);
      this.#refuse(pick.entry);
    } finally { this.isWarming = false; }
  }

  #coolDown() {
    if (this.warm) this.env.maker.cancel(this.warm.clip.buffer);
    this.warm = null;
  }

  #canVisit(entry) {
    return !isDemo(entry.file?.name) && (this.visits.get(entry.id)?.length ?? 0) < MOST_VISITS && !this.badGuests?.has(entry.id);
  }

  // Até onde o show pode ir (s da música da casa), ou null = ainda não sei.
  #limit(host) {
    const { preview, held } = this.env.autoDj;
    if (held) return host.duration - 2;
    return preview ? preview.musicStart - EXIT_MARGIN_BEATS * host.grid.period : null;
  }

  #hostFacts(host) {
    const summary = this.env.entryOf(host)?.summary;
    return {
      bpm: host.currentBpm, key: summary?.keyIn ?? summary?.key, semitones: host.pitchSemitones,
      grid: host.grid, sections: host.sections, regions: host.voice?.regions, duration: host.duration,
    };
  }

  // De onde o próximo show pode começar.
  #earliest(host) {
    const { autoDj } = this.env;
    const beat = host.grid.period;
    if (this.wanted) return host.position;
    return this.freeFrom != null ? this.freeFrom + this.level.gap * beat : autoDj.enteredAt + this.level.first * beat;
  }

  #consider(host) {
    const { voices, maker } = this.env;
    if (!voices.enabled) { this.note = 'Ligue a "Voz separada nas trocas" nos ajustes finos.'; return; }
    if (maker.broken) { this.note = 'Este aparelho não conseguiu separar a voz.'; return; }
    if (!host.grid || !host.voice) { this.note = host.grid ? 'Procurando a voz desta música…' : 'Esta música não tem batida clara.'; return; }
    if (this.count >= this.level.most && !this.wanted) { this.note = 'O próximo vem na próxima música.'; return; }
    if (this.tries >= TRIES) { this.wanted = false; this.note = this.note || 'Nenhuma das próximas conversa com esta.'; return; }
    const limit = this.#limit(host);
    if (limit === null) { this.note = 'Esperando a próxima música…'; return; }
    const facts = this.#hostFacts(host);
    const from = Math.max(this.#earliest(host), host.position + ARM_SECONDS * host.rate);
    const shortest = Math.min(...this.level.kinds.map((kind) => SHOWS[kind].beats)) * host.grid.period;
    if (from + shortest > limit) { this.wanted = false; this.note = 'Não cabe outro antes da troca: o próximo vem na próxima música.'; return; }
    const guests = this.#guests(facts);
    if (!guests.length) { this.wanted = false; this.note = 'Nenhuma das próximas conversa com esta: BPM ou tom longe demais.'; return; }
    this.#open(host, facts, guests);
  }

  // As que combinam, melhor primeiro: [{ entry, rate, shift, score }].
  #guests(facts) {
    const { autoDj, entryOf } = this.env;
    const list = autoDj.upcoming().map((o) => o.entry);
    const home = songIdentity(entryOf(this.host));
    return [...new Set([...list, ...autoDj.candidates().slice(0, 12).map((o) => o.entry)])]
      .filter((entry) => this.#canVisit(entry))
      .filter((entry) => !isSameSong(songIdentity(entry), home))
      .map((entry) => {
        const pair = pairing(facts, songOf(entry), { isNext: entry === list[0] });
        const warm = this.warm?.entry === entry ? 2 : 1;   // já está pronta: passa na frente
        return pair && { entry, ...pair, score: pair.score * warm * 0.75 ** (this.visits.get(entry.id)?.length ?? 0) };
      })
      .filter(Boolean).sort((a, b) => b.score - a.score);
  }

  async #open(host, facts, guests) {
    this.phase = 'opening';
    this.tries += 1;
    this.note = 'Escolhendo quem conversa com esta…';
    const ticket = this.ticket;
    const isStale = () => ticket !== this.ticket;
    try {
      const guest = guests[0];
      const song = await this.#openSong(guest.entry);
      if (isStale()) return;
      const warm = this.warm?.entry === guest.entry ? this.warm : null;
      const choice = this.#choose(host, facts, guest, song, guests.length > 1, warm);
      if (choice === null) { if (warm) this.#coolDown(); this.#refuse(guest.entry); this.phase = 'idle'; return; }
      if (choice === 'late') { this.note = 'Não dá tempo de montar um show bom antes da troca: o próximo vem na próxima música.'; this.wanted = false; this.tries = TRIES; this.phase = 'idle'; return; }
      const cast = { host: { deck: host }, guest: warm ?? this.#makeClip(guest, song, choice.start, facts.grid.period / host.rate) };
      if (warm) this.warm = null;
      if (rolesOf(choice.kind).includes('third')) {
        cast.third = await this.#third(choice.kind, guests, facts, isStale);
        if (isStale()) return;
        if (!cast.third) { delete cast.third; choice.kind = 'flip'; }   // o pedaço aberto é maior: serve
      }
      this.show = { kind: choice.kind, cast, hostName: host.name, start: null };
      this.phase = 'splitting';
      this.note = 'Separando as vozes…';
      for (const role of ['guest', 'third']) if (cast[role]) this.env.maker.prepare(cast[role].clip.buffer, 0, this.#clipEnd(choice.kind, cast[role]), { soon: true });
    } catch (error) {
      if (isStale()) return;
      console.warn('Mashup: não deu para abrir a convidada', error);
      this.#refuse(guests[0].entry);
      this.phase = 'idle';
    }
  }

  #refuse(entry) {
    (this.badGuests ??= new Set()).add(entry.id);
  }

  #openSong(entry) {   // só o que a escolha precisa; a música inteira é solta depois
    const { autoDj, ctx, gridOf, entryOf } = this.env;
    const next = autoDj.nextDeck;
    const loaded = next?.isLoaded && !next.isLoading && entryOf(next) === entry ? next : null;
    return openSong(entry, ctx, { loaded, fixedGrid: gridOf(entry.id) });
  }

  // O show que melhor cabe com esta convidada: { kind, start }; null = ela não serve;
  // 'late' = serviria, mas não dá tempo de separar as vozes.
  #choose(host, facts, guest, song, hasThird, warm) {
    if (!song.grid) return null;
    const limit = this.#limit(host) ?? 0;
    const hostBeat = facts.grid.period / host.rate;
    let best = null;
    let fits = false;
    this.level.kinds.forEach((kind, i) => {
      if (rolesOf(kind).includes('third') && !hasThird) return;
      const [clip] = clipStarts(kind, 'guest', song, guest.rate, hostBeat, this.visits.get(guest.entry.id), warm?.songStart ?? null);
      if (!clip) return;
      fits = true;
      const place = hostStart(kind, facts, Math.max(this.#earliest(host), host.position + this.#workSeconds(kind, host, warm) * host.rate), limit);
      if (!place) return;
      const score = (place.total + clip.score) * (kind === this.lastKind ? 0.6 : 1) * (1 - i * 0.05);
      if (!best || score > best.score) best = { kind, start: clip.start, score };
    });
    return best ?? (fits ? 'late' : null);
  }

  // Quanto tempo leva para separar tudo que este show precisa.
  #workSeconds(kind, host, warm) {
    const { sampleRate } = host.buffer;
    const seconds = SHOWS[kind].beats * host.grid.period;
    const count = (length) => Math.ceil((length * sampleRate) / PIECE) + 1;   // +1: o trecho começa no meio de um
    const guests = count(seconds) * (rolesOf(kind).length - (warm ? 2 : 1))
      + (warm ? this.env.maker.missing(warm.clip.buffer, 0, this.#clipEnd(kind, warm)) : 0);
    const home = hostSplits(kind).reduce((sum, [a, b]) => sum + count((b - a) * host.grid.period), 0);
    return (guests + home) * this.pace * SLACK + 2 * ARM_SECONDS;
  }

  // A terceira só empresta a batida.
  async #third(kind, guests, facts, isStale) {
    for (const other of guests.slice(1, 4)) {
      if (isSameSong(songIdentity(other.entry), songIdentity(guests[0].entry))) continue;
      const song = await this.#openSong(other.entry);
      if (isStale()) return null;
      const [clip] = song.grid ? clipStarts(kind, 'third', song, other.rate, facts.grid.period / this.host.rate, this.visits.get(other.entry.id)) : [];
      if (clip && clip.score >= 0.5) return this.#makeClip(other, song, clip.start, facts.grid.period / this.host.rate);
    }
    return null;
  }

  // Até onde a voz do pedaço precisa estar separada: show curto espera menos.
  #clipEnd(kind, { clip, clipStart, period }) {
    return Math.min(clip.buffer.duration, clipStart + (SHOWS[kind].beats + 1) * period);
  }

  // Sempre do tamanho do maior show: serve para qualquer um. (Perto do fim da música, o que houver.)
  #makeClip({ entry, rate, shift }, song, start, hostBeat) {
    const clip = cutClip(this.env.ctx, song.buffer, ...clipRange(LONGEST, start, hostBeat * rate));
    return { entry, name: entry.name, rate, shift, clip, clipStart: start - clip.offset, songStart: start, bpm: song.bpm, period: song.grid.period };
  }

  // Separando: marca a frase, manda preparar a voz da casa e, na hora, põe no ar.
  #whenReady(host) {
    const { maker } = this.env;
    const { show } = this;
    const { cast, kind } = show;
    const clips = ['guest', 'third'].map((role) => cast[role]).filter(Boolean);
    const jobs = clips.map(({ clip }) => maker.jobOf(clip.buffer));
    if (jobs.some((job) => !job || job.error)) { this.#drop(); return; }
    const facts = this.#hostFacts(host);
    const left = clips.reduce((sum, part) => sum + maker.missing(part.clip.buffer, 0, this.#clipEnd(kind, part)), 0);

    // Ainda não marcou, ou a frase marcada está passando sem dar tempo: marca outra.
    const isMissed = show.start !== null && (show.start - host.position) / host.rate < ARM_SECONDS - 0.5;
    if (show.isPolishing) return;
    if (show.start === null || isMissed) {
      const soon = host.position + (show.start === null ? this.#workSeconds(kind, host, cast.guest) : (left + 2) * this.pace + ARM_SECONDS) * host.rate;
      const place = hostStart(kind, facts, Math.max(soon, this.#earliest(host)), this.#limit(host) ?? 0);
      if (!place) {   // este não cabe mais: monta um menor com o que já está separado
        this.#downsize(cast.guest);
        return;
      }
      show.start = place.start;
    }
    const ranges = hostSplits(kind).map((span) => span.map((b) => show.start + b * host.grid.period));
    const missing = ranges.filter((range) => !maker.covers(host.buffer, ...range));
    // Este aparelho está mais lento do que parecia? Troca já por um show que caiba,
    // em vez de descobrir em cima da hora.
    const work = left + missing.reduce((sum, range) => sum + maker.missing(host.buffer, ...range), 0);
    if (work > 1 && host.position + work * this.pace * host.rate > show.start + 2) { this.#downsize(cast.guest); return; }
    const isHostReady = missing.length === 0;
    if (!isHostReady) for (const range of missing) maker.prepare(host.buffer, ...range, { soon: true });
    if (!isHostReady || left > 0 || show.isPolishing) return;
    if (show.polishedFor !== show.start) { this.#polish(host); return; }
    if ((show.start - host.position) / host.rate <= ARM_SECONDS) this.#goLive(host);
  }

  #downsize(guest) {
    if (this.warm !== guest) this.#coolDown();
    this.warm = guest;
    this.#drop();
  }

  // As vozes chegaram: ouve tudo, acerta volumes e escalação. É a parte demorada, por isso
  // vem com folga, em pedaços, e não na hora de entrar.
  async #polish(host) {
    const { maker } = this.env;
    const { show, ticket } = this;
    const { cast, kind, start } = show;
    show.isPolishing = true;
    const beats = SHOWS[kind].beats;
    const period = host.grid.period;
    const facts = this.#hostFacts(host);
    const home = { deck: host, start, beat: period, source: host.buffer, track: maker.jobOf(host.buffer).track };
    const [firstSplit] = hostSplits(kind);
    const loud = { host: loudnessOf(home.source, home.track, ...firstSplit.map((b) => start + b * period)) };
    const mix = { host: home };
    for (const role of ['guest', 'third']) {
      if (!cast[role]) continue;
      await breathe();
      const { clip, entry, bpm, period: own, clipStart: at } = cast[role];
      const pair = pairing(facts, songOf(entry, bpm));
      if (!pair) break;
      const track = maker.jobOf(clip.buffer).track;
      const beat = (period / host.rate) * pair.rate;
      const align = alignShift({ buffer: host.buffer, start, period, rate: host.rate }, { buffer: clip.buffer, start: at, period: own, rate: pair.rate });
      mix[role] = { start: at + align.shift * pair.rate, beat, source: clip.buffer, track };
      loud[role] = loudnessOf(clip.buffer, track, mix[role].start, mix[role].start + (beats - ENDING) * beat);
    }
    await breathe();
    if (ticket !== this.ticket) return;
    const isWhole = Object.keys(mix).length === Object.keys(cast).length;
    const parts = isWhole ? recast(kind, listener(mix, beats)) : null;
    if (!parts || guestShare(parts) < MIN_GUEST) {   // ficou buraco, ou a convidada não canta
      this.#drop();
      this.#refuse(cast.guest.entry);
      return;
    }
    const levels = balance(loud, host.trimDb);
    for (const role of Object.keys(cast)) Object.assign(cast[role], mix[role], { levels: levels[role] });
    Object.assign(show, { parts, polishedFor: start, isPolishing: false });
  }

  #goLive(host) {
    const { ctx, decks, fxOf, maker } = this.env;
    const { show } = this;
    const { cast, kind } = show;
    const beatClock = host.grid.period / host.rate;
    const limit = this.#limit(host);
    if (limit === null || show.start + SHOWS[kind].beats * host.grid.period > limit + 0.01) { this.#drop(); return; }
    const facts = this.#hostFacts(host);
    host.glideTo(null);
    if (!host.voiceCover?.done) host.attachVoice(maker.jobOf(host.buffer).track, maker.coverAt(host.buffer, show.start));
    Object.assign(cast.host, { rate: host.rate, shift: 0 });
    for (const role of ['guest', 'third']) {
      if (!cast[role]) continue;
      const part = cast[role];
      const deck = decks[ROLE_DECK[role]];
      // A velocidade da casa pode ter mudado um tiquinho desde a escolha.
      const { rate, shift } = pairing(facts, songOf(part.entry, part.bpm)) ?? part;
      Object.assign(part, { deck, rate, shift, beat: beatClock * rate, fx: fxOf(deck) });
      deck.loadClip({ buffer: part.source, voiceTrack: part.track, name: part.name, file: part.entry.file, bpm: part.bpm });
      deck.setVolume(host.volume);
    }
    const startTime = ctx.currentTime + (show.start - host.position) / host.rate;
    show.run = playShow(ctx, show.parts, cast, startTime, beatClock);
    show.names = { host: host.name, guest: cast.guest.name, third: cast.third?.name };
    this.phase = 'live';
    this.count += 1;
    this.tries = 0;
    this.wanted = false;
    this.lastKind = kind;
    for (const role of ['guest', 'third']) if (cast[role]) {
      const { entry, songStart } = cast[role];
      this.visits.set(entry.id, [...(this.visits.get(entry.id) ?? []), songStart]);
    }
    this.note = '';
  }

  // No ar: acabou? A casa saiu do lugar? Pediram para pular?
  #watch(host) {
    const { ctx, autoDj } = this.env;
    const { run, cast } = this.show;
    const home = cast.host;
    const expected = home.start + (ctx.currentTime - run.startTime) * home.rate;
    const isLost = host !== home.deck || !home.deck.isPlaying || home.deck.loop || Math.abs(home.deck.position - expected) > DRIFT_SECONDS;
    if (isLost || autoDj.skipRequested) { this.cancel(); return; }
    if (ctx.currentTime < run.endTime + 0.05) return;
    endShow(ctx, cast, []);
    this.emptyAt = ctx.currentTime + 0.3;
    this.freeFrom = home.deck.position;
    this.#drop();
  }
}

const breathe = () => new Promise((resolve) => setTimeout(resolve, 15));
const songOf = ({ summary }, bpm = summary.bpm) => ({ bpm, key: summary.key ?? summary.keyIn });

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
