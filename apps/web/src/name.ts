/** Only the first name, for tight spots on game screens ("Naim Islam" -> "Naim"). */
export const firstName = (name: string) => (name.trim().split(/\s+/)[0] || name).slice(0, 12);
