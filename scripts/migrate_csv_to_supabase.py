#!/usr/bin/env python3
"""
CSV to Supabase Migration Script
Imports data from old Manus system to new Supabase PostgreSQL database
"""
import csv
import os
import psycopg2
from psycopg2.extras import execute_batch
from datetime import datetime
import sys

# ============================================
# Configuration
# ============================================
# Get these from your .env file
DATABASE_URL = "postgresql://postgres:formsPiano123!@db.wptrrsszaxzeijblojxt.supabase.co:5432/postgres"
CSV_DIR = "drizzle/excel_data_from_manus"

# ID offset to avoid conflicts with existing data
# Old IDs will have this added to them
ID_OFFSET = 1000000

# ============================================
# Helper Functions
# ============================================

def connect_db():
    """Connect to Supabase PostgreSQL"""
    try:
        conn = psycopg2.connect(DATABASE_URL, sslmode='require')
        print("[OK] Connected to Supabase")
        return conn
    except Exception as e:
        print(f"[ERROR] Database connection failed: {e}")
        sys.exit(1)

def read_csv(filename):
    """Read CSV file and return rows"""
    filepath = os.path.join(CSV_DIR, filename)
    if not os.path.exists(filepath):
        print(f"[WARN] Warning: {filename} not found, skipping...")
        return []

    with open(filepath, 'r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        rows = list(reader)
        print(f"  Read {len(rows)} rows from {filename}")
        return rows

def parse_datetime(dt_str):
    """Parse datetime string, handle None/empty"""
    if not dt_str or dt_str == 'NULL':
        return None
    try:
        return datetime.strptime(dt_str, '%Y-%m-%d %H:%M:%S')
    except:
        return None

def parse_bool(val):
    """Parse boolean value"""
    if val in ['1', 'true', 'True', True]:
        return True
    return False

# ============================================
# Migration Functions
# ============================================

def migrate_users(conn):
    """Migrate users table"""
    print("\n[1/10] Migrating users...")
    rows = read_csv('users_20260107_191939.csv')
    if not rows:
        return

    # Skip users that already exist (your admin account)
    cursor = conn.cursor()
    cursor.execute("SELECT email FROM users")
    existing_emails = {row[0] for row in cursor.fetchall()}

    insert_query = """
        INSERT INTO users (
            id, "openId", name, email, "loginMethod", role,
            "createdAt", "updatedAt", "lastSignedIn", "roleId",
            "isActive", "passwordHash"
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id) DO NOTHING
    """

    data = []
    skipped = 0
    for row in rows:
        if row['email'] in existing_emails:
            skipped += 1
            continue

        data.append((
            int(row['id']) + ID_OFFSET,
            row['openId'],
            row['name'],
            row['email'],
            row['loginMethod'],
            row['role'],
            parse_datetime(row['createdAt']),
            parse_datetime(row['updatedAt']),
            parse_datetime(row['lastSignedIn']),
            int(row['roleId']) + ID_OFFSET if row['roleId'] else None,
            parse_bool(row['isActive']),
            row['passwordHash'] if row['passwordHash'] != 'NULL' else None
        ))

    if data:
        execute_batch(cursor, insert_query, data, page_size=100)
        conn.commit()
        print(f"  [OK] Migrated {len(data)} users ({skipped} skipped as duplicates)")
    else:
        print(f"  [WARN] No new users to migrate")

def migrate_patients(conn):
    """Migrate patients table"""
    print("\n[2/10] Migrating patients...")
    rows = read_csv('patients_20260107_205127.csv')
    if not rows:
        print("  [ERROR] ERROR: patients.csv is REQUIRED! Cannot continue without patient data.")
        print("  Please export the patients table from your old database.")
        return False

    insert_query = """
        INSERT INTO patients (
            id, "firstName", "lastName", "dateOfBirth", gender,
            "preferredLanguage", "createdAt", "updatedAt",
            "isActive", "middleName", "defaultLocationId",
            "smsOptOut", "smsOptOutAt", "smsOptOutMethod"
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id) DO NOTHING
    """

    cursor = conn.cursor()
    data = []
    for row in rows:
        data.append((
            int(row['id']) + ID_OFFSET,
            row['firstName'],
            row['lastName'],
            parse_datetime(row['dateOfBirth']),
            row.get('gender'),
            row.get('preferredLanguage', 'en'),
            parse_datetime(row['createdAt']),
            parse_datetime(row['updatedAt']),
            parse_bool(row.get('isActive', '1')),
            row.get('middleName'),
            int(row['defaultLocationId']) + ID_OFFSET if row.get('defaultLocationId') else None,
            parse_bool(row.get('smsOptOut', '0')),
            parse_datetime(row.get('smsOptOutAt')),
            row.get('smsOptOutMethod') if row.get('smsOptOutMethod') and row.get('smsOptOutMethod') != 'NULL' else None
        ))

    execute_batch(cursor, insert_query, data, page_size=100)
    conn.commit()
    print(f"  [OK] Migrated {len(data)} patients")
    return True

def migrate_contact_information(conn):
    """Migrate contact_information table"""
    print("\n[3/10] Migrating contact information...")
    rows = read_csv('contact_information_20260107_192010.csv')
    if not rows:
        return

    insert_query = """
        INSERT INTO contact_information (
            id, "patientId", "contactType", email, phone,
            "isPrimary", "createdAt", "updatedAt", relationship
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id) DO NOTHING
    """

    cursor = conn.cursor()
    data = []
    for row in rows:
        data.append((
            int(row['id']) + ID_OFFSET,
            int(row['patientId']) + ID_OFFSET,
            row['contactType'],
            row.get('email'),
            row.get('phone'),
            parse_bool(row['isPrimary']),
            parse_datetime(row['createdAt']),
            parse_datetime(row['updatedAt']),
            row.get('relationship', 'self')
        ))

    execute_batch(cursor, insert_query, data, page_size=100)
    conn.commit()
    print(f"  [OK] Migrated {len(data)} contact records")

def migrate_appointments(conn):
    """Migrate appointments table"""
    print("\n[4/10] Migrating appointments...")
    rows = read_csv('appointments_20260107_191947.csv')
    if not rows:
        return

    insert_query = """
        INSERT INTO appointments (
            id, "patientId", "appointmentDate", "visitCode", "visitType",
            status, notes, "createdAt", "updatedAt", "locationId",
            "visitTypeId", "appointmentTime", "formSessionId"
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id) DO NOTHING
    """

    cursor = conn.cursor()
    data = []
    for row in rows:
        data.append((
            int(row['id']) + ID_OFFSET,
            int(row['patientId']) + ID_OFFSET,
            parse_datetime(row['appointmentDate']),
            row['visitCode'],
            row['visitType'],
            row['status'],
            row.get('notes'),
            parse_datetime(row['createdAt']),
            parse_datetime(row['updatedAt']),
            int(row['locationId']) + ID_OFFSET if row.get('locationId') else None,
            int(row['visitTypeId']) + ID_OFFSET if row.get('visitTypeId') else None,
            row.get('appointmentTime'),
            int(row['formSessionId']) + ID_OFFSET if row.get('formSessionId') else None
        ))

    execute_batch(cursor, insert_query, data, page_size=100)
    conn.commit()
    print(f"  [OK] Migrated {len(data)} appointments")

def migrate_documents(conn):
    """Migrate documents table"""
    print("\n[5/10] Migrating documents...")
    rows = read_csv('documents_20260107_192029.csv')
    if not rows:
        return

    insert_query = """
        INSERT INTO documents (
            id, name, description, "fileType", "originalFileName",
            "s3Key", "s3Url", "pageCount", language, "isTemplate",
            "isActive", "createdBy", "createdAt", "updatedAt"
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id) DO NOTHING
    """

    cursor = conn.cursor()
    data = []
    for row in rows:
        data.append((
            int(row['id']) + ID_OFFSET,
            row['name'],
            row.get('description'),
            row['fileType'],
            row.get('originalFileName'),
            row.get('s3Key'),
            row.get('s3Url'),
            int(row.get('pageCount', 1)),
            row.get('language', 'en'),
            parse_bool(row.get('isTemplate', '0')),
            parse_bool(row.get('isActive', '1')),
            int(row['createdBy']) + ID_OFFSET if row.get('createdBy') else None,
            parse_datetime(row['createdAt']),
            parse_datetime(row['updatedAt'])
        ))

    execute_batch(cursor, insert_query, data, page_size=100)
    conn.commit()
    print(f"  [OK] Migrated {len(data)} documents")

def migrate_document_fields(conn):
    """Migrate document_fields table"""
    print("\n[6/10] Migrating document fields...")
    rows = read_csv('document_fields_20260107_192017.csv')
    if not rows:
        return

    insert_query = """
        INSERT INTO document_fields (
            id, "documentId", "fieldType", "fieldName", label, placeholder,
            "groupName", "pageNumber", "positionX", "positionY", width, height,
            "fontSize", "isRequired", "defaultValue", "validationPattern",
            "sortOrder", "defaultToSigningDate", "defaultChecked",
            "demographicType", "selectionMode", "createdAt", "updatedAt"
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id) DO NOTHING
    """

    cursor = conn.cursor()
    data = []
    for row in rows:
        data.append((
            int(row['id']) + ID_OFFSET,
            int(row['documentId']) + ID_OFFSET,
            row['fieldType'],
            row['fieldName'],
            row.get('label'),
            row.get('placeholder'),
            row.get('groupName'),
            int(row['pageNumber']),
            int(float(row['positionX'])),
            int(float(row['positionY'])),
            int(float(row['width'])),
            int(float(row['height'])),
            int(row.get('fontSize', 12)),
            parse_bool(row.get('isRequired', '0')),
            row.get('defaultValue'),
            row.get('validationPattern'),
            int(row.get('sortOrder', 0)),
            parse_bool(row.get('defaultToSigningDate', '0')),
            parse_bool(row.get('defaultChecked', '0')),
            row.get('demographicType'),
            row.get('selectionMode'),
            parse_datetime(row['createdAt']),
            parse_datetime(row['updatedAt'])
        ))

    # Large dataset - use batching
    execute_batch(cursor, insert_query, data, page_size=500)
    conn.commit()
    print(f"  [OK] Migrated {len(data)} document fields")

def migrate_clinic_settings(conn):
    """Migrate clinic_settings table"""
    print("\n[7/10] Migrating clinic settings...")
    rows = read_csv('clinic_settings_20260107_191954.csv')
    if not rows:
        return

    # Clinic settings is typically a single row config
    # We'll update if exists, insert if not
    cursor = conn.cursor()

    for row in rows:
        cursor.execute("""
            INSERT INTO clinic_settings (
                id, clinic_name, clinic_phone_number, clinic_email,
                clinic_logo_url, clinic_primary_color, clinic_address,
                clinic_website, forms_message_template_en, forms_message_template_es,
                forms_email_subject_en, forms_email_subject_es,
                forms_email_template_en, forms_email_template_es,
                email_header_html, email_footer_html, email_styles_css,
                "createdAt", "updatedAt"
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET
                clinic_name = EXCLUDED.clinic_name,
                clinic_phone_number = EXCLUDED.clinic_phone_number,
                clinic_email = EXCLUDED.clinic_email,
                "updatedAt" = EXCLUDED."updatedAt"
        """, (
            int(row['id']) + ID_OFFSET,
            row.get('clinic_name', 'Modulo Pediatrics'),
            row.get('clinic_phone_number'),
            row.get('clinic_email'),
            row.get('clinic_logo_url'),
            row.get('clinic_primary_color'),
            row.get('clinic_address'),
            row.get('clinic_website'),
            row.get('forms_message_template_en'),
            row.get('forms_message_template_es'),
            row.get('forms_email_subject_en'),
            row.get('forms_email_subject_es'),
            row.get('forms_email_template_en'),
            row.get('forms_email_template_es'),
            row.get('email_header_html'),
            row.get('email_footer_html'),
            row.get('email_styles_css'),
            parse_datetime(row['createdAt']),
            parse_datetime(row['updatedAt'])
        ))

    conn.commit()
    print(f"  [OK] Migrated {len(rows)} clinic settings")

def migrate_remaining_tables(conn):
    """Migrate remaining smaller tables"""
    tables = [
        ('document_groups', 'document_groups_20260107_192025.csv'),
        ('document_group_items', 'document_group_items_20260107_192020.csv'),
        ('form_packets', 'form_packets_20260107_192037.csv'),
        ('form_link_sends', 'form_link_sends_20260107_192033.csv'),
        ('completed_form_pdfs', 'completed_form_pdfs_20260107_192003.csv'),
        ('document_completion_status', 'document_completion_status_20260107_192013.csv'),
    ]

    print("\n[8/10] Migrating remaining tables...")
    print("  [WARN] Note: These require custom mapping - skipping for now")
    print("  You can manually import these tables via Supabase UI if needed")

# ============================================
# Main Migration
# ============================================

def main():
    print("=" * 50)
    print("CSV to Supabase Migration")
    print("=" * 50)
    print(f"CSV Directory: {CSV_DIR}")
    print(f"ID Offset: {ID_OFFSET} (old IDs will be increased by this amount)")
    print()

    # Confirm before proceeding
    response = input("Ready to migrate? This will INSERT data into your Supabase database. (yes/no): ")
    if response.lower() != 'yes':
        print("Migration cancelled.")
        return

    conn = connect_db()

    try:
        # Run migrations in order (respecting foreign keys)
        migrate_users(conn)

        # CRITICAL: Patients must be migrated before anything that references them
        if not migrate_patients(conn):
            print("\n[ERROR] Migration STOPPED: patients table is required")
            print("  Export the patients table and rerun this script")
            return

        migrate_contact_information(conn)
        migrate_appointments(conn)
        migrate_documents(conn)
        migrate_document_fields(conn)
        migrate_clinic_settings(conn)
        migrate_remaining_tables(conn)

        print("\n" + "=" * 50)
        print("[OK] Migration Complete!")
        print("=" * 50)
        print("\nNext steps:")
        print("1. Verify data in Supabase dashboard")
        print("2. Check for any missing relationships")
        print("3. Test the application")

    except Exception as e:
        print(f"\n[ERROR] Migration failed: {e}")
        conn.rollback()
        import traceback
        traceback.print_exc()
    finally:
        conn.close()

if __name__ == "__main__":
    main()
