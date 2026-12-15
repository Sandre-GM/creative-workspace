function fixture() {
  const day = "11-20-26";
  const jobDefaults = {
    day, folder: "Muestra", checked_at: null, availability: "available", status: "ready",
    current_revision: null, admin_notes: "", priority: null, relation_kind: null, source_id: null,
    link_id: null, scopes: "", production: "finished", close_rule: "verified", detail: "",
    delivery: "verified", unverified: false, historical_delivery: null, retention: "review", lifecycle: "current",
  };
  const jobs = [
    { id: 1, name: "Cartel archivado", lifecycle: "archived" },
    { id: 2, name: "Folleto sin decisión", retention: "unspecified", production: "pending" },
    { id: 3, name: "Muestra retirada", lifecycle: "removed" },
    { id: 4, name: "Etiqueta sin huella" },
  ].map(job => ({ ...jobDefaults, ...job }));
  const rows = [
    { id: 11, bytes: 0, eligible: true, has_evidence: true, reason: "Ciclo comprobable." },
    { id: 12, bytes: null, eligible: false, has_evidence: false, reason: "La política de conservación bloquea la candidatura." },
    { id: 13, bytes: 20, eligible: false, has_evidence: true, reason: "Registro en papelera. Requiere revisión." },
    { id: 14, bytes: 200, eligible: true, has_evidence: false, reason: "Ciclo comprobable." },
    { id: 15, bytes: null, eligible: true, has_evidence: false, reason: "Medición sin tamaño." },
  ].map((row, index) => {
    const job = jobs[index] ?? { ...jobDefaults, id: 5, name: "Muestra sin tamaño" };
    return {
      origin: day, kind: "Encargo", checked: "2026-11-22T12:00:00Z",
      measured: row.bytes === null ? null : "2026-11-21T12:00:00Z", skipped: 0,
      files: row.bytes === null ? null : 1, protected: false, retired: null, state: "Disponible", risk: "",
      absolute: `Laboratorio/Demo/${day}/${job.name}`, path: `${day}\\${job.name}`,
      claims: [{ job: job.id, name: job.name, revision: null, current_revision: null,
        link: null, retention: job.retention, lifecycle: job.lifecycle }],
      ...row,
    };
  });
  const calls = [];
  const events = [];
  const receipts = new Map();
  const control = {
    calls, holdAssessment: false, holdScan: false, releaseAssessment: null, releaseScan: null,
    folderAbsent: false,
    nativeObservation: false,
    enableAuthorization() {
      Object.assign(rows.find(row => row.id === 14), {
        eligible: false, can_authorize: true, has_evidence: true, reason: "Cambios locales acreditados.",
      });
    },
    requireAuthorizationForArchivedJob() {
      Object.assign(rows[0], { eligible: false, can_authorize: true, reason: "Cambios locales acreditados." });
    },
    addCandidates() {
      for (let i = 1; i <= 105; i++) {
        const name = "Lote visible " + String(i).padStart(3, "0");
        rows.push({
          ...rows[0], id: 100 + i, bytes: 1,
          path: day + "\\" + name, absolute: "Laboratorio/Demo/" + day + "/" + name,
          claims: [{ ...rows[0].claims[0], job: 100 + i, name }],
        });
      }
    },
  };
  window.cleanupFixture = control;
  async function evidence(args) {
    const progress = window.cwIpcCallbacks.get(args.progress.id);
    progress({ index: 0, message: { stage: "reading_evidence", activity: { read: 65536 } } });
    if (control.holdWork) {
      await new Promise((resolve, reject) => {
        control.workOperation = args.operation;
        control.cancelWork = () => {
          progress({ index: 1, end: true });
          reject("Comprobación de limpieza cancelada.");
        };
      });
    }
    progress({ index: 1, end: true });
  }

  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      calls.push({ cmd, args: structuredClone(args) });
      switch (cmd) {
        case "initialize": return "ready";
        case "clients": return [
          { id: 1, name: "Cliente ficticio A", root: "Demo" },
          { id: 2, name: "Cliente ficticio B", root: "Demo B" },
        ];
        case "jobs": return args.client === 1 ? structuredClone(jobs) : [];
        case "list_scopes":
        case "list_scope_memberships": return [];
        case "check_folder": return;
        case "job_detail": return { policy: {}, original: "Laboratorio/Demo/Muestra", revisions: [], deliveries: [] };
        case "storage_summary": return { total: args.client === 1 ? 220 : null, sent: 0, warning: "",
          history: args.client === 1 ? structuredClone(events) : [] };
        case "storage_list": return args.client === 1 ? structuredClone(rows) : [];
        case "update_state": {
          const job = jobs.find(item => item.id === args.job);
          if (args.client !== 1 || !job || args.field !== "retention") throw Error("Política fuera de contexto");
          job.retention = args.value;
          for (const row of rows) for (const claim of row.claims.filter(item => item.job === job.id)) {
            claim.retention = args.value;
            row.eligible = args.value === "review" && row.id === 11 && row.state === "Disponible";
            row.reason = row.eligible ? "Ciclo comprobable." : "La política de conservación bloquea la candidatura.";
          }
          return;
        }
        case "storage_scan": {
          const progress = window.cwIpcCallbacks.get(args.progress.id);
          progress({ index: 0, message: { client: args.client, operation: args.operation, stage: "preparing", count: null } });
          if (control.holdScan) {
            return new Promise((resolve, reject) => {
              control.releaseScan = (completed = false) => {
                progress({ index: 1, end: true });
                if (completed) {
                  rows.forEach(row => { row.checked = "2026-11-23T12:00:00Z"; });
                  resolve({ rows: structuredClone(rows), checked_at: "2026-11-23T12:00:00Z", warning: "" });
                } else reject("Análisis cancelado. Se conserva el inventario anterior.");
              };
            });
          }
          rows.forEach(row => { row.checked = "2026-11-23T12:00:00Z"; });
          progress({ index: 1, end: true });
          return { rows: structuredClone(rows), checked_at: "2026-11-23T12:00:00Z", warning: "" };
        }
        case "storage_cancel":
          control.releaseScan?.();
          return;
        case "storage_assessment": {
          const result = rows.filter(row => row.claims.some(claim => claim.job === args.job))
            .map(row => ({ ...row, history: events.filter(event => event.path === row.path) }));
          if (control.holdAssessment) {
            return new Promise(resolve => { control.releaseAssessment = () => resolve(structuredClone(result)); });
          }
          return structuredClone(result);
        }
        case "cleanup_local_folder": {
          const { selection, action } = args;
          const row = rows.find(row => row.id === selection.id);
          if (args.client !== 1 || !row?.eligible || row.checked !== selection.checked ||
              (selection.expected.job !== null && selection.expected.job !== row.claims[0].job) ||
              "path" in selection || !["open", "check"].includes(action)) {
            throw Error("Destino ficticio inválido");
          }
          if (action === "check" && control.checkError) throw Error("Acceso ficticio rechazado");
          if (action === "check" && control.folderAbsent) {
            row.checked = "2026-11-24T12:00:00Z";
            row.state = "Ruta no encontrada";
            row.eligible = false;
            row.has_evidence = false;
            row.can_confirm_removal = true;
            return { id: row.id, stale: true, status: "Carpeta ausente", detail: "Se conserva su vínculo histórico.",
              observed_at: control.nativeObservation ? row.checked : undefined };
          }
          if (action === "open") {
            await evidence(args);
            events.push({ path: row.path, started: row.checked, result: "Comprobación correcta", detail: row.reason });
          }
          return { id: row.id, status: action === "open" ? "Apertura solicitada" : "Carpeta disponible", detail: "" };
        }
        case "cleanup_cancel":
          if (args.client === 1 && args.operation === control.workOperation) control.cancelWork?.();
          return;
        case "cleanup_decision": {
          const row = rows.find(row => row.id === args.folder);
          if (args.client !== 1 || row?.checked !== args.checked) throw Error("Decisión ficticia desactualizada");
          if (args.decision === "authorize" && row.can_authorize) {
            await evidence(args);
            Object.assign(row, { eligible: true, can_authorize: false, authorization_active: true });
          } else if (args.decision === "confirm_removal" && row.can_confirm_removal) {
            Object.assign(row, { cleaned_at: row.checked, state: "Limpiada", can_confirm_removal: false, eligible: false });
            jobs.find(job => job.id === row.claims[0].job).availability = "cleaned";
          } else {
            throw Error("Decisión ficticia incompatible");
          }
          return;
        }
        case "cleanup_review": {
          const outcomes = [];
          for (const item of args.selection) {
            const row = rows.find(row => row.id === item.id);
            if (args.client !== 1 || !row || !item.expected ||
                (item.expected.job !== null && item.expected.job !== row.claims[0].job)) {
              throw Error("Contexto ficticio inválido");
            }
            const key = args.request + "/" + row.id;
            if (item.checked !== row.checked) {
              outcomes.push({ id: row.id, stale: true, status: "Selección desactualizada", detail: "Actualiza la evaluación." });
              continue;
            }
            if (!receipts.has(key)) {
              const status = args.action === "review" ? (row.eligible ? "Comprobación correcta" : "Comprobación bloqueada")
                : args.action === "simulate" ? "Simulación" : "Operación cancelada";
              const detail = args.action === "review" ? row.reason : "Vista previa registrada.";
              receipts.set(key, { id: row.id, status, detail });
              events.push({ path: row.path, started: row.checked, result: status, detail });
            }
            outcomes.push(receipts.get(key));
          }
          return outcomes;
        }
        default: throw Error("IPC inesperado: " + cmd);
      }
    },
  };
}

