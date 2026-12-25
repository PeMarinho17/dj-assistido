// Motor da separação de voz: roda uma rede MDX-Net (Ultimate Vocal Remover, ver
// models/LICENCA.txt) direto em WebAssembly com SIMD. Sem bibliotecas: por isso cabe
// em poucos KB. Entra um trecho de música em estéreo, sai só a voz, em estéreo.
//
//   som → FFT → rede → FFT inversa → som
//
// A rede (U-Net) recebe o espectro de 256 fatias de tempo x 2048 frequências e devolve
// o espectro da voz. São 5 andares descendo, 1 no fundo e 5 subindo. Cada andar tem:
//   3 convoluções 3x3 (veem o que está perto) e 1 "tdf" (vê todas as frequências juntas).
//
// Compilar: npm run voz (ver compilar.sh).
// Os mapas ficam em [tempo][grupo de 4 canais][frequência][4]: 4 canais por vetor SIMD.

#include <wasm_simd128.h>
#define EXPORT(name) __attribute__((export_name(name)))
#define T 256
#define F 2048
#define LEVELS 5
#define BLOCK 32            // blocos de 4x4 feitos de uma vez na convolução

typedef v128_t vec;
#define load wasm_v128_load
#define store wasm_v128_store
#define splat wasm_f32x4_splat
#define add wasm_f32x4_add
#define sub wasm_f32x4_sub
#define mul wasm_f32x4_mul
#define relu(v) wasm_f32x4_pmax(v, splat(0))
// Soma + conta num passo só, nos aparelhos que têm isso (o voz2-rapido.wasm).
#ifdef __wasm_relaxed_simd__
#define addMul(sum, a, b) wasm_f32x4_relaxed_madd(a, b, sum)
#else
#define addMul(sum, a, b) add(sum, mul(a, b))
#endif
static inline vec times(vec v, float k) { return mul(v, splat(k)); }

extern unsigned char __heap_base;
static unsigned long top;
static void *alloc(unsigned long bytes) {
  if (!top) top = (unsigned long)&__heap_base;
  top = (top + 63) & ~63ul;
  void *p = (void *)top;
  top += bytes;
  long need = (long)((top + 65535) >> 16) - (long)__builtin_wasm_memory_size(0);
  if (need > 0 && __builtin_wasm_memory_grow(0, need) == (unsigned long)-1) __builtin_trap();
  return p;
}

// ---------- Multiplicação de matrizes (onde o tempo é gasto) ----------
// out[r][j] += soma em k de a[r][k] * w[k][j], para R linhas e 8 colunas.
// rs e cs = distância entre linhas e entre colunas de a.
#define ROWS4(X) X(0) X(1) X(2) X(3)
static inline void kernel4(const float *a, long rs, long cs, const float *w, int n, float *out, long os) {
#define LOAD(r) vec p##r = load(out + r * os), q##r = load(out + r * os + 4);
#define STEP(r) { vec x = wasm_v128_load32_splat(a + r * rs); p##r = addMul(p##r, x, w0); q##r = addMul(q##r, x, w1); }
#define SAVE(r) store(out + r * os, p##r); store(out + r * os + 4, q##r);
  ROWS4(LOAD)
  for (int k = 0; k < n; k++, a += cs, w += 8) {
    vec w0 = load(w), w1 = load(w + 4);
    ROWS4(STEP)
  }
  ROWS4(SAVE)
}
static inline void kernel1(const float *a, long cs, const float *w, int n, float *out) {
  vec p = load(out), q = load(out + 4);
  for (int k = 0; k < n; k++, a += cs, w += 8) {
    vec x = wasm_v128_load32_splat(a);
    p = addMul(p, x, load(w)); q = addMul(q, x, load(w + 4));
  }
  store(out, p); store(out + 4, q);
}

