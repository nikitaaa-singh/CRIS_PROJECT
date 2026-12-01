import express, { type Response } from 'express';
import { and, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  activityLogs,
  landAssets,
  landBoundaries,
  surveys,
  users,
} from '../../src/db/schema.ts';
import {
  type SupportedGeometry,
  validateAndComputeGeoJson,
} from '../../src/lib/geoUtils.ts';
import type { ParcelTimelineEvent } from '../../src/types/cris.ts';
import { type AuthRequest, requireAuth, requireRole, toSafeDbUser } from '../middleware/auth.ts';
import { ensureDemoDataSeeded } from '../seed.ts';
import { authRouter } from './authRoutes.ts';

export const apiRouter = express.Router();

const VALID_STATUSES = [
  'ACTIVE',
  'VACANT',
  'LEASED',
  'ENCROACHED',
  'UNDER_LITIGATION',
] as const;

const VALID_ROLES = ['ADMIN', 'OFFICER', 'VIEWER'] as const;
const VALID_VERIFICATION = ['VERIFIED', 'PENDING', 'DRAFT'] as const;
const VALID_SURVEY_STATUS = ['ACTIVE', 'COMPLETED', 'FLAGGED'] as const;

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

async function logActivity(
  actorEmail: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityCode: string,
  summary: string
) {
  try {
    await db.insert(activityLogs).values({
      actorEmail,
      actorRole,
      action,
      entityType,
      entityCode,
      summary,
    });
  } catch (err) {
    console.error('Activity log insert failed:', err);
  }
}

function buildAssetFilterConditions(query: Record<string, unknown>): SQL[] {
  const conditions: SQL[] = [];
  const zone = typeof query.zone === 'string' ? query.zone.trim() : '';
  const division = typeof query.division === 'string' ? query.division.trim() : '';
  const state = typeof query.state === 'string' ? query.state.trim() : '';
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const search = typeof query.search === 'string' ? query.search.trim() : '';

  if (zone) conditions.push(eq(landAssets.zone, zone));
  if (division) conditions.push(eq(landAssets.division, division));
  if (state) conditions.push(eq(landAssets.state, state));
  if (status) conditions.push(eq(landAssets.landStatus, status));
  if (search) {
    const pattern = `%${search}%`;
    const searchCond = or(
      ilike(landAssets.assetCode, pattern),
      ilike(landAssets.plotNo, pattern),
      ilike(landAssets.title, pattern),
      ilike(landAssets.station, pattern),
      ilike(landAssets.district, pattern)
    );
    if (searchCond) conditions.push(searchCond);
  }
  return conditions;
}

function sendDbError(res: Response, err: unknown, fallback: string) {
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
}

apiRouter.use('/auth', authRouter);

apiRouter.use(requireAuth);

// Current authenticated user + automatic idempotent demo seed on first login
apiRouter.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    await ensureDemoDataSeeded(req.dbUser!.email);
    return res.json({ user: req.dbUser });
  } catch (err) {
    return sendDbError(res, err, 'Failed to load user profile.');
  }
});

// ========================
// USER MANAGEMENT (ADMIN)
// ========================
apiRouter.get('/users', requireRole(['ADMIN']), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        zoneAccess: users.zoneAccess,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));
    return res.json({ users: rows });
  } catch (err) {
    return sendDbError(res, err, 'Failed to fetch users.');
  }
});

apiRouter.put('/users/:id/role', requireRole(['ADMIN']), async (req: AuthRequest, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }

  const { role, zoneAccess, isActive } = req.body ?? {};
  if (role && !VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid role. Must be ADMIN, OFFICER, or VIEWER.' });
  }

  try {
    const existing = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (existing[0].uid === req.dbUser!.uid && ((role && role !== 'ADMIN') || isActive === false)) {
      return res.status(400).json({
        error: 'You cannot downgrade or deactivate your own active Admin account.',
      });
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(role ? { role } : {}),
        ...(typeof zoneAccess === 'string' ? { zoneAccess: zoneAccess.trim() || 'ALL' } : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {}),
      })
      .where(eq(users.id, userId))
      .returning();

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'ROLE_CHANGE',
      'USER',
      updated.email,
      `Updated access for ${updated.email} to ${updated.role} (${updated.zoneAccess}).`
    );

    return res.json({ user: toSafeDbUser(updated) });
  } catch (err) {
    return sendDbError(res, err, 'Failed to update user role.');
  }
});

