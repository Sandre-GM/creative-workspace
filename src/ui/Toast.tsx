import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { IconButton } from "./Button";
import { Icon } from "./Icon";

const kinds = {
  success: { ms: 3000, icon: CircleCheck, color: "text-cw-status-success" },
  info: { ms: 4000, icon: Info, color: "text-cw-status-progress" },
  warning: { ms: 6000, icon: TriangleAlert, color: "text-cw-status-warning" },
  error: { ms: 8000, icon: CircleAlert, color: "text-cw-status-danger" },
};
const limit = 4;
type Kind = keyof typeof kinds;
type Notice = { id: number; kind: Kind; message: string };
const ToastContext = createContext<((kind: Kind, message: string) => void) | null>(null);

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("Falta ToastProvider.");
  return notify;
}

function Toast({ notice, dismiss }: { notice: Notice; dismiss: (id: number) => void }) {
  const { id, kind, message } = notice;
  const { ms, icon, color } = kinds[kind];
  const duration = ms + Math.min(6000, Math.max(0, message.length - 80) * 30);
  const remaining = useRef(duration);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (hovered || focused) return;
    const started = performance.now();
    const timer = window.setTimeout(() => dismiss(id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - started));
    };
  }, [dismiss, focused, hovered, id]);

  return <li className="cw-toast pointer-events-auto flex items-start gap-2 rounded-cw-md border border-cw-border-subtle bg-cw-surface-primary p-2 text-cw-text-primary shadow-cw-floating"
    data-toast-kind={kind} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
    <span className={`mt-2 shrink-0 ${color}`}><Icon icon={icon} size={16} /></span>
    <p className="min-w-0 flex-1 py-2 text-cw-body [overflow-wrap:anywhere]">{message}</p>
    <IconButton icon={X} label="Cerrar notificación" tooltipAlign="end" onClick={() => dismiss(id)} />
  </li>;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const serial = useRef(0);
  const notify = useCallback((kind: Kind, message: string) => {
    const id = ++serial.current;
    setNotices(current => {
      const last = current.at(-1);
      if (last?.kind === kind && last.message === message) return current;
      return [...current.slice(1 - limit), { id, kind, message }];
    });
  }, []);
  const dismiss = useCallback((id: number) => setNotices(current => current.filter(item => item.id !== id)), []);

  return <ToastContext.Provider value={notify}>
    {children}
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions">
      {notices.filter(notice => notice.kind !== "error").map(notice => <p key={notice.id}>{notice.message}</p>)}
    </div>
    <div className="sr-only" role="log" aria-live="assertive" aria-atomic="false" aria-relevant="additions">
      {notices.filter(notice => notice.kind === "error").map(notice => <p key={notice.id}>{notice.message}</p>)}
    </div>
    {notices.length > 0 && <ol aria-label="Notificaciones recientes"
      className="cw-ui pointer-events-none fixed right-3 bottom-3 z-50 m-0 grid max-h-[calc(100dvh-24px)] w-[min(24rem,calc(100vw-24px))] list-none gap-2 overflow-y-auto bg-transparent p-1">
      {notices.map(notice => <Toast key={notice.id} notice={notice} dismiss={dismiss} />)}
    </ol>}
  </ToastContext.Provider>;
}
