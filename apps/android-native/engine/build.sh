#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
../../node_modules/.bin/esbuild engine/bridge.ts --bundle --format=iife --global-name=Motion --target=es2020 --minify --outfile=app/src/main/assets/motion.js
