# Aviator · Recolha de rondas

Extensão de Chrome que guarda e estuda cada ronda do Aviator que aparece no ecrã. Não clica, não aposta e não lê a conta.

- `config.json` (fora do Git) tem a chave do Neon, que só permite inserir: `{ "neon": "postgresql://…" }`. Sem ele, tudo fica só no PC.
- `earlier.json` (também só no pacote) leva as rondas já enviadas, para uma cópia nova não começar do zero: `NEON_READER=postgresql://reader:… node tools/earlier.js <pasta do pacote>`. Só entra numa cópia vazia.
- A `key` do manifesto fixa a identidade da extensão: uma versão nova guarda as rondas mesmo carregada de outra pasta. Não a mudes.
- As ideias testadas e as regras de outros jogadores estão em `lib/ideas.js`.
- A luz no topo do painel (`lib/light.js`) diz se a próxima ronda é uma oportunidade. É julgada sozinha depois de cada ronda, mesmo com o painel fechado: quando fica verde diz "Entrar agora", o ícone mostra "SIM", salta uma notificação e o aviso segue logo para o Neon, tal como a instalação de uma versão (as rondas seguem de 10 em 10 minutos, ou uma a uma enquanto o painel estiver aberto). No vermelho diz "Não entrar agora". Por baixo, "Voo a voo" (`flights.js`) diz a cada queda até onde foi o voo e até onde pode ir o próximo, segundo o robô, com os acertos dele ao lado da sorte. Se a voz estiver ligada, o painel aberto diz isso em voz alta até 7 segundos depois da queda. Fica verde só quando uma ideia provou lucro nos últimos 30% das rondas (p < 0,0001, a dividir pelas ideias que pareciam boas) e se verifica nesse momento. Perguntada depois de cada ronda, não ficou verde em nenhuma de 221 noites sorteadas, nem nas 765 rondas que julgou na noite 1. Num jogo viciado de propósito depois de 3 azuis, fica verde nesse momento.
- No separador "Palpites", o robô (`lib/robot.js`) diz até onde vai o próximo voo: 1x, 2x, 3x, 4x, 5x ou 10x. A tabela dele mostra quantas vezes acertou e quantas acertava à sorte nos mesmos voos.
- O separador também mede cada palpite em todas as rondas e diz o que uma hora assim dá em média. Também conta as chuvas (apostas grátis) que caem no chat aberto.
- O separador "Estudo" procura padrões nos primeiros 70% das rondas e só acredita nos que continuam a dar lucro nos últimos 30%.
- Análise de tudo o que chegou ao Neon: `NEON_READER=postgresql://reader:… node tools/analyse.js [desde]`. Já traz a regra fixada para a noite 2.
- Novidades para a conversa: `NEON_READER=postgresql://reader:… node tools/watch.js [minutos]` espera por uma luz verde, uma pista, uma versão nova, o jogo fechado ou a falta de rondas, diz o que foi e acaba. Uma mensagem demora mais do que os 9 segundos entre a queda e a partida seguinte, por isso o sinal de cada ronda é o do painel.
- A luz só julga a partir de 500 rondas. Com menos, a sorte engana: na noite 1, depois de 100 rondas, 96 das 216 ideias pareciam dar lucro. Só 9 continuaram a ganhar nas seguintes, e jogar as 96 perdia 7 MZN em cada 100.
- Testes: `node --test test/unit.test.js test/stats.test.js`, `node test/study.js`, `node test/earlier.js` e `node test/e2e.js` (abre a extensão no Chromium com um jogo falso; se houver `config.json`, envia rondas de teste para o Neon, por isso dá-lhe em `TEST_CLIENT` um cliente já posto em `test_clients`).

## Como o jogo decide

