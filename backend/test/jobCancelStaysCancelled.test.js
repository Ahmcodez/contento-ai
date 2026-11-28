const request = require('supertest');
const createApp = require('../src/app');
const db = require('../src/db/client');
const processingJobRepository = require('../src/repositories/processingJob.repository');
const JobCancelledError = require('../src/utils/JobCancelledError');
const processJobFinalize = require('../src/workers/processors/jobFinalize.processor');
const processClipRender = require('../src/workers/processors/clipRender.processor');
const { wrapWithErrorPersistence } = require('../src/workers/index');

const app = createApp();

async function seed(state) {
  const res = await request(app).post('/api/v1/auth/register').send({ email: `cx-${Date.now()}-${Math.random()}@example.com`, password: 'password123' });
  const token = res.body.accessToken;
  const userId = res.body.user.id;
  const proj = await request(app).post('/api/v1/projects').set('Authorization', `Bearer ${token}`).send({ title: 'p' });
  const [asset] = await db('media_assets')
    .insert({ project_id: proj.body.project.id, uploaded_by: userId, original_filename: 'a.mp4', storage_key: 'k', mime_type: 'video/mp4', size_bytes: 1, checksum_sha256: `c${Math.random()}`, status: 'validated', duration_seconds: 60 })
    .returning('*');
  const [job] = await db('processing_jobs').insert({ media_asset_id: asset.id, state }).returning('*');
  return { token, job, asset };
}
const stateOf = async (id) => (await db('processing_jobs').where({ id }).first()).state;
const cancel = (token, id) => request(app).post(`/api/v1/jobs/${id}/cancel`).set('Authorization', `Bearer ${token}`);

beforeEach(async () => {
  await resetDb();
});

describe('a cancelled job stays cancelled', () => {
  it('is not turned back into COMPLETED by a stage that was already queued', async () => {
    const { job } = await seed('CONTENT_GENERATED');
    await processingJobRepository.transitionState(job.id, { fromState: 'CONTENT_GENERATED', toState: 'CANCELLED' });

    await expect(processJobFinalize({ data: { processingJobId: job.id } })).rejects.toBeInstanceOf(JobCancelledError);

    expect(await stateOf(job.id)).toBe('CANCELLED');
    const events = await db('processing_job_events').where({ processing_job_id: job.id });
    expect(events.map((e) => e.to_state)).not.toContain('COMPLETED');
  });

  it('is stopped quietly by the worker wrapper: no failure row, no FAILED state, no retry', async () => {
    const { job } = await seed('CONTENT_GENERATED');
    await processingJobRepository.transitionState(job.id, { fromState: 'CONTENT_GENERATED', toState: 'CANCELLED' });

    const wrapped = wrapWithErrorPersistence('job.finalize', processJobFinalize);
    // last attempt, so a real failure would be persisted as FAILED
    await expect(wrapped({ id: 'b1', data: { processingJobId: job.id }, attemptsMade: 2, opts: { attempts: 3 } })).resolves.toBeUndefined();

    expect(await stateOf(job.id)).toBe('CANCELLED');
    expect(await db('processing_errors').where({ processing_job_id: job.id })).toHaveLength(0);
  });

  it('cannot be overwritten by a late failure either', async () => {
    const { job } = await seed('RENDERING_CLIPS');
    await processingJobRepository.transitionState(job.id, { fromState: 'RENDERING_CLIPS', toState: 'CANCELLED' });
    await expect(
      processingJobRepository.transitionState(job.id, { fromState: 'RENDERING_CLIPS', toState: 'FAILED', errorMessage: 'late' }),
    ).rejects.toBeInstanceOf(JobCancelledError);
    expect(await stateOf(job.id)).toBe('CANCELLED');
  });

  it('stops the render stage before it starts any clip when the job was cancelled', async () => {
    const { job, asset } = await seed('CLIPS_SCORED');
    await processingJobRepository.transitionState(job.id, { fromState: 'CLIPS_SCORED', toState: 'CANCELLED' });
    await expect(
      processClipRender({ data: { processingJobId: job.id, mediaAssetId: asset.id, clipCandidateIds: [] } }),
    ).rejects.toBeInstanceOf(JobCancelledError);
    expect(await stateOf(job.id)).toBe('CANCELLED');
    expect(await db('generated_clips').where({})).toHaveLength(0);
  });

  it('render stops starting new clips once the job is cancelled mid-stage', async () => {
    const { job, asset } = await seed('RENDERING_CLIPS');
    const cand = async (i) => (await db('clip_candidates').insert({ processing_job_id: job.id, start_ms: i * 1000, end_ms: i * 1000 + 500, title: `c${i}`, final_score: 50, rank: i }).returning('*'))[0];
    const ids = [(await cand(1)).id, (await cand(2)).id];
    await db('processing_jobs').where({ id: job.id }).update({ state: 'CLIPS_SCORED' });
    await processingJobRepository.transitionState(job.id, { fromState: 'CLIPS_SCORED', toState: 'RENDERING_CLIPS' });
    // cancelled while the stage is running (after its own first transition)
    const spy = jest.spyOn(processingJobRepository, 'transitionState').mockImplementationOnce(async () => {
      await db('processing_jobs').where({ id: job.id }).update({ state: 'CANCELLED' });
    });
    await expect(
      processClipRender({ data: { processingJobId: job.id, mediaAssetId: asset.id, clipCandidateIds: ids } }),
    ).rejects.toBeInstanceOf(JobCancelledError);
    spy.mockRestore();
    expect(await db('generated_clips').where({})).toHaveLength(0);
    expect(await stateOf(job.id)).toBe('CANCELLED');
  });
});

describe('cancel request', () => {
  it('cancels a running job through the API and it stays cancelled', async () => {
    const { token, job } = await seed('TRANSCRIBING');
    const res = await cancel(token, job.id);
    expect(res.status).toBe(200);
    expect(res.body.state).toBe('CANCELLED');
    expect(await stateOf(job.id)).toBe('CANCELLED');
  });

  it('does not overwrite a job that finished a moment before the cancel was applied', async () => {
    const { token, job } = await seed('CONTENT_GENERATED');
    // Cancel passes its "is it finished?" check, then the job completes before the write happens.
    const real = processingJobRepository.transitionState;
    const spy = jest.spyOn(processingJobRepository, 'transitionState').mockImplementationOnce(async (id, opts) => {
      await db('processing_jobs').where({ id }).update({ state: 'COMPLETED' });
      return real(id, opts);
    });
    const res = await cancel(token, job.id);
    spy.mockRestore();
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_TERMINAL');
    expect(await stateOf(job.id)).toBe('COMPLETED');
  });

  it('refuses to cancel a job twice', async () => {
    const { token, job } = await seed('ANALYZING');
    expect((await cancel(token, job.id)).status).toBe(200);
    expect((await cancel(token, job.id)).status).toBe(409);
  });
});
