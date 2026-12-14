'use client'

import { useEffect, useState } from 'react'

// Aviso para instalar la app (PWA) en el celular o la compu.
// - Chrome, Edge y Android: el navegador dispara "beforeinstallprompt"; lo guardamos y
//   el botón "Instalar" abre el diálogo nativo.
// - iPhone/iPad (Safari): no hay diálogo, así que mostramos cómo hacerlo a mano.
// - Si la app ya está instalada (se abre en modo standalone) no se muestra nada.
// "Ahora no" lo esconde por 7 días en este dispositivo.

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const CLAVE = 'chrs-instalar-oculto-hasta'
const SIETE_DIAS = 7 * 24 * 60 * 60 * 1000

// El evento puede llegar antes de que el componente se monte (la app carga con
// dynamic import): lo capturamos apenas se carga este módulo.
let eventoGuardado: BeforeInstallPromptEvent | null = null
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    eventoGuardado = e as BeforeInstallPromptEvent
    window.dispatchEvent(new Event('chrs-instalable'))
  })
}

function yaInstalada(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function esIOS(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

function oculto(): boolean {
  const hasta = Number(localStorage.getItem(CLAVE) || 0)
  return Date.now() < hasta
}

export default function InstalarApp() {
  const [modo, setModo] = useState<'nada' | 'boton' | 'ios'>('nada')

  useEffect(() => {
    if (yaInstalada() || oculto()) return
    if (eventoGuardado) setModo('boton')
    else if (esIOS()) setModo('ios')

    const alPoder = () => { if (!oculto()) setModo('boton') }
    const alInstalar = () => { eventoGuardado = null; setModo('nada') }
    window.addEventListener('chrs-instalable', alPoder)
    window.addEventListener('appinstalled', alInstalar)
    return () => {
      window.removeEventListener('chrs-instalable', alPoder)
      window.removeEventListener('appinstalled', alInstalar)
    }
  }, [])

  if (modo === 'nada') return null

  async function instalar() {
    if (!eventoGuardado) return
    await eventoGuardado.prompt()
    await eventoGuardado.userChoice
    eventoGuardado = null
    setModo('nada')
  }

  function ahoraNo() {
    localStorage.setItem(CLAVE, String(Date.now() + SIETE_DIAS))
    setModo('nada')
  }

  return (
    <div
      role="dialog"
      aria-label="Instalar la app"
      className="fixed top-0 left-0 right-0 z-50 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      <div className="mx-auto max-w-md rounded-2xl bg-white border border-stone-200 shadow-lg p-4 flex gap-3 items-start">
        <img src="/icon-192.png" alt="" width={40} height={40} className="rounded-xl shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-stone-900">Instalá la app de Catalizar</p>
          {modo === 'boton' ? (
            <p className="text-xs text-stone-500 mt-0.5">
              Se abre como una app, desde tu pantalla de inicio, y te llegan los avisos de nuevos leads.
            </p>
          ) : (
            <p className="text-xs text-stone-500 mt-0.5">
              En Safari tocá <span aria-label="Compartir">Compartir</span> (el cuadrado con la flecha ↑) y
              elegí <strong>“Agregar a inicio”</strong>.
            </p>
          )}
          <div className="flex gap-2 mt-3">
            {modo === 'boton' && (
              <button
                onClick={instalar}
                className="rounded-lg bg-[#1D9E75] text-white text-sm font-medium px-3 py-1.5"
              >
                Instalar
              </button>
            )}
            <button onClick={ahoraNo} className="rounded-lg text-stone-600 text-sm px-3 py-1.5 hover:bg-stone-100">
              Ahora no
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
