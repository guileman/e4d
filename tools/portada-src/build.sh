#!/bin/sh
# Compila la portada. Requiere three@0.170 y esbuild en $VISOR (por defecto /home/claude/build-visor)
V=${VISOR:-/home/claude/build-visor}
NODE_PATH=$V/node_modules $V/node_modules/.bin/esbuild tools/portada-src/main.js --bundle --format=iife --minify --target=es2019 --outfile=assets/portada/portada.js
