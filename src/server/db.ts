import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { MediaType, RoleCode } from '../types.ts';
import { hashPassword, slugify } from './security.ts';
import { ensureSeedAssets } from './seedArt.ts';

export interface RoleRecord {
  code: RoleCode;
  label: string;
}

export interface ProfileRecord {
  id: string;
  username: string;
  displayName: string;
  role: 'media_admin' | 'master_admin';
  passwordHash: string;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  coverMediaId: string | null;
  coverStoragePath: string | null;
  sortOrder: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaRecord {
  id: string;
  title: string;
  description: string;
  mediaType: MediaType;
  storagePath: string | null;
  storageObjectPath?: string | null;
  fileName?: string | null;
  externalUrl: string | null;
  youtubeId: string | null;
  thumbnailPath: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  collectionId: string;
  uploadedBy: string | null;
  uploadedByName: string;
  eventDate: string;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogRecord {
  id: string;
  actorId: string | null;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  ipAddress: string;
  createdAt: string;
}

export interface WebsiteSettingsRecord {
  initialized: boolean;
  sectionName: string;
  archiveStartYear: number;
  passwordProtectionEnabled: boolean;
  entryPasswordHash: string | null;
  entryPasswordVersion: number;
  studentSessionHours: number;
  adminSessionHours: number;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface AccessSessionRecord {
  id: string;
  sessionTokenHash: string;
  sessionType: RoleCode;
  profileId: string | null;
  entryPasswordVersion: number | null;
  ipAddress: string;
  userAgent: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface LoginAttemptRecord {
  id: string;
  scope: 'entry' | 'media_admin' | 'master_admin';
  identifier: string;
  ipAddress: string;
  createdAt: string;
}

export interface VaultDatabaseSchema {
  roles: RoleRecord[];
  profiles: ProfileRecord[];
  collections: CollectionRecord[];
  media: MediaRecord[];
  activityLogs: ActivityLogRecord[];
  websiteSettings: WebsiteSettingsRecord;
  accessSessions: AccessSessionRecord[];
  loginAttempts: LoginAttemptRecord[];
}

const isServerlessRuntime =
  process.env.VERCEL === '1' ||
  Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
  Boolean(process.env.LAMBDA_TASK_ROOT);
const STORAGE_ROOT = isServerlessRuntime ? path.join(os.tmpdir(), 'campusvault') : process.cwd();

export const DATA_DIR = path.resolve(STORAGE_ROOT, 'data');
export const DB_FILE = path.join(DATA_DIR, 'campusvault-db.json');
export const PRIVATE_STORAGE_DIR = path.resolve(STORAGE_ROOT, 'private_storage');
export const SEED_STORAGE_DIR = path.join(PRIVATE_STORAGE_DIR, 'seed');
export const UPLOADS_STORAGE_DIR = path.join(PRIVATE_STORAGE_DIR, 'uploads');

function createDefaultCollectionsAndMedia(): {
  collections: CollectionRecord[];
  media: MediaRecord[];
} {
  const now = new Date().toISOString();

  const defaults: Array<{
    id: string;
    name: string;
    description: string;
    coverSeed: string;
    sortOrder: number;
  }> = [
    {
      id: 'col-class-memories',
      name: 'Class Memories',
      description: 'Afternoon lectures, whiteboard proofs, lab benches, and candid moments between bells.',
      coverSeed: 'seed/class-memories-seminar.svg',
      sortOrder: 1,
    },
    {
      id: 'col-college-events',
      name: 'College Events',
      description: 'Convocations, annual symposiums, technical fests, and courtyard evenings.',
      coverSeed: 'seed/college-events-amphitheater.svg',
      sortOrder: 2,
    },
    {
      id: 'col-trips-visits',
      name: 'Trips & Visits',
      description: 'Hillside overlooks, industrial visits, early-morning buses, and road-trip sunsets.',
      coverSeed: 'seed/trips-hillside-overlook.svg',
      sortOrder: 3,
    },
    {
      id: 'col-hackathons',
      name: 'Hackathons',
      description: '36-hour builds, midnight coffee runs, demo-day pitches, and winning prototypes.',
      coverSeed: 'seed/hackathon-midnight-hall.svg',
      sortOrder: 4,
    },
    {
      id: 'col-cultural-events',
      name: 'Cultural Events',
      description: 'Open-air amphitheater acoustics, stage lights, and unforgettable campus nights.',
      coverSeed: 'seed/cultural-acoustic-dusk.svg',
      sortOrder: 5,
    },
    {
      id: 'col-farewell',
      name: 'Farewell',
      description: 'Formal attire, lantern-lit lawns, final speeches, and promises to stay close.',
      coverSeed: 'seed/farewell-lantern-lawn.svg',
      sortOrder: 6,
    },
    {
      id: 'col-friends',
      name: 'Friends',
      description: 'Canteen tables, rooftop conversations, shared notes, and the people who made it home.',
      coverSeed: 'seed/friends-rooftop-dusk.svg',
      sortOrder: 7,
    },
    {
      id: 'col-special-moments',
      name: 'Special Moments',
      description: 'Milestones, project celebrations, rain on the quad, and quiet golden-hour frames.',
      coverSeed: 'seed/special-moments-golden.svg',
      sortOrder: 8,
    },
  ];

  const collections: CollectionRecord[] = defaults.map((c) => ({
    id: c.id,
    name: c.name,
    slug: slugify(c.name),
    description: c.description,
    coverMediaId: null,
    coverStoragePath: c.coverSeed,
    sortOrder: c.sortOrder,
    createdBy: null,
    createdAt: now,
    updatedAt: now,
  }));

  const media: MediaRecord[] = [
    {
      id: 'med-archway-golden-hour',
      title: 'Golden Hour Across the Main Archway',
      description:
        'Late October light pouring across the sandstone courtyard just after our final afternoon seminar.',
      mediaType: 'photo',
      storagePath: 'seed/campus-hero-archway.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/campus-hero-archway.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2450,
      collectionId: 'col-special-moments',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-10-18',
      isFeatured: true,
      createdAt: '2026-10-19T14:20:00.000Z',
      updatedAt: '2026-10-19T14:20:00.000Z',
    },
    {
      id: 'med-seminar-afternoon',
      title: 'Systems Architecture Seminar — Room 304',
      description:
        'Long shadows across the oak tables while our 2nd-year project groups sketched diagrams before review week.',
      mediaType: 'photo',
      storagePath: 'seed/class-memories-seminar.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/class-memories-seminar.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2180,
      collectionId: 'col-class-memories',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-10-05',
      isFeatured: true,
      createdAt: '2026-10-06T09:15:00.000Z',
      updatedAt: '2026-10-06T09:15:00.000Z',
    },
    {
      id: 'med-hackathon-midnight',
      title: '2:40 AM at the Annual Campus Hackathon',
      description:
        'Three 2nd-year teams still debugging hardware telemetry and API pipelines under warm desk lamps before sunrise.',
      mediaType: 'photo',
      storagePath: 'seed/hackathon-midnight-hall.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/hackathon-midnight-hall.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2620,
      collectionId: 'col-hackathons',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-11-08',
      isFeatured: true,
      createdAt: '2026-11-09T11:45:00.000Z',
      updatedAt: '2026-11-09T11:45:00.000Z',
    },
    {
      id: 'med-farewell-lanterns',
      title: 'Road to 2029 — Evening Under the Pavilion Lights',
      description:
        'The entire CSM section gathered on the South Lawn under warm string lights looking ahead to our journey through 2029.',
      mediaType: 'photo',
      storagePath: 'seed/farewell-lantern-lawn.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/farewell-lantern-lawn.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2540,
      collectionId: 'col-farewell',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-11-24',
      isFeatured: true,
      createdAt: '2026-11-25T19:00:00.000Z',
      updatedAt: '2026-11-25T19:00:00.000Z',
    },
    {
      id: 'med-hillside-overlook',
      title: 'Sunset Ridge on the 2nd-Year Industrial Visit',
      description:
        'We pulled over twenty minutes before dusk to watch the valley turn amber after touring the plant.',
      mediaType: 'photo',
      storagePath: 'seed/trips-hillside-overlook.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/trips-hillside-overlook.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2390,
      collectionId: 'col-trips-visits',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-09-21',
      isFeatured: false,
      createdAt: '2026-09-22T18:10:00.000Z',
      updatedAt: '2026-09-22T18:10:00.000Z',
    },
    {
      id: 'med-amphitheater-fest',
      title: 'Acoustic Set at the Autumn Cultural Fest',
      description:
        'String lights strung across the amphitheater as our classmates closed out the Saturday evening showcase.',
      mediaType: 'photo',
      storagePath: 'seed/college-events-amphitheater.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/college-events-amphitheater.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2740,
      collectionId: 'col-cultural-events',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-11-14',
      isFeatured: false,
      createdAt: '2026-11-15T12:30:00.000Z',
      updatedAt: '2026-11-15T12:30:00.000Z',
    },
    {
      id: 'med-rooftop-friends',
      title: 'After-Exam Rooftop Evening',
      description:
        'The quiet relief after semester exams, sitting together on the terrace until the campus lamps came on.',
      mediaType: 'photo',
      storagePath: 'seed/friends-rooftop-dusk.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/friends-rooftop-dusk.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2290,
      collectionId: 'col-friends',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-11-20',
      isFeatured: true,
      createdAt: '2026-11-20T16:40:00.000Z',
      updatedAt: '2026-11-20T16:40:00.000Z',
    },
    {
      id: 'med-library-evening',
      title: 'Finals Week in the North Reading Hall',
      description:
        'Warm reading lamps, stacked reference volumes, and silent solidarity through the last night of finals.',
      mediaType: 'photo',
      storagePath: 'seed/library-evening-study.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/library-evening-study.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2210,
      collectionId: 'col-class-memories',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-09-12',
      isFeatured: false,
      createdAt: '2026-09-12T10:00:00.000Z',
      updatedAt: '2026-09-12T10:00:00.000Z',
    },
    {
      id: 'med-quad-walk',
      title: 'First Morning of 2nd Year on the Quad',
      description:
        'Crisp morning air and long oak shadows along the central walkway at the start of our 2nd year together.',
      mediaType: 'photo',
      storagePath: 'seed/quad-autumn-walk.svg',
      externalUrl: null,
      youtubeId: null,
      thumbnailPath: 'seed/quad-autumn-walk.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 2310,
      collectionId: 'col-college-events',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-08-18',
      isFeatured: false,
      createdAt: '2026-08-18T17:15:00.000Z',
      updatedAt: '2026-08-18T17:15:00.000Z',
    },
    {
      id: 'med-convocation-film',
      title: 'CSM Class of 2029 — 2nd Year Campus Film',
      description:
        'A short campus film capturing classrooms, lab nights, and courtyard walks starting from our 2nd year toward graduation 2029.',
      mediaType: 'youtube',
      storagePath: null,
      externalUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      youtubeId: 'aqz-KE-bpKQ',
      thumbnailPath: 'seed/cultural-acoustic-dusk.svg',
      mimeType: 'video/youtube',
      fileSizeBytes: null,
      collectionId: 'col-farewell',
      uploadedBy: null,
      uploadedByName: 'Section Archive',
      eventDate: '2026-11-26',
      isFeatured: true,
      createdAt: '2026-11-26T20:30:00.000Z',
      updatedAt: '2026-11-26T20:30:00.000Z',
    },
  ];

  return { collections, media };
}

class VaultDatabase {
  private state: VaultDatabaseSchema;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(PRIVATE_STORAGE_DIR)) fs.mkdirSync(PRIVATE_STORAGE_DIR, { recursive: true });
    if (!fs.existsSync(UPLOADS_STORAGE_DIR)) fs.mkdirSync(UPLOADS_STORAGE_DIR, { recursive: true });
    ensureSeedAssets(SEED_STORAGE_DIR);

    this.state = this.loadOrInit();
    this.syncEnvironmentOverrides();
  }

  private loadOrInit(): VaultDatabaseSchema {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as VaultDatabaseSchema;
        if (parsed && parsed.websiteSettings && Array.isArray(parsed.collections)) {
          return parsed;
        }
      } catch (err) {
        console.error('Failed to parse existing vault DB, re-initializing cleanly:', err);
      }
    }

    const { collections, media } = createDefaultCollectionsAndMedia();
    const now = new Date().toISOString();

    const initial: VaultDatabaseSchema = {
      roles: [
        { code: 'student', label: 'Student (Read-Only)' },
        { code: 'media_admin', label: 'Media Administrator' },
        { code: 'master_admin', label: 'Master Administrator' },
      ],
      profiles: [],
      collections,
      media,
      activityLogs: [],
      websiteSettings: {
        initialized: false,
        sectionName: 'CSM · Class of 2029',
        archiveStartYear: 2026,
        passwordProtectionEnabled: true,
        entryPasswordHash: null,
        entryPasswordVersion: 1,
        studentSessionHours: 24,
        adminSessionHours: 8,
        maxLoginAttempts: 5,
        lockoutMinutes: 15,
        updatedBy: null,
        updatedAt: now,
      },
      accessSessions: [],
      loginAttempts: [],
    };

    this.state = initial;
    this.save();
    return initial;
  }

