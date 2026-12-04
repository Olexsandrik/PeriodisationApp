"use client";

import { getSupabase } from "./supabase/client";

const BUCKET = "avatars";
const SIZE = 512;

/** Обрізає фото по центру до квадрата і стискає до 512×512 JPEG (iPhone-фото важать мегабайти). */
export async function squareJpeg(file: File, size = SIZE): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Не вдалося відкрити фото. Спробуйте JPG або PNG."));
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Браузер не підтримує обробку фото.");
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Не вдалося стиснути фото."))), "image/jpeg", 0.85),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Шлях файлу в bucket з публічного URL (…/object/public/avatars/<path>). */
export function avatarPathFromUrl(url: string | null): string | null {
  if (!url) return null;
  const marker = `/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length).split("?")[0]);
}

/** Завантажує нове фото в папку користувача і видаляє попереднє. Повертає публічний URL. */
export async function uploadAvatar(userId: string, file: File, previousUrl: string | null): Promise<string> {
  const sb = getSupabase();
  const blob = await squareJpeg(file);
  const path = `${userId}/avatar-${Date.now()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) throw new Error(`Не вдалося завантажити фото: ${error.message}`);
  const prev = avatarPathFromUrl(previousUrl);
  if (prev && prev.startsWith(`${userId}/`)) await sb.storage.from(BUCKET).remove([prev]);
  return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function removeAvatar(userId: string, url: string | null) {
  const prev = avatarPathFromUrl(url);
  if (prev && prev.startsWith(`${userId}/`)) await getSupabase().storage.from(BUCKET).remove([prev]);
}
