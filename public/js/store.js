// Данные в памяти страницы и их сохранение на локальный сервер.
import { toast } from './ui.js';

const SAVE_DELAY = 400;
const RETRY_DELAY = 5000;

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

const put = (body) => fetch('/api/data', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// Сервер перезапускают ярлыком, связь пропадает: правка не должна остаться только в памяти страницы.
function retryLater() {
  if (!timer) timer = setTimeout(flush, RETRY_DELAY);
}

async function flush() {
  timer = null;
  if (saving) {
    again = true;
    return;
  }
  saving = true;
  setStatus('saving', 'Сохраняю…');
  try {
    const res = await put({ rev, data: store.data });
    if (res.status === 409) {
      clearTimeout(timer);
      timer = null;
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
      if (res.status >= 500) retryLater();
      return;
    }
    rev = body.rev;
    // Пока шёл запрос, могли прийти новые правки: они ждут своего таймера, и до них статус не «Сохранено».
    if (!again && !timer) {
      dirty = false;
      setStatus('saved', 'Сохранено');
    }
  } catch {
    setStatus('error', 'Нет связи с сервером, повторю');
    retryLater();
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

/**
 * Полная замена данных (импорт). Ревизию берём свежую с сервера, чтобы импорт
 * не упёрся в 409; сервер перед записью сам кладёт отдельную копию текущих данных.
 */
export async function replaceAll(data) {
  clearTimeout(timer);
  timer = null;
  const current = await (await fetch('/api/data')).json();
  const res = await put({ rev: current.rev, data, reason: 'import' });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  dirty = false;
  await reloadFromServer();
}

export const uid = () => crypto.randomUUID();

window.addEventListener('beforeunload', (event) => {
  if (dirty) event.preventDefault();
});

// Вернулись на вкладку или в окно, а в другом что-то поменяли: подтягиваем свежее,
// пока своих несохранённых правок нет. Окно рядом с окном видимость не меняет, поэтому слушаем и focus.
async function pullIfChanged() {
  if (document.visibilityState !== 'visible' || dirty || saving) return;
  try {
    const res = await fetch('/api/data');
    const body = await res.json();
    if (body.rev !== rev && !dirty && !saving) await reloadFromServer();
  } catch {
    setStatus('error', 'Нет связи с сервером');
  }
}

document.addEventListener('visibilitychange', pullIfChanged);
window.addEventListener('focus', pullIfChanged);
