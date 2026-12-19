/** +251911234567 the way people here read it: 0911 23 45 67. */
export function readablePhone(phone: string): string {
  const m = /^\+251(\d{3})(\d{2})(\d{2})(\d{2})$/.exec(phone)
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone
}
