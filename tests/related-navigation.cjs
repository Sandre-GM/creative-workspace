// The fixture models three jobs in one client, with a one-way historical chain C → B → A.
function fixture() {
  const jobs = [
    { id: 1, name: "Original A", priority: 1, production: "finished", delivery: "verified", current_revision: 21 },
    { id: 2, name: "Ajuste B", priority: 2, production: "review", delivery: "delivered", source_id: 1, relation_kind: "adjustment" },
    { id: 3, name: "Derivado C", priority: 3, production: "active", delivery: "none", source_id: 2, relation_kind: "based_on" },
  ].map(job => ({
    lifecycle: "current", close_rule: "verified", status: "ready", availability: "available",
    retention: "keep", day: "11-20-26", scopes: "7", current_revision: null,
    unverified: job.delivery === "delivered",
    folder: job.name, admin_notes: "Ficha de " + job.id,
    link_id: job.id === 3 ? null : 100 + job.id,
    ...job,
  }));
  const calls = [];
  const gates = [];
  window.navigationTest = {
    calls,
    hold(command, job) {
      const gate = { command, job };
      gates.push(gate);
      return gate;
    },
  };
  window.__TAURI_INTERNALS__ = {
    invoke: async (command, args) => {
      calls.push({ command, args });
      const gate = gates.find(g => g.command === command && !g.release &&
        (g.job === undefined || g.job === args.job));
      const job = jobs.find(row => row.id === args?.job);
      let result;
      switch (command) {
        case "initialize": return "ready";
        case "clients": return [{ id: 1, name: "Estudio Bruma", root: "Demo" }];
        case "list_scopes": return [{ id: 7, original: "Muestra", created: "2026-11-20", items: [], active_job_count: 3 }];
        case "list_scope_memberships": return jobs.map(({ id }) => ({
          id, job: id, scope: 7, started_at: "2026-11-20T10:00:00Z", ended_at: null, provenance: "administrative", inferred: false,
        }));
        case "jobs": result = structuredClone(jobs); break;
        case "check_folder": break;
        case "job_detail":
          result = {
            revisions: job.current_revision ? [{
              id: job.current_revision, title: "Corrección histórica", created: "2026-11-20",
              folder: null, scope: 7, accessible: true,
            }] : [],
            original: "Demo/" + job.folder,
            policy: {},
            deliveries: job.link_id ? [{
              id: job.link_id, revision: job.current_revision, date: "2026-11-20",
              medium: "Otro", url: "https://example.invalid/muestra-" + job.id,
              notes: "Entrega de " + job.id, verified_at: job.id === 1 ? "2026-11-20T10:00:00Z" : null,
            }] : [],
          };
          break;
        case "edit_job":
          Object.assign(job, { name: args.name, priority: args.priority, admin_notes: args.notes });
          break;
        case "retire_job": job.lifecycle = args.target; break;
        case "open_job":
        case "open_delivery":
          break;
        default: throw Error("IPC inesperado: " + command);
      }
      return gate ? new Promise((resolve, reject) => {
        gate.release = () => resolve(result);
        gate.reject = () => reject(Error("Respuesta obsoleta de " + command));
      }) : result;
    },
  };
}

