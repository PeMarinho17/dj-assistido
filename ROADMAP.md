# Roadmap

Legenda: ✅ feito · 🔜 próximo · 📋 planejado · ⚠️ limitado no iPad (web) · ❌ impossível no Safari do iPad

## Feito
- ✅ 2 decks, crossfader equal-power, transição automática
- ✅ Waveform (zoom + visão geral), tocar para pular
- ✅ BPM automático com confiança, Sync, ÷2 / ×2
- ✅ Beatgrid, frases de 16/32 tempos, correção "1 AQUI"
- ✅ Transição que entra no começo da frase
- ✅ EQ de 3 bandas, filtro, troca de graves automática
- ✅ Sliders multitoque (vários dedos ao mesmo tempo)
- ✅ Biblioteca: várias músicas, BPM, tom (Camelot), energia, drop, "combina com a que está tocando"
- ✅ Auto DJ: escolhe a ordem, casa o drop com o fim da mistura, Pular/Segurar/Escolher
- ✅ Mestre das transições: 8 técnicas (mistura longa com EQ, troca de grave, filtro cruzado, eco, loop roll, freio, reverb, corte no 1) escolhidas pelo contexto, com explicação

## Etapa 5 — Biblioteca ✅
- Adicionar várias músicas de uma vez (no iPad não dá para escolher pasta, só vários arquivos)
- Analisar uma por vez e guardar só o resumo: BPM, tom (Camelot), energia, intro/drop/outro
- Guardar a análise no aparelho (IndexedDB) para não analisar de novo
- Busca, ordenar por BPM, tom e energia, selo "combina com a que está tocando"

## Etapa 6 — Auto DJ ✅ (+ etapa 6.5: técnicas de transição)
- Tela simples: lista + botões grandes "Pular" e "Segurar"
- Mostra o plano ("daqui a 32 tempos entra X no drop, troca de grave")
- Estilos de transição: Suave, Clube (bass swap), Echo out, Filtro, Corte
- Pontos de entrada e saída automáticos (mix-in/mix-out) por frase
- Escolhe a próxima por BPM, tom e energia; usa echo out quando o salto de BPM é grande

## Etapa 7 — Pré-escuta no fone ✅ (falta testar com cabo divisor de verdade)
- ✅ Cabo divisor: master no lado esquerdo e fone no lado direito (ChannelMerger)
- ✅ Botão 🎧 CUE por canal (antes do volume e do crossfader), mistura cue/festa, volume do fone
- ✅ Placa de som de 4 saídas no PC (1-2 festa, 3-4 fone), quando o navegador deixa

## Etapa 8 — Ferramentas de DJ ✅
- ✅ Hot cues (8 pads), cues automáticos (início, entrada, drop, saída)
- ✅ Loops (¼ a 32 tempos), beat jump, loop move
- ✅ Quantize, slip mode (nos loops)
- ✅ Pitch fader fino, nudge (empurrar a batida) e jog (arrastar a waveform)
- ✅ Waveform colorida por frequência, nomes das partes (intro/drop/break/outro)

## Etapa 9 — Efeitos ✅
- ✅ Beat FX sincronizados: eco, reverb, flanger, trans (o roll é o loop + SLIP da etapa 8)
- ✅ Botão SOS: loop de emergência de 8 tempos, desliga Auto DJ e efeitos
- ✅ VU meters e limitador no master; ganho automático (deixa as faixas no mesmo volume)

## Etapa 10 — Modos ✅
- ✅ Modo Fácil (Auto DJ + poucos botões) e Modo Pro (tudo), trocando sem parar o som
- ✅ Dicas na tela para iniciantes (próximo passo no Fácil, 💡 por controle no Pro)

## Etapa 11 — Extras ✅
- ✅ Gravar o set (MediaRecorder) e salvar o arquivo (.m4a no Safari, .webm no Chrome)
- ✅ Instalar na Tela de Início (manifest + service worker; offline só em endereço próprio)
- ✅ Keylock próprio (AudioWorklet leve): emenda onde a onda é mais parecida (estilo WSOLA)
- ✅ Histórico do que tocou + tracklist em .txt

