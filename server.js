/**
 * Unified Node.js Reverse Proxy
 * Supports HTTP (with modifications) and WebSocket proxying
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const httpProxy = require('http-proxy');

const PORT = process.env.PORT || 3000;
const ORIGIN = 'https://dubaiwwwwwwvvwwwwwwvvwwwwwwvvwwwwwww.onrender.com';

// ─── WebSocket Proxy Setup ──────────────────────────────────────────────
const wsProxy = httpProxy.createProxyServer({
  target: ORIGIN,
  secure: false,
  changeOrigin: true,
  ws: true,
});

wsProxy.on('error', (err, req, socket) => {
  console.error('WebSocket proxy error:', err);
  if (socket && !socket.destroyed) {
    socket.end('HTTP/1.1 500 Internal Server Error\r\n\r\n');
  }
});

// ─── HTTP Proxy Engine Logic ────────────────────────────────────────────

const STRIP_HEADERS = new Set([
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
  'x-content-type-options',
  'strict-transport-security',
  'transfer-encoding',
  'content-encoding',
  'content-length',
]);

function removeContactButton(html) {
  html = html.replace(/<button[^>]*id=["']contactMeBtn["'][^>]*>[\s\S]*?<\/button>/gi, '');
  const safetyCSS = `<style>#contactMeBtn, .contact-btn { display: none !important; visibility: hidden !important; height: 0 !important; overflow: hidden !important; padding: 0 !important; margin: 0 !important; border: none !important; }</style>`;
  html = html.replace('</head>', safetyCSS + '</head>');
  return html;
}

function removeContactJsHandler(js) {
  js = js.replace(/if\s*\(\s*contactMeBtn\s*\)\s*\{[\s\S]*?showAlert\([^)]*\);\s*\}\);?\s*\}/g, '/* contactMeBtn handler removed by proxy */');
  return js;
}

