'use client';

import LiveLoading from '../loading';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LiveRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/');
  }, [router]);

  return <LiveLoading />;
}
