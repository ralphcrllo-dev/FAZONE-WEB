// FA Zone business, court facility, and coaching roster configuration.
// Unverified sample phone, email, IG, and TikTok handles stay hidden until added.

import type { CoachId } from "../shared/catalog";

export type { CoachId } from "../shared/catalog";

export const FACEBOOK_URL = "https://www.facebook.com/profile.php?id=61589229372483";
export const MESSENGER_URL = "https://m.me/61589229372483";

export interface CoachProfile {
  id: CoachId;
  name: string;
  role: string;
  bio: string;
  badge: string;
  avatar: string;
}

export const COACHES: CoachProfile[] = [
  {
    id: "flight",
    name: "Coach Flight Albiso",
    role: "Co-Founder & Head Jump Performance Coach",
    bio: "Leads baseline vertical jump assessments, tendon stiffness progression, and 1-on-1 flight mechanics for hoopers and spikers.",
    badge: "Head Jump Coach",
    avatar: "/assets/photos/coach-flight-albiso.jpg",
  },
  {
    id: "ralph",
    name: "Coach Ralph Carillo",
    role: "Assistant Coach",
    bio: "Basketball dunker trained by Coach Flight Albiso. Coaches penultimate stride timing, lob finishes, and 8-week vertical programming.",
    badge: "Assistant Coach",
    avatar: "/assets/photos/coach-ralph-carillo.jpg",
  },
  {
    id: "chen",
    name: "Coach Chen Mendoza",
    role: "Assistant Coach",
    bio: "Basketball dunker trained by Coach Flight Albiso alongside Coach Ralph Carillo. Coaches explosive takeoff mechanics, reactive plyometrics, and tendon durability.",
    badge: "Assistant Coach",
    avatar: "/assets/photos/coach-chen-mendoza.jpg",
  },
];

const FALLBACK_COACH: CoachProfile = COACHES[0] ?? {
  id: "flight",
  name: "Coach Flight Albiso",
  role: "Co-Founder & Head Jump Performance Coach",
  bio: "Leads baseline vertical jump assessments, tendon stiffness progression, and 1-on-1 flight mechanics for hoopers and spikers.",
  badge: "Head Jump Coach",
  avatar: "/assets/photos/coach-flight-albiso.jpg",
};

export const getCoachById = (id?: CoachId | string | null): CoachProfile =>
  COACHES.find((c) => c.id === id) ?? FALLBACK_COACH;

const envPhone = import.meta.env.VITE_FAZONE_PHONE?.trim() || null;
const envEmail = import.meta.env.VITE_FAZONE_EMAIL?.trim() || null;
const envInstagram = import.meta.env.VITE_FAZONE_INSTAGRAM?.trim() || null;
const envTiktok = import.meta.env.VITE_FAZONE_TIKTOK?.trim() || null;

