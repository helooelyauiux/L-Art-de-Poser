# L’Art de Poser

A vintage photo booth that prints keepsake strips. *L’Art de Poser* is French for the art of posing.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing to install.

    npm start

Open http://localhost:3000. Run `npm test` to check the server.

## What's inside

- **Booth:** live camera behind a curtain, 3/5/10s countdown, 2/3/4/6 poses, retake any pose, or use your own photos.
- **Studio:** 11 film looks, 12 seasonal frames, caption, date stamp, brightness, contrast, grain, 1 or 2 strips.
- **Print:** the strip feeds out of a brushed-steel chute, drops, develops and can be dragged. Download it or print it on paper.
- **Design studio:** after printing, drag strips and stickers around, turn, resize, layer and undo. Download, share, pin or print the result. A design lasts while the tab stays open.
- **Share links:** no sign-in. A strip is uploaded only when you copy its link or pin it, then prints out for whoever opens the link.
- **The wall:** public strips with hearts. The browser that pinned a strip can take it off.

## Files

    server.js           share links and the wall (SQLite)
    public/index.html   pages
    public/styles.css   burgundy and silver design
    public/stickers/    your 63 stickers, listed in public/js/stickers.js
    public/js/          app, printer animation, strip drawing, film filters, sounds
    data/               created on first run: database and strip images (back this up)

## Putting it online

- Browsers only allow the camera on `localhost` or **https**. Testing from a phone on your Wi-Fi needs https too.
- Use a host that runs Node and keeps files between restarts (a persistent disk). Set `DATA_DIR` to that disk and `PORT` if required.
- Share links do not expire. To delete a strip for good, remove its image in `data/strips/`.
- The wall has no sign-in or moderation, so anyone who can reach the site can post to it.
- The rate limit counts by connecting address, so behind a proxy all visitors share it. Adjust `limit()` in `server.js` for your host.
