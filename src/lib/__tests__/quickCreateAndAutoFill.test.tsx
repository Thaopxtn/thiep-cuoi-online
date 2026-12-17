import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { applyAutoFillToNodes } from "@/lib/templateValidation";
import { applyWizardInputsToClonedCard } from "@/components/templates/QuickCreateWizardModal";
import { resolveModalAlbumPhotos } from "@/components/editor/EditorWeddingSettingsModal";
import EditorLeftDrawer from "@/components/editor/EditorLeftDrawer";
import type { WeddingCard } from "@/data/initialCards";

function makeBaseCard(overrides: Partial<WeddingCard> = {}): WeddingCard {
  return {
    id: "card-test-1",
    slug: "tien-dat-ngoc-nhi",
    templateId: "custom-modern-tpl",
    templateName: "Modern Luxury",
    name: "Thiệp Cưới Modern Luxury - Tiến Đạt & Ngọc Nhi",
    coverImage: "https://example.com/default-cover.jpg",
    album: [],
    weddingDate: "2026-12-25",
    weddingTime: "18:30",
    lunarDate: "Ngày 16 tháng 11 năm Bính Ngọ",
    musicTitle: "Beautiful In White",
    musicUrl: "https://example.com/music.mp3",
    showGiftBox: true,
    showWishes: true,
    showRsvp: true,
    showEvents: true,
    status: "draft",
    views: 0,
    wishesCount: 0,
    rsvpCount: 0,
    groom: {
      title: "Chú Rể",
      name: "Tiến Đạt",
      phone: "0901111111",
      parents: "Ông Nguyễn Văn A & Bà Trần Thị B",
      bankName: "MB BANK",
      accountNumber: "111222333",
      accountName: "TIEN DAT",
      qrCode: "",
    },
    bride: {
      title: "Cô Dâu",
      name: "Ngọc Nhi",
      phone: "0902222222",
      parents: "Ông Lê Văn C & Bà Phạm Thị D",
      bankName: "TECHCOMBANK",
      accountNumber: "444555666",
      accountName: "NGOC NHI",
      qrCode: "",
    },
    events: [
      {
        id: "evt-1",
        title: "Lễ Thành Hôn",
        time: "18:30 • 25/12/2026",
        venue: "White Palace (Sảnh A+B)",
        address: "194 Hoàng Văn Thụ, Phú Nhuận",
        mapUrl: "https://maps.google.com/?q=White+Palace",
      },
    ],
    ...overrides,
  };
}

function makeTemplateNodes(): Record<string, any> {
  return {
    ROOT: { type: { resolvedName: "CanvasRoot" }, props: { width: 420, height: 1800 } },
    t_couple: {
      type: { resolvedName: "TextBox" },
      props: { text: "Tiến Đạt & Ngọc Nhi", top: 120 },
    },
    t_couple_upper: {
      type: { resolvedName: "TextBox" },
      props: { text: "<p>TIẾN ĐẠT & NGỌC NHI</p>", top: 180 },
    },
    t_date_slash: {
      type: { resolvedName: "TextBox" },
      props: { text: "25/12/2026", top: 240 },
    },
    t_day_big: {
      type: { resolvedName: "TextBox" },
      props: { text: "25", top: 280 },
    },
    t_month: {
      type: { resolvedName: "TextBox" },
      props: { text: "Tháng 12", top: 310 },
    },
    t_year: {
      type: { resolvedName: "TextBox" },
      props: { text: "năm 2026", top: 340 },
    },
    t_time_single: {
      type: { resolvedName: "TextBox" },
      props: { text: "Vào lúc 18:30", top: 370 },
    },
    t_timeline_multi: {
      type: { resolvedName: "TextBox" },
      props: { text: "09:00 Đón khách\n11:00 Khai tiệc\n12:30 Tung hoa", top: 420 },
    },
    t_lunar: {
      type: { resolvedName: "TextBox" },
      props: { text: "(Ngày 16 tháng 11 năm Bính Ngọ)", top: 470 },
    },
    t_venue: {
      type: { resolvedName: "TextBox" },
      props: { text: "White Palace (Sảnh A+B)", top: 520 },
    },
    t_address: {
      type: { resolvedName: "TextBox" },
      props: { text: "194 Hoàng Văn Thụ, Phú Nhuận", top: 560 },
    },
    w_cal: {
      type: { resolvedName: "CalendarBoxV2" },
      props: { day: 25, month: 12, year: 2026, top: 620 },
    },
    w_cd: {
      type: { resolvedName: "CountdownBoxV2" },
      props: { targetDate: "2026-12-25T18:30:00", top: 720 },
    },
    w_map: {
      type: { resolvedName: "MapBox" },
      props: { venueName: "White Palace (Sảnh A+B)", address: "194 Hoàng Văn Thụ, Phú Nhuận", top: 820 },
    },
    w_qr_groom: {
      type: { resolvedName: "GiftQrBox" },
      props: { imgKey: "", bankName: "MB BANK", accountNumber: "111222333", top: 920 },
    },
    w_qr_bride: {
      type: { resolvedName: "GiftQrBox" },
      props: { imgKey: "", bankName: "TECHCOMBANK", accountNumber: "444555666", top: 960 },
    },
    p_cover: {
      type: { resolvedName: "PhotoBox" },
      props: { imgKey: "https://example.com/tpl-1.jpg", width: 380, height: 500, isReplaceable: true, top: 40 },
    },
  };
}

