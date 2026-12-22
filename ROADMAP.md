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

## V10, etapa 3: peças do visual novo ✅
- ✅ Linha da Apple: a capa dá a cor da tela (como no Apple Music), painéis escuros transparentes
- Decisão: a 1ª versão, preta e cinza, foi recusada por ser sem graça perto do visual antigo
- ✅ Peças em `css/ui.css`, com 6 tamanhos de letra, toque de 44 px ou mais e contraste testado
- ✅ Página de exemplos em `/exemplos/`, com uma amostra do Modo Pro
- Decisão: a 2ª versão ficou minimalista demais. A 3ª tem mais corpo: letra pesada (Archivo) no nome
  da música e no BPM, capa tingindo o deck, botões com volume e faders com pegador de metal
- Decisão: a letra é a do sistema (San Francisco) no iPad e no iPhone, e a Inter no PC,
  porque a licença da San Francisco não deixa levar o arquivo no app
- Decisão: vidro só na barra, nas janelas e nos avisos (é a regra da Apple, e desfocar
  por cima de waveform em movimento pesa no iPad)
- O app ainda usa o visual antigo. Próxima, depois do visual aprovado: etapa 4, navegação e tela Início

## Mais tarde / limites
- ⚠️ Stems (voz, batida, baixo): só como pré-processamento lento (~1 min por música num PC com WebGPU); no iPad não foi medido
- ❌ Controladora MIDI: o Safari do iPad não tem Web MIDI
- ❌ Placa de som com várias saídas: o Safari não deixa escolher saída
- ❌ Spotify: a política deles proíbe mixar
