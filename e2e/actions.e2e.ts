// The agent's actions (acde.config.jsonc "actions", src/page/actions.js), called as the
// system agent calls them. Each test starts with an empty app data folder.
import { test, expect } from 'acdev/test'
import { action, actionError, gql, signIn, wait, PERSONAL } from './helpers'

const ECHO = 'http://acde.local/backend/dopame/echo'

test('the agent works before anyone signed in, and sends requests', async ({ app, acde }) => {
  // No click on Login yet: the action signs in as the local account itself.
  const spaces = await action(acde!, 'list_workspaces')
  expect(spaces.workspaces).toEqual([{ name: 'personal', type: 'personal' }])

  const sent = await action(acde!, 'send_request', {
    method: 'POST',
    url: `${ECHO}/orders?status=201&x=1`,
    headers: { 'x-agent': 'dopame' },
    body: { item: 'tea', qty: 2 },
  })
  expect(sent.status).toBe(201)
  expect(sent.json.method).toBe('POST')
  expect(sent.json.path).toBe('/backend/dopame/echo/orders')
  expect(sent.json.url).toBe('/backend/dopame/echo/orders?status=201&x=1')
  expect(sent.json.query).toEqual({ status: '201', x: '1' })
  expect(sent.json.headers['x-agent']).toBe('dopame')
  expect(sent.json.json).toEqual({ item: 'tea', qty: 2 })
  expect(sent.durationMs).toBeGreaterThanOrEqual(0)

  const plain = await action(acde!, 'send_request', { url: `${ECHO}?status=404`, saveToHistory: false })
  expect(plain.status).toBe(404)

  // A request that cannot be sent is an error, not a status.
  const error = await actionError(acde!, 'send_request', { url: 'http://127.0.0.1:9/nothing' })
  expect(JSON.stringify(error)).toMatch(/failed/)

  const { history } = await action(acde!, 'read_history', { limit: 10 })
  expect(history).toHaveLength(1) // the second request was not saved
  expect(history[0]).toMatchObject({ method: 'POST', status: 201 })
  expect(history[0].url).toBe(`${ECHO}/orders?status=201&x=1`)
}, 180000)

test('the agent creates collections, requests, environments and mock servers, and the window shows them', async ({ app, acde }) => {
  await signIn(app!)

  const shop = await action(acde!, 'create_collection', { name: 'Agent shop' })
  expect(shop.collection.title).toBe('Agent shop')
  await action(acde!, 'create_collection', { name: 'Orders', parent: 'Agent shop' })
  // The window learns of both without a reload.
  await expect(app!.getByText('Agent shop', { exact: true }).first()).toBeVisible({ timeout: 15000 })

  const saved = await action(acde!, 'save_request', {
    collection: 'Agent shop/Orders',
    name: 'Create order',
    method: 'POST',
    url: `${ECHO}/orders`,
    headers: { 'content-type': 'application/json' },
    body: { item: 'tea' },
  })
  expect(saved.request).toMatchObject({ name: 'Create order', collection: 'Agent shop/Orders', method: 'POST' })
  await action(acde!, 'save_request', { collection: 'Agent shop', name: 'Ping', url: `${ECHO}` })

  const listed = await action(acde!, 'list_collections')
  expect(listed.workspace).toBe('personal')
  expect(listed.collectionCount).toBe(2)
  expect(listed.requestCount).toBe(2)
  const top = listed.collections[0]
  expect(top.title).toBe('Agent shop')
  expect(top.requests.map((r: any) => `${r.method} ${r.name}`)).toEqual(['GET Ping'])
  expect(top.children[0].title).toBe('Orders')
  expect(top.children[0].requests[0]).toMatchObject({ method: 'POST', url: `${ECHO}/orders`, body: JSON.stringify({ item: 'tea' }, null, 2) })
  // What the action saved is what the editor reads: the same request through the API.
  const { rootRESTUserCollections } = await gql(app!, '{ rootRESTUserCollections { requests { title request } } }')
  expect(JSON.parse(rootRESTUserCollections[0].requests[0].request)).toMatchObject({ v: '17', endpoint: ECHO, method: 'GET' })
  await expect(app!.getByText(/Ping/).first()).toBeVisible({ timeout: 15000 })

  const env = await action(acde!, 'create_environment', { name: 'Staging', variables: { baseUrl: 'https://staging.example.com', token: 'abc' } })
  expect(env.environment.variables.map((v: any) => v.key)).toEqual(['baseUrl', 'token'])
  expect((await action(acde!, 'list_environments')).environments.map((e: any) => e.name)).toEqual(['Staging'])

  // A mock server of the collection, called from the agent, logs the call.
  const mock = await action(acde!, 'create_mock_server', { name: 'Shop mock', collection: 'Agent shop' })
  expect(mock.mockServer.url).toMatch(/^http:\/\/acde\.local\/backend\/mock\/[\w-]+$/)
  expect(mock.mockServer.collection).toBe('Agent shop')
  const called = await action(acde!, 'send_request', { url: `${mock.mockServer.url}/ping` })
  expect([200, 404]).toContain(called.status)
  const { mockServerLogs } = await gql(app!, 'query($m: ID!) { mockServerLogs(mockServerID: $m) { requestMethod requestPath } }', { m: mock.mockServer.id })
  expect(mockServerLogs).toHaveLength(1)

  // Wrong names are told what is there.
  expect(JSON.stringify(await actionError(acde!, 'save_request', { collection: 'Nope', name: 'x', url: ECHO }))).toMatch(/must be one of Agent shop/)
  expect(JSON.stringify(await actionError(acde!, 'create_collection', { name: 'x', team: 'Nobody' }))).toMatch(/no team/)

  // The destructive actions: an unknown name is told what is there, then the delete removes the
  // environment, and the collection with its sub-collection and requests.
  expect(JSON.stringify(await actionError(acde!, 'delete_environment', { environment: 'Nope' }))).toMatch(/must be one of Staging/)
  const delEnv = await action(acde!, 'delete_environment', { environment: 'Staging' })
  expect(delEnv.deleted.environment).toBe('Staging')
  expect((await action(acde!, 'list_environments')).environments).toEqual([])
  expect(JSON.stringify(await actionError(acde!, 'delete_collection', { collection: 'Nope' }))).toMatch(/must be one of Agent shop/)
  const delCol = await action(acde!, 'delete_collection', { collection: 'Agent shop' })
  expect(delCol.deleted.collection).toBe('Agent shop')
  const after = await action(acde!, 'list_collections')
  expect(after.collectionCount).toBe(0)
  expect(after.requestCount).toBe(0)
  await expect(app!.getByText('Agent shop', { exact: true })).toHaveCount(0, { timeout: 15000 })
}, 180000)

