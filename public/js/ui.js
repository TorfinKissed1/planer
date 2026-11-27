// Мелкие помощники для разметки: экранирование, деньги, даты, уведомления.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

const moneyFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export const money = (n) => `${moneyFormat.format(n)} ₽`;
export const number = (n) => moneyFormat.format(n);

export function formatDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/**
 * Сумма из поля ввода: пустое поле это ноль, мусор это null.
 * Пробелы убираем целиком: «15 000», скопированное из таблицы, приходит с неразрывным пробелом.
 */
export function parseMoney(value) {
  const text = String(value).replace(/\s/g, '').replace(',', '.');
  if (!text) return 0;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || n > 1e9) return null;
  return Math.round(n * 100) / 100;
}

// Браузер пускает в поле даты год из пяти-шести цифр, а сервер ждёт ровно ГГГГ-ММ-ДД.
export const isIsoDate = (value) => /^(20\d\d|2100)-\d{2}-\d{2}$/.test(value);

export const DATE_LIMITS = 'min="2000-01-01" max="2100-12-31"';

/**
 * Переносит значение ячейки таблицы в запись. Сумма с мусором подсвечивается и не сохраняется,
 * а при уходе из поля (final) возвращается к сохранённому значению; кривая дата откатывается сразу.
 * Возвращает true, если запись изменилась.
 */
export function applyInput(input, target, field, final) {
  if (input.classList.contains('cell--money')) {
    const value = parseMoney(input.value);
    input.classList.toggle('cell--error', value === null && !final);
    if (value === null) {
      if (final) input.value = target[field] || '';
      return false;
    }
    target[field] = value;
    return true;
  }
  if (input.type === 'date' && !isIsoDate(input.value)) {
    input.value = target[field];
    return false;
  }
  target[field] = input.value;
  return true;
}

export function plural(n, [one, few, many]) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export const percent = (share) => `${Math.round(share * 100)}%`;

export function options(items, selected) {
  return items
    .map(({ value, label }) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`)
    .join('');
}

// Источник мог быть удалён из настроек, а в старых записях остался: показываем его, чтобы select не сбросил значение.
export function sourceOptions(sources, selected) {
  const list = sources.includes(selected) || !selected ? sources : [...sources, selected];
  return options(list.map((s) => ({ value: s, label: s })), selected);
}

export function toast(text, kind = 'info') {
  const box = document.querySelector('[data-toasts]');
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  el.textContent = text;
  box.append(el);
  setTimeout(() => {
    el.classList.add('toast--hiding');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }, 3500);
}

export function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
