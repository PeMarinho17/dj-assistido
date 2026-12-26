// Prévia da troca: toca a transição planejada num motor de áudio "fora do ar".
//
// Não é uma imitação: monta dois decks iguais aos de verdade num
// OfflineAudioContext (que calcula mais rápido que o tempo real) e manda o MESMO
// transition-performer.js executar o MESMO plano. O que sai é um AudioBuffer com
// uns segundos antes, a troca inteira e uns segundos depois.

import { createBassMono } from './bass-mono.js';
import { Crossfader } from './crossfader.js';
import { Deck } from './deck.js';
import { createLimiter } from './meters.js';
import { SendFx } from './send-fx.js';
import { TransitionPerformer } from './transition-performer.js';
import { movePlan } from './transition-planner.js';

const BEFORE_SECONDS = 5;
const AFTER_SECONDS = 7;
// Tudo do deck que muda o som (a voz separada chega pelo TransitionVoices).
const SAME = ['buffer', 'waveform', 'tempo', 'grid', 'rate', 'keyShift'];

// Devolve { buffer, before }: a troca começa "before" segundos depois do início.
export async function renderMix({ plan, from, to, target }, sampleRate, voices) {
  const before = Math.min(BEFORE_SECONDS, plan.musicStart / from.rate);
  const after = Math.min(AFTER_SECONDS, Math.max(0, (to.duration - plan.toOffset) / plan.toRate - (plan.endTime - plan.toStartTime)));
  const seconds = before + plan.duration + after;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const master = ctx.createGain();
  const mono = createBassMono(ctx);
  master.connect(mono.input);
  mono.output.connect(createLimiter(ctx)).connect(ctx.destination);
  const crossfader = new Crossfader(ctx, master);
  crossfader.setPosition(1 - target);
  const hasKeylock = await loadKeylock(ctx, from);

  const fx = new Map();
  const copy = (deck, side) => {
    const twin = new Deck(ctx, side === 0 ? crossfader.inputA : crossfader.inputB, deck.label);
    if (hasKeylock) twin.attachKeylock(new AudioWorkletNode(ctx, 'keylock', { outputChannelCount: [2] }));
    for (const field of SAME) twin[field] = deck[field];
    twin.setKeylock(deck.keylock);
    twin.setTrimDb(deck.trimDb);
    twin.setVolume(deck.volume);
    const send = new SendFx(ctx, master);
    twin.output.connect(send.input);
    fx.set(twin, send);
    return twin;
  };
  const a = copy(from, 1 - target);
  const b = copy(to, target);
  a.strip.apply(from.strip.state);
  if (from.voiceTrack) {
    a.voiceTrack = from.voiceTrack;
    a.voiceCover = from.voiceCover;
    a.setStem(from.stem);
  }
  a.seek(plan.musicStart - before * from.rate);
  a.play();

  const performer = new TransitionPerformer(ctx, crossfader, (deck) => fx.get(deck), voices);
  performer.start(movePlan(plan, before), a, b, target);
  clearTimeout(performer.timer);   // aqui não há "fim da transição" para arrumar
  return { buffer: await ctx.startRendering(), before };
}

async function loadKeylock(ctx, deck) {
  if (!deck.keylockNode || !ctx.audioWorklet) return false;
  try {
    await ctx.audioWorklet.addModule('js/keylock-worklet.js');
    return true;
  } catch { return false; }   // sem ele a prévia só perde a afinação da voz
}
