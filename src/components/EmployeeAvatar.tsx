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

export function getEmojiChar(avatarUrl?: string, gender?: Gender): string {
  if (avatarUrl === 'emoji:FEMALE') return '👩';
  if (avatarUrl === 'emoji:MALE') return '👨';
  if (avatarUrl === 'emoji:OTHER') return '🧑';
  if (gender === 'FEMALE') return '👩';
  if (gender === 'MALE') return '👨';
  return '🧑';
}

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

export const EmployeeAvatar: React.FC<EmployeeAvatarProps> = ({
  avatarUrl,
  gender,
  name,
  className = 'w-10 h-10 rounded-full border border-slate-200 shrink-0',
  emojiTextClass = 'text-xl',
}) => {
  if (isEmojiPlaceholder(avatarUrl)) {
    const emoji = getEmojiChar(avatarUrl, gender);
    const tint =
      emoji === '👩'
        ? 'bg-rose-50 text-rose-900'
        : emoji === '👨'
        ? 'bg-sky-50 text-sky-900'
        : 'bg-teal-50 text-teal-900';
    return (
      <div
        role="img"
        aria-label={name}
        className={`${className} ${tint} flex items-center justify-center select-none`}
      >
        <span className={`${emojiTextClass} leading-none`}>{emoji}</span>
      </div>
    );
  }

  return (
    <img
      src={avatarUrl}
      alt={name}
      referrerPolicy="no-referrer"
      className={`${className} object-cover`}
    />
  );
};
