/**
 * Chassis, motor and battery numbers are optional when a vehicle is entered (purchase or opening
 * stock). Every vehicle still needs one unique tag to be picked, moved and sold, so a vehicle
 * entered without a chassis number gets a temporary stock tag "TBA-000123" (to be advised).
 * The real chassis number can be typed in later — even after the sale — and replaces the tag.
 * Invoices and documents show "Not recorded" instead of the tag.
 */
export const TEMP_CHASSIS_RE = /^TBA-\d{6}$/;
export const isTempChassis = (c?: string | null) => !!c && TEMP_CHASSIS_RE.test(String(c));
/** For invoices / printed papers. */
export const chassisText = (c?: string | null) => (!c || isTempChassis(c) ? "Not recorded" : String(c));
/** Motor / battery number for printed papers. */
export const numberText = (c?: string | null) => (c && String(c).trim() ? String(c) : "Not recorded");
