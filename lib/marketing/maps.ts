/** A link that opens the school in a maps app. PURE. */
export function mapUrl(s: {
  name: string
  area: string | null
  sub_city: string | null
  lat: number | null
  lng: number | null
}): string {
  const query =
    s.lat !== null && s.lng !== null
      ? `${s.lat},${s.lng}`
      : [s.name, s.area, s.sub_city, 'Addis Ababa'].filter(Boolean).join(', ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
