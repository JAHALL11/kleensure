const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
  const permitted = allowed.includes(origin) ? origin : (allowed.length === 0 ? 'null' : allowed[0]);
  return {
    'Access-Control-Allow-Origin': permitted,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    'Vary': 'Origin'
  };
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJsonSegment(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

async function verifiedUser(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) throw new Error('Missing bearer token');
  const projectId = env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error('Worker secret FIREBASE_PROJECT_ID is not configured');

  const token = authorization.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed Firebase ID token');

  const header = decodeJsonSegment(parts[0]);
  const payload = decodeJsonSegment(parts[1]);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported token signature');

  const jwksResponse = await fetch(FIREBASE_JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!jwksResponse.ok) throw new Error('Unable to retrieve Firebase signing keys');
  const jwks = await jwksResponse.json();
  const jwk = (jwks.keys || []).find((key) => key.kid === header.kid && key.use === 'sig');
  if (!jwk) throw new Error('Firebase signing key not found');

  const cryptoKey = await crypto.subtle.importKey(
    'jwk', jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const signedContent = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = decodeBase64Url(parts[2]);
  const validSignature = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, signature, signedContent);
  if (!validSignature) throw new Error('Invalid Firebase ID token signature');

  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error('Invalid token issuer');
  if (payload.aud !== projectId) throw new Error('Invalid token audience');
  if (typeof payload.exp !== 'number' || payload.exp <= now) throw new Error('Firebase ID token has expired');
  if (typeof payload.iat !== 'number' || payload.iat > now + 60) throw new Error('Invalid token issue time');
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) throw new Error('Invalid token subject');
  return payload;
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    headers['Content-Type'] = 'application/json';
    if (request.method === 'OPTIONS') return new Response(null, { headers });

    const url = new URL(request.url);
    if (url.pathname === '/api/health' && request.method === 'GET') {
      return Response.json({ ok: true, service: 'KLEENSURE API', time: new Date().toISOString() }, { headers });
    }
    if (url.pathname === '/api/whoami' && request.method === 'GET') {
      try {
        const user = await verifiedUser(request, env);
        return Response.json({ ok: true, uid: user.sub, email: user.email || null, verified: true }, { headers });
      } catch (error) {
        return Response.json({ ok: false, error: error.message || 'Unauthorized' }, { status: 401, headers });
      }
    }
    return Response.json({ ok: false, error: 'Not found' }, { status: 404, headers });
  }
};