// ========================
// LAND ASSETS CRUD & TIMELINE
// ========================
apiRouter.get('/land-assets', async (req: AuthRequest, res) => {
  try {
    await ensureDemoDataSeeded(req.dbUser!.email);
    const conditions = buildAssetFilterConditions(req.query as Record<string, unknown>);

    const rows = await db
      .select({
        asset: landAssets,
        boundary: landBoundaries,
      })
      .from(landAssets)
      .leftJoin(landBoundaries, eq(landAssets.id, landBoundaries.landAssetId))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(landAssets.assetCode);

    const formatted = rows.map((r) => ({
      ...r.asset,
      boundary: r.boundary ?? null,
    }));

    return res.json({ assets: formatted });
  } catch (err) {
    return sendDbError(res, err, 'Failed to fetch land assets.');
  }
});

apiRouter.get('/land-assets/:id/timeline', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid land asset ID.' });
  }

  try {
    const [asset] = await db.select().from(landAssets).where(eq(landAssets.id, id)).limit(1);
    if (!asset) {
      return res.status(404).json({ error: 'Land asset not found.' });
    }

    const [boundary] = await db
      .select()
      .from(landBoundaries)
      .where(eq(landBoundaries.landAssetId, id))
      .limit(1);

    const assetSurveys = await db
      .select()
      .from(surveys)
      .where(eq(surveys.landAssetId, id))
      .orderBy(desc(surveys.surveyDate));

    const logs = await db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.entityCode, asset.assetCode))
      .orderBy(desc(activityLogs.createdAt))
      .limit(20);

    const hidePii = req.dbUser!.role !== 'ADMIN';
    const events: ParcelTimelineEvent[] = [];

    events.push({
      id: `asset-${asset.id}`,
      timestamp: asset.createdAt.toISOString(),
      category: 'ASSET',
      title: `Parcel ${asset.assetCode} Registered`,
      detail: `${asset.title} (${(asset.areaSqm / 10000).toFixed(2)} ha) in ${asset.zone}/${asset.division}`,
      actor: asset.isDemo ? 'DEMO SEED' : 'Registry Officer',
    });

    if (boundary) {
      events.push({
        id: `boundary-${boundary.id}`,
        timestamp: boundary.updatedAt.toISOString(),
        category: 'BOUNDARY',
        title: `${boundary.geometryType} Boundary (${boundary.verificationStatus})`,
        detail: `${(boundary.calculatedAreaSqm / 10000).toFixed(2)} ha · ${boundary.vertexCount} vertices · ${Math.round(boundary.perimeterMeters)} m perimeter`,
        actor: boundary.surveyDate ? `Survey ${boundary.surveyDate}` : 'GIS Survey',
      });
    }

    assetSurveys.forEach((s) => {
      events.push({
        id: `survey-${s.id}`,
        timestamp: `${s.surveyDate}T09:00:00.000Z`,
        category: 'SURVEY',
        title: `${s.surveyCode} · ${s.surveyType} (${s.status})`,
        detail: s.remarks || `Field inspection by ${s.surveyorName}`,
        actor: s.surveyorName,
      });
    });

    logs.forEach((l) => {
      events.push({
        id: `log-${l.id}`,
        timestamp: l.createdAt.toISOString(),
        category: l.action === 'GOV_VERIFY' ? 'GOV_VERIFY' : 'AUDIT',
        title: `${l.action} · ${l.entityType}`,
        detail: l.summary,
        actor: hidePii ? maskEmail(l.actorEmail) : l.actorEmail,
      });
    });

    events.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return res.json({ timeline: events });
  } catch (err) {
    return sendDbError(res, err, 'Failed to build parcel timeline.');
  }
});

apiRouter.get('/land-assets/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid land asset ID.' });
  }

  try {
    const rows = await db
      .select({ asset: landAssets, boundary: landBoundaries })
      .from(landAssets)
      .leftJoin(landBoundaries, eq(landAssets.id, landBoundaries.landAssetId))
      .where(eq(landAssets.id, id))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Land asset not found.' });
    }

    return res.json({
      asset: {
        ...rows[0].asset,
        boundary: rows[0].boundary ?? null,
      },
    });
  } catch (err) {
    return sendDbError(res, err, 'Failed to load land asset details.');
  }
});

