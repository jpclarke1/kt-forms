# Automated Messaging System Design

## Overview
This document outlines the design for the automated messaging system including appointment reminders and recall campaigns.

## Database Schema

### 1. reminder_settings
Stores global configuration for appointment reminders.

```sql
CREATE TABLE reminder_settings (
  id INT PRIMARY KEY AUTO_INCREMENT,
  location_id INT REFERENCES locations(id), -- NULL means all locations
  reminder_days VARCHAR(50) NOT NULL, -- Comma-separated: "3,2,1"
  reminder_time TIME NOT NULL DEFAULT '09:00:00', -- Time to send reminders
  is_enabled BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

### 2. message_templates
Stores customizable message templates with placeholder support.

```sql
CREATE TABLE message_templates (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  type ENUM('appointment_reminder_forms_incomplete', 'appointment_reminder_forms_complete', 'recall', 'custom') NOT NULL,
  content TEXT NOT NULL, -- Supports placeholders: [patient_name], [appointment_date], [appointment_time], [location], [form_link], etc.
  language ENUM('en', 'es') DEFAULT 'en',
  is_default BOOLEAN DEFAULT FALSE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

### 3. recall_campaigns
Stores recall campaign configurations.

```sql
CREATE TABLE recall_campaigns (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  recall_type ENUM('physical_due', 'follow_up_due', 'vaccination_due', 'custom') NOT NULL,
  template_id INT REFERENCES message_templates(id),
  template_id_es INT REFERENCES message_templates(id), -- Spanish template
  frequency_days INT, -- Days between recalls (NULL = one-time)
  max_attempts INT DEFAULT 3, -- Max number of recall attempts
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

### 4. recall_campaign_patients
Tracks which patients are in which recall campaigns.

```sql
CREATE TABLE recall_campaign_patients (
  id INT PRIMARY KEY AUTO_INCREMENT,
  campaign_id INT REFERENCES recall_campaigns(id),
  patient_id INT REFERENCES patients(id),
  status ENUM('pending', 'sent', 'responded', 'scheduled', 'completed', 'opted_out') DEFAULT 'pending',
  attempts_count INT DEFAULT 0,
  last_sent_at TIMESTAMP,
  next_send_at TIMESTAMP,
  due_date DATE, -- When the patient is due for the recall reason
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

### 5. sent_messages (Enhanced)
Track all sent messages for history and audit.

```sql
CREATE TABLE sent_messages (
  id INT PRIMARY KEY AUTO_INCREMENT,
  patient_id INT REFERENCES patients(id),
  appointment_id INT REFERENCES appointments(id), -- NULL for non-appointment messages
  campaign_id INT REFERENCES recall_campaigns(id), -- NULL for non-recall messages
  message_type ENUM('appointment_reminder', 'recall', 'form_link', 'manual', 'system') NOT NULL,
  phone_number VARCHAR(20) NOT NULL,
  message_content TEXT NOT NULL,
  template_id INT REFERENCES message_templates(id),
  status ENUM('pending', 'sent', 'delivered', 'failed') DEFAULT 'pending',
  goto_message_id VARCHAR(100), -- GoTo API message ID for tracking
  error_message TEXT,
  sent_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 6. appointment_reminder_log
Tracks which reminders have been sent for which appointments.

```sql
CREATE TABLE appointment_reminder_log (
  id INT PRIMARY KEY AUTO_INCREMENT,
  appointment_id INT REFERENCES appointments(id),
  days_before INT NOT NULL, -- Which reminder day (3, 2, 1, etc.)
  sent_message_id INT REFERENCES sent_messages(id),
  forms_completed BOOLEAN, -- Were forms completed at time of sending?
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

## Placeholder Fields

The following placeholders are supported in message templates:

| Placeholder | Description | Example |
|-------------|-------------|---------|
| [patient_name] | Patient's full name | "Emma Rodriguez" |
| [patient_first_name] | Patient's first name | "Emma" |
| [appointment_date] | Formatted appointment date | "January 15, 2026" |
| [appointment_time] | Formatted appointment time | "10:30 AM" |
| [location] | Location name | "Pasadena" |
| [location_address] | Full location address | "123 Main St, Pasadena, CA" |
| [form_link] | Form completion link | "https://..." |
| [days_until] | Days until appointment | "3" |
| [visit_type] | Type of visit | "Well Visit" |
| [provider_name] | Provider/doctor name | "Dr. Smith" |
| [clinic_name] | Clinic name | "Modulo Pediatrics" |
| [clinic_phone] | Clinic phone number | "(555) 123-4567" |

## Default Templates

### Appointment Reminder - Forms Incomplete (English)
```
Hi [patient_first_name]! This is a reminder about your appointment at [location] on [appointment_date] at [appointment_time]. 

Please complete your forms before your visit: [form_link]

Questions? Call us at [clinic_phone].
```

### Appointment Reminder - Forms Complete (English)
```
Hi [patient_first_name]! This is a reminder about your appointment at [location] on [appointment_date] at [appointment_time].

Thank you for completing your forms! We look forward to seeing you.

Questions? Call us at [clinic_phone].
```

### Appointment Reminder - Forms Incomplete (Spanish)
```
¡Hola [patient_first_name]! Este es un recordatorio de su cita en [location] el [appointment_date] a las [appointment_time].

Por favor complete sus formularios antes de su visita: [form_link]

¿Preguntas? Llámenos al [clinic_phone].
```

### Appointment Reminder - Forms Complete (Spanish)
```
¡Hola [patient_first_name]! Este es un recordatorio de su cita en [location] el [appointment_date] a las [appointment_time].

¡Gracias por completar sus formularios! Esperamos verle pronto.

¿Preguntas? Llámenos al [clinic_phone].
```

## Scheduled Jobs

### 1. Appointment Reminder Job
- Runs daily at configured time (default: 9:00 AM)
- Checks all appointments within the reminder window
- For each appointment:
  1. Check if reminder for this day has already been sent
  2. Check if patient has completed forms
  3. Select appropriate template based on form status and language
  4. Replace placeholders with actual values
  5. Send SMS via GoTo API
  6. Log the sent message
  7. Update appointment_reminder_log

### 2. Recall Campaign Job
- Runs daily at configured time
- For each active campaign:
  1. Find patients due for recall
  2. Check if max attempts reached
  3. Send recall message
  4. Update campaign_patients status

## GoTo API Token Auto-Refresh

The system will implement automatic token refresh:

1. Store refresh_token in database (encrypted)
2. Before each API call, check if access_token is expired
3. If expired, use refresh_token to get new access_token
4. Update stored tokens
5. If refresh fails, notify admin and pause automation

## Admin UI

### Automations Page (Admin Only)
- **Reminders Tab**
  - Enable/disable reminders
  - Configure reminder days (e.g., "3,2,1")
  - Set reminder send time
  - Edit message templates
  - Preview messages with sample data
  - View reminder history/logs

- **Recalls Tab**
  - List of recall campaigns
  - Create new campaign
  - Edit campaign settings
  - View campaign patients
  - Manually add patients to campaign
  - View recall history

- **Templates Tab**
  - List all message templates
  - Create/edit templates
  - Preview with placeholders
  - Set default templates
