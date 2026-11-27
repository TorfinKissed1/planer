// Отклики на биржах: сколько стоил каждый и чем закончился.
import { store, save, uid } from '../store.js';
import { RESULTS, monthReport, monthsWithData, monthLabel, monthOf, todayIso } from '../model.js';
import {
  esc, money, parseMoney, applyInput, isIsoDate, DATE_LIMITS, options, sourceOptions, percent, toast,
} from '../ui.js';

const view = { month: monthOf(todayIso()), date: todayIso(), source: '' };
let root;
let bound = false;

export function render(target) {
  root = target;
  root.dataset.page = 'responses';
  const sources = store.data.sources;
  if (!sources.includes(view.source)) view.source = sources[0] || '';

  root.innerHTML = `
    <section class="summary" data-summary></section>
    <nav class="months" data-months></nav>
    <form class="quick-add" data-form="response">
      <input class="field quick-add__date" type="date" name="date" value="${view.date}" ${DATE_LIMITS} required>
      <select class="field field--select quick-add__source" name="source">${sourceOptions(sources, view.source)}</select>
      <input class="field quick-add__title" name="title" maxlength="300" placeholder="На какой заказ откликнулся" required>
      <input class="field quick-add__cost" name="cost" inputmode="decimal" placeholder="Стоимость, ₽">
      <button class="button button--primary" type="submit">Добавить отклик</button>
    </form>
    <div class="table-card">
      <table class="table responses">
        <colgroup>
          <col class="responses__col-date"><col class="responses__col-source"><col>
          <col class="responses__col-cost"><col class="responses__col-result"><col class="responses__col-project">
          <col class="responses__col-delete">
        </colgroup>
        <thead>
          <tr><th>Дата</th><th>Площадка</th><th>Заказ</th><th class="table__num">Стоимость</th><th>Итог</th><th>Проект</th><th></th></tr>
        </thead>
        <tbody data-rows></tbody>
        <tfoot data-foot></tfoot>
      </table>
    </div>`;
  renderMonth();
  if (!bound) bind();
  bound = true;
}

const monthResponses = () => store.data.responses
  .filter((r) => monthOf(r.date) === view.month)
  .sort((a, b) => b.date.localeCompare(a.date));

function renderMonth() {
  root.querySelector('[data-months]').innerHTML = monthsWithData(store.data)
    .map((m) => `<button class="months__item${m === view.month ? ' months__item--active' : ''}" type="button"
      data-month="${m}">${monthLabel(m)}</button>`)
    .join('');
  const list = monthResponses();
  root.querySelector('[data-rows]').innerHTML = list.length
    ? list.map(rowHtml).join('')
    : `<tr><td class="table__empty" colspan="7">За ${monthLabel(view.month)} откликов нет</td></tr>`;
  refresh();
}

function projectCell(r) {
  const project = r.projectId && store.data.projects.find((p) => p.id === r.projectId);
  if (project) {
    return `<a class="project-link" href="#/projects?open=${project.id}">${esc(project.name || 'без названия')}</a>`;
  }
  if (r.result === 'lost') return '<span class="table__num--muted">–</span>';
  return '<button class="button button--small button--ghost" type="button" data-action="to-project">В проекты</button>';
}

function rowHtml(r) {
  const results = RESULTS.map((x) => ({ value: x.id, label: x.label }));
  return `
    <tr data-id="${r.id}">
      <td><input class="cell cell--date" type="date" value="${r.date}" ${DATE_LIMITS} data-field="date" required></td>
      <td><select class="cell cell--select" data-field="source">${sourceOptions(store.data.sources, r.source)}</select></td>
      <td><input class="cell" type="text" value="${esc(r.title)}" maxlength="300" placeholder="Заказ" data-field="title"></td>
      <td><input class="cell cell--money" type="text" inputmode="decimal" value="${r.cost || ''}" placeholder="0" data-field="cost"></td>
      <td><select class="status status--${r.result}" data-field="result">${options(results, r.result)}</select></td>
      <td>${projectCell(r)}</td>
      <td><button class="icon-button" type="button" data-action="delete" aria-label="Удалить отклик">×</button></td>
    </tr>`;
}

