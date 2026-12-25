'use strict';

/**
 * All currency math uses integer minor units (1 INR = 100 paise).
 */
function toPaise(inrAmount) {
  const n = Number(inrAmount);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function fromPaise(paise) {
  const n = Number(paise);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n) / 100;
}

function calcTotalsPaise(items = [], discountPaise = 0, taxPct = 0, taxRuleVersion = '2026-v1') {
  const subtotalPaise = (Array.isArray(items) ? items : []).reduce((sum, it) => {
    const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
    const unit = Math.max(0, Math.round(Number(it.unitPricePaise ?? toPaise(it.unitPrice)) || 0));
    return sum + qty * unit;
  }, 0);
  const disc = Math.min(subtotalPaise, Math.max(0, Math.round(Number(discountPaise) || 0)));
  const taxable = subtotalPaise - disc;
  const pct = Math.min(100, Math.max(0, Number(taxPct) || 0));
  const taxPaise = Math.round((taxable * pct) / 100);
  return {
    subtotalPaise,
    discountPaise: disc,
    taxPct: pct,
    taxRuleVersion,
    taxPaise,
    totalPaise: taxable + taxPaise
  };
}

module.exports = { toPaise, fromPaise, calcTotalsPaise };