## Etapa 12 — Visual ✅
- ✅ Tema novo (controladora à noite), ícones desenhados, tela inicial ilustrada
- ✅ Mixer reorganizado (transição em destaque; fone/frase e navegação embaixo) e versão compacta para telas baixas
- ✅ Capas das músicas e tela Visual
- ✅ iPhone: abas Deck A / Mixer / Deck B, em pé e deitado

## Etapa 13 — Teoria de DJ virou função ✅ (base: DJ Knowledge Base)
- ✅ Auto DJ: energia da noite, tom do final da música, um grave e um "médio cheio" por vez, saída só enquanto a música tem corpo, técnica por contexto, notas que ensinam
- ✅ Medidor de encaixe, SYNC que também encaixa a batida, troca de grave num toque
- ✅ Aba EXTRAS: sons, freio, rebobinar, duplicar deck, 3 curvas de crossfader
- ✅ Treino de batida e checagem da festa
- ✅ Músicas e correções guardadas no aparelho; "Set pronto"
- ✅ Stop protegido no ar; contagem até o drop; aviso "entre tons"
- ⚠️ Falta ouvir em caixa de som; alguns pares ainda ficam com ~30 ms de diferença no bumbo
- ❌ Detector de voz: testado e descartado (errava mais do que chutar)

## Etapa 14 — Mixagem mais natural ✅
- ✅ O app ensaia as opções de mistura e fica com a que soa melhor; efeitos viraram exceção
- ✅ Bumbo com bumbo (medido em milésimos), encontro de BPM no meio do caminho, reverb de sala e trava de tom novos
- ⚠️ Medido com 16 músicas no computador; falta o ouvido em caixa de som

## Etapa 15 — A capa ilumina a cabine ✅
- ✅ Luz da tela com as cores das capas, seguindo o som na mistura
- ✅ Auto DJ redesenhado, letra de cartaz, waveform na cor do deck, menos caixas e cores

## V10, etapa 1: rede de segurança ✅
- ✅ Teste no navegador que mexe em cada controle e confere o motor (`npm run test:tela`)
- ✅ Abre sem internet já depois da 1ª visita, e quando o Wi-Fi não responde
- ✅ Auto DJ mistura mesmo se a tela parar (relógio próprio)
- ✅ Histórico mostra a técnica da transição automática do Modo Pro

## V10, etapa 2: análise fora da tela ✅
- ✅ BPM, tom, energia e waveform calculados num Worker, com a mesma matemática
- ✅ Sem Worker (ou se ele morrer), a página faz a conta e o resultado é igual
- ✅ Trocar de música no meio do carregamento: vale sempre a última
- Decisão: um Worker para os decks e outro para a biblioteca, para o deck não esperar a fila

## V10, etapa 3: Modo Pro mais fácil de tocar, com o mesmo visual ✅
- Decisão: um visual novo (linha da Apple) foi desenhado numa página de exemplos e testado no iPad, mas
  o antigo agradou mais. A página saiu do app; ela continua no git, no commit `0f9cbc9`
- ✅ As duas waveforms no topo, na largura toda, uma em cima da outra e na mesma escala de tempo real:
  com SYNC, as batidas caem alinhadas na tela
- ✅ Barra de cima com menu, encaixe das batidas, medidor, REC e SOS (saíram do mixer para abrir espaço)
- ✅ No iPad em tela cheia, todo controle tem 44 px ou mais. No EQ, no volume e no pitch o dedo anda mais que o trilho
- ✅ iPad em pé: decks lado a lado e mixer embaixo. iPhone: as ondas aparecem em todas as abas
- ✅ 9.6: o Auto DJ não repete música. Cópia conta como a mesma, a memória dura 8 h e sobrevive a fechar o app,
  o que foi tocado na mão também conta e, quando a lista acaba, voltam as mais antigas
