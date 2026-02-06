# Appointment-Based Form Management System Design

## Overview

This document outlines the design for restructuring form management around appointments rather than ad-hoc form links. The key goals are:

1. **One link per appointment** - Each appointment gets a single form link that can be reused
2. **Track send history** - Know when form links were sent/resent for each appointment
3. **Appointment-centric organization** - Group forms by appointment in the patient view
4. **Prevent duplicates** - No multiple form sessions for the same appointment

## Database Schema Changes

### 1. Enhanced Appointments Table

The existing `appointments` table needs to be enhanced to become the central entity:

```sql
-- Add new columns to appointments table
ALTER TABLE appointments ADD COLUMN visitTypeId INT; -- Reference to visit_types table
ALTER TABLE appointments ADD COLUMN appointmentTime TIME; -- Separate time from date
ALTER TABLE appointments ADD COLUMN formSessionId INT; -- Link to the form session for this appointment
```

### 2. New: Form Link Send History Table

Track every time a form link is sent for an appointment:

```sql
CREATE TABLE form_link_sends (
  id INT AUTO_INCREMENT PRIMARY KEY,
  appointmentId INT NOT NULL,
  sessionId INT NOT NULL, -- References patient_form_sessions
  sentBy INT NOT NULL, -- User who sent it
  sentVia ENUM('sms', 'email', 'manual_copy') NOT NULL,
  recipientPhone VARCHAR(20), -- Phone number if SMS
  recipientEmail VARCHAR(320), -- Email if email
  contactId INT, -- Reference to contact_information
  sentAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deliveryStatus ENUM('pending', 'sent', 'delivered', 'failed') DEFAULT 'pending',
  deliveryStatusUpdatedAt TIMESTAMP,
  FOREIGN KEY (appointmentId) REFERENCES appointments(id),
  FOREIGN KEY (sessionId) REFERENCES patient_form_sessions(id),
  FOREIGN KEY (sentBy) REFERENCES users(id)
);
```

### 3. Update Patient Form Sessions

Link sessions to appointments (already has appointmentId column):

```sql
-- The existing appointmentId column will be used
-- Add ability to add additional document groups to an existing session
```

### 4. New: Session Document Groups Table

Allow multiple document groups per session (for adding extra forms):

```sql
CREATE TABLE session_document_groups (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sessionId INT NOT NULL,
  documentGroupId INT NOT NULL,
  addedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  addedBy INT, -- User who added this group
  FOREIGN KEY (sessionId) REFERENCES patient_form_sessions(id),
  FOREIGN KEY (documentGroupId) REFERENCES document_groups(id)
);
```

## Workflow Changes

### Creating a New Appointment Form Link

1. User selects patient
2. User enters appointment details:
   - Date
   - Time
   - Location
   - Visit Type (auto-selects default document group)
3. System checks if appointment already exists (same patient, date, time, location)
4. If exists: Show existing appointment with option to resend link
5. If new: Create appointment → Create form session → Generate link

### Resending an Existing Appointment Link

1. User views patient's appointments
2. Selects appointment with pending forms
3. Clicks "Resend Link"
4. System uses the SAME form link (no new session created)
5. Records the send in form_link_sends table

### Adding Forms to Existing Appointment

1. User views patient's appointments
2. Selects appointment
3. Clicks "Add Forms"
4. Selects additional document group
5. System adds to session_document_groups
6. Patient sees additional forms when accessing link

## UI Changes

### Patient Messenger - Forms Tab

Replace current form sending with appointment-based view:

```
┌─────────────────────────────────────────────────────────────┐
│ Forms                                                        │
├─────────────────────────────────────────────────────────────┤
│ ┌─ New Appointment ─────────────────────────────────────┐   │
│ │ Date: [__/__/____]  Time: [__:__ AM/PM]               │   │
│ │ Location: [Select Location ▼]                          │   │
│ │ Visit Type: [Select Visit Type ▼]                      │   │
│ │ Document Group: [Auto-selected based on visit type]    │   │
│ │ [Create Appointment & Generate Link]                   │   │
│ └───────────────────────────────────────────────────────┘   │
│                                                              │
│ ─── OR Select Existing Appointment ───                       │
│                                                              │
│ Upcoming Appointments                                        │
│ ┌───────────────────────────────────────────────────────┐   │
│ │ 📅 Jan 15, 2026 10:30 AM - Well Visit (12M)           │   │
│ │    Location: Main Office                               │   │
│ │    Status: Forms Pending (sent 2x)                     │   │
│ │    [Resend Link] [Add Forms] [View Details]           │   │
│ └───────────────────────────────────────────────────────┘   │
│ ┌───────────────────────────────────────────────────────┐   │
│ │ 📅 Jan 20, 2026 2:00 PM - Sick Visit                  │   │
│ │    Location: Satellite Office                          │   │
│ │    Status: No forms sent yet                           │   │
│ │    [Generate Link] [View Details]                      │   │
│ └───────────────────────────────────────────────────────┘   │
│                                                              │
│ Past Appointments (Last 30 days)                             │
│ ┌───────────────────────────────────────────────────────┐   │
│ │ 📅 Dec 28, 2025 9:00 AM - Follow Up                   │   │
│ │    Status: Forms Completed ✓                           │   │
│ │    [View Completed Forms]                              │   │
│ └───────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

### Appointment Details Modal

When viewing appointment details:

```
┌─────────────────────────────────────────────────────────────┐
│ Appointment Details                                     [X] │
├─────────────────────────────────────────────────────────────┤
│ Patient: Emma Rodriguez                                      │
│ Date: January 15, 2026                                       │
│ Time: 10:30 AM                                               │
│ Location: Main Office                                        │
│ Visit Type: Well Visit (12M)                                 │
│                                                              │
│ ─── Form Link ───                                            │
│ https://modulo.app/forms/abc123...                    [Copy] │
│                                                              │
│ ─── Documents in Packet ───                                  │
│ ☐ Patient Information Form                                   │
│ ☐ Medical History Update                                     │
│ ☐ Consent Forms (auto-added - expired)                       │
│                                                              │
│ ─── Send History ───                                         │
│ • Jan 10, 2026 3:45 PM - SMS to +1 (808) 276-2490           │
│   Sent by: Joshua Clarke                                     │
│ • Jan 8, 2026 10:00 AM - SMS to +1 (808) 276-2490           │
│   Sent by: Joshua Clarke                                     │
│                                                              │
│ [Resend Link] [Add More Forms] [Cancel Appointment]          │
└─────────────────────────────────────────────────────────────┘
```

## Implementation Plan

### Phase 1: Database Schema Updates
1. Add `formLinkSends` table
2. Add `sessionDocumentGroups` table  
3. Update `appointments` table with visitTypeId reference
4. Migrate existing data

### Phase 2: Backend API Updates
1. Create appointment with form session in single transaction
2. Resend link endpoint (creates send history record)
3. Add document group to existing session
4. Get appointments with form status for patient

### Phase 3: Frontend Updates
1. Update PatientChat Forms tab with appointment-based UI
2. Create appointment details modal
3. Update Send Forms page to use appointment workflow
4. Add send history display

### Phase 4: Testing & Refinement
1. Test duplicate prevention
2. Test resend workflow
3. Test adding forms to existing appointment
4. Verify form link reuse works correctly
