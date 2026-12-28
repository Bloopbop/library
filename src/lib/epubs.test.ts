import { describe, expect, it } from 'vitest';
import { epubFor, epubName, isEpub, isLocked, loose } from './epubs';

const files = (...paths: string[]) => paths.map((path) => ({ path, sha: path, size: 1 }));
const book = (title: string, author: string, slug = '') => ({ title, author, slug });

describe('finding a book in raw/', () => {
  it('takes EPUBs in raw/ and its folders, and nothing else', () => {
    expect(isEpub('raw/Emma.epub')).toBe(true);
    expect(isEpub('raw/Austen/Emma.EPUB')).toBe(true);
    expect(isEpub('raw/Emma.pdf')).toBe(false);
    expect(isEpub('wiki/Emma.epub')).toBe(false);
    expect(epubName('raw/Austen/Emma.epub')).toBe('Emma');
  });

  it.each([
    ['raw/bleak-house-charles-dickens.epub', book('Bleak House', 'Charles Dickens', 'bleak-house-charles-dickens')],
    ['raw/Bleak House - Charles Dickens.epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Dickens, Charles - Bleak House (Penguin).epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Charles Dickens/Bleak House (12)/text.epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Bleak House.epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Waves.epub', book('The Waves', 'Virginia Woolf')],
    ['raw/The Handmaid_s Tale - Margaret Atwood.epub', book("The Handmaid's Tale", 'Margaret Atwood')],
    ['raw/Frankenstein - Mary Shelley.epub', book('Frankenstein: or, The Modern Prometheus', 'Mary Shelley')],
  ])('%s', (path, wanted) => {
    expect(epubFor(wanted, files('raw/Another Book - Someone.epub', path))?.path).toBe(path);
  });

  it("doesn't guess from part of a word, another author, or a title inside a longer one", () => {
    expect(epubFor(book('Emma', 'Jane Austen'), files('raw/Dilemma - Jane Austen.epub'))).toBeUndefined();
    expect(epubFor(book('Ulysses', 'James Joyce'), files('raw/Ulysses - Alfred Tennyson.epub'))).toBeUndefined();
    expect(epubFor(book('It', 'Stephen King'), files('raw/Say It Once.epub'))).toBeUndefined();
    expect(epubFor(book('', ''), files('raw/a.epub'))).toBeUndefined();
  });

  it('prefers the closest name, and the file the reader chose over any', () => {
    const all = files('raw/Bleak House.epub', 'raw/Bleak House - Charles Dickens.epub', 'raw/Collected.epub');
    const wanted = book('Bleak House', 'Charles Dickens');
    expect(epubFor(wanted, all)?.path).toBe('raw/Bleak House - Charles Dickens.epub');
    expect(epubFor(wanted, all, 'raw/Collected.epub')?.path).toBe('raw/Collected.epub');
    expect(epubFor(wanted, all, 'raw/gone.epub')?.path).toBe('raw/Bleak House - Charles Dickens.epub');
  });
});

it('notices EPUBs that are folders, as Apple Books exports some', () => {
  expect(loose(['raw/Emma.epub/mimetype', 'raw/Emma.epub/OEBPS/one.xhtml', 'raw/Austen/Persuasion.epub/mimetype', 'raw/Middlemarch.epub', 'wiki/x.epub/y'])).toEqual(['Emma.epub', 'Persuasion.epub']);
});

describe('locked books', () => {
  const method = (algorithm: string) => `<encryption><EncryptedData><EncryptionMethod Algorithm="${algorithm}"/></EncryptedData></encryption>`;
  it('are told from open ones, whose fonts may be scrambled', () => {
    expect(isLocked('')).toBe(false);
    expect(isLocked(method('http://www.idpf.org/2008/embedding'))).toBe(false);
    expect(isLocked(method('http://ns.adobe.com/pdf/enc#RC'))).toBe(false);
    expect(isLocked(method('http://www.idpf.org/2008/embedding') + method('http://www.w3.org/2001/04/xmlenc#aes128-cbc'))).toBe(true);
  });
});
