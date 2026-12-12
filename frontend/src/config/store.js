// Public contact details of the shop, shown on the landing page. These are public
// facts, not secrets, so they live here instead of in .env.

// International format without "+" or spaces, for wa.me links.
export const WHATSAPP_NUMBER = "6281220743339";
export const WHATSAPP_DISPLAY = "0812-2074-3339";

export const INSTAGRAM_HANDLE = "asisamalmuliafamily";
export const INSTAGRAM_URL = `https://www.instagram.com/${INSTAGRAM_HANDLE}/`;

// The shop has no Shopee store.

export const STORE = {
  city: "Bandung",
  address: "ITC Kebon Kelapa, Blok A-8 No. 13–13A, Bandung",
  hours: "Senin–Sabtu, 08.00–17.00",
  hoursNote: "Minggu tutup",
};

// Google Maps pin shared by the owner; used for the directions button.
export const MAPS_URL = "https://maps.app.goo.gl/pigsihYknVwBpGZu8";
// Short links cannot be embedded, so the map preview searches the address instead.
export const MAPS_EMBED = `https://www.google.com/maps?q=${encodeURIComponent("ITC Kebon Kelapa Blok A-8, Bandung")}&output=embed`;

// wa.me link with a prefilled message.
export function waLink(message) {
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${WHATSAPP_NUMBER}${text}`;
}
