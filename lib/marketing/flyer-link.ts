/** Where a flyer's QR code goes. PURE. */
export const WEBSITE = 'https://misaletutors.netlify.app'

/** The Amharic request page, carrying which school and campaign the flyer was from. */
export function flyerLink(schoolId: number, campaignId: number): string {
  return `${WEBSITE}/am?school=${schoolId}&campaign=${campaignId}`
}
