import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, isIsoDate } from '../public/js/ui.js';

test('сумма: пробелы тысяч, неразрывный пробел и запятая', () => {
  assert.equal(parseMoney('15 000'), 15000);
  assert.equal(parseMoney('15 000'), 15000, 'так сумму отдаёт сама таблица планера');
  assert.equal(parseMoney('15 000'), 15000);
  assert.equal(parseMoney('1500,5'), 1500.5);
  assert.equal(parseMoney('  '), 0, 'пустое поле это ноль');
  assert.equal(parseMoney('99.999'), 100);
});

test('сумма с мусором, минусом или больше потолка не принимается', () => {
  for (const bad of ['abc', '12abc', '12abc3', '-500', '1e10', '1,5,5']) {
    assert.equal(parseMoney(bad), null, bad);
  }
});

test('дата: только ГГГГ-ММ-ДД с годом от 2000 до 2100', () => {
  assert.equal(isIsoDate('2026-11-27'), true);
  assert.equal(isIsoDate('20261-11-27'), false);
  assert.equal(isIsoDate('1999-12-31'), false);
  assert.equal(isIsoDate(''), false);
});
