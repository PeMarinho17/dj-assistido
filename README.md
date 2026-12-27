# DJ Assistido

App web de DJ (HTML, CSS e JavaScript puro + Web Audio API) para iPad (Safari) e PC.
Sem framework e sem build: é só servir a pasta.

## Testar sem PC (iPad/iPhone)

O app fica numa página privada do claude.ai. A cada etapa ela é atualizada
e você só abre o link no Safari. O link é o mesmo de sempre.

## Rodar no PC

Na pasta do projeto:

```bash
python3 -m http.server 8000      # Windows: py -m http.server 8000
```

Abra http://localhost:8000

> Por que um servidor e não abrir o `index.html` direto? Os arquivos JS usam
> `import`/`export` (módulos), e o navegador bloqueia módulos em `file://`.

## Testar no iPad (mesma rede Wi-Fi do PC)

1. Descubra o IP do PC (`ipconfig` no Windows, `ip addr` ou `ifconfig` no Linux/Mac).
2. No Safari do iPad, abra `http://IP-DO-PC:8000`.
3. Se não abrir, libere a porta 8000 no firewall do PC.

## Estrutura

| Arquivo | O que faz |
|---|---|
| `js/main.js` | Monta o grafo de áudio e liga a interface |
| `js/audio-engine.js` | Cria o `AudioContext` e o volume master |
| `js/audio-unlock.js` | Libera o áudio no primeiro toque (regra do iOS) e recupera após interrupções |
| `js/wake-lock.js` | Tenta manter a tela acesa |
| `js/deck.js` | Um deck: carrega, toca, pausa, para |
| `js/deck-view.js` | Liga um deck aos botões da tela |
| `js/waveform-data.js` | Resume o áudio em picos/volume para desenhar |
| `js/waveform-view.js` | Desenha a waveform com zoom e a visão geral (tocar = pular) |
| `js/crossfader.js` | Crossfader com 3 curvas: Suave (equal-power), Cheia e Corte |
| `js/auto-transition.js` | Transição automática de 8 s |
| `js/audio-params.js` | Muda ganhos com uma rampa curta, sem estalos |
| `js/format.js` | Funções pequenas de texto (tempo, nome) |
| `js/bpm-detect.js` | Detecta BPM, confiança e primeira batida (análise offline) |
| `js/tempo-sync.js` | Matemática do sync: velocidade, semitons, dobro/metade |
| `js/sync-deck.js` | Ação de sincronizar um deck com o outro e explicar o que mudou |
| `js/beatgrid.js` | Grade de batidas e detecção do começo das frases (16/32 tempos) |
| `js/phrase-timing.js` | Calcula quando a música nova entra e de onde ela começa |
| `js/channel-strip.js` | Canal do mixer: EQ de 3 bandas (grave, médio, agudo) e filtro |
| `js/transition-fx.js` | Efeitos automáticos da transição: troca de graves e filtro |
| `js/mixer-view.js` | Monta os controles de cada canal no mixer (tocar no nome = neutro) |
| `js/touch-slider.js` | Deixa arrastar vários sliders ao mesmo tempo (um dedo em cada) |
| `js/key-detect.js` | Descobre o tom da música (código Camelot: 8A, 9B…) |
| `js/voice-detect.js` | Acha onde tem voz (rede neural pequena, roda no próprio aparelho) |
| `js/voice-model.js` | Os pesos dessa rede (arquivo gerado, não editar) |
| `js/voice-regions.js` | Das chances aos trechos com voz |
| `js/track-features.js` | Energia (1–10) e pontos de drop, entrada e saída |
| `js/compatibility.js` | Nota de "combina" entre duas músicas (BPM, tom depois do sync, energia) |
| `js/track-analyzer.js` | Analisa um arquivo e guarda só um resumo pequeno |
| `js/analysis-cache.js` | Guarda as análises no aparelho (IndexedDB) |
| `js/library.js` | Lista de músicas e fila de análise (uma por vez) |
| `js/library-view.js` | Tela da biblioteca (busca, ordenar, carregar no A/B) |
| `js/library-rows.js` | Cada linha da lista de músicas |
| `js/library-bar.js` | Listas (Favoritas, Repetidas, playlists) e painel de filtros |
| `js/library-pick.js` | Selecionar várias e mexer em todas de uma vez |
| `js/library-filter.js` | Contas da busca, dos filtros e das repetidas |
| `js/library-meta.js` | O que você diz das músicas: nome, favorita, etiquetas, playlists, vezes tocada |
| `js/song-sheet.js` | Ficha da música |
| `js/set-view.js` | Tela Montar set |
| `js/set-plan.js` | Contas do set: horário de cada música, passagens, fases e sugestões |
| `js/set-fix.js` | Janela que sugere outra música para uma passagem |
| `js/drag-order.js` | Arrastar para mudar a ordem (dedo, mouse ou setas) |
| `css/set.css` | Visual da tela Montar set |
| `js/song-tags.js` | Artista, álbum e gênero que vêm dentro do arquivo |
| `js/ask.js` | Janelinha que pede um nome |
| `css/library.css` | Visual da biblioteca e da ficha |
| `js/auto-dj-plan.js` | Contas do Auto DJ: quanto tocar de cada música e onde sair |
| `js/transition-styles.js` | As 11 técnicas de transição (receitas tempo a tempo) e a escolha pelo contexto |
| `js/transition-voices.js` | Prepara a voz separada do trecho da troca e mede se tem alguém cantando |
| `js/voice-key.js`, `js/voice-chop.js` | Quanto afinar a voz para combinar com a outra; picote de voz |
| `js/transition-planner.js` | Planeja a transição: qual técnica, quando, de onde a nova entra (casando o drop) |
| `js/transition-performer.js` | Executa a técnica no motor de áudio (curvas de crossfader, EQ, filtro, eco, roll, freio) |
| `js/send-fx.js` | Eco e reverb que continuam soando depois do corte ("rabo" do echo out) |
| `js/deck-tools.js` | Contas dos pads: hot cues com quantize, loops, beat jump, cues automáticos |
| `js/pad-actions.js` | O que cada pad faz no deck (salvar/pular cue, loop, pulo) |
| `js/pads-view.js` | Pads na tela: abas CUES / LOOP / PULO / TOM / DISCO, Q (quantize) e ✕ (apagar) |
| `js/mix-preview.js` | Prévia da troca: executa o plano num motor de áudio à parte e devolve o som |
| `js/mix-preview-card.js` | Janela "Ouvir a troca antes": tocar, outro jeito, fazer assim |
| `js/pro-mix-session.js` | O plano da prévia no Modo Pro (o do Auto DJ fica em `auto-dj.js`) |
| `js/mix-choice.js` | "Outro jeito": a próxima técnica possível, sem repetir |
| `js/disc-view.js` | Aba DISCO: meio disco de vinil, REVERSO e CORTA |
| `js/scratch.js` | Mão no disco: troca a música pelo scratch e devolve no ritmo |
| `js/scratch-worklet.js` | A agulha do scratch, no processador de áudio |
| `js/fx-worklet.js` | Efeitos CRUSH e FREEZE, no processador de áudio |
| `js/build-up.js` | Virada: repete cada vez mais curto até o começo da frase |
| `js/cue-button.js` | Botão CUE do deck, como nos CDJs |
| `js/cue-memory.js` | Hot cues que você salvou ou apagou voltam com a música |
| `js/song-memory.js` | Guarda uma informação por música no aparelho (cues, tom corrigido) |
| `js/key-names.js` | Nomes dos 24 tons e o tom corrigido por você |
| `js/key-sheet.js` | Janela para corrigir o tom, com acorde para comparar |
| `js/pitch-view.js` | Pitch fino (±8/16/50%) e nudge ◀◀ ▶▶ (segurar para empurrar a batida) |
| `js/track-sections.js` | Partes da música (INTRO, DROP, BREAK, OUTRO) pelo grave de cada frase |
| `js/beat-fx.js` | Efeitos no ritmo por deck: ECO, REVERB, FLANGER, TRANS, PHASER, CRUSH, FREEZE (¼ a 4 tempos) |
| `js/fx-view.js` | Página EFEITOS do mixer (deck, efeito, tamanho, quantidade, ON, auto-ganho) |
| `js/meters.js` | Limitador do master (segura em −1 dB) e medidores de volume (VU) |
| `js/loudness.js` | Auto-ganho: mede o volume como o ouvido (norma BS.1770, LUFS) e iguala todas |
| `js/modes.js` | Modo Fácil × Modo Pro (troca só a tela; o som continua) e a escolha salva no aparelho |
| `js/cover-art.js` | Capa (arte) que vem dentro do arquivo: MP3 (ID3), M4A e FLAC. Mostra nos decks, na biblioteca e no Auto DJ |
| `js/phone-tabs.js` | No iPhone: abas embaixo (Deck A / Mixer / Deck B) que mostram uma parte por vez |
| `js/now-playing-view.js` | Tela Visual: capa grande pulsando na batida, cores da capa no fundo, nome, artista e a próxima, sem controles |
| `css/stage.css` | A luz das capas, a tela inicial e o Auto DJ |
| `js/stage-light.js` | Luz de fundo com as cores das capas; na mistura ela acompanha o som |
| `js/song-strip.js` | A música inteira em barrinhas (tela do Auto DJ) |
| `css/pro.css` | Arrumação do Modo Pro em cada tela: barra de cima, as duas ondas, decks e mixer (só tamanho e lugar) |
| `css/icons.css` | Ícones desenhados (SVG). Num botão, basta `data-icon="play"`; a cor vem do texto |
| `tools/make-icons.py` | Gera o `css/icons.css` (para mudar ou criar um ícone, edite e rode `python3 tools/make-icons.py css/icons.css`) |
| `js/tips.js` | Dicas 💡: tocar num controle mostra o que ele faz |
| `js/keylock-worklet.js` | Keylock (🔒 TOM): muda a velocidade sem mudar o tom (roda num AudioWorklet) |
| `js/set-recorder.js` | Grava o som do master (⏺ REC) e salva o arquivo |
| `js/song-print.js` | A "digital" do som: reconhece a mesma música vinda de outro site ou com outro nome |
| `js/runout-notice.js` | O aviso de que as músicas novas estão acabando (Pode repetir, Festa nova) |
| `js/play-history.js` | Histórico do que tocou (guardado no aparelho) e a tracklist em texto |
| `js/extras-view.js` | Botões REC e a tela 📜 Histórico |
| `manifest.json`, `sw.js`, `icons/` | Instalar na Tela de Início e abrir sem internet (só no endereço próprio do app) |
| `js/cue-bus.js` | Pré-escuta no fone: divide o som (esquerda = festa, direita = fone) ou usa placa de 4 saídas |
| `js/cue-view.js` | Botões 🎧 CUE dos canais e controles do fone (modo, mistura, volume) |
| `js/groove.js` | Batida reta (house) ou quebrada (funk, trap): decide se a troca é no drop |
| `js/home-view.js` | Tela Início: modos, biblioteca, sets, checagem e o aviso de som pausado |
| `js/fx-pad.js` | Quadro XY dos efeitos |
| `js/fx-presets.js` | Presets de efeito guardados no aparelho |
| `js/wave-zoom.js` | Zoom das ondas com dois dedos (ou roda do mouse) |
| `js/transition-marks.js` | Onde a troca acontece em cada música, para desenhar nas ondas |
| `js/set-queue.js` | A fila do Auto DJ: suas escolhas e a previsão |
| `js/queue-view.js` | A lista "A seguir" na tela |
| `js/auto-dj-words.js` | O plano do Auto DJ em palavras simples |
| `js/transition-picture.js` | Desenho do volume das duas músicas na troca |
| `js/night-memory.js` | O que já tocou hoje, para o Auto DJ não repetir |
| `js/mashup-dj.js` | Diretor do mashup: escolhe a convidada, manda separar as vozes e põe o show no ar na frase certa |
| `js/mashup-shows.js` | Os shows: quem canta e quem dá a batida em cada pedaço, e os níveis (Leve, Forte, Absurdo) |
| `js/mashup-plan.js` | Contas: quem combina, que pedaço da convidada usar e onde o show cabe |
| `js/mashup-clip.js` | Abre a convidada e guarda só o pedaço que vai tocar |
| `js/mashup-mix.js` | Volumes das vozes e batidas, quem soa de verdade, e o respiro para trocar de voz |
| `js/mashup-player.js` | Agenda o show no relógio do áudio (vozes, batidas, grave, eco, picote) |
| `js/mashup-view.js` | Botão, ajustes e o mapa do mashup ao vivo |
| `js/same-song.js` | Descobre se dois arquivos são a mesma música |
| `js/set-brain.js` | Cérebro do set: arco de energia da noite, a melhor próxima (olhando também a seguinte) e o "Set pronto" |
| `js/rehearsal.js` | Ensaio: prevê como cada opção de mistura vai soar (buraco, som oco, vozes brigando) e dá nota |
| `js/kick-phase.js` | Acha onde o bumbo bate, com precisão de ~1 ms |
| `js/taste.js` | Aprende com as notas (Curti / Não curti) das transições |
| `js/beat-phase.js`, `js/beat-align.js` | Põem a grade em cima do bumbo e o bumbo da nova em cima do da que toca |
| `js/phase-meter.js` | Medidor de encaixe das batidas, em milissegundos |
| `js/bass-swap.js` | Botão "Trocar grave": troca no próximo compasso |
| `js/bass-mono.js` | Subgrave no centro (melhor em caixa de som de festa) |
| `js/sfx.js` | Sons de festa feitos na hora: subida, impacto, sirene, buzina |
| `js/deck-tricks.js` | Freio e rebobinar |
| `js/sampler.js` | Motor do sampler: toca, segura, loop que segue a batida |
| `js/sampler-timing.js` | Contas de tempo do sampler (compasso, velocidade do loop) |
| `js/demo-songs.js` | As 3 músicas de exemplo, feitas por código (sem direito autoral) |
| `js/demo-run.js` | "Primeira vez? Ouça ele mixar": cria os exemplos, liga o Auto DJ e pula para perto da troca |
| `js/feedback.js` | "Mandar opinião": junta texto, versão, aparelho e erros, e abre o compartilhar |
| `js/error-log.js` | Guarda no aparelho os últimos erros (só saem no "Mandar opinião") |
| `js/legal-view.js`, `termos.html` | Termos e privacidade, dentro do app e como página |
| `conheca/` | A página de apresentação, com um crossfader que toca de verdade |
| `js/sampler-sounds.js` | Os 8 sons que já vêm no app, feitos por código |
| `js/sampler-bank.js` | Põe som nos botões: do app, de arquivo ou de um deck |
| `js/sampler-store.js` | O que o sampler lembra entre uma festa e outra |
| `js/sampler-page.js`, `js/sampler-sheet.js` | Aba Sampler e a janela de cada botão |
| `js/wav.js` | Corta um trecho de áudio e transforma em `.wav` |
| `css/sampler.css` | Visual do sampler |
| `js/set-report.js`, `js/report-sheet.js` | Relatório de cada set: as contas e a janela |
| `css/report.css` | Visual do relatório |
| `js/extras-page.js` | Aba EXTRAS do mixer |
| `js/voice-split.js`, `js/voice-split-worker.js` | Separa a voz de um pedaço da música com uma rede neural, num Worker |
| `js/voice-maker.js`, `js/voice-files.js` | Divide a música entre 2 ou 3 Workers e junta os pedaços; baixa e guarda a rede |
| `js/stem-source.js`, `js/stem-view.js`, `css/stems.css` | Toca música e voz juntas; botões Voz e Base |
| `models/` | A rede (`voz2.bin`, 7 MB) e o motor dela (`voz2.wasm`, 32 KB; `voz2-rapido.wasm` para navegadores novos); licença em `LICENCA.txt` |
| `tools/voz/` | Código do motor (C) e o conversor da rede. `npm run voz` recompila |
| `js/four-decks.js`, `css/four-decks.css` | Quatro decks: cria o C e o D, troca de painel e solta a memória |
| `js/assistant.js` | Assistente: o que está errado, o que fazer e quando trocar (só regras e texto) |
| `js/assistant-state.js` | Junta as medidas que o assistente usa |
| `js/assistant-help.js` | Perguntas e respostas de quem está começando |
| `js/assistant-view.js`, `css/assistant.css` | Janela do assistente |
| `js/trainer.js` | Roda uma lição do treino nos dois decks e devolve o mixer depois |
| `js/lessons.js`, `js/lesson-checks.js` | As 10 lições, e as medidas com a meta de cada uma |
| `js/practice-view.js`, `css/practice.css` | Lista de lições, barra do treino e a checagem da festa |
| `js/gig-check.js` | Checagem automática antes da festa |
| `js/song-store.js` | Guarda as músicas no aparelho (IndexedDB) |
| `js/grid-memory.js` | Lembra as correções de BPM e de "1" que você fez |
| `js/auto-dj.js` | Auto DJ: carrega, sincroniza e agenda as transições sozinho (Pular, Segurar, Escolher) |
| `js/analyzer.js` | Manda a análise das músicas para um Worker (e faz na página, se ele não existir) |
| `js/analysis-worker.js` | O Worker: roda as contas fora da linha da tela |
| `js/analysis-jobs.js` | Quais contas são: o resumo da biblioteca e os dados do deck |
| `js/clock.js` | Relógio do Auto DJ e do histórico: não para se a tela parar |
| `js/auto-dj-view.js` | Tela simples do Auto DJ (tocando agora, plano, próximas, botões grandes) |
| `tests/` | Testes no Node com músicas sintéticas (house, trap, mandelão) |

