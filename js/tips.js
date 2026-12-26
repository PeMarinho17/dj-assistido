// Dicas na tela (Modo Pro): com o 💡 ligado, tocar num controle mostra uma
// frase curta explicando o que ele faz. O controle funciona normalmente.
// A lista vai do mais específico para o mais geral: vale a primeira que bate.

export const TIPS = [
  ['.btn-sync', 'SYNC: iguala o BPM deste deck ao do outro e, com os dois tocando, põe batida em cima de batida.'],
  ['.phase-meter', 'Encaixe: mostra se as batidas dos decks caem juntas. Verde = perfeito. Acima de 20 ms já dá para ouvir dobrado.'],
  ['#bass-swap', 'Trocar grave: no próximo compasso, o grave sai de um deck e entra no outro. Nunca deixe dois bumbos juntos.'],
  ['.sampler-page', 'Sampler: sons que tocam por cima da música. Toque num + para pôr um som; Editar muda nome, volume e jeito de tocar. Loops entram no compasso e seguem o BPM.'],
  ['.btn-stem', 'Voz = só a voz. Base = a música sem a voz. Tocar de novo volta ao normal. Na primeira vez baixa 7 MB; depois funciona sem internet.'],
  ['.extra-btn[data-icon=bulb]', 'Assistente: olha o que está tocando e diz o que arrumar, o que tocar depois e quando trocar.'],
  ['.extra-btn[data-icon=vinyl]', '4 decks: abre o C (lado do A) e o D (lado do B). Usa mais memória.'],
  ['.deck-flip', 'Mostra o outro deck deste lado. Aceso = ele está tocando. O som não muda.'],
  ['.behind-deck', 'Volume do deck que está atrás.'],
  ['.extras-page', 'Extras: a Virada repete a música cada vez mais curto e solta tudo no próximo começo de frase (tocar de novo cancela). A Subida termina certinho no próximo começo de frase. Duplicar põe a mesma música no outro deck, no mesmo ponto.'],
  ['.deck-section', 'Parte da música agora e quantos compassos faltam para a próxima.'],
  ['.btn-half, .btn-double', '÷2 / ×2: às vezes o app lê metade ou o dobro do BPM (70 em vez de 140). Corrija aqui.'],
  ['.btn-reset-rate', '0%: volta a música para a velocidade original.'],
  ['.btn-phrase-here', '1 AQUI: a batida mais perto da agulha vira o começo de uma frase (linhas amarelas). Use se as frases estiverem fora do lugar.'],
  ['.wave-zoom', 'Waveform: arraste para empurrar a batida ou achar um ponto. Dois dedos na mesma onda: zoom. Cor cheia = grave (bumbo), clara = voz e synth, branca = agudo. Fio rosa em cima = tem voz.'],
  ['.wave-overview', 'Música inteira: toque para pular. A faixa de baixo mostra INTRO, DROP, BREAK e OUTRO; o fio rosa em cima, onde tem voz.'],
  ['.pad-quantize', 'Q (quantize): cues e loops grudam na batida, e pular para um cue não tira a música do ritmo.'],
  ['.pad-delete', '✕: toque aqui e depois num cue colorido para apagá-lo.'],
  ['.pad-slip', 'SLIP: ao sair do loop, a música volta para onde estaria, como se tivesse continuado tocando por baixo.'],
  ['.pad-tab', 'Pads: CUES salva pontos da música (e lembra na próxima vez), LOOP repete um pedaço, PULO anda tempos para frente/trás, TOM sobe ou desce a música, DISCO arranha.'],
  ['.pad-grid[data-mode=key] .pad', 'TOM: −1 e +1 mudam um semitom sem mexer na velocidade. COMBINAR acha o ajuste que casa com o outro deck. O pad do meio volta ao original.'],
  ['.pad-grid[data-mode=loop] .pad:nth-child(n+9)', 'Loop na mão: INÍCIO marca onde começa, FIM fecha e já repete, SAIR segue a música.'],
  ['.deck-time', 'Tempo que falta (grande) e tempo tocado. Fica vermelho nos últimos 30 segundos.'],
  ['.pad', 'Pad: em CUES, tracejado está vazio e salva o ponto; colorido pula para ele. Em LOOP, repete N tempos (de novo = sai). Em PULO, anda N tempos.'],
  ['.btn-nudge', 'Nudge: segure para frear ou acelerar um pouquinho e alinhar a batida na mão.'],
  ['.pitch-range', 'Faixa do pitch: ±8% é o padrão; ±16% e ±50% para BPMs bem diferentes.'],
  ['.pitch-fader', 'Pitch: muda a velocidade (e o BPM). Arraste devagar para ajuste fino.'],
  ['.btn-load', 'Carregar: escolhe uma música do aparelho para este deck.'],
  ['.disc-surface', 'Disco: segure e gire com o dedo para arranhar. Direita anda para a frente, esquerda volta. Com o SLIP aceso, ao soltar a música volta no ritmo.'],
  ['.disc-hold', 'REVERSO toca ao contrário enquanto você segura (bom para esconder um palavrão). CORTA fecha o som enquanto você segura, para picotar o scratch.'],
  ['.btn-cdj', 'CUE do deck: parado, marca o ponto. Segure para ouvir dali; soltou, volta. Com a música tocando, volta ao ponto e para (no ar, segure 0,6 s).'],
  ['.btn-play', 'Play/Pause do deck.'],
  ['.btn-stop', 'Stop: para e volta para o começo. Se o deck está no ar, segure 0,6 s (proteção contra toque sem querer).'],
  ['.btn-cue', 'CUE com fone: manda este deck para o seu fone (ligue o Fone dividido). Dá para ouvir antes do público.'],
  ['.channel-meter', 'Medidor do canal: verde ok, amarelo alto, vermelho no limite.'],
  ['.knob', 'EQ e filtro: Grave, Médio e Agudo tiram (esquerda) ou reforçam (direita). Filtro: esquerda abafa, direita afina. Toque no nome para voltar ao meio.'],
  ['#crossfader', 'Crossfader: esquerda = só A, direita = só B, meio = os dois.'],
  ['#cue-mode', 'Fone: "dividido" põe a festa no lado esquerdo e a pré-escuta no direito (cabo divisor ou fone comum).'],
  ['.cue-settings', 'Fone: mistura entre pré-escuta e festa, e o volume só do fone.'],
  ['#phrase-length', 'Frase: tamanho dos blocos da música (16 ou 32 tempos). As transições entram no começo de uma frase.'],
  ['#open-autodj', 'Auto DJ: o app escolhe a ordem e faz as transições sozinho.'],
  ['#open-library', 'Biblioteca: suas músicas analisadas (BPM, tom, energia) e quais combinam com a que está tocando.'],
  ['.open-home', 'Início: trocar de modo, biblioteca, seus sets e checagem da festa. O som não para.'],
  ['#hear-mix, .autodj-hear', 'Ouvir antes: toca a troca inteira para você decidir. No fone dividido só você ouve. Dá para pedir outro jeito até gostar.'],
  ['#auto-transition', 'Transição automática: mistura do deck que está tocando para o outro, no começo da próxima frase.'],
  ['#panic', 'SOS: emergência. Para o automático, desliga os efeitos e põe a música num loop de 8 tempos.'],
  ['.mixer-tab', 'Abas: MIXER (EQ e volume), EFEITOS (eco, reverb, flanger, trans, phaser, crush, freeze) e EXTRAS (sons, truques, treino).'],
  ['.master-meter', 'Medidor do master. LIMIT acende quando o limitador está segurando o volume para não distorcer.'],
  ['.fx-deck', 'Escolha em qual deck o efeito age.'],
  ['.fx-on', 'ON: liga/desliga o efeito no deck escolhido. Eco e reverb somem aos poucos ao desligar.'],
  ['.fx-pad', 'Quadro: encoste para ligar o efeito e solte para tirar. Para os lados, o tamanho em tempos; para cima, mais efeito.'],
  ['.fx-join', 'Juntar: usa mais de um efeito ao mesmo tempo.'],
  ['.fx-preset', 'Preset: vazio salva o efeito atual, cheio aplica. Segure para apagar.'],
  ['.fx-choice', 'ECO repete o som; REVERB é uma sala grande; FLANGER é o "avião"; TRANS picota no ritmo; PHASER gira; CRUSH é som de videogame antigo; FREEZE congela um instante da música.'],
  ['.fx-autogain', 'Auto-ganho: deixa todas as músicas no mesmo volume.'],
];

// Liga as dicas: escuta toques no app (sem atrapalhar) e mostra a frase.
// Usa pointerup (dedo saindo), não pointerdown: se a tela mudasse enquanto o
// dedo ainda está encostado, o toque podia cair fora do botão.
const FRESH_MS = 6000;   // no iPhone a dica é um balão, que some sozinho

export function setupTips(root, tipElement, isOn) {
  let timer = 0;
  root.addEventListener('pointerup', (event) => {
    if (!isOn()) return;
    const tip = tipFor(event.target);
    if (!tip) return;
    tipElement.textContent = tip;
    tipElement.classList.add('is-fresh');
    clearTimeout(timer);
    timer = setTimeout(() => tipElement.classList.remove('is-fresh'), FRESH_MS);
  }, { capture: true, passive: true });
}

export function tipFor(element) {
  for (const [selector, text] of TIPS) {
    if (element.closest?.(selector)) return text;
  }
  return null;
}
