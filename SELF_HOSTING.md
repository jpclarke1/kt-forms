# Self-Hosting Technical Specifications

Technical specifications for self-hosting the Pediatric Forms Management System.

---

## PostgreSQL Database Requirements

### Estimated Initial Storage Space

| Component | Estimated Size |
|-----------|---------------|
| **Schema overhead** (40+ tables, enums, indexes) | ~5-10 MB |
| **Per patient record** (demographics, contacts) | ~2-5 KB |
| **Per appointment** | ~500 bytes |
| **Per form session** (with responses) | ~10-50 KB |
| **Per document template** (metadata only, PDFs in S3) | ~2 KB |
| **Per audit log entry** | ~500 bytes |
| **Per SMS/message record** | ~1 KB |

**Recommended initial allocation:** 5-10 GB (provides headroom for growth)

### Expected Growth Rate

For a typical pediatric practice:
- **Per active patient/year:** ~50-100 KB (appointments, form responses, messages)
- **Per form session completed:** ~20-50 KB (responses, completion status)
- **Audit logs:** ~100-500 MB/year (depending on activity level)
- **Messages table:** ~10-50 MB/year (SMS history)

**Planning estimate:** 1-2 GB/year per 1,000 active patients

### Required PostgreSQL Extensions

```sql
-- Required (used by schema)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";    -- For UUID generation

-- Recommended for performance
CREATE EXTENSION IF NOT EXISTS "pg_trgm";      -- For fuzzy text search on patient names
CREATE EXTENSION IF NOT EXISTS "btree_gin";    -- For improved index performance on JSONB
```

### Connection Pool Sizing

| Concurrent Users | Pool Size | Max Connections |
|------------------|-----------|-----------------|
| 1-50 | 10-20 | 25 |
| 50-100 | 20-30 | 50 |
| 100-250 | 30-50 | 75 |
| 250-500 | 50-75 | 100 |

**Configuration example (for 100-500 users):**
```
# PostgreSQL
max_connections = 100
shared_buffers = 256MB
effective_cache_size = 1GB
work_mem = 16MB
maintenance_work_mem = 128MB

# Connection pooler (PgBouncer recommended)
pool_mode = transaction
default_pool_size = 50
max_client_conn = 500
```

---

## Server Specifications

### Minimum Production Requirements (100-500 concurrent users)

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| **CPU** | 2 vCPU | 4 vCPU |
| **RAM** | 4 GB | 8 GB |
| **Disk** | 40 GB SSD | 100 GB NVMe SSD |
| **Network** | 100 Mbps | 1 Gbps |

### Resource Breakdown

- **Node.js server:** 512 MB - 2 GB RAM base, scales with concurrent requests
- **PDF processing (pdf-lib, pdfjs-dist):** CPU-intensive, ~100-200 MB per concurrent operation
- **Database connection overhead:** ~5-10 MB per connection
- **Reserve for OS/overhead:** 1-2 GB

### Disk I/O Requirements

- **Document uploads:** Moderate write IOPS (documents go to S3, only metadata to DB)
- **PDF rendering/generation:** High read IOPS during form filling
- **Database queries:** Standard OLTP workload

**Minimum:** 3,000 IOPS sustained
**Recommended:** 10,000+ IOPS (NVMe SSD)

### Recommended Backup Strategy

```
# Daily backup schedule
1. PostgreSQL: pg_dump with --format=custom at 2:00 AM local
2. S3 bucket: Cross-region replication + versioning enabled
3. Retention: 30 days daily, 12 months weekly, 7 years annual (HIPAA)

# Point-in-time recovery
- Enable WAL archiving for PostgreSQL
- Archive to separate S3 bucket
- Test recovery quarterly
```

## Configuration Details

### Environment Variables (excluding secrets)

```bash
# ============================================
# DATABASE
# ============================================
DATABASE_URL=postgresql://user:pass@host:5432/pediatric_forms
# For connection pooler (recommended)
# DATABASE_URL=postgresql://user:pass@pooler-host:6543/pediatric_forms?sslmode=require

# ============================================
# APPLICATION
# ============================================
NODE_ENV=development
PORT=3000

# ============================================
# AUTHENTICATION
# ============================================
# For standalone auth (recommended for self-hosting)
# JWT_SECRET=[generate 256-bit random string]
VITE_APP_ID=your-app-identifier
# OAUTH_SERVER_URL= (only if using Manus OAuth)
# OWNER_OPEN_ID= (only if using Manus OAuth)


GOTO_PHONE_NUMBER=+1XXXXXXXXXX
# GoTo_OAuth_Client_ID=[secret]
# GoTo_OAuth_Secret=[secret]
```

### S3-Compatible Storage Requirements

| Requirement | Specification |
|-------------|---------------|
| **Bucket access** | Private (presigned URLs for access) |
| **CORS** | Allow your domain for direct uploads |
| **Encryption** | SSE-S3 or SSE-KMS (HIPAA requirement) |
| **Versioning** | Enabled (for audit trail) |
| **Lifecycle** | Optional: Archive to Glacier after 1 year |

