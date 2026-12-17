"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Heart,
  Volume2,
  VolumeX,
  Music,
  MapPin,
  Calendar as CalendarIcon,
  Clock,
  Send,
  CheckCircle,
  Copy,
  Share2,
  QrCode,
  Sparkles,
  ChevronDown,
  Navigation,
  Check,
  User,
  Phone,
  Download,
  Settings,
  Camera,
  ChevronLeft,
  ChevronRight,
  X as CloseIcon,
  Image as ImageIcon,
  ExternalLink,
  Gift,
  MessageCircle,
} from "lucide-react";
import {
  getCardByIdOrSlug,
  fetchCardFromServer,
  addRsvp,
  addWish,
  toggleWishLike,
  incrementCardViews,
  parseWeddingTimestamp,
  WeddingCard,
  INITIAL_CARDS,
} from "@/lib/weddingCardService";
import dynamic from "next/dynamic";
import { generateVietQrUrl } from "@/lib/vietQrBankCodes";
import { downloadCardImageAsPng } from "@/lib/cardImageExporter";
import type { AmbientEffectType } from "@/components/FallingPetals";
import { EFFECTS_CATALOG } from "@/lib/effectsCatalog";
import {
  WeddingCalendarCard,
  LoveStoryTimeline,
  PolaroidGallery,
  GuestPhotoWall,
} from "@/components/show/InteractiveSections";
import CardNodeRenderer from "@/components/CardNodeRenderer";

const FallingPetals = dynamic(() => import("@/components/FallingPetals"), {
  ssr: false,
});
const GuestCheckInPass = dynamic(() => import("@/components/show/GuestCheckInPass"), { ssr: false });
const LuxuryEnvelopeModal = dynamic(
  () => import("@/components/show/LuxuryEnvelopeModal"),
  { ssr: false }
);
const CinematicEffectsOverlay = dynamic(
  () => import("@/components/show/CinematicEffectsOverlay"),
  { ssr: false }
);
import { ZENLOVE_TEMPLATES, findZenloveTemplate } from "@/data/zenloveTemplates";
import { parseBrandedSlug } from "@/lib/brandedSlug";
import { convertFormTemplateToCanvasNodes } from "@/lib/templateFormAdapter";
import { weddingSounds } from "@/lib/soundEffects";
import AnimatedReveal from "@/components/AnimatedReveal";

const QUICK_WISH_SUGGESTIONS = [
  "Chúc hai bạn trăm năm hạnh phúc, đầu bạc răng long! 💍",
  "Chúc tân lang tân nương mãi mãi yêu thương và đồng hành bên nhau! ✨",
  "Mừng ngày chung đôi, chúc gia đình nhỏ luôn ngập tràn tiếng cười! 🥂",
  "Chúc hai bạn sớm đón thêm thiên thần nhỏ đáng yêu! 👶",
];

