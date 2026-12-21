import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, open, readFile, realpath, rename, unlink } from 'node:fs/promises';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseState } from './public/core.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const publicRoot = await realpath(resolve(root, 'public'));
const mode = process.env.TRACKER_MODE ?? 'browser';
const port = Number(process.env.TRACKER_PORT ?? 8787);
const statePath = resolve(process.env.TRACKER_STATE_FILE ?? resolve(root, '.tracker-data/state.json'));
const empty = Buffer.from('null');
const max = 4 * 1024 * 1024;
const mime = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
});
if (!['browser', 'server'].includes(mode) || !Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('Use TRACKER_MODE=browser or server, and a valid TRACKER_PORT.');
const inside = (parent, path) => {
  const d = relative(parent, path);
  return Boolean(d && !isAbsolute(d) && d !== '..' && !d.startsWith('..' + sep));
};
if (inside(publicRoot, statePath) || statePath === publicRoot)
  throw new Error('TRACKER_STATE_FILE must be outside the public directory.');
let origin, proxyKey;
if (mode === 'server') {
  try {
    origin = new URL(process.env.TRACKER_ORIGIN ?? '');
    if (origin.protocol !== 'https:' || origin.origin !== process.env.TRACKER_ORIGIN) throw new Error();
  } catch {
    throw new Error('TRACKER_ORIGIN must be an HTTPS origin without a trailing slash.');
  }
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(process.env.TRACKER_PROXY_KEY ?? ''))
    throw new Error('Set a random base64url TRACKER_PROXY_KEY, at least 32 characters.');
  proxyKey = Buffer.from(process.env.TRACKER_PROXY_KEY);
}
const headers = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
};
function send(req, res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  res.writeHead(status, { ...headers, 'Content-Type': type, 'Content-Length': buf.length, ...extra });
  res.end(req.method === 'HEAD' ? undefined : buf);
}
const fail = (req, res, status, error) => send(req, res, status, {error});
const etag = bytes => '"' + createHash('sha256').update(bytes).digest('hex') + '"';
function trusted(value) {
  if (typeof value !== 'string') return false;
  const bytes = Buffer.from(value);
  return bytes.length === proxyKey.length && timingSafeEqual(bytes, proxyKey);
}
async function readState() {
  try { return await readFile(statePath); }
  catch (err) { if (err.code === 'ENOENT') return empty; throw err; }
}
async function writeState(bytes) {
  await mkdir(dirname(statePath), { recursive: true, mode: 0o700 });
  const tmp = statePath + '.' + randomUUID() + '.tmp';
  try {
    const fd = await open(tmp, 'wx', 0o600);
    try { await fd.writeFile(bytes); await fd.sync(); } finally { await fd.close(); }
    await rename(tmp, statePath);
  } finally { await unlink(tmp).catch(() => {}); }
}
const requestError = (status, label) => Object.assign(new Error(label), {status});
async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? ''))
    throw requestError(415, 'json_required');
  if (Number(req.headers['content-length'] ?? 0) > max) {
    req.resume(); throw requestError(413, 'state_too_large');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > max) { req.resume(); throw requestError(413, 'state_too_large'); }
    chunks.push(chunk);
  }
  let state;
  try { state = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw requestError(400, 'invalid_json'); }
  try { state = parseState(state); }
  catch { throw requestError(400, 'invalid_tracker_state'); }
  return Buffer.from(JSON.stringify(state));
}
let writes = Promise.resolve();
async function api(req, res) {
  if (mode !== 'server') return fail(req, res, 404, 'browser_mode');
  if (req.method === 'GET' || req.method === 'HEAD') {
    const bytes = await readState();
    return send(req, res, 200, bytes, undefined, { ETag:etag(bytes) });
  }
  if (req.method !== 'PUT') return send(req, res, 405, {error:'method_not_allowed'}, undefined, {Allow:'GET, HEAD, PUT'});
  if (req.headers.origin !== origin.origin || req.headers['x-tracker-request'] !== '1')
    return fail(req, res, 403, 'same_origin_required');
  const bytes = await readBody(req);
  const op = writes.then(async () => {
    const expected = req.headers['if-match'];
    if (expected && expected !== etag(await readState()))
      return fail(req, res, 412, 'changed_on_another_device');
    await writeState(bytes);
    return send(req, res, 200, bytes, undefined, { ETag:etag(bytes) });
  });
  writes = op.catch(() => {});
  return op;
}
async function handle(req, res) {
  if (mode === 'server' && (!trusted(req.headers['x-tracker-proxy-key']) || req.headers.host !== origin.host))
    return fail(req, res, 403, 'trusted_proxy_required');
  if (mode === 'browser' && !['127.0.0.1:' + port, 'localhost:' + port, '127.0.0.1', 'localhost'].includes(req.headers.host?.toLowerCase()))
    return fail(req, res, 403, 'localhost_required');
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/state') return api(req, res);
  if (url.pathname === '/mode.json' && ['GET','HEAD'].includes(req.method))
    return send(req, res, 200, {mode: mode === 'server' ? 'server' : 'local'});
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return send(req, res, 405, {error:'method_not_allowed'}, undefined, {Allow:'GET, HEAD'});
  let route;
  try { route = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname); }
  catch { return fail(req, res, 400, 'invalid_path'); }
  if (!/^\/(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(route))
    return fail(req, res, 404, 'not_found');
  const type = mime[extname(route)];
  if (!type) return fail(req, res, 404, 'not_found');
  try {
    const path = await realpath(resolve(publicRoot, '.' + route));
    if (!inside(publicRoot, path)) return fail(req, res, 404, 'not_found');
    return send(req, res, 200, await readFile(path), type);
  } catch (err) {
    if (['ENOENT','ENOTDIR','EISDIR'].includes(err.code)) return fail(req, res, 404, 'not_found');
    throw err;
  }
}
createServer({requestTimeout:30_000, headersTimeout:10_000}, (req,res) => {
  handle(req,res).catch(err => {
    if (!res.headersSent) fail(req,res,err.status ?? 500,err.status ? err.message : 'server_error');
    else res.end();
    if (!err.status) console.error('Tracker request failed:',err.code ?? err.name);
  });
}).listen(port, '127.0.0.1', () => console.log('Tracker (' + mode + ') at http://127.0.0.1:' + port));

