// L’Art de Poser server. Zero dependencies: Node 22.13+ with built-in SQLite.
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, 'public');
// On Vercel the project folder is read-only, so use the temporary folder (wiped between restarts).
const DATA = process.env.DATA_DIR || (process.env.VERCEL ? join(tmpdir(), 'alaala') : join(ROOT, 'data'));
const FILES = join(DATA, 'strips');
const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY = 12 * 1024 * 1024;
const MAX_STRIPS = 5000; // caps disk use
mkdirSync(FILES, { recursive: true });

const db = new DatabaseSync(join(DATA, 'alaala.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS prints (
    id TEXT PRIMARY KEY, caption TEXT NOT NULL, shots INTEGER NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS hearts (strip_id TEXT NOT NULL, fan TEXT NOT NULL, PRIMARY KEY (strip_id, fan));
`);
const columns = db.prepare('PRAGMA table_info(prints)').all().map((c) => c.name);
if (!columns.includes('on_wall')) db.exec('ALTER TABLE prints ADD COLUMN on_wall INTEGER NOT NULL DEFAULT 0');
if (!columns.includes('owner_key')) db.exec('ALTER TABLE prints ADD COLUMN owner_key TEXT');
const q = (sql) => db.prepare(sql);

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
// ---- rate limiting (in memory) ----
const hits = new Map();
function limit(req, bucket, max, windowMs = 10 * 60 * 1000) {
  const key = `${bucket}:${req.socket.remoteAddress}`;
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new Fail(429, 'Too many tries. Wait a few minutes and try again.');
  list.push(now);
  hits.set(key, list);
}

// ---- request helpers ----
async function readJson(req) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new Fail(415, 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Fail(413, 'That strip is too large to save.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object') throw new Error();
    return body;
  } catch { throw new Fail(400, 'That request could not be read.'); }
}
function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

// ---- strips ----
// No accounts: a strip is reached by its random id. The browser that made it
// holds a secret key, which is what allows pinning it to the wall or taking it off.
const sha = (v) => createHash('sha256').update(String(v ?? '')).digest('hex');
const imageFile = (id) => join(FILES, `${id}.png`);
const fanId = (v) => (/^[\w-]{8,64}$/.test(v ?? '') ? v : '');
const view = (s, fan) => ({
  id: s.id, caption: s.caption, shots: s.shots, created: s.created, onWall: !!s.on_wall, image: `/strips/${s.id}.png`,
  hearts: q('SELECT COUNT(*) AS n FROM hearts WHERE strip_id = ?').get(s.id).n,
  hearted: !!q('SELECT 1 FROM hearts WHERE strip_id = ? AND fan = ?').get(s.id, fan),
});
// A strip whose image was deleted from data/strips counts as gone.
function findStrip(id) {
  const s = q('SELECT * FROM prints WHERE id = ?').get(id);
  if (!s || !existsSync(imageFile(id))) throw new Fail(404, 'That strip no longer exists.');
  return s;
}

async function api(req, res, url) {
  const { pathname } = url;
  const method = req.method;
  if (method !== 'GET') {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) throw new Fail(403, 'Cross-site request blocked.');
  }

  if (pathname === '/api/strips' && method === 'POST') {
    limit(req, 'save', 60);
    const body = await readJson(req);
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.image || '');
    const png = m && Buffer.from(m[1], 'base64');
    if (!png || png.length < 24 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Fail(400, 'The strip image must be a PNG.');
    }
    if (q('SELECT COUNT(*) AS n FROM prints').get().n >= MAX_STRIPS) {
      throw new Fail(507, 'The booth cannot take more share links right now. Download your strip instead.');
    }
    const shots = [2, 3, 4, 6].includes(body.shots) ? body.shots : 4;
    const id = randomBytes(9).toString('base64url');
    const key = randomBytes(24).toString('base64url');
    writeFileSync(imageFile(id), png);
    q('INSERT INTO prints (id, caption, shots, created, owner_key) VALUES (?, ?, ?, ?, ?)')
      .run(id, clean(body.caption, 40), shots, Date.now(), sha(key));
    return send(res, 201, { strip: view(findStrip(id), ''), key });
  }

  if (pathname === '/api/wall' && method === 'GET') {
    const fan = fanId(url.searchParams.get('fan'));
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
    const rows = q('SELECT * FROM prints WHERE on_wall = 1 AND created < ? ORDER BY created DESC LIMIT 24').all(before);
    return send(res, 200, {
      strips: rows.filter((s) => existsSync(imageFile(s.id))).map((s) => view(s, fan)),
      next: rows.length === 24 ? rows.at(-1).created : null,
    });
  }

  const match = /^\/api\/strips\/([\w-]{12})(\/heart)?$/.exec(pathname);
  if (match) {
    const [, id, heart] = match;
    if (!heart && method === 'GET') return send(res, 200, { strip: view(findStrip(id), '') });
    if (!heart && method === 'PATCH') {
      const body = await readJson(req);
      const s = findStrip(id);
      if (s.owner_key !== sha(body.key)) throw new Fail(403, 'Only the browser that made this strip can change it.');
      q('UPDATE prints SET on_wall = ? WHERE id = ?').run(body.onWall === true ? 1 : 0, id);
      return send(res, 200, { strip: view(findStrip(id), '') });
    }
    if (heart && method === 'POST') {
      limit(req, 'heart', 120);
      const fan = fanId((await readJson(req)).fan);
      if (!fan) throw new Fail(400, 'That request could not be read.');
      findStrip(id);
      const gone = q('DELETE FROM hearts WHERE strip_id = ? AND fan = ?').run(id, fan).changes;
      if (!gone) q('INSERT INTO hearts VALUES (?, ?)').run(id, fan);
      return send(res, 200, { strip: view(findStrip(id), fan) });
    }
  }
  throw new Fail(404, 'Not found.');
}

// ---- static files and strip images ----
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
function serveFile(res, file, cache) {
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': cache });
  res.end(readFileSync(file));
}

export const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; " +
    "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new Fail(405, 'Method not allowed.');

    const img = /^\/strips\/([\w-]{12})\.png$/.exec(url.pathname);
    if (img) {
      findStrip(img[1]);
      return serveFile(res, join(FILES, `${img[1]}.png`), 'private, no-cache');
    }
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '') || 'index.html';
    const file = join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC + sep) || !existsSync(file) || !statSync(file).isFile()) throw new Fail(404, 'Not found.');
    return serveFile(res, file, file.endsWith('.webp') ? 'public, max-age=86400' : 'no-cache');
  } catch (err) {
    const status = err.status || (err instanceof URIError ? 400 : 500);
    if (status === 500) console.error(err);
    if (!res.headersSent) send(res, status, { error: status === 500 ? 'Something went wrong on our side. Try again.' : err.message });
  }
});

// Vercel runs the exported server itself; everywhere else, start listening.
if (!process.env.VERCEL) {
  server.listen(PORT, () => console.log(`L’Art de Poser is open at http://localhost:${server.address().port}`));
}

export default server;