describe("Quick Create & AutoFill Synchronization", () => {
  it("cập nhật đồng bộ trên mọi template (không phụ thuộc tên Hồng Phong) và giữ nguyên độ chính xác ở lần sửa thứ 2 & 3", () => {
    const baseCard = makeBaseCard();
    const baseNodes = makeTemplateNodes();

    // Lần 1: Sửa từ mẫu gốc bất kỳ (có ký tự đặc biệt regex trong tên địa điểm)
    const pass1 = applyAutoFillToNodes(baseNodes, baseCard, {
      groomName: "Quốc Tuấn (Ken)",
      brideName: "Thùy Linh",
      weddingDate: "2027-01-15",
      weddingTime: "17:00",
      lunarDate: "Ngày 08 tháng 12 năm Bính Ngọ",
      venueName: "Melia Hà Nội",
      address: "44B Lý Thường Kiệt, Hoàn Kiếm",
      groomBank: "VCB",
      groomAccount: "999888777",
      brideBank: "ACB",
      brideAccount: "777666555",
    });

    expect(pass1.updatedNodes.t_couple.props.text).toBe("Quốc Tuấn (Ken) & Thùy Linh");
    expect(pass1.updatedNodes.t_couple_upper.props.text).toBe("<p>QUỐC TUẤN (KEN) & THÙY LINH</p>");
    expect(pass1.updatedNodes.t_date_slash.props.text).toBe("15/01/2027");
    expect(pass1.updatedNodes.t_day_big.props.text).toBe("15");
    expect(pass1.updatedNodes.t_month.props.text).toBe("Tháng 1");
    expect(pass1.updatedNodes.t_year.props.text).toBe("năm 2027");
    expect(pass1.updatedNodes.t_time_single.props.text).toBe("Vào lúc 17:00");
    // Không làm hỏng các mốc thời gian trong timeline nhiều dòng
    expect(pass1.updatedNodes.t_timeline_multi.props.text).toBe(
      "09:00 Đón khách\n11:00 Khai tiệc\n12:30 Tung hoa"
    );
    expect(pass1.updatedNodes.t_lunar.props.text).toBe("(Ngày 08 tháng 12 năm Bính Ngọ)");
    expect(pass1.updatedNodes.t_venue.props.text).toBe("Melia Hà Nội");
    expect(pass1.updatedNodes.t_address.props.text).toBe("44B Lý Thường Kiệt, Hoàn Kiếm");
    expect(pass1.updatedNodes.w_cal.props).toMatchObject({ day: 15, month: 1, year: 2027 });
    expect(pass1.updatedNodes.w_cd.props.targetDate).toBe("2027-01-15T17:00:00");
    expect(pass1.updatedNodes.w_qr_groom.props.accountNumber).toBe("999888777");
    expect(pass1.updatedNodes.w_qr_bride.props.accountNumber).toBe("777666555");
    expect(pass1.updatedCard.name).toContain("Quốc Tuấn (Ken) & Thùy Linh");

    // Lần 2: Sửa lại lần nữa dựa trên state đã lưu từ Lần 1
    const cardAfterPass1: WeddingCard = {
      ...baseCard,
      ...pass1.updatedCard,
      nodes: pass1.updatedNodes,
    };

    const pass2 = applyAutoFillToNodes(pass1.updatedNodes, cardAfterPass1, {
      groomName: "Hoàng Long",
      brideName: "Mai Phương",
      weddingDate: "2027-02-28",
      weddingTime: "19:15",
      lunarDate: "Ngày 23 tháng 01 năm Đinh Mùi",
      venueName: "Lotte Hotel Hanoi",
      address: "54 Liễu Giai, Ba Đình",
    });

    expect(pass2.updatedNodes.t_couple.props.text).toBe("Hoàng Long & Mai Phương");
    expect(pass2.updatedNodes.t_couple_upper.props.text).toBe("<p>HOÀNG LONG & MAI PHƯƠNG</p>");
    expect(pass2.updatedNodes.t_date_slash.props.text).toBe("28/02/2027");
    expect(pass2.updatedNodes.t_day_big.props.text).toBe("28");
    expect(pass2.updatedNodes.t_month.props.text).toBe("Tháng 2");
    expect(pass2.updatedNodes.t_time_single.props.text).toBe("Vào lúc 19:15");
    expect(pass2.updatedNodes.t_lunar.props.text).toBe("(Ngày 23 tháng 01 năm Đinh Mùi)");
    expect(pass2.updatedNodes.t_venue.props.text).toBe("Lotte Hotel Hanoi");
    expect(pass2.updatedNodes.t_address.props.text).toBe("54 Liễu Giai, Ba Đình");
    expect(pass2.updatedNodes.w_cal.props).toMatchObject({ day: 28, month: 2, year: 2027 });
    expect(pass2.updatedNodes.w_cd.props.targetDate).toBe("2027-02-28T19:15:00");
  });

  it("QuickCreateWizardModal đồng bộ đầy đủ dữ liệu vào canvas nodes của thiệp được clone", () => {
    const clonedCard = makeBaseCard({ nodes: makeTemplateNodes() });
    const updatedCard = applyWizardInputsToClonedCard(clonedCard, {
      groomName: "Minh Quân",
      brideName: "Bảo Ngọc",
      groomPhone: "0988777666",
      bridePhone: "0977555444",
      weddingDate: "2027-03-09",
      weddingTime: "11:30",
      venueName: "Almaz Convention Center",
      venueAddress: "Vinhomes Riverside, Long Biên",
      bankCode: "MB",
      accountNumber: "0123456789",
      accountName: "MINH QUAN",
      coverImageUrl: "https://example.com/user-cover.webp",
    });

    expect(updatedCard.status).toBe("draft");
    expect(updatedCard.coverImage).toBe("https://example.com/user-cover.webp");
    expect(updatedCard.album?.[0]).toBe("https://example.com/user-cover.webp");
    expect(updatedCard.nodes?.t_couple.props.text).toBe("Minh Quân & Bảo Ngọc");
    expect(updatedCard.nodes?.t_date_slash.props.text).toBe("09/03/2027");
    expect(updatedCard.nodes?.t_venue.props.text).toBe("Almaz Convention Center");
    expect(updatedCard.nodes?.w_cal.props).toMatchObject({ day: 9, month: 3, year: 2027 });
    expect(updatedCard.nodes?.w_qr_groom.props.accountNumber).toBe("0123456789");
    expect(updatedCard.nodes?.p_cover.props.imgKey).toBe("https://example.com/user-cover.webp");
  });

  it("EditorWeddingSettingsModal bảo toàn album rỗng [] thay vì chèn lại ảnh mẫu mặc định", () => {
    expect(resolveModalAlbumPhotos({ album: [] })).toEqual([]);
    expect(resolveModalAlbumPhotos({ album: ["https://example.com/a.webp"] })).toEqual([
      "https://example.com/a.webp",
    ]);
    expect(resolveModalAlbumPhotos({ album: undefined }).length).toBeGreaterThan(0);
  });

  it("Tab Thông tin trong EditorLeftDrawer hiển thị khối thay ảnh nhanh và nút lưu", () => {
    const card = makeBaseCard({ nodes: makeTemplateNodes() });
    const html = renderToStaticMarkup(
      <EditorLeftDrawer
        activeTab="autofill"
        isOpen={true}
        onClose={() => {}}
        nodes={card.nodes}
        card={card}
        cardAlbum={card.album}
        onAddImage={() => {}}
        onAddText={() => {}}
        onChangeMusic={() => {}}
        onSelectTemplate={() => {}}
      />
    );

    expect(html).toContain("Thông Tin Thiệp Cưới");
    expect(html).toContain("Lưu &amp; Áp Dụng Vào Thiệp");
    expect(html).toContain("Ảnh Cưới (1 khung)");
    expect(html).toContain("Thay ảnh");
    expect(html).toContain("+ SĐT &amp; Bố mẹ 2 bên");
  });
});
