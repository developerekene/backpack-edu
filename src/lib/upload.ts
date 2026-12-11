// import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
// import { storage } from "./firebase";

const CLOUDINARY_CLOUD_NAME =
  import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "dilzshtrf";
const CLOUDINARY_UPLOAD_PRESET =
  import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "backpack_blog_unsigned";

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  resourceType: "image" | "video" | "raw";
}

export const isCloudinaryUrl = (url?: string | null): boolean =>
  Boolean(url && /^https?:\/\/res\.cloudinary\.com\//i.test(url.trim()));

export const uploadToCloudinary = async (
  file: File,
  folder = "backpack-blog",
): Promise<CloudinaryUploadResult> => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
  if (folder) {
    formData.append("folder", folder);
  }

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`,
    {
      method: "POST",
      body: formData,
    },
  );

  if (!response.ok) {
    const errText = await response.text();
    console.error("Cloudinary error response:", errText);
    throw new Error(
      `Cloudinary upload failed: ${response.status} ${response.statusText}`,
    );
  }

  const data = await response.json();
  const resourceType =
    data.resource_type === "video" || data.resource_type === "raw"
      ? data.resource_type
      : "image";

  return {
    secureUrl: String(data.secure_url || ""),
    publicId: String(data.public_id || ""),
    resourceType,
  };
};

export const uploadFile = async (file: File): Promise<string> => {
  const uploaded = await uploadToCloudinary(file);
  return uploaded.secureUrl;
};

export const extractCloudinaryUrlsFromPost = (post?: {
  coverImage?: string;
  media?: Array<{ url?: string }>;
  attachments?: Array<{ url?: string }>;
} | null): string[] => {
  if (!post) return [];
  const urls = new Set<string>();
  if (isCloudinaryUrl(post.coverImage)) {
    urls.add(post.coverImage!.trim());
  }
  for (const item of post.media || []) {
    if (isCloudinaryUrl(item?.url)) {
      urls.add(item.url!.trim());
    }
  }
  for (const att of post.attachments || []) {
    if (isCloudinaryUrl(att?.url)) {
      urls.add(att.url!.trim());
    }
  }
  return Array.from(urls);
};

export const deleteCloudinaryAssets = async (urls: string[]): Promise<void> => {
  const cleanUrls = Array.from(
    new Set(urls.map((u) => u.trim()).filter((u) => isCloudinaryUrl(u))),
  );
  if (cleanUrls.length === 0) return;

  try {
    await fetch("/api/cloudinary/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls: cleanUrls }),
    });
  } catch (err) {
    console.warn("Failed to request Cloudinary asset deletion:", err);
  }
};

/**
 * Resizes and compresses an uploaded banner image into a compact Data URL
 * so it persists reliably inside Firestore event documents without exceeding size limits.
 */
export const compressBannerImage = (
  file: File,
  maxWidth = 1200,
  maxHeight = 630,
  quality = 0.82,
): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read banner image."));
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        try {
          let { width, height } = img;
          const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));

          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(src);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const out = canvas.toDataURL("image/jpeg", quality);
          resolve(out.length < src.length ? out : src);
        } catch {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
