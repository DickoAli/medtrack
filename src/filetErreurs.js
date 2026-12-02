// =============================================================================
// MEDTRACK — Filet de sécurité : plus aucune erreur silencieuse
// =============================================================================
// À placer dans src/, puis importer EN PREMIÈRE LIGNE de src/main.jsx :
//     import './filetErreurs'
//
// Toute requête vers la base ou le stockage qui échoue affiche un bandeau rouge
// en bas de l'écran, avec la raison en clair. Ça couvre tous les écrans,
// y compris ceux qui ne vérifiaient pas les erreurs.
// =============================================================================

const SUIVI = /\/rest\/v1\/|\/storage\/v1\/object/

// Traduction des erreurs les plus courantes
function traduire(body, status) {
  const msg = (body && (body.message || body.error || body.msg)) || ''
  const code = body && body.code

  if (status === 401) return 'Votre session a expiré. Rechargez la page et reconnectez-vous.'
  if (code === '42501' || /row-level security|permission denied/i.test(msg) || status === 403) {
    return "Action refusée : votre compte n'a pas les droits pour cette opération."
  }
  if (code === '23505' || /duplicate key/i.test(msg)) return 'Cet élément existe déjà.'
  if (code === '23503' || /foreign key/i.test(msg)) {
    return 'Opération impossible : cet élément est lié à d\'autres données.'
  }
  if (code === '23502' || /null value/i.test(msg)) return 'Un champ obligatoire est vide.'
  if (status === 413 || /too large|exceeded the maximum/i.test(msg)) return 'Fichier trop volumineux.'
  return msg ? `Erreur : ${msg}` : `Erreur du serveur (code ${status}).`
}

// --- Bandeau d'alerte ---------------------------------------------------------
let zone = null
const recents = new Map()

function signaler(texte, action) {
  // Le même message n'est pas répété plus d'une fois toutes les 5 secondes
  const now = Date.now()
  if (recents.has(texte) && now - recents.get(texte) < 5000) return
  recents.set(texte, now)

  if (!zone) {
    zone = document.createElement('div')
    zone.setAttribute('role', 'alert')
    Object.assign(zone.style, {
      position: 'fixed', left: '50%', bottom: '88px', transform: 'translateX(-50%)',
      zIndex: '99999', display: 'flex', flexDirection: 'column', gap: '8px',
      width: 'min(92vw, 460px)', pointerEvents: 'none',
    })
    document.body.appendChild(zone)
  }

  const item = document.createElement('div')
  Object.assign(item.style, {
    background: '#DC2626', color: '#fff', borderRadius: '10px', padding: '12px 14px',
    fontSize: '13px', lineHeight: '1.4', fontFamily: 'inherit',
    boxShadow: '0 4px 14px rgba(0,0,0,0.2)', pointerEvents: 'auto', cursor: 'pointer',
  })
  item.innerHTML = '<strong style="display:block;margin-bottom:2px">⚠️ Non enregistré</strong>'
  const p = document.createElement('span')
  p.textContent = texte
  item.appendChild(p)
  if (action) {
    const d = document.createElement('span')
    d.textContent = ` (${action})`
    d.style.opacity = '0.75'
    item.appendChild(d)
  }
  item.title = 'Toucher pour fermer'
  item.onclick = () => item.remove()
  zone.appendChild(item)
  setTimeout(() => item.remove(), 9000)
}

// --- Interception des requêtes -----------------------------------------------
if (typeof window !== 'undefined' && window.fetch && !window.__medtrackFilet) {
  window.__medtrackFilet = true
  const fetchOriginal = window.fetch.bind(window)

  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || ''
    const methode = ((init && init.method) || (input && input.method) || 'GET').toUpperCase()
    const suivi = SUIVI.test(url) && methode !== 'HEAD'
    const lecture = methode === 'GET'

    try {
      const res = await fetchOriginal(input, init)
      // 406 = "aucune ligne trouvée" sur une recherche d'un seul élément : normal
      if (suivi && !res.ok && res.status !== 406) {
        const table = (url.match(/\/rest\/v1\/([a-z_]+)/) || [])[1]
        res.clone().json()
          .then(body => {
            console.error('[MedTrack] requête refusée', methode, url, body)
            signaler(traduire(body, res.status), table ? `${lecture ? 'lecture' : 'écriture'} · ${table}` : null)
          })
          .catch(() => signaler(traduire(null, res.status)))
      }
      return res
    } catch (e) {
      // Hors connexion, l'application délégué enregistre en local : pas d'alerte
      if (suivi && navigator.onLine) {
        signaler("Le serveur ne répond pas. Vérifiez votre connexion : l'action n'a peut-être pas été enregistrée.")
      }
      throw e
    }
  }
}