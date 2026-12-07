'use client'

// Página del link de acceso (invitación o cambio de contraseña). El token viene en el
// fragmento de la URL (/acceso#<token>): no llega al servidor salvo por estas acciones.
import { useEffect, useRef, useState } from 'react'
import { usarLinkAcceso, verLinkAcceso } from '@/lib/acciones/auth'
import { envolver } from '@/lib/llamar'
import { Btn, Input, Label } from '@/components/ui'

const ver = envolver(verLinkAcceso)
const usar = envolver(usarLinkAcceso)
const MIN = 10

export default function AccesoForm() {
  const [token, setToken] = useState('')
  const [info, setInfo] = useState<{ email: string; tipo: 'invitacion' | 'reseteo' } | null>(null)
  const [clave, setClave] = useState('')
  const [repetir, setRepetir] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const leido = useRef(false)

  useEffect(() => {
    if (leido.current) return
    leido.current = true
    const t = window.location.hash.slice(1)
    // Sacar el token de la barra de direcciones y del historial.
    history.replaceState(null, '', window.location.pathname)
    setToken(t)
    if (!t) { setError('Falta el link de acceso.'); setCargando(false); return }
    ver(t).then(setInfo).catch(e => setError((e as Error).message)).finally(() => setCargando(false))
  }, [])

  async function guardar() {
    setError('')
    if (clave.length < MIN) { setError(`La contraseña tiene que tener al menos ${MIN} caracteres.`); return }
    if (clave !== repetir) { setError('Las dos contraseñas no coinciden.'); return }
    setGuardando(true)
    try {
      await usar(token, clave)
      window.location.replace('/')
    } catch (e) {
      setError((e as Error).message)
      setGuardando(false)
    }
  }

  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-3xl p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-stone-900 mb-2">
          {info?.tipo === 'reseteo' ? 'Nueva contraseña' : 'Elegí tu contraseña'}
        </h1>
        {cargando && <p className="text-sm text-stone-500">Verificando el link...</p>}
        {!cargando && info && (
          <p className="text-sm text-stone-500 mb-4">
            Cuenta: <span className="text-stone-800">{info.email}</span>. El link sirve una sola vez.
          </p>
        )}
        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>
        )}
        {!cargando && info && (
          <>
            <Label>Contraseña (mínimo {MIN} caracteres)</Label>
            <Input type="password" autoComplete="new-password" value={clave} onChange={e => setClave(e.target.value)} />
            <Label>Repetila</Label>
            <Input type="password" autoComplete="new-password" value={repetir} onChange={e => setRepetir(e.target.value)} />
            <div className="mt-6">
              <Btn onClick={guardar} className="w-full">{guardando ? 'Guardando...' : 'Guardar e ingresar'}</Btn>
            </div>
          </>
        )}
        {!cargando && !info && (
          <a href="/" className="text-sm text-stone-600 underline">Ir al inicio de sesión</a>
        )}
      </div>
    </div>
  )
}