## Tela bloqueada no iPad

O Safari pode suspender o áudio quando a tela bloqueia. Para tocar em festa:

- Ajustes → Tela e Brilho → Bloqueio Automático → **Nunca** (o mais garantido).
- Deixe o iPad na tomada.
- Opcional: Acesso Guiado (Ajustes → Acessibilidade) prende o iPad no app e evita toques acidentais fora dele.
- O app pede para manter a tela acesa (Wake Lock), mas isso só funciona em `https://`
  ou `localhost`. Pelo IP da rede (`http://192.168...`) não funciona.
- Se o áudio for pausado pelo sistema, a tela "Toque para começar" volta: um toque retoma.

## Depurar no console

Abra o console do navegador (F12 no PC) e digite `dj`. Exemplos:

```js
dj.crossfader.inputA.gain.value   // ganho atual do lado A
dj.deckA.position                 // posição (s) da música no deck A
```

## Testes

O detector de BPM e a matemática do sync não dependem da tela, então rodam no Node:

```bash
npm test
```

`tests/synth.mjs` gera "músicas" sintéticas (house, trap em half-time, mandelão
com tamborzão 3-3-2 e ruído) para conferir BPM e confiança sem arquivos reais.

Teste no navegador (abre o app, mexe em cada controle e confere o motor de áudio;
precisa do Playwright com Chromium e leva uns 4 minutos):