- Cada resultado sai de quatro chaves: a do operador, cuja impressão digital aparece antes da ronda, e as dos três primeiros jogadores a apostar. Cada sala tem os seus resultados.
- Fórmula reconstruída pela comunidade, que a Spribe não publica: `max(1, floor(97 · 2^52 / (2^52 − h)) / 100)`, em que `h` são os primeiros 13 símbolos do SHA-512 das chaves.
- O avião cai logo antes do valor mostrado: uma saída igual ao valor da queda perde. Por isso uma saída em x é paga em 0,97 / (x + 0,01) das rondas: 95,1% em 1.01x, 48,3% em 2x, 9,7% em 10x.
- Uma hora são 184 rondas. Apostar 5 MZN em cada uma perde em média 28 a 36 MZN, e a hora acaba a ganhar 0,1% das vezes em 1.01x, 29% em 2x e 42% em 10x.

Até à versão 1.5, uma saída igual ao valor da queda contava como ganha. As contas abaixo já têm a regra certa.

## Noite 1 (29/30 de dezembro de 2026, 1.265 rondas)

- Os resultados batem com um retorno de 97% e rondas independentes. Nenhuma das 216 ideias passou.
- Nada do que se vê antes da partida (apostas, jogadores, pausa, ronda anterior) tem ligação com o resultado.
- Não há palpite de 98% ou 99%: 62 rondas (4,9%) caíram em 1.00x ou 1.01x. Sair em 1.01x acertou 95,1% das vezes, precisava de 99,0% para empatar e perdeu 250 MZN com apostas de 5 MZN.
- Procurei momentos mais seguros com 20.100 regras. As 175 que davam 98% ou mais nos primeiros 70% das rondas deram em média 96,5% nos últimos 30%, abaixo de todas as rondas dessa parte (96,8%).
- Uma pista fraca: quanto mais cedo sai a primeira pessoa, mais longe o voo tende a ir (rho −0,10 com o que falta do voo). Não deu lucro nos últimos 30%. A ligação só aparece nos voos que caem entre 1.2x e 1.5x (nos de 1.5x para cima: rho −0,03, p = 0,34).

Regra fixada antes da noite 2, para não escolher depois de ver os dados:

1. A ligação tem de voltar a ser negativa, com p < 0,05 num só lado.
2. "Primeira saída até 6,13 s depois de abrirem as apostas: ficar até 5x; senão sair em 1,1x" tem de dar lucro acima da margem de erro.

### Desafio de 20 para 400 MZN na noite 1

Jogado nas 965 rondas depois das primeiras 300, com cada palpite feito só com as rondas anteriores e tudo apostado em cada um. O teto num jogo com 97% de retorno é 4,85% (um só tiro a 20x).

| Quero acertar em | Jogos | Chegaram a 400 | Resultado |
|---|---|---|---|
| Máximo | 50 | 0 | −977 MZN |
| 90% | 106 | 1 | −1.689 MZN |
| 80% | 207 | 2 | −3.278 MZN |
| 65% | 352 | 6 | −4.602 MZN |
| 50% | 503 | 22 | −1.191 MZN |

### Dizer até onde vai cada voo

Cada previsão foi feita antes da partida, só com as rondas anteriores e o que o ecrã mostra antes de o avião sair. Certo em "1x" é cair antes de 2x; certo em "3x" é passar de 3x.

| Robô | Acertou | À sorte | Com apostas de 5 MZN |
|---|---|---|---|
| Sequência dos últimos 2 resultados | 38,7% | 38,2% | −100 MZN |
| Sequência dos últimos 3 resultados | 35,7% | 34,8% | −195 MZN |
| 40 momentos mais parecidos | 33,8% | 34,4% | −335 MZN |
| O valor que está em falta | 29,9% | 30,3% | −255 MZN |
| O valor que está a sair mais | 35,4% | 36,5% | −125 MZN |
| Árvores de decisão | 35,9% | 37,7% | −415 MZN |
| Floresta aleatória | 34,5% | 37,4% | −475 MZN |
| Regressão | 38,2% | 39,1% | −275 MZN |
| Rede neuronal | 32,1% | 35,4% | −385 MZN |
| O da extensão (965 rondas) | 32,5% | 33,1% | −305 MZN |