function rewriteHtmlUrls(html) {
  html = html.replace(/((?:href|src|action)\s*=\s*["'])\/(?!\/)([\w\-\.\/\?\=\&\#\%\+]*)(["'])/gi, (match, prefix, pathStr, suffix) => {
    return `${prefix}/api/proxy?path=/${pathStr}${suffix}`;
  });
  html = html.replace(/(src\s*=\s*["'])(?!https?:\/\/|\/\/|\/|data:|blob:|#)([\w\-\.]+(?:\?[^"']*)?)(["'])/gi, (match, prefix, pathStr, suffix) => {
    return `${prefix}/api/proxy?path=/${pathStr}${suffix}`;
  });
  return html;
}

function rewriteJsUrls(js) {
  js = js.replace(/const\s+apiUrl\s*=\s*\(path\)\s*=>\s*`\$\{API_BASE\}\$\{path\}`/, "const apiUrl = (path) => `/api/proxy?path=${path}`");
  js = js.replace(/(fetch\s*\(\s*['"`])\/api\/([\w\-\.\/\?\=\&]*['"`])/gi, (match, prefix, rest) => `${prefix}/api/proxy?path=/api/${rest}`);
  js = js.replace(/(fetch\s*\(\s*(?:apiUrl\s*\(\s*)?)(`\/api\/)/gi, (match, prefix, template) => `${prefix}\`/api/proxy?path=/api/`);
  js = js.replace(/(window\.open\s*\(\s*['"`])(mode\d\.html|makevideo\.html|portal\.html)(\??[^'"`]*['"`])/gi, (match, prefix, page, suffix) => `${prefix}/api/proxy?path=/${page}${suffix}`);
  return js;
}

function rewriteSetCookieHeaders(setCookieHeaders) {
  if (!setCookieHeaders || setCookieHeaders.length === 0) return [];
  return setCookieHeaders.map((cookie) => {
    let rewritten = cookie.replace(/;\s*Domain=[^;]*/gi, '');
    rewritten = rewritten.replace(/;\s*Path=[^;]*/gi, '');
    rewritten += '; Path=/';
    rewritten = rewritten.replace(/;\s*SameSite=[^;]*/gi, '');
    rewritten += '; SameSite=Lax';
    return rewritten;
  });
}

// Rewrites from vercel.json
const rewrites = [
  { source: '/portal', destination: '/api/proxy?path=/portal.html' },
  { source: '/portal.html', destination: '/api/proxy?path=/portal.html' },
  { source: '/mode1.html', destination: '/api/proxy?path=/mode1.html' },
  { source: '/mode2.html', destination: '/api/proxy?path=/mode2.html' },
  { source: '/makevideo.html', destination: '/api/proxy?path=/makevideo.html' },
];

/**
 * Parse request body as JSON or string
 */
function parseBody(req) {
  return new Promise((resolve) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      resolve(undefined);
      return;
    }
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve(data || undefined);
      }
    });
  });
}

async function handleApiProxy(req, res, parsedUrl) {
  try {
    let targetPath = parsedUrl.query?.path || req.url?.split('path=')[1] || '/portal.html';
    if (targetPath.includes('?') && !targetPath.startsWith('/')) targetPath = '/' + targetPath;
    if (!targetPath.startsWith('/')) targetPath = '/' + targetPath;

    const targetUrl = ORIGIN + targetPath;
    const forwardHeaders = {
      'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0',
      'Accept': req.headers['accept'] || '*/*',
      'Accept-Language': req.headers['accept-language'] || 'en-US,en;q=0.9',
      'Referer': ORIGIN + '/portal.html',
      'Origin': ORIGIN,
    };
    if (req.headers.cookie) forwardHeaders['Cookie'] = req.headers.cookie;
    if (req.headers['content-type']) forwardHeaders['Content-Type'] = req.headers['content-type'];

    const fetchOptions = {
      method: req.method || 'GET',
      headers: forwardHeaders,
      redirect: 'follow',
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const body = await parseBody(req);
      if (typeof body === 'object') fetchOptions.body = JSON.stringify(body);
      else if (body) fetchOptions.body = body;
    }

    const response = await fetch(targetUrl, fetchOptions);
    const contentType = response.headers.get('content-type') || '';
    let body;
    const isText = contentType.includes('text/') ||
                   contentType.includes('application/json') ||
                   contentType.includes('application/javascript') ||
                   contentType.includes('application/xml');

    if (isText) body = await response.text();
    else body = Buffer.from(await response.arrayBuffer());

    const rawSetCookie = response.headers.raw?.()?.['set-cookie'] || response.headers.getSetCookie?.() || [];
    const rewrittenCookies = rewriteSetCookieHeaders(Array.isArray(rawSetCookie) ? rawSetCookie : [rawSetCookie].filter(Boolean));

    const responseHeaders = {};
    for (const [key, value] of response.headers.entries()) {
      if (!STRIP_HEADERS.has(key.toLowerCase()) && key.toLowerCase() !== 'set-cookie') {
        responseHeaders[key] = value;
      }
    }

    responseHeaders['Access-Control-Allow-Origin'] = '*';
    responseHeaders['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
    responseHeaders['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, Cookie';
    responseHeaders['Access-Control-Allow-Credentials'] = 'true';
    if (contentType) responseHeaders['Content-Type'] = contentType;

    if (rewrittenCookies.length > 0) responseHeaders['Set-Cookie'] = rewrittenCookies;

    if (typeof body === 'string') {
      if (contentType.includes('text/html')) {
        body = removeContactButton(body);
        body = rewriteHtmlUrls(body);
        body = body.replace(/(<script[^>]*>)([\s\S]*?)(<\/script>)/gi, (match, openTag, scriptContent, closeTag) => {
          if (/\bsrc\s*=/i.test(openTag)) return match;
          return openTag + rewriteJsUrls(scriptContent) + closeTag;
        });
      } else if (contentType.includes('javascript')) {
        body = removeContactJsHandler(body);
        body = rewriteJsUrls(body);
      }
    }

    res.writeHead(response.status, responseHeaders);
    res.end(body);
  } catch (error) {
    console.error('Proxy error:', error);
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'Proxy Error',
      message: 'Unable to fetch from origin server.',
      details: error.message,
    }));
  }
}

// ─── Main HTTP Server ───────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  let pathname = parsedUrl.pathname;

  console.log(`${req.method} ${req.url}`);

  const rewrite = rewrites.find((r) => r.source === pathname);
  if (rewrite) {
    const destUrl = url.parse(rewrite.destination, true);
    pathname = destUrl.pathname;
    parsedUrl.query = { ...destUrl.query, ...parsedUrl.query };
  }

  if (pathname.startsWith('/api/') && pathname !== '/api/proxy') {
    parsedUrl.query.path = pathname;
    pathname = '/api/proxy';
  }

  if (pathname === '/api/proxy') {
    return handleApiProxy(req, res, parsedUrl);
  }

  let filePath = path.join(__dirname, 'public', pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(path.join(__dirname, 'public'))) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
    const ext = path.extname(filePath).toLowerCase();
    const MIME_TYPES = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
    };
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': mime });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>404 — Not Found</h1>');
  }
});

// ─── WebSocket Upgrade Handling ─────────────────────────────────────────

server.on('upgrade', (req, socket, head) => {
  console.log(`WS UPGRADE ${req.url}`);
  wsProxy.ws(req, socket, head);
});

// ─── Start Server ───────────────────────────────────────────────────────

server.listen(PORT, () => {
  console.log('');
  console.log('  ┌──────────────────────────────────────────┐');
  console.log(`  │  🚀 Unified White-Label Proxy            │`);
  console.log(`  │  Local: http://localhost:${PORT}             │`);
  console.log('  │  Press Ctrl+C to stop                    │');
  console.log('  └──────────────────────────────────────────┘');
  console.log('');
});
