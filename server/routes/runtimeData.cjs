const express = require('express');
const fs = require('fs');
const path = require('path');
const { STORAGE_ROOT } = require('../config.cjs');

const router = express.Router();

const RUNTIME_DATA_PATTERN = /^(season\.json|(schedule|results|drivers|teams|substitutes)_20\d{2}\.json)$/;
const DEFAULT_REMOTE_DATA_BASE_URL = 'https://raw.githubusercontent.com/crashdada/f1express/main/storage';
const DEFAULT_REFRESH_TTL_MS = 5 * 60 * 1000;
const DEFAULT_DB_REFRESH_TTL_MS = 10 * 60 * 1000;
const DEFAULT_FETCH_TIMEOUT_MS = 4000;
const DEFAULT_DB_FETCH_TIMEOUT_MS = 15000;

const lastRefreshAttemptAt = new Map();
const inFlightRefreshes = new Map();
let lastKnownRemoteDbEtag = null;

function isRuntimeDataFile(filename) {
  return RUNTIME_DATA_PATTERN.test(String(filename || ''));
}

function getRemoteDataBaseUrl() {
  return (process.env.F1EXPRESS_RUNTIME_DATA_BASE_URL || DEFAULT_REMOTE_DATA_BASE_URL).replace(/\/+$/, '');
}

function getRefreshTtlMs() {
  const parsed = Number(process.env.F1EXPRESS_RUNTIME_DATA_TTL_MS);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_REFRESH_TTL_MS;
}

function getDbRefreshTtlMs() {
  const parsed = Number(process.env.F1EXPRESS_DB_REFRESH_TTL_MS);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_DB_REFRESH_TTL_MS;
}

