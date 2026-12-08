'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';

export function useDebouncedSearch(
  initialSearch: string,
  delay = 400,
  searchParamKey = 'search'
) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync external URL/server search resets and cancel any pending stale debounce.
  useEffect(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSearchQuery(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    const currentSearch = searchParams.get(searchParamKey) ?? '';
    if (searchQuery === currentSearch) {
      return;
    }

    const delayDebounceFn = setTimeout(() => {
      timerRef.current = null;
      const params = new URLSearchParams(searchParams.toString());
      if (searchQuery) {
        params.set(searchParamKey, searchQuery);
      } else {
        params.delete(searchParamKey);
      }
      params.set('page', '1'); // reset page
      router.push(`${pathname}?${params.toString()}`);
    }, delay);

    timerRef.current = delayDebounceFn;

    return () => {
      clearTimeout(delayDebounceFn);
      if (timerRef.current === delayDebounceFn) {
        timerRef.current = null;
      }
    };
  }, [searchQuery, pathname, router, searchParams, delay, searchParamKey]);

  return {
    searchQuery,
    setSearchQuery,
  };
}
