import { count } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  activityLogs,
  landAssets,
  landBoundaries,
  surveys,
} from '../src/db/schema.ts';
import { buildDemoClientRecords } from '../src/data/demoSeedData.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureDemoDataSeeded(actorEmail: string): Promise<boolean> {
  if (seedPromise) {
    await seedPromise;
    return false;
  }

  let seededNow = false;
  seedPromise = (async () => {
    try {
      const [{ total }] = await db
        .select({ total: count() })
        .from(landAssets);

      if (total > 0) {
        return;
      }

      const demo = buildDemoClientRecords();

      for (const asset of demo.assets) {
        const [insertedAsset] = await db
          .insert(landAssets)
          .values({
            assetCode: asset.assetCode,
            plotNo: asset.plotNo,
            title: asset.title,
            zone: asset.zone,
            division: asset.division,
            station: asset.station,
            state: asset.state,
            district: asset.district,
            village: asset.village,
            address: asset.address,
            areaSqm: asset.areaSqm,
            landStatus: asset.landStatus,
            ownershipDetails: asset.ownershipDetails,
            landUse: asset.landUse,
            latitude: asset.latitude,
            longitude: asset.longitude,
            isDemo: true,
          })
          .onConflictDoNothing({ target: landAssets.assetCode })
          .returning();

        if (insertedAsset && asset.boundary) {
          await db
            .insert(landBoundaries)
            .values({
              landAssetId: insertedAsset.id,
              geometryType: asset.boundary.geometryType,
              geojson: asset.boundary.geojson,
              centroidLat: asset.boundary.centroidLat,
              centroidLng: asset.boundary.centroidLng,
              calculatedAreaSqm: asset.boundary.calculatedAreaSqm,
              perimeterMeters: asset.boundary.perimeterMeters,
              vertexCount: asset.boundary.vertexCount,
              verificationStatus: asset.boundary.verificationStatus,
              surveyDate: asset.boundary.surveyDate,
              remarks: asset.boundary.remarks,
              isDemo: true,
            })
            .onConflictDoNothing({ target: landBoundaries.landAssetId });
        }

        const matchingSurveys = demo.surveys.filter(
          (s) => s.assetCode === asset.assetCode
        );
        if (insertedAsset && matchingSurveys.length > 0) {
          for (const srv of matchingSurveys) {
            await db
              .insert(surveys)
              .values({
                landAssetId: insertedAsset.id,
                surveyCode: srv.surveyCode,
                surveyType: srv.surveyType,
                surveyorName: srv.surveyorName,
                surveyDate: srv.surveyDate,
                status: srv.status,
                remarks: srv.remarks,
                isDemo: true,
              })
              .onConflictDoNothing({ target: surveys.surveyCode });
          }
        }
      }

      for (const log of demo.logs) {
        await db.insert(activityLogs).values({
          actorEmail: log.actorEmail,
          actorRole: log.actorRole,
          action: log.action,
          entityType: log.entityType,
          entityCode: log.entityCode,
          summary: log.summary,
        });
      }

      await db.insert(activityLogs).values({
        actorEmail,
        actorRole: 'ADMIN',
        action: 'IMPORT',
        entityType: 'LAND_ASSET',
        entityCode: 'DEMO-INIT',
        summary: 'DEMO DATA: Initialized PostgreSQL database with 13 sample railway parcels.',
      });

      seededNow = true;
    } catch (error) {
      console.error('Demo seed error:', error);
      throw new Error('Failed to seed demonstration dataset.', { cause: error });
    }
  })();

  try {
    await seedPromise;
  } finally {
    seedPromise = null;
  }
  return seededNow;
}
