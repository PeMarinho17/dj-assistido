// Motor da separação de voz: roda a rede "Spleeter 2 stems" (Deezer, licença MIT)
// direto em WebAssembly com SIMD. Sem bibliotecas: por isso cabe em poucos KB.
//
// A rede olha 512 fatias de tempo x 1024 frequências (o volume de cada frequência,
// nos dois lados do estéreo) e responde, ponto a ponto, quanto daquilo é voz (0 a 1).
//
//   6 camadas descendo (conv 5x5, passo 2) e 6 subindo (conv transposta 5x5),
//   com atalhos entre as do mesmo tamanho (U-Net), e uma conv final 4x4.
//
// Compilar: npm run voz (ver compilar.sh). Os dados ficam em [linha][coluna][canal].

#include <wasm_simd128.h>
#define EXPORT(name) __attribute__((export_name(name)))
#define T 512
#define F 1024
#define LEVELS 6

extern unsigned char __heap_base;
static unsigned long top;
static void *alloc(unsigned long bytes) {
  if (!top) top = (unsigned long)&__heap_base;
  top = (top + 63) & ~63ul;
  void *p = (void *)top;
  top += bytes;
  long need = (long)((top + 65535) >> 16) - (long)__builtin_wasm_memory_size(0);
  if (need > 0 && __builtin_wasm_memory_grow(0, need) == (unsigned long)-1) return 0;
  return p;
}

static const int CH[LEVELS + 1] = { 2, 16, 32, 64, 128, 256, 512 };

typedef struct { float *conv, *bias, *scale, *shift; } Layer;   // scale/shift = batch norm
static Layer down[LEVELS], up[LEVELS];
static float *last, lastBias[2];

// Mapa com borda de zeros (1 antes, 2 depois), como a rede foi treinada.
typedef struct { float *data; int h, w, c, stride; } Map;
static Map in[LEVELS], join[LEVELS];   // in[i] = entrada da descida i; join[i] = entrada da subida i
static float *full;                            // saída da última subida (1 canal)
static float *mask;

static Map newMap(int h, int w, int c) {
  Map m = { 0, h, w, c, (w + 3) * c };
  m.data = alloc((unsigned long)(h + 3) * m.stride * 4);   // memória nova já vem zerada
  return m;
}
static inline float *at(const Map *m, int y, int x) { return m->data + (y + 1) * m->stride + (x + 1) * m->c; }

// 16 canais de saída, para dois pontos vizinhos de uma vez.
// rows = quantas linhas da entrada; run = quantos números seguidos em cada linha.
static inline void kernel16(const float *a, const float *b, int stride, int rows, int run,
                            const float *w, const float *bias, float *outA, float *outB) {
  v128_t a0 = wasm_v128_load(bias), a1 = wasm_v128_load(bias + 4), a2 = wasm_v128_load(bias + 8), a3 = wasm_v128_load(bias + 12);
  v128_t b0 = a0, b1 = a1, b2 = a2, b3 = a3;
  for (int r = 0; r < rows; r++, a += stride, b += stride) {
    for (int i = 0; i < run; i++, w += 16) {
      v128_t w0 = wasm_v128_load(w), w1 = wasm_v128_load(w + 4), w2 = wasm_v128_load(w + 8), w3 = wasm_v128_load(w + 12);
      v128_t xa = wasm_v128_load32_splat(a + i), xb = wasm_v128_load32_splat(b + i);
      a0 = wasm_f32x4_add(a0, wasm_f32x4_mul(w0, xa)); b0 = wasm_f32x4_add(b0, wasm_f32x4_mul(w0, xb));
      a1 = wasm_f32x4_add(a1, wasm_f32x4_mul(w1, xa)); b1 = wasm_f32x4_add(b1, wasm_f32x4_mul(w1, xb));
      a2 = wasm_f32x4_add(a2, wasm_f32x4_mul(w2, xa)); b2 = wasm_f32x4_add(b2, wasm_f32x4_mul(w2, xb));
      a3 = wasm_f32x4_add(a3, wasm_f32x4_mul(w3, xa)); b3 = wasm_f32x4_add(b3, wasm_f32x4_mul(w3, xb));
    }
  }
  wasm_v128_store(outA, a0); wasm_v128_store(outA + 4, a1); wasm_v128_store(outA + 8, a2); wasm_v128_store(outA + 12, a3);
  wasm_v128_store(outB, b0); wasm_v128_store(outB + 4, b1); wasm_v128_store(outB + 8, b2); wasm_v128_store(outB + 12, b3);
}

