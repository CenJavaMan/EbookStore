import type { Currency } from '@/lib/currency'

import type { Locale } from './index'

/**
 * Interface text for the storefront. Book titles, descriptions and category names
 * come from the admin and are shown as entered. Add new text here in both languages;
 * the compiler fails if one of them is missing a key.
 */
const en = {
  siteName: 'Ebook Store',
  siteDescription: 'Cookbooks and food writing. Buy once, cook from your browser or download as PDF and EPUB.',
  skipToContent: 'Skip to content',
  mainNav: 'Main',
  browse: 'Browse',
  searchLabel: 'Search books',
  searchPlaceholder: 'Search cookbooks and authors',
  languageLabel: 'Language',
  footerTagline: 'Cookbooks and food writing. Buy once, read in your browser, or download as PDF and EPUB.',

  homeTitle: 'Cookbooks and food writing, ready for your kitchen.',
  homeLead: 'Recipes, techniques and stories about food. Buy once, then cook from your phone, tablet or laptop, or download the PDF and EPUB. No subscriptions.',
  browseAll: 'Browse all books',
  browseByCategory: 'Browse by category',
  newReleases: 'New releases',
  seeAll: 'See all',
  shelvesEmpty: 'The shelves are empty for now. Check back soon.',

  browseTitle: 'Browse books',
  browseDescription: 'Browse the full catalog of ebooks.',
  searchTitle: (q: string) => `Search: ${q}`,
  allBooks: 'All books',
  resultsFor: (q: string) => `Results for “${q}”`,
  bookCount: (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`,
  categories: 'Categories',
  all: 'All',
  sort: 'Sort',
  sortNewest: 'Newest',
  sortTitle: 'A to Z',
  noBooks: 'No books found',
  tryDifferent: 'Try a different search or category.',
  catalogEmpty: 'The catalog is empty for now.',
  clearFilters: 'Clear filters',
  loadingBooks: 'Loading books',
  pagination: 'Pagination',
  previous: 'Previous',
  next: 'Next',
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,

  books: 'Books',
  breadcrumb: 'Breadcrumb',
  byAuthors: (authors: string) => `by ${authors}`,
  bookLabel: (title: string, authors: string) => `${title} by ${authors}`,
  formatsIncluded: 'Formats included:',
  aboutThisBook: 'About this book',
  detailLanguage: 'Language',
  detailPages: 'Pages',
  detailPublisher: 'Publisher',
  detailIsbn: 'ISBN',
  moreIn: (category: string) => `More in ${category}`,
  bookNotFound: 'Book not found',
  onlySoldInShort: (currency: Currency) => `${currency} only`,
  onlySoldInLong: (currency: Currency) => `This book is only sold in ${currency}.`,

  notFoundTitle: 'Page not found',
  notFoundText: 'The page you are looking for does not exist, or the book is no longer available.',
}

export type Messages = typeof en

const id: Messages = {
  siteName: 'Ebook Store',
  siteDescription: 'Buku masak dan tulisan kuliner. Beli sekali, masak dari browser atau unduh sebagai PDF dan EPUB.',
  skipToContent: 'Lewati ke konten',
  mainNav: 'Utama',
  browse: 'Jelajahi',
  searchLabel: 'Cari buku',
  searchPlaceholder: 'Cari buku masak dan penulis',
  languageLabel: 'Bahasa',
  footerTagline: 'Buku masak dan tulisan kuliner. Beli sekali, baca di browser, atau unduh sebagai PDF dan EPUB.',

  homeTitle: 'Buku masak dan tulisan kuliner, siap menemani dapur Anda.',
  homeLead: 'Resep, teknik, dan cerita seputar makanan. Beli sekali, lalu masak sambil membaca di ponsel, tablet, atau laptop, atau unduh PDF dan EPUB-nya. Tanpa langganan.',
  browseAll: 'Lihat semua buku',
  browseByCategory: 'Jelajahi per kategori',
  newReleases: 'Rilis terbaru',
  seeAll: 'Lihat semua',
  shelvesEmpty: 'Rak masih kosong. Cek lagi nanti.',

  browseTitle: 'Jelajahi buku',
  browseDescription: 'Jelajahi seluruh katalog ebook.',
  searchTitle: (q) => `Cari: ${q}`,
  allBooks: 'Semua buku',
  resultsFor: (q) => `Hasil untuk “${q}”`,
  bookCount: (n) => `${n} buku`,
  categories: 'Kategori',
  all: 'Semua',
  sort: 'Urutkan',
  sortNewest: 'Terbaru',
  sortTitle: 'A ke Z',
  noBooks: 'Buku tidak ditemukan',
  tryDifferent: 'Coba kata kunci atau kategori lain.',
  catalogEmpty: 'Katalog masih kosong.',
  clearFilters: 'Hapus filter',
  loadingBooks: 'Memuat buku',
  pagination: 'Halaman',
  previous: 'Sebelumnya',
  next: 'Berikutnya',
  pageOf: (page, total) => `Halaman ${page} dari ${total}`,

  books: 'Buku',
  breadcrumb: 'Jejak halaman',
  byAuthors: (authors) => `oleh ${authors}`,
  bookLabel: (title, authors) => `${title} oleh ${authors}`,
  formatsIncluded: 'Format yang didapat:',
  aboutThisBook: 'Tentang buku ini',
  detailLanguage: 'Bahasa',
  detailPages: 'Halaman',
  detailPublisher: 'Penerbit',
  detailIsbn: 'ISBN',
  moreIn: (category) => `Lainnya di ${category}`,
  bookNotFound: 'Buku tidak ditemukan',
  onlySoldInShort: (currency) => `Hanya tersedia dalam ${currency}`,
  onlySoldInLong: (currency) => `Buku ini hanya dijual dalam ${currency}.`,

  notFoundTitle: 'Halaman tidak ditemukan',
  notFoundText: 'Halaman yang Anda cari tidak ada, atau bukunya sudah tidak tersedia.',
}

export const messages: Record<Locale, Messages> = { en, id }
