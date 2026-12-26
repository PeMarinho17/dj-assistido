// O que o Auto DJ pensa, em palavras de quem nunca discotecou.
// (A versão técnica continua em "ajustes finos".)

import { shiftWords } from './voice-key.js';

const HARMONIC = ['mesmo tom', 'tom relativo', 'tom vizinho', 'tom diagonal', 'salto de energia'];

// "mesma velocidade, tons que combinam, mais animada"
export function matchWords(match) {
  if (!match) return '';
  const words = [!match.canMix ? 'velocidade bem diferente' : Math.abs(match.rate - 1) < 0.005 ? 'mesma velocidade' : 'velocidade parecida'];
  if (match.canMix && HARMONIC.includes(match.keyLabel)) words.push('tons que combinam');
  if (match.canMix && match.keyLabel === 'tom choca') words.push('tons que brigam');
  words.push(match.energyDelta >= 1 ? 'mais animada' : match.energyDelta <= -1 ? 'mais calma' : 'mesma energia');
  return words.join(', ');
}

export function whyThisSong(match, chosen) {
  const words = matchWords(match);
  if (chosen) return words ? `Você escolheu: ${words}.` : 'Você escolheu.';
  return words ? `Por que ela: ${words}.` : '';
}

// Como a troca vai soar, em uma frase.
export function howItEnters(plan) {
  const together = Math.max(1, Math.round((plan.swapBeat ?? plan.lengthBeats) * plan.beatClock));
  switch (plan.style) {
    case 'blend': return `A nova sobe devagar por ${together} s, até assumir.`;
    case 'bassSwap': return `As duas tocam juntas por ${together} s; aí o grave passa para a nova.`;
    case 'filter': return `A nova vai abrindo por cima durante ${together} s, até assumir.`;
    case 'acapella': return 'A batida da nova entra e a voz da de agora continua cantando por cima.';
    case 'tease': return `A voz da nova aparece em cima da batida de agora; ${together} s depois, a batida dela entra.`;
    case 'echo': return 'A de agora vai embora no eco e a nova entra de uma vez.';
    case 'reverb': return 'A de agora se desmancha no reverb e a nova entra.';
    case 'roll': return 'A de agora repete cada vez mais rápido e a nova entra.';
    case 'brake': return 'A de agora freia como um disco parando e a nova entra.';
    case 'chop': return 'Uma sílaba da voz fica repetindo no ritmo, e a nova cai de uma vez.';
    case 'cut': return 'Troca seca, no tempo certo.';
    default: return 'Uma abaixa enquanto a outra sobe.';
  }
}

// As vozes na troca. '' enquanto o app não sabe onde tem voz.
export function voiceWords(plan) {
  if (plan.stems && plan.kind === 'mix' && !['acapella', 'tease'].includes(plan.style) && plan.fromSings) return 'A voz passa de uma para a outra, uma de cada vez.';
  const tuned = shiftWords(plan.tune);
  if (tuned) return `${tuned[0].toUpperCase()}${tuned.slice(1)}.`;
  if (plan.style === 'chop') return '';
  if (plan.stems && plan.kind === 'cut' && plan.fromSings) return 'Antes disso a batida para e a voz fica sozinha.';
  if (plan.voices == null) return '';
  if (plan.voices < 2) return 'Sem duas vozes brigando.';
  return `As duas têm voz juntas por uns ${Math.max(1, Math.round(plan.voices * plan.beatClock))} s.`;
}

// Problema de compatibilidade, ou '' se está tudo bem.
export function matchWarning(match, unsure = false, tune = 0) {
  if (match && !match.canMix) return 'As velocidades são bem diferentes: não dá para misturar, então a troca é rápida.';
  if (match?.keyLabel === 'tom choca' && !tune) return 'Os tons não combinam: as duas ficam pouco tempo juntas.';
  if (unsure) return 'Não tenho certeza da batida de uma delas: preste atenção na hora da troca.';
  return '';
}
