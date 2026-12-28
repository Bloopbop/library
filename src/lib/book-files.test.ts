import { describe, expect, it } from 'vitest';
import { fileFor, fileName, isBookFile, isLocked, loose } from './book-files';

const files = (...paths: string[]) => paths.map((path) => ({ path, sha: path, size: 1 }));
const book = (title: string, author: string, slug = '') => ({ title, author, slug });

describe('finding a book in raw/', () => {
  it('takes EPUBs and PDFs in raw/ and its folders, and nothing else', () => {
    expect(isBookFile('raw/Emma.epub')).toBe(true);
    expect(isBookFile('raw/Austen/Emma.EPUB')).toBe(true);
    expect(isBookFile('raw/Emma.PDF')).toBe(true);
    expect(isBookFile('raw/Emma.txt')).toBe(false);
    expect(isBookFile('wiki/Emma.epub')).toBe(false);
    expect(fileName('raw/Austen/Emma.epub')).toBe('Emma');
    expect(fileName('raw/Austen/Emma.pdf')).toBe('Emma');
  });

  it.each([
    ['raw/bleak-house-charles-dickens.epub', book('Bleak House', 'Charles Dickens', 'bleak-house-charles-dickens')],
    ['raw/Bleak House - Charles Dickens.epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Dickens, Charles - Bleak House (Penguin).epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Charles Dickens/Bleak House (12)/text.epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Charles Dickens/Bleak House.pdf', book('Bleak House', 'Charles Dickens')],
    ['raw/Bleak House.epub', book('Bleak House', 'Charles Dickens')],
    ['raw/Waves.epub', book('The Waves', 'Virginia Woolf')],
    ['raw/The Handmaid_s Tale - Margaret Atwood.epub', book("The Handmaid's Tale", 'Margaret Atwood')],
    ['raw/Frankenstein - Mary Shelley.epub', book('Frankenstein: or, The Modern Prometheus', 'Mary Shelley')],
  ])('%s', (path, wanted) => {
    expect(fileFor(wanted, files('raw/Another Book - Someone.epub', path))?.path).toBe(path);
  });

  it("doesn't guess from part of a word, another author, or a title inside a longer one", () => {
    expect(fileFor(book('Emma', 'Jane Austen'), files('raw/Dilemma - Jane Austen.epub'))).toBeUndefined();
    expect(fileFor(book('Ulysses', 'James Joyce'), files('raw/Ulysses - Alfred Tennyson.epub'))).toBeUndefined();
    expect(fileFor(book('It', 'Stephen King'), files('raw/Say It Once.epub'))).toBeUndefined();
    expect(fileFor(book('', ''), files('raw/a.epub'))).toBeUndefined();
  });

  it('prefers an EPUB to a PDF of the same book, but not to a closer name', () => {
    const wanted = book('Bleak House', 'Charles Dickens');
    expect(fileFor(wanted, files('raw/Bleak House (Charles Dickens).pdf', 'raw/Dickens - Bleak House.epub'))?.path).toBe('raw/Dickens - Bleak House.epub');
    expect(fileFor(wanted, files('raw/Bleak House.epub', 'raw/Dickens - Bleak House.pdf'))?.path).toBe('raw/Dickens - Bleak House.pdf');
  });

  it('prefers the closest name, and the file the reader chose over any', () => {
    const all = files('raw/Bleak House.epub', 'raw/Bleak House - Charles Dickens.epub', 'raw/Collected.epub');
    const wanted = book('Bleak House', 'Charles Dickens');
    expect(fileFor(wanted, all)?.path).toBe('raw/Bleak House - Charles Dickens.epub');
    expect(fileFor(wanted, all, 'raw/Collected.epub')?.path).toBe('raw/Collected.epub');
    expect(fileFor(wanted, all, 'raw/gone.epub')?.path).toBe('raw/Bleak House - Charles Dickens.epub');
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
