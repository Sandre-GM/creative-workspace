// Compiled React view with an explicitly fictitious IPC adapter.
function fixture() {
  window.labCalls = [];
  const row = { id: 9, absolute: "Laboratorio / Muestra", path: "Muestra", bytes: 32,
    eligible: true, reason: "Verificada", risk: "", checked: "2026-11-25T12:00:00Z",
    state: "Disponible", claims: [{ name: "Encargo terminado", link: 1 }] };
  const view = { rows: [], total: null, history: [], available: null, warning: "",
    assistance: null, message: "", delivery: "Entrega ficticia verificada" };
  window.__TAURI_INTERNALS__ = { metadata: { currentWindow: { label: "laboratorio" } },
    invoke: async (cmd,args) => {
      window.labCalls.push([cmd,args]);
      if(cmd === "previous_attempts") return ["Intento anterior pendiente de confirmar"];
      if(cmd !== "supervised_lab") throw Error("Comando fuera del laboratorio: "+cmd);
      if(args.action === "scan") Object.assign(view,{rows:[row, {...row, id:10, path:"Muestra protegida", eligible:false}],available:row.id,total:32});
      if(args.action === "assist") {
        if(args.id !== row.id || args.checked !== row.checked) throw Error("Selección incorrecta");
        Object.assign(view,{available:null,message:"Asistencia iniciada",assistance:"Asistencia iniciada",history:["Asistencia iniciada"]});
      }
      if(args.action === "verify") {
        const status = view.assistance === "Asistencia iniciada"
          ? "Carpeta ausente tras la asistencia. Destino sin confirmar."
          : "Carpeta restaurada y verificada";
        Object.assign(view,{message:status,assistance:status,history:[status,...view.history]});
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
    const open=button("Mostrar selección en el Explorador");
    const verify=button("Comprobar estado de la carpeta");
    if(!open.disabled || !verify.disabled || document.querySelectorAll("input[type=radio]").length !== 1) throw Error("Selección o comprobación prematura");
    choice.click();
    await wait(()=>document.querySelector("main").textContent.includes("Laboratorio / Muestra"));
    if (!document.querySelector("main").textContent.includes("eliminar permanentemente")) throw Error("Falta la advertencia");
    (await wait(()=>!open.disabled && open)).click();
    (await wait(()=>!verify.disabled && verify)).click();
    await wait(()=>document.querySelector("main").textContent.includes("Destino sin confirmar"));
    (await wait(()=>!verify.disabled && verify)).click();
    const main = document.querySelector("main");
    await wait(()=>main.textContent.includes("Carpeta restaurada y verificada"));
    if(!open.disabled || document.querySelector("input[type=radio]")) throw Error("Selección reutilizada");
    if(!main.textContent.includes("Intento anterior pendiente") || !main.textContent.includes("Liberado físicamente · Sin medición")) throw Error("Falta historial o estado de medición");
    const actions = window.labCalls.filter(([cmd])=>cmd==="supervised_lab").map(([,a])=>a.action);
    if(actions.join() !== "start,scan,assist,verify,verify") throw Error("Secuencia de IPC incorrecta");
    document.title="PASS laboratorio supervisado";
  }catch(e){document.title="FAIL "+e.message;}
}
module.exports={fixture,exercise};
