# EMI Loan System

![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS 3.4](https://img.shields.io/badge/Tailwind%20CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js 22 or newer](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)
![Neon PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)
![Vercel serverless API](https://img.shields.io/badge/Vercel-Serverless%20API-000000?logo=vercel&logoColor=white)
![31 of 31 tests passed](https://img.shields.io/badge/Tests-31%2F31%20Passed-16A34A)

**A loan outstanding statement and EMI schedule calculator, built with React, Vercel serverless functions and Neon PostgreSQL.**

Enter a loan's category, amount, tenure and start date. The app picks the interest rate for each month, builds the repayment schedule, and recalculates it when a payment is missed or changed. It is a calculation tool, not a lending system: it does not collect money or keep loan records.

> The rate comes from the rule, not from memory. Each month's interest uses the rate that applied on that date.

[**Open the live app**](https://emi-loan-system.vercel.app) (sign-in required; there is no public registration)

![Outstanding statement with balance chart and month-wise table](docs/images/outstanding-statement.png)

<details>
<summary><b>More screens</b></summary>

### Loan details and amortization chart
![Loan parameters and principal versus interest chart](docs/images/calculator.png)

### EMI scheduler
![Filters, bulk EMI revision and amortization ledger](docs/images/emi-schedule.png)

### Sign in
![Account and PIN sign-in](docs/images/sign-in.png)

</details>

*The screenshots show the app's default example: a ₹1,00,000 personal loan over 12 months from January 2025. They were taken on a local copy with a stand-in demo user, without a database.*

## Contents

- [Project overview](#project-overview)
- [Capabilities](#capabilities)
- [How the calculation works](#how-the-calculation-works)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Installation](#installation)
- [Run the application](#run-the-application)
- [Testing](#testing)
- [Configuration](#configuration)
- [Data and privacy](#data-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)

## Project overview

Working out what is still owed on an old loan is tedious by hand: the rate may have changed several times, some instalments may be missing, and the result has to be printed as a statement. This app does that work in one screen.

1. Sign in with your password, then your PIN (and an authenticator code if you turned it on).
2. Choose the loan category and enter the amount, tenure and dates.
3. Read the month-wise outstanding statement up to the current month.
4. Mark missed or changed payments and watch the balance update.
5. Print the statement or export it as PDF, Excel or CSV.

| Part | Technology |
| --- | --- |
| Website | React 19, Vite, Tailwind CSS |
| API | Node.js 22 serverless functions on Vercel |
| Database | Neon PostgreSQL (accounts, sessions, audit log) |
| Security | Argon2 hashing, HttpOnly session cookies, CSRF tokens, TOTP |
| Exports | jsPDF, a built-in Excel writer, CSV, browser print |

## Capabilities

- **Four loan categories:** house, education, daughter marriage and personal, with subcategories for house and education loans.
- **Rates by date**, or one fixed rate you type in.
- **Penal case:** a flat 11% instead of the normal rate.
- **Two views:** the outstanding statement and the EMI scheduler, which share the same data.
- **Payment status per month:** Paid, Pending, Overdue or No Payment.
- **EMI changes:** edit one month onwards, or apply a new EMI to all filtered months.
- **Extend tenure:** keep adding months until the loan is cleared.
- **Revised EMI:** work out a new instalment for the remaining balance.
- **Statements:** print or export, with customer details you enter at that moment.
- **Accounts:** password and PIN, optional authenticator app, session list, and account management for administrators.
- Light and dark themes.

## How the calculation works

### EMI

```
EMI = P × R × (1 + R)^N / ((1 + R)^N − 1)
```

`P` is the sanctioned amount, `R` is the yearly rate divided by 12 and by 100, and `N` is the number of months. Amounts are rounded to whole rupees. When the rate changes during the loan, the EMI is recalculated on the remaining balance and remaining months.

**Example:** ₹1,00,000 at 11% for 12 months gives an EMI of ₹8,838. In the first month ₹917 is interest and ₹7,921 repays principal.

### Interest rates

These are the rates written into [`src/utils/loanPolicy.js`](src/utils/loanPolicy.js) and [`src/utils/loanMath.js`](src/utils/loanMath.js).

| Category | Period | Rate |
| --- | --- | --- |
| House | 01-04-2006 to 30-06-2018 | 8.50% |
| House | 01-07-2018 to 30-06-2021 | 7.50% |
| House | 01-07-2021 to 31-12-2024 | 6.50% |
| House | 01-01-2025 onwards | 6.75% |
| Education | 30-06-2006 to 31-10-2010 | 9.50% |
| Education | 01-11-2010 to 31-03-2011 | 9.00% |
| Education | 01-04-2011 to 31-07-2026 | 8.50% |
| Education | 01-08-2026 onwards | 8.00% |
| Personal, daughter marriage | 01-04-2003 to 31-03-2006 | 13.00% |
| Personal, daughter marriage | 01-04-2006 onwards | 11.00% |

Two rules depend on the application date. From 01-08-2026, an education loan gets a fixed 8% and a house loan for an open plot gets a fixed 9%.

When more than one rule could apply, the first match wins:

1. Penal case (flat 11%)
2. Fixed rate typed by the user
3. The application-date rule above
4. The dated table above

### Missed payments

| Situation | What happens |
| --- | --- |
| Month is paid | Any interest due is taken first, then this month's interest, and the rest reduces the principal |
| Month is not paid | The balance stays the same and the month's interest is added to interest due |
| Payment is more than what is owed | The extra is shown as excess, not taken as principal |

Total outstanding is the principal balance plus the interest due.

## Architecture

```mermaid
flowchart LR
    U[Browser: React app] -->|HTTPS, session cookie| A[Vercel function: /api]
    A --> D[(Neon PostgreSQL)]
    C[Vercel Cron, daily] --> A
    U --> M[Loan calculation in the browser]
    M --> E[Print, PDF, Excel, CSV]
```

Loan figures are calculated in the browser and are not sent to the server. The server only handles sign-in, accounts and security records.

| Component | Responsibility |
| --- | --- |
| `src/utils/loanMath.js` | EMI, schedule, recalculation and outstanding history |
| `src/utils/loanPolicy.js` | Chooses the interest rate |
| `src/components/` | Form, charts, tables, sign-in and settings |
| `server/app.js` | API routes, origin check and security headers |
| `server/handlers/` | Sign-in, administration and cleanup |
| `server/lib/` | Sessions, hashing, rate limits, audit log and database access |

### Sign-in

```mermaid
flowchart TD
    A[Username or email and password] --> B[4-digit PIN]
    B --> C{Authenticator turned on?}
    C -->|Yes| D[6-digit code]
    C -->|No| E[Calculator]
    D --> E
    E -->|Lock, log out or 15 minutes idle| A
```

Repeated wrong PINs lock the account for a while: 1 minute after 5 failures, 5 minutes after 10, and 15 minutes after 15. The sign-in routes are also rate limited.

## Repository layout

```
api/index.js          Vercel entry point for the API
server/
  app.js              Routes
  handlers/           auth, admin, cron
  lib/                sessions, crypto, rate limits, database
  migrations/         Database schema
  scripts/            Migrate, check and create-admin commands
src/
  components/         Screens and widgets
  utils/              Loan maths, rate policy, exports
vercel.json           Rewrites, daily cleanup and security headers
```

## Installation

You need Node.js 22 or newer. To run sign-in you also need a [Neon](https://neon.tech) PostgreSQL database and the [Vercel CLI](https://vercel.com/docs/cli).

```bash
git clone https://github.com/lokeshwarsura/emi-loan-system.git
cd emi-loan-system
npm install
```

## Run the application

`npm run dev` starts only the website. It has no API, so you cannot get past the sign-in screen. The steps below run both. They are taken from the code and have not been tried end to end with a database.

1. Create `.env.local` with at least these values (see [Configuration](#configuration)). Use a development database, not your live one.

   ```bash
   DATABASE_URL=postgresql://...neon.tech/...?sslmode=require
   DATA_ENCRYPTION_KEY=<32 random bytes, base64>
   APP_ORIGIN=http://localhost:3000
   ALLOW_INSECURE_LOCAL_COOKIES=true
   ```

2. Create the tables.

   ```bash
   node --env-file=.env.local server/scripts/migrate.js
   ```

3. Create the first administrator. The command asks for a username, email, password and PIN.

   ```bash
   npm run admin:create-user
   ```

4. Start the website and API together.

   ```bash
   vercel dev
   ```

| Command | What it does |
| --- | --- |
| `npm run dev` | Website only |
| `npm run build` | Production build |
| `npm run lint` | Code checks |
| `npm test` | Tests |
| `npm run db:check` | Database check |

A password needs at least 12 characters. Below 16 characters it must also mix three of: lowercase, uppercase, numbers and symbols.

## Testing

```bash
npm test
```

On 1 January 2027, all 31 tests passed, `npm run lint` reported nothing and `npm run build` succeeded.

The tests cover the database cleanup and the production administrator script. **They do not check the EMI, interest-rate or missed-payment calculations**, or the sign-in routes. Check important figures by hand.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon connection string |
| `DATA_ENCRYPTION_KEY` | 32 bytes in base64, used to encrypt authenticator secrets |
| `APP_ORIGIN` | Address of the website |
| `ADDITIONAL_ALLOWED_ORIGINS` | Other allowed addresses, separated by commas |
| `SESSION_IDLE_MINUTES` | Idle timeout on the server (default 30) |
| `SESSION_ABSOLUTE_HOURS` | Longest session (default 2) |
| `ALLOW_INSECURE_LOCAL_COOKIES` | `true` for local HTTP only |
| `ADMIN_BOOTSTRAP_SECRET` | Optional, for creating the first account through the API (32 characters or more) |
| `CRON_SECRET` | Protects the daily cleanup (32 characters or more) |
| `AUDIT_LOG_RETENTION_DAYS` | 30 or more to delete old audit records; otherwise all are kept |

Keep real values in Vercel's settings or in `.env.local`, which Git ignores. Changing `DATA_ENCRYPTION_KEY` makes existing authenticator setups unreadable.

## Data and privacy

- Loan details, payment statuses and EMI edits live only in the open page. **Reloading or closing it clears them**, so export what you need.
- Customer details typed for a statement are used for that printout or file and are not saved.
- The database stores accounts, sessions, rate-limit counters and a security audit log.
- Passwords and PINs are stored as Argon2 hashes.
- The only thing kept in the browser's local storage is the theme choice.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| "Authentication service unavailable" when running locally | Use `vercel dev`, not `npm run dev` |
| "Authentication service is not fully configured" | `DATABASE_URL` and `DATA_ENCRYPTION_KEY` |
| "Origin is not permitted" | `APP_ORIGIN` must match the address in the browser |
| Signed out straight after signing in locally | Set `ALLOW_INSECURE_LOCAL_COOKIES=true` |
| Admin script rejects the database | It accepts only a Neon address with `sslmode=require` |
| "Too many failed attempts" | Wait for the lock to end |

## Limitations

- Results depend on the rate tables in the code. They are not updated automatically, and you should confirm them against your lender's current circular.
- Figures are rounded to whole rupees and may differ slightly from a bank's statement.
- Loan data is not saved between visits.
- The loan calculations have no automated tests.
- This is not financial advice or an official loan statement.

No license file is included, so the code is not licensed for reuse.
