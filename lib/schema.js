// Проверка данных, которые браузер присылает на сохранение. Всё, что прошло normalize, дальше считается чистым.
import { STATUSES, RESULTS } from '../public/js/model.js';

const STATUS_IDS = new Set(STATUSES.map((s) => s.id));
const RESULT_IDS = new Set(RESULTS.map((r) => r.id));
const MAX_ITEMS = 20000;
const MAX_MONEY = 1e9;

class ValidationError extends Error {}

function fail(path, message) {
  throw new ValidationError(`${path}: ${message}`);
}

function list(value, path) {
  if (!Array.isArray(value)) fail(path, 'ожидался список');
  if (value.length > MAX_ITEMS) fail(path, 'слишком много записей');
  return value;
}

function object(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(path, 'ожидался объект');
  return value;
}

function text(value, path, maxLength, { required = false } = {}) {
  if (typeof value !== 'string') fail(path, 'ожидалась строка');
  const trimmed = value.trim();
  if (required && !trimmed) fail(path, 'пустое значение');
  if (trimmed.length > maxLength) fail(path, `длиннее ${maxLength} символов`);
  return trimmed;
}

function id(value, path) {
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,40}$/.test(value)) fail(path, 'неверный id');
  return value;
}

function date(value, path) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(path, 'дата не в формате ГГГГ-ММ-ДД');
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) fail(path, 'такой даты нет');
  return value;
}

function money(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'ожидалось число');
  if (value < 0 || value > MAX_MONEY) fail(path, 'сумма вне допустимого диапазона');
  return Math.round(value * 100) / 100;
}

function oneOf(value, allowed, path) {
  if (!allowed.has(value)) fail(path, 'недопустимое значение');
  return value;
}

function extra(raw, path) {
  object(raw, path);
  return {
    id: id(raw.id, `${path}.id`),
    title: text(raw.title, `${path}.title`, 300),
    price: money(raw.price, `${path}.price`),
    date: date(raw.date, `${path}.date`),
  };
}

function payment(raw, path) {
  object(raw, path);
  return {
    id: id(raw.id, `${path}.id`),
    amount: money(raw.amount, `${path}.amount`),
    date: date(raw.date, `${path}.date`),
    note: text(raw.note, `${path}.note`, 300),
  };
}

function project(raw, path) {
  object(raw, path);
  return {
    id: id(raw.id, `${path}.id`),
    date: date(raw.date, `${path}.date`),
    name: text(raw.name, `${path}.name`, 200),
    source: text(raw.source, `${path}.source`, 100),
    price: money(raw.price, `${path}.price`),
    status: oneOf(raw.status, STATUS_IDS, `${path}.status`),
    note: text(raw.note, `${path}.note`, 2000),
    extras: list(raw.extras, `${path}.extras`).map((e, i) => extra(e, `${path}.extras[${i}]`)),
    payments: list(raw.payments, `${path}.payments`).map((x, i) => payment(x, `${path}.payments[${i}]`)),
  };
}

function response(raw, path) {
  object(raw, path);
  const projectId = raw.projectId === null ? null : id(raw.projectId, `${path}.projectId`);
  return {
    id: id(raw.id, `${path}.id`),
    date: date(raw.date, `${path}.date`),
    source: text(raw.source, `${path}.source`, 100),
    title: text(raw.title, `${path}.title`, 300),
    cost: money(raw.cost, `${path}.cost`),
    result: oneOf(raw.result, RESULT_IDS, `${path}.result`),
    projectId,
  };
}

// Страницы ищут запись по id: при повторе правка второй записи молча уйдёт в первую.
function uniqueIds(items, path) {
  const seen = new Set();
  items.forEach((item, i) => {
    if (seen.has(item.id)) fail(`${path}[${i}].id`, 'id повторяется');
    seen.add(item.id);
  });
}

/** Возвращает очищенную копию данных или бросает ValidationError с путём до плохого поля. */
export function normalize(raw) {
  object(raw, 'data');
  const sources = list(raw.sources, 'sources').map((s, i) => text(s, `sources[${i}]`, 100, { required: true }));
  if (new Set(sources).size !== sources.length) fail('sources', 'источники повторяются');
  const projects = list(raw.projects, 'projects').map((p, i) => project(p, `projects[${i}]`));
  const responses = list(raw.responses, 'responses').map((r, i) => response(r, `responses[${i}]`));
  uniqueIds(projects, 'projects');
  uniqueIds(responses, 'responses');
  projects.forEach((p, i) => {
    uniqueIds(p.extras, `projects[${i}].extras`);
    uniqueIds(p.payments, `projects[${i}].payments`);
  });
  return { sources, projects, responses };
}

export { ValidationError };
