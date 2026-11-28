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
  const deliveries = [];
  const revisions = [];
  const related = [];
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
        case "cleanup_review":
          return args.selection.map(({id}) => ({id,status:"Comprobación correcta",detail:"Muestra comprobada"}));
        case "storage_summary":
          return { total: 4096, warning: "", history: [] };
        case "storage_assessment":
        case "storage_list":
          return [];
        case "storage_cancel":
          return;
        case "storage_scan":
          return [
            {
              id: 1,
              path: "11-20-26/Portada",
              kind: "Encargo",
              state: "Disponible",
              risk: "",
              checked: "2026-01-02T12:00:00Z",
              measured: "2026-01-02T12:00:00Z",
              bytes: 4096,
              files: 1,
              skipped: 0,
              claims: [{ job: 1, name: job.name, revision: null, link: null }],
              protected: false,
              eligible: true,
              reason: "Entrega confirmada.",
            },
          ];
        case "clients":
          return [
            { id: 1, name: "Estudio ficticio", root: "Demo" },
            { id: 2, name: "Cliente sin scopes", root: "Demo sin scopes" },
          ];
        case "new_scope_job": {
          if (args.client !== 1 || args.scope !== 7 || args.input.relation.kind !== "based_on" ||
              args.input.relation.source !== 1 || !args.input.folder) throw Error("Solicitud relacionada incorrecta");
          related.unshift({...job,id:601,name:args.input.name,source_id:1,relation_kind:"based_on",
            delivery:"none",production:"pending",link_id:null,retention:"review"});
          return {id:601,warnings:[]};
        }
        case "open_delivery":
          if (args.job !== 1 || args.id !== 1) throw Error("Destino histórico incorrecto");
          window.openedHistorical = true;
          return;
        case "jobs":
          if (args.client === 2) return [{ ...job, id: 701, name: "Encargo independiente" }];
          return [...related,
            { ...job },
            ...Array.from({ length: 599 }, (_, i) => ({
              ...job,
              id: i + 2,
              name: "Estudio " + (i + 2),
              day: i === 598 ? "03-15-25" : job.day,
              production: i === 598 ? "waiting" : "pending",
              retention: i === 598 ? "review" : "keep",
              scopes: i === 598 ? "7" : "",
              delivery: "none",
              lifecycle: "current",
            })),
            { ...job, id: 650, name: "Campaña cerrada", production: "finished", close_rule: "production", lifecycle: "current" },
            { ...job, id: 651, name: "Archivo ficticio", scopes: "4", lifecycle: "archived" },
            { ...job, id: 652, name: "Retiro ficticio", scopes: "4", lifecycle: "removed" },
          ];
        case "list_scopes":
          if (args.client === 2) return [];
          return [
            {
              id: 7,
              created: new Date().toISOString(),
              original: "Brief ficticio",
              items: [
                {
                  title: "Ajuste",
                  priority: 1,
                  kind: "linked",
                  job: 1,
                  job_name: job.name,
                  added_at: null,
                },
              ],
            },
            {
              id: 4,
              created: "2025-01-01T15:00:00Z",
              original: "Brief histórico ficticio",
              items: [
                { title: "Archivo", priority: null, kind: "linked", job: 651, job_name: "Archivo ficticio", added_at: null },
                { title: "Retiro", priority: null, kind: "linked", job: 652, job_name: "Retiro ficticio", added_at: null },
              ],
            },
            { id: 3, created: "2024-01-01T15:00:00Z", original: "Scope sin vínculos", items: [] },
          ];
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
  const visible = (e) => e.getClientRects().length > 0;
  const find = (selector, text) =>
    [...document.querySelectorAll(selector)].find(
      (e) => visible(e) && e.textContent.includes(text),
    );
  const wait = async (f) => {
    for (let i = 0; i < 100; i++) {
      const result = f();
      if (result) return result;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw Error("Tiempo agotado: " + String(f));
  };
  const button = async (text) =>
    (await wait(() => find("button", text))).click();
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
  const control = (label, selector = "select") =>
    find(".jobFilterPanel label", label)?.querySelector(selector);
  const chip = (label) => find(".activeJobFilters button", label);
  const matchOnly = (name) =>
    document.querySelectorAll(".jobcard").length === 1 && find(".jobtitle", name);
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
    const input = document.querySelector("input[type=search]"),
      range = document.createRange();
    range.selectNodeContents(input.parentElement.firstChild);
    if (
      input.getBoundingClientRect().top < range.getBoundingClientRect().bottom
    )
      throw Error("Buscador superpuesto");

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
    const select = find("label", "Estado de producción").querySelector(
      "select",
    );
    select.value = "waiting";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => find(".badges", "En espera"));
    if (find("button","Historial de revisiones")) throw Error("Pestaña histórica en un encargo independiente");
    await button("Entregas");
    await button("Registrar entrega");
    await wait(() => find("form", "Guardar entrega"));
    fit();
    if (find("form", "Registrar revisión"))
      throw Error("Formularios mezclados");
    await button("Guardar entrega");
    await wait(() => find(".badges", "Entregado"));
    await button("Verificar manualmente");
    await button("Confirmar disponibilidad");
    await wait(() => find(".badges", "Verificado"));
    await button("Archivos");
    await button("Comprobar carpeta");
    await wait(() => find(".badges", "Ruta no encontrada"));
    await button("Volver a encargos");
    await wait(
      () =>
        find(".badges", "En espera") &&
        find(".pill", "Verificado") &&
        find(".badges", "Ruta no encontrada"),
    );
    fit();
    const pick = find("label", "Scope del encargo").querySelector("select");
    if (pick.value !== "7") throw Error("Falta sugerencia del día");
    const cards = [...document.querySelectorAll(".jobcard")]
      .slice(0, 2)
      .map((e) => e.getBoundingClientRect());
    if (
      cards[0].top === cards[1].top &&
      Math.abs(cards[0].height - cards[1].height) > 1
    )
      throw Error("Alturas distintas");
    await button("Scopes");
    (await wait(() => find("summary", "Scope #7"))).click();
    const scopeTitle = await wait(() =>
      find("button", "Portada de otoño (#1)"),
    );
    scopeTitle.focus();
    scopeTitle.click();
    await button("Volver a scopes");
    await wait(() => document.activeElement === scopeTitle);
    await button("Encargos");
    await button("Portada de otoño");
    (await wait(() => find("summary", "Más acciones"))).click();
    await button("Mover a papelera");
    await wait(() => find("button", "Confirmar traslado"));
    await button("Cancelar");
    await button("Mover a papelera");
    await button("Confirmar traslado");
    await wait(() => find("button", "Deshacer"));
    await button("Deshacer");
    await wait(() => find("button", "Editar"));
    (await wait(() => find("summary", "Más acciones"))).click();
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
    (await wait(() => find("summary", "11-20-26 › Portada"))).click();
    (await wait(() => find("label", "Incluir en simulación")))
      .querySelector("input")
      .click();
    await wait(() => find("summary", "Vista previa · 1 carpetas"));
    if (!find("dl", "Liberado físicamenteSin medición"))
      throw Error("La simulación indicó espacio liberado");
    fit();
    await button("Revisar selección");
    await wait(() => document.querySelector("dialog[open]"));
    if (!find("button", "Enviar a Papelera")?.disabled)
      throw Error("Traslado disponible sin validación nativa");
    await wait(() => !find("button","Comprobar selección")?.disabled);
    await button("Comprobar selección");
    await wait(() => document.querySelector("dialog[open]")?.textContent.includes("Muestra comprobada"));
    if (!find("button","Comprobar selección").disabled) throw Error("Reintento duplicado");
    await button("Cerrar");
    await wait(() => !document.querySelector("dialog[open]"));
    await button("Revisar selección");
    await wait(() => document.querySelector("dialog[open]") && !find("button","Cancelar").disabled);
    await button("Cancelar");
    await wait(() => !document.querySelector("dialog[open]"));
    await button("Quitar de la selección");
    await wait(() => !find("summary", "Vista previa · 1 carpetas"));
    await button("Encargos");
    await button("Por atender");
    change(find("label","Tipo de solicitud").querySelector("select"),"based_on");
    change((await wait(() => find("label","Trabajo de origen"))).querySelector("select"),"1");
    const title = document.getElementById("job");
    setInput(title, "Adaptación ficticia");
    await button("Registrar encargo");
    await button("Adaptación ficticia");
    await wait(() => find("article","Trabajo relacionado"));
    await button("Abrir entrega anterior");
    await wait(() => window.openedHistorical === true);
    await wait(() => { const control=find("button","Portada de otoño · #1"); return control && !control.matches(":disabled"); });
    await button("Portada de otoño · #1");
    await wait(() => document.getElementById("detail-title")?.textContent === "Portada de otoño");
    await button("Volver a la ficha anterior");
    await wait(() => document.getElementById("detail-title")?.textContent === "Adaptación ficticia");
    await button("Archivos");
    await wait(() => find("p","Sin medición de una carpeta vinculada"));
    await button("Cliente sin scopes");
    await wait(() => matchOnly("Encargo independiente"));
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
  : process.argv.includes("--supervised") ? require("./supervised-lab.cjs") : { fixture, exercise };
const file = join(tmp, "layout.html");
const html =
  '<!doctype html><meta charset="utf-8"><style>' +
  asset(".css") +
  '</style><div id="root"></div><script>(' +
  scenario.fixture.toString() +
  ')()</script><script type="module">' +
  asset(".js") +
  ";(" +
  scenario.exercise.toString() +
  ")()</script>";
writeFileSync(file, html);
for (const [w, h, scale] of [
  [1366, 768, 1],
  [1366, 768, 1.25],
  [1920, 1080, 1],
  [1920, 1080, 1.5],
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
      pathToFileURL(file).href,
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
