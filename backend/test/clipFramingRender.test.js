const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const mediaProcessor = require('../src/media/MediaProcessor');

/**
 * Real ffmpeg, real pixels. Every source has a coloured bar along each outer edge:
 * red = left, lime = right, blue = top, yellow = bottom. After rendering, the four bars must be
 * visible at the edges of where the picture was placed. If anything were cropped away, a bar
 * would be missing. (The old centre crop is included to show these checks really do notice.)
 */
const W = 1080;
const H = 1920;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framing-'));
const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });

function makeSource(name, w, h, { vfExtra = '', rotate } = {}) {
  const t = Math.round(Math.max(w, h) / 40);
  const bars = [
    `drawbox=x=0:y=0:w=${t}:h=ih:color=red:t=fill`,
    `drawbox=x=iw-${t}:y=0:w=${t}:h=ih:color=lime:t=fill`,
    `drawbox=x=0:y=0:w=iw:h=${t}:color=blue:t=fill`,
    `drawbox=x=0:y=ih-${t}:w=iw:h=${t}:color=yellow:t=fill`,
  ].join(',');
  const file = path.join(dir, `${name}.mp4`);
  ff([
    '-f', 'lavfi', '-i', `color=c=0x303030:s=${w}x${h}:r=25:d=2`,
    '-f', 'lavfi', '-i', 'sine=frequency=440:d=2',
    '-vf', `${bars}${vfExtra}`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file,
  ]);
  if (!rotate) return file;
  const rotated = path.join(dir, `${name}-rot.mp4`);
  ff(['-display_rotation', String(rotate), '-i', file, '-c', 'copy', rotated]);
  return rotated;
}

/** One frame as raw RGB. */
function frame(file, t = 0.8) {
  return execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64 * 1024 * 1024 });
}
const px = (buf, x, y) => {
  const i = (y * W + x) * 3;
  return [buf[i], buf[i + 1], buf[i + 2]];
};
function colour([r, g, b]) {
  const hi = (v) => v > 170;
  const lo = (v) => v < 100;
  if (hi(r) && lo(g) && lo(b)) return 'red';
  if (lo(r) && hi(g) && lo(b)) return 'lime';
  if (lo(r) && lo(g) && hi(b)) return 'blue';
  if (hi(r) && hi(g) && lo(b)) return 'yellow';
  return 'other';
}
/** The colour found just inside each edge of a rectangle, at the middle of that edge. */
function edges(buf, { x, y, w, h }) {
  const inset = 4;
  return {
    left: colour(px(buf, x + inset, y + Math.floor(h / 2))),
    right: colour(px(buf, x + w - 1 - inset, y + Math.floor(h / 2))),
    top: colour(px(buf, x + Math.floor(w / 2), y + inset)),
    bottom: colour(px(buf, x + Math.floor(w / 2), y + h - 1 - inset)),
  };
}
const ALL_FOUR = { left: 'red', right: 'lime', top: 'blue', bottom: 'yellow' };
const brightness = ([r, g, b]) => (r + g + b) / 3;

async function render(src, name, opts = {}) {
  const out = path.join(dir, `${name}.mp4`);
  const result = await mediaProcessor.renderVerticalClip(src, out, { startMs: 0, endMs: 1800, ...opts });
  return { out, ...result };
}

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
jest.setTimeout(120000);

describe('nothing is cropped: all four edges of the source survive, centred', () => {
  // name, stored size, expected picture rectangle in the 1080x1920 frame (worked out by hand)
  it.each([
    ['landscape 16:9 (1920x1080)', 1920, 1080, { x: 0, y: 656, w: 1080, h: 608 }],
    ['small landscape 16:9 (640x360), scaled up', 640, 360, { x: 0, y: 656, w: 1080, h: 608 }],
    ['square (1080x1080)', 1080, 1080, { x: 0, y: 420, w: 1080, h: 1080 }],
    ['4:3 (640x480)', 640, 480, { x: 0, y: 555, w: 1080, h: 810 }],
    ['ultrawide 21:9 (2560x1080)', 2560, 1080, { x: 0, y: 732, w: 1080, h: 456 }],
    ['already vertical (1080x1920)', 1080, 1920, { x: 0, y: 0, w: 1080, h: 1920 }],
    ['small vertical (540x960), scaled up', 540, 960, { x: 0, y: 0, w: 1080, h: 1920 }],
  ])('%s', async (label, w, h, rect) => {
    const name = `s-${w}x${h}`;
    const { out, framing } = await render(makeSource(name, w, h), `o-${name}`);

    const probed = await mediaProcessor.probe(out);
    expect([probed.width, probed.height]).toEqual([W, H]);
    expect(probed.hasAudio).toBe(true);
    expect(framing.cropsPicture).toBe(false);

    expect(edges(frame(out), rect)).toEqual(ALL_FOUR);
  });

  it('a phone video stored sideways with a rotation flag is turned upright and fills the frame, nothing cut', async () => {
    const src = makeSource('phone', 1920, 1080, { rotate: 90 });
    const probed = await mediaProcessor.probe(src);
    expect([probed.width, probed.height, probed.rotation]).toEqual([1920, 1080, 90]);
    expect([probed.displayWidth, probed.displayHeight]).toEqual([1080, 1920]); // measured as displayed

    const { out, framing } = await render(src, 'o-phone');
    expect(framing).toMatchObject({ fillsFrame: true, cropsPicture: false });
    // The bars were drawn on the stored frame, so which side each lands on depends on the turn;
    // what matters is that all four are still there, one on each side.
    const found = Object.values(edges(frame(out), { x: 0, y: 0, w: W, h: H })).sort();
    expect(found).toEqual(['blue', 'lime', 'red', 'yellow']);
  });

  it('non-square pixels are shown at their real shape (720x480 stored, 32:27 pixels = 16:9), not squashed', async () => {
    const src = makeSource('anamorphic', 720, 480, { vfExtra: ',setsar=32/27' });
    const probed = await mediaProcessor.probe(src);
    expect(probed.sampleAspectRatio).toBe('32:27');
    expect([probed.displayWidth, probed.displayHeight]).toEqual([853, 480]);

    const { out, framing } = await render(src, 'o-anamorphic');
    expect([framing.scaledWidth, framing.scaledHeight, framing.y]).toEqual([1080, 608, 656]);
    expect(edges(frame(out), { x: 0, y: 656, w: 1080, h: 608 })).toEqual(ALL_FOUR);
  });
});

