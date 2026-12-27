// The pretrained "which site next" transformer, as a plain forward pass.
//
// Reads the last 128 visits and scores up to 64 candidate sites. It was
// trained on other people's browsing (see public/model/NOTICE.md) and never
// sees a site name: a visit is a time, a dwell and "same site as that other
// visit", a candidate is 33 numbers from ./state. That is why weights learned
// from strangers work here, and why nothing personal is in the file.
//
// Must match the training code exactly (tests/nextsite.test.ts holds outputs
// computed by it). Weights: [u32 header bytes][JSON {name: shape}][float32…].

export const HISTORY = 128;
export const MAX_CANDIDATES = 64;
export const VISIT_FEATURES = 9;
export const CANDIDATE_FEATURES = 33;
const D = 128;
const HEADS = 4;
const HD = D / HEADS;

export type Weights = Record<string, Float32Array>;

export interface NetInput {
  n: number; // visits, oldest first
  visitDomain: Int32Array; // n
  visit: Float32Array; // n × VISIT_FEATURES
  m: number; // candidates
  candidateDomain: Int32Array; // m
  candidate: Float32Array; // m × CANDIDATE_FEATURES
}

export function parseWeights(buf: ArrayBuffer): Weights {
  const headerBytes = new DataView(buf).getUint32(0, true);
  const shapes = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headerBytes))) as Record<string, number[]>;
  const out: Weights = {};
  let at = 4 + headerBytes;
  for (const [name, shape] of Object.entries(shapes)) {
    const size = shape.reduce((a, b) => a * b, 1);
    out[name] = new Float32Array(buf, at, size);
    at += size * 4;
  }
  if (at !== buf.byteLength) throw new Error('next-site weights: wrong size');
  return out;
}

// x (rows × inn) · Wᵀ + b, W stored outputs × inputs as torch does. Four
// rows of W at a time: about 3× faster in V8 than one.
function linear(w: Weights, name: string, x: Float32Array, rows: number, inn: number): Float32Array {
  const W = w[`${name}.weight`];
  const b = w[`${name}.bias`];
  const outn = b.length;
  const y = new Float32Array(rows * outn);
  for (let r = 0; r < rows; r++) {
    const xo = r * inn;
    const yo = r * outn;
    let o = 0;
    for (; o + 3 < outn; o += 4) {
      const w0 = o * inn;
      const w1 = w0 + inn;
      const w2 = w1 + inn;
      const w3 = w2 + inn;
      let s0 = b[o];
      let s1 = b[o + 1];
      let s2 = b[o + 2];
      let s3 = b[o + 3];
      for (let i = 0; i < inn; i++) {
        const v = x[xo + i];
        s0 += v * W[w0 + i];
        s1 += v * W[w1 + i];
        s2 += v * W[w2 + i];
        s3 += v * W[w3 + i];
      }
      y[yo + o] = s0;
      y[yo + o + 1] = s1;
      y[yo + o + 2] = s2;
      y[yo + o + 3] = s3;
    }
    for (; o < outn; o++) {
      let s = b[o];
      for (let i = 0; i < inn; i++) s += x[xo + i] * W[o * inn + i];
      y[yo + o] = s;
    }
  }
  return y;
}

function layerNorm(w: Weights, name: string, x: Float32Array, rows: number): Float32Array {
  const g = w[`${name}.weight`];
  const b = w[`${name}.bias`];
  const y = new Float32Array(rows * D);
  for (let r = 0; r < rows; r++) {
    const o = r * D;
    let mean = 0;
    for (let i = 0; i < D; i++) mean += x[o + i];
    mean /= D;
    let v = 0;
    for (let i = 0; i < D; i++) v += (x[o + i] - mean) ** 2;
    const k = 1 / Math.sqrt(v / D + 1e-5);
    for (let i = 0; i < D; i++) y[o + i] = (x[o + i] - mean) * k * g[i] + b[i];
  }
  return y;
}

// Exact GELU, x·Φ(x); erfc to 1.2e-7 (Numerical Recipes' Chebyshev fit).
function gelu(x: Float32Array): Float32Array {
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const z = Math.abs(v) * Math.SQRT1_2;
    const t = 1 / (1 + 0.5 * z);
    const erfc =
      t *
      Math.exp(
        -z * z -
          1.26551223 +
          t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
      );
    x[i] = v * (v >= 0 ? 1 - erfc / 2 : erfc / 2);
  }
  return x;
}

function add(x: Float32Array, y: Float32Array): void {
  for (let i = 0; i < x.length; i++) x[i] += y[i];
}

