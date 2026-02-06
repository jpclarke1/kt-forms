# CLAUDE.md - Pediatric Forms Management System

## Project Overview

This is a **Pediatric Forms Management System** built for medical practices to manage patient intake forms, consent documents, and form packets. The system allows staff to send forms to patients via SMS/email, track form completion, and manage document templates.

## Tech Stack

- **Frontend**: React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui
- **Backend**: Express 4 + tRPC 11 (type-safe API)
- **Database**: PostgreSQL (or MySQL/TiDB) with Drizzle ORM
- **Authentication**: standalone JWT for self-hosting
- **File Storage**: AWS S3
- **Integrations**:  GoTo/Jive (SMS messaging), SMTP (email)
React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui + Express 4 + tRPC 11 + PostgreSQL + Drizzle ORM + AWS S3 + GoTo/Jive + SMTP

## Project Structure

```
pediatric_forms_system/
├── client/                    # Frontend React application
│   ├── src/
│   │   ├── components/        # Reusable UI components
│   │   │   ├── ui/           # shadcn/ui components
│   │   │   ├── DashboardLayout.tsx
│   │   │   ├── SendFormsModal.tsx
│   │   │   └── ...
│   │   ├── pages/            # Page components
│   │   │   ├── Dashboard.tsx
│   │   │   ├── Patients.tsx
│   │   │   ├── PatientChat.tsx
│   │   │   ├── Forms.tsx
│   │   │   ├── FormFieldMapper.tsx  # Document builder
│   │   │   ├── PatientFormFill.tsx  # Patient-facing form fill
│   │   │   ├── Settings.tsx
│   │   │   └── ...
│   │   ├── lib/
│   │   │   └── trpc.ts       # tRPC client
│   │   ├── App.tsx           # Routes
│   │   └── index.css         # Global styles
│   └── public/               # Static assets
├── server/                   # Backend server
│   ├── _core/               # Framework internals (don't edit)
│   ├── routers/             # Feature-specific routers
│   │   └── documentManagement.ts
│   ├── services/            # Business logic services
│   │   ├── auditArchivalService.ts  # Audit log archival to S3
│   │   ├── formsService.ts
│   │   ├── consentService.ts
│   │   └── ...
│   ├── jobs/                # Scheduled background jobs
│   │   └── scheduledJobs.ts # Cron jobs (reminders, archival, etc.)
│   ├── integrations/        # External service clients
│   │   ├── signNowClient.ts
│   │   └── gotoClient.ts
│   ├── db.ts                # Database queries
│   ├── routers.ts           # Main tRPC router
│   └── storage.ts           # S3 helpers
├── drizzle/                 # Database schema
│   └── schema.ts
├── shared/                  # Shared types and constants
│   └── visitCodes.ts
├── todo.md                  # Feature tracking
└── SELF_HOSTING.md          # Self-hosting documentation
```

## Key Features

### 1. Patient Management
- Create, edit, and search patients
- Patient archive/inactivate functionality
- Contact information with relationship types (Self, Mother, Father, Guardian, etc.)
- Language preference (English/Spanish)

### 2. Document Management
- **Document Builder** (`FormFieldMapper.tsx`): Visual drag-and-drop form field editor
  - Supports text fields, checkboxes, radio buttons, signatures, dates
  - Keyboard shortcuts: Ctrl+Z (undo), Ctrl+Y (redo), Delete, Arrow keys (nudge), Ctrl+/- (zoom)
  - 192 DPI rendering for high-quality display
  - Fields can be as small as 6px for checkboxes/radio buttons
- **Form Packets**: Group documents together for specific visit types
- **Patient Form Fill** (`PatientFormFill.tsx`): DocuSign-style form filling experience

### 3. Visit Types
- Configurable visit types stored in database
- Pediatric age-based codes (NB, 1M, 2M, 4M, 6M, 9M, 12M, 15M, 18M, 24M, 30M, 3Y-18Y)
- Other types: Sick Visit, New Patient, Follow Up, Sports Physical, ADHD Evaluation, etc.
- Editable via Settings > Visit Types (changes apply system-wide)

### 4. Form Sending
- Send forms via SMS (GoTo/Jive) or Email
- Patient receives link to fill forms
- Track form status: Sent, Viewed, Completed
- Flagged forms for staff attention

### 5. Integrations
- **GoTo/Jive**: SMS messaging for form delivery
- **SMTP Email**: Password reset, form delivery via email

### 6. User Management
- Role-based permissions system
- Password reset via email (SMTP)
- Message queue for patient text communications

### 7. Audit Log Archival (Data Retention)
- **HIPAA-compliant** audit trail with automatic archival to S3
- Logs all PHI access (views), mutations (create/update/delete), and auth events (login/logout/failed)
- **Automatic archival**: Monthly job archives logs older than 24 months
- **Gzip compression**: Typically 80-90% size reduction before S3 upload
- **Retention**: Archives kept for 7 years (HIPAA requirement)
- **Key files**:
  - `server/services/auditArchivalService.ts` - Core archival logic
  - `server/jobs/scheduledJobs.ts` - Monthly cron job (1st @ 2AM LA time)
