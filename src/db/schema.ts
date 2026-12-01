import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash'),
  emailVerified: boolean('email_verified').notNull().default(false),
  otpHash: text('otp_hash'),
  otpExpiresAt: timestamp('otp_expires_at'),
  otpPurpose: text('otp_purpose'),
  otpAttempts: integer('otp_attempts').notNull().default(0),
  role: text('role').notNull().default('VIEWER'),
  zoneAccess: text('zone_access').notNull().default('ALL'),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const landAssets = pgTable('land_assets', {
  id: serial('id').primaryKey(),
  assetCode: text('asset_code').notNull().unique(),
  plotNo: text('plot_no').notNull(),
  title: text('title').notNull(),
  zone: text('zone').notNull(),
  division: text('division').notNull(),
  station: text('station').notNull(),
  state: text('state').notNull(),
  district: text('district').notNull(),
  village: text('village').notNull().default(''),
  address: text('address').notNull().default(''),
  areaSqm: doublePrecision('area_sqm').notNull(),
  landStatus: text('land_status').notNull().default('ACTIVE'),
  ownershipDetails: text('ownership_details').notNull().default('Indian Railways'),
  landUse: text('land_use').notNull().default('Operational'),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  isDemo: boolean('is_demo').notNull().default(false),
  createdByUid: text('created_by_uid').references(() => users.uid, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const landBoundaries = pgTable('land_boundaries', {
  id: serial('id').primaryKey(),
  landAssetId: integer('land_asset_id')
    .references(() => landAssets.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  geometryType: text('geometry_type').notNull(),
  geojson: jsonb('geojson').notNull(),
  centroidLat: doublePrecision('centroid_lat').notNull(),
  centroidLng: doublePrecision('centroid_lng').notNull(),
  calculatedAreaSqm: doublePrecision('calculated_area_sqm').notNull(),
  perimeterMeters: doublePrecision('perimeter_meters').notNull(),
  vertexCount: integer('vertex_count').notNull(),
  verificationStatus: text('verification_status').notNull().default('VERIFIED'),
  surveyDate: text('survey_date').notNull().default(''),
  remarks: text('remarks').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(false),
  updatedByUid: text('updated_by_uid').references(() => users.uid, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const surveys = pgTable('surveys', {
  id: serial('id').primaryKey(),
  landAssetId: integer('land_asset_id')
    .references(() => landAssets.id, { onDelete: 'cascade' })
    .notNull(),
  surveyCode: text('survey_code').notNull().unique(),
  surveyType: text('survey_type').notNull(),
  surveyorName: text('surveyor_name').notNull(),
  surveyDate: text('survey_date').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  remarks: text('remarks').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityCode: text('entity_code').notNull(),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  landAssets: many(landAssets),
  landBoundaries: many(landBoundaries),
}));

export const landAssetsRelations = relations(landAssets, ({ one, many }) => ({
  creator: one(users, {
    fields: [landAssets.createdByUid],
    references: [users.uid],
  }),
  boundary: one(landBoundaries, {
    fields: [landAssets.id],
    references: [landBoundaries.landAssetId],
  }),
  surveys: many(surveys),
}));

export const landBoundariesRelations = relations(landBoundaries, ({ one }) => ({
  landAsset: one(landAssets, {
    fields: [landBoundaries.landAssetId],
    references: [landAssets.id],
  }),
  updater: one(users, {
    fields: [landBoundaries.updatedByUid],
    references: [users.uid],
  }),
}));

export const surveysRelations = relations(surveys, ({ one }) => ({
  landAsset: one(landAssets, {
    fields: [surveys.landAssetId],
    references: [landAssets.id],
  }),
}));
