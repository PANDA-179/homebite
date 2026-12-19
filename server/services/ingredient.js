// Ingredient Service  ·  provides IIngredient  ·  requires INotify, IFeedback, IPlanning, INutritionData  ·  port IMeal
// FR-10 Manage Meal Ingredients (owner: Loay Ashraf Elbezry)
// FR-19 Manage Disclosure Reviews (owner: Youssef Islam Elsayeh)
// Its own data: recipes (ingredients, portions, allergens, cross-contact) and the disclosure reviews.
const store = require('../db/store');
const nutrition = require('../external/nutrition');
const notify = require('./notification');
const { fail } = require('../http');
const feedback = () => require('./feedback');   // IFeedback (loaded late: the services use each other)
const planning = () => require('./planning');   // IPlanning

const UNITS = ['g', 'kg', 'ml', 'l', 'pcs', 'cup', 'tbsp'];
const ALLERGENS = ['gluten', 'milk', 'eggs', 'nuts', 'peanuts', 'fish', 'shellfish', 'soy', 'sesame', 'mustard', 'celery'];

function createRecipe(mealId, cookId) {
  return store.insert('recipes', { id: mealId, mealId, cookId, lines: [], portionsYield: 1, allergens: [], crossContact: '', kcalPerPortion: 0, locked: false }).rec;
}
function getRecipe(mealId) { return store.get('recipes', mealId); }

function clean(data) {
  const lines = (data.lines || []).filter(l => l && String(l.ingredient || '').trim()).map(l => {
    const qty = Number(l.qty);
    if (!Number.isFinite(qty) || !(qty > 0)) fail(400, `Enter a quantity above 0 for ${l.ingredient}.`);
    if (!UNITS.includes(l.unit)) fail(400, `Unit must be one of ${UNITS.join(', ')}.`);
    return { ingredient: String(l.ingredient).trim().toLowerCase(), qty, unit: l.unit };
  });
  const portionsYield = Number(data.portionsYield);
  if (!Number.isInteger(portionsYield) || portionsYield < 1) fail(400, 'The recipe must make at least 1 portion.');
  const allergens = (data.allergens || []).map(a => String(a).toLowerCase().trim()).filter(Boolean);
  if (allergens.includes('none') && allergens.length > 1) fail(400, 'Choose allergens or "None of these", not both.');
  return { lines, portionsYield, allergens, crossContact: String(data.crossContact || '').trim() };
}

// FR-10.5 Estimate Calories (per portion, from INutritionData)
function estimate(lines, portionsYield) {
  const kcal = lines.reduce((s, l) => s + nutrition.grams(l.ingredient, l.qty, l.unit) / 100 * nutrition.kcalPer100g(l.ingredient), 0);
  return Math.round(kcal / Math.max(1, portionsYield));
}

// FR-10.1 Enter Ingredients · FR-10.2 Enter Recipe Portions · FR-10.3 Declare Allergens · FR-10.4 Declare Cross-Contact
// FR-19.1 Flag Edited Disclosure: once a meal was published, a change to its ingredients or allergens waits for an admin.
function setRecipe(cookId, mealId, data) {
  const r = getRecipe(mealId);
  if (!r || r.cookId !== cookId) fail(404, 'Meal not found');
  const next = clean(data);
  if (r.locked && (!next.lines.length || !next.allergens.length)) fail(400, 'Published meals need ingredients and an allergen declaration.');
  const disclosureChanged = JSON.stringify([r.lines, r.allergens, r.crossContact]) !== JSON.stringify([next.lines, next.allergens, next.crossContact]);
  if (r.locked && disclosureChanged) {
    if (r.portionsYield !== next.portionsYield) store.update('recipes', mealId, { portionsYield: next.portionsYield, kcalPerPortion: estimate(r.lines, next.portionsYield) });
    const old = store.findOne('disclosures', d => d.mealId === mealId && d.status !== 'approved');
    const before = { lines: r.lines, allergens: r.allergens, crossContact: r.crossContact };
    const after = { lines: next.lines, allergens: next.allergens, crossContact: next.crossContact };
    if (old) store.update('disclosures', old.id, { before, after, status: 'pending', comment: '' });
    else store.insert('disclosures', { mealId, cookId, before, after, status: 'pending', comment: '' }, 'dsc');
    return { recipe: getRecipe(mealId), flagged: true };
  }
  store.update('recipes', mealId, { ...next, kcalPerPortion: estimate(next.lines, next.portionsYield) });
  return { recipe: getRecipe(mealId), flagged: false };
}