apiRouter.post('/land-assets', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const assetCode = String(b.assetCode ?? '').trim().toUpperCase();
  const plotNo = String(b.plotNo ?? '').trim();
  const title = String(b.title ?? '').trim();
  const zone = String(b.zone ?? '').trim().toUpperCase();
  const division = String(b.division ?? '').trim();
  const station = String(b.station ?? '').trim();
  const state = String(b.state ?? '').trim();
  const district = String(b.district ?? '').trim();
  const village = String(b.village ?? '').trim();
  const address = String(b.address ?? '').trim();
  const areaSqm = Number(b.areaSqm);
  const landStatus = String(b.landStatus ?? 'ACTIVE').trim();
  const ownershipDetails = String(b.ownershipDetails ?? 'Indian Railways').trim();
  const landUse = String(b.landUse ?? 'Operational').trim();
  const latitude = Number(b.latitude);
  const longitude = Number(b.longitude);

  if (!assetCode || !plotNo || !title || !zone || !division || !station || !state || !district) {
    return res.status(400).json({
      error: 'Required fields: assetCode, plotNo, title, zone, division, station, state, district.',
    });
  }
  if (!Number.isFinite(areaSqm) || areaSqm <= 0) {
    return res.status(400).json({ error: 'Area (m²) must be a positive number.' });
  }
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    return res.status(400).json({ error: 'Latitude must be between -90 and 90.' });
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return res.status(400).json({ error: 'Longitude must be between -180 and 180.' });
  }
  if (!VALID_STATUSES.includes(landStatus as (typeof VALID_STATUSES)[number])) {
    return res.status(400).json({ error: 'Invalid land status value.' });
  }

  try {
    const duplicate = await db
      .select({ id: landAssets.id })
      .from(landAssets)
      .where(eq(landAssets.assetCode, assetCode))
      .limit(1);

    if (duplicate.length > 0) {
      return res.status(409).json({
        error: `Asset code "${assetCode}" already exists in the register.`,
      });
    }

    const [created] = await db
      .insert(landAssets)
      .values({
        assetCode,
        plotNo,
        title,
        zone,
        division,
        station,
        state,
        district,
        village,
        address,
        areaSqm,
        landStatus,
        ownershipDetails,
        landUse,
        latitude,
        longitude,
        isDemo: false,
        createdByUid: req.dbUser!.uid,
      })
      .returning();

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'CREATE',
      'LAND_ASSET',
      created.assetCode,
      `Registered railway land asset ${created.assetCode} (${created.station}, ${created.zone}).`
    );

    return res.status(201).json({ asset: { ...created, boundary: null } });
  } catch (err) {
    return sendDbError(res, err, 'Failed to create land asset.');
  }
});

// Bulk GeoJSON Import from Official Portals
apiRouter.post('/land-assets/bulk-import', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const fc = req.body;
  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features) || fc.features.length === 0) {
    return res.status(400).json({ error: 'Expected a valid GeoJSON FeatureCollection with at least one Feature.' });
  }

  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  try {
    for (let i = 0; i < Math.min(fc.features.length, 50); i++) {
      const f = fc.features[i];
      const props = f?.properties ?? {};
      const assetCode = String(props.assetCode ?? props.ASSET_CODE ?? `IMP-${Date.now()}-${i + 1}`)
        .trim()
        .toUpperCase();
      const validation = validateAndComputeGeoJson(f?.geometry);

      if (!validation.valid || !validation.geometry || !validation.metrics) {
        skipped++;
        errors.push(`${assetCode}: ${validation.error ?? 'Invalid geometry'}`);
        continue;
      }

      const dup = await db
        .select({ id: landAssets.id })
        .from(landAssets)
        .where(eq(landAssets.assetCode, assetCode))
        .limit(1);
      if (dup.length > 0) {
        skipped++;
        errors.push(`${assetCode}: Duplicate asset code skipped`);
        continue;
      }

      const [created] = await db
        .insert(landAssets)
        .values({
          assetCode,
          plotNo: String(props.plotNo ?? props.PLOT_NO ?? `P-${100 + i}`).trim(),
          title: String(props.title ?? props.TITLE ?? `Imported Parcel ${assetCode}`).trim(),
          zone: String(props.zone ?? props.ZONE ?? 'NR').trim().toUpperCase(),
          division: String(props.division ?? props.DIVISION ?? 'Delhi').trim(),
          station: String(props.station ?? props.STATION ?? 'Station Yard').trim(),
          state: String(props.state ?? props.STATE ?? 'Delhi').trim(),
          district: String(props.district ?? props.DISTRICT ?? 'Central Delhi').trim(),
          village: String(props.village ?? '').trim(),
          address: String(props.address ?? 'Imported from Official GeoJSON Extract').trim(),
          areaSqm: validation.metrics.calculatedAreaSqm,
          landStatus: VALID_STATUSES.includes(props.landStatus) ? props.landStatus : 'ACTIVE',
          ownershipDetails: String(props.ownershipDetails ?? 'Indian Railways · Portal Extract').trim(),
          landUse: String(props.landUse ?? 'Operational').trim(),
          latitude: validation.metrics.centroidLat,
          longitude: validation.metrics.centroidLng,
          isDemo: false,
          createdByUid: req.dbUser!.uid,
        })
        .returning();

      await db.insert(landBoundaries).values({
        landAssetId: created.id,
        geometryType: validation.metrics.geometryType,
        geojson: validation.geometry as SupportedGeometry,
        centroidLat: validation.metrics.centroidLat,
        centroidLng: validation.metrics.centroidLng,
        calculatedAreaSqm: validation.metrics.calculatedAreaSqm,
        perimeterMeters: validation.metrics.perimeterMeters,
        vertexCount: validation.metrics.vertexCount,
        verificationStatus: 'PENDING',
        surveyDate: new Date().toISOString().slice(0, 10),
        remarks: 'Imported via Official GeoJSON Portal Extract',
        isDemo: false,
        updatedByUid: req.dbUser!.uid,
      });

      imported++;
    }

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'IMPORT',
      'LAND_ASSET',
      'PORTAL-EXTRACT',
      `Imported ${imported} parcel(s) from GeoJSON extract (${skipped} skipped).`
    );

    return res.status(201).json({ imported, skipped, errors });
  } catch (err) {
    return sendDbError(res, err, 'Bulk GeoJSON import failed.');
  }
});

