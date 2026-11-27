// Настройки: список источников, выгрузка и загрузка резервной копии.
import { store, save, replaceAll } from '../store.js';
import { todayIso } from '../model.js';
import { esc, toast, download } from '../ui.js';

let root;
let bound = false;

export function render(target) {
  root = target;
  root.dataset.page = 'settings';
  const usage = (source) => store.data.projects.filter((p) => p.source === source).length
    + store.data.responses.filter((r) => r.source === source).length;

  root.innerHTML = `
    <div class="columns">
      <section class="panel columns__item">
        <h2 class="panel__title">Источники заказов</h2>
        <div class="sources">
          ${store.data.sources.map((s, i) => `
            <div class="line" data-index="${i}">
              <input class="cell line__text" type="text" value="${esc(s)}" maxlength="100" data-source>
              <span class="sources__usage">${usage(s) || ''}</span>
              <button class="icon-button" type="button" data-action="delete-source" aria-label="Удалить источник">×</button>
            </div>`).join('')}
        </div>
        <form class="line line--new" data-form="source">
          <input class="field line__text" name="source" maxlength="100" placeholder="Новый источник" required>
          <button class="button button--small" type="submit">Добавить</button>
        </form>
        <p class="panel__hint">Переименование меняет источник и в старых записях. Цифра справа: сколько проектов и откликов с ним.</p>
      </section>
      <section class="panel columns__item">
        <h2 class="panel__title">Резервная копия</h2>
        <p class="panel__hint">Данные лежат в папке data рядом с планером. Копия за каждый день работы хранится в data/backups, последние 30.</p>
        <div class="actions">
          <button class="button button--primary" type="button" data-action="export">Скачать копию</button>
          <label class="button button--ghost">
            Загрузить из файла
            <input class="visually-hidden" type="file" accept="application/json,.json" data-import>
          </label>
        </div>
      </section>
    </div>`;
  if (!bound) bind();
  bound = true;
}

function renameSource(input) {
  const index = Number(input.closest('[data-index]').dataset.index);
  const before = store.data.sources[index];
  const after = input.value.trim();
  if (!after || (after !== before && store.data.sources.includes(after))) {
    toast(after ? 'Такой источник уже есть' : 'Название не может быть пустым', 'error');
    input.value = before;
    return;
  }
  store.data.sources[index] = after;
  store.data.projects.forEach((p) => { if (p.source === before) p.source = after; });
  store.data.responses.forEach((r) => { if (r.source === before) r.source = after; });
  save();
}

async function importFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast('Файл не похож на копию планера', 'error');
    return;
  }
  if (!confirm('Заменить все текущие данные содержимым файла? Сегодняшняя резервная копия останется в data/backups.')) return;
  try {
    await replaceAll({ sources: data.sources, projects: data.projects, responses: data.responses });
    toast('Данные загружены');
  } catch (err) {
    toast(`Не загрузилось: ${err.message}`, 'error');
  }
}

function bind() {
  const active = () => root.dataset.page === 'settings';
  root.addEventListener('change', (event) => {
    if (!active()) return;
    if (event.target.matches('[data-source]')) renameSource(event.target);
    if (event.target.matches('[data-import]') && event.target.files[0]) importFile(event.target.files[0]);
  });
  root.addEventListener('click', (event) => {
    const button = active() && event.target.closest('[data-action]');
    if (!button) return;
    if (button.dataset.action === 'export') {
      download(`planer-${todayIso()}.json`, JSON.stringify(store.data, null, 2), 'application/json');
      return;
    }
    const index = Number(button.closest('[data-index]').dataset.index);
    const source = store.data.sources[index];
    if (!confirm(`Убрать источник «${source}» из списка? Старые записи с ним останутся.`)) return;
    store.data.sources.splice(index, 1);
    save();
    render(root);
  });
  root.addEventListener('submit', (event) => {
    if (!active()) return;
    event.preventDefault();
    const name = event.target.elements.source.value.trim();
    if (store.data.sources.includes(name)) return toast('Такой источник уже есть', 'error');
    store.data.sources.push(name);
    save();
    render(root);
    root.querySelector('[data-form="source"] input').focus();
  });
}
