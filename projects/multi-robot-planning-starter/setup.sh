#!/usr/bin/env bash
# One-time setup for the Multi-robot planning course, on Ubuntu or macOS.
# It installs Docker if you don't have it, downloads the course container and
# the LSMART simulator, starts the container and checks that every lab works.
#
#   ./setup.sh            full setup and checks (safe to run again)
#   ./setup.sh --quick    skip the one-minute LSMART check at the end
#   ./setup.sh --build    build the course container here instead of downloading it
#   ./setup.sh --docker-desktop   on macOS, use Docker Desktop instead of Colima
set -euo pipefail
cd "$(dirname "$0")"

QUICK=""; BUILD=0; DESKTOP=0
for arg in "$@"; do
  case "$arg" in
    --quick) QUICK="--quick" ;;
    --build) BUILD=1 ;;
    --docker-desktop) DESKTOP=1 ;;
    -h|--help) sed -n 2,10p "$0"; exit 0 ;;
    *) echo "Unknown option $arg"; exit 2 ;;
  esac
done

say()  { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mSetup stopped: %s\033[0m\n' "$*"; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"

OS="$(uname -s)"; ARCH="$(uname -m)"
say "Step 1 of 6: checking your system ($OS $ARCH)"
case "$OS" in
  Linux)
    . /etc/os-release 2>/dev/null || true
    case "${ID:-}${ID_LIKE:-}" in *ubuntu*|*debian*) ;; *) fail "this script supports Ubuntu (and Debian). Install Docker Engine yourself, then run it again." ;; esac ;;
  Darwin) ;;
  *) fail "this script supports Ubuntu and macOS. On Windows, use WSL 2 with Ubuntu and run it there." ;;
esac

install_docker_ubuntu() {
  say "Installing Docker Engine from Docker's apt repository (asks for your password)"
  $SUDO apt-get update -q
  $SUDO apt-get install -y -q ca-certificates curl
  $SUDO install -m 0755 -d /etc/apt/keyrings
  $SUDO curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  $SUDO chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" \
    | $SUDO tee /etc/apt/sources.list.d/docker.list >/dev/null
  $SUDO apt-get update -q
  $SUDO apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

install_docker_mac() {
  if ! have brew; then
    fail "Homebrew is needed to install Docker. Install it from https://brew.sh (one command), open a new terminal, and run ./setup.sh again."
  fi
  if [ "$DESKTOP" = 1 ]; then
    say "Installing Docker Desktop with Homebrew"
    brew install --cask docker
  else
    say "Installing Colima (a free Docker runtime) and the Docker tools with Homebrew"
    brew install colima docker docker-compose docker-buildx
    mkdir -p "$HOME/.docker/cli-plugins"
    ln -sfn "$(brew --prefix)/opt/docker-compose/bin/docker-compose" "$HOME/.docker/cli-plugins/docker-compose"
    ln -sfn "$(brew --prefix)/opt/docker-buildx/bin/docker-buildx" "$HOME/.docker/cli-plugins/docker-buildx"
  fi
}

start_docker_mac() {
  docker info >/dev/null 2>&1 && return 0
  if [ -d /Applications/Docker.app ] && { [ "$DESKTOP" = 1 ] || ! have colima; }; then
    say "Starting Docker Desktop (accept its prompts the first time)"
    open -a Docker
  else
    if [ "$ARCH" = arm64 ]; then
      # LSMART is built for Intel; Rosetta runs it much faster than plain emulation.
      if ! /usr/bin/pgrep -q oahd; then
        say "Installing Rosetta 2 so Intel-only containers run well (Apple asks you to accept its license)"
        softwareupdate --install-rosetta || true
      fi
      say "Starting Colima: 4 CPUs, 8 GB memory, Rosetta for Intel containers"
      colima start --cpu 4 --memory 8 --disk 60 --vm-type vz --vz-rosetta
    else
      say "Starting Colima: 4 CPUs, 8 GB memory"
      colima start --cpu 4 --memory 8 --disk 60
    fi
  fi
  for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && return 0; sleep 3; done
  fail "Docker did not start. Open Docker Desktop (or run: colima start) and run ./setup.sh again."
}

say "Step 2 of 6: Docker"
if [ "$OS" = Linux ]; then
  have docker || install_docker_ubuntu
  docker compose version >/dev/null 2>&1 || $SUDO apt-get install -y -q docker-compose-plugin \
    || $SUDO apt-get install -y -q docker-compose-v2 || fail "could not install the Docker Compose plugin"
  if ! $SUDO docker info >/dev/null 2>&1; then
    $SUDO systemctl enable --now docker >/dev/null 2>&1 || $SUDO service docker start || true
  fi
  if ! docker info >/dev/null 2>&1; then
    if [ "$(id -u)" -ne 0 ] && ! grep -qw docker <<<"$(id -nG)"; then
      say "Adding you to the docker group so Docker works without sudo"
      $SUDO usermod -aG docker "$USER"
      echo "Continuing in a shell that has the new group. Next time, open a new terminal (or log out and in)."
      exec sg docker -c "$(printf '%q ' "$0" "$@")"
    fi
    docker info >/dev/null 2>&1 || fail "Docker is installed but not running. Try: sudo systemctl start docker"
  fi
else
  have docker || install_docker_mac
  start_docker_mac
  docker compose version >/dev/null 2>&1 || fail "the Docker Compose plugin is missing. Run: brew install docker-compose, then ./setup.sh again."
fi
echo "Docker $(docker version --format '{{.Server.Version}}'), $(docker compose version --short 2>/dev/null | sed 's/^/Compose /')"

say "Step 3 of 6: project settings"
cat > .env <<ENV
# Written by setup.sh. The course container runs as you, so files it writes stay yours.
MRP_UID=$(id -u)
MRP_GID=$(id -g)
ENV
mkdir -p results
chmod a+w results  # LSMART runs as its own user and must be able to write here
echo "Wrote .env (user $(id -u):$(id -g)); results/ is writable."

retry() { local n=0; until "$@"; do n=$((n+1)); [ $n -ge 4 ] && return 1; echo "Retrying in $((n*20)) s..."; sleep $((n*20)); done; }

say "Step 4 of 6: the course container (C++ and Python labs)"
if [ "$BUILD" = 0 ] && docker compose pull dev; then
  echo "Downloaded the prebuilt course container."
else
  [ "$BUILD" = 0 ] && echo "Could not download the prebuilt container, so building it here (20 to 40 minutes, once)."
  docker compose build dev || fail "the container build failed. The output above shows the step."
fi

say "Step 5 of 6: the LSMART simulator (Intel image; emulated on Apple silicon)"
retry docker compose --profile lsmart pull lsmart \
  || fail "could not download LSMART from Docker Hub. If it says 'Too Many Requests', wait an hour or run 'docker login', then run ./setup.sh again."

say "Step 6 of 6: starting the container and checking every lab"
docker compose up -d dev
./scripts/smoke_test.sh $QUICK || fail "some checks failed (see above). Fix the first one and run ./setup.sh again."

cat <<'DONE'

Setup finished. Every day from now on:
  ./mrp shell     work inside the course container (this folder is /work)
  ./mrp help      all commands
DONE
