import type { Metadata } from 'next'
import AccesoForm from '@/components/AccesoForm'

export const metadata: Metadata = {
  title: 'Elegí tu contraseña — Consultoria hrs',
  robots: { index: false, follow: false },
  // El link lleva el token en el fragmento (#): que no viaje a otros sitios como referer.
  referrer: 'no-referrer',
}

export default function AccesoPage() {
  return <AccesoForm />
}