```bash
npm run test:tela
```

## Antes de cada commit

```bash
npm run offline
```

Atualiza no `sw.js` a lista de arquivos e a versão que ficam guardadas para abrir sem
internet. Se esquecer, o `npm test` avisa.

## Mashup em 4 decks

No Auto DJ, o botão **Mashup** liga os níveis Leve, Forte e Absurdo ("Fazer um agora" pede um já).
No meio da música, o app separa voz e batida e traz convidadas nos decks C e D: a voz de uma vai
para a batida da outra, as duas vozes respondem uma à outra, ou três músicas viram uma.

- **Uma batida (com o grave) e uma voz por vez.** As trocas caem no silêncio entre as palavras.
- **Tudo na frase**, no mesmo BPM e num tom que combina. Longe demais (mais de 10% de BPM) não entra.
- **Sempre termina igual:** picote da voz, o grave some, um tempo de silêncio e a música volta inteira.
- **Só convidada que ainda não tocou hoje**, no máximo 2 vezes por festa.
- Depois de separar, o app ouve cada pedaço: quem está calada dá a vez, batida vazia é trocada, e sem jeito ele desiste.
- O tamanho do show segue a velocidade do aparelho para separar vozes. Não deu tempo? A música segue normal.

## Técnicas de transição do Auto DJ

