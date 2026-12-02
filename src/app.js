import { createServer as createHttpServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ZONES } from './zones.js';
import { createService } from './service.js';
import { createDemoProvider } from './providers/demo.js';
import { createFootballDataProvider } from './providers/footballData.js';
import { createSnapshotProvider } from './providers/snapshot.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon',
};
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

// URL pública para as meta tags (prévia de link). Defina PUBLIC_URL em produção.
function publicUrl(req) {
  const fixed = process.env.PUBLIC_URL?.replace(/\/+$/, '');
  if (fixed && /^https?:\/\/[\w.:\-/]+$/.test(fixed)) return fixed;
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  return /^[\w.\-]+(:\d+)?$/.test(host) && /^https?$/.test(proto) ? `${proto}://${host}` : '';
}

export function buildProvider(config) {
  if (config.provider === 'football-data') return createFootballDataProvider(config);
  if (config.provider === 'snapshot') return createSnapshotProvider();
  return createDemoProvider();
}

export function createApp(config, provider = buildProvider(config)) {
  const service = createService({ provider, config, zones: ZONES });

  function send(res, status, body, headers = {}, req) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const type = headers['Content-Type'] ?? '';
    const gz = req?.headers['accept-encoding']?.includes('gzip') && buf.length > 1024 && /text|json|svg|javascript/.test(type);
    res.writeHead(status, { ...SECURITY, ...headers, ...(gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
    res.end(gz ? gzipSync(buf) : buf);
  }

  async function api(req, res, url) {
    if (url.pathname === '/api/saude') {
      return send(res, 200, JSON.stringify({ ok: true, modo: provider.mode }), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' }, req);
    }
    if (url.pathname !== '/api/rodada') return send(res, 404, JSON.stringify({ erro: 'Não encontrado.' }), { 'Content-Type': TYPES['.json'] }, req);
    try {
      const snap = await service.getSnapshot(url.searchParams.get('rodada'));
      return send(res, 200, JSON.stringify(snap), {
        'Content-Type': TYPES['.json'],
        // CDNs podem reutilizar a resposta por poucos segundos, protegendo a cota do provedor.
        'Cache-Control': 'public, max-age=0, s-maxage=10',
      }, req);
    } catch (err) {
      const mensagem = err?.publicMessage ?? 'Não foi possível carregar os dados agora.';
      if (!err?.publicMessage) console.error('[api]', err);
      return send(res, 503, JSON.stringify({ erro: mensagem }), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', 'Retry-After': '15' }, req);
    }
  }

  async function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR.endsWith(sep) ? PUBLIC_DIR : PUBLIC_DIR + sep)) return send(res, 403, 'Proibido', { 'Content-Type': 'text/plain; charset=utf-8' });
    try {
      const info = await stat(file);
      if (!info.isFile()) throw new Error('not a file');
      let body = await readFile(file);
      const ext = extname(file);
      if (ext === '.html') body = Buffer.from(body.toString('utf8').replaceAll('%%URL%%', publicUrl(req)));
      const cache = ext === '.html' ? 'no-cache' : 'public, max-age=3600';
      return send(res, 200, body, { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': cache }, req);
    } catch {
      return send(res, 404, 'Página não encontrada', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
  }

  return createHttpServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método não permitido', { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      return await serveStatic(req, res, url);
    } catch (err) {
      console.error('[server]', err);
      if (!res.headersSent) send(res, 500, 'Erro interno', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
  });
}
