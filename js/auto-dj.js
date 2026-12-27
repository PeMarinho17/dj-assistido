// Auto DJ: toca a biblioteca sozinho, escolhendo e misturando as músicas.
//
// Ciclo (o relógio do main.js chama tick() 10 vezes por segundo):
//   1. Tem uma música tocando ("atual") num deck.
//   2. No outro deck, carrega a próxima (a que mais combina, ou a que você escolheu)
//      e sincroniza a velocidade.
//   3. Uns segundos antes do ponto de saída, agenda a transição (auto-transition.js
//      já faz crossfader, troca de graves e filtro no tempo certo).
//   4. A transição termina → a nova vira a atual → volta ao passo 2.
//      Se ela entrou acelerada (ou freada) para casar com a outra, a velocidade
//      volta aos poucos ao original: ninguém percebe e a voz não fica alterada.
//
// Quem pensa: set-brain.js (qual música, energia da noite), night-memory.js (o que
// já tocou hoje, para não repetir), auto-dj-plan.js
// (onde sair) e transition-planner.js (como misturar).
//
// Música repetida: há UM porteiro só, #isRepeat. O que você põe na fila também passa
// por ele. Repetir, só se você pedir: uma música (again) ou a noite (repeatOk).
//
// Você pode: Pular (troca na próxima frase), Segurar (não troca até soltar),
// Escolher a próxima, ou parar o Auto DJ (a música continua, o controle volta a você).

import { entryDrop, exitTime } from './auto-dj-plan.js';
import { alignPlan, alignText } from './beat-align.js';
import { compatibility } from './compatibility.js';
import { playable } from './night-memory.js';
import { isSameSong, songIdentity } from './same-song.js';
import { rankNext, wantedEnergy } from './set-brain.js';
import { forecast } from './set-queue.js';
import { MixChoice } from './mix-choice.js';
import { meetingRate } from './tempo-sync.js';
import { planStyled, retimePlan } from './transition-planner.js';
import { feelWeight } from './transition-styles.js';

const SCHEDULE_AHEAD_SECONDS = 12;  // agenda a transição só perto da hora (dá para mudar de ideia)
const GLIDE_STOP_SECONDS = 14;      // perto da transição a velocidade para de mudar
const ENERGIES_KEPT = 8;            // quantas músicas passadas a tela mostra no gráfico de energia
const LAST_CALL_SECONDS = 4;        // a voz separada não ficou pronta até aqui? Vai sem ela
const LAST_SONGS = 3;               // tão poucas novas assim: toca cada uma inteira
const MEET_SECONDS = 80;            // a partir daqui, anda até o ponto de encontro com a próxima

let mixCount = 0;   // número de cada plano preso (a prévia vê se mudou)

export class AutoDj {
  // env: { ctx, decks: [A, B], crossfader, performer, library,
  //        loadIntoDeck(entry, label), entryIdOf(label), reference(), onMessage(text), taste, memory,
  //        voices (a voz separada nas trocas, ver transition-voices.js),
  //        mashup (os shows com 4 decks, ver mashup-dj.js; entra depois) }
  constructor(env) {
    this.env = env;
    this.enabled = false;
    this.held = false;
    this.current = null;         // deck que o público está ouvindo
    this.roundCount = 0;         // quantas já tocaram nesta volta da lista (arco da noite)
    this.broken = new Set();     // ids que não abriram: não insistir
    this.repeatOk = false;       // acabaram as novas: pode voltar às antigas? Só você diz
    this.again = new Set();      // ids que você pediu para tocar de novo
    this.queue = [];             // ids que você escolheu, na ordem em que vão tocar
    this.chosenId = null;        // a sua escolha, já carregada: ver again
    this.skipRequested = false;
    this.busy = false;           // carregando algo
    this.ourTransition = null;   // { from, to, plan, name } quando a transição é nossa
    this.preview = null;         // plano previsto (para mostrar na tela)
    this.pinned = null;          // plano que você ouviu antes: vai ser ESTE (ver pinPlan)
    this.choice = null;          // técnicas já ouvidas para esta troca
    this.planWith = null;
    this.endedPending = false;   // a música acabou e a próxima ainda não entrou
    this.history = [];           // técnicas usadas (mais recente primeiro): para variar
    this.styleChoice = 'auto';   // 'auto' = o Auto DJ escolhe; ou uma técnica fixa
    this.intent = 'auto';        // para onde levar a energia (ver INTENTS)
    this.feel = 'normal';        // jeito das trocas (ver FEELS)
    this.energies = [];          // energia das que já tocaram, a atual por último
    this.length = 'normal';      // quanto tocar de cada música (ver LENGTHS)
    this.enteredAt = 0;          // ponto da música atual em que ela entrou
    this.lastDone = null;        // última transição feita (para você dar nota)
    this.rankCache = { key: '', list: [] };
    this.queueCache = { key: '', list: [] };

    for (const deck of env.decks) {
      deck.onEnded = () => this.#handleEnded(deck);
    }
  }

