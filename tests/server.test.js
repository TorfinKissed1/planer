import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createPlannerServer } from '../server.js';

let dir;
let dataFile;
let server;
let base;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planer-test-'));
  dataFile = path.join(dir, 'planner.json');
  server = createPlannerServer({ dataFile, port: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  // Порт выбирает система, поэтому сервер для теста пересоздаём с известным портом.
  server.close();
  server = createPlannerServer({ dataFile, port });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${port}`;
});

after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const goodData = () => ({
  sources: ['Профи.ру', 'Повторный клиент'],
  projects: [{
    id: 'p1', date: '2026-11-10', name: '  кофе  ', source: 'Профи.ру', price: 32000, status: 'closed', note: '',
    extras: [{ id: 'e1', title: 'Баннер', price: 1500, date: '2026-11-12' }],
    payments: [{ id: 'x1', amount: 33500, date: '2026-11-20', note: 'карта' }],
  }],
  responses: [{ id: 'r1', date: '2026-11-09', source: 'Профи.ру', title: 'кофейня', cost: 500, result: 'won', projectId: 'p1' }],
});

const put = (body, headers = {}) => fetch(`${base}/api/data`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

test('без файла отдаёт пустые данные с источниками по умолчанию', async () => {
  const res = await fetch(`${base}/api/data`);
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.rev, 0);
  assert.deepEqual(data.projects, []);
  assert.ok(data.sources.includes('Профи.ру'));
});

test('сохраняет в файл, обрезает пробелы и повышает ревизию', async () => {
  const res = await put({ rev: 0, data: goodData() });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { rev: 1 });
  const onDisk = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(onDisk.rev, 1);
  assert.equal(onDisk.projects[0].name, 'кофе');
  assert.equal(onDisk.responses[0].cost, 500);
});

test('старая ревизия получает 409 и данные не меняются', async () => {
  const stale = goodData();
  stale.projects[0].name = 'перезапись';
  const res = await put({ rev: 0, data: stale });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).rev, 1);
  assert.equal(JSON.parse(fs.readFileSync(dataFile, 'utf8')).projects[0].name, 'кофе');
});

test('плохие данные отклоняются с путём до поля', async () => {
  const cases = [
    [(d) => { d.projects[0].status = 'paid'; }, 'projects[0].status'],
    [(d) => { d.projects[0].price = -5; }, 'projects[0].price'],
    [(d) => { d.projects[0].date = '2026-02-30'; }, 'projects[0].date'],
    [(d) => { d.responses[0].cost = '500'; }, 'responses[0].cost'],
    [(d) => { d.projects[0].extras[0].id = '../x'; }, 'projects[0].extras[0].id'],
    [(d) => { d.projects.push({ ...d.projects[0] }); }, 'projects[1].id'],
  ];
  for (const [spoil, field] of cases) {
    const data = goodData();
    spoil(data);
    const res = await put({ rev: 1, data });
    assert.equal(res.status, 422, field);
    assert.match((await res.json()).error, new RegExp(field.replace(/[[\].]/g, '\\$&')));
  }
});

// fetch не даёт подменить Host, поэтому запрос с чужим адресом идёт через http.request.
function getWithHost(host) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${base}/api/data`, { headers: { Host: host } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end();
  });
}

test('чужой Host и не-JSON отклоняются', async () => {
  assert.equal(await getWithHost('evil.example'), 403);
  assert.equal(await getWithHost(new URL(base).host), 200);
  const form = await fetch(`${base}/api/data`, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(form.status, 415);
});

const readBackup = (name) => JSON.parse(fs.readFileSync(path.join(dir, 'backups', name), 'utf8'));

test('дневная копия хранит данные до записи, импорт кладёт свою копию', async () => {
  const second = goodData();
  second.projects[0].name = 'вторая версия';
  assert.equal((await put({ rev: 1, data: second })).status, 200);
  let backups = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(backups.length, 1);
  assert.match(backups[0], /^planner-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(readBackup(backups[0]).projects[0].name, 'кофе', 'в копии то, что было до записи');

  const third = goodData();
  third.projects[0].name = 'обычная правка';
  assert.equal((await put({ rev: 2, data: third })).status, 200);
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).length, 1, 'вторая запись дня копию не плодит');

  const imported = goodData();
  imported.projects[0].name = 'из файла';
  assert.equal((await put({ rev: 3, data: imported, reason: 'import' })).status, 200);
  backups = fs.readdirSync(path.join(dir, 'backups'));
  const importCopy = backups.find((f) => f.includes('-import-'));
  assert.ok(importCopy, 'перед импортом своя копия, даже если дневная уже есть');
  assert.equal(readBackup(importCopy).projects[0].name, 'обычная правка');
});

test('слишком большой запрос получает 413, а не обрыв', async () => {
  const res = await fetch(`${base}/api/data`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: `{"pad":"${'x'.repeat(6 * 1024 * 1024)}"}`,
  });
  assert.equal(res.status, 413);
});

test('статика отдаётся, выход за папку public нет', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const escape = await fetch(`${base}/..%2fserver.js`);
  assert.equal(escape.status, 404);
});