- **Admin API endpoints**:
  - `admin.archiveStats` - Dashboard statistics
  - `admin.listArchives` - Paginated archive list
  - `admin.triggerArchival` - Manual single-batch archive
  - `admin.triggerFullArchival` - Archive all old logs
  - `admin.previewArchival` - Preview what would be archived
  - `admin.getArchiveDownloadUrl` - Get S3 presigned URL for download

## Database Schema (Key Tables)

- `patients` - Patient demographics (includes `isActive` for archive)
- `contact_information` - Patient contacts with `relationship` field
- `appointments` - Scheduled appointments
- `visit_types` - Configurable visit types
- `documents` - Uploaded document templates
- `document_fields` - Form fields on documents
- `form_packets` - Groups of documents for visit types
- `forms_sent` - Tracking sent forms
- `form_responses` - Patient responses to form fields
- `locations` - Practice locations
- `users` - User accounts with roles
- `roles` - Role definitions for permissions
- `message_queue` - Queued patient text messages
- `audit_logs` - HIPAA audit trail (PHI access, mutations, auth events)
- `audit_log_archives` - Tracks archived audit log batches in S3

## Common Development Tasks

### Adding a New Visit Type
1. Go to Settings > Visit Types
2. Click "Add Visit Type"
3. Enter code, name, and description
4. The new type will appear in Send Forms dropdown system-wide

### Creating a Document Template
1. Go to Doc Management > Documents
2. Upload a PDF
3. Use the Document Builder to add form fields
4. Save the document

### Creating a Form Packet
1. Go to Doc Management > Form Packets
2. Create a new packet
3. Select visit types and documents to include
4. Set consent requirements

### Sending Forms to a Patient
1. Click "Send Forms" on Dashboard
2. Search for or create a patient
3. Select appointment date and visit type
4. Choose delivery method (SMS/Email)
5. Preview and send

## API Patterns

All API calls use tRPC. Common patterns:

```typescript
// Query data
const { data, isLoading } = trpc.patients.list.useQuery();

// Mutation
const mutation = trpc.patients.create.useMutation({
  onSuccess: () => {
    utils.patients.list.invalidate();
    toast.success("Patient created");
  }
});

// Call mutation
mutation.mutate({ firstName, lastName, dateOfBirth });
```

## Environment Variables

Key environment variables (managed by platform):
- `DATABASE_URL` - Database connection (PostgreSQL or MySQL)
- `JWT_SECRET` - Session signing
- `VITE_APP_ID` - OAuth app ID
- `SignNow_*` - SignNow API credentials
- `GoTo_*` - GoTo/Jive API credentials
- `SMTP_*` - Email configuration (host, port, user, password)
- `DROPBOX_*` - Dropbox API credentials for form archival
- `AWS_*` - S3 storage configuration

See `SELF_HOSTING.md` for complete environment variable reference.

## Testing

Run tests with:
```bash
pnpm test
```

Test files are in `server/*.test.ts`. Current coverage includes:
- Authentication
- Patient CRUD
- Visit codes
- Form responses

## Notes for AI Assistants

1. **Visit Types**: Always use database visit types via `trpc.visitCodes.all.useQuery()`, not hardcoded values
2. **Patient Search**: Case-insensitive, supports "First Last" format and date searches
3. **Document Quality**: Uses 192 DPI for rendering, minimum field size 6px
4. **Contact Relationships**: Self, Mother, Father, Guardian, Grandparent, Sibling, Other
5. **Patient Archive**: Use `isActive` field, not deletion
6. **Form Responses**: Saved via `trpc.patientSessions.bulkSaveResponses.useMutation()`
7. **Audit Logs**: Never delete audit logs directly - use the archival system (`admin.triggerArchival`) which compresses and stores to S3 before deletion
8. **Scheduled Jobs**: All jobs run in LA timezone. View status via `admin.jobStatus`, trigger manually via `admin.triggerJob`

## Recent Changes

See `todo.md` for complete feature tracking. Key recent additions:
- **Audit log archival**: Automatic monthly archival of old audit logs to S3 with gzip compression (HIPAA compliant, 7-year retention)
- **Self-hosting support**: PostgreSQL database, standalone JWT auth, S3-compatible storage
- **Dropbox integration**: Completed forms automatically archive to Dropbox
- **Password reset**: SMTP-based password reset flow
- **Message queue**: Patient text communication queue management
- **Roles/permissions**: Role-based access control system
- Database-driven visit types (editable in Settings)
- Patient contact edit/delete functionality
- Patient archive system with reactivation
- Document builder keyboard shortcuts
- Improved document quality at high zoom

## Self-Hosting

See `SELF_HOSTING.md` for complete self-hosting documentation including:
- PostgreSQL database requirements and sizing
- Server specifications
- Migration from Supabase
- Environment variable reference
- Architecture diagrams

Run with `pnpm dev`