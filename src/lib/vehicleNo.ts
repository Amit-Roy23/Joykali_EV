/**
 * Chassis, motor and battery numbers are optional when a vehicle comes in (purchase or opening
 * stock): a vehicle entered without a chassis number gets a temporary stock tag "TBA-000123"
 * (to be advised) so it can be counted, moved between warehouses and showrooms.
 * The chassis number IS required to sell it: a retail invoice (it can be typed on the sale form),
 * a delivery order to a dealer / distributor, or a partner's sale. The real number replaces the tag.
 */
export const TEMP_CHASSIS_RE = /^TBA-\d{6}$/;
export const isTempChassis = (c?: string | null) => !!c && TEMP_CHASSIS_RE.test(String(c));
/** For invoices / printed papers. */
export const chassisText = (c?: string | null) => (!c || isTempChassis(c) ? "Not recorded" : String(c));
/** Motor / battery number for printed papers. */
export const numberText = (c?: string | null) => (c && String(c).trim() ? String(c) : "Not recorded");

/** Check a typed chassis number; returns the cleaned number or an error message. */
export function checkChassis(raw?: string | null): { chassis: string; error?: string } {
  const chassis = String(raw || "").trim().toUpperCase();
  if (!chassis) return { chassis, error: "Enter the chassis number" };
  if (/^TBA-/.test(chassis)) return { chassis, error: "Type the real chassis number (TBA tags are given by the system)" };
  if (!/^[A-Z0-9-]{5,25}$/.test(chassis)) return { chassis, error: `Chassis number ${chassis}: 5–25 letters / numbers` };
  return { chassis };
}
/** Message when a vehicle without its chassis number is about to be sold / dispatched. */
export const needChassisText = (tag: string, where = "Inventory → vehicle → Correct details") =>
  `${tag} has no chassis number yet — it is needed to sell the vehicle. Enter it (${where}) first.`;

/**
 * Serial-tracked items (batteries, chargers) may come in on a purchase / opening stock without
 * their serial numbers: each unit gets a temporary tag "TBA-S000123". To sell one, the real serial
 * is typed on the invoice and replaces a tag.
 */
export const TEMP_SERIAL_RE = /^TBA-S\d{6}$/;
export const isTempSerial = (s?: string | null) => !!s && TEMP_SERIAL_RE.test(String(s));
