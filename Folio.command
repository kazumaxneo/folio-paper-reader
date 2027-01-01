#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
set -e
if [ ! -x Core/python/bin/python3.12 ]; then
  /usr/bin/tar -xzf runtime/python.tar.gz -C Core
fi
exec ./runtime/node ./start.cjs
