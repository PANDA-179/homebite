// Demo data. It goes through the services, so every rule (FR) is applied to it too.
// Run by itself:  npm run seed   (this deletes everything and starts again)
//
// Demo accounts (password for all of them: homebite123)
//   admin@homebite.test      Admin
//   customer@homebite.test   Customer (allergic to peanuts)
//   omahmed@homebite.test    Home cook, verified (Om Ahmed's Kitchen)
//   karim@homebite.test      Home cook, verified (Chef Karim)
//   salma@homebite.test      Home cook, waiting for verification (for the FR-11 demo)
const store = require('./store');

const PASSWORD = 'homebite123';

function build() {
  const user = require('../services/user');
  const catalog = require('../services/catalog');
  const ingredient = require('../services/ingredient');
  const capacity = require('../services/capacity');
  const delivery = require('../services/delivery');
  const finance = require('../services/finance');
  const feedback = require('../services/feedback');
  const verification = require('../services/verification');

  store.TABLES.forEach(t => store.all(t).splice(0));          // empty every table
  const day = n => capacity.addDays(capacity.today(), n);

  const mk = (role, name, email, phone) => {
    const { rec } = store.insert('users', { role, name, email, phone, passHash: user.hash(PASSWORD), failed: 0, lockedUntil: '', suspended: false, allergies: [] }, 'usr');
    return rec;
  };
  const admin = mk('admin', 'HomeBite Admin', 'admin@homebite.test', '+201000000001');
  const cust = mk('customer', 'Nour Hassan', 'customer@homebite.test', '+201000000002');
  const cust2 = mk('customer', 'Omar Fathy', 'omar@homebite.test', '+201000000003');
  const om = mk('cook', 'Om Ahmed', 'omahmed@homebite.test', '+201000000010');
  const karim = mk('cook', 'Karim Adel', 'karim@homebite.test', '+201000000011');
  const salma = mk('cook', 'Salma Youssef', 'salma@homebite.test', '+201000000012');
  user.editProfile(cust.id, { name: cust.name, phone: cust.phone, allergies: ['peanuts'] });
  user.addAddress(cust.id, { label: 'Home', text: 'Building 12, North Coast, Alamein' });

  // FR-11: two verified cooks, one waiting
  const docs = n => [{ type: 'IdCard', name: `${n}-id.pdf` }, { type: 'HealthCertificate', name: `${n}-health.pdf` }];
  for (const c of [om, karim]) {
    const app = verification.applications.submit(c.id, docs(c.name.split(' ')[0].toLowerCase()));
    verification.reviews.review(app.id, 'approve', '', admin.id);
  }
  verification.applications.submit(salma.id, docs('salma'));

  // FR-05.1 cook profiles
  catalog.menu.createCookProfile(om.id, { kitchenName: "Om Ahmed's Kitchen", bio: 'Home-style Egyptian food, cooked fresh every day.', specialties: ['Egyptian', 'Bakery'], serviceAreas: ['Alamein', 'New Alamein', 'Marina'] });
  catalog.menu.createCookProfile(karim.id, { kitchenName: 'Chef Karim', bio: 'Healthy bowls, pasta and seafood.', specialties: ['Healthy', 'Italian', 'Seafood'], serviceAreas: ['New Alamein', 'Sidi Abdel Rahman', 'Alamein'] });
  catalog.menu.createCookProfile(salma.id, { kitchenName: "Salma's Sweets", bio: 'Oriental desserts.', specialties: ['Desserts'], serviceAreas: ['Alamein'] });

  // meals with recipes (FR-05.3, FR-10)
  const meals = {};
  const add = (cook, m, recipe, publish = true) => {
    const rec = catalog.menu.addMeal(cook.id, m);
    ingredient.setRecipe(cook.id, rec.id, recipe);
    if (publish) catalog.menu.publishMeal(cook.id, rec.id);
    meals[m.key] = rec; return rec;
  };
  add(om, { key: 'koshari', name: 'Koshari', description: 'Rice, lentils, pasta and vermicelli with spicy tomato sauce and crispy onions.', price: 85, cuisine: 'Egyptian', dietLabels: ['vegan', 'dairy-free'], prepMinutes: 40 },
    { portionsYield: 4, allergens: ['gluten'], crossContact: 'Made in a kitchen that also handles milk and eggs.', lines: [
      { ingredient: 'rice', qty: 400, unit: 'g' }, { ingredient: 'lentils', qty: 200, unit: 'g' }, { ingredient: 'pasta', qty: 250, unit: 'g' },
      { ingredient: 'vermicelli', qty: 50, unit: 'g' }, { ingredient: 'tomato sauce', qty: 500, unit: 'ml' }, { ingredient: 'onions', qty: 3, unit: 'pcs' }, { ingredient: 'oil', qty: 4, unit: 'tbsp' }] });
  add(om, { key: 'molokhia', name: 'Molokhia with Chicken', description: 'Green molokhia with garlic, half a roasted chicken and white rice.', price: 160, cuisine: 'Egyptian', dietLabels: ['high-protein'], prepMinutes: 60 },
    { portionsYield: 2, allergens: ['none'], crossContact: '', lines: [
      { ingredient: 'molokhia', qty: 500, unit: 'g' }, { ingredient: 'chicken', qty: 1, unit: 'kg' }, { ingredient: 'rice', qty: 300, unit: 'g' }, { ingredient: 'garlic', qty: 30, unit: 'g' }, { ingredient: 'ghee', qty: 2, unit: 'tbsp' }] });
  add(om, { key: 'mahshi', name: 'Mixed Mahshi', description: 'Zucchini, eggplant and peppers stuffed with herbed rice.', price: 120, cuisine: 'Egyptian', dietLabels: ['vegetarian', 'dairy-free'], prepMinutes: 90 },
    { portionsYield: 3, allergens: ['none'], crossContact: '', lines: [
      { ingredient: 'rice', qty: 400, unit: 'g' }, { ingredient: 'zucchini', qty: 4, unit: 'pcs' }, { ingredient: 'eggplant', qty: 2, unit: 'pcs' }, { ingredient: 'pepper', qty: 3, unit: 'pcs' }, { ingredient: 'tomato sauce', qty: 300, unit: 'ml' }] });
  add(om, { key: 'feteer', name: 'Feteer Meshaltet', description: 'Flaky layered pastry with honey and cheese on the side.', price: 110, cuisine: 'Bakery', dietLabels: ['vegetarian'], prepMinutes: 45 },
    { portionsYield: 2, allergens: ['gluten', 'milk'], crossContact: '', lines: [
      { ingredient: 'flour', qty: 500, unit: 'g' }, { ingredient: 'ghee', qty: 150, unit: 'g' }, { ingredient: 'honey', qty: 100, unit: 'g' }, { ingredient: 'cheese', qty: 150, unit: 'g' }] });
  add(karim, { key: 'bowl', name: 'Grilled Chicken Bowl', description: 'Grilled chicken, brown rice, roasted vegetables and yogurt sauce.', price: 145, cuisine: 'Healthy', dietLabels: ['high-protein', 'gluten-free'], prepMinutes: 30 },
    { portionsYield: 2, allergens: ['milk'], crossContact: '', lines: [
      { ingredient: 'chicken', qty: 400, unit: 'g' }, { ingredient: 'rice', qty: 200, unit: 'g' }, { ingredient: 'zucchini', qty: 1, unit: 'pcs' }, { ingredient: 'pepper', qty: 1, unit: 'pcs' }, { ingredient: 'yogurt', qty: 150, unit: 'g' }] });
  add(karim, { key: 'pasta', name: 'Shrimp Pasta', description: 'Pasta in a creamy garlic sauce with sauteed shrimp.', price: 190, cuisine: 'Seafood', dietLabels: [], prepMinutes: 35 },
    { portionsYield: 2, allergens: ['gluten', 'milk', 'shellfish'], crossContact: '', lines: [
      { ingredient: 'pasta', qty: 250, unit: 'g' }, { ingredient: 'shrimp', qty: 300, unit: 'g' }, { ingredient: 'cream', qty: 200, unit: 'ml' }, { ingredient: 'garlic', qty: 20, unit: 'g' }] });
  add(karim, { key: 'salad', name: 'Peanut Noodle Salad', description: 'Cold noodles with vegetables and a peanut dressing.', price: 95, cuisine: 'Asian', dietLabels: ['vegan'], prepMinutes: 20 },
    { portionsYield: 2, allergens: ['peanuts', 'gluten', 'soy'], crossContact: '', lines: [
      { ingredient: 'pasta', qty: 200, unit: 'g' }, { ingredient: 'peanuts', qty: 60, unit: 'g' }, { ingredient: 'carrot', qty: 2, unit: 'pcs' }, { ingredient: 'pepper', qty: 1, unit: 'pcs' }] });
  add(karim, { key: 'lasagna', name: 'Beef Lasagna', description: 'Layers of pasta, beef ragu and bechamel.', price: 175, cuisine: 'Italian', dietLabels: [], prepMinutes: 70 },
    { portionsYield: 4, allergens: ['gluten', 'milk', 'eggs'], crossContact: '', lines: [
      { ingredient: 'pasta', qty: 400, unit: 'g' }, { ingredient: 'beef', qty: 500, unit: 'g' }, { ingredient: 'milk', qty: 500, unit: 'ml' }, { ingredient: 'cheese', qty: 200, unit: 'g' }, { ingredient: 'tomato sauce', qty: 400, unit: 'ml' }] });
  catalog.menu.saveAsTemplate(om.id, meals.koshari.id);         // FR-05.6 a template ready to reuse
  add(salma, { key: 'basbousa', name: 'Basbousa', description: 'Semolina cake soaked in syrup.', price: 60, cuisine: 'Desserts', dietLabels: ['vegetarian'], prepMinutes: 50 },
    { portionsYield: 8, allergens: ['gluten', 'milk'], crossContact: 'May contain nuts.', lines: [{ ingredient: 'semolina', qty: 500, unit: 'g' }, { ingredient: 'sugar', qty: 300, unit: 'g' }, { ingredient: 'yogurt', qty: 200, unit: 'g' }] }, false);

  // FR-16.1 working hours -> slots for 14 days · FR-06.1 daily portions
  capacity.calendar.setWorkingHours(om.id, { days: [0, 1, 2, 3, 4, 5, 6], from: '12:00', to: '22:00', slotHours: 2, maxPortions: 12 });
  capacity.calendar.setWorkingHours(karim.id, { days: [0, 1, 2, 3, 4, 6], from: '13:00', to: '21:00', slotHours: 2, maxPortions: 10 });
  for (let i = 0; i < 7; i++) { capacity.settings.setDailyPortions(om.id, meals.koshari.id, day(i), 20); capacity.settings.setDailyPortions(om.id, meals.molokhia.id, day(i), 8); }

  // FR-17 delivery and pickup
  delivery.setPickupWindows(om.id, ['Daily 16:00-20:00'], 'Villa 4, Street 7, Alamein');
  delivery.setDeliveryAreas(om.id, [{ area: 'Alamein', fee: 20 }, { area: 'New Alamein', fee: 30 }, { area: 'Marina', fee: 40 }]);
  delivery.setPickupWindows(karim.id, ['Sat-Thu 14:00-18:00'], 'Apartment 9, Downtown Towers, New Alamein');
  delivery.setDeliveryAreas(karim.id, [{ area: 'New Alamein', fee: 25 }, { area: 'Sidi Abdel Rahman', fee: 45 }, { area: 'Alamein', fee: 30 }]);

  // FR-18 unit costs · FR-08 packaging and delivery costs
  const costs = { [om.id]: [['rice', 45, 'kg'], ['lentils', 60, 'kg'], ['pasta', 40, 'kg'], ['vermicelli', 50, 'kg'], ['tomato sauce', 30, 'l'], ['onions', 3, 'pcs'], ['oil', 90, 'l'],
    ['molokhia', 40, 'kg'], ['chicken', 160, 'kg'], ['garlic', 120, 'kg'], ['ghee', 300, 'kg'], ['zucchini', 5, 'pcs'], ['eggplant', 8, 'pcs'], ['pepper', 6, 'pcs'], ['flour', 30, 'kg'], ['honey', 250, 'kg'], ['cheese', 220, 'kg']],
    [karim.id]: [['chicken', 160, 'kg'], ['rice', 45, 'kg'], ['zucchini', 5, 'pcs'], ['pepper', 6, 'pcs'], ['yogurt', 70, 'kg'], ['pasta', 40, 'kg'], ['shrimp', 450, 'kg'], ['cream', 120, 'l'], ['garlic', 120, 'kg'],
      ['peanuts', 140, 'kg'], ['carrot', 2, 'pcs'], ['beef', 420, 'kg'], ['milk', 40, 'l'], ['cheese', 220, 'kg'], ['tomato sauce', 30, 'l']] };
  for (const [cookId, list] of Object.entries(costs)) list.forEach(([n, c, u]) => finance.costs.setUnitCost(cookId, n, c, u));
  // meal photos: public/img/meals/<key>.jpg|png|webp (made in Google Stitch). No file = the drawn plate.
  const fs = require('fs'), path = require('path');
  const picDir = path.join(__dirname, '../../public/img/meals');
  for (const [key, m] of Object.entries(meals)) {
    const ext = ['jpg', 'jpeg', 'png', 'webp'].find(e => fs.existsSync(path.join(picDir, `${key}.${e}`)));
    if (ext) Object.assign(m, store.update('meals', m.id, { photo: `/img/meals/${key}.${ext}` }).rec);
  }
  Object.values(meals).forEach(m => { if (m.cookId !== salma.id) finance.costs.setMealCosts(m.cookId, m.id, { packaging: 8, delivery: 10 }); });

  // past completed orders, so the dashboard (FR-20) and reviews (FR-14) have data
  const past = [[-33, cust, om, 'koshari', 3], [-30, cust2, om, 'molokhia', 2], [-26, cust, karim, 'bowl', 2], [-22, cust2, om, 'mahshi', 3], [-19, cust, om, 'koshari', 2],
    [-15, cust2, karim, 'lasagna', 4], [-12, cust, om, 'feteer', 2], [-9, cust2, om, 'koshari', 4], [-6, cust, karim, 'pasta', 2], [-4, cust2, om, 'molokhia', 2], [-2, cust, om, 'koshari', 2], [-1, cust2, karim, 'bowl', 3]];
  const done = [];
  for (const [d, c, k, key, n] of past) {
    const m = meals[key]; const sub = m.price * n;
    const { rec } = store.insert('orders', { customerId: c.id, cookId: k.id, items: [{ mealId: m.id, name: m.name, price: m.price, portions: n }], status: 'completed',
      option: 'delivery', area: 'Alamein', window: '', slotId: '', date: day(d), slotLabel: `${day(d)} 18:00-20:00`, instructions: '',
      subtotal: sub, discount: 0, fee: 20, total: sub + 20, placedAt: day(d) + 'T10:00:00.000Z', completedAt: day(d) + 'T19:00:00.000Z', createdAt: day(d) + 'T10:00:00.000Z' }, 'ord');
    done.push(rec);
  }
  feedback.rateMeal(cust.id, { orderId: done[0].id, mealId: meals.koshari.id, stars: 5, text: 'Tastes exactly like home. Big portions.' });
  feedback.rateMeal(cust2.id, { orderId: done[1].id, mealId: meals.molokhia.id, stars: 4, text: 'Very good molokhia, the chicken was a bit dry.' });
  feedback.rateMeal(cust.id, { orderId: done[2].id, mealId: meals.bowl.id, stars: 5, text: 'Fresh and healthy.' });
  const bad = feedback.rateMeal(cust2.id, { orderId: done[5].id, mealId: meals.lasagna.id, stars: 1, text: 'Worst food ever, this cook is a scam!!!' });
  feedback.reportReview(bad.id);                                 // for the admin FR-14.4 demo
  feedback.addFavorite(cust.id, 'meal', meals.koshari.id);
  feedback.addFavorite(cust.id, 'cook', karim.id);

  require('../services/complaint').submit(cust.id, { orderId: done[6].id, text: 'The feteer arrived cold and 40 minutes late.' });
  return { users: store.all('users').length, meals: store.all('meals').length, slots: store.all('slots').length };
}

async function seed() {
  let out;
  await store.batch(() => { out = build(); });
  console.log('[seed] done', out);
  return out;
}

if (require.main === module) {
  store.load().then(seed).then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
}
module.exports = { seed, PASSWORD };
