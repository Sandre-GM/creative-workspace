function fixture() {
  const path = "C:\\Laboratorio ficticio\\Diseño Álbum ñ";
  const clipboard = [];
  const calls = [];
  const control = { path, clipboard, calls, denied: false, fallback: false, unavailable: false, openFailures: 0 };
  window.cwToastFixture = control;
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
    async writeText(value) {
      if (control.denied) throw new Error("Portapapeles ficticio denegado");
      clipboard.push(value);
    },
  } });
  document.execCommand = (action) => {
    if (action !== "copy" || !control.fallback) return false;
    clipboard.push(document.activeElement.value);
    return true;
  };
  const job = {
    day: "11-20-26", folder: "Diseño Álbum ñ", checked_at: "2026-11-21T00:00:00Z",
    availability: "available", status: "ready", current_revision: null, admin_notes: "",
    priority: null, relation_kind: null, source_id: null, link_id: null, scopes: "",
    production: "finished", close_rule: "verified", detail: "", delivery: "verified",
    unverified: false, historical_delivery: null, retention: "review", lifecycle: "current",
  };
  const jobs = [
    ...Array.from({ length: 10 }, (_, i) => ({ ...job, id: 10 + i, name: "Muestra auxiliar " + i })),
    { ...job, id: 1, name: "Cartel ficticio", link_id: 7 },
    { ...job, id: 2, name: "Folleto limpiado", availability: "cleaned" },
  ];
  const url = "https://example.invalid/muestra";
  let probed = false;
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      calls.push({ cmd, args: structuredClone(args) });
      switch (cmd) {
        case "initialize":
          if (!probed) { probed = true; throw Error("Integridad SQLite ficticia"); }
          return "ready";
        case "clients": return [{ id: 1, name: "Cliente ficticio" }];
        case "jobs": return jobs;
        case "list_scopes":
        case "list_scope_memberships":
        case "storage_assessment": return [];
        case "check_folder": return;
        case "job_detail": return { policy: {}, revisions: [], original: path,
          deliveries: [{ id: 7, revision: null, date: "2026-11-21", medium: "Otro",
            url, notes: "", verified_at: "2026-11-21T00:00:00Z", verification: "Ficticia" }] };
        case "folder_path":
          if (args.client !== 1 || args.target.kind !== "job" || args.target.job !== 1 ||
            Object.keys(args.target).sort().join(",") !== "job,kind") throw Error("Identificadores ficticios inesperados");
          if (control.unavailable) throw Error("La carpeta ficticia desapareció");
          return path;
        case "open_delivery": throw Error("Enlace ficticio inaccesible");
        case "open_job": throw Error("Fallo ficticio de apertura " + ++control.openFailures);
        case "new_scope_job": return { warnings: ["Aviso ficticio de registro."] };
        default: throw Error("IPC inesperado: " + cmd);
      }
    },
  };
}

