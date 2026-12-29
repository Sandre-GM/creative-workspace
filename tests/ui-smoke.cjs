// Run after npm run build. Uses an isolated Chromium profile and a fictitious IPC adapter.
const {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdtempSync,
} = require("node:fs");
const { join, resolve } = require("node:path");
const { tmpdir } = require("node:os");
const { pathToFileURL } = require("node:url");
const { spawnSync } = require("node:child_process");
const root = resolve(__dirname, "..");
const assets = join(root, "dist", "assets");
const asset = (ext) =>
  readFileSync(
    join(
      assets,
      readdirSync(assets).find((f) => f.endsWith(ext)),
    ),
    "utf8",
  );
const tmp = mkdtempSync(join(tmpdir(), "cw-layout-"));
const browser =
  process.env.CW_BROWSER ||
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
function fixture() {
  let attempt = 0;
  let probes = 0;
  let inventory = [];
  const deliveries = [];
  const revisions = [];
  const related = [];
  const addedScopes = [];
  const appended = new Map();
  const scopeCreated = new Date().toISOString();
  const initialScopes = [
    { id: 7, created: scopeCreated, original: "Brief ficticio", items: [
      { title: "Ajuste", priority: 1, kind: "linked", job: 1, job_name: "Portada de otoño", added_at: null },
      { title: "Otro elemento", priority: null, kind: "linked", job: 600, job_name: "Estudio 600", added_at: null },
    ] },
    { id: 4, created: "2025-01-01T15:00:00Z", original: "Brief histórico ficticio", items: [
      { title: "Archivo", priority: null, kind: "linked", job: 651, job_name: "Archivo ficticio", added_at: null },
      { title: "Retiro", priority: null, kind: "linked", job: 652, job_name: "Retiro ficticio", added_at: null },
    ] },
    { id: 3, created: "2024-01-01T15:00:00Z", original: "Scope sin vínculos", items: [] },
  ];
  const memberships = [];
  function addPeriod(scope, job, started_at, ended_at = null, inferred = false) {
    const id = memberships.length + 1;
    memberships.push({ id, job, scope, started_at, ended_at, inferred, provenance: inferred ? "migration" : "item" });
    return id;
  }
  addPeriod(7, 1, scopeCreated, scopeCreated, true);
  addPeriod(7, 600, scopeCreated, null, true);
  addPeriod(4, 651, initialScopes[1].created, null, true);
  addPeriod(4, 652, initialScopes[1].created, null, true);
  const currentScopes = (job) => memberships.filter((period) => period.job === job && period.ended_at === null).map(({ scope }) => scope).sort((a, b) => a - b).join(",");
  const creation = { calls: [] };
  window.creation = creation;
  const job = {
    id: 1,
    name: "Portada de otoño",
    lifecycle: "current",
    current_revision: null,
    historical_delivery: null,
    close_rule: "verified",
    scopes: "",
    priority: null,
    admin_notes: "",
    link_id: null,
    unverified: false,
    day: "11-20-26",
    folder: "Portada",
    detail: "",
    status: "ready",
    production: "pending",
    availability: "available",
    checked_at: null,
    retention: "keep",
    delivery: "none",
  };
  window.__TAURI_INTERNALS__ = {
    invoke: async function (cmd, args) {
      switch (cmd) {
        case "initialize":
          if (!attempt++) throw Error("Bloqueo ficticio");
          return "ready";
        case "cleanup_local_folder":
          return { id: args.selection.id, status: args.action === "open" ? "Apertura solicitada" : "Carpeta disponible", detail: "" };
        case "cleanup_review":
          return args.selection.map(({ id }) => ({
            id,
            status: { review: "Comprobación correcta", simulate: "Simulación", cancel: "Operación cancelada" }[args.action],
            detail: args.action === "review" ? "Muestra comprobada" : "Muestra registrada",
          }));
        case "storage_summary":
          return { total: 4096, warning: "", history: [] };
        case "storage_assessment":
          return [];
        case "storage_list":
          return inventory;
        case "storage_cancel":
          return;
        case "storage_scan": {
          const progress = window.cwIpcCallbacks.get(args.progress.id);
          progress({ index: 0, message: { client: args.client, operation: args.operation, stage: "preparing", count: null } });
          inventory = [
            {
              id: 1,
              path: "11-20-26/Portada",
              absolute: "Laboratorio/Demo/11-20-26/Portada",
              kind: "Encargo",
              state: "Disponible",
              risk: "",
              checked: "2026-01-02T12:00:00Z",
              measured: "2026-01-02T12:00:00Z",
              bytes: 4096,
              files: 1,
              skipped: 0,
              claims: [{ job: 1, name: job.name, revision: null, current_revision: null, link: null,
                retention: "review", lifecycle: "current" }],
              protected: false,
              eligible: true,
              has_evidence: true,
              reason: "Entrega confirmada.",
            },
          ];
          progress({ index: 1, end: true });
          return { rows: inventory, checked_at: "2026-01-02T12:00:00Z", warning: "" };
        }
        case "clients":
          return [
            { id: 1, name: "Estudio ficticio", root: "Demo" },
            { id: 2, name: "Cliente sin scopes", root: "Demo sin scopes" },
            { id: 3, name: "Cliente histórico", root: "Demo histórico" },
          ];
        case "new_scope_job": {
          const { name, token, relation, folder } = args.input;
          creation.calls.push({ cmd, ...structuredClone(args) });
          if (args.client !== 1 || !token || typeof folder !== "boolean") throw Error("Solicitud inválida");
          if (relation?.kind === "adjustment" && !creation.release) {
            await new Promise((resolve) => { creation.release = resolve; });
            throw Error("Fallo recuperable ficticio");
          }
          const id = 601 + related.length;
          related.unshift({
            ...job, id, name, lifecycle: "current", delivery: "none", production: "pending",
            link_id: null, retention: "review", scopes: args.scope ? String(args.scope) : "",
            source_id: relation?.source ?? null, relation_kind: relation?.kind ?? null,
          });
          if (args.scope !== null) {
            const item = { title: name, priority: null, kind: relation?.kind ?? "new", job: id, job_name: name,
              added_at: new Date().toISOString() };
            appended.set(args.scope, [...(appended.get(args.scope) ?? []), item]);
            addPeriod(args.scope, id, item.added_at);
          }
          return { id, warnings: [] };
        }
        case "append_scope": {
          if (args.client !== 1 || args.job !== 2 || args.revision || args.changes !== null) throw Error("Incorporación inválida");
          const entries = appended.get(args.scope) ?? [];
          if (entries.some((item) => item.job === args.job)) throw Error("Incorporación duplicada");
          appended.set(args.scope, [...entries, { title: "Estudio 2", priority: null, kind: "linked", job: 2,
            job_name: "Estudio 2", added_at: new Date().toISOString() }]);
          addPeriod(args.scope, args.job, appended.get(args.scope).at(-1).added_at);
          return;
        }
        case "save_scope": {
          creation.calls.push({ cmd, ...structuredClone(args) });
          const id = 8 + addedScopes.length;
          const items = args.items.map((item) => {
            const jobId = item.kind === "linked" ? item.job : 801 + related.length;
            if (item.kind !== "linked") {
              related.unshift({ ...job, id: jobId, name: item.title, scopes: String(id), link_id: null,
                delivery: "none", production: "pending", availability: "unchecked", status: "pending" });
            }
            return { ...item, job: jobId, job_name: item.kind === "linked" ? job.name : item.title, added_at: null };
          });
          const created = new Date().toISOString();
          for (const item of items) addPeriod(id, item.job, created);
          addedScopes.unshift({ id, created, original: args.original, items });
          return { id, warnings: id === 8 ? ["Carpeta pendiente, aviso ficticio."] : [] };
        }
        case "open_delivery":
          if (args.job !== 1 || args.id !== 1) throw Error("Destino histórico incorrecto");
          window.openedHistorical = true;
          return;
        case "jobs":
          if (args.client === 2) return [{ ...job, id: 701, name: "Encargo independiente" }];
          if (args.client === 3) return [];
          return [...related,
            { ...job },
            ...Array.from({ length: 599 }, (_, i) => ({
              ...job,
              id: i + 2,
              name: "Estudio " + (i + 2),
              day: i === 598 ? "03-15-25" : job.day,
              production: i === 598 ? "waiting" : "pending",
              availability: i === 0 ? "available" : job.availability,
              retention: i === 598 ? "review" : "keep",
              delivery: "none",
              lifecycle: "current",
            })),
            { ...job, id: 650, name: "Campaña cerrada", production: "finished", close_rule: "production", lifecycle: "current" },
            { ...job, id: 651, name: "Archivo ficticio", scopes: "4", lifecycle: "archived" },
            { ...job, id: 652, name: "Retiro ficticio", scopes: "4", lifecycle: "removed" },
          ].map((row) => ({ ...row, scopes: currentScopes(row.id) }));
        case "list_scope_memberships":
          return args.client === 1 ? structuredClone(memberships.filter(({ job }) => args.job === null || args.job === job)) : [];
        case "list_scopes":
          if (args.client === 2) return [];
          if (args.client === 3) return [{ id: 31, created: "2024-01-01T15:00:00Z", original: "Alcance histórico aislado", items: [], active_job_count: 0 }];
          return [...addedScopes, ...initialScopes].map((scope) => ({
            ...scope,
            active_job_count: memberships.filter((period) => period.scope === scope.id && period.ended_at === null).length,
            items: [...scope.items, ...(appended.get(scope.id) ?? [])].map((item, position) => ({
              ...item, position, membership_id: memberships.find((period) => period.scope === scope.id && period.job === item.job).id,
            })),
          }));
        case "open_job":
          if (args.client !== 1 || args.job !== 2) throw Error("Carpeta inesperada");
          window.openedScopeFolder = true;
          return;
        case "retire_job":
          job.lifecycle = args.target;
          return;
        case "job_detail":
          return {
            policy: {},
            original: "Demo/Portada",
            accessible: true,
            revisions: [...revisions],
            deliveries: [...deliveries],
          };
        case "record_delivery":
          deliveries.unshift({ id: 1, ...args.input, verified_at: null });
          job.delivery = "delivered";
          return 1;
        case "verify_delivery":
          deliveries[0].verified_at = "2026-01-02T12:00:00Z";
          job.delivery = "verified";
          job.link_id = 1;
          return;
        case "update_state":
          job[args.field] = args.value;
          return;
        case "check_folder":
          job.availability = probes++ ? "missing" : "available";
          job.checked_at = "2026-01-02T12:00:00Z";
          return;
        default:
          throw Error(cmd);
      }
    },
  };
}
async function exercise() {
  const visible = (e) => e.getClientRects().length > 0 && e.checkVisibility();
  const find = (selector, text) =>
    [...document.querySelectorAll(selector)].find(
      (e) => visible(e) && (e.textContent.includes(text) || e.getAttribute("aria-label")?.includes(text)),
    );
  const wait = async (f, description = String(f)) => {
    for (let i = 0; i < 100; i++) {
      const result = f();
      if (result) return result;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw Error("Tiempo agotado: " + description);
  };
  const button = async (text) =>
    (await wait(() => find("button", text), text)).click();
  const fit = () => {
    if (document.documentElement.scrollWidth > innerWidth + 1)
      throw Error("Desbordamiento horizontal");
  };
  const setInput = (input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const change = (select, value) => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const panel = () => document.querySelector(".jobFilterPanel:popover-open");
  const control = (label, selector = "select") => {
    const field = find(".jobFilterPanel label", label);
    return field?.control?.matches(selector) ? field.control : field?.querySelector(selector);
  };
  const chip = (label) => find(".activeJobFilters button", label);
  const matchOnly = (name) =>
    document.querySelectorAll(".jobcard").length === 1 && find(".jobtitle", name);
  const dailyCard = () => document.querySelector(".dailyScopeCard");
  const dailyScopeRow = (id) => dailyCard()?.querySelector(`[data-daily-scope="${id}"]`);
  const scopeCard = (id) => document.querySelector(`#work-history [data-scope-id="${id}"]`);
  const visitDailyScope = async (id) => {
    if (find("#work-history", "Historial de trabajo")) await button("Volver al listado de encargos");
    const row = await wait(() => dailyScopeRow(id));
    row.querySelector("button").click();
    return await wait(() => scopeCard(id), `contenido del scope #${id}`);
  };
  const pickScope = async (id) => {
    (await wait(() => document.querySelector(`[data-history-group="${id}"]`))).click();
    return await wait(() => scopeCard(id));
  };
  const scopeComposer = () => document.querySelector(".scopeComposer");
  try {
    await button("Reintentar");
    await wait(() => find("button", "Portada de otoño"));
    fit();
    if (document.querySelectorAll(".jobcard").length !== 24)
      throw Error("La página supera el límite");
    await button("Siguiente");
    await wait(() => find(".jobtitle", "Estudio 25"));
    await button("Ver lista compacta");
    await wait(() => find(".compactjobs", "Estudio 25"));
    fit();
    await button("Estudio 25");
    await wait(() => find("button", "Registrar entrega"));
    await button("Volver a encargos");
    await wait(() => find(".compactjobs", "Estudio 25"));
    if (!find("p", "Página 2 de"))
      throw Error("La navegación perdió la página");
    await button("Anterior");
    await wait(() => find(".jobtitle", "Portada"));
    await button("Ver tarjetas");
    await wait(() => find(".jobgrid", "Portada"));
    const input = document.querySelector(".jobSearch input[type=search]");
    if (!input.labels[0]?.textContent.includes("Buscar encargos")) throw Error("El buscador carece de etiqueta");
    if (Math.abs(parseFloat(getComputedStyle(document.querySelector(".jobgrid .jobcard")).borderTopWidth) - 3) >= 1 / devicePixelRatio)
      throw Error("Franja de producción incorrecta en tarjetas");

    for (const [query, name] of [["otono", "Portada de otoño"], ["03-15-2", "Estudio 600"], ["#600", "Estudio 600"]]) {
      setInput(input, query);
      await wait(() => matchOnly(name));
    }
    setInput(input, "#6009");
    await wait(() => find('[role="status"]', "No hay encargos que coincidan"));
    if (document.querySelector(".jobcard")) throw Error("Una búsqueda sin coincidencias dejó encargos visibles");
    setInput(input, "Estudio");
    await wait(() => find('[role="status"]', "599 encargos · Página 1 de 25"));
    await button("Siguiente");
    await wait(() => find('[role="status"]', "Página 2 de 25"));
    const listingBox = () => JSON.stringify(document.querySelector(".jobgrid").getBoundingClientRect());
    (await wait(() => find("button", "Filtros"))).scrollIntoView({ block: "center" });
    const before = listingBox();
    await button("Filtros");
    const panelBox = (await wait(panel)).getBoundingClientRect();
    if (listingBox() !== before) throw Error("Abrir el panel cambió la geometría de los encargos");
    if (panelBox.left < 0 || panelBox.right > innerWidth || panelBox.top < 0 || panelBox.bottom > innerHeight)
      throw Error(`Panel fuera de la ventana (${panelBox.left}, ${panelBox.top}, ${panelBox.right}, ${panelBox.bottom} en ${innerWidth}x${innerHeight})`);
    fit();
    if (control("Registro")) throw Error("Registro disponible fuera de Todos");
    if (!control("Scope").querySelector('option[value="3"]')) throw Error("Falta un scope registrado sin encargos vinculados");
    change(control("Producción"), "waiting");
    await wait(() => matchOnly("Estudio 600") && find('[role="status"]', "Página 1 de 1"));
    change(control("Entrega"), "none");
    change(control("Copia local"), "available");
    change(control("Scope"), "7");
    setInput(control("Desde", "input"), "2025-03-15");
    setInput(control("Hasta", "input"), "2025-03-15");
    control("Marcados para revisar limpieza", "input").click();
    await wait(() => document.querySelectorAll(".activeJobFilters button").length === 7);
    if (!matchOnly("Estudio 600")) throw Error("La combinación de filtros cambió el resultado esperado");
    await button("Filtros");
    await wait(() => !panel());
    if (!matchOnly("Estudio 600") || !chip("Desde 15/03/2025")) throw Error("Cerrar el panel perdió criterios activos");
    chip("Desde 15/03/2025").click();
    await wait(() => !chip("Desde 15/03/2025"));
    if (!chip("Hasta 15/03/2025") || !chip("Producción")) throw Error("Se eliminó más de un criterio");
    await button("Filtros");
    await wait(panel);
    if (control("Desde", "input").value !== "" || control("Hasta", "input").value !== "2025-03-15" || control("Scope").value !== "7")
      throw Error("Los controles no reflejan los filtros conservados");
    await button("Restablecer filtros");
    await wait(() => !document.querySelector(".activeJobFilters"));
    if (input.value !== "Estudio" || !find('[role="status"]', "599 encargos")) throw Error("Restablecer filtros alteró la búsqueda");
    await button("Filtros");
    setInput(input, "");

    await button("Cerrados");
    await wait(() => matchOnly("Campaña cerrada"));
    await button("Todos");
    await wait(() => find('[role="status"]', "603 encargos"));
    await button("Filtros");
    await wait(panel);
    change(control("Registro"), "archived");
    await wait(() => matchOnly("Archivo ficticio"));
    await button("Filtros");
    await button("Archivados");
    await wait(() => matchOnly("Archivo ficticio"));
    await button("Filtros");
    await wait(panel);
    change(control("Scope"), "4");
    await wait(() => chip("Scope #4"));
    await button("Filtros");
    await button("Papelera");
    await wait(() => matchOnly("Retiro ficticio") && chip("Scope #4"));
    chip("Scope #4").click();
    await wait(() => !chip("Scope #4"));
    await button("Por atender");
    await wait(() => find(".jobgrid", "Portada de otoño"));

    await button("Portada de otoño");
    await wait(() => find("button", "Registrar entrega"));
    fit();
    const select = find("label", "Estado de producción").control;
    select.value = "waiting";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => find(".jobSituation strong", "En espera"));
    if (find("button","Historial de revisiones")) throw Error("Pestaña histórica en un encargo independiente");
    await button("Entregas");
    const registerTrigger = await wait(() => find("button", "Registrar entrega"));
    registerTrigger.click();
    const registration = await wait(() => document.querySelector("dialog[open]"));
    if (document.activeElement !== registration.querySelector('input[type="date"]'))
      throw Error("El registro no enfocó la fecha");
    fit();
    if (find("form", "Registrar revisión"))
      throw Error("Formularios mezclados");
    await button("Guardar entrega");
    await wait(() => find(".jobCurrentDelivery", "Entregado"));
    await wait(() => document.activeElement === registerTrigger, "foco de retorno del registro");
    await button("Verificar entrega");
    await button("Confirmar verificación");
    await wait(() => find(".jobCurrentDelivery", "Verificado"));
    (await wait(() => find("main button", "Archivos"), "pestaña Archivos de la ficha")).click();
    (await wait(() => find("summary", "Acciones de carpeta"))).click();
    await button("Comprobar carpeta");
    await wait(() => find(".jobLocalContext[data-warning]", "Ruta no encontrada"));
    await button("Volver a encargos");
    await wait(
      () =>
        find(".jobcard .jobSituation strong", "En espera") &&
        find(".jobcard .jobCurrentDelivery", "Verificado") &&
        find(".jobcard .jobLocalContext[data-warning]", "Ruta no encontrada"),
    );
    fit();
    const cards = [...document.querySelectorAll(".jobcard")]
      .slice(0, 2)
      .map((e) => e.getBoundingClientRect());
    if (
      cards[0].top === cards[1].top &&
      Math.abs(cards[0].height - cards[1].height) > 1
    )
      throw Error("Alturas distintas");
    await wait(() => dailyScopeRow(7));
    const scopeActions = document.querySelector(".scopeActions");
    const [createScopeButton, browseScopesButton] = scopeActions.querySelectorAll("button");
    const heading = document.querySelector(".jobSectionHeading");
    if (!heading.nextElementSibling?.contains(dailyCard()) || dailyCard().nextElementSibling !== scopeActions ||
        dailyCard().querySelector("h3 span").textContent !== "1" || !dailyScopeRow(7).textContent.includes("1 encargo") ||
        !createScopeButton.textContent.includes("Nuevo scope") || !browseScopesButton.textContent.includes("Historial de trabajo") ||
        createScopeButton.getBoundingClientRect().right >= browseScopesButton.getBoundingClientRect().left)
      throw Error("La tarjeta o las acciones de scopes no respetan la distribución");
    await button("Todos");
    setInput(input, "Estudio");
    await button("Filtros");
    await wait(panel);
    change(control("Producción"), "pending");
    await button("Filtros");
    await button("Ver lista compacta");
    await button("Siguiente");
    await wait(() => find('[role="status"]', "Página 2 de"));
    await visitDailyScope(7);
    const scopeTitle = await wait(() =>
      find("button", "Portada de otoño (#1)"),
    );
    scopeTitle.focus();
    scopeTitle.click();
    await button("Volver al scope #7");
    await wait(() => document.activeElement === scopeTitle);
    await button("Volver al listado de encargos");
    await wait(() => document.activeElement === dailyScopeRow(7).querySelector("button"));
    if (!find('[role="status"]', "Página 2 de") || !find(".compactjobs", "Estudio 26") ||
        !find('button[aria-pressed=true]', "Todos") || input.value !== "Estudio" || !chip("Producción"))
      throw Error("La ficha de un scope cambió la vista, la página, la búsqueda o los filtros");
    chip("Producción").click();
    setInput(input, "");
    await button("Ver tarjetas");
    await button("Por atender");
    await button("Portada de otoño");
    await button("Más acciones");
    await button("Mover a papelera");
    await wait(() => find("button", "Confirmar traslado"));
    await button("Cancelar");
    await button("Más acciones");
    await button("Mover a papelera");
    await button("Confirmar traslado");
    await wait(() => find("button", "Deshacer"));
    await button("Deshacer");
    await wait(() => find("button", "Editar"));
    await button("Más acciones");
    await button("Archivar");
    await wait(() => find("button", "Restaurar registro"));
    await button("Volver a encargos");
    await button("Archivados");
    await wait(() => find(".jobtitle", "Portada"));
    await button("Restaurar");
    await wait(() => !find(".jobtitle", "Portada"));
    await button("Archivos");
    await wait(
      () =>
        find("button", "Analizar carpetas") &&
        !find("button", "Analizar carpetas").disabled,
    );
    await button("Analizar carpetas");
    (await wait(() => document.querySelector('input[type="radio"][value="cleanup"]'))).click();
    const folderRow = (await wait(() => find(".inventoryRow summary", "Portada"))).closest(".inventoryRow");
    const selection = folderRow.querySelector('input[type="checkbox"]');
    if (!selection?.checkVisibility()) throw Error("La carpeta contraída ocultó la selección");
    selection.click();
    if (folderRow.querySelector("details").open) throw Error("Seleccionar desplegó la carpeta");
    await wait(() => find('[aria-label="Selección de limpieza"]', "1 carpeta en la selección"));
    fit();
    await button("Revisar selección");
    await wait(() => document.querySelector("dialog[open]"));
    if (find("button", "Enviar a Papelera") || !find("dialog[open]", "la carpeta completa de este encargo"))
      throw Error("La revisión ofreció un traslado");
    await button("Abrir en Explorador");
    await button("Finalizar limpieza");
    await wait(() => document.querySelector("dialog[open]")?.textContent.includes("Sin cambios observados"));
    await button("Finalizar");
    await wait(() => !document.querySelector("dialog[open]"));
    await wait(() => !selection.disabled && !selection.checked);
    selection.click();
    await wait(() => !find("button", "Revisar selección").disabled);
    await button("Revisar selección");
    await wait(() => document.querySelector("dialog[open]") && !find("button","Cancelar").disabled);
    await button("Cancelar");
    await wait(() => !document.querySelector("dialog[open]"));
    await button("Quitar selección");
    await wait(() => !find('[aria-label="Selección de limpieza"]', "1 carpeta en la selección"));
    await button("Encargos");
    await button("Por atender");
    const launcher = await wait(() => find("button", "Nuevo encargo"));
    const createDialog = () => document.querySelector(".jobCreateDialog[open]");
    const openCreate = async () => {
      launcher.click();
      const dialog = await wait(createDialog);
      const title = dialog.querySelector("input");
      if (document.activeElement !== title) throw Error("El diálogo no enfocó el nombre");
      return { dialog, title, form: dialog.querySelector("form") };
    };
    const createControl = (label, selector = "select") => {
      const field = find(".jobCreateDialog label", label)?.control;
      return field?.matches(selector) ? field : null;
    };
    const chooseOrigin = async (origin, query, keyboard = false) => {
      setInput(origin, query);
      const list = document.getElementById(origin.getAttribute("aria-controls"));
      const option = await wait(() => [...list.querySelectorAll('[role="option"]')].find(item => !item.hasAttribute("aria-disabled")));
      if (keyboard) {
        origin.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
        await wait(() => origin.hasAttribute("aria-activedescendant"));
        origin.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      } else option.click();
      await wait(() => origin.getAttribute("aria-expanded") === "false");
    };
    const expand = (dialog) => dialog.querySelector("summary").click();
    const closed = () => !createDialog() && document.activeElement === launcher;
    const { calls } = window.creation;
    if (document.querySelector(".jobCreateDialog form")) throw Error("Hay un formulario antes de solicitar un alta");
    const draft = await openCreate();
    if (draft.dialog.querySelector("details").open || createControl("Trabajo de origen"))
      throw Error("El formulario rápido mostró campos adicionales");
    draft.form.requestSubmit();
    if (calls.length || !draft.title.validity.valueMissing) throw Error("Se aceptó un nombre vacío");
    setInput(draft.title, "Borrador ficticio");
    await button("Cancelar");
    await wait(closed);
    if (calls.length || find(".jobtitle", "Borrador ficticio")) throw Error("Cancelar tuvo efectos de registro");

    const fresh = await openCreate();
    if (fresh.title.value) throw Error("El diálogo conservó un borrador cancelado");
    expand(fresh.dialog);
    if (createControl("Scope del encargo").value !== "7") throw Error("Falta la sugerencia del día");
    change(createControl("Scope del encargo"), "independent");
    setInput(fresh.title, "Muestra independiente");
    fresh.form.requestSubmit();
    await wait(() => closed() && find(".jobtitle", "Muestra independiente"));
    if (calls[0].scope !== null || calls[0].input.relation !== null) throw Error("El alta independiente cambió su destino o tipo");

    setInput(input, "Ajuste ficticio");
    await button("Filtros");
    await wait(panel);
    change(control("Producción"), "pending");
    await button("Filtros");
    const adjustment = await openCreate();
    expand(adjustment.dialog);
    change(createControl("Tipo de solicitud"), "adjustment");
    change(createControl("Scope del encargo"), "7");
    setInput(adjustment.title, "Ajuste ficticio");
    adjustment.form.requestSubmit();
    if (calls.length !== 1) throw Error("Se aceptó un ajuste sin origen");
    const origin = createControl("Trabajo de origen", "input");
    setInput(origin, "#1");
    await wait(() => find('[role="option"][aria-disabled="true"]', "Sin coincidencias"));
    await chooseOrigin(origin, "#650", true);
    adjustment.form.requestSubmit();
    adjustment.form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await wait(() => window.creation.release);
    if (calls.length !== 2 || !adjustment.dialog.querySelector("fieldset").disabled)
      throw Error("Se enviaron dos altas simultáneas");
    adjustment.dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    if (!createDialog()) throw Error("Escape cerró un alta en curso");
    window.creation.release();
    await wait(() => find(".jobCreateDialog [role=alert]", "Fallo recuperable ficticio"));
    if (adjustment.title.value !== "Ajuste ficticio" || !origin.value.endsWith("#650") ||
        createControl("Scope del encargo").value !== "7" || createControl("Tipo de solicitud").value !== "adjustment")
      throw Error("El error perdió datos del formulario");
    adjustment.form.requestSubmit();
    await wait(() => closed() && matchOnly("Ajuste ficticio"));
    if (calls.length !== 3 || calls[1].input.token !== calls[2].input.token || calls[2].scope !== 7 ||
        calls[2].input.relation.kind !== "adjustment" || calls[2].input.relation.source !== 650 ||
        input.value !== "Ajuste ficticio" || !chip("Producción"))
      throw Error("El reintento cambió la solicitud o los filtros del listado");
    chip("Producción").click();
    setInput(input, "");

    const derived = await openCreate();
    expand(derived.dialog);
    if (createControl("Scope del encargo").value !== "7") throw Error("Se perdió la elección previa del alcance");
    change(createControl("Tipo de solicitud"), "based_on");
    change(createControl("Scope del encargo"), "independent");
    await chooseOrigin(createControl("Trabajo de origen", "input"), "otono");
    if (createControl("Scope del encargo").value !== "independent") throw Error("El origen cambió el encargo independiente");
    setInput(derived.title, "Adaptación ficticia");
    derived.form.requestSubmit();
    await wait(() => closed() && find(".jobtitle", "Adaptación ficticia"));
    if (calls[3].scope !== null || calls[3].input.relation.kind !== "based_on" || calls[3].input.relation.source !== 1)
      throw Error("Se perdió la relación de origen en el encargo derivado");

    const newScope = await openCreate();
    expand(newScope.dialog);
    change(createControl("Scope del encargo"), "new");
    const instructions = createControl("Instrucciones originales", "textarea");
    if (!instructions) throw Error("Faltan las instrucciones del scope nuevo");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(instructions, "Brief nuevo ficticio");
    instructions.dispatchEvent(new Event("input", { bubbles: true }));
    setInput(newScope.title, "Muestra con scope nuevo");
    newScope.form.requestSubmit();
    await wait(() => closed() && find(".jobtitle", "Muestra con scope nuevo"));
    if (calls[4].cmd !== "save_scope" || calls[4].original !== "Brief nuevo ficticio" || !calls[4].items[0].folder ||
        !find('[data-toast-kind="warning"]', "Carpeta pendiente, aviso ficticio"))
      throw Error("El alta de scope nuevo perdió datos o avisos");
    const ambiguous = await openCreate();
    if (createControl("Scope del encargo").value !== "" || !ambiguous.dialog.querySelector('button[type="submit"]').disabled)
      throw Error("Se seleccionó un scope del día ambiguo");
    ambiguous.dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    await wait(closed);

    await button("Adaptación ficticia");
    await wait(() => find(".jobDetail section h2", "Trabajo relacionado"));
    await button("Abrir último enlace registrado del origen");
    await wait(() => window.openedHistorical === true);
    await wait(() => { const control=find("button","Portada de otoño · #1"); return control && !control.matches(":disabled"); });
    await button("Portada de otoño · #1");
    await wait(() => document.getElementById("detail-title")?.textContent === "Portada de otoño");
    await button("Volver a la ficha anterior");
    await wait(() => document.getElementById("detail-title")?.textContent === "Adaptación ficticia");
    (await wait(() => find("main button", "Archivos"), "pestaña Archivos de la ficha")).click();
    await button("Revisar archivos");
    await wait(() => find("p","Sin medición de una carpeta vinculada"));
    await button("Volver a encargos");
    await wait(() => dailyCard()?.querySelector("h3 span").textContent === "2");
    await visitDailyScope(7);
    await visitDailyScope(8);
    if (scopeCard(7) || !dailyScopeRow(8).textContent.includes("1 encargo")) throw Error("No se puede consultar cada scope del día");
    await button("Volver al listado de encargos");

    const composer = scopeComposer();
    await button("Nuevo scope");
    const instructionsScope = composer.querySelector("textarea");
    const brief = "Prioridad 2: Ilustración ficticia";
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(instructionsScope, brief);
    instructionsScope.dispatchEvent(new Event("input", { bubbles: true }));
    await button("Analizar instrucciones");
    const preview = await wait(() => composer.querySelector("form"));
    setInput(preview.querySelector("input"), "Ilustración editada");
    await button("Analizar instrucciones");
    await button("Conservar edición");
    await button("Añadir encargo");
    await wait(() => preview.querySelectorAll("article").length === 2);
    const manual = preview.querySelectorAll("article")[1];
    setInput(manual.querySelector("input"), "Vínculo manual");
    change(manual.querySelector("select"), "linked");
    await chooseOrigin(manual.querySelector('[role="combobox"]'), "otono");
    await button("Descartar borrador");
    await button("Conservar borrador");
    (await wait(() => find("#scope-composer footer button", "Cerrar"))).click();
    await wait(() => !composer.open && document.activeElement === createScopeButton);
    await button("Archivos");
    await button("Encargos");
    await button("Nuevo scope · Borrador");
    if (composer.querySelector("textarea").value !== brief || composer.querySelector("form input").value !== "Ilustración editada")
      throw Error("La navegación interna perdió el borrador");
    composer.dispatchEvent(new Event("cancel", { cancelable: true }));
    await wait(() => !composer.open && document.activeElement === createScopeButton);

    await button("Cliente histórico");
    await button("Historial de trabajo");
    (await wait(() => document.querySelector('#work-history input[type="radio"][value="scope"]'))).click();
    await wait(() => scopeCard(31));
    if (dailyCard() || scopeComposer().querySelector("textarea") || document.querySelectorAll("[data-history-group]").length !== 1)
      throw Error("El cliente histórico recibió un resumen o borrador ajeno");
    await button("Estudio ficticio");
    if (!scopeComposer().open) await button("Nuevo scope · Borrador");
    await wait(() => !scopeComposer().querySelector("fieldset").disabled, "borrador listo para edición");
    const resumed = scopeComposer().querySelector("form");
    if (scopeComposer().querySelector("textarea").value !== brief || resumed.querySelector("input").value !== "Ilustración editada")
      throw Error("No se recuperó el borrador del cliente original");
    resumed.querySelector('input[type="checkbox"]').click();
    if (!resumed.checkValidity()) {
      throw Error("Borrador reanudado inválido: " + [...resumed.querySelectorAll(":invalid")]
        .map((field) => field.closest("label")?.firstChild.textContent.trim() + "=" + field.value).join(", "));
    }
    resumed.requestSubmit();
    resumed.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await wait(() => dailyCard()?.querySelector("h3 span").textContent === "3" && dailyScopeRow(9), "resumen actualizado tras guardar");
    const saved = window.creation.calls.filter((call) => call.cmd === "save_scope" && call.original === brief);
    if (saved.length !== 1 || saved[0].items[0].priority !== 2 || saved[0].items[0].folder ||
        saved[0].items[1].kind !== "linked" || saved[0].items[1].job !== 1 || scopeComposer().open)
      throw Error("El guardado duplicó el scope o cambió el contenido aprobado");
    const notice = find('[data-toast-kind="success"]', "guardado");
    if (!notice || getComputedStyle(notice.parentElement).position !== "fixed") throw Error("Falta la confirmación sin desplazar el listado");
    await visitDailyScope(9);
    if (!scopeCard(9).textContent.includes(brief)) throw Error("Se perdió el texto original tras guardar");

    const historical = await pickScope(4);
    async function linkSample(card) {
      card.querySelector(":scope > button").click();
      const form = await wait(() => card.querySelector("form"), "formulario de incorporación");
      change(form.querySelector("select"), "2");
      form.requestSubmit();
      await wait(() => !card.querySelector("form") && card.querySelector('[data-history-job="2"]'));
    }
    await linkSample(historical);
    await linkSample(await visitDailyScope(9));
    if (!dailyScopeRow(9).textContent.includes("3 encargos")) throw Error("No se actualizó el resumen");
    const updatedHistorical = await pickScope(4);
    if (!updatedHistorical.textContent.includes("Incorporado")) throw Error("No se actualizó el historial");
    const historicalJob = [...updatedHistorical.querySelectorAll(".jobtitle")].find((b) => b.textContent.includes("Estudio 2"));
    historicalJob.closest("li").querySelector('button[aria-label="Abrir carpeta"]').click();
    await wait(() => window.openedScopeFolder);
    historicalJob.click();
    await wait(() => find("#detail-title", "Estudio 2"));
    await button("Volver al scope #4");
    await wait(() => document.activeElement === historicalJob);
    if (!scopeCard(4)) throw Error("Se cerró el scope histórico al volver");
    updatedHistorical.querySelector(":scope > button").click();
    const addition = await wait(() => updatedHistorical.querySelector("form"), "alta en scope histórico");
    change(addition.querySelector("select"), "new");
    setInput(addition.querySelector("input"), "Lámina sin carpeta");
    addition.querySelector('input[type="checkbox"]').click();
    updatedHistorical.querySelector(":scope > button").click();
    await wait(() => !updatedHistorical.querySelector("form"));
    updatedHistorical.querySelector(":scope > button").click();
    const resumedAddition = await wait(() => updatedHistorical.querySelector("form"), "incorporación reanudada");
    if (resumedAddition.querySelector("input").value !== "Lámina sin carpeta" || resumedAddition.querySelector('input[type="checkbox"]').checked)
      throw Error("Ocultar la incorporación descartó su borrador");
    resumedAddition.requestSubmit();
    await wait(() => !updatedHistorical.querySelector("form") && updatedHistorical.textContent.includes("Lámina sin carpeta"));
    const historicalCreation = window.creation.calls.at(-1);
    if (historicalCreation.scope !== 4 || historicalCreation.input.folder || historicalCreation.input.relation)
      throw Error("El alta histórica cambió el destino o la opción de carpeta");

    await button("Volver al listado de encargos");
    await button("Nuevo scope");
    await button("Añadir encargo");
    await button("Descartar borrador");
    await button("Descartar cambios");
    if (scopeComposer().open || scopeComposer().querySelector("form")) throw Error("El descarte confirmado dejó un borrador");
    await button("Cliente sin scopes");
    await wait(() => matchOnly("Encargo independiente"));
    if (!find("button", "Nuevo scope") || dailyCard() || !find("button", "Historial de trabajo"))
      throw Error("La creación se ocultó o se mostraron scopes ajenos en un cliente sin scopes");
    await button("Filtros");
    await wait(panel);
    if (control("Scope") || !control("Producción")) throw Error("Criterios incorrectos para un cliente sin scopes");
    document.title =
      "PASS " + innerWidth + "x" + innerHeight + " DPR " + devicePixelRatio;
  } catch (e) {
    document.title = "FAIL " + e.message;
  }
}
const scenario = process.argv.includes("--related")
  ? require("./related-navigation.cjs")
  : process.argv.some(arg => arg === "--settings" || arg === "--settings-update") ? require("./settings.cjs")
  : process.argv.includes("--supervised") ? require("./supervised-lab.cjs")
  : process.argv.includes("--memberships") ? require("./scope-memberships.cjs")
  : process.argv.includes("--job-context") ? require("./job-context.cjs")
  : process.argv.includes("--cleanup") ? require("./cleanup-review.cjs")
  : process.argv.includes("--storage-scan") ? require("./storage-scan.cjs")
  : process.argv.includes("--toast-copy") ? require("./toast-copy.cjs")
  : process.argv.includes("--history") ? require("./work-history.cjs") : { fixture, exercise };
const file = join(tmp, "layout.html");
function installChannelFixture() {
  const callbacks = new Map();
  let next = 0;
  window.__TAURI_INTERNALS__.transformCallback = callback => {
    callbacks.set(++next, callback);
    return next;
  };
  window.__TAURI_INTERNALS__.unregisterCallback = id => callbacks.delete(id);
  window.cwIpcCallbacks = callbacks;
}
const html =
  '<!doctype html><meta charset="utf-8"><style>' +
  asset(".css") +
  '</style><div id="root"></div><script>(' +
  scenario.fixture.toString() +
  ")();(" + installChannelFixture.toString() +
  ')()</script><script type="module">' +
  asset(".js") +
  (scenario.panelFixture ? require("esbuild").buildSync({
    stdin: { contents: scenario.panelFixture, resolveDir: root, loader: "tsx" },
    bundle: true, write: false, jsx: "automatic", format: "iife",
    loader: { ".svg": "dataurl" },
    define: { "process.env.NODE_ENV": '"production"' },
  }).outputFiles[0].text : "") +
  ";(" +
  scenario.exercise.toString() +
  ")()</script>";
writeFileSync(file, html);
for (const [w, h, scale] of [
  [1366, 768, 1],
  [1366, 768, 1.25],
  [1920, 1080, 1],
  [1920, 1080, 1.5],
  ...(process.argv.some(arg => ["--toast-copy", "--storage-scan", "--settings", "--settings-update"].includes(arg)) ? [[2560, 1440, 1], [1920, 1080, 1.25], [1280, 800, 1], [960, 768, 1]] : []),
  ...(process.argv.some((arg) => ["--history", "--memberships", "--job-context", "--cleanup", "--storage-scan", "--toast-copy", "--settings", "--settings-update"].includes(arg)) ? [[760, 820, 1], [540, 760, 1]] : []),
]) {
  const result = spawnSync(
    browser,
    [
      "--headless",
      "--disable-gpu",
      "--no-first-run",
      "--disable-extensions",
      "--user-data-dir=" + join(tmp, "profile-" + w + "-" + scale),
      "--window-size=" + Math.round(w / scale) + "," + Math.round(h / scale),
      "--force-device-scale-factor=" + scale,
      "--virtual-time-budget=9000",
      "--dump-dom",
      pathToFileURL(file).href + (process.argv.includes("--settings-update") ? "#update" : ""),
    ],
    { encoding: "utf8", timeout: 30000, maxBuffer: 4e6, windowsHide: true },
  );
  const title = result.stdout?.match(/<title>([^<]+)<\/title>/)?.[1];
  console.log(
    w,
    h,
    scale,
    title ||
      result.error?.message ||
      result.stderr?.slice(-500) ||
      "exit " + result.status,
  );
  if (!title?.startsWith("PASS")) process.exitCode = 1;
}
