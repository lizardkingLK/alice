function encodeObjectPath(objectPath: string): string {
  return objectPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function objectPathFromPrefixedUrl(
  current: string,
  marker: string
): string | null {
  const index = current.indexOf(marker);
  if (index === -1) {
    return null;
  }
  const objectPath = decodeURIComponent(current.slice(index + marker.length));
  return objectPath.length > 0 ? objectPath : null;
}

/**
 * Rewrite a stored public image URL onto the current R2 public base.
 * Accepts legacy Supabase public URLs and mistaken S3 API URLs that included
 * the bucket name in the path.
 */
export function rewritePublicUrl(
  current: string,
  oldBucket: string,
  r2Bucket: string,
  publicBaseUrl: string
): string | null {
  const nextBase = publicBaseUrl.replace(/\/$/, '');
  if (current.startsWith(`${nextBase}/`)) {
    return null;
  }

  const supabasePath = objectPathFromPrefixedUrl(
    current,
    `/storage/v1/object/public/${oldBucket}/`
  );
  if (supabasePath) {
    return `${nextBase}/${encodeObjectPath(supabasePath)}`;
  }

  try {
    const parsed = new URL(current);
    if (!parsed.hostname.endsWith('.r2.cloudflarestorage.com')) {
      return null;
    }
    for (const bucket of [r2Bucket, oldBucket]) {
      const prefix = `/${bucket}/`;
      if (parsed.pathname.startsWith(prefix)) {
        const objectPath = decodeURIComponent(
          parsed.pathname.slice(prefix.length)
        );
        if (objectPath.length === 0) {
          return null;
        }
        return `${nextBase}/${encodeObjectPath(objectPath)}`;
      }
    }
  } catch {
    return null;
  }

  return null;
}
