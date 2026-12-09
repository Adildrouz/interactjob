import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  alternates: { canonical: 'https://www.interactjob.ma/offres' },
};

export default function OffersLayout({ children }: { children: ReactNode }) {
  return children;
}
