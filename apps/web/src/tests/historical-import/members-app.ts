// The same app later, in another process: the imported members sign in, and the
// private forum is asked for by all kinds of people.
import { core_content_submissions } from '@vitnode/api/database/content-submissions'
import { core_queue } from '@vitnode/api/database/queue'
import { core_users } from '@vitnode/api/database/users'

import { cookiesOf, fetched, request, signIn } from './client.ts'
import { events, FORUM, rowsOf, USER } from './vitnode.api.config.ts'

const [forumId, ...ids] = process.argv.slice(2).map(Number)
const [active, held, restricted] = ids

const users = '/@vitnode/core/users'
const forum = '/@vitnode/forum/content'
const post = async (path: string, body: unknown, cookie = '') =>
  await request(path, cookie, { body: JSON.stringify(body), method: 'POST' })
const answer = async (response: Response): Promise<[number, string]> => [
  response.status,
  await response.text(),
]
const hashOf = (id: number) =>
  String(rowsOf(core_users).find((row) => row.id === id)?.password).slice(0, 7)

const byPassword = async (kind: string, password: string) =>
  await post(`${users}/sign_in`, { email: `${kind}member@gmail.com`, password })
const PASSWORD = 'Synthetic-Pass1!'
const wrong = await byPassword('active', 'wrong')
const hashes = [hashOf(active)]
const first = await byPassword('active', PASSWORD)
hashes.push(hashOf(active))
const second = await byPassword('active', PASSWORD)
const onHold = await byPassword('held', PASSWORD)
hashes.push(hashOf(held))

/** A round trip to the provider and back in one browser. */
const byProvider = async (account: string) => {
  const start = await request(`${users}/sso/steam`, '', { method: 'POST' })
  const { url } = (await start.json()) as { url: string }

  return await request(
    `${users}/sso/steam/callback?code=${account}&state=${new URL(url).searchParams.get('state') ?? ''}`,
    cookiesOf(start),
  )
}
const provider = [
  await answer(await byProvider('76561198000000000')),
  await answer(await byProvider('76561198000000001')),
]
const alias = await post(`${users}/sign_up`, {
  email: 'act.ivemember@googlemail.com',
  name: 'Another',
  newsletter: false,
  password: PASSWORD,
})

const readers = {
  admin: await signIn(USER.ADMIN),
  archivist: cookiesOf(first),
  guest: '',
  member: await signIn(USER.READER),
  restricted: await signIn(restricted),
}
const topic = (where: number) => ({
  values: {
    body: {
      content: [{ content: [{ text: 'Hi', type: 'text' }], type: 'paragraph' }],
      type: 'doc',
    },
    forum: where,
    title: 'Written today',
  },
})
await request('/@vitnode/core/cron', '', {
  headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` },
  method: 'POST',
})
const seen: Record<string, unknown> = {}
const listed = events.length
for (const [who, cookie] of Object.entries(readers)) {
  const list = (await (await request(`${forum}/forums`, cookie)).json()) as {
    items: { id: number }[]
  }
  seen[who] = {
    create: (await post(`${forum}/topics`, topic(forumId), cookie)).status,
    detail: (await request(`${forum}/forums/archivists`, cookie)).status,
    listed: list.items.some(({ id }) => id === forumId),
    open: (await post(`${forum}/topics`, topic(FORUM), cookie)).status,
  }
}

process.stdout.write(
  JSON.stringify({
    alias: await answer(alias),
    events: events.slice(listed),
    fetched,
    hashes,
    held: await answer(onHold),
    provider,
    seen,
    signedIn: [wrong.status, first.status, second.status],
    submissions: rowsOf(core_content_submissions).map(
      ({ authorId, containerId, status }) => [authorId, containerId, status],
    ),
    tasks: rowsOf(core_queue)
      .filter(({ name }) => name === 'content-historical-maintenance')
      .map(({ lastError, status }) => [status, lastError]),
  }),
)
