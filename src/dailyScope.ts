export function dailyScope(
  scopes: { id: number; created: string }[],
  now: Date,
) {
  const day = now.toDateString();
  const today = scopes.filter(
    (s) => new Date(s.created).toDateString() === day,
  );
  return {
    today,
    suggested:
      today.length === 1
        ? String(today[0].id)
        : today.length === 0
          ? "independent"
          : "",
  };
}
