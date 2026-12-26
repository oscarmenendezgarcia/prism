// Once, in front of the reader, an agent claims an issue: its card flies to In progress, and the ones under it
// close the gap, as in Prism (frontend/src/hooks/useCardMotion.ts) but slower, to be followed.
// The page has the board after the claim. The first columns before it, another capture, are laid over it while
// nobody is looking. If they are late, or anything fails, what is left is the board, whole and still.
{
  const board = document.querySelector('.board picture');
  const after = board.querySelector('img');
  const [W, H] = [1296, 900];  // the size of the page in the captures, for the numbers below
  const BEFORE = { x: 40, y: 196, w: 605, h: 684 };
  const EMPTY = [{ x: 40, y: 395, w: 305, h: 485 }, { x: 345, y: 674, w: 300, h: 206 }];
  const CARDS = [
    { x: 51.8, y: 396.9, w: 274.1, h: 148.75, fromX: 0, fromY: 182.15 },   // Send the opening email
    { x: 51.8, y: 559.65, w: 274.1, h: 117.75, fromX: 0, fromY: 182.15 },  // Paint the sign for the pier
    { x: 357.9, y: 678.55, w: 274.1, h: 168.15, fromX: -306.1, fromY: -281.65, flies: true },  // Translate the help page
  ];
  const canMove = matchMedia('(min-width: 760px) and (prefers-reduced-motion: no-preference)');

  const place = (element, { x, y, w, h }, width = W, height = H) => {
    const share = { left: x / width, top: y / height, width: w / width, height: h / height };
    for (const side in share) element.style[side] = `${share[side] * 100}%`;
    return element;
  };
  const image = (src) => Object.assign(new Image(), { src, alt: '' });

  /** A piece of the board as it ends, that can be moved on its own. */
  const cut = (card) => {
    const piece = place(document.createElement('div'), card);
    piece.style.borderRadius = `${1600 / card.w}% / ${1600 / card.h}%`;
    piece.style.boxShadow = card.flies ? '0 6px 20px -8px #1B1A264D' : '0 0 0 1px #1B1A260F, 0 1px 2px #1B1A260D';
    piece.append(place(image(after.currentSrc), { x: -card.x, y: -card.y, w: W, h: H }, card.w, card.h));
    return piece;
  };

  const once = (element, threshold, then) => new IntersectionObserver((entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= threshold)) return;
    observer.disconnect();
    then();
  }, { threshold }).observe(element);

  const prepare = async () => {
    if (!canMove.matches) return;
    await after.decode();
    const before = place(image(board.dataset.before), BEFORE);
    before.className = 'before';
    const moves = document.createElement('div');
    moves.className = 'moves';
    const pieces = CARDS.map(cut);
    const [, landing] = EMPTY.map((gap) => place(document.createElement('div'), gap)).map((gap) => moves.appendChild(gap));
    moves.append(...pieces);
    await Promise.all([before, ...moves.querySelectorAll('img')].map((one) => one.decode()));

    const { top, bottom } = board.getBoundingClientRect();
    if (top < innerHeight && bottom > 0) return;  // someone is already looking at it
    board.append(moves, before);

    // Not before the place where the card lands is on the screen.
    once(landing, 0.85, () => setTimeout(() => {
      const done = pieces.map((piece, i) => piece.animate(
        [{ transform: `translate(${CARDS[i].fromX / CARDS[i].w * 100}%, ${CARDS[i].fromY / CARDS[i].h * 100}%)` }, { transform: 'none' }],
        { duration: 700, easing: CARDS[i].flies ? 'cubic-bezier(.23, 1, .32, 1)' : 'cubic-bezier(.77, 0, .175, 1)' },
      ).finished);
      before.remove();
      Promise.allSettled(done).then(() => moves.remove());
    }, 400));
  };

  // The page is up: the pictures further down come now, so that scrolling fast does not find them missing.
  addEventListener('load', () => {
    for (const picture of document.images) if (picture.getClientRects().length) picture.loading = 'eager';
    prepare().catch(() => {});
  });
}
