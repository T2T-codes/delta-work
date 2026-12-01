/**
 * ============================================================================
 * ОЙРХОН АЖИЛ (OIRKHON AJIL) — NODE.JS / EXPRESS BACKEND API (V1)
 * ============================================================================
 * Folder path: backend/server.js
 * Place alongside:
 *   - backend/safetyEngine.js
 *   - backend/mongoliaBackendAdapters.js
 *   - database/schema.sql
 *
 * Features:
 * - Strict 16+ Age Gate & 16–17 Guardian OTP Consent verification
 * - Custom Work + Admin-configurable Categories (+10% hard-job bonus, 1% fee)
 * - Construction & Specialized Trade Certificate enforcement
 * - Address Privacy Serializer (hides exact address until match & after completion)
 * - Server-side 15-second background Safety Clock & 5-stage Escalation Runner
 * - CallPro / MessagePro webhook handlers for SMS "1" and Voice keypad "1"
 * - Universal Harassment / Safety Reporting with auto-attached chat snapshot
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import pg from 'pg';

import {
  DEFAULT_SAFETY_CONFIG,
  getCheckinIntervalMinutes,
  evaluateJobSafetyTick,
  triggerImmediateSos,
  cancelEscalationWithImOk,
  buildPhase2PolicePayload
} from './safetyEngine.js';

import {
  MongoliaTelecomAdapter,
  normalizeMongolianPhone,
  serializeOrderForViewer,
  evaluateUserEligibility
} from './mongoliaBackendAdapters.js';

dotenv.config();

const { Pool } = pg;
const app = express();
const PORT = Number(process.env.PORT || 4000);

// Security & JSON body middleware
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || '*' }));
app.use(express.json({ limit: '5mb' }));

// PostgreSQL connection pool (Recommended: Singapore ap-southeast-1 for ~65ms UB latency)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
});

// Mongolian SMS, Automated Voice TTS & Masked Number Adapter (MessagePro + CallPro)
const telecom = new MongoliaTelecomAdapter({
  smsApiKey: process.env.MESSAGEPRO_API_KEY,
  callproApiKey: process.env.CALLPRO_API_KEY
});

// Attach live Safety Desk alert hook onto telecom adapter
telecom.sendHighPriorityPush = async (userId, messageText) => {
  console.log(`[SAFETY_PUSH -> User ${userId}]: ${messageText}`);
  return { ok: true };
};

telecom.notifyAdminSafetyDesk = async (escalation) => {
  console.error(
    `[🆘 SAFETY DESK RED ALERT] Escalation ${escalation.id} on Job ${escalation.jobId} (Stage ${escalation.currentStage})`
  );
  return { ok: true };
};

/**
 * Helper: Load current Admin pricing, bonus %, fee %, and timer settings
 */
async function loadSystemSettings() {
  const { rows } = await pool.query('SELECT * FROM system_settings WHERE id = 1');
  if (rows.length === 0) {
    return {
      hard_job_bonus_pct: 0.1,
      platform_fee_pct: 0.01,
      checkin_interval_min: 30,
      step1_wait_min: 3,
      step2_wait_min: 2,
      step3_wait_min: 2,
      minor_work_start_hour: '08:00:00',
      minor_work_end_hour: '19:00:00',
      custom_job_min_mnt: 15000,
      custom_job_max_mnt: 150000
    };
  }
  return rows[0];
}

/**
 * Helper: Calculate worker payout (+10% hard job bonus) and 1% platform fee
 */
function computePricingBreakdown({ subtotalMnt, isHardJob, settings }) {
  const cleanSubtotal = Math.max(0, Math.round(Number(subtotalMnt)));
  const bonusPct = Number(settings.hard_job_bonus_pct ?? 0.1);
  const feePct = Number(settings.platform_fee_pct ?? 0.01);

  const hardJobBonusMnt = isHardJob ? Math.round(cleanSubtotal * bonusPct) : 0;
  const workerPayoutMnt = cleanSubtotal + hardJobBonusMnt;
  const platformFeeMnt = Math.round(workerPayoutMnt * feePct);
  const agreedPriceMnt = workerPayoutMnt + platformFeeMnt;

  return {
    subtotalMnt: cleanSubtotal,
    hardJobBonusMnt,
    workerPayoutMnt,
    platformFeeMnt,
    agreedPriceMnt
  };
}

/**
 * Simple Header-Based Auth Middleware for V1 Pilot
 * (Replace with signed JWT verification in production)
 */
async function requireUser(req, res, next) {
  try {
    const userId = req.header('x-user-id');
    if (!userId) {
      return res.status(401).json({ error: 'MISSING_AUTH_HEADER' });
    }
    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'USER_NOT_FOUND' });
    }
    const user = rows[0];
    if (['paused_under_review', 'suspended', 'banned'].includes(user.account_status)) {
      return res.status(403).json({
        error: 'ACCOUNT_RESTRICTED',
        accountStatus: user.account_status
      });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'ADMIN_ONLY' });
  }
  next();
}

// ============================================================================
// 1. HEALTH & REGIONS (ALL 9 UB DISTRICTS + 21 AIMAGS)
// ============================================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'oirkhon-ajil-api', version: '1.0.0' });
});

app.get('/api/regions', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT code, region_type, name_mn, name_en, center_lat, center_lng FROM regions WHERE is_active = TRUE ORDER BY region_type DESC, code ASC'
    );
    res.json({ regions: rows });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 2. AUTHENTICATION, HARD 16+ AGE GATE & GUARDIAN VERIFICATION
