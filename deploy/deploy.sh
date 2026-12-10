#!/bin/sh
set -eu

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$SCRIPT_DIR/deploy.env"

CYAN='\033[1;36m'
WHITE='\033[1;37m'
GRAY='\033[0;37m'
BLUE='\033[1;34m'
GREEN='\033[1;32m'
RESET='\033[0m'

printf "\n"
printf "  ${CYAN}░█████╗░██╗░░██╗██╗░█████╗░███╗░░██╗██╗░██████╗${RESET}\n"
printf "  ${CYAN}██╔══██╗╚██╗██╔╝██║██╔══██╗████╗░██║██║██╔════╝${RESET}\n"
printf "  ${CYAN}███████║░╚███╔╝░██║██║░░██║██╔██╗██║██║╚█████╗░${RESET}\n"
printf "  ${CYAN}██╔══██║░██╔██╗░██║██║░░██║██║╚████║██║░╚═══██╗${RESET}\n"
printf "  ${CYAN}██║░░██║██╔╝╚██╗██║╚█████╔╝██║░╚███║██║██████╔╝${RESET}\n"
printf "  ${CYAN}╚═╝░░╚═╝╚═╝░░╚═╝╚═╝░╚════╝░╚═╝░░╚══╝╚═╝╚═════╝░${RESET}\n"
printf "\n"
printf "  ${WHITE}AXIONIS TECHNOLOGY${RESET}  ${GRAY}|  Termia${RESET}\n"
printf "  ${GRAY}https://axionis.com.ar${RESET}\n"
printf "\n"
printf "  ${GRAY}Iniciando deploy —${RESET} ${BLUE}$(date '+%d/%m/%Y %H:%M:%S')${RESET}\n"
printf "  ${GRAY}Servidor: $(hostname)${RESET}\n"
printf "\n"

printf "${GREEN}==> Verificando variables de entorno...${RESET}\n"
if [ ! -f "$ENV_FILE" ]; then
  printf "ERROR: Falta %s\n" "$ENV_FILE" >&2
  printf "       Copiá deploy/deploy.env.example a deploy/deploy.env y completá los valores.\n" >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
. "$ENV_FILE"
set +a

: "${GHCR_USERNAME:?Falta GHCR_USERNAME en $ENV_FILE}"
: "${GHCR_TOKEN:?Falta GHCR_TOKEN en $ENV_FILE}"
: "${DATABASE_URL:?Falta DATABASE_URL en $ENV_FILE}"
: "${JWT_SECRET:?Falta JWT_SECRET en $ENV_FILE}"
: "${DB_NETWORK_NAME:?Falta DB_NETWORK_NAME en $ENV_FILE}"

APP_IMAGE="${APP_IMAGE:-ghcr.io/leandroacu28/carbosl}"
IMAGE_TAG="${IMAGE_TAG:-latest}"

printf "${GREEN}==> Actualizando código...${RESET}\n"
git -C "$REPO_DIR" pull origin main

# ── Red externa ───────────────────────────────────────────────────────────────
if ! docker network inspect "$DB_NETWORK_NAME" >/dev/null 2>&1; then
  printf "Creando red externa '%s'...\n" "$DB_NETWORK_NAME"
  docker network create "$DB_NETWORK_NAME"
fi

printf "${GREEN}==> Iniciando sesión en GHCR...${RESET}\n"
echo "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USERNAME" --password-stdin

export APP_IMAGE
export IMAGE_TAG
export DB_NETWORK_NAME
export DATABASE_URL
export JWT_SECRET
export JWT_EXPIRES_IN_SECONDS="${JWT_EXPIRES_IN_SECONDS:-}"
export INIT_MASTER_USERNAME="${INIT_MASTER_USERNAME:-}"
export INIT_MASTER_PASSWORD="${INIT_MASTER_PASSWORD:-}"

printf "${GREEN}==> Descargando imagen...${RESET}\n"
docker compose -f "$REPO_DIR/compose.prod.yml" pull

printf "${GREEN}==> Levantando contenedor...${RESET}\n"
docker compose -f "$REPO_DIR/compose.prod.yml" up -d --no-build --force-recreate

printf "\n"
printf "  ${CYAN}✔ Deploy completado exitosamente.${RESET}  ${GRAY}$(date '+%d/%m/%Y %H:%M:%S')${RESET}\n"
printf "\n"
