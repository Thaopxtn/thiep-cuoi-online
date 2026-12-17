/**
 * Dịch vụ tự động đồng bộ hai chiều cho các trường văn bản liên quan trong thiệp cưới
 */

import { WeddingCard } from "@/data/initialCards";
import {
  generateBankCardHtml,
  generateCeremonyHtml,
  generateFamilyInfoHtml,
} from "./moduleHelpers";

// Định nghĩa các nhóm node liên quan lặp lại trong mẫu thiệp cưới Hồng Phong
export interface TextSyncGroup {
  id: string;
  field: "groomName" | "brideName" | "weddingDay" | "weddingMonth" | "weddingYear" | "lunarDate";
  label: string;
  nodeIds: string[];
}

export const LINKED_TEXT_GROUPS: TextSyncGroup[] = [
  {
    id: "group-groom-name",
    field: "groomName",
    label: "Tên Chú Rể",
    nodeIds: ["SQCFifGgBp", "wGk0GJqtnt"], // Bìa thiệp & Khung Lễ Thành Hôn
  },
  {
    id: "group-bride-name",
    field: "brideName",
    label: "Tên Cô Dâu",
    nodeIds: ["lxV9NGM9_a", "K7-srzclHc"], // Bìa thiệp & Khung Lễ Thành Hôn
  },
  {
    id: "group-wedding-day",
    field: "weddingDay",
    label: "Ngày cưới (Dương lịch)",
    nodeIds: ["idNEbCBqsR", "q8sGsrcjYH"], // Ngày lễ cưới & Ngày tiệc cưới
  },
  {
    id: "group-wedding-month",
    field: "weddingMonth",
    label: "Tháng cưới (Dương lịch)",
    nodeIds: ["VWhHrL3qvb", "A6SqlrSM2E"], // Tháng lễ cưới & Tháng tiệc cưới
  },
  {
    id: "group-wedding-year",
    field: "weddingYear",
    label: "Năm cưới",
    nodeIds: ["DtVx52EZAU", "06wpm_i4mZ"], // Năm lễ cưới & Năm tiệc cưới
  },
  {
    id: "group-lunar-date",
    field: "lunarDate",
    label: "Ngày cưới (Âm lịch)",
    nodeIds: ["3PIRPm3lcW", "J16W4fR1Bt"], // Âm lịch lễ cưới & Âm lịch tiệc cưới
  },
];

/**
 * Kiểm tra xem một node có thuộc nhóm liên kết đồng bộ hay không
 */
export function getLinkedTextGroup(nodeId: string): TextSyncGroup | null {
  for (const group of LINKED_TEXT_GROUPS) {
    if (group.nodeIds.includes(nodeId)) {
      return group;
    }
  }
  return null;
}

/**
 * Tự động đồng bộ các node văn bản cùng nhóm khi có một node thay đổi nội dung text
 */
export function syncLinkedTextNodes(
  updatedNodeId: string,
  updatedText: string,
  currentNodes: Record<string, any>,
  currentCard?: WeddingCard | null
): {
  syncedNodes: Record<string, any>;
  hasChanges: boolean;
  syncedField?: string;
  updatedCardPatch?: Partial<WeddingCard>;
} {
  const group = getLinkedTextGroup(updatedNodeId);
  if (!group) {
    return { syncedNodes: currentNodes, hasChanges: false };
  }

  const syncedNodes = { ...currentNodes };
  let hasChanges = false;
  const updatedCardPatch: Partial<WeddingCard> = {};

  // Lấy text thuần để đồng bộ vào Card metadata
  const plainText = (updatedText || "").replace(/<[^>]+>/g, "").trim();

  // 1. Cập nhật các node khác trong cùng nhóm
  group.nodeIds.forEach((id) => {
    if (id !== updatedNodeId && syncedNodes[id]) {
      const existingText = syncedNodes[id]?.props?.text || "";
      if (existingText !== updatedText) {
        syncedNodes[id] = {
          ...syncedNodes[id],
          props: {
            ...syncedNodes[id].props,
            text: updatedText,
          },
        };
        hasChanges = true;
      }
    }
  });

  // 2. Đồng bộ tương ứng vào Card metadata nếu có
  if (plainText) {
    if (group.field === "groomName") {
      updatedCardPatch.groom = {
        title: "Chú rể",
        phone: "",
        ...(currentCard?.groom || {}),
        name: plainText,
      };
    } else if (group.field === "brideName") {
      updatedCardPatch.bride = {
        title: "Cô dâu",
        phone: "",
        ...(currentCard?.bride || {}),
        name: plainText,
      };
    } else if (group.field === "lunarDate") {
      updatedCardPatch.lunarDate = plainText;
    }
  }

  return {
    syncedNodes,
    hasChanges,
    syncedField: group.label,
    updatedCardPatch: Object.keys(updatedCardPatch).length > 0 ? updatedCardPatch : undefined,
  };
}

/**
 * Tự động đồng bộ thông tin cô dâu, chú rể, ngày cưới từ WeddingCard vào toàn bộ cây Canvas nodes
 */
