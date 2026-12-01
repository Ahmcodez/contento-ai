const config = require('../src/config');
const { buildTimedLines } = require('../src/transcript/timed');
const { scoreClipCandidate, scoreRubric, scorePacing, WEIGHTS, RUBRIC_WEIGHTS } = require('../src/clips/scoring');
const { proposalToCandidate, selectClips } = require('../src/clips/select');
const { clipProposalInstructions, HOOK_TYPES } = require('../src/clips/prompt');
const { clipProposalSchema, contentAnalysisSchema, CONTENT_ANALYSIS_JSON_SCHEMA, CLIP_PROPOSALS_JSON_SCHEMA } = require('../src/ai/schemas');
const { analyzeTranscript } = require('../src/services/contentAnalysis.service');

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const all = (n) => ({ hookStrength: n, emotion: n, curiosity: n, standalone: n, value: n, shareability: n });

describe('the weights', () => {
  it('add up to exactly 1 so a score is a true 0-100 average', () => {
    expect(sum(WEIGHTS)).toBeCloseTo(1, 10);
    expect(sum(RUBRIC_WEIGHTS)).toBeCloseTo(1, 10);
  });

  it('count the hook most', () => {
    expect(RUBRIC_WEIGHTS.hookStrength).toBe(Math.max(...Object.values(RUBRIC_WEIGHTS)));
  });
});

describe('scoreRubric: separate 1-10 ratings -> one 0-100 estimate', () => {
  it('maps 1 to 0, 5 to the middle and 10 to 100, so an ordinary clip is not scored like a great one', () => {
    expect(scoreRubric(all(1))).toBe(0);
    expect(scoreRubric(all(5))).toBeCloseTo(44.44, 1);
    expect(scoreRubric(all(10))).toBe(100);
  });

  it('separates strong from weak far more than a single "85-ish" number does', () => {
    expect(scoreRubric(all(9)) - scoreRubric(all(4))).toBeGreaterThan(50);
  });

  it('ignores ratings the model left out and re-weights the rest', () => {
    expect(scoreRubric({ hookStrength: 9 })).toBeCloseTo((8 / 9) * 100, 1);
    expect(scoreRubric({ hookStrength: 10, emotion: 10 })).toBe(100);
  });

  it('returns null when there are no ratings at all (callers fall back to the old estimate)', () => {
    expect(scoreRubric({})).toBeNull();
    expect(scoreRubric(undefined)).toBeNull();
    expect(scoreRubric({ hookStrength: 'high' })).toBeNull();
  });

  it('keeps out-of-range ratings inside 1-10', () => {
    expect(scoreRubric({ hookStrength: 99 })).toBe(100);
    expect(scoreRubric({ hookStrength: 5, emotion: -4 })).toBeLessThan(scoreRubric({ hookStrength: 5, emotion: 1 }) + 0.01);
  });

  it('caps a clip with a weak hook at 50, however good everything else is', () => {
    const weakHook = { ...all(10), hookStrength: 2 };
    expect(scoreRubric(weakHook)).toBe(50);
    expect(scoreRubric({ ...all(10), hookStrength: 4 })).toBeGreaterThan(50); // 4 is not "weak"
  });
});

describe('scorePacing: how the clip sounds', () => {
  const words = (n) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

  it('gives full marks to a natural pace (about 2-3.8 words a second)', () => {
    expect(scorePacing({ text: words(75), durationMs: 30000 })).toBe(100); // 2.5 wps
  });

  it('marks down a slow, dragging pace', () => {
    expect(scorePacing({ text: words(30), durationMs: 30000 })).toBeLessThan(60); // 1 wps
    expect(scorePacing({ text: words(45), durationMs: 30000 })).toBeLessThan(scorePacing({ text: words(60), durationMs: 30000 }));
  });

  it('only mildly marks down very fast speech', () => {
    const fast = scorePacing({ text: words(150), durationMs: 30000 }); // 5 wps
    expect(fast).toBeLessThan(100);
    expect(fast).toBeGreaterThanOrEqual(60);
  });

  it('penalises dead air in proportion, up to a limit', () => {
    const base = { text: words(75), durationMs: 30000 };
    expect(scorePacing({ ...base, maxGapMs: 1000 })).toBe(100); // a normal breath
    expect(scorePacing({ ...base, maxGapMs: 2000 })).toBe(80);
    expect(scorePacing({ ...base, maxGapMs: 60000 })).toBe(60); // the penalty stops at 40 points
  });

  it('does not blow up on empty input', () => {
    expect(scorePacing({ text: '', durationMs: 30000 })).toBe(50);
    expect(scorePacing({ text: 'hello', durationMs: 0 })).toBe(50);
  });
});

