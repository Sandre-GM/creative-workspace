ALTER TABLE cleanup_history ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX cleanup_request ON cleanup_history(client_id,folder_id,request_id);
UPDATE cleanup_history SET result=CASE
 WHEN detail LIKE 'Contenido comprobado. Envío bloqueado%' THEN 'Comprobación correcta'
 ELSE 'Comprobación bloqueada' END WHERE result='Bloqueada';
PRAGMA user_version=9;
