# Stitch prompts for HomeBite

How to use: paste **Prompt 1** into Stitch first (it sets the style and makes the customer screens).
Then paste prompts 2, 3 and 4 in the same project, one at a time, so every screen keeps the same look.
Stitch exports HTML only (its images need a Google sign-in). The PNGs in `public/prototype/screens/` were rendered from `docs/stitch/*/code.html` with headless Chrome, broken images swapped for a drawn plate. Gallery: `/prototype/design.html`.

---

## Prompt 1: style + customer app (mobile)

```
Design a mobile food-ordering app called "HomeBite". It connects customers in Alamein, Egypt with verified home cooks who sell home-cooked meals. Feel: warm, friendly, modern food-delivery app, original design (do not copy any existing delivery brand).

STYLE (use on every screen):
- Primary colour terracotta #C8553D, soft orange accent #E9884F, warm paper background #FBF7F1, white cards #FFFFFF, soft fill #F3ECE2, lines #E6DACB, text #2A211C, muted text #6F6258, success green #4F7A3A, warning amber #9A6A12, error red #A33A2B.
- Logo: a round terracotta badge with a small smiling cook face, wordmark "HomeBite" in a classic serif.
- Headings bold rounded sans-serif, body clean sans-serif. Prices as "EGP 85".
- Cards with 20px rounded corners and soft shadows, pill-shaped tags, big round "+" add buttons.
- Food pictures: top-down plates of real Egyptian home food on warm backgrounds (Koshari, Molokhia with Chicken, Mixed Mahshi, Feteer Meshaltet, Basbousa), appetising, natural light.
- Bottom tab bar with 5 tabs: Home, Cart, Orders, Plans, Account (line icons, active tab terracotta).

SCREENS:
1. Home: terracotta gradient hero "Hungry, Nour?" with a search bar "Search Koshari, pasta, molokhia..." and an area dropdown "Alamein"; small stats "8 meals today · 2 home cooks · Cash on delivery". Below, a horizontal row of round cuisine chips (All, Egyptian, Oriental, Italian, Asian, Healthy, Desserts, Bakery, Seafood). Then "Top rated this week" as a horizontal carousel of meal cards, then "All meals" grid. Each meal card: big food photo, "✓ Verified cook" tag top-left, rating badge "★ 4.8" top-right, round "+" button bottom-right, meal name, cook name · cuisine, price and "25 min".
2. Meal details (Koshari, EGP 85, Om Ahmed's Kitchen): large photo, cuisine label, description, tags "vegan", "dairy free", ingredients, allergens "gluten", calories per portion, "Portions left" chips per day, next open time slots, a portion stepper (− 2 +) next to a wide button "Add to cart   EGP 170", a heart save button, reviews with stars.
3. Cook page (Om Ahmed's Kitchen): cover, "Verified cook" badge, rating, delivery areas, specialties, menu cards, customer reviews.
4. Cart: meal rows with steppers, Delivery / Pickup switch, area select, time-slot chips by day ("Tue 16 Dec · 12:00–14:00 · 4 left", one with "-20%" last-portions offer), note for the cook, order summary card (Meals EGP 170, Delivery fee EGP 20, Total EGP 190, "Cash on delivery"), button "Send order to the cook", plus a small "Repeat every week" weekday picker.
5. My orders: order cards with a 5-step progress tracker (Sent → Accepted → Cooking → Ready → Done) with the current step glowing, items, total, "Cancel order" or "Rate" / "Report a problem" buttons.
6. Rate a meal: bottom sheet with 5 big stars and a comment box.
7. Meal plans: household form (people, budget per week, diets, allergies), then a generated weekly plan as day cards with meals and a total, button "Order this plan".
8. Favorites: saved meals grid and saved cooks list.
9. Notifications: list with unread dot, type pill (order, allergy, offer) and time.
10. Account: profile, allergies chips (peanuts), saved addresses, password change, log out.
11. Login: warm illustration, email + password, "Forgot your password?", "Create an account", plus 4 demo account buttons (Customer, Home cook, Admin, Cook waiting for approval).
12. Create account: choose "I want to order" or "I want to cook", name, email, phone, password.
13. Reset password: email, then a 6-digit code screen, then new password.
```

---

## Prompt 2: home cook screens (mobile)

```
Using the same HomeBite style, make the HOME COOK side of the app. Cook: "Om Ahmed's Kitchen". Bottom tabs for cooks: Orders, Menu, Capacity, Report, Account.

1. Kitchen orders: tabs New / Accepted / Preparing / Ready / Done; order cards with customer name, items "2 × Koshari", slot time, delivery or pickup, buttons Accept / Reject, then "Start cooking", "Mark ready", "Completed".
2. Menu: list of the cook's meals with photo, price, published switch, "Edit recipe" and "Add meal" button.
3. Add / edit meal: name, description, cuisine, price, prep minutes, diet tags, photo upload.
4. Recipe and allergens: ingredients list editor, allergen checkboxes, cross-contact note, note "Changes to allergens are sent to an admin for approval".
5. Capacity: weekly calendar with time slots coloured open (green), full (amber), closed (red, struck through), last portions (terracotta), daily portion limits, working hours.
6. Costs: ingredient unit costs table and cost per portion vs price, profit margin chip.
7. Report: weekly sales bar chart (orders and profit), top meals, totals.
8. Delivery: pickup address, delivery areas with fees.
9. Verification: upload ID and kitchen photos, checklist, status "Waiting for admin" or "Verified" badge.
```

---

## Prompt 3: admin screens (desktop web)

```
Using the same HomeBite style, make the ADMIN web dashboard (desktop, 1440px wide, left sidebar: Overview, Cook checks, Allergen disclosures, Complaints, Reviews, Decision log).

1. Overview: stat cards (users, cooks, open complaints, pending checks), recent activity, button "Run scheduler".
2. Cook checks: table of cook applications (Salma, pending) with documents preview and Approve / Return buttons.
3. Allergen disclosures: meal + cook + changed allergens (Koshari, Om Ahmed, gluten), Approve / Return, note "Customers with this allergy will be alerted".
4. Complaints: list with customer, cook, order, text, status select (open, in progress, resolved).
5. Reviews: reported reviews with stars, text, Keep / Remove.
6. Decision log: table of every admin decision with date, item, decision, admin.
```

---

## Prompt 4: desktop customer home (optional)

```
Using the same HomeBite style, make the customer Home and Meal details screens for desktop web (1440px): top header with logo, links (Browse, Cart with badge, My orders, Meal plans, Favorites, Notifications, Account), wide terracotta hero with search and area select and three floating food plates on the right, cuisine chips row, "Top rated this week" carousel, 4-column meal grid, and a floating "3 · View cart · EGP 255" bar at the bottom centre.
```
