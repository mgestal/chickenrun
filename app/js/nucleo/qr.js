// Códigos QR sin dependencias ni servicios externos (ISO/IEC 18004): modo byte, corrección M (15 %), versiones 1 a 10 (hasta 213 bytes).

// Por versión (índice = versión − 1): codewords en total, de corrección por bloque y número de bloques.
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const CORRECCION = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOQUES = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const ALINEACION = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MASCARAS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => (x * y) % 2 + (x * y) % 3, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2];

/** Producto en GF(2⁸) con el polinomio 0x11D. */
function por(a, b) {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((b >>> i) & 1) * a; }
  return z;
}

/** Codewords de corrección (Reed-Solomon) de un bloque. */
function corregir(datos, n) {
  const gen = Array(n).fill(0);
  gen[n - 1] = 1;
  for (let i = 0, raiz = 1; i < n; i++, raiz = por(raiz, 2)) for (let j = 0; j < n; j++) gen[j] = por(gen[j], raiz) ^ (gen[j + 1] ?? 0);
  const r = Array(n).fill(0);
  for (const b of datos) { const f = b ^ r.shift(); r.push(0); gen.forEach((g, i) => { r[i] ^= por(g, f); }); }
  return r;
}

/** Bytes del texto con cabecera, relleno y corrección, ya entrelazados. */
function codewords(bytes, v) {
  const nb = BLOQUES[v - 1], ec = CORRECCION[v - 1], total = TOTAL[v - 1], cap = total - nb * ec;
  const bits = [];
  const poner = (valor, n) => { for (let i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1); };
  poner(4, 4);
  poner(bytes.length, v < 10 ? 8 : 16);
  bytes.forEach((b) => poner(b, 8));
  poner(0, Math.min(4, cap * 8 - bits.length));
  poner(0, (8 - bits.length % 8) % 8);
  for (let i = 0; bits.length < cap * 8; i++) poner(i % 2 ? 0x11 : 0xEC, 8);
  const datos = Array.from({ length: cap }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  const cortos = nb - total % nb, largo = Math.floor(total / nb) - ec;   // los últimos bloques llevan un byte de datos más
  const bloques = [];
  for (let i = 0, k = 0; i < nb; i++) { const n = largo + (i < cortos ? 0 : 1); bloques.push(datos.slice(k, k + n)); k += n; }
  const correccion = bloques.map((b) => corregir(b, ec));
  const out = [];
  for (let i = 0; i <= largo; i++) bloques.forEach((b) => { if (i < b.length) out.push(b[i]); });
  for (let i = 0; i < ec; i++) correccion.forEach((b) => out.push(b[i]));
  return out;
}

/** Penalización de una matriz: rachas, bloques de 2 × 2, dibujos parecidos a las esquinas y desequilibrio de negros. */
function penalizacion(m) {
  const n = m.length, filas = m.map((f) => f.join('')), cols = m.map((_, x) => m.map((f) => f[x]).join(''));
  let p = 0, negros = 0;
  for (const l of [...filas, ...cols]) {
    for (const r of l.match(/0{5,}|1{5,}/g) ?? []) p += r.length - 2;
    p += (l.match(/(?=00001011101|10111010000)/g) ?? []).length * 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    negros += m[y][x];
    if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
  }
  return p + Math.floor(Math.abs(negros * 20 - n * n * 10) / (n * n)) * 10;
}

/** Matriz del QR de un texto: filas de 0 y 1 (1 = negro), sin el margen. */
export function matrizQr(texto) {
  const bytes = [...new TextEncoder().encode(texto)];
  const v = TOTAL.findIndex((t, i) => t - BLOQUES[i] * CORRECCION[i] >= bytes.length + (i < 9 ? 2 : 3)) + 1;
  if (!v) throw new Error('Texto demasiado largo para un código QR');
  const n = 17 + 4 * v;
  const m = Array.from({ length: n }, () => Array(n).fill(0)), fijo = Array.from({ length: n }, () => Array(n).fill(false));
  const pon = (x, y, negro) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = negro ? 1 : 0; fijo[y][x] = true; } };

  // Dibujos fijos: sincronía, esquinas, alineación, versión y hueco del formato.
  for (let i = 0; i < n; i++) { pon(6, i, i % 2 === 0); pon(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    pon(cx + dx, cy + dy, d !== 2 && d !== 4);
  }
  const al = ALINEACION[v - 1], fin = al.length - 1;
  al.forEach((cx, i) => al.forEach((cy, j) => {
    if ((!i && !j) || (!i && j === fin) || (i === fin && !j)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) pon(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, c = Math.floor(i / 3); pon(a, c, (b >>> i) & 1); pon(c, a, (b >>> i) & 1); }
  }
  const formato = (mascara) => {   // corrección M = 00
    let r = mascara;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((mascara << 10) | r) ^ 0x5412, bit = (i) => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) pon(8, i, bit(i));
    pon(8, 7, bit(6)); pon(8, 8, bit(7)); pon(7, 8, bit(8));
    for (let i = 9; i < 15; i++) pon(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) pon(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) pon(8, n - 15 + i, bit(i));
    pon(8, n - 8, 1);
  };
  formato(0);

  // Datos, en zigzag de dos columnas desde abajo a la derecha.
  const cw = codewords(bytes, v);
  let k = 0;
  for (let der = n - 1; der >= 1; der -= 2) {
    if (der === 6) der = 5;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
      const x = der - j, y = ((der + 1) & 2) === 0 ? n - 1 - i : i;
      if (!fijo[y][x] && k < cw.length * 8) { m[y][x] = (cw[k >>> 3] >>> (7 - (k & 7))) & 1; k++; }
    }
  }

  // La máscara con menos penalización.
  const aplicar = (f) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fijo[y][x] && f(x, y) === 0) m[y][x] ^= 1; };
  let mejor = 0, menos = Infinity;
  MASCARAS.forEach((f, i) => { aplicar(f); formato(i); const p = penalizacion(m); if (p < menos) { menos = p; mejor = i; } aplicar(f); });
  aplicar(MASCARAS[mejor]);
  formato(mejor);
  return m;
}
