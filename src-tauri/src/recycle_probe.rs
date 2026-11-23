//! Operator acceptance uses the identical fixture, confirmation, Shell adapter and restore checks as the application.
#[test]
#[ignore = "Validación interactiva en Windows; requiere confirmar y restaurar la muestra ficticia."]
fn recycle_generated_fixture_only() {
    crate::inventory::recycle_lab::acceptance().unwrap();
}
