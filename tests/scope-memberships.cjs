function fixture() {
  const now = new Date().toISOString();
  const day = "11-20-26";
  const original = "P3: Testigo documental\n  Respetar los espacios";
  const jobs = [
    { id: 1, name: "Muestra vinculable", source_id: 2, relation_kind: "based_on", production: "review", priority: 3, delivery: "verified", link_id: 10 },
    { id: 2, name: "Muestra de origen" },
    { id: 4, name: "Muestra archivada", lifecycle: "archived" },
    { id: 5, name: "Muestra retirada", lifecycle: "removed" },
  ].map((job) => ({ day, lifecycle: "current", status: "none", availability: "unlinked", retention: "keep",
    close_rule: "verified", folder: null, production: "pending", delivery: "none", link_id: null, current_revision: null, ...job }));
  const scopes = [
    { id: 11, original, items: [{ job: 2, job_name: jobs[1].name, title: "Testigo documental", kind: "linked", priority: 3,
      added_at: null, position: 0, membership_id: 1 }] },
    { id: 12, original: "Brief de impresión" },
    { id: 13, original: "Brief de distribución" },
  ].map((scope) => ({ created: now, items: [], ...scope }));
  const periods = [{ id: 1, job: 2, scope: 11, started_at: now, ended_at: null, provenance: "migration", inferred: true }];
  for (const job of [4, 5]) periods.push({ id: periods.length + 1, job, scope: 13, started_at: now, ended_at: null, provenance: "administrative", inferred: false });
  const calls = [];
  const receipts = new Map();
  const data = { calls, periods, original, mode: "lost", release: null };
  window.membershipFixture = data;
  const current = (job, scope) => periods.find((period) => period.ended_at === null && period.job === job && period.scope === scope);
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      calls.push({ cmd, ...structuredClone(args) });
      switch (cmd) {
        case "initialize": return "ready";
        case "clients": return [{ id: 1, name: "Taller ficticio", root: "Taller" }, { id: 2, name: "Otro cliente", root: "Otro" }];
        case "jobs": return args.client === 2 ? [{ ...jobs[0], name: "Muestra aislada", source_id: null, link_id: null, scopes: "" }] : jobs.map((job) => ({ ...job,
          scopes: scopes.filter(({ id }) => current(job.id, id)).map(({ id }) => id).join(","),
        }));
        case "list_scopes": return args.client === 2 ? [] : scopes.map((scope) => ({ ...scope,
          active_job_count: periods.filter((period) => period.scope === scope.id && period.ended_at === null).length,
        }));
        case "list_scope_memberships":
          if (data.failNextRead) {
            data.failNextRead = false;
            throw Error("Lectura interrumpida");
          }
          return args.client === 2 ? [] : structuredClone(periods.filter(({ job }) => args.job === null || job === args.job));
        case "job_detail": return { policy: {}, original: null, revisions: [], deliveries: args.client === 1 && args.job === 1 ? [
          { id: 10, revision: null, date: day, url: "https://example.invalid/e3", medium: "Otro", verified_at: now },
        ] : [] };
        case "check_folder": return;
        case "retire_job":
          if (args.client !== 1 || ![4, 5].includes(args.job) || args.target !== "current") throw Error("Restauración inválida");
          jobs.find(({ id }) => id === args.job).lifecycle = args.target;
          return;
        case "edit_scope_membership": {
          const { job, client, token, edit } = args;
          if (client !== 1 || job !== 1 || !/^[\da-f-]{36}$/.test(token)) throw Error("Identidad de edición inválida");
          if (receipts.has(token)) {
            const { previous, receipt } = receipts.get(token);
            if (JSON.stringify(edit) !== previous) throw Error("Token reutilizado para otra edición");
            return receipt;
          }
          const mode = data.mode;
          data.mode = null;
          const source = periods.find((period) => period.id === edit.expected && period.job === job && period.ended_at === null);
          if (mode === "stale" && source) source.ended_at = now;
          if (edit.expected !== undefined && (!source || source.ended_at !== null)) throw Error("La asociación seleccionada ya no está vigente");
          if (edit.destination !== undefined && (!scopes.some(({ id }) => id === edit.destination) || current(job, edit.destination))) throw Error("Destino inválido u ocupado");
          if (mode === "lost") await new Promise((resolve) => { data.release = resolve; });
          if (source) source.ended_at = now;
          const opened = edit.destination === undefined ? null : periods.length + 1;
          if (opened !== null) periods.push({ id: opened, job, scope: edit.destination, started_at: now, ended_at: null, provenance: "administrative", inferred: false });
          const receipt = { closed: source?.id ?? null, opened };
          receipts.set(token, { previous: JSON.stringify(edit), receipt });
          if (mode === "lost") throw Error("Respuesta ficticia interrumpida");
          if (mode === "refresh-failure") data.failNextRead = true;
          return receipt;
        }
        case "open_delivery":
          if (args.client === 1 && args.job === 1 && args.id === 10) return;
          break;
      }
      throw Error(`Comando inesperado ${cmd}`);
    },
  };
}

