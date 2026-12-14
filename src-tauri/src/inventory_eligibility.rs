use super::Row;

pub(super) const LOCAL_CHANGES: &str = "Cambios locales posteriores o simultáneos a la verificación.";

pub(super) fn structural_block(row: &Row, shared: bool) -> &'static str {
    if row.retired.is_some() {
        return "Retirada intencional registrada.";
    }
    if row.protected {
        return "Recurso permanente protegido.";
    }
    if row.kind == "Fecha" {
        return "Contenedor de fecha. Evalúa sus encargos por separado.";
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
    ""
}

pub(super) fn evaluate(row: &Row, structural: &'static str) -> &'static str {
    match row.state.as_str() {
        "Ruta no encontrada" => return "La ruta registrada no se encontró en el último análisis.",
        "Inaccesible" => return "No se pudo acceder a la carpeta en el último análisis.",
        "Parcial" => return "La medición quedó incompleta. Consulta los elementos omitidos y repite el análisis.",
        "Disponible" => (),
        _ => return "Disponibilidad o medición sin confirmar.",
    }
    if !row.risk.is_empty() || row.skipped > 0 {
        return "Análisis incompleto o inestable.";
    }
    if !structural.is_empty() {
        return structural;
    }
    let c = row.claims.iter().find(|c| c.revision == c.current).unwrap();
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
    match row.newest {
        None => "Evidencia insuficiente sobre la fecha de modificación. Repite el análisis.",
        Some(t) if t >= verified => LOCAL_CHANGES,
        _ => "",
    }
}

pub(super) fn can_confirm_removal(row: &Row, structural: &str) -> bool {
    if row.state != "Ruta no encontrada" || !structural.is_empty() || row.cleaned_at.is_some() || row.claims.len() != 1 {
        return false;
    }
    let c = &row.claims[0];
    matches!(c.retention.as_str(), "review" | "unspecified")
        && match c.rule.as_str() {
            "verified" => c.delivery == "verified" && !c.unverified
                && c.verified.is_some_and(|t| t <= chrono::Utc::now().timestamp_millis()),
            "delivered" => c.delivery != "none",
            "production" => true,
            _ => false,
        }
}
