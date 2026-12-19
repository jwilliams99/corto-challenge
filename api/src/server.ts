import { createApi } from './api.ts'
import { createAuth } from './auth.ts'
import { getDb } from './db/connection.ts'
import { createEncoreServer } from './http.ts'
import { KnexAccountRepository } from './repositories/account-repository.ts'
import { KnexSessionRepository } from './repositories/session-repository.ts'
import { KnexListeningItemRepository } from './repositories/listening-item-repository.ts'
import { KnexTrackPlayRepository } from './repositories/track-play-repository.ts'

const db = getDb()
const accountRepo = new KnexAccountRepository(db)
const sessionRepo = new KnexSessionRepository(db)
const listeningItemRepo = new KnexListeningItemRepository(db)
const trackPlayRepo = new KnexTrackPlayRepository(db)

const auth = createAuth({
  clientId: process.env.SPOTIFY_CLIENT_ID ?? '',
  redirectUri: process.env.SPOTIFY_REDIRECT_URI ?? '',
  accountRepo,
  sessionRepo,
})
const api = createApi(auth, {
  listeningItemRepo,
  trackPlayRepo,
  openRouter: {
    apiKey: process.env.OPENROUTER_API_KEY ?? '',
    model: process.env.OPENROUTER_MODEL ?? '',
  },
  metaBrainz: {
    clientId: process.env.METABRAINZ_CLIENT_ID ?? '',
    clientSecret: process.env.METABRAINZ_CLIENT_SECRET ?? '',
    redirectUri:
      process.env.METABRAINZ_REDIRECT_URI ?? 'http://127.0.0.1:3000/api/auth/musicbrainz/callback',
  },
})
const server = createEncoreServer(api)
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => {
  const address = server.address()
  if (address && typeof address === 'object')
    console.log('Encore listening at http://' + address.address + ':' + address.port)
})
