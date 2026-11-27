// Локальный сервер планера: раздаёт страницы из public/ и хранит данные в одном JSON-файле.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normalize, ValidationError } from './lib/schema.js';
import { emptyData } from './public/js/model.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const MAX_BODY = 5 * 1024 * 1024;
const BACKUPS_KEPT = 30;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

function loadData(file) {
  if (!fs.existsSync(file)) return emptyData();
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rev = Number.isInteger(raw.rev) ? raw.rev : 0;
  return { rev, ...normalize(raw) };
}

// Одна копия в день, до первой записи этого дня: если сохранение испортит данные, вчерашние целы.
function backupOnce(file) {
  if (!fs.existsSync(file)) return;
  const dir = path.join(path.dirname(file), 'backups');
  const day = new Date().toISOString().slice(0, 10);
  const target = path.join(dir, `${path.basename(file, '.json')}-${day}.json`);
  if (fs.existsSync(target)) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(file, target);
  const old = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().slice(0, -BACKUPS_KEPT);
  old.forEach((f) => fs.unlinkSync(path.join(dir, f)));
}

// Пишем во временный файл и переименовываем: при сбое посреди записи старый файл остаётся целым.
function saveData(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  backupOnce(file);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  const file = path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 404, { error: 'Не найдено' });
  fs.readFile(file, (err, content) => {
    if (err) return send(res, 404, { error: 'Не найдено' });
    send(res, 200, content, MIME[path.extname(file)] || 'application/octet-stream');
  });
}

export function createPlannerServer({ dataFile, port }) {
  let state = loadData(dataFile);
  // Сайт из интернета может обратиться к localhost через подменённый DNS: пускаем только свои адреса.
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  async function handleSave(req, res) {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) {
      return send(res, 415, { error: 'Нужен JSON' });
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (err) {
      return send(res, err.status || 400, { error: err.status ? 'Слишком большой запрос' : 'Битый JSON' });
    }
    if (body?.rev !== state.rev) return send(res, 409, { error: 'Данные изменились в другой вкладке', rev: state.rev });
    let clean;
    try {
      clean = normalize(body.data);
    } catch (err) {
      if (err instanceof ValidationError) return send(res, 422, { error: err.message });
      throw err;
    }
    const next = { rev: state.rev + 1, ...clean };
    saveData(dataFile, next);
    state = next;
    send(res, 200, { rev: state.rev });
  }

  const server = http.createServer(async (req, res) => {
    if (!allowedHosts.has(req.headers.host)) return send(res, 403, { error: 'Чужой адрес' });
    try {
      if (req.url === '/api/data' && req.method === 'GET') return send(res, 200, state);
      if (req.url === '/api/data' && req.method === 'PUT') return await handleSave(req, res);
      if (req.url.startsWith('/api/')) return send(res, 404, { error: 'Не найдено' });
      if (req.method !== 'GET') return send(res, 405, { error: 'Метод не поддерживается' });
      serveStatic(req, res);
    } catch (err) {
      console.error(err);
      send(res, 500, { error: 'Не удалось сохранить, попробуйте позже' });
    }
  });
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 4321;
  const dataFile = path.resolve(ROOT, process.env.PLANNER_DATA || 'data/planner.json');
  let server;
  try {
    server = createPlannerServer({ dataFile, port });
  } catch (err) {
    // Битый файл не перезаписываем пустыми данными: пусть человек восстановит его из data/backups.
    console.error(`Не удалось прочитать ${dataFile}: ${err.message}`);
    console.error('Восстановите файл из папки data/backups и запустите снова.');
    process.exit(1);
  }
  server.listen(port, '127.0.0.1', () => console.log(`Планер: http://127.0.0.1:${port}  данные: ${dataFile}`));
}
