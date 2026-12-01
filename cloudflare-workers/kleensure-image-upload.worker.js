const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp'
]);

function getAllowedOrigins(env) {
  return new Set(
    String(env.ALLOWED_ORIGINS || '')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean)
  );
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin)
    }
  });
}

function validImageSignature(type, bytes) {
  if (type === 'image/jpeg') {
    return bytes.length >= 3 &&
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (type === 'image/png') {
    return bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 &&
      bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a &&
      bytes[6] === 0x1a && bytes[7] === 0x0a;
  }

  if (type === 'image/webp') {
    return bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  }

  return false;
}

function errorWithoutCors(message, status) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = getAllowedOrigins(env);

    // Only explicitly configured origins receive CORS permission.
    if (!origin || !allowedOrigins.has(origin)) {
      return errorWithoutCors('This website origin is not allowed.', 403);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin)
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, origin);
    }

    const url = new URL(request.url);
    if (url.pathname !== '/api/inventory-image-upload') {
      return jsonResponse({ error: 'Endpoint not found.' }, 404, origin);
    }

    try {
      const required = [
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'FIREBASE_WEB_API_KEY',
        'FIREBASE_PROJECT_ID'
      ];

      for (const key of required) {
        if (!env[key]) {
          console.error(`Missing Worker configuration: ${key}`);
          return jsonResponse(
            { error: 'The image upload service is not fully configured.' },
            500,
            origin
          );
        }
      }

      const contentLength = Number(request.headers.get('Content-Length') || 0);
      if (contentLength > MAX_FILE_SIZE + 128 * 1024) {
        return jsonResponse({ error: 'Image must be 5 MB or smaller.' }, 413, origin);
      }

      // Verify the Firebase ID token against Firebase Authentication.
      const authorization = request.headers.get('Authorization') || '';
      const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
      if (!tokenMatch) {
        return jsonResponse({ error: 'Authentication required.' }, 401, origin);
      }

      const idToken = tokenMatch[1].trim();
      const authResponse = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken })
        }
      );

      if (!authResponse.ok) {
        return jsonResponse({ error: 'Your login session is invalid. Please sign in again.' }, 401, origin);
      }

      const authData = await authResponse.json();
      const firebaseUser = authData.users?.[0];
      const uid = firebaseUser?.localId;

      if (!uid || firebaseUser.disabled === true) {
        return jsonResponse({ error: 'This account is unavailable.' }, 403, origin);
      }

      // Read the signed-in user's Firestore profile using their Firebase ID token.
      const profileUrl =
        `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}` +
        `/databases/(default)/documents/users/${encodeURIComponent(uid)}`;

      const profileResponse = await fetch(profileUrl, {
        headers: { Authorization: `Bearer ${idToken}` }
      });

      if (!profileResponse.ok) {
        console.warn('Unable to read uploader profile:', profileResponse.status);
        return jsonResponse({ error: 'Unable to verify your KLEENSURE user profile.' }, 403, origin);
      }

      const profile = await profileResponse.json();
      const role = profile.fields?.role?.stringValue;
      const status = profile.fields?.status?.stringValue;

      if (!['admin', 'office'].includes(role)) {
        return jsonResponse({ error: 'Only Admin and Office accounts can upload inventory images.' }, 403, origin);
      }

      if (status === 'disabled') {
        return jsonResponse({ error: 'Your KLEENSURE account is disabled.' }, 403, origin);
      }

      // Parse and validate the incoming multipart upload.
      let form;
      try {
        form = await request.formData();
      } catch {
        return jsonResponse({ error: 'Invalid image upload form.' }, 400, origin);
      }

      const file = form.get('file');
      if (!file || typeof file.arrayBuffer !== 'function') {
        return jsonResponse({ error: 'No valid image file was supplied.' }, 400, origin);
      }

      if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
        return jsonResponse({ error: 'Image must be greater than 0 bytes and 5 MB or smaller.' }, 413, origin);
      }

      const contentType = String(file.type || '').toLowerCase();
      if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
        return jsonResponse({ error: 'Only JPG, PNG and WebP images are accepted.' }, 415, origin);
      }

      const signatureBytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (!validImageSignature(contentType, signatureBytes)) {
        return jsonResponse({ error: 'The image content does not match its declared file type.' }, 415, origin);
      }

      // Upload from the Worker. The Cloudinary API Secret never reaches the browser.
      const cloudinaryForm = new FormData();
      cloudinaryForm.append('file', file, file.name || 'inventory-image');
      cloudinaryForm.append('folder', `inventory/${uid}`);

      const basicCredentials = btoa(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`);
      const cloudinaryResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/image/upload`,
        {
          method: 'POST',
          headers: { Authorization: `Basic ${basicCredentials}` },
          body: cloudinaryForm
        }
      );

      const cloudinaryData = await cloudinaryResponse.json().catch(() => ({}));
      if (!cloudinaryResponse.ok || !cloudinaryData.secure_url) {
        console.error(
          'Cloudinary upload failed:',
          cloudinaryData.error?.message || cloudinaryResponse.status
        );
        return jsonResponse(
          { error: cloudinaryData.error?.message || 'Cloudinary could not save the image.' },
          502,
          origin
        );
      }

      return jsonResponse({
        success: true,
        secure_url: cloudinaryData.secure_url,
        public_id: cloudinaryData.public_id,
        format: cloudinaryData.format,
        bytes: cloudinaryData.bytes,
        width: cloudinaryData.width,
        height: cloudinaryData.height
      }, 200, origin);
    } catch (error) {
      console.error('KLEENSURE image upload error:', error?.message || error);
      return jsonResponse({ error: 'An unexpected image upload error occurred.' }, 500, origin);
    }
  }
};