| Técnica | Quando o Auto DJ usa |
|---|---|
| Mistura longa (fader devagar) | mesmo BPM, tons que combinam, energia parecida |
| Troca de grave | mesmo BPM (o clássico de clube) |
| Filtro cruzado | mesmo BPM, tons que chocam ou para variar |
| Voz por cima | mesmo BPM e a que sai está cantando: a voz dela fica 16 tempos sobre a batida nova |
| Voz na frente | mesmo BPM e a nova começa cantando: a voz dela chega antes da batida |
| Eco (echo out) | BPM muito diferente (mais de 8%) |
| Loop roll | raro: energia subindo, nova com drop |
| Freio de vinil | raro: troca de clima |
| Lavagem de reverb | energia descendo bastante |
| Corte no 1 | BPM muito diferente |
| Picote de voz | nova com drop: uma sílaba da voz repete no ritmo por 8 tempos e a nova cai |

Com até 8% de diferença as duas se encontram no meio: a que toca anda metade do
caminho, devagar, antes da troca. Antes de cada transição o app **ensaia** as opções
(onde sair, onde entrar, por quanto tempo) e fica com a que vai soar melhor.

Todas mexem em mais de uma coisa ao mesmo tempo (receitas em `transition-styles.js`):

- **Grave**: só uma música tem grave por vez.
- **Filtro**: sobe na que sai nos 8 tempos antes do drop, para dar tensão.
- **Voz**: uma de cada vez nas misturas, e a última palavra sai no eco. Nos cortes, a batida some e a voz segura sozinha até a nova entrar.
- **Eco e reverb**: só no finzinho.

