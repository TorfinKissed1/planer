import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectTotal, projectDebt, monthReport, debtors, monthsWithData, emptyData } from '../public/js/model.js';

const project = (over = {}) => ({
  id: 'p1', date: '2026-11-10', name: 'якуты стройка', source: 'Профи.ру', price: 17500,
  status: 'prepaid', note: '', extras: [], payments: [], ...over,
});

test('доработки увеличивают итоговую цену проекта', () => {
  const p = project({
    extras: [
      { id: 'e1', title: 'Квиз', price: 5000, date: '2026-11-12' },
      { id: 'e2', title: 'Ещё блок', price: 2500, date: '2026-12-01' },
    ],
  });
  assert.equal(projectTotal(p), 25000);
});

test('долг: итог минус оплаты, не меньше нуля, по отказу долга нет', () => {
  const p = project({
    extras: [{ id: 'e1', title: 'Квиз', price: 5000, date: '2026-11-12' }],
    payments: [{ id: 'x1', amount: 10000, date: '2026-11-10', note: '' }],
  });
  assert.equal(projectDebt(p), 12500);
  assert.equal(projectDebt({ ...p, payments: [{ id: 'x1', amount: 99999, date: '2026-11-10', note: '' }] }), 0);
  assert.equal(projectDebt({ ...p, status: 'declined' }), 0);
});

test('отчёт месяца: деньги по дате оплаты, отклики по дате отклика', () => {
  const data = {
    ...emptyData(),
    projects: [
      project({
        id: 'a',
        payments: [
          { id: 'x1', amount: 8000, date: '2026-11-11', note: '' },
          { id: 'x2', amount: 9500, date: '2026-12-02', note: '' },
        ],
        extras: [{ id: 'e1', title: 'Квиз', price: 3000, date: '2026-11-20' }],
      }),
      project({ id: 'b', source: 'Повторный клиент', price: 7000, status: 'closed', payments: [{ id: 'x3', amount: 7000, date: '2026-11-15', note: '' }] }),
      project({ id: 'c', price: 50000, status: 'declined', extras: [{ id: 'e9', title: 'Не случилось', price: 9999, date: '2026-11-06' }] }),
      project({
        id: 'd', date: '2026-10-30', price: 10000,
        payments: [{ id: 'x4', amount: 4000, date: '2026-11-01', note: '' }],
        extras: [{ id: 'e2', title: 'Доработка в ноябре', price: 2000, date: '2026-11-05' }],
      }),
    ],
    responses: [
      { id: 'r1', date: '2026-11-03', source: 'Профи.ру', title: 'Лендинг', cost: 500, result: 'won', projectId: 'a' },
      { id: 'r2', date: '2026-11-04', source: 'Профи.ру', title: 'Магазин', cost: 700, result: 'lost', projectId: null },
      { id: 'r3', date: '2026-11-05', source: 'Kwork', title: 'Сайт', cost: 300, result: 'wait', projectId: null },
      { id: 'r4', date: '2026-10-05', source: 'Kwork', title: 'Старый', cost: 1000, result: 'won', projectId: null },
    ],
  };
  const r = monthReport(data, '2026-11');
  assert.equal(r.received, 8000 + 7000 + 4000);
  assert.equal(r.spent, 1500);
  assert.equal(r.net, 19000 - 1500);
  assert.equal(r.projects, 2, 'отказ не считается проектом месяца');
  assert.equal(r.newClients, 1);
  assert.equal(r.repeatClients, 1);
  assert.equal(r.declined, 1);
  assert.equal(r.sold, 29500, 'цены ноябрьских проектов 24 500 и доработки ноября 5 000, без отказа');
  assert.equal(r.extrasSold, 5000);
  assert.equal(r.avgCheck, 13750, 'чек: полная цена проекта с доработками');
  assert.equal(r.responses, 3);
  assert.equal(r.won, 1);
  assert.equal(r.costPerClient, 1500);
  const profi = r.bySource.find((s) => s.source === 'Профи.ру');
  assert.deepEqual(
    { projects: profi.projects, sold: profi.sold, responses: profi.responses, spent: profi.spent, received: profi.received },
    { projects: 1, sold: 22500, responses: 2, spent: 1200, received: 12000 },
  );
  assert.equal(monthReport(data, '2026-10').sold, 10000, 'ноябрьская доработка не растит октябрь задним числом');
});

test('копейки не оставляют долг в доли копейки', () => {
  const p = project({
    price: 35862.91,
    extras: [{ id: 'e1', title: 'Квиз', price: 2978.51, date: '2026-11-12' }],
    payments: [
      { id: 'x1', amount: 32686.7, date: '2026-11-10', note: '' },
      { id: 'x2', amount: 6154.72, date: '2026-11-11', note: '' },
    ],
  });
  assert.equal(projectTotal(p), 38841.42);
  assert.equal(projectDebt(p), 0);
  assert.equal(debtors({ ...emptyData(), projects: [p] }).length, 0);
});

test('пустой месяц не делит на ноль', () => {
  const r = monthReport(emptyData(), '2026-01');
  assert.equal(r.avgCheck, 0);
  assert.equal(r.conversion, 0);
  assert.equal(r.costPerClient, null);
});

test('должники отсортированы по сумме долга, месяцы свежие сверху', () => {
  const data = {
    ...emptyData(),
    projects: [project({ id: 'a', price: 1000, date: '2025-03-01' }), project({ id: 'b', price: 5000, date: '2026-05-01' })],
  };
  assert.deepEqual(debtors(data).map((d) => d.project.id), ['b', 'a']);
  // Проекты лежат от старого к новому: без сортировки порядок месяцев был бы неверным.
  const months = monthsWithData(data);
  assert.deepEqual(months.filter((m) => m === '2026-05' || m === '2025-03'), ['2026-05', '2025-03']);
});
