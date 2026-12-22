import React from 'react';
import type { Gender } from '../types';

export function getGenderEmojiPlaceholder(gender?: Gender): string {
  if (gender === 'FEMALE') return 'emoji:FEMALE';
  if (gender === 'MALE') return 'emoji:MALE';
  return 'emoji:OTHER';
}

export function isEmojiPlaceholder(avatarUrl?: string): boolean {
  return !avatarUrl || avatarUrl.startsWith('emoji:');
}

function isFemaleAvatar(avatarUrl?: string, gender?: Gender): boolean {
  if (avatarUrl === 'emoji:FEMALE') return true;
  if (avatarUrl === 'emoji:MALE' || avatarUrl === 'emoji:OTHER') return false;
  return gender === 'FEMALE';
}

const MaleWithTieSymbol: React.FC = () => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-full"
    aria-hidden="true"
  >
    <rect width="64" height="64" fill="#F0FDFA" />
    {/* Suit shoulders */}
    <path
      d="M10 64C10.8 48.5 19.6 42.5 32 42.5C44.4 42.5 53.2 48.5 54 64H10Z"
      fill="#1E293B"
    />
    {/* Shirt & collar */}
    <path d="M24.5 42.8L32 59.5L39.5 42.8H24.5Z" fill="#FFFFFF" />
    <path d="M24.5 42.8L29.2 46.5L26.2 49.5L22.5 44.5L24.5 42.8Z" fill="#E2E8F0" />
    <path d="M39.5 42.8L34.8 46.5L37.8 49.5L41.5 44.5L39.5 42.8Z" fill="#E2E8F0" />
    {/* Tie (teal-600 theme accent) */}
    <path d="M29.6 43.2H34.4L33.4 46.8H30.6L29.6 43.2Z" fill="#0D9488" />
    <path d="M30.6 46.8H33.4L34.9 57.5L32 61.5L29.1 57.5L30.6 46.8Z" fill="#0F766E" />
    {/* Neck */}
    <rect x="28.2" y="34.5" width="7.6" height="9" rx="3" fill="#CBD5E1" />
    {/* Head */}
    <circle cx="32" cy="25" r="10.2" fill="#E2E8F0" stroke="#334155" strokeWidth="1.4" />
    {/* Short male hair */}
    <path
      d="M21.8 24.2C21.8 16.4 26.2 12.6 32 12.6C37.8 12.6 42.2 16.4 42.2 24.2C40.5 20.5 36.8 18.8 32 18.8C27.2 18.8 23.5 20.5 21.8 24.2Z"
      fill="#1E293B"
    />
  </svg>
);

const FemaleWithTieSymbol: React.FC = () => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full h-full"
    aria-hidden="true"
  >
    <rect width="64" height="64" fill="#F0FDFA" />
    {/* Back hair behind head & shoulders */}
    <path
      d="M17.5 41.5C17.2 25.5 20 12.2 32 12.2C44 12.2 46.8 25.5 46.5 41.5C44.5 43.2 41.8 43.5 40 42.5V34H24V42.5C22.2 43.5 19.5 43.2 17.5 41.5Z"
      fill="#1E293B"
    />
    {/* Tailored blazer shoulders */}
    <path
      d="M12 64C12.8 49.2 20.8 43 32 43C43.2 43 51.2 49.2 52 64H12Z"
      fill="#1E293B"
    />
    {/* Shirt & collar */}
    <path d="M25 43.2L32 59.5L39 43.2H25Z" fill="#FFFFFF" />
    <path d="M25 43.2L29.4 46.8L26.6 49.6L23.2 44.8L25 43.2Z" fill="#E2E8F0" />
    <path d="M39 43.2L34.6 46.8L37.4 49.6L40.8 44.8L39 43.2Z" fill="#E2E8F0" />
    {/* Tie (teal-600 theme accent) */}
    <path d="M29.7 43.5H34.3L33.3 47H30.7L29.7 43.5Z" fill="#0D9488" />
    <path d="M30.7 47H33.3L34.7 57.5L32 61.5L29.3 57.5L30.7 47Z" fill="#0F766E" />
    {/* Neck */}
    <rect x="28.5" y="34.5" width="7" height="9" rx="3" fill="#CBD5E1" />
    {/* Head */}
    <circle cx="32" cy="25.2" r="9.8" fill="#E2E8F0" stroke="#334155" strokeWidth="1.4" />
    {/* Parted front hair */}
    <path
      d="M22.2 24.5C22.4 17 26.6 13.5 32 13.5C37.4 13.5 41.6 17 41.8 24.5C39.2 21.8 36 19.6 32.8 18.8C29.4 20.6 25.5 22.2 22.2 24.5Z"
      fill="#1E293B"
    />
  </svg>
);

export async function readAvatarFileAsDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error('Please choose a PNG, JPG, WEBP, or GIF image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image file must be under 5 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read selected file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/gif' && rawDataUrl.length <= 380000) {
    return rawDataUrl;
  }

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL('image/jpeg', 0.85);
      if (out.length > 380000) {
        reject(new Error('Compressed image is still too large. Please pick a smaller image.'));
        return;
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = rawDataUrl;
  });
}

interface EmployeeAvatarProps {
  avatarUrl?: string;
  gender?: Gender;
  name: string;
  className?: string;
  emojiTextClass?: string;
}

function getSafeAvatarSrc(raw?: string): string | null {
  const val = (raw || '').trim();
  if (!val || val.startsWith('emoji:')) return null;
  if (
    (val.startsWith('/assets/') || val.startsWith('/src/assets/')) &&
    val.length <= 300 &&
    !/[<>'"\s]/.test(val)
  ) {
    return val;
  }
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val) &&
    val.length <= 450000
  ) {
    return val;
  }
  try {
    const parsed = new URL(val);
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if ((parsed.protocol === 'https:' || isLocalHttp) && val.length <= 500) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const EmployeeAvatar: React.FC<EmployeeAvatarProps> = ({
  avatarUrl,
  gender,
  name,
  className = 'w-10 h-10 rounded-full border border-slate-200 shrink-0',
}) => {
  const safeSrc = getSafeAvatarSrc(avatarUrl);
  if (isEmojiPlaceholder(avatarUrl) || !safeSrc) {
    const showFemale = isFemaleAvatar(avatarUrl, gender);
    return (
      <div
        role="img"
        aria-label={name}
        className={`${className} overflow-hidden bg-teal-50 flex items-center justify-center select-none`}
      >
        {showFemale ? <FemaleWithTieSymbol /> : <MaleWithTieSymbol />}
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={name}
      referrerPolicy="no-referrer"
      className={`${className} object-cover`}
    />
  );
};
