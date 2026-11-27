// Данные в памяти страницы и их сохранение на локальный сервер.
import { toast } from './ui.js';

const SAVE_DELAY = 400;

let rev = 0;
let timer = null;
let saving = false;
let again = false;
let dirty = false;
const reloadListeners = new Set();

export const store = { data: null };

function setStatus(kind, text) {
  const el = document.querySelector('[data-save-status]');
  el.textContent = text;
  el.className = `save-status header__status save-status--${kind}`;
}

export async function load() {
  const res = await fetch('/api/data');
  if (!res.ok) throw new Error(`Сервер ответил ${res.status}`);
  const body = await res.json();
  rev = body.rev;
  store.data = { sources: body.sources, projects: body.projects, responses: body.responses };
  setStatus('saved', 'Сохранено');
}

export const onReload = (fn) => reloadListeners.add(fn);

async function reloadFromServer() {
  await load();
  reloadListeners.forEach((fn) => fn());
}

async function flush() {
  if (saving) {
    again = true;
    return;
  }
  saving = true;
  setStatus('saving', 'Сохраняю…');
  try {
    const res = await fetch('/api/data', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev, data: store.data }),
    });
    if (res.status === 409) {
      dirty = false;
      again = false;
      toast('Данные поменялись в другой вкладке, показываю свежие', 'error');
      await reloadFromServer();
      return;
    }
    const body = await res.json();
    if (!res.ok) {
      setStatus('error', 'Не сохранено');
      toast(`Не сохранено: ${body.error}`, 'error');
      return;
    }
    rev = body.rev;
    if (!again) {
      dirty = false;
      setStatus('saved', 'Сохранено');
    }
  } catch {
    setStatus('error', 'Нет связи с сервером');
  } finally {
    saving = false;
    if (again) {
      again = false;
      flush();
    }
  }
}

/** Отложенное сохранение: серия правок подряд уходит на сервер одним запросом. */
export function save() {
  dirty = true;
  setStatus('saving', 'Сохраняю…');
  clearTimeout(timer);
  timer = setTimeout(flush, SAVE_DELAY);
}

/** Полная замена данных (импорт). Сервер проверит их так же, как обычное сохранение. */
export async function replaceAll(data) {
  const res = await fetch('/api/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rev, data }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  await reloadFromServer();
}

export const uid = () => crypto.randomUUID();

window.addEventListener('beforeunload', (event) => {
  if (dirty) event.preventDefault();
});

// Вернулись на вкладку, а в другой что-то поменяли: подтягиваем свежее, пока своих несохранённых правок нет.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || dirty || saving) return;
  try {
    const res = await fetch('/api/data');
    const body = await res.json();
    if (body.rev !== rev && !dirty) await reloadFromServer();
  } catch {
    setStatus('error', 'Нет связи с сервером');
  }
});
