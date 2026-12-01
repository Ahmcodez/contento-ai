# Video Processing Pipeline — State Machine

This defines the full lifecycle of a `ProcessingJob`, from upload to
finalization: states, valid transitions, failure handling, retries, and
idempotency. This is the authoritative source for `packages/core/pipeline`.

## 1. States

```
UPLOADING
  → UPLOADED
    → VALIDATING
      → VALIDATED
        → EXTRACTING_AUDIO
          → AUDIO_EXTRACTED
            → TRANSCRIBING
              → TRANSCRIBED
                → ANALYZING
                  → ANALYZED
                    → FINDING_CLIPS
                      → CLIPS_FOUND
                        → SCORING_CLIPS
                          → CLIPS_SCORED
                            → RENDERING_CLIPS
                              → CLIPS_RENDERED
                                → GENERATING_CONTENT
                                  → CONTENT_GENERATED
                                    → FINALIZING
                                      → COMPLETED

  (any state) → FAILED        (terminal, unless retried → returns to the
                                failing state)
  (any state) → CANCELLED     (terminal, user-initiated)
```

Each arrow is a single BullMQ job (see `docs/QUEUE.md` for the job↔state
mapping). A `ProcessingJob` row in Postgres always holds the *current*
state; a `ProcessingJobEvent` table (append-only) holds full state
history, including every failure and retry, for observability and
debugging.

## 2. State groups (for UI purposes)

The UI does not need to understand every micro-state — it groups them:

| Group                | States                                                          | User-facing label            |
|-----------------------|------------------------------------------------------------------|-------------------------------|
| Uploading              | UPLOADING, UPLOADED                                               | "Uploading your video"        |
| Preparing              | VALIDATING, VALIDATED, EXTRACTING_AUDIO, AUDIO_EXTRACTED            | "Preparing your video"        |
| Transcribing           | TRANSCRIBING, TRANSCRIBED                                           | "Transcribing audio"          |
| Analyzing              | ANALYZING, ANALYZED, FINDING_CLIPS, CLIPS_FOUND, SCORING_CLIPS, CLIPS_SCORED | "Finding the best moments" |
| Rendering              | RENDERING_CLIPS, CLIPS_RENDERED                                     | "Creating your clips"         |
| Writing                | GENERATING_CONTENT, CONTENT_GENERATED                               | "Writing your content"        |
| Finishing              | FINALIZING                                                          | "Wrapping up"                 |
| Done / Failed / Cancelled | COMPLETED / FAILED / CANCELLED                                   | terminal                      |

This mapping is what the frontend polls against — it doesn't need to know
about `CLIPS_SCORED` vs `RENDERING_CLIPS` internally, just the group and a
percentage estimate.

## 3. Stage-by-stage detail

### 3.1 UPLOADING → UPLOADED
- Triggered synchronously by the API as the client streams/multiparts the
  file to storage (chunked upload, resumable — see API doc). The API
  creates the `MediaAsset` + `ProcessingJob` row in `UPLOADING` as soon as
  the upload starts, and flips to `UPLOADED` once the file is fully
  persisted to the `StorageDriver` and a checksum is verified.
- **Failure**: incomplete upload (client disconnect) → job marked
  `FAILED` with `failureStage=UPLOADING`, partial file deleted from
  storage. User can retry by re-uploading (new job — uploads are not
  resumed mid-file in V1; chunked-resumable upload is a documented
  future improvement, not built in V1).

### 3.2 VALIDATING → VALIDATED
- First **worker** job (`video.validate`), decoupled from the HTTP request
  the moment the file exists in storage. Runs `ffprobe` to check: real
  video file (not spoofed extension), duration within
  `MAX_VIDEO_DURATION_SECONDS`, file size within `MAX_UPLOAD_SIZE_MB`
  (re-verified server-side, not trusted from the client), codec is
  processable.
