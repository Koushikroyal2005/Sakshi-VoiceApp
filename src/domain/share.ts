/** Construct a share link only. Opening the URL never claims message delivery. */
export const whatsappUrl = (text: string) => 'https://wa.me/?text=' + encodeURIComponent(text)
export interface ShareAdapter {
  open(text: string): void
}
export class WhatsAppShareAdapter implements ShareAdapter {
  open(text: string) {
    window.open(whatsappUrl(text), '_blank', 'noopener,noreferrer')
  }
}
