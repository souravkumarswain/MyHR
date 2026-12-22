# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 14

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Exposed Server & Database Files | `server.ts`, `vite.config.ts` | 538–589, 45–60 | Vite dev middleware served files from the workspace root, exposing `/data/myhr-db.json`, `/data/.vault-key`, and `/server.ts` over HTTP. | Critical | Fixed | Added Express path blocking returning `404` for `/data`, `/server`, dotfiles, and config/lockfiles (while permitting only Vite dev bundles in development), plus Vite `server.fs.strict` and `deny` rules. |
| Tenant Lookup Fallback | `server.ts` | 220–246 | Token authentication could fall back to the default company workspace if a tenant lookup failed. | High | Fixed | Removed fallback to `getDb()` and required exact tenant (`cid`), role (`role`), active status, and server-side token version (`tv`) verification. |
| Admin Route Exposure & Role Checks | `server.ts`, `src/App.tsx` | 249–256, 41–43 | Admin API endpoints returned `401`/`403` hints to non-admin callers, and `tax-profile`, announcements, and holidays allowed broader updates; Admin UI was eagerly bundled. | High | Fixed | Added `hideNonAdminRoutes` middleware returning `404` for unauthenticated or non-Admin requests, restricted those endpoints to `ADMIN` (`tax-profile` to `HR`/`ADMIN`), and lazy-loaded `AdminConsole`. |
| Missing Session Revocation on Sign-Out | `server.ts`, `src/App.tsx` | 993–1008, 212–229 | Signing out only cleared browser memory while previously issued bearer tokens remained valid until expiry. | Medium | Fixed | Added `tokenVersion` per user, created `POST /api/auth/logout` to increment it server-side, and invoked it during `handleSignOut`. |
| Missing Rate Limiting | `server.ts` | 683–720 | Login, workspace registration, verification, and password-reveal endpoints had no request throttling. | High | Fixed | Added `express-rate-limit` policies across `/api` (300/min), login/setup (15/15min), company registration (5/hr), field checks (30/10min), and Admin password reveal (30/10min). |
| Missing Security Headers & Permissive CORS | `server.ts` | 594–680 | API responses lacked Content-Security-Policy, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `no-store` headers, and allowed cross-origin requests indiscriminately. | Medium | Fixed | Configured `helmet` CSP (`frame-ancestors 'self' https:` and iframe-compatible cross-origin settings), removed `X-Powered-By`, enforced non-wildcard origin validation returning `403`, and added `Cache-Control: no-store`. |
| Login Enumeration & Weak Password Rules | `server.ts`, `src/components/PortalLogin.tsx`, `src/components/AdminConsole.tsx` | 70–82, 898–968 | Login errors distinguished missing company, missing user, and unset password, while passwords accepted 6 characters without complexity. | Medium | Fixed | Standardized invalid login responses to a generic `401`, removed `ADMIN_PASSCODE` fallback from individual reveal, and enforced 8–128 characters with at least one letter and number across server and UI. |
| Email HTML & Host Header Injection | `server.ts`, `server/mailer.ts` | 12–41, 88–145 | Onboarding confirmation emails interpolated unescaped names/departments and raw `Host`/`Origin` portal URLs directly into HTML templates. | Medium | Fixed | Added strict `escapeHtml` escaping on all interpolated fields, validated hostnames against `APP_URL`/hostname regexes, and logged sanitized delivery failures without raw error dumps. |
| Spreadsheet Formula Injection | `server/excel.ts` | 3–13, 36–105 | Attendance Excel exports wrote user-controlled names, departments, and dates directly into worksheet cells. | Medium | Fixed | Added `sanitizeExcelCell()` to strip control characters and prefix formula triggers (`=`, `+`, `-`, `@`, tab, carriage return) across exported header and employee cells. |
| Unsafe Profile / Logo URL & `mailto:` Rendering | `src/components/EmployeeAvatar.tsx`, `src/components/CompanyDetailsView.tsx`, `src/lib/companyLogo.ts`, `server.ts` | 150–186, 71–77, 1–22, 2739–2770 | External logo inputs allowed remote `http://` URLs, `avatarUrl` rendered directly in `<img>`, and `supportEmail` lacked format guards before `mailto:` rendering and Admin settings save. | Medium | Fixed | Restricted external logos and avatars to `https://`, local assets, localhost HTTP, or validated base64 images; validated email formats before saving or rendering `mailto:`. |
| Profile Lock & Payload Input Bypass | `server.ts` | 1068–1140, 1405–1529, 2100–2480 | Client requests could supply arbitrary `editedFields` arrays, out-of-range coordinates, invalid salary numbers, or malformed shift times. | Medium | Fixed | Computed locked shared-field edits strictly server-side from actual value changes, validated `officeBranch` against registered branches, validated GPS bounds, non-negative salaries, and `HH:MM` times. |
| Vulnerable Transitive Dependencies | `package.json`, `bun.lock` | 29–33 | Dependency audit flagged Zip Slip (`unzipper`) and buffer bounds (`uuid`) transitive vulnerabilities under `exceljs`, alongside unused packages. | High | Fixed | Removed unused `@google/genai` and `autoprefixer`, pinned patched `unzipper` (`^0.12.5`) and `uuid` (`^11.1.1`) overrides, and verified `bun audit` passes with 0 vulnerabilities. |
| Weak File Permissions & Atomic Write Collisions | `server/db.ts` | 102–124, 158–178, 1003–1160 | Database directory (`data/`) and JSON store had group/world-readable permissions and used a single static `.tmp` write path. | Medium | Fixed | Enforced `0700` on `data/` and `0600` on `myhr-db.json` and `.vault-key` on both load and atomic save (`${pid}.${timestamp}.tmp`), with explicit `scrypt` parameters. |
| Unused Assets & Env Template Secrets Hygiene | `.env.example`, `public/assets/aistudio/` | — | Unused `GEMINI_API_KEY` placeholder in `.env.example` and 15 leftover screenshot/media files in `public/assets/aistudio/`. | Low | Fixed | Removed 15 unused media files (retaining only the app logo), removed `GEMINI_API_KEY` from `.env.example`, and added `PORT` and `PASSWORD_VAULT_KEY=`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `.env.example`, `.gitignore`, `server/db.ts` | No secrets are hardcoded in client or server source; `.env*` and `data/` are excluded from Git; encryption vault keys are stored in `0600` files or `process.env.PASSWORD_VAULT_KEY`. |
| Password Hashing | `server/db.ts` | Passwords are salted with 16 random bytes and derived with `crypto.scryptSync` (`N: 16384, r: 8, p: 1`) and compared via `crypto.timingSafeEqual`. |
| Workspace Data Isolation | `server.ts` | Every protected endpoint loads the company record strictly matching the signed token's `cid`, `uid`, `role`, and `tokenVersion`, and restricts `ADMIN` reveals strictly to verified company admins. |
| Preview Compatibility | `server.ts` | `xFrameOptions` is disabled and CSP `frame-ancestors 'self' https:` preserves embedded HTTPS preview rendering while blocking untrusted CORS origins. |
| React XSS Protection | `src/` | All UI views render user data through safe JSX text bindings without `dangerouslySetInnerHTML`, `innerHTML`, or `eval`. |

