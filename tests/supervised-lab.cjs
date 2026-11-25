// Compiled React view with an explicitly fictitious IPC adapter.
function fixture() {
  window.labCalls = [];
  const row = { id: 9, absolute: "Laboratorio / Muestra", path: "Muestra", bytes: 32,
    eligible: true, reason: "Verificada", risk: "", checked: "2026-11-25T12:00:00Z",
    state: "Disponible", claims: [{ name: "Encargo terminado", link: 1 }] };
  const view = { rows: [], total: null, history: [], available: null, warning: "",
    sent: 0, message: "", delivery: "Entrega ficticia verificada" };
  window.__TAURI_INTERNALS__ = { metadata: { currentWindow: { label: "laboratorio" } },
    invoke: async (cmd,args) => {
      window.labCalls.push([cmd,args]);
      if(cmd === "previous_attempts") return ["Intento anterior pendiente de confirmar"];
      if(cmd !== "supervised_lab") throw Error("Comando fuera del laboratorio: "+cmd);
      if(args.action === "scan") Object.assign(view,{rows:[row],available:row.id,total:32});
      if(args.action === "send") {
        if(args.id !== row.id || args.checked !== row.checked) throw Error("Selección incorrecta");
        Object.assign(view,{available:null,message:"Resultado ambiguo",history:["Intento pendiente"]});
      }
      return structuredClone(view);
    }
  };
}
async function exercise() {
  async function wait(fn) {
    for(let i=0;i<120;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,20));}
    throw Error("Tiempo agotado: "+String(fn));
  }
  const button = text => [...document.querySelectorAll("button")].find(el=>el.textContent.includes(text));
  try {
    (await wait(()=>button("Preparar laboratorio"))).click();
    (await wait(()=>button("Analizar muestras") && !button("Analizar muestras").disabled && button("Analizar muestras"))).click();
    const choice=await wait(()=>document.querySelector("input[type=radio]"));
    const send=button("Comprobar y confirmar");
    if(!send.disabled) throw Error("Envío disponible sin selección");
    choice.click();
    (await wait(()=>!send.disabled && send)).click();
    await wait(()=>document.querySelector("main").textContent.includes("Resultado ambiguo"));
    if(!button("Comprobar y confirmar").disabled || document.querySelector("input[type=radio]")) throw Error("Selección ambigua reutilizable");
    if(!document.querySelector("main").textContent.includes("Intento anterior pendiente") || window.labCalls.filter(([cmd,a])=>cmd==="supervised_lab" && a.action==="send").length!==1) throw Error("Historial o repetición de llamada");
    document.title="PASS laboratorio supervisado";
  }catch(e){document.title="FAIL "+e.message;}
}
module.exports={fixture,exercise};
