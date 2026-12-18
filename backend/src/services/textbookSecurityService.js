const crypto = require('crypto');
const dns = require('dns').promises;
const fs = require('fs');
const net = require('net');
const path = require('path');

const STORAGE_DIR = process.env.TEXTBOOK_STORAGE_DIR
  ? path.resolve(process.env.TEXTBOOK_STORAGE_DIR)
  : path.resolve(__dirname, '../../storage/textbooks');

function ensureStorageDir() {
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
  }
}

function verifyPdfSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) {
    return { valid: false, reason: 'File is empty or too small to be a valid PDF.' };
  }
  const header = buffer.slice(0, 8).toString('ascii');
  if (!header.startsWith('%PDF-')) {
    return { valid: false, reason: 'Invalid PDF signature: missing %PDF- header.' };
  }
  return { valid: true };
}

function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 127) return true; // loopback
    if (parts[0] === 10) return true; // 10.0.0.0/8
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true; // 172.16.0.0/12
    if (parts[0] === 192 && parts[1] === 168) return true; // 192.168.0.0/16
    if (parts[0] === 169 && parts[1] === 254) return true; // link-local / cloud metadata
    if (parts[0] === 0) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Invalid PDF URL format.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS PDF URLs are allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked unsafe internal hostname.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked private or loopback IP address.');
  } else {
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved || resolved.length === 0) {
      throw new Error('Could not resolve PDF URL hostname.');
    }
    for (const entry of resolved) {
      if (isPrivateIp(entry.address)) {
        throw new Error('Blocked URL resolving to a private/internal IP address.');
      }
    }
  }
  return parsed.toString();
}

async function validateAndFetchPdfUrl(rawUrl, maxSizeBytes = 200 * 1024 * 1024) {
  let currentUrl = await assertSafePublicUrl(rawUrl);

  for (let hop = 0; hop <= 3; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'MindForgeAI-TextbookIngestion/1.0' },
      });

      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const nextUrl = new URL(res.headers.get('location'), currentUrl).toString();
        currentUrl = await assertSafePublicUrl(nextUrl);
        continue;
      }

      if (!res.ok) {
        throw new Error(`PDF URL returned HTTP ${res.status}.`);
      }

      const contentLength = Number(res.headers.get('content-length') || 0);
      if (contentLength > maxSizeBytes) {
        throw new Error('Remote PDF exceeds maximum allowed size (200 MB).');
      }

      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length > maxSizeBytes) {
        throw new Error('Remote PDF exceeds maximum allowed size (200 MB).');
      }

      const sig = verifyPdfSignature(buffer);
      if (!sig.valid) {
        throw new Error(sig.reason);
      }

      return { buffer, finalUrl: currentUrl };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while fetching PDF URL.');
}

function savePrivatePdf(buffer, fileHash) {
  ensureStorageDir();
  const safeName = `${fileHash.replace(/[^a-f0-9]/gi, '').slice(0, 40)}.pdf`;
  const fullPath = path.join(STORAGE_DIR, safeName);
  fs.writeFileSync(fullPath, buffer);
  return safeName;
}

function readPrivatePdf(storageKey) {
  if (!storageKey) return null;
  const safeName = path.basename(storageKey);
  const fullPath = path.join(STORAGE_DIR, safeName);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}

function deletePrivatePdf(storageKey) {
  if (!storageKey) return;
  const safeName = path.basename(storageKey);
  const fullPath = path.join(STORAGE_DIR, safeName);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

module.exports = {
  STORAGE_DIR,
  verifyPdfSignature,
  computeSha256,
  assertSafePublicUrl,
  validateAndFetchPdfUrl,
  savePrivatePdf,
  readPrivatePdf,
  deletePrivatePdf,
};
