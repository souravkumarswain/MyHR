export function getSafeCompanyLogoSrc(raw?: string): string | null {
  const val = (raw || '').trim();
  if (!val) return null;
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
    if (
      (parsed.protocol === 'https:' || isLocalHttp) &&
      val.length <= 500
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function readCompanyLogoFileAsDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error('Please choose a PNG, JPG, WEBP, or GIF logo image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Logo image file must be under 5 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read selected logo file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read logo file.'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/gif' && rawDataUrl.length <= 380000) {
    return rawDataUrl;
  }

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 320;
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

      // Preserve transparency for logos using PNG when within size budget
      const pngOut = canvas.toDataURL('image/png');
      if (pngOut.length <= 380000) {
        resolve(pngOut);
        return;
      }

      const webpOut = canvas.toDataURL('image/webp', 0.88);
      if (webpOut.length <= 380000 && webpOut.startsWith('data:image/webp')) {
        resolve(webpOut);
        return;
      }

      const jpegOut = canvas.toDataURL('image/jpeg', 0.86);
      if (jpegOut.length <= 380000) {
        resolve(jpegOut);
        return;
      }

      reject(
        new Error('Logo image is still too large after compression. Please pick a smaller image.')
      );
    };
    img.onerror = () => reject(new Error('Invalid logo image file.'));
    img.src = rawDataUrl;
  });
}
