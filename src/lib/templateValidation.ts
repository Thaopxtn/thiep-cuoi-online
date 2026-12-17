import { WeddingCard } from "@/data/initialCards";
import { generateVietQrUrl } from "@/lib/vietQrBankCodes";
import { addUploadedImagesToLibrary } from "@/lib/mediaLibraryService";
import { getRealWeddingPhotoSlots } from "@/lib/decorativeLockService";
import { extractWeddingDetailsFromTemplate } from "@/lib/templateExtractor";
import { syncCardDataToCanvasNodes } from "@/lib/textSyncService";

export interface AutoFillFormData {
  // 1. Chú rể
  groomName: string;
  groomPhone?: string;
  groomFather?: string;
  groomMother?: string;
  groomBank?: string;
  groomAccount?: string;
  groomAccountName?: string;

  // 2. Cô dâu
  brideName: string;
  bridePhone?: string;
  brideFather?: string;
  brideMother?: string;
  brideBank?: string;
  brideAccount?: string;
  brideAccountName?: string;

  // 3. Thời gian & Ngày cưới
  weddingDate: string; // YYYY-MM-DD
  weddingTime: string; // HH:mm
  lunarDate: string; // Ngày âm lịch

  // 4. Địa điểm tiệc cưới
  venueName: string;
  address: string;
  mapUrl?: string;

  // 5. Hình ảnh
  groomPhoto?: string;
  bridePhoto?: string;
  coverPhoto?: string;
  additionalPhotos?: string[];
  albumPhotos?: string[];
}

export interface ValidationWarning {
  id: string;
  title: string;
  description: string;
  type: "name" | "photo" | "date" | "venue" | "qr";
  severity: "high" | "medium";
}

// Danh sách các tên mẫu mặc định phổ biến của các template
const DEFAULT_SAMPLE_NAMES = [
  "đức mạnh",
  "thùy dung",
  "lệ quyên",
  "minh trí",
  "thu hà",
  "minh quân",
  "mai linh",
  "hồng phong",
  "chú rể",
  "cô dâu",
  "groom",
  "bride",
  "nguyễn đức mạnh",
  "trần lệ quyên",
  "trần thùy dung",
];

// Danh sách các tài khoản ngân hàng mặc định của mẫu
const DEFAULT_SAMPLE_ACCOUNTS = [
  "240220038888",
  "190365824988",
  "0000000000",
  "123456789",
];

// Danh sách địa chỉ mẫu
const DEFAULT_SAMPLE_VENUES = [
  "trống đồng palace",
  "72 quán sứ",
  "trung tâm tiệc cưới trống đồng palace",
  "khách sạn daewoo",
];

/**
 * Kiểm tra xem thiệp cưới đã hoàn thiện thông tin chưa trước khi xuất bản
 */
