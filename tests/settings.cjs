function fixture() {
  const acceptance = location.hash === "#update";
  const release = { id: 7, version: "90.0.1", notes: "<img src='invalid'> Nota ficticia" };
  let checks = 0;
  const clients = [];
  const job = {
    id: 1, lifecycle: "current", status: "ready", production: "pending", availability: "available",
    retention: "keep", delivery: "none", priority: null, scopes: "", day: "12-15-26",
  };
  window.settingsCalls = [];
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "laboratorio-principal" } },
    invoke: async (cmd, args) => {
      window.settingsCalls.push(cmd);
      switch (cmd) {
        case "initialize": return args.action === "probe" ? "new" : "ready";
        case "clients": return [...clients];
        case "settings_info":
          if (acceptance) return { version: "90.0.0", schemaVersion: 13, environment: "update-acceptance", dataDirectory: "Prueba/Datos ficticios", updatesEnabled: true };
          if (window.settingsCalls.filter(name => name === cmd).length === 1) throw Error("Error ficticio de metadatos");
          return { version: "0.6.0", schemaVersion: 13, environment: "laboratory", dataDirectory: "Laboratorio/Datos ficticios" };
        case "update_status": return { stage: "unchecked" };
        case "update_check":
          if (!checks++) return { stage: "error", detail: "Fallo de conexión ficticio", retry: "check" };
          return { stage: "available", release };
        case "update_download": {
          if (args.id !== release.id) throw Error("ID incorrecto");
          const progress = window.cwIpcCallbacks.get(args.progress.id);
          progress({ index: 0, message: { stage: "downloading", release, received: 25, total: 100 } });
          await new Promise(resolve => setTimeout(resolve, 200));
          progress({ index: 1, message: { stage: "verifying", release } });
          progress({ index: 2, end: true });
          return { stage: "ready", release };
        }
        case "update_prepare":
          if (args.id !== release.id) throw Error("ID incorrecto");
          return { stage: "prepared", release };
        case "update_cancel_preparation": return { stage: "ready", release };
        case "pick_root": return `Muestra ${clients.length + 1}`;
        case "create_client": {
          const id = clients.length + 1;
          clients.push({ id, name: args.name, root: args.root });
          return id;
        }
        case "jobs": return [{ ...job, name: `Encargo ficticio ${args.client}` }];
        case "list_scopes":
        case "list_scope_memberships":
        case "storage_list":
        case "storage_assessment": return [];
        case "storage_summary": return { total: 0, warning: "", history: [] };
        default: throw Error(cmd);
      }
    },
  };
}

const panelFixture = `
  import { createRoot } from "react-dom/client";
  import { UpdatePanel } from "./src/Settings";
  window.mountUpdatePanel = (container) => {
    const root = createRoot(container);
    return state => root.render(<UpdatePanel version="0.1.0" state={state}
      check={() => {}} download={() => {}} install={() => {}} retry={() => {}} />);
  };
`;

