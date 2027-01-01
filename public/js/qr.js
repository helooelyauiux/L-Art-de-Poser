// A small QR code maker for share links: byte mode, error level L, versions 1 to 5 (up to 106 bytes).
const DATA = [19, 34, 55, 80, 108]; // data bytes per version
const ECC = [7, 10, 15, 20, 26];    // error correction bytes per version

// Multiply in the QR Galois field.
const mul = (a, b) => {
  let r = 0;
  for (let i = 7; i >= 0; i--) r = ((r << 1) ^ ((r >> 7) * 0x11d)) ^ (((b >> i) & 1) * a);
  return r;
};

// Reed-Solomon remainder of the data.
function correction(data, n) {
  let gen = [1];
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) {
    gen = [...gen, 0].map((c, j) => c ^ (j ? mul(gen[j - 1], root) : 0));
  }
  const rem = new Array(n).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift();
    rem.push(0);
    for (let i = 0; i < n; i++) rem[i] ^= mul(gen[i + 1], factor);
  }
  return rem;
}

// Returns a square grid of booleans (true is dark), or null if the text is too long.
export function qrModules(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = DATA.findIndex((n) => bytes.length <= n - 2);
  if (v < 0) return null;

  const bits = [];
  const push = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4); push(bytes.length, 8); bytes.forEach((b) => push(b, 8)); push(0, 4);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < DATA[v]; pad ^= 0xec ^ 0x11) data.push(pad);
  const words = [...data, ...correction(data, ECC[v])];

  const size = 21 + v * 4;
  const grid = Array.from({ length: size }, () => new Array(size).fill(null));
  const set = (x, y, dark) => { grid[y][x] = !!dark; };

  // Timing lines, then the three corner finders, then the small alignment square.
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  }
  if (v > 0) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }

  // Format information for level L with mask 0, written twice.
  const format = 0x77c4;
  const bit = (i) => (format >> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, 1);

  // Data zigzags up and down from the bottom right, with mask 0 applied.
  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - i : i;
      for (const x of [right, right - 1]) {
        if (grid[y][x] !== null) continue;
        const dark = n < words.length * 8 ? (words[n >> 3] >> (7 - (n & 7))) & 1 : 0;
        n++;
        set(x, y, dark ^ ((x + y) % 2 === 0));
      }
    }
  }
  return grid;
}
