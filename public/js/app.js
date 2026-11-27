// Точка входа: загрузка данных и переключение страниц по адресу после #.
import { load, onReload } from './store.js';
import { toast } from './ui.js';
import * as projects from './pages/projects.js';
import * as responses from './pages/responses.js';
import * as stats from './pages/stats.js';
import * as settings from './pages/settings.js';

const PAGES = { projects, responses, stats, settings };
const root = document.getElementById('app');

// Адрес вида #/projects?open=<id>: страница и её параметры.
function parseHash() {
  const [route, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const name = PAGES[route] ? route : 'projects';
  return { name, params: Object.fromEntries(new URLSearchParams(query)) };
}

function renderPage() {
  const { name, params } = parseHash();
  document.querySelectorAll('.nav__link').forEach((link) => {
    link.classList.toggle('nav__link--active', link.dataset.route === name);
  });
  PAGES[name].render(root, params);
}

async function start() {
  try {
    await load();
  } catch {
    root.innerHTML = '<p class="fatal">Сервер планера не отвечает. Запустите его ярлыком на рабочем столе или командой npm start.</p>';
    return;
  }
  window.addEventListener('hashchange', renderPage);
  onReload(() => {
    renderPage();
    toast('Данные обновлены');
  });
  renderPage();
}

start();