// Multi-head attention of `rows` queries over `cols` keys. `bias` adds
// Σₖ bias[r, c, k] · b[head, k] to the attention logits.
function attention(w: Weights, name: string, x: Float32Array, rows: number, mem: Float32Array, cols: number, bias: Uint8Array | null): Float32Array {
  const q = linear(w, `${name}.q`, x, rows, D);
  const kv = linear(w, `${name}.kv`, mem, cols, D);
  const b = w[`${name}.b`];
  const nb = b.length / HEADS;
  const scale = 1 / Math.sqrt(HD);
  const y = new Float32Array(rows * D);
  const a = new Float32Array(cols);
  for (let h = 0; h < HEADS; h++) {
    for (let r = 0; r < rows; r++) {
      const qo = r * D + h * HD;
      let max = -Infinity;
      for (let c = 0; c < cols; c++) {
        const ko = c * 2 * D + h * HD;
        let s = 0;
        for (let i = 0; i < HD; i++) s += q[qo + i] * kv[ko + i];
        s *= scale;
        if (bias) for (let k = 0; k < nb; k++) if (bias[(r * cols + c) * nb + k]) s += b[h * nb + k];
        a[c] = s;
        if (s > max) max = s;
      }
      let sum = 0;
      for (let c = 0; c < cols; c++) sum += a[c] = Math.exp(a[c] - max);
      for (let c = 0; c < cols; c++) {
        const p = a[c] / sum;
        if (p < 1e-9) continue;
        const vo = c * 2 * D + D + h * HD;
        for (let i = 0; i < HD; i++) y[qo + i] += p * kv[vo + i];
      }
    }
  }
  return linear(w, `${name}.o`, y, rows, D);
}

function selfAndFeedForward(w: Weights, name: string, x: Float32Array, rows: number, bias: Uint8Array | null): void {
  const y = layerNorm(w, `${name}.n.1`, x, rows);
  add(x, attention(w, `${name}.s`, y, rows, y, rows, bias));
  const f = gelu(linear(w, `${name}.f.0`, layerNorm(w, `${name}.n.2`, x, rows), rows, D));
  add(x, linear(w, `${name}.f.3`, f, rows, 2 * D));
}

// One score per candidate; softmax of them = P(candidate | it is one of them).
export function forward(w: Weights, { n, visitDomain, visit, m, candidateDomain, candidate }: NetInput): Float32Array {
  // Visits. Positions are right-aligned: the newest is always the last.
  const h = linear(w, 'hi.2', gelu(linear(w, 'hi.0', visit, n, VISIT_FEATURES)), n, D);
  const pos = w['pos.weight'];
  const shift = (HISTORY - n) * D;
  for (let i = 0; i < n * D; i++) h[i] += pos[shift + i];
  const same = new Uint8Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) same[i * n + j] = visitDomain[i] === visitDomain[j] ? 1 : 0;
  for (const b of ['hb.0', 'hb.1']) selfAndFeedForward(w, b, h, n, same);
  const mem = layerNorm(w, 'nh', h, n);

  // Candidates, looking at the visits: which were to this site, which were
  // followed by it, which of those left from the current site.
  const z = new Float32Array(m * CANDIDATE_FEATURES);
  for (let i = 0; i < z.length; i++) {
    const k = i % CANDIDATE_FEATURES;
    z[i] = Math.min(5, Math.max(-5, (candidate[i] - w.mu[k]) / w.sd[k]));
  }
  const y = linear(w, 'ci.2', gelu(linear(w, 'ci.0', z, m, CANDIDATE_FEATURES)), m, D);
  const link = new Uint8Array(m * n * 3);
  for (let c = 0; c < m; c++) {
    for (let j = 0; j < n; j++) {
      const o = (c * n + j) * 3;
      if (visitDomain[j] === candidateDomain[c]) link[o] = 1;
      if (j + 1 < n && visitDomain[j + 1] === candidateDomain[c]) {
        link[o + 1] = 1;
        if (visitDomain[j] === visitDomain[n - 1]) link[o + 2] = 1;
      }
    }
  }
  for (const b of ['cb.0', 'cb.1']) {
    add(y, attention(w, `${b}.c`, layerNorm(w, `${b}.n.0`, y, m), m, mem, n, link));
    selfAndFeedForward(w, b, y, m, null);
  }
  const out = linear(w, 'out.1', layerNorm(w, 'out.0', y, m), m, D);
  add(out, linear(w, 'skip', z, m, CANDIDATE_FEATURES));
  return out;
}
