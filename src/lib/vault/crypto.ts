/**
 * Zero-Knowledge Client-Side Cryptography for Catatin Password Vault
 * Uses Web Crypto API: PBKDF2 (SHA-256, 210,000 iterations) + AES-256-GCM Envelope Encryption.
 * Plaintext credentials NEVER leave the browser and NEVER touch any AI endpoint.
 */

import type { VaultConfigRecord } from "../types";

const PBKDF2_ITERATIONS = 210_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

async function deriveWrappingKey(
  secret: string,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey", "encrypt", "decrypt"]
  );
}

export function generateRecoveryKey(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // No confusing 0/O/1/I
  const bytes = randomBytes(20);
  let raw = "";
  for (let i = 0; i < 20; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `CTN-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}`;
}

export async function initializeVaultCrypto(pin: string): Promise<{
  config: VaultConfigRecord;
  dek: CryptoKey;
  recoveryKey: string;
}> {
  if (pin.trim().length < 4) {
    throw new Error("Master PIN minimal 4 karakter.");
  }

  // 1. Generate random 256-bit Data Encryption Key (DEK)
  const dek = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );

  // 2. Wrap DEK using PIN-derived key
  const pinSalt = randomBytes(16);
  const pinIv = randomBytes(12);
  const pinWrapKey = await deriveWrappingKey(pin.trim(), pinSalt);
  const wrappedByPin = await crypto.subtle.wrapKey("raw", dek, pinWrapKey, {
    name: "AES-GCM",
    iv: pinIv,
  });

  // 3. Generate Recovery Key & wrap the SAME DEK
  const recoveryKey = generateRecoveryKey();
  const recoverySalt = randomBytes(16);
  const recoveryIv = randomBytes(12);
  const recoveryWrapKey = await deriveWrappingKey(recoveryKey, recoverySalt);
  const wrappedByRecovery = await crypto.subtle.wrapKey(
    "raw",
    dek,
    recoveryWrapKey,
    { name: "AES-GCM", iv: recoveryIv }
  );

  // Store pinIv + wrappedByPin cleanly inside pin_verifier_hash (AES-GCM auth tag acts as cryptographic verifier!)
  const pinVerifierEnvelope = JSON.stringify({
    v: 1,
    iv: bytesToBase64(pinIv),
    wrapped: bytesToBase64(new Uint8Array(wrappedByPin)),
  });

  const config: VaultConfigRecord = {
    salt: bytesToBase64(pinSalt),
    pin_verifier_hash: pinVerifierEnvelope,
    recovery_wrapped_key: bytesToBase64(new Uint8Array(wrappedByRecovery)),
    recovery_iv: bytesToBase64(recoveryIv),
    recovery_salt: bytesToBase64(recoverySalt),
  };

  // Re-import DEK as non-extractable for runtime memory hygiene
  const rawDek = await crypto.subtle.exportKey("raw", dek);
  const runtimeDek = await crypto.subtle.importKey(
    "raw",
    rawDek,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );

  return { config, dek: runtimeDek, recoveryKey };
}

