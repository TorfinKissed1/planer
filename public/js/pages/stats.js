// Отчёт за месяц: деньги, отклики, новые заказчики, источники и должники.
import { store } from '../store.js';
import {
  monthReport, monthsWithData, monthLabel, monthOf, todayIso, debtors,
  projectTotal, paidTotal, projectDebt, STATUSES,
} from '../model.js';
import { esc, money, number, percent, plural, download } from '../ui.js';

const CHART_MONTHS = 12;
const CHART_HEIGHT = 240;
const view = { month: monthOf(todayIso()) };
let root;
let bound = false;

export function render(target) {
  root = target;
  root.dataset.page = 'stats';
  let months = monthsWithData(store.data);
  // Месяц без записей тоже можно открыть, например кликом по пустому столбику графика.
  if (!months.includes(view.month)) months = [...months, view.month].sort().reverse();
  const r = monthReport(store.data, view.month);
  const current = view.month === monthOf(todayIso());

  root.innerHTML = `
    <nav class="months">${months
      .map((m) => `<button class="months__item${m === view.month ? ' months__item--active' : ''}" type="button"
        data-month="${m}">${monthLabel(m)}</button>`)
      .join('')}</nav>
    <div class="report-head">
      <h1 class="report-head__title">Отчёт за ${monthLabel(view.month)}</h1>
      <span class="badge${current ? ' badge--live' : ''}">${current ? 'месяц идёт' : 'итог месяца'}</span>
      <button class="button button--ghost report-head__download" type="button" data-action="download">Скачать отчёт</button>
    </div>
    <section class="kpis">${kpis(r).join('')}</section>
    <section class="panel">
      <div class="panel__head">
        <h2 class="panel__title">Деньги по месяцам</h2>
        <div class="legend">
          <span class="legend__item"><span class="legend__swatch legend__swatch--received"></span>Получено</span>
          <span class="legend__item"><span class="legend__swatch legend__swatch--spent"></span>Потрачено на отклики</span>
        </div>
      </div>
      <div class="chart" data-chart><div class="chart__tooltip" data-tooltip></div></div>
    </section>
    <div class="columns">
      <section class="panel columns__item">
        <h2 class="panel__title">По источникам</h2>
        ${sourcesTable(r)}
      </section>
      <section class="panel columns__item">
        <h2 class="panel__title">Проекты месяца</h2>
        ${monthProjectsTable()}
      </section>
    </div>
    <section class="panel">
      <h2 class="panel__title">Должны сейчас</h2>
      ${debtorsTable()}
    </section>`;

  drawChart();
  if (!bound) bind();
  bound = true;
}

function kpi(label, value, note = '') {
  return `
    <div class="stat">
      <span class="stat__label">${label}</span>
      <span class="stat__value">${value}</span>
      <span class="stat__note">${esc(note)}</span>
    </div>`;
}

function kpis(r) {
  return [
    kpi('Получено', money(r.received), 'все оплаты с датой в этом месяце'),
    kpi('Потрачено на отклики', money(r.spent), `${r.responses} ${plural(r.responses, ['отклик', 'отклика', 'откликов'])}`),
    kpi('Чистыми', money(r.net), 'получено минус отклики'),
    kpi('Новых заказчиков', String(r.newClients), `и ${r.repeatClients} ${plural(r.repeatClients, ['повторный', 'повторных', 'повторных'])}`),
    kpi('Продано', money(r.sold), `${r.projects} ${plural(r.projects, ['новый проект', 'новых проекта', 'новых проектов'])} и доработки месяца`),
    kpi('Доработки', money(r.extrasSold), 'добавлено к проектам за месяц'),
    kpi('Средний чек', r.avgCheck ? money(r.avgCheck) : '–', r.declined ? `отказов: ${r.declined}` : ''),
    kpi('Конверсия откликов', percent(r.conversion), r.costPerClient === null ? 'взятых заказов нет' : `клиент обошёлся в ${money(r.costPerClient)}`),
  ];
}

