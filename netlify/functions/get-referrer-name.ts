import type { Handler } from '@netlify/functions';
import { createClient } from '@libsql/client/web';

/**
 * Public endpoint — resolves a referral-link client id to a business name
 * so the apply form can show a reassuring "Referred by {Business Name}"
 * badge when it loads with a `?ref=<clientId>` URL parameter.
 *
 * Unauthenticated: the apply form is public. Returned field is intentionally
 * minimal (business_name only). Shape-check first (32 lowercase hex chars)
 * so garbage input returns 404 without touching the DB.
 *
 * GET /.netlify/functions/get-referrer-name?clientId=<32-hex>
 *   200 { businessName }
 *   400 { error: 'Missing clientId' }
 *   404 { error: 'Not found' }
 */

const turso = createClient({
  url: process.env.TURSO_DATABASE_URL!,
  authToken: process.env.TURSO_AUTH_TOKEN!,
});

export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const raw = (event.queryStringParameters?.clientId || '').trim().toLowerCase();

  if (!raw) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing clientId' }),
    };
  }
  if (!/^[0-9a-f]{32}$/.test(raw)) {
    return {
      statusCode: 404,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Not found' }),
    };
  }

  try {
    const result = await turso.execute({
      sql: `SELECT business_name FROM clients
            WHERE id = ? AND (status IS NULL OR status != 'archived')
            LIMIT 1`,
      args: [raw],
    });

    if (result.rows.length === 0) {
      return {
        statusCode: 404,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Not found' }),
      };
    }

    const businessName = (result.rows[0].business_name as string | null) || '';
    if (!businessName) {
      return {
        statusCode: 404,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Not found' }),
      };
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessName }),
    };
  } catch (error) {
    console.error('Error resolving referrer name:', error);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Lookup failed' }),
    };
  }
};
