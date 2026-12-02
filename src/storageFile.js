// À placer dans src/ (à côté de supabase.js).
// Fichiers privés : on ne stocke plus un lien public, mais le chemin du fichier.
// À l'affichage, on demande au serveur un lien temporaire, valable quelques
// minutes, qu'il ne délivre qu'à une personne connectée de la bonne agence.
import { supabase } from './supabase'

// Nom de fichier sans espaces ni accents (certains caractères sont refusés par le stockage)
export function safeFileName(name) {
  return (name || 'fichier')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(-120)
}

// value = chemin dans l'espace privé, ou ancien lien public (http...) conservé tel quel
export async function getFileUrl(bucket, value, options = {}) {
  if (!value) return null
  if (value.startsWith('http')) return value
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(value, 600, options)
  if (error) {
    console.error('Lien temporaire impossible:', error)
    return null
  }
  return data.signedUrl
}