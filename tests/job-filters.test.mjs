import test from "node:test";
import assert from "node:assert/strict";
import { defaults, selectJobs, pagination } from "../src/jobFilters.ts";
const base = {
  day: "11-21-26",
  name: "Diseño",
  folder: "Original",
  production: "finished",
  delivery: "verified",
  unverified: false,
  availability: "missing",
  retention: "review",
  scopes: "12,2",
  lifecycle: "current",
};
const jobs = Array.from({ length: 600 }, (_, i) => ({
  ...base,
  id: i + 1,
  delivery: i % 3 ? "verified" : "delivered",
  unverified: i % 3 === 0,
}));
test("600 encargos, filtros combinados, límites de página e IDs", () => {
  const matches = selectJobs(jobs, {
    ...defaults,
    query: "diseno",
    from: "2026-11-21",
    to: "2026-11-21",
    scope: "2",
    local: "absent",
    delivery: "pending",
    production: "finished",
    cleanup: true,
  });
  assert.equal(matches.length, 200);
  assert.equal(pagination(matches, 1).items.length, 24);
  assert.equal(pagination(matches, 99).items.length, 8);
  assert.equal(selectJobs(jobs, { ...defaults, scope: "1" }).length, 0);
  assert.deepEqual(
    selectJobs(jobs, { ...defaults, view: "all", query: "#600" }).map(
      (j) => j.id,
    ),
    [600],
  );
});
test("producción, entrega y pendientes anteriores son independientes", () => {
  const sample = ["none", "delivered", "verified", "verified"].map(
    (delivery, i) => ({
      ...base,
      delivery,
      id: i,
      unverified: i === 1 || i === 3,
    }),
  );
  assert.deepEqual(
    selectJobs(sample, defaults).map((j) => j.id),
    [0, 1, 3],
  );
  assert.deepEqual(
    selectJobs(sample, { ...defaults, view: "closed" }).map((j) => j.id),
    [2],
  );
  assert.equal(
    selectJobs(sample, { ...defaults, view: "all", delivery: "any" }).length,
    3,
  );
});
test("retirados y archivados recuperables en Todos, acceso incierto no equivale a ausencia", () => {
  const rows = [
    { ...base, lifecycle: "removed" },
    { ...base, lifecycle: "archived" },
    { ...base, availability: "unknown" },
    { ...base, folder: null },
  ];
  assert.equal(
    selectJobs(rows, { ...defaults, view: "all", lifecycle: "removed" }).length,
    1,
  );
  assert.equal(
    selectJobs(rows, { ...defaults, view: "all", local: "absent" }).length,
    3,
  );
});

test("Cierre por ciclo admite producción, entrega directa y verificación", () => {
  const row = {
    ...base,
    production: "finished",
    delivery: "none",
    unverified: false,
  };
  const closed = (r) =>
    selectJobs([r], { ...defaults, view: "closed" }).length === 1;
  assert.ok(!closed(row));
  assert.ok(closed({ ...row, close_rule: "production" }));
  assert.ok(!closed({ ...row, delivery: "delivered", unverified: true }));
  assert.ok(
    closed({
      ...row,
      close_rule: "delivered",
      delivery: "delivered",
      unverified: true,
    }),
  );
  assert.ok(closed({ ...row, delivery: "verified" }));
  assert.ok(
    !closed({ ...row, production: "pending", historical_delivery: "verified" }),
  );
  for (const view of ["archived", "removed"])
    assert.equal(
      selectJobs([{ ...row, lifecycle: view }, row], { ...defaults, view })
        .length,
      1,
    );
});
