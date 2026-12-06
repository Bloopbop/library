<script lang="ts">
  import { half } from '../lib/format';

  // The 1–10 rating in half points: a large figure over ten segments that fill
  // as you tap or drag. Arrow keys move by a half, Page Up/Down by one, Delete clears.
  let { value = $bindable(null), label = 'Your rating' }: { value?: number | null; label?: string } = $props();

  let bar = $state<HTMLDivElement>();
  let dragging = false;

  const fills = $derived(Array.from({ length: 10 }, (_, i) => (value == null ? 0 : Math.max(0, Math.min(1, value - i)))));
  const text = $derived(value == null ? 'No rating' : `${value % 1 ? `${Math.floor(value)} and a half` : value} out of 10`);

  function at(x: number): number {
    const box = bar!.getBoundingClientRect();
    return Math.max(1, Math.min(10, Math.ceil(((x - box.left) / box.width) * 20) / 2));
  }

  function down(event: PointerEvent) {
    dragging = true;
    bar!.setPointerCapture(event.pointerId);
    value = at(event.clientX);
  }
  function move(event: PointerEvent) {
    if (dragging) value = at(event.clientX);
  }
  function up() {
    dragging = false;
  }

  function key(event: KeyboardEvent) {
    const step = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5, PageUp: 1, PageDown: -1 }[event.key];
    if (step != null) value = Math.max(1, Math.min(10, (value ?? 5) + step));
    else if (event.key === 'Home') value = 1;
    else if (event.key === 'End') value = 10;
    else if (event.key === 'Delete' || event.key === 'Backspace') value = null;
    else return;
    event.preventDefault();
  }
</script>

<div class="rating-field">
  <div class="rating-top">
    <span class="label" id="rating-label">{label}</span>
    {#if value != null}<button type="button" class="lib-btn lib-btn-quiet small-btn" onclick={() => (value = null)}>No rating</button>{/if}
  </div>
  <div
    class="lib-rating"
    role="slider"
    tabindex="0"
    aria-labelledby="rating-label"
    aria-valuemin="1"
    aria-valuemax="10"
    aria-valuenow={value ?? undefined}
    aria-valuetext={text}
    onkeydown={key}
  >
    <div class="lib-rating-read">
      <span class="lib-rating-num" data-testid="rating-figure">{value == null ? '—' : half(value)}</span>
      <span class="lib-rating-of" data-testid="rating-value">{value == null ? 'No rating' : 'out of 10'}</span>
    </div>
    <div class="lib-rating-bar" bind:this={bar} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} aria-hidden="true">
      {#each fills as f, i (i)}<i style="--f: {f}" data-n={i + 1}></i>{/each}
    </div>
    <div class="lib-rating-scale" aria-hidden="true"><span>1</span><span>5</span><span>10</span></div>
  </div>
</div>
