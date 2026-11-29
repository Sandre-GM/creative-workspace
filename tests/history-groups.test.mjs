import test from "node:test";
import assert from "node:assert/strict";
import { indexWorkHistory, searchWorkHistory } from "../src/historyGroups.ts";
import { defaults, pagination, selectJobs } from "../src/jobFilters.ts";

const job = (id, day, fields = {}) => ({
  id, day, name: `Encargo ficticio ${id}`, folder: null, lifecycle: "current",
  scopes: "", production: "pending", delivery: "none", ...fields,
});
const item = (job, fields = {}) => ({
  title: `Vínculo ${job}`, job, job_name: `Nombre registrado ${job}`, kind: "linked",
  priority: null, added_at: null, ...fields,
});
const scope = (id, created, items, original = "") => ({ id, created, items, original });
const resultIds = (results) => results.map(({ group }) => group.id);

test("ordena jornadas por fecha de registro y conserva los vínculos sin duplicar encargos", () => {
  const earlier = job(7, "12-31-25", { scopes: "3" });
  const independent = job(8, earlier.day);
  const current = job(9, "01-01-26", { production: "active" });
  const sample = [earlier, job(10, "11-30-25"), independent, current, earlier, job(1, "12-31-99")];
  const scopes = [
    scope(3, "2025-12-31T16:00:00Z", [item(7), item(7, { kind: "revision" })]),
    scope(2, "2025-11-30T16:00:00Z", [item(9, { added_at: "2026-01-03T16:00:00Z" }), item(7)]),
  ];
  const index = indexWorkHistory(sample, scopes);
  const days = searchWorkHistory(index, "day", "", false);
  assert.deepEqual(resultIds(days), ["01-01-26", "12-31-25", "11-30-25", "12-31-99"]);
  assert.deepEqual(days[1].group.jobs.map(({ id }) => id), [7, 8]);
  assert.deepEqual([...index.associations.get(7)], [3, 2]);
  assert.deepEqual([...index.associations.get(8)], []);
  assert.equal(days[1].group.jobs[1].folder, null);
  const olderScope = searchWorkHistory(index, "scope", "#2", false)[0].group.scope;
  assert.equal(olderScope.items[0].added_at, "2026-01-03T16:00:00Z");
  assert.equal(index.byJob.get(olderScope.items[0].job).day, "01-01-26");
  assert.equal(selectJobs([earlier, current], defaults).includes(earlier), true);
});

test("incluye estados administrativos elegibles y busca en todo el contexto del grupo", () => {
  const archived = job(7, "01-01-26", { name: "Álbum archivado", lifecycle: "archived" });
  const closed = job(8, archived.day, { production: "finished", close_rule: "production" });
  const removed = job(70, archived.day, { name: "Retiro ficticio", lifecycle: "removed" });
  const original = "P1: Ilustración\n  Texto original con espacios";
  const groups = indexWorkHistory([archived, closed, removed, job(99, "02-01-26", { lifecycle: "removed" })], [
    scope(12, "2026-01-03T16:00:00Z", [item(7, { title: "Álbum" }), item(8), item(70)], original),
  ]);
  assert.deepEqual(resultIds(searchWorkHistory(groups, "day", "", false)), [archived.day]);
  for (const query of ["album archivado", "#7"]) {
    const [day] = searchWorkHistory(groups, "day", query, false);
    assert.deepEqual([...day.matches], [7]);
    assert.equal(day.count, 2);
  }
  for (const query of ["01-01-26", "2026-01-01", "01/01/2026", "1/1/2026"]) {
    assert.equal(searchWorkHistory(groups, "day", query, false)[0].groupMatch, true);
  }
  assert.deepEqual(searchWorkHistory(groups, "day", "#70", false), []);
  assert.equal(searchWorkHistory(groups, "day", "#70", true)[0].count, 3);
  assert.deepEqual(searchWorkHistory(groups, "scope", "retiro ficticio", false), []);
  assert.deepEqual([...searchWorkHistory(groups, "scope", "retiro ficticio", true)[0].matches], [2]);
  const [instruction] = searchWorkHistory(groups, "scope", "ilustracion", false);
  assert.equal(instruction.originalMatch, true);
  assert.equal(instruction.group.scope.original, original);
  assert.equal(instruction.count, 2);
  assert.deepEqual([...searchWorkHistory(groups, "scope", "album", false)[0].matches], [0]);
});

test("encuentra coincidencias fuera de la página visible en días y scopes", () => {
  const days = Array.from({ length: 45 }, (_, n) => new Date(Date.UTC(2025, 11, n + 1)).toISOString().slice(0, 10));
  const jobs = days.map((date, n) => job(n + 1, `${date.slice(5)}-${date.slice(2, 4)}`));
  const scopes = days.map((date, n) => scope(n + 1, date + "T16:00:00Z", [item(n + 1)], n === 0 ? "Instrucción única" : ""));
  const index = indexWorkHistory(jobs, scopes);
  for (const [mode, query, id] of [["day", "#1", "12-01-25"], ["scope", "instruccion unica", "1"]]) {
    const unfiltered = pagination(searchWorkHistory(index, mode, "", false), 1);
    assert.equal(unfiltered.items.length, 24);
    assert.equal(unfiltered.pages, 2);
    assert.equal(resultIds(unfiltered.items).includes(id), false);
    assert.deepEqual(resultIds(pagination(searchWorkHistory(index, mode, query, false), 1).items), [id]);
  }
});
