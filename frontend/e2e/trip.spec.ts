import { expect, test, type Page } from '@playwright/test'
import { mockServices, pageErrors } from './mocks'

async function planWindyI80(page: Page) {
  await page
    .getByRole('group', { name: 'Example trips' })
    .getByRole('button', { name: /Salt Lake City.*Cheyenne/ })
    .click()
}

// truckPlaces reads where MapLibre has put each truck pin on the map.
function truckPlaces(page: Page) {
  return page
    .locator('.truck-pin')
    .evaluateAll((pins) =>
      pins.map((pin) => (pin as HTMLElement).style.transform),
    )
}

test('plans a trip, recommends a route and moves the trucks with the forecast slider', async ({
  page,
  isMobile,
}) => {
  const unexpected = await mockServices(page)
  const errors = pageErrors(page)
  await page.goto('/')

  await planWindyI80(page)

  await expect(page.getByRole('heading', { name: '3 routes' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Route 1, recommended' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByText('Fewest Severe miles: 0 mi vs 25 mi'),
  ).toBeVisible()
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()
  await expect(
    page.getByRole('img', { name: /^Corridor weather/ }),
  ).toBeVisible()

  const trucks = page.getByRole('img', { name: /truck/ })
  await expect(trucks).toHaveCount(3)
  await expect(trucks.first()).toHaveAccessibleName(
    'Route 1 truck at the origin',
  )
  const atDeparture = await truckPlaces(page)

  // From here on, moving the slider must not touch the network.
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const slider = page.getByRole('slider', { name: 'Weather and trucks at' })

  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveAttribute(
    'aria-valuetext',
    /, 1 h after departure$/,
  )
  await expect(trucks.first()).toHaveAccessibleName(
    'Route 1 truck driving at mile 50',
  )
  expect(await truckPlaces(page)).not.toEqual(atDeparture)

  // Drag with a mouse on the laptop; on a phone, tap further along the track.
  const box = (await slider.boundingBox())!
  const y = box.y + box.height / 2
  if (isMobile) {
    await page.touchscreen.tap(box.x + box.width * 0.06, y)
  } else {
    await page.mouse.move(box.x + box.width * 0.02, y)
    await page.mouse.down()
    for (const share of [0.03, 0.04, 0.05, 0.06]) {
      await page.mouse.move(box.x + box.width * share, y)
    }
    await page.mouse.up()
  }
  await expect(slider).not.toHaveAttribute('aria-valuetext', /, 1 h after/)
  await expect(trucks.first()).not.toHaveAccessibleName(/mile 50$/)

  await slider.focus()
  await page.keyboard.press('End')
  await expect(slider).toHaveAttribute(
    'aria-valuetext',
    /, 48 h after departure$/,
  )
  for (const [i, name] of ['Route 1', 'Route 2', 'Route 3'].entries()) {
    await expect(trucks.nth(i)).toHaveAccessibleName(
      `${name} truck at the destination`,
    )
  }

  expect(requests).toEqual([])
  expect(errors).toEqual([])
  expect(unexpected).toEqual([])
})

test('says when the street map fails, while the routes, heatmap and trucks still work', async ({
  page,
}) => {
  const unexpected = await mockServices(page, { basemap: false })
  await page.goto('/')

  await expect(page.getByRole('alert')).toContainText(
    "The street map couldn't load",
  )
  await planWindyI80(page)

  await expect(page.getByRole('heading', { name: '3 routes' })).toBeVisible()
  await expect(
    page.getByRole('img', { name: /^Corridor weather/ }),
  ).toBeVisible()
  const slider = page.getByRole('slider', { name: 'Weather and trucks at' })
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(
    page.getByRole('img', { name: /truck/ }).first(),
  ).toHaveAccessibleName('Route 1 truck driving at mile 50')
  expect(unexpected).toEqual([])
})
