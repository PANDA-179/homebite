// Delivery Service  ·  provides IDelivery  ·  requires IMaps  ·  port IOrdering
// FR-17 Manage Delivery Options (owner: Youssef Islam Elsayeh)
// Its own data: delivery areas, fees, pickup windows and the pickup address.
const store = require('../db/store');
const maps = require('../external/maps');
const { fail } = require('../http');

function getSettings(cookId) {
  return store.get('deliverySettings', cookId) || { id: cookId, cookId, pickupWindows: [], deliveryAreas: [], pickupAddress: '' };
}
function save(cookId, patch) {
  if (store.get('deliverySettings', cookId)) return store.update('deliverySettings', cookId, patch).rec;
  return store.insert('deliverySettings', { ...getSettings(cookId), ...patch }).rec;
}

// FR-17.2 Set Pickup Windows (for example "Sat-Thu 16:00-20:00")
function setPickupWindows(cookId, windows, pickupAddress) {
  const list = (windows || []).map(w => String(w).trim()).filter(Boolean);
  if (!list.length) fail(400, 'Add at least one pickup window.');
  if (!pickupAddress || String(pickupAddress).trim().length < 5) fail(400, 'Write the pickup address.');
  return save(cookId, { pickupWindows: list, pickupAddress: String(pickupAddress).trim() });
}

// FR-17.3 Set Delivery Areas and their fees (each area is checked on the map)
function setDeliveryAreas(cookId, areas) {
  const seen = new Set();
  const list = (areas || []).filter(a => a && String(a.area || '').trim()).map(a => {
    const area = String(a.area).trim();
    const key = area.toLowerCase();
    if (seen.has(key)) fail(400, `Choose just one delivery fee for ${area}.`);
    seen.add(key);
    const fee = Number(a.fee);
    if (!String(a.fee ?? '').trim() || !Number.isFinite(fee) || fee < 0) fail(400, `The fee for ${area} must be 0 or more.`);
    const geo = maps.geocode(area);
    return { area, fee, lat: geo.lat, lng: geo.lng };
  });
  return save(cookId, { deliveryAreas: list });
}

// FR-17.1 / FR-17.4: the options a customer can choose and the fee shown before submitting
function getOptions(cookId) {
  const s = getSettings(cookId);
  return { pickup: s.pickupWindows.length > 0, pickupWindows: s.pickupWindows, deliveryAreas: s.deliveryAreas.map(a => ({ area: a.area, fee: a.fee })) };
}
function getFee(cookId, area) {
  const a = getSettings(cookId).deliveryAreas.find(x => x.area.toLowerCase() === String(area || '').toLowerCase());
  if (!a) fail(400, 'The cook does not deliver to this area.');
  return Number(a.fee);
}
// FR-17.6: the pickup address is given only after the order is confirmed
function getPickupAddress(cookId) { return getSettings(cookId).pickupAddress; }

module.exports = { getSettings, setPickupWindows, setDeliveryAreas, getOptions, getFee, getPickupAddress };