async function exercise() {
  const data = window.membershipFixture;
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const find = (selector, text) => [...document.querySelectorAll(selector)].find((element) =>
    element.checkVisibility() && (element.textContent.includes(text) || element.getAttribute("aria-label")?.includes(text)));
  const wait = async (condition, label) => {
    for (let i = 0; i < 90; i++) {
      const result = condition();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    throw Error(`Tiempo agotado: ${label}`);
  };
  const button = async (text, selector = "button") => {
    const element = await wait(() => find(selector, text), text);
    element.click();
    return element;
  };
  const manager = () => document.getElementById("job-scopes");
  const active = (id) => manager().querySelector(`[aria-label="Desvincular scope #${id}"]`);
  const choose = (element, value) => {
    element.value = String(value);
    element.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const input = (element, value, type = HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(type.prototype, "value").set.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const edits = () => data.calls.filter(({ cmd }) => cmd === "edit_scope_membership");
  const openManager = () => button("Gestionar scopes", "#job-scopes button");
  const submit = () => manager().querySelector("form").requestSubmit();
  const destination = () => manager().querySelector("select");
  const row = (id) => document.querySelector(`[data-daily-scope="${id}"]`);
  const detail = () => document.querySelector("#history-detail");
  const record = (id) => detail()?.querySelector(`[data-history-job="${id}"]`);
  const add = async () => { await button("Asociar scope", "#job-scopes button"); return destination(); };
  const unlink = async (id) => {
    active(id).click();
    await wait(() => find("#job-scopes form p", "archivos y sus entregas se conservarán intactos"), "confirmación de desvinculación");
  };
  try {
    await button("Nuevo scope");
    const instructions = document.querySelector("#scope-composer textarea");
    input(instructions, "Borrador E3", HTMLTextAreaElement);
    await button("Cerrar", "#scope-composer footer button");
    await button("Ver lista compacta");
    const query = document.querySelector('.jobViews ~ label input') ?? [...document.querySelectorAll('input[type="search"]')][0];
    input(query, "Muestra");
    await button("Muestra vinculable", ".compactjobs button");
    await openManager();
    assert(find("#job-scopes p", "Sin scopes vigentes") && document.querySelector("#job-scopes-previous").hidden, "El encargo independiente mostró asociaciones o periodos por defecto");
    const first = await add();
    assert(first.querySelector('option[value="11"]').textContent.includes("Testigo documental") && /\d+\/\d+\/\d+/.test(first.querySelector('option[value="11"]').textContent), "El destino carece de fecha o contexto");
    choose(first, 11);
    submit();
    submit();
    await wait(() => data.release, "escritura en curso");
    assert(edits().length === 1 && !active(11) && !find("#job-scopes [role=status]", "confirmado"), "Publicación prematura o envíos simultáneos");
    data.release();
    await wait(() => find("#job-scopes [role=alert]", "Respuesta ficticia interrumpida") && active(11) && find("#job-scopes button", "Reintentar solicitud")?.matches(":enabled"), "respuesta perdida y proyección actualizada");
    assert(!find("#job-scopes [role=status]", "confirmado") && destination().value === "11", "El error perdió la selección o publicó una confirmación");
    await button("Reintentar solicitud", "#job-scopes button");
    await wait(() => find("#job-scopes [role=status]", "confirmado") && !active(11).disabled, "recibo en el reintento");
    assert(edits()[0].token === edits()[1].token && data.periods.filter((period) => period.job === 1).length === 1, "El reintento abrió otro periodo");

    const firstPeriod = data.periods.find((period) => period.job === 1 && period.scope === 11).id;
    const second = await add();
    assert(!second.querySelector('option[value="11"]'), "Se ofreció un destino ya vigente");
    choose(second, 12);
    data.mode = "refresh-failure";
    submit();
    await wait(() => find("#job-scopes [role=alert]", "Lectura interrumpida"), "error de lectura después del recibo");
    assert(!active(12) && find("#job-scopes [role=status]", "confirmado"), "El fallo de lectura publicó una instantánea parcial o perdió la confirmación");
    await button("Actualizar asociaciones", "#job-scopes button");
    await wait(() => active(12) && !active(12).disabled, "segunda asociación");
    manager().querySelector('[aria-label="Cambiar scope #11"]').click();
    await wait(() => destination() && find("#job-scopes form p", "archivos y sus entregas se conservarán intactos"), "confirmación del cambio");
    assert(!destination().querySelector('option[value="11"], option[value="12"]') && edits().length === 3, "El cambio mutó sin confirmar u ofreció destinos vigentes");
    choose(destination(), 13);
    submit();
    await wait(() => active(13) && !active(13).disabled && !active(11), "cambio de un solo vínculo");
    assert(active(12) && edits()[3].edit.expected === firstPeriod, "Se cambió un periodo distinto al seleccionado");

    await button("Volver a encargos");
    assert(row(11).textContent.includes("1 encargo") && row(12).textContent.includes("1 encargo") && row(13).textContent.includes("3 encargos"), "Contadores vigentes incorrectos");
    await button("Filtros");
    const scopeFilter = [...document.querySelectorAll(".jobFilterPanel label")].find((label) => label.textContent.startsWith("Scope"));
    choose(scopeFilter.control, 12);
    await button("Filtros");
    await button("Muestra vinculable", ".compactjobs button");
    await openManager();
    await unlink(13);
    await button("Cancelar", "#job-scopes form button");
    assert(active(13) && edits().length === 4, "Cancelar modificó la asociación");
    data.mode = "stale";
    await unlink(13);
    submit();
    await wait(() => find("#job-scopes [role=alert]", "ya no está vigente") && find("#job-scopes [role=status]", "La selección cambió"), "rechazo de selección obsoleta");
    await button("Volver a elegir", "#job-scopes button");
    await unlink(12);
    submit();
    await wait(() => find("#job-scopes p", "Sin scopes vigentes") && !document.querySelector("#job-scopes form"), "desvincular el último scope");
    await button("Ver periodos anteriores", "#job-scopes button");
    assert(manager().querySelectorAll("#job-scopes-previous li").length === 3, "Faltan periodos cerrados en la ficha");
    assert(find(".recordAdmin p", "Prioridad 3") && find(".jobSituation strong", "En revisión") && find(".jobCurrentDelivery", "Verificado"), "La edición alteró la prioridad, producción o entrega");
    await button("Muestra de origen · #2");
    await wait(() => find("#detail-title", "Muestra de origen"), "navegación al origen");
    await button("Volver a la ficha anterior");
    await wait(() => find("#detail-title", "Muestra vinculable"), "retorno del origen");
    await button("Volver a encargos");
    assert(query.value === "Muestra" && find(".activeJobFilters button", "Scope #12") && find("[role=status]", "No hay encargos que coincidan"), "Se perdió el contexto del listado o se contó historia como vigente");
    await button("Nuevo scope");
    assert(instructions.value === "Borrador E3", "Se perdió el borrador del scope");
    await button("Cerrar", "#scope-composer footer button");

    await button("Historial de trabajo");
    const dayJob = await wait(() => record(1), "encargo en jornada original");
    assert(detail().dataset.historyDay === "11-20-26" && detail().querySelectorAll('[data-history-job="1"]').length === 1 &&
      dayJob.textContent.includes("Scopes anteriores") && !dayJob.textContent.includes("Scopes vigentes"), "La jornada duplicó el encargo o infirió una asociación vigente");
    await button("Ver enlaces de entrega", '[data-history-job="1"] button');
    await wait(() => find('[data-history-job="1"] .historyLinks', "Entrega #10"), "entrega vigente preservada");
    (await wait(() => document.querySelector('#work-history input[type="radio"][value="scope"]'), "selector por scope")).click();
    document.querySelector('[data-history-group="11"]').click();
    await wait(() => detail().dataset.scopeId === "11", "scope de reincorporación");
    assert(detail().querySelector("pre").textContent === data.original && detail().querySelector("ol li").value === 1 &&
      detail().querySelector("ol li").textContent.includes("P3") && record(2).textContent.includes("fecha inferida en la migración") &&
      record(1).textContent.includes("Periodo cerrado") && record(1).textContent.includes("Sin posición documental"), "La historia perdió evidencia documental o administrativa");
    await button("Añadir encargo", '#history-detail > button');
    const addition = detail().querySelector("form");
    assert(addition.querySelector('option[value="1"]').textContent.includes("Reincorporación") && !addition.querySelector('option[value="2"]'), "Candidatos de incorporación incorrectos");
    choose(addition.querySelector("select"), 1);
    data.mode = "lost";
    data.release = null;
    addition.requestSubmit();
    await wait(() => data.release, "reincorporación en curso");
    data.release();
    await wait(() => find("#history-detail [role=status]", "reintentar el envío anterior"), "reincorporación reflejada con respuesta perdida");
    const reincorporation = edits().at(-1);
    await button("Reintentar incorporación", "#history-detail form button");
    await wait(() => record(1)?.textContent.includes("Periodo vigente") && !detail().querySelector("form"), "reincorporación desde el scope");
    assert(edits().at(-1).token === reincorporation.token && edits().at(-1).edit.operation === "associate" && edits().at(-1).edit.destination === 11 &&
      detail().querySelectorAll('[data-history-job="1"]').length === 1 && record(1).textContent.includes("Reincorporación") &&
      detail().querySelector("pre").textContent === data.original && row(11).textContent.includes("2 encargos"), "La reincorporación duplicó el encargo o alteró al brief");
    record(1).querySelector("button.jobtitle").click();
    await openManager();
    await button("Ver periodos anteriores", "#job-scopes button");
    assert(active(11) && manager().querySelectorAll("#job-scopes-previous li").length === 3, "La reincorporación ocultó periodos anteriores");
    await button("Volver al scope #11");
    assert(detail().dataset.scopeId === "11" && document.activeElement === record(1).querySelector("button.jobtitle"), "Se perdió el scope o el foco al volver");

    document.querySelector('[data-history-group="13"]').click();
    await wait(() => detail().dataset.scopeId === "13", "scope de registros administrativos");
    document.getElementById("history-trash").click();
    const callCount = edits().length;
    for (const id of [4, 5]) {
      const row = await wait(() => record(id), `registro de consulta #${id}`);
      row.querySelector("button.jobtitle").click();
      await button("Consultar scopes", "#job-scopes button");
      assert(manager().textContent.includes("Scope #13") && !find("#job-scopes button", "Asociar scope") && !active(13), "Se habilitó la edición de un registro archivado o retirado");
      await button("Restaurar registro", ".recordAdmin button");
      await wait(() => active(13)?.matches(":enabled"), "edición disponible tras restaurar");
      await button("Volver al scope #13");
    }
    assert(edits().length === callCount, "Una consulta administrativa emitió una edición");
    await button("Otro cliente");
    await button("Muestra aislada", ".jobtitle");
    await wait(() => find("button", "Registrar entrega"), "ficha del cliente sin scopes");
    assert(!manager(), "Se mostraron periodos o destinos de otro cliente");
    assert(document.documentElement.scrollWidth <= innerWidth + 1, "Desbordamiento horizontal del gestor");
    document.title = `PASS asociaciones E3 ${innerWidth}x${innerHeight} DPR ${devicePixelRatio}`;
  } catch (error) {
    document.title = `FAIL ${error.message}`;
  }
}

module.exports = { fixture, exercise };
