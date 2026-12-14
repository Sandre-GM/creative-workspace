function fixture() {
  const day = "01-03-24";
  const stamp = "2024-01-04T12:00:00Z";
  const base = {
    day, lifecycle: "current", production: "finished", close_rule: "verified",
    delivery: "none", historical_delivery: null, current_revision: null,
    unverified: false, link_id: null, folder: "Muestra", availability: "unchecked",
    status: "ready", detail: "", retention: "keep", scopes: "", priority: null,
    admin_notes: "", source_id: null, relation_kind: null, checked_at: null,
  };
  const jobs = [
    { id: 1, name: "Revisión pendiente de entrega", current_revision: 12, historical_delivery: "delivered",
      link_id: 101, availability: "missing", priority: 2 },
    { id: 2, name: "Varias entregas", current_revision: 24, delivery: "verified", unverified: true,
      availability: "unknown", retention: "conflict" },
    { id: 3, name: "Cierre por entrega", close_rule: "delivered", delivery: "delivered",
      unverified: true, retention: "protect", availability: "available" },
    { id: 4, name: "Muestra archivada", lifecycle: "archived", production: "review",
      availability: "missing", retention: "review" },
    { id: 5, name: "Muestra retirada", lifecycle: "removed", folder: null, status: "error",
      detail: "Colisión ficticia", retention: "conflict" },
    { id: 6, name: "Muestra sin crear", folder: null, status: "pending", production: "pending" },
    { id: 7, name: "Muestra sin vínculo", folder: null, status: "none", production: "waiting" },
    { id: 8, name: "Muestra en revisión", production: "review", delivery: "delivered", unverified: true,
      availability: "unknown", retention: "conflict" },
  ].map((record) => ({ ...base, ...record }));
  const delivery = (id, revision, fields = {}) => ({
    id, revision, date: "2024-01-04", medium: "Entrega directa", notes: "",
    url: null, verified_at: null, verification: null, ...fields,
  });
  const byJob = {
    1: [delivery(101, null, { url: "https://example.invalid/entrega-anterior" })],
    2: [delivery(204, 24, { verified_at: stamp }), delivery(203, 24), delivery(202, 24)],
    3: [delivery(301, null)],
    8: [delivery(801, null)],
  };
  const calls = [];
  window.contextCalls = calls;
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      calls.push({ cmd, args });
      const job = jobs.find((entry) => entry.id === args?.job);
      switch (cmd) {
        case "initialize": return "ready";
        case "clients": return [{ id: 1, name: "Muestra ficticia", root: "Demo" }];
        case "jobs": return structuredClone(jobs);
        case "list_scopes":
        case "list_scope_memberships": return [];
        case "check_folder":
        case "open_delivery": return;
        case "job_detail": return structuredClone({
          policy: {}, original: job.folder, revisions: [], deliveries: byJob[job.id] ?? [],
        });
        case "verify_delivery": {
          const item = byJob[job.id].find((entry) => entry.id === args.id);
          item.verified_at = stamp;
          job.unverified = byJob[job.id].some((entry) => entry.revision === job.current_revision && !entry.verified_at);
          return;
        }
        default: throw Error("IPC inesperado: " + cmd);
      }
    },
  };
}

