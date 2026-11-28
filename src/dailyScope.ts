export function dailyScope<T extends { id: number; created: string }>(
  scopes: T[],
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
