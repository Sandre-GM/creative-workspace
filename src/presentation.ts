export function statusLabel(status: string) {
  if (status === "none") return "Sin carpeta";
  if (status === "ready") return "Carpeta preparada";
  if (status === "error") return "Requiere atención";
  return "Pendiente";
}
export function formatSize(bytes: number) {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let value = bytes, i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
  return new Intl.NumberFormat("es-MX", {maximumFractionDigits: 1}).format(value) + " " + units[i];
}