// ---------- Pesos ----------
// Chegam em 8 bits, na ordem [saída][entrada][5][5], com uma escala por canal de saída.
// Aqui viram float, já na ordem em que o kernel16 lê.
static const signed char *bytes;
static const float *floats;
static signed char *rawBytes;
static float *rawFloats;

EXPORT("bytesPtr") void *bytesPtr(int size) { return rawBytes = alloc(size); }
EXPORT("floatsPtr") void *floatsPtr(int count) { return rawFloats = alloc(count * 4); }

static const float *takeFloats(int n) { const float *p = floats; floats += n; return p; }
static float *copyFloats(int n) {
  const float *from = takeFloats(n);
  float *to = alloc(n * 4);
  for (int i = 0; i < n; i++) to[i] = from[i];
  return to;
}

static void packDown(Layer *l, int cin, int cout) {
  const float *scale = takeFloats(cout);
  l->conv = alloc(25ul * cin * cout * 4);
  for (int o = 0; o < cout; o++) for (int i = 0; i < cin; i++) for (int k = 0; k < 25; k++)
    l->conv[(o / 16) * 16 * 25 * cin + (k * cin + i) * 16 + o % 16] = *bytes++ * scale[o];
  l->bias = copyFloats(cout); l->scale = copyFloats(cout); l->shift = copyFloats(cout);
}

// Na conv transposta com passo 2, cada ponto de saída usa só metade das posições do
// 5x5: as pares ou as ímpares, em cada direção. São 4 combinações, guardadas em fila.
static int tapsOf(int odd) { return odd ? 3 : 2; }
static int offsetOf(int oddY, int oddX) { return oddY ? (oddX ? 2 * 5 : 2 * 5 + 3 * 3) : (oddX ? 0 : 2 * 3); }
static void packUp(Layer *l, int cin, int cout) {
  const float *scale = takeFloats(cout);
  int wide = cout < 16 ? cout : 16;
  l->conv = alloc(25ul * cin * cout * 4);
  for (int o = 0; o < cout; o++) for (int i = 0; i < cin; i++) for (int ky = 0; ky < 5; ky++) for (int kx = 0; kx < 5; kx++) {
    int oddY = !(ky & 1), oddX = !(kx & 1);
    int y = (4 - ky) / 2, x = (4 - kx) / 2;   // a posição cresce quando o k diminui
    int tap = offsetOf(oddY, oddX) + y * tapsOf(oddX) + x;
    l->conv[(o / 16) * 16 * 25 * cin + (tap * cin + i) * wide + o % 16] = *bytes++ * scale[o];
  }
  l->bias = copyFloats(cout); l->scale = copyFloats(cout); l->shift = copyFloats(cout);
}

EXPORT("setup") int setup(void) {
  bytes = rawBytes; floats = rawFloats;
  for (int i = 0; i < LEVELS; i++) packDown(&down[i], CH[i], CH[i + 1]);
  for (int i = LEVELS - 1; i >= 0; i--) packUp(&up[i], i == LEVELS - 1 ? CH[LEVELS] : 2 * CH[i + 1], i ? CH[i] : 1);
  last = copyFloats(32);
  lastBias[0] = *takeFloats(1); lastBias[1] = *takeFloats(1);
  for (int i = 0; i < LEVELS; i++) {
    in[i] = newMap(T >> i, F >> i, CH[i]);
    join[i] = newMap(T >> (i + 1), F >> (i + 1), i == LEVELS - 1 ? CH[LEVELS] : 2 * CH[i + 1]);
  }
  full = alloc((T + 6ul) * (F + 6) * 4);
  mask = alloc(2ul * T * F * 4);
  return mask != 0;
}