async function exercise() {
  const state = window.cleanupFixture;
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const find = (selector, text, root = document) => [...root.querySelectorAll(selector)]
    .find(node => node.checkVisibility() && (node.textContent.includes(text) || node.getAttribute("aria-label") === text));
  const wait = async (read, label) => {
    for (let i = 0; i < 120; i++) {
      const result = read();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 16));
    }
    throw Error("Tiempo agotado: " + label);
  };
  const click = async (text, root = document, selector = "button") =>
    (await wait(() => {
      const element = find(selector, text, root);
      return element && !element.disabled && element;
    }, text)).click();
  const dialog = () => document.querySelector(".cleanupDialog[open]");
  const operations = () => state.calls.filter(call => call.cmd === "cleanup_review").map(call => call.args);
  const local = () => state.calls.filter(call => call.cmd === "cleanup_local_folder").map(call => call.args);
  const fit = () => assert(document.documentElement.scrollWidth <= innerWidth + 1, "Desbordamiento horizontal");
  function filter(value, index = 0) {
    const select = document.querySelectorAll(".storageFilters select")[index];
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function search(value) {
    const input = document.querySelector(".storageFilters input[type=search]");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const selection = () => document.querySelector('[aria-label="Selección de limpieza"]');
  const subtotal = () => selection()?.querySelector('[role="status"] p:last-child')?.textContent.split(" · Tamaño")[0] ?? "Ninguna carpeta seleccionada";
  const preview = () => selection()?.querySelector('[role="status"] p')?.textContent ?? "";
  async function scan() {
    const action = await wait(() => [...document.querySelectorAll("button")].find(button =>
      button.checkVisibility() && !button.disabled && /^(Analizar carpetas|Actualizar análisis)$/.test(button.textContent)), "acción de análisis");
    action.click();
  }
  async function folderControl(name) {
    const summary = await wait(() => find(".inventoryRow summary", name), name);
    return { summary, box: summary.closest(".inventoryRow").querySelector('input[type="checkbox"]') };
  }
  async function selectFolder(name) {
    const { summary, box } = await folderControl(name);
    const open = summary.parentElement.open;
    assert(box?.checkVisibility() && box.getAttribute("aria-label").includes(name), "Casilla inaccesible: " + name);
    box.focus();
    assert(document.activeElement === box, "La casilla no recibe el foco");
    box.click();
    assert(summary.parentElement.open === open, "Seleccionar alteró el desplegable");
  }

  try {
    await click("Archivados");
    state.requireAuthorizationForArchivedJob();
    await click("Cartel archivado");
    const header = document.querySelector("main.jobDetail");
    await click("Autorizar limpieza", header);
    const confirmation = await wait(() => find("dialog[open]", "¿Autorizar limpieza de esta carpeta?"), "diálogo compartido");
    state.holdWork = true;
    await click("Autorizar limpieza", confirmation);
    await wait(() => confirmation.querySelector('[role="progressbar"]') &&
      find("[role=status]", "64 KiB leídos para evidencia", confirmation), "actividad de autorización");
    await click("Cancelar comprobación", confirmation);
    await wait(() => find("[role=alert]", "Comprobación de limpieza cancelada.", confirmation), "autorización cancelada");
    assert(state.calls.filter(call => call.cmd === "storage_assessment").length === 1,
      "Se reevaluó una autorización cancelada");
    state.holdWork = false;
    await click("Autorizar limpieza", confirmation);
    await wait(() => !find("dialog[open]", "¿Autorizar limpieza") && !find("button", "Autorizar limpieza", header), "autorización resuelta");
    const priorDecisions = state.calls.filter(call => call.cmd === "cleanup_decision").length;
    await click("Archivos", document.querySelector("main.jobDetail"));
    await wait(() => find(".jobDetail", "Candidato para limpieza"), "dictamen visible sin desplegar la revisión");
    assert(state.calls.filter(call => call.cmd === "storage_assessment").length === 2 &&
      !operations().length && !local().length && !dialog(), "Consultar el dictamen inició una revisión");
    await click("Revisar archivos");
    await click("Diagnóstico de carpeta", document, "summary");
    await wait(() => find(".cleanupFolder", "Candidato para limpieza"), "dictamen del archivado");
    assert(find(".cleanupFolder", "0 B") && find(".cleanupFolder", "Medición ·") &&
      find(".cleanupFolder", "Ciclo vigente") && find(".cleanupFolder", "Archivado"),
      "La ficha perdió tamaño cero, fechas o contexto");
    await click("Revisar carpeta");
    assert(local().length === 0, "La ficha abrió o comprobó la carpeta automáticamente");
    await click("Abrir en Explorador", dialog());
    await wait(() => find(".cleanupDialog", "Cuando termines en Explorer"), "apertura de ficha");
    assert(local().at(-1).selection.id === 11 && local().at(-1).selection.expected.job === 1, "Apertura de ficha ajena");
    await click("Finalizar limpieza", dialog());
    await wait(() => find(".cleanupDialog", "Carpeta disponible"), "disponibilidad en ficha");
    assert(!state.calls.some(({ cmd }) => cmd === "storage_scan"), "La apertura o consulta inició un análisis completo");
    await click("Finalizar", dialog());
    await wait(() => document.activeElement?.textContent === "Revisar archivos", "retorno del foco a ficha");
    await click("Resultados anteriores", document, "summary");
    await wait(() => find("details p", "Comprobación correcta"), "historial de ficha");
    await click("Volver a encargos");
    await click("Archivos");
    const cleanupMode = await wait(() => document.querySelector('.cw-work-area input[type="radio"][value="cleanup"]'), "selector de Limpieza");
    cleanupMode.click();
    await wait(() => find(".inventoryRow summary", "Cartel archivado"), "candidatos iniciales");
    assert(subtotal() === "Ninguna carpeta seleccionada", "Una selección vacía indicó falta de medición");
    filter("undecided");
    await wait(() => find(".inventoryRow summary", "Folleto sin decisión"), "carpeta sin decisión");
    assert(find(".inventoryRow summary", "Sin medición") && !find(".inventoryRow summary", "Cartel archivado"), "Filtro o tamaño desconocido incorrectos");
    filter("blocked");
    await wait(() => find(".inventoryRow summary", "Muestra retirada"), "papelera bloqueada");
    assert(find("button", "Seleccionar candidatos visibles").disabled, "El filtro de bloqueados admite selección conjunta");
    await selectFolder("Muestra retirada");
    await wait(() => subtotal() === "Sin candidatos elegibles", "subtotal de bloqueados con tamaño conocido");
    await click("Revisar selección");
    assert(find(".cleanupDialog", "Candidato bloqueado"),
      "El diálogo presentó un bloqueado como candidato comprobable");
    assert(!find("button", "Abrir en Explorador", dialog()), "Una carpeta bloqueada admitió apertura contextual");
    await click("Cancelar", dialog());
    await wait(() => !dialog(), "cierre de candidatos bloqueados");
    filter("all");
    search("Muestra sin tamaño");
    await click("Seleccionar candidatos visibles");
    await wait(() => subtotal() === "Sin medición" && preview().includes("2 carpetas"), "subtotal de candidato sin tamaño");
    assert(!find(".inventoryRow summary", "Cartel archivado"), "La selección conjunta ignoró la búsqueda");
    await click("Quitar selección");
    await wait(() => subtotal() === "Ninguna carpeta seleccionada", "limpieza de selección");
    search("");
    await click("Etiqueta sin huella", document, ".inventoryRow summary");
    assert(find(".cleanupFolder", "Actualiza el análisis para comprobar"), "No se pidió evidencia vigente");
    await selectFolder("Cartel archivado");
    await wait(() => subtotal() === "0 B", "candidato de cero bytes");
    const { summary, box } = await folderControl("Cartel archivado");
    assert(!summary.parentElement.open, "La selección solo funcionó con la fila abierta");
    summary.click();
    assert(summary.parentElement.open && box.checked, "Expandir perdió la selección");
    summary.click();
    assert(!summary.parentElement.open && box.checked, "Contraer perdió la selección");
    box.click();
    await wait(() => !box.checked && subtotal() === "Ninguna carpeta seleccionada", "deselección con fila contraída");
    assert(!summary.parentElement.open, "Deseleccionar desplegó la fila");
    box.click();
    filter("undecided");
    assert(find("button", "Seleccionar candidatos visibles").disabled, "Candidatos ocultos se podían seleccionar");
    filter("all");
    filter("origin", 1);
    assert((await folderControl("Cartel archivado")).box.checked && preview().includes("1 carpeta"), "Filtrar u ordenar perdió la selección");
    await selectFolder("Folleto sin decisión");
    await click("Revisar selección");
    state.holdWork = true;
    await click("Abrir en Explorador", dialog());
    await wait(() => find(".cleanupDialog [role=status]", "Comprobando contenido e identidad"), "actividad de preparación");
    const cancelled = local().at(-1);
    await click("Cancelar comprobación", dialog());
    await wait(() => find(".cleanupDialog [role=alert]", "Comprobación de limpieza cancelada."), "preparación cancelada");
    state.holdWork = false;
    await click("Abrir en Explorador", dialog());
    await wait(() => find(".cleanupDialog", "Cuando termines en Explorer"), "preparación y apertura de la primera carpeta");
    assert(cancelled.operation !== local().at(-1).operation && local().at(-1).selection.id === 11 &&
      !operations().some(call => call.action === "review"), "Se preparó la selección completa o se reutilizó la operación cancelada");
    fit();
    state.checkError = true;
    await click("Finalizar limpieza", dialog());
    state.checkError = false;
    await wait(() => find(".cleanupDialog", "Candidato bloqueado"), "resultado bloqueado");
    await click("Opciones de revisión", dialog());
    await click("Omitir", dialog());
    await wait(() => find(".cleanupDialog", "Disponibilidad sin confirmar"), "error contextual");
    assert(!find(".cleanupDialog", "Limpieza completada"), "El error se presentó como retirada");
    await click("Finalizar", dialog());
    await scan();
    await wait(() => find(".inventoryRow [role=status]", "Selección desactualizada"), "invalidación del análisis");
    assert(find("button", "Revisar selección").disabled &&
      preview().includes("2 carpetas"), "La selección desapareció o quedó activa");
    await click("Actualizar selección");
    await click("Revisar selección");
    assert(find(".cleanupDialog", "Carpeta 1 de 2"), "Progreso inicial incorrecto");
    const previousLocal = local().length;
    await click("Abrir en Explorador", dialog());
    await wait(() => find(".cleanupDialog", "Cuando termines en Explorer"), "apertura secuencial");
    assert(find(".cleanupDialog", "Carpeta 1 de 2") && local().at(-1).selection.id === 11,
      "La apertura cambió de carpeta o avanzó el recorrido");
    await click("Opciones de revisión", dialog());
    await click("Pausar revisión", dialog());
    await click("Encargos");
    await click("Cliente ficticio B");
    await wait(() => find("header", "Cliente ficticio B"), "segundo cliente");
    assert(!find("button", "Reanudar revisión"), "El segundo cliente recibió una revisión ajena");
    await click("Cliente ficticio A");
    await click("Reanudar revisión");
    assert(find(".cleanupDialog", "Cuando termines en Explorer"), "Se perdió el progreso tras cambiar de cliente");
    await click("Opciones de revisión", dialog());
    await click("Omitir", dialog());
    await wait(() => find(".cleanupDialog", "Carpeta 2 de 2"), "avance tras omisión");
    await click("Opciones de revisión", dialog());
    await click("Omitir", dialog());
    await wait(() => find(".cleanupDialog", "Revisión finalizada"), "fin de la secuencia");
    assert(local().length === previousLocal + 1, "La secuencia hizo consultas o aperturas automáticas");
    await click("Finalizar", dialog());
    await click("Archivos");
    await click("Revisar selección");
    await click("Cancelar", dialog());
    assert(find(".cleanupDialog", "Perderás la selección temporal"), "Falta aviso de abandono");
    await click("Abandonar revisión", dialog());
    await wait(() => !dialog() && !preview(), "abandono de la selección");
    state.holdScan = true;
    await scan();
    await click("Cancelar análisis");
    await wait(() => find("[role=status]", "Análisis cancelado"), "cancelación del análisis");
    state.holdScan = false;
    assert(find(".inventoryRow summary", "Cartel archivado"), "La cancelación perdió la instantánea");

    state.addCandidates();
    await click("Actualizar evaluación");
    await wait(() => !find("button", "Actualizar evaluación").disabled, "carga del lote ficticio");
    await selectFolder("Muestra retirada");
    search("Lote visible");
    await click("Seleccionar candidatos visibles");
    await wait(() => preview().includes("41 carpetas"), "selección de las primeras filas mostradas");
    await click("Mostrar más carpetas");
    await click("Seleccionar candidatos visibles");
    await wait(() => preview().includes("81 carpetas"), "selección sin duplicados");
    await click("Mostrar más carpetas");
    await click("Seleccionar candidatos visibles");
    await wait(() => preview().includes("100 carpetas") && find("[role=status]", "Límite alcanzado"), "límite global de selección");
    assert(subtotal() === "99 B" && find("button", "Seleccionar candidatos visibles").disabled &&
      preview().includes("100 carpetas"), "El límite descartó la selección anterior o sumó una carpeta bloqueada");
    await click("Quitar selección");
    await wait(() => !preview() && subtotal() === "Ninguna carpeta seleccionada", "limpieza del lote");

    search("Cartel archivado");
    const { summary: individual } = await folderControl("Cartel archivado");
    if (!individual.parentElement.open) individual.click();
    await selectFolder("Cartel archivado");
    const conservation = individual.parentElement.querySelector("select");
    conservation.value = "keep";
    conservation.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => find(".inventoryRow [role=status]", "Selección desactualizada"), "invalidación por conservación");
    assert(state.calls.at(-1).args.client === 1 &&
      state.calls.some(call => call.cmd === "update_state" && call.args.job === 1 && call.args.value === "keep"),
      "La conservación cambió un encargo ajeno");
    conservation.value = "review";
    conservation.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => find(".inventoryRow summary", "Candidato para limpieza"), "conservación restituida");
    if (find("button", "Actualizar selección")) await click("Actualizar selección");
    await click("Revisar carpeta", individual.parentElement);
    await click("Abrir en Explorador", dialog());
    await wait(() => find(".cleanupDialog", "Cuando termines en Explorer"), "apertura desde Archivos");
    assert(local().at(-1).selection.id === 11 && local().at(-1).selection.expected.job === null, "Apertura de inventario ajena");
    state.folderAbsent = true;
    await click("Finalizar limpieza", dialog());
    await wait(() => find(".cleanupDialog", "Limpieza completada"), "ausencia desde Archivos");
    assert(!find("button", "Abrir en Explorador", dialog()), "La ausencia permitió reabrir");
    await click("Finalizar", dialog());
    await wait(() => !preview() && find(".inventoryRow", "Ausencia detectada"), "retiro confirmado fuera de la selección");
    assert(local().filter(call => call.action === "open").length === 5, "Se realizaron preparaciones no solicitadas");

    state.enableAuthorization();
    state.nativeObservation = true;
    filter("authorization");
    search("Etiqueta sin huella");
    await click("Actualizar evaluación");
    const authorization = (await folderControl("Etiqueta sin huella")).summary;
    if (!authorization.parentElement.open) authorization.click();
    await click("Autorizar limpieza", authorization.parentElement);
    const decisionDialog = () => document.querySelector("dialog[open]");
    await click("Cancelar", decisionDialog());
    assert(state.calls.filter(call => call.cmd === "cleanup_decision").length === priorDecisions, "Cancelar registró una autorización");
    await click("Autorizar limpieza", authorization.parentElement);
    await click("Autorizar limpieza", decisionDialog());
    filter("eligible");
    const authorized = (await folderControl("Etiqueta sin huella")).summary;
    if (!authorized.parentElement.open) authorized.click();
    await click("Revisar carpeta", authorized.parentElement);
    await click("Abrir en Explorador", dialog());
    await click("Finalizar limpieza", dialog());
    state.holdScan = true;
    await click("Confirmar retirada manual", dialog());
    await wait(() => dialog()?.querySelector('[role="progressbar"]'), "avance en la revisión de limpieza");
    await click("Consultar espacio", dialog());
    await wait(() => !dialog() && find("[role=status]", "Preparando el análisis"), "progreso fuera del diálogo");
    state.holdScan = false;
    state.releaseScan(true);
    await click("Reanudar revisión");
    await wait(() => find(".cleanupDialog", "Archivos locales limpiados"), "confirmación tras comprobación nativa simulada");
    await click("Finalizar", dialog());
    filter("blocked");
    assert(!find(".inventoryRow summary", "Etiqueta sin huella"), "Una carpeta limpiada siguió bloqueada");
    filter("cleaned");
    await wait(() => find(".inventoryRow summary", "Archivos locales limpiados"), "filtro de carpetas limpiadas");
    filter("all");
    search("Cartel archivado");
    const historical = (await folderControl("Cartel archivado")).summary;
    if (!historical.parentElement.open) historical.click();
    await click("Confirmar limpieza anterior", historical.parentElement);
    await click("Confirmar limpieza anterior", decisionDialog());
    await wait(() => find(".inventoryRow summary", "Archivos locales limpiados"), "regularización visible");

    await click("Encargos");
    state.holdAssessment = true;
    await click("Cartel archivado");
    await wait(() => !find(".jobDetail button", "Abrir carpeta local"), "acción de apertura suprimida");
    await click("Archivos", document.querySelector("main.jobDetail"));
    await click("Revisar archivos");
    await wait(() => state.releaseAssessment, "consulta pendiente del primer cliente");
    await click("Cliente ficticio B");
    state.releaseAssessment();
    await wait(() => find("header", "Cliente ficticio B"), "cambio de cliente");
    assert(!find(".cleanupFolder", "Cartel archivado") && !dialog(), "La respuesta anterior apareció en otro cliente");
    assert(!state.calls.some(({ cmd }) => ["storage_open", "open_job", "open_revision", "supervised_lab", "launch_lab", "open_recycle_bin"].includes(cmd)),
      "La revisión invocó un acceso físico");
    assert(operations().every(op => op.action === "cancel") &&
      new Set(operations().map(op => op.request)).size === operations().length,
      "La revisión hizo trabajo por lote o reutilizó una solicitud");
    document.title = `PASS limpieza contextual ${innerWidth}x${innerHeight} DPR ${devicePixelRatio}`;
  } catch (error) {
    document.title = "FAIL " + error.message;
  }
}

module.exports = { fixture, exercise };
