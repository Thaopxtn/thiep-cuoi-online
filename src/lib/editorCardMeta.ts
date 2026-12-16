import type { WeddingCard } from "@/data/initialCards";

/**
 * Editable wedding card metadata stored alongside canvas nodes in undo/redo snapshots.
 * Excludes server-controlled ownership, stats, billing, and transient interaction lists.
 */
export interface EditorCardMeta {
  name: string;
  templateName: string;
  coverImage: string;
  story: string;
  weddingDate: string;
  weddingTime: string;
  lunarDate: string;
  groom: WeddingCard["groom"];
  bride: WeddingCard["bride"];
  events: WeddingCard["events"];
  album: string[];
  musicTitle: string;
  musicUrl: string;
  envelopeTheme?: WeddingCard["envelopeTheme"];
  ambientEffect?: WeddingCard["ambientEffect"];
  effectConfig?: WeddingCard["effectConfig"];
  cinematicFx?: WeddingCard["cinematicFx"];
  loveStory?: WeddingCard["loveStory"];
  showGiftBox?: boolean;
  showWishes?: boolean;
  showRsvp?: boolean;
  showEvents?: boolean;
  showCalendar?: boolean;
  showLoveStory?: boolean;
  showAlbum?: boolean;
  fixedModuleStyles?: WeddingCard["fixedModuleStyles"];
  rsvpTitle?: string;
  rsvpMessage?: string;
  wishesTitle?: string;
  wishesDescription?: string;
}

export interface EditorDocumentSnapshot {
  nodes: Record<string, any>;
  meta: EditorCardMeta | null;
}

export function extractEditorCardMeta(card: WeddingCard): EditorCardMeta {
  return structuredClone({
    name: card.name,
    templateName: card.templateName,
    coverImage: card.coverImage,
    story: card.story,
    weddingDate: card.weddingDate,
    weddingTime: card.weddingTime,
    lunarDate: card.lunarDate,
    groom: card.groom,
    bride: card.bride,
    events: card.events,
    album: Array.isArray(card.album) ? card.album : [],
    musicTitle: card.musicTitle,
    musicUrl: card.musicUrl,
    envelopeTheme: card.envelopeTheme,
    ambientEffect: card.ambientEffect,
    effectConfig: card.effectConfig,
    cinematicFx: card.cinematicFx,
    loveStory: card.loveStory,
    showGiftBox: card.showGiftBox,
    showWishes: card.showWishes,
    showRsvp: card.showRsvp,
    showEvents: card.showEvents,
    showCalendar: card.showCalendar,
    showLoveStory: card.showLoveStory,
    showAlbum: card.showAlbum,
    fixedModuleStyles: card.fixedModuleStyles,
    rsvpTitle: card.rsvpTitle,
    rsvpMessage: card.rsvpMessage,
    wishesTitle: card.wishesTitle,
    wishesDescription: card.wishesDescription,
  });
}

export function mergeCardWithEditorMeta(base: WeddingCard, meta: EditorCardMeta): WeddingCard {
  const cloned = structuredClone(meta);
  return {
    ...base,
    name: cloned.name,
    templateName: cloned.templateName,
    coverImage: cloned.coverImage,
    story: cloned.story,
    weddingDate: cloned.weddingDate,
    weddingTime: cloned.weddingTime,
    lunarDate: cloned.lunarDate,
    groom: {
      ...base.groom,
      ...cloned.groom,
      userId: base.groom?.userId ?? cloned.groom?.userId,
    },
    bride: {
      ...base.bride,
      ...cloned.bride,
    },
    events: cloned.events,
    album: cloned.album,
    musicTitle: cloned.musicTitle,
    musicUrl: cloned.musicUrl,
    envelopeTheme: cloned.envelopeTheme,
    ambientEffect: cloned.ambientEffect,
    effectConfig: cloned.effectConfig,
    cinematicFx: cloned.cinematicFx,
    loveStory: cloned.loveStory,
    showGiftBox: cloned.showGiftBox,
    showWishes: cloned.showWishes,
    showRsvp: cloned.showRsvp,
    showEvents: cloned.showEvents,
    showCalendar: cloned.showCalendar,
    showLoveStory: cloned.showLoveStory,
    showAlbum: cloned.showAlbum,
    fixedModuleStyles: cloned.fixedModuleStyles,
    rsvpTitle: cloned.rsvpTitle,
    rsvpMessage: cloned.rsvpMessage,
    wishesTitle: cloned.wishesTitle,
    wishesDescription: cloned.wishesDescription,
  };
}
