const fs = require('fs/promises');
const path = require('path');
const { cuesToAss } = require('./CaptionGenerator');
const { measureDisplay, normalizeRotation, computeFraming, OUT_WIDTH, OUT_HEIGHT } = require('./framing');
const { execFile } = require('child_process');
const config = require('../config');

// Configurable rather than hardcoded: a legitimate large/long video on
// real (as opposed to dev-laptop) production hardware could plausibly
// exceed a fixed 5-minute ceiling for some operations (e.g. extracting
// audio from a full-length upload on a CPU-constrained container), and
// there was previously no way to raise this without a code change.
const FFMPEG_TIMEOUT_MS = config.ffmpeg.timeoutMs;

/**
 * Mirrors TranscriptionProviderError (src/transcription/TranscriptionProvider.js):
 * a missing ffmpeg/ffprobe binary (ENOENT) is a local-environment setup
 * problem, not a transient fault — retrying it 3-4 times with exponential
 * backoff (per RETRY_CONFIG) just delays a failure that install-the-binary
 * is the only real fix for, and buries the actual cause under a generic
 * "failed after multiple attempts" message. Callers that catch this and
 * see retryable:false should fail the job immediately with `message`
 * instead of letting BullMQ retry.
 */
class MediaProcessorError extends Error {
  constructor(message, { retryable = true, reason = 'unknown' } = {}) {
    super(message);
    this.name = 'MediaProcessorError';
    this.retryable = retryable;
    this.reason = reason;
  }
}

function run(binPath, args, { timeout = FFMPEG_TIMEOUT_MS, cwd } = {}) {
  return new Promise((resolve, reject) => {
    // execFile never invokes a shell — args are passed as an array, so
    // there is no string for a crafted value to break out of.
    execFile(binPath, args, { timeout, cwd, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        if (err.code === 'ENOENT') {
          return reject(
            new MediaProcessorError(
              `"${binPath}" is not installed or not on PATH. Install ffmpeg (which provides both ffmpeg and ffprobe) and ensure it's on PATH, or set FFMPEG_PATH/FFPROBE_PATH in .env to an absolute path.`,
              { retryable: false, reason: 'not_configured' },
            ),
          );
        }
        const e = new Error(`${binPath} failed: ${err.message}`);
        e.stderr = stderr;
        e.killed = err.killed;
        return reject(e);
      }
      return resolve({ stdout, stderr });
    });
  });
}

/**
 * Probes a video file and returns { durationSeconds, codec, width, height, hasAudio } plus how
 * the picture is really shown: { rotation, sampleAspectRatio, displayWidth, displayHeight }.
 * width/height are the stored size; display* have the rotation flag and non-square pixels
 * applied (a phone video stored 1920x1080 with a 90 degree flag is displayed 1080x1920).
 * All inputs are absolute file paths already resolved by StorageDriver —
 * never a client-supplied string.
 */
async function probe(absoluteFilePath) {
  const args = [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_name,width,height,codec_type,sample_aspect_ratio:stream_side_data=rotation:stream_tags=rotate',
    '-of', 'json',
    absoluteFilePath,
  ];
  const { stdout } = await run(config.ffmpeg.ffprobePath, args);
  const parsed = JSON.parse(stdout);
  const videoStream = (parsed.streams || []).find((s) => s.codec_type === 'video');
  const hasAudio = (parsed.streams || []).some((s) => s.codec_type === 'audio');

  // Rotation lives in the display-matrix side data (new files) or a "rotate" tag (old ones).
  const sideRotation = (videoStream?.side_data_list || []).find((d) => d.rotation !== undefined)?.rotation;
  const rotation = normalizeRotation(sideRotation !== undefined ? sideRotation : videoStream?.tags?.rotate);
  const display = measureDisplay({
    width: videoStream?.width,
    height: videoStream?.height,
    rotation,
    sampleAspectRatio: videoStream?.sample_aspect_ratio,
  });

  return {
    durationSeconds: parsed.format?.duration ? Number(parsed.format.duration) : null,
    codec: videoStream?.codec_name || null,
    width: videoStream?.width || null,
    height: videoStream?.height || null,
    rotation,
    sampleAspectRatio: videoStream?.sample_aspect_ratio || null,
    displayWidth: display?.displayWidth || null,
    displayHeight: display?.displayHeight || null,
    hasAudio,
  };
}

