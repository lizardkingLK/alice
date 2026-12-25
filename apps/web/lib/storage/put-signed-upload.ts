export type SignedUploadTarget = {
  readonly signedUrl: string;
  readonly method?: string;
  readonly headers?: {
    readonly 'Content-Type'?: string;
  };
};

/** PUT a file to a presigned R2 upload URL. */
export async function putSignedUpload(
  target: SignedUploadTarget,
  file: File,
  contentType: string
): Promise<void> {
  const response = await fetch(target.signedUrl, {
    method: target.method ?? 'PUT',
    body: file,
    headers: {
      'Content-Type': target.headers?.['Content-Type'] ?? contentType,
    },
  });

  if (!response.ok) {
    throw new Error('File upload failed.');
  }
}