export const BUSINESS = {
  name: "FA Zone",
  tagline: "JUMP TRAINING WITH FACILITY",
  addressLines: [
    "FA Zone Athletic Performance Facility",
    "Thunderbird, North Caloocan",
    "Metro Manila, Philippines 1420",
  ] as const,
  addressOneLine: "FA Zone Athletic Performance Facility, Thunderbird, North Caloocan, Metro Manila, Philippines",
  phone: envPhone,
  phoneHref: envPhone ? `tel:${envPhone.replace(/[^+\d]/g, "")}` : null,
  email: envEmail,
  hours: [
    { days: "Monday - Saturday", time: "8:00 AM - 8:00 PM" },
    { days: "Sunday", time: "Closed (Athlete Recovery & Digital Portal Access)" },
  ] as const,
  mapsLink: "https://www.google.com/maps/search/?api=1&query=Thunderbird+North+Caloocan+Metro+Manila",
  mapsEmbed: "https://maps.google.com/maps?q=Thunderbird%2C+North+Caloocan%2C+Metro+Manila&z=15&output=embed",
  instagram: envInstagram,
  tiktok: envTiktok,
  landmarks: [
    "Located inside Thunderbird, North Caloocan",
    "Reachable via Zabarte Road, Camarin Road, and Quirino Highway in North Caloocan",
    "Dedicated multi-sport bay with regulation 3.05 m (10 ft) basketball rim, volleyball net, Vertec tester, and rack area",
  ] as const,
  parking: [
    "Front-bay parking slots for motorcycles and cars on site at Thunderbird, North Caloocan",
    "Additional street-level parking along the facility block for scheduled visitors",
  ] as const,
  transport: [
    {
      mode: "UV Express, Bus, or Jeepney",
      text: "Ride a North Caloocan, Zabarte, Camarin, or Fairview route, step off near Thunderbird, North Caloocan, then take a short tricycle ride to the FA Zone court gate.",
    },
    {
      mode: "Grab, Angkas, JoyRide, or MoveIt",
      text: "Pin 'Thunderbird, North Caloocan' for court-gate drop-off.",
    },
    {
      mode: "Private Car or Motorcycle",
      text: "Navigate to Thunderbird, North Caloocan on Google Maps or Waze and show your FAZ booking code at the gate.",
    },
  ] as const,
};

export const QR_CONFIG = {
  imagePath: import.meta.env.VITE_QR_IMAGE_PATH?.trim() || "/assets/fa-zone-qrph.png",
  accountName: import.meta.env.VITE_QR_ACCOUNT_NAME?.trim() || "FA Zone Official Merchant",
  accountNumber: import.meta.env.VITE_QR_ACCOUNT_NUMBER?.trim() || "09087097157",
  gcashName: import.meta.env.VITE_GCASH_NAME?.trim() || "",
  gcashNumber: import.meta.env.VITE_GCASH_NUMBER?.trim() || "",
  mayaName: import.meta.env.VITE_MAYA_NAME?.trim() || "",
  mayaNumber: import.meta.env.VITE_MAYA_NUMBER?.trim() || "",
  bankName: import.meta.env.VITE_BANK_NAME?.trim() || "InstaPay / Bank Transfer",
  bankAccountName: import.meta.env.VITE_BANK_ACCOUNT_NAME?.trim() || "",
  bankAccountNumber: import.meta.env.VITE_BANK_ACCOUNT_NUMBER?.trim() || "",
};

export interface ManualTransferDetails {
  channelLabel: string;
  accountName: string;
  accountNumber: string;
  imagePath: string;
}

export function getManualTransferDetails(
  methodId: "qrph" | "gcash" | "maya" | "dob"
): ManualTransferDetails {
  const defaultName = QR_CONFIG.accountName;
  const defaultNumber = QR_CONFIG.accountNumber;

  if (methodId === "gcash") {
    return {
      channelLabel: "GCash",
      accountName: QR_CONFIG.gcashName || defaultName,
      accountNumber: QR_CONFIG.gcashNumber || defaultNumber,
      imagePath: QR_CONFIG.imagePath,
    };
  }
  if (methodId === "maya") {
    return {
      channelLabel: "Maya",
      accountName: QR_CONFIG.mayaName || defaultName,
      accountNumber: QR_CONFIG.mayaNumber || defaultNumber,
      imagePath: QR_CONFIG.imagePath,
    };
  }
  if (methodId === "dob") {
    return {
      channelLabel: QR_CONFIG.bankName,
      accountName: QR_CONFIG.bankAccountName || defaultName,
      accountNumber: QR_CONFIG.bankAccountNumber || defaultNumber,
      imagePath: QR_CONFIG.imagePath,
    };
  }
  return {
    channelLabel: "QR Ph (GCash, Maya, BPI, UnionBank, BDO, GoTyme)",
    accountName: defaultName,
    accountNumber: defaultNumber,
    imagePath: QR_CONFIG.imagePath,
  };
}
