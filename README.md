# SITARAZ Clothing

A MERN storefront and staff application for a Pakistani clothing retailer. React and React Router render the shop and administration screens. Express on Node.js provides the API and serves the production build. MongoDB stores customers, carts, product variants, orders, inventory movements, content and audit history. All monetary amounts in the API and database are integer paisa.

## Deploy on Vercel

Import the GitHub repository as **one Vercel project**. Use the repository root (`.`) and the **Vite** preset. The checked-in configuration builds React with `npm run build`, serves static files from `dist`, and sends API requests and page deep links to the Node.js function in `api/store.js`.

**Required project environment variable**

```dotenv
MONGODB_URI=mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/sitaraz
```

Set this as a server-side **Production** variable and deploy. Use a separate database URI if enabling Preview deployments. Keep Vercel's automatic system environment variables enabled. The application uses the deployment domain for same-origin requests and the project domain for production links. You can set `PUBLIC_ORIGIN` to override the canonical domain. Atlas must allow the function's network access.

Visit `/api/health` to check database initialization and `/api/bootstrap` to check storefront configuration. To populate an empty storefront with eight photographed sample designs, run `npm run seed:catalog` against its Atlas URI. The command records opening stock by SKU and can be repeated without resetting counts or overwriting edits. Shoppers can browse and save these designs. Live checkout accepts only real merchandise. Use the administrator setup below to publish products and enable checkout.

**Optional services**

- Connect a **public Vercel Blob store** for admin photo uploads. The integration supplies `BLOB_READ_WRITE_TOKEN`. Uploads through the function are limited to 4 MiB per image. Existing HTTPS image URLs work independently. Copy any media from an older server's upload volume to durable hosting and update its product URLs before switching traffic.
- To run scheduled reservation expiry and queued email retries, set a random `CRON_SECRET` of at least 16 characters. The included Vercel Cron runs daily at 01:00 UTC. For shorter expiry or email delivery intervals, change `crons[0].schedule` to the required cadence on a plan that supports it. Email delivery also needs SMTP configuration.

## Run locally

Install Node.js 22.13 or newer and run the following commands in this folder.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. With no Atlas URI, development starts a real, single-node MongoDB replica set on loopback and keeps its files under `.local/mongo`. Set `MONGOD_BINARY` to a compatible local mongod executable or allow the development helper to download one. Eight sample products, generated campaign images and demo COD checkout are available in the development catalog.

To use the local database when an Atlas URI is configured, run `npm run dev:local`. When promoting an account in that local preview, append `--local` to the administrator command.

### Connect Atlas

If the system DNS resolver fails to return Atlas SRV records, set `MONGODB_DNS_SERVER` to an approved recursive DNS server in the local environment. This setting applies inside the Node process.

Copy `.env.example` to `.env` and set `MONGODB_URI` to your authenticated cluster URI with the application database name. The account needs read/write and index creation access to the application database. Atlas network access must permit the application host.

Set `MONGODB_DEV_DB=sitaraz_preview` to use a dedicated Atlas development database with sample merchandise. Its name must end in `_preview`, `_demo` or `_dev`. Production always selects the database in `MONGODB_URI`. Production displays explicitly installed catalog samples and excludes demonstration merchandise from checkout. To extend an existing demo database, use `npm run seed:catalog -- --preview`. Keep the live and development databases separate.

`.env`, runtime data, uploads, screenshots and local connection details are excluded from Git. Keep merchant keys and the database password in your deployment secret store.

### Create the first administrator

Register your own account in the shop and sign in to verify it. From a trusted terminal using the same database, replace the example email with that account’s address.

```sh
npm run admin -- --email you@example.com
```

Refresh the account page and open **Store administration**, or visit **/admin**. To create a new account from the CLI, provide a unique 12–72 byte password through the `ADMIN_PASSWORD` environment variable and run the command with `--name` and `--email`. Clear the variable afterward. Each role assignment is audited.

## Store operations