apiRouter.put('/land-assets/:id', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid land asset ID.' });
  }

  const b = req.body ?? {};
  try {
    const existing = await db.select().from(landAssets).where(eq(landAssets.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Land asset not found.' });
    }

    const areaSqm = b.areaSqm !== undefined ? Number(b.areaSqm) : existing[0].areaSqm;
    const latitude = b.latitude !== undefined ? Number(b.latitude) : existing[0].latitude;
    const longitude = b.longitude !== undefined ? Number(b.longitude) : existing[0].longitude;
    const landStatus = b.landStatus !== undefined ? String(b.landStatus) : existing[0].landStatus;

    if (!Number.isFinite(areaSqm) || areaSqm <= 0) {
      return res.status(400).json({ error: 'Area (m²) must be positive.' });
    }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      return res.status(400).json({ error: 'Latitude must be between -90 and 90.' });
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'Longitude must be between -180 and 180.' });
    }
    if (!VALID_STATUSES.includes(landStatus as (typeof VALID_STATUSES)[number])) {
      return res.status(400).json({ error: 'Invalid land status value.' });
    }

    const [updated] = await db
      .update(landAssets)
      .set({
        plotNo: b.plotNo !== undefined ? String(b.plotNo).trim() : existing[0].plotNo,
        title: b.title !== undefined ? String(b.title).trim() : existing[0].title,
        zone: b.zone !== undefined ? String(b.zone).trim().toUpperCase() : existing[0].zone,
        division: b.division !== undefined ? String(b.division).trim() : existing[0].division,
        station: b.station !== undefined ? String(b.station).trim() : existing[0].station,
        state: b.state !== undefined ? String(b.state).trim() : existing[0].state,
        district: b.district !== undefined ? String(b.district).trim() : existing[0].district,
        village: b.village !== undefined ? String(b.village).trim() : existing[0].village,
        address: b.address !== undefined ? String(b.address).trim() : existing[0].address,
        areaSqm,
        landStatus,
        ownershipDetails:
          b.ownershipDetails !== undefined
            ? String(b.ownershipDetails).trim()
            : existing[0].ownershipDetails,
        landUse: b.landUse !== undefined ? String(b.landUse).trim() : existing[0].landUse,
        latitude,
        longitude,
        updatedAt: new Date(),
      })
      .where(eq(landAssets.id, id))
      .returning();

    const boundaryRows = await db
      .select()
      .from(landBoundaries)
      .where(eq(landBoundaries.landAssetId, id))
      .limit(1);

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'UPDATE',
      'LAND_ASSET',
      updated.assetCode,
      `Updated land asset record ${updated.assetCode} (${updated.landStatus}).`
    );

    return res.json({
      asset: { ...updated, boundary: boundaryRows[0] ?? null },
    });
  } catch (err) {
    return sendDbError(res, err, 'Failed to update land asset.');
  }
});

