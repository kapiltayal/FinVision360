# Threat Model

## Project Overview

FinVision360 is a personal finance tracker for assets, liabilities, income, expenses, insurance, retirement goals, and estate planning. It includes an AI financial advisor, a configurable bank-rate scraper, and Plaid integration. The app uses a React/Vite frontend and Express/TypeScript backend, PostgreSQL via Drizzle, Supabase JWT authentication, and OpenAI/Plaid integrations.

The deployment information available to this scan identifies a public autoscale deployment. `server/index.ts` serves production routes and logs API response bodies to stdout. The Plaid client currently targets Plaid's sandbox environment (`server/routes.ts`), so the code reviewed does not establish access to real bank accounts.

## Assets

- **Personal financial records** — assets, liabilities, income, expenses, insurance, retirement settings, and estate data. These are sensitive personal and financial information.
- **Authentication and integration credentials** — Supabase service role keys, OpenAI credentials, Plaid client credentials, and per-item Plaid sandbox access tokens.
- **Contact and feedback submissions** — names, email addresses, and user-provided messages.
- **Administrator capabilities** — the `is_admin` flag grants access to bank-rate configuration and private feedback/contact records, and allows configuring URLs the server fetches.

## Trust Boundaries

- **Browser to API** — client requests cross an untrusted boundary. `requireAuth` validates Supabase bearer tokens server-side; object ownership must still be checked independently.
- **Authenticated user to administrator** — `requireAdmin` validates the Supabase identity and checks the local `is_admin` flag.
- **API to database** — the backend uses PostgreSQL through Drizzle and parameterized SQL. Response logging in `server/index.ts` creates a second copy of API-returned data in operational logs.
- **Server to external services** — the server calls Supabase, OpenAI, and Plaid. The current Plaid base URL is sandbox. The bank scraper performs outbound fetches to admin-configured URLs.

## Scan Anchors

- **Production entry points:** `server/index.ts` (startup and request/response logging), `server/routes.ts` (API endpoints), `server/auth.ts` (authentication and provisioning), `server/scraper.ts` (outbound fetches), `server/storage.ts` (database access).
- **Highest-risk areas:** request-body mass assignment in income/expense/insurance and recommendation-settings routes; raw response-body logging in `server/index.ts`; admin-configured scraper destinations.
- **Public surfaces:** `POST /api/contact`, `GET /api/config`, `POST /api/auth/provision`.
- **Admin surfaces:** `/api/bank-configs`, `/api/bank-rates`, `/api/feedback`, and `GET /api/contact`.
- **Dev-only:** `server/seed.ts` is only invoked outside production.

## Threat Categories

### Tampering and Broken Object-Level Authorization

Financial writes must bind ownership to the authenticated subject, not a client-supplied `userId`. Some create routes spread remaining request fields after the authenticated ID, and some update routes pass the entire body into storage updates. A supplied `userId` can override the current owner if the caller knows the target local UUID. Create/update data must be allowlisted and owner fields must not be mutable through client input.

### Information Disclosure

The API returns users' sensitive finance records only to authenticated users, but the production request logger also serializes full `/api` JSON response bodies to stdout. Logs therefore need a stricter data minimization boundary: production logs should include operational metadata, not financial or contact payloads. The public contact handler separately logs submitter details and should avoid writing PII to logs.

The Plaid integration currently uses Plaid's sandbox environment; production security assumptions must be revisited if the base URL changes to production. Access tokens and other integration credentials must never be returned in client responses or copied into logs.

### SSRF / Elevation of Privilege

Only administrators can create or trigger bank scraper configurations, but the scraper fetches admin-provided URLs and follows redirects without destination restrictions. Scraping must restrict destinations to approved public bank hosts, block private/link-local addresses, and validate redirect destinations to avoid turning the application host into a proxy to internal services.

### Spoofing

Protected routes validate Supabase bearer tokens through the Supabase Auth API. The unauthenticated provisioning endpoint verifies a supplied Supabase user ID before creating a local user record; it is not a substitute for authentication and should not be used to grant access based solely on a client-supplied ID.