// Pesos guardados em faixas de 8 saídas: w[faixa][entrada][8]. a é [linha][entrada].
static void matmul(const float *a, int rows, int cin, const float *w, float *out, int cout) {
  for (int j = 0; j < cout; j += 8, w += 8 * cin) {
    int r = 0;
    for (; r + 4 <= rows; r += 4) kernel4(a + (long)r * cin, cin, 1, w, cin, out + (long)r * cout + j, cout);
    for (; r < rows; r++) kernel1(a + (long)r * cin, 1, w, cin, out + (long)r * cout + j);
  }
}

// ---------- Pesos ----------
// Chegam em 8 bits, com uma escala por saída; aqui viram float na ordem do kernel.
static const signed char *bytes;
static const float *floats;
EXPORT("bytesPtr") void *bytesPtr(int size) { return (void *)(bytes = alloc(size)); }
EXPORT("floatsPtr") void *floatsPtr(int count) { return (void *)(floats = alloc(count * 4)); }

typedef struct { float *w; const float *bias, *scale, *shift; } Layer;   // scale/shift = batch norm
typedef struct { Layer conv[3], squeeze, expand; } Block;
static Layer first, down[LEVELS], up[LEVELS], last;
static Block enc[LEVELS], bottom, dec[LEVELS];
static const int CH[LEVELS + 1] = { 32, 64, 96, 128, 160, 192 };

static const float *takeFloats(int n) { const float *p = floats; floats += n; return p; }

// [saída][entrada] → faixas de 8. As saídas que faltam para fechar 8 ficam em zero.
static void loadDense(Layer *l, int cin, int cout) {
  int wide = (cout + 7) & ~7;
  const float *q = takeFloats(cout);
  l->w = alloc((unsigned long)cin * wide * 4);
  for (int o = 0; o < cout; o++) for (int i = 0; i < cin; i++)
    l->w[(long)(o & ~7) * cin + i * 8 + (o & 7)] = *bytes++ * q[o];
}
static void loadTdf(Layer *l, int from, int to, int channels) {
  loadDense(l, from, to);
  l->scale = takeFloats(channels); l->shift = takeFloats(channels);
}

// Convolução 3x3 pelo método de Winograd: em vez de 9 contas por ponto, faz 2,25.
// Aqui o filtro 3x3 vira 6x6: w[posição (36)][faixa][entrada][8].
static void loadConv(Layer *l, int c) {
  static const float G[6][3] = { { 1/4.f, 0, 0 }, { -1/6.f, -1/6.f, -1/6.f }, { -1/6.f, 1/6.f, -1/6.f }, { 1/24.f, 1/12.f, 1/6.f }, { 1/24.f, -1/12.f, 1/6.f }, { 0, 0, 1 } };
  const float *q = takeFloats(c);
  l->w = alloc(36ul * c * c * 4);
  for (int o = 0; o < c; o++) for (int i = 0; i < c; i++, bytes += 9) {
    float half[6][3];
    for (int a = 0; a < 6; a++) for (int x = 0; x < 3; x++)
      half[a][x] = (G[a][0] * bytes[x] + G[a][1] * bytes[3 + x] + G[a][2] * bytes[6 + x]) * q[o];
    for (int a = 0; a < 6; a++) for (int b = 0; b < 6; b++)
      l->w[((long)(a * 6 + b) * c + (o & ~7)) * c + i * 8 + (o & 7)] = half[a][0] * G[b][0] + half[a][1] * G[b][1] + half[a][2] * G[b][2];
  }
  l->bias = takeFloats(c);
}
static void loadBlock(Block *b, int level) {
  int c = CH[level], f = F >> level;
  for (int i = 0; i < 3; i++) loadConv(&b->conv[i], c);
  loadTdf(&b->squeeze, f, f / 8, c);
  loadTdf(&b->expand, f / 8, f, c);
}

// ---------- Mapas ----------
// Têm 6 linhas de sobra: cada convolução escreve por cima da entrada, uma linha acima.
typedef struct { float *base, *data; int c, t, f; long row; } Map;
static Map map[LEVELS + 1];
static float *zeros, *scratch, *tiles, *products;
static inline float *at(const Map *m, int t, int g, int f) { return m->data + t * m->row + ((long)g * m->f + f) * 4; }