- **Products** manages draft or published items, variant SKUs, fabric, collections, pricing, photographs, care instructions, weight, cost and SEO copy. Duplicate an item to start a new design. Bulk publish or archive selected products. JSON import/export round-trips variants and image lists. Product edits preserve existing stock counts.
- **Inventory** shows physical, reserved, damaged and available stock by SKU. Record receipts, damage or counted differences with a note. Available units equal physical stock minus damaged and reserved units.
- **Orders** supports search, fulfillment, payment recording, customer requests, courier tracking, printing invoices and packing slips, and CSV export. Shipping consumes reserved units. Cancellation releases them. A full return restores shipped stock. For a delivered same-product size or colour exchange, staff confirm the item was received and select the replacement variant. This creates a linked zero-charge order and inventory audit entries.
- **Customers** shows account history, order value, addresses, notes, segments and contact-form messages. Guest details are available on the relevant order.
- **Marketing** manages percent, fixed-amount and free-shipping coupons with restrictions, expiry and usage caps. Newsletter subscriptions require a submission and are exportable.
- **Store content** manages campaign images, navigation tiles, enabled homepage sections, policies, shop contact details, checkout options, shipping thresholds and tax rates. Upload images under Products and reuse the returned media URL. The category, layout and delivery-rule editors accept JSON. For shipping rules, the first matching province, city and maximum weight wins. Blank location fields and a zero weight limit match all. Supply actual published store policies and merchandise before launch.
- **Staff & audit** assigns roles and changes their permitted modules. Express checks each staff endpoint. Only a super administrator changes role permissions or assignments.
- **Reports** calculates paid sales, discounts, refunds, taxes, shipping, inventory value and product/category performance. Reporting dates use Asia/Karachi. Gross profit relies on the costs entered for each product. The date filter groups by order creation date.

## Checkout and integrations

Guest and signed-in checkout share server-side pricing. Checkout writes the order snapshot, stock reservations, coupon use and cart removal in one database transaction. An idempotency key scoped to the session or account makes checkout safe to retry. Guest tracking requires the order reference and the phone number used at checkout. Guest carts merge by SKU at sign-in, capped to current stock. A configured unpaid reservation expiry releases abandoned stock.

**Cash on Delivery and bank transfer.** Enable the desired methods in Store content. Enter the actual transfer instructions for bank payments. Staff record cleared funds, external refunds and their amounts after reconciliation.

**Hosted Safepay checkout.** Configure the following server-side variables, enable Safepay under Store content, and register `POST /api/payments/safepay/webhook` with the merchant account. Use `sandbox` for a development merchant and `production` for live checkout. Use a merchant account with access to the Safepay v1 tracker and hosted checkout flow.

- `PUBLIC_ORIGIN` is the HTTPS storefront origin, without a trailing slash.
- `SAFEPAY_ENV`, `SAFEPAY_API_KEY` and `SAFEPAY_WEBHOOK_SECRET` select and authenticate the merchant setup.
- The confirmation screen opens hosted checkout. The server binds one tracker to the order, verifies the signed payment event, currency and amount, and handles repeat notifications idempotently. Browser redirects never mark orders paid.
- Confirm merchant acceptance, a sandbox payment, webhook delivery and cancellation with the provider before enabling live payments. Direct JazzCash and Easypaisa merchant APIs are not implemented. The hosted provider determines which instruments an approved merchant can accept.