/**
 * Extracts a mono, 16kHz WAV audio track — the format most STT providers
 * (including local Whisper) expect. startMs/endMs are always validated,
 * numeric, and clamped by the caller before reaching here (see
 * docs/SECURITY.md §4) — this function never receives raw user input.
 */
async function extractAudio(inputPath, outputPath) {
  const args = [
    '-y',
    '-i', inputPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-f', 'wav',
    outputPath,
  ];
  await run(config.ffmpeg.ffmpegPath, args);
  return outputPath;
}

/**
 * The ffmpeg filter graph for one clip. Pure (no ffmpeg run), so the exact graph is testable.
 *
 * 'fit' keeps the whole picture: it is scaled to the largest size that fits the 1080x1920
 * frame and centred. Space left above and below is filled with a blurred copy of the same
 * video (or black), the layout the big clipping tools use for landscape sources. A picture
 * that already fills the frame (a 9:16 source) skips the background entirely.
 * 'fill' is the old centre crop, kept as an option (CLIP_FRAMING=fill).
 *
 * Returns { filter, label } for use with -filter_complex / -map.
 */
function buildClipFilter(framing, { assPath, background = 'blur' } = {}) {
  const W = OUT_WIDTH;
  const H = OUT_HEIGHT;
  const steps = [];

  if (framing.mode === 'fill') {
    steps.push(`[0:v]crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=${W}:${H},setsar=1[v0]`);
  } else if (framing.fillsFrame) {
    steps.push(`[0:v]scale=${W}:${H},setsar=1[v0]`);
  } else if (background === 'black') {
    steps.push(`[0:v]scale=${framing.scaledWidth}:${framing.scaledHeight},setsar=1,pad=${W}:${H}:${framing.x}:${framing.y}:black[v0]`);
  } else {
    // The blur is made at a quarter of the size and scaled back up: same look, a fraction of the cost.
    steps.push(
      '[0:v]split=2[bgsrc][fgsrc]',
      `[bgsrc]scale=${W / 4}:${H / 4}:force_original_aspect_ratio=increase,crop=${W / 4}:${H / 4},gblur=sigma=6,scale=${W}:${H},setsar=1[bg]`,
      `[fgsrc]scale=${framing.scaledWidth}:${framing.scaledHeight},setsar=1[fg]`,
      `[bg][fg]overlay=${framing.x}:${framing.y}[v0]`,
    );
  }

  let last = 'v0';
  if (assPath) {
    // The ASS file carries its own style and position (see CaptionGenerator.cuesToAss). It is
    // referred to by a plain file name and ffmpeg is run in its folder (see renderVerticalClip),
    // so no path ever has to be escaped for the filter syntax (colons, quotes and backslashes
    // in a path, as on Windows, broke that).
    steps.push(`[${last}]subtitles='${assPath}'[v1]`);
    last = 'v1';
  }
  steps.push(`[${last}]format=yuv420p[out]`);
  return { filter: steps.join(';'), label: '[out]' };
}

/**
 * Cuts a clip [startMs, endMs) from the source video and lays it out in a 1080x1920 frame.
 * The source's real displayed size (rotation and pixel shape included) is measured first, so
 * the placement is computed from the actual picture, and by default nothing is cropped
 * (see framing.js). Captions, if given, are burned in during the same encode.
 */
