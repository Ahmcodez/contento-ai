const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
// Explicit factory (see urlImportDownloadProcessor.test.js): the real module drags in Redis.
jest.mock('../src/services/media.service', () => ({ createMediaAssetFromLocalFile: jest.fn() }));
const mediaService = require('../src/services/media.service');
const createApp = require('../src/app');
const db = require('../src/db/client');
const config = require('../src/config');
const mediaImportRepository = require('../src/repositories/mediaImport.repository');
const JobCancelledError = require('../src/utils/JobCancelledError');
const processUrlImportDownload = require('../src/workers/processors/urlImportDownload.processor');
const processUrlImportResolve = require('../src/workers/processors/urlImportResolve.processor');
const { wrapWithErrorPersistence } = require('../src/workers');

const app = createApp();
const FAKE = path.join(__dirname, 'fixtures', 'fake-yt-dlp.js');
const originalYtdlp = { ...config.ytdlp };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function registerUser(email) {
  const res = await request(app).post('/api/v1/auth/register').send({ email, password: 'password123' });
  return { token: res.body.accessToken, userId: res.body.user.id };
}
async function createProject(token) {
  const res = await request(app).post('/api/v1/projects').set('Authorization', `Bearer ${token}`).send({ title: 'Import cancel test' });
  return res.body.project;
}
async function seedImport(project, userId, state, sourceUrl = 'https://www.youtube.com/watch?v=abc') {
  const row = await mediaImportRepository.create({ projectId: project.id, requestedBy: userId, sourceUrl });
  await db('media_imports').where({ id: row.id }).update({ state, provider: 'youtube' });
  return row;
}
const stateOf = async (id) => (await db('media_imports').where({ id }).first()).state;
const cancel = (token, id) => request(app).post(`/api/v1/media-imports/${id}/cancel`).set('Authorization', `Bearer ${token}`);

beforeEach(async () => {
  await resetDb();
  jest.clearAllMocks();
  config.ytdlp.path = FAKE;
});
afterAll(() => {
  Object.assign(config.ytdlp, originalYtdlp);
});

