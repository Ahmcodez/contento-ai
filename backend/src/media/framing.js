/**
 * Where a source video goes inside the vertical 9:16 frame of a clip.
 *
 * The old reframe was a center crop: for a normal 16:9 video it kept only the middle ~32% of
 * the picture, so anything off-centre (a second speaker, a slide, a screen share) was cut away.
 * "fit" is the opposite: the whole picture is kept, scaled to the largest size that fits inside
 * the frame and centred, and the leftover space is filled (by a blurred copy of the same video,
 * see MediaProcessor). This file only does the arithmetic, so it can be tested without ffmpeg.
 */

const OUT_WIDTH = 1080;
const OUT_HEIGHT = 1920;

// A source this close to 9:16 is scaled to fill the frame exactly (a distortion under half a
// percent that nobody can see) instead of leaving a hairline strip at the edge.
const SNAP_PX = 4;

// A caption band this tall (below the picture) has room for two lines clear of the bottom
// interface of TikTok/Reels/Shorts; a shorter one doesn't, and captions go over the picture.
const MIN_CAPTION_BAND_PX = 330;
const BOTTOM_SAFE_PX = 300;

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/** "4:3" / "1:1" / "0:1" -> { num, den }. ffprobe reports an unknown shape as "0:1" or N/A. */
function parseSampleAspectRatio(value) {
  const match = /^(\d+):(\d+)$/.exec(String(value || '').trim());
  if (!match) return { num: 1, den: 1 };
  const num = Number(match[1]);
  const den = Number(match[2]);
  return num > 0 && den > 0 ? { num, den } : { num: 1, den: 1 };
}

/** Phone videos are often stored sideways with a rotation flag; 90 and 270 swap width and height. */
function normalizeRotation(degrees) {
  const d = Number(degrees);
  if (!Number.isFinite(d)) return 0;
  return ((Math.round(d) % 360) + 360) % 360;
}

/**
 * The size the picture is actually shown at: the stored size, with the pixel shape applied
 * (an anamorphic 720x480 clip with 4:3 pixels is shown 960 wide) and sideways storage turned
 * the right way up.
 */
function measureDisplay({ width, height, rotation = 0, sampleAspectRatio }) {
  if (!(width > 0) || !(height > 0)) return null;
  const sar = parseSampleAspectRatio(sampleAspectRatio);
  let displayWidth = width * (sar.num / sar.den);
  let displayHeight = height;
  const turned = normalizeRotation(rotation);
  if (turned === 90 || turned === 270) [displayWidth, displayHeight] = [displayHeight, displayWidth];
  return {
    displayWidth: Math.round(displayWidth),
    displayHeight: Math.round(displayHeight),
    aspectRatio: displayWidth / displayHeight,
    rotation: turned,
  };
}

/**
 * Placement of the picture in the output frame.
 *  mode 'fit'  -> whole picture, centred, never cropped.
 *  mode 'fill' -> the old behaviour (centre crop to 9:16), kept as an option.
 * Returns the scaled size, the top-left corner, whether the picture covers the whole frame
 * (no bands to fill), and where captions should sit.
 */
function computeFraming(display, { mode = 'fit', outWidth = OUT_WIDTH, outHeight = OUT_HEIGHT } = {}) {
  if (!display) throw new Error('Cannot frame a video with unknown dimensions');
  const { displayWidth, displayHeight } = display;

  if (mode === 'fill') {
    return {
      mode: 'fill',
      scaledWidth: outWidth,
      scaledHeight: outHeight,
      x: 0,
      y: 0,
      fillsFrame: true,
      cropsPicture: true,
      captionMarginV: BOTTOM_SAFE_PX,
    };
  }

  const scale = Math.min(outWidth / displayWidth, outHeight / displayHeight);
  let scaledWidth = Math.min(outWidth, even(displayWidth * scale));
  let scaledHeight = Math.min(outHeight, even(displayHeight * scale));

  if (outWidth - scaledWidth <= SNAP_PX && outHeight - scaledHeight <= SNAP_PX) {
    scaledWidth = outWidth;
    scaledHeight = outHeight;
  }

  const x = Math.floor((outWidth - scaledWidth) / 2);
  const y = Math.floor((outHeight - scaledHeight) / 2);
  const fillsFrame = scaledWidth === outWidth && scaledHeight === outHeight;
  const bandBelow = outHeight - (y + scaledHeight);

  let captionMarginV = BOTTOM_SAFE_PX;
  if (!fillsFrame && bandBelow >= MIN_CAPTION_BAND_PX) {
    // In the band under the picture, centred in it, but never lower than the safe line.
    const bandCentre = y + scaledHeight + bandBelow / 2;
    captionMarginV = Math.max(BOTTOM_SAFE_PX, Math.round(outHeight - (bandCentre + 60)));
  }

  return { mode: 'fit', scaledWidth, scaledHeight, x, y, fillsFrame, cropsPicture: false, captionMarginV };
}

module.exports = { OUT_WIDTH, OUT_HEIGHT, parseSampleAspectRatio, normalizeRotation, measureDisplay, computeFraming };
