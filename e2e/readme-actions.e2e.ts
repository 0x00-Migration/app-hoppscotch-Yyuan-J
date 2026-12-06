// Runs the steps of the README table "每个动作怎么测（总管评测用）" in order and checks the expected
// results, so the table stays true. Each test starts with an empty app data folder.
import { test, expect } from 'acdev/test'
import { action, actionError, signIn, wait, PERSONAL } from './helpers'

const ECHO = 'http://acde.local/backend/dopame/echo'

test('the README action table: every step gives the result it says', async ({ app, acde }) => {
  await signIn(app!)

  // 1 list_workspaces: a new app has only the personal workspace
  expect((await action(acde!, 'list_workspaces')).workspaces).toEqual([{ name: 'personal', type: 'personal' }])

  // 2 send_request: the local echo gives back what it received
  const sent = await action(acde!, 'send_request', {
    method: 'POST',
    url: `${ECHO}/orders?status=201`,
    headers: { 'x-agent': 'dopame' },
    body: { item: 'tea', qty: 2 },
  })
  expect(sent.status).toBe(201)
  expect(sent.json.method).toBe('POST')
  expect(sent.json.path).toBe('/backend/dopame/echo/orders')
  expect(sent.json.headers['x-agent']).toBe('dopame')
  expect(sent.json.json).toEqual({ item: 'tea', qty: 2 })

  // 3 read_history: that request is the newest history entry
  const { history } = await action(acde!, 'read_history', { limit: 10 })
  expect(history).toHaveLength(1)
  expect(history[0]).toMatchObject({ method: 'POST', status: 201 })
  expect(history[0].url).toBe(`${ECHO}/orders?status=201`)

  // 4 create_collection: the window shows it without a reload
  expect((await action(acde!, 'create_collection', { name: 'Shop API' })).collection.title).toBe('Shop API')
  await expect(app!.getByText('Shop API', { exact: true }).first()).toBeVisible({ timeout: 15000 })

  // 5 save_request
  const saved = await action(acde!, 'save_request', {
    collection: 'Shop API',
    name: 'Create order',
    method: 'POST',
    url: `${ECHO}/orders`,
    body: { item: 'tea' },
  })
  expect(saved.request).toMatchObject({ name: 'Create order', collection: 'Shop API', method: 'POST' })

  // 6 list_collections
  const listed = await action(acde!, 'list_collections')
  expect(listed).toMatchObject({ workspace: 'personal', collectionCount: 1, requestCount: 1 })
  expect(listed.collections[0].title).toBe('Shop API')
  expect(listed.collections[0].requests[0]).toMatchObject({ name: 'Create order', method: 'POST', url: `${ECHO}/orders` })

  // 7 create_environment, 8 list_environments
  const env = await action(acde!, 'create_environment', { name: 'Staging', variables: { baseUrl: 'https://staging.example.com' } })
  expect(env.environment.variables.map((v: any) => v.key)).toEqual(['baseUrl'])
  expect((await action(acde!, 'list_environments')).environments.map((e: any) => e.name)).toEqual(['Staging'])

  // 9 create_mock_server, 10 send_request to it
  const mock = await action(acde!, 'create_mock_server', { name: 'Shop mock', collection: 'Shop API' })
  expect(mock.mockServer.url).toMatch(/^http:\/\/acde\.local\/backend\/mock\/[\w-]+$/)
  expect(mock.mockServer.collection).toBe('Shop API')
  const called = await action(acde!, 'send_request', { url: `${mock.mockServer.url}/ping`, saveToHistory: false })
  expect([200, 404]).toContain(called.status)

  // 11 create_team, 12 list_workspaces
  expect((await action(acde!, 'create_team', { name: 'Backend team' })).team.name).toBe('Backend team')
  const spaces = (await action(acde!, 'list_workspaces')).workspaces
  expect(spaces.map((w: any) => w.name)).toEqual(['personal', 'Backend team'])
  expect(spaces[1]).toMatchObject({ type: 'team', role: 'OWNER' })

  // 13 create_collection in the team, 14 list_collections of the team and of the personal workspace
  await action(acde!, 'create_collection', { name: 'Team API', team: 'Backend team' })
  const team = await action(acde!, 'list_collections', { team: 'Backend team' })
  expect(team).toMatchObject({ workspace: 'Backend team', collectionCount: 1 })
  expect((await action(acde!, 'list_collections')).collectionCount).toBe(1)

  // 15 switch_workspace to the team: the window follows
  expect((await action(acde!, 'switch_workspace', { name: 'Backend team' })).current).toBe('Backend team')
  await expect(app!.getByRole('button', { name: /^Backend team$/ }).first()).toBeVisible({ timeout: 15000 })
  await expect(app!.getByText('Team API', { exact: true }).first()).toBeVisible({ timeout: 15000 })

  // 16 switch_workspace back
  expect((await action(acde!, 'switch_workspace', { name: 'personal' })).current).toMatch(PERSONAL)
  await wait(1500)
  await expect(app!.getByText('Team API', { exact: true })).toHaveCount(0)

  // 17 a wrong name is an error that says what is there
  expect(JSON.stringify(await actionError(acde!, 'switch_workspace', { name: 'Nowhere' }))).toMatch(/must be one of personal, Backend team/)

  // 18 delete_environment (destructive): the environment is gone, a wrong name says what is there
  expect(JSON.stringify(await actionError(acde!, 'delete_environment', { environment: 'Nope' }))).toMatch(/must be one of Staging/)
  expect((await action(acde!, 'delete_environment', { environment: 'Staging' })).deleted.environment).toBe('Staging')
  expect((await action(acde!, 'list_environments')).environments).toEqual([])

  // 19 delete_collection (destructive): the collection and its request are gone, the window drops it
  const gone = await action(acde!, 'delete_collection', { collection: 'Shop API' })
  expect(gone.deleted).toMatchObject({ collection: 'Shop API', requests: 1 })
  expect((await action(acde!, 'list_collections')).collectionCount).toBe(0)
  await expect(app!.getByText('Shop API', { exact: true })).toHaveCount(0, { timeout: 15000 })

  // 20 open_new_window: this single-app session cannot show a second window, so the answer is
  // either ok or an error that says why, never a forbidden one (the app has the "open" capability)
  const second: any = await acde!.action('hoppscotch', 'open_new_window', {})
  expect(second.ok === true || typeof second.error?.message === 'string').toBe(true)
  expect(String(second.error?.message ?? '')).not.toMatch(/forbidden|not allowed|permission/i)
}, 240000)

test('Toolbox > New window: the button has a name and answers without a forbidden error', async ({ app }) => {
  await signIn(app!)
  await app!.getByRole('button', { name: /Toolbox/ }).click()
  const panel = app!.getByRole('region', { name: /Toolbox panel/ })
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: /^新窗口 New window$/ }).click()
  // acdev test cannot show a second window: the panel says so, and never "forbidden"
  await expect(panel.getByText(/A second window cannot be opened here/)).toBeVisible({ timeout: 15000 })
  await expect(panel.getByText(/forbidden|not allowed|permission/i)).toHaveCount(0)
}, 120000)