  get nextDeck() {
    if (!this.current) return null;
    return this.env.decks.find((d) => d !== this.current);
  }

  get transition() { return this.ourTransition; }
  get isMixing() { return this.env.performer.isRunning && !this.env.performer.isWaiting; }

  // Os ids que você escolheu, contando a que já está carregada no outro deck.
  get queuedIds() { return [...new Set([this.chosenId, ...this.queue].filter(Boolean))]; }

  readyCount() {
    return this.env.library.entries.filter((e) => e.status === 'ready').length;
  }

  // Quanto o set pede de energia agora (−2 a +2).
  wanted() {
    const energies = this.env.library.entries.filter((e) => e.status === 'ready').map((e) => e.summary.energy);
    return wantedEnergy({
      intent: this.intent,
      current: this.env.reference()?.energy ?? 5,
      energies,
      playedCount: this.roundCount,
    });
  }

  // Uma música mudou (tom corrigido): refaz as contas.
  forgetRanking() { this.rankCache = {}; this.queueCache = {}; }

  // Músicas sugeridas para depois da atual (melhor primeiro).
  // A tela pergunta a cada quadro: só refaz a conta quando algo mudou.
  candidates() {
    const { library, reference, entryIdOf, taste, memory } = this.env;
    const currentId = this.current && entryIdOf(this.current.label);
    const ref = reference();
    const ready = library.entries.filter((e) => e.status === 'ready').length;
    const key = [currentId, ref?.bpm.toFixed(1), ref?.camelot, memory.version, library.prints, this.repeatOk, this.broken.size, ready, this.intent, this.votes ?? 0].join('|');
    if (key !== this.rankCache.key) {
      const { entries, repeating } = this.#playable();
      const list = rankNext(entries, ref, this.broken, {
        wanted: this.wanted(),
        bonus: (entry) => taste?.pairWeight(currentId, entry.id) ?? 1,
      });
      this.rankCache = { key, list, repeating };
    }
    return this.rankCache.list;
  }

