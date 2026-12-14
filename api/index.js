import { handler } from '../netlify/functions/api.js';

/**
 * Vercel Function entry point.
 *
 * vercel.json rewrites every /api/<route> request to this single function as
 * /api?__route=<route>, so one function serves the whole API. This adapter turns
 * Vercel's (req, res) into the event object the shared handler expects.
 */

async function readBody(req) {
  // Vercel pre-parses JSON bodies into req.body
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
    return JSON.stringify(req.body);
  }
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.readableEnded) return '';

  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

export default async function vercelHandler(req, res) {
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const urlObj = new URL(req.url, `${proto}://${host}`);

    // Work out the API route the browser actually asked for
    const route = urlObj.searchParams.get('__route') ?? req.query?.__route;
    let path = urlObj.pathname;
    if (route !== undefined && route !== null) {
      path = `/api/${String(route).replace(/^\/+/, '')}`;
    }
    path = path.replace(/\/+$/, '') || '/api';

    const queryStringParameters = {};
    urlObj.searchParams.forEach((val, key) => {
      if (key !== '__route') queryStringParameters[key] = val;
    });

    const body = await readBody(req);

    const result = await handler({
      httpMethod: req.method,
      path,
      queryStringParameters,
      headers: { ...req.headers, host },
      body: body || null
    }, {});

    res.statusCode = result.statusCode || 200;
    for (const [k, v] of Object.entries(result.headers || {})) {
      res.setHeader(k, v);
    }
    res.end(result.body || '');
  } catch (err) {
    console.error('Vercel API error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Internal server error. Please try again.' }));
  }
}