EXPORT("setup") void setup(void) {
  loadDense(&first, 4, 32); first.bias = takeFloats(32);
  for (int i = 0; i < LEVELS; i++) {
    loadBlock(&enc[i], i);
    loadDense(&down[i], 4 * CH[i], CH[i + 1]); down[i].bias = takeFloats(CH[i + 1]);
  }
  loadBlock(&bottom, LEVELS);
  for (int i = LEVELS - 1; i >= 0; i--) {
    loadDense(&up[i], CH[i + 1], 4 * CH[i]);
    up[i].scale = takeFloats(CH[i]); up[i].shift = takeFloats(CH[i]);
    loadBlock(&dec[i], i);
  }
  loadDense(&last, 32, 4); last.bias = takeFloats(4);
  for (int i = 0; i <= LEVELS; i++) {
    Map *m = &map[i];
    m->c = CH[i]; m->t = T >> i; m->f = F >> i; m->row = (long)m->c * m->f;
    m->base = alloc((m->t + 6) * m->row * 4);
  }
  zeros = alloc(F * 4 * 4);
  scratch = alloc(4ul * F * 32 * 4);
  tiles = alloc(36ul * BLOCK * 192 * 4);
  products = alloc(36ul * BLOCK * 192 * 4);
}

// ---------- As camadas ----------
static inline void toWino(const vec *x, vec *y) {        // 6 pontos → 6 valores
  vec a = sub(x[4], times(x[2], 4)), b = sub(x[3], times(x[1], 4));
  vec c = sub(x[4], x[2]), d = times(sub(x[3], x[1]), 2);
  y[0] = add(sub(times(x[0], 4), times(x[2], 5)), x[4]);
  y[1] = add(a, b); y[2] = sub(a, b); y[3] = add(c, d); y[4] = sub(c, d);
  y[5] = add(sub(times(x[1], 4), times(x[3], 5)), x[5]);
}
static inline void fromWino(const vec *x, vec *y) {      // 6 valores → 4 pontos
  vec a = add(x[1], x[2]), b = sub(x[1], x[2]), c = add(x[3], x[4]), d = sub(x[3], x[4]);
  y[0] = add(add(x[0], a), c); y[1] = add(b, times(d, 2));
  y[2] = add(a, times(c, 4)); y[3] = add(add(b, times(d, 8)), x[5]);
}

static void conv(const Layer *l, Map *m) {
  int c = m->c, groups = c / 4, nTiles = m->f / 4;
  float *to = m->data - m->row;
  for (int t = 0; t < m->t; t += 4) for (int first = 0; first < nTiles; first += BLOCK) {
    int n = nTiles - first < BLOCK ? nTiles - first : BLOCK;
    for (int g = 0; g < groups; g++) {
      const float *rows[6];
      for (int y = 0; y < 6; y++) rows[y] = t + y - 1 < 0 || t + y - 1 >= m->t ? zeros : at(m, t + y - 1, g, 0);
      for (int i = 0; i < n; i++) {
        vec x[6], half[6][6], y[6];
        int f = (first + i) * 4 - 1;
        for (int r = 0; r < 6; r++) {
          for (int k = 0; k < 6; k++) x[k] = f + k < 0 || f + k >= m->f ? splat(0) : load(rows[r] + (f + k) * 4);
          toWino(x, half[r]);
        }
        for (int b = 0; b < 6; b++) {
          for (int r = 0; r < 6; r++) x[r] = half[r][b];
          toWino(x, y);
          for (int a = 0; a < 6; a++) store(tiles + ((a * 6 + b) * BLOCK + i) * c + g * 4, y[a]);
        }
      }
    }
    __builtin_memset(products, 0, 36ul * BLOCK * c * 4);
    for (int p = 0; p < 36; p++) matmul(tiles + p * BLOCK * c, n, c, l->w + (long)p * c * c, products + p * BLOCK * c, c);
    for (int g = 0; g < groups; g++) {
      vec bias = load(l->bias + g * 4);
      for (int i = 0; i < n; i++) {
        vec x[6], half[4][6], y[4];
        for (int b = 0; b < 6; b++) {
          for (int a = 0; a < 6; a++) x[a] = load(products + ((a * 6 + b) * BLOCK + i) * c + g * 4);
          fromWino(x, y);
          for (int r = 0; r < 4; r++) half[r][b] = y[r];
        }
        for (int r = 0; r < 4; r++) {
          fromWino(half[r], y);
          float *o = scratch + ((long)(r * groups + g) * m->f + (first + i) * 4) * 4;
          for (int k = 0; k < 4; k++) store(o + k * 4, relu(add(y[k], bias)));
        }
      }
    }
    // Só grava depois de ler a linha inteira de blocos.
    if (first + BLOCK >= nTiles) for (int r = 0; r < 4; r++)
      __builtin_memcpy(to + (t + r) * m->row, scratch + r * m->row, m->row * 4);
  }
  m->data = to;
}

