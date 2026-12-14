import type { Metadata } from 'next'
import AppShellWrapper from '@/components/AppShellWrapper'

// El manifest va solo en la app interna: así el formulario público (/intake) no se
// ofrece para instalar.
export const metadata: Metadata = {
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'Catalizar', statusBarStyle: 'default' },
  icons: { apple: '/apple-touch-icon.png' },
}

export default function Home() {
  return <AppShellWrapper />
}