---

## PoC Verification

### 1. Direct Access to Local Database & Secret Key Files

#### Summary
| Field | Value |
|---|---|
| Issue Type | Exposed Backend Source & Database Files |
| Impact | Critical |
| Affected File | `server.ts:540-571`, `vite.config.ts:45-60` |
| Test Scenario | `GET http://127.0.0.1:3000/data/myhr-db.json` and `GET http://127.0.0.1:3000/data/.vault-key` |

#### How It Was Fixed
Added early Express middleware blocking sensitive directories and dotfiles before Vite dev middleware runs, backed by Vite `server.fs.strict` and `server.fs.deny` patterns.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | HTTP `GET /data/myhr-db.json` arrives at Express before Vite middleware | Enters path guard at `server.ts:538` |
| 2 | Guard normalizes `req.path`, extracts `/data`, and matches `blockedPrefixes` at `server.ts:565` | Matches blocked prefix |
| 3 | Handler immediately executes `res.status(404).end(); return;` (`server.ts:567`) | **Handled Safely (`404 Not Found`)** |

#### Conclusion
**Fix Verified** - Live requests to `/data/myhr-db.json`, `/data/.vault-key`, `/server.ts`, and `/.env.example` all return `404` and cannot expose database records or secrets.

---

### 2. Unauthenticated or Employee Access to Admin Routes

#### Summary
| Field | Value |
|---|---|
| Issue Type | Hidden Route Enumeration & Privilege Boundary |
| Impact | High |
| Affected File | `server.ts:249-256`, `server.ts:721` |
| Test Scenario | Unauthenticated or standard `EMPLOYEE` `GET /api/admin/employees/emp_1/password` |

