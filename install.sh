#!/usr/bin/env sh
# install.sh — Prism one-liner installer
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/oscarmenendezgarcia/prism/main/install.sh | sh
#
# Pass extra args to `prism init` via sh -s:
#   curl -fsSL .../install.sh | sh -s -- --data-dir /custom/path --force
#
# Requirements: sh (POSIX), curl or wget, internet access; bash for nvm, if Node.js is missing
# Node.js >=22 is installed automatically via nvm if missing or outdated.

set -e

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

PRISM_CYAN='\033[0;36m'
PRISM_GREEN='\033[0;32m'
PRISM_YELLOW='\033[1;33m'
PRISM_RED='\033[0;31m'
PRISM_RESET='\033[0m'

_print() {
  printf '%b\n' "$1"
}

info()    { _print "${PRISM_CYAN}[prism]${PRISM_RESET} $1"; }
success() { _print "${PRISM_GREEN}[prism]${PRISM_RESET} $1"; }
warn()    { _print "${PRISM_YELLOW}[prism]${PRISM_RESET} $1"; }
error()   { _print "${PRISM_RED}[prism] ERROR:${PRISM_RESET} $1" >&2; exit 1; }

# Minimum required Node.js major version (matches package.json engines.node >=22)
NODE_MIN_MAJOR=22

# NVM installer URL (pinned to a stable release)
NVM_INSTALL_URL="https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh"

# ---------------------------------------------------------------------------
# Step 1 — Detect / source nvm
# ---------------------------------------------------------------------------

_source_nvm() {
  NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck source=/dev/null
  if [ -s "$NVM_DIR/nvm.sh" ]; then
    # nvm is not written for `set -e`. dash applies it to a file read with `.` even after an `if`, and with a
    # Node.js that does not start, that ended this script without a word.
    set +e
    . "$NVM_DIR/nvm.sh"
    set -e
    return 0
  fi
  return 1
}

# Try to source nvm before checking Node (user may have nvm but not in PATH yet)
_source_nvm || true

# ---------------------------------------------------------------------------
# Step 2 — Check Node.js version; install via nvm if missing / outdated
# ---------------------------------------------------------------------------

_node_major() {
  # Extracts the major version number from `node --version` (e.g. v22.1.0 → 22)
  node --version 2>/dev/null | sed 's/v//' | cut -d. -f1
}

_need_node() {
  if ! command -v node > /dev/null 2>&1; then
    return 0  # node not found
  fi
  major=$(_node_major)
  # Guard: treat empty or non-numeric major as "need install"
  [ -z "$major" ] && return 0
  # Return 0 (need install) if major is less than required
  if [ "$major" -lt "$NODE_MIN_MAJOR" ] 2>/dev/null; then
    return 0
  fi
  return 1  # node is fine
}

# Stops here, saying why, if the Node.js that nvm installed does not start.
_check_node_starts() {
  node_error=$(node --version 2>&1 >/dev/null) && return 0
  case "$node_error" in
    *libatomic.so.1*) ;;
    *) error "Node.js was installed, but it does not start:\n\n  $node_error\n" ;;
  esac

  as_root="sudo "
  [ "$(id -u)" -eq 0 ] && as_root=""
  if command -v apt-get > /dev/null 2>&1; then
    fix="  ${as_root}apt install libatomic1"
  elif command -v dnf > /dev/null 2>&1; then
    fix="  ${as_root}dnf install libatomic"
  elif command -v zypper > /dev/null 2>&1; then
    fix="  ${as_root}zypper install libatomic1"
  else
    fix="  Look for the package of your system that has libatomic.so.1"
  fi
  error "Node.js was installed, but it needs a library that this system does not have: libatomic.so.1\nInstall it, and then run this installer again:\n\n$fix\n"
}

if _need_node; then
  major=$(_node_major)
  if [ -n "$major" ]; then
    warn "Node.js ${major}.x found — need >=${NODE_MIN_MAJOR}. Installing LTS via nvm..."
  else
    info "No working Node.js found. Installing LTS via nvm..."
  fi

  # Install nvm if not present
  if ! _source_nvm; then
    info "Installing nvm..."
    if command -v curl > /dev/null 2>&1; then
      curl -fsSL "$NVM_INSTALL_URL" | bash
    elif command -v wget > /dev/null 2>&1; then
      wget -qO- "$NVM_INSTALL_URL" | bash
    else
      error "curl or wget is required to install nvm. Please install one and retry."
    fi

    # Source nvm for the rest of this script
    _source_nvm || error "nvm installed but could not be sourced. Please restart your shell and run: npm install -g prism-kanban && prism init"
  fi

  info "Installing Node.js LTS via nvm..."
  nvm install --lts
  nvm use --lts
  nvm alias default 'lts/*'
  _check_node_starts

  success "Node.js $(node --version) installed."
else
  success "Node.js $(node --version) detected (>=${NODE_MIN_MAJOR} required)."
fi

# Verify npm is available
if ! command -v npm > /dev/null 2>&1; then
  error "npm not found. Please ensure Node.js was installed correctly."
fi

# ---------------------------------------------------------------------------
# Step 3 — Install prism-kanban globally
# ---------------------------------------------------------------------------

info "Installing prism-kanban globally..."
npm install -g prism-kanban@latest

# Verify the CLI is on PATH
if ! command -v prism > /dev/null 2>&1; then
  # nvm-managed bins may not be in PATH in non-interactive shells.
  # Use npm prefix -g to find the global bin dir (compatible with npm 6+; unlike the
  # deprecated 'bin' sub-command removed in npm 10, prefix -g works on all versions).
  NPM_PREFIX="$(npm prefix -g 2>/dev/null || true)"
  NPM_BIN_DIR=""
  if [ -n "$NPM_PREFIX" ]; then
    NPM_BIN_DIR="$NPM_PREFIX/bin"
  fi
  if [ -n "$NPM_BIN_DIR" ] && [ -x "$NPM_BIN_DIR/prism" ]; then
    export PATH="$NPM_BIN_DIR:$PATH"
  else
    warn "The 'prism' binary was not found in PATH after installation."
    warn "You may need to run: export PATH=\"\$(npm prefix -g)/bin:\$PATH\""
    warn "Then run: prism init $*"
    exit 0
  fi
fi

success "prism $(prism --version) installed."

# ---------------------------------------------------------------------------
# Step 4 — Initialise Prism data directory
# ---------------------------------------------------------------------------

info "Running prism init $*..."
prism init "$@"

# ---------------------------------------------------------------------------
# Done
# ---------------------------------------------------------------------------

success "Prism is ready!"
_print ""
_print "  It runs in the background. The link above creates your account."
_print "  ${PRISM_CYAN}Stop it:${PRISM_RESET}         prism stop${*:+ $*}"
_print "  ${PRISM_CYAN}Start it again:${PRISM_RESET}  prism init${*:+ $*}"
_print ""
_print "  Add nvm to your shell profile to keep Node.js on PATH:"
_print "  ${PRISM_YELLOW}export NVM_DIR=\"\$HOME/.nvm\" && [ -s \"\$NVM_DIR/nvm.sh\" ] && . \"\$NVM_DIR/nvm.sh\"${PRISM_RESET}"
_print ""
