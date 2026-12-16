import { expect, test, type Page } from '@playwright/test'
import { mockServices, pageErrors } from './mocks'

async function planWindyI80(page: Page) {
  await page
    .getByRole('group', { name: 'Example trips' })
    .getByRole('button', { name: /Salt Lake City.*Cheyenne/ })
    .click()
}

// sidewaysScroll is how far the page scrolls sideways; it should never.
function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  )
}

// focusPageStart puts the keyboard at the top of the page, as a fresh visit would.
function focusPageStart(page: Page) {
  return page.evaluate(() => {
    document.body.tabIndex = -1
    document.body.focus()
    document.body.removeAttribute('tabindex')
  })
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
  expect(await sidewaysScroll(page)).toBe(0)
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

test('reaches the routes and forecast slider by keyboard before the map', async ({
  page,
}) => {
  await mockServices(page)
  await page.goto('/')
  await planWindyI80(page)
  await expect(
    page.getByRole('img', { name: /^Corridor weather/ }),
  ).toBeVisible()
  const slider = page.getByRole('slider', { name: 'Weather and trucks at' })

  // Tab from the top: the skip links first, then the form, cards and slider before the map.
  await focusPageStart(page)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to routes' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Skip to forecast time' }),
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(slider).toBeFocused()

  // Then tabbing through the page meets the route cards, then the slider, before the map.
  await focusPageStart(page)
  const stops: string[] = []
  while (
    stops.length < 40 &&
    !(await slider.evaluate((el) => el === document.activeElement))
  ) {
    await page.keyboard.press('Tab')
    stops.push(
      await page.evaluate(() => {
        const active = document.activeElement!
        const where = active.closest('.maplibregl-map') ? 'map' : 'page'
        return `${where}: ${active.getAttribute('aria-label') ?? active.id}`
      }),
    )
  }
  await expect(slider).toBeFocused()
  expect(stops.filter((stop) => stop.startsWith('map'))).toEqual([])
  expect(stops.slice(-4)).toEqual([
    'page: Route 1, recommended',
    'page: Route 2',
    'page: Route 3',
    'page: forecast-slider',
  ])
})

test('keeps the forecast slider in reach on a phone without covering the form', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'the bar is docked under the map on wider screens')
  await mockServices(page)
  await page.goto('/')
  await planWindyI80(page)
  await expect(
    page.getByRole('img', { name: /^Corridor weather/ }),
  ).toBeVisible()
  const slider = page.getByRole('slider', { name: 'Weather and trucks at' })
  const bar = page.getByRole('region', { name: 'Forecast time' })

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(slider).toBeInViewport()
  expect(await sidewaysScroll(page)).toBe(0)

  const fields = [
    page.getByRole('combobox', { name: 'Origin' }),
    page.getByRole('combobox', { name: 'Destination' }),
    page.getByRole('spinbutton', { name: 'Load (lb)' }),
  ]
  for (const field of fields) {
    await field.focus()
    const barBox = (await bar.boundingBox())!
    const fieldBox = (await field.boundingBox())!
    expect(fieldBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height)
  }
})
