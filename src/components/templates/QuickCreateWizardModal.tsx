"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Zap,
  ChevronRight,
  ChevronLeft,
  Calendar,
  Clock,
  Heart,
  CreditCard,
  Check,
  X,
  Upload,
  Loader2,
  AlertCircle,
  Palette,
} from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { ZENLOVE_TEMPLATES } from "@/data/zenloveTemplates";
import { cloneTemplateToNewCard, saveCard, saveCardAsync, WeddingCard } from "@/lib/weddingCardService";
import { apiFetch } from "@/lib/apiClient";
import { POPULAR_VIETNAMESE_BANKS } from "@/lib/vietQrBankCodes";
import { weddingSounds } from "@/lib/soundEffects";
import { applyAutoFillToNodes, AutoFillFormData } from "@/lib/templateValidation";
import { compressImageToWebP } from "@/lib/imageCompression";
import { addUploadedImageToLibrary, uploadFileToServer } from "@/lib/mediaLibraryService";

export interface QuickCreateWizardInputs {
  groomName: string;
  brideName: string;
  groomPhone: string;
  bridePhone: string;
  weddingDate: string;
  weddingTime: string;
  venueName: string;
  venueAddress: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  coverImageUrl: string;
}

/** Applies Quick Create wizard fields to both card metadata and canvas nodes so templates render updated couple info immediately. */
export function applyWizardInputsToClonedCard(
  newCard: WeddingCard,
  inputs: QuickCreateWizardInputs
): WeddingCard {
  const cleanGroom = inputs.groomName.trim();
  const cleanBride = inputs.brideName.trim();
  const cleanAccount = inputs.accountNumber.replace(/[^0-9]/g, "");
  const cleanAccountName = inputs.accountName.trim().toUpperCase() || cleanGroom.toUpperCase();
  const cleanVenue = inputs.venueName.trim() || newCard.events?.[0]?.venue || "Trung tâm tiệc cưới";
  const cleanAddress = inputs.venueAddress.trim() || newCard.events?.[0]?.address || "Hà Nội";
  const mapUrl = `https://maps.google.com/?q=${encodeURIComponent(`${cleanVenue} ${cleanAddress}`)}`;

  const formData: AutoFillFormData = {
    groomName: cleanGroom,
    brideName: cleanBride,
    groomPhone: inputs.groomPhone.trim(),
    bridePhone: inputs.bridePhone.trim(),
    groomBank: inputs.bankCode,
    groomAccount: cleanAccount,
    groomAccountName: cleanAccountName,
    weddingDate: inputs.weddingDate,
    weddingTime: inputs.weddingTime,
    lunarDate: newCard.lunarDate || "",
    venueName: cleanVenue,
    address: cleanAddress,
    mapUrl,
    coverPhoto: inputs.coverImageUrl.trim() || undefined,
  };

  const { updatedNodes, updatedCard } = applyAutoFillToNodes(
    newCard.nodes || {},
    newCard,
    formData
  );

  const nextAlbum =
    inputs.coverImageUrl.trim() && !(newCard.album || []).includes(inputs.coverImageUrl.trim())
      ? [inputs.coverImageUrl.trim(), ...(newCard.album || [])]
      : newCard.album;

  return {
    ...newCard,
    ...updatedCard,
    name: updatedCard.name || `Thiệp Cưới - ${cleanGroom} & ${cleanBride}`,
    nodes: updatedNodes,
    weddingDate: inputs.weddingDate,
    weddingTime: inputs.weddingTime,
    coverImage: inputs.coverImageUrl.trim() || newCard.coverImage,
    album: nextAlbum,
    groom: {
      ...newCard.groom,
      ...(updatedCard.groom || {}),
      name: cleanGroom,
      phone: inputs.groomPhone.trim() || newCard.groom.phone,
      bankName: inputs.bankCode,
      accountNumber: cleanAccount || newCard.groom.accountNumber,
      accountName: cleanAccountName || newCard.groom.accountName,
    },
    bride: {
      ...newCard.bride,
      ...(updatedCard.bride || {}),
      name: cleanBride,
      phone: inputs.bridePhone.trim() || newCard.bride.phone,
    },
    events: [
      {
        id: newCard.events?.[0]?.id || "event_main_reception",
        title: newCard.events?.[0]?.title || "Tiệc Cưới Thân Mật",
        time: `${inputs.weddingTime} • ${inputs.weddingDate}`,
        venue: cleanVenue,
        address: cleanAddress,
        mapUrl,
      },
    ],
    status: "draft",
  };
}