EXPORT("inputPtr") float *inputPtr(void) { return at(&in[0], 0, 0); }
EXPORT("inputStride") int inputStride(void) { return in[0].stride; }
EXPORT("maskPtr") float *maskPtr(void) { return mask; }

// ---------- A rede ----------
// Descida: conv → guarda o atalho em join → batch norm + leaky relu → próxima entrada.
static void runDown(int i) {
  const Map *x = &in[i];
  Map *skip = &join[i];
  int cin = x->c, cout = CH[i + 1], h = skip->h, w = skip->w;
  for (int b = 0; b < cout; b += 16) {
    const float *weights = down[i].conv + (long)b * 25 * cin;
    for (int y = 0; y < h; y++) for (int c = 0; c < w; c += 2) {
      const float *p = at(x, 2 * y - 1, 2 * c - 1);
      kernel16(p, p + 2 * cin, x->stride, 5, 5 * cin, weights, down[i].bias + b, at(skip, y, c) + b, at(skip, y, c + 1) + b);
    }
  }
  if (i == LEVELS - 1) return;
  Map *next = &in[i + 1];
  const float *scale = down[i].scale, *shift = down[i].shift;
  for (int y = 0; y < h; y++) for (int c = 0; c < w; c++) {
    const float *from = at(skip, y, c);
    float *to = at(next, y, c);
    for (int o = 0; o < cout; o++) { float v = from[o] * scale[o] + shift[o]; to[o] = v > 0 ? v : v * 0.2f; }
  }
}

// Subida: conv transposta → relu + batch norm → metade de cima do join seguinte.
static void runUp(int i) {
  const Map *x = &join[i];
  Map *to = &join[i - 1];
  int cin = x->c, cout = CH[i], h = to->h, w = to->w;
  float a[16], b16[16];
  for (int b = 0; b < cout; b += 16) {
    const float *weights = up[i].conv + (long)b * 25 * cin;
    const float *scale = up[i].scale + b, *shift = up[i].shift + b;
    for (int y = 0; y < h; y++) {
      int oddY = y & 1, y0 = oddY ? (y + 1) / 2 - 2 : y / 2 - 1;
      for (int oddX = 0; oddX < 2; oddX++) {
        const float *k = weights + (long)offsetOf(oddY, oddX) * cin * 16;
        for (int c = oddX; c < w; c += 4) {
          int x0 = oddX ? (c + 1) / 2 - 2 : c / 2 - 1;
          const float *p = at(x, y0, x0);
          kernel16(p, p + cin, x->stride, tapsOf(oddY), tapsOf(oddX) * cin, k, up[i].bias + b, a, b16);
          float *o1 = at(to, y, c) + cout + b, *o2 = at(to, y, c + 2) + cout + b;
          for (int o = 0; o < 16; o++) {
            o1[o] = (a[o] > 0 ? a[o] : 0) * scale[o] + shift[o];
            o2[o] = (b16[o] > 0 ? b16[o] : 0) * scale[o] + shift[o];
          }
        }
      }
    }
  }
}

// A última subida tem um canal só: produto escalar.
static void runTop(void) {
  const Map *x = &join[0];
  int cin = x->c;
  for (int y = 0; y < T; y++) {
    int oddY = y & 1, y0 = oddY ? (y + 1) / 2 - 2 : y / 2 - 1;
    float *out = full + (y + 3) * (F + 6) + 3;
    for (int c = 0; c < F; c++) {
      int oddX = c & 1, x0 = oddX ? (c + 1) / 2 - 2 : c / 2 - 1;
      const float *p = at(x, y0, x0), *k = up[0].conv + offsetOf(oddY, oddX) * cin;
      int run = tapsOf(oddX) * cin;
      v128_t sum = wasm_f32x4_splat(0);
      for (int r = 0; r < tapsOf(oddY); r++, p += x->stride, k += run)
        for (int i = 0; i < run; i += 4) sum = wasm_f32x4_add(sum, wasm_f32x4_mul(wasm_v128_load(p + i), wasm_v128_load(k + i)));
      float v = up[0].bias[0] + wasm_f32x4_extract_lane(sum, 0) + wasm_f32x4_extract_lane(sum, 1) + wasm_f32x4_extract_lane(sum, 2) + wasm_f32x4_extract_lane(sum, 3);
      out[c] = (v > 0 ? v : 0) * up[0].scale[0] + up[0].shift[0];
    }
  }
}

