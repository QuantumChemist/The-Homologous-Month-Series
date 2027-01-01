const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load");

const run = load("sky.js");
const sun = (date) => run(`getSunTimes(new Date("${date}"), 52.52, 13.4)`);
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 0.15, `${actual} statt ca. ${expected}`);

test("Sonne in Berlin an Neujahr", () => {
  const { sunrise, sunset } = sun("2027-01-01T12:00:00");
  near(sunrise, 8.27);
  near(sunset, 16.03);
});

test("Sonne in Berlin zur Sommersonnenwende", () => {
  const { sunrise, sunset } = sun("2027-06-21T12:00:00");
  near(sunrise, 4.72);
  near(sunset, 21.55);
});

test("Polartag und Polarnacht", () => {
  assert.deepEqual(run('getSunTimes(new Date("2027-06-21T12:00:00"), 80, 15)'), { sunrise: 0, sunset: 24 });
  assert.deepEqual(run('getSunTimes(new Date("2027-12-21T12:00:00"), 80, 15)'), { sunrise: 12, sunset: 12 });
});