async function exercise() {
  const { calls, hold } = window.navigationTest;
  const noises = [];
  const logError = console.error;
  console.error = (...args) => {
    noises.push(args.map(String).join(" "));
    logError.apply(console, args);
  };
  window.addEventListener("error", e => noises.push(e.message));
  window.addEventListener("unhandledrejection", e => noises.push(String(e.reason)));
  const visible = e => e.getClientRects().length > 0;
  const find = (selector, text, root = document) =>
    [...root.querySelectorAll(selector)].find(e => visible(e) && e.textContent.includes(text));
  const pause = () => new Promise(resolve => setTimeout(resolve, 20));
  async function wait(read, description) {
    for (let i = 0; i < 100; i++) {
      const result = read();
      if (result) return result;
      await pause();
    }
    throw Error("Tiempo agotado: " + description);
  }
  function assert(condition, detail) {
    if (!condition) throw Error(detail);
  }
  async function click(text, root = document) {
    const button = await wait(() => {
      const b = find("button", text, root);
      return b && !b.matches(":disabled") && b;
    }, text);
    button.click();
  }
  const names = ["Original A", "Ajuste B", "Derivado C"];
  async function admin(id, priority = id, lifecycle = "Vigente") {
    const view = await wait(() => {
      const title = document.getElementById("detail-title");
      return title?.textContent.startsWith(names[id - 1]) && title.closest("main");
    }, "encargo #" + id);
    assert(document.querySelectorAll(".recordAdmin").length === 1,
      "Incidencia #1: " + document.querySelectorAll(".recordAdmin").length + " bloques en #" + id);
    const block = view.querySelector(".recordAdmin");
    assert(block?.querySelector("p")?.textContent.includes("Prioridad " + priority + " · " + lifecycle),
      "Prioridad o vigencia incorrecta en #" + id + ": " + block?.querySelector("p")?.textContent);
    for (const [selector, text] of [["button", "Editar"], ["summary", "Más acciones"]]) {
      assert([...view.querySelectorAll(".recordAdmin " + selector)].filter(e => e.textContent.includes(text)).length
        === Number(lifecycle === "Vigente"), text + " duplicado o ausente en #" + id);
    }
    return view;
  }
  async function ready(id, priority = id) {
    const view = await admin(id, priority);
    const situation = ["Cerrado", "En revisión", "En proceso"][id - 1];
    const delivery = ["Entrega de 1", "Entrega de 2", "Aún no hay entregas."][id - 1];
    await wait(() => find("button", "Registrar entrega", view), "cargar contenido de #" + id);
    assert(find(".jobSituation strong", situation, view), "Situación operativa incorrecta en #" + id);
    assert(view.textContent.includes(delivery), "Entrega incorrecta en #" + id);
    for (const other of [1, 2].filter(other => other !== id))
      assert(!view.textContent.includes("Entrega de " + other), "Entrega antigua en #" + id);
    return view;
  }
  function setInput(input, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const edits = () => calls.filter(c => ["edit_job", "retire_job"].includes(c.command));
  try {
    await click("Todos");
    await click("Original A");
    const original = await ready(1);
    assert(find("button", "Historial de revisiones", original), "Historial de A ausente");
    await click("Volver a encargos");
    await click("Derivado C");
    await ready(3);

    for (let i = 0; i < 10; i++) {
      await click("Ajuste B · #2");
      await ready(2);
      await click("Original A · #1");
      await ready(1);
      await click("Volver a la ficha anterior");
      await ready(2);
      await click("Volver a la ficha anterior");
      await ready(3);
    }
    assert(edits().length === 0, "La navegación realizó escrituras administrativas");

    // An outstanding B response belongs to the old visit, even when the same job is reopened.
    const staleDetail = hold("job_detail", 2);
    await click("Ajuste B · #2");
    await admin(2);
    await wait(() => staleDetail.release, "lectura antigua de B");
    await click("Volver a la ficha anterior");
    await ready(3);
    staleDetail.release();
    await pause();
    await ready(3);

    const staleError = hold("job_detail", 2);
    await click("Ajuste B · #2");
    await wait(() => staleError.reject, "lectura de B pendiente");
    await click("Volver a la ficha anterior");
    await ready(3);
    await click("Ajuste B · #2");
    await ready(2);
    staleError.reject();
    await pause();
    assert(!find("[role=alert]", "Respuesta obsoleta"), "Error de una lectura antigua visible");

    // A client-wide response captured before an edit must not undo the newer UI state.
    await click("Volver a la ficha anterior");
    await ready(3);
    const staleList = hold("jobs");
    await click("Ajuste B · #2");
    let view = await ready(2);
    await wait(() => staleList.release, "lista antigua");
    await click("Editar", view);
    setInput(view.querySelector(".recordAdmin input[type=number]"), "7");
    await click("Guardar registro", view);
    await wait(() => find(".recordAdmin", "Prioridad 7", view), "guardar prioridad de B");
    staleList.release();
    await pause();
    view = await ready(2, 7);
    await click("Abrir carpeta local", view);
    await click("Abrir enlace · entrega #102", view);
    await click("Abrir último enlace registrado del origen", view);
    const opens = calls.filter(c => ["open_job", "open_delivery"].includes(c.command));
    assert(JSON.stringify(opens.map(c => [c.command, c.args.client, c.args.job, c.args.id ?? null]))
      === JSON.stringify([["open_job", 1, 2, null], ["open_delivery", 1, 2, 102],
        ["open_delivery", 1, 1, 101]]), "Apertura duplicada o de otro encargo");

    (await wait(() => find("summary", "Más acciones", view), "menú de B")).click();
    await click("Archivar", view);
    await wait(() => find("button", "Restaurar registro", view), "archivado de B");
    await admin(2, 7, "Archivado");
    await click("Restaurar registro", view);
    await wait(() => find(".recordAdmin", "Vigente", view), "restauración de B");
    await ready(2, 7);
    assert(edits().length === 3 && edits().every(c => c.args.client === 1 && c.args.job === 2)
      && edits()[0].args.priority === 7 && edits()[1].args.target === "archived"
      && edits()[2].args.target === "current", "Acciones administrativas duplicadas o de otro encargo");

    await click("Original A · #1");
    await ready(1);
    await click("Volver a la ficha anterior");
    await ready(2, 7);
    await click("Volver a la ficha anterior");
    await ready(3);
    await click("Volver a encargos");
    assert(!document.querySelector(".recordAdmin"), "Bloque residual en la lista");
    await click("Original A");
    await ready(1);
    assert(noises.length === 0, noises.join(" / "));
    document.title = "PASS 10 recorridos, respuestas tardías y acciones por ID";
  } catch (error) {
    document.title = "FAIL " + error.message;
  }
}

module.exports = { fixture, exercise };
