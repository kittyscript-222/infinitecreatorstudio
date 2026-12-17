import {
  customType,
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
export const loginCredentials = pgTable("login_credentials", {
  userId: user().primaryKey(),
  username: text().notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  changedAt: time("changed_at").defaultNow().notNull(),
});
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
    revision: integer().default(0).notNull(),
    learnEdits: boolean("learn_edits").notNull().default(true),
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
export const customers = pgTable("customer_profiles", {
  ...tenant(),
  name: text().notNull(),
  revision: integer().notNull().default(1),
  archived: boolean().notNull().default(false),
  answers: jsonb().$type<import("../customers").CustomerAnswers>().notNull(),
});
export const offers = pgTable(
  "offers",
  {
    ...tenant(),
    name: text().notNull(),
    avatarId: uuid("avatar_id"),
    price: integer().notNull(),
    currency: text().notNull(),
    details: text().notNull(),
    goal: text().notNull(),
    instructions: text().notNull(),
    keyword: text().notNull(),
    archived: boolean().default(false).notNull(),
  },
  (t) => [index().on(t.workspaceId, t.createdAt)],
);
export const kind = pgEnum("piece_kind", ["trend", "idea", "carousel", "reel"]);
export const stageOfReview = pgEnum("review_stage", [
  "draft",
  "review",
  "changes",
  "approved",
]);
export const pieces = pgTable(
  "content_pieces",
  {
    ...tenant(),
    kind: kind().notNull(),
    intent: text().notNull(),
    title: text().notNull(),
    version: integer().default(1).notNull(),
    data: jsonb().$type<import("../ai/model").Draft>().notNull(),
    review: stageOfReview().default("draft").notNull(),
    sequence: integer().notNull().default(0),
    scheduledFor: time("scheduled_for"),
    zone: text(),
    archived: boolean().default(false).notNull(),
  },
  (t) => [
    index().on(t.workspaceId, t.kind, t.createdAt),
    index().on(t.workspaceId, t.scheduledFor),
    index().on(t.workspaceId, t.archived, t.updatedAt, t.id),
  ],
);
export const history = pgTable(
  "piece_versions",
  {
    ...tenant(),
    pieceId: uuid("piece_id")
      .notNull()
      .references(() => pieces.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    data: jsonb().$type<import("../ai/model").Draft>().notNull(),
    learn: boolean().notNull().default(false),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.pieceId, t.version),
    index().on(t.workspaceId, t.learn, t.createdAt),
  ],
);
export const credits = pgTable(
  "credit_events",
  {
    ...tenant(),
    job: uuid().notNull(),
    kind: text().notNull(),
    amount: integer().notNull(),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.job, t.kind),
    index().on(t.workspaceId, t.createdAt),
  ],
);
export const jobs = pgTable(
  "generation_jobs",
  {
    ...tenant(),
    key: uuid().notNull(),
    action: text().notNull(),
    state: text().notNull(),
    result: uuid().array(),
    cost: integer().notNull(),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.key),
    index().on(t.workspaceId, t.state),
  ],
);
const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });
export const images = pgTable(
  "studio_images",
  {
    ...tenant(),
    label: text().notNull(),
    folder: text().notNull(),
    pixels: bytes().notNull(),
  },
  (t) => [index().on(t.workspaceId, t.createdAt)],
);
export const results = pgTable(
  "post_results",
  {
    ...tenant(),
    external: text(),
    sourceConnection: uuid("source_connection"),
    supplemented: boolean().notNull().default(false),
    revision: integer().notNull().default(1),
    history: jsonb()
      .$type<import("../measurements").Snapshot[]>()
      .notNull()
      .default([]),
    permalink: text(),
    title: text().notNull(),
    platform: text().notNull(),
    format: text().notNull(),
    intent: text().notNull(),
    published: time("published").notNull(),
    reach: integer().notNull(),
    likes: integer().notNull(),
    saves: integer().notNull(),
    shares: integer().notNull(),
    comments: integer().notNull(),
  },
  (t) => [
    index().on(t.workspaceId, t.published),
    uniqueIndex().on(t.workspaceId, t.external),
  ],
);
export const oauthStates = pgTable(
  "instagram_oauth_states",
  {
    ...tenant(),
    userId: user(),
    digest: text().notNull().unique(),
    expires: time("expires").notNull(),
  },
  (t) => [index().on(t.workspaceId, t.userId)],
);
export const instagram = pgTable(
  "instagram_accounts",
  {
    ...tenant(),
    account: text().unique().notNull(),
    handle: text().notNull(),
    sealed: text().notNull(),
    refreshed: time("refreshed").notNull().defaultNow(),
    retry: time("retry"),
    sync: time("sync"),
    insightsAt: time("insights_at"),
    insightsIssue: text("insights_issue"),
    unranked: jsonb()
      .$type<import("../instagram").PendingPost[]>()
      .notNull()
      .default([]),
    historyAt: time("history_at"),
    problem: boolean().notNull().default(false),
    expires: time("expires").notNull(),
  },
  (t) => [index().on(t.workspaceId)],
);

