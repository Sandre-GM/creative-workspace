function fixture(size = 600) {
  const dayCount = 49;
  const dates = Array.from({ length: dayCount }, (_, i) => {
    const iso = new Date(Date.UTC(2025, 11, i + 1)).toISOString().slice(0, 10);
    return { created: iso + "T16:00:00Z", day: `${iso.slice(5)}-${iso.slice(2, 4)}` };
  });
  const jobs = Array.from({ length: size }, (_, i) => {
    const id = i + 1;
    return {
      id, name: id === 1 ? "Álbum del encargo" : `Muestra ficticia ${id}`,
      day: dates[i % dayCount].day,
      scopes: id === 1 ? "1" : i % 3 === 0 && id !== 148 ? String(i % dayCount + 1) : "",
      lifecycle: id === 50 ? "archived" : id === 99 ? "removed" : "current",
      folder: id === 1 ? "Álbum" : null, availability: id === 1 ? "available" : "unlinked",
      production: [50, 197].includes(id) ? "finished" : "active", status: "ready", close_rule: "production",
      current_revision: id === 1 ? 10 : null, source_id: id === 1 ? 2 : null,
      relation_kind: id === 1 ? "based_on" : null, retention: "unspecified",
      delivery: id === 1 ? "delivered" : "none", historical_delivery: id === 1 ? "verified" : null,
      link_id: id === 1 ? 314 : null, unverified: false, priority: null, admin_notes: "",
    };
  }).reverse();
  const item = (job, kind = "linked", added_at = null) => ({
    job: job.id, job_name: job.name, title: job.name, priority: 2, kind, added_at,
  });
  const scopes = dates.map(({ created }, i) => ({
    id: i + 1, created, original: i === 0 ? "P2: Brief único\n  Indicación original" : `Brief ficticio ${i + 1}`, items: [],
  }));
  for (const job of jobs) if (job.scopes) scopes[Number(job.scopes) - 1].items.push(item(job));
  const album = jobs.find(({ id }) => id === 1);
  scopes[0].items.push(item(album, "revision"));
  scopes[1].items.push(item(album, "linked", "2026-01-03T16:00:00Z"));
  scopes.push({ id: 100, created: new Date().toISOString(), original: "Brief de hoy", items: [] });
  const periods = [];
  for (const scope of scopes) {
    const seen = new Map();
    scope.active_job_count = 0;
    scope.items.forEach((item, position) => {
      if (!seen.has(item.job)) {
        const ended_at = item.job === 1 && scope.id === 2 ? "2026-01-05T16:00:00Z" : null;
        const period = { id: periods.length + 1, job: item.job, scope: scope.id, started_at: item.added_at ?? scope.created,
          ended_at, provenance: "migration", inferred: item.added_at === null };
        seen.set(item.job, period.id);
        periods.push(period);
        if (ended_at === null) scope.active_job_count++;
      }
      item.position = position;
      item.membership_id = seen.get(item.job);
    });
  }
  const calls = [];
  const data = { jobs, scopes, periods, calls, copied: null };
  if (typeof window === "undefined") return data;
  window.historyFixture = data;
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (value) => { data.copied = value; } } });
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      calls.push({ cmd, ...args });
      switch (cmd) {
        case "initialize": return "ready";
        case "clients": return [{ id: 1, name: "Taller ficticio", root: "Taller" }, { id: 2, name: "Segundo cliente", root: "Segundo" }];
        case "jobs": return args.client === 1 ? jobs : [{ ...jobs[0], id: 1, scopes: "", name: "Registro aislado" }];
        case "list_scopes": return args.client === 1 ? scopes : [];
        case "list_scope_memberships": return args.client === 1 ? periods.filter(({ job }) => args.job === null || job === args.job) : [];
        case "check_folder": return;
        case "open_job":
          if (args.client === 1 && args.job === 1) return;
          break;
        case "open_delivery":
          if (args.client === 1 && args.job === 1 && [314, 421].includes(args.id)) return;
          break;
        case "job_detail":
          return {
            policy: {}, original: null, revisions: [],
            deliveries: args.client === 1 && args.job === 1 ? [
              { id: 314, revision: null, url: "https://history.example/archivo", medium: "Entrega directa" },
              { id: 421, revision: 10, url: "https://current.example/material", medium: "Entrega directa" },
            ] : [],
          };
      }
      throw Error(`Comando inesperado ${cmd}`);
    },
  };
}

