import { useRef, useState } from "react";
import { Layers } from "lucide-react";
import type { Job } from "./JobState";
import type { Scope } from "./Scopes";
import { editScopeMembership, membershipDates, scopeLabel, type MembershipEdit, type ScopeMembership } from "./scopeMemberships";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { Select } from "./ui/FormField";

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

  if (!scopes.length && !activeIds.length && !previous.length) return null;

  return (
    <section className="jobScopes jobDetailPanel grid min-w-0 gap-2" aria-labelledby="job-scopes-heading" id="job-scopes">
      <h2 id="job-scopes-heading" className="flex items-center gap-2 text-cw-subheading">
        <Icon icon={Layers} size={16} /> Scopes asociados
      </h2>
      {activeIds.length > 0
        ? <ul>{activeIds.map((id) => {
          const period = activePeriods.find((entry) => entry.scope === id);
          const scope = scopes.find(item => item.id === id);
          return <li key={id} className="text-cw-caption text-cw-text-secondary">
            {expanded ? label(id) : `Scope #${id}${scope ? ` · ${new Date(scope.created).toLocaleDateString("es-MX")}` : ""}`}
            {expanded && period && <>
              <p className="text-cw-caption text-cw-text-secondary">{membershipDates(period)}</p>
              {editable && <div className="flex flex-wrap gap-2 py-1">
                <Button size="compact" type="button" variant="outline" aria-label={`Cambiar scope #${id}`} disabled={!canEdit || !destinations.length} onClick={() => select({ operation: "change", period })}>Cambiar</Button>
                <Button size="compact" type="button" variant="outline" aria-label={`Desvincular scope #${id}`} disabled={!canEdit} onClick={() => select({ operation: "unlink", period })}>Desvincular</Button>
              </div>}
            </>}
          </li>;
        })}</ul>
        : <p className="text-cw-caption text-cw-text-secondary">Sin scopes vigentes</p>}
      <Button size="compact" variant="ghost" className="-ms-3 justify-self-start text-cw-brand-text!"
        aria-expanded={expanded} aria-controls="job-scopes-manager" disabled={busy} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Ocultar gestión de scopes" : editable ? "Gestionar scopes" : "Consultar scopes"}
      </Button>
      <div id="job-scopes-manager" hidden={!expanded}>
        {!editable && <p>Restaura el encargo para editar sus asociaciones.</p>}
        <div className="flex flex-wrap gap-2 py-1">
          {editable && <Button size="compact" type="button" variant="outline" disabled={!canEdit || !destinations.length} onClick={() => select({ operation: "associate" })}>Asociar scope</Button>}
          <Button size="compact" type="button" variant="outline" aria-expanded={showPrevious} aria-controls="job-scopes-previous" onClick={() => setShowPrevious(!showPrevious)}>
            {showPrevious ? "Ocultar periodos anteriores" : "Ver periodos anteriores"}
          </Button>
        </div>
        <div id="job-scopes-previous" hidden={!showPrevious}>
          {showPrevious && (previous.length ? <ul>{previous.map((period) => <li key={period.id}>
            {label(period.scope)} <p className="text-cw-caption text-cw-text-secondary">{membershipDates(period)}</p>
          </li>)}</ul> : <p>Sin periodos anteriores.</p>)}
        </div>
        {selection && editable && <form onSubmit={(event) => { event.preventDefault(); confirm(); }}>
          <fieldset disabled={busy}>
            {source && <p>{selection.operation === "unlink" ? "Desvincular" : "Cambiar"} {label(source.scope)}</p>}
            {selection.operation !== "unlink" && <label>
              Scope de destino
              <Select required value={destination ?? ""} disabled={!!failed} onChange={(event) => setDestination(Number(event.target.value) || null)}>
                <option value="">Seleccionar scope…</option>
                {destination !== null && !destinations.some(({ id }) => id === destination) &&
                  <option value={destination} disabled>{label(destination)} · Selección obsoleta</option>}
                {destinations.map(({ id }) => <option key={id} value={id}>{label(id)}{previous.some((period) => period.scope === id) ? " · Reincorporación" : ""}</option>)}
              </Select>
            </label>}
            {source && <p>El encargo, sus archivos y sus entregas se conservarán intactos.</p>}
            {obsolete && <p role="status">La selección cambió. {failed ? "Puedes reintentar la solicitud para recuperar su respuesta o volver a elegir." : "Elige otra operación para continuar."}</p>}
            <div className="flex flex-wrap gap-2 py-1">
              {failed
                ? <Button size="compact" type="button" onClick={() => void run(failed)}>Reintentar solicitud</Button>
                : <Button size="compact" type="submit" disabled={!canEdit || !!obsolete || (selection.operation !== "unlink" && destination === null)}>
                  {selection.operation === "associate" ? "Confirmar asociación" : selection.operation === "change" ? "Confirmar cambio" : "Confirmar desvinculación"}
                </Button>}
              <Button size="compact" type="button" variant="outline" onClick={() => select(null)}>{failed ? "Volver a elegir" : "Cancelar"}</Button>
            </div>
          </fieldset>
        </form>}
        {busy && <p role="status">Actualizando asociaciones…</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p className="text-cw-status-danger" role="alert">{error}</p>}
        {needsRefresh && <Button size="compact" type="button" variant="outline" disabled={busy} onClick={() => void run()}>Actualizar asociaciones</Button>}
      </div>
    </section>
  );
}
