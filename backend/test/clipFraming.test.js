const { parseSampleAspectRatio, normalizeRotation, measureDisplay, computeFraming } = require('../src/media/framing');
const { buildClipFilter } = require('../src/media/MediaProcessor');
const { cuesToAss, msToAssTimestamp } = require('../src/media/CaptionGenerator');

const frame = (source, opts) => computeFraming(measureDisplay(source), opts);

describe('measureDisplay: what size the picture is really shown at', () => {
  it('uses the stored size for an ordinary video', () => {
    expect(measureDisplay({ width: 1920, height: 1080 })).toMatchObject({ displayWidth: 1920, displayHeight: 1080 });
  });

  it.each([90, 270, -90, 450])('swaps width and height when the video is stored sideways (rotation %i)', (rotation) => {
    expect(measureDisplay({ width: 1920, height: 1080, rotation })).toMatchObject({ displayWidth: 1080, displayHeight: 1920 });
  });

  it.each([0, 180, 360])('keeps width and height for rotation %i', (rotation) => {
    expect(measureDisplay({ width: 1920, height: 1080, rotation })).toMatchObject({ displayWidth: 1920, displayHeight: 1080 });
  });

  it('applies non-square pixels: 720x480 with 32:27 pixels is shown about 853 wide', () => {
    expect(measureDisplay({ width: 720, height: 480, sampleAspectRatio: '32:27' }).displayWidth).toBe(853);
  });

  it.each([null, undefined, '', '0:1', 'N/A', '1:0'])('treats an unknown pixel shape (%p) as square', (sar) => {
    expect(measureDisplay({ width: 640, height: 360, sampleAspectRatio: sar })).toMatchObject({ displayWidth: 640, displayHeight: 360 });
  });

  it('returns null when the size is unknown', () => {
    expect(measureDisplay({ width: 0, height: 0 })).toBeNull();
    expect(measureDisplay({})).toBeNull();
  });

  it('parses ratios and rotation defensively', () => {
    expect(parseSampleAspectRatio('4:3')).toEqual({ num: 4, den: 3 });
    expect(normalizeRotation('-90')).toBe(270);
    expect(normalizeRotation(undefined)).toBe(0);
    expect(normalizeRotation('abc')).toBe(0);
  });
});

describe('computeFraming (fit): the whole picture, centred', () => {
  // [name, source, expected scaled size, expected top-left]
  it.each([
    ['16:9 1080p', { width: 1920, height: 1080 }, [1080, 608], [0, 656]],
    ['16:9 4K', { width: 3840, height: 2160 }, [1080, 608], [0, 656]],
    ['16:9 small (scaled up)', { width: 640, height: 360 }, [1080, 608], [0, 656]],
    ['square', { width: 1080, height: 1080 }, [1080, 1080], [0, 420]],
    ['4:3', { width: 640, height: 480 }, [1080, 810], [0, 555]],
    ['21:9 ultrawide', { width: 2560, height: 1080 }, [1080, 456], [0, 732]],
    ['4:5 portrait', { width: 1080, height: 1350 }, [1080, 1350], [0, 285]],
    ['non-square pixels', { width: 720, height: 480, sampleAspectRatio: '32:27' }, [1080, 608], [0, 656]],
    ['sideways phone video', { width: 1920, height: 1080, rotation: 90 }, [1080, 1920], [0, 0]],
  ])('%s', (_name, source, [w, h], [x, y]) => {
    const f = frame(source);
    expect([f.scaledWidth, f.scaledHeight]).toEqual([w, h]);
    expect([f.x, f.y]).toEqual([x, y]);
    expect(f.cropsPicture).toBe(false);
  });

  it('a 9:16 source fills the frame exactly and needs no background', () => {
    const f = frame({ width: 1080, height: 1920 });
    expect(f).toMatchObject({ scaledWidth: 1080, scaledHeight: 1920, x: 0, y: 0, fillsFrame: true });
  });

  it('a source within a few pixels of 9:16 is snapped to fill instead of leaving a hairline strip', () => {
    expect(frame({ width: 1080, height: 1917 }).fillsFrame).toBe(true);
    expect(frame({ width: 1080, height: 1800 }).fillsFrame).toBe(false);
  });

  it('never exceeds the frame, is centred within a pixel, and is the exact scaled size to within one pixel', () => {
    for (let w = 160; w <= 4000; w += 137) {
      for (let h = 120; h <= 3000; h += 211) {
        const f = frame({ width: w, height: h });
        expect(f.scaledWidth).toBeLessThanOrEqual(1080);
        expect(f.scaledHeight).toBeLessThanOrEqual(1920);
        expect(Math.abs(f.x - (1080 - f.scaledWidth - f.x))).toBeLessThanOrEqual(1);
        expect(Math.abs(f.y - (1920 - f.scaledHeight - f.y))).toBeLessThanOrEqual(1);
        if (!f.fillsFrame) {
          // rounding to a whole (even) pixel count is the only allowed difference
          const exact = Math.min(1080 / w, 1920 / h);
          expect(Math.abs(f.scaledWidth - w * exact)).toBeLessThanOrEqual(1.01);
          expect(Math.abs(f.scaledHeight - h * exact)).toBeLessThanOrEqual(1.01);
        }
      }
    }
  });

  it("'fill' is the old centre crop and says it crops", () => {
    expect(frame({ width: 1920, height: 1080 }, { mode: 'fill' })).toMatchObject({ mode: 'fill', cropsPicture: true, fillsFrame: true });
  });

  it('throws for a source with unknown dimensions rather than guessing', () => {
    expect(() => computeFraming(null)).toThrow(/unknown dimensions/);
  });
});

