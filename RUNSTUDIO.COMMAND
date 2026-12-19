#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -d "$HOME/.nvm/versions/node" ]; then
  NVM_BIN="$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | tail -n 1)"
  if [ -n "$NVM_BIN" ]; then
    export PATH="$NVM_BIN:$PATH"
  fi
fi

ELECTRON_DIST="./node_modules/electron/dist"
ELECTRON_APP="$ELECTRON_DIST/Electron.app"
ELECTRON_PATH_FILE="./node_modules/electron/path.txt"

if [ ! -e "$ELECTRON_APP" ] && [ ! -x "$ELECTRON_DIST/electron" ]; then
  if [ -x "$HOME/restore-electron.sh" ]; then
    "$HOME/restore-electron.sh" "$PWD"
  else
    CACHED_ZIP="$(ls -t "$HOME"/Library/Caches/electron/*/electron-*-darwin-*.zip 2>/dev/null | head -n 1)"
    if [ -n "$CACHED_ZIP" ] && command -v ditto >/dev/null 2>&1; then
      rm -rf "$ELECTRON_DIST"
      mkdir -p "$ELECTRON_DIST"
      ditto -xk "$CACHED_ZIP" "$ELECTRON_DIST"
    elif [ -f "./node_modules/electron/install.js" ] && command -v node >/dev/null 2>&1; then
      node ./node_modules/electron/install.js
    fi
  fi
fi

if [ -d "./node_modules/electron" ] && [ -e "$ELECTRON_APP" ] && [ ! -s "$ELECTRON_PATH_FILE" ]; then
  printf '%s' "Electron.app/Contents/MacOS/Electron" > "$ELECTRON_PATH_FILE"
fi

if [ -x "./node_modules/.bin/electron" ]; then
  exec ./node_modules/.bin/electron .
fi

if command -v npx >/dev/null 2>&1; then
  exec npx --no-install electron .
fi

echo "Electron could not be started. Make sure Node.js and node_modules are installed (run 'npm install' once)." >&2
printf "Press Enter to close..."
read -r _
exit 1
