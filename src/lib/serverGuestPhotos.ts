import fs from "fs";
import path from "path";
import crypto from "crypto";
import { INITIAL_CARDS, type WeddingCard } from "@/data/initialCards";
import { DatabaseUnavailableError, getCardByIdOrSlugFromDb, isDbConfigured } from "@/lib/serverDb";
import { fetchWithDeadline } from "@/lib/serverFetch";

export interface GuestPhotoEntry {
  id: string;
  senderName: string;
  url: string;
  caption?: string;
  createdAt: string;
  likes: number;
  storageKey?: string;
}

export const MAX_GUEST_PHOTO_SIZE = 4 * 1024 * 1024; // 4MB (within serverless body limits)
export const MAX_GUEST_PHOTOS_PER_CARD = 100;
export const ALLOWED_GUEST_PHOTO_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const STORAGE_BUCKET = "wedding-cards";
const STORAGE_TIMEOUT_MS = 10000;

function getStorageEnv(): { supabaseUrl: string; supabaseKey: string; configured: boolean } {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  const configured = Boolean(isDbConfigured || (supabaseUrl && supabaseKey && !supabaseUrl.includes("your-project")));
  return { supabaseUrl, supabaseKey, configured };
}

export function isValidRouteSlug(slug: string): boolean {
  if (!slug || typeof slug !== "string") return false;
  const trimmed = slug.trim();
  if (!trimmed || trimmed.length > 160) return false;
  if (trimmed === "." || trimmed === "..") return false;
  if (/[\\/\0]|\.\./.test(trimmed)) return false;
  return /^[a-zA-Z0-9._-]+$/.test(trimmed);
}

export function sanitizeStorageSegment(value: string): string {
  const sanitized = String(value || "").replace(/[^a-zA-Z0-9_-]/g, "_");
  return sanitized || "card";
}

export async function resolveCardForGuestPhotos(slug: string): Promise<WeddingCard | null> {
  const card = await getCardByIdOrSlugFromDb(slug);
  if (card) return card;

  // Offline / local development fallback only when database is not configured.
  if (getStorageEnv().configured) return null;

  return INITIAL_CARDS.find((c) => c.slug === slug || c.id === slug) ?? null;
}

function getLocalMetadataPath(safeCardKey: string): string {
  const dir = path.join(process.cwd(), "data", "guest_photos");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, `${safeCardKey}.json`);
}