A voz do trecho da troca é separada antes, com calma (`transition-voices.js`). Não ficou
pronta, ou ninguém canta ali? A técnica acontece igual, só com grave, filtro, volume e
efeito. Dá para desligar em Auto DJ → Ajustes finos → Voz separada nas trocas (gasta menos bateria).

**Voz afinada** (`voice-key.js`): na Voz por cima e na Voz na frente, se os tons chocam, a voz
sobe ou desce até 2 semitons para combinar com a batida da outra. Só acontece quando o app
tem certeza do tom das duas; em muito funk ele não tem, e aí não mexe.

Ele evita repetir a mesma técnica seguida. Referências: [Native Instruments](https://blog.native-instruments.com/dj-transitions/),
[Digital DJ Tips](https://www.digitaldjtips.com/the-only-five-dj-transitions-youll-ever-need/),
[Mixgraph](https://www.mixgraph.io/learn/dj-transition-techniques),
[DigitalDJPool (EQ)](https://digitaldjpool.com/blog/dj-eq-mixing-for-beginners/).


## Pré-escuta no fone (CUE)

O iPad tem uma saída estéreo só. No modo **Fone: dividido**, o lado esquerdo leva o
que a festa ouve e o direito leva a pré-escuta (os dois em mono). Com um **cabo divisor
de DJ** (um P2 estéreo que vira dois P2 separados: esquerda e direita) o lado esquerdo
vai para a caixa e o direito para o fone. Para testar, um fone comum já serve.
Em PC com placa de som de 4 saídas aparece o modo **4 saídas** (1-2 festa, 3-4 fone).

## Pads do deck

- **CUES**: 8 hot cues. Pad vazio salva o ponto; pad cheio pula para ele. ✕ e depois o pad apaga.
  Os pads 1-4 se preenchem sozinhos com Início, Entrada, Drop e Saída quando a biblioteca analisa a música.
  O que você salva ou apaga fica guardado e volta na próxima vez que a música entrar num deck.
- **Botão CUE** (embaixo, ao lado do Play): parado, marca o ponto; segure para ouvir dali e solte para voltar. Segurando, o Play deixa tocando.
  Com a música tocando, volta ao ponto e para. No ar, precisa segurar 0,6 s.
- **TOM**: −1 e +1 mudam um semitom (até 6) sem mexer na velocidade; o pad do meio volta ao original. **COMBINAR** acha o menor ajuste, até 2 semitons, para casar com o outro deck.
  **Corrigir o tom** abre os 24 tons, com um acorde para comparar de ouvido. A correção vale na biblioteca, nas sugestões e no Auto DJ.
- **DISCO**: gire o vinil com o dedo para arranhar (direita = frente). Com o SLIP aceso, ao soltar a música volta no ritmo; apagado, segue de onde você parou.
  **REVERSO** toca ao contrário enquanto você segura; **CORTA** fecha o som enquanto você segura.
- **Ouvir antes** (fone ao lado de "Transição automática", e no Auto DJ): toca a troca inteira antes de ela acontecer. "Outro jeito" muda a técnica.
  O que você ouviu é o que acontece. Com o Fone dividido, só você ouve; com ele desligado, sai na caixa e a música abaixa.
- **Virada** (aba Extras): nos 8 tempos antes da próxima frase, repete 1 tempo, ½ e ¼, tira o grave e solta tudo no 1. Tocar de novo cancela.
- **Loop na mão** (aba LOOP): INÍCIO marca onde começa, FIM fecha e já repete, SAIR segue a música. INÍCIO com o loop rodando encurta.
- **LOOP**: loops de ¼ a 32 tempos, sem buraco (o motor de áudio faz a volta). O mesmo pad de novo sai do loop.
- **PULO**: beat jump de 1, 4, 16 ou 32 tempos. Dentro de um loop, o loop anda junto.
- **Q** (quantize): cues e loops grudam na batida, e o pulo para um cue mantém o ritmo.
- **SLIP** (aba LOOP): ao sair do loop, a música volta para onde estaria se nunca tivesse entrado nele.
- **Pitch** fino com faixa de ±8, ±16 ou ±50%, e **nudge** (◀◀ ▶▶): segure para frear ou acelerar 4%.
- **Jog**: arraste a waveform com zoom. Tocando, o arraste empurra a batida; pausado, move a agulha.
- **Zoom**: dois dedos na mesma onda (roda do mouse no PC). Vale para as duas ondas.
- **SAI / ENTRA**: zona clara nas ondas, onde a transição automática ou o Auto DJ vai fazer a troca.
- **Waveform em três faixas**, na cor do deck: cor cheia = grave (bumbo), clara = médio (voz, synth), branca = agudo.
- **Partes da música**: faixa colorida (INTRO, DROP, BREAK, OUTRO) embaixo da visão geral e etiqueta da parte atual.
- Com o Auto DJ ligado ou durante uma transição, pads, pitch, nudge e jog ficam travados.

## Efeitos e volume (etapa 9)

- Aba **EFEITOS** no mixer: escolha o deck e o efeito (ECO, REVERB, FLANGER, TRANS, PHASER, CRUSH, FREEZE). No **quadro**, encostar liga
  e soltar tira: para os lados muda o tamanho (¼ a 4 tempos), para cima aumenta. **ON** deixa ligado.
  **Juntar** usa mais de um ao mesmo tempo. Os 3 presets: vazio salva, cheio aplica, segurar apaga.
  O ECO e o REVERB deixam o "rabo" ao desligar.
- **🆘 SOS**: desliga o Auto DJ, a transição e os efeitos, e põe a música que está tocando num loop de 8 tempos.
- **Medidores**: master (esquerda/direita) e um por canal. Verde, amarelo e vermelho.
  A luz **LIMIT** acende quando o limitador está segurando o volume.
- **Auto-ganho**: cada música recebe um ganho (−9 a +6 dB) para todas tocarem no mesmo volume.

## Modos (etapa 10)

- **Modo Fácil**: a tela do Auto DJ vira a principal. Botões grandes, SOS, "＋ Mais músicas" e uma
  dica que muda conforme o momento (adicionar músicas → iniciar → pular/segurar).
- **Modo Pro**: a tela completa. O botão **💡** liga as dicas: tocar num controle explica o que ele faz.
- A tela inicial pergunta o modo; o app lembra. Trocar de modo não para o som.

## Sampler

- Aba **Sampler** do mixer: 4 bancos de 8 botões que tocam por cima da música. O banco Festa já vem com sons.
- Toque num **+** para pôr um som: arquivo do aparelho (até 30 s), 8 tempos do deck (ou o loop ligado) ou um som do app.
- **Editar** e depois um botão: nome, volume, "Toca inteiro", "Enquanto seguro" ou "Loop".
- Loops entram no começo do compasso e seguem o BPM da música no ar. **No tempo** faz os outros sons esperarem a batida.
- Toque de novo no banco aberto para mudar o nome dele. No PC, as teclas 1 a 8 tocam os botões. **SOS** também para tudo.

## Relatório dos sets

- Início → **Seus sets** → **Relatório**: duração, BPM e energia médios, tempo por música, tons que combinaram, como as músicas entraram e a gravação salva.
- **Mais tocadas** soma todos os sets. **Apagar este set** pede um segundo toque.

## Só voz e só base

No topo de cada canal do mixer: **Voz** toca só a voz e **Base** toca a música sem a voz. Tocar de novo volta ao normal. Ideia clássica: SYNC, **Voz** numa música e **Base** na outra.

- A separação acontece no aparelho, só quando você pede, e começa pelo trecho que está tocando. Nada é enviado.
- Na primeira vez baixa 7 MB; depois fica guardado e funciona sem internet. Use uma vez antes da festa.
- A conta é pesada: a voz leva alguns segundos para entrar, e a música inteira continua sendo feita enquanto toca.
- Não é perfeito: voz muito mexida (picotada, com muito efeito) ainda deixa um resto.
- Crédito da rede: [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui) e seus desenvolvedores (ver `models/LICENCA.txt`).
- Com **Voz** ligado, "Pegar do deck" no sampler grava só a voz.

## Quatro decks

Na aba Extras, **4 decks** abre o C (lado do A no crossfader) e o D (lado do B). Cada lado mostra um deck; a letra redonda no topo troca para o outro sem mexer no som (acesa = tocando). Cada deck tem pads, pitch, EQ, efeito e fone próprios. Auto DJ, transição automática e treino usam só o A e o B. Para voltar a dois, pare o C e o D e toque em **4 decks** de novo: as músicas deles saem da memória.

## Assistente e Treino

- **Assistente** (Início ou aba Extras): explica a música no ar, aponta o que arrumar com um botão que resolve, sugere a próxima e a hora de trocar. São regras do próprio app: funciona sem internet e nada sai do aparelho.
- **Treino** (aba Extras): 10 lições com medidas e metas. Usa a sua música nos dois decks e devolve o mixer como estava. Não começa com música tocando.

## Extras (etapa 11)

- **⏺ REC** (mixer, ou no topo do Modo Fácil): grava o que sai no master. Toque de novo para parar e
  em **💾 Salvar set**. Safari salva `.m4a`, Chrome salva `.webm`. No iPad vai para Arquivos › Downloads.
- **📜 Histórico**: lista o que tocou de verdade (com a hora e se foi manual ou Auto DJ).
  Dá para salvar a tracklist em `.txt` ou copiar.
- **🔒 TOM** (keylock, ao lado do pitch): acelera/desacelera sem a música ficar "fina" ou "grossa".
  É experimental: em mudanças grandes o som pode "tremer" um pouco. Vem desligado.
- **Tela de Início**: o app tem ícone e manifest. Funciona de verdade (tela cheia + offline) só quando
  o app tem endereço próprio (ex.: GitHub Pages); no link do claude.ai vira só um atalho.

## Visual

- Tema "controladora à noite": fundo grafite, deck A **azul**, deck B **coral**, faders com tampa clara.
- Cores com significado no app todo: **verde** = tocar/adicionar, **azul→coral** = transição,
  **vermelho** = parar/emergência/gravando, **amarelo** = atenção/dicas.
- Botão ou aba **branca** = o que está escolhido.
- Fonte: Archivo, guardada em `fonts/` (funciona sem internet).
- Ícones desenhados no lugar de emojis (ficam iguais no iPad e no PC).
- **Biblioteca**: busca por nome, artista, etiqueta, tom ("8A") ou BPM; filtros que se somam; favoritas (estrela);
  playlists e playlists inteligentes (salvam os filtros e se atualizam sozinhas); aviso de músicas repetidas.
  Tocar no nome ou nos "…" abre a **ficha**: corrigir nome e artista, etiquetas, analisar de novo e tirar.
  **Selecionar** faz isso com várias. "Pôr estas na fila do Auto DJ" manda a lista aberta, na ordem que combina.
  Uma música conta como tocada depois de 30 s no ar.
- **Voz na onda**: o fio rosa em cima mostra onde tem alguém cantando. É uma estimativa: aparece um ou dois segundos
  depois de a música carregar, e violino ou synth que "canta" pode enganar. O Auto DJ usa isso para não juntar duas vozes.
- **Montar set**: escolha as músicas antes da festa e arraste pela alça para mudar a ordem. "Montar para mim" faz um
  set do tempo que você pedir. O desenho mostra a energia (largura = tempo). Entre duas músicas aparece se a passagem é
  boa e uma sugestão de técnica; toque nela para trocar a música ou pôr uma no meio. "Tocar no Auto DJ" segue a sua
  ordem; "Abrir no Pro" põe as duas primeiras nos decks e deixa o set aberto na Biblioteca.
- Capa da música (se o arquivo tiver): no deck (com um brilho das cores dela no fundo), na biblioteca e no Auto DJ.
- Endereço próprio (instalável na Tela de Início): https://pemarinho17.github.io/dj-assistido/
- **Tela Visual** (botão Visual no mixer ou no Auto DJ): só para olhar enquanto toca. Mostra a música que o público está ouvindo e troca sozinha na transição. Tocar na tela volta.

## iPhone

- Em tela pequena (largura até 700px ou altura até 500px) aparecem **abas embaixo**: Deck A, Mixer e Deck B.
  Uma parte por vez; o app lembra a última aba. A aba do deck mostra a música e uma bolinha verde quando ele toca.
- **Em pé**: tudo em uma coluna, botões grandes. **Deitado**: deck e mixer em duas colunas (melhor para mixar).
- Biblioteca, Auto DJ, modo Fácil, tela Visual e a tela inicial também se ajustam à tela pequena.
