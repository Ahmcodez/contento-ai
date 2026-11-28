const db = require('../db/client');
const { resolveClipCount } = require('../utils/clipCount');
const AppError = require('../utils/AppError');
const JobCancelledError = require('../utils/JobCancelledError');
const projectRepository = require('../repositories/project.repository');
const mediaImportRepository = require('../repositories/mediaImport.repository');
const workspaceService = require('./workspace.service');
const quotaService = require('./quota.service');
const { enqueueUrlImportResolve, enqueueUrlImportDownload } = require('../queue/producers');

/**
 * Shapes a media_imports row for the API — never returns the raw DB row
 * (snake_case columns, internal-only fields) directly to a client.
 */
function serialize(row) {
  return {
    id: row.id,
    state: row.state,
    provider: row.provider,
    sourceUrl: row.source_url,
    progressPercent: row.progress_percent,
    title: row.title,
    thumbnailUrl: row.thumbnail_url,
    durationSeconds: row.duration_seconds === null ? null : Number(row.duration_seconds),
    width: row.width,
    height: row.height,
    mediaAssetId: row.media_asset_id,
    processingJobId: row.processing_job_id,
    requestedClipCount: row.requested_clip_count,
    errorMessage: row.error_message,
    failureStage: row.failure_stage,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Kicks off the "Paste Video URL" flow: creates a media_imports row in
 * DETECTING_PROVIDER and enqueues the resolve job. Deliberately does
 * almost no validation itself beyond confirming project access — the
 * URL's own validity (provider support, DNS/SSRF safety, reachability)
 * is entirely urlImportResolve.processor.js's job, run asynchronously,
 * so this returns immediately rather than making the user's request
 * wait on a network round-trip to their pasted URL.
 */
async function createImport(userId, projectId, sourceUrl, clipCount) {
  const workspaceIds = await workspaceService.getWorkspaceIdsForUser(userId);
  const project = await projectRepository.findByIdForWorkspaces(projectId, workspaceIds);
  if (!project) {
    throw AppError.notFound('Project not found');
  }

  // Validated now so a bad value fails the request, not a queued job later. Left null
  // when not given: the default is applied (and can still be changed) at confirm time.
  const requestedClipCount = clipCount === undefined || clipCount === null ? null : resolveClipCount(clipCount);
  const mediaImport = await mediaImportRepository.create({ projectId, requestedBy: userId, sourceUrl, requestedClipCount });
  await enqueueUrlImportResolve({ mediaImportId: mediaImport.id });
  return serialize(mediaImport);
}

/**
 * Polled by the frontend preview UI while waiting for
 * DETECTING_PROVIDER/FETCHING_METADATA to resolve, and again after
 * confirming while DOWNLOADING/VALIDATING_MEDIA run.
 */
async function getImport(userId, mediaImportId) {
  const workspaceIds = await workspaceService.getWorkspaceIdsForUser(userId);
  const mediaImport = await mediaImportRepository.findByIdScoped(mediaImportId, workspaceIds);
  if (!mediaImport) {
    throw AppError.notFound('Import not found');
  }
  return serialize(mediaImport);
}

/**
 * "Import & Analyze" — the one place the spec's cost-protection ordering
 * (metadata -> duration check -> quota check -> confirmation -> download)
 * is actually enforced synchronously in a request, rather than inside a
 * queued job: the whole point of a confirmation step is that nothing
 * expensive (the download) has happened yet, so a rejected quota check
 * here costs nothing to undo. urlImportResolve.processor.js already
 * rejected anything over the hard system-wide duration cap before this
 * point was ever reachable; this repeats the *account-specific* monthly
 * quota check because time may have passed (and other jobs may have
 * run) between the preview being shown and the user clicking confirm.
 */
async function confirmImport(userId, mediaImportId, clipCount) {
  const workspaceIds = await workspaceService.getWorkspaceIdsForUser(userId);
  const mediaImport = await mediaImportRepository.findByIdScoped(mediaImportId, workspaceIds);
  if (!mediaImport) {
    throw AppError.notFound('Import not found');
  }
  if (mediaImport.state !== 'WAITING_CONFIRMATION') {
    throw AppError.conflict(
      `This import is in "${mediaImport.state}" state and cannot be confirmed right now`,
      'NOT_READY',
    );
  }

  // The preview has just shown the video's length, so this is the natural moment to
  // choose how many clips; it overrides whatever was set when the URL was pasted.
  if (clipCount !== undefined && clipCount !== null) {
    await db('media_imports').where({ id: mediaImportId }).update({ requested_clip_count: resolveClipCount(clipCount) });
  }

  await quotaService.assertCanStartNewJob(userId);
  if (mediaImport.duration_seconds) {
    await quotaService.assertWithinMonthlyProcessingMinutes(userId, Number(mediaImport.duration_seconds) / 60);
  }

  let updated;
  try {
    updated = await mediaImportRepository.transitionState(mediaImportId, {
      fromState: 'WAITING_CONFIRMATION',
      toState: 'DOWNLOADING',
      progressPercent: 60,
    });
  } catch (err) {
    if (err instanceof JobCancelledError) {
      throw AppError.conflict('This import was cancelled', 'NOT_READY');
    }
    throw err;
  }
  await enqueueUrlImportDownload({ mediaImportId });
  return serialize(updated);
}

/** States in which an import can still be cancelled. Once the file is being validated the
 * processing job already exists, so it is past the point of cancelling an import. */
const CANCELLABLE_IMPORT_STATES = ['DETECTING_PROVIDER', 'FETCHING_METADATA', 'WAITING_CONFIRMATION', 'DOWNLOADING'];

/**
 * Cancels a URL import that hasn't produced a video yet. A running download is stopped by
 * the worker, which notices the state change; nothing was created yet, so there is
 * nothing else to clean up here.
 */
async function cancelImport(userId, mediaImportId) {
  const workspaceIds = await workspaceService.getWorkspaceIdsForUser(userId);
  const mediaImport = await mediaImportRepository.findByIdScoped(mediaImportId, workspaceIds);
  if (!mediaImport) {
    throw AppError.notFound('Import not found');
  }
  const updated = await mediaImportRepository.transitionState(mediaImportId, {
    fromState: mediaImport.state,
    toState: 'CANCELLED',
    onlyFromStates: CANCELLABLE_IMPORT_STATES,
  });
  if (!updated) {
    throw AppError.conflict(
      `This import is already ${mediaImport.state === 'CANCELLED' ? 'cancelled' : 'finished or finishing'} and cannot be cancelled`,
      'NOT_CANCELLABLE',
    );
  }
  return serialize(updated);
}

module.exports = { createImport, getImport, confirmImport, cancelImport, serialize, CANCELLABLE_IMPORT_STATES };