function getLocalUploadsDir(safeCardKey: string): string {
  const dir = path.join(process.cwd(), "public", "uploads", "guest_photos", safeCardKey);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function readLocalGuestPhotos(safeCardKey: string): GuestPhotoEntry[] {
  try {
    const filePath = getLocalMetadataPath(safeCardKey);
    if (!fs.existsSync(filePath)) return [];
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? (parsed as GuestPhotoEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLocalGuestPhotos(safeCardKey: string, photos: GuestPhotoEntry[]): void {
  const filePath = getLocalMetadataPath(safeCardKey);
  fs.writeFileSync(filePath, JSON.stringify(photos, null, 2), "utf8");
}

function getSupabaseIndexKey(safeCardKey: string): string {
  return `guest-photos/${safeCardKey}/index.json`;
}

async function readSupabaseGuestPhotos(safeCardKey: string): Promise<GuestPhotoEntry[]> {
  const { supabaseUrl, supabaseKey } = getStorageEnv();
  const objectKey = getSupabaseIndexKey(safeCardKey);
  const res = await fetchWithDeadline(
    `${supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${objectKey}`,
    {
      method: "GET",
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      cache: "no-store",
    },
    STORAGE_TIMEOUT_MS
  );

  if (res.status === 404 || res.status === 400) {
    // Supabase Storage returns 400/404 with "not_found" / "Object not found" when index doesn't exist yet.
    const text = await res.text().catch(() => "");
    if (res.status === 404 || /not[_\s-]?found/i.test(text)) {
      return [];
    }
    throw new DatabaseUnavailableError("Không thể đọc dữ liệu ảnh khách mời");
  }

  if (!res.ok) {
    throw new DatabaseUnavailableError("Không thể đọc album ảnh khách mời từ máy chủ");
  }

  const parsed: unknown = await res.json().catch(() => null);
  return Array.isArray(parsed) ? (parsed as GuestPhotoEntry[]) : [];
}

async function writeSupabaseGuestPhotos(safeCardKey: string, photos: GuestPhotoEntry[]): Promise<void> {
  const { supabaseUrl, supabaseKey } = getStorageEnv();
  const objectKey = getSupabaseIndexKey(safeCardKey);
  const res = await fetchWithDeadline(
    `${supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${objectKey}`,
    {
      method: "POST",
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        "Content-Type": "application/json",
        "x-upsert": "true",
      },
      body: JSON.stringify(photos),
    },
    STORAGE_TIMEOUT_MS
  );

  if (!res.ok) {
    throw new DatabaseUnavailableError("Không thể lưu danh sách ảnh khách mời lên máy chủ");
  }
}

export async function listGuestPhotos(cardId: string): Promise<GuestPhotoEntry[]> {
  const safeCardKey = sanitizeStorageSegment(cardId);
  const { configured } = getStorageEnv();
  if (configured) {
    return readSupabaseGuestPhotos(safeCardKey);
  }
  return readLocalGuestPhotos(safeCardKey);
}

export async function saveGuestPhoto(params: {
  cardId: string;
  senderName: string;
  caption?: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<GuestPhotoEntry> {
  const safeCardKey = sanitizeStorageSegment(params.cardId);
  const ext = params.mimeType === "image/png" ? ".png" : params.mimeType === "image/webp" ? ".webp" : ".jpg";
  const uniqueSuffix = crypto.randomUUID().slice(0, 8);
  const filename = `photo_${Date.now()}_${uniqueSuffix}${ext}`;
  const storageKey = `guest-photos/${safeCardKey}/${filename}`;
  const { configured, supabaseUrl, supabaseKey } = getStorageEnv();

  let photoUrl = "";

  if (configured) {
    const uploadRes = await fetchWithDeadline(
      `${supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${storageKey}`,
      {
        method: "POST",
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          "Content-Type": params.mimeType,
          "x-upsert": "true",
        },
        body: new Uint8Array(params.buffer),
      },
      STORAGE_TIMEOUT_MS
    );

    if (!uploadRes.ok) {
      throw new DatabaseUnavailableError("Không thể tải ảnh lên hệ thống lưu trữ bền vững");
    }

    photoUrl = `${supabaseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${storageKey}`;
  } else {
    if (process.env.NODE_ENV === "production") {
      throw new DatabaseUnavailableError("Hệ thống lưu trữ ảnh bền vững chưa được cấu hình");
    }
    const targetDir = getLocalUploadsDir(safeCardKey);
    fs.writeFileSync(path.join(targetDir, filename), params.buffer);
    photoUrl = `/uploads/guest_photos/${safeCardKey}/${filename}`;
  }

  const newEntry: GuestPhotoEntry = {
    id: `gp_${Date.now()}_${uniqueSuffix}`,
    senderName: params.senderName,
    url: photoUrl,
    caption: params.caption || undefined,
    createdAt: new Date().toISOString(),
    likes: 0,
    storageKey,
  };

  if (configured) {
    const current = await readSupabaseGuestPhotos(safeCardKey);
    const updated = [newEntry, ...current].slice(0, MAX_GUEST_PHOTOS_PER_CARD);
    await writeSupabaseGuestPhotos(safeCardKey, updated);
  } else {
    const current = readLocalGuestPhotos(safeCardKey);
    const updated = [newEntry, ...current].slice(0, MAX_GUEST_PHOTOS_PER_CARD);
    writeLocalGuestPhotos(safeCardKey, updated);
  }

  return newEntry;
}

export async function likeGuestPhoto(cardId: string, photoId: string): Promise<GuestPhotoEntry | null> {
  const safeCardKey = sanitizeStorageSegment(cardId);
  const { configured } = getStorageEnv();
  const current = configured
    ? await readSupabaseGuestPhotos(safeCardKey)
    : readLocalGuestPhotos(safeCardKey);

  const index = current.findIndex((p) => p.id === photoId);
  if (index === -1) return null;

  const updatedPhoto: GuestPhotoEntry = {
    ...current[index],
    likes: Math.max(0, Number(current[index].likes || 0)) + 1,
  };
  const updated = [...current];
  updated[index] = updatedPhoto;

  if (configured) {
    await writeSupabaseGuestPhotos(safeCardKey, updated);
  } else {
    writeLocalGuestPhotos(safeCardKey, updated);
  }

  return updatedPhoto;
}

export async function deleteGuestPhoto(cardId: string, photoId: string): Promise<boolean> {
  const safeCardKey = sanitizeStorageSegment(cardId);
  const { configured, supabaseUrl, supabaseKey } = getStorageEnv();
  const current = configured
    ? await readSupabaseGuestPhotos(safeCardKey)
    : readLocalGuestPhotos(safeCardKey);

  const target = current.find((p) => p.id === photoId);
  if (!target) return false;

  const remaining = current.filter((p) => p.id !== photoId);

  if (configured) {
    await writeSupabaseGuestPhotos(safeCardKey, remaining);
    if (target.storageKey) {
      await fetchWithDeadline(
        `${supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${target.storageKey}`,
        {
          method: "DELETE",
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
          },
        },
        STORAGE_TIMEOUT_MS
      ).catch(() => undefined);
    }
  } else {
    writeLocalGuestPhotos(safeCardKey, remaining);
    if (target.url.startsWith(`/uploads/guest_photos/${safeCardKey}/`)) {
      const basename = path.basename(target.url);
      const localFile = path.join(getLocalUploadsDir(safeCardKey), basename);
      if (fs.existsSync(localFile)) {
        fs.unlinkSync(localFile);
      }
    }
  }

  return true;
}
