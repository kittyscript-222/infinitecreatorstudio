import {
  pgTable,
  pgEnum,
  uuid,
  timestamp,
  text,
  boolean,
  index,
  uniqueIndex,
  jsonb,
  integer,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
const time = (name: string) => timestamp(name, { withTimezone: true });
const base = () => ({
  id: uuid().defaultRandom().primaryKey(),
  createdAt: time("created_at").defaultNow().notNull(),
  updatedAt: time("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});
export const users = pgTable(
  "users",
  {
    ...base(),
    email: text().notNull().unique(),
    name: text(),
    image: text("avatar_url"),
    emailVerified: time("email_verified"),
    lastSeen: time("last_seen_at"),
    admin: boolean("is_platform_admin").notNull().default(false),
    disabled: boolean().notNull().default(false),
  },
  (t) => [index().on(t.createdAt, t.id)],
);
const user = () =>
  uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
export const accounts = pgTable(
  "accounts",
  {
    ...base(),
    userId: user(),
    provider: text().notNull(),
    providerAccountId: text("provider_account_id").notNull(),
  },
  (t) => [uniqueIndex().on(t.provider, t.providerAccountId)],
);
export const sessions = pgTable(
  "sessions",
  {
    ...base(),
    userId: user(),
    sessionToken: text("token_hash").unique().notNull(),
    expires: time("expires_at").notNull(),
  },
  (t) => [index().on(t.userId)],
);
export const verification = pgTable(
  "verification_tokens",
  {
    ...base(),
    identifier: text().notNull(),
    token: text().notNull().unique(),
    expires: time("expires_at").notNull(),
  },
  (t) => [index().on(t.identifier, t.createdAt)],
);
export const workspaces = pgTable("workspaces", {
  ...base(),
  name: text().notNull(),
  slug: text().unique().notNull(),
  planTier: text("plan_tier").default("trial").notNull(),
  trialEndsAt: time("trial_ends_at"),
  stripeCustomerId: text("stripe_customer_id").unique(),
  timezone: text().default("UTC").notNull(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
});
const tenant = () => ({
  ...base(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
});
export const roles = pgEnum("workspace_role", ["owner", "admin", "member"]);
export const memberships = pgTable(
  "memberships",
  { ...tenant(), userId: user(), role: roles().notNull() },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.userId),
    index().on(t.userId, t.workspaceId),
  ],
);
export const invites = pgTable(
  "invites",
  {
    ...tenant(),
    email: text().notNull(),
    role: roles().default("member").notNull(),
    tokenHash: text("token_hash").unique().notNull(),
    expiresAt: time("expires_at").notNull(),
    acceptedAt: time("accepted_at"),
  },
  (t) => [index().on(t.workspaceId, t.email)],
);
export const stage = pgEnum("audience_stage", [
  "unaware",
  "problem_aware",
  "solution_aware",
  "ready",
]);
export const profiles = pgTable(
  "brand_profiles",
  {
    ...tenant(),
    niche: text(),
    pillars: text().array(),
    audienceSummary: text("audience_summary"),
    audienceName: text("audience_name"),
    audienceSituation: text("audience_situation"),
    audiencePain: text("audience_pain"),
    audienceTried: text("audience_tried"),
    audienceDesire: text("audience_desire"),
    audienceWords: text("audience_words"),
    audienceObjections: text("audience_objections"),
    audienceHandling: text("audience_handling"),
    audienceNot: text("audience_not"),
    audienceStage: stage("audience_stage"),
    storyOrigin: text("story_origin"),
    storyMoments: text("story_moments"),
    storyDetails: text("story_details"),
    offerSummary: text("offer_summary"),
    voiceSummary: text("voice_summary"),
    voiceSamples: text("voice_samples"),
    aboutEnabled: boolean("about_enabled").default(false),
    aboutHeadline: text("about_headline"),
    aboutBody: text("about_body"),
    platforms: text().array(),
  },
  (t) => [uniqueIndex().on(t.workspaceId)],
);
export const samples = pgTable(
  "voice_samples",
  { ...tenant(), body: text().notNull(), source: text().notNull() },
  (t) => [index().on(t.workspaceId)],
);
export const stories = pgTable(
  "story_bank",
  {
    ...tenant(),
    title: text().notNull(),
    body: text().notNull(),
    tags: text().array(),
  },
  (t) => [index().on(t.workspaceId)],
);
export const designs = pgTable(
  "design_systems",
  {
    ...tenant(),
    name: text().notNull(),
    systemText: text("system_text").notNull(),
    palette: jsonb(),
    fonts: jsonb(),
    active: boolean("is_active").default(false),
  },
  (t) => [
    index().on(t.workspaceId),
    uniqueIndex("one_active_design")
      .on(t.workspaceId)
      .where(sql`is_active`),
  ],
);
export const photos = pgTable(
  "background_photos",
  {
    ...tenant(),
    storageKey: text("storage_key").unique().notNull(),
    width: integer(),
    height: integer(),
    label: text(),
  },
  (t) => [index().on(t.workspaceId)],
);
export const audit = pgTable("audit_log", {
  ...base(),
  actor: uuid().notNull(),
  action: text().notNull(),
  target: uuid(),
});