static inline v128_t sigmoid(v128_t x) {   // 1 / (1 + e^-x), com e^x por 2^n * polinômio
  x = wasm_f32x4_neg(wasm_f32x4_max(wasm_f32x4_min(x, wasm_f32x4_splat(30)), wasm_f32x4_splat(-30)));
  v128_t z = wasm_f32x4_mul(x, wasm_f32x4_splat(1.44269504f)), n = wasm_f32x4_floor(z), f = wasm_f32x4_sub(z, n);
  v128_t p = wasm_f32x4_splat(0.0018775767f);
  const float k[5] = { 0.0089893397f, 0.055826318f, 0.24015361f, 0.69315308f, 0.99999994f };
  for (int i = 0; i < 5; i++) p = wasm_f32x4_add(wasm_f32x4_mul(p, f), wasm_f32x4_splat(k[i]));
  v128_t e = wasm_i32x4_add(p, wasm_i32x4_shl(wasm_i32x4_trunc_sat_f32x4(n), 23));
  return wasm_f32x4_div(wasm_f32x4_splat(1), wasm_f32x4_add(wasm_f32x4_splat(1), e));
}

// Conv final 4x4 com buracos (dilatação 2) → máscara dos dois lados.
static void runLast(void) {
  for (int side = 0; side < 2; side++) for (int y = 0; y < T; y++) {
    float *out = mask + (long)(side * T + y) * F;
    for (int c = 0; c < F; c += 4) {
      v128_t sum = wasm_f32x4_splat(lastBias[side]);
      for (int ky = 0; ky < 4; ky++) for (int kx = 0; kx < 4; kx++)
        sum = wasm_f32x4_add(sum, wasm_f32x4_mul(wasm_v128_load(full + (y + 2 * ky) * (F + 6) + c + 2 * kx), wasm_v128_load32_splat(last + side * 16 + ky * 4 + kx)));
      wasm_v128_store(out + c, sigmoid(sum));
    }
  }
}

EXPORT("run") void run(void) {
  for (int i = 0; i < LEVELS; i++) runDown(i);
  for (int i = LEVELS - 1; i > 0; i--) runUp(i);
  runTop();
  runLast();
}

// ---------- FFT de 4096 pontos (os dois lados do estéreo juntos: esquerdo real, direito imaginário) ----------
#define N 4096
static float *re, *im, *cosT, *sinT;
EXPORT("fftPtr") float *fftPtr(void) { re = alloc(2 * N * 4); im = re + N; cosT = alloc(N * 4); sinT = cosT + N / 2; return re; }
EXPORT("fftTables") float *fftTables(void) { return cosT; }   // cos e sen de -2*pi*k/N, k < N/2 (o JS preenche)

EXPORT("fft") void fft(int inverse) {
  for (int i = 0, j = 0; i < N; i++) {
    if (i < j) { float t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    int bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
  }
  float sign = inverse ? -1 : 1;
  for (int half = 1, step = N / 2; half < N; half *= 2, step /= 2)
    for (int k = 0; k < N; k += 2 * half) for (int i = 0; i < half; i++) {
      float c = cosT[i * step], s = sinT[i * step] * sign;
      float *ra = re + k + i, *rb = ra + half, *ia = im + k + i, *ib = ia + half;
      float x = *rb * c - *ib * s, y = *rb * s + *ib * c;
      *rb = *ra - x; *ib = *ia - y; *ra += x; *ia += y;
    }
}