async function renderVerticalClip(inputPath, outputPath, { startMs, endMs, cues, framing: framingMode, background } = {}) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new Error('Invalid clip bounds');
  }
  const startSeconds = (startMs / 1000).toFixed(3);
  const durationSeconds = ((endMs - startMs) / 1000).toFixed(3);

  const source = await probe(inputPath);
  const display = measureDisplay({
    width: source.width,
    height: source.height,
    rotation: source.rotation,
    sampleAspectRatio: source.sampleAspectRatio,
  });
  if (!display) {
    throw new MediaProcessorError('Could not read the size of the source video', { retryable: false, reason: 'unknown_dimensions' });
  }
  const framing = computeFraming(display, { mode: framingMode || config.ffmpeg.framing });

  // Captions are written here, after the framing is known, so they can be placed in the free
  // band under a fitted picture instead of over it.
  const absInput = path.resolve(inputPath);
  const absOutput = path.resolve(outputPath);
  let assFile;
  let assName;
  if (cues && cues.length > 0) {
    assName = `captions-${process.pid}-${Date.now()}.ass`;
    assFile = path.join(path.dirname(absOutput), assName);
    await fs.writeFile(assFile, cuesToAss(cues, { width: OUT_WIDTH, height: OUT_HEIGHT, marginV: framing.captionMarginV }), 'utf-8');
  }
  const { filter, label } = buildClipFilter(framing, { assPath: assName, background: background || config.ffmpeg.fitBackground });

  const args = [
    '-y',
    '-ss', startSeconds,
    '-i', absInput,
    '-t', durationSeconds,
    '-filter_complex', filter,
    '-map', label,
    '-map', '0:a?',
    '-c:v', 'libx264',
    '-preset', config.ffmpeg.preset,
    '-crf', String(config.ffmpeg.crf),
    '-c:a', 'aac',
    absOutput,
  ];
  // Run next to the caption file so it can be named without a path. A relative ffmpeg path is
  // made absolute first, since the working directory is about to change.
  const ffmpegBin = config.ffmpeg.ffmpegPath.includes(path.sep) ? path.resolve(config.ffmpeg.ffmpegPath) : config.ffmpeg.ffmpegPath;
  try {
    await run(ffmpegBin, args, assFile ? { cwd: path.dirname(assFile) } : {});
  } finally {
    if (assFile) await fs.rm(assFile, { force: true }).catch(() => {});
  }
  return { outputPath, framing, display };
}

/**
 * Generates a single-frame JPEG thumbnail at the given offset into the
 * source (defaults to 10% into the clip, a reasonable "not a black
 * frame" heuristic for short clips).
 */
async function generateThumbnail(inputPath, outputPath, { atSeconds = 0 } = {}) {
  const args = [
    '-y',
    '-ss', atSeconds.toFixed(3),
    '-i', inputPath,
    '-frames:v', '1',
    '-q:v', '3',
    outputPath,
  ];
  await run(config.ffmpeg.ffmpegPath, args);
  return outputPath;
}

/**
 * Validates a rendered output file actually exists, is non-empty, is
 * within the configured size ceiling, and is a decodable media file —
 * catches a truncated/corrupt render before it's stored or presented to
 * the user (docs/COST.md, docs/SECURITY.md — never trust an FFmpeg exit
 * code alone as proof of a valid output).
 */
async function validateOutput(outputPath) {
  let stat;
  try {
    stat = await fs.stat(outputPath);
  } catch {
    throw new Error(`Rendered output does not exist: ${outputPath}`);
  }

  if (stat.size === 0) {
    throw new Error(`Rendered output is empty: ${outputPath}`);
  }

  const maxBytes = config.ffmpeg.outputMaxSizeMb * 1024 * 1024;
  if (stat.size > maxBytes) {
    throw new Error(`Rendered output exceeds max size (${stat.size} bytes > ${maxBytes} bytes)`);
  }

  // Re-probe the output itself to confirm it's genuinely decodable, not
  // just a file that happens to exist with the right byte count.
  const probeResult = await probe(outputPath);
  if (!probeResult.durationSeconds) {
    throw new Error(`Rendered output is not a valid/decodable media file: ${outputPath}`);
  }

  return { sizeBytes: stat.size, durationSeconds: probeResult.durationSeconds };
}

/**
 * Transcodes audio to a compressed, mono format for uploading to a hosted
 * transcription API. Exists specifically because MAX_VIDEO_DURATION_SECONDS
 * allows up to an hour of source video, and extractAudio's output (16kHz
 * mono 16-bit PCM WAV) is ~115MB for a full hour — well over Groq's 25MB
 * free-tier limit and close to its 100MB paid-tier limit. Opus at 24kbps
 * (a bitrate well above what's needed for speech intelligibility) gets a
 * full hour down to roughly 11MB, comfortably inside even the free tier.
 */
async function compressAudioForUpload(inputPath, outputPath, { bitrateKbps = 24 } = {}) {
  const args = ['-y', '-i', inputPath, '-vn', '-ac', '1', '-c:a', 'libopus', '-b:a', `${bitrateKbps}k`, outputPath];
  await run(config.ffmpeg.ffmpegPath, args);
  return outputPath;
}

module.exports = {
  probe,
  extractAudio,
  compressAudioForUpload,
  renderVerticalClip,
  buildClipFilter,
  generateThumbnail,
  validateOutput,
  MediaProcessorError,
};
