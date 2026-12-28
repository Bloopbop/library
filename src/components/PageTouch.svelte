<script module lang="ts">
  /**
   * Whether this app hears taps and selected words in a page of a book. A book's
   * page may not run scripts (src/lib/epub.ts), and in Safari that silences
   * the app's own listeners there too.
   */
  export function isHeard(doc: Document): boolean {
    let heard = false;
    const listen = () => (heard = true);
    doc.addEventListener('library-heard', listen);
    doc.dispatchEvent(new Event('library-heard'));
    doc.removeEventListener('library-heard', listen);
    return heard;
  }
</script>

<script lang="ts">
  import { Overlayer } from 'foliate-js/overlayer.js';
  import type { View } from 'foliate-js/view.js';
  import { marksAround, wordAt } from '../lib/words';

  // A clear layer over the page, for browsers where it can't be heard. It works out
  // what was touched: a tap, a swipe, or words held down on. It never loosens what
  // the page may do, and the words chosen are drawn here, not selected in the page.
  let {
    view,
    chosen,
    printed = false,
    onchoose,
    ontap,
  }: {
    view: View;
    /** Whether words are chosen: the reader lets go of them after saving or copying. */
    chosen: boolean;
    /** The pages are pictures of a printed book: two fingers look closer, and there are no words to choose. */
    printed?: boolean;
    /** Words were chosen, or let go of. */
    onchoose: (words: { doc: Document; index: number; range: Range } | null) => void;
    /** A tap on the page itself, not on a link, a highlight or away from chosen words. */
    ontap: (x: number) => void;
  } = $props();

  /** A touch held this long chooses the word under it, unless it has moved this far. */
  const HOLD = 450;
  const MOVED = 10;
  /** How near a touch must be to take hold of an end of the chosen words. */
  const REACH = 28;
  const MARK = 'chosen';

  let layer: HTMLElement;
  let range: Range | null = null;
  let ends = $state.raw<{ x: number; y: number }[]>([]);
  let touch: { id: number; x: number; y: number; at: number; speed: [number, number]; doing: 'pressing' | 'swiping' | 'choosing'; from?: Range; hold: number } | null = null;

  /** Looking closer: one finger then moves around the page, as Safari does it, and doesn't turn it. */
  let closer = $state(false);
  $effect(() => {
    const screen = window.visualViewport;
    const look = () => (closer = (screen?.scale ?? 1) > 1.01);
    look();
    screen?.addEventListener('resize', look);
    return () => screen?.removeEventListener('resize', look);
  });

  $effect(() => {
    if (!chosen) letGo();
  });
  $effect(() => letGo);

  /** The page shown, and where it is on the screen. */
  function page() {
    const shown = view.renderer.getContents()[0];
    const frame = shown?.doc.defaultView?.frameElement?.getBoundingClientRect();
    return shown && frame ? { ...shown, frame } : null;
  }

  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button > 0) return void clearTimeout(touch?.hold);
    // A finger is held to choose words. A mouse, as anywhere, is dragged over them.
    const hold = e.pointerType === 'mouse' || printed ? 0 : window.setTimeout(() => touch?.doing === 'pressing' && begin(touch.x, touch.y), HOLD);
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, speed: [0, 0], doing: 'pressing', hold };
    if (e.pointerType === 'mouse') layer.setPointerCapture(e.pointerId); // A finger stays with the layer anyway.
    const near = ends.findIndex(({ x, y }) => Math.hypot(x - e.clientX, y - e.clientY) < REACH);
    if (near < 0 || !range) return;
    clearTimeout(hold);
    // The other end stays where it is.
    const from = range.cloneRange();
    from.collapse(near === 1);
    Object.assign(touch, { doing: 'choosing', from });
  }

  function move(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.id) return;
    const [dx, dy] = [touch.x - e.clientX, touch.y - e.clientY];
    if (touch.doing === 'pressing') {
      if (Math.hypot(dx, dy) < MOVED) return;
      clearTimeout(touch.hold);
      if (closer) return void (touch = null);
      if (e.pointerType === 'mouse' && !printed) begin(touch.x, touch.y);
      else touch.doing = 'swiping';
    }
    if (touch.doing === 'choosing') return extend(e.clientX, e.clientY);
    const passed = Math.max(1, e.timeStamp - touch.at);
    Object.assign(touch, { x: e.clientX, y: e.clientY, at: e.timeStamp, speed: [dx / passed, dy / passed] });
    view.renderer.scrollBy?.(dx, dy);
  }

  function up(e: PointerEvent) {
    if (!touch || e.pointerId !== touch.id) return;
    const { doing, at, speed, hold } = touch;
    clearTimeout(hold);
    touch = null;
    if (doing === 'swiping') {
      // A finger that stopped before it lifted isn't flicking the page.
      const [x, y] = e.type === 'pointerup' && e.timeStamp - at < 100 ? speed : [0, 0];
      view.renderer.snap?.(x, y);
    } else if (doing === 'choosing') choose();
    else if (e.type === 'pointerup') tap(e.clientX, e.clientY);
  }

  /** Does what foliate-js would, had it heard: follows a link, or opens a highlight. */
  function tap(x: number, y: number) {
    if (range) return drop();
    const shown = page();
    if (!shown) return;
    const { doc, index, overlayer, frame } = shown;
    const within = { x: x - frame.left, y: y - frame.top };
    const a = doc.elementFromPoint(within.x, within.y)?.closest('a[href]');
    if (a) {
      const link = a.getAttribute('href') ?? '';
      const href = view.book.sections[index]?.resolveHref?.(link) ?? link;
      const outside = !!view.book.isExternal?.(href);
      if (tell(outside ? 'external-link' : 'link', { a, href }) && !outside) void view.goTo(href);
      return;
    }
    const [value, marked] = overlayer?.hitTest(within) ?? [];
    if (value && marked) tell('show-annotation', { value, index, range: marked });
    else ontap(x);
  }

  function tell(name: string, detail: object): boolean {
    return view.dispatchEvent(new CustomEvent(name, { detail, cancelable: true }));
  }

  /** The word at a point on the screen, or the gap between two. */
  function wordUnder(x: number, y: number): Range | null {
    const shown = page();
    const caret = shown?.doc.caretPositionFromPoint(x - shown.frame.left, y - shown.frame.top);
    if (!shown || !caret) return null;
    const { offsetNode: node, offset } = caret;
    const found = shown.doc.createRange();
    const [from, to] = node.nodeType === Node.TEXT_NODE ? wordAt(node.nodeValue ?? '', offset) : [offset, offset];
    found.setStart(node, from);
    found.setEnd(node, to);
    return found;
  }

  function begin(x: number, y: number) {
    const word = wordUnder(x, y);
    if (!touch || !word) return;
    Object.assign(touch, { doing: 'choosing', from: word });
    show(word);
  }

  /** From where choosing began to the word now under the finger, whichever way that is. */
  function extend(x: number, y: number) {
    const from = touch?.from;
    const to = wordUnder(x, y);
    if (!from || !to || from.startContainer.ownerDocument !== to.startContainer.ownerDocument) return;
    const both = from.cloneRange();
    if (to.compareBoundaryPoints(Range.START_TO_START, both) < 0) both.setStart(to.startContainer, to.startOffset);
    if (to.compareBoundaryPoints(Range.END_TO_END, both) > 0) both.setEnd(to.endContainer, to.endOffset);
    show(both);
  }

  function choose() {
    const shown = page();
    if (!shown || !range || range.collapsed) return drop();
    // More than one word: with its quotation marks and full stop.
    if (/\s/.test(range.toString())) {
      const { startContainer, startOffset, endContainer, endOffset } = range;
      const [before] = marksAround((startContainer.nodeValue ?? '').slice(0, startOffset), '');
      const [, after] = marksAround('', (endContainer.nodeValue ?? '').slice(endOffset));
      const whole = range.cloneRange();
      whole.setStart(startContainer, startOffset - before);
      whole.setEnd(endContainer, endOffset + after);
      show(whole);
    }
    onchoose({ doc: shown.doc, index: shown.index, range });
  }

  function show(words: Range) {
    const shown = page();
    const [first, last] = [words.getClientRects()[0], [...words.getClientRects()].at(-1)];
    range = words;
    if (!shown || !first || !last) return;
    shown.overlayer?.add(MARK, words, Overlayer.highlight, { color: 'var(--accent)' });
    const { left, top } = shown.frame;
    ends = [
      { x: left + first.left, y: top + first.top },
      { x: left + last.right, y: top + last.bottom },
    ];
  }

  function drop() {
    letGo();
    onchoose(null);
  }

  function letGo() {
    if (range) page()?.overlayer?.remove(MARK);
    range = null;
    ends = [];
  }
</script>

<div class="page-touch" class:printed class:closer role="presentation" bind:this={layer} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></div>
{#each ends as { x, y }, i (i)}
  <span class="page-end" style:left="{x}px" style:top="{y}px" aria-hidden="true"></span>
{/each}