interface QuickCreateWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  onRequireLogin?: () => void;
}

export default function QuickCreateWizardModal({
  isOpen,
  onClose,
  userId,
  onRequireLogin,
}: QuickCreateWizardModalProps) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submittingMode, setSubmittingMode] = useState<"publish" | "studio" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const isSubmitting = submittingMode !== null;

  // Step 1: Template selection
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    ZENLOVE_TEMPLATES[0]?.slug || "hong-phong"
  );

  // Step 2: Couple info
  const [groomName, setGroomName] = useState("");
  const [brideName, setBrideName] = useState("");
  const [groomPhone, setGroomPhone] = useState("");
  const [bridePhone, setBridePhone] = useState("");

  // Step 3: Event info
  const [weddingDate, setWeddingDate] = useState("2026-11-20");
  const [weddingTime, setWeddingTime] = useState("18:00");
  const [venueName, setVenueName] = useState("Trung Tâm Tiệc Cưới Trống Đồng");
  const [venueAddress, setVenueAddress] = useState("Hà Nội");

  // Step 4: Bank QR info
  const [bankCode, setBankCode] = useState("MB");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");

  // Khôi phục dữ liệu nháp nếu người dùng vừa đăng nhập thành công
  React.useEffect(() => {
    try {
      const saved = sessionStorage.getItem("zenlove_wizard_draft");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.selectedTemplateId) setSelectedTemplateId(parsed.selectedTemplateId);
        if (parsed.groomName) setGroomName(parsed.groomName);
        if (parsed.brideName) setBrideName(parsed.brideName);
        if (parsed.groomPhone) setGroomPhone(parsed.groomPhone);
        if (parsed.bridePhone) setBridePhone(parsed.bridePhone);
        if (parsed.weddingDate) setWeddingDate(parsed.weddingDate);
        if (parsed.weddingTime) setWeddingTime(parsed.weddingTime);
        if (parsed.venueName) setVenueName(parsed.venueName);
        if (parsed.venueAddress) setVenueAddress(parsed.venueAddress);
        if (parsed.bankCode) setBankCode(parsed.bankCode);
        if (parsed.accountNumber) setAccountNumber(parsed.accountNumber);
        if (parsed.accountName) setAccountName(parsed.accountName);
        if (parsed.coverImageUrl) setCoverImageUrl(parsed.coverImageUrl);
        setStep(4);
        sessionStorage.removeItem("zenlove_wizard_draft");
      }
    } catch {}
  }, []);

  if (!isOpen) return null;

  const popularTemplates = ZENLOVE_TEMPLATES.slice(0, 6);

  const handleGoToStep = (targetStep: 1 | 2 | 3 | 4) => {
    setErrorMessage(null);
    if (targetStep > 2 && (!groomName.trim() || !brideName.trim())) {
      setStep(2);
      setErrorMessage("Vui lòng điền tên Chú Rể và Cô Dâu để tiếp tục.");
      return;
    }
    try {
      weddingSounds.playSoftClick();
    } catch {}
    setStep(targetStep);
  };

  const handleNextStep = () => {
    setErrorMessage(null);
    if (step === 2 && (!groomName.trim() || !brideName.trim())) {
      setErrorMessage("Vui lòng điền tên Chú Rể và Cô Dâu để tiếp tục.");
      return;
    }
    try {
      weddingSounds.playSoftClick();
    } catch {}
    if (step < 4) setStep((step + 1) as 1 | 2 | 3 | 4);
  };

  const handlePrevStep = () => {
    setErrorMessage(null);
    try {
      weddingSounds.playSoftClick();
    } catch {}
    if (step > 1) setStep((step - 1) as 1 | 2 | 3 | 4);
  };

  const handleCoverFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      setIsUploadingCover(true);
      const result = await compressImageToWebP(file, { maxDimension: 1400, quality: 0.84 });
      const fd = new FormData();
      fd.append("file", result.file);
      const res = await uploadFileToServer(fd);
      let finalUrl = result.dataUrl;
      if (res.ok) {
        const json = await res.json();
        if (json.url) finalUrl = json.url;
      }
      addUploadedImageToLibrary(finalUrl);
      setCoverImageUrl(finalUrl);
    } catch {
      setErrorMessage("Không thể tải ảnh lên. Bạn vẫn có thể dán link ảnh hoặc để trống dùng ảnh mẫu.");
    } finally {
      setIsUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = "";
    }
  };

  const handleFinishAndCreate = async (mode: "publish" | "studio" = "publish") => {
    setErrorMessage(null);
    if (!groomName.trim() || !brideName.trim()) {
      setStep(2);
      setErrorMessage("Vui lòng điền tên Chú Rể và Cô Dâu để tạo thiệp.");
      return;
    }
    if (!userId) {
      try {
        sessionStorage.setItem(
          "zenlove_wizard_draft",
          JSON.stringify({
            selectedTemplateId,
            groomName,
            brideName,
            groomPhone,
            bridePhone,
            weddingDate,
            weddingTime,
            venueName,
            venueAddress,
            bankCode,
            accountNumber,
            accountName,
            coverImageUrl,
          })
        );
      } catch {}
      onRequireLogin?.();
      return;
    }

    try {
      setSubmittingMode(mode);
      try {
        weddingSounds.playCelebration();
      } catch {}

      // 1. Clone template
      const newCard = await cloneTemplateToNewCard(
        selectedTemplateId,
        groomName.trim(),
        brideName.trim(),
        userId
      );

      // 2. Áp dụng toàn bộ thông tin & đồng bộ trực tiếp vào cây Canvas nodes + metadata
      const updatedCard = applyWizardInputsToClonedCard(newCard, {
        groomName,
        brideName,
        groomPhone,
        bridePhone,
        weddingDate,
        weddingTime,
        venueName,
        venueAddress,
        bankCode,
        accountNumber,
        accountName,
        coverImageUrl,
      });

      // 3. Lưu thông tin cập nhật lên máy chủ
      const saveRes = await saveCardAsync(updatedCard);
      if (!saveRes.success) {
        throw new Error(saveRes.message || "Không thể lưu thiệp cưới lên máy chủ.");
      }

      if (mode === "studio") {
        saveCard(updatedCard);
        onClose();
        router.push(`/design-template/${updatedCard.id}`);
        return;
      }

      // 4. Xuất bản thiệp có xác nhận từ máy chủ
      const pubRes = await apiFetch(`/api/cards/${updatedCard.id}/publish`, {
        method: "POST",
      });
      if (!pubRes.ok) {
        const errData = await pubRes.json().catch(() => ({}));
        throw new Error(errData.message || "Không thể xuất bản thiệp cưới lên máy chủ.");
      }
      const pubData = await pubRes.json();
      const finalCard: WeddingCard = {
        ...updatedCard,
        status: "published",
        slug: pubData.card?.slug || updatedCard.slug,
      };
      saveCard(finalCard);
      onClose();

      // Chuyển hướng tới trang thiệp đã xuất bản thành công
      router.push(`/show/${finalCard.slug}`);
    } catch (err: unknown) {
      console.error("Lỗi khi tạo thiệp nhanh:", err);
      const message = err instanceof Error ? err.message : "Không thể tạo thiệp, vui lòng thử lại.";
      setErrorMessage(message);
    } finally {
      setSubmittingMode(null);
    }
  };

  const stepLabels = ["Chọn Mẫu", "Dâu & Rể", "Ngày & Nơi", "QR & Ảnh"] as const;

  return (
    <Dialog isOpen={isOpen} onClose={onClose} labelledBy="quick-create-wizard-title">
      <div className="bg-white w-full max-w-lg rounded-3xl p-5 sm:p-7 shadow-2xl border border-gray-100 flex flex-col gap-4 animate-scale-up max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b pb-3 border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-700 flex items-center justify-center font-bold">
              <Zap className="w-4 h-4 text-amber-600 fill-amber-600" />
            </div>
            <div>
              <h3 id="quick-create-wizard-title" className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-1.5">
                <span>Tạo Thiệp Nhanh 4 Bước</span>
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-zen-primary text-[10px] font-bold">
                  Đồng bộ 100%
                </span>
              </h3>
              <p className="text-[11px] text-gray-500">
                Bước {step}/4: {stepLabels[step - 1]}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại tạo thiệp nhanh"
            className="w-9 h-9 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Pills (clickable for fast jump) */}
        <div className="grid grid-cols-4 gap-1.5" role="tablist" aria-label="Các bước tạo thiệp">
          {([1, 2, 3, 4] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={step === s}
              onClick={() => handleGoToStep(s)}
              className="flex flex-col items-start gap-1 text-left cursor-pointer group"
            >
              <div
                className={`w-full h-1.5 rounded-full transition-all duration-300 ${
                  s <= step ? "bg-zen-primary" : "bg-gray-200 group-hover:bg-gray-300"
                }`}
              />
              <span className={`text-[10px] font-semibold truncate w-full ${step === s ? "text-zen-primary" : "text-gray-400"}`}>
                {s}. {stepLabels[s - 1]}
              </span>
            </button>
          ))}
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* ================= STEP 1: CHỌN MẪU THIỆP ================= */}
        {step === 1 && (
          <div className="space-y-3">
            <p className="text-xs text-gray-600">
              Chọn mẫu thiệp bạn ưng ý nhất để bắt đầu điền nhanh:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {popularTemplates.map((tpl) => {
                const isSelected = selectedTemplateId === tpl.slug;
                return (
                  <div
                    key={tpl.slug}
                    onClick={() => setSelectedTemplateId(tpl.slug)}
                    className={`p-2 rounded-2xl border transition-all cursor-pointer select-none group relative flex flex-col justify-between ${
                      isSelected
                        ? "border-zen-primary ring-2 ring-rose-200 bg-rose-50/20 shadow-xs"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    }`}
                  >
                    <div className="aspect-[3/4] w-full rounded-xl overflow-hidden bg-gray-100 mb-2 relative">
                      <img
                        src={tpl.imageUrl}
                        alt={tpl.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {isSelected && (
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-zen-primary text-white flex items-center justify-center shadow-md">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] font-bold text-gray-800 truncate block text-center">
                      {tpl.name}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= STEP 2: THÔNG TIN CÔ DÂU & CHÚ RỂ ================= */}
        {step === 2 && (
          <div className="space-y-4">
            <p className="text-xs text-gray-600">
              Điền họ tên cô dâu chú rể để in lên thiệp cưới và phong bì hoàng gia:
            </p>

            <div className="p-3.5 bg-rose-50/50 rounded-2xl border border-rose-100 space-y-3">
              <h4 className="text-xs font-bold text-zen-primary flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 fill-zen-primary" />
                <span>Thông tin Chú Rể</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Họ và tên Chú Rể: <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Vd: Nguyễn Quốc Tuấn"
                    value={groomName}
                    onChange={(e) => setGroomName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Số điện thoại Chú Rể:
                  </label>
                  <input
                    type="tel"
                    placeholder="0912345678"
                    value={groomPhone}
                    onChange={(e) => setGroomPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
                  />
                </div>
              </div>
            </div>

            <div className="p-3.5 bg-pink-50/50 rounded-2xl border border-pink-100 space-y-3">
              <h4 className="text-xs font-bold text-pink-700 flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 fill-pink-600" />
                <span>Thông tin Cô Dâu</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Họ và tên Cô Dâu: <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Vd: Lê Thùy Linh"
                    value={brideName}
                    onChange={(e) => setBrideName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Số điện thoại Cô Dâu:
                  </label>
                  <input
                    type="tel"
                    placeholder="0987654321"
                    value={bridePhone}
                    onChange={(e) => setBridePhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 3: THỜI GIAN & ĐỊA ĐIỂM ================= */}
        {step === 3 && (
          <div className="space-y-4">
            <p className="text-xs text-gray-600">
              Nhập thời gian và địa điểm nhà hàng tổ chức tiệc cưới:
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Ngày tổ chức:
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="date"
                    value={weddingDate}
                    onChange={(e) => setWeddingDate(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Giờ đón khách:
                </label>
                <div className="relative">
                  <Clock className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="time"
                    value={weddingTime}
                    onChange={(e) => setWeddingTime(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">
                Tên Trung tâm / Nhà hàng tiệc cưới:
              </label>
              <input
                type="text"
                placeholder="Vd: Trung tâm Hội nghị Tiệc cưới Trống Đồng"
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">
                Địa chỉ chi tiết (để chỉ đường Google Maps):
              </label>
              <input
                type="text"
                placeholder="Vd: 65 Quán Sứ, Hoàn Kiếm, Hà Nội"
                value={venueAddress}
                onChange={(e) => setVenueAddress(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
              />
            </div>
          </div>
        )}

        {/* ================= STEP 4: QUÉT MÃ MỪNG CƯỚI VIETQR & ẢNH ================= */}
        {step === 4 && (
          <div className="space-y-4">
            <p className="text-xs text-gray-600">
              Nhập tài khoản ngân hàng để hệ thống tự động sinh mã VietQR mừng cưới thông minh:
            </p>

            <div className="p-3.5 bg-amber-50/50 rounded-2xl border border-amber-200/60 space-y-3">
              <h4 className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-amber-600" />
                <span>Tài khoản nhận mừng cưới (VietQR)</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Ngân hàng:
                  </label>
                  <select
                    value={bankCode}
                    onChange={(e) => setBankCode(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary font-bold"
                  >
                    {POPULAR_VIETNAMESE_BANKS.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Số tài khoản:
                  </label>
                  <input
                    type="text"
                    placeholder="Vd: 0912345678"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Tên chủ tài khoản:
                </label>
                <input
                  type="text"
                  placeholder="Vd: NGUYEN QUOC TUAN"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary font-mono"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-bold text-gray-700 block">
                Ảnh cưới đại diện (tùy chọn):
              </label>
              <div className="flex items-center gap-2">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  disabled={isUploadingCover}
                  className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-zen-primary text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isUploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{isUploadingCover ? "Đang tải..." : "Tải ảnh từ máy"}</span>
                </button>
                <input
                  type="url"
                  placeholder="Hoặc dán URL ảnh (tùy chọn)"
                  value={coverImageUrl}
                  onChange={(e) => setCoverImageUrl(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary"
                />
              </div>
              {coverImageUrl && (
                <div className="flex items-center gap-2.5 p-2 rounded-xl bg-gray-50 border border-gray-200">
                  <img
                    src={coverImageUrl}
                    alt="Xem trước ảnh bìa"
                    className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0"
                  />
                  <span className="text-[11px] text-gray-600 truncate flex-1">
                    Ảnh bìa sẽ tự động thay vào khung ảnh đầu tiên của thiệp
                  </span>
                  <button
                    type="button"
                    onClick={() => setCoverImageUrl("")}
                    className="text-[11px] font-semibold text-gray-500 hover:text-rose-600 px-2 py-1 cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer Navigation Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100">
          {step > 1 ? (
            <button
              type="button"
              onClick={handlePrevStep}
              disabled={isSubmitting}
              className="px-4 min-h-[40px] rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Quay lại</span>
            </button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNextStep}
              className="px-5 min-h-[40px] rounded-xl bg-zen-primary hover:bg-[#d93849] text-white text-xs font-bold shadow-md shadow-zen-primary/20 flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <span>Tiếp theo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <button
                type="button"
                onClick={() => handleFinishAndCreate("studio")}
                disabled={isSubmitting}
                className="px-3.5 min-h-[40px] rounded-xl border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Palette className="w-3.5 h-3.5 text-zen-primary" />
                <span>{submittingMode === "studio" ? "Đang mở..." : "Mở Studio sửa tiếp"}</span>
              </button>
              <button
                type="button"
                onClick={() => handleFinishAndCreate("publish")}
                disabled={isSubmitting}
                className="px-5 min-h-[40px] rounded-xl bg-gradient-to-r from-zen-primary to-amber-600 hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-zen-primary/30 flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {submittingMode === "publish" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-amber-200" />
                )}
                <span>{submittingMode === "publish" ? "Đang xuất bản..." : "Xuất bản thiệp ngay"}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
