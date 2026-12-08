#!/usr/bin/env node
// Uploads an extension ZIP to the Chrome Web Store and, unless --no-publish is given, submits it
// for review. Uses Chrome Web Store API v2 (v1.1 stopped working after 15 October 2026).
//
//   node scripts/publish-chrome-web-store.mjs <zip> [--no-publish]
//
// Environment: CWS_EXTENSION_ID, CWS_PUBLISHER_ID, CWS_CLIENT_ID, CWS_CLIENT_SECRET,
// CWS_REFRESH_TOKEN. CWS_API_BASE and CWS_TOKEN_URL override the Google endpoints (used for the
// local dry run against a mock server). Nothing secret is ever printed.
import { readFile } from 'node:fs/promises';

class Failure extends Error {}
function fail(message) {
  throw new Failure(message);
}

function env(name) {
  const value = process.env[name]?.trim();
  if (!value) fail(`${name} is not set`);
  return value;
}

async function call(label, url, init) {
  const response = await fetch(url, init);
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (!response.ok) fail(`${label} failed (HTTP ${response.status}): ${JSON.stringify(body)}`);
  return body;
}

async function main() {
  const args = process.argv.slice(2);
  const zipPath = args.find(a => !a.startsWith('--'));
  const publish = !args.includes('--no-publish');
  if (!zipPath) fail('Usage: publish-chrome-web-store.mjs <zip> [--no-publish]');

  const extensionId = env('CWS_EXTENSION_ID');
  const publisherId = env('CWS_PUBLISHER_ID');
  const clientId = env('CWS_CLIENT_ID');
  const clientSecret = env('CWS_CLIENT_SECRET');
  const refreshToken = env('CWS_REFRESH_TOKEN');
  const apiBase = (process.env.CWS_API_BASE || 'https://chromewebstore.googleapis.com').replace(/\/$/, '');
  const tokenUrl = process.env.CWS_TOKEN_URL || 'https://oauth2.googleapis.com/token';
  const item = `publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}`;

  // 1. a short-lived access token from the refresh token
  const token = await call('Access token', tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }),
  });
  if (!token.access_token) fail('The token answer had no access_token');
  const auth = { Authorization: `Bearer ${token.access_token}` };

  // 2. upload the ZIP; large uploads finish asynchronously
  const zip = await readFile(zipPath);
  console.log(`Uploading ${zipPath} (${zip.length} bytes) to item ${extensionId}`);
  const upload = await call('Upload', `${apiBase}/upload/v2/${item}:upload`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/zip' },
    body: zip,
  });
  let state = upload.uploadState;
  console.log(`Upload state: ${state}${upload.crxVersion ? `, version ${upload.crxVersion}` : ''}`);
  for (let i = 0; state === 'IN_PROGRESS' && i < 60; i++) {
    await new Promise(resolve => setTimeout(resolve, Number(process.env.CWS_POLL_MS || 5000)));
    const status = await call('Status', `${apiBase}/v2/${item}:fetchStatus`, { headers: auth });
    state = status.lastAsyncUploadState || state;
    console.log(`Upload state: ${state}`);
  }
  if (state !== 'SUCCEEDED') fail(`Upload did not succeed (state ${state}): ${JSON.stringify(upload)}`);

  if (!publish) {
    console.log('Uploaded as a draft; not submitted for review (--no-publish).');
    return;
  }

  // 3. submit for review; the store publishes it when the review passes, with the item's existing visibility
  const published = await call('Publish', `${apiBase}/v2/${item}:publish`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: '{}',
  });
  console.log(`Publish answer: ${JSON.stringify(published)}`);
  const status = await call('Status', `${apiBase}/v2/${item}:fetchStatus`, { headers: auth });
  console.log(`Item status: ${JSON.stringify({ submitted: status.submittedItemRevisionStatus, published: status.publishedItemRevisionStatus })}`);
}

try {
  await main();
} catch (error) {
  console.error(`::error::${error instanceof Failure ? error.message : error.stack}`);
  // exitCode, not process.exit(): exiting hard with open keep-alive sockets crashes Node on Windows
  process.exitCode = 1;
}
