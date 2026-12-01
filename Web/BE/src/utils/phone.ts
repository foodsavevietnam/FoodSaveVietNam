/**
 * Chuẩn hóa số điện thoại Việt Nam về dạng lưu trữ nội địa (`0xxxxxxxxx`).
 * - `+84 901 234 567` / `84901234567` → `0901234567`
 * - Số quốc tế khác (`+1 555 ...`) → `+1555...`
 * - Mặc định giữ chuỗi chữ số thuần.
 */
export const normalizePhone = (value: string): string => {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length >= 11) {
    return `0${digits.slice(2)}`;
  }
  if (trimmed.startsWith("+") && !digits.startsWith("84")) {
    return `+${digits}`;
  }
  return digits;
};

/**
 * Chuẩn hóa số điện thoại sang định dạng E.164 cho gửi OTP/SMS (`+84...`).
 */
export const normalizePhoneForSms = (value: string): string => {
  const normalized = normalizePhone(value);
  if (normalized.startsWith("+")) return normalized;

  if (normalized.startsWith("84")) {
    return `+${normalized}`;
  }

  if (normalized.startsWith("0") && normalized.length >= 10) {
    return `+84${normalized.slice(1)}`;
  }

  return `+84${normalized}`;
};

/**
 * Sinh các biến thể tra cứu số điện thoại Việt Nam (gốc, chỉ số, dạng `0...`, `84...`, `+84...`)
 * để tìm khớp trong DB bất kể bản ghi cũ lưu theo định dạng nào.
 */
export const vnPhoneLookupVariants = (value: string): string[] => {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  const normalized = normalizePhone(trimmed);
  const candidates = new Set<string>([trimmed, digits, normalized]);

  if (digits.startsWith("84") && digits.length >= 11) {
    candidates.add(`+${digits}`);
    candidates.add(`0${digits.slice(2)}`);
  } else if (digits.startsWith("0") && digits.length >= 10) {
    candidates.add(`84${digits.slice(1)}`);
    candidates.add(`+84${digits.slice(1)}`);
  } else if (!trimmed.startsWith("+") && digits.length >= 9) {
    candidates.add(`0${digits}`);
    candidates.add(`84${digits}`);
    candidates.add(`+84${digits}`);
  }

  return Array.from(candidates).filter(Boolean);
};
