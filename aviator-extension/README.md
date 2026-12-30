# Aviator · Recolha de rondas

Extensão de Chrome que guarda e estuda cada ronda do Aviator que aparece no ecrã. Não clica, não aposta e não lê a conta.

- `config.json` (fora do Git) tem a chave do Neon, que só permite inserir: `{ "neon": "postgresql://…" }`. Sem ele, tudo fica só no PC.
- O separador "Estudo" procura padrões nos primeiros 70% das rondas e só acredita nos que continuam a dar lucro nos últimos 30%.
- Testes: `node --test test/unit.test.js test/stats.test.js`, `node test/study.js` e `node test/e2e.js` (abre a extensão no Chromium com um jogo falso; se houver `config.json`, envia rondas de teste para o Neon).

## Noite 1 (29/30 de dezembro de 2026, 1.265 rondas)

- Os resultados batem com um retorno de 97% e rondas independentes. Nenhuma das 91 ideias passou.
- Nada do que se vê antes da partida (apostas, jogadores, pausa, ronda anterior) tem ligação com o resultado.
- Uma pista fraca: quanto mais cedo sai a primeira pessoa, mais longe o voo tende a ir (rho −0,10 com o que falta do voo). Não deu lucro nos últimos 30%.

Regra fixada antes da noite 2, para não escolher depois de ver os dados:

1. A ligação tem de voltar a ser negativa, com p < 0,05 num só lado.
2. "Primeira saída até 6,13 s depois de abrirem as apostas: ficar até 5x; senão sair em 1,1x" tem de dar lucro acima da margem de erro.

### Desafio de 20 para 400 MZN na noite 1

Jogado nas 965 rondas depois das primeiras 300, com cada palpite feito só com as rondas anteriores e tudo apostado em cada um. O teto num jogo com 97% de retorno é 4,85% (um só tiro a 20x).

| Quero acertar em | Jogos | Chegaram a 400 | Resultado |
|---|---|---|---|
| 90% | 106 | 3 | −902 MZN |
| 80% | 214 | 4 | −2.629 MZN |
| 65% | 358 | 13 | −1.929 MZN |
| 50% | 504 | 24 | −430 MZN |
