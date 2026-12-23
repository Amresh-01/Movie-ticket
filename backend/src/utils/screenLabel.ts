export function screenLabel(screen: {name: string; theatre: {name: string; city: string} | null}) {
  const { theatre } = screen;
  return theatre ? [theatre.city, theatre.name, screen.name].join(' · ') : screen.name;
}
