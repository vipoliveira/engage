#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

redact_url() {
  local url="$1"
  if [[ "${url}" =~ ^(https?://)[^/@]+@(.+)$ ]]; then
    printf '%s***@%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
  else
    printf '%s' "${url}"
  fi
}

echo "Atualizando Engage em ${REPO_ROOT}..."

if ! ORIGIN_URL="$(git remote get-url origin 2>/dev/null)"; then
  echo "Erro: o remote 'origin' não está configurado." >&2
  echo "Configure o remote e tente de novo, por exemplo:" >&2
  echo "  git remote add origin https://github.com/vipoliveira/engage.git" >&2
  exit 1
fi

ORIGIN_TRIMMED="${ORIGIN_URL%/}"
if [[ "${ORIGIN_TRIMMED}" =~ vipoliveira/engaje(\.git)?$ ]]; then
  # Bash 3.2 (macOS) keeps the backslash of an escaped slash in the replacement.
  NEW_REPO_PATH="vipoliveira/engage"
  NEW_ORIGIN_URL="${ORIGIN_TRIMMED/vipoliveira\/engaje/${NEW_REPO_PATH}}"
  git remote set-url origin "${NEW_ORIGIN_URL}"
  echo "Remote origin apontava para vipoliveira/engaje; atualizado para vipoliveira/engage."
  echo "  $(redact_url "${ORIGIN_URL}") -> $(redact_url "${NEW_ORIGIN_URL}")"
fi

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "Erro: há alterações locais não commitadas em arquivos rastreados." >&2
  echo "Faça commit ou stash antes de atualizar:" >&2
  echo "  git stash push -m 'wip'" >&2
  echo "  # ou" >&2
  echo "  git add -u && git commit -m 'wip'" >&2
  exit 1
fi

PRE_PULL_COMMIT="$(git rev-parse HEAD)"
LOCK_BEFORE=""
if [[ -f package-lock.json ]]; then
  LOCK_BEFORE="$(git hash-object package-lock.json)"
fi

echo "Commit atual: ${PRE_PULL_COMMIT}"
echo "Trocando para main e puxando origin/main..."
git checkout main
git pull --ff-only origin main

LOCK_AFTER=""
if [[ -f package-lock.json ]]; then
  LOCK_AFTER="$(git hash-object package-lock.json)"
fi

install_deps() {
  if [[ -f package-lock.json ]]; then
    echo "Executando npm ci..."
    npm ci
  else
    echo "package-lock.json ausente; executando npm install..."
    npm install
  fi
}

if [[ ! -d node_modules ]]; then
  echo "node_modules não encontrado; instalando dependências..."
  install_deps
elif [[ "${LOCK_BEFORE}" != "${LOCK_AFTER}" ]]; then
  echo "package-lock.json mudou no pull; instalando dependências..."
  install_deps
else
  echo "Dependências já estão atualizadas; pulando instalação."
fi

echo "Gerando dist/ com npm run build..."
npm run build

if [[ "$(uname -s)" == "Darwin" ]]; then
  open -a "Google Chrome" "chrome://extensions" >/dev/null 2>&1 || true
fi

echo "Pronto: dist/ está atualizado. Em chrome://extensions, clique no ícone de recarregar (↻) da extensão Engage."
