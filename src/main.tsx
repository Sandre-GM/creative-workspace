import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { formatSize, statusLabel } from "./presentation";
import "./style.css";
import { JobDetail } from "./JobDetail";
import { Scopes } from "./Scopes";

type Client = { id:number; name:string; root:string };
type Job = { id:number; day:string; name:string; status:string; detail:string; folder:string|null };
type Scan = { bytes:number; files:number; skipped:number };

function ClientView({client}:{client:Client}) {
  const [detail,setDetail]=useState<number|null>(null);
  const [query,setQuery]=useState("");
  const [tab,setTab] = useState<"jobs"|"scopes">("jobs");
  const [jobs,setJobs] = useState<Job[]>([]);
  const [name,setName] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [scan,setScan] = useState<number|null>(null);
  const [sizes,setSizes] = useState<Record<number,Scan>>({});
  const refresh = async () => setJobs(await invoke<Job[]>("jobs",{client:client.id}));
  useEffect(() => { refresh().catch(e=>setError(String(e))).finally(()=>setLoading(false)); },[client.id]);
  async function change(command:string, args:Record<string,unknown>) {
    setBusy(true); setError("");
    try { await invoke(command,args); if(command==="register_job") setName(""); }
    catch(e) { setError(String(e)); }
    finally { try { await refresh(); } catch(e) {setError(String(e));} setBusy(false); }
  }
  async function measure(job:number) {
    setScan(job); setError("");
    try { const s = await invoke<Scan>("scan_job",{client:client.id,job}); setSizes(old=>({...old,[job]:s})); }
    catch(e) {setError(String(e));} finally {setScan(null);}
  }
  const fold=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  const visibleJobs=jobs.filter(j=>fold(j.name+" "+j.day+" #"+j.id).includes(fold(query.trim())));
  return <main><div className="context">Espacio de cliente</div><h1>{client.name}</h1>
    <p className="path">Laboratorio / {client.root}</p>
    <div className="actions"><button className={tab==="jobs"?"":"secondary"} onClick={()=>setTab("jobs")}>Encargos</button><button className={tab==="scopes"?"":"secondary"} onClick={()=>setTab("scopes")}>Scopes</button></div>
    <div hidden={tab!=="jobs"}><form onSubmit={e=>{e.preventDefault(); void change("register_job",{client:client.id,name});}}>
      <label htmlFor="job">Nombre del encargo</label>
      <div className="flex flex-wrap gap-2"><input id="job" required maxLength={72} value={name} placeholder="Cartel de temporada" onChange={e=>setName(e.target.value)}/>
      <button disabled={busy || loading}>Registrar encargo</button></div>
      <small>Admite acentos y caracteres Unicode. Cada alta crea un encargo independiente.</small>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    <h2>Encargos <span>{jobs.length}</span></h2>
    {loading ? <p>Cargando…</p> : !jobs.length && <p>Aún no hay encargos en este espacio.</p>}
    <label>Buscar encargos por nombre, fecha o ID<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {query&&!visibleJobs.length&&<p>Sin coincidencias en este cliente.</p>}
    {visibleJobs.map(j=><article key={j.id}><div className="flex justify-between gap-3"><strong>{j.name}</strong><small>{statusLabel(j.status)}</small></div>
      <p className="path">#{j.id} · {j.day}{j.folder?" / "+j.folder:""}</p>{j.detail && <p className="error">{j.detail}</p>}
      <div className="flex flex-wrap gap-2">{j.status==="ready" ? <>
        <button className="secondary" onClick={()=>{setError(""); invoke("open_job",{client:client.id,job:j.id}).catch(e=>setError(String(e)));}}>Abrir carpeta</button>
        <button className="secondary" disabled={scan!==null} onClick={()=>void measure(j.id)}>{scan===j.id?"Midiendo…":"Medir tamaño"}</button></>
        : j.status!=="none" && <button disabled={busy} onClick={()=>void change("retry_job",{client:client.id,job:j.id})}>Reintentar carpeta</button>}</div>
      {sizes[j.id] && <p aria-live="polite">{formatSize(sizes[j.id].bytes)} · {sizes[j.id].files} archivos · {sizes[j.id].skipped} omitidos</p>}
      <button className="secondary" aria-expanded={detail===j.id} onClick={()=>setDetail(detail===j.id?null:j.id)}>{detail===j.id?"Cerrar ficha":"Entregas y conservación"}</button>
      {detail===j.id&&tab==="jobs"&&<JobDetail key={j.id} client={client.id} job={j.id}/>}
    </article>)}</div><div hidden={tab!=="scopes"}><Scopes client={client.id} jobs={jobs} refreshJobs={refresh}/></div></main>;
}

function App() {
  const [clients,setClients] = useState<Client[]>([]);
  const [active,setActive] = useState<number|null>(null);
  const [creating,setCreating] = useState(false);
  const [name,setName] = useState("");
  const [root,setRoot] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [loaded,setLoaded] = useState(false);
  useEffect(()=>{invoke<Client[]>("clients").then(all=>{setClients(all);setActive(all[0]?.id??null);setCreating(!all.length);}).catch(e=>setError(String(e))).finally(()=>setLoaded(true));},[]);
  const current = clients.find(c=>c.id===active);
  async function pick() {
    setBusy(true);setError("");
    try { const path=await invoke<string|null>("pick_root"); if(path)setRoot(path); }
    catch(e){setError(String(e));} finally{setBusy(false);}
  }
  async function save() {
    setBusy(true);setError("");
    try {const id=await invoke<number>("create_client",{name,root});
      setClients(await invoke<Client[]>("clients"));setActive(id);setCreating(false);setRoot("");setName("");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  return <div className="shell"><aside><header>Creative<br/>Workspace<span className="dot">.</span></header>
    <div className="context">Clientes</div><nav>{clients.map(c=><button key={c.id} disabled={busy} aria-current={!creating && c.id===active?"page":undefined} onClick={()=>{setCreating(false);setActive(c.id);setError("");}}>{c.name}</button>)}</nav>
    <button className="add" disabled={busy||!loaded} onClick={()=>{setCreating(true);setError("");}}>+ Nuevo espacio</button>
    <footer>Laboratorio local · PoC 0.3</footer></aside>
    <section>{error && <p role="alert" className="error">{error}</p>}
    {creating ? <main><div className="context">Clientes</div><h1>Nuevo espacio</h1>
    <form onSubmit={e=>{e.preventDefault();void save();}}>
    <label htmlFor="client">Nombre del cliente ficticio</label><input id="client" required maxLength={90} value={name} placeholder="Estudio Bruma" onChange={e=>setName(e.target.value)}/>
    <label>Carpeta raíz de prueba</label><p>Elige una carpeta vacía dentro de Laboratorio. Para tu primer espacio puedes usar Estudio Demo.</p>
    <button type="button" className="secondary" disabled={busy} onClick={()=>void pick()}>Seleccionar carpeta…</button>
    {root && <p className="path">Laboratorio / {root}</p>}
    <div className="mt-6"><button disabled={busy||!root||!name.trim()}>Crear espacio</button></div></form></main> :
    current ? <ClientView key={current.id} client={current}/> : !loaded && <p>Cargando espacios…</p>}</section></div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