function refresh() {
  const r = monthReport(store.data, view.month);
  const list = monthResponses();
  const cards = [
    ['Откликов', String(r.responses), monthLabel(view.month)],
    ['Потрачено', money(r.spent), r.responses ? `в среднем ${money(Math.round(r.spent / r.responses))} за отклик` : 'пока ничего'],
    ['Взял в работу', String(r.won), `конверсия ${percent(r.conversion)}`],
    ['Цена клиента', r.costPerClient === null ? '–' : money(r.costPerClient), 'потрачено на отклики / взятые заказы'],
  ];
  root.querySelector('[data-summary]').innerHTML = cards
    .map(([label, value, note]) => `
      <div class="stat">
        <span class="stat__label">${label}</span>
        <span class="stat__value">${value}</span>
        <span class="stat__note">${esc(note)}</span>
      </div>`)
    .join('');
  root.querySelector('[data-foot]').innerHTML = `
    <tr>
      <td colspan="3" class="table__foot-label">Итого · ${list.length}</td>
      <td class="table__num table__num--strong">${money(r.spent)}</td>
      <td colspan="3"></td>
    </tr>`;
}

const findResponse = (id) => store.data.responses.find((r) => r.id === id);

function addResponse(form) {
  const cost = parseMoney(form.elements.cost.value);
  if (cost === null) {
    form.elements.cost.classList.add('field--error');
    form.elements.cost.focus();
    toast('Укажите стоимость отклика цифрами', 'error');
    return;
  }
  const fields = new FormData(form);
  const response = {
    id: uid(),
    date: isIsoDate(fields.get('date')) ? fields.get('date') : todayIso(),
    // Если в настройках удалили все источники, списка нет и FormData вернёт null.
    source: fields.get('source') ?? '',
    title: fields.get('title').trim(),
    cost,
    result: 'wait',
    projectId: null,
  };
  store.data.responses.push(response);
  Object.assign(view, { date: response.date, source: response.source, month: monthOf(response.date) });
  save();
  form.elements.title.value = '';
  form.elements.cost.value = '';
  renderMonth();
  form.elements.title.focus();
}

function toProject(r) {
  const project = {
    id: uid(), date: todayIso(), name: r.title, source: r.source, price: 0,
    status: 'order', note: '', extras: [], payments: [],
  };
  store.data.projects.unshift(project);
  r.projectId = project.id;
  r.result = 'won';
  save();
  location.hash = `#/projects?open=${project.id}`;
}

function updateField(input, final = false) {
  const r = findResponse(input.closest('[data-id]').dataset.id);
  const field = input.dataset.field;
  if (!applyInput(input, r, field, final)) return;
  save();
  // Дата могла увести отклик в другой месяц: перерисовываем список месяца.
  if (field === 'date') return renderMonth();
  if (field === 'result') {
    input.className = `status status--${r.result}`;
    input.closest('tr').children[5].innerHTML = projectCell(r);
  }
  refresh();
}

function bind() {
  const active = () => root.dataset.page === 'responses';
  root.addEventListener('click', (event) => {
    if (!active()) return;
    const monthButton = event.target.closest('[data-month]');
    if (monthButton) {
      view.month = monthButton.dataset.month;
      return renderMonth();
    }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const r = findResponse(button.closest('[data-id]').dataset.id);
    if (button.dataset.action === 'to-project') return toProject(r);
    if (button.dataset.action === 'delete' && confirm(`Удалить отклик «${r.title || 'без названия'}»?`)) {
      store.data.responses = store.data.responses.filter((x) => x.id !== r.id);
      save();
      renderMonth();
    }
  });
  root.addEventListener('input', (event) => {
    const t = event.target;
    if (!active()) return;
    t.classList.remove('field--error');
    if (t.dataset.field && t.type === 'text') updateField(t);
  });
  root.addEventListener('change', (event) => {
    const t = event.target;
    const settled = t.type === 'date' || t.tagName === 'SELECT' || t.classList.contains('cell--money');
    if (active() && t.dataset.field && settled) updateField(t, true);
  });
  root.addEventListener('submit', (event) => {
    if (!active()) return;
    event.preventDefault();
    addResponse(event.target);
  });
}
