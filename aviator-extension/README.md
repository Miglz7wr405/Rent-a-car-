# Aviator · Recolha de rondas

Extensão de Chrome que guarda cada ronda do Aviator que aparece no ecrã. Não clica, não aposta e não lê a conta.

- `config.json` (fora do Git) tem a chave do Neon, que só permite inserir: `{ "neon": "postgresql://…" }`. Sem ele, tudo fica só no PC.
- Testes: `node --test test/unit.test.js` e `node test/e2e.js` (abre a extensão no Chromium com um jogo falso; se houver `config.json`, envia rondas de teste para o Neon).