export function validateTemplateCompletion(
  nodes: Record<string, any>,
  card?: WeddingCard | null
): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];

  // 1. KIỂM TRA TÊN CÔ DÂU & CHÚ RỂ
  const currentGroomName = (card?.groom?.name || "").trim().toLowerCase();
  const currentBrideName = (card?.bride?.name || "").trim().toLowerCase();

  const isGroomSample =
    !currentGroomName || DEFAULT_SAMPLE_NAMES.some((n) => currentGroomName.includes(n));
  const isBrideSample =
    !currentBrideName || DEFAULT_SAMPLE_NAMES.some((n) => currentBrideName.includes(n));

  // Kiểm tra thêm trong các TextBox trên canvas
  let hasReplacedNamesOnCanvas = false;
  if (!isGroomSample && !isBrideSample && currentGroomName && currentBrideName) {
    hasReplacedNamesOnCanvas = true;
  }

  if (isGroomSample || isBrideSample || !hasReplacedNamesOnCanvas) {
    warnings.push({
      id: "warning-name",
      title: "Tên Cô Dâu & Chú Rể chưa được thay đổi",
      description: `Thiệp vẫn đang dùng tên mẫu mặc định ("${card?.groom?.name || "Đức Mạnh"}" & "${card?.bride?.name || "Thùy Dung"}"). Vui lòng điền tên chính thức của hai bạn.`,
      type: "name",
      severity: "high",
    });
  }

  // 2. KIỂM TRA ẢNH CƯỚI MẪU TRÊN THIỆP (chỉ kiểm tra khung ảnh cưới thực sự)
  const realWeddingPhotoSlots = getRealWeddingPhotoSlots(nodes);

  let defaultPhotoCount = 0;
  realWeddingPhotoSlots.forEach((slot) => {
    const key = (slot.props?.imgKey || slot.props?.src || "").trim();
    // Ảnh mẫu gốc thường nằm trong uploads/ hoặc có chữ watermarked / chưa qua upload cá nhân
    const isLocalUserUpload =
      key.startsWith("/uploads/") ||
      key.startsWith("blob:") ||
      key.startsWith("data:") ||
      key.includes("res.cloudinary.com") ||
      (key.startsWith("uploads/") && !key.includes("watermark") && !key.includes("ngoai-troi") && !key.includes("trong-nha"));

    if (!isLocalUserUpload) {
      defaultPhotoCount++;
    }
  });

  if (defaultPhotoCount > 0) {
    warnings.push({
      id: "warning-photo",
      title: `Vẫn còn ${defaultPhotoCount} ảnh cưới mẫu chưa thay`,
      description: `Còn ${defaultPhotoCount} khung ảnh trên thiệp đang sử dụng ảnh mẫu mặc định có watermark hoặc ảnh người mẫu hệ thống.`,
      type: "photo",
      severity: "high",
    });
  }

  // 3. KIỂM TRA NGÀY CƯỚI & THỜI GIAN
  const weddingDateStr = card?.weddingDate || "";
  if (!weddingDateStr) {
    warnings.push({
      id: "warning-date",
      title: "Chưa thiết lập ngày cưới",
      description: "Bạn chưa chọn ngày tổ chức hôn lễ trên thiệp cưới.",
      type: "date",
      severity: "high",
    });
  } else {
    // Kiểm tra xem ngày cưới có phải ngày trong quá khứ quá xa không
    try {
      const wDate = new Date(weddingDateStr);
      const now = new Date();
      // Nếu ngày cưới đã qua hơn 1 tháng
      if (wDate.getTime() < now.getTime() - 30 * 24 * 3600 * 1000) {
        warnings.push({
          id: "warning-date-past",
          title: "Ngày cưới có thể ở quá khứ",
          description: `Ngày cưới hiện tại là ${weddingDateStr}. Hãy kiểm tra xem bạn đã cập nhật ngày cưới chính xác chưa.`,
          type: "date",
          severity: "medium",
        });
      }
    } catch {
      // bỏ qua lỗi parse date
    }
  }

  // 4. KIỂM TRA ĐỊA ĐIỂM TIỆC CƯỚI
  const currentVenue = (card?.events?.[0]?.venue || "").toLowerCase();
  const currentAddress = (card?.events?.[0]?.address || "").toLowerCase();
  const isVenueSample =
    !currentVenue || DEFAULT_SAMPLE_VENUES.some((v) => currentVenue.includes(v) || currentAddress.includes(v));

  if (isVenueSample) {
    warnings.push({
      id: "warning-venue",
      title: "Địa điểm tiệc cưới là địa chỉ mẫu",
      description: `Địa chỉ hiện tại ("${card?.events?.[0]?.venue || "Trống Đồng Palace"}") có thể là địa chỉ mẫu mặc định. Hãy cập nhật nơi tổ chức tiệc cưới thực tế của bạn.`,
      type: "venue",
      severity: "medium",
    });
  }

  // 5. KIỂM TRA MÃ QR & TÀI KHOẢN MỪNG CƯỚI (NẾU CÓ WIDGET GIFTQRBOX)
  const giftQrNodes = Object.values(nodes).filter(
    (n: any) => n.type?.resolvedName === "GiftQrBox"
  );
  if (giftQrNodes.length > 0) {
    let isQrSample = false;
    giftQrNodes.forEach((n: any) => {
      const acc = (n.props?.accountNumber || card?.groom?.accountNumber || "").trim();
      if (!acc || DEFAULT_SAMPLE_ACCOUNTS.includes(acc)) {
        isQrSample = true;
      }
    });

    if (isQrSample) {
      warnings.push({
        id: "warning-qr",
        title: "Tài khoản nhận mừng cưới (QR) là tài khoản mẫu",
        description: "Thiệp có tiện ích Mừng cưới VietQR nhưng số tài khoản ngân hàng chưa được thay bằng số tài khoản của bạn.",
        type: "qr",
        severity: "high",
      });
    }
  }

  return warnings;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripHtmlText(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeLongest(values: Array<string | undefined | null>, minLength = 2): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  values.forEach((raw) => {
    const val = (raw || "").trim();
    if (val.length < minLength) return;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(val);
    }
  });
  return result.sort((a, b) => b.length - a.length);
}