- ✅ 9.6: em funk, trap e sertanejo a nova não entra mais em cima do drop: entra pela intro e o drop cai sozinho.
  Troca no drop só com batida reta (house). O mixer encolhe até caber com o app instalado no iPad

## V10, etapa 4: menu e tela Início (9.7) ✅
- ✅ A tela de abertura virou o Início, no mesmo visual: modos, biblioteca, seus sets, Tela Visual e checagem da festa
- ✅ Botão Início no Modo Pro (no lugar de "Fácil") e no Auto DJ; o som não para e um toque volta
- ✅ Histórico separado por set, com data. "Limpar" pede um segundo toque
- ✅ Som cortado pelo aparelho no meio da festa: aviso só, e um toque em qualquer lugar traz de volta
- Decisão: "Sets" (montar um set) e "Análise" não entram no menu enquanto não existirem

## V10, etapa 5: Modo Fácil (9.8) ✅
- ✅ Fila de verdade: suas escolhas na frente e, depois, a previsão do app (a mesma conta que ele usa para escolher)
- ✅ Tocar numa música = ela é a próxima. "Trocar" pede outra ideia. Pela Biblioteca, "Pôr na fila"
- ✅ Plano em palavras simples: por que essa música, como ela entra e aviso quando não combina
- ✅ Desenho da troca com as curvas reais do áudio, e a energia da noite em barrinhas
- ✅ Jeito das trocas: suaves, equilibradas ou marcantes
- ✅ Corrigido: mudar a direção da pista descartava a música que você tinha escolhido
- Decisão: a previsão é só previsão. O app refaz a escolha a cada música, então a ordem pode mudar

## V10, etapa 6: Modo Pro (9.9) ✅
- ✅ Ondas: zoom com dois dedos, INTRO/DROP/BREAK/OUTRO na onda grande e a zona da troca (SAI / ENTRA)
- ✅ Decks: artista, tempo restante em destaque (vermelho nos últimos 30 s)
- ✅ Pads: vazio tracejado, último cue marcado, loop piscando e aviso quando estão travados
- ✅ Efeitos: quadro XY, juntar efeitos e 3 presets
- ✅ Corrigido: mexer na quantidade ou no tamanho do TRANS tirava o picotado do ritmo
- Decisão: o quadro ficou no lugar da fileira de tamanhos e do fader de quantidade (faz os dois com um dedo)
- Fora: zoom vertical (a onda já usa a altura toda) e regiões de voz (precisaria separar a voz da música)

## V10, etapa 7: Biblioteca (10.0) ✅
- ✅ Favoritas, etiquetas, playlists, playlists inteligentes, repetidas e músicas que não abriram
- ✅ Busca e filtros combinados; ordem por artista, mais novas e mais tocadas
- ✅ Ficha da música: corrigir nome e artista, analisar de novo, vezes tocada; e o mesmo para várias
- ✅ Artista, álbum e gênero lidos de dentro do arquivo (MP3, M4A, FLAC)
- Decisão: os arquivos de música nunca são alterados; o que você organiza fica no aparelho (localStorage, `dj-library-meta`)
- Decisão: tirar uma música agora pede dois toques, e "Limpar" virou Selecionar → Todas → Tirar
- Fora: pastas (a playlist faz o mesmo papel) e cópia das playlists entre iPad e iPhone (precisaria de conta na nuvem)

## V10, etapa 8: Montar set (10.1) ✅
- ✅ Criar, dar nome, adicionar, tirar, arrastar, desfazer, copiar e compartilhar a lista
- ✅ Tempo total, horário de cada música, BPM, tom, desenho da energia com as fases
- ✅ Aviso de passagem arriscada, sugestão de técnica, de outra música ou de uma no meio
- ✅ "Montar para mim" pelo tempo da festa; tocar no Auto DJ ou abrir no Pro na ordem do set
- Decisão: a mesma música não entra duas vezes no mesmo set; versões diferentes são cópias
- Decisão: a técnica no set é só sugestão; na hora, o Auto DJ ensaia com o som e escolhe a que soa melhor

