import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Sori — Korea Travel Planner', description: 'A little less planning. A little more discovering.' };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
