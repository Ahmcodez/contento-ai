const fs = require('fs');
const path = require('path');
const config = require('../../config');
const logger = require('../../logger');
const metrics = require('../../metrics');
const { getStorageDriver } = require('../../storage');
const { ProviderError } = require('../../providers/URLProvider');
const ytdlpRunner = require('../../providers/YtDlpRunner');
const store = require('../../tools/downloader/jobStore');
const { sanitizeFilename } = require('../../tools/downloader/filename');
const { messageFor, GENERIC } = require('../../tools/downloader/messages');

/** How often a running download checks whether the visitor cancelled it. */
const CANCEL_POLL_MS = 1000;

const MIME = { '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };

/**
 * Runs one public download: fetch with yt-dlp into a private temp folder, check the real size,
 * move the file into storage, and mark the job ready (or failed). It never throws for an
 * expected failure: the outcome is written to the job for the visitor to read, and a single
 * attempt means BullMQ would not retry it anyway. The temp folder is always removed.
 */
async function processToolDownload(job) {
  const { id } = job.data;
  const record = await store.get(id);
  if (!record || record.state !== 'queued') return; // gone or already handled

  await store.update(id, { state: 'downloading', startedAt: Date.now() });
  const settings = config.tools.downloader;
  const workDir = path.join(config.storage.tmpPath, 'tool-downloads', id);
  const startedAt = Date.now();

  // The visitor can press Cancel while this runs. The cancel is a flag in Redis; check it
  // every second and stop yt-dlp when it appears.
  const abortController = new AbortController();
  const cancelWatcher = setInterval(() => {
    store.isCancelled(id).then((cancelled) => cancelled && abortController.abort()).catch(() => {});
  }, CANCEL_POLL_MS);

  try {
    const { filePath, ext } = await ytdlpRunner.downloadForTool(record.url, workDir, {
      mode: record.mode,
      maxHeight: record.maxHeight,
      maxBytes: settings.maxFilesizeBytes,
      signal: abortController.signal,
    });

    // Cancelled just as the file finished: don't publish it.
    if (await store.isCancelled(id)) {
      metrics.increment('tool_download_cancelled', { provider: record.provider });
      return;
    }

    const sizeBytes = fs.statSync(filePath).size;
    if (sizeBytes > settings.maxFilesizeBytes) {
      const mb = Math.floor(settings.maxFilesizeBytes / (1024 * 1024));
      await store.update(id, { state: 'failed', error: `This file is larger than the ${mb} MB limit. Try a lower quality or audio only.` });
      return;
    }

    const storageKey = `tool-downloads/${id}/file${ext}`;
    await getStorageDriver().saveFromPath(storageKey, filePath);

    // Cancelled while the file was being stored: let the sweeper remove it right away.
    const wasCancelled = await store.isCancelled(id);
    const expiresAt = wasCancelled ? Date.now() : Date.now() + settings.fileTtlSeconds * 1000;
    await store.update(id, {
      state: 'ready',
      storageKey,
      mime: MIME[ext] || 'application/octet-stream',
      filename: sanitizeFilename(record.title, ext),
      sizeBytes,
      expiresAt,
      error: null,
    });
    await store.scheduleExpiry(id, expiresAt);
    metrics.increment('tool_download_ready', { provider: record.provider, mode: record.mode });
    logger.info({ provider: record.provider, mode: record.mode, sizeBytes, durationMs: Date.now() - startedAt }, 'public download ready');
  } catch (err) {
    if (abortController.signal.aborted || err?.name === 'AbortError') {
      // The visitor cancelled. The job already reads as cancelled; nothing to report.
      metrics.increment('tool_download_cancelled', { provider: record.provider });
      logger.info({ provider: record.provider }, 'public download cancelled');
      return;
    }
    const message = err instanceof ProviderError ? messageFor(err.reason) : GENERIC;
    await store.update(id, { state: 'failed', error: message });
    metrics.increment('tool_download_failed', { provider: record.provider, reason: err.reason || 'unknown' });
    logger.warn({ provider: record.provider, reason: err.reason, err: err.message }, 'public download failed');
  } finally {
    clearInterval(cancelWatcher);
    fs.rmSync(workDir, { recursive: true, force: true });
    await store.removeActive(record.visitor, id).catch(() => {});
  }
}

module.exports = processToolDownload;
