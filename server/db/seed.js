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

  // more published meals (photos made in Google Stitch). Columns: cook, key, name, description, price, cuisine, diets, minutes, portions, allergens, "ingredient qty unit, ..."
  const more = [
    [om, 'ful', 'Ful Medames', 'Slow-cooked fava beans with olive oil, cumin and lemon.', 45, 'Egyptian', 'vegan,dairy-free', 20, 3, 'none', 'fava beans 500 g, oil 3 tbsp, lemon 1 pcs, garlic 10 g'],
    [om, 'taameya', 'Taameya', 'Egyptian falafel made with fava beans and green herbs, with tahini.', 40, 'Egyptian', 'vegan', 30, 4, 'sesame', 'fava beans 400 g, herbs 100 g, onions 1 pcs, tahini 4 tbsp, oil 1 l'],
    [om, 'besara', 'Besara', 'Green fava bean and herb dip topped with crispy onions.', 50, 'Egyptian', 'vegan,dairy-free', 40, 3, 'none', 'fava beans 400 g, herbs 150 g, onions 2 pcs, garlic 20 g'],
    [om, 'shakshuka', 'Egyptian Shakshuka', 'Eggs cooked in a spiced tomato and pepper sauce, with baladi bread.', 55, 'Egyptian', 'vegetarian', 20, 2, 'eggs,gluten', 'eggs 4 pcs, tomato sauce 300 ml, pepper 1 pcs, bread 2 pcs'],
    [om, 'lentil', 'Lentil Soup', 'Smooth yellow lentil soup with cumin, lemon and toasted bread.', 45, 'Healthy', 'vegan,dairy-free', 35, 4, 'none', 'lentils 300 g, carrot 2 pcs, onions 1 pcs, lemon 1 pcs'],
    [om, 'fasolia', 'Fasolia Beida', 'White beans in tomato sauce with white rice.', 70, 'Egyptian', 'vegan,dairy-free', 60, 3, 'none', 'white beans 400 g, tomato sauce 400 ml, rice 300 g, onions 1 pcs'],
    [om, 'bamya', 'Bamya Tagine', 'Okra and beef baked in tomato sauce in a clay pot.', 140, 'Egyptian', 'high-protein,gluten-free', 75, 3, 'none', 'okra 500 g, beef 400 g, tomato sauce 400 ml, garlic 20 g'],
    [om, 'torly', 'Torly', 'Baked mixed vegetables with beef in tomato sauce.', 120, 'Egyptian', 'gluten-free', 70, 4, 'none', 'potatoes 3 pcs, zucchini 2 pcs, carrot 2 pcs, beef 400 g, tomato sauce 400 ml'],
    [om, 'moussaka', 'Egyptian Moussaka', 'Fried eggplant layered with spiced tomato sauce.', 90, 'Egyptian', 'vegan,dairy-free', 50, 3, 'none', 'eggplant 3 pcs, tomato sauce 400 ml, pepper 2 pcs, garlic 15 g'],
    [om, 'bechamel', 'Macarona Bechamel', 'Baked penne with minced beef and creamy bechamel.', 130, 'Egyptian', '', 70, 6, 'gluten,milk,eggs', 'pasta 500 g, beef 500 g, milk 1 l, flour 80 g, eggs 2 pcs'],
    [om, 'fatteh', 'Fatteh', 'Rice and crispy bread with garlic-vinegar tomato sauce and boiled beef.', 170, 'Egyptian', 'high-protein', 90, 4, 'gluten', 'rice 400 g, bread 3 pcs, beef 600 g, tomato sauce 300 ml, garlic 30 g'],
    [om, 'hamam', 'Stuffed Pigeon', 'Two pigeons stuffed with freekeh and roasted golden.', 220, 'Egyptian', 'high-protein', 90, 2, 'gluten', 'pigeon 2 pcs, freekeh 200 g, ghee 2 tbsp, onions 1 pcs'],
    [om, 'mombar', 'Mombar', 'Sausage casings stuffed with herbed rice and fried crispy.', 150, 'Egyptian', 'dairy-free', 120, 4, 'none', 'mombar 500 g, rice 400 g, herbs 100 g, tomato sauce 200 ml'],
    [om, 'kebda', 'Kebda Eskandarani', 'Alexandria-style beef liver with garlic, chilli and peppers.', 95, 'Egyptian', 'high-protein,low-carb', 20, 2, 'none', 'liver 400 g, pepper 2 pcs, garlic 20 g, lemon 1 pcs'],
    [om, 'goulash', 'Goulash with Meat', 'Crispy phyllo pastry filled with spiced minced beef.', 125, 'Bakery', '', 60, 6, 'gluten,milk', 'phyllo 500 g, beef 400 g, ghee 100 g, milk 200 ml'],
    [om, 'omali', 'Om Ali', 'Warm bread pudding with milk, cream, nuts and raisins.', 75, 'Desserts', 'vegetarian', 35, 4, 'gluten,milk,nuts', 'puff pastry 300 g, milk 1 l, cream 200 ml, nuts 100 g, sugar 100 g'],
    [om, 'rozlaban', 'Roz Bel Laban', 'Creamy rice pudding with cinnamon.', 40, 'Desserts', 'vegetarian,gluten-free', 40, 6, 'milk', 'rice 200 g, milk 1 l, sugar 150 g'],
    [karim, 'shawarma', 'Beef Shawarma', 'Marinated beef shawarma in baladi bread with tahini and pickles.', 120, 'Oriental', 'high-protein', 25, 2, 'gluten,sesame', 'beef 400 g, bread 2 pcs, tahini 3 tbsp, onions 1 pcs'],
    [karim, 'chshawarma', 'Chicken Shawarma', 'Chicken shawarma wrap with garlic sauce and fries.', 100, 'Oriental', 'high-protein', 25, 2, 'gluten,eggs', 'chicken 400 g, bread 2 pcs, garlic 20 g, potatoes 2 pcs'],
    [karim, 'kofta', 'Grilled Kofta', 'Charcoal-grilled beef kofta with tahini, salad and bread.', 160, 'Oriental', 'high-protein', 30, 2, 'sesame,gluten', 'beef 500 g, onions 1 pcs, herbs 50 g, tahini 3 tbsp, bread 2 pcs'],
    [karim, 'kebab', 'Kebab Halla', 'Beef chunks slow-cooked with lots of onions.', 180, 'Oriental', 'high-protein,gluten-free', 90, 3, 'none', 'beef 700 g, onions 5 pcs, ghee 2 tbsp'],
    [karim, 'hawawshi', 'Hawawshi', 'Baladi bread stuffed with spiced minced beef and baked crispy.', 85, 'Oriental', '', 30, 2, 'gluten', 'bread 2 pcs, beef 300 g, onions 1 pcs, pepper 1 pcs'],
    [karim, 'sayadeya', 'Sayadeya', 'Fried fish over brown onion rice with tomato sauce.', 200, 'Seafood', 'high-protein,dairy-free', 60, 2, 'fish', 'fish 600 g, rice 300 g, onions 2 pcs, tomato sauce 200 ml'],
    [karim, 'kunafa', 'Kunafa', 'Crispy kunafa filled with cream and soaked in syrup.', 90, 'Desserts', 'vegetarian', 45, 6, 'gluten,milk,nuts', 'kunafa dough 500 g, cream 300 ml, ghee 150 g, sugar 200 g'],
    [karim, 'qatayef', 'Qatayef', 'Little pancakes filled with nuts, fried and dipped in syrup.', 70, 'Desserts', 'vegetarian', 40, 4, 'gluten,nuts,milk', 'qatayef 12 pcs, nuts 150 g, sugar 150 g, oil 500 ml'],
  ];
  for (const [cook, key, name, description, price, cuisine, diets, prepMinutes, portionsYield, allergens, lines] of more)
    add(cook, { key, name, description, price, cuisine, dietLabels: diets ? diets.split(',') : [], prepMinutes },
      { portionsYield, allergens: allergens.split(','), crossContact: '', lines: lines.split(', ').map(s => { const p = s.split(' '); return { ingredient: p.slice(0, -2).join(' '), qty: +p.at(-2), unit: p.at(-1) }; }) });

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
  const extra = [['fava beans', 40, 'kg'], ['herbs', 30, 'kg'], ['tahini', 160, 'kg'], ['eggs', 6, 'pcs'], ['bread', 2, 'pcs'], ['lemon', 3, 'pcs'], ['white beans', 70, 'kg'],
    ['okra', 60, 'kg'], ['potatoes', 4, 'pcs'], ['flour', 30, 'kg'], ['pigeon', 90, 'pcs'], ['freekeh', 80, 'kg'], ['mombar', 120, 'kg'], ['liver', 380, 'kg'], ['phyllo', 90, 'kg'],
    ['puff pastry', 120, 'kg'], ['nuts', 400, 'kg'], ['sugar', 35, 'kg'], ['fish', 260, 'kg'], ['kunafa dough', 80, 'kg'], ['qatayef', 3, 'pcs'], ['cream', 120, 'l'], ['milk', 40, 'l'],
    ['beef', 420, 'kg'], ['carrot', 2, 'pcs'], ['ghee', 300, 'kg'], ['eggplant', 8, 'pcs'], ['onions', 3, 'pcs'], ['oil', 90, 'l'], ['lentils', 60, 'kg']];
  for (const [cookId, list] of Object.entries(costs)) [...extra, ...list].forEach(([n, c, u]) => finance.costs.setUnitCost(cookId, n, c, u));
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