export async function unlockVaultWithPin(
  pin: string,
  config: VaultConfigRecord
): Promise<CryptoKey> {
  try {
    const parsed = JSON.parse(config.pin_verifier_hash) as {
      iv: string;
      wrapped: string;
    };
    const pinSalt = base64ToBytes(config.salt);
    const pinIv = base64ToBytes(parsed.iv);
    const wrappedBytes = base64ToBytes(parsed.wrapped);

    const pinWrapKey = await deriveWrappingKey(pin.trim(), pinSalt);
    return await crypto.subtle.unwrapKey(
      "raw",
      wrappedBytes,
      pinWrapKey,
      { name: "AES-GCM", iv: pinIv },
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  } catch {
    throw new Error("Master PIN salah. Coba lagi atau gunakan Recovery Key.");
  }
}

export async function recoverVaultAndResetPin(
  recoveryKey: string,
  newPin: string,
  config: VaultConfigRecord
): Promise<{ updatedConfig: VaultConfigRecord; dek: CryptoKey }> {
  if (newPin.trim().length < 4) {
    throw new Error("Master PIN baru minimal 4 karakter.");
  }

  try {
    const recoverySalt = base64ToBytes(config.recovery_salt);
    const recoveryIv = base64ToBytes(config.recovery_iv);
    const wrappedBytes = base64ToBytes(config.recovery_wrapped_key);

    const recoveryWrapKey = await deriveWrappingKey(
      recoveryKey.trim().toUpperCase(),
      recoverySalt
    );

    // Unwrap DEK as extractable briefly so we can re-wrap with new PIN
    const dek = await crypto.subtle.unwrapKey(
      "raw",
      wrappedBytes,
      recoveryWrapKey,
      { name: "AES-GCM", iv: recoveryIv },
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );

    const newPinSalt = randomBytes(16);
    const newPinIv = randomBytes(12);
    const newPinWrapKey = await deriveWrappingKey(newPin.trim(), newPinSalt);
    const wrappedByNewPin = await crypto.subtle.wrapKey(
      "raw",
      dek,
      newPinWrapKey,
      { name: "AES-GCM", iv: newPinIv }
    );

    const updatedConfig: VaultConfigRecord = {
      ...config,
      salt: bytesToBase64(newPinSalt),
      pin_verifier_hash: JSON.stringify({
        v: 1,
        iv: bytesToBase64(newPinIv),
        wrapped: bytesToBase64(new Uint8Array(wrappedByNewPin)),
      }),
    };

    const rawDek = await crypto.subtle.exportKey("raw", dek);
    const runtimeDek = await crypto.subtle.importKey(
      "raw",
      rawDek,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );

    return { updatedConfig, dek: runtimeDek };
  } catch {
    throw new Error("Recovery Key tidak valid.");
  }
}

export interface VaultPlaintextPayload {
  service: string;
  url: string;
  username: string;
  password: string;
  notes: string;
}

export async function encryptVaultPayload(
  dek: CryptoKey,
  payload: VaultPlaintextPayload
): Promise<{ iv: string; ciphertext: string }> {
  const iv = randomBytes(12);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    dek,
    encoded
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptVaultPayload(
  dek: CryptoKey,
  ivB64: string,
  ciphertextB64: string
): Promise<VaultPlaintextPayload> {
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(ciphertextB64);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    dek,
    ciphertext
  );
  return JSON.parse(new TextDecoder().decode(decrypted)) as VaultPlaintextPayload;
}

export function generateStrongPassword(length = 18): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%^&*-_=+";
  const all = upper + lower + digits + symbols;
  const bytes = randomBytes(length);
  const chars: string[] = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];
  for (let i = 4; i < length; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  // Fisher-Yates shuffle with CSPRNG
  const shuffleBytes = randomBytes(chars.length);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/**
 * 100% LOCAL regex Quick-Paste parser inside the Vault (ZERO AI calls!)
 * Supports messy pastes like:
 * - "figma faiz@gmail.com Rahasia123!"
 * - "Akun Kampus\nEmail: faiz@univ.ac.id\nPass: kampus2026"
 */
export function parseQuickPasteCredentialLocal(
  raw: string
): VaultPlaintextPayload {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { service: "", url: "", username: "", password: "", notes: "" };
  }

  let service = "";
  let url = "";
  let username = "";
  let password = "";
  const leftoverNotes: string[] = [];

  // Extract URL if present
  const urlMatch = cleaned.match(/https?:\/\/[^\s]+/i);
  if (urlMatch) {
    url = urlMatch[0];
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 1) {
    // Single-line messy paste e.g.: "figma faiz@mail.com pass:Rahasia123" or "spotify faiz@x.com mypass123"
    const passLabel = cleaned.match(
      /(?:pass(?:word|wd)?|pw|sandi|pin)\s*[:=\-]?\s*(\S+)/i
    );
    if (passLabel) {
      password = passLabel[1];
    }
    const emailMatch = cleaned.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch) {
      username = emailMatch[0];
    }
    const tokens = cleaned
      .replace(/https?:\/\/[^\s]+/gi, "")
      .replace(/(?:pass(?:word|wd)?|pw|sandi|pin)\s*[:=\-]?\s*\S+/gi, "")
      .replace(/(?:email|user(?:name)?|akun|login)\s*[:=\-]?\s*/gi, "")
      .split(/\s+/)
      .filter(Boolean);

    if (!username && tokens.length >= 2) {
      service = tokens[0];
      username = tokens[1];
      if (!password && tokens[2]) password = tokens[2];
    } else {
      const remaining = tokens.filter((t) => t !== username && t !== password);
      if (remaining.length > 0) service = remaining[0];
      if (!password && remaining.length > 1) password = remaining[remaining.length - 1];
      if (remaining.length > 2) {
        leftoverNotes.push(remaining.slice(1, -1).join(" "));
      }
    }
  } else {
    for (const line of lines) {
      const passM = line.match(/^(?:pass(?:word|wd)?|pw|kata\s*sandi|pin)\s*[:=\-]\s*(.+)$/i);
      const userM = line.match(/^(?:email|user(?:name)?|id|login|no\s*hp)\s*[:=\-]\s*(.+)$/i);
      const svcM = line.match(/^(?:akun|layanan|service|app|aplikasi|web|nama)\s*[:=\-]\s*(.+)$/i);
      const urlM = line.match(/^(?:url|link|website)\s*[:=\-]\s*(.+)$/i);

      if (passM && !password) {
        password = passM[1].trim();
      } else if (userM && !username) {
        username = userM[1].trim();
      } else if (svcM && !service) {
        service = svcM[1].trim();
      } else if (urlM && !url) {
        url = urlM[1].trim();
      } else if (!username && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(line)) {
        username = line;
      } else if (!service && !line.startsWith("http")) {
        service = line;
      } else if (!password && line.split(/\s+/).length === 1 && !line.startsWith("http")) {
        password = line;
      } else {
        leftoverNotes.push(line);
      }
    }
  }

  if (!service && url) {
    try {
      service = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      service = "Akun Baru";
    }
  }

  return {
    service: service || "Akun Baru",
    url,
    username,
    password,
    notes: leftoverNotes.join("\n"),
  };
}
