<script lang="ts" module>
  // Drawn for the app at 24px: 1.75px strokes in currentColor, round caps and joins, no fills.
  const PATHS = {
    library: 'M3.5 20h17M6 20V7h3v13M10.5 20V4.5h3V20M15.4 8.2l2.9-.7 3 12-2.9.7z',
    scout: 'M11 3.5l1.9 5.6 5.6 1.9-5.6 1.9L11 18.5l-1.9-5.6L3.5 11l5.6-1.9zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
    scan: 'M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 9v6M11 9v6M14 9v6M16.5 9v6',
    shelves: 'M4 4h16v16H4zM4 12h16M8 8v.01M8 16v.01',
    settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4 4',
    back: 'M19 12H5M11 6l-6 6 6 6',
    close: 'M6 6l12 12M18 6L6 18',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    prev: 'M15 6l-6 6 6 6',
    next: 'M9 6l6 6-6 6',
    clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l2.5 1.5',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    sync: 'M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4',
    torch: 'M8 3h8l-1.5 6H9.5zM9.5 9h5v11a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1zM12 13v3',
    external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    open: 'M12 7c-2-1.6-4.6-2-8-2v13c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V5c-3.4 0-6 .4-8 2zM12 7v13',
    contents: 'M4 6h.01M8 6h12M4 12h.01M8 12h12M4 18h.01M8 18h8',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    listen: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5.5A1.5 1.5 0 0 1 4 18.5zM20 14h-3v6h1.5a1.5 1.5 0 0 0 1.5-1.5z',
    play: 'M8 5.5v13l10.5-6.5z',
    pause: 'M9 5.5v13M15 5.5v13',
    again: 'M5.2 8A8 8 0 1 1 4 12.5M5 3.5V8h4.5',
    ahead: 'M18.8 8A8 8 0 1 0 20 12.5M19 3.5V8h-4.5',
    audiobook: 'M5 4.5h11.5A1.5 1.5 0 0 1 18 6v5M5 4.5v15M5 19.5h6M13 20v-3a4 4 0 0 1 8 0v3M13 17.5h2V21h-1a1 1 0 0 1-1-1zM21 17.5h-2V21h1a1 1 0 0 0 1-1z',
    camera: 'M4.5 7.5h3l1.5-2.5h6l1.5 2.5h3A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5zM12 9.5a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5z',
    paste: 'M9 5H6.5A1.5 1.5 0 0 0 5 6.5v12A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-12A1.5 1.5 0 0 0 17.5 5H15M9 3.5h6v3H9zM8.5 11.5h7M8.5 15.5h4.5',
    passage: 'M5 5v14M9 7h11M9 12h11M9 17h7',
    sort: 'M7 4v16M3.5 16.5L7 20l3.5-3.5M13 6h8M13 11h6M13 16h4',
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 24, strong = false }: { name: IconName; size?: number; strong?: boolean } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strong ? 2 : 1.75}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"><path d={PATHS[name]} /></svg>