## V10, etapa 10: Inteligência musical (10.2) ✅ parcial
- ✅ Onde tem voz, desenhado na onda grande e na pequena
- ✅ O Auto DJ e a Transição automática evitam duas vozes juntas e dizem isso na tela
- ✅ Medido em músicas que a rede não conhecia: acerta 96% dos trechos com voz e 91% dos sem voz (gabarito: separador
  de voz UVR-MDX, fora do app). Em estilos bem diferentes (piano, violino, ragtime) os sem voz ficam entre 76% e 96%
- ✅ 240 trocas planejadas: com mais de 2 s de duas vozes altas, de 15 para 3
- Decisão: a conta é separada do carregamento e só roda no Worker. Se não der, o app segue como antes
- Decisão: a voz só é procurada na música que está no deck; a biblioteca não é analisada de novo
- Já existiam: confiança do BPM, correção manual da grade, energia do set, sugestões com motivo
- Fora: separar voz, batida e baixo (o separador do gabarito levou cerca de meio minuto por minuto de música, num computador de 4 núcleos)
- Falta: usar a voz nas sugestões de próxima música (exigiria analisar a biblioteca toda de novo)

## V10, etapa 11: Performance (10.3) ✅ parcial
- ✅ Sampler: 4 bancos de 8 botões, sons do app, arquivo próprio, pedaço do deck, volume por som, loop no compasso
- ✅ Efeitos XY: já tinham entrado na etapa 6 (9.9)
- Decisão: som cortado em 30 s e só o banco aberto fica na memória, para não pesar no iPad
- Decisão: o loop muda de velocidade (e de tom) para caber na música, como um disco
- ⏸ Quatro decks: ficou para depois (tela e memória do iPad; o Auto DJ e o crossfader foram feitos para dois)
- ❌ Controladora MIDI: o Safari do iPad não tem Web MIDI

## V10, etapa 12: Performance Analytics (10.4) ✅
- ✅ Cada música tocada guarda também a energia e o tempo no ar; a gravação salva fica ligada ao set
- ✅ Relatório por set e lista das mais tocadas
- Decisão: só entra número que foi registrado. Set antigo, sem energia, diz que não tem
- Decisão: o treino não entra no histórico; a gravação só entra depois de salva

## V10, etapa 13: Practice Mode (10.5) ✅
- ✅ 10 lições: beatmatching, BPM, encaixe, pitch, troca de grave, filtro, transição, loop, frases e tons
- ✅ Cada lição mostra critérios medidos, com a meta e o que fazer quando faltou; guarda quantas vezes você passou
- Mudou: saiu a nota de 0 a 100 do treino antigo (era uma conta arbitrária); no lugar, as medidas
- Decisão: o treino usa a sua música nos dois decks, guarda o mixer antes e devolve ao sair
- Decisão: não começa com música tocando, para não cortar o som numa festa

## V10, etapa 14: DJ Assistant (11.0) ✅
- ✅ Explica a música no ar, aponta problemas (BPM, encaixe, dois graves, duas vozes, tom, volume, filtro esquecido, loop comprido, BPM incerto) e resolve com um toque
- ✅ Sugere a próxima, a hora e a técnica da troca; responde 10 perguntas e leva à lição do treino
- Decisão: são regras em cima das medidas do app, não um chat com IA (isso exigiria internet, conta e custo)
- Decisão: só abre quando você pede; com o Auto DJ ligado não oferece botão que mexa nos decks
- Falta do plano: etapa 9 (Google Drive, precisa de uma chave que só você pode criar)

## V10, etapa 11 (parte 2): quatro decks (11.1) ✅
- ✅ C e D com tudo que o A e o B têm; quatro ondas no iPad/PC, volume dos de trás no mixer, SYNC segue o deck mais alto
- Decisão: opcional e só na aba Extras; C e D só são criados quando você liga (memória do iPad)
- Decisão: dois painéis na tela, com troca por letra, em vez de quatro apertados: os botões continuam grandes
- Decisão: Auto DJ, transição automática e treino seguem com dois decks; ao ligar o Auto DJ, C e D saem em 2 s
- MIDI: não dá no Safari do iPad/iPhone (o Safari não tem Web MIDI)

