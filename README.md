# HIMS · local development foundation

This repository contains the first eight stages of a hospital information management assessment. Use fictional data only. The application is for evaluation and must never be used for clinical decisions.

Open the [dashboard](http://127.0.0.1:5173/dashboard) to explore the staff workspace. The [system status](http://127.0.0.1:5173/status) page checks the React app, Express API and database every minute and when you press Refresh. [Swagger UI](http://127.0.0.1:4000/api/v1/docs/) documents the API.

## Sign-in and private evaluation instructions

Open [staff login](http://127.0.0.1:5173/login). Run the setup command below once per machine, including when upgrading from the interface preview. It preserves the existing PostgreSQL password and generates a private `DEMO-LOGINS.md` next to the active `.env`. On the protected Windows setup that file is in `%LOCALAPPDATA%\HIMS-dev`. Use the account row for the role you want to test. Keep both files private. Never include them in a public repository, screen recording or image.

Each role has a distinct generated demo password. Reseeding preserves existing roles, account status and password changes. The private instructions contain the initial credentials only. If changed, use the current password or ask a different administrator to reset it. Test suites assume the original seeded identities and passwords in an isolated local demo database.

| Role      | Access in this stage                                                       | Permissions reserved for upcoming workflows                             |
| --------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ADMIN     | Staff, patients, doctors, OPD, consultations, IPD, billing and settings    | All administration, hospital operations and audited discharge overrides |
| RECEPTION | Patients, appointments, doctor directory, invoices and transfer submission | Further front-desk workflows                                            |
| DOCTOR    | Assigned visits, consultation drafts, completion and printable summaries   | Future clinical workflows                                               |
| NURSE     | Inpatients, bed allocation and cleaning                                    | Inpatient assistance                                                    |
| BILLING   | Invoices, UPI submissions, verification, payment history and receipts      | Financial reporting                                                     |
| LAB       | Account and empty workspace only                                           | No lab record access until a lab module exists                          |

All roles can sign out and change their own password. Hospital access is fixed on the server using `HOSPITAL_SLUG` (default `demo`). The server reads the staff role and active flag for every protected request and returns the allowed permissions for page navigation. Public endpoints include system health and API documentation. A doctor account without a linked profile has an empty assigned list. The seed links the demo doctor. Admin can select an unlinked doctor account when creating a new profile.

- `/users` supports search, creation, role changes, deactivation, reactivation and administrator-confirmed password resets. Self-administration is blocked. A temporary password is shown once. Share it privately. The recipient must replace it via `/change-password` before using other protected endpoints.
- The dashboard retains clearly labeled fictional preview data. The Doctors and Appointments pages read the database. Unfinished modules and notifications retain placeholders.
- Sessions expire after eight hours. PostgreSQL stores a digest of the random session ID. The browser uses an HttpOnly, SameSite=Strict cookie. Mutations require JSON and the `X-HIMS-Request` header set to `1`. Authenticated writes additionally require `X-CSRF-Token` from the current session. See Swagger for endpoint details. Sign-out revokes the current session. Password, role and activation changes revoke all sessions for that account.
- Authentication attempts, denied permissions, staff administration and password changes write to `AuditLog`. Failed sign-in limits are in memory per API process and IP. Use a shared limiter and configure trusted proxies explicitly before scaling out.
- For production, exclude the demo seed and local Compose configuration. Set `NODE_ENV=production`, an HTTPS `APP_ORIGIN` and the appropriate tenant slug. Production requires Secure cookies and rejects unchanged demo passwords. Provision separate staff accounts, remove demo accounts and data, rotate secrets and review deployment security before any real use.

Press Ctrl+K or Cmd+K for page search. Use the arrow keys and Enter to navigate results, and Escape to dismiss an overlay. The desktop sidebar remembers its collapsed state on this browser. Below 1024px the menu opens as a drawer.

The navigation registry lives in `frontend/src/navigation.ts`. Shared components under `frontend/src/components` use Tailwind, Radix primitives and the shadcn/ui component pattern. `ui.tsx` provides buttons, fields, date and time controls, selects, cards, badges, alerts, skeletons, empty states, tabs, forms and pagination. `patterns.tsx` provides the page header, filter bar and typed data table. `overlays.tsx` provides dialogs, drawers, confirmations and toast feedback.

## Patient management

1. Sign in as Admin or Reception and open [Patients](http://127.0.0.1:5173/patients). Search by name, phone or UHID. Try `DEMO-001`, change the gender or status filter and page through results.
2. Select **Register patient**. Enter a fictional full name, birth date, gender and phone. Phone numbers take 7 to 15 digits. Address, emergency contact name and contact phone are optional. The form calculates age from the birth date.
3. Save and check the new profile. Refresh to verify persistence. Edit a field and save again. The UHID stays the same. A matching name, date of birth and phone will lead to the existing record, including archived records.
4. Review appointments and admissions. Admin can also read consultations, bills, payments and discharge history. History tabs show only saved records linked to this patient. Appointments booked in the live schedule appear in the patient history.
5. As Admin, confirm **Archive**, then use the Archived filter to find the patient and **Restore** to return them to the active list. Open appointments and admissions block archiving.

The API uses the signed-in hospital for every request under `/api/v1/patients`. PostgreSQL serializes registrations per hospital. The counter, new patient and audit entry commit together. New UHIDs start at `PAT-000001` on a fresh database. Gaps are expected after automated tests. Appointments and admissions reference the existing patient ID and hospital ID.

## Doctors and outpatient appointments

1. As Admin, open [Doctors](http://127.0.0.1:5173/doctors). Search, filter by department or status, and open a profile. Add a fictional doctor with a phone, specialty, working days, hours and slot length. Email and sign-in account are optional. Linking an existing doctor account at creation grants that account access to visits assigned to the new doctor.
2. Select **Schedule** or use **Book appointment** from a patient profile. Admin and Reception can also open [Appointments](http://127.0.0.1:5173/appointments) and search for an active patient by name, UHID or phone. Select a department, doctor, date, available time and reason. No new patient is created.
3. The day schedule uses India Standard Time. Use the date controls or **All dates**, then filter by patient name or UHID, department, doctor and status. A signed-in doctor sees only their own visits and can open visit details.
4. Open a booking and confirm each change. The sequence is Booked → Confirmed → Checked in → Completed. Only saving a final consultation can complete a checked-in visit. Booked and confirmed visits can be cancelled. Cancellation releases the slot immediately. Completed and cancelled visits are final. Check the patient’s Appointments tab after refreshing.
5. Admin can edit a profile and deactivate or reactivate a doctor after confirmation. Active visits and admissions block deactivation. A future active visit must still fit the updated hours and department.

Each doctor uses one recurring shift across selected weekdays and a fixed slot length of 15, 20, 30, 45 or 60 minutes. The API generates future slots in IST and stores timestamps in PostgreSQL. Booking locks the doctor and patient rows, verifies the slot again and writes an audit entry in the same transaction. A database exclusion constraint independently prevents overlapping active visits. The appointment retains its original department. Status updates lock the visit and record the actor and old and new states.

## Consultation records

1. Sign in as Admin or Reception and book an existing fictional patient with **Dr. Arun Example (Demo)** in Outpatient. Confirm the visit and check the patient in. Reception cannot read consultation notes or finish the visit.
2. As the linked Doctor or Admin, open [Consultations](http://127.0.0.1:5173/consultations) and select **Start consultation** on the Waiting tab. The appointment detail drawer also links to this workspace. Doctors can only see visits assigned to their active profile.
3. Enter fictional text and choose **Save draft**. Return to the Drafts tab and reopen the record. A draft leaves the appointment checked in and stays out of patient history. Save before leaving the page.
4. Enter symptoms, diagnosis and clinical notes. Advice and prescription items are optional. Every prescription item requires a name and instructions for completion. The application never suggests a diagnosis, advice or prescription.
5. Choose **Complete visit** and confirm **Save and complete**. The summary is read-only. Open it again from Completed, the appointment drawer or the Admin patient history. **Print summary** opens the browser print dialog for the record alone. All displayed times are IST.

The API at `/api/v1/consultations` resolves the patient and doctor through the appointment. The server locks the appointment and checks the revision to prevent duplicate or stale writes. Final notes, visit status and audit entries commit together. Staff IDs distinguish the original author from the last editor. Earlier records with no known author remain unattributed. The seed intentionally leaves the queue empty until check-in.

## Inpatient admissions and beds

1. As Admin, open [Admissions & Beds](http://127.0.0.1:5173/admissions). Under **Wards**, add or edit a ward. Add a numbered bed with a type, optional room and initial status. Deactivating a ward hides it from the board and blocks new assignments. An occupied ward must stay active.
2. Select **Admit patient** from this workspace or an active patient profile. Choose an existing fictional patient, the admission date and time in IST, department, attending doctor and reason. Confirm the admission. It appears under **Inpatients** with **Awaiting bed** status.
3. As Admin or Nurse, select an available bed in the admission details or use **Allocate bed** on the bed board and choose a waiting patient. Confirm the allocation. Search by UHID or filter the board by status, ward or bed type. Admin can review the assignment in the patient profile under **Admissions**.
4. Admin and Nurse can move unoccupied beds between Available and Cleaning. Only Admin can move beds into or out of Maintenance. No manual action can release an occupied bed.

The API under `/api/v1/admissions` scopes all operations to the signed-in hospital. Row locks, partial unique indexes and database triggers keep the bed assignment and occupancy in one transaction. A finalized `Discharge` record closes the admission and releases the bed in that transaction. A rollback leaves the bed occupied. The discharge screen and financial checks belong to later stages. Until then use fictional records for testing and expect assigned beds to remain occupied.

## Billing and manual UPI verification

1. Sign in as Admin and open [Hospital Settings](http://127.0.0.1:5173/settings). Confirm the six sample rates. UPI starts disabled. For local evaluation use a fictional payee and a non-routable test address such as `demo@invalid`. Never send real money. Saving both fields enables the invoice QR. An optional static QR must encode the same UPI address and omit the amount. Clear both fields and remove the uploaded image to disable the instructions.
2. As Billing or Admin, go to [Billing & Payments](http://127.0.0.1:5173/billing) and choose **New invoice**. Select an active patient by name or UHID. The current admission is selected when present. Use the outpatient option for a separate visit. Admin can also start from the patient profile or active admission. Choose the categories, descriptions, units, prices, discount and optional tax, then **Issue invoice**. Add all lines before issuing. Issue another invoice for subsequent charges.
3. The server computes in integer paise and stores decimal INR. It subtracts the fixed discount from the subtotal, applies the percentage to the remainder and rounds tax once to the nearest paise, half up. A positive total is required. The issued invoice and each verified receipt support **Print / Save PDF** through the browser print dialog.
4. Reception can find an invoice and submit the patient’s UPI transfer on their behalf. Billing and Admin can also submit. The generated QR includes the hospital payee, current outstanding balance and invoice reference using the [UPI URI parameters](https://developers.google.com/pay/india/api/android/in-app-payments). The uploaded QR, if configured, is a separate option for manual amount entry. There is no gateway, bank lookup, automatic collection or payment callback.
5. Use **Submit transfer** for a fictional partial or full amount, date and unique reference (6–40 letters or digits). Optional PNG or JPEG images up to 5 MB are resized in the browser. The API validates and re-encodes bounded PNGs, storing up to 512 KiB per image in PostgreSQL. Only reviewers can retrieve transfer screenshots. These images and UTRs alone cannot prove payment.
6. As Billing or Admin, open **Verification queue** and select **Review**. Compare the UTR, date and amount against the hospital's bank or UPI records. For evaluation use simulated records. Confirm the check and give a reason for approval or rejection. **View receipt** shows the verified amount and the balance immediately after posting. Use **Payment history** for previous decisions.

The `/api/v1/billing` routes use the signed-in hospital. A submitted transfer remains `VERIFICATION_REQUIRED` until reviewed. A rejected claim stays `REJECTED` with its reference reserved. Reference uniqueness is case insensitive within each hospital. Only `VERIFIED` amounts count toward `UNPAID`, `PARTIALLY_PAID` or `PAID` invoice balances. Approval locks the invoice, checks the current balance again and commits the payment, receipt, balance and audit entry together. An excess claim cannot be approved. Credit and refunds are outside this workflow. Tests consume invoice numbers, so gaps are expected.

## Quick start

Use Docker Desktop in Linux container mode (or Docker Engine with Compose v2), Node.js 22.19+ and npm. Run commands in the repository root. Ports 5173, 4000 and 5433 must be free. First builds need access to Docker Hub, Debian packages and npm.

### Windows with a protected Documents or OneDrive folder

Use this option on the original development machine. PowerShell can run the app without installing dependencies in the protected folder. Keep the same environment file for the lifetime of the database volume.

```powershell
Set-Location "$HOME\OneDrive\Documents\ChatGPT\HMS"
$runtime = Join-Path $env:LOCALAPPDATA 'HIMS-dev'
npm run setup -- "$runtime"
$env:COMPOSE_ENV_FILES = Join-Path $runtime '.env'
docker compose up --build -d --wait
docker compose ps
Invoke-RestMethod http://127.0.0.1:4000/api/v1/health | ConvertTo-Json
```

Set `$env:COMPOSE_ENV_FILES` again in each new terminal before using Compose. The running containers mount the source directly from this repository. Only the local password and host-side test tools need a writable directory.

For subsequent starts from **Command Prompt** in the same project folder, use the existing environment file directly.

```bat
docker compose --env-file "%LOCALAPPDATA%\HIMS-dev\.env" up -d --wait
```

### Standard writable checkout

Use this option on a new machine. Choose one setup path per database.

```sh
npm run setup
docker compose up --build -d --wait
docker compose ps
curl http://127.0.0.1:4000/api/v1/health
```

Setup creates a random PostgreSQL password and demo account key from `.env.example` and preserves an existing file. Never commit the actual file. Compose binds all exposed ports to the loopback interface. PostgreSQL 17 persists in the named `hims_postgres_data` volume. The backend generates the Prisma client, applies migrations and runs the idempotent local seed before starting Express. The frontend starts once the API is ready.

- View logs with `docker compose logs --tail 60 backend frontend db`.
- Stop with `docker compose stop`. Restart with `docker compose up -d --wait`. Avoid the volume removal flag if you want to keep the data.
- Rebuild after changing packages or Dockerfiles. For schema or seed changes, add the migration first, then use `docker compose restart backend`.
- Check migrations with `docker compose exec backend npm exec -w backend -- prisma migrate status`.

## Application structure

| Directory                      | Responsibility                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `frontend/src`                 | React Router, responsive status page, Tailwind, Lucide, reduced-motion support and Zod validation of health responses |
| `frontend/src/patients`        | Directory, profile, register and edit forms                                                                           |
| `shared/patients.ts`           | Patient validation and response types shared by the API and UI                                                        |
| `backend/src/modules/patients` | Patient routes, role checks, history queries and OpenAPI definitions                                                  |
| `backend/src/modules/health`   | Versioned readiness endpoint and OpenAPI document                                                                     |
| `backend/src`                  | Express setup, request IDs and logs, safe JSON errors, environment validation and Prisma connection                   |
| `backend/prisma`               | Relational schema, reviewed SQL migration and repeatable seed                                                         |
| `backend/tests`, `e2e`         | Vitest integration checks and Playwright browser tests                                                                |

The Vite server proxies `/api` to Express. A successful `GET /api/v1/health` queries the hospital with slug `demo` and returns HTTP 200.

```json
{
  "data": {
    "status": "ok",
    "database": "connected",
    "hospital": "Willowbrook Demo Hospital"
  }
}
```

A missing demo hospital or failed database connection returns HTTP 503 with error code `DATABASE_UNAVAILABLE`. Unknown routes use HTTP 404. The raw [OpenAPI document](http://127.0.0.1:4000/api/v1/openapi.json) is also available through the Vite proxy.

## Database design

The seed adds one fictional hospital, 12 fictional patients with UHIDs `DEMO-001` through `DEMO-012`, three doctors, a ward and two beds. Repeating it preserves existing records. It also seeds six fictional staff accounts using Argon2id password hashes. It creates no clinical notes or payment activity.

Hospital-owned rows use `hospitalId` and composite foreign keys to prevent cross-hospital references. The consultation references its appointment, which identifies the patient and doctor. A bill may stand alone or reference an admission for that same patient. Amounts use PostgreSQL decimals.

- UHIDs, canonical lowercase staff emails, bill numbers and non-null uppercase payment references are unique within a hospital. Bed numbers are unique within a ward. UPI requires a reference.
- The SQL migration includes partial unique indexes for active bed and patient assignments. A PostgreSQL `btree_gist` exclusion constraint prevents overlapping active appointments while allowing adjacent time slots. Preserve these custom constraints in future migrations.
- Use `npm run migrate` to apply checked-in migrations. To author a change against the local development database use `npm exec -w backend -- prisma migrate dev --name describe_change`, inspect the SQL and run `npm run generate`. Avoid schema push because it cannot reproduce the custom SQL guards.

## Development and tests

Start Compose first. The API integration tests use the local seeded PostgreSQL database. Constraint cases create temporary records in transactions and roll them back. Playwright tests use the live stack and simulate failures only for the error cases.

In a protected Windows checkout, make a writable copy for host-side checks. Run the following from the source root after each set of edits. These commands copy the project files without credentials or dependency directories from the repository. The external `.env` created above is reused.

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'HIMS-dev'
Get-ChildItem -Force | Where-Object Name -NotIn '.git','.env','node_modules','test-results','playwright-report' | Copy-Item -Destination $runtime -Recurse -Force
Set-Location $runtime
$env:PLAYWRIGHT_CHANNEL = 'msedge'
```

In a standard checkout stay in the root. To use Playwright's bundled Chromium, run `npx playwright install chromium` after installing dependencies. This is optional when using the installed Edge channel above.

```sh
npm ci
npm run generate
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Use `npm run format` to apply Prettier. For host-side development in a writable checkout, stop the containerized app with `docker compose stop backend frontend`, leave PostgreSQL up, and run `npm run migrate` and `npm run seed`. Then run `npm run dev:api` and `npm run dev:web` in separate terminals. The host API connects to 127.0.0.1 on port 5433 by default.

## Scope

This stage includes the staff workspace, authentication, user administration, patient management, doctor profiles, OPD scheduling, consultation records, inpatient admissions, wards, beds, invoices, manual UPI verification, payment settings, local status page, API and database. The discharge workflow and production deployment are future stages. The database constraints alone do not authorize access or implement those workflows. The local Compose setup automatically seeds fictional records and is unsuitable for production.

The foundation was developed with OpenAI Codex. Dependencies and versions are recorded in the npm manifests and lockfile.
