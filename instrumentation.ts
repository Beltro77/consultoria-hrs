// Arranque del servidor (Next lo llama una vez, antes de atender pedidos). Solo en Node
// (Next también arma este archivo para edge; ver node_modules/next/dist/docs, instrumentation).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node')
  }
}
