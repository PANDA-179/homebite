// INutritionData (required interface, Level 0): reference nutrition data, kcal per 100 g (or per piece).
// Used only by the Ingredient Service to estimate calories (FR-10.5).
const KCAL_100G = {
  rice: 130, pasta: 157, bread: 265, flour: 364, chicken: 239, beef: 250, meat: 250, lamb: 294, fish: 206,
  shrimp: 99, egg: 155, eggs: 155, milk: 42, cheese: 402, yogurt: 59, butter: 717, ghee: 900, oil: 884,
  'olive oil': 884, tomato: 18, tomatoes: 18, onion: 40, onions: 40, garlic: 149, potato: 77, potatoes: 77,
  carrot: 41, zucchini: 17, eggplant: 25, pepper: 20, lentils: 116, beans: 127, 'fava beans': 110,
  chickpeas: 164, molokhia: 34, spinach: 23, okra: 33, sugar: 387, honey: 304, nuts: 607, peanuts: 567,
  almonds: 579, vermicelli: 356, 'tomato sauce': 29, cream: 340, semolina: 360, coconut: 354, dates: 282
};
const PIECE_G = { egg: 50, eggs: 50, onion: 110, potato: 170, tomato: 120, carrot: 60, pepper: 120, zucchini: 200, eggplant: 300 };

// grams of an ingredient line, from its quantity and unit
function grams(name, qty, unit) {
  const n = String(name).toLowerCase();
  const q = Number(qty) || 0;
  switch (String(unit).toLowerCase()) {
    case 'kg': case 'l': return q * 1000;
    case 'g': case 'ml': return q;
    case 'cup': return q * 200;
    case 'tbsp': return q * 15;
    case 'pcs': case 'piece': return q * (PIECE_G[n] || 100);
    default: return q;
  }
}
function kcalPer100g(name) {
  const n = String(name).toLowerCase().trim();
  if (KCAL_100G[n] !== undefined) return KCAL_100G[n];
  const key = Object.keys(KCAL_100G).find(k => n.includes(k));
  return key ? KCAL_100G[key] : 100; // unknown ingredient: average value
}
module.exports = { grams, kcalPer100g };
