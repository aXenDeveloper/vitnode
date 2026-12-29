import type { S3Client } from "@aws-sdk/client-s3";
import type { StorageMultipart } from "@vitnode/api/models/storage";

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";

/** Presigned PUTs can write only numbered parts in a private staging bucket. */
export const stagedMultipart = (
  client: () => S3Client,
  bucket: string,
): StorageMultipart => {
  const abort: StorageMultipart["abort"] = async (key, uploadId) => {
    await client().send(
      new AbortMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        UploadId: uploadId,
      }),
    );
  };

  return {
    abort,
    start: async (key, sizes, expiresIn) => {
      const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
      const source = client();
      const { UploadId } = await source.send(
        new CreateMultipartUploadCommand({
          Bucket: bucket,
          Key: key,
          ContentType: "application/octet-stream",
        }),
      );
      if (!UploadId) throw new Error("Missing multipart identifier.");
      try {
        const urls = await Promise.all(
          sizes.map(async (size, index) => {
            const url = await getSignedUrl(
              source,
              new UploadPartCommand({
                Bucket: bucket,
                Key: key,
                UploadId,
                PartNumber: index + 1,
                ContentLength: size,
              }),
              { expiresIn, signableHeaders: new Set(["content-length"]) },
            );
            const parsed = new URL(url);
            if (
              parsed.protocol !== "https:" ||
              !parsed.searchParams
                .get("X-Amz-SignedHeaders")
                ?.split(";")
                .includes("content-length")
            ) {
              throw new Error(
                "The storage adapter must sign the exact part size over HTTPS.",
              );
            }
            return url;
          }),
        );
        return { uploadId: UploadId, urls };
      } catch (error) {
        await abort(key, UploadId).catch(() => undefined);
        throw error;
      }
    },
    complete: async (key, uploadId, tags) => {
      await client().send(
        new CompleteMultipartUploadCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: {
            Parts: tags.map((ETag, index) => ({ ETag, PartNumber: index + 1 })),
          },
        }),
      );
    },
  };
};
