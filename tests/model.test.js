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
      project({ id: 'c', price: 50000, status: 'declined' }),
      project({ id: 'd', date: '2026-10-30', price: 10000, payments: [{ id: 'x4', amount: 4000, date: '2026-11-01', note: '' }] }),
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
  assert.equal(r.sold, 20500 + 7000);
  assert.equal(r.extrasSold, 3000);
  assert.equal(r.responses, 3);
  assert.equal(r.won, 1);
  assert.equal(r.costPerClient, 1500);
  const profi = r.bySource.find((s) => s.source === 'Профи.ру');
  assert.deepEqual(
    { projects: profi.projects, responses: profi.responses, spent: profi.spent, received: profi.received },
    { projects: 1, responses: 2, spent: 1200, received: 12000 },
  );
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
    projects: [project({ id: 'a', price: 1000 }), project({ id: 'b', price: 5000, date: '2025-03-01' })],
  };
  assert.deepEqual(debtors(data).map((d) => d.project.id), ['b', 'a']);
  const months = monthsWithData(data);
  assert.ok(months.indexOf('2026-11') < months.indexOf('2025-03'));
});
