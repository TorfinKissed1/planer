// Главная: проекты, доработки и оплаты по каждому, итоги месяца сверху.
import { store, save, uid } from '../store.js';
import {
  STATUSES, projectTotal, extrasTotal, paidTotal, projectDebt,
  monthReport, monthsWithData, monthLabel, monthOf, todayIso, debtors,
} from '../model.js';
import {
  esc, money, number, formatDate, parseMoney, isIsoDate, applyInput, DATE_LIMITS, options, sourceOptions, plural, toast,
} from '../ui.js';

const COLUMNS = 12;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Фильтры и раскрытые строки живут, пока открыта вкладка браузера: вернулся со статистики, всё на месте.
const view = { search: '', status: 'all', month: 'all', open: new Set() };

let root;
let bound = false;
// Панель анимируется только в момент раскрытия, а не при каждой перерисовке таблицы.
let justOpened = null;

export function render(target, params = {}) {
  root = target;
  if (params.open) {
    view.open.add(params.open);
    Object.assign(view, { search: '', status: 'all', month: 'all' });
    // Убираем параметр из адреса, иначе каждая перерисовка снова сбросит фильтры.
    history.replaceState(null, '', '#/projects');
  }
  const months = monthsWithData(store.data);
  const statusItems = [
    { value: 'all', label: 'Все статусы' },
    ...STATUSES.map((s) => ({ value: s.id, label: s.label })),
    { value: 'debt', label: 'С долгом' },
  ];
  const monthItems = [{ value: 'all', label: 'Все месяцы' }, ...months.map((m) => ({ value: m, label: monthLabel(m) }))];

  root.innerHTML = `
    <section class="summary" data-summary></section>
    <div class="toolbar">
      <input class="field toolbar__search" type="search" placeholder="Поиск по проекту или заметке"
        value="${esc(view.search)}" data-filter="search">
      <select class="field field--select" data-filter="status">${options(statusItems, view.status)}</select>
      <select class="field field--select" data-filter="month">${options(monthItems, view.month)}</select>
      <button class="button button--primary toolbar__add" type="button" data-action="add-project">+ Проект</button>
    </div>
    <div class="table-card">
      <table class="table projects">
        <colgroup>
          <col class="projects__col-toggle"><col class="projects__col-date"><col class="projects__col-name">
          <col class="projects__col-source"><col class="projects__col-money"><col class="projects__col-money">
          <col class="projects__col-total"><col class="projects__col-status"><col class="projects__col-money">
          <col class="projects__col-money"><col class="projects__col-note"><col class="projects__col-toggle">
        </colgroup>
        <thead>
          <tr>
            <th></th><th>Дата</th><th>Проект</th><th>Источник</th>
            <th class="table__num">Цена</th><th class="table__num">Доработки</th>
            <th class="table__num" title="Цена проекта и все доработки">Общая стоимость</th>
            <th>Статус</th><th class="table__num">Получено</th><th class="table__num">Долг</th><th>Заметка</th><th></th>
          </tr>
        </thead>
        <tbody data-rows></tbody>
        <tfoot data-foot></tfoot>
      </table>
    </div>
    <dialog class="pay" data-pay></dialog>`;

  root.dataset.page = 'projects';
  // Esc закрывает dialog мгновенно; перехватываем, чтобы окно уходило той же анимацией, что и по «Отмене».
  root.querySelector('[data-pay]').addEventListener('cancel', (event) => {
    event.preventDefault();
    closePay();
  });
  renderRows();
  if (!bound) bind();
  bound = true;
}