// Passa por todas as frequências de uma vez: espreme para 1/8, abre de novo e soma.
// Vai de 4 em 4 fatias de tempo, para aproveitar os pesos enquanto estão no cache.
#define SLICES 4
static float narrow[SLICES * F / 8 * 32], wide[SLICES * F * 32];
// a[fatia][grupo][frequência][4] → out[fatia][canal][frequência]
static void half(const Layer *l, const float *a, long row, int from, int to, int groups, float *out) {
  __builtin_memset(out, 0, (long)SLICES * to * groups * 4 * 4);
  for (int k = 0; k < from; k += 256) for (int j = 0; j < to; j += 8)
    for (int t = 0; t < SLICES; t++) for (int g = 0; g < groups; g++)
      kernel4(a + t * row + ((long)g * from + k) * 4, 1, 4, l->w + (long)j * from + k * 8, from - k < 256 ? from - k : 256, out + (long)(t * groups + g) * 4 * to + j, to);
}
static inline vec normed(const Layer *l, const float *p, int n, int g) {   // 4 canais → batch norm + relu
  return relu(add(mul(wasm_f32x4_make(p[0], p[n], p[2 * n], p[3 * n]), load(l->scale + g * 4)), load(l->shift + g * 4)));
}
static void tdf(const Block *b, Map *m) {
  int f = m->f, k = f / 8, groups = m->c / 4;
  for (int t = 0; t < m->t; t += SLICES) {
    float *x = at(m, t, 0, 0);
    half(&b->squeeze, x, m->row, f, k, groups, wide);
    for (int g = 0; g < SLICES * groups; g++) for (int i = 0; i < k; i++)
      store(narrow + ((long)g * k + i) * 4, normed(&b->squeeze, wide + (long)g * 4 * k + i, k, g % groups));
    half(&b->expand, narrow, (long)groups * k * 4, k, f, groups, wide);
    for (int g = 0; g < SLICES * groups; g++) for (int i = 0; i < f; i++) {
      float *o = x + ((long)g * f + i) * 4;
      store(o, add(load(o), normed(&b->expand, wide + (long)g * 4 * f + i, f, g % groups)));
    }
  }
}
static void block(const Block *b, Map *m) { for (int i = 0; i < 3; i++) conv(&b->conv[i], m); tdf(b, m); }

