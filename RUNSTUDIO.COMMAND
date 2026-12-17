#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -d "$HOME/.nvm/versions/node" ]; then
  NVM_BIN="$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | tail -n 1)"
  if [ -n "$NVM_BIN" ]; then
    export PATH="$NVM_BIN:$PATH"
  fi
fi

if [ ! -e "./node_modules/electron/dist/Electron.app" ] && [ ! -x "./node_modules/electron/dist/electron" ] && [ -f "./node_modules/electron/install.js" ] && command -v node >/dev/null 2>&1; then
  node ./node_modules/electron/install.js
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