## Mais tarde / limites
- ⚠️ Separar também batida e baixo: exigiria mais redes (mais download e memória); por enquanto só voz e base
- ❌ Controladora MIDI: o Safari do iPad não tem Web MIDI
- ❌ Placa de som com várias saídas: o Safari não deixa escolher saída
- ❌ Spotify: a política deles proíbe mixar

## Só voz e só base (11.2) ✅
- ✅ Botões Voz e Base em cada canal, com pitch, loop, cue, freio e sampler funcionando junto
- Medido em 16 músicas reais contra um separador bem maior: 7,8 dB (44,1 kHz) e 7,5 dB (48 kHz); sem separar daria 1,4 dB
- Decisão: rede Spleeter (MIT) só da voz, em 8 bits; a base é música menos voz, então voz + base = original
- Decisão: motor próprio em WebAssembly (18 KB) em vez de uma biblioteca de 15 MB
- Limite: a voz é mono e cada música separada usa mais ~50 MB enquanto está aberta

## Voz mais limpa (11.3) ✅
- ✅ Rede nova (MDX-Net, do Ultimate Vocal Remover), menor para baixar (7 MB) e bem mais limpa
- ✅ Voz em estéreo: em mono, o que estava só de um lado sobrava na base
- ✅ Motor refeito: convolução de Winograd e 2 ou 3 Workers dividindo a música; se um cai por falta de memória, os outros terminam
- Medido em 16 funks e mandelões contra um separador de 640 MB: limpeza da voz de 3,3 para 8,4 dB; voz que sobra na base de −9,7 para −15,7 dB
- Testado e descartado, porque não melhorou: 2 passadas, filtro de Wiener, porta de ruído, rede de 66 MB
- Limite: ~230 MB por Worker enquanto separa, e a voz pronta gasta a mesma memória que a música

## Transições com as mecânicas (11.4) ✅
- ✅ Toda técnica usa grave, filtro, volume e voz separada juntos; a voz só entra na conta se já estiver pronta
- ✅ Duas técnicas novas: Voz por cima e Voz na frente
- ✅ Só o trecho da troca é separado, por um Worker, com antecedência
- Decisão: com a voz separada, ela é medida; se quase não aparece, não fica sozinha
- Medido em 992 pares de músicas reais: tempo previsto com duas vozes juntas cai 77%
- Falta: ouvido de verdade; tempo e bateria no iPhone e no iPad

## Voz afinada e picote de voz (11.5) ✅
- ✅ Voz por cima e Voz na frente: a voz é afinada até 2 semitons (e o acerto fino da velocidade) enquanto canta sobre a outra
- ✅ Técnica nova: Picote de voz, com a sílaba achada no som da voz separada
- Medido em músicas reais: pedindo 2 semitons para cima ou para baixo, o som girou exatamente isso nas 12 medições
- Limite: em 82% de 992 pares (quase tudo funk) o tom de uma das duas é incerto, e aí a voz não é mexida
- Testado e descartado: achar o tom comparando a voz com a base da outra. Acertou 13 de 48, quase um chute

## Deck na mão (11.6) ✅
- ✅ Hot cues guardados por música, inclusive os automáticos que você apagou
- ✅ Botão CUE como nos CDJs, protegido quando o deck está no ar
- ✅ Tom na mão (±6 semitons) e COMBINAR com o outro deck
- ✅ Loop na mão: INÍCIO, FIM e SAIR
- ✅ Corrigir o tom achado pelo app, com volta ao original
- Decisão: o ponto do CUE e o tom na mão valem só enquanto a música está no deck; o que fica guardado são os hot cues e o tom corrigido
- Falta: ouvido de verdade nos ajustes de 3 semitons ou mais, em que a voz começa a soar artificial

