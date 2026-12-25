#!/bin/sh
# Compila o motor da voz (precisa do clang com lld): npm run voz
cd "$(dirname "$0")" && clang --target=wasm32 -O3 -msimd128 -mbulk-memory -ffast-math -nostdlib -fno-builtin \
  -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 -o ../../models/voz.wasm motor.c && ls -l ../../models/voz.wasm
