const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const request = require('supertest');
const createApp = require('../src/app');
const config = require('../src/config');
const redis = require('../src/redis/client');
const { getStorageDriver } = require('../src/storage');
const { startWorkers, stopWorkers } = require('../src/workers');
const { PHYSICAL_QUEUES, getPhysicalQueue, closeAllQueues } = require('../src/queue/queues');
const store = require('../src/tools/downloader/jobStore');
const { sweep } = require('../src/tools/downloader/cleanup');
const ytdlpRunner = require('../src/providers/YtDlpRunner');
const processToolDownload = require('../src/workers/processors/toolDownload.processor');

const app = createApp();
const FAKE = path.join(__dirname, 'fixtures', 'fake-yt-dlp.js');
const SAMPLE = path.join(__dirname, 'fixtures', 'sample.mp4');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = config.tools.downloader;
settings.infoPerMinutePerIp = 100000;
settings.downloadsPerHourPerIp = 100000;
const originalSettings = { ...settings };
const originalYtdlp = { ...config.ytdlp };

const URL_HANG = 'https://www.youtube.com/watch?v=hang';
const create = (url, optionId = 'video-720') => request(app).post('/api/v1/tools/downloader/jobs').send({ url, optionId });
const status = (id) => request(app).get(`/api/v1/tools/downloader/jobs/${id}`);
const cancel = (id) => request(app).post(`/api/v1/tools/downloader/jobs/${id}/cancel`);
const ytdlpProcesses = () =>
  execSync('ps -eo pid,args').toString().split('\n').filter((l) => /fake-yt-dlp\.js/.test(l) && !/ps -eo|sh -c/.test(l));
const workDir = (id) => path.join(config.storage.tmpPath, 'tool-downloads', id);

async function waitFor(id, states, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let body;
  while (Date.now() < deadline) {
    body = (await status(id)).body;
    if (states.includes(body.state)) return body;
    await sleep(150);
  }
  throw new Error(`download ${id} stayed ${body && body.state}, wanted ${states}`);
}
const seedRecord = (state, extra = {}) => {
  const id = require('crypto').randomBytes(16).toString('hex');
  return store.create({ id, state, url: 'https://www.youtube.com/watch?v=abc123', provider: 'youtube', title: 'T', mode: 'video', maxHeight: 720, optionLabel: 'MP4 · 720p', visitor: 'v1', createdAt: Date.now(), ...extra }).then(() => id);
};

let workers;
beforeAll(() => {
  config.ytdlp.path = FAKE;
  workers = startWorkers();
});
afterAll(async () => {
  Object.assign(config.ytdlp, originalYtdlp);
  await stopWorkers(workers);
  await getPhysicalQueue(PHYSICAL_QUEUES.TOOL).obliterate({ force: true });
  await closeAllQueues();
});
// Let the worker finish (or be killed) before the next test clears the queue under it.
afterEach(async () => {
  const queue = getPhysicalQueue(PHYSICAL_QUEUES.TOOL);
  const deadline = Date.now() + 15000;
  while ((await queue.getActiveCount()) > 0 && Date.now() < deadline) await sleep(200);
});
beforeEach(async () => {
  Object.assign(settings, originalSettings);
  const keys = await redis.keys('tool:*');
  if (keys.length) await redis.del(...keys);
  await getPhysicalQueue(PHYSICAL_QUEUES.TOOL).obliterate({ force: true });
});

