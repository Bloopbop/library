import { describe, expect, it } from 'vitest';
import { libraryAt, placesFor, USUAL } from './borrow';

describe('libraries', () => {
  it('are known by an address in Libby, OverDrive or cloudLibrary', () => {
    const libby = { kind: 'libby', key: 'anytown', name: 'Anytown' };
    expect(libraryAt('https://libbyapp.com/library/anytown')).toEqual(libby);
    expect(libraryAt(' libbyapp.com/library/anytown/curated-1/page-1 ')).toEqual(libby);
    expect(libraryAt('https://libbyapp.com/search/anytown/search/query-emma/page-1')).toEqual(libby);
    expect(libraryAt('anytown.overdrive.com/collections?x=1')).toEqual(libby);
    expect(libraryAt('https://ebook.yourcloudlibrary.com/library/old-town/Featured', ' The old one ')).toEqual({ kind: 'cloudlibrary', key: 'old-town', name: 'The old one' });
    expect(libraryAt('old-town.overdrive.com')?.name).toBe('Old town');
  });

  it('are refused from any other address', () => {
    for (const address of ['', 'anytown', 'https://libbyapp.com/shelf', 'www.overdrive.com', 'https://example.org/library/anytown', 'https://libbyapp.com.example.org/library/anytown', 'https://libbyapp.com/library/%2e%2e%2f', 'javascript:alert(1)'])
      expect(libraryAt(address), address).toBeNull();
  });
});

it('a book can be looked for in each library, then in each app chosen', () => {
  const book = { title: 'Middlemarch: A Study of Provincial Life', author: 'George Eliot' };
  const libraries = [{ kind: 'libby' as const, key: 'anytown', name: 'Anytown' }, { kind: 'cloudlibrary' as const, key: 'oldtown', name: 'Old Town' }];
  expect(placesFor(book, libraries, ['youtube', 'hoopla'])).toEqual([
    { name: 'Anytown', url: 'https://libbyapp.com/search/anytown/search/query-Middlemarch%20George%20Eliot/page-1' },
    { name: 'Old Town', url: 'https://ebook.yourcloudlibrary.com/library/oldtown/search?query=Middlemarch%20George%20Eliot' },
    { name: 'hoopla', url: 'https://www.hoopladigital.com/search?q=Middlemarch%20George%20Eliot' },
    { name: 'YouTube', url: 'https://www.youtube.com/results?search_query=Middlemarch%20George%20Eliot%20audiobook' },
  ]);
  expect(placesFor({ title: 'Q&A / #1?', author: '' }, [], USUAL)[0].url).toBe('https://open.spotify.com/search/Q%26A%20%2F%20%231%3F');
});
