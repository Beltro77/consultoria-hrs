// Sin proveedor de email: el link de acceso se copia al portapapeles y se muestra para que
// el consultor lo mande por WhatsApp, mail o lo que use. Sirve una sola vez.
export async function mostrarLinkAcceso(link: string, destinatario: string): Promise<void> {
  let copiado = false
  try {
    await navigator.clipboard.writeText(link)
    copiado = true
  } catch { /* sin permiso de portapapeles: queda el cuadro para copiar a mano */ }
  window.prompt(
    `Link de acceso para ${destinatario}${copiado ? ' (ya está copiado)' : ''}.\n` +
      'Mandáselo por el medio que uses. Sirve una sola vez; si pedís otro, este deja de andar.',
    link,
  )
}
