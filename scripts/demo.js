// Заполняет data/demo.json выдуманными проектами за полгода и запускает на нём планер (порт 4322).
// Рабочие данные в data/planner.json не трогает.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createPlannerServer } from '../server.js';
import { DEFAULT_SOURCES } from '../public/js/model.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data', 'demo.json');
const PORT = Number(process.env.PORT) || 4322;

// Своё зерно: при каждом запуске одни и те же данные, скриншоты совпадают.
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const pick = (list) => list[Math.floor(random() * list.length)];

const NAMES = [
  'Кофейня на Лиговском', 'Студия интерьеров', 'Магазин мёда', 'Стройка под ключ', 'Барбершоп',
  'Школа английского', 'Автосервис', 'Цветочная лавка', 'Йога-студия', 'Пекарня', 'Юрист по банкротству',
  'Детский клуб', 'Ремонт квартир', 'Стоматология', 'Фотограф', 'Мебель на заказ', 'Языковые курсы',
  'Ветклиника', 'Кейтеринг', 'Салон штор',
];
const EXTRAS = ['Квиз на первом экране', 'Ещё один язык', 'Блок отзывов', 'Интеграция с CRM', 'Анимация', 'Каталог на 30 позиций', 'Правки по макету'];
const ORDERS = ['Лендинг для кофейни', 'Сайт стройки', 'Магазин на Тильде', 'Редизайн сайта', 'Сайт-визитка', 'Квиз-сайт'];

function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function project(name, daysAgo) {
  const price = (Math.round(random() * 9) + 3) * 5000;
  const date = isoDaysAgo(daysAgo);
  const extras = random() < 0.4
    ? [{ id: randomUUID(), title: pick(EXTRAS), price: (Math.round(random() * 4) + 1) * 2500, date: isoDaysAgo(Math.max(0, daysAgo - 7)) }]
    : [];
  const total = price + extras.reduce((a, e) => a + e.price, 0);
  const stage = daysAgo > 45 ? 'closed' : pick(['order', 'prepaid', 'prepaid', 'revisions', 'closed']);
  const payments = [];
  if (stage !== 'order') payments.push({ id: randomUUID(), amount: Math.round(total / 2), date, note: 'аванс' });
  if (stage === 'closed') payments.push({ id: randomUUID(), amount: total - Math.round(total / 2), date: isoDaysAgo(Math.max(0, daysAgo - 14)), note: 'остаток' });
  return {
    id: randomUUID(), date, name, source: pick(['Профи.ру', 'Профи.ру', 'Kwork', 'Повторный клиент', 'Сарафан']),
    price, status: stage, note: '', extras, payments,
  };
}

const projects = NAMES.map((name, i) => project(name, Math.round(i * 9 + random() * 6)));
projects.push({ ...project('Сеть химчисток', 20), status: 'declined', payments: [] });

const responses = [];
for (let day = 0; day < 180; day += 1) {
  if (random() < 0.55) continue;
  responses.push({
    id: randomUUID(), date: isoDaysAgo(day), source: pick(['Профи.ру', 'Профи.ру', 'Kwork']),
    title: pick(ORDERS), cost: pick([150, 300, 450, 500, 700]), result: pick(['wait', 'replied', 'lost', 'lost', 'won']),
    projectId: null,
  });
}

fs.mkdirSync(path.dirname(FILE), { recursive: true });
fs.writeFileSync(FILE, JSON.stringify({ rev: 0, sources: DEFAULT_SOURCES, projects, responses }, null, 2));

const server = createPlannerServer({ dataFile: FILE, port: PORT });
server.listen(PORT, '127.0.0.1', () => console.log(`Демо: http://127.0.0.1:${PORT}  данные: ${FILE}`));
