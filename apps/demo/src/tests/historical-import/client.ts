// The host's app: the same config behind HTTP, without a listener.
import { OpenAPIHono } from '@hono/zod-openapi'
import { VitNodeAPI } from '@vitnode/api/config'
import { SessionModel } from '@vitnode/api/models/session'

import { vitNodeApiConfig } from './vitnode.api.config.ts'

// Nothing here may reach the network.
export const fetched: string[] = []
const refuse = async (input: Request | string | URL): Promise<Response> => {
  fetched.push(input instanceof Request ? input.url : input.toString())

  return await Promise.reject(new Error('No network in this test.'))
}
globalThis.fetch = Object.assign(refuse, { preconnect: () => undefined })

const app = new OpenAPIHono().basePath('/api')
VitNodeAPI({ app, vitNodeApiConfig })
// Signing in, without a password: a real session behind a real cookie.
app.get('/test/sign-in/:id', async (c) => {
  await new SessionModel(c as never).createSessionByUserId(
    Number(c.req.param('id')),
  )

  return c.body(null, 204)
})

const ORIGIN = 'http://localhost:3000'
export const request = async (
  path: string,
  cookie = '',
  init: RequestInit = {},
) =>
  await app.request(`${ORIGIN}/api${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      cookie,
      origin: ORIGIN,
      ...init.headers,
    },
  })
export const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ')
export const signIn = async (id: number) =>
  cookiesOf(await request(`/test/sign-in/${id}`))
