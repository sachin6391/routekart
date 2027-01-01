import type { UploadSignature } from '@routekart/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { apiFetch } from '@/lib/api-client';
import { ApiError, networkError, timeoutError } from '@/lib/api-error';

/**
 * Proof photos: taken with the camera only (never the gallery, so an old photo cannot be used),
 * made smaller on the phone, then uploaded straight to Cloudinary with a signature from the API.
 * The Cloudinary secret stays on the server.
 */

const MAX_WIDTH = 1280;
const QUALITY = 0.6;
const UPLOAD_TIMEOUT_MS = 60_000;

export type TakePhotoResult =
  | { kind: 'photo'; uri: string; width: number | null }
  | { kind: 'cancelled' }
  | { kind: 'no-permission' };

export async function takePhoto(): Promise<TakePhotoResult> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { kind: 'no-permission' };
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1, // compressed once, below
    exif: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset
    ? { kind: 'photo', uri: asset.uri, width: asset.width > 0 ? asset.width : null }
    : { kind: 'cancelled' };
}

/** At most 1280 px wide, JPEG quality 0.6: a few hundred KB instead of several MB. */
export async function compressPhoto(uri: string, width: number | null): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  if (width === null || width > MAX_WIDTH) context.resize({ width: MAX_WIDTH });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: QUALITY, format: SaveFormat.JPEG });
  return saved.uri;
}

const getSignature = () => apiFetch<UploadSignature>('/uploads/signature');

interface CloudinaryResponse {
  secure_url?: string;
  error?: { message?: string };
}

function uploadError(message: string): ApiError {
  return new ApiError(0, 'UPLOAD_FAILED', `${message}\nPhoto upload nahi hua, dobara try karo.`);
}

/**
 * Uploads with XMLHttpRequest because fetch has no upload progress. Resolves with the photo's
 * https URL on Cloudinary.
 */
function postToCloudinary(
  sig: UploadSignature,
  fileUri: string,
  onProgress: (fraction: number) => void,
): Promise<string> {
  const form = new FormData();
  // React Native's FormData takes a { uri, name, type } object for a file; the DOM types
  // only know Blob, hence the cast.
  form.append('file', { uri: fileUri, name: 'proof.jpg', type: 'image/jpeg' } as unknown as Blob);
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('folder', sig.folder);
  form.append('signature', sig.signature);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', sig.uploadUrl);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: CloudinaryResponse = {};
      try {
        body = JSON.parse(xhr.responseText) as CloudinaryResponse;
      } catch {
        // not JSON: handled below
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.secure_url) resolve(body.secure_url);
      else reject(uploadError(body.error?.message ?? `Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(networkError());
    xhr.ontimeout = () => reject(timeoutError());
    xhr.send(form);
  });
}

export async function uploadProofPhoto(
  fileUri: string,
  onProgress: (fraction: number) => void,
): Promise<string> {
  const sig = await getSignature();
  onProgress(0);
  const url = await postToCloudinary(sig, fileUri, onProgress);
  onProgress(1);
  return url;
}
