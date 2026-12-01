# ============================================================================
# ОЙРХОН АЖИЛ (OIRKHON AJIL) — ENVIRONMENT VARIABLES TEMPLATE
# ============================================================================
NODE_ENV=development
PORT=4000
FRONTEND_ORIGIN=http://localhost:5173

# PostgreSQL Database (Recommended: Singapore ap-southeast-1 for ~65ms UB latency)
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@db.YOUR_PROJECT.supabase.co:5432/postgres
DB_SSL=true

# Mongolian SMS & Automated Voice / Number Masking Gateways
MESSAGEPRO_API_KEY=YOUR_MESSAGEPRO_API_KEY
CALLPRO_API_KEY=YOUR_CALLPRO_API_KEY

# National ID Encrypted Object Storage (Private bucket, 5-min signed URLs)
S3_ENDPOINT=https://s3.ap-southeast-1.amazonaws.com
S3_BUCKET_PRIVATE_IDS=oirkhon-ajil-kyc-private
S3_ACCESS_KEY_ID=YOUR_ACCESS_KEY
S3_SECRET_ACCESS_KEY=YOUR_SECRET_KEY

# V2 Integration Placeholders (Keep disabled in V1 pilot)
DAN_SSO_ENABLED=false
QPAY_ESCROW_ENABLED=false