// Metade do tamanho: cada quadrado 2x2 vira um ponto. (rows = 16 pontos por vez)
static float gathered[16 * 4 * 192], result[16 * 4 * 192];
static void runDown(const Layer *l, const Map *m, Map *next) {
  int c = m->c, co = next->c;
  next->data = next->base + 6 * next->row;
  for (int t = 0; t < next->t; t++) for (int f = 0; f < next->f; f += 16) {
    for (int q = 0; q < 4; q++) for (int g = 0; g < c / 4; g++) for (int i = 0; i < 16; i++)
      store(gathered + (i * 4 + q) * c + g * 4, load(at(m, 2 * t + q / 2, g, 2 * (f + i) + q % 2)));
    for (int i = 0; i < 16; i++) __builtin_memcpy(result + i * co, l->bias, co * 4);
    matmul(gathered, 16, 4 * c, l->w, result, co);
    for (int g = 0; g < co / 4; g++) for (int i = 0; i < 16; i++) store(at(next, t, g, f + i), relu(load(result + i * co + g * 4)));
  }
}
// O dobro do tamanho: cada ponto abre um 2x2, que multiplica o mapa guardado na descida.
static void runUp(const Layer *l, const Map *m, Map *next) {
  int c = m->c, co = next->c;
  for (int t = 0; t < m->t; t++) for (int f = 0; f < m->f; f += 16) {
    for (int g = 0; g < c / 4; g++) for (int i = 0; i < 16; i++) store(gathered + i * c + g * 4, load(at(m, t, g, f + i)));
    __builtin_memset(result, 0, 16ul * 4 * co * 4);
    matmul(gathered, 16, c, l->w, result, 4 * co);
    for (int q = 0; q < 4; q++) for (int g = 0; g < co / 4; g++) {
      vec s = load(l->scale + g * 4), h = load(l->shift + g * 4);
      for (int i = 0; i < 16; i++) {
        float *o = at(next, 2 * t + q / 2, g, 2 * (f + i) + q % 2);
        store(o, mul(load(o), relu(add(mul(load(result + (i * 4 + q) * co + g * 4), s), h))));
      }
    }
  }
}

// ---------- FFT de 6144 pontos (3 x 2048) ----------
// Os dois lados do estéreo juntos: esquerdo na parte real, direito na imaginária.
#define N 6144
#define M 2048
#define HOP 1024
#define SPAN (HOP * (T - 1) + N)
static float *cosT, *sinT, re[N], im[N], ra[N], ia[N], *sound, *voice, *spectrum;
EXPORT("tablePtr") float *tablePtr(void) { cosT = alloc(2 * N * 4); sinT = cosT + N; return cosT; }   // cos e sen de -2*pi*k/N (o JS preenche)
EXPORT("soundPtr") float *soundPtr(void) { spectrum = alloc(4ul * T * F * 4); return sound = alloc(2ul * SPAN * 4); }
EXPORT("voicePtr") float *voicePtr(void) { return voice = alloc(2ul * SPAN * 4); }

static void fft2048(float *r, float *i, float sign) {
  for (int a = 0, b = 0; a < M; a++) {
    if (a < b) { float t = r[a]; r[a] = r[b]; r[b] = t; t = i[a]; i[a] = i[b]; i[b] = t; }
    int bit = M >> 1;
    for (; b & bit; bit >>= 1) b ^= bit;
    b ^= bit;
  }
  for (int h = 1, step = N / 2; h < M; h *= 2, step /= 2) for (int j = 0; j < h; j++) {
    float c = cosT[j * step], s = sinT[j * step] * sign;
    for (int k = j; k < M; k += 2 * h) {
      float x = r[k + h] * c - i[k + h] * s, y = r[k + h] * s + i[k + h] * c;
      r[k + h] = r[k] - x; i[k + h] = i[k] - y; r[k] += x; i[k] += y;
    }
  }
}
static void fft(float sign) {
  for (int p = 0; p < 3; p++) {
    for (int k = 0; k < M; k++) { ra[p * M + k] = re[3 * k + p]; ia[p * M + k] = im[3 * k + p]; }
    fft2048(ra + p * M, ia + p * M, sign);
  }
  const float h = 0.86602540378f * sign;
  for (int k = 0; k < M; k++) {
    float c1 = cosT[k], s1 = sinT[k] * sign, c2 = cosT[2 * k], s2 = sinT[2 * k] * sign;
    float *r = ra + k, *i = ia + k;
    float r1 = r[M] * c1 - i[M] * s1, i1 = r[M] * s1 + i[M] * c1, r2 = r[2 * M] * c2 - i[2 * M] * s2, i2 = r[2 * M] * s2 + i[2 * M] * c2;
    float sr = r1 + r2, si = i1 + i2, dr = (r1 - r2) * h, di = (i1 - i2) * h;
    re[k] = r[0] + sr; im[k] = i[0] + si;
    re[k + M] = r[0] - 0.5f * sr + di; im[k + M] = i[0] - 0.5f * si - dr;
    re[k + 2 * M] = r[0] - 0.5f * sr - di; im[k + 2 * M] = i[0] - 0.5f * si + dr;
  }
}
static inline float window(int i) { return 0.5f - 0.5f * cosT[i]; }

