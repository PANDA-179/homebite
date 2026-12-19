// Port IMeal (PM2 Level 0): Catalog, Ingredient, Feedback and Finance services
const router = require('express').Router();
const { fail, wrap } = require('../http');
const { auth, optional } = require('./auth');
const catalog = require('../services/catalog');
const ingredient = require('../services/ingredient');
const feedback = require('../services/feedback');
const finance = require('../services/finance');

const list = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => String(s).trim()).filter(Boolean);

// ---- Catalog Service: browse (FR-02, Marawan) ----
const browseOptions = () => ({ cuisines: catalog.CUISINES, diets: catalog.DIETS, areas: catalog.browse.getAreas(),
  units: ingredient.UNITS, allergens: ingredient.ALLERGENS, costUnits: finance.COST_UNITS });
const searchMeals = (query, customerId = null) => catalog.browse.filterMeals(customerId, {
  q: query.q, cuisine: query.cuisine, min: query.min, max: query.max, area: query.area,
  diets: list(query.diets), hideAllergens: !!customerId })
  .map(m => ({ ...m, rating: feedback.getMealRatings(m.id).average }));

router.get('/options', wrap(browseOptions));
// Public catalog only. Never consult a session or share personalized allergen results.
router.get('/browse', wrap((req, res) => {
  if (req.query.hideAllergens === '1') fail(400, 'Use the signed-in meal search to hide allergens.');
  const result = { options: browseOptions(), meals: searchMeals(req.query) };
  res.set('Cache-Control', req.headers.authorization ? 'private, no-store' :
    'public, max-age=8, s-maxage=8, stale-while-revalidate=8');
  return result;
}));

// FR-02.6: an expired session must never silently disable the requested allergy filter.
const customer = auth('customer');
router.get('/meals', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  return req.query.hideAllergens === '1' ? customer(req, res, next) : next();
}, wrap(req => {
  const meals = searchMeals(req.query, req.user?.id);
  return req.query.includeOptions === '1' ? { options: browseOptions(), meals } : meals;
}));
router.get('/meals/:id', optional, wrap(req => ({ ...catalog.details.getMealDetails(req.params.id, req.user),  // FR-02.5
  ratings: feedback.getMealRatings(req.params.id) })));                                                     // FR-14.3
router.get('/cooks/:id', wrap(req => ({ ...catalog.menu.getCookProfile(req.params.id), menu: catalog.menu.getCookMenu(req.params.id),
  rating: feedback.getCookRating(req.params.id) })));

// ---- Catalog Service: the cook's menu (FR-05, Aly) ----
router.get('/my/profile', auth('cook'), wrap(req => catalog.menu.getCookProfile(req.user.id)));
router.put('/my/profile', auth('cook'), wrap(req => catalog.menu.createCookProfile(req.user.id, req.body)));      // FR-05.1
router.get('/my/meals', auth('cook'), wrap(req => catalog.menu.listMyMeals(req.user.id)));
router.post('/my/meals', auth('cook'), wrap(req => catalog.menu.addMeal(req.user.id, req.body)));                // FR-05.3
router.put('/my/meals/:id', auth('cook'), wrap(req => catalog.menu.editMeal(req.user.id, req.params.id, req.body))); // FR-05.4
router.put('/my/meals/:id/photo', auth('cook'), wrap(req => catalog.menu.uploadPhoto(req.user.id, req.params.id, req.body.image))); // FR-05.2
router.post('/my/meals/:id/publish', auth('cook'), wrap(req => catalog.menu.publishMeal(req.user.id, req.params.id)));
router.post('/my/meals/:id/unpublish', auth('cook'), wrap(req => catalog.menu.unpublishMeal(req.user.id, req.params.id))); // FR-05.5
router.post('/my/meals/:id/template', auth('cook'), wrap(req => catalog.menu.saveAsTemplate(req.user.id, req.params.id))); // FR-05.6
router.post('/my/templates/:id/use', auth('cook'), wrap(req => catalog.menu.addFromTemplate(req.user.id, req.params.id)));

// ---- Ingredient Service (FR-10 Loay, FR-19 Youssef) ----
router.get('/my/meals/:id/recipe', auth('cook'), wrap(req => ({ recipe: ingredient.getRecipe(req.params.id),
  nutrition: ingredient.getNutrition(req.params.id), changes: ingredient.getDisclosuresOfCook(req.user.id).filter(d => d.mealId === req.params.id) })));
router.put('/my/meals/:id/recipe', auth('cook'), wrap(req => ingredient.setRecipe(req.user.id, req.params.id, req.body)));   // FR-10.1 to FR-10.5, FR-19.1
router.get('/admin/disclosures', auth('admin'), wrap(() => ingredient.getPendingChanges()));                                // FR-19.2
router.post('/admin/disclosures/:id/approve', auth('admin'), wrap(req => ingredient.approveChange(req.params.id, req.user.id))); // FR-19.3, FR-19.6
router.post('/admin/disclosures/:id/return', auth('admin'), wrap(req => ingredient.returnChange(req.params.id, req.body.comment, req.user.id))); // FR-19.4
router.get('/admin/decisions', auth('admin'), wrap(() => ingredient.getDecisions()));                                      // FR-19.5

// ---- Feedback Service (FR-13, FR-14, Marawan) ----
router.get('/favorites', auth('customer'), wrap(req => feedback.listFavorites(req.user.id)));                         // FR-13.3
router.post('/favorites', auth('customer'), wrap(req => feedback.addFavorite(req.user.id, req.body.kind, req.body.refId))); // FR-13.1, FR-13.2
router.delete('/favorites/:id', auth('customer'), wrap(req => feedback.removeFavorite(req.user.id, req.params.id)));   // FR-13.4
router.post('/reviews', auth('customer'), wrap(req => feedback.rateMeal(req.user.id, req.body)));                     // FR-14.1, FR-14.2
router.get('/reviews/mine', auth('customer'), wrap(req => feedback.myReviews(req.user.id)));
router.post('/reviews/:id/report', auth(), wrap(req => feedback.reportReview(req.params.id)));
router.get('/admin/reviews', auth('admin'), wrap(() => feedback.getReported()));
router.put('/admin/reviews/:id', auth('admin'), wrap(req => feedback.hideReview(req.params.id, req.body.hidden !== false))); // FR-14.4

// ---- Finance Service (FR-08, FR-18, FR-20, Loay) ----
router.get('/my/costs', auth('cook'), wrap(req => finance.costs.listUnitCosts(req.user.id)));
router.put('/my/costs', auth('cook'), wrap(req => finance.costs.setUnitCost(req.user.id, req.body.ingredient, req.body.cost, req.body.unit))); // FR-18.1, FR-18.2, FR-18.4
router.get('/my/meals/:id/profit', auth('cook'), wrap(req => { catalog.menu.own(req.user.id, req.params.id); return finance.profits.getMealProfit(req.params.id); })); // FR-08.3 to FR-08.5, FR-18.3
router.put('/my/meals/:id/costs', auth('cook'), wrap(req => finance.costs.setMealCosts(req.user.id, req.params.id, req.body))); // FR-08.1, FR-08.2
router.get('/my/report', auth('cook'), wrap(req => finance.reports.getSalesReport(req.user.id, req.query.from, req.query.to))); // FR-20

module.exports = router;