describe('what fills the space around the picture', () => {
  it('a blurred copy of the video by default', async () => {
    const { out } = await render(makeSource('bg', 1920, 1080), 'o-bg');
    const buf = frame(out);
    const band = px(buf, 540, 300); // inside the top band
    expect(brightness(band)).toBeGreaterThan(40); // filled with the picture's colours, not black
  });

  it('plain black on request', async () => {
    const { out } = await render(makeSource('black', 1920, 1080), 'o-black', { background: 'black' });
    const buf = frame(out);
    expect(brightness(px(buf, 540, 300))).toBeLessThan(20);
    expect(brightness(px(buf, 540, 1700))).toBeLessThan(20);
    expect(edges(buf, { x: 0, y: 656, w: 1080, h: 608 })).toEqual(ALL_FOUR); // picture still whole
  });

  it('no background is drawn for a picture that already fills the frame', () => {
    const { filter } = mediaProcessor.buildClipFilter({ mode: 'fit', fillsFrame: true, scaledWidth: 1080, scaledHeight: 1920, x: 0, y: 0, captionMarginV: 300 });
    expect(filter).not.toContain('gblur');
  });
});

describe("the old centre crop ('fill') is still available, and it does lose the sides", () => {
  it('cuts the left and right bars off a landscape video', async () => {
    const { out, framing } = await render(makeSource('fill', 1920, 1080), 'o-fill', { framing: 'fill' });
    expect(framing.cropsPicture).toBe(true);
    const found = edges(frame(out), { x: 0, y: 0, w: W, h: H });
    expect(found.left).not.toBe('red'); // the sides were cut away
    expect(found.right).not.toBe('lime');
  });
});

describe('captions', () => {
  const cues = [{ startMs: 100, endMs: 1700, lines: ['These captions sit', 'under the picture'] }];
  const whiteCount = (buf, y0, y1) => {
    let n = 0;
    for (let y = y0; y < y1; y += 1) for (let x = 0; x < W; x += 1) if (px(buf, x, y).every((v) => v > 235)) n += 1;
    return n;
  };

  it('appear in the band under a fitted picture, not over it', async () => {
    const { out } = await render(makeSource('cap', 1920, 1080), 'o-cap', { cues });
    const buf = frame(out, 0.9);
    expect(whiteCount(buf, 1350, 1700)).toBeGreaterThan(2000); // text is in the lower band
    expect(whiteCount(buf, 656, 1264)).toBe(0); // nothing white drawn over the picture
  });

  it.each([["odd dir: it's"], ['back\\slash,comma;semi[bracket]'], ['plain']])('still work when the output folder is called %s', async (folder) => {
    const odd = path.join(dir, folder);
    fs.mkdirSync(odd, { recursive: true });
    const out = path.join(odd, 'clip.mp4');
    await mediaProcessor.renderVerticalClip(makeSource('cap2', 1920, 1080), out, { startMs: 0, endMs: 1800, cues });
    expect(whiteCount(frame(out, 0.9), 1350, 1700)).toBeGreaterThan(2000);
    expect(fs.readdirSync(odd)).toEqual(['clip.mp4']); // the temporary caption file was cleaned up
  });

  it('are left out cleanly when there are no cues', async () => {
    const { out } = await render(makeSource('nocap', 1920, 1080), 'o-nocap', { cues: [] });
    expect(whiteCount(frame(out, 0.9), 1350, 1700)).toBe(0);
  });
});

describe('output suitable for every player', () => {
  it('is yuv420p H.264 at 1080x1920 with the requested duration', async () => {
    const { out } = await render(makeSource('fmt', 1920, 1080), 'o-fmt');
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,pix_fmt,width,height:format=duration', '-of', 'json', out]).toString());
    const video = info.streams.find((s) => s.codec_name === 'h264');
    expect(video).toMatchObject({ pix_fmt: 'yuv420p', width: W, height: H });
    expect(Number(info.format.duration)).toBeCloseTo(1.8, 0);
  });

  it('a source without an audio track still renders (no audio mapped)', async () => {
    const silent = path.join(dir, 'silent.mp4');
    ff(['-f', 'lavfi', '-i', 'color=c=gray:s=1280x720:r=25:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', silent]);
    const { out } = await render(silent, 'o-silent');
    expect((await mediaProcessor.probe(out)).hasAudio).toBe(false);
  });
});
