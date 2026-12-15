// Catalog Service  ·  provides ICatalog (IBrowse, IMealDetails, IMenu)  ·  requires IVerification, IIngredient, ICapacity, IUser  ·  port IMeal
// Service owner: Marawan Hazem El Serafy (PM2 2.1)
// FR-02 Manage Meals (owner: Marawan Hazem El Serafy) · FR-05 Manage Cook Menus (owner: Aly Aldein Hassan)
// Level 2 managers: Browse manager, Meal details manager, Menu manager.
const store = require('../db/store');
const verification = require('./verification');
const ingredient = require('./ingredient');
const capacity = require('./capacity');
const user = require('./user');
const { fail } = require('../http');

const CUISINES = ['Egyptian', 'Oriental', 'Italian', 'Asian', 'Healthy', 'Desserts', 'Bakery', 'Seafood'];
const DIETS = ['vegetarian', 'vegan', 'gluten-free', 'high-protein', 'low-carb', 'dairy-free'];

// ---- IMealFilter (PM2 Figure 8): every filter is a class that only answers matches(meal) ----
class CuisineFilter { constructor(c) { this.c = c; } matches(m) { return !this.c || m.cuisine === this.c; } }
class PriceFilter { constructor(min, max) { this.min = Number(min) || 0; this.max = Number(max) || Infinity; } matches(m) { return m.price >= this.min && m.price <= this.max; } }
class AreaFilter { constructor(a) { this.a = String(a || '').toLowerCase(); } matches(m) { return !this.a || (m.cook.serviceAreas || []).some(x => x.toLowerCase() === this.a); } }
class DietFilter { constructor(d) { this.d = d || []; } matches(m) { return this.d.every(x => (m.dietLabels || []).includes(x)); } }
class AllergyFilter { constructor(list) { this.list = list || []; } matches(m) { return !m.allergens.some(a => this.list.includes(a)); } }

// what a customer sees of a meal (IMealInfo)
function mealInfo(m) {
  const cook = store.get('cooks', m.cookId) || {};
  const u = store.get('users', m.cookId) || {};
  return {
    id: m.id, name: m.name, description: m.description, cuisine: m.cuisine, price: Number(m.price), photo: m.photo || '',
    dietLabels: m.dietLabels || [], prepMinutes: Number(m.prepMinutes || 0), published: m.published === true,
    allergens: ingredient.getAllergens(m.id),
    cook: { id: m.cookId, name: cook.kitchenName || u.name, serviceAreas: cook.serviceAreas || [], verified: verification.hasBadge(m.cookId) }
  };
}
function visible(m) {
  const u = store.get('users', m.cookId);
  return m.published === true && !m.isTemplate && u && u.suspended !== true && verification.isApproved(m.cookId);
}

// ---- Browse manager ----
class BrowseManager {
  // FR-02.1 View Meals (approved cooks only)
  getAvailableMeals() { return store.find('meals', visible).map(mealInfo); }
  // FR-02.2 Search Meals
  searchMeals(name) { const q = String(name || '').toLowerCase().trim(); return this.getAvailableMeals().filter(m => !q || m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q)); }
  // FR-02.3 Filter Meals · FR-02.4 Filter by Diet · FR-02.6 Hide Allergen Meals
  filterMeals(customerId, f = {}) {
    const filters = [new CuisineFilter(f.cuisine), new PriceFilter(f.min, f.max), new AreaFilter(f.area), new DietFilter(f.diets)];
    if (customerId && f.hideAllergens !== false) filters.push(new AllergyFilter(user.getAllergies(customerId)));
    return this.searchMeals(f.q).filter(m => filters.every(x => x.matches(m)));
  }
  getAreas() { return [...new Set(store.all('cooks').flatMap(c => c.serviceAreas || []))].sort(); }
}

// ---- Meal details manager (IMealDetails: what other services may read) ----
class MealDetailsManager {
  // FR-02.5 View Meal Details: price, ingredients, allergens and remaining portions
  getMealDetails(mealId, viewer) {
    const m = store.get('meals', mealId);
    if (!m || (!visible(m) && !(viewer && viewer.id === m.cookId) && !(viewer && viewer.role === 'admin'))) fail(404, 'Meal not found');
    const r = ingredient.getRecipe(mealId) || { lines: [], allergens: [] };
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => capacity.addDays(capacity.today(), i));
    return {
      ...mealInfo(m),
      ingredients: r.lines.map(l => l.ingredient), crossContact: r.crossContact,
      nutrition: ingredient.getNutrition(mealId),
      portionsLeft: days.map(date => ({ date, left: capacity.reservation.getPortionsLeft(mealId, date) })).filter(d => d.left !== null),
      slots: capacity.calendar.getOpenSlots(m.cookId).slice(0, 12)
    };
  }
  getPrice(mealId) { const m = store.get('meals', mealId); return m ? Number(m.price) : null; }      // used by FR-04.3, FR-08.4
  isAvailable(mealId) { const m = store.get('meals', mealId); return !!m && visible(m); }          // used by FR-04.1
  getMeal(mealId) { const m = store.get('meals', mealId); return m ? mealInfo(m) : null; }
}

