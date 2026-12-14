'use client'

import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import InstalarApp from '@/components/InstalarApp'

const AppShell = dynamic(() => import('@/components/AppShell'), { ssr: false })

export default function AppShellWrapper() {
  // Registra el service worker de la app (el mismo de los avisos push) apenas se abre,
  // sin pedir permisos: ayuda a que el navegador la ofrezca para instalar y reemplaza
  // el service worker viejo de Workbox en los dispositivos que lo tengan.
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/push-sw.js').catch(() => { /* sin SW igual anda */ })
    }
  }, [])

  return (
    <>
      <InstalarApp />
      <AppShell />
    </>
  )
}