describe('scoreClipCandidate uses the rubric', () => {
  const body = 'This is a full sentence of real speech. '.repeat(10).trim(); // 70 words
  const candidate = (extra = {}) => ({
    startMs: 0,
    endMs: 28000,
    text: body,
    hook: 'Most people get this completely backwards',
    startsOnBoundary: true,
    endsOnBoundary: true,
    ...extra,
  });

  it('takes the AI part from the ratings, not from the old single score', () => {
    const { breakdown } = scoreClipCandidate(candidate({ rubric: all(8), aiScore: 10 }));
    expect(breakdown.aiEstimate).toBeCloseTo((7 / 9) * 100, 1);
  });

  it('still reads the old single score for analyses stored before ratings existed', () => {
    expect(scoreClipCandidate(candidate({ aiScore: 70 })).breakdown.aiEstimate).toBe(70);
    expect(scoreClipCandidate(candidate()).breakdown.aiEstimate).toBe(60);
  });

  it('records the model\u2019s ratings and the pacing in the breakdown, so "why this score" is answerable', () => {
    const { breakdown } = scoreClipCandidate(candidate({ rubric: all(7) }));
    expect(breakdown.aiRubric).toEqual(all(7));
    expect(breakdown.pacing).toBe(100);
  });

  it('ranks a clip the model rated highly well above one it rated poorly, everything else equal', () => {
    const strong = scoreClipCandidate(candidate({ rubric: all(9) })).finalScore;
    const weak = scoreClipCandidate(candidate({ rubric: all(3) })).finalScore;
    expect(strong - weak).toBeGreaterThan(20);
  });

  it('ranks a clip with dead air below the same clip without it', () => {
    const clean = scoreClipCandidate(candidate({ rubric: all(7), maxGapMs: 200 })).finalScore;
    const gappy = scoreClipCandidate(candidate({ rubric: all(7), maxGapMs: 4000 })).finalScore;
    expect(clean).toBeGreaterThan(gappy);
  });
});

// ---- selection ---------------------------------------------------------------------------

const SEG_MS = 6000;
const defaultText = (i) => `Statement ${i} continues with enough extra words to make it a full line of speech.`;
function makeSegments(count, { gapAfter = null, gapMs = 3000 } = {}) {
  return Array.from({ length: count }, (_, i) => {
    const shift = gapAfter !== null && i > gapAfter ? gapMs : 0;
    const startMs = i * SEG_MS + shift;
    const parts = defaultText(i).split(' ');
    const step = 5800 / parts.length;
    return {
      startMs,
      endMs: startMs + 5800,
      text: defaultText(i),
      wordTimestamps: parts.map((word, k) => ({ word, startMs: Math.round(startMs + k * step), endMs: Math.round(startMs + (k + 1) * step) })),
    };
  });
}
const proposal = (o = {}) => ({ startLine: 2, endLine: 6, hook: 'Statement 2 continues with enough', title: 'A clip', ...o });

