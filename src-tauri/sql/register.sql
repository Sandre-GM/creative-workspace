INSERT INTO jobs(client_id, day, name, status) VALUES (?1, ?2, ?3, 'pending')
ON CONFLICT(client_id, day, name) DO NOTHING;
