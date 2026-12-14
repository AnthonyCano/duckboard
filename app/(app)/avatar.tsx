// Initials in a color derived from the email, so each person keeps the same color everywhere.
export function Avatar({ person, size = 28 }: { person: { name: string | null; email: string }; size?: number }) {
  let hue = 0;
  for (const c of person.email) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  const initials = (person.name ?? person.email.split("@")[0])
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span
      title={person.name ?? person.email}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: `hsl(${hue} 55% 42%)` }}
    >
      {initials}
    </span>
  );
}
