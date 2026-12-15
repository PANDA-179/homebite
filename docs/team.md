# Team guide: branches, commits and the demo

The bonus needs one branch per member with that member's own commits. Each of you works on your
own branch, from your own GitHub account, in your own files only.

## Once

```bash
git clone <repo url>
cd homebite
npm install
npm run seed
git switch -c <your branch>      # marawan, mohamed, aly, loay or youssef
```

## Each change

```bash
npm start                        # check your pages at http://localhost:3000
git add <your files>
git commit -m "FR-xx: what you changed"
git push -u origin <your branch>
```

Then open a pull request from your branch into `main` on GitHub. The Product Owner merges it.

## Your task

Each task is small, and it stays inside your own file, so nobody touches someone else's code.

| Member | Branch | File | Task |
|---|---|---|---|
| Marawan | `marawan` | `public/js/pages/browse.js` | FR-02: add a "Sort by" list on the home page (price low to high, best rated). |
| Mohamed | `mohamed` | `public/js/pages/orders.js` | FR-15: add an "Unread only" switch on the notifications page. |
| Aly | `aly` | `public/js/pages/kitchen.js` | FR-07: add a "Print today's orders" button on the kitchen orders page (`window.print()`). |
| Loay | `loay` | `public/js/pages/finance.js` | FR-20: add "Download as CSV" on the sales report (weekly rows: week, orders, sales, profit). |
| Youssef | `youssef` | `public/js/pages/admin.js` | FR-12: add a search box above the users table (name or email). |

## Demo video (each member records their own part)

Show, in this order:
1. Log in as your user type (the login page has quick buttons). Every user type must log in at least once in the video.
2. Open each of your pages and use them (your FR numbers are on the tag at the top of each page).
3. Open your service file in `server/services/` and explain one function: what comes in, what it checks, what it saves.
4. Show the database change: open the Google Sheet tab for your data, do the action on the site, and show the new or changed row.

| Member | Log in as | Pages | Service file | Sheet tab to show |
|---|---|---|---|---|
| Marawan | customer | Register, login, reset password, account, browse, meal, cook page, favorites, rate an order | `user.js`, `catalog.js`, `feedback.js` | users, favorites, reviews |
| Mohamed | customer | Cart, checkout, my orders, meal plans, repeat orders, notifications | `order.js`, `planning.js`, `notification.js` | orders, plans, recurring, notifications |
| Aly | cook (Om Ahmed) | Kitchen orders (accept, preparing, ready, done), menu, capacity calendar | `capacity.js`, `catalog.js` (menu part) | slots, meals, dailyPortions |
| Loay | cook (Om Ahmed) | Recipe and allergens, costs and profit, sales report | `ingredient.js`, `finance.js` | recipes, ingredientCosts, disclosures |
| Youssef | cook (Salma), then admin | Verification, delivery settings, admin overview, cook checks, disclosures, complaints, reviews, decision log | `verification.js`, `delivery.js`, `complaint.js` | applications, deliverySettings, complaints, decisions |

Before recording, run `npm run seed` (with the server stopped) so everyone starts from the same data.
