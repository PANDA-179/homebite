// Port IMeal (PM2 Level 0): Catalog, Ingredient, Feedback and Finance services
const router = require('express').Router();
const { wrap } = require('../http');
const { auth, optional } = require('./auth');
const catalog = require('../services/catalog');
const ingredient = require('../services/ingredient');
const feedback = require('../services/feedback');
const finance = require('../services/finance');

const list = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => String(s).trim()).filter(Boolean);

// ---- Catalog Service: browse (FR-02, Marawan) ----
router.get('/options', wrap(() => ({ cuisines: catalog.CUISINES, diets: catalog.DIETS, areas: catalog.browse.getAreas(),
  units: ingredient.UNITS, allergens: ingredient.ALLERGENS, costUnits: finance.COST_UNITS })));
router.get('/meals', optional, wrap(req => catalog.browse.filterMeals(req.user ? req.user.id : null, {   // FR-02.1 to FR-02.4, FR-02.6
  q: req.query.q, cuisine: req.query.cuisine, min: req.query.min, max: req.query.max, area: req.query.area,
  diets: list(req.query.diets), hideAllergens: req.query.hideAllergens === '1' })
  .map(m => ({ ...m, rating: feedback.getMealRatings(m.id).average }))));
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