The implementation follows the hosted checkout contract documented by the [Safepay Node SDK](https://github.com/getsafepay/safepay-node).

**Email.** Configure `SMTP_URL`, `MAIL_FROM` and `PUBLIC_ORIGIN` for password resets. Reset links expire in 30 minutes. Changing a password revokes existing sessions. Configured live order and fulfillment emails are enqueued in the same transaction as the order change and retried by the server. Demo orders do not send mail. Failed deliveries after ten attempts remain in the notices collection for investigation.

**Courier.** Staff can enter any contracted courier and tracking reference manually. Automated booking accepts a store-operated HTTPS adapter at `COURIER_API_URL`, authenticated with `COURIER_API_TOKEN`. It must honor the order reference in the `Idempotency-Key` header. The request body contains `reference`, `recipient`, `currency`, `collectPaisa` and `items`. Return JSON with nonempty `courier` and `tracking` strings. A packed live order then offers **Book courier**. Provider-specific TCS, Leopards, M&P and PostEx adapters require a merchant agreement and implementation against its contracted API.

## API overview

Same-origin JSON endpoints under `/api` use an opaque, HttpOnly session cookie. Production cookies require HTTPS. Errors return a descriptive `error` string. Staff image uploads accept a binary JPEG, PNG or WebP body up to 5 MB.

| Method and path                                                | Purpose                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| GET /bootstrap                                                 | Public catalog, public configuration, current account, cart and wishlist |
| POST /auth/register, /auth/login, /auth/logout                 | Account sessions                                                         |
| POST /auth/forgot, /auth/reset                                 | Email password reset                                                     |
| PATCH /auth/profile                                            | Profile and saved addresses                                              |
| PUT /cart, /wishlist                                           | Save quantities or wishlist membership                                   |
| POST /quote                                                    | Server-calculated product, delivery, discount and tax amounts            |
| POST /orders                                                   | Create or retrieve an idempotent order                                   |
| GET /orders                                                    | Signed-in customer order history                                         |
| POST /track                                                    | Guest order tracking                                                     |
| POST /orders/:ref/requests                                     | Customer cancellation or exchange request                                |
| POST /payments/:ref/start                                      | Start or resume the owner's hosted payment                               |
| POST /payments/safepay/webhook                                 | Verify a merchant payment event                                          |
| GET or POST /reviews/:id                                       | Read reviews or review a delivered purchase                              |
| POST /contact, /newsletter                                     | Support message or newsletter enrollment                                 |
| /admin/products, /admin/media, /admin/inventory                | Catalog, image and stock operations                                      |
| /admin/orders, /admin/customers, /admin/messages               | Fulfillment, exchanges and customer support                              |
| /admin/coupons, /admin/subscribers, /admin/settings            | Marketing and content                                                    |
| /admin/reports, /admin/staff, /admin/permissions, /admin/audit | Reporting and staff administration                                       |

## Verify

```sh
npm test
npm run build
npm run test:browser
npm audit --omit=dev
```

The API and browser suites use separate disposable replica sets. Browser tests use installed Edge on Windows, a Chromium executable specified by `BROWSER_PATH`, or the Playwright Chromium installation. Run `npx playwright install chromium` if needed. Browser checks cover catalog filtering, variant validation, bag updates, guest checkout, tracking, account registration, staff order changes and layouts from 320 to 1440 pixels. Screenshots go to the ignored `test-results` directory. Live provider acceptance, field Core Web Vitals and independent WCAG certification require a deployed store.

## Self-hosting, backups and restoration

Build once and run Express behind an HTTPS reverse proxy, or use the supplied Compose service with an external Atlas database. Keep the proxy as the only public entry point. The container binds to loopback on the host, and its named upload volume persists across application rebuilds.

1. Set the deployed environment to `NODE_ENV=production`, `MONGODB_URI` and `PUBLIC_ORIGIN`. Configure `TRUST_PROXY=1` only behind the single trusted proxy.
2. Run `npm ci`, `npm run build`, `npm run migrate` and `npm start`. With Compose, run `docker compose build`, `docker compose run --rm store npm run migrate` and `docker compose up -d`.
3. Route HTTPS to the Express port. Enable a scheduled Atlas snapshot policy and periodic restore tests. Back up the upload volume alongside database snapshots or use stable HTTPS media URLs from your own CDN.
4. Run the administrator command against the production database, load the live catalog, configure shipping and publish the store policies. Enable only accepted payment and notification channels.
5. For a release, snapshot first, retain the previous application image, and apply versioned migrations. The initial migration adds missing product weights and indexes. Rolling back the app image preserves these additive fields. Restore a matching database and upload snapshot into a separate environment when a data rollback is necessary. Verify order counts, stock balances, media and staff access before redirecting traffic.

The supplied SVG informed the storefront layout. The SITARAZ logo comes from the supplied JPEG. The built-in image generator created the terracotta courtyard campaign and eight catalog photographs featuring sage, ivory, terracotta, indigo, dusty rose, midnight navy, marigold and dusty teal designs. The optimized files are in `public/media`.