#### How It Was Fixed
All `/api/admin/*` routes pass through `hideNonAdminRoutes` (`server.ts:721`), which resolves the bearer token and returns `404` unless the verified session holds `ADMIN` role in that tenant.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `app.use('/api/admin', hideNonAdminRoutes)` at `server.ts:721` | Enters admin visibility guard |
| 2 | `resolveAuthenticatedContext(req)` checks signed HMAC token, tenant match (`cid`), role match, and `tokenVersion` (`server.ts:220-237`) | Fails or resolves non-`ADMIN` role |
| 3 | Condition `if (!ctx || ctx.user.role !== 'ADMIN')` sends `res.status(404).json({ error: 'API route not found.' })` (`server.ts:251-253`) | **Handled Safely (`404 Not Found`)** |

#### Conclusion
**Fix Verified** - Admin endpoints (including admin password reveal) remain strictly functional for verified workspace Admins while returning `404` to all other callers.

---

### 3. HTML & Link Injection in Onboarding Emails

#### Summary
| Field | Value |
|---|---|
| Issue Type | Email HTML Template & Portal URL Injection |
| Impact | Medium |
| Affected File | `server/mailer.ts:12-41`, `server/mailer.ts:90-145` |
| Test Scenario | Employee created with `department: "<script>alert(1)</script>"` and forged `Origin: javascript:alert(1)` |

#### How It Was Fixed
Escaped all HTML entities via `escapeHtml()` before placing fields in the HTML email template and constrained `portalUrl` strictly to validated `http:` / `https:` origins via `getSafePortalUrl()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Email builder receives `params.department` and `params.portalUrl` at `server/mailer.ts:90-98` | Enters sanitization |
| 2 | `getSafePortalUrl()` parses `portalUrl` and rejects non-HTTP(S) schemes, falling back to `http://localhost:3000` (`server/mailer.ts:21-38`) | Unsafe URI rejected |
| 3 | `escapeHtml()` converts `<`, `>`, `&`, `"`, and `'` to HTML entities (`server/mailer.ts:12-19`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Untrusted profile text and origins cannot inject active HTML tags or `javascript:` links into dispatched onboarding emails.

---

### 4. Spreadsheet Formula Injection in Attendance Exports

#### Summary
| Field | Value |
|---|---|
| Issue Type | CSV / Excel Formula Injection |
| Impact | Medium |
| Affected File | `server/excel.ts:3-13`, `server/excel.ts:98-105` |
| Test Scenario | Employee exported with `fullName: "=cmd|' /C calc'!A0"` |

#### How It Was Fixed
Every user-supplied string written to an Excel cell is processed through `sanitizeExcelCell()` to strip control characters and neutralize leading formula characters.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Attendance export loop writes `emp.fullName` into worksheet column 2 (`server/excel.ts:99`) | Enters cell sanitizer |
| 2 | `sanitizeExcelCell()` detects leading `=` against `/^[=+\-@\t\r]/` (`server/excel.ts:8-10`) | Prefixes cell value with `'` |
| 3 | ExcelJS serializes `"'=cmd..."` as plain text instead of a formula | **Handled Safely** |

#### Conclusion
**Fix Verified** - Spreadsheet applications evaluate exported cells strictly as literal text, blocking formula execution when opened by HR or Admin users.

---

### 5. Cross-Origin API Request From Untrusted Origin

#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive Cross-Origin Access |
| Impact | Medium |
| Affected File | `server.ts:635-680` |
| Test Scenario | `GET http://127.0.0.1:3000/api/auth/bootstrap-status` with header `Origin: https://evil.example` |

#### How It Was Fixed
Replaced unrestricted cross-origin behavior with an explicit allowlist built from localhost/loopback, `APP_URL`, and the request host, rejecting unrecognized origins with HTTP `403`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | API request carrying `Origin: https://evil.example` hits `/api` middleware (`server.ts:635`) | Origin header detected |
| 2 | `allowedOrigins.has(origin)` evaluates to `false` (`server.ts:666`) | Origin rejected |
| 3 | Middleware responds `403 { error: 'Cross-origin request blocked.' }` without CORS allow headers | **Handled Safely (`403 Forbidden`)** |

#### Conclusion
**Fix Verified** - Live test verified untrusted origins receive HTTP `403` and no `Access-Control-Allow-Origin` header.
