# The website of Prism

One page, by hand: `public/` is what gets published, at `https://oscarmenendezgarcia.github.io/prism/`.
Nothing to build. It is not in the npm package or in the Docker image.

To see it on your computer: `npx serve site/public`.

## Changing something

- **The film** is `public/media/prism-2-0.mp4`. To change its music, or the whole of it, replace that one
  file, under the same name. From a finished film, with the picture at 1280 × 720 and ready to play as it downloads:

  ```bash
  ffmpeg -i film.mp4 -vf scale=1280:-2 -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p \
    -c:a aac -b:a 96k /tmp/film.mp4
  ffmpeg -y -i /tmp/film.mp4 -c copy -movflags +faststart site/public/media/prism-2-0.mp4
  ```

  For its music alone, the first command keeps the picture as it is:

  ```bash
  ffmpeg -i site/public/media/prism-2-0.mp4 -i music.wav -map 0:v -map 1:a -c:v copy \
    -c:a aac -b:a 96k /tmp/film.mp4
  ```

  The command with `+faststart` writes the average bit rate in the header. Without it there is a 0, and WebKit on Linux
  stops after a few frames. GitHub refuses files over 100 MB, and every version stays in the history of
  the repository: keep it light.
  The picture before it plays is `poster.webp`, a frame of it.
- **What it says** has to be true in the version that is out: check it against the [README](../README.md) and
  [what Prism does](../docs/features.md).
- **Each colour means one thing**, always the same: the list is at the top of `public/style.css`. A new block
  takes the colour of what it talks about, and its text says it too.
- **What moves**: a button when it is pressed, and one card of the board, once, when an agent claims it. That is
  `public/board.js`, over two captures of the same board: `board-before.webp` (its first two columns, before the
  claim) and `board.webp` (all of it, after). With new captures, the places of the cards in that file change too.
  Without JavaScript, with reduced motion or on a phone, the board is still.
- **The addresses** inside the page are relative, because it lives under `/prism/`. Only the ones in the
  `og:` tags are whole.
- **The fonts** are DM Sans and JetBrains Mono, cut to the Latin characters of the page, under the licence in
  `public/fonts/OFL.txt`. A character that is not there shows in another font.

## Publishing

GitHub Pages is off until someone turns it on, in *Settings → Pages → Source: GitHub Actions*. Then the
*Website* workflow publishes `public/`: by hand the first time, from *Actions → Website → Run workflow*, and
on its own with every change to it on `main`. While Pages is off, the workflow says so and publishes nothing.
