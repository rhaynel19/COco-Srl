import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcSaleTotals,
  calcWeightedAverageCost,
  toNum,
} from '../src/utils/decimal';

test('Decimal precision avoids floating point rounding drift (0.1 + 0.2)', () => {
  const totals = calcSaleTotals(
    [
      { quantity: 1, unitPrice: 0.1, unitCost: 0.05 },
      { quantity: 1, unitPrice: 0.2, unitCost: 0.1 },
    ],
    0,
    18
  );
  assert.equal(toNum(totals.subtotal), 0.3);
  assert.equal(toNum(totals.netSales), 0.3);
  assert.equal(toNum(totals.taxAmount), 0.05);
  assert.equal(toNum(totals.total), 0.35);
  assert.equal(toNum(totals.totalCost), 0.15);
  assert.equal(toNum(totals.grossMargin), 0.15);
});

test('Weighted average cost calculates accurately on merchandise purchases', () => {
  // 100 units at 35.00 + 50 units bought at 41.00 => (3500 + 2050) / 150 = 37.00
  const nextCost = calcWeightedAverageCost(100, 35, 50, 41);
  assert.equal(toNum(nextCost, 4), 37);

  // Zero/negative initial stock adopts purchase cost
  const resetCost = calcWeightedAverageCost(0, 20, 40, 28.5);
  assert.equal(toNum(resetCost, 4), 28.5);
});

test('Multi-product sale calculates discounts, tax, COGS and gross profit accurately', () => {
  const totals = calcSaleTotals(
    [
      { quantity: 10, unitPrice: 65, discount: 50, unitCost: 35 }, // sub 650, net 600, cost 350
      { quantity: 2.5, unitPrice: 380, discount: 0, unitCost: 210 }, // sub 950, net 950, cost 525
    ],
    50, // global discount
    18 // 18% tax
  );

  assert.equal(toNum(totals.subtotal), 1600);
  assert.equal(toNum(totals.discountTotal), 100);
  assert.equal(toNum(totals.netSales), 1500);
  assert.equal(toNum(totals.taxAmount), 270);
  assert.equal(toNum(totals.total), 1770);
  assert.equal(toNum(totals.totalCost), 875);
  assert.equal(toNum(totals.grossMargin), 625);
});

test('Rejects invalid negative quantities or discounts exceeding subtotal', () => {
  assert.throws(() =>
    calcSaleTotals([{ quantity: 0, unitPrice: 50, unitCost: 25 }])
  );
  assert.throws(() =>
    calcSaleTotals([{ quantity: 2, unitPrice: 50, discount: 150, unitCost: 25 }])
  );
});