**Compatible services:** AWS S3, MinIO, Backblaze B2, Cloudflare R2, DigitalOcean Spaces

**CORS Configuration:**
```json
{
  "CORSRules": [{
    "AllowedOrigins": ["https://your-domain.com"],
    "AllowedMethods": ["GET", "PUT", "POST"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }]
}
```

### Network Ports

| Port | Service | Access |
|------|---------|--------|
| **443** | HTTPS (application) | Public |
| **80** | HTTP (redirect to HTTPS) | Public |
| **5432** | PostgreSQL | Internal only |
| **6543** | PgBouncer (if used) | Internal only |
| **22** | SSH | Admin only (IP restricted) |

---

## Migration from Supabase Free Tier

### Data Migration Steps

```bash
# 1. Export from Supabase
pg_dump "postgresql://postgres.[ref]:[pass]@db.[ref].supabase.co:5432/postgres" \
  --format=custom \
  --no-owner \
  --no-acl \
  -f supabase_backup.dump

# 2. Create target database
createdb -h localhost pediatric_forms

# 3. Apply schema (using Drizzle)
pnpm db:push

# 4. Import data (data only, schema already applied)
pg_restore --data-only \
  --disable-triggers \
  -h localhost \
  -d pediatric_forms \
  supabase_backup.dump

# 5. Reset sequences
psql -h localhost -d pediatric_forms -c "
  SELECT setval(pg_get_serial_sequence(t.table_name, 'id'),
         (SELECT COALESCE(MAX(id), 0) + 1 FROM pediatric_forms.public.\" || t.table_name || \"))
  FROM information_schema.tables t
  WHERE t.table_schema = 'public';
"

# 6. Migrate S3 files (if using Supabase Storage)
# Export file list from Supabase, download, re-upload to new S3
```

### Downtime Minimization Strategy

1. **Pre-migration (1-2 weeks before)**
   - Set up new infrastructure
   - Test full migration on staging
   - Configure new S3 bucket with CORS

2. **Migration window (2-4 hours)**
   - Enable maintenance mode on old system
   - Final data export (delta only if possible)
   - Migrate to new database
   - Update DNS/load balancer
   - Verify application connectivity
   - Disable maintenance mode

3. **Cutover approach**
   - Use read replicas during migration for zero-downtime reads
   - Queue writes during brief cutover window
   - Replay queued writes after cutover

### Post-Migration Validation Checklist

```markdown
## Database
- [ ] All tables present with correct row counts
- [ ] Foreign key constraints valid
- [ ] Indexes created and functional
- [ ] Sequences reset correctly
- [ ] Enum types created

## Application
- [ ] User authentication works
- [ ] Patient search returns correct results
- [ ] Document upload/download functional
- [ ] Form filling works end-to-end
- [ ] SMS sending works (if configured)
- [ ] Email sending works (if configured)

## Data Integrity
- [ ] Sample patient records match source
- [ ] Appointment dates correct (timezone handling)
- [ ] Form responses preserved
- [ ] Audit logs intact

## Performance
- [ ] Query response times acceptable (<200ms)
- [ ] PDF rendering works
- [ ] No connection pool exhaustion under load

## Security
- [ ] SSL/TLS configured
- [ ] Database only accessible internally
- [ ] S3 bucket permissions correct
- [ ] No exposed secrets in logs
```

---

## Architecture Diagram for Self-Hosted Deployment

```
                    ┌─────────────────┐
                    │   Load Balancer │
                    │   (HTTPS:443)   │
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              │              │              │
        ┌─────┴─────┐  ┌─────┴─────┐  ┌─────┴─────┐
        │  Node.js  │  │  Node.js  │  │  Node.js  │
        │  Server   │  │  Server   │  │  Server   │
        │  (Port 3k)│  │  (Port 3k)│  │  (Port 3k)│
        └─────┬─────┘  └─────┬─────┘  └─────┬─────┘
              │              │              │
              └──────────────┼──────────────┘
                             │
                    ┌────────┴────────┐
                    │    PgBouncer    │
                    │   (Port 6543)   │
                    └────────┬────────┘
                             │
                    ┌────────┴────────┐
                    │   PostgreSQL    │
                    │   (Port 5432)   │
                    └─────────────────┘

                    ┌─────────────────┐
                    │    S3 Bucket    │
                    │  (Documents)    │
                    └─────────────────┘
```

---

## Quick Start Commands

```bash
# Install dependencies
pnpm install

# Set up environment
cp .env.example .env
# Edit .env with your configuration

# Push database schema
pnpm db:push

# Build for production
pnpm build

# Start production server
pnpm start
```

---

## Support

For issues or questions about self-hosting, refer to:
- `CLAUDE.md` - Development documentation
- `drizzle/schema.ts` - Database schema reference
- `.env.example` - Environment variable template