describe('caption placement follows the layout', () => {
  it('goes in the band under a fitted picture, centred in it, never below the safe line', () => {
    const f = frame({ width: 1920, height: 1080 }); // 656px band below
    expect(f.captionMarginV).toBeGreaterThanOrEqual(300);
    expect(1920 - f.captionMarginV).toBeGreaterThan(f.y + f.scaledHeight); // caption bottom is under the picture
  });

  it('goes over the lower part of the picture when the band is too small for it', () => {
    const f = frame({ width: 1080, height: 1350 }); // only 285px below
    expect(f.captionMarginV).toBe(300);
  });

  it('uses the lower safe area for a full-frame picture', () => {
    expect(frame({ width: 1080, height: 1920 }).captionMarginV).toBe(300);
  });
});

describe('buildClipFilter', () => {
  const wide = frame({ width: 1920, height: 1080 });

  it('keeps the whole picture: scales to the fitted size and overlays it at the computed spot over a blurred copy', () => {
    const { filter, label } = buildClipFilter(wide);
    expect(filter).toContain('split=2');
    expect(filter).toContain('gblur');
    expect(filter).toContain('scale=1080:608');
    expect(filter).toContain('overlay=0:656');
    expect(filter).not.toContain('crop=\'min'); // no centre crop of the picture
    expect(filter.endsWith('format=yuv420p[out]')).toBe(true);
    expect(label).toBe('[out]');
  });

  it('can use black bands instead of the blur', () => {
    const { filter } = buildClipFilter(wide, { background: 'black' });
    expect(filter).toContain('pad=1080:1920:0:656:black');
    expect(filter).not.toContain('gblur');
  });

  it('skips the background for a picture that already fills the frame', () => {
    const { filter } = buildClipFilter(frame({ width: 1080, height: 1920 }));
    expect(filter).not.toContain('split');
    expect(filter).not.toContain('gblur');
  });

  it("'fill' still produces the old centre crop", () => {
    expect(buildClipFilter(frame({ width: 1920, height: 1080 }, { mode: 'fill' })).filter).toContain("crop='min(iw,ih*9/16)'");
  });

  it('adds captions from an ASS file, after the layout', () => {
    const { filter } = buildClipFilter(wide, { assPath: 'captions.ass' });
    expect(filter).toContain("subtitles='captions.ass'"); // a bare file name: no path to escape
    expect(filter.indexOf('overlay')).toBeLessThan(filter.indexOf('subtitles'));
  });
});

describe('cuesToAss', () => {
  const cues = [{ startMs: 200, endMs: 2450, lines: ['Hello there', 'second line'] }];

  it('declares the 1080x1920 frame so every size is in real pixels', () => {
    const ass = cuesToAss(cues);
    expect(ass).toContain('PlayResX: 1080');
    expect(ass).toContain('PlayResY: 1920');
  });

  it('writes centisecond timestamps and joins lines with the ASS line break', () => {
    expect(msToAssTimestamp(200)).toBe('0:00:00.20');
    expect(msToAssTimestamp(3723450)).toBe('1:02:03.45');
    expect(cuesToAss(cues)).toContain('Dialogue: 0,0:00:00.20,0:00:02.45,Default,,0,0,0,,Hello there\\Nsecond line');
  });

  it('puts the caption where the layout says (bottom margin in the style)', () => {
    expect(cuesToAss(cues, { marginV: 412 })).toMatch(/,2,70,70,412,1\n/);
  });

  it('strips characters that would be read as ASS commands', () => {
    const ass = cuesToAss([{ startMs: 0, endMs: 1000, lines: ['a {\\an8} b', 'c\\d'] }]);
    const text = ass.split('\n').find((l) => l.startsWith('Dialogue')).split(',,').pop();
    expect(text).not.toMatch(/[{}]/);
    expect(text).toBe('a /an8 b\\Nc/d'); // braces gone, backslashes made harmless
  });
});