## Disco e efeitos novos (11.7) ✅
- ✅ Aba DISCO: scratch para os dois lados, REVERSO e CORTA; com SLIP, volta no ritmo ao soltar
- ✅ Efeitos PHASER, CRUSH e FREEZE, no ritmo, com o quadro, o Juntar e os presets
- ✅ Virada: repetição cada vez mais curta com filtro e subida, até o começo da frase
- ✅ TRANS alinhado com o som que sai (estava 23 ms adiantado, o atraso do keylock)
- Medido: depois de um scratch com SLIP, o deck volta igual a um que ninguém tocou (a diferença fica a −67 dB)
- Decisão: o scratch não usa keylock nem o tom na mão, como num toca-discos; ao soltar, eles voltam
- Decisão: um "roll" separado não entrou, porque LOOP pequeno com SLIP já faz isso
- Falta: sentir no iPad o atraso entre o dedo e o som

## Ouvir a troca antes (11.8) ✅
- ✅ Prévia da troca inteira, no Auto DJ e no Modo Pro, com o desenho andando junto (tocar no desenho pula para o ponto)
- ✅ "Outro jeito": outra técnica para a mesma troca; o plano ouvido fica preso e é ele que acontece
- ✅ Fone dividido: só no fone. Fone desligado: não toca sem você pedir, e a música abaixa enquanto a prévia toca
- Medido em 4 pares de músicas reais: prévia e troca ao vivo com o mesmo volume e curva de volume 99,3% igual ou mais
- Decisão: a prévia não inclui os efeitos do quadro (ECO, CRUSH…) nem os decks C e D
- Falta: tempo de preparo no iPad e no iPhone (no computador, cerca de 2 s)

## Pronto para mostrar (11.9) ✅
- ✅ "Primeira vez? Ouça ele mixar": 3 músicas feitas pelo app; a primeira troca toca cerca de 20 s depois do toque
- ✅ Os exemplos saem sozinhos quando entram músicas de verdade
- ✅ "Mandar opinião", com versão, aparelho e últimos erros; nada é enviado sozinho
- ✅ Termos e privacidade
- ✅ Página de apresentação em `conheca/`, com imagem para o link no WhatsApp
- Decisão: nada de login nem cobrança ainda; depende do teste com pessoas e da plataforma escolhida
- Antes de cobrar: outra hospedagem (o GitHub Pages não é para negócio) e autorização por escrito da rede de voz

## Não repete música (12.0) ✅
- Causa achada numa festa simulada (Auto DJ de verdade, decks de mentira): a fila montada à mão passava por cima da memória da noite. Repetia em 39 de 40 festas pondo músicas uma a uma, e em 40 de 40 pondo playlist
- ✅ Um porteiro só (`#isRepeat`): automático, fila, playlist e troca passam por ele, e a que já está agendada é conferida de novo
- ✅ Digital do som (`song-print.js`): reconhece a mesma música de outro site, com outro nome, volume ou silêncio no começo
- Medido em 32 músicas reais: a mesma música difere em até 12% dos bits; músicas diferentes, em 46% ou mais. Corte em 30%
- ✅ Acabaram as novas: avisa quando faltam 3, toca as últimas inteiras e não repete sozinho. "Pode repetir" e "Festa nova" são toques seus
- ✅ Testes: `tests/no-repeat.test.mjs`, com 13 jeitos de mexer na festa
- Decisão: remix e versão bem mais curta ou longa, com outro nome, contam como outra música

## Mashup em 4 decks (12.1) ✅
- ✅ Cinco shows: Voz emprestada, Bate-boca, Conversa, Troca de corpo e Três em uma
- ✅ Níveis Leve, Forte e Absurdo, "Fazer um agora" e mapa ao vivo de quem canta e quem dá a batida
- ✅ O show fura a fila da separação de voz, e mede a velocidade do aparelho para escolher um que caiba
- ✅ Escalação conferida pelo som separado (não só pelo palpite de onde tem voz)
- Medido com músicas reais, gravando cada deck sozinho: sem buraco, uma voz por vez, 1 tempo de silêncio antes da volta
- Falta: medir no iPad de verdade quantos shows cabem por música e quanto gasta de bateria
