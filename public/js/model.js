// Справочники и расчёты. Модуль без DOM: его подключают и браузер, и сервер, и тесты.

export const STATUSES = [
  { id: 'order', label: 'Заказ' },
  { id: 'prepaid', label: 'Внесли аванс' },
  { id: 'revisions', label: 'Вношу правки' },
  { id: 'closed', label: 'Проект закрыт' },
  { id: 'declined', label: 'Отказ' },
];

export const RESULTS = [
  { id: 'wait', label: 'Жду ответа' },
  { id: 'replied', label: 'Ответили' },
  { id: 'won', label: 'Взял в работу' },
  { id: 'lost', label: 'Мимо' },
];

// Проекты из этого источника в отчёте идут повторными, а не новыми заказчиками.
export const REPEAT_SOURCE = 'Повторный клиент';

export const DEFAULT_SOURCES = ['Профи.ру', 'Kwork', REPEAT_SOURCE, 'Сарафан', 'Telegram', 'Личный сайт'];

export const MONTH_NAMES = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];

export const emptyData = () => ({ rev: 0, sources: [...DEFAULT_SOURCES], projects: [], responses: [] });

// Суммы с копейками складываются в двоичной дроби: без округления долг выходит 7e-12 вместо нуля.
const cents = (n) => Math.round(n * 100) / 100;
const sum = (list, pick) => cents(list.reduce((acc, item) => acc + pick(item), 0));

export const extrasTotal = (project) => sum(project.extras, (e) => e.price);
export const projectTotal = (project) => cents(project.price + extrasTotal(project));
export const paidTotal = (project) => sum(project.payments, (p) => p.amount);

// По отказу долга нет: деньги, что успели прийти, остаются в «получено».
export function projectDebt(project) {
  if (project.status === 'declined') return 0;
  return Math.max(0, cents(projectTotal(project) - paidTotal(project)));
}

export const monthOf = (date) => date.slice(0, 7);

export function todayIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthLabel(month) {
  const [year, m] = month.split('-');
  return `${MONTH_NAMES[Number(m) - 1]} ${year}`;
}

// Все месяцы, где есть хоть одна запись, плюс текущий. Свежие сверху.
export function monthsWithData(data) {
  const months = new Set([monthOf(todayIso())]);
  for (const p of data.projects) {
    months.add(monthOf(p.date));
    p.extras.forEach((e) => months.add(monthOf(e.date)));
    p.payments.forEach((x) => months.add(monthOf(x.date)));
  }
  data.responses.forEach((r) => months.add(monthOf(r.date)));
  return [...months].sort().reverse();
}

export function debtors(data) {
  return data.projects
    .map((p) => ({ project: p, debt: projectDebt(p) }))
    .filter((row) => row.debt > 0)
    .sort((a, b) => b.debt - a.debt);
}

function sourceRow(source) {
  return { source, projects: 0, sold: 0, received: 0, responses: 0, spent: 0, won: 0 };
}

/**
 * Итоги месяца. Деньги считаются по дате оплаты, проекты по дате проекта,
 * доработки по своей дате, отклики по дате отклика. «Продано» это цены проектов
 * месяца плюс доработки с датой в этом месяце: прошлый месяц задним числом не растёт.
 */
export function monthReport(data, month) {
  const inMonth = (item) => monthOf(item.date) === month;
  const bySource = new Map();
  const rowFor = (source) => {
    if (!bySource.has(source)) bySource.set(source, sourceRow(source));
    return bySource.get(source);
  };

  let received = 0;
  let extrasSold = 0;
  for (const p of data.projects) {
    const paid = sum(p.payments.filter(inMonth), (x) => x.amount);
    received = cents(received + paid);
    if (paid > 0) rowFor(p.source).received += paid;
    if (p.status === 'declined') continue;
    const extras = sum(p.extras.filter(inMonth), (e) => e.price);
    extrasSold = cents(extrasSold + extras);
    if (extras > 0) rowFor(p.source).sold += extras;
  }

  const started = data.projects.filter((p) => inMonth(p) && p.status !== 'declined');
  for (const p of started) {
    const row = rowFor(p.source);
    row.projects += 1;
    row.sold += p.price;
  }

  const responses = data.responses.filter(inMonth);
  for (const r of responses) {
    const row = rowFor(r.source);
    row.responses += 1;
    row.spent += r.cost;
    if (r.result === 'won') row.won += 1;
  }

  const spent = sum(responses, (r) => r.cost);
  const won = responses.filter((r) => r.result === 'won').length;
  const sold = cents(sum(started, (p) => p.price) + extrasSold);
  const repeatClients = started.filter((p) => p.source === REPEAT_SOURCE).length;
  bySource.forEach((row) => Object.assign(row, { sold: cents(row.sold), received: cents(row.received), spent: cents(row.spent) }));

  return {
    month,
    received,
    spent,
    net: cents(received - spent),
    projects: started.length,
    newClients: started.length - repeatClients,
    repeatClients,
    declined: data.projects.filter((p) => inMonth(p) && p.status === 'declined').length,
    sold,
    extrasSold,
    // Чек это полная цена проекта вместе со всеми доработками, когда бы их ни добавили.
    avgCheck: started.length ? Math.round(sum(started, projectTotal) / started.length) : 0,
    responses: responses.length,
    won,
    conversion: responses.length ? won / responses.length : 0,
    costPerClient: won ? Math.round(spent / won) : null,
    bySource: [...bySource.values()].sort((a, b) => b.received + b.sold - (a.received + a.sold)),
  };
}
