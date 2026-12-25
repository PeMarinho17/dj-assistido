#!/bin/sh
# Compila o motor da voz (precisa do clang com lld): npm run voz
# Sai em duas versões: a comum e a rápida, para navegadores com "relaxed SIMD".
cd "$(dirname "$0")"
build() {
  out="../../models/$1"; shift
  clang --target=wasm32 -O3 -msimd128 -mbulk-memory "$@" -ffast-math -nostdlib -fno-builtin \
    -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 -o "$out" motor.c && ls -l "$out"
}
build voz2.wasm && build voz2-rapido.wasm -mrelaxed-simd
