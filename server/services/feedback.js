// Feedback Service  ·  provides IFeedback  ·  requires IOrder  ·  port IMeal
// FR-13 Manage Favorites, FR-14 Manage Reviews (owner: Marawan Hazem El Serafy)
const store = require('../db/store');
const order = require('./order');
const { fail } = require('../http');

// ---- FR-13 Favorites ----
// FR-13.1 Save Favorite Meal · FR-13.2 Save Favorite Cook
function addFavorite(customerId, kind, refId) {
  if (!['meal', 'cook'].includes(kind)) fail(400, 'A favorite is a meal or a cook.');
  if (!store.get(kind === 'meal' ? 'meals' : 'users', refId)) fail(404, 'Not found');
  const old = store.findOne('favorites', f => f.customerId === customerId && f.kind === kind && f.refId === refId);
  return old || store.insert('favorites', { customerId, kind, refId }, 'fav').rec;
}
// FR-13.3 View Favorites
function listFavorites(customerId) {
  return store.find('favorites', f => f.customerId === customerId).map(f => {
    const m = f.kind === 'meal' ? store.get('meals', f.refId) : null;
    const c = f.kind === 'cook' ? (store.get('cooks', f.refId) || store.get('users', f.refId)) : null;
    return { ...f, name: m ? m.name : c ? (c.kitchenName || c.name) : '(removed)', price: m ? m.price : null, photo: m ? m.photo : '' };
  });
}
// FR-13.4 Remove Favorite
function removeFavorite(customerId, id) {
  const f = store.get('favorites', id);
  if (!f || f.customerId !== customerId) fail(404, 'Favorite not found');
  store.remove('favorites', id);
  return { ok: true };
}

// ---- FR-14 Reviews ----
// FR-14.1 Rate Meal (1-5 stars, from a completed order) · FR-14.2 Limit Reviews (one per customer per meal)
function rateMeal(customerId, { orderId, mealId, stars, text }) {
  const s = Number(stars);
  if (!Number.isInteger(s) || s < 1 || s > 5) fail(400, 'Choose 1 to 5 stars.');
  if (!order.hasCompletedMeal(customerId, orderId, mealId)) fail(403, 'You can review a meal only from your completed order.');
  if (store.findOne('reviews', r => r.customerId === customerId && r.mealId === mealId)) fail(409, 'You already reviewed this meal.');
  const o = order.getOrder(orderId);
  return store.insert('reviews', { customerId, mealId, cookId: o.cookId, orderId, stars: s, text: String(text || '').slice(0, 500), hidden: false, reported: false }, 'rev').rec;
}
function shown(r) { return r.hidden !== true; }
function withName(r) { return { ...r, customerName: (store.get('users', r.customerId) || {}).name || 'Customer' }; }
// FR-14.3 View Ratings (average and reviews on the meal and cook pages)
function getMealRatings(mealId) {
  const list = store.find('reviews', r => r.mealId === mealId && shown(r));
  return { average: avg(list), count: list.length, reviews: list.map(withName) };
}
function getCookRating(cookId) {
  const list = store.find('reviews', r => r.cookId === cookId && shown(r));
  return { average: avg(list), count: list.length, reviews: list.map(withName) };
}
const avg = list => (list.length ? Math.round(list.reduce((s, r) => s + Number(r.stars), 0) / list.length * 10) / 10 : 0);
function myReviews(customerId) { return store.find('reviews', r => r.customerId === customerId); }

function reportReview(reviewId) {
  if (!store.get('reviews', reviewId)) fail(404, 'Review not found');
  return store.update('reviews', reviewId, { reported: true }).rec;
}
// FR-14.4 Hide Review (admin, for a reported review)
function getReported() {
  // Hidden reviews stay in moderation until an admin restores them.
  return store.find('reviews', r => r.reported === true)
    .map(r => ({ ...withName(r), meal: (store.get('meals', r.mealId) || {}).name }));
}
function hideReview(reviewId, hidden = true) {
  if (!store.get('reviews', reviewId)) fail(404, 'Review not found');
  return store.update('reviews', reviewId, { hidden, reported: hidden ? true : false }).rec;
}

// IFeedback: used by FR-19.6
function getFansOfMeal(mealId) { return store.find('favorites', f => f.kind === 'meal' && f.refId === mealId).map(f => f.customerId); }

module.exports = { addFavorite, listFavorites, removeFavorite, rateMeal, getMealRatings, getCookRating, myReviews, reportReview, getReported, hideReview, getFansOfMeal };
