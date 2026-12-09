import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  alternates: { canonical: 'https://www.interactjob.ma/offres/remote' },
};

export default function RemoteOffersLayout({ children }: { children: ReactNode }) {
  return children;
}