async function exercise() {
  const assert = (condition, label) => { if (!condition) throw Error(label); };
  const wait = async (read, label) => {
    for (let i = 0; i < 100; i++) {
      const value = read();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    throw Error("Tiempo agotado: " + label);
  };
  const byText = (root, selector, text) => [...root.querySelectorAll(selector)]
    .find((node) => node.checkVisibility() && (node.textContent.trim() === text || node.getAttribute("aria-label") === text));
  const click = async (text, root = document, selector = "button") =>
    (await wait(() => byText(root, selector, text), text)).click();
  const card = (id) => document.getElementById("job-" + id)?.closest(".jobcard");
  const historyRecord = (id) => document.querySelector(`[data-history-job="${id}"]`);
  const text = (root, selector) => root.querySelector(selector)?.textContent.trim();
  const summary = (root) => [".jobSituation", ".jobCurrentDelivery", ".jobLocalContext", ".jobContextNotices"]
    .map((selector) => text(root, selector));
  const relevantCalls = () => window.contextCalls.filter(({ cmd }) => cmd === "check_folder" || cmd === "job_detail");
  const fit = () => assert(document.documentElement.scrollWidth <= innerWidth + 1, "Desbordamiento horizontal");
  const view = () => document.querySelector("#detail-title")?.closest("main");

  try {
    await wait(() => card(1), "tarjeta de fecha anterior en Por atender");
    assert(text(card(1), ".jobSituation strong") === "Pendiente de entrega" &&
      text(card(1), ".jobCurrentDelivery") === "Revisión #12 · Sin entregar" &&
      text(card(1), ".jobmeta strong") === "P2" &&
      text(card(1), ".jobLocalContext[data-warning]") === "Ruta no encontrada",
      "El antecedente, la fecha o la prioridad alteraron la tarjeta vigente");
    const cardSummary = summary(card(1));
    const top = card(1).querySelector(".jobCurrentDelivery").getBoundingClientRect();
    const meta = card(1).querySelector(".jobmeta").getBoundingClientRect();
    const title = card(1).querySelector(".jobtitle");
    assert(top.left >= meta.right - 1 && Math.abs((top.top + top.bottom) - (meta.top + meta.bottom)) <= 2 &&
      title.getBoundingClientRect().top >= Math.max(top.bottom, meta.bottom) &&
      getComputedStyle(title).textDecorationLine === "none", "Jerarquía incorrecta en la tarjeta");
    assert(card(1).querySelector(".jobSituation svg[aria-hidden='true']") &&
      getComputedStyle(card(1).querySelector(".jobSituation strong")).color === "rgb(141, 88, 10)",
      "Falta el indicador semántico");
    assert(Math.abs(parseFloat(getComputedStyle(card(1)).borderTopWidth) - 3) < 1 / devicePixelRatio, "Falta la franja superior");
    assert(card(8).querySelectorAll("[data-warning]").length === 3, "Se ocultaron advertencias simultáneas");
    fit();

    await click("Ver lista compacta");
    if (card(1).parentElement.clientWidth >= 650) {
      for (const row of card(1).parentElement.querySelectorAll(".jobcard")) {
        const middle = node => {
          const box = node.getBoundingClientRect();
          return box.top + box.height / 2;
        };
        for (const column of row.querySelectorAll(".jobhead, .jobSituation, .jobCurrentDelivery, .jobactions")) {
          if (!column.checkVisibility()) continue;
          assert(Math.abs(middle(row) - middle(column)) <= 2, "Centrado vertical incorrecto");
        }
      }
    }
    assert(JSON.stringify(summary(card(1))) === JSON.stringify(cardSummary), "La lista cambió la semántica de la tarjeta");
    for (const selector of [".jobSituation", ".jobCurrentDelivery", ".jobLocalContext"]) {
      const left = (id) => card(id).querySelector(selector).getBoundingClientRect().left;
      assert(Math.abs(left(1) - left(2)) <= 1, "Columna desalineada: " + selector);
    }
    assert(Math.abs(parseFloat(getComputedStyle(card(1)).borderLeftWidth) - 4) < 1 / devicePixelRatio, "Falta la franja izquierda");
    assert(text(card(6), ".jobLocalContext") === "Creación de carpeta pendiente" &&
      text(card(7), ".jobLocalContext") === "Sin carpeta vinculada" &&
      !card(7).querySelector("[data-warning]"), "Creación pendiente o falta de vínculo confundidas");
    assert(relevantCalls().length === 0, "La vista resumida consultó el disco o una ficha");
    fit();

    await click("Abrir último enlace registrado", card(1));
    assert(card(1).textContent.includes("intentar recuperar archivos") &&
      window.contextCalls.some(({ cmd, args }) => cmd === "open_delivery" && args.client === 1 && args.job === 1 && args.id === 101),
      "Se perdió el acceso al enlace para recuperación");
    document.getElementById("job-1").focus();
    await click("Revisión pendiente de entrega", card(1));
    await wait(() => view()?.querySelector(".historicalDeliveries"), "ficha con antecedentes");
    const disclosure = view().querySelector(".historicalDeliveries");
    assert(JSON.stringify(summary(view())) === JSON.stringify(cardSummary) && !disclosure.open &&
      !byText(disclosure, "button", "Verificar entrega"), "La ficha confundió ciclos o expandió los antecedentes");
    assert(view().textContent.includes("#101 · Entrega histórica · Encargo original"), "El enlace de ficha perdió su ciclo exacto");
    disclosure.querySelector("summary").click();
    assert(byText(disclosure, "button", "Verificar entrega"), "El antecedente perdió su control de verificación");
    const urlDetails = [...disclosure.querySelectorAll("details")].find(item => item.querySelector("summary")?.textContent === "Ver URL");
    const urlField = urlDetails?.querySelector('input[aria-label="URL registrada de la entrega"]');
    assert(urlField && !urlDetails.open && !urlField.checkVisibility(), "La URL histórica se mostró sin solicitarla");
    urlDetails.querySelector("summary").click();
    assert(urlField.checkVisibility() && urlField.value.startsWith("https://"), "Se perdió la URL bajo demanda");
    fit();
    await click("Volver a encargos");
    await wait(() => document.activeElement?.id === "job-1", "foco de retorno a lista");
    assert(relevantCalls().map(({ cmd }) => cmd).join(",") === "check_folder,job_detail", "La ficha hizo consultas adicionales");

    await click("Varias entregas", card(2));
    await wait(() => byText(view(), "button", "Registrar entrega"), "ficha con varias verificaciones");
    assert(text(view(), ".jobSituation strong") === "Verificaciones pendientes", "Se omitieron verificaciones del ciclo");
    for (const id of [203, 202]) {
      const article = byText(view(), "article h3", `Entrega directa · Entrega #${id}`).closest("article");
      assert(getComputedStyle(byText(article, "button", "Verificar entrega")).backgroundColor === "rgb(148, 106, 32)",
        "La verificación requerida perdió su jerarquía principal");
      await click("Verificar entrega", article);
      await wait(() => document.querySelector("dialog[open]")?.textContent.includes(`Entrega #${id}`), "diálogo de la entrega correcta");
      await click("Confirmar verificación", document.querySelector("dialog[open]"));
      await wait(() => !byText(article, "p", "Pendiente de verificación manual para el cierre"), "verificación registrada");
      await wait(() => !document.querySelector("dialog[open]"), "confirmación cerrada");
    }
    await wait(() => text(view(), ".jobSituation strong") === "Cerrado", "cierre tras la segunda verificación");
    assert(window.contextCalls.filter(({ cmd }) => cmd === "verify_delivery").map(({ args }) => args.id).join(",") === "203,202",
      "Se cambiaron los IDs de confirmación");
    await click("Volver a encargos");
    await click("Todos");
    assert(text(card(3), ".jobSituation strong") === "Cerrado" &&
      card(3).textContent.includes("Verificación manual opcional para el cierre") &&
      card(3).textContent.includes("Protección permanente") &&
      !card(3).querySelector(".jobLocalContext"), "Se confundieron verificación opcional y cierre");

    const previousCalls = relevantCalls().length;
    await click("Historial de trabajo");
    await wait(() => historyRecord(1), "historial de la jornada anterior");
    assert(JSON.stringify(summary(historyRecord(1))) === JSON.stringify(cardSummary) &&
      text(historyRecord(4), ".jobSituation strong") === "Archivado" &&
      text(historyRecord(4), ".jobLocalContext") === "Ruta no encontrada" &&
      !historyRecord(4).querySelector("[data-warning]") &&
      historyRecord(4).textContent.includes("Revisar para futura limpieza"),
      "El historial perdió la situación vigente o administrativa");
    assert(!historyRecord(5), "La papelera apareció antes de solicitarla");
    document.getElementById("history-trash").click();
    await wait(() => historyRecord(5), "papelera administrativa");
    assert(text(historyRecord(5), ".jobSituation strong") === "Papelera administrativa" &&
      historyRecord(5).querySelectorAll("[data-warning]").length === 2 &&
      historyRecord(5).textContent.includes("Colisión ficticia"), "La papelera ocultó errores o conflictos");
    assert(relevantCalls().length === previousCalls, "El historial consultó disco o fichas al resumir");
    await click("Ver enlaces de entrega", historyRecord(1));
    await wait(() => historyRecord(1).textContent.includes("#101 · Entrega histórica · Encargo original"), "ciclo del enlace en historial");
    assert(relevantCalls().length === previousCalls + 1 && relevantCalls().at(-1).cmd === "job_detail", "El acceso bajo demanda generó consultas extra");
    fit();
    document.title = `PASS estados contextuales ${innerWidth}x${innerHeight} DPR ${devicePixelRatio}`;
  } catch (error) {
    document.title = "FAIL " + error.message;
  }
}

module.exports = { fixture, exercise };
