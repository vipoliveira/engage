# Engage

Extensão Chrome (Manifest V3) para listar e fazer a triagem de replies/comentários, citações e DMs ainda não respondidos no X, com captura 100% local e sem custo de API.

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

## Atualizar localmente

Depois de um merge em `main`, atualize o clone e o `dist/` com um comando:

```bash
npm run update
```

Ou execute `./scripts/update.sh` de qualquer pasta. O script corrige o remote antigo `vipoliveira/engaje`, faz `git pull --ff-only` em `main`, instala dependências só se necessário e gera o `dist/` de novo. No Chrome, recarregue **Engage** em `chrome://extensions`.

## Carregar no Chrome

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta `dist/` deste repositório.
5. Abra `https://x.com/notifications` logado na conta e clique no ícone da extensão para abrir o painel lateral.
6. Use **Atualizar** para iniciar a varredura retroativa local: notificações, posts/respostas recentes e mensagens diretas. **Cancelar** interrompe a varredura e mantém o que já foi capturado.

Se o @ logado não for detectado, informe o handle no painel e salve.

## Uso

- Para liberar a fila, basta seguir `@vipoliveiraxyz` no X. Dar uma estrela em `vipoliveira/engage` no GitHub é opcional e não interfere no desbloqueio. A verificação é local, pelo DOM do perfil, e a extensão nunca clica em Seguir ou Star. A conta `@vipoliveiraxyz` entra direto.
- A fila ativa usa as abas **Todos**, **Replies**, **Citações** e **DMs**, com ordem compacta **Antigos**, **Recentes** ou **Autor**. Reposts puros, sem comentário, ficam de fora.
- Atalhos: `↑`/`↓` movem o foco, `Enter` abre no X, `E` marca Respondido, `I` ignora. **Desfazer** no toast restaura o item.
- Cada item pendente tem **Abrir no X**, **Respondido** e **Ignorar**. DMs abrem a conversa em `x.com/messages/...`.
- O trecho de cada card fica em até 3 linhas. **Ver mais** aparece só quando o texto ultrapassa esse limite; **Ver menos** recolhe de novo.
- Sem pendências depois da varredura, o painel mostra **Tudo em dia**. Sem sessão no X, mostra **Você não está logado no X**.
- Se o X Chat pedir PIN ou estiver indisponível, a varredura segue com replies e citações e mostra um aviso discreto.
- O badge da barra mostra a quantidade de itens pendentes e some quando a fila está vazia.

## Estrutura

- `src/core/` — IDs determinísticos, triagem, fila, varredura retroativa e persistência isolada por conta
- `src/extractors/` — parsers puros do DOM do X, inclusive DMs
- `src/content/` — content script nas páginas do X
- `src/background/` — service worker, varredura e badge
- `src/sidepanel/` — painel lateral em pt-BR
- `tests/` — Vitest e fixtures HTML realistas

## Segurança, privacidade e licença

- Modelo de segurança, privacidade e divulgação responsável: [SECURITY.md](SECURITY.md)
- Como contribuir: [CONTRIBUTING.md](CONTRIBUTING.md)
- Licença MIT: [LICENSE](LICENSE)