async function exercise() {
  async function wait(fn, description) {
    for (let i = 0; i < 120; i++) {
      const result = fn();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error(`Tiempo agotado: ${description}`);
  }
  const button = (text, within = document) => [...within.querySelectorAll("button")]
    .find(el => el.textContent.trim() === text);
  const click = async text => (await wait(() => button(text), text)).click();
  const title = () => document.querySelector("#settings-title");
  const main = () => title()?.closest("main");
  const fit = el => {
    if (el.scrollWidth > el.clientWidth + 1) throw Error("Configuración desborda horizontalmente");
  };
  const checkLogo = async (container, variant) => {
    const logo = await wait(() => {
      const image = container.querySelector('img[alt="Effic Work"]');
      return image?.complete && image.naturalWidth && image;
    }, "logotipo de Effic Work");
    const { width, height } = logo.getBoundingClientRect();
    const ratio = variant === "vertical" ? 1050 / 590 : 4;
    if (width <= 0 || Math.abs(width / height - ratio) > 0.1 ||
        logo.getBoundingClientRect().right > container.getBoundingClientRect().right)
      throw Error("Proporción o espacio incorrectos del logotipo");
  };
  const open = async () => {
    await click("Configuración");
    await wait(title, "título de Configuración");
    if (document.activeElement !== title() || button("Configuración").getAttribute("aria-current") !== "page")
      throw Error("Configuración perdió foco o estado activo");
    fit(main());
  };
  try {
    await wait(() => button("Empezar"), "inicialización");
    await checkLogo(document.querySelector("main"), "vertical");
    if (button("Configuración")) throw Error("Acceso antes de la inicialización");
    await click("Empezar");
    await wait(() => document.querySelector("#client"), "alta vacía");
    await checkLogo(document.querySelector("aside"), "horizontal");
    const controls = [button("Nuevo espacio"), button("Configuración")];
    const footer = controls[0].parentElement.getBoundingClientRect();
    const height = controls[0].getBoundingClientRect().height;
    for (const control of controls) {
      const bounds = control.getBoundingClientRect();
      const content = control.firstElementChild.getBoundingClientRect();
      if (Math.abs(bounds.width - footer.width) > 1 || Math.abs(bounds.height - height) > 1 ||
          Math.abs(bounds.left + (bounds.width - content.width) / 2 - content.left) > 1 ||
          Math.abs(bounds.top + (bounds.height - content.height) / 2 - content.top) > 1)
        throw Error("Ancho, altura o centrado incorrectos en los controles inferiores");
    }
    if (window.settingsCalls.join(",") !== "initialize,initialize,clients") throw Error("Trabajo adicional en el arranque");
    await open();
    await checkLogo(document.querySelector('[aria-labelledby="settings-about"]'), "horizontal");
    if (location.hash === "#update") {
      await wait(() => button("Buscar actualizaciones")?.disabled === false && main().textContent.includes("90.0.0"), "perfil aislado");
      if (window.settingsCalls.includes("update_check")) throw Error("Comprobación antes de solicitarla");
      await click("Buscar actualizaciones");
      await wait(() => main().textContent.includes("Fallo de conexión ficticio"), "error de conexión");
      await click("Reintentar");
      await wait(() => main().textContent.includes("<img src='invalid'>"), "notas como texto");
      if (main().querySelector('img[src="invalid"]')) throw Error("Las notas se insertaron como HTML");
      await click("Descargar");
      await wait(() => main().querySelector("progress")?.value === 25, "progreso IPC");
      await click("Revisar e instalar…");
      await wait(() => main().textContent.includes("Respaldo verificado"), "preparación");
      await click("Cancelar preparación");
      await wait(() => button("Revisar e instalar…"), "reserva liberada");
      if (window.settingsCalls.includes("update_install")) throw Error("Instalación sin confirmación");
      fit(main());
      document.title = `PASS flujo de actualización ${innerWidth}x${innerHeight}`;
      return;
    }
    await wait(() => main()?.querySelector("[role=alert]"), "error recuperable");
    await click("Reintentar");
    await wait(() => main()?.textContent.includes("Laboratorio/Datos ficticios"), "metadatos del perfil");
    for (const text of ["0.6.0", "Esquema SQLite13", "Laboratorio local", "LicenciaMIT", "Privado", "todavía no está disponible"]) {
      if (!main().textContent.includes(text)) throw Error(`Metadatos ausentes: ${text}`);
    }
    if (!button("Buscar actualizaciones").disabled) throw Error("Comprobación habilitada sin servicio");
    await click("Volver al espacio de trabajo");
    await wait(() => document.activeElement?.id === "client", "recuperación de foco en alta");
    for (const name of ["Estudio ficticio A", "Estudio ficticio B"]) {
      const input = await wait(() => document.querySelector("#client"), "formulario de cliente");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, name);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await click("Seleccionar carpeta…");
      (await wait(() => { const create = button("Crear espacio"); return create && !create.disabled && create; }, "alta válida")).click();
      await wait(() => button(name)?.getAttribute("aria-current") === "page", "cliente seleccionado");
      if (name.endsWith("A")) await click("Nuevo espacio");
    }
    await click("Archivos");
    await wait(() => document.querySelector("#storage-heading"), "módulo Archivos");
    await open();
    if (document.querySelector("#storage-heading") || button("Estudio ficticio B").hasAttribute("aria-current"))
      throw Error("El espacio quedó visible en Configuración");
    await click("Volver al espacio de trabajo");
    await wait(() => document.querySelector("#storage-heading"), "regreso a Archivos");
    if (button("Estudio ficticio B").getAttribute("aria-current") !== "page") throw Error("Se perdió el cliente B");
    await click("Estudio ficticio A");
    await wait(() => document.querySelector(".jobtitle")?.textContent.includes("Encargo ficticio 1"), "encargos del cliente A");
    await open();
    await click("Volver al espacio de trabajo");
    await wait(() => document.querySelector(".jobtitle")?.textContent.includes("Encargo ficticio 1"), "regreso a Encargos");
    if (window.settingsCalls.some(cmd => cmd.includes("updater"))) throw Error("La interfaz contactó al actualizador");

    const panel = document.createElement("div");
    panel.className = "cw-ui";
    document.getElementById("root").hidden = true;
    document.body.append(panel);
    const render = window.mountUpdatePanel(panel);
    const release = { version: "0.1.1", notes: "Notas ficticias\nSegunda línea" };
    for (const [state, message] of [
      [{ stage: "unchecked" }, "Aún no se han buscado"],
      [{ stage: "checking" }, "Buscando actualizaciones"],
      [{ stage: "current" }, "está al día"],
      [{ stage: "available", release }, "Notas ficticias"],
      [{ stage: "downloading", release, received: 25, total: 100 }, "25 %"],
      [{ stage: "downloading", release, received: 50 }, "descargados"],
      [{ stage: "verifying", release }, "Verificando el paquete"],
      [{ stage: "ready", release }, "Preparado para instalar"],
      [{ stage: "installing", release }, "Instalación solicitada"],
      [{ stage: "error", detail: "Firma ficticia incorrecta" }, "Firma ficticia incorrecta"],
    ]) {
      render(state);
      await wait(() => panel.textContent.includes(message), message);
      fit(panel);
      if (state.stage === "downloading") {
        const progress = panel.querySelector("progress");
        if (state.total ? progress.value !== 25 || progress.max !== 100 : progress.hasAttribute("value"))
          throw Error("Progreso accesible incorrecto");
      }
    }
    if (!button("Reintentar", panel) || !panel.querySelector("[role=alert]")) throw Error("Error sin acción de recuperación");
    document.title = `PASS Configuración ${innerWidth}x${innerHeight} DPR ${devicePixelRatio}`;
  } catch (error) {
    document.title = `FAIL ${error.message}`;
  }
}

module.exports = { fixture, exercise, panelFixture };