  // O que vem a seguir: [{ entry, chosen, match }]. Primeiro o que já está
  // decidido (a carregada e a sua fila), depois a previsão.
  upcoming(count = 6) {
    const { library, entryIdOf, memory, reference, taste } = this.env;
    const deck = this.enabled ? this.current : this.env.decks.find((d) => d.isPlaying);
    const from = deck && library.find(entryIdOf(deck.label));
    const loaded = this.enabled && this.nextDeck?.isLoaded && !this.repick ? library.find(entryIdOf(this.nextDeck.label)) : null;
    const queued = this.queuedIds.map((id) => library.find(id)).filter((e) => e?.status === 'ready' && e !== from && !this.#isRepeat(e.id));
    const decided = Boolean(this.ourTransition);   // já agendada (ou entrando): essa vem antes da fila
    const key = [count, this.enabled, from?.id, loaded?.id, queued.map((e) => e.id), decided, memory.version, library.prints, this.repeatOk, this.broken.size,
      this.readyCount(), this.intent, this.votes ?? 0, this.repick, Math.round(reference()?.bpm ?? 0)].join('|');
    if (key === this.queueCache.key) return this.queueCache.list;

    const first = queued.map((entry) => ({ entry, chosen: true }));
    if (loaded?.status === 'ready' && loaded !== from && (decided || !queued.length) && !queued.includes(loaded)
      && (decided || !this.#isRepeat(loaded.id))) first.unshift({ entry: loaded, chosen: false });
    if (!first.length && this.candidates()[0]) first.push({ entry: this.candidates()[0].entry, chosen: false });
    const list = forecast(this.#playable().entries, {
      from: from?.summary ? from : null, first, count, intent: this.intent, playedCount: this.roundCount,
      energies: library.entries.filter((e) => e.status === 'ready').map((e) => e.summary.energy),
      bonus: (a, b) => taste?.pairWeight(a?.id, b.id) ?? 1,
    });
    this.queueCache = { key, list };
    return list;
  }

  #playable() {
    const { library, entryIdOf, memory } = this.env;
    const current = this.current && library.find(entryIdOf(this.current.label));
    return playable(library.entries.filter((e) => !this.broken.has(e.id)), memory, current, this.repeatOk);
  }

  // Repetir as mais antigas quando acabarem as novas?
  setRepeatOk(on) {
    this.repeatOk = on;
    if (!on) this.#cancelWaiting();
  }

  // Festa nova: esquece o que já tocou (só com a pista parada).
  newParty() {
    if (this.env.decks.some((d) => d.isPlaying)) return;
    this.env.memory.clear();
    this.again.clear();
    this.env.mashup?.forget();
    this.repeatOk = false;
    this.roundCount = 0;
    this.energies = [];
  }

  // Quantas da biblioteca já tocaram hoje.
  heardCount() { return this.env.library.entries.filter((e) => this.env.memory.has(e)).length; }

  // Você gostou (ou não) da última transição: fica de lição para as próximas.
  rateLast(good) {
    if (!this.lastDone || this.lastDone.rated) return;
    const { style, fromId, toId } = this.lastDone;
    this.env.taste?.rate(style, fromId, toId, good);
    this.lastDone.rated = true;
    this.votes = (this.votes ?? 0) + 1;
  }

  // A escolhida por você, se já foi analisada; senão a que mais combina.
  // Se todas já tocaram hoje, nenhuma (ver night-memory.js e repeatOk).
  #pickNext() {
    const queued = this.#nextQueued();
    if (queued) return queued;
    return this.candidates()[0]?.entry || null;
  }

  // A primeira da sua fila que já foi analisada. As que tocaram nesse meio tempo saem.
  #nextQueued() {
    this.queue = this.queue.filter((id) => !this.#isRepeat(id));
    return this.queue.map((id) => this.env.library.find(id)).find((e) => e?.status === 'ready') ?? null;
  }

  async start() {
    if (this.enabled) return;
    if (this.readyCount() < 2) {
      this.env.onMessage('Auto DJ: adicione pelo menos 2 músicas na biblioteca (e espere a análise).');
      return;
    }
    this.enabled = true;
    this.held = false;
    this.skipRequested = false;
    const playing = this.env.decks.find((d) => d.isPlaying);
    if (playing) {
      // Já tem música tocando: o Auto DJ continua a partir dela.
      this.current = playing;
      this.enteredAt = playing.position;
      this.#markPlayed(playing);
      this.env.onMessage(`Auto DJ ligado: segue a partir de "${playing.name}".`);
      return;
    }
    await this.#startFirst();
  }

  stop() {
    if (!this.enabled) return;
    this.enabled = false;
    this.held = false;
    this.skipRequested = false;
    this.endedPending = false;
    const t = this.env.performer;
    // Se a transição ainda nem começou, desfaz. Se já está no meio, deixa terminar.
    if (this.ourTransition && t.isWaiting) t.cancel();
    if (!t.isRunning) this.ourTransition = null;
    this.env.onMessage('Auto DJ desligado: a música continua, o controle é seu.');
  }

  // --- Ouvir a troca antes (mix-preview-card.js) ---

