function fixture() {
  const oldDate = "2026-11-21T10:00:00Z";
  const base = {
    day: "11-20-26", folder: "Muestra", checked_at: null, availability: "available", status: "ready",
    current_revision: null, admin_notes: "", priority: null, relation_kind: null, source_id: null,
    link_id: null, scopes: "", production: "active", close_rule: "verified", detail: "",
    delivery: "verified", unverified: false, historical_delivery: null, retention: "review", lifecycle: "current",
  };
  const records = [
    { ...base, id: 1, name: "Cartel de muestra" },
    { ...base, id: 2, name: "Folleto de muestra" },
    { ...base, id: 3, name: "Etiqueta de otro cliente" },
  ];
  const rows = {
    1: [{
      id: 11, origin: base.day, path: "11-20-26/Cartel", absolute: "Laboratorio/Demo/11-20-26/Cartel",
      kind: "Encargo", checked: oldDate, measured: oldDate, state: "Disponible", risk: "",
      bytes: 4, files: 1, skipped: 0, protected: false, retired: null,
      eligible: false, has_evidence: false, reason: "Repetir el análisis después de verificar la entrega.",
      claims: [{ job: 1, name: records[0].name, revision: null, current_revision: null, retention: "review", lifecycle: "current", link: null }],
    }],
    2: [],
  };
  const state = { calls: [], running: null, conflict: false, holdCancel: false, releaseCancel: null };
  window.scanFixture = state;
  let generation = 0;
  const results = { 1: [], 2: [] };

  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      state.calls.push({ cmd, args: structuredClone(args) });
      switch (cmd) {
        case "initialize": return "ready";
        case "clients": return [
          { id: 1, name: "Cliente ficticio A", root: "Demo" },
          { id: 2, name: "Cliente ficticio B", root: "Demo B" },
        ];
        case "jobs": return structuredClone(args.client === 1 ? records.slice(0, 2) : records.slice(2));
        case "list_scopes":
        case "list_scope_memberships": return [];
        case "check_folder": return;
        case "job_detail": return { policy: {}, original: "Laboratorio/Demo/Muestra", revisions: [], deliveries: [] };
        case "storage_list": return structuredClone(rows[args.client]);
        case "storage_assessment":
          return structuredClone(rows[args.client]
            .filter(row => row.claims.some(claim => claim.job === args.job))
            .map(row => ({ ...row, history: results[args.client] })));
        case "storage_summary": return { total: args.client === 1 ? 4 : null, sent: 0, warning: "", history: [] };
        case "storage_scan":
          if (state.conflict) {
            state.conflict = false;
            throw Error("Análisis ya en curso.");
          }
          if (state.running) throw Error("Hay otro análisis en curso.");
          return new Promise((resolve, reject) => {
            state.running = {
              client: args.client,
              finish() {
                const date = `2026-11-${22 + generation++}T12:00:00Z`;
                for (const row of rows[args.client]) {
                  Object.assign(row, {
                    checked: date, measured: date, eligible: true, has_evidence: true,
                    reason: "Ciclo entregado y verificado.",
                  });
                }
                state.running = null;
                resolve(structuredClone(rows[args.client]));
              },
              cancel() {
                state.running = null;
                reject("Análisis cancelado. Se conserva el inventario anterior.");
              },
            };
          });
        case "storage_cancel":
          if (state.running?.client !== args.client) throw Error("Cancelación ajena");
          state.running.cancel();
          if (state.holdCancel) return new Promise(resolve => { state.releaseCancel = resolve; });
          return;
        case "cleanup_local_folder":
          return { id: args.selection.id, status: args.action === "open" ? "Apertura solicitada" : "Carpeta disponible", detail: "" };
        case "cleanup_review":
          return args.selection.map(item => {
            const row = rows[args.client].find(row => row.id === item.id);
            if (item.checked !== row?.checked || item.expected.job !== 1) throw Error("Selección anterior");
            return { id: item.id, status: "Comprobación correcta", detail: "Muestra comprobada." };
          });
        default: throw Error("IPC inesperado: " + cmd);
      }
    },
  };
}