// ---- Menu manager (the cook's side) ----
class MenuManager {
  // FR-05.1 Create Cook Profile (specialties and service areas)
  createCookProfile(cookId, { kitchenName, bio, specialties, serviceAreas }) {
    if (!kitchenName || String(kitchenName).trim().length < 2) fail(400, 'Enter your kitchen name.');
    const areas = (serviceAreas || []).map(a => String(a).trim()).filter(Boolean);
    if (!areas.length) fail(400, 'Add at least one service area.');
    const row = { kitchenName: String(kitchenName).trim(), bio: String(bio || ''), specialties: (specialties || []).filter(Boolean), serviceAreas: areas };
    return store.get('cooks', cookId) ? store.update('cooks', cookId, row).rec : store.insert('cooks', { id: cookId, ...row }).rec;
  }
  getCookProfile(cookId) {
    const c = store.get('cooks', cookId); const u = store.get('users', cookId);
    if (!u || u.role !== 'cook') fail(404, 'Cook not found');
    return { id: cookId, kitchenName: (c && c.kitchenName) || u.name, bio: (c && c.bio) || '', specialties: (c && c.specialties) || [],
      serviceAreas: (c && c.serviceAreas) || [], verified: verification.hasBadge(cookId), hasProfile: !!c };
  }
  getCookMenu(cookId) { return store.find('meals', m => m.cookId === cookId && visible(m)).map(mealInfo); }
  // FR-05.3 Add Meal (with description and price)
  addMeal(cookId, meal) {
    if (!store.get('cooks', cookId)) fail(400, 'Create your cook profile first.');
    const row = this.check(meal);
    const { rec } = store.insert('meals', { cookId, ...row, photo: '', published: false, isTemplate: false }, 'mel');
    ingredient.createRecipe(rec.id, cookId);
    return rec;
  }
  check({ name, description, price, cuisine, dietLabels, prepMinutes }) {
    if (!name || String(name).trim().length < 2) fail(400, 'Enter the meal name.');
    const p = Number(price);
    if (!(p > 0)) fail(400, 'The price must be more than 0.');
    if (!CUISINES.includes(cuisine)) fail(400, 'Choose a cuisine.');
    const prep = Number(prepMinutes || 0);
    if (prep < 0) fail(400, 'The preparation time cannot be negative.');
    return { name: String(name).trim(), description: String(description || '').trim(), price: p, cuisine,
      dietLabels: (dietLabels || []).filter(d => DIETS.includes(d)), prepMinutes: prep }; // prepMinutes = FR-06.3
  }
  own(cookId, mealId) { const m = store.get('meals', mealId); if (!m || m.cookId !== cookId) fail(404, 'Meal not found'); return m; }
  // FR-05.2 Upload Meal Photos (resized in the browser, kept as a small data URL)
  uploadPhoto(cookId, mealId, image) {
    this.own(cookId, mealId);
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(String(image))) fail(400, 'Upload a JPG, PNG or WEBP image.');
    if (String(image).length > 45000) fail(400, 'The photo is too large.');
    return store.update('meals', mealId, { photo: image }).rec;
  }
  // FR-05.4 Edit Meal
  editMeal(cookId, mealId, meal) { this.own(cookId, mealId); return store.update('meals', mealId, this.check(meal)).rec; }
  // publishing checks FR-11.5 (approved cooks only) and FR-10.7 (complete ingredients and allergens)
  publishMeal(cookId, mealId) {
    this.own(cookId, mealId);
    if (!verification.isApproved(cookId)) fail(403, 'Your kitchen must be verified by an admin before you can publish meals.');
    if (!ingredient.isComplete(mealId)) fail(400, 'Fill the ingredients and allergens (or choose "none") before publishing.');
    ingredient.lockDisclosure(mealId);
    return store.update('meals', mealId, { published: true }).rec;
  }
  // FR-05.5 Unpublish Meal
  unpublishMeal(cookId, mealId) { this.own(cookId, mealId); return store.update('meals', mealId, { published: false }).rec; }
  // FR-05.6 Use Listing Template
  saveAsTemplate(cookId, mealId) {
    const m = this.own(cookId, mealId);
    const { id, createdAt, updatedAt, published, ...copy } = m;
    const t = store.insert('meals', { ...copy, published: false, isTemplate: true, templateOf: id }, 'tpl').rec;
    const r = ingredient.getRecipe(mealId);
    if (r) store.insert('recipes', { ...r, id: t.id, mealId: t.id, locked: false });
    return t;
  }
  addFromTemplate(cookId, templateId) {
    const t = this.own(cookId, templateId);
    if (!t.isTemplate) fail(400, 'This is not a template.');
    const { id, createdAt, updatedAt, isTemplate, templateOf, ...copy } = t;
    const m = store.insert('meals', { ...copy, name: copy.name + ' (new)', published: false, isTemplate: false }, 'mel').rec;
    const r = ingredient.getRecipe(templateId);
    if (r) store.insert('recipes', { ...r, id: m.id, mealId: m.id, locked: false }); else ingredient.createRecipe(m.id, cookId);
    return m;
  }
  listMyMeals(cookId) {
    return store.find('meals', m => m.cookId === cookId).map(m => ({ ...mealInfo(m), isTemplate: m.isTemplate === true, complete: ingredient.isComplete(m.id) }));
  }
}

const browse = new BrowseManager();
const details = new MealDetailsManager();
const menu = new MenuManager();

module.exports = { CUISINES, DIETS, browse, details, menu, getPrice: id => details.getPrice(id), isAvailable: id => details.isAvailable(id), getMeal: id => details.getMeal(id) };
