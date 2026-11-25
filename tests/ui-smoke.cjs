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
          return [{ id: 1, name: "Estudio ficticio", root: "Demo" }];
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
          return [...related,
            { ...job },
            ...Array.from({ length: 599 }, (_, i) => ({
              ...job,
              id: i + 2,
              name: "Estudio " + (i + 2),
              production: "pending",
              delivery: "none",
              lifecycle: "current",
            })),
          ];
        case "list_scopes":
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
    const change = (select,value) => {
      select.value = value;
      select.dispatchEvent(new Event("change",{bubbles:true}));
    };
    change(find("label","Tipo de solicitud").querySelector("select"),"based_on");
    change((await wait(() => find("label","Trabajo de origen"))).querySelector("select"),"1");
    const title = document.getElementById("job");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(title,"Adaptación ficticia");
    title.dispatchEvent(new Event("input",{bubbles:true}));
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
