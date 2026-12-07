const express = require('express');
const fs = require('fs');
const path = require('path');
const { STORAGE_ROOT } = require('../config.cjs');

const router = express.Router();

const RUNTIME_DATA_PATTERN = /^(season\.json|(schedule|results|drivers|teams|substitutes)_20\d{2}\.json)$/;

function isRuntimeDataFile(filename) {
  return RUNTIME_DATA_PATTERN.test(String(filename || ''));
}

const DEFAULT_REMOTE_DATA_BASE_URL = 'https://raw.githubusercontent.com/crashdada/f1express/main/storage';
const DEFAULT_REFRESH_TTL_MS = 5 * 60 * 1000;
const DEFAULT_FETCH_TIMEOUT_MS = 4000;

const lastRefreshAttemptAt = new Map();
const inFlightRefreshes = new Map();

function getRemoteDataBaseUrl() {
  return (process.env.F1EXPRESS_RUNTIME_DATA_BASE_URL || DEFAULT_REMOTE_DATA_BASE_URL).replace(/\/+$/, '');
}

function getRefreshTtlMs() {
  const parsed = Number(process.env.F1EXPRESS_RUNTIME_DATA_TTL_MS);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_REFRESH_TTL_MS;
}

function getFetchTimeoutMs() {
  const parsed = Number(process.env.F1EXPRESS_RUNTIME_DATA_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_FETCH_TIMEOUT_MS;
}

function getGitHubToken() {
  return (process.env.F1EXPRESS_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '').trim();
}

function buildRemoteHeaders() {
  const headers = {
    Accept: 'application/json',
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
      headers: buildRemoteHeaders(),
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

function triggerBackgroundRefresh(filename) {
  const now = Date.now();
  const lastAttempt = lastRefreshAttemptAt.get(filename) || 0;
  if (inFlightRefreshes.has(filename) || now - lastAttempt < getRefreshTtlMs()) {
    return;
  }

  lastRefreshAttemptAt.set(filename, now);
  const task = fetchRemoteRuntimeData(filename)
    .then((jsonText) => {
      writeRuntimeDataFile(filename, jsonText);
    })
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
}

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
