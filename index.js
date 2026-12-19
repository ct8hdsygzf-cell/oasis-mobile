import { randomUUID } from 'node:crypto';
import { Client, Query, TablesDB } from 'node-appwrite';

const CODEPEN_ORIGINS = [
  'https://codepen.io',
  'https://www.codepen.io',
  'https://cdpn.io',
  'https://www.cdpn.io',
];
const MAX_BODY_BYTES = 4096;
const MAX_KEY_LENGTH = 512;

function getAllowedOrigins() {
  const configured = process.env.CORS_ALLOWED_ORIGINS;
  const origins = new Set(CODEPEN_ORIGINS);

  if (!configured) {
    return origins;
  }

  for (const value of configured.split(',')) {
    const candidate = value.trim();
    let url;

    try {
      url = new URL(candidate);
    } catch {
      throw new Error('Invalid CORS_ALLOWED_ORIGINS configuration');
    }

    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      throw new Error('Invalid CORS_ALLOWED_ORIGINS configuration');
    }

    origins.add(url.origin);
  }

  return origins;
}

function getConfig() {
  const required = [
    'APPWRITE_ENDPOINT',
    'APPWRITE_PROJECT_ID',
    'APPWRITE_DATABASE_ID',
    'APPWRITE_TABLE_ID',
    'APPWRITE_API_KEY',
  ];
  const missing = required.filter((name) => !process.env[name]?.trim());

  if (missing.length > 0) {
    const configError = new Error('Required Appwrite configuration is missing');
    configError.missing = missing;
    throw configError;
  }

  const endpoint = new URL(process.env.APPWRITE_ENDPOINT);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    !endpoint.pathname.replace(/\/+$/, '').endsWith('/v1')
  ) {
    throw new Error('APPWRITE_ENDPOINT must be an HTTPS Appwrite /v1 endpoint');
  }

  return {
    endpoint: endpoint.toString().replace(/\/+$/, ''),
    projectId: process.env.APPWRITE_PROJECT_ID,
    databaseId: process.env.APPWRITE_DATABASE_ID,
    tableId: process.env.APPWRITE_TABLE_ID,
    apiKey: process.env.APPWRITE_API_KEY,
  };
}

function makeHeaders(origin, allowedOrigins) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Origin',
  });

  if (origin && allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    headers.set('Access-Control-Max-Age', '600');
  }

  return headers;
}

function jsonResponse(req, allowedOrigins, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: makeHeaders(req.headers.get('origin'), allowedOrigins),
  });
}

function logFailure(writeError, requestId, event, cause) {
  const details = { event, requestId };

  if (cause && typeof cause === 'object') {
    if (typeof cause.name === 'string' && /^[A-Za-z]+(?:Error|Exception)$/.test(cause.name)) {
      details.errorName = cause.name;
    }
    if (Number.isInteger(cause.code)) {
      details.errorCode = cause.code;
    } else if (typeof cause.code === 'string' && /^[A-Z0-9_-]{1,64}$/.test(cause.code)) {
      details.errorCode = cause.code;
    }
    if (Number.isInteger(cause.statusCode)) {
      details.statusCode = cause.statusCode;
    }
    if (typeof cause.type === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(cause.type)) {
      details.errorType = cause.type;
    }
    if (Array.isArray(cause.missing)) {
      details.missingConfiguration = cause.missing;
    }
  }

  writeError(JSON.stringify(details));
}

function errorResponse(req, allowedOrigins, writeError, requestId, event, cause) {
  logFailure(writeError, requestId, event, cause);
  return jsonResponse(req, allowedOrigins, 500, {
    valid: false,
    status: 'error',
    message: 'The KEY could not be verified right now.',
    requestId,
  });
}

