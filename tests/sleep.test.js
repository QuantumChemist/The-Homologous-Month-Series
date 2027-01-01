const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load");

const run = load("wake.js");
const MIN = 60 * 1000;
// Lautstärke um `time`, wenn zuletzt `idle` Minuten vorher angetippt wurde
const volume = (time, idle) => {
  const now = new Date(`2027-01-02T${time}:00`).getTime();
  return run(`SLEEP.volume(${now}, ${now - idle * MIN})`);
};

test("tagsüber: 90 Minuten normal", () => {
  assert.equal(volume("12:00", 0), 1);
  assert.equal(volume("12:00", 90), 1);
});

test("tagsüber: danach 15 Minuten leiser, dann aus", () => {
  assert.ok(Math.abs(volume("12:00", 97.5) - 0.5) < 1e-9);
  assert.equal(volume("12:00", 105), 0);
});

test("nachts: sofort leiser, nach 15 Minuten aus", () => {
  assert.ok(Math.abs(volume("23:00", 7.5) - 0.5) < 1e-9);
  assert.equal(volume("23:00", 15), 0);
  assert.equal(volume("03:00", 15), 0);
});

test("um 22 Uhr fangen die 15 Minuten erst an", () => {
  assert.equal(volume("22:00", 60), 1);
  assert.equal(volume("22:15", 60), 0);
});

test("ab 6 Uhr gilt die Tagesregel", () => {
  assert.equal(volume("06:00", 30), 1);
});