async function exercise() {
  const state = window.cwToastFixture;
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const wait = async (read, name) => {
    for (let i = 0; i < 100; i++) {
      const result = read();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 16));
    }
    throw Error("Tiempo agotado: " + name);
  };
  const findButton = (name, root = document) => [...root.querySelectorAll("button")].find(node =>
    node.checkVisibility() && (node.getAttribute("aria-label") ?? node.textContent.trim()) === name);
  const click = async (name, root = document) => {
    const button = await wait(() => findButton(name, root) && !findButton(name, root).disabled && findButton(name, root), name);
    button.click();
    return button;
  };
  const notices = () => [...document.querySelectorAll("[data-toast-kind]")];
  const toast = (kind, text) => notices().find(item => item.dataset.toastKind === kind && item.textContent.includes(text));
  const card = id => document.getElementById("job-" + id)?.closest(".jobcard");
  const clipboardButton = "Copiar ruta de la carpeta";
  try {
    await wait(() => [...document.querySelectorAll('[role="alert"]')].some(item => item.textContent.includes("Integridad SQLite ficticia")), "error persistente");
    assert(!notices().length, "El error crítico se convirtió en toast");
    await click("Reintentar");
    await click("Todos");
    await wait(() => card(1) && card(2), "tarjetas");
    assert(!findButton(clipboardButton, card(2)), "La tarjeta limpiada ofreció copiar");
    const trigger = findButton(clipboardButton, card(1));
    trigger.focus({ preventScroll: true });
    trigger.click();
    const success = await wait(() => toast("success", "Ruta copiada al portapapeles."), "copia");
    assert(state.clipboard[0] === state.path && document.activeElement === trigger, "Se alteró la ruta o el foco");
    trigger.click();
    await wait(() => state.clipboard.length === 2, "segunda copia");
    assert(notices().length === 1, "Se duplicó la notificación consecutiva");
    const stack = success.parentElement;
    const rect = stack.getBoundingClientRect();
    let scroller = card(1).parentElement;
    while (scroller && !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    assert(scroller && getComputedStyle(stack).position === "fixed", "La notificación quedó en el flujo de trabajo");
    scroller.style.maxHeight = "240px";
    scroller.scrollTop = scroller.scrollHeight;
    assert(scroller.scrollTop > 0 && stack.getBoundingClientRect().bottom === rect.bottom, "La notificación se desplazó con el contenido");
    scroller.style.maxHeight = "";
    await new Promise(resolve => setTimeout(resolve, 3150));
    assert(!toast("success", "Ruta copiada"), "La confirmación no caducó");
    await click("Ver lista compacta");
    await wait(() => card(1)?.closest(".compactjobs"), "lista compacta");
    assert(!findButton(clipboardButton, card(2)), "La lista limpiada ofreció copiar");
    const row = card(1);
    const actions = row.querySelector(".jobactions");
    for (const [width, folderText, linkText] of [[440, true, true], [300, true, false], [140, false, false], [76, false, false]]) {
      actions.style.width = width + "px";
      const folder = actions.querySelector(".compact-folder-open");
      const link = actions.querySelector(".compact-delivery-open");
      assert(folder.querySelector("span.compact-action-label").checkVisibility() === folderText &&
        link.querySelector("span.compact-action-label").checkVisibility() === linkText, "Nivel responsivo incorrecto");
      const controls = [folder, findButton(clipboardButton, actions), link];
      if (width >= 140) assert(new Set(controls.map(button => Math.round(button.getBoundingClientRect().top))).size === 1,
        "Las acciones se repartieron en dos líneas");
      assert(controls.every(button => button.getBoundingClientRect().right <= actions.getBoundingClientRect().right + 1),
        "Desbordamiento en las acciones compactas");
    }
    actions.style.width = "";
    const folderIcon = actions.querySelector(".compact-folder-open");
    folderIcon.parentElement.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    await wait(() => [...actions.querySelectorAll('[role="tooltip"]')].some(item => !item.hidden && item.textContent.includes("Abrir carpeta")), "tooltip de apertura");
    folderIcon.parentElement.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }));
    assert(actions.getBoundingClientRect().right <= row.getBoundingClientRect().right + 1, "Las acciones desbordaron la fila");
    if (row.parentElement.clientWidth >= 650) {
      const center = node => { const { top, height } = node.getBoundingClientRect(); return top + height / 2; };
      assert(Math.abs(center(actions) - center(row)) < 2, "Las acciones perdieron el centrado");
    }
    state.denied = true;
    state.fallback = true;
    await click(clipboardButton, row);
    await wait(() => state.clipboard.length === 3, "copia por respaldo");
    assert(state.clipboard.at(-1) === state.path, "El respaldo modificó la ruta");
    state.fallback = false;
    await click(clipboardButton, row);
    const denied = await wait(() => toast("error", "No se pudo copiar la ruta"), "error de portapapeles");
    await click("Cerrar notificación", denied);
    await wait(() => !toast("error", "No se pudo copiar la ruta"), "cierre manual");

    await click("Cartel ficticio", row);
    await wait(() => findButton("Abrir carpeta local"), "acciones de ficha");
    state.unavailable = true;
    await click(clipboardButton);
    await wait(() => toast("error", "desapareció"), "ruta desaparecida");
    assert(!findButton(clipboardButton) && state.clipboard.length === 3 &&
      document.body.textContent.includes("Disponibilidad local por comprobar"), "Se copió u ofreció una carpeta ausente");
    await click("Copiar enlace");
    await wait(() => toast("info", "Presiona Ctrl+C"), "aviso de copia manual");
    assert(document.activeElement.value === "https://example.invalid/muestra", "No se seleccionó el enlace");
    await click("Abrir enlace de entrega");
    await wait(() => toast("error", "Enlace ficticio inaccesible"), "error de entrega");
    await click("Archivos", document.querySelector("main.jobDetail"));
    const detail = document.querySelector("main.jobDetail");
    await wait(() => detail.textContent.includes("Disponibilidad por comprobar"), "evaluación de carpeta actualizada");
    assert(!findButton(clipboardButton, detail), "Archivos ofreció copiar después de una comprobación fallida");
    await click("Volver a encargos");
    await click("Nuevo encargo");
    const dialog = document.querySelector("dialog[open]");
    const name = dialog.querySelector("input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(name, "Registro ficticio");
    name.dispatchEvent(new Event("input", { bubbles: true }));
    const destination = [...dialog.querySelectorAll("select")].find(select => [...select.options].some(option => option.value === "independent"));
    destination.value = "independent";
    destination.dispatchEvent(new Event("change", { bubbles: true }));
    await click("Registrar encargo", dialog);
    await wait(() => toast("warning", "Aviso ficticio"), "advertencia");
    assert(toast("success", "Encargo registrado."), "Falta confirmación de registro");
    const openFolder = findButton("Abrir carpeta", card(1));
    for (let i = 0; i < 6; i++) {
      openFolder.click();
      await wait(() => toast("error", "apertura " + (i + 1)), "límite de notificaciones");
    }
    assert(notices().length === 4 && !toast("error", "apertura 1") && toast("error", "apertura 6"), "La cola supera el límite o perdió avisos recientes");
    document.title = "PASS notificaciones globales y copia por identificador";
  } catch (error) {
    document.title = "FAIL " + error.message;
  }
}

module.exports = { fixture, exercise };