function getFetchTimeoutMs() {
  const parsed = Number(process.env.F1EXPRESS_RUNTIME_DATA_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_FETCH_TIMEOUT_MS;
}

function getGitHubToken() {
  return (process.env.F1EXPRESS_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '').trim();
}

function buildRemoteHeaders(accept = 'application/json') {
  const headers = {
    Accept: accept,
    'User-Agent': 'f1express-runtime-data-sync',
  };
  const token = getGitHubToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

function getLocalFilePath(filename) {
  return path.join(STORAGE_ROOT, filename);
}

function writeRuntimeDataFile(filename, jsonText) {
  const target = getLocalFilePath(filename);
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;

  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  fs.writeFileSync(tmp, `${jsonText.trim()}\n`, 'utf8');
  fs.renameSync(tmp, target);
}

function writeBinaryFileAtomic(targetPath, buffer) {
  const tmp = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(tmp, buffer);
  fs.renameSync(tmp, targetPath);
}

function readLocalRuntimeData(filename) {
  const target = getLocalFilePath(filename);
  if (!fs.existsSync(target)) {
    return null;
  }

  try {
    return fs.readFileSync(target, 'utf8');
  } catch (error) {
    console.warn(`[Runtime Data] Failed to read local ${filename}:`, error.message);
    return null;
  }
}

async function fetchRemoteRuntimeData(filename) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), getFetchTimeoutMs());

  try {
    const response = await fetch(`${getRemoteDataBaseUrl()}/${filename}`, {
      cache: 'no-store',
      headers: buildRemoteHeaders('application/json'),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Remote runtime data request failed: ${response.status}`);
    }

    const text = await response.text();
    const parsed = JSON.parse(text);

    return JSON.stringify(parsed, null, 2);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function refreshDatabaseIfChanged() {
  const target = getLocalFilePath('f1.db');
  const url = `${getRemoteDataBaseUrl()}/f1.db`;
  const localSize = fs.existsSync(target) ? fs.statSync(target).size : -1;

  // Step 1: lightweight HEAD probe to skip downloading unchanged 3MB+ SQLite DB
  const headController = new AbortController();
  const headTimer = setTimeout(() => headController.abort(), getFetchTimeoutMs());
  let remoteEtag = null;
  let remoteSize = -1;
  try {
    const headRes = await fetch(url, {
      method: 'HEAD',
      cache: 'no-store',
      headers: buildRemoteHeaders('*/*'),
      signal: headController.signal,
    });
    if (!headRes.ok) {
      return;
    }
    remoteEtag = headRes.headers?.get?.('etag') || null;
    const lenHeader = headRes.headers?.get?.('content-length');
    remoteSize = lenHeader ? Number(lenHeader) : -1;
  } finally {
    clearTimeout(headTimer);
  }

  const unchangedByEtag = Boolean(remoteEtag && lastKnownRemoteDbEtag && remoteEtag === lastKnownRemoteDbEtag);
  const unchangedBySize = localSize > 0 && remoteSize > 0 && localSize === remoteSize && !remoteEtag;
  if (unchangedByEtag || unchangedBySize) {
    return;
  }

  // Step 2: download updated SQLite binary and validate SQLite header before atomic swap
  const dlController = new AbortController();
  const dlTimer = setTimeout(() => dlController.abort(), DEFAULT_DB_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: buildRemoteHeaders('application/octet-stream'),
      signal: dlController.signal,
    });
    if (!res.ok) {
      return;
    }
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length < 16 || buffer.subarray(0, 15).toString('ascii') !== 'SQLite format 3') {
      console.warn('[Runtime Data] Ignored invalid remote f1.db payload');
      return;
    }
    writeBinaryFileAtomic(target, buffer);
    if (remoteEtag) {
      lastKnownRemoteDbEtag = remoteEtag;
    }
    console.log(`[Runtime Data] Hot-updated storage/f1.db (${buffer.length} bytes)`);
  } finally {
    clearTimeout(dlTimer);
  }
}

function triggerBackgroundRefresh(filename) {
  const now = Date.now();
  const lastAttempt = lastRefreshAttemptAt.get(filename) || 0;
  const ttl = filename === 'f1.db' ? getDbRefreshTtlMs() : getRefreshTtlMs();
  if (inFlightRefreshes.has(filename) || now - lastAttempt < ttl) {
    return;
  }

  lastRefreshAttemptAt.set(filename, now);
  const task = (filename === 'f1.db'
    ? refreshDatabaseIfChanged()
    : fetchRemoteRuntimeData(filename).then((jsonText) => {
        writeRuntimeDataFile(filename, jsonText);
      }))
    .catch((error) => {
      console.warn(`[Runtime Data] Background refresh failed for ${filename}:`, error.message);
    })
    .finally(() => {
      inFlightRefreshes.delete(filename);
    });

  inFlightRefreshes.set(filename, task);
}

function resetRuntimeDataState() {
  lastRefreshAttemptAt.clear();
  inFlightRefreshes.clear();
  lastKnownRemoteDbEtag = null;
}

router.get('/f1.db', (req, res, next) => {
  // Always serve local storage/f1.db immediately; trigger background HEAD/download check.
  triggerBackgroundRefresh('f1.db');
  return next();
});

router.get('/:filename', async (req, res, next) => {
  const { filename } = req.params;

  if (!isRuntimeDataFile(filename)) {
    return next();
  }

  const localText = readLocalRuntimeData(filename);
  if (localText !== null) {
    // Stale-while-revalidate: serve local storage immediately without blocking page load.
    triggerBackgroundRefresh(filename);
    res.setHeader('Cache-Control', 'no-cache');
    return res.type('application/json').send(localText);
  }

  try {
    lastRefreshAttemptAt.set(filename, Date.now());
    const jsonText = await fetchRemoteRuntimeData(filename);
    writeRuntimeDataFile(filename, jsonText);
    res.setHeader('Cache-Control', 'no-cache');
    return res.type('application/json').send(jsonText);
  } catch (error) {
    console.warn(`[Runtime Data] Failed to refresh ${filename}:`, error.message);
    return next();
  }
});

router.resetRuntimeDataState = resetRuntimeDataState;

module.exports = router;