export default async ({ req, log = console.log, error = console.error }) => {
  const requestId = randomUUID();
  let allowedOrigins;

  try {
    allowedOrigins = getAllowedOrigins();
  } catch (cause) {
    allowedOrigins = new Set();
    return errorResponse(
      req,
      allowedOrigins,
      error,
      requestId,
      'invalid_cors_configuration',
      cause,
    );
  }

  const origin = req.headers.get('origin');
  if (origin && !allowedOrigins.has(origin)) {
    return jsonResponse(req, allowedOrigins, 403, {
      valid: false,
      status: 'forbidden',
      message: 'This origin is not allowed.',
      requestId,
    });
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: makeHeaders(origin, allowedOrigins),
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, allowedOrigins, 405, {
      valid: false,
      status: 'method_not_allowed',
      message: 'Use POST to verify a KEY.',
      requestId,
    });
  }

  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    return jsonResponse(req, allowedOrigins, 415, {
      valid: false,
      status: 'invalid_request',
      message: 'Content-Type must be application/json.',
      requestId,
    });
  }

  const contentLength = Number(req.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse(req, allowedOrigins, 413, {
      valid: false,
      status: 'invalid_request',
      message: 'Request body is too large.',
      requestId,
    });
  }

  let rawBody;
  try {
    rawBody = await req.text();
  } catch (cause) {
    return errorResponse(req, allowedOrigins, error, requestId, 'request_body_read_failed', cause);
  }

  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return jsonResponse(req, allowedOrigins, 413, {
      valid: false,
      status: 'invalid_request',
      message: 'Request body is too large.',
      requestId,
    });
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse(req, allowedOrigins, 400, {
      valid: false,
      status: 'invalid_request',
      message: 'Request body must be valid JSON.',
      requestId,
    });
  }

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    typeof body.key !== 'string' ||
    body.key.trim().length === 0 ||
    body.key.length > MAX_KEY_LENGTH
  ) {
    return jsonResponse(req, allowedOrigins, 400, {
      valid: false,
      status: 'invalid_request',
      message: `Provide a KEY containing 1 to ${MAX_KEY_LENGTH} characters.`,
      requestId,
    });
  }

  let config;
  try {
    config = getConfig();
  } catch (cause) {
    return errorResponse(req, allowedOrigins, error, requestId, 'invalid_appwrite_configuration', cause);
  }

  const client = new Client()
    .setEndpoint(config.endpoint)
    .setProject(config.projectId)
    .setKey(config.apiKey);
  const tablesDB = new TablesDB(client);

  let rows;
  try {
    const result = await tablesDB.listRows({
      databaseId: config.databaseId,
      tableId: config.tableId,
      queries: [Query.equal('key', [body.key]), Query.limit(2)],
      total: false,
    });
    rows = result.rows;
  } catch (cause) {
    return errorResponse(req, allowedOrigins, error, requestId, 'appwrite_key_lookup_failed', cause);
  }

  if (!Array.isArray(rows)) {
    return errorResponse(
      req,
      allowedOrigins,
      error,
      requestId,
      'appwrite_invalid_rows_response',
    );
  }

  if (rows.length === 0) {
    return jsonResponse(req, allowedOrigins, 404, {
      valid: false,
      status: 'invalid',
      message: 'The supplied KEY was not found.',
      requestId,
    });
  }

  if (rows.length > 1) {
    return errorResponse(
      req,
      allowedOrigins,
      error,
      requestId,
      'duplicate_keys_found',
    );
  }

  const row = rows[0];
  if (typeof row.status !== 'string') {
    return errorResponse(
      req,
      allowedOrigins,
      error,
      requestId,
      'invalid_key_status_data',
    );
  }

  if (row.status !== 'active') {
    return jsonResponse(req, allowedOrigins, 403, {
      valid: false,
      status: 'blocked',
      message: 'This KEY is blocked or inactive.',
      requestId,
    });
  }

  if (typeof row.expiresAt !== 'string' || row.expiresAt.length === 0) {
    return errorResponse(
      req,
      allowedOrigins,
      error,
      requestId,
      'invalid_key_expiration_data',
    );
  }

  const expiresAt = Date.parse(row.expiresAt);
  if (!Number.isFinite(expiresAt)) {
    return errorResponse(
      req,
      allowedOrigins,
      error,
      requestId,
      'invalid_key_expiration_data',
    );
  }

  if (Date.now() >= expiresAt) {
    return jsonResponse(req, allowedOrigins, 410, {
      valid: false,
      status: 'expired',
      message: 'This KEY has expired.',
      requestId,
    });
  }

  log(JSON.stringify({ event: 'key_verified', requestId }));
  return jsonResponse(req, allowedOrigins, 200, {
    valid: true,
    status: 'valid',
    message: 'The KEY is valid.',
    expiresAt: row.expiresAt,
    requestId,
  });
};