// Som → 4 mapas: esquerdo (real, imaginário) e direito (real, imaginário).
static void listen(void) {
  for (int t = 0; t < T; t++) {
    const float *l = sound + t * HOP, *r = l + SPAN;
    for (int i = 0; i < N; i++) { re[i] = l[i] * window(i); im[i] = r[i] * window(i); }
    fft(1);
    float *s = spectrum + (long)t * F * 4;
    for (int k = 0; k < F; k++) {
      int m = (N - k) % N;
      float on = k < 3 ? 0 : 0.5f;   // a rede foi treinada sem os 3 graves mais fundos
      s[k * 4] = (re[k] + re[m]) * on; s[k * 4 + 1] = (im[k] - im[m]) * on;
      s[k * 4 + 2] = (im[k] + im[m]) * on; s[k * 4 + 3] = (re[m] - re[k]) * on;
    }
  }
}
static void speak(void) {
  __builtin_memset(voice, 0, 2ul * SPAN * 4);
  const float gain = 1 / 2.25f / N;   // 2,25 = soma das janelas ao quadrado
  for (int t = 0; t < T; t++) {
    const float *s = spectrum + (long)t * F * 4;
    __builtin_memset(re, 0, sizeof re); __builtin_memset(im, 0, sizeof im);
    re[0] = s[0]; im[0] = s[2];
    for (int k = 1; k < F; k++) {
      re[k] = s[k * 4] - s[k * 4 + 3]; im[k] = s[k * 4 + 1] + s[k * 4 + 2];
      re[N - k] = s[k * 4] + s[k * 4 + 3]; im[N - k] = s[k * 4 + 2] - s[k * 4 + 1];
    }
    fft(-1);
    float *l = voice + t * HOP, *r = l + SPAN;
    for (int i = 0; i < N; i++) { float w = window(i) * gain; l[i] += re[i] * w; r[i] += im[i] * w; }
  }
}

EXPORT("run") void run(void) {
  listen();
  Map *m = &map[0];
  m->data = m->base + 6 * m->row;
  for (int t = 0; t < T; t++) for (int f = 0; f < F; f += 16) {
    for (int i = 0; i < 16; i++) __builtin_memcpy(result + i * 32, first.bias, 32 * 4);
    matmul(spectrum + ((long)t * F + f) * 4, 16, 4, first.w, result, 32);
    for (int g = 0; g < 8; g++) for (int i = 0; i < 16; i++) store(at(m, t, g, f + i), relu(load(result + i * 32 + g * 4)));
  }
  for (int i = 0; i < LEVELS; i++) { block(&enc[i], &map[i]); runDown(&down[i], &map[i], &map[i + 1]); }
  block(&bottom, &map[LEVELS]);
  for (int i = LEVELS - 1; i >= 0; i--) { runUp(&up[i], &map[i + 1], &map[i]); block(&dec[i], &map[i]); }
  for (int t = 0; t < T; t++) for (int f = 0; f < F; f += 16) {
    float out[16 * 8];
    for (int g = 0; g < 8; g++) for (int i = 0; i < 16; i++) store(gathered + i * 32 + g * 4, load(at(m, t, g, f + i)));
    __builtin_memset(out, 0, sizeof out);
    matmul(gathered, 16, 32, last.w, out, 8);
    for (int i = 0; i < 16; i++) store(spectrum + ((long)t * F + f + i) * 4, add(load(out + i * 8), load(last.bias)));
  }
  speak();
}