function replaceWholePhrase(
  source: string,
  candidate: string,
  replacement: string,
  caseInsensitive = false
): { value: string; matched: boolean } {
  const escaped = escapeRegExp(candidate);
  const regex = new RegExp(
    `(^|[^a-zA-Z0-9\\u00C0-\\u024F\\u1E00-\\u1EFF])(${escaped})(?![a-zA-Z0-9\\u00C0-\\u024F\\u1E00-\\u1EFF])`,
    caseInsensitive ? "gi" : "g"
  );
  let matched = false;
  const value = source.replace(regex, (_, prefix: string, found: string) => {
    matched = true;
    const isAllUpper = found === found.toUpperCase() && found !== found.toLowerCase();
    return `${prefix}${isAllUpper ? replacement.toUpperCase() : replacement}`;
  });
  return { value, matched };
}

/**
 * Thuật toán thông minh tự động thay thế toàn bộ thông tin và ảnh vào nodes trên canvas
 */
export function applyAutoFillToNodes(
  currentNodes: Record<string, any>,
  currentCard: WeddingCard | null,
  formData: AutoFillFormData
): {
  updatedNodes: Record<string, any>;
  updatedCard: Partial<WeddingCard>;
  stats: {
    textCount: number;
    photoCount: number;
    widgetCount: number;
  };
} {
  let updatedNodes: Record<string, any> = { ...currentNodes };
  let textCount = 0;
  let photoCount = 0;
  let widgetCount = 0;

  const extracted = extractWeddingDetailsFromTemplate(currentNodes);

  // Chuẩn bị dữ liệu thay thế
  const groomName = formData.groomName.trim();
  const brideName = formData.brideName.trim();
  const oldGroomName = (currentCard?.groom?.name || extracted.groomName || "Đức Mạnh").trim();
  const oldBrideName = (currentCard?.bride?.name || extracted.brideName || "Thùy Dung").trim();

  const oldGroomCandidates = dedupeLongest([
    currentCard?.groom?.name,
    extracted.groomName,
    "Nguyễn Đức Mạnh",
    "Đức Mạnh",
    "Minh Trí",
    "Hồng Phong",
    "Minh Quân",
    "Tiến Đạt",
  ]).filter(
    (c) =>
      c.toLowerCase() !== "chú rể" &&
      c.toLowerCase() !== groomName.toLowerCase()
  );

  const oldBrideCandidates = dedupeLongest([
    currentCard?.bride?.name,
    extracted.brideName,
    "Trần Thùy Dung",
    "Trần Lệ Quyên",
    "Thùy Dung",
    "Lệ Quyên",
    "Thu Hà",
    "Mai Linh",
    "Ngọc Nhi",
  ]).filter(
    (c) =>
      c.toLowerCase() !== "cô dâu" &&
      c.toLowerCase() !== brideName.toLowerCase()
  );

  // Tách ngày dương lịch cũ & mới
  const prevDateStr = (currentCard?.weddingDate || extracted.weddingDate || "2026-11-18").trim();
  let oldDay = "18";
  let oldMonth = "11";
  let oldYear = "2026";
  const prevParts = prevDateStr.split("-");
  if (prevParts.length === 3) {
    oldYear = prevParts[0];
    oldMonth = prevParts[1];
    oldDay = prevParts[2];
  }

  let day = oldDay;
  let month = oldMonth;
  let year = oldYear;
  if (formData.weddingDate) {
    const parts = formData.weddingDate.split("-");
    if (parts.length === 3) {
      year = parts[0];
      month = parts[1];
      day = parts[2];
    }
  }
  const formattedDateSlash = `${day}/${month}/${year}`;
  const formattedDateDot = `${day} . ${month} . ${year}`;
  const weddingTime = formData.weddingTime || currentCard?.weddingTime || extracted.weddingTime || "11:00";

  const oldLunarCandidates = dedupeLongest(
    [currentCard?.lunarDate, extracted.lunarDate],
    5
  ).filter((l) => l.toLowerCase() !== (formData.lunarDate || "").trim().toLowerCase());

  const newVenueName = (formData.venueName || "").trim();
  const oldVenueCandidates = dedupeLongest(
    [
      currentCard?.events?.[0]?.venue,
      extracted.venueName,
      "Trung tâm Hội nghị & Tiệc cưới Trống Đồng Palace",
      "Trung tâm Tiệc cưới Trống Đồng Palace",
      "Trung Tâm Tiệc Cưới Trống Đồng",
      "Trống Đồng Palace",
      "Trung tâm Tiệc cưới",
      "Nhà Hàng Tiệc Cưới",
      "Tư gia Nhà Trai",
      "Tư gia gia đình",
    ],
    4
  ).filter((v) => v.toLowerCase() !== newVenueName.toLowerCase());

  const newAddress = (formData.address || "").trim();
  const oldAddressCandidates = dedupeLongest(
    [
      currentCard?.events?.[0]?.address,
      extracted.venueAddress,
      "Số 72 Quán Sứ, Hoàn Kiếm, Hà Nội",
      "72 Quán Sứ, Hoàn Kiếm, Hà Nội",
      "125 Đường Nguyễn Thị Minh Khai, P. Bến Thành, TP Hồ Chí Minh",
      "72 Quán Sứ",
      "Hoàn Kiếm, Hà Nội",
    ],
    6
  ).filter(
    (a) =>
      a.toLowerCase() !== newAddress.toLowerCase() &&
      a.toLowerCase() !== "hà nội" &&
      a.toLowerCase() !== "tp. hồ chí minh"
  );

  // Thu thập tất cả ảnh tải lên để lưu vào thư viện
  const uploadedUrlsToSave: string[] = [];
  if (formData.coverPhoto) uploadedUrlsToSave.push(formData.coverPhoto);
  if (formData.groomPhoto) uploadedUrlsToSave.push(formData.groomPhoto);
  if (formData.bridePhoto) uploadedUrlsToSave.push(formData.bridePhoto);
  if (formData.additionalPhotos) uploadedUrlsToSave.push(...formData.additionalPhotos);
  if (formData.albumPhotos) uploadedUrlsToSave.push(...formData.albumPhotos);
  if (uploadedUrlsToSave.length > 0) {
    addUploadedImagesToLibrary(uploadedUrlsToSave);
  }

  // 1. QUÉT VÀ THAY THẾ TEXTBOX
  Object.entries(updatedNodes).forEach(([id, node]: [string, any]) => {
    if (node.type?.resolvedName === "TextBox" && node.props?.text) {
      let text = String(node.props.text);
      const plainText = stripHtmlText(text);
      let changed = false;

      // a. Thay thế cặp tên: A & B hoặc A và B hoặc A ♥ B
      let coupleMatched = false;
      if (groomName && brideName) {
        const matchedOldGroom = oldGroomCandidates.find((c) =>
          plainText.toLowerCase().includes(c.toLowerCase())
        );
        const matchedOldBride = oldBrideCandidates.find((c) =>
          plainText.toLowerCase().includes(c.toLowerCase())
        );

        if (matchedOldGroom && matchedOldBride) {
          const gRes = replaceWholePhrase(text, matchedOldGroom, groomName, true);
          const bRes = replaceWholePhrase(gRes.value, matchedOldBride, brideName, true);
          if (gRes.matched || bRes.matched) {
            text = bRes.value;
            changed = true;
            coupleMatched = true;
          }
        } else if (
          text.includes("ĐỨC MẠNH & THÙY DUNG") ||
          text.includes("ĐỨC MẠNH & LỆ QUYÊN") ||
          text.includes("MINH TRÍ & THU HÀ")
        ) {
          text = `${groomName.toUpperCase()} & ${brideName.toUpperCase()}`;
          changed = true;
          coupleMatched = true;
        } else if (
          text.includes("Đức Mạnh & Thùy Dung") ||
          text.includes("Đức Mạnh & Lệ Quyên") ||
          text.includes("Minh Trí & Thu Hà")
        ) {
          text = `${groomName} & ${brideName}`;
          changed = true;
          coupleMatched = true;
        }
      }

      // b. Thay thế tên Chú rể đứng riêng (khi chưa thay ở bước ghép cặp)
      if (groomName && !coupleMatched) {
        for (const cand of oldGroomCandidates) {
          const res = replaceWholePhrase(text, cand, groomName, true);
          if (res.matched) {
            text = res.value;
            changed = true;
            break;
          }
        }
      }

      // c. Thay thế tên Cô dâu đứng riêng (khi chưa thay ở bước ghép cặp)
      if (brideName && !coupleMatched) {
        for (const cand of oldBrideCandidates) {
          const res = replaceWholePhrase(text, cand, brideName, true);
          if (res.matched) {
            text = res.value;
            changed = true;
            break;
          }
        }
      }

      // d. Thay thế ngày giờ tổ chức
      if (formData.weddingDate) {
        // Thay format dd/mm/yyyy
        if (/\b\d{1,2}\/\d{1,2}\/\d{4}\b/.test(text)) {
          text = text.replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, formattedDateSlash);
          changed = true;
        }
        // Thay format dd . mm . yyyy
        if (/\b\d{1,2}\s*\.\s*\d{1,2}\s*\.\s*\d{4}\b/.test(text)) {
          text = text.replace(/\b\d{1,2}\s*\.\s*\d{1,2}\s*\.\s*\d{4}\b/g, formattedDateDot);
          changed = true;
        }
        // Thay format dd - mm - yyyy
        if (/\b\d{1,2}\s*-\s*\d{1,2}\s*-\s*20\d{2}\b/.test(text)) {
          text = text.replace(/\b\d{1,2}\s*-\s*\d{1,2}\s*-\s*20\d{2}\b/g, `${day} - ${month} - ${year}`);
          changed = true;
        }
        // Thay chữ năm 202x
        if (/năm\s*20\d{2}/i.test(text)) {
          text = text.replace(/(năm)(\s*)20\d{2}/gi, `$1$2${year}`);
          changed = true;
        }
        // Thay Tháng 1..12
        if (/tháng\s*\d{1,2}/i.test(text)) {
          text = text.replace(/(tháng)(\s*)\d{1,2}/gi, `$1$2${parseInt(month, 10)}`);
          changed = true;
        }
        // Thay số ngày riêng lẻ dạng chữ lớn (VD: "18", "29", "20" hoặc ngày cũ trước đó)
        const oldDayNumeric = String(parseInt(oldDay, 10));
        if (
          plainText === oldDay ||
          plainText === oldDayNumeric ||
          plainText === "18" ||
          plainText === "29" ||
          plainText === "20"
        ) {
          const nextDayStr = String(parseInt(day, 10));
          if (plainText !== nextDayStr) {
            text = text.includes("<")
              ? text.replace(new RegExp(escapeRegExp(plainText)), nextDayStr)
              : nextDayStr;
            changed = true;
          }
        }
        // Thay số năm riêng lẻ (VD: TextBox chỉ chứa "2026")
        if (plainText === oldYear && plainText !== year && /^20\d{2}$/.test(plainText)) {
          text = text.includes("<") ? text.replace(plainText, year) : year;
          changed = true;
        }
      }

      // Giờ cưới (chỉ cập nhật khối hiển thị 1 giờ chính, không phá vỡ timeline nhiều mốc thời gian)
      if (weddingTime) {
        const timeMatches = plainText.match(/\b\d{1,2}:\d{2}\b/g) || [];
        if (timeMatches.length === 1 && plainText.length <= 60) {
          const nextText = text.replace(/\b\d{1,2}:\d{2}\b/, weddingTime);
          if (nextText !== text) {
            text = nextText;
            changed = true;
          }
        }
      }

      // Ngày âm lịch
      if (formData.lunarDate) {
        const trimmedLunar = formData.lunarDate.trim();
        let lunarReplaced = false;
        for (const cand of oldLunarCandidates) {
          if (text.includes(cand)) {
            text = text.replace(cand, trimmedLunar);
            changed = true;
            lunarReplaced = true;
            break;
          }
        }
        if (
          !lunarReplaced &&
          plainText.length <= 120 &&
          (/âm\s*lịch|tức\s*ngày/i.test(plainText) ||
            (/ngày/i.test(plainText) &&
              /năm\s*(bính ngọ|giáp thìn|ất tỵ|đinh mùi|mậu thân)/i.test(plainText)))
        ) {
          const hasParens = plainText.startsWith("(") && plainText.endsWith(")");
          const innerReplacement =
            hasParens && !trimmedLunar.startsWith("(") ? `(${trimmedLunar})` : trimmedLunar;
          if (text !== innerReplacement) {
            text = text.includes("<")
              ? text.replace(plainText, innerReplacement)
              : innerReplacement;
            changed = true;
          }
        }
      }

      // e. Thay thế địa điểm tiệc cưới
      let venueMatched = false;
      if (newVenueName) {
        for (const cand of oldVenueCandidates) {
          if (plainText.toLowerCase() === cand.toLowerCase()) {
            text = text.includes("<")
              ? text.replace(plainText, newVenueName)
              : newVenueName;
            changed = true;
            venueMatched = true;
            break;
          }
          if (text.toLowerCase().includes(cand.toLowerCase())) {
            text = text.replace(new RegExp(escapeRegExp(cand), "gi"), newVenueName);
            changed = true;
            venueMatched = true;
            break;
          }
        }
      }
      if (newAddress && !venueMatched) {
        let addrReplaced = false;
        const currentPlain = stripHtmlText(text);
        for (const cand of oldAddressCandidates) {
          if (currentPlain.toLowerCase() === cand.toLowerCase()) {
            text = text.includes("<")
              ? text.replace(currentPlain, newAddress)
              : newAddress;
            changed = true;
            addrReplaced = true;
            break;
          }
          if (text.toLowerCase().includes(cand.toLowerCase())) {
            text = text.replace(new RegExp(escapeRegExp(cand), "gi"), newAddress);
            changed = true;
            addrReplaced = true;
            break;
          }
        }
        if (!addrReplaced && currentPlain.toLowerCase() === "hà nội" && newAddress.toLowerCase() !== "hà nội") {
          text = text.includes("<") ? text.replace(currentPlain, newAddress) : newAddress;
          changed = true;
        }
      }

      // f. Thay thế bố mẹ nếu có
      const oldGroomParents = (currentCard?.groom?.parents || extracted.parentsGroom || "").trim();
      const oldBrideParents = (currentCard?.bride?.parents || extracted.parentsBride || "").trim();
      if (formData.groomFather && formData.groomMother && oldGroomParents && text.includes(oldGroomParents)) {
        text = text.replace(oldGroomParents, `Ông ${formData.groomFather} & Bà ${formData.groomMother}`);
        changed = true;
      }
      if (formData.brideFather && formData.brideMother && oldBrideParents && text.includes(oldBrideParents)) {
        text = text.replace(oldBrideParents, `Ông ${formData.brideFather} & Bà ${formData.brideMother}`);
        changed = true;
      }
      if (formData.groomFather && text.includes("Nguyễn Văn Hùng")) {
        text = text.replace(/Nguyễn Văn Hùng/g, formData.groomFather);
        changed = true;
      }
      if (formData.groomMother && text.includes("Trần Thị Lan")) {
        text = text.replace(/Trần Thị Lan/g, formData.groomMother);
        changed = true;
      }
      if (formData.brideFather && text.includes("Lê Văn Thành")) {
        text = text.replace(/Lê Văn Thành/g, formData.brideFather);
        changed = true;
      }
      if (formData.brideMother && text.includes("Vũ Thị Mai")) {
        text = text.replace(/Vũ Thị Mai/g, formData.brideMother);
        changed = true;
      }

      if (changed) {
        updatedNodes[id] = {
          ...node,
          props: { ...node.props, text },
        };
        textCount++;
      }
    }
  });

  // 2. CẬP NHẬT CÁC WIDGET THÔNG MINH
  // a. VietQR Mừng cưới
  const groomBank = formData.groomBank || currentCard?.groom?.bankName || "MB BANK";
  const groomAcc = (formData.groomAccount || currentCard?.groom?.accountNumber || "").replace(/[^0-9]/g, "");
  const groomAccName = formData.groomAccountName || formData.groomName || currentCard?.groom?.accountName || "CHU RE";

  const brideBank = formData.brideBank || currentCard?.bride?.bankName || "TECHCOMBANK";
  const brideAcc = (formData.brideAccount || currentCard?.bride?.accountNumber || "").replace(/[^0-9]/g, "");
  const brideAccName = formData.brideAccountName || formData.brideName || currentCard?.bride?.accountName || "CO DAU";

  let realQrUrl = "";
  if (groomAcc) {
    realQrUrl = generateVietQrUrl(
      groomBank,
      groomAcc,
      groomAccName,
      undefined,
      `Mung cuoi ${groomName || "hai ban"}`
    );
  }
  let brideQrUrl = "";
  if (brideAcc) {
    brideQrUrl = generateVietQrUrl(
      brideBank,
      brideAcc,
      brideAccName,
      undefined,
      `Mung cuoi ${brideName || "co dau"}`
    );
  }

  let giftQrIndex = 0;
  Object.entries(updatedNodes).forEach(([id, node]: [string, any]) => {
    const type = node.type?.resolvedName;

    // CalendarBoxV2
    if (type === "CalendarBoxV2") {
      updatedNodes[id] = {
        ...node,
        props: {
          ...node.props,
          day: parseInt(day),
          month: parseInt(month),
          year: parseInt(year),
        },
      };
      widgetCount++;
    }

    // CountdownBoxV2
    if (type === "CountdownBoxV2") {
      updatedNodes[id] = {
        ...node,
        props: {
          ...node.props,
          targetDate: `${formData.weddingDate || "2026-11-18"}T${weddingTime}:00`,
        },
      };
      widgetCount++;
    }

    // MapBox
    if (type === "MapBox") {
      updatedNodes[id] = {
        ...node,
        props: {
          ...node.props,
          venueName: formData.venueName || node.props?.venueName || "Trung tâm Tiệc cưới",
          address: formData.address || node.props?.address || "Hà Nội",
          mapUrl: formData.mapUrl || node.props?.mapUrl || `https://maps.google.com/?q=${encodeURIComponent(formData.address || formData.venueName || "")}`,
        },
      };
      widgetCount++;
    }

    // GiftQrBox
    if (type === "GiftQrBox") {
      const isBrideQr = node.props?.role === "bride" || (giftQrIndex > 0 && Boolean(brideQrUrl));
      const targetUrl = isBrideQr ? brideQrUrl : realQrUrl;
      if (targetUrl) {
        updatedNodes[id] = {
          ...node,
          props: {
            ...node.props,
            imgKey: targetUrl,
            bankName: isBrideQr ? brideBank : groomBank,
            accountNumber: isBrideQr ? brideAcc : groomAcc,
            accountName: isBrideQr ? brideAccName : groomAccName,
          },
        };
        widgetCount++;
      }
      giftQrIndex++;
    }

    // CarouselBox
    if (type === "CarouselBox" && formData.albumPhotos && formData.albumPhotos.length > 0) {
      const newList = formData.albumPhotos.map((url, idx) => ({
        imageKey: url,
        src: url,
        caption: `Khoảnh khắc cưới ${idx + 1}`,
      }));
      updatedNodes[id] = {
        ...node,
        props: {
          ...node.props,
          imgList: newList,
        },
      };
      widgetCount++;
    }
  });

  // 3. TỰ ĐỘNG GÁN ẢNH CƯỚI VÀO CÁC PHOTOBOX TRÊN THIỆP
  // Thu thập danh sách ảnh người dùng đã cung cấp theo thứ tự ưu tiên
  const userPhotoPool: string[] = [];
  if (formData.coverPhoto) userPhotoPool.push(formData.coverPhoto);
  if (formData.groomPhoto) userPhotoPool.push(formData.groomPhoto);
  if (formData.bridePhoto) userPhotoPool.push(formData.bridePhoto);
  if (formData.additionalPhotos && formData.additionalPhotos.length > 0) {
    userPhotoPool.push(...formData.additionalPhotos);
  }

  if (userPhotoPool.length > 0) {
    // Chỉ lấy các khung ảnh cưới thực sự (loại trừ 100% phong bì, nắp phong bì, hoa và họa tiết trang trí)
    const realPhotoSlots = getRealWeddingPhotoSlots(updatedNodes);

    let poolIdx = 0;
    realPhotoSlots.forEach((slot) => {
      if (poolIdx < userPhotoPool.length) {
        const newImgUrl = userPhotoPool[poolIdx];
        const id = slot.id;
        const node = updatedNodes[id];
        if (node) {
          updatedNodes[id] = {
            ...node,
            props: {
              ...node.props,
              imgKey: newImgUrl,
              src: newImgUrl,
            },
          };
          photoCount++;
          poolIdx++;
        }
      }
    });
  }

  // 4. CHUẨN BỊ THÔNG TIN CARD CẬP NHẬT
  const updatedCard: Partial<WeddingCard> = {
    ...(groomName && brideName
      ? {
          name: `Thiệp Cưới ${currentCard?.templateName ? currentCard.templateName + " " : ""}- ${groomName} & ${brideName}`
            .replace(/\s+/g, " ")
            .trim(),
        }
      : {}),
    weddingDate: formData.weddingDate || currentCard?.weddingDate || "2026-11-18",
    weddingTime: formData.weddingTime || currentCard?.weddingTime || "11:00",
    lunarDate: formData.lunarDate || currentCard?.lunarDate || "",
    groom: {
      ...(currentCard?.groom || { title: "Chú Rể", phone: "" }),
      name: groomName || currentCard?.groom?.name || oldGroomName,
      phone: formData.groomPhone ?? currentCard?.groom?.phone ?? "",
      parents:
        formData.groomFather && formData.groomMother
          ? `Ông ${formData.groomFather} & Bà ${formData.groomMother}`
          : currentCard?.groom?.parents || "",
      bankName: groomBank,
      accountNumber: groomAcc,
      accountName: groomAccName,
      qrCode: realQrUrl || currentCard?.groom?.qrCode || "",
    },
    bride: {
      ...(currentCard?.bride || { title: "Cô Dâu", phone: "" }),
      name: brideName || currentCard?.bride?.name || oldBrideName,
      phone: formData.bridePhone ?? currentCard?.bride?.phone ?? "",
      parents:
        formData.brideFather && formData.brideMother
          ? `Ông ${formData.brideFather} & Bà ${formData.brideMother}`
          : currentCard?.bride?.parents || "",
      bankName: brideBank,
      accountNumber: brideAcc,
      accountName: brideAccName,
    },
    events: [
      {
        id: currentCard?.events?.[0]?.id || "evt-main",
        title: currentCard?.events?.[0]?.title || "Lễ Thành Hôn",
        time: `${weddingTime} • ${formattedDateSlash}`,
        venue: formData.venueName || currentCard?.events?.[0]?.venue || "Trung tâm Tiệc cưới",
        address: formData.address || currentCard?.events?.[0]?.address || "Hà Nội",
        mapUrl: formData.mapUrl || currentCard?.events?.[0]?.mapUrl || "",
      },
    ],
  };

  if (formData.coverPhoto) {
    updatedCard.coverImage = formData.coverPhoto;
  }
  if (formData.albumPhotos && formData.albumPhotos.length > 0) {
    updatedCard.album = formData.albumPhotos;
  }

  // 5. ĐỒNG BỘ THÊM CÁC WIDGET CẤU TRÚC (BankCardBox, FamilyInfoBox, CeremonyBox, CalendarBoxV2, CountdownBoxV2, MapBox)
  const { syncedNodes, hasChanges } = syncCardDataToCanvasNodes(updatedCard, updatedNodes);
  if (hasChanges) {
    updatedNodes = syncedNodes;
  }

  return {
    updatedNodes,
    updatedCard,
    stats: {
      textCount,
      photoCount,
      widgetCount,
    },
  };
}
