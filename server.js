const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const NVIDIA_API_KEY = process.env.NVIDIA_API_KEY || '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';
const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function send(res, statusCode, body, headers) {
  res.writeHead(statusCode, Object.assign({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  }, headers || {}));
  res.end(body);
}

function contentTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function safeJoin(root, targetPath) {
  const resolved = path.normalize(path.join(root, targetPath));
  return resolved.startsWith(root) ? resolved : null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function handleAttendanceChat(req, res) {
  if (req.method === 'OPTIONS') {
    send(res, 204, '');
    return;
  }

  if (req.method !== 'POST') {
    send(res, 405, JSON.stringify({ error: 'Method not allowed' }), {
      'Content-Type': 'application/json; charset=utf-8',
    });
    return;
  }

  if (!NVIDIA_API_KEY) {
    send(res, 500, JSON.stringify({ error: 'NVIDIA_API_KEY is not configured' }), {
      'Content-Type': 'application/json; charset=utf-8',
    });
    return;
  }

  let payload;
  try {
    payload = JSON.parse(await readBody(req) || '{}');
  } catch (err) {
    send(res, 400, JSON.stringify({ error: 'Invalid JSON body' }), {
      'Content-Type': 'application/json; charset=utf-8',
    });
    return;
  }

  const upstreamResponse = await fetch(NVIDIA_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + NVIDIA_API_KEY,
    },
    body: JSON.stringify({
      model: payload.model || 'nvidia/llama-3.1-nemotron-nano-8b-v1',
      messages: Array.isArray(payload.messages) ? payload.messages : [],
    }),
  });

  const responseText = await upstreamResponse.text();
  send(res, upstreamResponse.status, responseText, {
    'Content-Type': upstreamResponse.headers.get('content-type') || 'application/json; charset=utf-8',
  });
}

function serveStatic(req, res, pathname) {
  const filePath = pathname === '/'
    ? path.join(ROOT, 'index.html')
    : safeJoin(ROOT, decodeURIComponent(pathname.slice(1)));

  if (!filePath) {
    send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      return;
    }

    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        send(res, 500, 'Failed to read file', { 'Content-Type': 'text/plain; charset=utf-8' });
        return;
      }

      send(res, 200, data, { 'Content-Type': contentTypeFor(filePath) });
    });
  });
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, 'http://localhost:' + PORT);

  if (requestUrl.pathname === '/api/attendance-chat') {
    handleAttendanceChat(req, res).catch((err) => {
      send(res, 500, JSON.stringify({ error: err.message }), {
        'Content-Type': 'application/json; charset=utf-8',
      });
    });
    return;
  }

  if (req.method === 'OPTIONS') {
    send(res, 204, '');
    return;
  }

  serveStatic(req, res, requestUrl.pathname);
});

server.listen(PORT, () => {
  console.log(`UniERP server running at http://localhost:${PORT}`);
});
