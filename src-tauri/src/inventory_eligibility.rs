use super::Row;

pub(super) fn evaluate(row: &Row, shared: bool) -> &'static str {
    if row.retired.is_some() {
        return "Retirada intencional registrada.";
    }
    if row.protected {
        return "Recurso permanente protegido.";
    }
    if row.kind == "Fecha" {
        return "Contenedor de fecha. Evalúa sus encargos por separado.";
    }
    if row.state == "Ruta no encontrada" {
        return "La ruta registrada no se encontró en el último análisis.";
    }
    if row.state == "Inaccesible" {
        return "No se pudo acceder a la carpeta en el último análisis.";
    }
    if row.state == "Parcial" {
        return "La medición quedó incompleta. Consulta los elementos omitidos y repite el análisis.";
    }
    if row.state != "Disponible" {
        return "Disponibilidad o medición sin confirmar.";
    }
    if !row.risk.is_empty() || row.skipped > 0 {
        return "Análisis incompleto o inestable.";
    }
    if row.claims.is_empty() {
        return "Carpeta sin encargo vinculado.";
    }
    if shared || row.claims.iter().any(|c| c.job != row.claims[0].job) {
        return "Ruta compartida, solapada o con recursos protegidos.";
    }
    let Some(c) = row.claims.iter().find(|c| c.revision == c.current) else {
        return "La carpeta corresponde a un ciclo anterior.";
    };
    if c.production != "finished" {
        return "Producción o revisión vigente pendiente.";
    }
    if c.lifecycle == "removed" {
        return "Registro en papelera. Requiere revisión.";
    }
    if c.retention != "review" {
        return "La política de conservación bloquea la candidatura.";
    }
    if c.delivery == "none" {
        return "Falta una entrega del ciclo vigente.";
    }
    if c.rule == "verified" && (c.delivery != "verified" || c.unverified) {
        return "Falta la verificación manual requerida.";
    }
    if row.claims.len() > 1 {
        return "La misma ruta está vinculada al original o a varias revisiones históricas. Revisar los materiales de cada ciclo.";
    }
    let Some(verified) = c.verified else {
        return "Sin fecha de verificación para comparar los archivos.";
    };
    if verified > chrono::Utc::now().timestamp_millis() {
        return "Fecha de verificación futura. Requiere revisión.";
    }
    if chrono::DateTime::parse_from_rfc3339(&row.checked)
        .map_or(true, |t| t.timestamp_millis() < verified)
    {
        return "Repetir el análisis después de verificar la entrega.";
    }
    if row.newest.is_none_or(|t| t >= verified) {
        return "Cambios locales posteriores o simultáneos a la verificación.";
    }
    ""
}