- **Failure**: any check fails → `FAILED`, `failureStage=VALIDATING`,
  user-facing message specific to the failed check (e.g. "Video exceeds
  the 60-minute limit on your plan"). **Not retried automatically** — this
  is a deterministic rejection, retrying won't change the outcome.

### 3.3 EXTRACTING_AUDIO → AUDIO_EXTRACTED
- `audio.extract` job. FFmpeg extracts a mono, normalized-loudness audio
  track (format chosen for the transcription provider, e.g. 16kHz WAV) to
  storage, linked to the `MediaAsset`.
- **Failure**: FFmpeg crash/corrupt input → retryable (transient — could be
  a worker resource issue) up to N times with backoff; if still failing,
  `FAILED`, `failureStage=EXTRACTING_AUDIO`.

### 3.4 TRANSCRIBING → TRANSCRIBED
- `transcription.process` job. Calls the `TranscriptionProvider`. Persists
  a `Transcript` (full text) and `TranscriptSegment[]` (timestamped,
  the granularity the provider returns — word or sentence level).
- **Idempotency**: job payload includes `mediaAssetId` + a
  content-checksum; if a `Transcript` already exists for that checksum
  (e.g. job retried after a crash post-completion but pre-ack), the
  worker short-circuits and reuses it instead of re-calling the paid API.
  This is the single most important idempotency guard in the pipeline,
  since transcription is one of the two paid, external-API stages.
- **Failure**: provider error/timeout → retryable with backoff (external
  API transient failures are the common case here); provider quota
  exceeded → `FAILED` immediately, no retry (retrying won't help), clear
  user message.

### 3.5 ANALYZING → ANALYZED
- `content.analyze` job. Sends the transcript (chunked if it exceeds the
  provider's context window — deterministic chunking logic, not AI) to
  the `AIProvider.analyzeContent()` to get a structured summary: topics,
  key quotes, overall themes. Stored as `ContentAnalysis` (JSONB +
  extracted structured fields).
- **Failure**: retryable (transient AI API errors) with capped retries;
  exhausted retries → `FAILED`, `failureStage=ANALYZING`.

### 3.6 FINDING_CLIPS → CLIPS_FOUND
- `clips.detect` job. **Normally makes no AI call.** The analysis pass (3.5)
  reads the transcript as numbered lines (`[412] ...`, with a time marker each
  minute) and proposes clips as line spans: the line where the **hook** is first
  spoken through the line where that topic's **explanation** ends. Detection
  (`src/clips/select.js`) then, in code:
  - starts the clip on the hook's first spoken word (found in the word timestamps,
    200 ms of pre-roll), not at the start of the line it sits in; a paraphrased
    hook is replaced by what is actually said;
  - ends it where the explanation ends, borrowing a line or two to finish a
    sentence, extending a too-short span (never across a >4 s gap) and trimming a
    too-long one back to a sentence end within `CLIP_MAX_DURATION_SECONDS`;
  - scores each clip (see **Scoring for engagement** below), drops any under
    `CLIP_MIN_FINAL_SCORE` or whose own model rating is under
    `CLIP_MIN_AI_SCORE`, never keeps overlapping clips, and picks exactly the
    **number the user asked for** (`processing_jobs.requested_clip_count`, default
    `DEFAULT_CLIPS_PER_VIDEO`, max `MAX_CLIPS_PER_VIDEO`), taking the best clip in
    each equal slice of the timeline first so the picks are spread across the
    whole video. Spread never beats quality: a slice only gets its own pick if that
    clip is in the top 1.5x of what was asked for, so a weak clip is not chosen
    just because its stretch of the video had nothing better.
  - **Scoring for engagement.** The model no longer returns one 0-100 number (which
    came back as ~85 for everything). It rates every clip 1-10 on six separate
    questions: `hookStrength`, `emotion`, `curiosity` (open question + payoff inside
    the clip), `standalone`, `value`, `shareability` (the prompt says what 5, 7 and
    9-10 mean and tells it to use the full range), plus a `hookType`.
    `scoring.scoreRubric` maps 1->0 and 10->100 and weights them (hook 30%, curiosity
    20%, emotion 15%, standalone 15%, value 10%, shareability 10%); a hook rated 3 or
    lower caps the clip at 50. That is the `aiEstimate` (38% of the final score). The
    rest is measured in code: hook wording, **pacing** (words per second from the
    transcript, ideal ~2-3.8; and the longest silence inside the clip, "dead air"),
    duration fit, sentence boundaries, context independence, conclusion. The model's
    ratings are kept in `score_breakdown.aiRubric`. Proposals ask for 2x the clips
    wanted (cap 30 per call) so there is real choice. Stored analyses that only have
    the old `score` still work. These weights and thresholds are *unvalidated against
    real viewing data*: tune them from a real-key run (`CLIPS_FOUND` metadata and
    `score_breakdown`).
  If analysis left no proposals (e.g. an analysis stored before this existed) the
  stage falls back to asking the model for proposals, one call per chunk. This is
  §7's "AI proposes, code validates" pattern with the model answering in line ids,
  not guessed milliseconds. The metadata on the `CLIPS_FOUND` event records
  `requestedClipCount`, `candidateCount` and `source` (`analysis` / `fallback`).
- **Failure**: same retry pattern as 3.5. Fewer clips than requested (not enough
  strong ones) is *not* a failure: the user gets what exists, with a note. If zero valid candidates survive
  post-processing, this is also not a failure — it's a valid outcome
  (`CLIPS_FOUND` with an empty set), surfaced to the user as "no strong
  clip moments found," pipeline continues to content generation since
  written content doesn't depend on clips.

### 3.7 SCORING_CLIPS → CLIPS_SCORED
- Can be AI-assisted (a virality/quality score with rationale) but is
  primarily **deterministic**: a weighted score combining AI-provided
  signal with rule-based signals (clip length closeness to ideal,
  position in video, presence of a clear sentence boundary at cut points).
  Kept as its own stage (rather than folded into 3.6) because scoring
  logic is expected to iterate rapidly post-launch and benefits from being
  independently testable/re-runnable without re-calling the LLM.
- **Failure**: purely deterministic — failure here indicates a bug, not a
  transient condition. Retried once (guards against worker OOM/crash),
  then `FAILED` and logged as a priority bug, not a user-facing "try
  again" state.

### 3.8 RENDERING_CLIPS → CLIPS_RENDERED
- `clip.render` job — **fanned out**, one sub-job per clip candidate that
  survived scoring (parallelizable, bounded by `MAX_CLIPS_PER_VIDEO` and
  worker concurrency). FFmpeg cuts the segment, lays it out in a 1080x1920
  frame (see **Framing** below), burns in captions from the transcript
  segments covering that time range, generates a thumbnail. Output
  persisted as `GeneratedClip` rows.
- **Framing** (`src/media/framing.js`, `MediaProcessor.renderVerticalClip`):
  the source is measured first — stored width/height, the rotation flag
  and the pixel shape (`ffprobe`), giving the size it is really *shown* at
  (a phone video stored 1920x1080 with a 90° flag is 1080x1920; 720x480
  with 32:27 pixels is 853x480). By default (`CLIP_FRAMING=fit`) **nothing is
  cropped**: the whole picture is scaled to the largest size that fits the
  frame and centred (a 16:9 source becomes 1080x608 at y=656), and the
  space above and below is filled with a blurred copy of the same video
  (`CLIP_FIT_BACKGROUND=blur`, or `black`). A source already at 9:16 (within
  4 px) fills the frame and skips the background. `CLIP_FRAMING=fill` is the
  old centre crop (it keeps only the middle ~32% of a landscape video).
  Captions are an ASS file in real 1080x1920 pixels (`cuesToAss`); under a
  fitted picture they sit in the free band below it, otherwise in the lower
  safe area. ffmpeg is run in the caption file's folder and names it by
  plain filename, so odd characters in a temp path can't break the filter.
  Tests (`clipFramingRender.test.js`) draw a coloured bar on all four edges
  of sources of many shapes, render, and check the pixels.
- **Idempotency**: each render job's output path is deterministic
  (`{jobId}/clips/{clipCandidateId}.mp4`); a retried render job overwrites
  the same path rather than accumulating orphaned files.
- **Failure**: per-clip — one clip failing to render does not fail the
  whole job. The parent `RENDERING_CLIPS` stage waits for all sub-jobs;
  moves to `CLIPS_RENDERED` once all sub-jobs reach a terminal state
  (success or failed), with a partial-success flag if some clips failed.
  Whole-stage failure only if *zero* clips render successfully and there
  were candidates to render.

### 3.9 GENERATING_CONTENT → CONTENT_GENERATED
- `content.generate` job — fanned out per content type (blog, LinkedIn,
  X/Twitter, Instagram caption, YouTube description), each an independent
  `AIProvider.generateSocialContent()` / `generateText()` call against a
  type-specific prompt template and output schema. Runs in parallel with
  clip rendering (3.8) where possible — content generation does not
  depend on rendered clips, only on the transcript/analysis — which is
  why the DAG in `docs/QUEUE.md` shows these as siblings, not sequential.
- **Failure**: per-content-type, same partial-success pattern as clips.

### 3.10 FINALIZING → COMPLETED
- Deterministic aggregation step: computes overall job success/partial-
  success status, updates `Project` summary counters, records final usage
  against the user's quota (see `docs/COST.md`), emits a "processing
  complete" notification hook (email/in-app — in-app only for V1).
- **Failure**: retryable (should essentially never fail — it's bookkeeping)
  but if it does, does not roll back already-completed clip/content work;
  logged and retried independently of the upstream stages.

## 4. Retry & backoff policy (summary — full detail in `docs/QUEUE.md`)

| Failure class                          | Retryable? | Backoff              |
|------------------------------------------|------------|------------------------|
| Deterministic validation failure           | No          | —                        |
| Transient infra (network, worker crash)      | Yes         | Exponential, capped     |
| External AI/transcription API error (5xx/timeout) | Yes    | Exponential, capped      |
| External API quota/limit exceeded            | No          | — (surfaced immediately) |
| Deterministic code bug (scoring, aggregation)  | Once (defensive) | Fixed short delay  |

## 5. Idempotency strategy (summary)

Every job payload carries the `processingJobId` plus a stage-appropriate
natural key (`mediaAssetId`+checksum for transcription, `clipCandidateId`
for rendering, `contentType` for generation). Before doing paid/expensive
work, every processor checks whether a result already exists for that key
and short-circuits if so. This makes the whole pipeline safe to retry at
any stage without duplicating cost or output — critical given transcription
and AI generation are the stages with real dollar cost per retry.

## 6. Cancellation
A user-initiated `CANCELLED` transition is allowed from any non-terminal
state. The API sets the flag; in-flight worker jobs check a
`isCancelled(jobId)` guard at the start of each processor (and between
fan-out sub-jobs) and exit early without persisting further paid-API
results. Already-completed sub-results (e.g. clips already rendered before
cancellation) are kept, not deleted, so the user isn't penalized for
partial work already paid for.