  // Prende o plano de agora: o que você ouve na prévia é o que vai acontecer.
  // Solta sozinho se trocar a música, o ponto passar ou você mudar um ajuste.
  pinPlan() {
    if (!this.pinned && this.preview) this.#pin(alignPlan(this.preview, this.current, this.nextDeck));
    return this.pinned?.plan ?? null;
  }

  // A mesma troca com outra técnica. false = só esta encaixa.
  tryOtherStyle() {
    const plan = this.pinPlan();
    if (!plan || !this.planWith) return false;
    this.choice ??= new MixChoice();
    const { voices } = this.env;
    const other = this.choice.next(plan, (id) => this.planWith(voices?.hope, id));
    if (!other) return false;
    this.#pin(alignPlan({ ...other, report: plan.report, name: plan.name }, this.current, this.nextDeck));
    return true;
  }

  #pin(plan) {
    mixCount += 1;
    this.pinned = { plan: { ...plan, mixId: mixCount }, pair: this.#pair() };
    this.preview = this.pinned.plan;
  }

  #pair() { return this.env.decks.map((deck) => this.env.entryIdOf(deck.label)).join('|'); }

  #unpin() { this.pinned = null; this.choice = null; }

  // O plano preso com a hora certa, se ainda vale.
  #pinnedPlan() {
    if (!this.pinned) return null;
    const plan = this.pinned.pair === this.#pair() && !this.skipRequested ? retimePlan(this.pinned.plan, this.current, this.env.ctx.currentTime) : null;
    if (plan) this.pinned.plan = plan; else this.#unpin();
    return plan;
  }

  skip() {
    if (!this.enabled) return;
    const t = this.env.performer;
    if (t.isRunning && !t.isWaiting) return; // já está misturando
    if (this.ourTransition && t.isWaiting) t.cancel();
    this.ourTransition = null;
    this.held = false;
    this.skipRequested = true;
  }

  toggleHold() {
    if (!this.enabled) return;
    const t = this.env.performer;
    if (t.isRunning && !t.isWaiting) return; // no meio da mistura não dá para segurar
    this.held = !this.held;
    if (this.held && this.ourTransition && t.isWaiting) {
      t.cancel();
      this.ourTransition = null;
    }
  }

  // Põe a música como a PRÓXIMA. A que você tinha escolhido antes fica em seguida.
  // Devolve true se entrou. Já tocou hoje? Só com again (você confirmou).
  choose(id, { again = false } = {}) {
    if (this.isTaken(id) || id === this.chosenId) return false;   // já é a próxima
    if (again) this.again.add(id);
    if (this.#isRepeat(id)) return false;
    const before = this.isMixing ? this.queue : this.queuedIds;
    this.queue = [id, ...before.filter((other) => other !== id)];
    if (!this.isMixing) this.chosenId = null;
    this.#cancelWaiting();
    return true;
  }

  // Põe no fim da fila (da biblioteca). Devolve true se entrou.
  enqueue(id, { again = false } = {}) {
    if (this.isTaken(id)) return false;
    if (again) this.again.add(id);
    if (this.#admit([id], this.queuedIds).length === 0) return false;
    this.queue.push(id);
    return true;
  }

  // Quais destas podem entrar na fila: sem as que já tocaram e sem duas cópias da mesma.
  #admit(ids, already = []) {
    const identity = (id) => { const entry = this.env.library.find(id); return entry && songIdentity(entry); };
    const inside = already.map(identity).filter(Boolean);
    return ids.filter((id) => {
      const song = identity(id);
      if (!song || this.isTaken(id) || this.#isRepeat(id) || inside.some((other) => isSameSong(other, song))) return false;
      inside.push(song);
      return true;
    });
  }

  // Troca a fila inteira (uma playlist, por exemplo).
  // Devolve { count: quantas entraram, heard: quantas ficaram fora por já terem tocado }.
  setQueue(ids, { again = false } = {}) {
    if (again) for (const id of ids) this.again.add(id);
    const heard = ids.filter((id) => !this.isTaken(id) && this.#isRepeat(id)).length;
    this.queue = this.#admit(ids);
    if (!this.isMixing) this.chosenId = null;
    this.#cancelWaiting();
    return { count: this.queue.length, heard };
  }

  unqueue(id) {
    this.queue = this.queue.filter((other) => other !== id);
    if (id !== this.chosenId || this.isMixing) return;
    this.chosenId = null;
    this.#repick();
  }

  // "Trocar": outra ideia para a próxima (a seguinte na lista das que combinam).
  swapNext() {
    if (this.isMixing || !this.upcoming().length) return;
    const list = this.candidates().map((o) => o.entry.id);
    const now = list.indexOf(this.upcoming()[0].entry.id);
    const other = list[(now + 1) % list.length];
    if (other && other !== list[now]) this.choose(other);
  }

  // Já está tocando (ou entrando agora): não vai para a fila.
  isTaken(id) {
    const { decks, entryIdOf } = this.env;
    return decks.some((d) => d.isPlaying && entryIdOf(d.label) === id);
  }

  // Fixa uma técnica (ou 'auto'). Se a transição ainda não começou, replaneja.
  setStyle(id) {
    this.styleChoice = id;
    this.#cancelWaiting();
  }

  // Suaves, equilibradas ou marcantes.
  setFeel(id) {
    this.feel = id;
    this.#cancelWaiting();
  }

  // Muda a intenção do set ("Subir", "Aquecer"…). Se a próxima carregada foi
  // escolhida pelo Auto DJ e ainda não entrou, ele escolhe de novo.
  setIntent(id) {
    this.intent = id;
    this.#repick();
  }

  setVoices(on) {
    this.env.voices.setEnabled(on);
    this.#cancelWaiting();
  }

  setLength(id) {
    this.length = id;
    this.#cancelWaiting();
  }

  #cancelWaiting() {
    this.#unpin();
    const t = this.env.performer;
    if (this.ourTransition && t.isWaiting) {
      t.cancel();
      this.ourTransition = null;
    }
  }

  #repick() {
    if (!this.enabled || this.queue.length || this.chosenId) return;
    const t = this.env.performer;
    if (t.isRunning && !t.isWaiting) return;
    this.#cancelWaiting();
    this.repick = true;
  }

  tick() {
    if (!this.enabled || this.busy) return;
    const { performer: t, ctx } = this.env;

    // Transição nossa terminou (ou foi cancelada no meio pelo botão manual)?
    if (this.ourTransition && !t.isRunning) {
      const { from, to, plan, name, fromId } = this.ourTransition;
      this.ourTransition = null;
      if (to.isPlaying) {
        this.enteredAt = plan.toOffset;
        this.lastDone = {
          style: plan.style, label: plan.label, fromName: from.name, name, fromId,
          toId: this.env.entryIdOf(to.label), report: plan.report, rated: false,
        };
        this.current = to;
        this.#markPlayed(to);
      }
    }

    // Já se ouve a que entra: vale como tocada, mesmo se a troca for cancelada no meio.
    if (this.ourTransition && this.isMixing && !this.ourTransition.heard) {
      this.ourTransition.heard = true;
      this.#remember(this.ourTransition.to);
    }

    if (this.endedPending && this.env.decks.some((d) => d.isPlaying)) this.endedPending = false;   // você pôs uma na mão
    if (this.endedPending) {
      this.#playNextNow();
      if (this.endedPending) return;   // ainda carregando a próxima
    }

    if (!this.current || !this.current.isPlaying) {
      const other = this.env.decks.find((d) => d.isPlaying);
      if (other) {
        this.current = other;
        this.enteredAt = other.position;
        this.#markPlayed(other);
      } else if (!t.isRunning) {
        // Ninguém tocando e não foi o fim natural da música: alguém deu pause.
        this.stop();
        return;
      }
    }
    // Agendada, e agora se sabe que é repetida (a digital do som chegou): desiste dela.
    if (this.ourTransition && t.isWaiting && this.#isRepeat(this.env.entryIdOf(this.ourTransition.to.label))) this.#cancelWaiting();
    if (t.isRunning) { this.preview = null; return; }

    const next = this.nextDeck;
    if (next.isPlaying || next.isLoading) return;

    // A próxima certa está carregada?
    const nextId = this.env.entryIdOf(next.label);
    const currentId = this.env.entryIdOf(this.current.label);
    if (nextId !== this.chosenId) this.chosenId = null;   // carregaram outra por cima
    const queued = this.#nextQueued();
    const wrong = !next.isLoaded || !nextId || nextId === currentId || this.broken.has(nextId)
      || (queued && !this.chosenId && queued.id !== nextId) || this.#isRepeat(nextId) || this.repick;
    this.repick = false;
    if (wrong) {
      this.preview = null;
      this.#loadNext(next);
      return;
    }
    if (queued?.id === nextId) {
      this.queue = this.queue.filter((id) => id !== nextId);
      this.chosenId = nextId;
    }

    const summaries = this.#summaries(next);
    const match = compatibility(this.env.reference(), summaries.to, this.wanted());
    const { voices } = this.env;
    const planWith = this.planWith = (hasVoice, style = this.styleChoice === 'auto' ? null : this.styleChoice) => planStyled(this.current, next, summaries.from, summaries.to, ctx.currentTime, {
      hasVoice,
      voiceHeard: voices?.heard,
      immediate: this.skipRequested,
      history: this.history,
      forcedStyle: style,
      keyLabel: match?.keyLabel ?? 'tom ?',
      exitAt: exitTime(summaries.from, this.enteredAt, this.#songLength()),
      styleWeight: (id) => (this.env.taste?.styleWeight(id) ?? 1) * feelWeight(this.feel, id),
    });
    // Conta com a voz separada e já manda preparar o trecho. Pulou, ou a hora
    // chegou antes de ela ficar pronta: só vale o que já existe.
    let plan = this.#pinnedPlan() ?? planWith(this.skipRequested ? voices?.ready : voices?.hope);
    const isReady = !plan.stems || voices.isReady(plan, this.current, next);
    if (!isReady) voices.prepare(plan, this.current, next);
    const isLastCall = plan.startTime - ctx.currentTime < LAST_CALL_SECONDS;
    if (!isReady && isLastCall) { this.#unpin(); plan = planWith(voices.ready); }
    plan.report = { match, change: plan.toRate - 1 };
    this.preview = { ...plan, name: next.name };
    this.#glide(plan.startTime - ctx.currentTime, plan.kind === 'mix' ? meetingRate(this.current.bpm, next.bpm) : 1);
    if (this.held) return;
    if (!this.skipRequested && plan.startTime - ctx.currentTime > (isReady || isLastCall ? SCHEDULE_AHEAD_SECONDS : 0)) return;

    const target = next === this.env.decks[1] ? 1 : 0;
    // Na hora H: "ouve" as duas e acerta a entrada (bumbo com bumbo).
    const aligned = alignPlan(plan, this.current, next);
    const note = alignText(aligned.align);
    if (note) this.env.onMessage(note);
    this.env.mashup?.clear(aligned.startTime);
    t.start(aligned, this.current, next, target);
    this.#unpin();
    this.ourTransition = { from: this.current, to: next, plan: aligned, name: next.name, fromId: currentId };
    this.history = [plan.style, ...this.history].slice(0, 4);
    this.skipRequested = false;
  }

  // --- internos ---

  // Poucas músicas novas: tocar cada uma inteira dá tempo de você pôr mais.
  #songLength() {
    return !this.repeatOk && this.upcoming().length < LAST_SONGS ? 'full' : this.length;
  }

  // Velocidade da que toca (o "glide" é do Deck, devagar demais para perceber):
  // volta ao original e, perto da troca, anda até encontrar a próxima no meio
  // do caminho. Nos últimos segundos para, para as contas não mudarem.
  #glide(secondsToPlan, meeting) {
    const deck = this.current;
    if (this.env.mashup?.holds(deck)) return;   // no meio do mashup a velocidade não anda
    const goal = secondsToPlan < MEET_SECONDS ? meeting : 1;
    if (secondsToPlan < GLIDE_STOP_SECONDS) deck.glideTo(null);
    else if (deck.rate !== goal && deck.glideTarget !== goal) deck.glideTo(goal);
    deck.updateGlide();
  }

  async #startFirst() {
    const entry = this.#pickNext();
    if (!entry) {
      this.enabled = false;
      this.env.onMessage('Todas as suas músicas já tocaram hoje. Adicione mais, ou toque em "Festa nova".');
      return;
    }
    const deck = this.env.decks[0];
    this.busy = true;
    try {
      await this.env.loadIntoDeck(entry, deck.label);
    } finally {
      this.busy = false;
    }
    if (!this.enabled || !deck.isLoaded) return;
    const mine = this.queue.includes(entry.id);
    this.env.crossfader.setPosition(0);
    deck.play();
    this.current = deck;
    this.enteredAt = 0;
    this.#markPlayed(deck);
    this.env.onMessage(`Auto DJ ligado: começando com "${deck.name}" (${mine ? 'você escolheu' : 'calma e boa de emendar'}).`);
  }

  async #loadNext(deck) {
    const entry = this.#pickNext();
    if (!entry) return;
    this.busy = true;
    try {
      await this.env.loadIntoDeck(entry, deck.label);
    } catch {
      this.broken.add(entry.id); // não abriu: pula essa
      this.queue = this.queue.filter((id) => id !== entry.id);
    } finally {
      this.busy = false;
    }
  }

  // Música acabou sem transição (estava "Segurar", ou não deu tempo):
  // entra a próxima na hora, do drop, para a pista não ficar em silêncio.
  #handleEnded(deck) {
    if (!this.enabled || deck !== this.current || this.env.performer.isRunning) return;
    this.held = false;
    this.endedPending = true;
    this.#playNextNow();
  }

  #playNextNow() {
    const next = this.nextDeck;
    const nextId = this.env.entryIdOf(next.label);
    if (!next.isLoaded || next.isLoading || this.busy || this.#isRepeat(nextId)) {
      if (!this.busy && !next.isLoading) this.#loadNext(next);
      return;
    }
    this.endedPending = false;
    const summaries = this.#summaries(next);
    next.setRate(1);
    this.enteredAt = entryDrop(summaries.to) ?? 0;
    next.seek(this.enteredAt);
    this.env.crossfader.setPosition(next === this.env.decks[1] ? 1 : 0);
    next.play();
    this.current = next;
    this.#markPlayed(next);
  }

  #summaries(next) {
    const { library, entryIdOf } = this.env;
    return {
      from: library.find(entryIdOf(this.current.label))?.summary,
      to: library.find(entryIdOf(next.label))?.summary,
    };
  }

  #markPlayed(deck) {
    const entry = this.env.library.find(this.env.entryIdOf(deck.label));
    if (!entry) return;
    this.#remember(deck);
    this.roundCount += 1;
    this.chosenId = null;
    this.energies = [...this.energies, entry.summary?.energy ?? 5].slice(-ENERGIES_KEPT);
  }

  // A pista ouviu: anota, e tira da fila ela e as cópias dela.
  #remember(deck) {
    const entry = this.env.library.find(this.env.entryIdOf(deck.label));
    if (!entry) return;
    this.env.memory.mark(entry);
    this.again.delete(entry.id);
    this.queue = this.queue.filter((id) => id !== entry.id && !this.#isRepeat(id));
  }

  // O PORTEIRO: tudo que o Auto DJ põe no ar passa por aqui, inclusive a sua fila.
  // Repetida = já tocou hoje, ou é outra cópia da que está tocando.
  #isRepeat(id) {
    const entry = this.env.library.find(id);
    if (!entry || this.again.has(id)) return false;
    const { memory, library, entryIdOf } = this.env;
    const current = this.current && library.find(entryIdOf(this.current.label));
    const heard = memory.has(entry) || Boolean(current && current !== entry && isSameSong(songIdentity(current), songIdentity(entry)));
    if (!heard) return false;
    return !this.repeatOk || !this.#playable().entries.includes(entry);
  }
}
