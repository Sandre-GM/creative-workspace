import { registerHooks } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

// Node needs an explicit extension for the one import Vite resolves in this module.
const contextUrl = new URL("../src/jobContext.ts", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      context.parentURL === contextUrl && specifier === "./jobFilters"
        ? "./jobFilters.ts"
        : specifier,
      context,
    );
  },
});
const { deriveJobContext, deliveryCycleLabel } = await import(contextUrl);
hooks.deregister();

const job = {
  day: "01-03-24",
  production: "finished",
  close_rule: "verified",
  delivery: "none",
  unverified: false,
  current_revision: null,
  lifecycle: "current",
  folder: "Muestra",
  status: "ready",
  detail: "",
  availability: "available",
  retention: "unspecified",
};

const deliveryCases = [
  { delivery: "none", unverified: false },
  { delivery: "delivered", unverified: true },
  { delivery: "verified", unverified: true },
  { delivery: "verified", unverified: false },
];
const expectedFinished = {
  production: ["closed", "closed", "closed", "closed"],
  delivered: ["needsDelivery", "closed", "closed", "closed"],
  verified: ["needsDelivery", "needsVerification", "remainingVerifications", "closed"],
};

for (const production of ["pending", "active", "review", "waiting", "finished"]) {
  for (const [close_rule, expected] of Object.entries(expectedFinished)) {
    for (const [index, delivery] of deliveryCases.entries()) {
      const expectedSituation = production === "finished" ? expected[index] : production;
      test(`situación: ${production} / ${close_rule} / ${delivery.delivery} / sin verificar: ${delivery.unverified}`, () => {
        const context = deriveJobContext({ ...job, production, close_rule, ...delivery });
        assert.equal(context.situation, expectedSituation);
        const required = production !== "finished" ? "required" : null;
        assert.equal(context.verification, !delivery.unverified ? null : close_rule === "verified" ? required : "optional");
      });
    }
  }
}

test("una entrega histórica y su enlace conservan separado el ciclo vigente", () => {
  const context = deriveJobContext({ ...job, current_revision: 42, historical_delivery: "verified", link_id: 9 });
  assert.equal(context.situation, "needsDelivery");
  assert.deepEqual(context.delivery, { state: "none", revision: 42 });
  assert.equal(deliveryCycleLabel(null, 42), "Entrega histórica · Encargo original");
  assert.equal(deliveryCycleLabel(42, 42), "Ciclo vigente · Revisión #42");
  assert.equal(deliveryCycleLabel(12, 42), "Entrega histórica · Revisión #12");
  assert.equal(deliveryCycleLabel(null, null), "Ciclo vigente · Encargo original");
});

test("la disponibilidad, conservación y verificación se derivan de forma independiente", () => {
  const sample = { ...job, production: "review", delivery: "verified", unverified: true, retention: "conflict" };
  const context = deriveJobContext({ ...sample, availability: "unknown" });
  assert.equal(context.situation, "review");
  assert.equal(context.verification, "required");
  assert.equal(context.retention, "conflict");
  assert.deepEqual(context.local, { kind: "unknown", warning: true });
  assert.deepEqual(deriveJobContext({ ...sample, availability: "missing" }).local, { kind: "missing", warning: true });
  assert.deepEqual(deriveJobContext({ ...job, close_rule: "production", availability: "missing" }).local, { kind: "missing", warning: true });
  assert.deepEqual(deriveJobContext({ ...job, availability: "available" }).local, { kind: "available", warning: false });
  assert.deepEqual(deriveJobContext({ ...job, availability: "unchecked" }).local, { kind: "unchecked", warning: false });
  assert.equal(deriveJobContext({ ...job, retention: "protect" }).retention, "protect");
  assert.equal(deriveJobContext({ ...job, retention: "review" }).retention, "review");
  for (const retention of ["unspecified", "keep"]) {
    assert.equal(deriveJobContext({ ...job, retention }).retention, null);
  }
});

test("la limpieza confirmada conserva el cierre y suprime la indicación de limpieza futura", () => {
  const context = deriveJobContext({ ...job, close_rule: "production", retention: "review", availability: "cleaned" });
  assert.equal(context.situation, "closed");
  assert.deepEqual(context.local, { kind: "cleaned", warning: false });
  assert.equal(context.retention, null);
});

test("una carpeta sin asignar conserva el diagnóstico de creación", () => {
  const sample = { ...job, folder: null, availability: "unlinked" };
  assert.deepEqual(deriveJobContext({ ...sample, status: "none" }).local, { kind: "unlinked", warning: false });
  assert.deepEqual(deriveJobContext({ ...sample, status: "pending" }).local, { kind: "creationPending", warning: false });
  assert.deepEqual(deriveJobContext({ ...sample, status: "error", detail: "Colisión ficticia" }).local, {
    kind: "creationError",
    warning: true,
    detail: "Colisión ficticia",
  });
});

for (const lifecycle of ["archived", "removed"]) {
  test(`contexto administrativo: ${lifecycle}`, () => {
    const sample = { ...job, lifecycle, production: "review", delivery: "delivered", unverified: true, retention: "conflict" };
    const context = deriveJobContext({ ...sample, availability: "missing" });
    assert.equal(context.administrative, lifecycle);
    assert.equal(context.situation, "review");
    assert.equal(context.verification, "recorded");
    assert.equal(context.retention, "conflict");
    assert.deepEqual(context.local, { kind: "missing", warning: false });
    assert.equal(deriveJobContext({ ...sample, availability: "unknown" }).local.warning, true);
    assert.equal(deriveJobContext({ ...sample, folder: null, status: "error" }).local.warning, true);
  });
}