export function syncCardDataToCanvasNodes(
  card: Partial<WeddingCard>,
  currentNodes: Record<string, any>
): { syncedNodes: Record<string, any>; hasChanges: boolean } {
  if (!currentNodes || Object.keys(currentNodes).length === 0) {
    return { syncedNodes: currentNodes, hasChanges: false };
  }

  const syncedNodes = { ...currentNodes };
  let hasChanges = false;

  const groom = card.groom?.name?.trim();
  const bride = card.bride?.name?.trim();
  const dateStr = card.weddingDate; // YYYY-MM-DD
  const lunar = card.lunarDate?.trim();

  let day = "";
  let month = "";
  let year = "";
  if (dateStr && dateStr.includes("-")) {
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      year = parts[0];
      month = String(parseInt(parts[1], 10));
      day = String(parseInt(parts[2], 10));
    }
  }

  // 1. Cập nhật theo nhóm LINKED_TEXT_GROUPS nếu có
  LINKED_TEXT_GROUPS.forEach((group) => {
    let targetText = "";
    if (group.field === "groomName" && groom) targetText = groom;
    else if (group.field === "brideName" && bride) targetText = bride;
    else if (group.field === "weddingDay" && day) targetText = day;
    else if (group.field === "weddingMonth" && month) targetText = `tháng ${month}`;
    else if (group.field === "weddingYear" && year) targetText = `năm ${year}`;
    else if (group.field === "lunarDate" && lunar) targetText = lunar;

    if (targetText) {
      group.nodeIds.forEach((nodeId) => {
        if (syncedNodes[nodeId] && syncedNodes[nodeId].type?.resolvedName === "TextBox") {
          const currentText = syncedNodes[nodeId].props?.text || "";
          if (currentText !== targetText) {
            syncedNodes[nodeId] = {
              ...syncedNodes[nodeId],
              props: {
                ...syncedNodes[nodeId].props,
                text: targetText,
              },
            };
            hasChanges = true;
          }
        }
      });
    }
  });

  // 2. Tự động đồng bộ các node ghép tên "A & B" hoặc "A và B"
  if (groom && bride) {
    Object.entries(syncedNodes).forEach(([id, node]: [string, any]) => {
      if (node.type?.resolvedName === "TextBox" && typeof node.props?.text === "string") {
        const rawText = node.props.text;
        const text = rawText.replace(/<[^>]*>/g, "").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
        const lower = text.toLowerCase();
        const hasConnectorAnd = text.includes("&");
        const hasConnectorVa = /(?:^|\s)và(?=\s|$)/i.test(text);
        const isMetaOrNonCouple =
          lower.includes("ông") ||
          lower.includes("bà") ||
          lower.includes("vào lúc") ||
          /\d/.test(text) ||
          text.includes("Save") ||
          text.includes("•");
        if (
          (hasConnectorAnd || hasConnectorVa) &&
          text.length < 55 &&
          !isMetaOrNonCouple
        ) {
          const connector = hasConnectorAnd ? "&" : "và";
          const isAllUpper = text === text.toUpperCase() && text !== text.toLowerCase();
          const newText = isAllUpper
            ? `${groom.toUpperCase()} ${connector} ${bride.toUpperCase()}`
            : `${groom} ${connector} ${bride}`;
          // Giữ nguyên định dạng HTML/chữ hoa nếu nội dung đã khớp cặp tên hiện tại
          if (text.toLowerCase() === newText.toLowerCase()) {
            return;
          }
          if (text !== newText) {
            const finalValue = rawText.includes("<")
              ? rawText.replace(text, newText)
              : newText;
            syncedNodes[id] = {
              ...node,
              props: {
                ...node.props,
                text: finalValue,
              },
            };
            hasChanges = true;
          }
        }
      }
    });
  }

  // 3. Tự động đồng bộ các Widget và Module cấu trúc trên Canvas
  Object.entries(syncedNodes).forEach(([id, node]: [string, any]) => {
    const typeName = node.type?.resolvedName || "";
    const p = node.props || {};

    // 3.1 CountdownBoxV2
    if (typeName === "CountdownBoxV2" && dateStr) {
      const targetDate = `${dateStr}T${card.weddingTime || "11:00"}:00`;
      if (p.targetDate !== targetDate) {
        syncedNodes[id] = {
          ...node,
          props: { ...p, targetDate, targetTime: card.weddingTime || "11:00" },
        };
        hasChanges = true;
      }
    }

    // 3.2 CalendarBoxV2
    if (typeName === "CalendarBoxV2") {
      const numDay = day ? parseInt(day, 10) : p.day || 29;
      const numMonth = month ? parseInt(month, 10) : p.month || 12;
      const numYear = year ? parseInt(year, 10) : p.year || 2026;
      const timeStr = card.weddingTime || p.time || "11:00";
      if (p.day !== numDay || p.month !== numMonth || p.year !== numYear || p.time !== timeStr) {
        syncedNodes[id] = {
          ...node,
          props: { ...p, day: numDay, month: numMonth, year: numYear, time: timeStr, targetTime: timeStr },
        };
        hasChanges = true;
      }
    }

    // 3.3 MapBox
    if (typeName === "MapBox" && card.events && card.events.length > 0) {
      const firstEvent = card.events[0];
      const venueName = firstEvent.venue || p.venueName || "Địa điểm tiệc cưới";
      const address = firstEvent.address || p.address || "";
      const mapUrl = firstEvent.mapUrl || (address ? `https://maps.google.com/?q=${encodeURIComponent(`${venueName} ${address}`)}` : p.mapUrl);
      if (p.venueName !== venueName || p.address !== address || p.mapUrl !== mapUrl) {
        syncedNodes[id] = {
          ...node,
          props: { ...p, venueName, address, mapUrl },
        };
        hasChanges = true;
      }
    }

    // 3.4 BankCardBox
    if (typeName === "BankCardBox" && (card.groom?.accountNumber || card.bride?.accountNumber)) {
      const gBank = card.groom?.bankName || p.groomBank?.bankName || "MB BANK";
      const gAcc = card.groom?.accountNumber || p.groomBank?.accountNumber || "";
      const gHolder = card.groom?.accountName || card.groom?.name || p.groomBank?.accountHolder || "CHÚ RỂ";
      const bBank = card.bride?.bankName || p.brideBank?.bankName || "TECHCOMBANK";
      const bAcc = card.bride?.accountNumber || p.brideBank?.accountNumber || "";
      const bHolder = card.bride?.accountName || card.bride?.name || p.brideBank?.accountHolder || "CÔ DÂU";

      const bankData = {
        title: p.title || "HỘP MỪNG CƯỚI",
        description: p.description || "Sự hiện diện của quý vị là món quà quý giá nhất.",
        groomBank: { bankName: gBank, accountNumber: gAcc, accountHolder: gHolder },
        brideBank: { bankName: bBank, accountNumber: bAcc, accountHolder: bHolder },
      };
      const newHtml = generateBankCardHtml(bankData);
      const bankPatch = { ...bankData, text: newHtml };
      const bankChanged = JSON.stringify({
        title: p.title,
        description: p.description,
        groomBank: p.groomBank,
        brideBank: p.brideBank,
        text: p.text,
      }) !== JSON.stringify(bankPatch);
      if (bankChanged) {
        syncedNodes[id] = { ...node, props: { ...p, ...bankPatch } };
        hasChanges = true;
      }
    }

    // 3.5 FamilyInfoBox
    if (typeName === "FamilyInfoBox" && (groom || bride || card.groom?.parents || card.bride?.parents)) {
      const familyData = {
        groomFather: card.groom?.parents ? card.groom.parents.split("&")[0]?.trim() || "Ông Bố Chú Rể" : p.groomFather || "Ông Bố Chú Rể",
        groomMother: card.groom?.parents ? card.groom.parents.split("&")[1]?.trim() || "Bà Mẹ Chú Rể" : p.groomMother || "Bà Mẹ Chú Rể",
        groomName: groom || p.groomName || "Chú Rể",
        brideFather: card.bride?.parents ? card.bride.parents.split("&")[0]?.trim() || "Ông Bố Cô Dâu" : p.brideFather || "Ông Bố Cô Dâu",
        brideMother: card.bride?.parents ? card.bride.parents.split("&")[1]?.trim() || "Bà Mẹ Cô Dâu" : p.brideMother || "Bà Mẹ Cô Dâu",
        brideName: bride || p.brideName || "Cô Dâu",
      };
      const newHtml = generateFamilyInfoHtml(familyData);
      const familyPatch = { ...familyData, text: newHtml };
      const familyChanged = Object.entries(familyPatch).some(([key, value]) => p[key] !== value);
      if (familyChanged) {
        syncedNodes[id] = { ...node, props: { ...p, ...familyPatch } };
        hasChanges = true;
      }
    }

    // 3.6 CeremonyBox
    if (typeName === "CeremonyBox") {
      const eventIndex = Number.isInteger(p.eventIndex) ? p.eventIndex : 0;
      const evt = card.events && card.events.length > eventIndex ? card.events[eventIndex] : null;
      const ceremonyData = {
        ceremonyName: evt?.title || p.ceremonyName || "Lễ Thành Hôn",
        time: card.weddingTime || p.time || "11:30",
        date: dateStr || p.date || "2027-09-15",
        lunarDate: lunar ? `(${lunar})` : p.lunarDate || "",
        location: evt?.venue || p.location || "Trung Tâm Tiệc Cưới",
      };
      const newHtml = generateCeremonyHtml(ceremonyData);
      const ceremonyPatch = { ...ceremonyData, text: newHtml };
      const ceremonyChanged = Object.entries(ceremonyPatch).some(([key, value]) => p[key] !== value);
      if (ceremonyChanged) {
        syncedNodes[id] = { ...node, props: { ...p, ...ceremonyPatch } };
        hasChanges = true;
      }
    }
  });

  return { syncedNodes, hasChanges };
}