function sourcesTable(r) {
  if (!r.bySource.length) return '<p class="panel__empty">За месяц пусто</p>';
  const rows = r.bySource.map((s) => `
    <tr>
      <td class="table__name">${esc(s.source)}</td>
      <td class="table__num">${s.projects}</td>
      <td class="table__num">${number(s.sold)}</td>
      <td class="table__num">${number(s.received)}</td>
      <td class="table__num">${s.responses}</td>
      <td class="table__num">${number(s.spent)}</td>
    </tr>`).join('');
  return `
    <table class="table table--compact">
      <thead><tr><th>Источник</th><th class="table__num">Проектов</th><th class="table__num">Продано</th>
        <th class="table__num">Получено</th><th class="table__num">Откликов</th><th class="table__num">Потрачено</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

const statusLabel = (id) => STATUSES.find((s) => s.id === id).label;

function monthProjectsTable() {
  const list = store.data.projects.filter((p) => monthOf(p.date) === view.month);
  if (!list.length) return '<p class="panel__empty">Новых проектов не было</p>';
  const rows = list.map((p) => `
    <tr>
      <td class="table__name"><a class="project-link" href="#/projects?open=${p.id}">${esc(p.name || 'без названия')}</a></td>
      <td>${esc(statusLabel(p.status))}</td>
      <td class="table__num">${number(projectTotal(p))}</td>
      <td class="table__num">${number(paidTotal(p))}</td>
      <td class="table__num${projectDebt(p) ? ' table__num--debt' : ''}">${projectDebt(p) ? number(projectDebt(p)) : '–'}</td>
    </tr>`).join('');
  return `
    <table class="table table--compact">
      <thead><tr><th>Проект</th><th>Статус</th><th class="table__num">Итого</th>
        <th class="table__num">Получено</th><th class="table__num">Долг</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function debtorsTable() {
  const list = debtors(store.data);
  if (!list.length) return '<p class="panel__empty">Никто не должен</p>';
  const rows = list.map(({ project: p, debt }) => `
    <tr>
      <td class="table__name"><a class="project-link" href="#/projects?open=${p.id}">${esc(p.name || 'без названия')}</a></td>
      <td>${esc(p.source)}</td>
      <td>${esc(statusLabel(p.status))}</td>
      <td class="table__num">${number(projectTotal(p))}</td>
      <td class="table__num">${number(paidTotal(p))}</td>
      <td class="table__num table__num--debt">${number(debt)}</td>
    </tr>`).join('');
  const total = list.reduce((acc, d) => acc + d.debt, 0);
  return `
    <table class="table table--compact">
      <thead><tr><th>Проект</th><th>Источник</th><th>Статус</th><th class="table__num">Итого</th>
        <th class="table__num">Получено</th><th class="table__num">Долг</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td colspan="5" class="table__foot-label">Всего</td><td class="table__num table__num--debt">${money(total)}</td></tr></tfoot>
    </table>`;
}

// Двенадцать месяцев, последний из них выбранный.
function chartMonths() {
  const [year, month] = view.month.split('-').map(Number);
  const list = [];
  for (let i = CHART_MONTHS - 1; i >= 0; i -= 1) {
    const d = new Date(year, month - 1 - i, 1);
    list.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return list;
}

function niceMax(value) {
  if (value <= 0) return 1000;
  const step = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / step) * step;
}

const shortMoney = (n) => (n >= 1000 ? `${number(Math.round(n / 1000))} тыс` : number(n));

// Столбик со скруглённым верхом и прямым низом у оси.
function barPath(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function drawChart() {
  const box = root.querySelector('[data-chart]');
  const months = chartMonths();
  const reports = months.map((m) => monthReport(store.data, m));
  const width = box.clientWidth;
  const pad = { top: 12, right: 8, bottom: 28, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = CHART_HEIGHT - pad.top - pad.bottom;
  const max = niceMax(Math.max(...reports.map((r) => Math.max(r.received, r.spent))));
  const y = (v) => pad.top + plotH - (v / max) * plotH;
  const group = plotW / months.length;
  const barW = Math.min(28, group * 0.3);

  const grid = [0, 0.25, 0.5, 0.75, 1].map((share) => {
    const gy = y(max * share);
    return `<line class="chart__grid" x1="${pad.left}" x2="${width - pad.right}" y1="${gy}" y2="${gy}"/>
      <text class="chart__axis" x="${pad.left - 10}" y="${gy + 4}" text-anchor="end">${shortMoney(max * share)}</text>`;
  }).join('');

  const columns = reports.map((r, i) => {
    const cx = pad.left + group * i + group / 2;
    const recH = plotH - (y(r.received) - pad.top);
    const spentH = plotH - (y(r.spent) - pad.top);
    const active = months[i] === view.month ? ' chart__label--active' : '';
    return `
      <g class="chart__column" data-index="${i}">
        <rect class="chart__hit" x="${cx - group / 2}" y="${pad.top}" width="${group}" height="${plotH}"/>
        <path class="chart__bar chart__bar--received" d="${barPath(cx - barW - 1, y(r.received), barW, recH)}"/>
        <path class="chart__bar chart__bar--spent" d="${barPath(cx + 1, y(r.spent), barW, spentH)}"/>
        <text class="chart__label${active}" x="${cx}" y="${CHART_HEIGHT - 8}" text-anchor="middle">${monthLabel(months[i]).slice(0, 3)}</text>
      </g>`;
  }).join('');

  box.insertAdjacentHTML('afterbegin', `
    <svg class="chart__svg" width="${width}" height="${CHART_HEIGHT}" role="img" aria-label="Получено и потрачено по месяцам">
      ${grid}${columns}
    </svg>`);
  box.chartData = { months, reports, group, pad };
}

function showTooltip(column) {
  const box = root.querySelector('[data-chart]');
  const tip = root.querySelector('[data-tooltip]');
  const { months, reports, group, pad } = box.chartData;
  const i = Number(column.dataset.index);
  const r = reports[i];
  tip.innerHTML = `
    <strong class="chart__tooltip-title">${monthLabel(months[i])}</strong>
    <span><span class="legend__swatch legend__swatch--received"></span>Получено ${money(r.received)}</span>
    <span><span class="legend__swatch legend__swatch--spent"></span>Отклики ${money(r.spent)}</span>
    <span>Чистыми ${money(r.net)}</span>`;
  const left = pad.left + group * i + group / 2;
  tip.style.left = `${Math.min(Math.max(left, 110), box.clientWidth - 110)}px`;
  tip.classList.add('chart__tooltip--visible');
}

function reportMarkdown() {
  const r = monthReport(store.data, view.month);
  const lines = [
    `# Отчёт за ${monthLabel(view.month)}`,
    '',
    `- Получено: ${money(r.received)}`,
    `- Потрачено на отклики: ${money(r.spent)} (${r.responses} шт.)`,
    `- Чистыми: ${money(r.net)}`,
    `- Новых заказчиков: ${r.newClients}, повторных: ${r.repeatClients}, отказов: ${r.declined}`,
    `- Продано: ${money(r.sold)} (новые проекты ${money(r.sold - r.extrasSold)}, доработки ${money(r.extrasSold)})`,
    `- Средний чек: ${money(r.avgCheck)}`,
    `- Конверсия откликов: ${percent(r.conversion)}, цена клиента: ${r.costPerClient === null ? 'нет' : money(r.costPerClient)}`,
    '',
    '## По источникам',
    '',
    '| Источник | Проектов | Продано | Получено | Откликов | Потрачено |',
    '|---|---:|---:|---:|---:|---:|',
    ...r.bySource.map((s) => `| ${s.source} | ${s.projects} | ${number(s.sold)} | ${number(s.received)} | ${s.responses} | ${number(s.spent)} |`),
    '',
    '## Должны сейчас',
    '',
    ...debtors(store.data).map(({ project, debt }) => `- ${project.name || 'без названия'}: ${money(debt)}`),
  ];
  return `${lines.join('\n')}\n`;
}

function bind() {
  const active = () => root.dataset.page === 'stats';
  root.addEventListener('click', (event) => {
    if (!active()) return;
    const monthButton = event.target.closest('[data-month]');
    const column = event.target.closest('.chart__column');
    if (monthButton) view.month = monthButton.dataset.month;
    else if (column) view.month = root.querySelector('[data-chart]').chartData.months[Number(column.dataset.index)];
    else if (event.target.closest('[data-action="download"]')) {
      return download(`otchet-${view.month}.md`, reportMarkdown(), 'text/markdown;charset=utf-8');
    } else return;
    render(root);
  });
  root.addEventListener('mouseover', (event) => {
    const column = active() && event.target.closest('.chart__column');
    if (column) showTooltip(column);
  });
  root.addEventListener('mouseout', (event) => {
    if (!active() || !event.target.closest('.chart__column')) return;
    if (event.relatedTarget?.closest?.('.chart__column') === event.target.closest('.chart__column')) return;
    root.querySelector('[data-tooltip]')?.classList.remove('chart__tooltip--visible');
  });
}
