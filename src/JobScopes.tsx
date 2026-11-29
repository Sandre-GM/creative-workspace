import { useRef, useState } from "react";
import type { Job } from "./JobState";
import type { Scope } from "./Scopes";
import { editScopeMembership, membershipDates, scopeLabel, type MembershipEdit, type ScopeMembership } from "./scopeMemberships";

type Selection = { operation: "associate" } | { operation: "change" | "unlink"; period: ScopeMembership };
type Request = { edit: MembershipEdit; token: string };

export function JobScopes({ client, job, scopes, periods, refresh, onBusy }: {
  client: number;
  job: Job;
  scopes: Scope[];
  periods: ScopeMembership[];
  refresh: () => Promise<void>;
  onBusy: (busy: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [showPrevious, setShowPrevious] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [destination, setDestination] = useState<number | null>(null);
  const [failed, setFailed] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const sending = useRef(false);
  const activeIds = job.scopes ? job.scopes.split(",").map(Number) : [];
  const activePeriods = periods.filter((period) => period.ended_at === null);
  const previous = periods.filter((period) => period.ended_at !== null);
  const destinations = scopes.filter((scope) => !activeIds.includes(scope.id));
  const label = (id: number) => scopeLabel(id, scopes.find((scope) => scope.id === id));
  const editable = job.lifecycle === "current";
  const canEdit = editable && !busy && !needsRefresh && !failed;
  const source = selection && "period" in selection ? selection.period : null;
  const obsolete = (source && !activePeriods.some(({ id }) => id === source.id)) ||
    (destination !== null && !destinations.some(({ id }) => id === destination));

  function select(next: Selection | null) {
    setSelection(next);
    setDestination(null);
    setFailed(null);
    setError("");
  }

  async function run(request?: Request) {
    if (sending.current || (request && !editable)) return;
    sending.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      if (request) {
        try {
          await editScopeMembership(client, job.id, request.token, request.edit);
        } catch (reason) {
          setFailed(request);
          setError(String(reason));
          try {
            await refresh();
          } catch (refreshError) {
            setError(`${String(reason)} · No se pudieron actualizar las asociaciones. ${String(refreshError)}`);
          }
          return;
        }
        select(null);
        setNotice("Cambio de scopes confirmado.");
      }
      await refresh();
      setNeedsRefresh(false);
    } catch (reason) {
      setNeedsRefresh(true);
      setError(`No se pudieron actualizar las asociaciones. ${String(reason)}`);
    } finally {
      sending.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  function confirm() {
    if (!canEdit || obsolete || !selection) return;
    let edit: MembershipEdit;
    if (selection.operation === "unlink") {
      edit = { operation: "unlink", expected: selection.period.id };
    } else {
      if (destination === null) return;
      edit = selection.operation === "associate"
        ? { operation: "associate", destination }
        : { operation: "change", expected: selection.period.id, destination };
    }
    setNotice("");
    void run({ token: crypto.randomUUID(), edit });
  }

  return (
    <section className="scopePanel jobScopes" aria-labelledby="job-scopes-heading" id="job-scopes">
      <h2 id="job-scopes-heading">Scopes asociados</h2>
      {activeIds.length > 0
        ? <ul>{activeIds.map((id) => {
          const period = activePeriods.find((entry) => entry.scope === id);
          return <li key={id}>
            {label(id)}
            {expanded && period && <>
              <p className="path">{membershipDates(period)}</p>
              {editable && <div className="actions">
                <button type="button" className="secondary" aria-label={`Cambiar scope #${id}`} disabled={!canEdit || !destinations.length} onClick={() => select({ operation: "change", period })}>Cambiar</button>
                <button type="button" className="secondary" aria-label={`Desvincular scope #${id}`} disabled={!canEdit} onClick={() => select({ operation: "unlink", period })}>Desvincular</button>
              </div>}
            </>}
          </li>;
        })}</ul>
        : <p className="path">Sin scopes vigentes</p>}
      <button type="button" className="secondary" aria-expanded={expanded} aria-controls="job-scopes-manager" disabled={busy} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Ocultar gestión de scopes" : editable ? "Gestionar scopes" : "Consultar scopes"}
      </button>
      <div id="job-scopes-manager" hidden={!expanded}>
        {!editable && <p>Restaura el encargo para editar sus asociaciones.</p>}
        <div className="actions">
          {editable && <button type="button" className="secondary" disabled={!canEdit || !destinations.length} onClick={() => select({ operation: "associate" })}>Asociar scope</button>}
          <button type="button" className="secondary" aria-expanded={showPrevious} aria-controls="job-scopes-previous" onClick={() => setShowPrevious(!showPrevious)}>
            {showPrevious ? "Ocultar periodos anteriores" : "Ver periodos anteriores"}
          </button>
        </div>
        <div id="job-scopes-previous" hidden={!showPrevious}>
          {showPrevious && (previous.length ? <ul>{previous.map((period) => <li key={period.id}>
            {label(period.scope)} <p className="path">{membershipDates(period)}</p>
          </li>)}</ul> : <p>Sin periodos anteriores.</p>)}
        </div>
        {selection && editable && <form onSubmit={(event) => { event.preventDefault(); confirm(); }}>
          <fieldset disabled={busy}>
            {source && <p>{selection.operation === "unlink" ? "Desvincular" : "Cambiar"} {label(source.scope)}</p>}
            {selection.operation !== "unlink" && <label>
              Scope de destino
              <select required value={destination ?? ""} disabled={!!failed} onChange={(event) => setDestination(Number(event.target.value) || null)}>
                <option value="">Seleccionar scope…</option>
                {destination !== null && !destinations.some(({ id }) => id === destination) &&
                  <option value={destination} disabled>{label(destination)} · Selección obsoleta</option>}
                {destinations.map(({ id }) => <option key={id} value={id}>{label(id)}{previous.some((period) => period.scope === id) ? " · Reincorporación" : ""}</option>)}
              </select>
            </label>}
            {source && <p>El encargo, sus archivos y sus entregas se conservarán intactos.</p>}
            {obsolete && <p role="status">La selección cambió. {failed ? "Puedes reintentar la solicitud para recuperar su respuesta o volver a elegir." : "Elige otra operación para continuar."}</p>}
            <div className="actions">
              {failed
                ? <button type="button" onClick={() => void run(failed)}>Reintentar solicitud</button>
                : <button type="submit" disabled={!canEdit || !!obsolete || (selection.operation !== "unlink" && destination === null)}>
                  {selection.operation === "associate" ? "Confirmar asociación" : selection.operation === "change" ? "Confirmar cambio" : "Confirmar desvinculación"}
                </button>}
              <button type="button" className="secondary" onClick={() => select(null)}>{failed ? "Volver a elegir" : "Cancelar"}</button>
            </div>
          </fieldset>
        </form>}
        {busy && <p role="status">Actualizando asociaciones…</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {needsRefresh && <button type="button" className="secondary" disabled={busy} onClick={() => void run()}>Actualizar asociaciones</button>}
      </div>
    </section>
  );
}
