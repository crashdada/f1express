const express = require('express');
const fs = require('fs');
const path = require('path');
const { PHOTOS_ROOT } = require('../config.cjs');

const router = express.Router();

const DEFAULT_REMOTE_PHOTOS_BASE_URL =
  'https://raw.githubusercontent.com/crashdada/f1express/main/storage/photos';
const ALLOWED_EXTENSIONS = new Set(['.svg', '.webp', '.png', '.jpg', '.jpeg', '.json']);
const DEFAULT_FETCH_TIMEOUT_MS = 6000;

const CONTENT_TYPE_BY_EXT = {
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json',
};

function getRemotePhotosBaseUrl() {
  if (process.env.F1EXPRESS_REMOTE_PHOTOS_BASE_URL) {
    return process.env.F1EXPRESS_REMOTE_PHOTOS_BASE_URL.replace(/\/+$/, '');
  }
  if (process.env.F1EXPRESS_RUNTIME_DATA_BASE_URL) {
    return `${process.env.F1EXPRESS_RUNTIME_DATA_BASE_URL.replace(/\/+$/, '')}/photos`;
  }
  return DEFAULT_REMOTE_PHOTOS_BASE_URL;
}

function getGitHubToken() {
  return (process.env.F1EXPRESS_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '').trim();
}

function resolveSafePhotoPath(reqPath) {
  const cleaned = decodeURIComponent(String(reqPath || '')).replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\')) {
    return null;
  }
  const ext = path.extname(cleaned).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return null;
  }
  const resolvedRoot = path.resolve(PHOTOS_ROOT);
  const resolvedTarget = path.resolve(resolvedRoot, cleaned);
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return { relPath: cleaned, targetPath: resolvedTarget, ext };
}

router.use(async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const resolved = resolveSafePhotoPath(req.path);
  if (!resolved) {
    return next();
  }

  // Only proxy when local file is missing (express.static runs before this fallback).
  if (fs.existsSync(resolved.targetPath)) {
    return next();
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_FETCH_TIMEOUT_MS);
  try {
    const headers = { 'User-Agent': 'f1express-photo-cache' };
    const token = getGitHubToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const remoteUrl = `${getRemotePhotosBaseUrl()}/${resolved.relPath}`;
    const response = await fetch(remoteUrl, {
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      return next();
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) {
      return next();
    }

    // Cache to local storage/photos atomically so subsequent requests hit express.static.
    fs.mkdirSync(path.dirname(resolved.targetPath), { recursive: true });
    const tmp = `${resolved.targetPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, resolved.targetPath);

    res.type(CONTENT_TYPE_BY_EXT[resolved.ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buffer);
  } catch (error) {
    console.warn(`[Photos Cache] Failed to fetch ${resolved.relPath}:`, error.message);
    return next();
  } finally {
    clearTimeout(timer);
  }
});

module.exports = router;
