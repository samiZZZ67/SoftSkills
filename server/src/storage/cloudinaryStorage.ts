import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { env } from '../config/env.js';

export type CloudinaryResourceType = 'raw' | 'image';

export interface StoredCloudinaryAsset {
  publicId: string;
  resourceType: CloudinaryResourceType;
  url: string;
  bytes: number;
}

export interface StorageBackend {
  isConfigured(): boolean;
  uploadRawFromFile(params: {
    filePath: string;
    folder: string;
    filename: string;
  }): Promise<StoredCloudinaryAsset>;
  uploadRawBuffer(params: {
    content: string | Buffer;
    folder: string;
    filename: string;
  }): Promise<StoredCloudinaryAsset>;
  uploadImageFromFile(params: {
    filePath: string;
    folder: string;
    filename: string;
  }): Promise<StoredCloudinaryAsset>;
  downloadAssetToFile(params: {
    publicId: string;
    resourceType: CloudinaryResourceType;
    destPath: string;
  }): Promise<void>;
  fetchRawText(params: {
    publicId: string;
    resourceType?: CloudinaryResourceType;
  }): Promise<string>;
  fetchRawStream(params: {
    publicId: string;
    resourceType?: CloudinaryResourceType;
  }): Promise<Readable>;
  getSignedUrl(
    publicId: string,
    resourceType: CloudinaryResourceType
  ): string;
  deleteAsset(params: {
    publicId: string;
    resourceType?: CloudinaryResourceType;
  }): Promise<void>;
  deleteCourseFolder(courseId: string): Promise<void>;
}

let configuredSignature = '';

function ensureCloudinaryConfigured(): void {
  if (
    !env.cloudinaryCloudName ||
    !env.cloudinaryApiKey ||
    !env.cloudinaryApiSecret
  ) {
    throw new Error(
      'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured.'
    );
  }
  const sig = `${env.cloudinaryCloudName}:${env.cloudinaryApiKey}`;
  if (configuredSignature !== sig) {
    cloudinary.config({
      cloud_name: env.cloudinaryCloudName,
      api_key: env.cloudinaryApiKey,
      api_secret: env.cloudinaryApiSecret,
      secure: true,
    });
    configuredSignature = sig;
  }
}

export function sanitizeStorageFilename(name: string): string {
  const cleaned = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || 'file';
}

function buildFolderPath(subFolder: string): string {
  const cleanSub = subFolder.replace(/^\/+|\/+$/g, '');
  return env.cloudinaryBaseFolder
    ? `${env.cloudinaryBaseFolder}/${cleanSub}`
    : cleanSub;
}

function getAuthenticatedDeliveryUrls(
  publicId: string,
  resourceType: CloudinaryResourceType
): string[] {
  ensureCloudinaryConfigured();
  const signedCdnUrl = cloudinary.url(publicId, {
    resource_type: resourceType,
    type: 'authenticated',
    sign_url: true,
    secure: true,
  });

  const expiresAt = Math.floor(Date.now() / 1000) + 900;
  const apiDownloadUrl = cloudinary.utils.private_download_url(publicId, '', {
    resource_type: resourceType,
    type: 'authenticated',
    attachment: false,
    expires_at: expiresAt,
  });

  return [signedCdnUrl, apiDownloadUrl];
}

