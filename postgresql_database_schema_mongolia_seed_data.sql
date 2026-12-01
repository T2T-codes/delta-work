-- ============================================================================
-- ОЙРХОН АЖИЛ (OIRKHON AJIL) — POSTGRESQL DATABASE SCHEMA & SEED DATA (V1)
-- ============================================================================
-- Run this file once on your PostgreSQL database (e.g., Supabase Singapore
-- ap-southeast-1) to create all tables, safety constraints, and Mongolia data.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. REGIONS: ALL 9 ULAANBAATAR DISTRICTS + ALL 21 AIMAGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS regions (
    code          VARCHAR(16) PRIMARY KEY,
    region_type   VARCHAR(16) NOT NULL CHECK (region_type IN ('ub_district', 'aimag')),
    name_mn       VARCHAR(100) NOT NULL,
    name_en       VARCHAR(100) NOT NULL,
    center_lat    DECIMAL(9, 6) NOT NULL,
    center_lng    DECIMAL(9, 6) NOT NULL,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO regions (code, region_type, name_mn, name_en, center_lat, center_lng) VALUES
    -- Ulaanbaatar 9 Districts
    ('UB-BZD',  'ub_district', 'Баянзүрх дүүрэг (БЗД)',       'Bayanzurkh District',       47.918400, 106.957000),
    ('UB-SBD',  'ub_district', 'Сүхбаатар дүүрэг (СБД)',      'Sukhbaatar District',       47.921200, 106.918500),
    ('UB-CHD',  'ub_district', 'Чингэлтэй дүүрэг (ЧД)',       'Chingeltei District',       47.928000, 106.905000),
    ('UB-BGD',  'ub_district', 'Баянгол дүүрэг (БГД)',        'Bayangol District',         47.912000, 106.875000),
    ('UB-HUD',  'ub_district', 'Хан-Уул дүүрэг (ХУД)',        'Khan-Uul District',         47.896500, 106.902000),
    ('UB-SKD',  'ub_district', 'Сонгинохайрхан дүүрэг (СХД)', 'Songinokhairkhan District', 47.925000, 106.815000),
    ('UB-ND',   'ub_district', 'Налайх дүүрэг',               'Nalaikh District',          47.774000, 107.260000),
    ('UB-BGN',  'ub_district', 'Багануур дүүрэг',             'Baganuur District',         47.783000, 108.350000),
    ('UB-BKH',  'ub_district', 'Багахангай дүүрэг',           'Bagakhangai District',      47.356000, 107.485000),
    -- 21 Aimags
    ('AIM-ARK', 'aimag', 'Архангай аймаг',            'Arkhangai Aimag',          47.475000, 101.450000),
    ('AIM-BYO', 'aimag', 'Баян-Өлгий аймаг',          'Bayan-Olgii Aimag',        48.968000,  89.962000),
    ('AIM-BYK', 'aimag', 'Баянхонгор аймаг',          'Bayankhongor Aimag',       46.194000, 100.718000),
    ('AIM-BUL', 'aimag', 'Булган аймаг',              'Bulgan Aimag',             48.812000, 103.534000),
    ('AIM-GOA', 'aimag', 'Говь-Алтай аймаг',          'Govi-Altai Aimag',         46.372000,  96.258000),
    ('AIM-GOS', 'aimag', 'Говьсүмбэр аймаг',          'Govisumber Aimag',         46.357000, 108.358000),
    ('AIM-DAR', 'aimag', 'Дархан-Уул аймаг',          'Darkhan-Uul Aimag',        49.468000, 105.974000),
    ('AIM-DOG', 'aimag', 'Дорноговь аймаг',           'Dornogovi Aimag',          44.892000, 110.116000),
    ('AIM-DOR', 'aimag', 'Дорнод аймаг',              'Dornod Aimag',             48.072000, 114.532000),
    ('AIM-DUG', 'aimag', 'Дундговь аймаг',            'Dundgovi Aimag',           45.762000, 106.264000),
    ('AIM-ZAV', 'aimag', 'Завхан аймаг',              'Zavkhan Aimag',            47.742000,  96.844000),
    ('AIM-ORK', 'aimag', 'Орхон аймаг (Эрдэнэт)',     'Orkhon Aimag (Erdenet)',   49.027000, 104.044000),
    ('AIM-UVO', 'aimag', 'Өвөрхангай аймаг',          'Uvurkhangai Aimag',        46.263000, 102.775000),
    ('AIM-UMN', 'aimag', 'Өмнөговь аймаг',            'Umnugovi Aimag',           43.570000, 104.425000),
    ('AIM-SUK', 'aimag', 'Сүхбаатар аймаг',           'Sukhbaatar Aimag',         46.680000, 113.280000),
    ('AIM-SEL', 'aimag', 'Сэлэнгэ аймаг',             'Selenge Aimag',            50.244000, 106.208000),
    ('AIM-TUV', 'aimag', 'Төв аймаг',                 'Tuv Aimag',                47.706000, 106.952000),
    ('AIM-UVS', 'aimag', 'Увс аймаг',                 'Uvs Aimag',                49.981000,  92.067000),
    ('AIM-KHO', 'aimag', 'Ховд аймаг',                'Khovd Aimag',              48.005000,  91.641000),
    ('AIM-KHU', 'aimag', 'Хөвсгөл аймаг',             'Khuvsgul Aimag',           49.634000, 100.162000),
    ('AIM-KHE', 'aimag', 'Хэнтий аймаг',              'Khentii Aimag',            47.316000, 110.655000)
ON CONFLICT (code) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. ADMIN SYSTEM SETTINGS (SINGLETON CONFIG FOR TIMERS, +10% BONUS & 1% FEE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS system_settings (
    id                      INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    hard_job_bonus_pct      DECIMAL(5, 4) NOT NULL DEFAULT 0.1000, -- +10% bonus for hard jobs
    platform_fee_pct        DECIMAL(5, 4) NOT NULL DEFAULT 0.0100, -- 1% platform fee / tax
    checkin_interval_min    INTEGER NOT NULL DEFAULT 30,
    step1_wait_min          INTEGER NOT NULL DEFAULT 3,
    step2_wait_min          INTEGER NOT NULL DEFAULT 2,
    step3_wait_min          INTEGER NOT NULL DEFAULT 2,
    minor_work_start_hour   TIME NOT NULL DEFAULT '08:00:00',
    minor_work_end_hour     TIME NOT NULL DEFAULT '19:00:00',
    custom_job_min_mnt      INTEGER NOT NULL DEFAULT 15000,
    custom_job_max_mnt      INTEGER NOT NULL DEFAULT 150000,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. USERS, ID VERIFICATION & GUARDIAN / EMERGENCY CONTACTS (STRICT 16+)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone_e164            VARCHAR(20) UNIQUE NOT NULL,
    role                  VARCHAR(16) NOT NULL CHECK (role IN ('client', 'worker', 'admin')),
    full_name             VARCHAR(120) NOT NULL,
    avatar_url            TEXT,
    date_of_birth         DATE NOT NULL,
    age_tier              VARCHAR(20) NOT NULL CHECK (age_tier IN ('minor_16_17', 'adult_18_plus')),
    verification_status   VARCHAR(20) NOT NULL DEFAULT 'pending'
                          CHECK (verification_status IN ('pending', 'verified', 'rejected')),
    trade_certified       BOOLEAN NOT NULL DEFAULT FALSE, -- Required for construction/electrical
    account_status        VARCHAR(24) NOT NULL DEFAULT 'active'
                          CHECK (account_status IN ('active', 'paused_under_review', 'suspended', 'banned')),
    is_available          BOOLEAN NOT NULL DEFAULT FALSE,
    region_code           VARCHAR(16) REFERENCES regions(code),
    preferred_lang        VARCHAR(4) NOT NULL DEFAULT 'mn' CHECK (preferred_lang IN ('mn', 'en')),
    rating_avg            DECIMAL(3, 2) NOT NULL DEFAULT 5.00,
    rating_count          INTEGER NOT NULL DEFAULT 0,
    false_alarm_count     INTEGER NOT NULL DEFAULT 0,
    reward_points         INTEGER NOT NULL DEFAULT 0, -- V2 rewards hook
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_verifications (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id_front_key          TEXT NOT NULL, -- Private encrypted S3/storage object key
    id_back_key           TEXT NOT NULL,
    selfie_key            TEXT NOT NULL,
    trade_cert_key        TEXT,          -- Optional trade license for construction/electrical
    status                VARCHAR(20) NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'verified', 'rejected')),
    reviewed_by_admin_id  UUID REFERENCES users(id),
    rejection_reason      TEXT,
    reviewed_at           TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contact_name          VARCHAR(120) NOT NULL,
    relationship          VARCHAR(24) NOT NULL CHECK (relationship IN ('parent', 'legal_guardian', 'emergency_contact')),
    phone_e164            VARCHAR(20) NOT NULL,
    otp_verified_at       TIMESTAMPTZ,
    minor_consent_at      TIMESTAMPTZ, -- Required before 16–17 account can accept work
    notify_on_job_accept  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. WORK CATEGORIES (CONFIGURABLE BY ADMIN + CUSTOM WORK SUPPORT)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
    id                             VARCHAR(40) PRIMARY KEY,
    name_mn                        VARCHAR(120) NOT NULL,
    name_en                        VARCHAR(120) NOT NULL,
    icon                           VARCHAR(16) NOT NULL DEFAULT '🛠️',
    is_allowed                     BOOLEAN NOT NULL DEFAULT TRUE,
    allowed_for_minors             BOOLEAN NOT NULL DEFAULT TRUE,
    is_hard_job                    BOOLEAN NOT NULL DEFAULT FALSE, -- Triggers +10% bonus
    requires_special_verification  BOOLEAN NOT NULL DEFAULT FALSE, -- Blocks non-certified workers
    base_rate_mnt                  INTEGER NOT NULL DEFAULT 25000,
    min_price_mnt                  INTEGER NOT NULL DEFAULT 20000,
    max_price_mnt                  INTEGER NOT NULL DEFAULT 100000,
    followup_questions             JSONB NOT NULL DEFAULT '[]'::jsonb
);

INSERT INTO categories (
    id, name_mn, name_en, icon, is_allowed, allowed_for_minors,
    is_hard_job, requires_special_verification, base_rate_mnt, min_price_mnt, max_price_mnt
) VALUES
    ('cleaning',            'Гэр цэвэрлэгээ',               'Home Cleaning',          '🧹', TRUE,  TRUE,  FALSE, FALSE, 25000, 20000,  90000),
    ('cooking',             'Хоол хийх',                    'Home Cooking',           '🍲', TRUE,  TRUE,  FALSE, FALSE, 22000, 18000,  75000),
    ('errands',             'Ойр зуурын хүргэлт / Зараал',  'Errands & Delivery',     '🛍️', TRUE,  TRUE,  FALSE, FALSE, 15000, 12000,  45000),
    ('moving',              'Нүүлгэлт, хүнд ачаа зөөх',     'Heavy Moving Help',      '📦', TRUE,  FALSE, TRUE,  FALSE, 35000, 30000, 120000),
    ('construction',        'Барилгын туслах ажил',         'Construction Helper',    '🏗️', TRUE,  FALSE, TRUE,  TRUE,  45000, 40000, 160000),
    ('electrical_plumbing', 'Цахилгаан, сантехник засвар',  'Electrical & Plumbing',  '⚡', TRUE,  FALSE, TRUE,  TRUE,  40000, 35000, 150000),
    ('prohibited_alcohol',  'Архи, тамхи хүргэлт (Хориотой)','Alcohol/Tobacco (Banned)','🚫', FALSE, FALSE, FALSE, FALSE,     0,     0,      0)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 5. ORDERS (WITH PRIVACY-PROTECTED EXACT ADDRESS & V2 QPAY HOOKS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id                             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id                      UUID NOT NULL REFERENCES users(id),
    category_id                    VARCHAR(40) REFERENCES categories(id),
    custom_title                   VARCHAR(140), -- Populated when client posts Custom Work
    is_hard_job                    BOOLEAN NOT NULL DEFAULT FALSE,
    requires_special_verification  BOOLEAN NOT NULL DEFAULT FALSE,
    description                    TEXT NOT NULL,
    category_answers               JSONB NOT NULL DEFAULT '{}'::jsonb,
    scheduled_start_at             TIMESTAMPTZ NOT NULL,
    estimated_duration_min         INTEGER NOT NULL DEFAULT 120,
    region_code                    VARCHAR(16) NOT NULL REFERENCES regions(code),
    approx_area_label              VARCHAR(160) NOT NULL,
    exact_address_encrypted        TEXT NOT NULL, -- Unlocked ONLY during matched/in_progress job
    subtotal_mnt                   INTEGER NOT NULL,
    hard_job_bonus_mnt             INTEGER NOT NULL DEFAULT 0,
    worker_payout_mnt              INTEGER NOT NULL,
    platform_fee_mnt               INTEGER NOT NULL DEFAULT 0,
    agreed_price_mnt               INTEGER NOT NULL,
    payment_method                 VARCHAR(32) NOT NULL DEFAULT 'v1_direct_cash_transfer'
                                   CHECK (payment_method IN ('v1_direct_cash_transfer', 'v2_qpay_escrow')),
    qpay_invoice_id                VARCHAR(120), -- V2 QPay hook
    escrow_status                  VARCHAR(20) NOT NULL DEFAULT 'none'
                                   CHECK (escrow_status IN ('none', 'held', 'released', 'refunded')),
    status                         VARCHAR(20) NOT NULL DEFAULT 'open'
                                   CHECK (status IN ('open', 'matched', 'in_progress', 'completed', 'cancelled')),
    created_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. ACTIVE JOBS & APPEND-ONLY MASKED CHAT
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jobs (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                    UUID UNIQUE NOT NULL REFERENCES orders(id),
    client_id                   UUID NOT NULL REFERENCES users(id),
    worker_id                   UUID NOT NULL REFERENCES users(id),
    matched_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    worker_arrived_at           TIMESTAMPTZ,
    started_at                  TIMESTAMPTZ,
    worker_completed_at         TIMESTAMPTZ,
    client_completed_at         TIMESTAMPTZ,
    masked_call_session_id      VARCHAR(120),
    location_access_expires_at  TIMESTAMPTZ,
    next_checkin_due_at         TIMESTAMPTZ,
    safety_state                VARCHAR(24) NOT NULL DEFAULT 'normal'
                                CHECK (safety_state IN ('normal', 'checkin_overdue', 'sos_active', 'resolved'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id        UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    sender_id     UUID NOT NULL REFERENCES users(id),
    message_text  TEXT NOT NULL,
    image_url     TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. SAFETY CHECK-INS & 5-STAGE ESCALATION AUDIT LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS safety_checkins (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id            UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    target_user_id    UUID NOT NULL REFERENCES users(id),
    checkin_type      VARCHAR(20) NOT NULL CHECK (checkin_type IN ('job_start', 'periodic', 'manual_sos')),
    prompted_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_at            TIMESTAMPTZ NOT NULL,
    responded_at      TIMESTAMPTZ,
    response_method   VARCHAR(24) CHECK (response_method IN ('in_app_tap', 'sms_reply_1', 'voice_keypress_1')),
    status            VARCHAR(20) NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'confirmed_ok', 'missed', 'escalated')),
    foreground_lat    DECIMAL(9, 6),
    foreground_lng    DECIMAL(9, 6)
);

CREATE TABLE IF NOT EXISTS safety_escalations (
    id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id                     UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    checkin_id                 UUID REFERENCES safety_checkins(id),
    trigger_source             VARCHAR(24) NOT NULL
                               CHECK (trigger_source IN ('worker_silence', 'client_silence', 'worker_sos', 'client_sos')),
    current_stage              INTEGER NOT NULL DEFAULT 1 CHECK (current_stage BETWEEN 1 AND 5),
    next_escalation_at         TIMESTAMPTZ NOT NULL,
    stage_audit_log            JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_admin_id          UUID REFERENCES users(id),
    manual_102_call_logged_at  TIMESTAMPTZ,
    phase2_police_payload      JSONB, -- Pre-formatted JSON for Phase 2 automated 102 dispatch
    cancelled_by_im_ok_at      TIMESTAMPTZ,
    resolution_status          VARCHAR(24) NOT NULL DEFAULT 'active_emergency'
                               CHECK (resolution_status IN ('active_emergency', 'false_alarm_im_ok', 'resolved_safe', 'escalated_to_102')),
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. HARASSMENT / SAFETY REPORTS, MUTUAL REVIEWS & FAVORITES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reports (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id            UUID NOT NULL REFERENCES users(id),
    reported_user_id       UUID NOT NULL REFERENCES users(id),
    order_id               UUID REFERENCES orders(id),
    job_id                 UUID REFERENCES jobs(id),
    surface                VARCHAR(24) NOT NULL CHECK (surface IN ('profile', 'order', 'chat', 'active_job')),
    reason                 VARCHAR(24) NOT NULL CHECK (reason IN ('harassment', 'unsafe_behavior', 'no_show', 'fraud', 'other')),
    details                TEXT NOT NULL,
    photo_urls             JSONB NOT NULL DEFAULT '[]'::jsonb,
    chat_history_snapshot  JSONB NOT NULL DEFAULT '[]'::jsonb,
    auto_paused_account    BOOLEAN NOT NULL DEFAULT FALSE,
    status                 VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'resolved')),
    admin_manual_action    VARCHAR(20) NOT NULL DEFAULT 'none'
                           CHECK (admin_manual_action IN ('none', 'warning', 'suspension', 'ban')),
    admin_notes            TEXT,
    reviewed_by_admin_id   UUID REFERENCES users(id),
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id        UUID NOT NULL REFERENCES jobs(id),
    reviewer_id   UUID NOT NULL REFERENCES users(id),
    reviewee_id   UUID NOT NULL REFERENCES users(id),
    stars         INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
    comment       TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS favorite_workers (
    client_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    worker_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (client_id, worker_id)
);

-- Helpful Indexes for Fast District/Aimag Filtering & Safety Desk Queries
CREATE INDEX IF NOT EXISTS idx_users_region_available ON users (region_code, is_available) WHERE role = 'worker';
CREATE INDEX IF NOT EXISTS idx_orders_region_status ON orders (region_code, status);
CREATE INDEX IF NOT EXISTS idx_jobs_active_checkin ON jobs (next_checkin_due_at) WHERE safety_state IN ('normal', 'checkin_overdue');
CREATE INDEX IF NOT EXISTS idx_escalations_active ON safety_escalations (resolution_status, next_escalation_at);