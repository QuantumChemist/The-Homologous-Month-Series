const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load");

const run = load("core.js", "calendar.js");

test("Schaltjahre", () => {
  assert.equal(run("isLeap(2028)"), true);
  assert.equal(run("isLeap(2027)"), false);
  assert.equal(run("isLeap(2100)"), false);
  assert.equal(run("isLeap(2000)"), true);
});

test("jeder Monat hat 28 Tage", () => {
  assert.deepEqual(run("fromOrdinal(1)"), { m: 0, d: 1, inter: false });
  assert.deepEqual(run("fromOrdinal(28)"), { m: 0, d: 28, inter: false });
  assert.deepEqual(run("fromOrdinal(29)"), { m: 1, d: 1, inter: false });
  assert.deepEqual(run("fromOrdinal(364)"), { m: 12, d: 28, inter: false });
});

test("Tag 365 und 366 sind Schalttage außerhalb der Monate", () => {
  assert.deepEqual(run("fromOrdinal(365)"), { inter: true, d: 1 });
  assert.deepEqual(run("fromOrdinal(366)"), { inter: true, d: 2 });
  assert.equal(run("maxDayForMonth(13, 2027)"), 1);
  assert.equal(run("maxDayForMonth(13, 2028)"), 2);
});

test("Umrechnung hin und zurück", () => {
  for (let day = 1; day <= 364; day++) {
    const { m, d } = run(`fromOrdinal(${day})`);
    assert.equal(run(`selectionToOrdinal(${m}, ${d}, 2027)`), day);
  }
});

function estimate(entries, cycleLength) {
  run(`state.entries = ${JSON.stringify(entries)}; state.profile.cycleLength = ${cycleLength};`);
  run("renderNextPeriodEstimate()");
  return run("el.nextPeriodText.textContent");
}

test("nächste Periode: letzter Beginn plus Zykluslänge", () => {
  const entries = [{ year: 2027, start: 1, end: 5 }, { year: 2026, start: 300, end: 304 }];
  assert.equal(estimate(entries, 28), "Next period (est.): 29.01.2027");
});

test("nächste Periode: über den Jahreswechsel", () => {
  assert.equal(estimate([{ year: 2026, start: 360, end: 364 }], 30), "Next period (est.): 25.01.2027");
});

test("nächste Periode: ohne Einträge", () => {
  assert.equal(estimate([], 28), "Next period (est.): —");
});