apiRouter.delete('/land-assets/:id', requireRole(['ADMIN']), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid land asset ID.' });
  }

  try {
    const existing = await db.select().from(landAssets).where(eq(landAssets.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Land asset not found.' });
    }

    await db.delete(landAssets).where(eq(landAssets.id, id));

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'DELETE',
      'LAND_ASSET',
      existing[0].assetCode,
      `Deleted land asset ${existing[0].assetCode} and cascaded its boundaries/surveys.`
    );

    return res.json({ deleted: true, id });
  } catch (err) {
    return sendDbError(res, err, 'Failed to delete land asset.');
  }
});

// ========================
// BOUNDARIES CRUD, VALIDATE & GEOJSON
// ========================
apiRouter.post('/boundaries/validate', (req, res) => {
  const validation = validateAndComputeGeoJson(req.body?.geojson ?? req.body);
  if (!validation.valid || !validation.geometry || !validation.metrics) {
    return res.status(400).json({
      valid: false,
      error: validation.error ?? 'Invalid GeoJSON Polygon or MultiPolygon.',
    });
  }
  return res.json({
    valid: true,
    geometry: validation.geometry,
    metrics: validation.metrics,
  });
});

apiRouter.get('/boundaries/geojson', async (req: AuthRequest, res) => {
  try {
    await ensureDemoDataSeeded(req.dbUser!.email);
    const conditions = buildAssetFilterConditions(req.query as Record<string, unknown>);

    const rows = await db
      .select({
        boundary: landBoundaries,
        asset: landAssets,
      })
      .from(landBoundaries)
      .innerJoin(landAssets, eq(landBoundaries.landAssetId, landAssets.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(landAssets.assetCode);

    const featureCollection = {
      type: 'FeatureCollection',
      name: 'CRIS_Railway_Land_Boundaries',
      generatedAt: new Date().toISOString(),
      features: rows.map(({ boundary, asset }) => ({
        type: 'Feature',
        id: boundary.id,
        properties: {
          boundaryId: boundary.id,
          landAssetId: asset.id,
          assetCode: asset.assetCode,
          plotNo: asset.plotNo,
          title: asset.title,
          zone: asset.zone,
          division: asset.division,
          station: asset.station,
          state: asset.state,
          district: asset.district,
          landStatus: asset.landStatus,
          calculatedAreaSqm: boundary.calculatedAreaSqm,
          perimeterMeters: boundary.perimeterMeters,
          verificationStatus: boundary.verificationStatus,
          surveyDate: boundary.surveyDate,
          remarks: boundary.remarks,
          isDemo: boundary.isDemo,
        },
        geometry: boundary.geojson,
      })),
    };

    return res.json(featureCollection);
  } catch (err) {
    return sendDbError(res, err, 'Failed to generate GeoJSON FeatureCollection.');
  }
});

apiRouter.get('/boundaries', async (req: AuthRequest, res) => {
  try {
    await ensureDemoDataSeeded(req.dbUser!.email);
    const conditions = buildAssetFilterConditions(req.query as Record<string, unknown>);

    const rows = await db
      .select({
        boundary: landBoundaries,
        asset: landAssets,
      })
      .from(landBoundaries)
      .innerJoin(landAssets, eq(landBoundaries.landAssetId, landAssets.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(landBoundaries.updatedAt));

    const boundaries = rows.map(({ boundary, asset }) => ({
      ...boundary,
      assetCode: asset.assetCode,
      plotNo: asset.plotNo,
      title: asset.title,
      zone: asset.zone,
      division: asset.division,
      station: asset.station,
      state: asset.state,
      landStatus: asset.landStatus,
    }));

    return res.json({ boundaries });
  } catch (err) {
    return sendDbError(res, err, 'Failed to fetch land boundaries.');
  }
});

apiRouter.get('/boundaries/by-land-asset/:landAssetId', async (req, res) => {
  const landAssetId = Number(req.params.landAssetId);
  if (!Number.isInteger(landAssetId) || landAssetId <= 0) {
    return res.status(400).json({ error: 'Invalid landAssetId parameter.' });
  }

  try {
    const rows = await db
      .select()
      .from(landBoundaries)
      .where(eq(landBoundaries.landAssetId, landAssetId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'No boundary mapped for this land asset.' });
    }
    return res.json({ boundary: rows[0] });
  } catch (err) {
    return sendDbError(res, err, 'Failed to fetch boundary for land asset.');
  }
});

apiRouter.get('/boundaries/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid boundary ID.' });
  }

  try {
    const rows = await db
      .select()
      .from(landBoundaries)
      .where(eq(landBoundaries.id, id))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Boundary not found.' });
    }
    return res.json({ boundary: rows[0] });
  } catch (err) {
    return sendDbError(res, err, 'Failed to fetch boundary.');
  }
});

