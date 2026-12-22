# Fernhill store

The web shop of Fernhill, at `www.fernhill.example`: furniture and things for
the home. Next.js 16 and SQLite. The database is in memory and filled at
start-up with sample data.

- Customers sign up, order, use coupons, ask for refunds and download their invoices.
- Anybody can follow a parcel with the order number printed on the slip.
- Product alerts are matched every night by `POST /api/cron/alerts`.
- The support team works under `/api/support` and reads the sales report.

```sh
npm install
npm run build
npm start
```

Sample accounts, all with the password `fernhill`: `support@fernhill.example`,
`customer1@mail.example` to `customer60@mail.example`.

| Variable | |
|---|---|
| `CRON_SECRET` | what the scheduler sends as a bearer token |
| `MAIL_URL` | the mail service; no mail is sent without it |
| `GUARD_MODE` | `block` or `monitor` (default) |
| `PENGESA_RULES` | JSON, the rules turned on by name |