describe('proposalToCandidate carries the ratings and measures dead air', () => {
  it('keeps the six ratings and the hook type on the candidate and scores from them', () => {
    const lines = buildTimedLines(makeSegments(30));
    const c = proposalToCandidate(proposal({ ...all(9), hookType: 'contrarian', score: 10 }), lines, { durationMs: 180000 });
    expect(c.rubric).toEqual(all(9));
    expect(c.hookType).toBe('contrarian');
    expect(c.scoreBreakdown.aiEstimate).toBeCloseTo((8 / 9) * 100, 1);
    expect(c.scoreBreakdown.aiRubric).toEqual(all(9));
  });

  it('works without ratings (older analyses): no rubric, falls back to the single score', () => {
    const lines = buildTimedLines(makeSegments(30));
    const c = proposalToCandidate(proposal({ score: 77 }), lines, { durationMs: 180000 });
    expect(c.rubric).toBeUndefined();
    expect(c.scoreBreakdown.aiEstimate).toBe(77);
  });

  it('measures the longest silence between lines inside the clip, and marks it down', () => {
    const steady = proposalToCandidate(proposal(), buildTimedLines(makeSegments(30)), { durationMs: 200000 });
    const gappy = proposalToCandidate(proposal(), buildTimedLines(makeSegments(30, { gapAfter: 3 })), { durationMs: 200000 });
    expect(steady.maxGapMs).toBeLessThan(1000);
    expect(gappy.maxGapMs).toBeGreaterThanOrEqual(3000);
    expect(gappy.scoreBreakdown.pacing).toBeLessThan(steady.scoreBreakdown.pacing);
  });
});

describe('selectClips: quality first, spread second', () => {
  const clip = (startS, finalScore, ai = 80) => ({
    startMs: startS * 1000,
    endMs: (startS + 20) * 1000,
    finalScore,
    scoreBreakdown: { aiEstimate: ai },
  });

  it('never uses a clip the model itself rated poorly, even if the other signals made its total look fine', () => {
    const below = config.limits.clipMinAiScore - 1;
    const picked = selectClips([clip(0, 95, below), clip(100, 70)], { count: 2, durationMs: 200000 });
    expect(picked.map((c) => c.finalScore)).toEqual([70]);
  });

  it('keeps clips from older analyses that have no model rating at all', () => {
    const legacy = { startMs: 0, endMs: 20000, finalScore: 60 };
    expect(selectClips([legacy], { count: 1, durationMs: 100000 })).toHaveLength(1);
  });

  it('does not take a weak clip just because its stretch of the video had nothing better', () => {
    // Six strong clips bunched in the first quarter, one weak clip alone in the last quarter.
    const strong = [90, 88, 86, 84, 82, 80].map((score, k) => clip(k * 25, score));
    const weak = clip(380, 50);
    const picked = selectClips([...strong, weak], { count: 4, durationMs: 400000 });
    expect(picked).toHaveLength(4);
    expect(picked.map((c) => c.finalScore)).not.toContain(50); // the weak clip is left out
    expect(picked.every((c) => c.finalScore >= 80)).toBe(true); // all four are among the strong ones
    expect(picked[0].finalScore).toBe(90);
  });

  it('still uses a middling clip (above both floors) when there are too few strong ones to fill the request', () => {
    const few = [90, 88].map((score, k) => clip(k * 25, score));
    const picked = selectClips([...few, clip(380, 50)], { count: 3, durationMs: 400000 });
    expect(picked.map((c) => c.finalScore)).toEqual([90, 88, 50]); // the quality rule ranks; it does not return nothing
  });

  it('still spreads the picks across the video when the strong clips are spread out', () => {
    const perSlice = [clip(10, 90), clip(110, 85), clip(210, 80), clip(310, 75)];
    const extras = [clip(40, 60), clip(70, 55)];
    const picked = selectClips([...extras, ...perSlice], { count: 4, durationMs: 400000 });
    expect(picked.map((c) => c.finalScore)).toEqual([90, 85, 80, 75]);
  });

  it('returns fewer than asked rather than padding with weak clips', () => {
    const picked = selectClips([clip(0, 90), clip(100, config.limits.clipMinFinalScore - 1)], { count: 5, durationMs: 200000 });
    expect(picked).toHaveLength(1);
  });

  it('never returns overlapping clips', () => {
    const picked = selectClips([clip(0, 90), clip(10, 89), clip(100, 70)], { count: 3, durationMs: 200000 });
    expect(picked.map((c) => c.finalScore)).toEqual([90, 70]);
  });
});