apiRouter.post('/boundaries', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const landAssetId = Number(b.landAssetId);
  if (!Number.isInteger(landAssetId) || landAssetId <= 0) {
    return res.status(400).json({ error: 'Valid landAssetId is required.' });
  }

  const verificationStatus = String(b.verificationStatus ?? 'VERIFIED').trim();
  if (!VALID_VERIFICATION.includes(verificationStatus as (typeof VALID_VERIFICATION)[number])) {
    return res.status(400).json({ error: 'Invalid verificationStatus.' });
  }

  const validation = validateAndComputeGeoJson(b.geojson);
  if (!validation.valid || !validation.geometry || !validation.metrics) {
    return res.status(400).json({
      error: validation.error ?? 'Invalid GeoJSON Polygon or MultiPolygon.',
    });
  }

  try {
    const assetRows = await db
      .select()
      .from(landAssets)
      .where(eq(landAssets.id, landAssetId))
      .limit(1);
    if (assetRows.length === 0) {
      return res.status(404).json({ error: 'Target land asset does not exist.' });
    }

    const existingBoundary = await db
      .select({ id: landBoundaries.id })
      .from(landBoundaries)
      .where(eq(landBoundaries.landAssetId, landAssetId))
      .limit(1);

    if (existingBoundary.length > 0) {
      return res.status(409).json({
        error: `Land asset ${assetRows[0].assetCode} already has a boundary (ID ${existingBoundary[0].id}). Update the existing boundary instead.`,
      });
    }

    const { geometry, metrics } = validation;
    const [created] = await db
      .insert(landBoundaries)
      .values({
        landAssetId,
        geometryType: metrics.geometryType,
        geojson: geometry,
        centroidLat: metrics.centroidLat,
        centroidLng: metrics.centroidLng,
        calculatedAreaSqm: metrics.calculatedAreaSqm,
        perimeterMeters: metrics.perimeterMeters,
        vertexCount: metrics.vertexCount,
        verificationStatus,
        surveyDate: String(b.surveyDate ?? '').trim(),
        remarks: String(b.remarks ?? '').trim(),
        isDemo: false,
        updatedByUid: req.dbUser!.uid,
      })
      .returning();

    await db
      .update(landAssets)
      .set({
        latitude: metrics.centroidLat,
        longitude: metrics.centroidLng,
        updatedAt: new Date(),
      })
      .where(eq(landAssets.id, landAssetId));

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'CREATE',
      'BOUNDARY',
      assetRows[0].assetCode,
      `Created ${metrics.geometryType} boundary (${(metrics.calculatedAreaSqm / 10000).toFixed(2)} ha) for ${assetRows[0].assetCode}.`
    );

    return res.status(201).json({ boundary: created });
  } catch (err) {
    return sendDbError(res, err, 'Failed to create boundary.');
  }
});

