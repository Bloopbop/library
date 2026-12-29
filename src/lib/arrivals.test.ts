import { describe, expect, it } from 'vitest';
import { fromFile, fromText } from './arrivals';

describe('words from another app', () => {
  it('come as they are', () => {
    expect(fromText(' Fog  everywhere.\nFog up the river. ')).toEqual({ words: 'Fog everywhere.\n\nFog up the river.' });
    expect(fromText('“Mlud,” says Mr. Tangle.')).toEqual({ words: '“Mlud,” says Mr. Tangle.' });
    expect(fromText('“My lord!”')).toEqual({ words: '“My lord!”' });
    expect(fromText('  ')).toEqual({});
  });

  it('lose what Apple Books puts around them', () => {
    const copied = '“Fog everywhere.\nFog up the river.”\n\nExcerpt From\nBleak House\nCharles Dickens\nhttps://books.apple.com/ca/book/bleak-house/id1\nThis material may be protected by copyright.';
    expect(fromText(copied)).toEqual({ words: 'Fog everywhere.\n\nFog up the river.' });
    expect(fromText('“Fog.” “Where?”\n\nExcerpt From: Dickens, Charles. “Bleak House.” Apple Books.')).toEqual({ words: '“Fog.” “Where?”' });
  });

  it('keep an address as where they are', () => {
    expect(fromText('"Fog everywhere."\n https://example.org/bleak#:~:text=Fog')).toEqual({ words: 'Fog everywhere.', where: 'https://example.org/bleak#:~:text=Fog' });
    expect(fromText('https://youtu.be/abc?t=61')).toEqual({ where: 'https://youtu.be/abc?t=61' });
    expect(fromText('See https://example.org for more')).toEqual({ words: 'See https://example.org for more' });
  });

  it("aren't in a link to Libby's file", () => {
    expect(() => fromText('https://share.libbyapp.com/data/0000/libbyjourney-1-emma.json')).toThrow("That's a link to Libby's file, not the file.");
  });

  it('may be all that Libby exports', () => {
    expect(fromText('{"readingJourney":{"title":{"text":"Emma"}}}')).toEqual({ libby: { title: 'Emma', author: '', marks: [] } });
  });
});

it('a file is a photo or what Libby exports, and nothing else', async () => {
  const photo = new Blob(['x'], { type: 'image/jpeg' });
  expect(await fromFile(photo)).toEqual({ photo });
  expect(await fromFile(new Blob(['{"readingJourney":{"title":{"text":"Emma"}}}'], { type: 'application/json' }))).toHaveProperty('libby.title', 'Emma');
  await expect(fromFile(new Blob(['Timestamp,Quote'], { type: 'text/csv' }))).rejects.toThrow('choose Export Reading Data, then JSON');
});
