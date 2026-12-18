import { createApi } from './api.ts'
import { createAuth } from './auth.ts'
import { createEncoreServer } from './http.ts'

const auth = createAuth({
  clientId: process.env.SPOTIFY_CLIENT_ID ?? '',
  redirectUri: process.env.SPOTIFY_REDIRECT_URI ?? '',
})
const api = createApi(auth, {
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