async function fetchFromSignedCandidates(
  publicId: string,
  resourceType: CloudinaryResourceType
): Promise<Response> {
  const urls = getAuthenticatedDeliveryUrls(publicId, resourceType);
  let lastError: string = 'Cloudinary asset fetch failed.';

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(60000),
      });
      if (response.ok && response.body) {
        return response;
      }
      lastError = `Cloudinary returned HTTP ${response.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  throw new Error(`Failed to fetch Cloudinary asset "${publicId}": ${lastError}`);
}

const defaultCloudinaryStorage: StorageBackend = {
  isConfigured(): boolean {
    return Boolean(
      env.cloudinaryCloudName &&
        env.cloudinaryApiKey &&
        env.cloudinaryApiSecret
    );
  },

  async uploadRawFromFile({ filePath, folder, filename }) {
    ensureCloudinaryConfigured();
    const safeName = sanitizeStorageFilename(filename);
    const fullFolder = buildFolderPath(folder);
    const publicId = `${fullFolder}/${safeName}`;

    // Stream directly from disk to Cloudinary without loading the whole file into Node memory
    const uploaded = await cloudinary.uploader.upload(filePath, {
      resource_type: 'raw',
      type: 'authenticated',
      public_id: publicId,
      unique_filename: false,
      overwrite: true,
      timeout: 120000,
    });

    return {
      publicId: uploaded.public_id,
      resourceType: 'raw',
      url: uploaded.secure_url,
      bytes: uploaded.bytes,
    };
  },

  async uploadRawBuffer({ content, folder, filename }) {
    ensureCloudinaryConfigured();
    const safeName = sanitizeStorageFilename(filename);
    const fullFolder = buildFolderPath(folder);
    const publicId = `${fullFolder}/${safeName}`;
    const buffer =
      typeof content === 'string' ? Buffer.from(content, 'utf-8') : content;

    const uploaded = await new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          resource_type: 'raw',
          type: 'authenticated',
          public_id: publicId,
          unique_filename: false,
          overwrite: true,
          timeout: 120000,
        },
        (err, result) => {
          if (err || !result) {
            reject(err || new Error('Cloudinary stream upload returned empty result.'));
            return;
          }
          resolve(result);
        }
      );
      Readable.from(buffer).pipe(stream);
    });

    return {
      publicId: uploaded.public_id,
      resourceType: 'raw',
      url: uploaded.secure_url,
      bytes: uploaded.bytes,
    };
  },

  async uploadImageFromFile({ filePath, folder, filename }) {
    ensureCloudinaryConfigured();
    const parsed = path.parse(sanitizeStorageFilename(filename));
    const fullFolder = buildFolderPath(folder);
    const publicId = `${fullFolder}/${parsed.name}`;

    const uploaded = await cloudinary.uploader.upload(filePath, {
      resource_type: 'image',
      type: 'authenticated',
      public_id: publicId,
      unique_filename: false,
      overwrite: true,
      timeout: 120000,
    });

    return {
      publicId: uploaded.public_id,
      resourceType: 'image',
      url: uploaded.secure_url,
      bytes: uploaded.bytes,
    };
  },

  async downloadAssetToFile({ publicId, resourceType, destPath }) {
    const response = await fetchFromSignedCandidates(publicId, resourceType);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const nodeStream = Readable.fromWeb(
      response.body as unknown as import('node:stream/web').ReadableStream
    );
    await pipeline(nodeStream, fs.createWriteStream(destPath));
  },

  async fetchRawText({ publicId, resourceType = 'raw' }) {
    const response = await fetchFromSignedCandidates(publicId, resourceType);
    return response.text();
  },

  async fetchRawStream({ publicId, resourceType = 'raw' }) {
    const response = await fetchFromSignedCandidates(publicId, resourceType);
    return Readable.fromWeb(
      response.body as unknown as import('node:stream/web').ReadableStream
    );
  },

  getSignedUrl(publicId, resourceType) {
    return getAuthenticatedDeliveryUrls(publicId, resourceType)[0];
  },

  async deleteAsset({ publicId, resourceType = 'raw' }) {
    if (!this.isConfigured() || !publicId) return;
    ensureCloudinaryConfigured();
    await cloudinary.uploader
      .destroy(publicId, {
        resource_type: resourceType,
        type: 'authenticated',
        invalidate: true,
      })
      .catch(() => {});
  },

  async deleteCourseFolder(courseId) {
    if (!this.isConfigured()) return;
    ensureCloudinaryConfigured();

    const rawPrefixes = [
      buildFolderPath(`courses/${courseId}`),
      buildFolderPath(`extracted/${courseId}`),
      buildFolderPath(`lessons/${courseId}`),
    ];
    const imagePrefix = buildFolderPath(`images/${courseId}`);

    for (const prefix of rawPrefixes) {
      await cloudinary.api
        .delete_resources_by_prefix(prefix, {
          resource_type: 'raw',
          type: 'authenticated',
        })
        .catch(() => {});
    }
    await cloudinary.api
      .delete_resources_by_prefix(imagePrefix, {
        resource_type: 'image',
        type: 'authenticated',
      })
      .catch(() => {});
  },
};

let activeStorage: StorageBackend = defaultCloudinaryStorage;

export function getStorage(): StorageBackend {
  return activeStorage;
}

export function setStorageForTest(backend: StorageBackend | null): void {
  activeStorage = backend ?? defaultCloudinaryStorage;
}
