// IMaps (required interface, Level 0): the maps service that turns an address into coordinates.
// Used by the User Service (saved addresses) and the Delivery Service (delivery areas).
// Free stand-in: known areas get their real centre, other text gets a stable point near Alamein.
const AREAS = {
  alamein: [30.83, 28.95], 'new alamein': [30.83, 28.95], 'sidi abdel rahman': [30.95, 28.75],
  marina: [30.83, 29.0], cairo: [30.04, 31.24], 'nasr city': [30.06, 31.33], maadi: [29.96, 31.25],
  zamalek: [30.06, 31.22], giza: [30.01, 31.21], 'sheikh zayed': [30.04, 30.98], october: [29.97, 30.94],
  alexandria: [31.2, 29.92], 'heliopolis': [30.09, 31.32]
};
function geocode(address) {
  const a = String(address).toLowerCase();
  const key = Object.keys(AREAS).sort((x, y) => y.length - x.length).find(k => a.includes(k));
  if (key) return { lat: AREAS[key][0], lng: AREAS[key][1], area: key };
  let h = 0; for (const c of a) h = (h * 31 + c.charCodeAt(0)) % 100000;
  return { lat: 30.83 + (h % 100) / 1000, lng: 28.95 + (h % 37) / 1000, area: 'other' };
}
module.exports = { geocode };
