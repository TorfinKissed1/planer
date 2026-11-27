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

// Пустое и мусорное поле суммы считаем нулём, сверху режем тем же потолком, что и сервер.
export function toMoney(value) {
  const n = Number.parseFloat(String(value).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(1e9, Math.round(n * 100) / 100);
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
