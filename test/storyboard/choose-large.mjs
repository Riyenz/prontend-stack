// Chooses a picture or clip as a person does on the Make view: a click on its thumbnail opens it large,
// its Use button chooses it, and Esc goes back.
export async function chooseLarge(thumb) {
  const page = thumb.page()
  await thumb.click()
  await page.locator('#large-view .large-use').click()
  await page.keyboard.press('Escape')
}