async function exercise() {
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const visible = (element) => element?.checkVisibility();
  const find = (selector, text) => [...document.querySelectorAll(selector)].find((e) =>
    visible(e) && (e.textContent.includes(text) || e.getAttribute("aria-label") === text));
  const wait = async (predicate, description) => {
    for (let i = 0; i < 80; i++) {
      const value = predicate();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    throw Error("Tiempo agotado: " + description);
  };
  const button = async (text, selector = "button") => (await wait(() => find(selector, text), text)).click();
  const selectMode = (mode) => history().querySelector(`input[type="radio"][value="${mode}"]`).click();
  const history = () => document.querySelector("#work-history");
  const detail = () => history()?.querySelector("#history-detail");
  const group = (id) => history()?.querySelector(`[data-history-group="${id}"]`);
  const day = (id) => detail()?.dataset.historyDay === id;
  const scope = (id) => detail()?.dataset.scopeId === String(id);
  const setInput = (input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const query = (text) => setInput(history().querySelector("input[type=search]"), text);
  const record = (id) => detail()?.querySelector(`[data-history-job="${id}"]`);
  const calls = window.historyFixture.calls;
  try {
    await button("Historial de trabajo");
    await wait(() => group("01-18-26"), "jornadas ordenadas");
    assert(!visible(document.querySelector(".jobcard")), "El listado operativo quedó visible");
    assert(document.querySelectorAll("[data-history-group]").length === 24 && !group("12-01-25"), "No se paginaron las jornadas");
    assert(document.querySelectorAll("[data-history-day], [data-scope-id]").length === 1, "Se montó más de un detalle");
    const navigator = history().querySelector("nav ul");
    navigator.scrollTop = navigator.scrollHeight;
    const listScroll = navigator.scrollTop;
    assert(listScroll > 0, "La lista extensa no tiene desplazamiento independiente");
    const firstTrigger = detail().querySelector("button.jobtitle");
    firstTrigger.focus();
    firstTrigger.click();
    await wait(() => document.querySelector("#detail-title")?.checkVisibility(), "ficha desde lista desplazada");
    await button("Volver al historial");
    await wait(() => document.activeElement === firstTrigger && navigator.scrollTop === listScroll,
      "foco y desplazamiento independiente restaurados");
    await button("Siguiente");
    await wait(() => find("#work-history [role=status]", "Página 2 de 3"), "segunda página de jornadas");
    await button("Siguiente");
    await wait(() => group("12-01-25"), "tercera página de jornadas");
    group("12-01-25").click();
    await wait(() => day("12-01-25"), "selección de jornada en otra página");
    const pagedTrigger = record(1).querySelector("button.jobtitle");
    pagedTrigger.focus();
    pagedTrigger.click();
    await wait(() => find("#detail-title", "Álbum del encargo"), "ficha desde tercera página");
    await button("Volver al historial");
    await wait(() => document.activeElement === pagedTrigger && day("12-01-25") &&
      find("#work-history [role=status]", "Página 3 de 3"), "página, grupo y foco restaurados");
    const callsBeforeSearch = calls.length;
    for (const text of ["album del encargo", "12-01-25", "#1"]) {
      query(text);
      await wait(() => day("12-01-25") && record(1)?.querySelector("mark"), text);
      assert(record(50)?.textContent.includes("Archivado") && !record(99) && record(148)?.textContent.includes("Encargo independiente"), "No se mantuvo el contexto elegible de la jornada");
    }
    assert(detail().querySelectorAll('[data-history-job="1"]').length === 1 && record(1).textContent.includes("Scopes vigentes") && record(1).textContent.includes("Scopes anteriores"), "Asociaciones históricas y vigentes incorrectas");
    assert(record(148).textContent.includes("Sin carpeta vinculada"), "Falta el estado sin carpeta");
    assert(record(197).textContent.includes("Cerrado"), "El historial omitió un encargo cerrado");
    assert(calls.length === callsBeforeSearch, "La consulta disparó comandos de disco o de fichas");
    history().querySelector('input[type="checkbox"]').click();
    await wait(() => record(99)?.textContent.includes("Papelera administrativa"), "papelera incluida");
    record(1).querySelector("button.jobtitle").focus();
    const albumButton = document.activeElement;
    const workspace = document.querySelector("[data-work-scroll]");
    const scroll = workspace.scrollTop;
    albumButton.click();
    await wait(() => find("#detail-title", "Álbum del encargo"), "ficha del encargo");
    await button("Muestra ficticia 2 · #2");
    await wait(() => find("#detail-title", "Muestra ficticia 2"), "ficha relacionada");
    await button("Volver a la ficha anterior");
    await button("Volver al historial");
    await wait(() => document.activeElement === albumButton, "retorno de foco al historial");
    assert(document.getElementById("history-search").value === "#1" && record(99) && Math.abs(workspace.scrollTop - scroll) <= 1, "Se perdió el criterio, filtro o desplazamiento");

    await button("Abrir carpeta", '[data-history-job="1"] button');
    await button("Ver enlaces de entrega", '[data-history-job="1"] button');
    await wait(() => record(1).querySelectorAll("[data-history-delivery]").length === 2, "enlaces registrados");
    assert(record(1).textContent.includes("#314 · Entrega histórica") && record(1).textContent.includes("#421 · Ciclo vigente"), "Ciclos de entrega confundidos");
    const link = record(1).querySelector("[data-history-delivery]");
    link.querySelectorAll("button")[0].click();
    link.querySelectorAll("button")[1].click();
    await wait(() => window.historyFixture.copied === "https://history.example/archivo", "copia de URL registrada");
    assert(calls.some(({ cmd, client, job, id }) => cmd === "open_delivery" && client === 1 && job === 1 && id === 314), "Se abrió una entrega distinta");

    const oldScopeLink = document.getElementById("history-job-1-scope-1");
    oldScopeLink.click();
    await wait(() => scope(1) && find("#work-history [role=status]", "Página 3 de 3"), "acceso directo a scope de otra página");
    await button("Retomar consulta anterior");
    await wait(() => day("12-01-25") && document.activeElement.id === oldScopeLink.id, "retorno a la jornada y a su enlace");

    selectMode("scope");
    await wait(() => scope(100) && !group("1"), "página inicial de scopes");
    query("brief unico");
    await wait(() => scope(1), "scope fuera de la página por instrucciones");
    assert(detail().querySelector("pre").textContent === "P2: Brief único\n  Indicación original" && detail().textContent.includes("Revisión histórica"), "Cambiaron las instrucciones o la asociación histórica");
    assert(detail().textContent.includes("Jornadas relacionadas") && detail().textContent.includes("Asociación vigente"), "Faltan las jornadas o la vigencia en el scope");
    await button("Volver al listado de encargos");
    const daily = document.querySelector('[data-daily-scope="100"] button');
    daily.click();
    await wait(() => scope(100) && document.activeElement.id === "history-heading", "apertura directa con criterios previos");
    await button("Retomar consulta anterior");
    await wait(() => scope(1) && document.getElementById("history-search").value === "brief unico", "consulta anterior recuperada");
    query("#2");
    await wait(() => group("2"), "scope por ID");
    group("2").click();
    await wait(() => scope(2) && detail().textContent.includes("Incorporado"), "asociación posterior");
    assert(document.querySelectorAll("[data-history-day], [data-scope-id]").length === 1, "Se montaron detalles de scopes no seleccionados");
    assert(record(1)?.textContent.includes("Solo asociaciones históricas"), "Un periodo cerrado se presentó como asociación vigente");
    assert(document.documentElement.scrollWidth <= innerWidth + 1, "Desbordamiento horizontal en historial");

    selectMode("day");
    await wait(() => day("12-01-25") && !!record(99), "criterios independientes por modalidad");
    await button("Segundo cliente");
    await button("Historial de trabajo");
    await wait(() => find("#history-detail", "Registro aislado"), "historial de cliente sin scopes");
    selectMode("scope");
    await wait(() => find("#work-history [role=status]", "Aún no hay scopes"), "scopes aislados por cliente");
    document.title = `PASS historial ${innerWidth}x${innerHeight} DPR ${devicePixelRatio}`;
  } catch (error) {
    document.title = "FAIL " + error.message;
  }
}

module.exports = { fixture, exercise };
