const request = require('supertest');
const path = require('path');
const fs = require('fs');
const os = require('os');
const createApp = require('../src/app');
const db = require('../src/db/client');
const { closeAllQueues } = require('../src/queue/queues');

const app = createApp();
afterAll(async () => {
  await closeAllQueues();
});

const DIR = path.join(os.tmpdir(), 'contento-reupload-fixtures');
function fixture(name) {
  fs.mkdirSync(DIR, { recursive: true });
  const dest = path.join(DIR, name);
  fs.writeFileSync(dest, Buffer.concat([fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.mp4')), Buffer.from(`${name}-${Math.random()}`)]));
  return dest;
}
async function setup(email) {
  const reg = await request(app).post('/api/v1/auth/register').send({ email, password: 'password123' });
  const token = reg.body.accessToken;
  const proj = await request(app).post('/api/v1/projects').set('Authorization', `Bearer ${token}`).send({ title: 'p' });
  return { token, projectId: proj.body.project.id };
}
const upload = (token, projectId, file, clipCount) => {
  const req = request(app).post(`/api/v1/projects/${projectId}/media`).set('Authorization', `Bearer ${token}`).attach('video', file);
  return clipCount ? req.field('clipCount', String(clipCount)) : req;
};
const cancel = (token, jobId) => request(app).post(`/api/v1/jobs/${jobId}/cancel`).set('Authorization', `Bearer ${token}`);

beforeEach(async () => {
  await resetDb();
});

describe('adding a video again after its job was cancelled', () => {
  it('starts a new job on the same stored video, with the new clip count', async () => {
    const { token, projectId } = await setup('rc1@example.com');
    const file = fixture('rc1.mp4');
    const first = await upload(token, projectId, file, 3);
    expect(first.status).toBe(202);
    const firstJobId = first.body.processingJob?.id || first.body.job?.id;
    expect((await cancel(token, firstJobId)).status).toBe(200);

    const again = await upload(token, projectId, file, 8);
    expect(again.status).toBe(202);

    const assets = await db('media_assets').where({ project_id: projectId });
    expect(assets).toHaveLength(1); // the stored video is reused, not stored twice
    const jobs = await db('processing_jobs').where({ media_asset_id: assets[0].id }).orderBy('created_at');
    expect(jobs).toHaveLength(2);
    expect(jobs[0].state).toBe('CANCELLED'); // the cancelled one stays cancelled
    expect(jobs[1].state).toBe('UPLOADED');
    expect(jobs[1].requested_clip_count).toBe(8);
  });

  it('still rejects the same video while a job for it is running', async () => {
    const { token, projectId } = await setup('rc2@example.com');
    const file = fixture('rc2.mp4');
    expect((await upload(token, projectId, file)).status).toBe(202);
    const second = await upload(token, projectId, file);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('DUPLICATE_UPLOAD');
  });

  it('rejects a third copy once the restarted job is running', async () => {
    const { token, projectId } = await setup('rc3@example.com');
    const file = fixture('rc3.mp4');
    const first = await upload(token, projectId, file);
    await cancel(token, first.body.processingJob?.id || first.body.job?.id);
    expect((await upload(token, projectId, file)).status).toBe(202);
    const third = await upload(token, projectId, file);
    expect(third.status).toBe(409);
    expect(third.body.error.code).toBe('DUPLICATE_UPLOAD');
  });

  it('still rejects the same video when its job already finished', async () => {
    const { token, projectId } = await setup('rc4@example.com');
    const file = fixture('rc4.mp4');
    const first = await upload(token, projectId, file);
    const jobId = first.body.processingJob?.id || first.body.job?.id;
    await db('processing_jobs').where({ id: jobId }).update({ state: 'COMPLETED' });
    const second = await upload(token, projectId, file);
    expect(second.status).toBe(409);
  });
});