// ============================================================================
const otpStore = new Map(); // Use Redis in multi-instance production

app.post('/api/auth/send-otp', async (req, res, next) => {
  try {
    const normalized = normalizeMongolianPhone(req.body.phone);
    const code = String(Math.floor(1000 + Math.random() * 9000));
    otpStore.set(normalized.e164, {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000
    });

    await telecom.sendSms(
      normalized.e164,
      `[Ойрхон Ажил] Таны баталгаажуулах код: ${code} (5 минут хүчинтэй)`
    );

    res.json({
      ok: true,
      phoneE164: normalized.e164,
      carrier: normalized.carrier,
      // Returned only when running in local dev/test mode
      devOtpPreview: process.env.NODE_ENV !== 'production' ? code : undefined
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/register', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      phone,
      otpCode,
      role,
      fullName,
      dateOfBirth,
      regionCode,
      preferredLang = 'mn',
      idFrontKey,
      idBackKey,
      selfieKey,
      tradeCertKey,
      guardianName,
      guardianPhone,
      guardianOtpCode
    } = req.body;

    const normalized = normalizeMongolianPhone(phone);
    const savedOtp = otpStore.get(normalized.e164);

    if (!savedOtp || savedOtp.code !== String(otpCode) || Date.now() > savedOtp.expiresAt) {
      return res.status(400).json({ error: 'INVALID_OR_EXPIRED_OTP' });
    }

    // Strict 16+ Verified Date of Birth Check (Blocks under-16 immediately)
    const eligibility = evaluateUserEligibility({ dateOfBirthIso: dateOfBirth });
    if (!eligibility.allowed) {
      return res.status(403).json({
        error: 'UNDER_16_BLOCKED',
        messageMn: 'Уучлаарай, 16-аас доош насны иргэн бүртгүүлэх боломжгүй.',
        messageEn: 'Registration is strictly restricted to people aged 16 and older.'
      });
    }

    if (!['client', 'worker'].includes(role)) {
      return res.status(400).json({ error: 'INVALID_ROLE' });
    }

    // Ages 16–17 require verified guardian contact & consent
    let normalizedGuardian = null;
    if (eligibility.ageTier === 'minor_16_17') {
      if (!guardianName || !guardianPhone) {
        return res.status(400).json({ error: 'GUARDIAN_REQUIRED_FOR_16_17' });
      }
      normalizedGuardian = normalizeMongolianPhone(guardianPhone);
      const savedGuardianOtp = otpStore.get(normalizedGuardian.e164);
      if (!savedGuardianOtp || savedGuardianOtp.code !== String(guardianOtpCode)) {
        return res.status(400).json({ error: 'GUARDIAN_OTP_NOT_VERIFIED' });
      }
    }

    await client.query('BEGIN');

    const userRes = await client.query(
      `INSERT INTO users (
        phone_e164, role, full_name, date_of_birth, age_tier,
        verification_status, region_code, preferred_lang
      ) VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7)
      RETURNING *`,
      [
        normalized.e164,
        role,
        fullName.trim(),
        dateOfBirth,
        eligibility.ageTier,
        regionCode,
        preferredLang
      ]
    );
    const createdUser = userRes.rows[0];

    await client.query(
      `INSERT INTO user_verifications (
        user_id, id_front_key, id_back_key, selfie_key, trade_cert_key
      ) VALUES ($1, $2, $3, $4, $5)`,
      [createdUser.id, idFrontKey, idBackKey, selfieKey, tradeCertKey || null]
    );

    if (normalizedGuardian) {
      await client.query(
        `INSERT INTO emergency_contacts (
          user_id, contact_name, relationship, phone_e164,
          otp_verified_at, minor_consent_at, notify_on_job_accept
        ) VALUES ($1, $2, 'legal_guardian', $3, NOW(), NOW(), TRUE)`,
        [createdUser.id, guardianName.trim(), normalizedGuardian.e164]
      );
    }

    await client.query('COMMIT');
    otpStore.delete(normalized.e164);

    res.status(201).json({
      user: createdUser,
      eligibility,
      messageMn: 'Бүртгэл амжилттай. Админ таны иргэний үнэмлэхийг шалгаж баталгаажуулна.',
      messageEn: 'Registration submitted. An admin will review your National ID shortly.'
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

// ============================================================================
// 3. CATEGORIES, CUSTOM WORK & LIVE PRICE CALCULATOR (+10% BONUS & 1% TAX)
// ============================================================================
app.get('/api/categories', async (_req, res, next) => {
  try {
    const settings = await loadSystemSettings();
    const { rows } = await pool.query(
      'SELECT * FROM categories WHERE is_allowed = TRUE ORDER BY id ASC'
    );
    res.json({
      categories: rows,
      pricingRules: {
        hardJobBonusPct: Number(settings.hard_job_bonus_pct),
        platformFeePct: Number(settings.platform_fee_pct),
        customJobMinMnt: settings.custom_job_min_mnt,
        customJobMaxMnt: settings.custom_job_max_mnt
      }
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 4. WORKER AVAILABILITY & DISCOVERY (ONLY AVAILABLE WORKERS / OPEN ORDERS)
// ============================================================================
app.patch('/api/workers/availability', requireUser, async (req, res, next) => {
  try {
    if (req.user.role !== 'worker') {
      return res.status(403).json({ error: 'WORKERS_ONLY' });
    }
    if (req.user.verification_status !== 'verified') {
      return res.status(403).json({ error: 'ID_VERIFICATION_REQUIRED' });
    }

    const { isAvailable, regionCode } = req.body;
    const currentHour = new Date().getHours();
    const eligibility = evaluateUserEligibility({
      dateOfBirthIso: req.user.date_of_birth,
      tradeCertified: req.user.trade_certified,
      currentHour24: currentHour
    });

    if (isAvailable && !eligibility.canAcceptOrdersNow) {
      return res.status(403).json({
        error: 'MINOR_DAYTIME_ONLY',
        messageMn: '16–17 насны ажилтан зөвхөн өдрийн цагаар (08:00–19:00) ажиллах боломжтой.',
        messageEn: 'Workers aged 16–17 can only go online during daytime hours (08:00–19:00).'
      });
    }

    const { rows } = await pool.query(
      `UPDATE users
       SET is_available = $1, region_code = COALESCE($2, region_code)
       WHERE id = $3
       RETURNING id, full_name, role, age_tier, verification_status, trade_certified, is_available, region_code, rating_avg, rating_count`,
      [Boolean(isAvailable), regionCode || null, req.user.id]
    );

    res.json({ worker: rows[0] });
  } catch (err) {
    next(err);
  }
});

app.get('/api/discovery/workers', requireUser, async (req, res, next) => {
  try {
    const { regionCode } = req.query;
    const params = [];
    let whereClause = `WHERE u.role = 'worker' AND u.is_available = TRUE AND u.verification_status = 'verified' AND u.account_status = 'active'`;

    if (regionCode && regionCode !== 'ALL_MONGOLIA') {
      if (regionCode === 'ALL_UB') {
        whereClause += ` AND u.region_code LIKE 'UB-%'`;
      } else {
        params.push(regionCode);
        whereClause += ` AND u.region_code = $${params.length}`;
      }
    }

    // Never returns exact address or real phone number
    const { rows } = await pool.query(
      `SELECT u.id, u.full_name, u.age_tier, u.verification_status, u.trade_certified,
              u.region_code, u.rating_avg, u.rating_count, r.center_lat AS approx_lat, r.center_lng AS approx_lng
       FROM users u
       LEFT JOIN regions r ON r.code = u.region_code
       ${whereClause}
       ORDER BY u.rating_avg DESC`,
      params
    );

    res.json({ workers: rows });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 5. ORDERS (CREATE WITH CUSTOM WORK + BAND GUARD, LIST & INSTANT MATCH)
// ============================================================================
app.post('/api/orders', requireUser, async (req, res, next) => {
  try {
    if (req.user.role !== 'client') {
      return res.status(403).json({ error: 'CLIENTS_ONLY' });
    }
    if (req.user.verification_status !== 'verified') {
      return res.status(403).json({ error: 'CLIENT_ID_VERIFICATION_REQUIRED' });
    }

    const settings = await loadSystemSettings();
    const {
      categoryId,
      customTitle,
      isHardJob: customHardJobFlag = false,
      requiresSpecialVerification: customTradeFlag = false,
      description,
      categoryAnswers = {},
      scheduledStartAt,
      estimatedDurationMin = 120,
      regionCode,
      approxAreaLabel,
      exactAddress,
      offeredSubtotalMnt
    } = req.body;

    if (!description || !description.trim() || !exactAddress || !exactAddress.trim()) {
      return res.status(400).json({ error: 'DESCRIPTION_AND_EXACT_ADDRESS_REQUIRED' });
    }

    let isHardJob = Boolean(customHardJobFlag);
    let requiresSpecialVerification = Boolean(customTradeFlag);
    let minBand = settings.custom_job_min_mnt;
    let maxBand = settings.custom_job_max_mnt;
    let dbCategoryId = null;

    if (categoryId && categoryId !== 'custom') {
      const catRes = await pool.query('SELECT * FROM categories WHERE id = $1', [categoryId]);
      if (catRes.rows.length === 0 || !catRes.rows[0].is_allowed) {
        return res.status(400).json({ error: 'CATEGORY_PROHIBITED_OR_INVALID' });
      }
      const cat = catRes.rows[0];
      dbCategoryId = cat.id;
      isHardJob = cat.is_hard_job;
      requiresSpecialVerification = cat.requires_special_verification;
      minBand = cat.min_price_mnt;
      maxBand = cat.max_price_mnt;
    } else if (!customTitle || !customTitle.trim()) {
      return res.status(400).json({ error: 'CUSTOM_TITLE_REQUIRED' });
    }

    // Clamp offer strictly inside Admin min-max wage floor/ceiling
    const clampedSubtotal = Math.min(maxBand, Math.max(minBand, Number(offeredSubtotalMnt)));
    const pricing = computePricingBreakdown({
      subtotalMnt: clampedSubtotal,
      isHardJob,
      settings
    });

    const { rows } = await pool.query(
      `INSERT INTO orders (
        client_id, category_id, custom_title, is_hard_job, requires_special_verification,
        description, category_answers, scheduled_start_at, estimated_duration_min,
        region_code, approx_area_label, exact_address_encrypted,
        subtotal_mnt, hard_job_bonus_mnt, worker_payout_mnt, platform_fee_mnt, agreed_price_mnt
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      RETURNING *`,
      [
        req.user.id,
        dbCategoryId,
        customTitle ? customTitle.trim() : null,
        isHardJob,
        requiresSpecialVerification,
        description.trim(),
        JSON.stringify(categoryAnswers),
        scheduledStartAt || new Date(Date.now() + 3600 * 1000).toISOString(),
        estimatedDurationMin,
        regionCode,
        approxAreaLabel,
        exactAddress.trim(),
        pricing.subtotalMnt,
        pricing.hardJobBonusMnt,
        pricing.workerPayoutMnt,
        pricing.platformFeeMnt,
        pricing.agreedPriceMnt
      ]
    );

    const safeSerialized = serializeOrderForViewer({
      order: {
        ...rows[0],
        approx_area: rows[0].approx_area_label,
        exact_address: rows[0].exact_address_encrypted
      },
      viewerUser: req.user,
      activeJob: null
    });

    res.status(201).json({ order: safeSerialized });
  } catch (err) {
    next(err);
  }
});

app.get('/api/orders', requireUser, async (req, res, next) => {
  try {
    const { regionCode } = req.query;
    const params = [];
    let whereClause = `WHERE o.status = 'open'`;

    if (regionCode && regionCode !== 'ALL_MONGOLIA') {
      if (regionCode === 'ALL_UB') {
        whereClause += ` AND o.region_code LIKE 'UB-%'`;
      } else {
        params.push(regionCode);
        whereClause += ` AND o.region_code = $${params.length}`;
      }
    }

    const { rows } = await pool.query(
      `SELECT o.*, r.center_lat AS approx_lat, r.center_lng AS approx_lng,
              u.full_name AS client_name, u.rating_avg AS client_rating
       FROM orders o
       JOIN users u ON u.id = o.client_id
       LEFT JOIN regions r ON r.code = o.region_code
       ${whereClause}
       ORDER BY o.created_at DESC`,
      params
    );

    // Strips exact address from every open order before match
    const sanitizedOrders = rows.map((row) => ({
      ...serializeOrderForViewer({
        order: {
          ...row,
          approx_area: row.approx_area_label,
          exact_address: row.exact_address_encrypted
        },
        viewerUser: req.user,
        activeJob: null
      }),
      clientName: row.client_name,
      clientRating: row.client_rating
    }));

    res.json({ orders: sanitizedOrders });
  } catch (err) {
    next(err);
  }
});

// Worker Accepts Order -> Enforces Age 16–17 & Trade Certificate Rules + Notifies Guardian
app.post('/api/orders/:id/accept', requireUser, async (req, res, next) => {
  const client = await pool.connect();
  try {
    if (req.user.role !== 'worker' || req.user.verification_status !== 'verified') {
      return res.status(403).json({ error: 'VERIFIED_WORKER_ONLY' });
    }

    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT o.*, c.allowed_for_minors
       FROM orders o
       LEFT JOIN categories c ON c.id = o.category_id
       WHERE o.id = $1 FOR UPDATE`,
      [req.params.id]
    );

    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'ORDER_NOT_FOUND' });
    }

    const order = orderRes.rows[0];
    if (order.status !== 'open') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'ORDER_ALREADY_MATCHED' });
    }

    const eligibility = evaluateUserEligibility({
      dateOfBirthIso: req.user.date_of_birth,
      tradeCertified: req.user.trade_certified,
      currentHour24: new Date().getHours()
    });

    // Enforce Minor 16–17 Safeguards
    if (eligibility.ageTier === 'minor_16_17') {
      if (!eligibility.canAcceptOrdersNow) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'MINOR_DAYTIME_ONLY' });
      }
      if (order.is_hard_job || order.requires_special_verification || order.allowed_for_minors === false) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'CATEGORY_RESTRICTED_FOR_16_17' });
      }
    }

    // Enforce Construction / Specialized Trade Certificate Lock
    if (order.requires_special_verification && !req.user.trade_certified) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: 'TRADE_VERIFICATION_REQUIRED',
        messageMn: 'Тусгай баталгаажуулалтгүйгээр барилга/мэргэжлийн ажил хийх хууль бус.',
        messageEn: 'Unauthorized construction or specialized trade work is prohibited.'
      });
    }

    // Fetch Client & Guardian details for masked bridge and minor SMS notification
    const clientUserRes = await client.query('SELECT * FROM users WHERE id = $1', [order.client_id]);
    const clientUser = clientUserRes.rows[0];

    const callBridge = telecom.createMaskedCallBridge({
      jobId: order.id,
      clientPhoneReal: clientUser.phone_e164,
      workerPhoneReal: req.user.phone_e164
    });

    await client.query(`UPDATE orders SET status = 'matched' WHERE id = $1`, [order.id]);

    const jobRes = await client.query(
      `INSERT INTO jobs (order_id, client_id, worker_id, masked_call_session_id)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [order.id, order.client_id, req.user.id, callBridge.sessionId]
    );

    // Notify Parent/Guardian automatically if Worker is 16–17
    if (eligibility.notifyGuardianOnEveryJob) {
      const guardianRes = await client.query(
        'SELECT * FROM emergency_contacts WHERE user_id = $1 LIMIT 1',
        [req.user.id]
      );
      if (guardianRes.rows.length > 0) {
        const g = guardianRes.rows[0];
        await telecom.sendSms(
          g.phone_e164,
          `[Ойрхон Ажил Мэдэгдэл] Таны хүүхэд/асрамжийн ${req.user.full_name} шинэ ажил авлаа (#${order.id.slice(0, 8)}). Бүс: ${order.approx_area_label}. Ажил эхлэхэд хяналтын систем идэвхжинэ.`
        );
      }
    }

    await client.query('COMMIT');

    // Now return unlocked exact address to matched worker
    const unlockedOrder = serializeOrderForViewer({
      order: {
        ...order,
        status: 'matched',
        approx_area: order.approx_area_label,
        exact_address: order.exact_address_encrypted
      },
      viewerUser: req.user,
      activeJob: { worker_id: req.user.id, status: 'matched' }
    });

    res.json({
      job: jobRes.rows[0],
      order: unlockedOrder,
      maskedProxyNumber: callBridge.proxyNumber
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

// ============================================================================
// 6. ACTIVE JOB LIFECYCLE, CHECK-INS ("I'M OK"), SOS & COMPLETION
// ============================================================================
app.post('/api/jobs/:id/arrive', requireUser, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT j.*, o.estimated_duration_min, o.is_hard_job, u.age_tier
       FROM jobs j
       JOIN orders o ON o.id = j.order_id
       JOIN users u ON u.id = j.worker_id
       WHERE j.id = $1 AND j.worker_id = $2`,
      [req.params.id, req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'JOB_NOT_FOUND' });

    const job = rows[0];
    const intervalMin = getCheckinIntervalMinutes({
      estimatedDurationMin: job.estimated_duration_min,
      workerIsMinor: job.age_tier === 'minor_16_17',
      isHardJob: job.is_hard_job
    });

    const nextDue = new Date(Date.now() + intervalMin * 60 * 1000).toISOString();

    await pool.query(`UPDATE orders SET status = 'in_progress' WHERE id = $1`, [job.order_id]);
    const updatedJobRes = await pool.query(
      `UPDATE jobs
       SET worker_arrived_at = NOW(), started_at = NOW(),
           next_checkin_due_at = $1, safety_state = 'normal'
       WHERE id = $2
       RETURNING *`,
      [nextDue, job.id]
    );

    await pool.query(
      `INSERT INTO safety_checkins (job_id, target_user_id, checkin_type, due_at, responded_at, response_method, status)
       VALUES ($1, $2, 'job_start', NOW(), NOW(), 'in_app_tap', 'confirmed_ok')`,
      [job.id, req.user.id]
    );

    res.json({ job: updatedJobRes.rows[0], checkinIntervalMin: intervalMin });
  } catch (err) {
    next(err);
  }
});

app.post('/api/jobs/:id/im-ok', requireUser, async (req, res, next) => {
  try {
    const { lat = null, lng = null } = req.body;
    const jobRes = await pool.query(
      `SELECT j.*, o.estimated_duration_min, o.is_hard_job, u.age_tier
       FROM jobs j
       JOIN orders o ON o.id = j.order_id
       JOIN users u ON u.id = j.worker_id
       WHERE j.id = $1 AND (j.worker_id = $2 OR j.client_id = $2)`,
      [req.params.id, req.user.id]
    );
    if (jobRes.rows.length === 0) return res.status(404).json({ error: 'JOB_NOT_FOUND' });
    const jobRow = jobRes.rows[0];

    const escRes = await pool.query(
      `SELECT * FROM safety_escalations
       WHERE job_id = $1 AND resolution_status = 'active_emergency'
       ORDER BY created_at DESC LIMIT 1`,
      [jobRow.id]
    );
    const activeEsc = escRes.rows[0] || null;

    const outcome = cancelEscalationWithImOk({
      job: {
        orderId: jobRow.order_id,
        estimatedDurationMin: jobRow.estimated_duration_min,
        workerIsMinor: jobRow.age_tier === 'minor_16_17',
        isHardJob: jobRow.is_hard_job
      },
      activeEscalation: activeEsc
        ? {
            ...activeEsc,
            currentStage: activeEsc.current_stage,
            stageAuditLog: activeEsc.stage_audit_log
          }
        : null,
      responseMethod: 'in_app_tap'
    });

    await pool.query(
      `UPDATE jobs SET safety_state = 'normal', next_checkin_due_at = $1 WHERE id = $2`,
      [new Date(outcome.job.nextCheckinDueAtMs).toISOString(), jobRow.id]
    );

    await pool.query(
      `INSERT INTO safety_checkins (job_id, target_user_id, checkin_type, due_at, responded_at, response_method, status, foreground_lat, foreground_lng)
       VALUES ($1, $2, 'periodic', NOW(), NOW(), 'in_app_tap', 'confirmed_ok', $3, $4)`,
      [jobRow.id, req.user.id, lat, lng]
    );

    if (activeEsc && outcome.escalation) {
      await pool.query(
        `UPDATE safety_escalations
         SET resolution_status = 'false_alarm_im_ok',
             cancelled_by_im_ok_at = NOW(),
             stage_audit_log = $1::jsonb
         WHERE id = $2`,
        [JSON.stringify(outcome.escalation.stageAuditLog), activeEsc.id]
      );

      if (outcome.incrementFalseAlarm) {
        await pool.query(
          'UPDATE users SET false_alarm_count = false_alarm_count + 1 WHERE id = $1',
          [req.user.id]
        );
      }
    }

    res.json({
      ok: true,
      nextCheckinDueAt: new Date(outcome.job.nextCheckinDueAtMs).toISOString(),
      cancelledEscalation: Boolean(activeEsc)
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/jobs/:id/sos', requireUser, async (req, res, next) => {
  try {
    const jobRes = await pool.query(
      `SELECT j.*, o.region_code, o.exact_address_encrypted,
              w.full_name AS worker_name, w.phone_e164 AS worker_phone, w.age_tier AS worker_age_tier,
              c.full_name AS client_name, c.phone_e164 AS client_phone
       FROM jobs j
       JOIN orders o ON o.id = j.order_id
       JOIN users w ON w.id = j.worker_id
       JOIN users c ON c.id = j.client_id
       WHERE j.id = $1 AND (j.worker_id = $2 OR j.client_id = $2)`,
      [req.params.id, req.user.id]
    );
    if (jobRes.rows.length === 0) return res.status(404).json({ error: 'JOB_NOT_FOUND' });
    const row = jobRes.rows[0];

    const guardianRes = await pool.query(
      'SELECT * FROM emergency_contacts WHERE user_id = $1 LIMIT 1',
      [req.user.id]
    );
    const guardian = guardianRes.rows[0]
      ? { name: guardianRes.rows[0].contact_name, phone: guardianRes.rows[0].phone_e164 }
      : null;

    const triggeredByRole = req.user.id === row.worker_id ? 'worker' : 'client';

    const sosResult = await triggerImmediateSos({
      job: {
        orderId: row.order_id,
        regionCode: row.region_code,
        exactAddress: row.exact_address_encrypted,
        workerId: row.worker_id,
        workerName: row.worker_name,
        workerPhoneReal: row.worker_phone,
        workerIsMinor: row.worker_age_tier === 'minor_16_17',
        clientId: row.client_id,
        clientName: row.client_name,
        clientPhoneReal: row.client_phone,
        guardian
      },
      triggeredByRole,
      telecomGateway: telecom
    });

    await pool.query(`UPDATE jobs SET safety_state = 'sos_active' WHERE id = $1`, [row.id]);
    const escInsert = await pool.query(
      `INSERT INTO safety_escalations (
        job_id, trigger_source, current_stage, next_escalation_at,
        stage_audit_log, phase2_police_payload, resolution_status
      ) VALUES ($1, $2, 5, NOW(), $3::jsonb, $4::jsonb, 'active_emergency')
      RETURNING *`,
      [
        row.id,
        sosResult.escalation.triggerSource,
        JSON.stringify(sosResult.escalation.stageAuditLog),
        JSON.stringify(sosResult.escalation.phase2PolicePayload)
      ]
    );

    res.status(201).json({ escalation: escInsert.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Mutual Job Completion -> Revokes Worker Access to Exact Address Immediately
app.post('/api/jobs/:id/complete', requireUser, async (req, res, next) => {
  try {
    const jobRes = await pool.query('SELECT * FROM jobs WHERE id = $1', [req.params.id]);
    if (jobRes.rows.length === 0) return res.status(404).json({ error: 'JOB_NOT_FOUND' });
    const job = jobRes.rows[0];

    const isWorker = req.user.id === job.worker_id;
    const isClient = req.user.id === job.client_id;
    if (!isWorker && !isClient) return res.status(403).json({ error: 'NOT_PARTICIPANT' });

    const field = isWorker ? 'worker_completed_at' : 'client_completed_at';
    const updatedRes = await pool.query(
      `UPDATE jobs SET ${field} = NOW() WHERE id = $1 RETURNING *`,
      [job.id]
    );
    const updated = updatedRes.rows[0];

    if (updated.worker_completed_at && updated.client_completed_at) {
      await pool.query(`UPDATE orders SET status = 'completed' WHERE id = $1`, [updated.order_id]);
      await pool.query(
        `UPDATE jobs SET safety_state = 'resolved', location_access_expires_at = NOW() WHERE id = $1`,
        [updated.id]
      );
    }

    res.json({
      job: updated,
      addressRevoked: Boolean(updated.worker_completed_at && updated.client_completed_at)
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 7. CALLPRO / MESSAGEPRO WEBHOOKS (SMS REPLY "1" OR VOICE KEYPAD "1")
// ============================================================================
app.post('/api/webhooks/telecom/im-ok', async (req, res, next) => {
  try {
    const { fromPhone, digitsOrText, channel } = req.body;
    if (String(digitsOrText || '').trim() !== '1') {
      return res.json({ ignored: true });
    }

    const normalized = normalizeMongolianPhone(fromPhone);
    const userRes = await pool.query('SELECT * FROM users WHERE phone_e164 = $1', [
      normalized.e164
    ]);
    if (userRes.rows.length === 0) return res.json({ ignored: true });
    const user = userRes.rows[0];

    const activeJobRes = await pool.query(
      `SELECT * FROM jobs
       WHERE (worker_id = $1 OR client_id = $1)
         AND safety_state IN ('normal', 'checkin_overdue', 'sos_active')
       ORDER BY started_at DESC LIMIT 1`,
      [user.id]
    );
    if (activeJobRes.rows.length === 0) return res.json({ ignored: true });
    const job = activeJobRes.rows[0];

    const responseMethod = channel === 'voice' ? 'voice_keypress_1' : 'sms_reply_1';
    const nextDue = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    await pool.query(
      `UPDATE jobs SET safety_state = 'normal', next_checkin_due_at = $1 WHERE id = $2`,
      [nextDue, job.id]
    );
    await pool.query(
      `UPDATE safety_escalations
       SET resolution_status = 'false_alarm_im_ok', cancelled_by_im_ok_at = NOW()
       WHERE job_id = $1 AND resolution_status = 'active_emergency'`,
      [job.id]
    );

    res.json({ ok: true, responseMethod, jobId: job.id });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 8. HARASSMENT / SAFETY REPORTS (AUTO-ATTACHES CHAT SNAPSHOT)
// ============================================================================
app.post('/api/reports', requireUser, async (req, res, next) => {
  try {
    const {
      reportedUserId,
      orderId = null,
      jobId = null,
      surface,
      reason,
      details,
      photoUrls = []
    } = req.body;

    let chatSnapshot = [];
    if (jobId) {
      const chatRes = await pool.query(
        'SELECT sender_id, message_text, image_url, created_at FROM chat_messages WHERE job_id = $1 ORDER BY created_at ASC',
        [jobId]
      );
      chatSnapshot = chatRes.rows;
    }

    const isSerious = ['harassment', 'unsafe_behavior'].includes(reason);
    if (isSerious && reportedUserId) {
      await pool.query(
        `UPDATE users SET account_status = 'paused_under_review' WHERE id = $1`,
        [reportedUserId]
      );
    }

    const { rows } = await pool.query(
      `INSERT INTO reports (
        reporter_id, reported_user_id, order_id, job_id, surface,
        reason, details, photo_urls, chat_history_snapshot, auto_paused_account
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10)
      RETURNING *`,
      [
        req.user.id,
        reportedUserId,
        orderId,
        jobId,
        surface,
        reason,
        details,
        JSON.stringify(photoUrls),
        JSON.stringify(chatSnapshot),
        isSerious
      ]
    );

    res.status(201).json({ report: rows[0] });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 9. ADMIN DASHBOARD ROUTES (SAFETY DESK, VERIFICATIONS, REPORTS, SETTINGS)
// ============================================================================
app.get('/api/admin/safety-desk', requireUser, requireAdmin, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*, j.order_id, o.exact_address_encrypted AS exact_address, o.region_code,
              w.full_name AS worker_name, w.phone_e164 AS worker_phone, w.age_tier AS worker_age_tier,
              c.full_name AS client_name, c.phone_e164 AS client_phone
       FROM safety_escalations e
       JOIN jobs j ON j.id = e.job_id
       JOIN orders o ON o.id = j.order_id
       JOIN users w ON w.id = j.worker_id
       JOIN users c ON c.id = j.client_id
       WHERE e.resolution_status = 'active_emergency'
       ORDER BY e.created_at DESC`
    );
    res.json({ activeEscalations: rows });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/safety-desk/:id/log-102-call', requireUser, requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE safety_escalations
       SET manual_102_call_logged_at = NOW(),
           assigned_admin_id = $1,
           resolution_status = 'escalated_to_102'
       WHERE id = $2
       RETURNING *`,
      [req.user.id, req.params.id]
    );
    res.json({ escalation: rows[0] });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/admin/verifications/:id', requireUser, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { status, tradeCertified = false, rejectionReason = null } = req.body;
    await client.query('BEGIN');

    const verRes = await client.query(
      `UPDATE user_verifications
       SET status = $1, reviewed_by_admin_id = $2, rejection_reason = $3, reviewed_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [status, req.user.id, rejectionReason, req.params.id]
    );
    if (verRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'VERIFICATION_NOT_FOUND' });
    }

    const ver = verRes.rows[0];
    await client.query(
      `UPDATE users
       SET verification_status = $1, trade_certified = $2
       WHERE id = $3`,
      [status, Boolean(tradeCertified), ver.user_id]
    );

    await client.query('COMMIT');
    res.json({ verification: ver });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

app.patch('/api/admin/reports/:id', requireUser, requireAdmin, async (req, res, next) => {
  try {
    const { status, adminManualAction, adminNotes = '' } = req.body;
    const { rows } = await pool.query(
      `UPDATE reports
       SET status = COALESCE($1, status),
           admin_manual_action = COALESCE($2, admin_manual_action),
           admin_notes = $3,
           reviewed_by_admin_id = $4
       WHERE id = $5
       RETURNING *`,
      [status || null, adminManualAction || null, adminNotes, req.user.id, req.params.id]
    );
    res.json({ report: rows[0] });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/admin/settings', requireUser, requireAdmin, async (req, res, next) => {
  try {
    const {
      hardJobBonusPct,
      platformFeePct,
      checkinIntervalMin,
      step1WaitMin,
      step2WaitMin,
      step3WaitMin
    } = req.body;

    const { rows } = await pool.query(
      `UPDATE system_settings
       SET hard_job_bonus_pct = COALESCE($1, hard_job_bonus_pct),
           platform_fee_pct = COALESCE($2, platform_fee_pct),
           checkin_interval_min = COALESCE($3, checkin_interval_min),
           step1_wait_min = COALESCE($4, step1_wait_min),
           step2_wait_min = COALESCE($5, step2_wait_min),
           step3_wait_min = COALESCE($6, step3_wait_min),
           updated_at = NOW()
       WHERE id = 1
       RETURNING *`,
      [
        hardJobBonusPct ?? null,
        platformFeePct ?? null,
        checkinIntervalMin ?? null,
        step1WaitMin ?? null,
        step2WaitMin ?? null,
        step3WaitMin ?? null
      ]
    );
    res.json({ settings: rows[0] });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// 10. SERVER-SIDE 15-SECOND BACKGROUND SAFETY WORKER
// ============================================================================
async function runSafetyBackgroundSweep() {
  try {
    const settings = await loadSystemSettings();
    const config = {
      ...DEFAULT_SAFETY_CONFIG,
      stage1WaitMin: settings.step1_wait_min,
      stage2WaitMin: settings.step2_wait_min,
      stage3WaitMin: settings.step3_wait_min
    };

    const { rows: activeJobs } = await pool.query(
      `SELECT j.*, o.region_code, o.exact_address_encrypted, o.is_hard_job,
              w.full_name AS worker_name, w.phone_e164 AS worker_phone, w.age_tier AS worker_age_tier,
              c.full_name AS client_name, c.phone_e164 AS client_phone
       FROM jobs j
       JOIN orders o ON o.id = j.order_id
       JOIN users w ON w.id = j.worker_id
       JOIN users c ON c.id = j.client_id
       WHERE j.started_at IS NOT NULL
         AND j.safety_state IN ('normal', 'checkin_overdue')`
    );

    for (const row of activeJobs) {
      const escRes = await pool.query(
        `SELECT * FROM safety_escalations
         WHERE job_id = $1 AND resolution_status = 'active_emergency'
         ORDER BY created_at DESC LIMIT 1`,
        [row.id]
      );
      const existingEsc = escRes.rows[0] || null;

      const guardianRes = await pool.query(
        'SELECT * FROM emergency_contacts WHERE user_id = $1 LIMIT 1',
        [row.worker_id]
      );
      const guardian = guardianRes.rows[0]
        ? { name: guardianRes.rows[0].contact_name, phone: guardianRes.rows[0].phone_e164 }
        : null;

      const tickResult = await evaluateJobSafetyTick({
        job: {
          orderId: row.order_id,
          phase: 'in_progress',
          regionCode: row.region_code,
          exactAddress: row.exact_address_encrypted,
          isHardJob: row.is_hard_job,
          workerId: row.worker_id,
          workerName: row.worker_name,
          workerPhoneReal: row.worker_phone,
          workerIsMinor: row.worker_age_tier === 'minor_16_17',
          clientId: row.client_id,
          clientName: row.client_name,
          clientPhoneReal: row.client_phone,
          guardian,
          safetyState: row.safety_state,
          nextCheckinDueAtMs: new Date(row.next_checkin_due_at).getTime()
        },
        activeEscalation: existingEsc
          ? {
              id: existingEsc.id,
              jobId: row.order_id,
              triggerSource: existingEsc.trigger_source,
              direction: 'worker_target',
              currentStage: existingEsc.current_stage,
              createdAt: existingEsc.created_at,
              nextEscalationAtMs: new Date(existingEsc.next_escalation_at).getTime(),
              resolutionStatus: existingEsc.resolution_status,
              stageAuditLog: existingEsc.stage_audit_log
            }
          : null,
        config,
        telecomGateway: telecom
      });

      if (tickResult.escalation && !existingEsc) {
        await pool.query(`UPDATE jobs SET safety_state = 'checkin_overdue' WHERE id = $1`, [row.id]);
        await pool.query(
          `INSERT INTO safety_escalations (
            job_id, trigger_source, current_stage, next_escalation_at, stage_audit_log, resolution_status
          ) VALUES ($1, $2, $3, $4, $5::jsonb, 'active_emergency')`,
          [
            row.id,
            tickResult.escalation.triggerSource,
            tickResult.escalation.currentStage,
            new Date(tickResult.escalation.nextEscalationAtMs).toISOString(),
            JSON.stringify(tickResult.escalation.stageAuditLog)
          ]
        );
      } else if (tickResult.escalation && existingEsc) {
        const nextEscAt =
          tickResult.escalation.nextEscalationAtMs === Infinity
            ? new Date(Date.now() + 86400 * 1000).toISOString()
            : new Date(tickResult.escalation.nextEscalationAtMs).toISOString();

        await pool.query(`UPDATE jobs SET safety_state = $1 WHERE id = $2`, [
          tickResult.job.safetyState,
          row.id
        ]);
        await pool.query(
          `UPDATE safety_escalations
           SET current_stage = $1,
               next_escalation_at = $2,
               stage_audit_log = $3::jsonb,
               phase2_police_payload = $4::jsonb
           WHERE id = $5`,
          [
            tickResult.escalation.currentStage,
            nextEscAt,
            JSON.stringify(tickResult.escalation.stageAuditLog),
            JSON.stringify(
              tickResult.escalation.phase2PolicePayload ||
                buildPhase2PolicePayload({ job: row, escalation: tickResult.escalation })
            ),
            existingEsc.id
          ]
        );
      }
    }
  } catch (err) {
    console.error('[SAFETY_WORKER_ERROR]', err.message);
  }
}

// Global JSON error handler
app.use((err, _req, res, _next) => {
  console.error('[API_ERROR]', err);
  res.status(400).json({ error: err.message || 'INTERNAL_SERVER_ERROR' });
});

app.listen(PORT, () => {
  console.log(`Ойрхон Ажил API running on port ${PORT}`);
  // Poll active jobs every 15 seconds regardless of whether user browsers stay open
  setInterval(runSafetyBackgroundSweep, 15 * 1000);
});