export const activity = pgTable(
  "piece_activity",
  {
    ...tenant(),
    pieceId: uuid("piece_id").notNull(),
    actor: uuid().notNull(),
    sequence: integer().notNull(),
    version: integer().notNull(),
    action: text().notNull(),
    note: text().notNull(),
  },
  (t) => [uniqueIndex().on(t.workspaceId, t.pieceId, t.sequence)],
);
export const rules = pgTable(
  "inbox_rules",
  {
    ...tenant(),
    enabled: boolean().notNull().default(false),
    automatic: boolean().notNull().default(false),
    acknowledge: boolean().notNull().default(false),
    zone: text().notNull(),
    opens: integer().notNull(),
    closes: integer().notNull(),
    cap: integer().notNull(),
    revision: integer().notNull().default(1),
  },
  (t) => [uniqueIndex().on(t.workspaceId)],
);
export const leads = pgTable(
  "inbox_leads",
  {
    ...tenant(),
    connection: text().notNull(),
    sender: text().notNull(),
    handle: text().notNull(),
    stage: text().notNull().default("New"),
    paused: boolean().notNull().default(false),
    blocked: boolean().notNull().default(false),
    lastInbound: time("last_inbound").notNull(),
    revision: integer().notNull().default(1),
    product: uuid(),
    turns: integer().notNull().default(0),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.connection, t.sender),
    index().on(t.workspaceId, t.lastInbound),
    uniqueIndex().on(t.workspaceId, t.id),
  ],
);
export const messages = pgTable(
  "inbox_messages",
  {
    ...tenant(),
    lead: uuid().notNull(),
    event: text().notNull(),
    channel: text().notNull(),
    body: text().notNull(),
    remote: text().notNull(),
    automated: boolean().notNull().default(false),
    sent: time("sent").notNull(),
    state: text().notNull(),
    actor: uuid(),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.event),
    index().on(t.workspaceId, t.lead, t.sent),
  ],
);
export const subscribers = pgTable(
  "subscribers",
  {
    ...tenant(),
    email: text().notNull(),
    name: text().notNull(),
    source: text().notNull(),
    status: text().notNull(),
    consent: time("consent"),
    labels: text().array().notNull().default([]),
    attributes: jsonb().$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.email),
    index().on(t.workspaceId, t.createdAt),
  ],
);
export const releases = pgTable(
  "instagram_releases",
  {
    ...tenant(),
    actor: uuid().notNull(),
    pieceId: uuid("piece_id").notNull(),
    version: integer().notNull(),
    connection: uuid().notNull(),
    due: time("due").notNull(),
    status: text().notNull().default("queued"),
    lease: uuid(),
    started: time("started"),
    remote: text(),
    reason: text(),
  },
  (t) => [
    uniqueIndex().on(t.workspaceId, t.pieceId, t.version),
    index().on(t.status, t.due),
    index().on(t.connection, t.started),
  ],
);
