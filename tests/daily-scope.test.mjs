import test from "node:test";
import assert from "node:assert/strict";
import { dailyScope } from "../src/dailyScope.ts";
test("Sugerencias por día local, sin asignación ambigua", () => {
  const now = new Date(2026, 10, 21, 18);
  const before = {
    id: 1,
    created: new Date(2026, 10, 20, 23, 59).toISOString(),
  };
  const one = { id: 2, created: new Date(2026, 10, 21, 0, 1).toISOString() };
  assert.equal(dailyScope([before], now).suggested, "independent");
  assert.equal(dailyScope([before, one], now).suggested, "2");
  assert.equal(dailyScope([one, { ...one, id: 3 }], now).suggested, "");
});
