import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Bom Voyage — Travel Planner', description: 'Turn inspiration into your next adventure.' };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
