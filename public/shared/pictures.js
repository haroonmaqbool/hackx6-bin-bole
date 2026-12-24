// The picture library on the page: drawPicture('chest_pain') returns its HTML. The names are in
// /pictures/index.json. A plain colour is an emoji and is written as it is.
const drawPicture = (name) =>
  /^[a-z_]+$/.test(name) ? `<img class="pic" src="/pictures/${name}.png" alt="" />` : escapeHtml(name);

// Every picture is fetched ahead, one at a time, so that no question waits for one on a weak signal.
async function fetchPictures() {
  const names = Object.keys(await (await fetch('/pictures/index.json')).json());
  for (const name of names) {
    const image = new Image();
    image.src = `/pictures/${name}.png`;
    await image.decode().catch(() => {}); // a missed one is fetched when it is shown
  }
}