describe('cancelling a URL import (API)', () => {
  it.each(['DETECTING_PROVIDER', 'FETCHING_METADATA', 'WAITING_CONFIRMATION', 'DOWNLOADING'])('cancels an import that is %s', async (state) => {
    const { token, userId } = await registerUser(`ic-${state}@example.com`);
    const project = await createProject(token);
    const row = await seedImport(project, userId, state);

    const res = await cancel(token, row.id);
    expect(res.status).toBe(200);
    expect(res.body.mediaImport.state).toBe('CANCELLED');
    expect(await stateOf(row.id)).toBe('CANCELLED');
    const events = await db('media_import_events').where({ media_import_id: row.id }).orderBy('created_at');
    expect(events[events.length - 1].to_state).toBe('CANCELLED');
  });

  it.each(['VALIDATING_MEDIA', 'COMPLETED', 'FAILED', 'CANCELLED'])('refuses to cancel an import that is already %s', async (state) => {
    const { token, userId } = await registerUser(`ir-${state}@example.com`);
    const project = await createProject(token);
    const row = await seedImport(project, userId, state);

    const res = await cancel(token, row.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_CANCELLABLE');
    expect(await stateOf(row.id)).toBe(state);
  });

  it("does not let someone cancel another user's import", async () => {
    const owner = await registerUser('io-owner@example.com');
    const other = await registerUser('io-other@example.com');
    const project = await createProject(owner.token);
    const row = await seedImport(project, owner.userId, 'DOWNLOADING');

    expect((await cancel(other.token, row.id)).status).toBe(404);
    expect(await stateOf(row.id)).toBe('DOWNLOADING');
  });

  it('requires a login', async () => {
    const res = await request(app).post('/api/v1/media-imports/00000000-0000-0000-0000-000000000000/cancel');
    expect(res.status).toBe(401);
  });

  it('cannot be confirmed once cancelled', async () => {
    const { token, userId } = await registerUser('ic-confirm@example.com');
    const project = await createProject(token);
    const row = await seedImport(project, userId, 'WAITING_CONFIRMATION');
    await cancel(token, row.id);

    const res = await request(app).post(`/api/v1/media-imports/${row.id}/confirm`).set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(409);
    expect(await stateOf(row.id)).toBe('CANCELLED');
  });
});

describe('a cancelled import stays cancelled', () => {
  it('is not revived by a resolve job that was already queued', async () => {
    const { token, userId } = await registerUser('is-resolve@example.com');
    const project = await createProject(token);
    const row = await seedImport(project, userId, 'DETECTING_PROVIDER');
    await cancel(token, row.id);

    await expect(processUrlImportResolve({ data: { mediaImportId: row.id } })).rejects.toBeInstanceOf(JobCancelledError);
    expect(await stateOf(row.id)).toBe('CANCELLED');
  });

  it('is stopped quietly by the worker wrapper, even on the last attempt', async () => {
    const { token, userId } = await registerUser('is-wrap@example.com');
    const project = await createProject(token);
    const row = await seedImport(project, userId, 'DETECTING_PROVIDER');
    await cancel(token, row.id);

    const wrapped = wrapWithErrorPersistence('url-import.resolve', processUrlImportResolve, 'mediaImportId');
    await expect(wrapped({ id: 'x', data: { mediaImportId: row.id }, attemptsMade: 2, opts: { attempts: 3 } })).resolves.toBeUndefined();
    expect(await stateOf(row.id)).toBe('CANCELLED');
  });
});

describe('cancelling a running download', () => {
  it('kills the yt-dlp download, removes the partial file and never creates a video', async () => {
    const { token, userId } = await registerUser('id-kill@example.com');
    const project = await createProject(token);
    const row = await seedImport(project, userId, 'DOWNLOADING', 'https://www.youtube.com/watch?v=hang');
    await db('media_imports').where({ id: row.id }).update({ provider: 'youtube' });

    const started = Date.now();
    const running = processUrlImportDownload({ data: { mediaImportId: row.id } });
    const outcome = running.then(() => null, (e) => e);
    await sleep(1500); // let the (fake) download get going
    expect((await cancel(token, row.id)).status).toBe(200);

    const err = await outcome;
    expect(err).toBeInstanceOf(JobCancelledError);
    // The fake would hang for 2 minutes if it were not killed.
    expect(Date.now() - started).toBeLessThan(20000);
    expect(await stateOf(row.id)).toBe('CANCELLED');
    expect(mediaService.createMediaAssetFromLocalFile).not.toHaveBeenCalled();
    const leftovers = fs.existsSync(config.storage.tmpPath) ? fs.readdirSync(config.storage.tmpPath).filter((f) => f.includes(`import-${row.id}`)) : [];
    expect(leftovers).toEqual([]);
  }, 30000);

  it('drops the file when a download that cannot be interrupted finishes after the cancel', async () => {
    // A provider that ignores the abort signal, like a direct file link.
    jest.resetModules();
    const providerPath = require.resolve('../src/providers/ProviderResolver');
    const tmp = path.join(os.tmpdir(), `uninterruptible-${Date.now()}.mp4`);
    jest.doMock(providerPath, () => ({
      getProviderByName: () => ({
        download: async (url, dest) => {
          await new Promise((r) => setTimeout(r, 2500));
          fs.writeFileSync(dest, 'video');
          return { filePath: dest };
        },
      }),
      resolveProvider: () => null,
    }));
    const freshProcessor = require('../src/workers/processors/urlImportDownload.processor');
    const FreshError = require('../src/utils/JobCancelledError');
    const freshDb = require('../src/db/client');
    const { token, userId } = await registerUser('id-late@example.com');
    const project = await createProject(token);
    const row = await seedImport(project, userId, 'DOWNLOADING');

    const outcome = freshProcessor({ data: { mediaImportId: row.id } }).then(() => null, (e) => e);
    await sleep(800);
    expect((await cancel(token, row.id)).status).toBe(200);

    const err = await outcome;
    expect(err).toBeInstanceOf(FreshError);
    expect(fs.existsSync(path.join(config.storage.tmpPath, `import-${row.id}.mp4`))).toBe(false);
    expect((await freshDb('media_imports').where({ id: row.id }).first()).state).toBe('CANCELLED');
    jest.dontMock(providerPath);
    await freshDb.destroy(); // the re-required module opened its own pool
    fs.rmSync(tmp, { force: true });
  }, 30000);
});