test('the agent makes a team, switches workspace in the window and works in it', async ({ app, acde }) => {
  await signIn(app!)
  const team = await action(acde!, 'create_team', { name: 'Platform' })
  expect(team.team.name).toBe('Platform')
  const spaces = await action(acde!, 'list_workspaces')
  expect(spaces.workspaces.map((w: any) => w.name)).toEqual(['personal', 'Platform'])
  expect(spaces.workspaces[1]).toMatchObject({ type: 'team', role: 'OWNER' })

  await action(acde!, 'create_collection', { name: 'Team API', team: 'Platform' })
  await action(acde!, 'save_request', { collection: 'Team API', team: 'Platform', name: 'Health', url: `${ECHO}/health` })
  await action(acde!, 'create_environment', { name: 'Prod', team: 'Platform', variables: [{ key: 'host', value: 'example.com' }] })
  const teamList = await action(acde!, 'list_collections', { team: 'Platform' })
  expect(teamList.workspace).toBe('Platform')
  expect(teamList.requestCount).toBe(1)
  expect(teamList.collections[0].requests[0]).toMatchObject({ name: 'Health', method: 'GET' })
  expect((await action(acde!, 'list_environments', { team: 'Platform' })).environments.map((e: any) => e.name)).toEqual(['Prod'])
  // none of it is in the personal workspace
  expect((await action(acde!, 'list_collections')).collectionCount).toBe(0)

  // The window follows the workspace the agent chose.
  const switched = await action(acde!, 'switch_workspace', { name: 'Platform' })
  expect(switched.current).toBe('Platform')
  await expect(app!.getByRole('button', { name: /^Platform$/ }).first()).toBeVisible({ timeout: 15000 })
  await expect(app!.getByText('Team API', { exact: true }).first()).toBeVisible({ timeout: 15000 })
  expect((await action(acde!, 'list_workspaces')).current).toBe('Platform')

  const back = await action(acde!, 'switch_workspace', { name: 'personal' })
  expect(back.current).toMatch(PERSONAL)
  await wait(1500)
  await expect(app!.getByText('Team API', { exact: true })).toHaveCount(0)
  expect(JSON.stringify(await actionError(acde!, 'switch_workspace', { name: 'Nowhere' }))).toMatch(/must be one of personal, Platform/)

  // The destructive actions work in a team workspace too.
  expect((await action(acde!, 'delete_environment', { environment: 'Prod', team: 'Platform' })).deleted.environment).toBe('Prod')
  expect((await action(acde!, 'list_environments', { team: 'Platform' })).environments).toEqual([])
  expect((await action(acde!, 'delete_collection', { collection: 'Team API', team: 'Platform' })).team).toBe('Platform')
  expect((await action(acde!, 'list_collections', { team: 'Platform' })).collectionCount).toBe(0)
}, 180000)
