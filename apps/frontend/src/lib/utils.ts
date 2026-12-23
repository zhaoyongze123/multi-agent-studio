import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getPageNumbers(currentPage: number, totalPages: number): (number | string)[] {
  const maxVisiblePages = 5;
  const rangeWithDots: (number | string)[] = [];

  if (totalPages <= maxVisiblePages) {
    for (let i = 1; i <= totalPages; i++) {
      rangeWithDots.push(i);
    }
    return rangeWithDots;
  }

  rangeWithDots.push(1);
  if (currentPage <= 3) {
    for (let i = 2; i <= 4; i++) rangeWithDots.push(i);
    rangeWithDots.push('...', totalPages);
  } else if (currentPage >= totalPages - 2) {
    rangeWithDots.push('...');
    for (let i = totalPages - 3; i <= totalPages; i++) rangeWithDots.push(i);
  } else {
    rangeWithDots.push('...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
  }
  return rangeWithDots;
}