// FR-10.6 Show Nutrition Note
function getNutrition(mealId) {
  const r = getRecipe(mealId);
  return { kcalPerPortion: r ? r.kcalPerPortion : 0, note: 'Estimated from reference nutrition data; the real value may differ.' };
}
// FR-10.7 Block Incomplete Meal
function isComplete(mealId) {
  const r = getRecipe(mealId);
  return !!r && r.lines.length > 0 && r.allergens.length > 0;
}
function getAllergens(mealId) { const r = getRecipe(mealId); return r ? r.allergens.filter(a => a !== 'none') : []; }
function lockDisclosure(mealId) { if (getRecipe(mealId)) store.update('recipes', mealId, { locked: true }); }

// ---- FR-19 Manage Disclosure Reviews (admin) ----
// FR-19.2 View Pending Changes
function getPendingChanges() {
  return store.find('disclosures', d => d.status === 'pending').map(d => ({
    ...d, meal: (store.get('meals', d.mealId) || {}).name, cook: (store.get('users', d.cookId) || {}).name
  }));
}
// FR-19.3 Approve Change  (+ FR-19.5 Keep Review Record, FR-19.6 Alert Affected Customers)
function approveChange(id, adminId) {
  const d = store.get('disclosures', id);
  if (!d || d.status !== 'pending') fail(404, 'Pending change not found');
  const r = getRecipe(d.mealId);
  if (!d.after.lines?.length || !d.after.allergens?.length || (d.after.allergens.includes('none') && d.after.allergens.length > 1))
    fail(400, 'Return the incomplete ingredient or allergen declaration for correction.');
  store.update('recipes', d.mealId, { ...d.after, kcalPerPortion: estimate(d.after.lines, r.portionsYield) });
  store.update('disclosures', id, { status: 'approved', decidedAt: store.now() });
  store.insert('decisions', { kind: 'disclosure', refId: id, decision: 'approve', comment: '', by: adminId, at: store.now() }, 'dec');
  notify.notify(d.cookId, 'general', `Your ingredient/allergen change for "${(store.get('meals', d.mealId) || {}).name}" was approved.`);
  const added = d.after.allergens.filter(a => !d.before.allergens.includes(a) && a !== 'none');
  if (added.length) {
    const meal = (store.get('meals', d.mealId) || {}).name;
    const people = new Set([...feedback().getFansOfMeal(d.mealId), ...planning().getCustomersWithMeal(d.mealId)]);
    people.forEach(uid => notify.notify(uid, 'general', `Allergy alert: "${meal}" now contains ${added.join(', ')}.`));
  }
  return store.get('disclosures', id);
}
// FR-19.4 Return Change (incomplete change goes back to the cook with a comment)
function returnChange(id, comment, adminId) {
  const d = store.get('disclosures', id);
  if (!d || d.status !== 'pending') fail(404, 'Pending change not found');
  if (!comment || String(comment).trim().length < 3) fail(400, 'Write a comment for the cook.');
  store.update('disclosures', id, { status: 'returned', comment, decidedAt: store.now() });
  store.insert('decisions', { kind: 'disclosure', refId: id, decision: 'return', comment, by: adminId, at: store.now() }, 'dec');
  notify.notify(d.cookId, 'general', `Your change for "${(store.get('meals', d.mealId) || {}).name}" was returned: ${comment}`);
  return store.get('disclosures', id);
}
// FR-19.5 Keep Review Record (time-stamped log of every decision)
function getDecisions() { return store.all('decisions').slice().sort((a, b) => String(b.at).localeCompare(String(a.at))); }
function getDisclosuresOfCook(cookId) { return store.find('disclosures', d => d.cookId === cookId); }

module.exports = { UNITS, ALLERGENS, createRecipe, getRecipe, setRecipe, getNutrition, isComplete, getAllergens, lockDisclosure,
  getPendingChanges, approveChange, returnChange, getDecisions, getDisclosuresOfCook };
