#!/usr/bin/env bash
# -------------------------------------------------------------------------
# publish-github.sh — publica un tag de GitLab en el espejo público de GitHub
# sin las rutas internas (por defecto security/).
#
# Uso:   tools/publish-github.sh <tag> <rama-github> [--dry-run]
# Ej.:   tools/publish-github.sh 12.0.2 main
#        tools/publish-github.sh 11.0.3 glpi11
#
# Cómo funciona:
#   - Toma el árbol del tag de GitLab (origin), le quita las rutas de EXCLUDE
#     y crea UN commit "snapshot" cuyo único padre es la punta actual de la
#     rama en GitHub. La historia de GitLab nunca se empuja a GitHub, así que
#     nada de security/ (ni de commits viejos) sale por arrastre.
#   - Crea en GitHub un tag anotado con el mismo nombre que el de GitLab,
#     apuntando al snapshot. Si el tag ya existe en GitHub, aborta
#     (un tag publicado no se mueve).
#   - El mensaje del commit y del tag llevan el SHA de GitLab: es el vínculo
#     de trazabilidad entre la versión publicada y la evidencia interna.
#
# Requisitos: remotes "origin" (GitLab) y "github" (GitHub), y
#   git config remote.github.tagOpt --no-tags
# para que los tags de GitHub (otros SHA) no choquen con los de GitLab.
# -------------------------------------------------------------------------
set -euo pipefail

EXCLUDE=(security)

TAG="${1:?Uso: $0 <tag> <rama-github> [--dry-run]}"
BRANCH="${2:?Uso: $0 <tag> <rama-github> [--dry-run]}"
DRY="${3:-}"

die() { echo "ERROR: $*" >&2; exit 1; }

git remote get-url origin >/dev/null 2>&1 || die "falta el remote origin (GitLab)"
git remote get-url github >/dev/null 2>&1 || die "falta el remote github"
[ "$(git config --get remote.github.tagOpt || true)" = "--no-tags" ] \
  || die "configurá antes: git config remote.github.tagOpt --no-tags"

git fetch origin --tags --quiet
git fetch github --no-tags --prune --quiet

SRC=$(git rev-parse --verify -q "refs/tags/$TAG^{commit}") || die "no existe el tag $TAG en GitLab"

if git ls-remote --exit-code --tags github "refs/tags/$TAG" >/dev/null 2>&1; then
  die "el tag $TAG ya existe en GitHub; un tag publicado no se mueve"
fi

# Árbol del tag sin las rutas excluidas, armado en un índice temporal
IDX=$(mktemp -u)
trap 'rm -f "$IDX"' EXIT
GIT_INDEX_FILE="$IDX" git read-tree "$SRC"
GIT_INDEX_FILE="$IDX" git rm -r -q --cached --ignore-unmatch -- "${EXCLUDE[@]}"
TREE=$(GIT_INDEX_FILE="$IDX" git write-tree)

PARENT=$(git rev-parse --verify -q "refs/remotes/github/$BRANCH" || true)
if [ -n "$PARENT" ] && [ "$(git rev-parse "$PARENT^{tree}")" = "$TREE" ]; then
  die "github/$BRANCH ya tiene exactamente este contenido; nada para publicar"
fi

MSG="Release $TAG

Snapshot publicado desde GitLab (fuente de verdad).
Commit de origen: $SRC
Rutas excluidas: ${EXCLUDE[*]}"

C=$(git commit-tree "$TREE" ${PARENT:+-p "$PARENT"} -m "$MSG")

# Verificación: la única diferencia con el tag de GitLab son las rutas excluidas
EXTRA=$(git diff --name-only "$SRC" "$C" | grep -vE "^($(IFS='|'; echo "${EXCLUDE[*]}"))/" || true)
[ -z "$EXTRA" ] || die "diferencias inesperadas con $TAG: $EXTRA"
for p in "${EXCLUDE[@]}"; do
  [ -z "$(git ls-tree --name-only "$C" -- "$p")" ] || die "$p quedó en el snapshot"
done

# Tag anotado para GitHub, sin crear un tag local (el local es el de GitLab)
TAGOBJ=$(printf 'object %s\ntype commit\ntag %s\ntagger %s\n\n%s\n' \
  "$C" "$TAG" "$(git var GIT_COMMITTER_IDENT)" "$MSG" | git mktag)

echo "Tag GitLab  : $TAG -> $SRC"
echo "Snapshot    : $C (padre: ${PARENT:-ninguno, rama nueva})"
echo "Rama GitHub : $BRANCH"
git diff --stat "$SRC" "$C" | tail -n 1

if [ "$DRY" = "--dry-run" ]; then
  echo "--dry-run: no se empujó nada"
  exit 0
fi

git push github "$C:refs/heads/$BRANCH"
git push github "$TAGOBJ:refs/tags/$TAG"
echo "Listo. Ahora: gh release create $TAG --verify-tag ... (tarball armado desde el tag de GitLab)"
