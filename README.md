# HomeBite

Home-cooked meals from verified home cooks near you, with meal plans for the whole household.
CSE251 Software Engineering, Alamein International University. Bonus project, built from our PM2 design.

| Link | |
|---|---|
| Live site | https://homebite-henna.vercel.app |
| Demo video | _add after recording_ |
| Clickable prototype | https://homebite-henna.vercel.app/prototype/ (30 linked screens, low-fi) |
| Hi-fi screens | https://homebite-henna.vercel.app/prototype/design.html (30 screens designed in Google Stitch, PNGs in `public/prototype/screens/`, source HTML in `docs/stitch/`) |

## Team

| Member | Role | Owns |
|---|---|---|
| Marawan Hazem El Serafy | Product Owner | FR-01 Accounts, FR-02 Browse Meals, FR-13 Favorites, FR-14 Ratings and Reviews |
| Mohamed Salama | Scrum Master | FR-03 Meal Planning, FR-04 Place Order, FR-09 Recurring Orders, FR-15 Notifications |
| Aly Aldein Hassan | Developer | FR-05 Menu, FR-06 Cooking Capacity, FR-07 Handle Orders, FR-16 Availability Calendar |
| Loay Ashraf Elbezry | Developer | FR-08 Meal Profit, FR-10 Ingredients and Allergens, FR-18 Ingredient Costs, FR-20 Sales Report |
| Youssef Islam Elsayeh | Developer | FR-11 Cook Verification, FR-12 Complaints, FR-17 Delivery and Pickup, FR-19 Disclosure Review |

Every page shows a small tag with its FR numbers and owner, for example `FR-07 · Aly`.

## How to run

You need Node.js 22 or newer.

```bash
npm install
npm run seed     # fills the database with demo cooks, meals, slots and orders
npm start        # http://localhost:3000
```

Without a `.env` file the data is kept in `data/db.json`. To use Google Sheets, see below.
Run `npm run seed` again at any time to go back to clean demo data. Stop the server first.

Run `npm test` for the login, session, catalog, cart and calendar regression tests. They use local fixtures.

### Demo accounts

All passwords are `homebite123`. The login page has quick buttons for the customer, the cooks Om Ahmed and Salma, and the admin.

| Who | Email | Shows |
|---|---|---|
| Customer | customer@homebite.test | browse, cart, checkout, orders, meal plans, repeat orders, reviews, complaints (allergic to peanuts) |
| Customer | omar@homebite.test | a second customer, wrote the reported review |
| Cook (verified) | omahmed@homebite.test | kitchen orders, menu, capacity, recipe, costs, report, delivery |
| Cook (verified) | karim@homebite.test | a second kitchen |
| Cook (waiting) | salma@homebite.test | sent her documents, waits for an admin to approve her |
| Admin | admin@homebite.test | users, cook checks, disclosures, complaints, reviews, decision log |

The password-reset page shows the reset code on screen, because the demo does not send real SMS or email.

## Database on Google Sheets

Every table is one tab of the sheet and every record is one row, so a change made by hand in the sheet
shows on the website after a few seconds, and every change made on the website appears in the sheet.

1. Create an empty Google Sheet.
2. **Extensions → Apps Script**. Replace the code with [`sheets/Code.gs`](sheets/Code.gs) and save.
3. **Project Settings → Script properties → Add**: `TOKEN` = any long secret text.
4. **Deploy → New deployment → Web app**. Execute as: *Me*. Who has access: *Anyone*. Copy the web app URL.
5. Copy `.env.example` to `.env` and set `SHEETS_URL` (the URL) and `SHEETS_TOKEN` (the same secret).
6. `npm run seed`, then `npm start`. The health check `GET /api/health` answers `{"db":"google-sheets"}`.

The secret stays in `.env` and in the hosting settings, never in the code.

## How the code follows the PM2 design

The three ports of the Level 0 C4 diagram are the three API routers. Each Level 1 service is one file.

| Port (PM2 Level 0) | Router | Services (PM2 Level 1) |
|---|---|---|
| IAccount | `server/ports/account.js` → `/api/account` | User, Verification, Notification, Complaint |
| IMeal | `server/ports/meal.js` → `/api/meal` | Catalog, Ingredient, Feedback, Finance |
| IOrdering | `server/ports/ordering.js` → `/api/ordering` | Meal Planning, Order, Capacity, Delivery |

- `server/services/*.js`: one file per service, with the manager classes from the PM2 class diagrams
  (for example `CalendarManager` in `capacity.js`).
- `server/external/*.js`: the outside systems IMaps, IMessaging and INutritionData (simple stand-ins).
- `server/db/store.js`: the database (Google Sheets or the local file). `server/db/seed.js`: demo data.
- `server/ports/auth.js`: login tokens and which actor (customer, cook, admin) may call each route.
- `public/`: the website. One page file per owner in `public/js/pages/`; no build step.

| Pages | File | Owner |
|---|---|---|
| Login, register, reset password, my account | `public/js/pages/account.js` | Marawan |
| Browse, meal details, cook page, favorites | `public/js/pages/browse.js` | Marawan |
| Cart and checkout, my orders, meal plans, notifications | `public/js/pages/orders.js` | Mohamed |
| Kitchen orders, menu, capacity calendar | `public/js/pages/kitchen.js` | Aly |
| Recipe and allergens, costs and profit, sales report | `public/js/pages/finance.js` | Loay |
| Verification, delivery settings, all admin pages | `public/js/pages/admin.js` | Youssef |

## Git branches

`main` holds the full project. Each member works on their own branch (`marawan`, `mohamed`, `aly`,
`loay`, `youssef`) on the files in the tables above, and merges into `main` with a pull request.

## Deployment

The app runs free on Vercel (no card needed). On vercel.com choose **Add New → Project**, import this repo
and press **Deploy**; `vercel.json` holds the settings. Vercel serves the website in `public/` directly, and
every `/api/...` request goes to one serverless function, `api/index.js`, which runs the same Express app
as `npm start`.

Add the environment variables `SHEETS_URL` and `SHEETS_TOKEN` (Project → Settings → Environment Variables,
then redeploy) so the data lives in the Google Sheet. On Vercel every answer waits until the change is saved
in the sheet. The server refreshes each tab after eight seconds by default. Login reads the users tab, and the
public catalog returns meal cards and filters together. The public catalog can be cached for eight seconds
and served for up to eight more during revalidation. Personalized responses bypass shared caching.

Sessions expire after seven days. For a dedicated signing key, set `SESSION_SECRET` to the same long random
value on every server. Existing deployments derive a signing key from `SHEETS_TOKEN` when this setting is absent.
Changing the key signs everyone out. Logging out revokes that browser session. A password reset or
suspension invalidates all sessions for that account. Other running instances see changes on their next
users-tab refresh. Without Sheets, each Vercel instance has a separate temporary demo database. Local
development without either secret also starts with a fresh signing key after a restart.
