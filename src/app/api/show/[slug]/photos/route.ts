import { NextRequest, NextResponse } from "next/server";
import { detectImageMimeFromBuffer } from "@/lib/securityUtils";
import { verifyAdminAuth, verifyUserAuth } from "@/lib/serverAuth";
import { DatabaseUnavailableError } from "@/lib/serverDb";
import {
  ALLOWED_GUEST_PHOTO_MIME_TYPES,
  deleteGuestPhoto,
  isValidRouteSlug,
  likeGuestPhoto,
  listGuestPhotos,
  MAX_GUEST_PHOTO_SIZE,
  resolveCardForGuestPhotos,
  saveGuestPhoto,
} from "@/lib/serverGuestPhotos";

export const dynamic = "force-dynamic";

interface Params {
  params: { slug: string };
}

function stripInternalFields<T extends { storageKey?: string }>(photo: T): Omit<T, "storageKey"> {
  const { storageKey: _storageKey, ...publicPhoto } = photo;
  return publicPhoto;
}

/**
 * GET /api/show/[slug]/photos
 * Lấy danh sách ảnh kỷ niệm do khách mời tải lên
 */
export async function GET(_request: NextRequest, { params }: Params) {
  const slug = params.slug;
  if (!isValidRouteSlug(slug)) {
    return NextResponse.json(
      { success: false, message: "Đường dẫn thiệp cưới không hợp lệ" },
      { status: 400 }
    );
  }

  try {
    const card = await resolveCardForGuestPhotos(slug);
    if (!card) {
      return NextResponse.json(
        { success: false, message: "Không tìm thấy thiệp cưới" },
        { status: 404 }
      );
    }

    if (card.status !== "published") {
      return NextResponse.json(
        { success: false, message: "Thiệp cưới chưa được xuất bản" },
        { status: 403 }
      );
    }

    const photos = await listGuestPhotos(card.id);
    return NextResponse.json({
      success: true,
      photos: photos.map(stripInternalFields),
    });
  } catch (err) {
    if (err instanceof DatabaseUnavailableError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: 503 }
      );
    }
    console.error("Lỗi GET /api/show/[slug]/photos:", err);
    return NextResponse.json(
      { success: false, message: "Không thể tải album ảnh khách mời" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/show/[slug]/photos
 * Khách mời tải ảnh kỷ niệm chụp tại tiệc cưới lên
 */
export async function POST(request: NextRequest, { params }: Params) {
  const slug = params.slug;
  if (!isValidRouteSlug(slug)) {
    return NextResponse.json(
      { success: false, message: "Đường dẫn thiệp cưới không hợp lệ" },
      { status: 400 }
    );
  }

  try {
    const card = await resolveCardForGuestPhotos(slug);
    if (!card) {
      return NextResponse.json(
        { success: false, message: "Không tìm thấy thiệp cưới" },
        { status: 404 }
      );
    }

    if (card.status !== "published") {
      return NextResponse.json(
        { success: false, message: "Thiệp cưới chưa xuất bản nên chưa nhận ảnh khách mời" },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const botTrap = formData.get("botTrap");
    if (typeof botTrap === "string" && botTrap.trim().length > 0) {
      return NextResponse.json({ success: true, message: "Thành công" });
    }

    const rawSender = formData.get("senderName");
    const rawCaption = formData.get("caption");
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: "Vui lòng chọn ảnh để tải lên" },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { success: false, message: "Tệp ảnh rỗng, vui lòng chọn ảnh khác" },
        { status: 400 }
      );
    }

    if (file.size > MAX_GUEST_PHOTO_SIZE) {
      return NextResponse.json(
        { success: false, message: "Kích thước ảnh tối đa sau khi nén là 4MB" },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectImageMimeFromBuffer(buffer);
    if (!detectedMime || !ALLOWED_GUEST_PHOTO_MIME_TYPES.has(detectedMime)) {
      return NextResponse.json(
        { success: false, message: "Chỉ hỗ trợ file ảnh định dạng JPG, PNG hoặc WebP" },
        { status: 415 }
      );
    }

    const senderName = (typeof rawSender === "string" ? rawSender.trim() : "").slice(0, 80) || "Khách Quý";
    const caption = (typeof rawCaption === "string" ? rawCaption.trim() : "").slice(0, 240);

    const newEntry = await saveGuestPhoto({
      cardId: card.id,
      senderName,
      caption,
      buffer,
      mimeType: detectedMime,
    });

    return NextResponse.json({
      success: true,
      message: "Tải ảnh kỷ niệm thành công!",
      photo: stripInternalFields(newEntry),
    });
  } catch (err) {
    if (err instanceof DatabaseUnavailableError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: 503 }
      );
    }
    console.error("Lỗi POST /api/show/[slug]/photos:", err);
    return NextResponse.json(
      { success: false, message: "Không thể tải ảnh lên, vui lòng thử lại sau" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/show/[slug]/photos
 * Thả tim cho ảnh kỷ niệm từ khách mời
 */
export async function PATCH(request: NextRequest, { params }: Params) {
  const slug = params.slug;
  if (!isValidRouteSlug(slug)) {
    return NextResponse.json(
      { success: false, message: "Đường dẫn thiệp cưới không hợp lệ" },
      { status: 400 }
    );
  }

  try {
    const card = await resolveCardForGuestPhotos(slug);
    if (!card || card.status !== "published") {
      return NextResponse.json(
        { success: false, message: "Không tìm thấy thiệp cưới đã xuất bản" },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null) as { photoId?: unknown } | null;
    const photoId = typeof body?.photoId === "string" ? body.photoId.trim() : "";
    if (!photoId) {
      return NextResponse.json(
        { success: false, message: "Thiếu mã ảnh cần tương tác" },
        { status: 400 }
      );
    }

    const updated = await likeGuestPhoto(card.id, photoId);
    if (!updated) {
      return NextResponse.json(
        { success: false, message: "Không tìm thấy ảnh kỷ niệm" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      photo: stripInternalFields(updated),
    });
  } catch (err) {
    if (err instanceof DatabaseUnavailableError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: 503 }
      );
    }
    console.error("Lỗi PATCH /api/show/[slug]/photos:", err);
    return NextResponse.json(
      { success: false, message: "Không thể cập nhật lượt thích" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/show/[slug]/photos?photoId=...
 * Chỉ chủ thiệp hoặc quản trị viên mới có quyền gỡ ảnh khách mời
 */
export async function DELETE(request: NextRequest, { params }: Params) {
  const slug = params.slug;
  if (!isValidRouteSlug(slug)) {
    return NextResponse.json(
      { success: false, message: "Đường dẫn thiệp cưới không hợp lệ" },
      { status: 400 }
    );
  }

  try {
    const [userAuth, adminAuth] = await Promise.all([
      verifyUserAuth(request),
      verifyAdminAuth(request),
    ]);

    if (!userAuth.authenticated && !adminAuth.authenticated) {
      return NextResponse.json(
        { success: false, message: "Vui lòng đăng nhập để xóa ảnh" },
        { status: 401 }
      );
    }

    const card = await resolveCardForGuestPhotos(slug);
    if (!card) {
      return NextResponse.json(
        { success: false, message: "Không tìm thấy thiệp cưới" },
        { status: 404 }
      );
    }

    const isOwner = Boolean(
      adminAuth.authenticated ||
      userAuth.isAdmin ||
      (userAuth.authenticated && card.userId && card.userId === userAuth.userId)
    );

    if (!isOwner) {
      return NextResponse.json(
        { success: false, message: "Chỉ chủ sở hữu thiệp mới có quyền gỡ ảnh" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const photoId = (searchParams.get("photoId") || "").trim();
    if (!photoId) {
      return NextResponse.json(
        { success: false, message: "Thiếu mã ảnh cần xóa" },
        { status: 400 }
      );
    }

    const deleted = await deleteGuestPhoto(card.id, photoId);
    if (!deleted) {
      return NextResponse.json(
        { success: false, message: "Không tìm thấy ảnh cần xóa" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, message: "Đã gỡ ảnh khỏi album kỷ niệm" });
  } catch (err) {
    if (err instanceof DatabaseUnavailableError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: 503 }
      );
    }
    console.error("Lỗi DELETE /api/show/[slug]/photos:", err);
    return NextResponse.json(
      { success: false, message: "Không thể xóa ảnh, vui lòng thử lại sau" },
      { status: 500 }
    );
  }
}