// ---- the prompt and schema -------------------------------------------------------------

describe('the clip prompt', () => {
  const prompt = clipProposalInstructions(6);

  it('asks for a hook first, a payoff inside the clip, and one self-contained idea', () => {
    expect(prompt).toMatch(/HOOK/);
    expect(prompt).toMatch(/PAYS OFF INSIDE THE CLIP/);
    expect(prompt).toMatch(/ONE IDEA/);
    expect(prompt).toMatch(/no outside context/);
  });

  it('names what to skip and asks for fewer, stronger clips instead of filler', () => {
    expect(prompt).toMatch(/Skip: introductions and outros, sponsor reads/);
    expect(prompt).toMatch(/fewer, stronger clips/);
  });

  it('asks for all six ratings with a scale and tells the model not to inflate them', () => {
    for (const key of Object.keys(all(1))) expect(prompt).toContain(key);
    expect(prompt).toMatch(/5 is an ordinary decent clip/);
    expect(prompt).toMatch(/at most one or two clips/);
    expect(prompt).toMatch(/Do NOT give most clips 8 or higher/);
  });

  it('lists the allowed hook types, and still asks for a verbatim hook and line ids only', () => {
    for (const type of HOOK_TYPES) expect(prompt).toContain(type);
    expect(prompt).toMatch(/verbatim/);
    expect(prompt).not.toMatch(/startMs|endMs|timestamp/i); // answers are line ids, never times
  });
});

describe('the schema', () => {
  const valid = { startLine: 1, endLine: 4, hook: 'A real hook line', title: 'T', ...all(7), hookType: 'question' };

  it('accepts the ratings', () => {
    expect(clipProposalSchema.parse(valid)).toMatchObject({ hookStrength: 7, hookType: 'question' });
  });

  it.each([0, 0.5, 11, 100])('rejects a rating of %p (must be 1-10)', (rating) => {
    expect(() => clipProposalSchema.parse({ ...valid, hookStrength: rating })).toThrow();
  });

  it('still accepts a proposal with only the old single score (stored analyses, older answers)', () => {
    const legacy = { startLine: 1, endLine: 4, hook: 'A real hook line', title: 'T', score: 80 };
    expect(clipProposalSchema.parse(legacy).score).toBe(80);
    expect(contentAnalysisSchema.parse({ summary: 's', topics: [], clips: [legacy] }).clips).toHaveLength(1);
  });

  it('requires the model to return every rating (so it cannot skip the hard part)', () => {
    const required = CONTENT_ANALYSIS_JSON_SCHEMA.properties.clips.items.required;
    for (const key of [...Object.keys(all(1)), 'hookType']) expect(required).toContain(key);
    expect(CLIP_PROPOSALS_JSON_SCHEMA.properties.clips.items.required).toContain('hookStrength');
  });
});

describe('analysis passes the ratings through to the stored proposals', () => {
  it('keeps the six ratings and the hook type on each proposal', async () => {
    const data = {
      summary: 's',
      topics: [],
      clips: [{ startLine: 1, endLine: 4, hook: 'Segment number 1 has enough', title: 'T', ...all(8), hookStrength: 9, hookType: 'contrarian' }],
    };
    const provider = { generateStructuredOutput: jest.fn(async () => ({ data, usage: {} })), generateText: jest.fn() };
    const transcript = { segments: Array.from({ length: 30 }, (_, i) => ({ startMs: i * 6000, endMs: i * 6000 + 5800, text: `Segment number ${i} has enough words in it to stand as a line of its own in this test.` })) };
    const result = await analyzeTranscript({ provider, transcript, requestedClipCount: 3, userId: null, processingJobId: null });
    expect(result.clips[0]).toMatchObject({ hookStrength: 9, emotion: 8, curiosity: 8, standalone: 8, value: 8, shareability: 8, hookType: 'contrarian' });
  });
});