async function exercise() {
  const state = window.scanFixture;
  const find = (selector, text) => [...document.querySelectorAll(selector)]
    .find(node => node.checkVisibility() && node.textContent.trim().includes(text));
  const wait = async (read, label) => {
    for (let i = 0; i < 100; i++) {
      const result = read();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 16));
    }
    throw Error("Tiempo agotado: " + label);
  };
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const button = text => find("button", text);
  const inventoryScan = () => [...document.querySelectorAll("button")].find(node =>
    node.checkVisibility() && /^(Analizar carpetas|Actualizar análisis)$/.test(node.textContent));
  const click = async text => (await wait(() => {
    const target = button(text);
    return target && !target.disabled && target;
  }, text)).click();
  const calls = command => state.calls.filter(call => call.cmd === command);
  const title = name => find("#detail-title", name);
  const assessmentText = () => document.querySelector(".cleanupFolder")?.textContent;
  const waitingForScan = () => wait(() => state.running, "análisis en ejecución");
  async function openAssessment(name) {
    await click(name);
    (await wait(() => find("main button", "Archivos"), "pestaña Archivos de la ficha")).click();
    await click("Revisar archivos");
  }

  try {
    await openAssessment("Cartel de muestra");
    await wait(() => button("Analizar carpetas del cliente"), "acción para un análisis desactualizado");
    const original = assessmentText();
    assert(original.includes("Candidato bloqueado") && !calls("storage_scan").length &&
      find("p", "todo el inventario del cliente"), "El alcance o el inicio explícito no se respetó");
    state.conflict = true;
    await click("Analizar carpetas del cliente");
    await wait(() => find("[role=alert]", "Análisis ya en curso"), "conflicto comunicado por Rust");
    assert(!button("Cancelar análisis") && !calls("storage_cancel").length, "La ficha ofreció cancelar un análisis ajeno");

    await click("Analizar carpetas del cliente");
    await waitingForScan();
    assert(find("[role=status]", "Analizando") && button("Revisar carpeta").disabled, "La ficha ocultó la ejecución o permitió revisar una observación en cambio");
    state.holdCancel = true;
    await click("Cancelar análisis");
    await wait(() => state.releaseCancel, "cancelación pendiente");
    assert(button("Analizar carpetas del cliente").disabled && button("Cancelar análisis").disabled,
      "La cancelación pendiente permitió otra ejecución");
    state.releaseCancel();
    state.holdCancel = false;
    await wait(() => find("[role=status]", "Se conserva el inventario anterior"), "cancelación en ficha");
    assert(title("Cartel de muestra") && assessmentText() === original &&
      calls("storage_cancel").length === 1 && calls("storage_cancel")[0].args.client === 1,
      "Cancelar cambió la ficha, la observación o el cliente");

    await click("Analizar carpetas del cliente");
    const refresh = await waitingForScan();
    const readsBefore = calls("storage_assessment").length;
    refresh.finish();
    await wait(() => assessmentText()?.includes("Candidato para limpieza"), "dictamen actualizado");
    assert(title("Cartel de muestra") && assessmentText() !== original &&
      calls("storage_assessment").length === readsBefore + 1 &&
      calls("storage_assessment").at(-1).args.job === 1 && !calls("cleanup_review").length &&
      !button("Analizar carpetas del cliente"), "Se perdió el contexto o se comprobó automáticamente");
    await click("Revisar carpeta");
    await click("Abrir en Explorador");
    await wait(() => find(".cleanupDialog", "Cuando termines en Explorer"), "preparación y apertura");
    const reviewed = calls("cleanup_review").at(-1).args.selection[0];
    assert(reviewed.checked === "2026-11-22T12:00:00Z" && reviewed.expected.job === 1,
      "La revisión usó la observación anterior");
    await click("Finalizar limpieza");
    await wait(() => find(".cleanupDialog", "Sin cambios observados"), "resultado");
    await click("Finalizar");
    await click("Volver a encargos");

    await openAssessment("Folleto de muestra");
    await wait(() => find("p", "Sin medición de una carpeta vinculada"), "caso sin inventario");
    await click("Analizar carpetas del cliente");
    const fromJob = await waitingForScan();
    await click("Volver a encargos");
    await click("Archivos");
    await wait(() => find("[role=status]", "Hay otro análisis en curso"), "concurrencia en Archivos");
    assert(!button("Cancelar análisis") && inventoryScan()?.disabled &&
      calls("storage_cancel").length === 1, "Archivos interfirió con el análisis de la ficha");
    fromJob.finish();
    (await wait(() => inventoryScan() && !inventoryScan().disabled && inventoryScan(), "inventario disponible tras el análisis")).click();
    const fromStorage = await waitingForScan();
    await click("Encargos");
    await openAssessment("Folleto de muestra");
    await wait(() => find("[role=status]", "Hay otro análisis en curso"), "concurrencia en ficha");
    assert(button("Analizar carpetas del cliente").disabled && !button("Cancelar análisis") &&
      calls("storage_cancel").length === 1, "La ficha interfirió con el análisis de Archivos");
    await click("Volver a encargos");
    await openAssessment("Cartel de muestra");
    const oldCartel = await wait(() => assessmentText(), "observación anterior de Cartel");
    fromStorage.finish();
    await wait(() => assessmentText() && assessmentText() !== oldCartel, "nueva consulta del encargo activo");
    assert(title("Cartel de muestra") && calls("storage_assessment").at(-1).args.job === 1,
      "La respuesta se aplicó a otro encargo");

    await click("Volver a encargos");
    await openAssessment("Folleto de muestra");
    await click("Analizar carpetas del cliente");
    const beforeSwitch = await waitingForScan();
    await click("Cliente ficticio B");
    await openAssessment("Etiqueta de otro cliente");
    await wait(() => find("[role=status]", "Hay otro análisis en curso"), "aviso para el segundo cliente");
    const readsB = calls("storage_assessment").filter(call => call.args.client === 2).length;
    beforeSwitch.finish();
    await wait(() => !button("Analizar carpetas del cliente").disabled, "fin del análisis del primer cliente");
    assert(title("Etiqueta de otro cliente") && !assessmentText() && !button("Cancelar análisis") &&
      calls("storage_assessment").filter(call => call.args.client === 2).length === readsB &&
      calls("storage_cancel").length === 1, "El análisis anterior afectó al cliente activo");
    assert(calls("cleanup_review").length === 1 && !state.calls.some(({ cmd }) =>
      ["scan_job", "storage_open", "open_job", "open_revision", "supervised_lab", "launch_lab", "open_recycle_bin"].includes(cmd)),
    "La actualización invocó una acción ajena al análisis");
    assert(document.documentElement.scrollWidth <= innerWidth + 1, "Desbordamiento horizontal");
    document.title = `PASS análisis contextual ${innerWidth}x${innerHeight} DPR ${devicePixelRatio}`;
  } catch (error) {
    document.title = "FAIL " + error.message;
  }
}

module.exports = { fixture, exercise };