describe('cancelling a public download', () => {
  it('stops a download that is being prepared: kills yt-dlp, removes the temp folder, ends up cancelled (not failed)', async () => {
    const created = await create(URL_HANG);
    expect(created.status).toBe(202);
    const { id } = created.body;
    await waitFor(id, ['downloading']);
    await sleep(500);
    expect(ytdlpProcesses().length).toBe(1); // the (fake) download is really running

    const res = await cancel(id);
    expect(res.status).toBe(200);
    expect(res.body.state).toBe('cancelled');
    expect(res.body).not.toHaveProperty('url'); // still never leaks internals

    // The worker notices within a second or two and kills the process.
    const deadline = Date.now() + 10000;
    while (ytdlpProcesses().length && Date.now() < deadline) await sleep(200);
    expect(ytdlpProcesses()).toEqual([]);
    await sleep(500);
    expect(fs.existsSync(workDir(id))).toBe(false);
    const after = (await status(id)).body;
    expect(after.state).toBe('cancelled');
    expect(after.error).toBeNull(); // not reported as a failure
    expect(await getStorageDriver().exists(`tool-downloads/${id}/file.mp4`)).toBe(false);
  }, 30000);

  it('frees the visitor\u2019s slot straight away so they can start another download', async () => {
    settings.maxActivePerIp = 1;
    const first = await create(URL_HANG);
    await waitFor(first.body.id, ['downloading']);
    expect((await create(URL_HANG)).status).toBe(429); // at the cap

    await cancel(first.body.id);
    const again = await create('https://www.youtube.com/watch?v=abc123');
    expect(again.status).toBe(202);
  }, 30000);

  it('cancels a job that is still waiting in the queue; the worker then never runs it', async () => {
    const id = await seedRecord('queued'); // no queue job on purpose: the worker is called by hand below
    expect((await cancel(id)).body.state).toBe('cancelled');
    fs.rmSync(path.join(require('os').tmpdir(), 'fake-yt-dlp.log'), { force: true });
    await processToolDownload({ data: { id } });
    expect(fs.existsSync(path.join(require('os').tmpdir(), 'fake-yt-dlp.log'))).toBe(false); // yt-dlp was never started
    expect((await status(id)).body.state).toBe('cancelled');
  });

  it('is harmless to cancel twice', async () => {
    const id = await seedRecord('queued');
    expect((await cancel(id)).status).toBe(200);
    const second = await cancel(id);
    expect(second.status).toBe(200);
    expect(second.body.state).toBe('cancelled');
  });

  it.each(['ready', 'failed', 'expired'])('refuses to cancel a download that is already %s', async (state) => {
    const id = await seedRecord(state);
    const res = await cancel(id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_CANCELLABLE');
    expect((await status(id)).body.state).toBe(state);
  });

  it('404s for an unknown download and rejects a malformed id', async () => {
    expect((await cancel('a'.repeat(32))).status).toBe(404);
    expect((await cancel('not-an-id')).status).toBe(422);
  });

  it('keeps a cancelled download from being fetched', async () => {
    const id = await seedRecord('queued');
    await cancel(id);
    const res = await request(app).get(`/api/v1/tools/downloader/jobs/${id}/file`);
    expect(res.status).toBe(410);
    expect(res.body.error.code).toBe('DOWNLOAD_CANCELLED');
  });

  it('does not publish a file that finished at the moment of the cancel', async () => {
    const id = await seedRecord('queued');
    const dir = workDir(id);
    const spy = jest.spyOn(ytdlpRunner, 'downloadForTool').mockImplementation(async () => {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(SAMPLE, path.join(dir, 'media.mp4'));
      await cancel(id); // the visitor presses Cancel just as yt-dlp finishes
      return { filePath: path.join(dir, 'media.mp4'), ext: '.mp4' };
    });
    await processToolDownload({ data: { id } });
    spy.mockRestore();

    expect((await status(id)).body.state).toBe('cancelled');
    expect(await getStorageDriver().exists(`tool-downloads/${id}/file.mp4`)).toBe(false);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('removes a file that was stored in the instant before the cancel landed', async () => {
    const id = await seedRecord('queued');
    const dir = workDir(id);
    const driver = getStorageDriver();
    const realSave = driver.saveFromPath.bind(driver);
    const saveSpy = jest.spyOn(driver, 'saveFromPath').mockImplementation(async (key, src) => {
      await realSave(key, src);
      await cancel(id); // cancelled while the file was being stored
    });
    const spy = jest.spyOn(ytdlpRunner, 'downloadForTool').mockImplementation(async () => {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(SAMPLE, path.join(dir, 'media.mp4'));
      return { filePath: path.join(dir, 'media.mp4'), ext: '.mp4' };
    });
    await processToolDownload({ data: { id } });
    spy.mockRestore();
    saveSpy.mockRestore();

    expect((await status(id)).body.state).toBe('cancelled');
    expect(await driver.exists(`tool-downloads/${id}/file.mp4`)).toBe(true); // stored...
    await sweep({ now: Date.now() + 1000 }); // ...and removed by the next sweep, not kept for 30 minutes
    expect(await driver.exists(`tool-downloads/${id}/file.mp4`)).toBe(false);
  });
});