Os nove primeiros falaram em 834 rondas. Nenhum é melhor do que a sorte: o mais adiantado tem p = 0,27. Com um padrão escondido de propósito em rondas inventadas (metade dos voos depois de um roxo passa de 5x), o da extensão apanha-o numa noite. Um padrão raro ou fraco pode precisar de várias noites.

### Regras de outros jogadores na noite 1

Apostas de 5 MZN, como a extensão as mede. Nenhuma foge ao acaso: a única que acabou acima de zero teve 43 apostas, e o acaso dá isso ou melhor uma vez em cinco. Em 2 milhões de rondas sorteadas com a fórmula acima, todas perdem entre 2 e 4 MZN por cada 100 apostados, o mesmo que apostar às cegas.

| Regra | Apostas | Acertou | Resultado |
|---|---|---|---|
| 2x, depois de 3 azuis seguidos | 198 | 43,4% | −130 MZN |
| 2x e 10x, depois de 4 azuis seguidos | 112 | 41,1% | −310 MZN |
| 10x, depois de 5 azuis seguidos | 66 | 3,0% | −230 MZN |
| 10x, depois de 20 rondas sem rosa | 225 | 7,1% | −325 MZN |
| 10x, depois de 3 roxos seguidos | 71 | 8,5% | −55 MZN |
| 10x, logo depois de 1.00x | 53 | 7,5% | −65 MZN |
| 2x, na 7.ª ronda depois de 1.00x | 43 | 55,8% | +25 MZN |
| 10x, na 6.ª e 7.ª ronda depois de uma rosa | 137 | 8,0% | −135 MZN |
| 10x, 3 a 5 minutos depois de uma rosa | 727 | 8,7% | −485 MZN |
| 10x, 10 minutos depois de uma rosa | 303 | 7,6% | −365 MZN |
| 10x, 5, 10, 12, 15 e 20 minutos depois de uma rosa | 914 | 9,1% | −420 MZN |
| 10x, no minuto da rosa mais a soma dos algarismos | 270 | 9,3% | −100 MZN |
| 10x, nos minutos acabados em 2, 4, 6 e 8 | 513 | 8,2% | −465 MZN |
| 10x, nos minutos 02, 03, 08, 09, 20 a 22 e 57 a 59 | 189 | 8,5% | −145 MZN |
| 10x, das 2h às 4h da manhã | 375 | 7,7% | −425 MZN |
| 10x, com pouca gente a jogar | 356 | 8,4% | −280 MZN |

Dobrar depois de perder (saída em 2x) gastou 500 MZN em 158 apostas e 5.000 MZN em 336. Triplicar gastou os 500 em 290 e os 5.000 em 406.

Fontes, das quais só foi possível ler excertos: [Mentoria](https://pt.scribd.com/document/730327494/Mentoria-240501-210507), [Pink theories](https://www.scribd.com/document/832193531/AVIATOR-ALL-LESSON-PINK-THEORIES-BOOCK), [Pink knowledge](https://www.scribd.com/document/949120956/aviator-pink-knowledge-sir-timoth), [Análise gráfica](https://pt.slideshare.net/slideshow/813598969-analise-grafica-no-aviator-pdf/285831748), [calculadora da vela rosa](https://jploseraviator.lovable.app/), [vídeo dos 3 a 5 minutos](https://www.youtube.com/watch?v=NPqvQueRSmk), [vídeo dos minutos pares](https://www.youtube.com/watch?v=ZLt_VGCvIYo), [Executive Digest](https://executivedigest.sapo.pt/aviator-melhores-estrategias-e-horarios-para-jogar/) e [guia da Premier Bet](https://www.academiadasapostasmz.com/blog/2023/07/aviator-premier-bet).
