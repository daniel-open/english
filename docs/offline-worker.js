// Only answer requests for this site's public lesson files. No authentication,
// notes, user records or third-party requests enter the offline caches.
const base = self.registration.scope;
const prefix = 'english-offline-v1:' + base;
const tables = new Map();
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function saved(kind) {
  const name = prefix + kind;
  if (!await caches.has(name)) return;
  const cache = await caches.open(name);
  const marker = await cache.match(base + kind + '/offline/active');
  if (marker) return {cache, manifest: await marker.json()};
}

// Safari and Chrome can ask for byte ranges, including a two-byte probe.
function media(bytes, type, range) {
  const headers = {'Content-Type': type, 'Accept-Ranges': 'bytes'};
  const n = bytes.length;
  const matches = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  let start = 0, end = n - 1;
  if (matches) {
    start = matches[1] ? Number(matches[1]) : Math.max(0, n - Number(matches[2]));
    if (matches[1] && matches[2]) end = Math.min(end, Number(matches[2]));
    if (start > end) return new Response(null, {status:416, headers:{'Content-Range':'bytes */' + n}});
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + n;
  }
  headers['Content-Length'] = String(end - start + 1);
  return new Response(bytes.subarray(start, end + 1), {headers, status: matches ? 206 : 200});
}

async function recording(request, kind, path) {
  const data = await saved(kind);
  if (!data) return;
  const {cache, manifest} = data;
  const folder = base + kind + '/offline/';
  if (tables.get(kind)?.version !== manifest.index) {
    const file = await cache.match(folder + manifest.index);
    if (!file) return;
    tables.set(kind, {version:manifest.index, offsets:await file.json()});
  }
  const span = tables.get(kind).offsets[path];
  if (!span) return;
  const [block, start, end] = span;
  const file = await cache.match(folder + manifest.blocks[block][0]);
  if (!file) return;
  const encoded = await (await file.blob()).slice(start, end).text();
  const raw = atob(encoded), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
  return media(bytes, path.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg', request.headers.get('range'));
}

async function shell(request, path) {
  const first = path.split('/')[0];
  const choices = ['kk','words'].includes(first) ? [first] : ['words','kk'];
  const version = new URL(request.url).searchParams.get('v');
  let fallback;
  for (const kind of choices) {
    const data = await saved(kind);
    const hash = data?.manifest.shell[path];
    if (!hash) continue;
    const file = await data.cache.match(base + path + '?saved=' + hash);
    if (!file) continue;
    if (version === hash.slice(0,12)) return file;
    fallback ||= file;
  }
  if (!fallback) return fetch(request);
  if (!self.navigator.onLine) return fallback;
  // Allow a new deployment through. Fall back promptly on a blocked network.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(request, {signal:controller.signal});
    return response.ok ? response : fallback;
  } catch {
    return fallback;
  } finally { clearTimeout(timer); }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(base)) return;
  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some(key => key !== 'v')) return;
  let path = url.pathname.slice(new URL(base).pathname.length);
  const clip = /^(kk|words)\/(audio\/[a-f0-9]{2}\/[a-f0-9]{20}\.(?:mp3|wav))$/.exec(path);
  if (clip) {
    event.respondWith(recording(request, clip[1], clip[2]).catch(() => null).then(res => res || fetch(request)));
    return;
  }
  if (!path || path.endsWith('/')) path += 'index.html';
  if (/^(?:(?:kk\/|words\/)?index\.html|study\.js|sync\.css|glass\.(?:css|js)|(?:icon|sounds|words)\.svg|words\/[\w-]+\.(?:css|js))$/.test(path)) {
    event.respondWith(shell(request,path).catch(() => fetch(request)));
  }
});