apiRouter.put('/boundaries/:id', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid boundary ID.' });
  }

  const b = req.body ?? {};
  try {
    const existing = await db
      .select()
      .from(landBoundaries)
      .where(eq(landBoundaries.id, id))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Boundary not found.' });
    }

    let geometry = existing[0].geojson;
    let geometryType = existing[0].geometryType;
    let centroidLat = existing[0].centroidLat;
    let centroidLng = existing[0].centroidLng;
    let calculatedAreaSqm = existing[0].calculatedAreaSqm;
    let perimeterMeters = existing[0].perimeterMeters;
    let vertexCount = existing[0].vertexCount;

    if (b.geojson !== undefined) {
      const validation = validateAndComputeGeoJson(b.geojson);
      if (!validation.valid || !validation.geometry || !validation.metrics) {
        return res.status(400).json({
          error: validation.error ?? 'Invalid GeoJSON Polygon or MultiPolygon.',
        });
      }
      geometry = validation.geometry;
      geometryType = validation.metrics.geometryType;
      centroidLat = validation.metrics.centroidLat;
      centroidLng = validation.metrics.centroidLng;
      calculatedAreaSqm = validation.metrics.calculatedAreaSqm;
      perimeterMeters = validation.metrics.perimeterMeters;
      vertexCount = validation.metrics.vertexCount;
    }

    const verificationStatus =
      b.verificationStatus !== undefined
        ? String(b.verificationStatus).trim()
        : existing[0].verificationStatus;

    if (!VALID_VERIFICATION.includes(verificationStatus as (typeof VALID_VERIFICATION)[number])) {
      return res.status(400).json({ error: 'Invalid verificationStatus.' });
    }

    const [updated] = await db
      .update(landBoundaries)
      .set({
        geometryType,
        geojson: geometry,
        centroidLat,
        centroidLng,
        calculatedAreaSqm,
        perimeterMeters,
        vertexCount,
        verificationStatus,
        surveyDate:
          b.surveyDate !== undefined ? String(b.surveyDate).trim() : existing[0].surveyDate,
        remarks: b.remarks !== undefined ? String(b.remarks).trim() : existing[0].remarks,
        updatedByUid: req.dbUser!.uid,
        updatedAt: new Date(),
      })
      .where(eq(landBoundaries.id, id))
      .returning();

    const [asset] = await db
      .select()
      .from(landAssets)
      .where(eq(landAssets.id, updated.landAssetId))
      .limit(1);

    if (asset) {
      await db
        .update(landAssets)
        .set({
          latitude: centroidLat,
          longitude: centroidLng,
          updatedAt: new Date(),
        })
        .where(eq(landAssets.id, asset.id));

      await logActivity(
        req.dbUser!.email,
        req.dbUser!.role,
        'UPDATE',
        'BOUNDARY',
        asset.assetCode,
        `Updated ${geometryType} boundary (${(calculatedAreaSqm / 10000).toFixed(2)} ha) for ${asset.assetCode}.`
      );
    }

    return res.json({ boundary: updated });
  } catch (err) {
    return sendDbError(res, err, 'Failed to update boundary.');
  }
});

apiRouter.delete('/boundaries/:id', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid boundary ID.' });
  }

  try {
    const existing = await db
      .select()
      .from(landBoundaries)
      .where(eq(landBoundaries.id, id))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Boundary not found.' });
    }

    const [asset] = await db
      .select()
      .from(landAssets)
      .where(eq(landAssets.id, existing[0].landAssetId))
      .limit(1);

    await db.delete(landBoundaries).where(eq(landBoundaries.id, id));

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'DELETE',
      'BOUNDARY',
      asset?.assetCode ?? `BND-${id}`,
      `Removed boundary geometry for ${asset?.assetCode ?? `Asset #${existing[0].landAssetId}`}.`
    );

    return res.json({ deleted: true, id });
  } catch (err) {
    return sendDbError(res, err, 'Failed to delete boundary.');
  }
});

// ========================
// SURVEYS CRUD
// ========================
apiRouter.get('/surveys', async (req: AuthRequest, res) => {
  try {
    await ensureDemoDataSeeded(req.dbUser!.email);
    const rows = await db
      .select({
        survey: surveys,
        asset: landAssets,
      })
      .from(surveys)
      .innerJoin(landAssets, eq(surveys.landAssetId, landAssets.id))
      .orderBy(desc(surveys.surveyDate), desc(surveys.id));

    return res.json({
      surveys: rows.map(({ survey, asset }) => ({
        ...survey,
        assetCode: asset.assetCode,
        station: asset.station,
        zone: asset.zone,
      })),
    });
  } catch (err) {
    return sendDbError(res, err, 'Failed to fetch surveys.');
  }
});

