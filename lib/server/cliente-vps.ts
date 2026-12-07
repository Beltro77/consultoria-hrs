// VPS de Catalizar: la base tiene que ser la del cliente (CLIENTE) y el usuario, su dueño.
// Si se pega la cadena de otro cliente, el servidor no arranca sano (instrumentation.ts):
// /healthz da 500, Docker lo marca unhealthy y Coolify mantiene la versión anterior.
export function verificarCliente(url: string, cliente = process.env.CLIENTE): void {
  if (!cliente) throw new Error('Falta CLIENTE (nombre del cliente en el VPS de Catalizar)')
  const u = new URL(url)
  const base = decodeURIComponent(u.pathname.slice(1))
  const usuario = decodeURIComponent(u.username)
  if (base !== cliente || usuario !== cliente) {
    throw new Error(`DATABASE_URL de otro cliente (base "${base}", usuario "${usuario}"; se esperaba "${cliente}")`)
  }
}

// Fuera de una base local: estamos en el VPS.
export function enVps(url = process.env.DATABASE_URL): boolean {
  return Boolean(url) && !/@(localhost|127\.0\.0\.1)[:/]/.test(url!)
}
