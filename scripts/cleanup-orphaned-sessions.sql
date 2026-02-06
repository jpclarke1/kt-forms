-- Cleanup Script for Orphaned Form Sessions
-- Run these queries in Supabase SQL Editor

-- ============================================
-- STEP 1: View current document groups
-- ============================================
SELECT id, name, "isConsent", language, "isActive"
FROM document_groups
ORDER BY id;

-- ============================================
-- STEP 2: View current form packets (visit type -> document group mappings)
-- ============================================
SELECT
    fp.id as packet_id,
    vt.name as visit_type,
    vt.code as visit_code,
    dg.name as document_group,
    dg.language,
    fp."isDefault",
    fp."isActive"
FROM form_packets fp
JOIN visit_types vt ON fp."visitTypeId" = vt.id
JOIN document_groups dg ON fp."documentGroupId" = dg.id
ORDER BY vt.name;

-- ============================================
-- STEP 3: Find orphaned sessions (sessions with non-existent document groups)
-- ============================================
SELECT
    pfs.id as session_id,
    pfs."documentGroupId",
    pfs."accessToken",
    pfs.status,
    pfs."createdAt",
    p."firstName" || ' ' || p."lastName" as patient_name
FROM patient_form_sessions pfs
LEFT JOIN document_groups dg ON pfs."documentGroupId" = dg.id
LEFT JOIN patients p ON pfs."patientId" = p.id
WHERE dg.id IS NULL;

-- ============================================
-- STEP 4: Find orphaned session_document_groups entries
-- ============================================
SELECT
    sdg.id,
    sdg."sessionId",
    sdg."documentGroupId",
    sdg."addedAt"
FROM session_document_groups sdg
LEFT JOIN document_groups dg ON sdg."documentGroupId" = dg.id
WHERE dg.id IS NULL;

-- ============================================
-- STEP 5: Check form_packets with missing document groups
-- ============================================
SELECT
    fp.id as packet_id,
    fp."visitTypeId",
    fp."documentGroupId",
    vt.name as visit_type_name
FROM form_packets fp
LEFT JOIN document_groups dg ON fp."documentGroupId" = dg.id
LEFT JOIN visit_types vt ON fp."visitTypeId" = vt.id
WHERE dg.id IS NULL;

-- ============================================
-- CLEANUP COMMANDS (Run these AFTER reviewing above results)
-- ============================================

-- Delete orphaned session_document_groups entries
-- DELETE FROM session_document_groups
-- WHERE "documentGroupId" NOT IN (SELECT id FROM document_groups);

-- Delete orphaned patient_form_sessions
-- DELETE FROM patient_form_sessions
-- WHERE "documentGroupId" NOT IN (SELECT id FROM document_groups);

-- Delete orphaned form_packets
-- DELETE FROM form_packets
-- WHERE "documentGroupId" NOT IN (SELECT id FROM document_groups);

-- ============================================
-- VERIFICATION: Check consent groups exist for each language
-- ============================================
SELECT
    language,
    COUNT(*) as consent_group_count,
    STRING_AGG(name, ', ') as group_names
FROM document_groups
WHERE "isConsent" = true AND "isActive" = true
GROUP BY language;
