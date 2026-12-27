# Engaje

Extensão Chrome (Manifest V3) para listar e fazer a triagem de replies/comentários e reposts ainda não respondidos no X, com captura 100% local e sem custo de API.

A conta piloto é `@vipoliveiraxyz`. Todo o estado fica isolado por handle normalizado, para evoluir depois para um produto multi-conta. Esta versão não inclui billing, autenticação nem backend.

## Privacidade

- A captura acontece só no Chrome, nas páginas `x.com` / `twitter.com` em que você já está logado.
- A extensão não lê, armazena nem transmite cookies, tokens ou credenciais de sessão.
- Não há chamadas a servidores externos.
- A extensão nunca publica, responde ou envia DMs automaticamente.

## Requisitos

- Node.js 20+
- Google Chrome

## Instalar dependências

```bash
npm install
```

## Testes e checagem de tipos

```bash
npm run typecheck
npm test
```

## Build

```bash
npm run build
```

O build gera a extensão unpacked em `dist/`, com `manifest.json` e os arquivos empacotados.

## Carregar no Chrome

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta `dist/` deste repositório.
5. Abra `https://x.com/notifications` logado na conta e clique no ícone da extensão para abrir o painel lateral.
6. Use **Sincronizar** para capturar replies e reposts visíveis.

Se o @ logado não for detectado, informe o handle no painel e salve.

## Uso

- **Pendentes**, **Respondidos** e **Ignorados** separam a fila.
- Filtros: tipo (`Todos`, `Replies`, `Reposts`), autor e ordem (`Mais antigos` / `Mais recentes`).
- Cada item pendente tem **Abrir no X**, **Respondido** e **Ignorar**. Em Respondidos e Ignorados, **Pendente** devolve o item à fila.
- O badge da barra mostra a quantidade de itens pendentes e some quando a fila está vazia.

## Estrutura

- `src/core/` — IDs determinísticos, triagem, fila e persistência isolada por conta
- `src/extractors/` — parsers puros do DOM do X
- `src/content/` — content script nas páginas do X
- `src/background/` — service worker, sync e badge
- `src/sidepanel/` — painel lateral em pt-BR
- `tests/` — Vitest e fixtures HTML realistas