function visibleProjects() {
  const query = view.search.trim().toLowerCase();
  return store.data.projects
    .filter((p) => {
      if (view.month !== 'all' && monthOf(p.date) !== view.month) return false;
      if (view.status === 'debt' && projectDebt(p) <= 0) return false;
      if (!['all', 'debt'].includes(view.status) && p.status !== view.status) return false;
      return !query || p.name.toLowerCase().includes(query) || p.note.toLowerCase().includes(query);
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

const findProject = (id) => store.data.projects.find((p) => p.id === id);

function renderRows() {
  const list = visibleProjects();
  const body = root.querySelector('[data-rows]');
  body.innerHTML = list.length
    ? list.map((p) => rowHtml(p) + (view.open.has(p.id) ? detailsHtml(p) : '')).join('')
    : `<tr><td class="table__empty" colspan="${COLUMNS}">Проектов нет. Нажмите «+ Проект».</td></tr>`;
  refresh();
}

function rowHtml(p) {
  const open = view.open.has(p.id);
  const statusItems = STATUSES.map((s) => ({ value: s.id, label: s.label }));
  return `
    <tr class="projects__row${open ? ' projects__row--open' : ''}" data-id="${p.id}">
      <td><button class="toggle${open ? ' toggle--open' : ''}" type="button" data-action="toggle"
        aria-label="Доработки и оплаты" aria-expanded="${open}"></button></td>
      <td><input class="cell cell--date" type="date" value="${p.date}" ${DATE_LIMITS} data-field="date" required></td>
      <td><input class="cell cell--name" type="text" value="${esc(p.name)}" maxlength="200"
        placeholder="Название проекта" data-field="name"></td>
      <td><select class="cell cell--select" data-field="source">${sourceOptions(store.data.sources, p.source)}</select></td>
      <td><input class="cell cell--money" type="text" inputmode="decimal" value="${p.price || ''}"
        placeholder="0" data-field="price"></td>
      <td class="table__num table__num--muted"><button class="link-button" type="button" data-action="toggle"
        data-cell="extras"></button></td>
      <td class="table__num table__num--strong" data-cell="total"></td>
      <td>
        <div class="projects__status">
          <select class="status status--${p.status}" data-field="status">${options(statusItems, p.status)}</select>
          <button class="pay-button" type="button" data-action="pay-open" title="Внести оплату"
            aria-label="Внести оплату">+ ₽</button>
        </div>
      </td>
      <td class="table__num" data-cell="paid"></td>
      <td class="table__num" data-cell="debt"></td>
      <td><input class="cell" type="text" value="${esc(p.note)}" maxlength="2000" placeholder="–" data-field="note"></td>
      <td><button class="icon-button" type="button" data-action="delete-project" aria-label="Удалить проект">×</button></td>
    </tr>`;
}

function lineInputs(kind, item) {
  const isExtra = kind === 'extra';
  const textField = isExtra ? 'title' : 'note';
  const sumField = isExtra ? 'price' : 'amount';
  return `
    <div class="line" data-${kind}="${item.id}">
      <input class="cell cell--date" type="date" value="${item.date}" ${DATE_LIMITS} data-${kind}-field="date" required>
      <input class="cell line__text" type="text" value="${esc(item[textField])}" maxlength="300"
        placeholder="${isExtra ? 'Что сделал' : 'Комментарий'}" data-${kind}-field="${textField}">
      <input class="cell cell--money line__sum" type="text" inputmode="decimal" value="${item[sumField] || ''}"
        placeholder="0" data-${kind}-field="${sumField}">
      <button class="icon-button" type="button" data-action="delete-${kind}" aria-label="Удалить">×</button>
    </div>`;
}

function detailsHtml(p) {
  const extras = p.extras.map((e) => lineInputs('extra', e)).join('') || '<p class="details__empty">Доработок пока нет</p>';
  const payments = p.payments.map((x) => lineInputs('payment', x)).join('') || '<p class="details__empty">Оплат пока нет</p>';
  return `
    <tr class="details" data-details="${p.id}">
      <td colspan="${COLUMNS}">
        <div class="details__panel${p.id === justOpened ? ' details__panel--enter' : ''}">
          <section class="details__block">
            <h3 class="details__title">Доработки</h3>
            <div class="details__list">${extras}</div>
            <form class="line line--new" data-form="extra">
              <input class="field line__text" name="title" maxlength="300" placeholder="Новая доработка" required>
              <input class="field line__sum" name="sum" inputmode="decimal" placeholder="Цена">
              <button class="button button--small" type="submit">Добавить</button>
            </form>
          </section>
          <section class="details__block">
            <h3 class="details__title">Оплаты</h3>
            <div class="details__list">${payments}</div>
            <form class="line line--new" data-form="payment">
              <input class="field line__text" name="note" maxlength="300" placeholder="Комментарий: аванс, остаток">
              <input class="field line__sum" name="sum" inputmode="decimal" placeholder="Сумма" required>
              <button class="button button--small" type="submit">Добавить</button>
              <button class="button button--small button--ghost" type="button" data-action="pay-rest">Весь остаток</button>
            </form>
          </section>
          <section class="details__block details__block--sum" data-breakdown></section>
        </div>
      </td>
    </tr>`;
}

function breakdownHtml(p) {
  const rows = [
    ['Цена проекта', money(p.price)],
    ['Доработки', `+ ${money(extrasTotal(p))}`],
    ['Итого', money(projectTotal(p))],
    ['Получено', money(paidTotal(p))],
    ['Долг', money(projectDebt(p))],
  ];
  return `<h3 class="details__title">Расчёт</h3>${rows
    .map(([label, value]) => `<div class="breakdown__row"><span>${label}</span><span>${value}</span></div>`)
    .join('')}`;
}

/** Пересчёт сумм без перерисовки полей: курсор остаётся там, где человек печатает. */
function refresh() {
  const rows = [...root.querySelectorAll('.projects__row')];
  // Подвал считает строки, которые сейчас на экране, даже если правка вывела строку из фильтра.
  const shown = rows.map((row) => findProject(row.dataset.id));
  for (const row of rows) {
    const p = findProject(row.dataset.id);
    const extras = extrasTotal(p);
    row.querySelector('[data-cell="extras"]').textContent = extras ? `+ ${number(extras)}` : `+ доработка`;
    row.querySelector('[data-cell="total"]').textContent = number(projectTotal(p));
    row.querySelector('[data-cell="paid"]').textContent = number(paidTotal(p));
    const debt = projectDebt(p);
    const debtCell = row.querySelector('[data-cell="debt"]');
    debtCell.textContent = debt ? number(debt) : '–';
    debtCell.classList.toggle('table__num--debt', debt > 0);
    row.querySelector('.pay-button').classList.toggle('pay-button--settled', debt <= 0);
  }
  for (const box of root.querySelectorAll('[data-breakdown]')) {
    box.innerHTML = breakdownHtml(findProject(box.closest('[data-details]').dataset.details));
  }
  // Отказы не входят в сумму цен: этих денег не будет, а полученное по ним считается.
  const live = shown.filter((p) => p.status !== 'declined');
  const total = (fn, list = live) => list.reduce((acc, p) => acc + fn(p), 0);
  root.querySelector('[data-foot]').innerHTML = `
    <tr>
      <td colspan="4" class="table__foot-label">Итого · ${shown.length}</td>
      <td class="table__num">${number(total((p) => p.price))}</td>
      <td class="table__num">${number(total(extrasTotal))}</td>
      <td class="table__num table__num--strong">${money(total(projectTotal))}</td>
      <td></td>
      <td class="table__num table__num--strong">${money(total(paidTotal, shown))}</td>
      <td class="table__num table__num--debt">${money(total(projectDebt))}</td>
      <td colspan="2"></td>
    </tr>`;
  renderSummary();
}

function renderSummary() {
  const month = view.month === 'all' ? monthOf(todayIso()) : view.month;
  const r = monthReport(store.data, month);
  const owed = debtors(store.data);
  const owedSum = owed.reduce((acc, d) => acc + d.debt, 0);
  const name = monthLabel(month);
  const cards = [
    [`Получено · ${name}`, money(r.received), `чистыми ${money(r.net)} после откликов`],
    ['Ждём от клиентов', money(owedSum), `${owed.length} ${plural(owed.length, ['проект', 'проекта', 'проектов'])} с долгом`],
    [`Отклики · ${name}`, money(r.spent), `${r.responses} ${plural(r.responses, ['отклик', 'отклика', 'откликов'])}, взял ${r.won}`],
    [`Новые проекты · ${name}`, String(r.projects), `продано на ${money(r.sold)} с доработками`],
  ];
  root.querySelector('[data-summary]').innerHTML = cards
    .map(([label, value, note]) => `
      <div class="stat">
        <span class="stat__label">${esc(label)}</span>
        <span class="stat__value">${value}</span>
        <span class="stat__note">${esc(note)}</span>
      </div>`)
    .join('');
}

function addProject() {
  const project = {
    id: uid(), date: todayIso(), name: '', source: store.data.sources[0] || '', price: 0,
    status: 'order', note: '', extras: [], payments: [],
  };
  store.data.projects.unshift(project);
  Object.assign(view, { search: '', status: 'all', month: 'all' });
  save();
  render(root);
  root.querySelector(`[data-id="${project.id}"] [data-field="name"]`).focus();
}

function deleteProject(p) {
  const title = p.name || 'без названия';
  if (!confirm(`Удалить проект «${title}»? Доработки и оплаты удалятся вместе с ним.`)) return;
  store.data.projects = store.data.projects.filter((x) => x.id !== p.id);
  store.data.responses.forEach((r) => {
    if (r.projectId === p.id) r.projectId = null;
  });
  view.open.delete(p.id);
  save();
  renderRows();
}

function toggle(p) {
  if (!view.open.has(p.id)) {
    view.open.add(p.id);
    justOpened = p.id;
    renderRows();
    justOpened = null;
    return;
  }
  const panel = root.querySelector(`[data-details="${p.id}"] .details__panel`);
  const close = () => {
    view.open.delete(p.id);
    renderRows();
  };
  if (reduceMotion.matches || !panel) return close();
  panel.classList.add('details__panel--closing');
  panel.addEventListener('animationend', close, { once: true });
}

/** Сумма из поля формы. Пустое поле, буквы и запрещённый ноль подсвечивают поле и дают null. */
function readSum(input, message, { allowZero }) {
  const sum = parseMoney(input.value);
  if (input.value.trim() && sum !== null && (allowZero || sum > 0)) return sum;
  input.classList.add('field--error');
  input.focus();
  toast(message, 'error');
  return null;
}

function addLine(p, kind, form) {
  const sum = kind === 'extra'
    ? readSum(form.elements.sum, 'Укажите цену доработки цифрами', { allowZero: true })
    : readSum(form.elements.sum, 'Укажите сумму оплаты цифрами', { allowZero: false });
  if (sum === null) return;
  const fields = new FormData(form);
  const item = kind === 'extra'
    ? { id: uid(), title: fields.get('title').trim(), price: sum, date: todayIso() }
    : { id: uid(), amount: sum, date: todayIso(), note: fields.get('note').trim() };
  (kind === 'extra' ? p.extras : p.payments).push(item);
  save();
  renderRows();
  // Оплата могла вывести проект из фильтра «С долгом», тогда формы на экране уже нет.
  root.querySelector(`[data-details="${p.id}"] [data-form="${kind}"] input`)?.focus();
}

// Окно оплаты из строки: записать аванс можно, не раскрывая проект, и сразу видно, что уже внесено.
function openPay(p) {
  const dialog = root.querySelector('[data-pay]');
  const debt = projectDebt(p);
  const paid = p.payments.length
    ? p.payments.map((x) => `
        <div class="pay__row">
          <span class="pay__date">${formatDate(x.date)}</span>
          <span class="pay__note">${esc(x.note || '–')}</span>
          <span class="pay__amount">${money(x.amount)}</span>
        </div>`).join('')
    : '<p class="pay__empty">Оплат пока нет</p>';
  dialog.dataset.pay = p.id;
  dialog.innerHTML = `
    <form class="pay__form" data-form="pay" novalidate>
      <h2 class="pay__title">Оплата · ${esc(p.name || 'без названия')}</h2>
      <p class="pay__totals">Общая стоимость ${money(projectTotal(p))} · получено ${money(paidTotal(p))} ·
        <span class="pay__debt">долг ${money(debt)}</span></p>
      <div class="pay__list">${paid}</div>
      <div class="pay__fields">
        <input class="field pay__sum" name="sum" inputmode="decimal" placeholder="Сумма" autocomplete="off">
        <input class="field pay__day" name="date" type="date" value="${todayIso()}" ${DATE_LIMITS}>
      </div>
      <input class="field" name="note" maxlength="300" placeholder="Комментарий: аванс, остаток" autocomplete="off">
      <div class="pay__actions">
        ${debt > 0 ? '<button class="button button--ghost pay__rest" type="button" data-action="pay-rest">Весь остаток</button>' : ''}
        <button class="button button--ghost" type="button" data-action="pay-cancel">Отмена</button>
        <button class="button button--primary" type="submit">Внести</button>
      </div>
    </form>`;
  dialog.showModal();
  dialog.querySelector('[name="sum"]').focus();
}

function closePay() {
  const dialog = root.querySelector('[data-pay]');
  if (!dialog.open || dialog.classList.contains('pay--closing')) return;
  if (reduceMotion.matches) return dialog.close();
  dialog.classList.add('pay--closing');
  dialog.addEventListener('animationend', () => {
    dialog.classList.remove('pay--closing');
    dialog.close();
  }, { once: true });
}

function submitPay(form) {
  const p = findProject(form.closest('[data-pay]').dataset.pay);
  // Пока окно было открыто, данные могли перезагрузиться из другой вкладки вместе с удалением проекта.
  if (!p) return closePay();
  const sum = readSum(form.elements.sum, 'Укажите сумму оплаты цифрами', { allowZero: false });
  if (sum === null) return;
  const date = form.elements.date;
  if (!isIsoDate(date.value)) {
    date.classList.add('field--error');
    date.focus();
    toast('Укажите дату оплаты', 'error');
    return;
  }
  p.payments.push({ id: uid(), amount: sum, date: date.value, note: form.elements.note.value.trim() });
  // Первые деньги по заказу это аванс, а закрытие и правки человек ставит сам.
  if (p.status === 'order') p.status = 'prepaid';
  save();
  closePay();
  renderRows();
  const debt = projectDebt(p);
  toast(`Внесено ${money(sum)}. ${debt > 0 ? `Осталось ${money(debt)}` : 'Долга нет'}`);
}

function updateField(input, final = false) {
  const p = findProject(input.closest('[data-id]').dataset.id);
  const field = input.dataset.field;
  if (!applyInput(input, p, field, final)) return;
  save();
  // Статус, дата и источник участвуют в фильтрах: перерисовываем, чтобы список совпадал с фильтром.
  if (['status', 'date', 'source'].includes(field)) renderRows();
  else refresh();
}

function updateLine(input, final = false) {
  const line = input.closest('.line');
  const kind = line.dataset.extra ? 'extra' : 'payment';
  const p = findProject(input.closest('[data-details]').dataset.details);
  const item = (kind === 'extra' ? p.extras : p.payments).find((x) => x.id === line.dataset[kind]);
  if (!applyInput(input, item, input.dataset[`${kind}Field`], final)) return;
  save();
  refresh();
}

function onAction(button) {
  const action = button.dataset.action;
  if (action === 'add-project') return addProject();
  if (action === 'pay-cancel') return closePay();
  const owner = button.closest('[data-id], [data-details], [data-pay]');
  const p = findProject(owner.dataset.id || owner.dataset.details || owner.dataset.pay);
  if (action === 'pay-open') return openPay(p);
  if (action === 'toggle') return toggle(p);
  if (action === 'delete-project') return deleteProject(p);
  if (action === 'pay-rest') {
    const input = button.closest('form').elements.sum;
    input.value = projectDebt(p) || '';
    input.classList.remove('field--error');
    input.focus();
    return;
  }
  if (action === 'delete-extra' || action === 'delete-payment') {
    const kind = action === 'delete-extra' ? 'extra' : 'payment';
    const id = button.closest('.line').dataset[kind];
    if (kind === 'extra') p.extras = p.extras.filter((x) => x.id !== id);
    else p.payments = p.payments.filter((x) => x.id !== id);
    save();
    renderRows();
  }
}

// Обработчики вешаются на общий корень один раз и молчат, пока открыта другая страница.
function bind() {
  const isProjects = () => root.dataset.page === 'projects';
  root.addEventListener('click', (event) => {
    if (!isProjects()) return;
    // Нажатие на затемнение вокруг окна приходит на сам dialog: у формы внутри свои отступы.
    if (event.target.matches('[data-pay]')) return closePay();
    const button = event.target.closest('[data-action]');
    if (button) onAction(button);
  });
  root.addEventListener('input', (event) => {
    const t = event.target;
    if (!isProjects() || t.tagName === 'SELECT') return;
    t.classList.remove('field--error');
    if (t.dataset.filter === 'search') {
      view.search = t.value;
      renderRows();
    } else if (t.dataset.field && t.type !== 'date') updateField(t);
    else if ((t.dataset.extraField || t.dataset.paymentField) && t.type !== 'date') updateLine(t);
  });
  // На change приходят даты и списки, а у сумм это уход из поля: мусор откатывается к сохранённому.
  root.addEventListener('change', (event) => {
    if (!isProjects()) return;
    const t = event.target;
    const settled = t.type === 'date' || t.tagName === 'SELECT' || t.classList.contains('cell--money');
    if (t.dataset.filter === 'status' || t.dataset.filter === 'month') {
      view[t.dataset.filter] = t.value;
      renderRows();
    } else if (t.dataset.field && settled) updateField(t, true);
    else if ((t.dataset.extraField || t.dataset.paymentField) && settled) updateLine(t, true);
  });
  root.addEventListener('submit', (event) => {
    if (!isProjects()) return;
    event.preventDefault();
    const form = event.target;
    if (form.dataset.form === 'pay') return submitPay(form);
    const p = findProject(form.closest('[data-details]').dataset.details);
    addLine(p, form.dataset.form, form);
  });
}