apiRouter.post('/surveys', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const landAssetId = Number(b.landAssetId);
  const surveyCode = String(b.surveyCode ?? '').trim().toUpperCase();
  const surveyType = String(b.surveyType ?? 'BOUNDARY_DEMARCATION').trim();
  const surveyorName = String(b.surveyorName ?? '').trim();
  const surveyDate = String(b.surveyDate ?? '').trim();
  const status = String(b.status ?? 'ACTIVE').trim();
  const remarks = String(b.remarks ?? '').trim();

  if (!Number.isInteger(landAssetId) || landAssetId <= 0 || !surveyCode || !surveyorName || !surveyDate) {
    return res.status(400).json({
      error: 'Required fields: landAssetId, surveyCode, surveyorName, surveyDate.',
    });
  }
  if (!VALID_SURVEY_STATUS.includes(status as (typeof VALID_SURVEY_STATUS)[number])) {
    return res.status(400).json({ error: 'Invalid survey status.' });
  }

  try {
    const [asset] = await db
      .select()
      .from(landAssets)
      .where(eq(landAssets.id, landAssetId))
      .limit(1);
    if (!asset) {
      return res.status(404).json({ error: 'Target land asset not found.' });
    }

    const dup = await db
      .select({ id: surveys.id })
      .from(surveys)
      .where(eq(surveys.surveyCode, surveyCode))
      .limit(1);
    if (dup.length > 0) {
      return res.status(409).json({ error: `Survey code "${surveyCode}" already exists.` });
    }

    const [created] = await db
      .insert(surveys)
      .values({
        landAssetId,
        surveyCode,
        surveyType,
        surveyorName,
        surveyDate,
        status,
        remarks,
        isDemo: false,
      })
      .returning();

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'SURVEY',
      'SURVEY',
      created.surveyCode,
      `Logged ${created.surveyType} survey ${created.surveyCode} for ${asset.assetCode}.`
    );

    return res.status(201).json({
      survey: {
        ...created,
        assetCode: asset.assetCode,
        station: asset.station,
        zone: asset.zone,
      },
    });
  } catch (err) {
    return sendDbError(res, err, 'Failed to create survey.');
  }
});

apiRouter.put('/surveys/:id', requireRole(['ADMIN', 'OFFICER']), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid survey ID.' });
  }

  const b = req.body ?? {};
  try {
    const existing = await db.select().from(surveys).where(eq(surveys.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Survey not found.' });
    }

    const status = b.status !== undefined ? String(b.status).trim() : existing[0].status;
    if (!VALID_SURVEY_STATUS.includes(status as (typeof VALID_SURVEY_STATUS)[number])) {
      return res.status(400).json({ error: 'Invalid survey status.' });
    }

    const [updated] = await db
      .update(surveys)
      .set({
        status,
        remarks: b.remarks !== undefined ? String(b.remarks).trim() : existing[0].remarks,
        surveyDate:
          b.surveyDate !== undefined ? String(b.surveyDate).trim() : existing[0].surveyDate,
        surveyorName:
          b.surveyorName !== undefined
            ? String(b.surveyorName).trim()
            : existing[0].surveyorName,
      })
      .where(eq(surveys.id, id))
      .returning();

    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'UPDATE',
      'SURVEY',
      updated.surveyCode,
      `Updated survey ${updated.surveyCode} status to ${updated.status}.`
    );

    return res.json({ survey: updated });
  } catch (err) {
    return sendDbError(res, err, 'Failed to update survey.');
  }
});

apiRouter.delete('/surveys/:id', requireRole(['ADMIN']), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid survey ID.' });
  }

  try {
    const existing = await db.select().from(surveys).where(eq(surveys.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Survey not found.' });
    }

    await db.delete(surveys).where(eq(surveys.id, id));
    await logActivity(
      req.dbUser!.email,
      req.dbUser!.role,
      'DELETE',
      'SURVEY',
      existing[0].surveyCode,
      `Deleted survey record ${existing[0].surveyCode}.`
    );

    return res.json({ deleted: true, id });
  } catch (err) {
    return sendDbError(res, err, 'Failed to delete survey.');
  }
});

// ========================
// ACTIVITY LOGS & DEMO RESET
// ========================
apiRouter.get('/activity-logs', async (req: AuthRequest, res) => {
  try {
    await ensureDemoDataSeeded(req.dbUser!.email);
    const logs = await db
      .select()
      .from(activityLogs)
      .orderBy(desc(activityLogs.createdAt))
      .limit(50);

    const hidePii = req.dbUser!.role !== 'ADMIN';
    return res.json({
      logs: logs.map((l) => ({
        ...l,
        actorEmail: hidePii ? maskEmail(l.actorEmail) : l.actorEmail,
      })),
    });
  } catch (err) {
    return sendDbError(res, err, 'Failed to fetch activity logs.');
  }
});

apiRouter.post('/admin/seed-demo', requireRole(['ADMIN']), async (req: AuthRequest, res) => {
  try {
    const seeded = await ensureDemoDataSeeded(req.dbUser!.email);
    return res.json({
      seeded,
      message: seeded
        ? 'Demo data populated.'
        : 'Land register already contains records.',
    });
  } catch (err) {
    return sendDbError(res, err, 'Failed to seed demo data.');
  }
});