  /**
   * If server-side environment variables are configured, they automatically initialize
   * or override bootstrap credentials without ever hardcoding passwords in source code.
   */
  private syncEnvironmentOverrides(): void {
    let changed = false;
    const now = new Date().toISOString();

    const envEntry = process.env.CAMPUSVAULT_ENTRY_PASSWORD?.trim();
    const envMasterUser = process.env.MASTER_ADMIN_USERNAME?.trim().toLowerCase() || 'master_admin';
    const envMasterPass = process.env.MASTER_ADMIN_PASSWORD?.trim();
    const envMediaUser = process.env.MEDIA_ADMIN_USERNAME?.trim().toLowerCase() || 'media_admin';
    const envMediaPass = process.env.MEDIA_ADMIN_PASSWORD?.trim();

    if (envEntry && envEntry.length >= 6 && !this.state.websiteSettings.entryPasswordHash) {
      this.state.websiteSettings.entryPasswordHash = hashPassword(envEntry);
      changed = true;
    }

    if (envMasterPass && envMasterPass.length >= 8) {
      const existingMaster = this.state.profiles.find((p) => p.role === 'master_admin');
      if (!existingMaster) {
        this.state.profiles.push({
          id: `adm-${crypto.randomUUID()}`,
          username: envMasterUser,
          displayName: 'Master Administrator',
          role: 'master_admin',
          passwordHash: hashPassword(envMasterPass),
          isActive: true,
          mustChangePassword: true,
          lastLoginAt: null,
          createdBy: null,
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }

    if (envMediaPass && envMediaPass.length >= 8) {
      const existingMedia = this.state.profiles.find((p) => p.role === 'media_admin');
      if (!existingMedia) {
        this.state.profiles.push({
          id: `adm-${crypto.randomUUID()}`,
          username: envMediaUser,
          displayName: 'Media Administrator',
          role: 'media_admin',
          passwordHash: hashPassword(envMediaPass),
          isActive: true,
          mustChangePassword: true,
          lastLoginAt: null,
          createdBy: null,
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }

    const hasMaster = this.state.profiles.some((p) => p.role === 'master_admin');
    if (hasMaster && this.state.websiteSettings.entryPasswordHash && !this.state.websiteSettings.initialized) {
      this.state.websiteSettings.initialized = true;
      changed = true;
    }

    if (changed) {
      this.save();
    }
  }

  public get data(): VaultDatabaseSchema {
    return this.state;
  }

  public save(): void {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  private lastPrunedAt = 0;

  public pruneExpired(force = false): void {
    const nowMs = Date.now();
    if (!force && nowMs - this.lastPrunedAt < 60_000) {
      return;
    }
    this.lastPrunedAt = nowMs;

    const beforeSessions = this.state.accessSessions.length;
    this.state.accessSessions = this.state.accessSessions.filter(
      (s) => !s.revokedAt && new Date(s.expiresAt).getTime() > nowMs
    );

    const cutoffAttempt = nowMs - 24 * 60 * 60 * 1000;
    const beforeAttempts = this.state.loginAttempts.length;
    this.state.loginAttempts = this.state.loginAttempts.filter(
      (a) => new Date(a.createdAt).getTime() > cutoffAttempt
    );

    if (
      this.state.accessSessions.length !== beforeSessions ||
      this.state.loginAttempts.length !== beforeAttempts
    ) {
      this.save();
    }
  }

  public recordActivity(entry: Omit<ActivityLogRecord, 'id' | 'createdAt'>): ActivityLogRecord {
    const record: ActivityLogRecord = {
      ...entry,
      id: `log-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
    };
    this.state.activityLogs.unshift(record);
    if (this.state.activityLogs.length > 1000) {
      this.state.activityLogs = this.state.activityLogs.slice(0, 1000);
    }
    this.save();
    return record;
  }

  public checkRateLimit(
    scope: 'entry' | 'media_admin' | 'master_admin',
    ipAddress: string,
    identifier = ''
  ): { allowed: boolean; remainingMinutes: number; recentCount: number } {
    const { maxLoginAttempts, lockoutMinutes } = this.state.websiteSettings;
    const windowMs = lockoutMinutes * 60 * 1000;
    const nowMs = Date.now();

    const matching = this.state.loginAttempts.filter((a) => {
      if (a.scope !== scope) return false;
      if (nowMs - new Date(a.createdAt).getTime() > windowMs) return false;
      return a.ipAddress === ipAddress || (identifier && a.identifier === identifier.toLowerCase());
    });

    if (matching.length >= maxLoginAttempts) {
      const oldestInWindow = Math.min(...matching.map((m) => new Date(m.createdAt).getTime()));
      const remainingMs = Math.max(60_000, windowMs - (nowMs - oldestInWindow));
      return {
        allowed: false,
        remainingMinutes: Math.ceil(remainingMs / 60_000),
        recentCount: matching.length,
      };
    }

    return { allowed: true, remainingMinutes: 0, recentCount: matching.length };
  }

  public recordFailedAttempt(
    scope: 'entry' | 'media_admin' | 'master_admin',
    ipAddress: string,
    identifier = ''
  ): void {
    this.state.loginAttempts.unshift({
      id: `att-${crypto.randomUUID()}`,
      scope,
      identifier: identifier.toLowerCase(),
      ipAddress,
      createdAt: new Date().toISOString(),
    });
    if (this.state.loginAttempts.length > 500) {
      this.state.loginAttempts = this.state.loginAttempts.slice(0, 500);
    }
    this.save();
  }

  public clearAttempts(scope: 'entry' | 'media_admin' | 'master_admin', ipAddress: string, identifier = ''): void {
    this.state.loginAttempts = this.state.loginAttempts.filter(
      (a) => !(a.scope === scope && (a.ipAddress === ipAddress || (identifier && a.identifier === identifier.toLowerCase())))
    );
    this.save();
  }
}

export const vaultDb = new VaultDatabase();
