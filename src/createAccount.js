// À placer dans src/ (à côté de supabase.js).
// Crée un compte via la fonction serveur "create-account", qui vérifie elle-même
// que l'utilisateur connecté a le droit de créer ce rôle.
import { supabase } from './supabase'

export async function createAccount(body) {
  const { data, error } = await supabase.functions.invoke('create-account', { body })
  if (error) {
    let message = error.message
    try {
      const details = await error.context.json()
      if (details?.error) message = details.error
    } catch { /* message générique conservé */ }
    return { error: message }
  }
  if (data?.error) return { error: data.error }
  return { data }
}