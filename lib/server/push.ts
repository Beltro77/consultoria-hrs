import 'server-only'
import webpush from 'web-push'
import { q } from './db'

// Aviso push a los consultores cuando entra un lead por /intake. Nunca lanza: si el push
// falla o no está configurado, el lead ya quedó guardado igual.
export async function avisarLeadNuevo(empresa: string, contactoNombre: string): Promise<void> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) {
    console.error('Push no configurado: faltan VAPID_PRIVATE_KEY / NEXT_PUBLIC_VAPID_PUBLIC_KEY')
    return
  }
  try {
    webpush.setVapidDetails('mailto:beltran@catalizar.com.ar', pub, priv)
    const subs = await q<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s
         JOIN profiles p ON p.user_id = s.user_id AND p.role = 'consultant'`,
    )
    const payload = JSON.stringify({
      title: 'Nuevo lead en /intake',
      body: `${contactoNombre} — ${empresa}`,
      url: process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '/',
    })
    const vencidas: string[] = []
    await Promise.all(subs.map(async sub => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { timeout: 10_000 })
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) vencidas.push(sub.id)
        else console.error('Error enviando push:', err?.statusCode ?? err)
      }
    }))
    // Suscripciones que el navegador dio de baja (404/410): se sacan.
    if (vencidas.length) await q(`DELETE FROM push_subscriptions WHERE id = ANY($1::uuid[])`, [vencidas])
  } catch (err) {
    console.error('Error avisando lead nuevo:', err)
  }
}
