// Read-only helpers over the saved book list (lastPage, totalPages, lastOpened)

// Books from before "last opened" was recorded count once they are past page 1
const wasOpened = (book) => Boolean(book.lastOpened || book.lastPage > 1)

export const openedBooks = (books) =>
  books.filter(wasOpened).sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0))

export const pageOf = (book) => book.lastPage || 1

export const percentOf = (book) => Math.min(100, (pageOf(book) / (book.totalPages || 1)) * 100)

export const isFinished = (book) => wasOpened(book) && pageOf(book) >= book.totalPages

export function openedWhen(time) {
  if (!time) return ''
  const day = (t) => new Date(t).setHours(0, 0, 0, 0)
  const days = Math.round((day(Date.now()) - day(time)) / 86400000)
  if (days <= 0) return 'Opened today'
  if (days === 1) return 'Opened yesterday'
  return `Opened ${days} days ago`
}