export default function ShowInvitationPage() {
  const params = useParams();
  const slug = (params?.slug as string) || "hong-phong";

  // Card state
  const [card, setCard] = useState<WeddingCard | null>(null);
  const [isNotFound, setIsNotFound] = useState(false);

  // Đảm bảo card.nodes luôn là Canvas Nodes đầy đủ 100% (tự động convert nếu là form 26 keys)
  const activeNodes = React.useMemo(() => {
    if (!card?.nodes) return undefined;
    if (card.nodes.ROOT) return card.nodes;
    if (card.nodes.basicInfo || card.nodes.theme) {
      return convertFormTemplateToCanvasNodes(card.nodes, {
        id: card.id,
        name: card.name,
        imageUrl: card.coverImage,
        slug: card.slug,
      });
    }
    return card.nodes;
  }, [card?.nodes, card?.id, card?.name, card?.coverImage, card?.slug]);

  // Envelope state (opened or closed & 3D opening animation)
  const [isEnvelopeOpen, setIsEnvelopeOpen] = useState(false);
  const [isEnvelopeOpening, setIsEnvelopeOpening] = useState(false);
  const [petalsEnabled, setPetalsEnabled] = useState(true);
  const [ambientEffect, setAmbientEffect] = useState<AmbientEffectType>("petals");
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const savedAmbientEffect = card?.ambientEffect;
  const savedEffectsEnabled = card?.effectConfig?.enabled;

  // Synchronize initial ambient effect and config from card
  useEffect(() => {
    if (savedEffectsEnabled === false) {
      setPetalsEnabled(false);
    } else if (savedAmbientEffect) {
      setAmbientEffect(savedAmbientEffect);
      setPetalsEnabled(true);
    }
  }, [savedAmbientEffect, savedEffectsEnabled]);

  // Gift QR Modal & Toast state
  const [isGiftModalOpen, setIsGiftModalOpen] = useState(false);
  const [activeGiftTab, setActiveGiftTab] = useState<"groom" | "bride">("groom");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const cycleAmbientEffect = () => {
    const effectIds: AmbientEffectType[] = EFFECTS_CATALOG.map((e) => e.id);
    const currentIdx = effectIds.indexOf(ambientEffect);
    if (!petalsEnabled) {
      setPetalsEnabled(true);
      const first = effectIds[0] || "petals";
      setAmbientEffect(first);
      const found = EFFECTS_CATALOG.find((e) => e.id === first);
      setToastMessage(`✨ Đã bật: ${found?.name || "Cánh hoa hồng rơi"}`);
    } else if (currentIdx === effectIds.length - 1) {
      setPetalsEnabled(false);
      setToastMessage("✨ Đã tạm dừng hiệu ứng hạt rơi");
    } else {
      const nextMode = effectIds[currentIdx + 1];
      setAmbientEffect(nextMode);
      const found = EFFECTS_CATALOG.find((e) => e.id === nextMode);
      setToastMessage(`Đã đổi: ${found?.icon || "✨"} ${found?.name || nextMode}`);
    }
    setTimeout(() => setToastMessage(null), 2500);
    if (sfxEnabled) {
      weddingSounds.playSoftClick();
    }
  };

  const handleLikeWish = (wishId: string) => {
    if (!card) return;
    const newLikes = toggleWishLike(card.id, wishId);
    if (sfxEnabled) {
      weddingSounds.playHeartPop();
    }
    setCard((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        wishes: prev.wishes?.map((w) =>
          w.id === wishId ? { ...w, likes: newLikes } : w
        ) || [],
      };
    });
  };

  // Photo Gallery Lightbox state & Image export
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isExportingImage, setIsExportingImage] = useState(false);

  const galleryPhotos = React.useMemo(() => {
    if (card?.album && card.album.length > 0) return card.album;
    return [
      card?.coverImage || "https://images.unsplash.com/photo-1519741497674-611481863552?q=80&w=800&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?q=80&w=800&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1583939003579-730e3918a45a?q=80&w=800&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?q=80&w=800&auto=format&fit=crop",
    ];
  }, [card?.album, card?.coverImage]);

  const handleDownloadCardPng = async () => {
    if (!card) return;
    try {
      setIsExportingImage(true);
      setToastMessage("📸 Đang kết xuất ảnh thiệp HD sắc nét...");
      await downloadCardImageAsPng(card, { mode: "story" });
      setToastMessage("✨ Đã tải ảnh thiệp thành công!");
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err) {
      console.error(err);
      setToastMessage("Không thể xuất ảnh, vui lòng thử lại sau.");
      setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setIsExportingImage(false);
    }
  };

  // Audio state
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Countdown timer state
  const [timeLeft, setTimeLeft] = useState({
    days: 42,
    hours: 14,
    minutes: 36,
    seconds: 52,
  });

  const setupCountdown = React.useCallback((found: WeddingCard) => {
    if (found.weddingDate) {
      const target = parseWeddingTimestamp(found.weddingDate, found.weddingTime);
      if (isNaN(target)) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
        return;
      }
      const now = Date.now();
      const diff = Math.max(0, target - now);
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeLeft({ days, hours, minutes, seconds });
    }
  }, []);

  // Helper to extract custom names from nodes
  const extractNamesFromNodes = React.useCallback((nodes?: Record<string, any>, sourceCard?: WeddingCard | null) => {
    let groom = sourceCard?.groom?.name && sourceCard.groom.name !== "Chú Rể" ? sourceCard.groom.name : "";
    let bride = sourceCard?.bride?.name && sourceCard.bride.name !== "Cô Dâu" ? sourceCard.bride.name : "";
    if (!nodes) return { groom: groom || "Chú Rể", bride: bride || "Cô Dâu" };

    // 1. Xử lý mẫu FORM (như Đồng Xanh)
    if (nodes.basicInfo) {
      const b = nodes.basicInfo;
      if (b.groomFullName || b.groomShortName) groom = b.groomFullName || b.groomShortName;
      if (b.brideFullName || b.brideShortName) bride = b.brideFullName || b.brideShortName;
      if (groom && bride) return { groom, bride };
    }

    const textBoxes = Object.values(nodes)
      .filter((n: any) => n?.type?.resolvedName === "TextBox")
      .map((n: any) => {
        const raw = n.props?.text?.rawText || n.props?.text || "";
        const text =
          typeof raw === "string"
            ? raw
                .replace(/<[^>]*>/g, "")
                .replace(/&amp;/g, "&")
                .replace(/&nbsp;/g, " ")
                .trim()
            : "";
        return { text, top: Number(n.props?.top) || 0 };
      })
      .filter((t) => t.text.length > 0)
      .sort((a, b) => a.top - b.top);

    // 2. Quét TextBox chứa cả 2 tên dạng "Chú rể & Cô dâu"
    for (const tb of textBoxes) {
      const clean = tb.text;
      if ((clean.includes("&") || clean.includes(" và ")) && clean.length > 4 && clean.length < 50) {
        const parts = clean.split(/&|\bvà\b/);
        const p0 = parts[0]?.trim();
        const p1 = parts[1]?.trim();
        if (
          p0 &&
          p1 &&
          p0.length >= 2 &&
          p1.length >= 2 &&
          !p0.includes("Save") &&
          !p1.includes("Save") &&
          p1 !== "amp;" &&
          !p1.startsWith("amp;")
        ) {
          return { groom: p0, bride: p1 };
        }
      }
    }

    // 3. Quét ký tự '&' cô lập với 2 TextBox tên liền kề trên và dưới
    const ampersandIdx = textBoxes.findIndex(
      (tb) => tb.text === "&" || tb.text === "♥" || tb.text === "+"
    );
    if (ampersandIdx > 0 && ampersandIdx < textBoxes.length - 1) {
      const prev = textBoxes[ampersandIdx - 1].text;
      const next = textBoxes[ampersandIdx + 1].text;
      if (
        prev.length >= 2 &&
        prev.length < 30 &&
        next.length >= 2 &&
        next.length < 30 &&
        !prev.includes("Save") &&
        !next.includes("Save")
      ) {
        return { groom: prev, bride: next };
      }
    }

    if (!groom && sourceCard?.name) {
      const clean = sourceCard.name
        .replace(
          /^(thiệp cưới của|thiệp cưới|đám cưới của|đám cưới|lễ thành hôn của|lễ vu quy của|wedding-invitation-|wedding invitation -|wedding invitation|save the date)\s*[-:]?\s*/i,
          ""
        )
        .trim();
      const parts = clean.split(/\s*(?:và|&|\+|\s-\s)\s*/i);
      if (parts.length >= 2) {
        groom = parts[0].trim();
        bride = parts[1].trim();
      }
    }

    return { groom: groom || "Chú Rể", bride: bride || "Cô Dâu" };
  }, []);

  // Load card data (first local, then fresh from server, then ZenLove template catalog)
  useEffect(() => {
    let active = true;

    // 1. Kiểm tra bộ nhớ cục bộ (nếu người dùng vừa chỉnh sửa trong Editor)
    let found = getCardByIdOrSlug(slug);

    // Quét bổ sung trong LocalStorage nếu slug vừa được đổi hoặc chưa tìm thấy
    if (!found && typeof window !== "undefined") {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith("card_") || k.startsWith("zenlove_cards_"))) {
            const raw = localStorage.getItem(k);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                const match = parsed.find((c: any) => c.slug === slug || c.id === slug);
                if (match) {
                  found = getCardByIdOrSlug(match.id) || match;
                  break;
                }
              } else if (parsed?.slug === slug || parsed?.id === slug) {
                found = parsed;
                break;
              }
            }
          }
        }
      } catch {}
    }

    if (found) {
      if (!found.fixedModuleStyles) {
        const initCard = INITIAL_CARDS.find((c: WeddingCard) => c.slug === slug || c.id === slug || c.id === found?.id);
        if (initCard?.fixedModuleStyles) {
          found.fixedModuleStyles = initCard.fixedModuleStyles;
        }
      }
      // Hiển thị tức thì từ local cache trong lúc đồng bộ máy chủ
      setCard(found);
      setupCountdown(found);
      incrementCardViews(slug);
    }

    // Thiết lập timeout an toàn: sau 5s nếu không tải được thiệp thì báo lỗi thân thiện thay vì xoay vô tận
    const notFoundTimer = setTimeout(() => {
      if (active) {
        setIsNotFound(true);
      }
    }, 5000);

    // 2. Tải từ cơ sở dữ liệu Supabase Backend (API Route /api/show/[slug] đã hỗ trợ Branded Slug)
    fetchCardFromServer(slug).then((serverCard) => {
      if (!active) return;
      if (serverCard) {
        clearTimeout(notFoundTimer);
        setCard(serverCard);
        setupCountdown(serverCard);
        if (serverCard.nodes && Object.keys(serverCard.nodes).length > 2) {
          return;
        }
      }

      // 3. Nếu chưa có nodes thiết kế: Thử tải nodes trực tiếp từ API ZenLove Template
      const branded = parseBrandedSlug(slug);
      const targetTplKey = branded.templateOrder || branded.templateCode || slug;

      fetch(`/api/zenlove-template/${targetTplKey}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active) return;
          if (data?.success && data?.data?.parsedNodes) {
            clearTimeout(notFoundTimer);
            const meta = findZenloveTemplate(targetTplKey) || ZENLOVE_TEMPLATES.find((t) => t.id === slug || t.slug === slug);
            setCard((prev) => {
              const nodes = data.data.parsedNodes;
              let { groom, bride } = extractNamesFromNodes(nodes, prev);

              if (branded.userPart) {
                const parts = branded.userPart.split("-").filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1));
                if (parts.length >= 2) {
                  groom = parts.slice(0, Math.ceil(parts.length / 2)).join(" ");
                  bride = parts.slice(Math.ceil(parts.length / 2)).join(" ");
                } else if (parts.length === 1) {
                  groom = parts[0];
                }
              }

              // Xử lý mẫu dạng FORM (như Đồng Xanh,...)
              if (nodes?.basicInfo) {
                const b = nodes.basicInfo;
                if (b.groomFullName || b.groomShortName) {
                  groom = b.groomFullName || b.groomShortName;
                }
                if (b.brideFullName || b.brideShortName) {
                  bride = b.brideFullName || b.brideShortName;
                }
              }

              let coverImage = meta?.imageUrl || data.data.thumbnail || "";
              if (nodes?.endingPhoto?.fileKey) {
                const fk = nodes.endingPhoto.fileKey.replace(/^\//, "");
                coverImage = fk.startsWith("http") ? fk : `https://cdn-resource.zenlove.me/${fk}`;
              }

              let weddingDate = "2026-11-18";
              let weddingTime = "11:00";
              if (nodes?.weddingDate?.date) {
                try {
                  const d = new Date(nodes.weddingDate.date);
                  weddingDate = d.toISOString().split("T")[0];
                  if (nodes.weddingDate.hour !== undefined) {
                    weddingTime = `${String(nodes.weddingDate.hour).padStart(2, "0")}:${String(nodes.weddingDate.minute || 0).padStart(2, "0")}`;
                  }
                } catch {}
              }

              let story = "Hẹn nhau trong ngày hạnh phúc. Một ngày đặc biệt, một lời hẹn trăm năm và thật nhiều yêu thương.";
              if (nodes?.introMent?.description) {
                story = nodes.introMent.description.replace(/<[^>]*>/g, " ").trim();
              }

              let events = prev?.events || [];
              if (nodes?.weddingLocation?.locations && nodes.weddingLocation.locations.length > 0) {
                events = nodes.weddingLocation.locations.map((loc: any, idx: number) => ({
                  id: loc.id || `loc-${idx}`,
                  title: loc.title || "Địa điểm hôn lễ",
                  time: `${weddingTime} • ${weddingDate}`,
                  venue: loc.roadAddress || loc.displayAddress || "Tư gia",
                  address: loc.roadAddress || loc.displayAddress || "",
                  mapUrl: `https://maps.google.com/?q=${encodeURIComponent(loc.roadAddress || loc.displayAddress || "")}`,
                }));
              }

              const newCard: WeddingCard = {
                id: slug,
                slug: slug,
                name: data.data.name || meta?.name || `Thiệp Cưới ${groom} & ${bride}`,
                templateId: meta?.id || slug,
                templateName: data.data.name || meta?.name || "ZenLove",
                status: "published",
                updatedAt: new Date().toLocaleDateString("vi-VN"),
                views: 120,
                coverImage,
                story,
                weddingDate,
                weddingTime,
                lunarDate: "Ngày 10 tháng 10 năm Bính Ngọ",
                groom: {
                  ...prev?.groom,
                  name: prev?.groom?.name && prev.groom.name !== "Chú Rể" ? prev.groom.name : groom,
                  title: "Chú Rể",
                  phone: prev?.groom?.phone || "0912.345.678",
                  parents: nodes?.basicInfo?.groomParentTitle
                    ? `${nodes.basicInfo.groomParentTitle} ${nodes.basicInfo.groomFatherName || ""} & ${nodes.basicInfo.groomMatherName || ""}`
                    : prev?.groom?.parents,
                  bankName: prev?.groom?.bankName || nodes?.accountInfo?.groomBankName,
                  accountNumber: prev?.groom?.accountNumber || nodes?.accountInfo?.groomAccountNumber,
                  accountName: prev?.groom?.accountName || nodes?.accountInfo?.groomAccountName,
                  qrCode: prev?.groom?.qrCode,
                },
                bride: {
                  ...prev?.bride,
                  name: prev?.bride?.name && prev.bride.name !== "Cô Dâu" ? prev.bride.name : bride,
                  title: "Cô Dâu",
                  phone: prev?.bride?.phone || "0987.654.321",
                  parents: nodes?.basicInfo?.brideParentTitle
                    ? `${nodes.basicInfo.brideParentTitle} ${nodes.basicInfo.brideFatherName || ""} & ${nodes.basicInfo.brideMatherName || ""}`
                    : prev?.bride?.parents,
                  bankName: prev?.bride?.bankName || nodes?.accountInfo?.brideBankName,
                  accountNumber: prev?.bride?.accountNumber || nodes?.accountInfo?.brideAccountNumber,
                  accountName: prev?.bride?.accountName || nodes?.accountInfo?.brideAccountName,
                  qrCode: prev?.bride?.qrCode,
                },
                events: events.length > 0 ? events : prev?.events || [],
                album: prev?.album || [],
                musicTitle: data.data.musicName || meta?.musicName || "Nhạc cưới",
                musicUrl: data.data.musicUrl || meta?.musicUrl || "https://cdn-resource.zenlove.me/mp3/thien-duong-voi-nguoi-thuong-diep-khuc-1787814882783-b1a24msg.mp3",
                rsvps: prev?.rsvps || [],
                wishes: prev?.wishes || [],
                showGiftBox: prev?.showGiftBox !== undefined ? prev.showGiftBox : true,
                showWishes: prev?.showWishes !== undefined ? prev.showWishes : true,
                showRsvp: prev?.showRsvp !== undefined ? prev.showRsvp : true,
                showEvents: prev?.showEvents !== undefined ? prev.showEvents : true,
                envelopeTheme: prev?.envelopeTheme,
                ambientEffect: prev?.ambientEffect,
                effectConfig: prev?.effectConfig,
                loveStory: prev?.loveStory,
                showCalendar: prev?.showCalendar,
                showAlbum: prev?.showAlbum,
                showLoveStory: prev?.showLoveStory,
                fixedModuleStyles: prev?.fixedModuleStyles,
                nodes,
              };

              setupCountdown(newCard);
              return newCard;
            });
          }
        })
        .catch(() => {});
    });

    incrementCardViews(slug);
    return () => {
      active = false;
      clearTimeout(notFoundTimer);
    };
  }, [slug, extractNamesFromNodes, setupCountdown]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.seconds > 0) {
          return { ...prev, seconds: prev.seconds - 1 };
        } else if (prev.minutes > 0) {
          return { ...prev, minutes: 59, seconds: 59 };
        } else if (prev.hours > 0) {
          return { ...prev, hours: prev.hours - 1, minutes: 59, seconds: 59 };
        } else if (prev.days > 0) {
          return { ...prev, days: prev.days - 1, hours: 23, minutes: 59, seconds: 59 };
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Audio playback toggle
  const toggleAudio = () => {
    if (!audioRef.current) return;
    if (isPlayingAudio) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      audioRef.current.play().catch(() => {});
      setIsPlayingAudio(true);
    }
  };

  // Interactive sound effects toggle
  const toggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    weddingSounds.setMuted(!next);
    if (next) {
      weddingSounds.playSoftClick();
    }
  };

  const handleOpenEnvelope = () => {
    if (isEnvelopeOpening) return;
    setIsEnvelopeOpening(true);
    if (sfxEnabled) {
      weddingSounds.playEnvelopeOpen();
    }
    if (audioRef.current && !isPlayingAudio) {
      audioRef.current.play().then(() => setIsPlayingAudio(true)).catch(() => {});
    }
    setTimeout(() => {
      setIsEnvelopeOpen(true);
      setIsEnvelopeOpening(false);
    }, 1250);
  };

  // RSVP Form state
  const [rsvpName, setRsvpName] = useState("");
  const [rsvpPhone, setRsvpPhone] = useState("");
  const [rsvpAttending, setRsvpAttending] = useState<"yes" | "no">("yes");
  const [rsvpGuestsCount, setRsvpGuestsCount] = useState(1);
  const [rsvpNote, setRsvpNote] = useState("");
  const [rsvpSubmitted, setRsvpSubmitted] = useState(false);
  const [rsvpBotTrap, setRsvpBotTrap] = useState(""); // Honeypot chống bot tự động
  const [rsvpPending, setRsvpPending] = useState(false);
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const rsvpPendingRef = useRef(false);

  // Guestbook & Personalization state (?to=... or ?guest=...)
  const [guestNameParam, setGuestNameParam] = useState<string>("");
  const [guestTableParam, setGuestTableParam] = useState<string>("");
  const [isShareGuestModalOpen, setIsShareGuestModalOpen] = useState(false);
  const [customGuestInput, setCustomGuestInput] = useState("");
  const [copiedGuestLink, setCopiedGuestLink] = useState(false);

  const [guestName, setGuestName] = useState("");
  const [guestWish, setGuestWish] = useState("");
  const [wishBotTrap, setWishBotTrap] = useState(""); // Honeypot chống bot tự động
  const [wishPending, setWishPending] = useState(false);
  const [wishError, setWishError] = useState<string | null>(null);
  const wishPendingRef = useRef(false);
  const [copiedBank, setCopiedBank] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Adaptive particle density for mobile vs desktop
  const [ambientDensity, setAmbientDensity] = useState(12);
  useEffect(() => {
    const updateDensity = () => {
      setAmbientDensity(typeof window !== "undefined" && window.innerWidth < 640 ? 12 : 26);
    };
    updateDensity();
    window.addEventListener("resize", updateDensity);
    return () => window.removeEventListener("resize", updateDensity);
  }, []);

  // Read guest name from query parameters
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const guest =
        sp.get("to") ||
        sp.get("guest") ||
        sp.get("khach") ||
        sp.get("k") ||
        "";
      const table = sp.get("table") || sp.get("ban") || "";
      if (guest) {
        setGuestNameParam(guest);
        setRsvpName(guest);
        setGuestName(guest);
        setCustomGuestInput(guest);
      }
      if (table) {
        setGuestTableParam(table);
      }
    }
  }, []);

  const handleSendRsvp = async (e: React.FormEvent) => {
    e.preventDefault();
    // Chống bot spam nếu honeypot bị điền
    if (rsvpBotTrap) {
      setRsvpSubmitted(true);
      return;
    }
    if (!card || !rsvpName.trim() || !rsvpPhone.trim() || rsvpPendingRef.current) return;
    rsvpPendingRef.current = true;
    setRsvpPending(true);
    setRsvpError(null);
    try {
    const newRsvp = await addRsvp(card.id, {
      name: rsvpName.trim(),
      phone: rsvpPhone.trim(),
      attending: rsvpAttending === "yes",
      guests: rsvpAttending === "yes" ? rsvpGuestsCount : 0,
      note: rsvpNote.trim(),
    });
    setRsvpSubmitted(true);
    if (sfxEnabled) {
      weddingSounds.playCelebration();
    }
    setCard((prev) => {
      if (!prev || prev.id !== card.id) return prev;
      return {
        ...prev,
        rsvps: [newRsvp, ...(prev.rsvps?.filter((r) => r.id !== newRsvp.id) || [])],
      };
    });
    } catch (error) {
      setRsvpError(error instanceof Error ? error.message : "Không thể gửi xác nhận. Vui lòng thử lại.");
    } finally {
      rsvpPendingRef.current = false;
      setRsvpPending(false);
    }
  };

  const handleSendWish = async (e: React.FormEvent) => {
    e.preventDefault();
    // Chống bot spam nếu honeypot bị điền
    if (wishBotTrap) {
      setGuestName("");
      setGuestWish("");
      return;
    }
    if (!card || !guestName.trim() || !guestWish.trim() || wishPendingRef.current) return;
    wishPendingRef.current = true;
    setWishPending(true);
    setWishError(null);
    try {
    const newWish = await addWish(card.id, guestName.trim(), guestWish.trim());
    if (sfxEnabled) {
      weddingSounds.playCelebration();
      weddingSounds.playHeartPop();
    }
    setGuestName("");
    setGuestWish("");
    setCard((prev) => {
      if (!prev || prev.id !== card.id) return prev;
      return {
        ...prev,
        wishes: [newWish, ...(prev.wishes?.filter((w) => w.id !== newWish.id) || [])],
      };
    });
    } catch (error) {
      setWishError(error instanceof Error ? error.message : "Không thể gửi lời chúc. Vui lòng thử lại.");
    } finally {
      wishPendingRef.current = false;
      setWishPending(false);
    }
  };

  const copyToClipboard = (text: string, type: string) => {
    navigator.clipboard?.writeText(text);
    if (sfxEnabled) {
      weddingSounds.playSoftClick();
    }
    if (type === "link") {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopiedBank(type);
      setTimeout(() => setCopiedBank(null), 2000);
    }
  };

  const getVietQrUrl = (bankName?: string, accountNumber?: string, name?: string, customQr?: string): string => {
    if (
      customQr &&
      customQr.startsWith("http") &&
      !customQr.includes("api.qrserver.com") &&
      !customQr.includes("cdn-resource.zenlove.me") &&
      !customQr.includes("mikobhai9dem4blb")
    ) {
      return customQr;
    }
    if (accountNumber) {
      return generateVietQrUrl(bankName, accountNumber, name, undefined, `Mung cuoi ${name || ""}`);
    }
    return "";
  };

  if (!card) {
    if (isNotFound) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#511419] text-amber-100 p-6">
          <div className="text-center max-w-md space-y-4 bg-black/40 backdrop-blur-md p-8 rounded-3xl border border-amber-300/20 shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-400/30 flex items-center justify-center mx-auto text-amber-300 text-2xl">
              💌
            </div>
            <h1 className="text-xl font-bold font-serif text-amber-200">Không tìm thấy thiệp cưới</h1>
            <p className="text-xs text-amber-100/70 leading-relaxed">
              Đường dẫn thiệp cưới này không tồn tại hoặc vừa được cập nhật. Bạn có thể kiểm tra lại liên kết hoặc khám phá các mẫu thiệp cưới phong cách tại ZenLove.
            </p>
            <div className="flex gap-3 justify-center pt-2">
              <Link
                href="/templates"
                className="px-4 py-2 bg-zen-primary hover:bg-[#d93849] text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-zen-primary/20"
              >
                Xem các mẫu thiệp
              </Link>
              <Link
                href="/"
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-xl transition-all border border-white/20"
              >
                Trang chủ
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#511419] text-amber-100">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-2 border-amber-300 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-xs uppercase tracking-widest font-semibold">Đang mở thiệp cưới...</p>
        </div>
      </div>
    );
  }

  const { groom: displayGroom, bride: displayBride } = extractNamesFromNodes(activeNodes || card.nodes, card);
  const groomName = card.groom.name && card.groom.name !== "Chú Rể" ? card.groom.name : displayGroom;
  const brideName =
    card.bride.name && card.bride.name !== "Cô Dâu" && card.bride.name !== "amp;" && card.bride.name !== "amp"
      ? card.bride.name
      : displayBride;

  // Clean bank display names (avoid "(BẢN NHÁP)" or generic words from template placeholders)
  const cleanDisplayName = (name?: string, fallback: string = "") => {
    if (!name) return fallback;
    const lower = name.toLowerCase();
    if (
      lower.includes("bản nháp") ||
      lower.includes("chạm để mở thiệp") ||
      lower.includes("chạm để") ||
      lower.includes("mẫu thiệp") ||
      lower.includes("khách hàng")
    ) {
      return fallback;
    }
    return name;
  };

  const groomBankOwner =
    card.groom.accountName || cleanDisplayName(card.groom.name) || cleanDisplayName(groomName) || "CHÚ RỂ";
  const brideBankOwner =
    card.bride.accountName || cleanDisplayName(card.bride.name) || cleanDisplayName(brideName) || "CÔ DÂU";

  // Selected Style Variants from card.fixedModuleStyles
  const styles = card.fixedModuleStyles || {};
  const calendarStyle = styles.calendar || "classic-cream";
  const eventsStyle = styles.events || "timeline-cards";
  const albumStyle = styles.album || "grid-modern";
  const rsvpStyle = styles.rsvp || "clean-rounded";
  const giftBoxStyle = styles.giftBox || "dual-bank-cards";
  const wishesStyle = styles.wishes || "stream-bubble";

  const hasCanvasCalendarNode = Boolean(
    activeNodes &&
    Object.values(activeNodes).some(
      (n: any) => n.type?.resolvedName === "CalendarBoxV2" || n.type?.resolvedName === "CountdownBoxV2"
    )
  );
  const publishedMusicUrl = card.musicUrl ?? "https://cdn-resource.zenlove.me/mp3/thien-duong-voi-nguoi-thuong-diep-khuc-1787814882783-b1a24msg.mp3";

  return (
    <div
      className="zenlove-card-light-lock min-h-screen bg-[#f3efe6] flex flex-col items-center justify-start relative text-gray-800 selection:bg-rose-100 selection:text-zen-primary"
      style={{ colorScheme: "only light", forcedColorAdjust: "none" }}
    >
      {/* Background Wedding Audio with automatic failover */}
      {publishedMusicUrl && <audio
        ref={audioRef}
        src={publishedMusicUrl}
        loop
        preload="auto"
        onError={() => {
          if (audioRef.current && !audioRef.current.src.includes("mixkit.co")) {
            audioRef.current.src = "https://assets.mixkit.co/music/preview/mixkit-wedding-waltz-237.mp3";
            if (isPlayingAudio) audioRef.current.play().catch(() => {});
          }
        }}
      />}

      {/* Universal Ambient Canvas Engine (Petals / Sparkles / Hearts / Confetti / 14 Rich Effects) */}
      <FallingPetals
        density={card?.effectConfig?.density ?? ambientDensity}
        speed={card?.effectConfig?.speed}
        size={card?.effectConfig?.size}
        opacity={card?.effectConfig?.opacity}
        direction={card?.effectConfig?.direction}
        active={petalsEnabled}
        effectType={ambientEffect}
      />

      {/* Cinematic Motion Graphics Overlay (Touch Sparkles, Light Leaks & Lens Flares) */}
      <CinematicEffectsOverlay
        enableTouchSparkles={card?.cinematicFx?.touchSparkles ?? true}
        enableLightLeaks={card?.cinematicFx?.lightLeaks ?? true}
        enableAmbientDust={card?.cinematicFx?.ambientDust ?? true}
        intensity={card?.cinematicFx?.intensity ?? "normal"}
        colorScheme={card?.cinematicFx?.colorScheme ?? "gold"}
      />

      {/* Floating Vinyl Record Audio Player + SFX & Petals Toggle (Right) */}
      <div className="fixed top-3 right-3 sm:top-4 sm:right-4 z-40 flex items-center gap-1.5 sm:gap-2 select-none">
        {/* Interactive Sound Effects (SFX) Toggle */}
        <button
          type="button"
          onClick={toggleSfx}
          className={`p-1.5 sm:p-2 rounded-full backdrop-blur-md border shadow-md transition-all ${
            sfxEnabled
              ? "bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100 shadow-amber-900/10"
              : "bg-white/80 text-gray-400 border-gray-200 hover:bg-white"
          }`}
          title={sfxEnabled ? "Tắt âm thanh tương tác (SFX)" : "Bật âm thanh tương tác (SFX)"}
        >
          {sfxEnabled ? <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
        </button>

        {/* Universal Ambient Particle Switcher Button */}
        <button
          type="button"
          onClick={cycleAmbientEffect}
          className={`p-1.5 sm:p-2 rounded-full backdrop-blur-md border shadow-md transition-all ${
            petalsEnabled
              ? "bg-rose-50 text-rose-600 border-rose-300 hover:bg-rose-100 shadow-rose-900/10"
              : "bg-white/80 text-gray-400 border-gray-200 hover:bg-white"
          }`}
          title={
            petalsEnabled
              ? `Hiệu ứng: ${
                  EFFECTS_CATALOG.find((e) => e.id === ambientEffect)?.name || ambientEffect
                } (Chạm để đổi kiểu)`
              : "Bật hiệu ứng hạt rơi"
          }
        >
          <Sparkles className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${petalsEnabled ? "animate-spin" : ""}`} />
        </button>

        {/* Vinyl Record Player Card */}
        {publishedMusicUrl && <div
          onClick={toggleAudio}
          className="bg-white/90 backdrop-blur-md p-1 sm:pl-1.5 sm:pr-3 sm:py-1.5 rounded-full border border-amber-900/15 shadow-md flex items-center gap-2 cursor-pointer hover:bg-white transition-all group select-none relative"
          title={isPlayingAudio ? "Bấm để tạm dừng nhạc" : "Bấm để phát nhạc"}
        >
          {/* Spinning Vinyl Record Disk */}
          <div className="relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center">
            <div
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#111111] border border-amber-500/40 shadow-xs flex items-center justify-center transition-all ${
                isPlayingAudio ? "animate-vinyl-spin" : ""
              }`}
              style={{
                backgroundImage:
                  "radial-gradient(circle, #2a2a2a 1px, transparent 1px), radial-gradient(circle, #2a2a2a 1px, #141414 1px)",
                backgroundSize: "6px 6px, 100% 100%",
              }}
            >
              {/* Center Album Label */}
              <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-gradient-to-br from-amber-400 to-amber-700 border border-white flex items-center justify-center">
                <div className="w-1 h-1 rounded-full bg-black"></div>
              </div>
            </div>

            {/* Tonearm needle indicator */}
            <div
              className={`absolute top-0 -right-0.5 w-1 h-3.5 sm:h-4 bg-amber-400 origin-top rounded-full shadow-xs transition-transform duration-500 ${
                isPlayingAudio ? "rotate-25" : "-rotate-45 opacity-60"
              }`}
            />
          </div>

          {/* Dancing Equalizer Bars + Title (Ẩn text trên mobile để chống tràn đè) */}
          <div className="hidden sm:flex flex-col min-w-0 pr-1">
            <span className="text-[11px] font-bold text-gray-800 truncate max-w-[100px] leading-tight">
              {isPlayingAudio ? (card.musicTitle || "Nhạc cưới") : "Phát nhạc"}
            </span>
            <div className="flex items-end gap-0.5 h-3 mt-0.5">
              <span className={`w-0.5 rounded-full bg-rose-500 ${isPlayingAudio ? "animate-eq-1" : "h-1"}`} />
              <span className={`w-0.5 rounded-full bg-amber-500 ${isPlayingAudio ? "animate-eq-2" : "h-2"}`} />
              <span className={`w-0.5 rounded-full bg-rose-500 ${isPlayingAudio ? "animate-eq-3" : "h-1"}`} />
              <span className={`w-0.5 rounded-full bg-amber-500 ${isPlayingAudio ? "animate-eq-4" : "h-2"}`} />
            </div>
          </div>

          {/* Musical Notes Floating when playing */}
          {isPlayingAudio && (
            <>
              <span className="absolute -top-3 right-1 text-rose-500 font-bold text-xs animate-bounce pointer-events-none">♪</span>
              <span className="absolute -top-5 right-5 text-amber-500 font-bold text-sm animate-pulse pointer-events-none">♫</span>
            </>
          )}
        </div>}
      </div>

      {/* Top Floating Buttons (Home + Personalized Guest Link Generator - Left) */}
      <div className="fixed top-3 left-3 sm:top-4 sm:left-4 z-40 flex items-center gap-2 select-none">
        <Link
          href="/"
          className="p-1.5 sm:px-3 sm:py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-gray-200 shadow-md flex items-center gap-1.5 text-xs font-bold text-gray-800 hover:text-zen-primary transition-all hover:scale-105"
          title="Về trang chủ ZenLove"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-zen-primary shrink-0"></span>
          <span className="hidden sm:inline">ZenLove</span>
        </Link>
        <button
          type="button"
          onClick={() => {
            setCustomGuestInput(guestNameParam || "");
            setIsShareGuestModalOpen(true);
          }}
          className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-md items-center gap-1.5 text-xs font-bold transition-all hover:scale-105 active:scale-95 cursor-pointer"
          title="Tạo link thiệp mời riêng cho từng khách mời"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Mời khách riêng</span>
        </button>
        {/* Nút Chỉnh sửa thiệp cho chủ sở hữu (chỉ hiện trên màn hình lớn) */}
        <Link
          href={`/design-template/${card.id}`}
          className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-stone-900/85 hover:bg-black text-amber-200 border border-amber-400/40 backdrop-blur-md shadow-md items-center gap-1.5 text-xs font-bold transition-all hover:scale-105 active:scale-95"
          title="Chỉnh sửa nội dung thiệp & thông tin sơ đồ tại Studio"
        >
          <Settings className="w-3.5 h-3.5 text-amber-300" />
          <span>Sửa thiệp</span>
        </Link>
      </div>

      {/* ================= LUXURY 3D ENVELOPE MODAL ================= */}
      <LuxuryEnvelopeModal
        isOpen={isEnvelopeOpen}
        isOpening={isEnvelopeOpening}
        onOpen={handleOpenEnvelope}
        guestName={guestNameParam}
        groomName={groomName}
        brideName={brideName}
        weddingDate={card.weddingDate}
        venue={card.events?.[0]?.venue || "Trung tâm tiệc cưới"}
        coverImage={card.coverImage}
        theme={card.envelopeTheme || "cream"}
        customSealSymbol={card.cinematicFx?.sealSymbol}
      />

      {/* ================= MAIN MOBILE INVITATION CONTAINER ================= */}
      <main
        className="zenlove-card-light-lock w-full max-w-[500px] bg-white text-gray-800 shadow-2xl min-h-screen relative flex flex-col overflow-hidden pb-20 sm:pb-28"
        style={{ colorScheme: "only light", forcedColorAdjust: "none" }}
      >
        {/* Personalized Welcome Banner if guest param exists */}
        {guestNameParam && (
          <div className="w-full bg-gradient-to-r from-[#511419] via-[#6d1a21] to-[#511419] text-white py-2.5 px-4 shadow-md flex items-center justify-between text-xs z-30 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-amber-300 text-sm shrink-0">💌</span>
              <span className="truncate">
                Trân trọng kính mời: <strong className="text-amber-300 font-serif text-sm">{guestNameParam}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {guestTableParam && (
                <span className="text-[10px] font-bold text-amber-950 bg-amber-300 px-2 py-0.5 rounded-full shrink-0 flex items-center gap-1 shadow-2xs">
                  <span>🍽️</span>
                  <span>{guestTableParam}</span>
                </span>
              )}
              <span className="text-[10px] uppercase font-bold tracking-widest text-amber-200/90 bg-black/30 px-2 py-0.5 rounded-full shrink-0">
                Khách Quý
              </span>
            </div>
          </div>
        )}
        {card.status === "published" && <GuestCheckInPass key={`${card.id}:${card.slug}`} cardId={card.id} cardSlug={card.slug} />}
        {/* Dynamic Nodes Canvas (Hiển thị đúng 100% bản vẽ tùy biến của người dùng) */}
        {activeNodes && activeNodes["ROOT"] && Object.keys(activeNodes).length > 2 ? (
          <div className="w-full relative z-10">
            <CardNodeRenderer
              nodes={activeNodes}
              groom={card.groom}
              bride={card.bride}
              onOpenGiftQr={() => setIsGiftModalOpen(true)}
              onRsvpSuccess={async (data) => {
                if (!card) return;
                const newRsvp = await addRsvp(card.id, {
                  name: data.name,
                  phone: data.phone || "---",
                  attending: data.attending ?? true,
                  guests: data.attending === false ? 0 : (data.guests ?? 1),
                  note: data.note || "",
                });
                setToastMessage("🎉 Đã gửi xác nhận tham dự thành công!");
                setTimeout(() => setToastMessage(null), 3500);
                setCard((prev) => {
                  if (!prev || prev.id !== card.id) return prev;
                  return {
                    ...prev,
                    rsvps: [newRsvp, ...(prev.rsvps?.filter((r) => r.id !== newRsvp.id) || [])],
                  };
                });
              }}
            />
          </div>
        ) : (
          <>
            {/* Background Architectural Palace Sketch */}
            <div
              className="absolute inset-0 opacity-10 pointer-events-none bg-repeat-y bg-top"
              style={{
                backgroundImage:
                  "url('https://cdn-resource.zenlove.me/resources/background/mldw1mdn28infjta.png')",
                backgroundSize: "100% auto",
              }}
            />

            {/* Top Header */}
            <AnimatedReveal animation="fade-up">
              <div className="pt-8 pb-4 px-6 text-center relative z-10">
                <p className="text-[11px] uppercase tracking-widest text-amber-800 font-bold mb-1">
                  Save The Date
                </p>
                <div className="w-12 h-0.5 bg-amber-700/30 mx-auto mb-4"></div>

                {/* Groom & Bride Typography */}
                <h1 className="text-4xl sm:text-5xl font-great-vibes text-[#511419] font-normal tracking-wide leading-tight drop-shadow-xs">
                  {groomName}
                </h1>
                <div className="my-1 flex items-center justify-center gap-3">
                  <span className="w-8 h-px bg-amber-700/40"></span>
                  <Heart className="w-4 h-4 text-zen-primary fill-zen-primary animate-pulse" />
                  <span className="w-8 h-px bg-amber-700/40"></span>
                </div>
                <h1 className="text-4xl sm:text-5xl font-great-vibes text-[#511419] font-normal tracking-wide leading-tight drop-shadow-xs">
                  {brideName}
                </h1>

                <p className="text-xs text-gray-500 mt-3 font-medium">
                  Ngày trọng đại: <strong className="text-gray-900 font-semibold">{card.weddingDate}</strong>
                </p>
                {card.lunarDate && (
                  <p className="text-[11px] text-gray-400 mt-0.5 italic">
                    ({card.lunarDate})
                  </p>
                )}
              </div>
            </AnimatedReveal>

            {/* Hero Photo with Envelope Framing */}
            <AnimatedReveal animation="zoom-in" delay={100}>
              <div className="px-6 py-2 relative z-10">
                <div className="relative rounded-2xl overflow-hidden shadow-lg border-4 border-white aspect-3/4 bg-gray-100 group shimmer-gold-overlay">
                  <img
                    src={card.coverImage}
                    alt={card.name}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute -top-12 -right-12 w-24 h-24 bg-[#511419] rotate-45 flex items-end justify-center pb-1 text-[10px] text-amber-200 font-bold">
                    WEDDING
                  </div>
                </div>
              </div>
            </AnimatedReveal>

            {/* Romantic Quote */}
            <AnimatedReveal animation="fade-up" delay={150}>
              <div className="px-8 py-6 text-center relative z-10">
                <p className="text-base sm:text-lg text-gray-700 italic font-parisienne leading-relaxed">
                  "{card.story}"
                </p>
              </div>
            </AnimatedReveal>

          </>
        )}

        {/* ================= SAVE THE DATE & COUNTDOWN (Đồng bộ Style Variants) ================= */}
        {card.showCalendar !== false && (
          <div id="calendar-section" className="py-2">
            {/* Countdown Timer */}
            <AnimatedReveal animation="zoom-in" delay={100}>
              <section
                className={`px-6 py-6 mx-4 rounded-2xl border shadow-xs relative z-10 text-center transition-all ${
                  calendarStyle === "luxury-gold"
                    ? "bg-gradient-to-b from-[#1a120b] via-[#2a1d13] to-[#1a120b] border-amber-500/40 text-amber-200 shadow-xl"
                    : calendarStyle === "traditional-red"
                    ? "bg-gradient-to-b from-[#8b0000] to-[#700000] border-2 border-amber-400/40 text-amber-100 shadow-xl"
                    : calendarStyle === "modern-minimal"
                    ? "bg-white border-gray-200 text-gray-900"
                    : "bg-gradient-to-b from-[#fbf6f0] to-white border-amber-900/10 text-gray-800"
                }`}
              >
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-3 ${
                    calendarStyle === "luxury-gold"
                      ? "text-amber-300"
                      : calendarStyle === "traditional-red"
                      ? "text-amber-200"
                      : calendarStyle === "modern-minimal"
                      ? "text-gray-600"
                      : "text-amber-800"
                  }`}
                >
                  {calendarStyle === "traditional-red"
                    ? "囍 Đếm ngược ngày thành hôn 囍"
                    : "Đếm ngược ngày chung đôi"}
                </h3>
                <div className="grid grid-cols-4 gap-2" suppressHydrationWarning>
                  {[
                    { val: timeLeft.days, label: "Ngày" },
                    { val: timeLeft.hours, label: "Giờ" },
                    { val: timeLeft.minutes, label: "Phút" },
                    { val: timeLeft.seconds, label: "Giây" },
                  ].map((t, idx) => (
                    <div
                      key={idx}
                      suppressHydrationWarning
                      className={`rounded-xl py-2 px-1 border flex flex-col items-center shadow-2xs transition-all ${
                        calendarStyle === "luxury-gold"
                          ? "bg-[#160d07] border-amber-500/40 text-amber-300"
                          : calendarStyle === "traditional-red"
                          ? "bg-[#7d0000] border-amber-300/40 text-amber-200"
                          : calendarStyle === "modern-minimal"
                          ? "bg-white border-gray-300 text-black font-mono"
                          : "bg-white border-gray-100 text-[#511419]"
                      }`}
                    >
                      <span
                        suppressHydrationWarning
                        className={`text-xl sm:text-2xl font-bold ${
                          calendarStyle === "modern-minimal" ? "font-mono" : "font-cormorant"
                        }`}
                      >
                        {String(t.val).padStart(2, "0")}
                      </span>
                      <span className="text-[10px] uppercase font-semibold opacity-75">
                        {t.label}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </AnimatedReveal>

            {/* Save The Date Calendar with Add-to-Calendar */}
            <AnimatedReveal animation="fade-up" delay={120}>
              <section className="px-4 py-1">
                <WeddingCalendarCard
                  weddingDate={card.weddingDate}
                  weddingTime={card.weddingTime}
                  title={card.name}
                  venue={card.events?.[0]?.venue || "Trung tâm tiệc cưới"}
                  themeStyle={
                    calendarStyle === "luxury-gold"
                      ? "luxury"
                      : calendarStyle === "traditional-red"
                      ? "traditional"
                      : "default"
                  }
                />
              </section>
            </AnimatedReveal>
          </div>
        )}

        {/* ================= EVENT SCHEDULE & MAP (Chương trình hôn lễ & Sơ đồ chỉ đường) ================= */}
        {card.showEvents !== false && card.events && card.events.length > 0 && (
          <AnimatedReveal animation="fade-up" delay={120}>
            <section
              id="events-section"
              className={`px-6 py-8 relative z-10 space-y-6 border-t ${
                eventsStyle === "traditional-red"
                  ? "bg-gradient-to-b from-[#8b0000]/10 via-white to-[#8b0000]/5 border-rose-200"
                  : eventsStyle === "vertical-timeline"
                  ? "bg-gradient-to-b from-[#faf7f2] to-white border-amber-900/10"
                  : "bg-white border-amber-900/10"
              }`}
            >
              <div className="text-center">
                <span className="text-[10px] font-bold text-amber-800 uppercase tracking-widest">
                  Thông Tin Hôn Lễ & Sơ Đồ
                </span>
                <h2 className="text-2xl font-cinzel font-bold text-[#511419] tracking-wider mt-1">
                  Chương Trình Hôn Lễ
                </h2>
                <div className="w-10 h-0.5 bg-amber-700/40 mx-auto mt-2"></div>
              </div>

              {/* DẠNG 1: TIMELINE DỌC (vertical-timeline) */}
              {eventsStyle === "vertical-timeline" ? (
                <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-gradient-to-b before:from-rose-500 before:via-amber-400 before:to-rose-600">
                  {card.events.map((evt, idx) => (
                    <div key={evt.id || idx} className="relative group/step">
                      <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-rose-600 border-2 border-white shadow-sm ring-2 ring-rose-200 animate-pulse" />
                      <div className="bg-white rounded-xl border border-rose-100 p-4 shadow-xs">
                        <span className="text-xs font-bold text-rose-700 uppercase flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{evt.time}</span>
                        </span>
                        <h4 className="font-bold text-gray-900 text-base mt-1">{evt.title}</h4>
                        <p className="text-xs text-amber-900 font-semibold mt-0.5">{evt.venue}</p>
                        {evt.address && (
                          <div className="mt-1 flex items-start gap-1.5 text-xs text-gray-600">
                            <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" />
                            <span>{evt.address}</span>
                          </div>
                        )}
                        {evt.mapUrl && (
                          <a
                            href={evt.mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              if (sfxEnabled) weddingSounds.playSoftClick();
                            }}
                            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-50 text-zen-primary hover:bg-rose-100 border border-rose-200/60 text-xs font-bold transition-all shadow-2xs hover:scale-105 active:scale-95"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>Chỉ đường Google Maps ↗</span>
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* DẠNG 2 & 3: THẺ CARD ĐỘC LẬP HOẶC THIỆP HỒNG TRUYỀN THỐNG */
                <div className="space-y-4">
                  {card.events.map((evt, idx) => (
                    <div
                      key={evt.id || `evt-${idx}`}
                      className={`rounded-2xl border p-5 shadow-xs relative overflow-hidden transition-all ${
                        eventsStyle === "traditional-red"
                          ? "bg-[#fffaf7] border-rose-300 shadow-rose-900/5"
                          : "bg-[#fbf9f5] border-amber-900/15"
                      }`}
                    >
                      <div className="flex items-center gap-2 text-zen-primary text-xs font-bold uppercase tracking-wider mb-2">
                        <Clock className="w-4 h-4" />
                        <span>{evt.time}</span>
                      </div>
                      <h4 className="font-bold text-gray-900 text-base">
                        {evt.title}
                      </h4>
                      <div className="mt-1 text-xs font-semibold text-amber-900">
                        {evt.venue}
                      </div>
                      {evt.address && (
                        <div className="mt-1 flex items-start gap-2 text-xs text-gray-600">
                          <MapPin className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
                          <span>{evt.address}</span>
                        </div>
                      )}
                      {evt.mapUrl && (
                        <a
                          href={evt.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (sfxEnabled) weddingSounds.playSoftClick();
                          }}
                          className="mt-3.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-rose-50 text-zen-primary hover:bg-rose-100 border border-rose-200/60 text-xs font-bold transition-all shadow-2xs hover:scale-105 active:scale-95"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Chỉ đường Google Maps ↗</span>
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </AnimatedReveal>
        )}

        {/* ================= LOVE STORY TIMELINE ================= */}
        {card.showLoveStory !== false && (
          <AnimatedReveal animation="fade-up" delay={130}>
            <section id="love-story-section" className="bg-[#fcfaf7] border-t border-amber-900/10 py-6">
              <LoveStoryTimeline items={card.loveStory} />
            </section>
          </AnimatedReveal>
        )}

        {/* ================= WEDDING PHOTO GALLERY (Album ảnh cưới) ================= */}
        {card.showAlbum !== false && galleryPhotos.length > 0 && (
          <AnimatedReveal animation="fade-up" delay={100}>
            <section id="album-section" className="px-6 py-8 relative z-10 bg-white border-t border-amber-900/10">
              <div className="text-center mb-6">
                <span className="text-[10px] font-bold text-amber-800 uppercase tracking-widest">
                  Khoảnh Khắc Ngọt Ngào
                </span>
                <h2 className="text-2xl font-cormorant font-bold text-[#511419] mt-1">
                  Album Ảnh Cưới
                </h2>
                <p className="text-xs text-gray-500 mt-1 max-w-xs mx-auto">
                  Chạm vào bất kỳ ảnh nào để phóng to và cùng chúng mình ngắm nhìn những khoảnh khắc hạnh phúc nhất.
                </p>
              </div>

              {/* Photo Display by Album Style */}
              {albumStyle === "polaroid-scrapbook" ? (
                <div className="pt-2">
                  <PolaroidGallery
                    photos={galleryPhotos}
                    onPhotoClick={(idx) => {
                      if (sfxEnabled) weddingSounds.playSoftClick();
                      setLightboxIndex(idx);
                    }}
                  />
                </div>
              ) : albumStyle === "masonry-chic" ? (
                <div className="columns-2 gap-3 space-y-3">
                  {galleryPhotos.map((photoUrl, idx) => (
                    <div
                      key={idx}
                      onClick={() => {
                        if (sfxEnabled) weddingSounds.playSoftClick();
                        setLightboxIndex(idx);
                      }}
                      className="group relative overflow-hidden rounded-2xl cursor-pointer shadow-2xs border border-gray-100 hover:shadow-lg transition-all duration-300 break-inside-avoid"
                    >
                      <img
                        src={photoUrl}
                        alt={`Ảnh cưới ${idx + 1}`}
                        className="w-full object-cover group-hover:scale-105 transition-transform duration-500 rounded-2xl"
                        onError={(e) => {
                          (e.target as HTMLElement).setAttribute(
                            "src",
                            "https://images.unsplash.com/photo-1519741497674-611481863552?q=80&w=800&auto=format&fit=crop"
                          );
                        }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3 rounded-2xl">
                        <span className="text-[11px] font-medium text-white flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>Xem ảnh #{idx + 1}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* grid-modern (Mặc định) */
                <div className="grid grid-cols-2 gap-3">
                  {galleryPhotos.map((photoUrl, idx) => (
                    <div
                      key={idx}
                      onClick={() => {
                        if (sfxEnabled) weddingSounds.playSoftClick();
                        setLightboxIndex(idx);
                      }}
                      className={`group relative overflow-hidden rounded-2xl cursor-pointer shadow-2xs border border-gray-100 hover:shadow-lg transition-all duration-300 ${
                        idx === 0 ? "col-span-2 aspect-[16/9]" : "aspect-[4/5]"
                      }`}
                    >
                      <img
                        src={photoUrl}
                        alt={`Ảnh cưới ${idx + 1}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        onError={(e) => {
                          (e.target as HTMLElement).setAttribute(
                            "src",
                            "https://images.unsplash.com/photo-1519741497674-611481863552?q=80&w=800&auto=format&fit=crop"
                          );
                        }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3">
                        <span className="text-[11px] font-medium text-white flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>Xem ảnh lớn #{idx + 1}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </AnimatedReveal>
        )}

        {/* ================= GUEST PHOTO WALL (KHOẢNH KHẮC TỪ KHÁCH MỜI) ================= */}
        <AnimatedReveal animation="fade-up">
          <GuestPhotoWall slug={slug} initialGuestName={guestNameParam} />
        </AnimatedReveal>

        {/* ================= RSVP FORM (Xác nhận tham dự) ================= */}
        {card.showRsvp !== false && (
          <AnimatedReveal animation="reveal" delay={100}>
            <section
              id="rsvp-section"
              className={`px-6 py-8 relative z-10 border-y transition-all ${
                rsvpStyle === "red-velvet"
                  ? "bg-gradient-to-b from-[#380211] via-[#4d0418] to-[#26010b] text-white border-amber-400/30"
                  : "bg-[#faf7f2] border-amber-900/10 text-gray-800"
              }`}
            >
              <div className="text-center mb-6">
                <span
                  className={`text-[10px] font-bold uppercase tracking-widest ${
                    rsvpStyle === "red-velvet" ? "text-amber-300" : "text-amber-800"
                  }`}
                >
                  Xác Nhận Tham Dự
                </span>
                <h2
                  className={`text-2xl font-cormorant font-bold mt-1 ${
                    rsvpStyle === "red-velvet" ? "text-white" : "text-[#511419]"
                  }`}
                >
                  Lời Hẹn Chung Vui
                </h2>
                <p
                  className={`text-xs mt-1 max-w-xs mx-auto ${
                    rsvpStyle === "red-velvet" ? "text-amber-200/80" : "text-gray-500"
                  }`}
                >
                  Sự hiện diện của bạn là niềm hạnh phúc lớn nhất của chúng mình!
                </p>
              </div>

              {rsvpSubmitted ? (
                <div
                  className={`rounded-2xl p-6 text-center border shadow-xs animate-scale-in ${
                    rsvpStyle === "red-velvet"
                      ? "bg-[#450719] border-amber-400/40 text-white"
                      : "bg-white border-emerald-200"
                  }`}
                >
                  <CheckCircle className={`w-12 h-12 mx-auto mb-2 ${rsvpStyle === "red-velvet" ? "text-amber-400" : "text-emerald-500"}`} />
                  <h4 className="font-bold text-sm">
                    Đã gửi xác nhận thành công!
                  </h4>
                  <p className={`text-xs mt-1 ${rsvpStyle === "red-velvet" ? "text-amber-200/80" : "text-gray-500"}`}>
                    Cảm ơn bạn đã phản hồi. Hẹn gặp bạn trong ngày hạnh phúc của chúng mình nhé!
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRsvpSubmitted(false);
                      if (sfxEnabled) weddingSounds.playSoftClick();
                    }}
                    className={`mt-3 text-xs font-semibold hover:underline ${rsvpStyle === "red-velvet" ? "text-amber-300" : "text-zen-primary"}`}
                  >
                    Gửi lại thông tin khác
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSendRsvp}
                  className={`rounded-2xl p-5 shadow-xs border space-y-3.5 transition-all ${
                    rsvpStyle === "red-velvet"
                      ? "bg-[#450719]/90 border-amber-400/30 text-white shadow-xl"
                      : "bg-white border-gray-100 text-gray-700"
                  }`}
                >
                  {/* Anti-bot Honeypot field (hidden from genuine users) */}
                  <input
                    type="text"
                    name="b_field_trap"
                    value={rsvpBotTrap}
                    onChange={(e) => setRsvpBotTrap(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="hidden opacity-0 absolute -z-10 pointer-events-none"
                    style={{ position: "absolute", left: "-9999px" }}
                  />
                  <div>
                    <label
                      className={`block text-xs font-semibold mb-1 ${
                        rsvpStyle === "red-velvet" ? "text-amber-200" : "text-gray-700"
                      }`}
                    >
                      Họ và tên của bạn:
                    </label>
                    <div className="relative">
                      <User className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${rsvpStyle === "red-velvet" ? "text-amber-300/70" : "text-gray-400"}`} />
                      <input
                        type="text"
                        required
                        placeholder="Nhập tên của bạn..."
                        value={rsvpName}
                        onChange={(e) => setRsvpName(e.target.value)}
                        className={`w-full pl-9 pr-3 py-2 text-xs rounded-xl border focus:outline-none ${
                          rsvpStyle === "red-velvet"
                            ? "bg-[#2b030e] border-amber-400/30 text-white placeholder-amber-200/40 focus:border-amber-400"
                            : "border-gray-200 focus:border-zen-primary bg-white text-gray-800"
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      className={`block text-xs font-semibold mb-1 ${
                        rsvpStyle === "red-velvet" ? "text-amber-200" : "text-gray-700"
                      }`}
                    >
                      Số điện thoại:
                    </label>
                    <div className="relative">
                      <Phone className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${rsvpStyle === "red-velvet" ? "text-amber-300/70" : "text-gray-400"}`} />
                      <input
                        type="tel"
                        required
                        placeholder="0912..."
                        value={rsvpPhone}
                        onChange={(e) => setRsvpPhone(e.target.value)}
                        className={`w-full pl-9 pr-3 py-2 text-xs rounded-xl border focus:outline-none ${
                          rsvpStyle === "red-velvet"
                            ? "bg-[#2b030e] border-amber-400/30 text-white placeholder-amber-200/40 focus:border-amber-400"
                            : "border-gray-200 focus:border-zen-primary bg-white text-gray-800"
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      className={`block text-xs font-semibold mb-1 ${
                        rsvpStyle === "red-velvet" ? "text-amber-200" : "text-gray-700"
                      }`}
                    >
                      Bạn sẽ tham dự chứ?
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRsvpAttending("yes");
                          if (sfxEnabled) weddingSounds.playSoftClick();
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                          rsvpAttending === "yes"
                            ? rsvpStyle === "red-velvet"
                              ? "border-amber-400 bg-amber-400/25 text-amber-300 font-bold shadow-xs"
                              : "border-zen-primary bg-rose-50 text-zen-primary"
                            : rsvpStyle === "red-velvet"
                            ? "border-amber-900/40 bg-black/30 text-amber-100/60 hover:bg-black/40"
                            : "border-gray-200 text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        🎉 Chắc chắn rồi!
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRsvpAttending("no");
                          if (sfxEnabled) weddingSounds.playSoftClick();
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-medium transition-all ${
                          rsvpAttending === "no"
                            ? rsvpStyle === "red-velvet"
                              ? "border-amber-400 bg-amber-400/25 text-amber-300 font-bold"
                              : "border-gray-400 bg-gray-100 text-gray-800"
                            : rsvpStyle === "red-velvet"
                            ? "border-amber-900/40 bg-black/30 text-amber-100/60 hover:bg-black/40"
                            : "border-gray-200 text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        💌 Tiếc quá bận rồi
                      </button>
                    </div>
                  </div>

                  {rsvpAttending === "yes" && (
                    <div>
                      <label
                        className={`block text-xs font-semibold mb-1 ${
                          rsvpStyle === "red-velvet" ? "text-amber-200" : "text-gray-700"
                        }`}
                      >
                        Số người cùng tham dự:
                      </label>
                      <div className="flex items-center gap-2">
                        {[1, 2, 3, 4].map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() => {
                              setRsvpGuestsCount(num);
                              if (sfxEnabled) weddingSounds.playSoftClick();
                            }}
                            className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                              rsvpGuestsCount === num
                                ? rsvpStyle === "red-velvet"
                                  ? "border-amber-400 bg-amber-400/30 text-amber-300 font-bold"
                                  : "border-zen-primary bg-rose-50 text-zen-primary font-bold"
                                : rsvpStyle === "red-velvet"
                                ? "border-amber-900/40 bg-black/20 text-amber-100/60 hover:bg-black/30"
                                : "border-gray-200 text-gray-600 hover:bg-gray-50"
                            }`}
                          >
                            {num} người
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={rsvpPending}
                    className={`w-full py-2.5 rounded-xl text-xs font-bold shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] ${
                      rsvpStyle === "red-velvet"
                        ? "bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-[#4c0519] font-bold shadow-amber-950/40"
                        : "bg-zen-primary hover:bg-[#d93849] text-white"
                    }`}
                  >
                    <span>{rsvpPending ? "Đang gửi..." : "Xác nhận tham dự"}</span>
                    <Send className="w-3.5 h-3.5" />
                  </button>
                  {rsvpError && <p role="alert" className="text-xs text-red-600">{rsvpError}</p>}
                </form>
              )}
            </section>
          </AnimatedReveal>
        )}

        {/* ================= BANKING GIFT QR BOX (Hộp mừng cưới online) ================= */}
        {card.showGiftBox !== false && (Boolean(card.groom.accountNumber) || Boolean(card.bride.accountNumber)) && (
          <AnimatedReveal animation="fade-up" delay={150}>
            <section
              id="gift-section"
              className={`px-6 py-8 relative z-10 transition-colors ${
                giftBoxStyle === "red-envelope"
                  ? "bg-gradient-to-b from-[#8b0000] via-[#a11212] to-[#700000] text-amber-100"
                  : giftBoxStyle === "luxury-gold"
                  ? "bg-gradient-to-b from-[#18181b] via-[#27272a] to-[#09090b] text-amber-200"
                  : "bg-transparent"
              }`}
            >
              <div className="text-center mb-6">
                <span
                  className={`text-[10px] font-bold uppercase tracking-widest ${
                    giftBoxStyle === "red-envelope" || giftBoxStyle === "luxury-gold"
                      ? "text-amber-300"
                      : "text-amber-800"
                  }`}
                >
                  {giftBoxStyle === "red-envelope" ? "囍 Bao Lì Xì Mừng Cưới 囍" : "Hộp Mừng Cưới Online"}
                </span>
                <h2
                  className={`text-2xl font-cormorant font-bold mt-1 ${
                    giftBoxStyle === "red-envelope"
                      ? "text-white"
                      : giftBoxStyle === "luxury-gold"
                      ? "text-amber-100"
                      : "text-[#511419]"
                  }`}
                >
                  Gửi Quà Mừng Cưới
                </h2>
                <p
                  className={`text-xs mt-1 max-w-xs mx-auto ${
                    giftBoxStyle === "red-envelope"
                      ? "text-amber-200/80"
                      : giftBoxStyle === "luxury-gold"
                      ? "text-amber-300/70"
                      : "text-gray-500"
                  }`}
                >
                  Dành cho bạn bè, người thân ở xa muốn gửi lời chúc và món quà mừng đến đôi uyên ương.
                </p>
              </div>

              <div className="space-y-4">
                {/* Chú rể */}
                {card.groom.accountNumber && (
                  <div
                    className={`rounded-2xl p-4 shadow-xs flex items-center gap-4 transition-all ${
                      giftBoxStyle === "red-envelope"
                        ? "bg-[#6b0b0b] border border-amber-400/40 text-white shadow-lg"
                        : giftBoxStyle === "luxury-gold"
                        ? "bg-[#1c1917] border border-amber-500/40 text-amber-200 shadow-xl"
                        : "bg-white rounded-2xl border border-gray-200"
                    }`}
                  >
                    <div className="w-20 h-20 bg-white rounded-xl overflow-hidden shrink-0 border border-amber-900/10 p-1 flex items-center justify-center shadow-xs">
                      <img
                        src={getVietQrUrl(card.groom.bankName, card.groom.accountNumber, groomBankOwner, card.groom.qrCode)}
                        alt={`QR ${groomBankOwner}`}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-[11px] font-bold uppercase ${
                          giftBoxStyle === "red-envelope" || giftBoxStyle === "luxury-gold"
                            ? "text-amber-300"
                            : "text-gray-400"
                        }`}
                      >
                        Mừng Chú Rể {groomBankOwner && groomBankOwner !== "CHÚ RỂ" ? `(${groomBankOwner})` : ""}
                      </p>
                      <p
                        className={`text-xs font-bold mt-0.5 truncate ${
                          giftBoxStyle === "red-envelope" || giftBoxStyle === "luxury-gold"
                            ? "text-white"
                            : "text-gray-800"
                        }`}
                      >
                        {card.groom.bankName || "MB BANK"} • {card.groom.accountNumber}
                      </p>
                      <p
                        className={`text-[10px] truncate font-semibold uppercase ${
                          giftBoxStyle === "red-envelope"
                            ? "text-amber-200/80"
                            : giftBoxStyle === "luxury-gold"
                            ? "text-amber-400/80"
                            : "text-gray-500"
                        }`}
                      >
                        Chủ TK: {groomBankOwner}
                      </p>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(card.groom.accountNumber!, "groom")}
                        className={`mt-2 text-[11px] px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          giftBoxStyle === "red-envelope"
                            ? "bg-black/25 hover:bg-black/40 text-amber-200 border border-amber-400/30"
                            : giftBoxStyle === "luxury-gold"
                            ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40"
                            : "bg-gray-100 hover:bg-gray-200 text-gray-700"
                        }`}
                      >
                        {copiedBank === "groom" ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Đã sao chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Sao chép STK</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Cô dâu */}
                {card.bride.accountNumber && (
                  <div
                    className={`rounded-2xl p-4 shadow-xs flex items-center gap-4 transition-all ${
                      giftBoxStyle === "red-envelope"
                        ? "bg-[#6b0b0b] border border-amber-400/40 text-white shadow-lg"
                        : giftBoxStyle === "luxury-gold"
                        ? "bg-[#1c1917] border border-amber-500/40 text-amber-200 shadow-xl"
                        : "bg-white rounded-2xl border border-gray-200"
                    }`}
                  >
                    <div className="w-20 h-20 bg-white rounded-xl overflow-hidden shrink-0 border border-amber-900/10 p-1 flex items-center justify-center shadow-xs">
                      <img
                        src={getVietQrUrl(card.bride.bankName, card.bride.accountNumber, brideBankOwner, card.bride.qrCode)}
                        alt={`QR ${brideBankOwner}`}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-[11px] font-bold uppercase ${
                          giftBoxStyle === "red-envelope" || giftBoxStyle === "luxury-gold"
                            ? "text-amber-300"
                            : "text-gray-400"
                        }`}
                      >
                        Mừng Cô Dâu {brideBankOwner && brideBankOwner !== "CÔ DÂU" ? `(${brideBankOwner})` : ""}
                      </p>
                      <p
                        className={`text-xs font-bold mt-0.5 truncate ${
                          giftBoxStyle === "red-envelope" || giftBoxStyle === "luxury-gold"
                            ? "text-white"
                            : "text-gray-800"
                        }`}
                      >
                        {card.bride.bankName || "TECHCOMBANK"} • {card.bride.accountNumber}
                      </p>
                      <p
                        className={`text-[10px] truncate font-semibold uppercase ${
                          giftBoxStyle === "red-envelope"
                            ? "text-amber-200/80"
                            : giftBoxStyle === "luxury-gold"
                            ? "text-amber-400/80"
                            : "text-gray-500"
                        }`}
                      >
                        Chủ TK: {brideBankOwner}
                      </p>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(card.bride.accountNumber!, "bride")}
                        className={`mt-2 text-[11px] px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          giftBoxStyle === "red-envelope"
                            ? "bg-black/25 hover:bg-black/40 text-amber-200 border border-amber-400/30"
                            : giftBoxStyle === "luxury-gold"
                            ? "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40"
                            : "bg-gray-100 hover:bg-gray-200 text-gray-700"
                        }`}
                      >
                        {copiedBank === "bride" ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Đã sao chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Sao chép STK</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </AnimatedReveal>
        )}

        {/* ================= GUESTBOOK WISHES (Sổ lưu bút) ================= */}
        {card.showWishes !== false && (
          <AnimatedReveal animation="fade-up" delay={150}>
            <section
              id="wishes-section"
              className={`px-6 py-8 relative z-10 border-t transition-colors ${
                wishesStyle === "vintage-card"
                  ? "bg-[#fbf7ee] text-amber-950 border-amber-900/15"
                  : "bg-[#faf7f2] text-gray-800 border-amber-900/10"
              }`}
            >
              <div className="text-center mb-6">
                <span className="text-[10px] font-bold text-amber-800 uppercase tracking-widest">
                  Sổ Lưu Bút
                </span>
                <h2 className="text-2xl font-cormorant font-bold text-[#511419] mt-1">
                  Gửi Lời Chúc Mừng
                </h2>
                <div className="mt-2.5 flex justify-center">
                  <Link
                    href={`/show/${slug}/live`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-rose-100/90 hover:bg-rose-200 text-zen-primary text-[11px] font-bold transition-all shadow-2xs"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Màn hình LED trực tiếp tiệc cưới</span>
                  </Link>
                </div>
              </div>

              <form onSubmit={handleSendWish} className="space-y-3 mb-6">
                {/* Anti-bot Honeypot field (hidden from genuine users) */}
                <input
                  type="text"
                  name="w_field_trap"
                  value={wishBotTrap}
                  onChange={(e) => setWishBotTrap(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden opacity-0 absolute -z-10 pointer-events-none"
                  style={{ position: "absolute", left: "-9999px" }}
                />
                <input
                  type="text"
                  required
                  placeholder="Tên của bạn..."
                  value={guestName}
                  disabled={wishPending}
                  onChange={(e) => setGuestName(e.target.value)}
                  className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none ${
                    wishesStyle === "vintage-card"
                      ? "border-amber-900/20 bg-[#fffdfa] text-amber-950 focus:border-amber-800 font-serif"
                      : "border-gray-200 bg-white focus:border-zen-primary"
                  }`}
                />
                {/* Gợi ý lời chúc 1 chạm */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-gray-500">
                    <span>Gợi ý lời chúc ý nghĩa:</span>
                    <span className="text-[10px] text-gray-400 italic">Chạm để chọn</span>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-0.5 px-0.5">
                    {QUICK_WISH_SUGGESTIONS.map((qw, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setGuestWish(qw);
                          if (sfxEnabled) weddingSounds.playSoftClick();
                          if (typeof navigator !== "undefined" && navigator.vibrate) {
                            try { navigator.vibrate(30); } catch {}
                          }
                        }}
                        className={`text-[11px] px-2.5 py-1 rounded-full whitespace-nowrap border transition-all cursor-pointer shrink-0 active:scale-95 ${
                          guestWish === qw
                            ? "bg-rose-100/90 text-zen-primary border-rose-300 font-bold shadow-2xs"
                            : "bg-white hover:bg-rose-50/60 text-gray-700 border-gray-200 hover:border-rose-200"
                        }`}
                      >
                        {qw}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  required
                  rows={2}
                  placeholder="Gửi lời chúc phúc tốt đẹp nhất đến cặp đôi..."
                  value={guestWish}
                  disabled={wishPending}
                  onChange={(e) => setGuestWish(e.target.value)}
                  className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none resize-none ${
                    wishesStyle === "vintage-card"
                      ? "border-amber-900/20 bg-[#fffdfa] text-amber-950 focus:border-amber-800 font-serif"
                      : "border-gray-200 bg-white focus:border-zen-primary"
                  }`}
                />
                <button
                  type="submit"
                  disabled={wishPending}
                  className={`w-full py-2.5 rounded-xl text-xs font-bold shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
                    wishesStyle === "vintage-card"
                      ? "bg-gradient-to-r from-amber-700 to-[#511419] hover:from-amber-800 hover:to-[#3d0f13] text-amber-50 shadow-amber-900/20"
                      : "bg-[#511419] text-amber-50 hover:bg-[#3d0f13]"
                  }`}
                >
                  <span>{wishPending ? "Đang gửi..." : "Gửi lời chúc"}</span>
                  <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
                </button>
                {wishError && <p role="alert" className="text-xs text-red-600">{wishError}</p>}
              </form>

              {/* Wishes Feed */}
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {card.wishes && card.wishes.length > 0 ? (
                  card.wishes.map((w) => (
                    <div
                      key={w.id}
                      className={`rounded-xl p-3.5 border shadow-2xs space-y-1.5 transition-all ${
                        wishesStyle === "vintage-card"
                          ? "bg-[#f4ebd0] border-amber-900/20 font-serif"
                          : "bg-white border-gray-100"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold ${wishesStyle === "vintage-card" ? "text-amber-950" : "text-gray-900"}`}>
                          {w.name}
                        </span>
                        <span className={wishesStyle === "vintage-card" ? "text-amber-800/60" : "text-gray-400"}>
                          {w.createdAt}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-xs leading-relaxed flex-1 ${
                          wishesStyle === "vintage-card" ? "text-amber-900" : "text-gray-600"
                        }`}>
                          {w.content}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleLikeWish(w.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0 ${
                            wishesStyle === "vintage-card"
                              ? "bg-amber-200/50 hover:bg-amber-200 text-amber-900 border-amber-400/50"
                              : "bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200/70"
                          }`}
                          title="Thả tim lời chúc này"
                        >
                          <Heart className={`w-3 h-3 ${wishesStyle === "vintage-card" ? "text-amber-700 fill-amber-700" : "text-rose-500 fill-rose-500"}`} />
                          <span>{w.likes || 0}</span>
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 text-center py-4">
                    Chưa có lời chúc nào. Hãy là người đầu tiên gửi lời chúc nhé!
                  </p>
                )}
              </div>
            </section>
          </AnimatedReveal>
        )}

        {/* Bottom ZenLove Watermark & Commercial Ecosystem */}
        <AnimatedReveal animation="fade-up" delay={200}>
          <div className="pt-8 pb-14 px-6 text-center text-xs text-gray-400 border-t border-gray-100 relative z-10 bg-white space-y-2.5">
            {!(card.isVip || (card.groom as any)?.isVip || card.showWatermark === false) ? (
              <p className="text-[11px] text-gray-500">
                Thiệp cưới online được tạo miễn phí bởi{" "}
                <Link href="/" className="font-bold text-zen-primary hover:underline">
                  ZenLove.me
                </Link>
              </p>
            ) : (
              <p className="text-[11px] text-amber-800/80 font-serif italic tracking-wide">
                ✨ Trăm năm hạnh phúc • Vẹn tròn yêu thương ✨
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/templates"
                className="inline-flex items-center gap-1 text-xs font-bold text-gray-700 hover:text-zen-primary px-3.5 py-1.5 rounded-full bg-gray-50 border border-gray-200 shadow-2xs"
              >
                <span>Tạo thiệp như mẫu này</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
              <Link
                href={`/design-template/${card.id}`}
                className="inline-flex items-center gap-1 text-xs font-bold text-amber-900 hover:text-zen-primary px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200/80 shadow-2xs"
                title="Vào studio để sửa nội dung, dâu rể, VietQR và bản đồ sơ đồ"
              >
                <Settings className="w-3 h-3 text-amber-700" />
                <span>Chỉnh sửa thiệp & Sơ đồ</span>
              </Link>
              <Link
                href="/doi-tac-cuoi"
                className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:text-zen-primary px-3.5 py-1.5 rounded-full bg-rose-50 border border-rose-200 shadow-2xs"
              >
                <span>🎁 Ưu đãi đối tác cưới</span>
              </Link>
              <button
                type="button"
                onClick={handleDownloadCardPng}
                disabled={isExportingImage}
                className="inline-flex items-center gap-1 text-xs font-bold text-purple-700 hover:text-purple-900 px-3.5 py-1.5 rounded-full bg-purple-50 border border-purple-200 shadow-2xs hover:scale-105 active:scale-95 transition-all cursor-pointer"
                title="Tải ảnh thiệp cưới độ phân giải cao PNG (1080x1920) để lưu niệm hoặc gửi qua Zalo"
              >
                <Camera className="w-3.5 h-3.5 text-purple-600" />
                <span>{isExportingImage ? "Đang tạo ảnh..." : "📸 Tải ảnh thiệp (HD PNG)"}</span>
              </button>
            </div>
          </div>
        </AnimatedReveal>

        {/* Bottom Floating Share / Action Bar (Tối ưu siêu gọn, 100% hiển thị 6 nút trên 1 hàng không tràn) */}
        <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[500px] bg-white/95 backdrop-blur-md border-t border-gray-200/90 py-1 px-1 pb-[max(env(safe-area-inset-bottom),0.35rem)] z-40 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] flex items-center justify-around gap-0.5 select-none">
          {card.showRsvp !== false && (
            <button
              type="button"
              onClick={() => {
                if (sfxEnabled) weddingSounds.playSoftClick();
                const el = document.getElementById("rsvp-section");
                if (el) el.scrollIntoView({ behavior: "smooth" });
              }}
              className="flex-1 py-0.5 px-0.5 rounded-lg flex flex-col items-center justify-center text-gray-700 hover:text-zen-primary hover:bg-rose-50/60 transition-colors cursor-pointer active:scale-95"
            >
              <CheckCircle className="w-3.5 h-3.5 text-zen-primary" />
              <span className="text-[9px] font-bold mt-0.5 leading-none">RSVP</span>
            </button>
          )}

          {card.showGiftBox !== false && (
            <button
              type="button"
              onClick={() => {
                if (sfxEnabled) weddingSounds.playSwoosh();
                setIsGiftModalOpen(true);
              }}
              className="flex-1 py-0.5 px-0.5 rounded-lg flex flex-col items-center justify-center text-gray-700 hover:text-zen-primary hover:bg-rose-50/60 transition-colors cursor-pointer active:scale-95"
            >
              <Gift className="w-3.5 h-3.5 text-amber-600" />
              <span className="text-[9px] font-bold mt-0.5 leading-none">Mừng cưới</span>
            </button>
          )}

          {card.showWishes !== false && (
            <button
              type="button"
              onClick={() => {
                if (sfxEnabled) weddingSounds.playSoftClick();
                const el = document.getElementById("wishes-section");
                if (el) el.scrollIntoView({ behavior: "smooth" });
              }}
              className="flex-1 py-0.5 px-0.5 rounded-lg flex flex-col items-center justify-center text-gray-700 hover:text-zen-primary hover:bg-rose-50/60 transition-colors cursor-pointer active:scale-95"
            >
              <MessageCircle className="w-3.5 h-3.5 text-rose-500" />
              <span className="text-[9px] font-bold mt-0.5 leading-none">Lời chúc</span>
            </button>
          )}

          <a
            href={card.events?.[0]?.mapUrl || `https://maps.google.com/?q=${encodeURIComponent(card.events?.[0]?.venue || "Hà Nội")}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (sfxEnabled) weddingSounds.playSoftClick();
            }}
            className="flex-1 py-0.5 px-0.5 rounded-lg flex flex-col items-center justify-center text-gray-700 hover:text-zen-primary hover:bg-rose-50/60 transition-colors cursor-pointer active:scale-95"
          >
            <Navigation className="w-3.5 h-3.5 text-blue-600" />
            <span className="text-[9px] font-bold mt-0.5 leading-none">Chỉ đường</span>
          </a>

          <button
            type="button"
            onClick={() => {
              if (sfxEnabled) weddingSounds.playSoftClick();
              handleDownloadCardPng();
            }}
            disabled={isExportingImage}
            className="flex-1 py-0.5 px-0.5 rounded-lg flex flex-col items-center justify-center text-gray-700 hover:text-purple-700 hover:bg-purple-50/60 transition-colors cursor-pointer active:scale-95"
            title="Tải ảnh thiệp cưới HD gửi Zalo"
          >
            <Camera className="w-3.5 h-3.5 text-purple-600" />
            <span className="text-[9px] font-bold mt-0.5 leading-none">{isExportingImage ? "Đang tải" : "Tải ảnh"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (sfxEnabled) weddingSounds.playSoftClick();
              copyToClipboard(window.location.href, "link");
              setToastMessage("Đã sao chép link thiệp cưới!");
              setTimeout(() => setToastMessage(null), 2500);
            }}
            className="flex-1 py-0.5 px-0.5 rounded-lg flex flex-col items-center justify-center text-gray-700 hover:text-zen-primary hover:bg-rose-50/60 transition-colors cursor-pointer active:scale-95"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5 text-purple-600" />}
            <span className="text-[9px] font-bold mt-0.5 leading-none">{copiedLink ? "Đã chép" : "Chia sẻ"}</span>
          </button>
        </div>
      </main>

      {/* ================= GIFT QR POPUP MODAL ================= */}
      {isGiftModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-sm bg-white rounded-3xl p-5 shadow-2xl space-y-4 border border-rose-100 relative animate-scale-in">
            <button
              type="button"
              onClick={() => {
                if (sfxEnabled) weddingSounds.playSoftClick();
                setIsGiftModalOpen(false);
              }}
              className="absolute top-4 right-4 w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-800 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
            >
              ✕
            </button>

            <div className="text-center pt-1">
              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-widest">
                Mừng Cưới Online
              </span>
              <h3 className="text-xl font-cormorant font-bold text-[#511419] mt-0.5">
                Hộp Quà Chúc Phúc
              </h3>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Quét mã VietQR hoặc sao chép STK để gửi quà mừng tới cặp đôi
              </p>
            </div>

            {/* Groom / Bride Tabs */}
            <div className="flex bg-gray-100 rounded-xl p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  if (sfxEnabled) weddingSounds.playSoftClick();
                  setActiveGiftTab("groom");
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all ${
                  activeGiftTab === "groom"
                    ? "bg-white text-[#511419] font-bold shadow-2xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                Mừng Chú Rể
              </button>
              <button
                type="button"
                onClick={() => {
                  if (sfxEnabled) weddingSounds.playSoftClick();
                  setActiveGiftTab("bride");
                }}
                className={`flex-1 py-1.5 rounded-lg transition-all ${
                  activeGiftTab === "bride"
                    ? "bg-white text-[#511419] font-bold shadow-2xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                Mừng Cô Dâu
              </button>
            </div>

            {/* Groom Bank & QR */}
            {activeGiftTab === "groom" && (
              <div className="space-y-3 text-center">
                <div className="w-44 h-44 mx-auto bg-white rounded-2xl p-2 border-2 border-dashed border-amber-300 shadow-inner flex items-center justify-center">
                  {getVietQrUrl(card.groom.bankName, card.groom.accountNumber, groomBankOwner, card.groom.qrCode) ? (
                    <img
                      src={getVietQrUrl(card.groom.bankName, card.groom.accountNumber, groomBankOwner, card.groom.qrCode)}
                      alt={`VietQR ${groomBankOwner}`}
                      className="w-full h-full object-contain"
                    />
                  ) : <span className="text-xs text-gray-500 text-center">Chưa cập nhật QR</span>}
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-gray-800">
                    {card.groom.bankName || "Chưa cập nhật ngân hàng"}
                  </p>
                  <p className="text-sm font-mono font-bold text-[#511419]">
                    {card.groom.accountNumber || "Chưa cập nhật số tài khoản"}
                  </p>
                  <p className="text-[11px] text-gray-500 uppercase font-semibold">
                    Chủ TK: {groomBankOwner}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!card.groom.accountNumber) return;
                    copyToClipboard(card.groom.accountNumber, "groom");
                    setToastMessage("Đã sao chép STK Chú Rể!");
                    setTimeout(() => setToastMessage(null), 2500);
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#511419] hover:bg-[#3d0f13] text-white text-xs font-bold shadow-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedBank === "groom" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedBank === "groom" ? "Đã sao chép số tài khoản!" : "Sao chép số tài khoản"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!card.groom.accountNumber) return;
                    const fullInfo = `Ngân hàng: ${card.groom.bankName || "MB BANK"}\nSố tài khoản: ${card.groom.accountNumber}\nChủ tài khoản: ${groomBankOwner}`;
                    copyToClipboard(fullInfo, "groom_full");
                    setToastMessage("Đã sao chép đầy đủ thông tin chuyển khoản!");
                    setTimeout(() => setToastMessage(null), 2500);
                  }}
                  className="w-full py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedBank === "groom_full" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedBank === "groom_full" ? "Đã sao chép đầy đủ!" : "Sao chép đầy đủ thông tin"}</span>
                </button>
              </div>
            )}

            {/* Bride Bank & QR */}
            {activeGiftTab === "bride" && (
              <div className="space-y-3 text-center">
                <div className="w-44 h-44 mx-auto bg-white rounded-2xl p-2 border-2 border-dashed border-rose-300 shadow-inner flex items-center justify-center">
                  {getVietQrUrl(card.bride.bankName, card.bride.accountNumber, brideBankOwner, card.bride.qrCode) ? (
                    <img
                      src={getVietQrUrl(card.bride.bankName, card.bride.accountNumber, brideBankOwner, card.bride.qrCode)}
                      alt={`VietQR ${brideBankOwner}`}
                      className="w-full h-full object-contain"
                    />
                  ) : <span className="text-xs text-gray-500 text-center">Chưa cập nhật QR</span>}
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-gray-800">
                    {card.bride.bankName || "Chưa cập nhật ngân hàng"}
                  </p>
                  <p className="text-sm font-mono font-bold text-[#511419]">
                    {card.bride.accountNumber || "Chưa cập nhật số tài khoản"}
                  </p>
                  <p className="text-[11px] text-gray-500 uppercase font-semibold">
                    Chủ TK: {brideBankOwner}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!card.bride.accountNumber) return;
                    copyToClipboard(card.bride.accountNumber, "bride");
                    setToastMessage("Đã sao chép STK Cô Dâu!");
                    setTimeout(() => setToastMessage(null), 2500);
                  }}
                  className="w-full py-2.5 rounded-xl bg-zen-primary hover:bg-[#d93849] text-white text-xs font-bold shadow-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedBank === "bride" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedBank === "bride" ? "Đã sao chép số tài khoản!" : "Sao chép số tài khoản"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!card.bride.accountNumber) return;
                    const fullInfo = `Ngân hàng: ${card.bride.bankName || "TECHCOMBANK"}\nSố tài khoản: ${card.bride.accountNumber}\nChủ tài khoản: ${brideBankOwner}`;
                    copyToClipboard(fullInfo, "bride_full");
                    setToastMessage("Đã sao chép đầy đủ thông tin chuyển khoản!");
                    setTimeout(() => setToastMessage(null), 2500);
                  }}
                  className="w-full py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedBank === "bride_full" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedBank === "bride_full" ? "Đã sao chép đầy đủ!" : "Sao chép đầy đủ thông tin"}</span>
                </button>
              </div>
            )}

            {/* Gợi ý cho khách mở app ngân hàng */}
            <div className="p-2.5 rounded-2xl bg-amber-50/90 border border-amber-200/60 text-[11px] text-amber-900 text-left flex items-start gap-2 shadow-2xs">
              <span className="text-sm shrink-0">📱</span>
              <p className="leading-snug">
                <strong>Mẹo nhanh:</strong> Nếu đang dùng điện thoại, bạn hãy bấm sao chép số tài khoản rồi mở ứng dụng Ngân hàng của bạn để chuyển khoản mừng cưới thuận tiện nhất!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL TẠO LINK MỜI RIÊNG CHO KHÁCH ================= */}
      {isShareGuestModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-6 shadow-2xl border border-gray-100 flex flex-col gap-4 animate-scale-in">
            <div className="flex items-center justify-between border-b pb-3 border-gray-100">
              <div className="flex items-center gap-2">
                <span className="text-xl">💌</span>
                <h3 className="text-base font-bold text-gray-900">Tạo Link Thiệp Mời Riêng</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsShareGuestModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-lg leading-none p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-gray-600 leading-relaxed">
              Nhập tên khách mời để thiệp tự động in tên khách lên phong bì sáp hoàng gia và điền sẵn vào mục xác nhận tham dự (RSVP).
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Tên khách mời:</label>
              <input
                type="text"
                placeholder="VD: Anh Tuấn & Bạn gái, Gia đình Bác Hùng..."
                value={customGuestInput}
                onChange={(e) => setCustomGuestInput(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl focus:outline-none focus:border-zen-primary focus:ring-1 focus:ring-zen-primary"
              />
            </div>

            {/* Generated link preview */}
            <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-1">
              <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                Đường dẫn cá nhân hóa:
              </span>
              <p className="text-xs font-mono text-gray-800 break-all select-all">
                {typeof window !== "undefined"
                  ? `${window.location.origin}/show/${slug}${
                      customGuestInput.trim() ? `?to=${encodeURIComponent(customGuestInput.trim())}` : ""
                    }`
                  : ""}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (typeof window === "undefined") return;
                  const link = `${window.location.origin}/show/${slug}${
                    customGuestInput.trim() ? `?to=${encodeURIComponent(customGuestInput.trim())}` : ""
                  }`;
                  navigator.clipboard?.writeText(link);
                  setCopiedGuestLink(true);
                  setToastMessage("Đã sao chép link mời cá nhân hóa!");
                  setTimeout(() => {
                    setCopiedGuestLink(false);
                    setToastMessage(null);
                  }, 2500);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-zen-primary hover:bg-[#d93849] text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                {copiedGuestLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedGuestLink ? "Đã sao chép link!" : "Sao chép link mời"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (typeof window === "undefined") return;
                  const link = `${window.location.origin}/show/${slug}${
                    customGuestInput.trim() ? `?to=${encodeURIComponent(customGuestInput.trim())}` : ""
                  }`;
                  const msg = `🌸 THIỆP MỜI THÀNH HÔN 🌸\nTrân trọng kính mời: ${customGuestInput.trim() || "Quý khách"}\nTới dự ngày vui cùng chúng mình tại:\n👉 ${link}\nSự hiện diện của bạn là niềm hạnh phúc lớn nhất của chúng mình!`;
                  navigator.clipboard?.writeText(msg);
                  setToastMessage("Đã sao chép mẫu tin nhắn Zalo kèm thiệp!");
                  setTimeout(() => setToastMessage(null), 3000);
                }}
                className="py-2.5 px-3 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs border border-emerald-200 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                title="Sao chép lời mời Zalo soạn sẵn"
              >
                <span>💬 Chép mẫu Zalo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (typeof window === "undefined") return;
                  const link = `${window.location.origin}/show/${slug}${
                    customGuestInput.trim() ? `?to=${encodeURIComponent(customGuestInput.trim())}` : ""
                  }`;
                  const qrDownloadUrl = `https://api.qrserver.com/v1/create-qr-code/?size=1000x1000&data=${encodeURIComponent(link)}`;
                  window.open(qrDownloadUrl, "_blank");
                }}
                className="py-2.5 px-3 rounded-xl bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold text-xs border border-purple-200 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                title="Tải mã QR độ nét cao 1000x1000 để in lên thiệp giấy"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải QR in thiệp (HD)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= PHOTO GALLERY LIGHTBOX MODAL ================= */}
      {lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-[99999] bg-black/90 backdrop-blur-md flex items-center justify-center p-3 animate-fade-in"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="relative max-w-2xl w-full max-h-[90vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              className="absolute -top-12 right-0 w-9 h-9 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Đóng xem ảnh"
            >
              <CloseIcon className="w-5 h-5" />
            </button>

            {/* Photo Counter */}
            <div className="absolute -top-10 left-0 text-xs font-semibold text-white/80 bg-black/40 px-3 py-1 rounded-full border border-white/20">
              {lightboxIndex + 1} / {galleryPhotos.length}
            </div>

            {/* Main Lightbox Image */}
            <img
              src={galleryPhotos[lightboxIndex]}
              alt={`Ảnh cưới phóng to ${lightboxIndex + 1}`}
              className="max-h-[80vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-white/10 select-none animate-scale-up"
            />

            {/* Prev / Next navigation buttons */}
            {galleryPhotos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (sfxEnabled) weddingSounds.playSoftClick();
                    setLightboxIndex((prev) =>
                      prev === null || prev === 0 ? galleryPhotos.length - 1 : prev - 1
                    );
                  }}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer border border-white/20 shadow-lg"
                  title="Ảnh trước"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (sfxEnabled) weddingSounds.playSoftClick();
                    setLightboxIndex((prev) =>
                      prev === null || prev === galleryPhotos.length - 1 ? 0 : prev + 1
                    );
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer border border-white/20 shadow-lg"
                  title="Ảnh kế tiếp"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= TOAST NOTIFICATION ================= */}
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-gray-900/95 text-white px-4 py-2 rounded-full text-xs font-semibold shadow-xl border border-white/20 flex items-center gap-2 animate-bounce">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
