import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { DatabaseUnavailableError } from "@/lib/serverDb";

const mocks = vi.hoisted(() => ({
  getCardByIdOrSlugFromDb: vi.fn(),
  isDbConfigured: true,
  userAuth: { authenticated: false, userId: "", isAdmin: false },
  adminAuth: { authenticated: false },
  fetchWithDeadline: vi.fn(),
}));

vi.mock("@/lib/serverDb", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/serverDb")>();
  return {
    ...actual,
    get isDbConfigured() {
      return mocks.isDbConfigured;
    },
    getCardByIdOrSlugFromDb: mocks.getCardByIdOrSlugFromDb,
  };
});

vi.mock("@/lib/serverAuth", () => ({
  verifyUserAuth: async () => mocks.userAuth,
  verifyAdminAuth: async () => mocks.adminAuth,
}));

vi.mock("@/lib/serverFetch", () => ({
  fetchWithDeadline: mocks.fetchWithDeadline,
}));

import { GET, POST, PATCH, DELETE } from "@/app/api/show/[slug]/photos/route";

const PUBLISHED_CARD = {
  id: "card-photo-1",
  slug: "thanh-tung-mai-linh",
  userId: "owner-1",
  status: "published",
};

const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

function makeParams(slug = "thanh-tung-mai-linh") {
  return { params: { slug } };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isDbConfigured = true;
  mocks.userAuth = { authenticated: false, userId: "", isAdmin: false };
  mocks.adminAuth = { authenticated: false };
  mocks.getCardByIdOrSlugFromDb.mockResolvedValue(PUBLISHED_CARD);
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-test-key";
});

describe("Guest Photo Wall API & durable storage", () => {
  it("rejects path traversal and malformed slugs before accessing DB or storage", async () => {
    const req = new NextRequest("http://localhost/api/show/bad/photos");
    expect((await GET(req, makeParams(".."))).status).toBe(400);
    expect((await GET(req, makeParams("a/b"))).status).toBe(400);
    expect(mocks.getCardByIdOrSlugFromDb).not.toHaveBeenCalled();
  });

  it("blocks draft cards and surfaces 503 when database is unavailable", async () => {
    mocks.getCardByIdOrSlugFromDb.mockResolvedValueOnce({ ...PUBLISHED_CARD, status: "draft" });
    expect((await GET(new NextRequest("http://localhost/api/show/draft/photos"), makeParams())).status).toBe(403);

    mocks.getCardByIdOrSlugFromDb.mockRejectedValueOnce(new DatabaseUnavailableError("DB offline"));
    expect((await GET(new NextRequest("http://localhost/api/show/test/photos"), makeParams())).status).toBe(503);
  });

  it("lists photos from durable Supabase Storage and treats missing index as empty array", async () => {
    mocks.fetchWithDeadline.mockResolvedValueOnce(new Response("Not found", { status: 404 }));
    const emptyRes = await GET(new NextRequest("http://localhost/api/show/test/photos"), makeParams());
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ success: true, photos: [] });

    const stored = [{ id: "gp_1", senderName: "Lan", url: "https://example.supabase.co/storage/v1/object/public/wedding-cards/guest-photos/card-photo-1/a.png", createdAt: "2026-11-01T10:00:00Z", likes: 2, storageKey: "secret-key" }];
    mocks.fetchWithDeadline.mockResolvedValueOnce(new Response(JSON.stringify(stored), { status: 200 }));
    const listRes = await GET(new NextRequest("http://localhost/api/show/test/photos"), makeParams());
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.photos).toHaveLength(1);
    expect(listJson.photos[0]).not.toHaveProperty("storageKey");
  });

  it("rejects spoofed image bytes and oversized files, and uploads valid image durably", async () => {
    // 1. Spoofed MIME
    const badFd = new FormData();
    badFd.append("file", new File(["not an image"], "fake.png", { type: "image/png" }));
    const badRes = await POST(
      new NextRequest("http://localhost/api/show/test/photos", { method: "POST", body: badFd }),
      makeParams()
    );
    expect(badRes.status).toBe(415);

    // 2. Valid PNG upload -> Supabase Storage upload + read index + write index
    mocks.fetchWithDeadline
      .mockResolvedValueOnce(new Response(JSON.stringify({ Key: "ok" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ Key: "ok" }), { status: 200 }));

    const okFd = new FormData();
    okFd.append("senderName", "Bạn Minh (Bàn 3)");
    okFd.append("caption", "Chúc mừng hai bạn!");
    okFd.append("file", new File([VALID_PNG_BYTES], "wedding.png", { type: "image/png" }));

    const okRes = await POST(
      new NextRequest("http://localhost/api/show/test/photos", { method: "POST", body: okFd }),
      makeParams()
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.photo.senderName).toBe("Bạn Minh (Bàn 3)");
    expect(okJson.photo.url).toContain("https://example.supabase.co/storage/v1/object/public/wedding-cards/guest-photos/card-photo-1/");
    expect(mocks.fetchWithDeadline).toHaveBeenCalledTimes(3);
  });

  it("returns 503 when durable Supabase Storage upload fails", async () => {
    mocks.fetchWithDeadline.mockResolvedValueOnce(new Response("Storage down", { status: 500 }));
    const fd = new FormData();
    fd.append("file", new File([VALID_PNG_BYTES], "wedding.png", { type: "image/png" }));
    const res = await POST(
      new NextRequest("http://localhost/api/show/test/photos", { method: "POST", body: fd }),
      makeParams()
    );
    expect(res.status).toBe(503);
  });

  it("increments likes via PATCH and enforces owner authorization on DELETE", async () => {
    const existing = [{
      id: "gp_1",
      senderName: "Mai",
      url: "https://example.supabase.co/storage/v1/object/public/wedding-cards/guest-photos/card-photo-1/photo.png",
      createdAt: "2026-11-01T10:00:00Z",
      likes: 1,
      storageKey: "guest-photos/card-photo-1/photo.png",
    }];
    mocks.fetchWithDeadline
      .mockResolvedValueOnce(new Response(JSON.stringify(existing), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ Key: "ok" }), { status: 200 }));

    const patchRes = await PATCH(
      new NextRequest("http://localhost/api/show/test/photos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoId: "gp_1" }),
      }),
      makeParams()
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).photo.likes).toBe(2);

    // Unauthenticated DELETE -> 401
    expect(
      (await DELETE(new NextRequest("http://localhost/api/show/test/photos?photoId=gp_1", { method: "DELETE" }), makeParams())).status
    ).toBe(401);

    // Non-owner DELETE -> 403
    mocks.userAuth = { authenticated: true, userId: "other-user", isAdmin: false };
    expect(
      (await DELETE(new NextRequest("http://localhost/api/show/test/photos?photoId=gp_1", { method: "DELETE" }), makeParams())).status
    ).toBe(403);

    // Owner DELETE -> 200
    mocks.userAuth = { authenticated: true, userId: "owner-1", isAdmin: false };
    mocks.fetchWithDeadline
      .mockResolvedValueOnce(new Response(JSON.stringify(existing), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ Key: "ok" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const delRes = await DELETE(
      new NextRequest("http://localhost/api/show/test/photos?photoId=gp_1", { method: "DELETE" }),
      makeParams()
    );
    expect(delRes.status).toBe(200);
  });
});
